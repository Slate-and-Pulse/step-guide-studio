# Step Guide Studio

**A local-first, offline step-by-step guide & interactive walkthrough studio - turn screenshots, code steps, and diagrams into polished SOPs and single-file clickable HTML demos with zero cloud uploads.**

> Status: **Phase 1 MVP Complete & Verified** (18 unit/CLI tests + headless Chromium Playwright E2E passing).

## Quickstart (Run Locally)

```bash
mise exec -- npm install
mise exec -- npm run build
python3 -m http.server 8080 -d dist/web
# Open http://localhost:8080
```

Run the full test suite (build, strict TypeScript check, unit/CLI tests, and Playwright E2E):

```bash
mise exec -- npm run test:all
```

## Documentation Map

| Document | Purpose |
| :--- | :--- |
| **[DEVELOPMENT.md](DEVELOPMENT.md)** | Local dev loop, test commands, and `$0` PWA deployment guide (GitHub Pages / Cloudflare Pages + custom domain) |
| **[docs/ARCHITECTURE_AND_STRATEGY.md](docs/ARCHITECTURE_AND_STRATEGY.md)** | Confirmed strategy, `.stepguide` Schema v1, destructive redaction architecture, AI assist design, and Phase 1-3 roadmap |
| **[docs/PRODUCT_BRIEF.md](docs/PRODUCT_BRIEF.md)** | Original product thesis, target buyers, and competitive positioning |
| **[docs/audits/phase1_mvp_handoff.md](docs/audits/phase1_mvp_handoff.md)** | Phase 1 handoff status, domain recommendations, and prioritized Phase 2 PWA backlog |
| **[skills/step-guide-studio/SKILL.md](skills/step-guide-studio/SKILL.md)** | Bundled AI agent skill for the zero-dependency `stepguide` CLI and Playwright recorder |

## Highlights
- **Privacy by default & destructive redaction:** Everything runs locally on your device. Redaction boxes (`pixelate`, `solid`, `blur`) are destructively baked into exported WebP/PNG pixels via offscreen `<canvas>` and verified by automated pixel-destruction and zero-network Playwright tests.
- **One offline `.html` file, two viewing modes:** Export a single self-contained HTML file (`viewer.js` = 44 KB) that works offline in any browser as both an **Interactive Click-Through Walkthrough** and a **Scrollable Printable Guide**, alongside clean Markdown and `.stepguide` JSON exports.
- **Bridging Humans & AI Agents:** Deterministic `.stepguide` v1 JSON (`0..10000` integer permille coordinates) + zero-dependency `stepguide` CLI (`dist/cli.js`) + `StepGuideRecorder` Playwright helper + `SKILL.md`.
- **Optional Zero-Backend AI Assist:** Core editing works 100% offline without AI. Optionally connect offline **Demo Mode**, BYOK (**Google Gemini**, **OpenAI**, **Anthropic**, **OpenRouter**), or local **Ollama** to polish step copy, rewrite for different audiences, or draft outlines.
