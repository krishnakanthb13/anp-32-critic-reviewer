# Technical Architecture & Code Documentation: Critic Reviewer

**Plugin Identifier**: `anp-32-critic-reviewer` **API Reference**: [Gemini API (`generateContent`)](https://ai.google.dev/api/generate-content) **Bundle Target**: `build/critic-reviewer.compiled.js` (IIFE format, ~19 KB)

---

## 1. System Overview

`anp-32-critic-reviewer` separates Amplenote host integration, Gemini REST communication, and pure prompt/sanitization utilities into focused ESM modules:

```text
                    Amplenote Editor
                           │
                           ▼
                appOption["AI Critic Reviewer"]
                (critic-reviewer.js -> runCriticReview)
                           │
                           ├──▶ requireApiKey(app)
                           ├──▶ app.prompt (model, topic, custom, 3 checkboxes)
                           │
                           ▼
                   lib/api/gemini.js
              (45 s timeout, retry + Flash Lite fallback)
                           │
                           ▼
          lib/utils/datetime.js + lib/utils/security.js
                     (pure, no app.* calls)
                           │
                           ▼
         createNote (-reports/-critics) -> insertNoteContent -> openNote
```

**Architecture invariant**: `lib/api/amplenote.js` is the only module (besides the entry wiring) that interacts with `app.*`. All modules in `lib/utils/` and `lib/constants.js` are pure and unit-tested without host mocks.

---

## 2. Module Specifications

### 2.1 `critic-reviewer.js` (Entry Point)
Declaratively registers the plugin action without business logic:
- `appOption["AI Critic Reviewer"]` → `runCriticReview` (`lib/features/criticReview.js`).

### 2.2 `lib/constants.js`
Defines configuration, catalogs, input builders, and prompt builders:

| Export | Purpose |
| :--- | :--- |
| `PLUGIN_NAME`, `SETTING_API_KEY`, `TAG_CRITIC_REPORTS` | `"Critic Reviewer"`, `"Gemini API Key"`, `"-reports/-critics"`. |
| `GEMINI_MODELS`, `DEFAULT_GEMINI_MODEL`, `buildModelOptions()`, `resolveModel()` | Active Gemini model catalog (`legacy: true` entries filtered out at picker build time); `resolveModel()` validates the picked id against the catalog, falling back to the default. |
| `GEMINI_FLASH_LITE_CHAIN`, `GEMINI_SAFETY_SETTINGS` | Fallback model chain (`gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`) and 4-category `BLOCK_MEDIUM_AND_ABOVE` safety settings. |
| `CRITIC_TOPICS`, `TOPIC_POOL`, `CUSTOM_TOPIC` | 19 concrete topics plus `"Random Topic"` and `"custom"` override key. |
| `buildTopicInputs()`, `pickRandomTopic()`, `resolveTopic()` | Builds dropdown + custom text input; resolves custom override or concrete random fallback. |
| `buildInputNotices()` | Reports truncated custom topics (`> TOPIC_MAX_LENGTH`) to the user before a Gemini call is spent. |
| `buildCriticPrompt()` | Prompt template (topic stripped of angle brackets and delimited in `<topic>` tags as subject matter) with optional `keepSimple`, `brainStorm`, and `multiLevel` modifiers. |
| `STATUS_MESSAGES` | User-facing alert copy for `cancelled`, `started`, and `completed`. |

### 2.3 `lib/api/amplenote.js`
Thin wrappers over Amplenote's `app` API:
- `getApiKey(app)` / `requireApiKey(app)`: Type-guarded settings lookup; alerts once with `MISSING_API_KEY_MESSAGE` when absent.
- `requireAppMethod(app, method)`: Validates that `app` and `app[method]` are callable before invoking host methods.
- `alert(app, message, options)` / `prompt(app, message, options)` / `createNote(app, name, tags)`: Guarded host pass-throughs.
- `insertNoteContent(app, uuid, content)` / `openNote(app, uuid)`: Validated via `assertNoteUuid()` before calling `app.insertNoteContent({ uuid }, content, { atEnd: true })` or `app.navigate(...)`; `openNote()` treats a declined navigation (`navigate()` resolving `false`) as a failure.

### 2.4 `lib/api/gemini.js`
Direct REST client for `https://generativelanguage.googleapis.com/v1beta`:
- `generateContent(...)`: Validates `apiKey`, `model`, `prompt`, and `timeoutMs`; sends `x-goog-api-key` header (never query param); enforces `AbortController` timeout (`45,000 ms` default) across both headers and `response.json()`; verifies final redirect URL via `assertSecureResponseUrl()`.
- `generateContentWithRetry(...)`: Retries transient statuses (`0, 429, 500, 502, 503, 504`) and empty responses up to `GEMINI_RETRY_ATTEMPTS` (`2`) per model across the ordered `models` list; unknown or retired model ids (`404`, `400` "not found"/"not supported") advance to the next model immediately; hard failures abort immediately. Returns `{ text, modelUsed }`.
- `extractText(...)`: Joins all non-thought text parts of the candidate.

### 2.5 `lib/utils/` (`security.js`, `datetime.js`)
- `security.js`: `sanitizeInline()` (strips invisible/control/bidi characters, collapses whitespace/newlines, truncates safely on code-point boundaries), `trimText()`, `assertSecureResponseUrl()`.
- `datetime.js`: `formatStamp()` (`YYMMDD_HHMMSS` with invalid-`Date` fallback) and `buildNoteTitle()` (`<Topic> — <stamp>`).

### 2.6 `lib/features/criticReview.js`
Orchestrates the end-to-end flow:
1. Checks `requireApiKey(app)`.
2. Collects `[model, selectedTopic, customTopic, keepSimple, brainStorm, multiLevel]` via `collectOptions(app)`.
3. Generates critique via `generateContentWithRetry()` using the chosen model followed by `GEMINI_FLASH_LITE_CHAIN` backups.
4. Formats the markdown critique and metadata blockquote (`formatCriticNote()`), creates a note under `-reports/-critics`, inserts content, opens the note, and alerts completion.
