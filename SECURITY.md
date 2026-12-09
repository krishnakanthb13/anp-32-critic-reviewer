# Security Audit — Critic Reviewer (`anp-32-critic-reviewer`)

**Date**: 2026-12-09
**Status**: Reviewed after the ds.md remediation pass
**Scope**: `critic-reviewer.js`, `lib/**/*.js`, `build/critic-reviewer.compiled.js`

## Summary

| Severity    | Count |
| ----------- | ----- |
| 🔴 Critical | 0     |
| 🟡 Warning  | 0     |
| 🟢 Passed   | 18    |

## Findings

### 🔴 Critical
None.

### 🟡 Warning
None.

### 🟢 Passed
- **No hardcoded secrets.** Scanned all source files and `build/critic-reviewer.compiled.js` for API keys, tokens, and long literal strings — only static Gemini config constants (`HARM_CATEGORY_*`, `BLOCK_MEDIUM_AND_ABOVE`, model ids) matched.
- **Settings-driven API key handling.** `getApiKey()` in `lib/api/amplenote.js` reads `app?.settings?.[SETTING_API_KEY]` and validates it is a non-empty string before use.
- **API key transmitted in header, not URL.** `generateContent()` passes the key in the `x-goog-api-key` request header rather than a `?key=` query parameter.
- **No secret logging or leakage.** Zero `console.*` calls and zero `process.env` / `.env` reads exist in the plugin source. The final safety-net wrapper swallows alert failures without logging secrets.
- **No `eval()` or dynamic code loading.** No `eval()`, `new Function()`, `require()`, or dynamic `import()` calls appear anywhere in the plugin or bundle.
- **No HTML / DOM XSS sinks.** No `innerHTML`, `outerHTML`, `document.write`, `insertAdjacentHTML`, or HTML string templates exist; output is strictly markdown and plain text.
- **User topic input sanitized and bounded.** `resolveTopic()` sanitizes both dropdown and custom text inputs via `sanitizeInline()` (`TOPIC_MAX_LENGTH = 200`), stripping invisible, control, and bidi characters. Both `sanitizeInline()` and `buildInputNotices()` measure and truncate on code-point boundaries.
- **Prompt & Markdown injection containment.** `buildCriticPrompt()` strips angle brackets from the topic and wraps it in `<topic>` tags with explicit instructions to treat the tagged text strictly as subject matter. `formatCriticNote()` escapes metadata values (`topic`, `model`) via `escapeMarkdownInline()`.
- **Model id allowlist.** `resolveModel()` validates the selected model against the non-legacy `GEMINI_MODELS` catalog before it is interpolated into the request URL (additionally guarded by `encodeURIComponent(model)`). `GEMINI_FLASH_LITE_CHAIN` is derived from the same catalog so it cannot drift.
- **Upstream errors sanitized.** `describeError()`, `classifyEmptyResponse()`, and `alertFailure()` sanitize and cap upstream error/block strings at `ERROR_MESSAGE_MAX_LENGTH` (`300`). A concrete block reason now takes precedence over generic 401/403 copy.
- **HTTPS request URL enforced before send.** `assertHttpsUrl()` rejects any non-HTTPS or malformed request URL before `fetch` is called.
- **Redirect guard (defense-in-depth).** `assertSecureResponseUrl()` blocks reading a body when the followed redirect chain ends off `https:`. Because `fetch` follows redirects, this is intentionally documented as post-fetch defense-in-depth rather than prevention.
- **Bounded network calls.** `generateContent()` wraps the request in a guarded `AbortController` timeout (`45,000 ms` default) and bounds the `response.json()` read with `withTimeout()`; both timers are cleared in `finally`. `generateContentWithRetry()` additionally enforces a `GEMINI_TOTAL_TIMEOUT_MS` (`90,000 ms`) deadline across all models.
- **Rate-limit backoff is bounded.** A `429` `Retry-After` header is honored via `parseRetryAfter()`, clamped to `GEMINI_MAX_RETRY_DELAY_MS` (`15,000 ms`), preventing unbounded waits.
- **Validated & transactional Amplenote API boundaries.** `requireAppMethod()` and `assertNoteUuid()` guard all `app.*` calls before invocation; `deleteNote()` is only used to roll back a newly created empty note if `insertNoteContent()` fails — existing notes are never deleted or overwritten.
- **Robust prompt-value handling.** `toBoolean()` and `normalizePromptResult()` in `lib/utils/coerce.js` prevent `Boolean("false") === true` flips and avoid misreading a valid object-shaped `app.prompt` response as a cancellation.
- **Zero runtime third-party dependencies.** The bundle contains only first-party modules; no external packages are imported at runtime.

## Operational note

The `GEMINI_MODELS` ids are configuration data (shared with the staging catalog) and must be verified against `GET https://generativelanguage.googleapis.com/v1beta/models` before production use. An invalid id is tried once and then skipped by the fallback chain, so a stale catalog degrades to an explicit "generation failed" alert rather than a silent misconfiguration.
