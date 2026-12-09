# Release Notes: Critic Reviewer Plugin

## v0.0.10 (2026-12-09)

**Initial Open-Source Release, Modular Architecture & Hardening**

This release brings the modular **Critic Reviewer** plugin (`anp-32-critic-reviewer`) to Amplenote, generating AI-powered critical reviews and devil's advocate analyses with Google Gemini under `-reports/-critics`.

- **1-Click Install**: [Amplenote Plugin Directory](https://www.amplenote.com/plugins/geWbC3Cpfacy3Z2G6odvBELW)
- **Video Walkthrough**: [Watch on YouTube](https://youtu.be/-jxzHoPgcd0)

### 🚀 New Features

- **AI Critic Reviewer (`appOption`)**: Prompts for a Gemini model variant, critic topic (dropdown or custom override), and three review style options (`Keep It Simple`, `Brainstorm the Details`, `Multi-level Explanation`), then creates and opens a timestamped note tagged `-reports/-critics`.
- **Guided Topic Selection & Custom Override**: Includes `Random Topic` (resolves to a concrete topic from the built-in 19-topic pool), 19 curated debate/analysis topics (`The Value of Remote Work`, `AI in Daily Life`, `Social Media Addiction`, `Electric Vehicles`, `Online Privacy`, `Fast Fashion`, `Renewable Energy`, `Universal Healthcare`, `Online Education`, `Productivity Tools`, `Cryptocurrency and Decentralization`, `Four-Day Workweek`, `Universal Basic Income`, `Gene Editing and CRISPR`, `Nuclear Energy`, `Gig Economy`, `Algorithmic Content Curation`, `Smart Cities and Surveillance`, `Space Colonization`), and `Custom…` paired with a 200-character `Custom Topic` override.
- **Active Gemini Model Picker**: Offers `gemini-3.1-flash-lite` (Recommended, default), `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-3.8-flash`, and `gemini-3-flash-preview`, while filtering out legacy/retired entries.

### ⚡ Improvements

- **Direct REST Client & Bounded Retry**: Replaced dynamic CDN SDK imports with a zero-dependency `fetch` client (`lib/api/gemini.js`) featuring a shared `90,000 ms` deadline (`GEMINI_TOTAL_TIMEOUT_MS`), `45,000 ms` per-attempt timeout with bounded `response.json()` reads, `Retry-After` support on `429`, `Accept: application/json`, and derived Flash Lite fallback (`GEMINI_FLASH_LITE_CHAIN`).
- **Truncation Transparency**: Added `applyFinishReason()` so partial responses cut short by `MAX_TOKENS`, `SAFETY`, or `RECITATION` include a visible `"review may be incomplete"` note rather than failing silently.
- **Upfront Input Notices**: `buildInputNotices()` surfaces custom-topic truncation (`> 200` characters) in the start alert before spending a Gemini API call.

### 🐛 Bug Fixes

- **Prompt & Coercion Hardening**: Added `lib/utils/coerce.js` (`toBoolean()`, `normalizePromptResult()`) so string checkbox values (`"false"`, `"0"`, `"off"`) and object/primitive `app.prompt` returns are handled accurately, and wrapped `runCriticReview()` in a safety-net error handler.
- **Prompt Injection & Sanitization**: Wrapped topics in `<topic>` tags (with angle brackets stripped) in `buildCriticPrompt()`, fell back to a concrete random pool topic on empty input, and updated `sanitizeInline()` to measure and truncate on Unicode code points.
- **Transport & Error Ordering**: Added pre-fetch `assertHttpsUrl()` validation, kept post-fetch `assertSecureResponseUrl()` as defense-in-depth, and prioritized `promptFeedback.blockReason` ahead of generic `401`/`403` messaging in `describeError()`.
- **Host Boundary Guards**: Guarded all `app.*` calls via `requireAppMethod()` and `assertNoteUuid()`, and treated `app.navigate(...) === false` as a failure.

### 📚 Documentation

- **Full Documentation Suite**: Added [README.md](README.md), [CODE_DOCUMENTATION.md](CODE_DOCUMENTATION.md), [DESIGN_PHILOSOPHY.md](DESIGN_PHILOSOPHY.md), [SECURITY.md](SECURITY.md) (0 critical, 0 warning), and [ds.md](ds.md) audit remediation report.
- **Release & Video Assets**: Added GPL v3 [LICENSE](LICENSE), [RELEASE_NOTES.md](RELEASE_NOTES.md), [SOCIAL_MEDIA.md](SOCIAL_MEDIA.md), and [youtube/PREP.md](youtube/PREP.md).

### 🏗️ Infrastructure & Maintenance

- **Test Suite & Reports**: Added 5 Jest ESM suites (**60/60 tests passing**) under `test/` with generated reports (`test/critic-reviewer.test.{md,txt,log}`).
- **Build & Tooling**: Compiled `build/critic-reviewer.compiled.js` (`24,490` bytes, IIFE format) via `node esbuild.js 32`, with ESLint and Prettier passing cleanly across sources and tests.
