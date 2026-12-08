# Phase 4 Audit: Feature Inventory, UI Readability & Usability Roadmap

> Date: 2026-12-08 | Baseline: **v0.2.1** (`2c1bf47`) | Focus: UI readability, authoring & reading usability, and visual brand refresh.

---

## 1. What Is Already Available (v0.2.1 Baseline)

Step Guide Studio already has a complete local-first core across Web PWA, Standalone HTML, CLI, MCP, and VS Code:

| Surface | Available Capabilities |
| :--- | :--- |
| **Core Schema & Security** | Deterministic `.stepguide` v1 JSON (`0..10000` permille coords, inline data URI & sidecar `./assets/` modes), mixed-media steps (`image`, `note`, `code`, `diagram`), CSP-safe Markdown AST parser (`safeMarkdown.ts`), SVG allowlist sanitizer, 4 WCAG-checked themes (`paper-light`, `midnight-slate`, `warm-editorial`, `high-contrast`), and 4 frame styles (`browser`, `window`, `minimal`, `none`). |
| **Destructive PII Redaction** | Pure-Node RGBA pixelate/blur/solid kernels (`redactPixels.ts`), browser offscreen `<canvas>` baker (`redactBaker.ts`), and pure-Node headless PNG baker (`nodeRedactionBaker.ts` / `stepguide bake`). Unbaked redactions block export by default. |
| **Web Editor & PWA** | Paste (`Ctrl/Cmd+V`), drag-and-drop, file picker, `getDisplayMedia` tab capture, drag-to-reorder sidebar, duplicate/delete/replace screenshot, direct-manipulation canvas (drag-move + corner/endpoint resize for highlights, redactions, arrows; drag-move for hotspots, callouts, zoomLoupes), 40-step undo/redo with debounced text commits, multi-guide IndexedDB library, `?src=<url>` read-only sharing, Guide Settings dialog, optional BYOK/Ollama/Demo AI Assist, and Single-File HTML + Markdown export. |
| **Standalone Viewer & Preview** | Interactive Click-Through Tour Mode + Scrollable Printable Guide Mode, keyboard nav (`ArrowLeft`/`ArrowRight`/`Home`/`End`), pulsing hotspots with click-anywhere nudge, `zoomLoupe` rendering, copyable code blocks, clickable `fileRef` jump-to-code in VS Code, and ink-safe `@media print`. |
| **Agent & IDE Ecosystem** | Zero-dependency `stepguide` CLI, stdio MCP server (`stepguide mcp`), Playwright `StepGuideRecorder`, VS Code `CustomTextEditorProvider` with two-way sync + Reader-First Preview + 4 native LM Tools (`#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, `#stepguideExport`), `SKILL.md`, and Marketplace release CI. |

---

## 2. UI Readability & Usability Audit (Verified Findings)

### A. Viewer & Reading Experience

| Priority | Finding | Location |
| :--- | :--- | :--- |
| **P0** | **No click-to-zoom / lightbox on dense screenshots:** Tour Mode caps image height (`calc(100dvh - 260px)` / `- 280px` embedded). High-DPI or wide screenshots in VS Code split panes shrink small UI labels to unreadable size with no way to inspect full resolution. | `src/viewer/StepMediaStage.tsx`, `src/viewer/viewer.css` |
| **P0** | **Non-interactive runbook checklists:** `- [ ]` Markdown tasks render as static `<span>` checkboxes. Readers following SOPs or verification checklists cannot check off steps during a session or see completion progress. | `src/ui/SafeMarkdownView.tsx` |
| **P1** | **Long-guide navigation breaks past ~10 steps:** `.sg-step-dots` wraps into unlabeled rows in Tour Mode (no step-title jump menu), and Scrollable Guide Mode has no sticky mini Table of Contents / step-jump rail. | `src/viewer/ViewerApp.tsx`, `src/viewer/viewer.css` |
| **P1** | **Hotspot tooltip overlap & contrast issues:** Every `.sg-hotspot-tip` renders permanently at `opacity: 0.94`, so multi-hotspot steps collide and obscure underlying UI. Tooltips hardcode `#0f172a` fill regardless of theme (low edge separation in dark mode and high-contrast). Highlights/arrows lack a crisp contrast understroke on saturated screenshots. | `src/viewer/StepMediaStage.tsx`, `src/viewer/viewer.css` |
| **P1** | **No non-destructive reader theme override in VS Code:** Embedded preview hides the theme selector, so opening a `paper-light` guide in a dark VS Code window causes a harsh flash unless the author mutates the Git-tracked file. | `src/viewer/ViewerApp.tsx`, `src/vscode/webviewMain.tsx` |
| **P2** | **Missing Markdown tables, `updatedAt` display, and `brand.logoSrc`:** Agent-generated docs often include Markdown tables (`| col |`), which currently fall back to plain paragraphs. `guide.updatedAt` and `guide.brand.logoSrc` exist in schema v1 but are never rendered in the Viewer. | `src/core/safeMarkdown.ts`, `src/viewer/ViewerApp.tsx` |

### B. Editor Layout, Readability & Direct Manipulation

| Priority | Finding | Location |
| :--- | :--- | :--- |
| **P0** | **Rigid 3-column layout squeezes the canvas in split panes:** `.sg-editor-grid` locks `260px / 1fr / 310px` (570px of fixed sidebars) above `1040px` and abruptly stacks vertically below `1040px`. There are no collapsible Left/Right panes or Focus Mode, leaving narrow canvases on 13"-14" laptops and VS Code split panes. | `src/ui/styles/app.css`, `src/ui/EditorApp.tsx` |
| **P0** | **Contextual inspector scroll tax:** When selecting an annotation on the canvas, `Selected: <type>` renders near the bottom of `InspectorPanel` (below Step Details and Screenshot & Privacy), forcing constant right-pane scrolling to edit hotspot labels or callouts. | `src/ui/InspectorPanel.tsx` |
| **P0** | **`zoomLoupe` is half-wired in the Editor:** `zoomLoupe` renders and drags on `StageCanvas`, but has no toolbar creation button, no corner resize handles, and no `zoomFactor` control in `InspectorPanel` (shows an empty `Selected: zoomLoupe` section). | `src/ui/EditorApp.tsx`, `src/ui/StageCanvas.tsx`, `src/ui/InspectorPanel.tsx` |
| **P1** | **Top chrome density & weak visual scanning:** Header packs 6 peer-styled controls in one row (wraps at ~1150px), and the annotation toolbar uses text-only buttons with no crisp icons or single-key shortcut badges (`V`, `H`, `B`, `A`, `C`, `R`, `Z`). | `src/ui/EditorApp.tsx`, `src/ui/styles/app.css` |
| **P1** | **No inline canvas editing or stage zoom:** Creating a Hotspot/Callout inserts placeholder text (`"Click here"` / `"Add callout note"`) without inline double-click edit or auto-focus. No `Fit / 100% / 150%` canvas zoom makes pixel-exact PII redaction over tiny text harder. | `src/ui/StageCanvas.tsx` |
| **P1** | **Verified small UX bugs to fix immediately:** (1) `StageCanvas` renders `Capture Browser Tab` on empty image steps even in VS Code where `caps.canCaptureTab` is `false`; (2) `EditorApp` keyboard handler omits `settingsDialogRef.current?.open` from its `modalOpen` guard; (3) Undo button shows `aria-disabled="true"` during the 600ms typing debounce window; (4) `InspectorPanel` Code Link omits `fileRef.symbol`. | `src/ui/EditorApp.tsx`, `src/ui/StageCanvas.tsx`, `src/ui/InspectorPanel.tsx` |
| **P1** | **Sidebar density & batch privacy actions:** Large 155px step cards require heavy scrolling on 12+ step guides (no compact list toggle), and baking redactions requires clicking step-by-step instead of one **"Bake All Redactions"** action. | `src/ui/StepSidebar.tsx`, `src/ui/InspectorPanel.tsx` |
| **P2** | **Brand mark hardcodes cream pill in dark themes:** `.sg-brand-mark` uses `background: #faf8f4` to support a baked dark-navy PNG (`12 KB` base64), creating a bright box in dark themes and shrinking poorly at 16px-32px favicon/Marketplace sizes. | `src/ui/brandLogo.ts`, `src/ui/styles/app.css`, `assets/icon.png` |
| **P2** | **Discoverability & starter templates:** Implemented shortcuts (`Ctrl+Z/Y`, arrow nudge, `Esc`, `Home/End`) need a `?` shortcut sheet. Adding 4 workflow templates (PR Walkthrough, Bug Repro, IT Runbook, Onboarding Checklist) speeds up blank starts. | `src/ui/EditorApp.tsx`, `src/vscode/extension.ts` |

---

## 3. Recommended v0.3.0 (Phase 4) Scope

### Milestone 1: Visual Refresh, Layout Ergonomics & Quick Fixes
1. **Fresh Orange-Accent Vector Brand System:** Replace the 3-box PNG with a crisp, square-first inline SVG mark (`< 1 KB`, theme-adaptive foreground + studio orange accent `#f97316`), regenerate `assets/icon.png` (128x128) and PWA PNG icons (`32`, `180`, `192`, `512`), and remove the hardcoded `#faf8f4` dark-mode header pill.
2. **Collapsible Panes & Cleaner Top Bar:** Add Left Sidebar & Right Inspector collapse toggles (with auto-compact behavior below `1180px`), icon + label annotation toolbar with single-key tool shortcuts, and fix the 4 verified editor bugs (`canCaptureTab` prop, `settingsDialogRef` modal guard, Undo pending-debounce state, `fileRef.symbol` field).
3. **Contextual Inspector & Compact Sidebar Toggle:** Surface **Selected Annotation** at the top of `InspectorPanel` when active, add **Bake All Redactions**, and add a Compact / Thumbnail density toggle in `StepSidebar`.

### Milestone 2: Reader Readability & Interactive Runbooks
1. **Screenshot Lightbox / Zoom Inspect:** Click-to-expand high-DPI screenshots in Tour & Guide Mode (native `<dialog>` lightbox with `Esc` close, preserving annotations cleanly).
2. **Interactive Session Checklists:** Clickable `- [ ]` / `- [x]` checkboxes in `ViewerApp` (session-scoped state + `X/Y completed` badge per step/guide).
3. **Long-Guide Navigation:** Compact step-jump menu in Tour Mode (with step titles) + collapsible/sticky mini Table of Contents in Scrollable Guide Mode for guides with 6+ steps.
4. **Annotation Legibility & Theme Polish:** Smart tooltip decluttering (hover/focus + active emphasis when multiple hotspots exist), crisp contrast halos on highlights/arrows, theme-aware tooltips, Markdown table support in `safeMarkdown.ts`, and a non-destructive reader Dark/Light quick toggle in VS Code Preview.

### Milestone 3: Authoring Superpowers
1. **Complete `Zoom Loupe` Tool:** Add `Zoom` to toolbar, corner resize handles on `StageCanvas`, and `zoomFactor` (`1.25x` - `4x`) slider in `InspectorPanel`.
2. **Inline Canvas Text Editing & Canvas Zoom:** Double-click Hotspot/Callout badges on stage to edit text inline; add `Fit / 100% / 150%` canvas zoom for precise redaction placement.
3. **Keyboard Shortcut Sheet (`?`) & Workflow Templates:** Native `<dialog>` cheat sheet and 4 structured templates (*PR Walkthrough*, *Bug Reproduction*, *IT SOP Runbook*, *Verification Checklist*) in Web App and VS Code.
