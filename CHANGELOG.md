# Changelog

All notable changes to Step Guide Studio are documented in this file.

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
