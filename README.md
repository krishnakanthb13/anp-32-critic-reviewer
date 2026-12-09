# anp-32-critic-reviewer

Amplenote plugin that generates AI-powered critical reviews and devil's advocate analyses using Google Gemini.

> 📄 **Technical details**: [CODE_DOCUMENTATION.md](CODE_DOCUMENTATION.md) · **Design rationale**: [DESIGN_PHILOSOPHY.md](DESIGN_PHILOSOPHY.md) · **Security audit**: [SECURITY.md](SECURITY.md)

| Command | Type | What it does |
| :--- | :--- | :--- |
| **AI Critic Reviewer** | `appOption` | Prompts for a Gemini model, topic (dropdown or custom topic), and review style options, then creates and opens a formatted critique note tagged `-reports/-critics`. |

## Quick Start & Install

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

## How It Works

### Topic Selection & Concrete Randomness
- Choosing a built-in topic uses it directly.
- Typing into **Custom Topic** overrides the topic dropdown.
- Choosing **Random Topic** (or selecting **Custom…** with a blank custom field) picks a concrete topic from the built-in 19-topic pool (`TOPIC_POOL`) rather than sending `"Random Topic"` literally to the model.
- The resolved topic is sent inside `<topic>` tags that the model is instructed to treat strictly as subject matter.
- Each generated note is titled `<Topic> — YYMMDD_HHMMSS` and tagged `-reports/-critics` so repeated runs on the same topic never collide.

### Reliability & Retry Fallback
Transient `429`, `5xx`, transport errors, and empty responses retry (`GEMINI_RETRY_ATTEMPTS = 2`, `800 ms` linear backoff) and fall back across `GEMINI_FLASH_LITE_CHAIN` (`gemini-3.1-flash-lite` → `gemini-3.5-flash-lite`); unknown or retired model ids (`404`, `400` "not found"/"not supported") advance to the next model immediately. Hard failures (`400`, `401`, `403`, safety blocks) abort immediately with a sanitized alert.

## Development & Verification

- **Entry point**: `critic-reviewer.js` (registers `appOption["AI Critic Reviewer"]`).
- **Modular structure (`lib/`)**:
  - `lib/constants.js` — Gemini model catalog, 19 built-in topics, prompt builder, and input notices.
  - `lib/features/criticReview.js` — End-to-end `runCriticReview` orchestration.
  - `lib/api/` (`amplenote.js`, `gemini.js`, `index.js`) — Isolated `app.*` wrappers and Gemini REST client with retries/fallback.
  - `lib/utils/` (`security.js`, `datetime.js`) — Pure sanitization, URL validation, and timestamping helpers.
- **Bundle**: `node esbuild.js 32` → outputs `build/critic-reviewer.compiled.js` (~19 KB)
- **Test**: `$env:NODE_OPTIONS="--experimental-vm-modules"; npx jest "anp-32-critic-reviewer/test" --verbose` (5 suites, 38 tests)
- **Lint & Format**: `npx prettier --check "anp-32-critic-reviewer/critic-reviewer.js" "anp-32-critic-reviewer/lib/**/*.js"` and `npx eslint "anp-32-critic-reviewer/critic-reviewer.js" "anp-32-critic-reviewer/lib/"`
