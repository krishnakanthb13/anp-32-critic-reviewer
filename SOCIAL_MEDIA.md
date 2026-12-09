# Social Media Release Drafts

## Title
Released: Critic Reviewer v0.0.10

## LinkedIn
Just shipped Critic Reviewer v0.0.10 for Amplenote, an open-source plugin for generating AI-powered critical reviews and devil's advocate analyses with Google Gemini.

Instead of typing prompts from scratch every time you want to stress-test an idea, Critic Reviewer v0.0.10 gives you a fast, structured workflow inside Amplenote:

1. Guided Topic Selection & Custom Override:
- Pick from 19 built-in debate and analysis topics (The Value of Remote Work, AI in Daily Life, Online Privacy, Renewable Energy, Nuclear Energy, and more).
- Choose Random Topic to have the plugin pick a concrete topic from the pool automatically.
- Or enter a Custom Topic (up to 200 characters) to override the dropdown for your own thesis, decision, or strategy.

2. Flexible Depth & Model Choice:
- Choose from active Gemini models (defaulting to Gemini 3.1 Flash Lite) and toggle Keep It Simple, Brainstorm the Details, or Multi-level Explanation.
- Every critique is saved to a timestamped note tagged -reports/-critics with a metadata footer recording the topic, timestamp, model used, and selected options.

Under the hood, v0.0.10 uses a modular ESM architecture with a zero-dependency Gemini REST client, a 90-second bounded retry deadline with Retry-After support and Flash Lite fallback, visible truncation notices if a reply is cut short, and 60 passing Jest tests.

Explore the source code, architecture docs, and compiled bundle on GitHub:
https://github.com/krishnakanthb13/anp-32-critic-reviewer

1-Click Install:
https://www.amplenote.com/plugins/geWbC3Cpfacy3Z2G6odvBELW

Watch the walkthrough video:
https://youtu.be/-jxzHoPgcd0

#OpenSource #Dev #Update #Amplenote #Productivity #PKM #JavaScript #GeminiAI

---

## Twitter/X
Critic Reviewer v0.0.10 for Amplenote 🔍

Gemini devil's advocate reviews with 19 topics & custom input.

Install: https://www.amplenote.com/plugins/geWbC3Cpfacy3Z2G6odvBELW
Video: https://youtu.be/-jxzHoPgcd0
Code: https://github.com/krishnakanthb13/anp-32-critic-reviewer

---

## Bluesky
Critic Reviewer v0.0.10 for Amplenote is live! Gemini devil's advocate reviews with 19 topics & custom input.

Install: https://www.amplenote.com/plugins/geWbC3Cpfacy3Z2G6odvBELW
Video: https://youtu.be/-jxzHoPgcd0
Code: https://github.com/krishnakanthb13/anp-32-critic-reviewer #OpenSource

---

## Mastodon
Just released Critic Reviewer v0.0.10 for Amplenote! 🔍

- 19 curated debate/analysis topics, concrete Random Topic selection, plus custom topic override
- Active Gemini model picker with bounded 90s retry deadline, Retry-After support, and Flash Lite fallback
- Keep It Simple, Brainstorm the Details, and Multi-level Explanation toggles
- Saves formatted critiques under -reports/-critics with a provenance footer

GitHub: https://github.com/krishnakanthb13/anp-32-critic-reviewer
Install: https://www.amplenote.com/plugins/geWbC3Cpfacy3Z2G6odvBELW
Video: https://youtu.be/-jxzHoPgcd0

#OpenSource #Amplenote #PKM #JavaScript #GeminiAI

---

## Reddit
**Suggested Subreddits:** `r/Amplenote`, `r/NoteTaking`, `r/PKM`, `r/Productivity`, `r/javascript`, `r/SideProject`

**Suggested Title:** Critic Reviewer v0.0.10 — AI Devil's Advocate & Critical Review Plugin for Amplenote (Open Source)

Hey everyone! I just released **Critic Reviewer v0.0.10** (`anp-32-critic-reviewer`), an open-source Amplenote plugin that stress-tests ideas, policies, and decisions using Google Gemini.

### What it does
Invoke **AI Critic Reviewer** from App Options, and it prompts you for:
- **Gemini Model**: `gemini-3.1-flash-lite` (default), `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-3.8-flash`, or `gemini-3-flash-preview`.
- **Critic Topic**: 19 built-in topics (e.g., *The Value of Remote Work*, *AI in Daily Life*, *Online Privacy*, *Four-Day Workweek*, *Nuclear Energy*), **Random Topic** (picks a concrete topic from the pool), or **Custom…** paired with a **Custom Topic** text override.
- **Review Style Toggles**: *Keep It Simple*, *Brainstorm the Details*, and *Multi-level Explanation*.

It generates a structured devil's advocate analysis (logical, ethical, strategic, and practical weaknesses + how to defend or strengthen them), creates a timestamped note tagged `-reports/-critics`, and opens it right away.

### Under the hood
- **Zero-dependency Gemini REST client**: Replaced dynamic CDN imports with direct `fetch` calls, a shared 90s retry deadline, `Retry-After` handling on `429`, and automatic fallback across Flash Lite models.
- **Host boundary hardening**: Normalizes `app.prompt` checkbox strings (`"false"`, `"0"`, `"off"` → `false`) and object/array shapes, appends a visible warning if Gemini truncates output (`MAX_TOKENS`/`SAFETY`), and sanitizes user inputs before wrapping them in `<topic>` tags.
- **Tested & documented**: 5 Jest suites (60 tests), ESLint/Prettier clean, and GPL v3 licensed.

1-Click Install: https://www.amplenote.com/plugins/geWbC3Cpfacy3Z2G6odvBELW
Video walkthrough: https://youtu.be/-jxzHoPgcd0
GitHub repo & compiled bundle: https://github.com/krishnakanthb13/anp-32-critic-reviewer
