# Technical Architecture & Code Documentation: Critic Reviewer

**Plugin Identifier**: `anp-32-critic-reviewer` **API Reference**: [Gemini API (`generateContent`)](https://ai.google.dev/api/generate-content) **Bundle Target**: `build/critic-reviewer.compiled.js` (IIFE format, ~24 KB)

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
          lib/utils/datetime.js + security.js + coerce.js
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
| `GEMINI_MODELS`, `DEFAULT_GEMINI_MODEL`, `buildModelOptions()`, `resolveModel()` | Active Gemini model catalog (`legacy: true` entries filtered out at picker build time and rejected by `resolveModel()`); `resolveModel()` validates the picked id and falls back to the default. Model ids must be verified against the live `ListModels` endpoint. |
| `GEMINI_FLASH_LITE_CHAIN`, `GEMINI_SAFETY_SETTINGS` | Fallback model chain **derived from the non-legacy catalog** (so it cannot drift) and 4-category `BLOCK_MEDIUM_AND_ABOVE` safety settings. |
| `GEMINI_RETRY_ATTEMPTS`, `GEMINI_RETRY_DELAY_MS`, `GEMINI_MAX_RETRY_DELAY_MS`, `GEMINI_TOTAL_TIMEOUT_MS` | Retry tuning: 2 attempts/model, 800 ms linear backoff, 15 s max single delay, 90 s bounded overall deadline. |
| `CRITIC_TOPICS`, `TOPIC_POOL`, `CUSTOM_TOPIC` | 19 concrete topics plus `"Random Topic"` and `"custom"` override key. |
| `buildTopicInputs()`, `pickRandomTopic()`, `resolveTopic()` | Builds dropdown + custom text input; resolves custom override or concrete random fallback. |
| `buildInputNotices()` | Reports truncated custom topics (`> TOPIC_MAX_LENGTH`) to the user before a Gemini call is spent. |
| `buildCriticPrompt()` | Prompt template (topic stripped of angle brackets and delimited in `<topic>` tags as subject matter) with optional `keepSimple`, `brainStorm`, and `multiLevel` modifiers. An empty/angle-bracket-only topic falls back to a concrete random pool topic (injectable `random` for tests), never the literal `"Random Topic"`. |
| `STATUS_MESSAGES` | User-facing alert copy for `cancelled`, `started`, and `completed`. |

### 2.3 `lib/api/amplenote.js`
Thin wrappers over Amplenote's `app` API:
- `getApiKey(app)` / `requireApiKey(app)`: Type-guarded settings lookup; alerts once with `MISSING_API_KEY_MESSAGE` when absent.
- `requireAppMethod(app, method)`: Validates that `app` and `app[method]` are callable before invoking host methods.
- `alert(app, message, options)` / `prompt(app, message, options)` / `createNote(app, name, tags)` / `setStatus(app, message)`: Guarded host pass-throughs (`setStatus` is best-effort via `app.context.setStatus`).
- `insertNoteContent(app, uuid, content)` / `deleteNote(app, uuid)` / `openNote(app, uuid)`: Validated via `assertNoteUuid()` before calling `app.insertNoteContent({ uuid }, content, { atEnd: true })`, `app.deleteNote({ uuid })`, or `app.navigate(...)` (with `encodeURIComponent(safeUuid)`); `openNote()` treats a declined navigation (`navigate()` resolving `false`) as a failure.

### 2.4 `lib/api/gemini.js`
Direct REST client for `https://generativelanguage.googleapis.com/v1beta`:
- `generateContent(...)`: Validates `apiKey`, `model`, `prompt`; rejects a non-HTTPS request URL via `assertHttpsUrl()`; sends `x-goog-api-key` header (never query param); enforces an `AbortController` timeout (`45,000 ms` default, guarded and cleared in `finally`) across headers **and** a bounded `response.json()` read (`withTimeout`); verifies the final redirect URL via `assertSecureResponseUrl()` (post-fetch defense-in-depth). Appends a visible truncation note when `finishReason` is `MAX_TOKENS`/`SAFETY`/`RECITATION` and partial text exists.
- `generateContentWithRetry(...)`: Retries transient statuses (`0, 429, 500, 502, 503`) and empty responses up to `GEMINI_RETRY_ATTEMPTS` (`2`) per model across the ordered `models`; honors a `429` `Retry-After` header (via `parseRetryAfter()`); enforces a `GEMINI_TOTAL_TIMEOUT_MS` (`90,000 ms`) deadline across all models; unknown or retired model ids (`404`, `400` "not found"/"not supported") and `504` timeouts advance to the next model immediately; hard failures abort immediately. Returns `{ text, modelUsed }`.
- `describeError(...)`: Maps statuses to actionable copy; a concrete `promptFeedback.blockReason` takes precedence over generic 401/403 messaging.
- `extractText(...)`: Joins all non-thought text parts of the candidate.
- `isRetryable()`, `warrantsModelFallback()`, `parseRetryAfter()`: Pure classification/parsing helpers.

### 2.5 `lib/utils/` (`security.js`, `datetime.js`, `coerce.js`)
- `security.js`: `sanitizeInline()` (strips invisible/control/bidi characters, collapses whitespace/newlines, measures and truncates on **code-point** boundaries so emoji are not over-truncated; `buildInputNotices()` uses the same code-point length check), `escapeMarkdownInline()`, `trimText()`, `assertHttpsUrl()`, `assertSecureResponseUrl()`.
- `datetime.js`: `formatStamp()` (`YYMMDD_HHMMSS` with invalid-`Date` fallback) and `buildNoteTitle()` (`<Topic> — <stamp>`).
- `coerce.js`: `toBoolean()` (string-safe checkbox parsing: `"false"`/`"0"`/`"off"` → `false`) and `normalizePromptResult()` (array / label-keyed object / lone primitive → positional array; returns `null` only for a real cancellation).

### 2.6 `lib/features/criticReview.js`
Orchestrates the end-to-end flow:
1. `runCriticReview()` is a thin safety-net wrapper around the flow so no unexpected error (including a rejected `app.alert`) escapes as an unhandled rejection.
2. Checks `requireApiKey(app)`.
3. Collects `[model, selectedTopic, customTopic, keepSimple, brainStorm, multiLevel]` via `collectOptions(app)`, normalizing the `app.prompt` shape with `normalizePromptResult()` and each checkbox with `toBoolean()`.
4. Updates non-blocking progress via `setStatus()` and generates critique via `generateContentWithRetry()` using the chosen model followed by `GEMINI_FLASH_LITE_CHAIN` backups.
5. Formats the markdown critique and metadata blockquote (`formatCriticNote()`, escaping `topic` and `model` via `escapeMarkdownInline()`), creates a note under `-reports/-critics`, inserts content (best-effort rolling back via `deleteNote()` on write failure), opens the note, clears status, and alerts completion.
