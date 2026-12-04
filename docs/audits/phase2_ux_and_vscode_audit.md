# Phase 2 Audit: UX, Readability, Agent Ergonomics & VS Code Readiness

> Date: 2026-12-04 | Status: **Audit Complete** | Orchestrator: Gemini 4 Neon (with parallel Flash audit passes)

This audit reviews Step Guide Studio Phase 1 across three surfaces:
1. **Standalone Viewer, Themes, Demos & Exporters** (the human reading experience, especially for agent-generated walkthroughs).
2. **Web Editor & PWA Shell** (direct manipulation, layout ergonomics, visual clarity, and local storage).
3. **Agent CLI, Skill & VS Code Extension Readiness** (standardized agent authoring and host abstractions for a VS Code custom editor + Language Model Tools).

---

## 1. Highest-Impact Findings (Prioritized)

### A. Viewer Readability, Contrast & Visual Polish (Human Reading Experience)

| Priority | Finding | Location |
| :--- | :--- | :--- |
| **P0** | **WCAG contrast failures on hotspots & checkmarks:** `.sg-hotspot-btn` and `.sg-hotspot-static` hardcode `#ffffff` text on `var(--sg-hotspot)` (`#facc15` yellow in `high-contrast` = **1.53:1**; `#fb7185` in `midnight-slate` = **2.69:1**). `.sg-check-done` / `.sg-complete-badge` hardcode `#ffffff` on `--sg-green` (`1.74:1` to `3.77:1`). Custom `brand.accentColor` overrides do not recompute `--sg-accent-contrast`. | `src/core/themes.ts`, `src/viewer/viewer.css` |
| **P0** | **Dark themes print invisible white text on white paper:** `@media print` only resets `.sg-topbar` and never resets `--sg-text`, `--sg-surface`, `--sg-border`, or `.sg-hotspot-tip` for print. Long code blocks also clip horizontally in print. | `src/viewer/viewer.css` |
| **P0** | **Distorted vector annotations (`preserveAspectRatio="none"`):** `<svg viewBox="0 0 10000 10000" preserveAspectRatio="none">` stretches highlight strokes, rounded corners, and arrowheads unevenly on 16:9 / portrait screenshots. | `src/viewer/StepMediaStage.tsx` |
| **P0** | **`zoomLoupe` annotations are ignored:** Validated in Schema v1 but never rendered in `StepMediaStage.tsx` or `StageCanvas.tsx`. | `src/viewer/StepMediaStage.tsx`, `src/ui/StageCanvas.tsx` |
| **P1** | **Edge clipping & contrast halos on screenshots:** `.sg-callout-badge` has no edge-clamping and clips at stage borders; `.sg-hotspot-tip` uses `white-space: nowrap` with no `max-width`; highlights/arrows lack outer contrast halos (e.g., Demo 1 Step 1 blue highlight on blue sidebar button). | `src/viewer/StepMediaStage.tsx`, `src/viewer/viewer.css`, `src/core/demos.ts` |
| **P1** | **Typography, prose measure & metadata hierarchy:** `.sg-md` spans ~125ch wide (fatiguing on `note` steps); `.sg-guide-title` can shrink smaller than `.sg-step-title` below 960px; `guide.author`, `guide.updatedAt`, and `step.metadata` (`source`, `selector`) are never surfaced; step pills are inconsistent (`Step 1` vs `1`). | `src/viewer/ViewerApp.tsx`, `src/viewer/viewer.css` |
| **P1** | **No responsive narrow-pane rules (crucial for VS Code split panes):** Zero `@media (max-width: ...)` rules in `viewer.css`; sticky header consumes ~120px on narrow panes; `.sg-tour-footer` overflows with 8+ steps. | `src/viewer/viewer.css` |
| **P1** | **Copy feedback & keyboard focus polish:** Clicking Copy gives no visible `"Copied"` state and lacks an `execCommand('copy')` fallback for `file://` or sandboxed webviews. Step transitions do not scroll the card top into view or manage focus (`Home`/`End` keys missing). | `src/viewer/ViewerApp.tsx`, `src/viewer/StepMediaStage.tsx` |
| **P2** | **Markdown & diagram edge cases:** `safeMarkdown.ts` does not parse `_italic_` (even though `markdownExporter.ts` emits it); `sanitizeSvgMarkup` should ensure `xmlns` for `data:image/svg+xml` `<img>` rendering; `.sg-diagram-img` over-scales narrow SVGs to 100% width; `markdownExporter.ts` drops `callout` annotations and skips SVG sanitization. | `src/core/safeMarkdown.ts`, `src/core/validate.ts`, `src/export/markdownExporter.ts` |

### B. Web Editor UX, Direct Manipulation & PWA Polish

| Priority | Finding | Location |
| :--- | :--- | :--- |
| **P0** | **Undo stack flooded on drag & typing + missing pointer capture:** Dragging a hotspot/callout pushes a history entry on every `pointermove` frame (40px = entire 40-entry stack wiped), and every keystroke in text fields pushes a snapshot. `moveDraft` lacks `setPointerCapture`, so releasing outside the stage leaves items stuck to the cursor. | `src/ui/StageCanvas.tsx`, `src/ui/EditorApp.tsx`, `src/ui/InspectorPanel.tsx` |
| **P0** | **Header & toolbar scroll off screen on desktop:** `.sg-app-shell` uses `min-height: 100dvh` instead of a viewport-locked desktop shell with independently scrolling sidebar, canvas, and inspector panes. | `src/ui/styles/app.css` |
| **P1** | **Incomplete direct manipulation & stale hotspot badges:** `highlight`, `redaction`, and `arrow` cannot be moved or resized on `StageCanvas` (only deleted and redrawn); new hotspots hardcode `stepBadge: String(stepNumber)` so reordering steps leaves stale numbers; deleting a step jumps back to Step 1 instead of the neighbor. | `src/ui/StageCanvas.tsx`, `src/ui/EditorApp.tsx` |
| **P1** | **Misleading toolbar & status/error feedback:** Color swatches stay enabled on tools that ignore them; image tools stay enabled on `note`/`code`/`diagram` steps; `aiBusy` and `bakingRedactions` collide (AI Polish shows `"Baking pixels..."`); dialog errors render behind the modal backdrop in a truncated status pill; sidebar pill reads `Redacted N` when unbaked (ambiguous vs `"Unbaked N"`). | `src/ui/EditorApp.tsx`, `src/ui/InspectorPanel.tsx`, `src/ui/StepSidebar.tsx` |
| **P1** | **Edit vs Preview parity & agent review:** `StageCanvas` omits `bodyMarkdown` on image steps and `callout` banners on image/code/diagram steps; opening a `.stepguide` silently discards `validateStepGuide` warnings; `step.metadata` and guide-level settings (`subtitle`, `author`, `defaultViewMode`, `brand`) have no editor UI. | `src/ui/StageCanvas.tsx`, `src/ui/EditorApp.tsx`, `src/ui/InspectorPanel.tsx` |
| **P1** | **PWA service worker & multi-guide safety:** `sw.js` caches unversioned paths while `index.html` requests `?v=...` without `{ ignoreSearch: true }`; `manifest.webmanifest` lacks `192x192` / `512x512` icons; `localStore.ts` only stores one active guide (loading a demo or file silently overwrites prior work); `?src=` failures fail silently and `"Open Editable Copy"` leaves `?src=` in the URL. | `src/web/sw.js`, `src/web/manifest.webmanifest`, `src/web/localStore.ts`, `src/web/webMain.tsx` |

### C. Agent CLI Ergonomics & VS Code Extension Readiness

| Priority | Finding | Location |
| :--- | :--- | :--- |
| **P0** | **`stepguide export-md` breaks on sidecar `.stepguide` files:** Unlike `export-html`, `export-md` does not call `resolveSidecarMediaForExport`, leaving broken relative image paths and zero exported assets. | `src/cli/stepguide.ts`, `src/export/markdownExporter.ts` |
| **P1** | **CLI authoring & inspection gaps for agents:** `inspect --compact` ignores `--no-compact` / lacks `--full` (stripping only `data:` URIs) and `--step <id>`; `add-step` lacks `--callout` (`info`/`tip`/`warning`), `--code-file`, `--note-file`, and inline `--svg`; `edit --ops` cannot update `callout`/`codeBlock`/`diagramSvg`/`annotations`/`frameStyle` or reorder steps. | `src/cli/stepguide.ts`, `src/core/validate.ts` |
| **P1** | **Host abstraction needed before VS Code extension:** `EditorApp.tsx` and `ViewerApp.tsx` directly access `localStore.ts` (IndexedDB), `document.documentElement` theming, `fetch('./viewer.js')`, `<a download>`, `navigator.clipboard`, `window.print()`, `getDisplayMedia()`, and `localStorage` AI keys. Introducing a thin `StudioHostAdapter` interface allows the exact same Preact UI to run cleanly inside both the PWA and a VS Code `CustomTextEditorProvider` webview. | `src/ui/EditorApp.tsx`, `src/viewer/ViewerApp.tsx`, `src/ai/providers.ts` |
| **P1** | **Build target for VS Code extension:** `esbuild.config.mjs` needs `extensionConfig` (`dist/extension.cjs`, CommonJS because root `package.json` is `"type": "module"`, `external: ['vscode']`) and `webviewConfig` (`dist/vscode/webview.js`), plus `package.json` VS Code manifest (`customEditors`, `commands`, `languageModelTools`). | `esbuild.config.mjs`, `package.json` |

---

## 2. Recommended Phase 2 Execution Plan

### Track 1: UX, Readability & Agent Ergonomics Polish (Web Editor + Standalone Viewer + CLI)
1. **Viewer Readability & Theme Overhaul (`src/core/themes.ts`, `src/viewer/*`, `src/core/safeMarkdown.ts`, `src/core/demos.ts`)**
   - Fix all WCAG contrast tokens (`--sg-hotspot-contrast`, `--sg-green-contrast`, dynamic `--sg-accent-contrast` for custom brand colors, checked/unchecked checkbox contrast, `warm-editorial` amber vs accent).
   - Fix `@media print` dark-theme ink reset, code wrapping, and page-break rules.
   - Fix SVG overlay aspect-ratio distortion (`viewBox` matched to natural media dimensions), add subtle contrast halos on highlights/arrows, edge-clamp callout badges and hotspot tooltips, and implement `zoomLoupe` rendering.
   - Improve reading typography & layout: `70ch` prose measure, clear `h1 > h2` hierarchy, surface author/step count/source metadata, add `@media (max-width: 640px)` narrow-pane rules (ready for VS Code split panes), visual `"Copied"` state + `execCommand` fallback, and keyboard focus/scroll polish (`Home`/`End`).
   - Polish `safeMarkdown.ts` (`_italic_` support), `sanitizeSvgMarkup` (`xmlns` safeguard), `markdownExporter.ts` (export callouts + sanitize SVG), and Demo 1 alignment/copy.

2. **Web Editor Polish & Direct Manipulation (`src/ui/*`, `src/web/*`)**
   - Viewport-locked desktop layout (`100dvh` with independently scrolling sidebar/stage/inspector), contextual toolbar enabling, decoupled `busyKind` + inline modal error alerts, and unambiguous `Unbaked N` redaction badge.
   - Fix undo-stack pollution (single commit on `pointerup` + debounced text commits + `setPointerCapture` on drags), leave new hotspot `stepBadge` dynamic, and add drag-move + corner/endpoint resize handles for `highlight`, `redaction`, and `arrow` annotations plus keyboard `Escape` / `Ctrl+Y` / arrow-nudge.
   - Add WYSIWYG `bodyMarkdown` + `callout` preview on the stage, surface import validation warnings, add Guide Settings (subtitle, author, default view mode, brand accent/footer), and upgrade `localStore.ts` to a multi-guide IndexedDB library with PWA icons + `sw.js` `ignoreSearch: true` fix.

3. **Agent CLI & `SKILL.md` Polish (`src/cli/stepguide.ts`, `skills/step-guide-studio/SKILL.md`)**
   - Fix `export-md` sidecar media resolution.
   - Add `inspect --full` / `--step <id>`, `add-step --callout` / `--code-file` / `--svg`, and richer `edit --ops` (`reorderSteps`, full step/meta updates).
   - Update `SKILL.md` to reflect the clean standardized agent-to-human workflow.

### Track 2: VS Code / Open VSX Extension (`src/vscode/*`)
1. **Extract `StudioHostAdapter`** (`src/ui/hostAdapter.ts`) so `EditorApp` and `ViewerApp` run identically in Browser PWA and VS Code Webview (abstracting document save/sync, export HTML/MD, clipboard, AI secret storage, theme scoping, and capability flags like `canCaptureTab`/`canPrint`).
2. **Implement VS Code Extension Host (`src/vscode/extension.ts`, `src/vscode/webviewMain.tsx`)**:
   - `CustomTextEditorProvider` for `*.stepguide` files with two-way sync (`onDidChangeTextDocument` <-> `WorkspaceEdit`), sidecar `./assets/` resolution, and native Save/Export HTML & Markdown commands.
   - **Native VS Code Language Model Tools** (`#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, `#stepguideExport`) so agents inside VS Code / Antigravity / Copilot / Cursor can create and live-update `.stepguide` walkthroughs directly in the IDE while the user sees them render live.
   - Add `esbuild` targets (`dist/extension.cjs`, `dist/vscode/webview.js`), `package.json` VS Code manifest, `.vscodeignore`, and unit/contract tests.
