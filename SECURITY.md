# Security Audit — Critic Reviewer (`anp-32-critic-reviewer`)

**Date**: 2026-12-09
**Auditor**: Agent
**Scope**: `critic-reviewer.js`, `lib/**/*.js`, `build/critic-reviewer.compiled.js`

## Summary

| Severity    | Count |
| ----------- | ----- |
| 🔴 Critical | 0     |
| 🟡 Warning  | 0     |
| 🟢 Passed   | 15    |

## Findings

### 🔴 Critical
None.

### 🟡 Warning
None.

### 🟢 Passed
- **No hardcoded secrets.** Scanned all source files and `build/critic-reviewer.compiled.js` for API keys, tokens, and long literal strings — only static Gemini config constants (`HARM_CATEGORY_*`, `BLOCK_MEDIUM_AND_ABOVE`, `gemini-3-flash-preview`) matched.
- **Settings-driven API key handling.** `getApiKey()` in `lib/api/amplenote.js` reads `app?.settings?.[SETTING_API_KEY]` and validates it is a non-empty string before use.
- **API key transmitted in header, not URL.** `generateContent()` in `lib/api/gemini.js` passes the key in the `x-goog-api-key` request header rather than a `?key=` query parameter.
- **No secret logging or leakage.** Zero `console.*` calls and zero `process.env` / `.env` reads exist in `anp-32-critic-reviewer`.
- **No `eval()` or dynamic code loading.** No `eval()`, `new Function()`, `require()`, or dynamic `import()` calls appear anywhere in the plugin or bundle.
- **No HTML / DOM XSS sinks.** No `innerHTML`, `outerHTML`, `document.write`, `insertAdjacentHTML`, or HTML string templates exist; output is strictly markdown and plain text.
- **User topic input sanitized and bounded.** `resolveTopic()` in `lib/constants.js` sanitizes both dropdown and custom text inputs via `sanitizeInline()` (`TOPIC_MAX_LENGTH = 200`), stripping invisible, control, and bidi characters.
- **Prompt injection containment.** `buildCriticPrompt()` strips angle brackets from the topic and wraps it in `<topic>` tags with explicit instructions to treat the tagged text strictly as subject matter.
- **Model id allowlist.** `resolveModel()` validates the selected model against the `GEMINI_MODELS` catalog before it is interpolated into the request URL (additionally guarded by `encodeURIComponent(model)`).
- **Upstream errors sanitized.** `describeError()`, `classifyEmptyResponse()`, and `alertFailure()` sanitize and cap upstream error/block strings at `ERROR_MESSAGE_MAX_LENGTH` (`300`).
- **HTTPS-only transport & redirect guard.** `GEMINI_BASE_URL` uses `https://`, and `assertSecureResponseUrl()` blocks any redirect chain ending off `https:`.
- **Bounded network calls.** `generateContent()` wraps both `fetch()` and `response.json()` under a validated `AbortController` timeout (`45,000 ms`) with `clearTimeout` in `finally`.
- **Validated Amplenote API boundaries.** `requireAppMethod()` and `assertNoteUuid()` in `lib/api/amplenote.js` guard all `app.*` calls before invocation.
- **Non-destructive Amplenote API usage.** The plugin only calls `alert`, `prompt`, `createNote`, `insertNoteContent`, and `navigate`; it never deletes or overwrites existing notes.
- **Dependency audit clean for runtime.** `anp-32-critic-reviewer` bundles zero third-party runtime packages (`npm audit --omit=dev`: `0` vulnerabilities). Root `npm audit` reports `19` moderate advisories in dev-only dependencies (`0` high, `0` critical).
