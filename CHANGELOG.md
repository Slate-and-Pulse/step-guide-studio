# Changelog

All notable changes to Step Guide Studio are documented in this file.

## [0.3.0] - 2026-12-08

### Added
- **Theme-Adaptive Pulse Step Brand Identity & `stepguide.studio` Domain:** Replaced the wide 3-box PNG with a crisp square-first inline SVG mark (`< 1 KB`, studio orange `#fb923c` -> `#ea580c` pulse beacon) that adapts automatically across all 4 themes and opens the **About Step Guide Studio** dialog on click. Regenerated `assets/icon.png`, `assets/logo-mark.png`, `docs/media/step-guide-studio.png`, and PWA PNG icons (`32`, `180`, `192`, `512`), added `src/web/CNAME` for `stepguide.studio`, and added 3 recorded workflow GIFs under `assets/demos/` for GitHub and VS Code Marketplace docs.
- **Icon-First Header, 2x2 Theme Chips & Title-Adjacent Guide Settings:** Replaced header text buttons with clean icons, split **My Guides & Files** and **Templates & Demos** into separate dialogs, moved **This Guide Settings** to an edit icon right next to the guide title, and added a native Popover three-dots (`⋮`) menu with a 2x2 split-swatch theme chip grid, Keyboard Shortcuts (`?`), and About.
- **Visually Separable Left Sidebar & Elevated Right Inspector Cards:** Elevated step cards on a recessed rail with `4px` color-coded left borders by step kind (Screen: orange, Code: emerald, Note: sky blue, SVG: violet), framed screenshot thumbnails with annotation counts, Cards / Compact density toggle, and live step filtering (5+ steps). Upgraded the right Inspector to matching recessed-rail section cards with tinted orange-accented header bands, icons, and metadata chips.
- **Collapsible Panes & Icon Toolbar:** Toggleable Left Steps sidebar (`[`) and Right Inspector (`]`), improved medium-width split-pane layout (`821px-1180px`), icon + single-key shortcut toolbar (`V`, `1`-`6`), and a `?` Keyboard Shortcuts modal.
- **Zoom Loupe Editor Tool, Canvas Zoom & Inline Editing:** Create and corner-resize `zoomLoupe` annotations directly on the canvas with a `1.25x-4x` magnification slider in the contextual top Selected card, double-click Hotspot/Callout badges for inline text editing, and zoom the editor stage (`Fit` / `100%` / `150%`).
- **Sticky Top Tour Bar, Lightbox, Interactive Runbook Checklists & Long-Guide Navigation:** Moved `Previous` / `Next Step` and progress into a sticky top bar that stays pinned while scrolling, added a full-size `<dialog>` screenshot zoom lightbox, clickable session checklists (`X/Y checked`), Tour step-jump selector, Scrollable Guide mini Table of Contents, GFM Markdown tables (`| col |`) + `---` + `~~del~~`, `brand.logoSrc` + `updatedAt` display, and a non-destructive Light/Dark reader toggle in VS Code Preview.
- **Workflow Templates & Batch Privacy Baking:** 4 structured templates (*PR / Feature Walkthrough*, *Bug Reproduction Report*, *IT / Ops SOP Runbook*, *Onboarding Checklist*) in Web App and VS Code `New Step Guide`, plus 1-click **Bake All Guide Redactions**.

### Fixed
- Hid `Capture Browser Tab` on empty image steps inside VS Code where tab capture is unavailable.
- Guarded `settingsDialogRef` and `shortcutsDialogRef` in global keyboard handlers, fixed Undo `aria-disabled` during the 600ms typing debounce window, added `fileRef.symbol` to the Inspector Code Link editor, and added Safari backdrop light-dismiss fallback on `<dialog>` modals.

## [0.2.1] - 2026-12-04

### Added
- **Zero-dependency Stdio MCP Server (`stepguide mcp`):** Exposes `stepguide_read`, `stepguide_create`, `stepguide_edit`, and `stepguide_export` over JSON-RPC 2.0 stdio so Antigravity, Claude Code, Cursor, Codex, and Windsurf can author and export `.stepguide` walkthroughs natively.
- **Clickable Code-Linked Steps (`metadata.fileRef`):** Steps can link to a workspace file, line range, and symbol (`src/auth.ts:42-78`), rendering a 1-click **Open** button in VS Code that opens the file beside the walkthrough and highlights the exact lines (and renders as a clean source badge in standalone offline HTML).
- **Reader-First Preview Mode in VS Code:** Agent-authored and Playwright-captured `.stepguide` files automatically open in clean Interactive Tour Preview mode so humans can read immediately, with 1 click to switch into Edit mode.
- **Autonomous Headless PNG Redaction Baking (`stepguide bake`, `--bake`, `bakeRedactions: true`):** Pure-Node zero-dependency PNG decoder/encoder paired with `redactPixels.ts` allows CLI, MCP, and VS Code LM tools to destructively pixel-bake PII redactions before exporting offline HTML or Markdown.
- **VS Code Custom Editor & Native Language Model Tools:** Full custom editor for `*.stepguide` files with two-way live sync, sidecar `./assets/` preservation, top-bar Guide Settings dialog, transparent PNG brand icons, and PolyForm Shield License 1.0.0.
- **Automated VS Code Marketplace + Open VSX Release Pipeline:** GitHub Actions release workflow supporting SHA-256 Git repositories.

### Improved
- **Viewer Readability & Print Polish:** WCAG AA/AAA contrast tokens across all 4 themes (`paper-light`, `midnight-slate`, `warm-editorial`, `high-contrast`), ink-safe dark-theme `@media print`, natural aspect-ratio SVG overlays, `zoomLoupe` rendering, viewport-fitted slides in Preview, theme-synced light/dark scrollbars, and narrow-pane responsive CSS.
- **Editor Direct Manipulation & PWA:** Viewport-locked desktop layout, fixed undo-stack batching, drag-move and corner/endpoint resize handles for highlights/redactions/arrows, multi-guide IndexedDB library, and versioned service worker caching.
