# anp-32-critic-reviewer

Amplenote plugin that generates AI-powered critical reviews and devil's advocate analyses using Google Gemini.

> 🚀 **1-Click Install**: [Amplenote Plugin Directory](https://www.amplenote.com/plugins/geWbC3Cpfacy3Z2G6odvBELW) · 🎥 **Video Walkthrough**: [Watch on YouTube](https://youtu.be/-jxzHoPgcd0)
>
> 📄 **Technical details**: [CODE_DOCUMENTATION.md](CODE_DOCUMENTATION.md) · **Design rationale**: [DESIGN_PHILOSOPHY.md](DESIGN_PHILOSOPHY.md) · **Security audit**: [SECURITY.md](SECURITY.md) · **Code audit**: [ds.md](ds.md)

| Command | Type | What it does |
| :--- | :--- | :--- |
| **AI Critic Reviewer** | `appOption` | Prompts for a Gemini model, topic (dropdown or custom topic), and review style options, then creates and opens a formatted critique note tagged `-reports/-critics`. |

## Quick Start & Install

### Option 1 — 1-Click Install (Recommended)

Install directly from the [Amplenote Plugin Directory](https://www.amplenote.com/plugins/geWbC3Cpfacy3Z2G6odvBELW), or watch the [YouTube walkthrough](https://youtu.be/-jxzHoPgcd0) for a guided tour.

### Option 2 — Manual Install

1. Create a plugin note in Amplenote (e.g. **Critic Reviewer Plugin**).
2. Add a metadata table at the top of the note:

   | Field | Value |
   | :--- | :--- |
   | `name` | Critic Reviewer |
   | `description` | Generate AI-powered critical reviews and devil's advocate analyses with Gemini |
   | `icon` | rate_review |
   | `setting` | Gemini API Key |

3. Add a JavaScript code block and paste [`build/critic-reviewer.compiled.js`](build/critic-reviewer.compiled.js) into it.
4. Enable the plugin under **Account Settings → Plugins** and add your Google AI Studio key ([get one](https://aistudio.google.com/app/apikey)) to the `Gemini API Key` plugin setting.
5. Open Quick Search / App Options and run **AI Critic Reviewer**.

## Configuration

| Setting / Option | Default | Description |
| :--- | :--- | :--- |
| `Gemini API Key` | *(required)* | Amplenote plugin setting holding your Google Generative Language API key. |
| **Gemini Model variants** | `gemini-3.1-flash-lite` | Selectable active Gemini models (`gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3-flash-preview`). |
| **Critic Topic** | `Random Topic` | Choose from 19 built-in topics (e.g. `The Value of Remote Work`, `AI in Daily Life`, `Online Privacy`, `Renewable Energy`), `Random Topic` (picks a concrete topic automatically), or `Custom…`. |
| **Custom Topic** | *(empty)* | Optional free-text topic override (sanitized and capped at 200 characters; truncation is noted in the start alert). |
| **Keep It Simple (Default: Extensive!)** | `false` | Adds a modifier asking Gemini for a concise, simplified critique. |
| **Brainstorm the Details** | `false` | Adds a modifier asking Gemini to brainstorm deeper details. |
| **Multi-level Explanation** | `false` | Adds a modifier asking Gemini for a multi-level explanation. |

> ⚠️ **Model catalog:** the ids in `GEMINI_MODELS` are configuration data shared with the staging catalog. Verify them against `GET https://generativelanguage.googleapis.com/v1beta/models` before shipping. `GEMINI_FLASH_LITE_CHAIN` is derived automatically from the non-legacy entries, so an unknown id is tried once, then skipped.

Checkbox answers are normalized with a dedicated parser, so string values such as `"false"`, `"0"`, and `"off"` are treated as unchecked rather than being flipped on by `Boolean()`.

## How It Works

### Topic Selection & Concrete Randomness
- Choosing a built-in topic uses it directly.
- Typing into **Custom Topic** overrides the topic dropdown.
- Choosing **Random Topic** (or selecting **Custom…** with a blank custom field) picks a concrete topic from the built-in 19-topic pool (`TOPIC_POOL`) rather than sending `"Random Topic"` literally to the model.
- The resolved topic is sent inside `<topic>` tags that the model is instructed to treat strictly as subject matter.
- Each generated note is titled `<Topic> — YYMMDD_HHMMSS` and tagged `-reports/-critics`, so repeated runs on the same topic stay time-ordered (runs more than one second apart never share a title).

### Reliability, Retry & Truncation
- **Retry/fallback:** transient `429`, `5xx`, transport errors, and empty responses retry (`GEMINI_RETRY_ATTEMPTS = 2`, `800 ms` linear backoff) and fall back across `GEMINI_FLASH_LITE_CHAIN` (derived from the non-legacy catalog); unknown or retired model ids (`404`, `400` "not found"/"not supported") advance to the next model immediately. Hard failures (`400`, `401`, `403`, safety blocks) abort immediately with a sanitized alert.
- **Bounded wait:** the whole run shares a `GEMINI_TOTAL_TIMEOUT_MS = 90 s` deadline, and a `429` `Retry-After` header is honored (capped at `GEMINI_MAX_RETRY_DELAY_MS = 15 s`), so the plugin never appears to hang.
- **Truncation:** if Gemini stops early (`finishReason` `MAX_TOKENS`/`SAFETY`/`RECITATION`) but returns partial text, a visible "_Note: … review may be incomplete_" line is appended to the saved note instead of silently saving a cut-off critique.

## Development & Verification

- **Entry point**: `critic-reviewer.js` (registers `appOption["AI Critic Reviewer"]`).
- **Modular structure (`lib/`)**:
  - `lib/constants.js` — Gemini model catalog, 19 built-in topics, prompt builder, and input notices.
  - `lib/features/criticReview.js` — End-to-end `runCriticReview` orchestration.
  - `lib/api/` (`amplenote.js`, `gemini.js`, `index.js`) — Isolated `app.*` wrappers and Gemini REST client with retries/fallback, a bounded deadline, and truncation flagging.
  - `lib/utils/` (`security.js`, `datetime.js`, `coerce.js`) — Pure sanitization, URL/HTTPS validation, timestamping, and prompt-value coercion helpers.
- **Bundle**: `node esbuild.js 32` → outputs `build/critic-reviewer.compiled.js` (~24 KB)
- **Test**: `$env:NODE_OPTIONS="--experimental-vm-modules"; npx jest "anp-32-critic-reviewer/test" --verbose` (5 suites, 60 tests)
- **Lint & Format**: `npx prettier --check "anp-32-critic-reviewer/critic-reviewer.js" "anp-32-critic-reviewer/lib/**/*.js"` and `npx eslint "anp-32-critic-reviewer/critic-reviewer.js" "anp-32-critic-reviewer/lib/"`
