# Phase 1 MVP Handoff, Domain Recommendations & Next Steps

> Date: 2026-12-03 | Status: **Phase 1 MVP Complete & Verified** | Ready for initial Git commit, PWA icon/domain setup, and Phase 2 PWA Polish.

---

## 1. Phase 1 MVP Status Summary

All 5 Phase 1 milestones from [docs/ARCHITECTURE_AND_STRATEGY.md](../ARCHITECTURE_AND_STRATEGY.md) are built and verified:

| Area | Implemented Files | Verified Status |
| :--- | :--- | :--- |
| **Schema, Validator & Safe Markdown** | `src/core/schema.ts`, `src/core/validate.ts`, `src/core/safeMarkdown.ts`, `src/core/themes.ts`, `src/core/demos.ts` | Canonical `.stepguide` v1 JSON, `0..10000` integer permille coords, SVG allowlist sanitizer, token-efficient agent digest, 4 themes, 3 starter demos. |
| **Destructive Redaction Engine** | `src/media/redactPixels.ts`, `src/media/redactBaker.ts`, `src/media/imageCodec.ts` | Pure RGBA `pixelate`/`solid`/`blur` baking + browser offscreen `<canvas>` WebP encoder; mathematical pixel-destruction unit tests + Chromium canvas readback E2E verified. |
| **Standalone Offline HTML Viewer & Exporters** | `src/viewer/*`, `src/export/htmlExporter.ts`, `src/export/markdownExporter.ts` | `dist/viewer.js` (**44 KB**) + `dist/viewer.css` (**12 KB**). Interactive Tour Mode + Scrollable Printable Guide Mode, strict CSP (`default-src 'none'`), unbaked-redaction guard. |
| **Web Editor & Installable PWA** | `src/ui/*`, `src/web/*` | `dist/web/web.js` (**124 KB**). Paste/drop/tab-capture, hotspots/highlights/arrows/callouts/redactions, Replace Screenshot, 40-step Undo/Redo, `?src=` read-only viewer, IndexedDB autosave, versioned SW. |
| **Optional Zero-Backend AI Assist** | `src/ai/providers.ts`, `src/ai/guideAssist.ts`, `src/ui/AiAssistDialog.tsx` | Offline Demo Mode + BYOK Gemini / OpenAI / Anthropic / OpenRouter + Local Ollama (`Polish Step`, `Rewrite for Audience`, `Draft from Outline`). |
| **Agent CLI, Playwright Helper, Skill & CI** | `src/cli/stepguide.ts`, `src/cli/playwrightHelper.ts`, `skills/step-guide-studio/SKILL.md`, `.github/workflows/ci.yml`, `.github/workflows/pages.yml` | `dist/cli.js` (**79 KB**), Playwright DOM-to-permille recorder helper, agent skill, GitHub Actions CI + Pages deploy. |

### Latest Test Run
- `mise exec -- npm test`: **18/18 unit + CLI tests passed** (`esbuild` + strict `tsc --noEmit`).
- `mise exec -- npm run test:e2e`: **2/2 Playwright E2E tests passed** (Web Editor flows + exported standalone `.html` offline 0-network check, baked pixel verification, and interactive click-through tour completion).
- Zero em dashes across all docs, source, and tests.

---

## 2. Domain Recommendations for **Step Guide Studio**

Avoid `stepbook.*` (`stepbook.dev` already exists). Shortlist aligned with the **Step Guide Studio** brand and `.stepguide` format:

| Priority | Domain Candidate | Why It Fits | Best For |
| :--- | :--- | :--- | :--- |
| **1 (Top Pick)** | **`stepguidestudio.com`** | Exact 1:1 brand match, clearest trust signal for IT/MSP/business buyers, zero ambiguity. | Primary marketing + PWA host (`https://stepguidestudio.com`). |
| **2 (Short & Crisp)** | **`stepguide.app`** | Short, modern, clearly signals a local-first web/PWA tool; mirrors `.stepguide` extension. | Clean app URL (can redirect `stepguidestudio.com` -> `stepguide.app` or vice versa). |
| **3 (Compact)** | **`stepguide.studio`** | Exact brand match using `.studio` TLD; memorable and distinctive. | Creative/product positioning (check renewal pricing before buying `.studio`). |
| **4 (Dev/Agent Focus)** | **`stepguide.dev`** | Strong fit for the Human <-> AI / Playwright / CLI developer audience. | Docs/CLI focus (slightly narrower for non-technical IT/SOP buyers than `.com`/`.app`). |
| **5 (Short Alt)** | **`getstepguide.com`** | Classic indie SaaS/utility `.com` fallback if `stepguidestudio.com` is taken. | Pragmatic `.com` fallback. |

**Recommendation:** Check availability of **`stepguidestudio.com`** and **`stepguide.app`** first. For `$0` hosting, deploy `dist/web/` on **GitHub Pages** (already configured in `.github/workflows/pages.yml`) or **Cloudflare Pages**, and wire the custom domain via `CNAME` (see `DEVELOPMENT.md`).

---

## 3. Next Session Backlog (Phase 2: PWA Polish & Launch Readiness)

Pick these up in order when resuming:

1. **Initial Git Commit & Remote Push:**
   - Initialize first commit on `main`, push to GitHub, enable GitHub Pages (`Source: GitHub Actions`), and verify live CI + Pages deployment.
2. **PWA Icons & Installability Polish:**
   - Generate crisp brand logo + `192x192` / `512x512` PNG icons, add them to `src/web/manifest.webmanifest` and `esbuild.config.mjs`, and verify Chrome's native **Install Step Guide Studio** PWA badge.
3. **Stage Direct-Manipulation Upgrades:**
   - Allow dragging/resizing `highlight`, `redaction`, and `arrow` handles directly on `StageCanvas` (currently `hotspot` and `callout` are draggable, while rects/arrows are click-to-select & delete/redraw).
   - Add an in-app **Visual Guide** modal (reusing the `semantic_canvas` schematic-diagram onboarding pattern) and keyboard shortcut cheat sheet (`?`).
4. **Multi-Guide Local Library:**
   - Upgrade `src/web/localStore.ts` from single active workspace to a multi-guide IndexedDB library (create, switch, rename, delete, export/import `.stepguide` list inside the Library dialog).
5. **Custom Brand Kit & Zoom Loupe:**
   - Expose brand accent color picker, optional custom footer/logo, and `zoomLoupe` rendering in `StepMediaStage.tsx`.
6. **Phase 3 (Later):**
   - VS Code / Open VSX custom editor for `.stepguide` + native Language Model Tools (`#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, `#stepguideExport`), reusing the `semantic_canvas` extension host architecture.
