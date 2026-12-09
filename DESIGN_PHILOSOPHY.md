# Design Philosophy: Critic Reviewer

## 1. Core Principles

### 1.1 Guided Choices Over Blank Text Boxes
The original `anp-32-critic-reviewer` plugin offered a single free-text topic box with 10+ examples crammed into placeholder text. Users had to read and retype topics like `"The value of remote work"` or `"Online privacy"` by hand.

Following `anp-31-affirmations`, topic selection is now a two-part control:
- A **dropdown** of 19 curated debate/analysis topics plus `Random Topic` and `Custom…` covers common cases in two clicks.
- An optional **Custom Topic** field overrides the dropdown whenever the user wants to critique a specific scenario, thesis, or decision.

### 1.2 Concrete Subjects Instead of Literal Placeholders
Sending `"Random Topic"` verbatim to a language model produces generic output and indistinguishable note titles. When the user selects `Random Topic` (or leaves `Custom…` blank), `resolveTopic()` selects a concrete topic from `TOPIC_POOL` before calling Gemini, and `buildNoteTitle()` stamps it with `YYMMDD_HHMMSS` so repeated runs stay organized and recognizable.

### 1.3 Direct REST Client Over Dynamic CDN Imports
The initial version loaded `@google/generative-ai` at runtime via dynamic `import("https://esm.run/@google/generative-ai")` inside an un-awaited `.then().catch()` chain, where errors only reached `console.error`. Switching to a zero-dependency `fetch` client (`lib/api/gemini.js`) removes external runtime script dependencies, ensures `async/await` error propagation to `app.alert`, enforces `45 s` request+body timeouts, and enables status-aware retries across `GEMINI_FLASH_LITE_CHAIN`.

### 1.4 Fail Loudly at Every Boundary
Amplenote plugins execute inside the host editor where silent rejections look like broken buttons:
- Missing `Gemini API Key` is caught before prompting via `requireApiKey()`.
- Missing `app.*` methods, unreadable `app.prompt` results, empty `createNote` UUIDs, failed `insertNoteContent` calls, and failed or declined `navigate` calls each produce a distinct, sanitized alert.
- Oversized custom topics (`> 200` characters) are flagged in the start alert instead of being silently truncated.
- A generation that Gemini cut short (`finishReason` `MAX_TOKENS`/`SAFETY`/`RECITATION`) is saved with a visible "review may be incomplete" note rather than being presented as complete.
- The whole Gemini run is bounded by a shared deadline (`GEMINI_TOTAL_TIMEOUT_MS`), and a `429` `Retry-After` is honored, so a stuck request never looks like a dead button.
- Checkbox answers are parsed with `toBoolean()`, so a host that returns `"false"`/`"0"`/`"off"` as strings cannot silently flip every modifier on.
- Note creation is strictly additive (`createNote` under `-reports/-critics`), never modifying or deleting existing notes.
- A final safety-net wrapper guarantees no unexpected error (including a rejected `app.alert`) escapes the app-option handler as an unhandled rejection.

### 1.5 Untrusted Output Boundaries
User-supplied custom topics pass through `sanitizeInline()` to strip invisible/control/bidi characters, collapse newlines, and enforce length caps before reaching prompts, titles, alerts, or notes. The topic is additionally stripped of angle brackets and delimited in `<topic>` tags that the model is instructed to treat strictly as subject matter.
