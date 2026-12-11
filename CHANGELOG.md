# Changelog

All notable changes to Step Guide Studio are documented in this file.

## [0.5.2] - 2026-12-11

### Added
- **Local PWA Installation Bar, Header Icon & Instructions Dialog (`src/core/pwaInstall.ts`, `InstallAppDialog.tsx`, `WelcomeScreen.tsx`, `EditorApp.tsx`):**
  - Captures `beforeinstallprompt` synchronously at page boot before async IndexedDB hydration so Chromium's native 1-click install prompt is never missed.
  - Displays a compact **Install** pill/icon button in both the Welcome topbar and Editor header (collapsing cleanly to a 34x34 icon button below `1240px`), an **Install Step Guide Studio** action in the More (`⋮`) menu, and a slim dismissible top recommendation bar across Welcome and Editor views.
  - Opens a native `<dialog closedby="any">` fallback guide (with Safari light-dismiss fallback and tailored 2-step iOS Safari or desktop/Android browser instructions) when the native browser prompt is unavailable, and automatically hides all install UI in standalone/installed mode, VS Code webview, fullscreen preview, and print mode.

### Improved
- **PWA Manifest & Service Worker Freshness (`manifest.webmanifest`, `sw.js`, `webMain.tsx`):**
  - Added explicit `"id"` and `"scope"` to `manifest.webmanifest` and split `512x512` icons into separate `"any"` and `"maskable"` entries.
  - Upgraded `sw.js` to network-first (with offline cache fallback) for HTML, JS, CSS, and manifest files so new deploys appear on the very first reload while remaining 100% offline-capable, and added `?sw=1` opt-in for local SW testing.
- **Steps Sidebar Shift+Arrow Multi-Select (`StepSidebar.tsx`):**
  - Fixed rapid `Shift+ArrowDown` multi-select resets via synchronous `useLayoutEffect` queueing.

## [0.5.1] - 2026-12-10

### Added
- **Enterprise Web Filter & Zscaler Trust Assets (`src/web/` + `esbuild.config.mjs`):**
  - Pre-rendered semantic HTML fallback inside `<div id="app">` in `src/web/index.html` (cleanly replaced via `replaceChildren()` on Preact mount) plus structured JSON-LD `SoftwareApplication` metadata so enterprise URL-categorization crawlers see rich B2B documentation context without executing JS.
  - Added static trust & crawlability pages: `/privacy.html`, `/robots.txt`, `/sitemap.xml`, and `/.well-known/security.txt`, and omitted `web.js.map` (1.65 MB) from production `--web-only` builds.
- **QA Strategy Phase 1 Automation (`scripts/qa-static.mjs`, `scripts/qa-visual.mjs`, `scripts/qa-package.mjs`):**
  - `npm run qa:static`: verifies CSS custom properties across all 4 themes, manifest version parity across 7 files, bundle size ceilings, zero em-dashes, zero unsafe DOM sinks, and static trust assets.
  - `npm run qa:visual`: captures standardized Playwright screenshots across all 4 themes and 2 viewports (`1360x860`, `1024x768`) plus overflow and zero-pageerror checks.
  - `npm run qa:package`: validates VSIX archive entries, `npm pack --dry-run` tarball hygiene, and clean-directory `dist/cli.js --help` + stdio MCP boot.
  - Wired QA static, visual, and package checks into `.github/workflows/ci.yml` and `.github/workflows/release.yml`.
- **Agent & VS Code Language Model Tool Ergonomics (`lmOps.ts`, `lmTools.ts`, `mcpServer.ts`, `validate.ts`, `nodeBundleImport.ts`, `stepguide.ts`):**
  - **Strict Op & Field Validation:** Rejects unknown op names, unknown fields (with typo suggestions like `"body" -> "bodyMarkdown"` and `"width" -> "w"`), missing/unknown `stepId`/`annotationId`/`widgetId`, and invalid coordinates instead of silently dropping edits.
  - **Pixel Coordinates (`unit: "px"`) & Shorthands:** Accepts `unit: "px"` (auto-converted from natural screenshot dimensions or optional `viewport: { width, height }`) on annotations, `targets` (auto-creating highlight + centered numbered hotspot pairs), and `redactBoxes`.
  - **Blind-Agent Quality Linter (`stepguide_validate` + CLI `validate --lint`):** Exposes `#stepguideValidate` / MCP `stepguide_validate` and CLI `validate --lint` flagging tiny boxes (`< 10` permille), out-of-bounds boxes, raw filename step titles, unannotated image steps, duplicate image paths, missing sidecar images, and unbaked redactions; enhanced compact `annotationSummary` with IDs, badges, and `[TINY]` tags.
  - **Safer Import, `duplicateStep` & Compact Responses:** `stepguide_import_images` with `create: true` now refuses to overwrite existing files unless `overwrite: true` is passed and supports single-pass `manifest` metadata; added `duplicateStep` op (sharing `imagePath` without copying files) and `returnDigest: false` on `stepguide_create`, `stepguide_edit`, and `stepguide_import_images`.
  - **Self-Documenting Tool Schemas:** Embedded copy-paste `operations` examples and per-op field lists directly into `package.json`, `mcpServer.ts`, and `skills/step-guide-studio/SKILL.md`, standardized around `stepId`.

## [0.5.0] - 2026-12-10

### Added
- **Pro Multi-Shot Screen Capture, Floating Snap Bar & Keyframe Extractor (`screenCaptureSession.ts`, `CaptureOverlayDock.tsx`, `KeyframeExtractorDialog.tsx`):**
  - **Floating Snap Bar (Chromium Document Picture-in-Picture):** Manual snap bar with live video preview that opens before you pick a screen and captures strictly when you press **Snap Step** (`S` / `Space`).
  - **Record Workflow (Auto-Capture):** Keeps a single `getDisplayMedia` capture session active across browser tabs and desktop apps with **Auto-Snap on Change** enabled by default (skipping Step Guide Studio itself so it never captures hall-of-mirrors frames).
  - **Screen Recording -> Keyframe Step Extractor:** Scrub locally recorded clips or local `.webm`/`.mp4` files, auto-detect visual scene changes (including Chrome `MediaRecorder` WebM duration fallback), or grab frames at the playhead and promote selected scenes straight into guide steps.
  - Free users get a **3-step live preview** with a clear amber **Free Limit Reached (3 / 3)** alert banner before upgrading to Pro for unlimited capture and keyframe extraction.
- **Pro Parameterized Runbooks (`{{VAR}}`) Tied to Brand Kits (`src/core/runbookVars.ts`, `brandKits.ts`, `ExportDialog.tsx`, `GuideSettingsDialog.tsx`, `stepguide` CLI):**
  - Detects `{{COMPANY_NAME}}`, `{{VPN_HOST}}`, `{{TENANT_ID}}`, and custom placeholders across titles, Markdown, callouts, code blocks, annotations, choices, and widgets.
  - Stores default `KEY=VALUE` variable maps inside **Saved Brand Kits** and `.stepguide-kit.json` files, adds a **Fill Runbook Variables** panel with 1-click Brand Kit pre-fill inside Export, and supports repeatable `--var KEY=VALUE` flags across CLI `export-html`, `export-docx`, `export-pptx`, and `export-md`.
- **Pro Reusable Redaction Masks, Confidentiality Watermarks & SHA-256 Compliance Receipts (`src/core/redactionMasks.ts`, `src/core/complianceReceipt.ts`):**
  - Save named recurring hide-info masks (plus built-in *Browser Address & Tabs Bar* and *Left Tenant Sidebar* presets) and batch-apply them across all screenshot steps in 1 click from the Inspector.
  - Added optional confidentiality watermark stamps (`CONFIDENTIAL - INTERNAL ONLY` or custom text) across HTML, DOCX, PPTX, and Video exports (`--watermark` in CLI).
  - Added tamper-evident `.compliance-receipt.json` export containing the output SHA-256 hash, count of destructively baked redaction regions, EXIF-stripping confirmation, and zero-network CSP attestation (`--compliance-receipt` in CLI).
- **Watermarked Pro Preview ("Try Before You Buy"):**
  - Added a Free preview toggle inside `ExportDialog` so users can export their own guide to watermarked Word (`.docx`), PowerPoint (`.pptx`), Video (`.webm`), and variable-substituted HTML before purchasing a Pro license.
- **Steps Sidebar Keyboard Navigation & Multi-Select Delete (`StepSidebar.tsx`):**
  - Navigate steps with `Up`/`Down` (`Home`/`End`), multi-select contiguous ranges with `Shift + Up/Down` or `Shift + Click` (plus `Ctrl/Cmd + Click` and `Ctrl/Cmd + A`), and delete multiple selected steps in one atomic undoable action via `Delete`/`Backspace` or the inline `Delete (N)` bar.

### Improved
- **Redesigned Welcome / Home Screen (`WelcomeScreen.tsx`):** Streamlined into a scannable 2-column Hero + Single-File Interactive HTML spotlight, a tabbed Example Guides / Starter Templates hub, and a compact Quick App Guides strip.
- **Single Tab Snapshot Decoding (`imageCodec.ts`):** Waits for a decoded non-black compositor frame before snapping, eliminating black screenshots on Linux/Wayland and backgrounded Chrome tab captures.
- **Visual & CSS Consistency:** Consolidated toolbar capture actions into a clean `Capture ▾` native popover (keeping a single-row toolbar down to `1024px`), resolved undefined CSS variables, and polished theme badge alignment across all 4 themes.

## [0.4.2] - 2026-12-09

### Added
- **Shared 2D Canvas Annotation Renderer (`src/media/annotationRenderer.ts`):** Extracted a single Canvas renderer for `highlight`, `arrow`, `callout`, `hotspot` (with optional pulse phase for video), and `zoomLoupe` overlays plus SVG-to-PNG rasterization and `prepareStaticVisualsForOfficeExport` so Word, PowerPoint, and Video exports render annotations and SVG diagrams consistently.
- **Modular Native Dialog Components (`src/ui/dialogs/`):** Extracted `ExportDialog`, `GuideSettingsDialog`, `MyGuidesDialog`, `TemplatesDialog`, `AboutDialog`, `ShortcutsDialog`, and `ClearGuideDialog` from `EditorApp.tsx` (reducing `EditorApp.tsx` by ~920 lines) while preserving native `<dialog closedby="any">`, Safari light-dismiss fallback, and IME-safe keyboard handlers.

### Improved
- **Refined Free vs. Pro Feature Packaging:** Kept core craft and accessibility free (`paper-light`, `midnight-slate`, and `high-contrast` themes plus `browser` and `none` frames), while gating `warm-editorial`, `window`/`minimal` frames, Brand Studio (custom accent color, logo upload + color sampling, footer text, end-of-guide CTA, white-label attribution removal), Saved Brand Kits (`.stepguide-kit.json`), CSS & Figma Design Token import, AES-GCM password-protected HTML, annotated Word/PowerPoint, HD Video walkthroughs, and interactive choice paths under Pro. Updated `ProLicenseDialog` copy to lead with **Clickable Visual Steps**.
- **Upgraded Pro Word (`.docx`) & PowerPoint (`.pptx`) Exporters:** Embedded annotated PNG screenshots, rasterized SVG diagrams, aspect-ratio-preserving brand logos, real Word `Title`/`Heading 1`/`Heading 2` paragraph styles (`word/styles.xml`), native OOXML `<w:tbl>` Markdown tables, and theme-matched PowerPoint slide backgrounds and surface cards.
- **Polished HD Video Walkthrough Export (`videoExporter.ts`, `ExportDialog.tsx`):** Added live step + percentage `<progress>` bar, Cancel button (`AbortController`), configurable pacing (`1.5s`, `2.2s`, `3.5s`), brand logo header rendering, and full `callout`, `zoomLoupe`, and `diagramSvg` rendering.
- **Codebase Cleanup:** Removed the duplicate `readImageDimensionsFromBuffer` implementation from `src/cli/stepguide.ts` (made `src/media/imageDimensions.ts` pure `Uint8Array`-compatible across browser and Node) and pruned dead pre-v0.4.0 widget CSS selectors from `src/ui/styles/app.css`.

## [0.4.1] - 2026-12-09

### Added
- **Polar Checkout & License Key Activation (`src/core/license.ts`, `ProLicenseDialog.tsx`, VS Code Host):**
  - Wired `PRO_CHECKOUT_URL` to the live Polar `$29` one-time checkout link and configured `POLAR_ORGANIZATION_ID`.
  - Added `validatePolarLicenseKey` and `activateProLicenseKey` to support Polar-issued `SGS-` license keys alongside offline Ed25519 `SGS1.` keys, caching the validated payload locally (`localStorage` on Web, `globalState` in VS Code) so Pro continues working offline after activation.
  - Routed VS Code Polar key validation through the extension host (`validatePolarLicense` / `polarLicenseResult`) so the webview keeps its strict offline CSP.

## [0.4.0] - 2026-12-09

### Added
- **Direct On-Stage Editing (`StageCanvas.tsx`, `InlineStepWidgetsEditor.tsx`):** Author step content directly on the full-width center stage instead of typing inside a narrow sidebar:
  - Frameless inline step title input with debounced undo snapshots and IME-safe `Enter` handling.
  - Click-to-edit Markdown instructions at full stage width with the formatting toolbar (`Bold`, `Italic`, `H`, `List`, `Task`, `Code`, `Link`), `Ctrl/Cmd+B`/`I`, and the expanded Split Write/Preview `<dialog>`.
  - Inline editable Callout banner (tone switcher, auto-sizing text, remove button, and `+ Add Callout` trigger).
  - Direct inline `code` block editor (language input with datalist, caption input, and auto-sizing monospace textarea).
  - Direct on-stage authoring for all 6 Step Widgets (`checklist`, `templateText`, `quiz`, `accordion`, `links`, `attachment`) with IME-safe `Enter` (add row) and `Backspace` (remove empty row) keyboard ergonomics, live `{{placeholder}}` chips, inline URL validation, and `+ Add Widget` directly on the stage.
- **Uploaded Image Display Size Control (`media.displayScale`):** Resize uploaded screenshots from `25%` to `100%` via the stage width selector, right-edge drag-to-resize frame handle, or Inspector presets (`40%`, `60%`, `80%`, `Full`) and slider. Persists across Editor, Preview, Scrollable Guide, and standalone HTML exports while keeping normalized `0..10000` annotations pixel-aligned and the `Zoom` lightbox at full 100%.
- **Explicit `Save` Button, `Ctrl/Cmd+S` & Live Auto-Save Indicator:** Added a `Save` button in the Guide Actions header group (`Ctrl/Cmd+S`, works even while typing) with File System Access API in-place saving (and automatic `.stepguide` download fallback), plus a live `Saving...` / `Saved locally` / `Saved to file` status pill beside the guide title.
- **Reorganized Top Header Menu:** Grouped header controls with subtle dividers into Mode (`Edit` | `Preview`), Guide Actions (`New`, `Open`, `Save`, `AI Assist`, `Export`), and Guides & Info (`Templates`, `App Guides`, `More`).
- **Agent Discoverability, MCP Ergonomics & Distribution Manifests:**
  - Added one-shot `exportHtmlPath` (plus `exportViewMode`, `bakeRedactions`) to `stepguide_create` across MCP and VS Code Copilot LM tools with human-friendly handoff summaries (`absolutePath`, `stepCount`, `bytes`).
  - Exposed `stepguide_import_images` (folder or `.zip` archive batch import) in both MCP (`src/mcp/mcpServer.ts`) and VS Code Copilot LM tools (`#stepguideImportImages`).
  - Added MCP `prompts/list` + `prompts/get` (`explain_as_walkthrough`) and `resources/list` + `resources/read` (`stepguide://schema`, `stepguide://quickstart`).
  - Added `src/web/llms.txt` and `src/web/schema-v1.json` (served at `https://stepguide.studio/llms.txt` and `/schema-v1.json`), `server.json` for MCP registries, public npm CLI/MCP bin entries (`step-guide-studio`, `stepguide`), and aligned `skills/step-guide-studio/SKILL.md` with intent-driven triggers and the no-screenshot walkthrough path.

### Improved
- **Calm, Contextual Right Inspector (`InspectorPanel.tsx`):** Removed duplicate content forms (`StepWidgetsEditor.tsx` deleted) so the Right Inspector focuses strictly on contextual properties (`Selected Annotation`, `Screenshot & Privacy`, `Diagram SVG Source`, `Step Settings`, `Callouts & Highlights`) with unified `.sg-details` cards across `Branching Choices`, `VS Code File Link`, and `Automation Metadata`.
- **Global Shortcut Isolation & UI Polish:** Prevented global editor shortcuts from firing inside any stage input/textarea or open `<dialog>`, fixed `Expand` button flex icon-label spacing, and fixed active size chip hover contrast.

## [0.3.4] - 2026-12-09

### Added
- **Offline ZIP & Multi-Image Asset Bundles:** Zero-dependency Stored + Deflate `.zip` reader (`src/media/zipReader.ts`) with natural numeric ordering, zip-slip/zip-bomb/CRC-32 guards, and automatic SVG-to-diagram mapping across Web App (`Import .zip Bundle`) and CLI (`stepguide import-images`).
- **Logo Color Sampling, Design Token Import & Brand Kit JSON:** Automatic dominant brand color extraction from uploaded logos (`colorSampler.ts`), CSS custom property & Figma DTCG Design Tokens JSON import with theme suggestions (`styleImport.ts`), and portable `.stepguide-kit.json` export/import.
- **Built-in Interactive App Guides (`helpGuides.ts`, `HelpGuidesDialog.tsx`):** 4 evergreen interactive walkthroughs accessible from the Welcome screen and Editor header in a locked-size dialog.

## [0.3.3] - 2026-12-09

### Added
- **6 Offline Interactive Step Widgets (`StepWidgetsView.tsx`):** `attachment` (offline file downloads), `checklist`, `templateText` (live `{{placeholder}}` fill-in + Copy), `quiz` (instant grading + explanation), `accordion` (collapsible FAQ/details), and `links` (safe URL cards) across Schema v1, Editor, Viewer, Markdown, DOCX, PPTX, CLI, MCP, and VS Code Copilot LM tools.
- **Direct SVG Diagram File Upload, Print / Save as PDF & Upgraded Markdown Editor:** Drag-and-drop or upload `.svg` files directly onto Diagram steps, unified `Print / Save as PDF` in the Export dialog, foldable Right Inspector cards, and a formatting toolbar + Split Write/Preview Markdown `<dialog>`.

## [0.3.2] - 2026-12-09

### Added
- **Direct New Guide & Clear Guide Actions (Web + VS Code):** Added a dedicated **New** button right in the top bar (and `⋮` menu) across both the Web App and VS Code extension, plus a **Clear Current Guide** action (accessible from the Steps sidebar, `⋮` menu, and `My Guides & Files`) backed by a safe confirmation dialog (`Cancel` autofocused, undoable with `Ctrl+Z`).
- **Full-Screen Preview & Single-Bar Preview Header:** Collapsed embedded Preview's double top chrome into one unified slim bar (`Interactive Tour / Scrollable Guide`, inline `Previous / Step X of Y / Next Step`, `Print / PDF`, and a **Full Screen** toggle icon with `F` / `Esc` shortcuts) that hides the editor header completely for distraction-free presenting and reviewing. Also added a Full Screen icon toggle to standalone exported HTML walkthroughs.
- **Brand-New Corporate Example Guides & Broadened Starter Templates:** Replaced the previous IT/dev-only starter demos with 3 everyday workplace examples:
  1. **Submit a Travel Expense Report (8 steps, Finance & Operations):** Flagship interactive tour showcasing click targets, arrows, callouts, hiding private card/address info, Zoom Loupe magnification, domestic vs. international choice buttons, an approval flow diagram, and a final checklist.
  2. **New Hire First-Week Welcome Guide (4 steps, People & Workplace):** Non-UI printable onboarding handbook with interactive checklists, a key-contacts directory table, and a 30-day visual roadmap diagram.
  3. **Set Up Two-Step Sign-In for Your Work Account (4 steps, IT Helpdesk):** Approachable everyday employee IT self-service guide.
  Also broadened the 4 Starter Templates (*Software How-To Guide*, *Team Process / SOP*, *New Hire Onboarding*, *Issue or Support Report*).

### Improved
- **Plain-English Copywriting Pass:** Rewrote technical phrasing across the Welcome Screen, Editor toolbar, Steps sidebar, Details inspector, Export dialog, Pro dialog, AI Assist dialog, and HTML metadata for everyday corporate readability (e.g., *Hide Info* instead of *Redact PII*, *Step instructions* instead of *Notes (Safe Markdown)*, *Diagram* instead of *SVG Diagram Markup*, plain-English privacy & password descriptions).

### Fixed
- **Deleting the Active Local Guide:** Deleting the currently active guide in `My Guides & Files` now switches cleanly to the next saved guide (or a fresh blank guide) instead of being re-saved on the next autosave.

## [0.3.1] - 2026-12-08

### Added
- **Welcome / Starting Screen (`WelcomeScreen.tsx`):** First-time web visitors now land on a calm Start Screen (instead of silently loading demo slides) with 4 clear actions (*New Blank Guide*, *Start from Screenshot*, *Open `.stepguide` File*, *Explore Interactive Demo*), Workflow Templates, Starter Demos (*Preview Tour* or *Open in Editor*), Recent Local Guides, top-bar theme dots, direct paste/drag-and-drop entry, and a *Start Screen* item in the `⋮` menu.
- **Custom & Preset Annotation Colors:** Extended `AnnotationColor` to support both theme presets (`accent`, `amber`, `green`, `red`) and custom `#rrggbb` hex colors across Arrows, Highlights, Hotspots, and Callouts (with dynamic SVG arrow marker defs and automatic WCAG hotspot badge text contrast). Upgraded the Inspector and Toolbar to visual color swatches + native custom color pickers that update selected annotations immediately.
- **Step Guide Studio Pro Foundation (100% Offline Licensing):**
  - Zero-backend Ed25519 offline license verification (`src/core/license.ts`, `SGS1.<payload>.<sig>`) and offline keypair/license minting CLI (`scripts/mint-license.mjs`).
  - Calm `Step Guide Studio Pro` unlock dialog and contextual `PRO` touchpoints in the Welcome Screen, `⋮` menu, This Guide Settings, and Export dialogs.
  - **White-Label & Saved Brand Kits (`src/core/brandKits.ts`):** Pro-gated `hideAttribution`, reusable local Brand Kits, direct local logo image upload, and customizable End-of-Tour CTA button (`brand.ctaLabel` + `brand.ctaUrl`).
  - **AES-GCM-256 Password-Protected Offline HTML (`exportGuideToEncryptedHtml`):** Client-side `PBKDF2-SHA256` + `AES-GCM-256` encryption inside a single CSP-safe offline `.html` file across Web App, VS Code, and CLI (`stepguide export-html --password`).
  - **Pure-JS Native Word (`.docx`) & PowerPoint (`.pptx`) Exporters (`docxExporter.ts`, `pptxExporter.ts`):** Zero-dependency OOXML generators embedding baked PNG screenshots, checklists, callouts, code blocks, branching paths, and tables across Web App, VS Code, and CLI (`stepguide export-docx`, `stepguide export-pptx`).
  - **100% Local Animated Video Step-Reel Exporter (`videoExporter.ts`):** Records HD 1280x720 animated `.webm` walkthrough reels with baked screenshots, pulsing hotspots, arrows/highlights, and progress bars directly via Canvas + `MediaRecorder` in the browser.
  - **Interactive Branching Choices (`step.choices`):** Add simple decision buttons (e.g., macOS vs Windows paths) in the Step Inspector with smart history-aware `Previous` navigation in Tour Mode and jump links in Scrollable Guide Mode.
- **CSP-Safe Code Syntax Highlighting (`syntaxHighlight.ts`):** Zero-dependency token highlighting for `diff`, `bash`, `json`, `yaml`, `ts`/`js`, `python`, `html`, `css`, and `sql` across Editor, Preview, and exported HTML.
- **Go-To-Market & Commercialisation Docs:** Added `docs/MARKETING_STRATEGY.md` and `docs/COMMERCIALISATION_PLAN.md`.

### Improved
- **Unified Guide Title Bar:** Embedded the circular **This guide settings** (`<IconSettings />`) button directly inside the right edge of a wider `.sg-title-bar` pill so it is visually distinct from the `Edit` / `Preview` mode toggle and leaves more room for longer guide titles.
- **Footer Attribution Clarity:** Free guides with custom `footerText` now keep the subtle attribution link intact until white-label `hideAttribution` is enabled in Pro.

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
