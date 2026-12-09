# Code Audit & Remediation — `anp-32-critic-reviewer`

**Status:** ✅ **COMPLETED** — all findings addressed.
**Original audit date:** 2026-12-09
**Remediation date:** 2026-12-09
**Scope:** `critic-reviewer.js`, `lib/**/*.js`, `test/**`, `build/critic-reviewer.compiled.js`, docs

---

## Verification (post-remediation)

| Check | Result |
| :--- | :--- |
| Jest (`anp-32-critic-reviewer/test`) | ✅ **5 suites / 60 tests pass** (was 38) |
| `eslint` (`critic-reviewer.js` + `lib/`) | ✅ clean |
| `prettier --check` (entry, `lib/**`, `test/**`) | ✅ clean |
| Bundle rebuilt (`node esbuild.js 32`) | ✅ `build/critic-reviewer.compiled.js` (~24 KB, was ~19 KB) |
| Bundle ↔ source sync | ✅ new symbols present (`toBoolean`, `normalizePromptResult`, `parseRetryAfter`, `GEMINI_TOTAL_TIMEOUT_MS`, `assertHttpsUrl`, `applyFinishReason`) |
| Test records (`*.log`, `*.md`, `*.txt`) | ✅ kept + refreshed to the 60-test run |

---

## Remediation status

| # | Severity | Finding | Status | Resolution |
| :- | :--- | :--- | :--- | :--- |
| 1 | 🔴 High | Synthetic/unverified model IDs | ✅ Fixed (verify note) | Fallback chain derived from non-legacy catalog; legacy IDs rejected; docs require live verification |
| 2 | 🟠 Medium | Truncated generations saved silently | ✅ Fixed | Visible "_review may be incomplete_" note appended on `MAX_TOKENS`/`SAFETY`/`RECITATION` |
| 3 | 🟠 Medium | `Boolean()` checkbox trap | ✅ Fixed | New `toBoolean()` parser (string-safe) |
| 4 | 🟠 Medium | Non-array prompt result treated as cancel | ✅ Fixed | New `normalizePromptResult()` (array/object/primitive; only `null` cancels) |
| 5 | 🟠 Medium | Unbounded retry budget (~4.5 min) | ✅ Fixed | `GEMINI_TOTAL_TIMEOUT_MS` (90 s) deadline + per-attempt timeout clamp |
| 6 | 🟡 Low | UTF-16 vs code-point sanitize mismatch | ✅ Fixed | `sanitizeInline()` measures/truncates on code points |
| 7 | 🟡 Low | `AbortController` outside `try/finally` | ✅ Fixed | Guarded construction, cleared in `finally`, bounded body read via `withTimeout()` |
| 8 | 🟡 Low | Post-hoc HTTPS redirect guard | ✅ Mitigated + documented | Request URL enforced via `assertHttpsUrl()`; redirect guard documented as defense-in-depth |
| 9 | 🟡 Low | `describeError` hides block reason on 403 | ✅ Fixed | Block reason checked before 401/403 |
| 10 | 🟡 Low | Unwrapped `alert` → unhandled rejection | ✅ Fixed | `runCriticReview()` safety-net wrapper |
| 11 | 🟡 Low | Literal "Random Topic" prompt fallback | ✅ Fixed | Empty topic falls back to a concrete random pool topic |
| 12 | 🟢 Info | Generated test artifacts committed | ✅ Addressed (kept) | Records retained and refreshed to the current 60-test run; `.gitignore` intentionally skipped per request |
| 13 | 🟢 Info | Test coverage gaps | ✅ Fixed | Added 22 tests (38 → 60) |
| 14 | 🟢 Info | Minor (collision, `Retry-After`, metadata) | ✅ Addressed | `Retry-After` honored; README collision claim corrected; `Accept` header added; rest documented |

---

## Detailed changes

### 1. Model catalog (`lib/constants.js`)
- `GEMINI_FLASH_LITE_CHAIN` is now **derived** from `GEMINI_MODELS` (non-legacy, `flash-lite` entries) with a default fallback, so it can never drift from the catalog.
- `resolveModel()` now **rejects legacy** entries (`legacy: true`) in addition to unknown IDs.
- README/SECURITY now explicitly state that IDs are staging configuration data and must be verified against `GET /v1beta/models` before shipping.

### 2. Truncation transparency (`lib/api/gemini.js`)
- Added `applyFinishReason(text, finishReason)`: when partial text exists and `finishReason` is `MAX_TOKENS`/`SAFETY`/`RECITATION`, a visible blockquote note is appended instead of silently returning a cut-off critique.

### 3. Checkbox coercion (`lib/utils/coerce.js`, `lib/features/criticReview.js`)
- New `toBoolean()` treats `"false"`, `"0"`, `"off"`, `""`, `"no"`, `"unchecked"` as `false`; `"true"`, `"1"`, `"on"`, `"yes"`, `"checked"` as `true`; unknown non-empty labels (e.g., a host echoing the label) as `true`.
- `collectOptions()` now uses `toBoolean()` for all three flags.

### 4. Prompt-result shape (`lib/utils/coerce.js`, `lib/features/criticReview.js`)
- New `normalizePromptResult(result, inputs)` handles arrays, label-keyed objects (with positional fallback), and lone primitives; returns `null` **only** for a real cancellation.
- `collectOptions()` builds the `inputs` array once and normalizes the response against it.

### 5. Bounded retry (`lib/api/gemini.js`, `lib/constants.js`)
- New `GEMINI_TOTAL_TIMEOUT_MS = 90000`, `GEMINI_MAX_RETRY_DELAY_MS = 15000`.
- `generateContentWithRetry()` tracks a shared deadline, clamps each attempt's `timeoutMs` to the remaining budget, and stops cleanly with a timeout error when exhausted.
- `429` responses now honor `Retry-After` (via `parseRetryAfter()`, clamped) when computing backoff.

### 6. Sanitizer units (`lib/utils/security.js`)
- `sanitizeInline()` converts to code points once and uses that count for both the bounds check and truncation, so astral characters (emoji) are not over-truncated.

### 7. Abort handling (`lib/api/gemini.js`)
- `AbortController` is created only when available and always cleared in `finally`.
- The response body read is bounded by `withTimeout(response.json(), remaining, …)`, so a runtime that ignores abort mid-body cannot hang the request.

### 8. Transport hardening (`lib/utils/security.js`, `lib/api/gemini.js`)
- Added `assertHttpsUrl(url)`, called before `fetch` in `generateContent()`.
- `assertSecureResponseUrl()` remains a documented post-fetch defense-in-depth check (fetch has already followed redirects).

### 9. Error ordering (`lib/api/gemini.js`)
- `describeError()` now reports a concrete `promptFeedback.blockReason` before the generic 401/403 API-key message.

### 10. Unhandled rejections (`lib/features/criticReview.js`)
- `runCriticReview()` is now a thin safety net around `runCriticReviewFlow()`; it catches any escaped error and makes a best-effort sanitized alert, swallowing a failing alert.

### 11. Prompt fallback (`lib/constants.js`)
- `buildCriticPrompt()` falls back to `pickRandomTopic(random)` (injectable for tests) when the cleaned topic is empty, never the literal `"Random Topic"`.

### 12. Test records retained and refreshed
- Kept `test/critic-reviewer.test.log`, `test/critic-reviewer.test.md`, and `test/critic-reviewer.test.txt` in the repo.
- Regenerated the `.log` from a real `--verbose` run and updated `.md`/`.txt` to the current **60-test / 5-suite** result (constants 15, gemini 13, utils 14, amplenote 8, critic-reviewer 10).
- No `.gitignore` was added (skipped per request).

### 14. Minor items
- `Retry-After` honored (`parseRetryAfter()`).
- `Accept: application/json` request header added.
- README "never collide" corrected to "runs more than one second apart never share a title".
- Metadata topic interpolation left as-is: topics are single-line after `sanitizeInline()`, so a mid-line `>` cannot start a new blockquote.

---

## Tests added (38 → 60)

- **`test/constants.test.js`**: legacy-model rejection, derived-chain integrity, concrete-topic prompt fallback.
- **`test/gemini.test.js`**: truncation note for `MAX_TOKENS`, block-reason-vs-403 ordering, `parseRetryAfter` (seconds/date/garbage/cap), aborted-fetch timeout, stalled-body timeout, retry-on-500-then-success, empty-response retry/fallback.
- **`test/utils.test.js`**: astral-character sanitize, `assertHttpsUrl`, `toBoolean` (booleans/numbers/strings/unknown labels), `normalizePromptResult` (arrays/null/label objects/index objects/primitive).
- **`test/critic-reviewer.test.js`**: string checkbox parsing, label-keyed object result, truncation note in saved markdown, note-creation failure, content-insert failure, navigation failure.

The empty-topic `buildCriticPrompt` assertions were updated to reflect the concrete random fallback.

---

## Files changed

| File | Change |
| :--- | :--- |
| `lib/constants.js` | Derived chain, legacy filter, retry/deadline constants, random prompt fallback |
| `lib/api/gemini.js` | Truncation note, error ordering, abort guard + body timeout, HTTPS check, `Retry-After`, total deadline, `Accept` header |
| `lib/utils/security.js` | Code-point sanitize, `assertHttpsUrl` |
| `lib/utils/coerce.js` | **New** — `toBoolean`, `normalizePromptResult` |
| `lib/features/criticReview.js` | Coercion-aware `collectOptions`, safety-net wrapper |
| `test/constants.test.js` | New/updated tests |
| `test/gemini.test.js` | New tests |
| `test/utils.test.js` | New tests |
| `test/critic-reviewer.test.js` | New tests |
| `build/critic-reviewer.compiled.js` | Rebuilt |
| `README.md` | Behavior, model-catalog warning, test/bundle counts |
| `CODE_DOCUMENTATION.md` | Module specs updated |
| `DESIGN_PHILOSOPHY.md` | Boundary/timeout/coercion notes |
| `SECURITY.md` | Re-audited (18 passed) |
| `test/critic-reviewer.test.{log,md,txt}` | Refreshed to the current 60-test run |
| `ds.md` | This completion report |

---

## Accepted / residual notes

1. **Model IDs still require live verification.** They cannot be validated offline; the code now degrades safely (tries once, skips, then alerts) and the docs call out the verification step. If this catalog is meant to be real, update it from `GET /v1beta/models`.
2. **Redirect guard is inherently post-hoc.** With `fetch` following redirects, the guard can only stop reading an insecure final response body; `assertHttpsUrl()` now prevents starting on a non-HTTPS URL. This is documented rather than over-engineered to a fragile `redirect: "manual"` flow.
3. **Same-second title collision** remains theoretically possible (requires two full runs within one second). Documented; not a correctness or data-loss issue.

---

## Verification commands

```powershell
# Tests
$env:NODE_OPTIONS="--experimental-vm-modules"; node node_modules/jest/bin/jest.js anp-32-critic-reviewer/test --silent
# → Test Suites: 5 passed; Tests: 60 passed

# Lint / format
npx eslint "anp-32-critic-reviewer/critic-reviewer.js" "anp-32-critic-reviewer/lib/"
npx prettier --check "anp-32-critic-reviewer/critic-reviewer.js" "anp-32-critic-reviewer/lib/**/*.js" "anp-32-critic-reviewer/test/**/*.js"

# Bundle
node esbuild.js 32
```

---

## Cross-Plugin Sync Pass (2026-12-09 · `v0.0.11`–`v0.0.15`)

Aligned `anp-32-critic-reviewer` with code-point notice counting, 504 fast-failover, Markdown metadata escaping, non-blocking progress, orphan-note rollback, and local package tooling:

- **Validation & Gemini Fixes (`v0.0.11`):**
  - Fixed UTF-16 `.length` vs Unicode code-point mismatch in `buildInputNotices()` (`lib/constants.js`): now counts `Array.from(sanitizeInline(custom, Number.MAX_SAFE_INTEGER)).length` so 101–200 astral emojis no longer trigger false truncation warnings.
  - Added `504` fast-failover in `generateContentWithRetry()` (`lib/api/gemini.js`) so timeouts advance immediately to the next fallback model instead of re-waiting on the stalled model.
- **Markdown Security (`v0.0.11`–`v0.0.12`):**
  - Added `escapeMarkdownInline()` in `lib/utils/security.js` and applied it to `topic` and `model` in `formatCriticNote()` (`lib/features/criticReview.js`).
- **UX, Packaging & Verification (`v0.0.11`–`v0.0.15`):**
  - Added non-blocking `setStatus()` in `lib/api/amplenote.js` and `criticReview.js` (replacing the modal `STATUS_MESSAGES.started` alert while still surfacing `options.notices` when present), `encodeURIComponent(safeUuid)` in `openNote`, and transactional `deleteNote()` rollback on `insertNoteContent` failure.
  - Added local `package.json` with scoped `build` and `test` scripts.
  - Verified **5 suites / 61 tests passing** (including astral emoji code-point regression test), ESLint clean, `build/critic-reviewer.compiled.js` rebuilt, and `README.md`, `CODE_DOCUMENTATION.md`, `SECURITY.md`, and `test/critic-reviewer.test.{log,md,txt}` updated.

### Sync Checklist (Phases 1–3)

#### Phase 1: Critical Reliability & Bug Fixes (Completed)
- [x] **`anp-30`**: Add `warrantsModelFallback` (404 & 400 "not found/supported") to `lib/api/gemini.js`.
- [x] **`anp-30` & `anp-31`**: Add `GEMINI_TOTAL_TIMEOUT_MS` / `totalBudgetMs` (90s) deadline + `Math.min(perAttemptTimeoutMs, remaining)` to `generateContentWithRetry`.
- [x] **`anp-30` & `anp-33`**: Add `part?.thought !== true` filter to `extractText` in `lib/api/gemini.js`.
- [x] **`anp-30` & `anp-33`**: Log `${modelUsed} (fallback from ${options.model})` in the note footer when fallback occurs.
- [x] **`anp-32`**: Fix `buildInputNotices` to count `Array.from(sanitizeInline(custom, Number.MAX_SAFE_INTEGER)).length` instead of UTF-16 `.length`.

#### Phase 2: Transport, Security & Coercion Parity (Completed)
- [x] **`anp-30`, `anp-31`, `anp-33`**: Port `withTimeout(response.json(), remaining)` and `parseRetryAfter` (429 `Retry-After` header) from `anp-32`.
- [x] **`anp-30`, `anp-31`, `anp-32`**: Exclude `504` from same-model retry so timeouts advance immediately to the next model (from `anp-33`).
- [x] **`anp-30`, `anp-31`, `anp-33`**: Port `lib/utils/coerce.js` (`normalizePromptResult` + `toBoolean`) and `requireAppMethod` + `assertHttpsUrl` from `anp-32`.
- [x] **`anp-30` & `anp-33`**: Add `<topic>` tag wrapping + `<>` stripping + anti-injection instruction to prompt builders (from `anp-31`/`anp-32`).
- [x] **`anp-30`, `anp-31`, `anp-32`**: Standardize Markdown escaping (`escapeMarkdownInline` in `anp-30`/`anp-32`/`anp-33`, and `escapeMarkdown(safeModel)` in `anp-31`).

#### Phase 3: UX & Workspace Polish (Completed)
- [x] **`anp-30`, `anp-31`, `anp-32`**: Replace blocking modal `alert(STATUS_MESSAGES.started)` with non-blocking `setStatus(app, ...)` and add `deleteNote` rollback on failed `insertNoteContent` (from `anp-33`).
- [x] **`anp-30`, `anp-31`, `anp-32`**: Add `encodeURIComponent(safeUuid)` in `openNote` (from `anp-33`).
- [x] **`anp-33`**: Remove `console.error` from `amplenote.js` for zero-console parity.
- [x] **`anp-31`, `anp-32`, `anp-33`**: Add local `package.json` (matching `anp-30`) so `npm test` / `npm run build` work cleanly per folder.
- [x] **All 4**: Update docs (`CODE_DOCUMENTATION.md`, `SECURITY.md`, `README.md`, `DESIGN_PHILOSOPHY.md`), test logs/reports (`.test.{log,md,txt}`), and compiled bundles (`build/*.compiled.js`).
