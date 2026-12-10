# Step Guide Studio - Quality Assurance Strategy & Testing Playbook

**Status:** Living Engineering Standard (Baseline: `v0.5.0`)
**Scope:** Web PWA (`stepguide.studio`), Zero-Dependency CLI (`stepguide`), MCP Server (`stepguide mcp`), and VS Code / Open VSX Extension

---

## 1. Purpose & Quality Philosophy

Step Guide Studio has matured from an early MVP into a multi-surface product shipped to four distribution channels (GitHub Pages PWA, VS Code Marketplace, Open VSX, and npm CLI/MCP) with paid Pro licensing and privacy-critical guarantees (destructive pixel-baked redaction and zero-telemetry offline HTML exports).

As feature surface area grows (multi-shot screen capture, parameterized `{{VAR}}` runbooks, reusable redaction masks, AES-GCM encrypted HTML, DOCX/PPTX/Video exports, and keyboard-driven authoring), ad-hoc manual spot checks are no longer enough.

### Core QA Principles (Zero-Bloat Policy)
1. **Stay lightweight:** Build QA on tools already in the repo (`node:test`, TypeScript `tsc`, Playwright, and small zero-dependency Node scripts) rather than introducing heavy test frameworks or paid cloud QA tools.
2. **Test user invariants, not internals:** Assert observable behavior (baked pixels destroyed, zero outbound network requests, undo atomicity, layout overflow = 0, deterministic `.stepguide` output).
3. **Every escaped bug earns a permanent test:** Any bug found during local testing or CI gets a minimal automated regression test before the fix is considered done (see real `v0.5.0` examples in Section 6).
4. **Automate what machines catch best; reserve human time for real OS/hardware flows:** Headless CI catches logic, layout, security, and cross-browser regressions; a focused 15-minute human checklist covers real PipeWire/macOS/Windows screen capture, OS print-to-PDF, Polar checkout, and live VS Code host behavior.

---

## 2. Current Baseline & Coverage Gaps (`v0.5.0`)

### What We Already Have (Strong Foundation)
- **Strict TypeScript:** `tsc --noEmit` across Web, CLI, MCP, and VS Code extension codebases.
- **60 Deterministic Unit Tests** (`test/unit.test.ts`): Schema v1 canonicalization, validator/repair, SVG sanitizer, Markdown parser, pixel-baked redaction engine (browser + pure-Node PNG), HTML/Markdown/DOCX/PPTX exporters, ZIP bundle reader, color sampler, style tokens, Brand Kit import, CLI, MCP server, VS Code sidecar bridge & LM ops, `{{VAR}}` substitution, redaction masks, SHA-256 compliance receipts, and scene-change scoring.
- **8 Playwright E2E Journeys** (`test/e2e.test.mjs`): Web Editor authoring, offline standalone HTML viewer (with network interception proving 0 outbound requests), AES-GCM encrypted unlock, Step Widgets, Canva/Figma `.zip` import, direct on-stage editing, Pro preview & Polar validation mock, Multi-Shot Capture + Single Tab Snapshot non-black frame check, and sidebar keyboard navigation / multi-select delete.
- **Automated CI & Release Gates:** `.github/workflows/ci.yml` runs on every PR/push; `.github/workflows/release.yml` runs `npm run test:all` + `npm run package` before publishing VSIX artifacts.

### Identified Gaps to Close
| Area | Current Gap | Risk |
| :--- | :--- | :--- |
| **Cross-Browser Matrix** | CI tests Chromium only; Firefox and WebKit are untested. | `<dialog closedby="any">`, `popover="auto"`, WebP fallback to PNG, clipboard paste, and non-PiP capture flows can break silently on Firefox/Safari. |
| **Static Policy & CSS Integrity** | No automated check for undefined CSS variables, version mismatches across manifests, bundle bloat, or copy rules. | Broken dark/high-contrast theme tokens (`var(--missing)`), stale `sw.js` cache names, or unexpected bundle size spikes. |
| **Layout & Visual Regression** | Visual audit script lives outside the repo; no automated overflow/clipping check in CI. | Toolbar wrapping to 2 rows at `1024px`, clipped modal buttons, or unreadable contrast in one of the 4 themes. |
| **Accessibility (a11y) & Keyboard** | No automated ARIA/landmark/contrast sweep or keyboard-only focus-trap tests across all 10 `<dialog>` modals. | Regressions in keyboard navigation, IME composition (`isComposing`), or screen-reader labels. |
| **Adversarial Security & Fuzzing** | Core sanitization is unit-tested, but no dedicated attack corpus across every input vector. | XSS via crafted Markdown/SVG/`{{VAR}}`/filenames, zip-slip/zip-bomb edge cases, or unbaked redaction leaks. |
| **Export Artifact Structural QA** | DOCX/PPTX/Video/VSIX are checked by basic assertions, not full structural/round-trip validators. | Corrupt OOXML XML parts, broken rels, missing VSIX assets, or broken `npm pack` CLI binaries. |
| **Test Modularity** | `test/unit.test.ts` (114 KB) and `test/e2e.test.mjs` (67 KB) are single monolithic files. | Harder to run targeted suites quickly and harder to isolate flaky failures in CI. |
| **Real OS / Hardware Manual Gate** | No formal pre-release smoke checklist for real OS capture, Print/PDF, Polar checkout, and VS Code host. | Platform-specific issues (e.g., Linux/Wayland black frames or PiP window stacking) surface late. |

---

## 3. Five-Layer QA Architecture

```mermaid
flowchart TD
    L1["Layer 1: Static & Policy Gates (< 3s, every PR)\ntsc --noEmit | CSS var check | version parity | bundle budgets | copy lint"]
    L2["Layer 2: Modular Unit & Security Suite (< 3s, every PR)\nnode:test domains | XSS/SVG/ZIP fuzz corpus | redaction pixel proof"]
    L3["Layer 3: Playwright E2E + Layout + A11y (~45s PR / Nightly Matrix)\nChromium on PR | Chromium + Firefox + WebKit nightly | overflow & ARIA checks"]
    L4["Layer 4: Visual Snapshots & Artifact Validators (Pre-Release / Nightly)\n4-theme screenshots artifact | DOCX/PPTX XML check | VSIX + npm pack smoke"]
    L5["Layer 5: Human Pre-Release Smoke Checklist (15 min before minor/major)\nReal OS screen capture | Print/PDF | PWA offline | VS Code host | Polar $0 test"]

    L1 --> L2 --> L3 --> L4 --> L5
```

### Layer 1: Static & Policy Gates (`scripts/qa-static.mjs`)
Fast (< 3 seconds), zero-dependency checks executed on every PR via `npm run qa:static`:
1. **CSS Custom Property Integrity:** Parse `src/ui/styles/app.css` and `src/core/themes.ts` to verify every `var(--sg-...)` reference is defined across all 4 themes (`paper-light`, `midnight-slate`, `warm-editorial`, `high-contrast`), with zero undefined tokens.
2. **Manifest Version Parity:** Verify `package.json`, `package-lock.json`, `server.json`, `src/web/sw.js` cache tag, `src/mcp/mcpServer.ts` fallback, and top `CHANGELOG.md` entry all match the same semver version.
3. **Bundle Size Budgets:** Fail or warn if compiled artifacts exceed agreed ceilings:
   - `dist/web/app.js` <= 420 KB (uncompressed)
   - `dist/web/viewer.js` <= 85 KB (embedded into every standalone HTML export!)
   - `dist/cli.js` <= 280 KB
   - `dist/extension.cjs` <= 220 KB
4. **Copy & Security Hygiene Lint:**
   - Zero em dashes (`U+2014`) in `src/`, `docs/`, and `CHANGELOG.md`.
   - Zero forbidden unsafe DOM sinks (`innerHTML`, `outerHTML`, `document.write`, `eval`, `new Function`) in `src/`.
   - Verify `if (e.isComposing || e.keyCode === 229) return;` guard on custom `Enter` keydown handlers.

### Layer 2: Modular Unit & Security Corpus (`test/unit/`)
Split `test/unit.test.ts` into focused domain suites run together by `node --test dist/test/unit/*.test.js`:
- `schema-and-validator.test.ts`: Determinism, integer `0..10000` clamping, repair rules, migration readiness.
- `redaction-and-security.test.ts`: Destructive pixel baking (browser Canvas + pure-Node PNG), **adversarial XSS & sanitization corpus** (script tags, `javascript:`/`vbscript:`/`data:text/html` links, SVG `<foreignObject>`/`onload`/`xlink:href`, HTML-breaking `</script>` inside guide JSON, `{{VAR}}` containing HTML/script payloads, path traversal in `fileRef` and sidecar paths, ZIP bomb / CRC mismatch / zip-slip).
- `exporters.test.ts`: Standalone HTML (standard, watermarked, AES-GCM encrypted), Markdown (with relative assets), DOCX (valid ZIP + well-formed XML in `word/document.xml`, `word/styles.xml`, `_rels`), PPTX (valid slides + rels), and SHA-256 compliance receipt hash verification against actual exported bytes.
- `capture-and-media.test.ts`: Image dimension parsers, ZIP natural ordering, color sampler, style tokens, scene-change diff scoring, and keyframe selection edge cases.
- `cli-mcp-vscode.test.ts`: End-to-end CLI subcommands, stdio MCP protocol (`initialize`, `tools/list`, `prompts/list`, `resources/list`, all tools), VS Code sidecar hydration/restoration, and LM edit ops.
- `pro-and-branding.test.ts`: Brand Kits, Ed25519 offline license verification, Polar payload caching, and Free/Pro feature gate parity.

### Layer 3: Cross-Browser Playwright E2E, Layout & A11y (`test/e2e/`)
Split `test/e2e.test.mjs` into focused journey files so failures pinpoint the exact feature immediately:
- `01-authoring-and-stage.e2e.mjs`: Welcome screen, direct stage editing, Markdown toolbar & modal, annotations, widgets, undo/redo, sidebar keyboard navigation (`ArrowUp`/`ArrowDown`, `Shift` multi-select, `Delete` + `Ctrl+Z`).
- `02-offline-viewer-and-privacy.e2e.mjs`: Standalone HTML export (standard + watermarked + AES-GCM encrypted), strict network interceptor asserting **0 outbound requests**, destructive pixel-bake proof, interactive click-through tour, quiz/checklist/template widgets, Print/PDF button, and full-screen mode.
- `03-capture-and-media.e2e.mjs`: Single Tab Snapshot (with delayed black initial frame), Record Workflow (Auto-Capture default ON, live `<video>` preview, 3-step Free limit banner, browser `Stop sharing` track-ended commit), Keyframe Extractor auto-detect with `Infinity` WebM duration fallback, and Canva/Figma `.zip` import.
- `04-pro-branding-and-exports.e2e.mjs`: Watermarked Pro preview, Polar license activation mock, Brand Kits + `{{VAR}}` pre-fill, Reusable Redaction Masks batch-apply, Watermark + Compliance Receipt download, DOCX/PPTX/Video export start + cancel.
- `05-layout-themes-and-a11y.e2e.mjs`:
  - **Responsive Layout Invariants** at `1360x860` and `1024x768`: `header.scrollWidth <= header.clientWidth`, single-row toolbar (`toolbarRowCount === 1`), zero horizontal page overflow.
  - **Theme Sweep** across `paper-light`, `midnight-slate`, `warm-editorial`, `high-contrast`: zero console errors, zero `pageerror`, and computed text/background luminance contrast check on key controls.
  - **Dialog & Keyboard Accessibility:** Every `<dialog>` opens, has a labelled heading (`aria-labelledby`), closes cleanly on `Escape` and backdrop light-dismiss, and returns sensible focus; shortcuts (`1`-`6`, `V`, `Delete`, `Backspace`, `?`) never hijack typing inside inputs/textareas.

**Execution Cadence:**
- **Every PR / push to `main`:** Full suite on **Chromium** (~20-30s).
- **Nightly CI + Release workflow (`.github/workflows/qa-nightly.yml`):** Full E2E matrix on **Chromium + Firefox + WebKit** (handling browser-specific capability detection cleanly, e.g. verifying Floating Snap Bar hides on Firefox/WebKit while Record Workflow works cleanly).

### Layer 4: Visual Snapshots & Package Artifact Validation
1. **Committed Visual Audit Harness (`scripts/qa-visual.mjs`):**
   - Captures standardized screenshots (Welcome screen, Editor in all 4 themes, `1024x768` compact layout, Capture Popover, Capture Dock active + limit-reached, Keyframe Extractor, Export Dialog, Guide Settings, Pro Dialog, Standalone Viewer).
   - Uploaded as a GitHub Actions build artifact on release PRs and nightly runs so humans can visually scan every screen in 60 seconds before shipping (no brittle pixel-diff false positives from Ubuntu font rendering!).
2. **Packaging Smoke Tests (`scripts/qa-package.mjs`):**
   - **VSIX Audit:** Run `npm run package`, unzip `dist/vsix/*.vsix`, assert `extension/dist/extension.cjs`, `extension/dist/vscode/webview.js`, `extension/assets/icon.png` exist, and assert no `test/`, `docs/audits/`, or stray `.map` bloat leaked into the VSIX.
   - **npm CLI/MCP Pack Smoke Test:** Run `npm pack --dry-run --json` and verify `dist/cli.js` executes `--help` and `mcp` cleanly from a clean temp working directory.
   - **OOXML Structural Check:** Parse every XML entry inside exported `.docx` and `.pptx` archives to guarantee well-formed XML and non-empty embedded media parts.

### Layer 5: Release-Blocking Quality Gates (P0 Invariants)
A release MUST NOT ship if any of the following fail:
1. **Privacy Guarantee:** Any redaction pixel leaks into exported HTML/Markdown/DOCX/PPTX/Video, or unbaked redactions export silently without explicit override.
2. **Offline Guarantee:** Any standalone exported `.html` triggers an outbound network request (`http://` or `https://`).
3. **Security Guarantee:** Any XSS payload executes in Editor, Preview, or exported HTML; any path traversal escapes workspace root in CLI/MCP/VS Code.
4. **Data Integrity Guarantee:** Saving/reloading a `.stepguide` loses steps, annotations, or widgets; Undo/Redo corrupts step state; browser `Stop sharing` drops snapped steps.
5. **Commercial Integrity Guarantee:** Pro gates unlock/lock inconsistently between Web and VS Code, cached license fails offline, or Watermarked Pro Preview exports without its preview watermark.

---

## 4. Defect Severity & Triage Rules

| Severity | Definition | Examples | Action Required |
| :--- | :--- | :--- | :--- |
| **P0 (Blocker)** | Privacy leak, data loss, XSS, broken build/deploy, broken paid activation. | Unbaked redactions exported; `Stop sharing` loses all snapped steps; Polar key fails to unlock Pro. | Fix immediately; block release or ship hotfix same day; add automated regression test. |
| **P1 (High)** | Core workflow broken or unusable on a primary OS/browser. | Single Tab Snapshot returns black image; Floating Bar auto-snaps when manual expected; rapid `Shift+ArrowDown` skips steps. | Fix before next release; add automated test (or manual smoke item if OS-bound). |
| **P2 (Medium)** | Visual overlap, confusing UX copy, minor keyboard quirk, non-blocking edge case. | Badge number off-center; toolbar wraps at `1024px`; subtle limit-reached copy. | Fix in current polish pass or next minor release; add CSS/layout assertion where practical. |
| **P3 (Low)** | Minor cosmetic polish or niche browser enhancement. | Tooltip wording tweak; extra keyboard shortcut hint. | Batch into regular polish passes. |

### The "Escaped Bug -> Permanent Test" Rule
Every P0/P1 bug discovered outside CI must add an automated guard. Recent `v0.5.0` examples that now live permanently in `test/e2e.test.mjs`:
- *Single Tab Snapshot black frame on Linux/Wayland* -> mock stream emits 180ms black frame before real pixels; E2E asserts captured image pixels are non-black.
- *Clicking browser "Stop sharing" lost snapped steps* -> E2E dispatches `track.dispatchEvent(new Event('ended'))` and asserts all 3 steps commit to the guide.
- *Rapid `Shift+ArrowDown` race on CI* -> E2E fires back-to-back `Shift+ArrowDown` and asserts 3 multi-selected steps + atomic `Delete` + `Ctrl+Z` restore.

---

## 5. Phased Implementation Plan

### Phase 1: Fast Static & Release Gates (Target: `v0.5.1`, ~2 hours)
- [ ] Add `scripts/qa-static.mjs` (`npm run qa:static`): CSS variable validation across all 4 themes, manifest version parity, bundle size ceilings, zero em-dash lint, and forbidden DOM sink scan.
- [ ] Promote visual screenshot capture into `scripts/qa-visual.mjs` (`npm run qa:visual`) and upload screenshots as a workflow artifact on release/manual dispatch.
- [ ] Add `scripts/qa-package.mjs` (`npm run qa:package`) to verify VSIX contents and `npm pack --dry-run` CLI/MCP integrity.
- [ ] Wire `npm run qa:static` into `.github/workflows/ci.yml` and `.github/workflows/release.yml`.

### Phase 2: Cross-Browser Matrix, Modular Suites & Security Corpus (Target: `v0.5.2`)
- [ ] Split `test/unit.test.ts` into `test/unit/*.test.ts` and `test/e2e.test.mjs` into `test/e2e/*.e2e.mjs`.
- [ ] Add `test/unit/security-fuzz.test.ts` with a comprehensive XSS / SVG / ZIP / `{{VAR}}` / path-traversal attack matrix.
- [ ] Add `test/e2e/05-layout-themes-and-a11y.e2e.mjs` (responsive overflow assertions at `1024px` & `1360px`, 4-theme contrast check, `<dialog>` keyboard/light-dismiss sweep, IME composition guard verification).
- [ ] Add `.github/workflows/qa-nightly.yml` running the full E2E suite across **Chromium, Firefox, and WebKit** every night and on manual dispatch.

### Phase 3: Deep Platform QA (Target: `v0.6.0`)
- [ ] Add VS Code Extension Host integration smoke test (`@vscode/test-electron` or headless webview protocol harness) covering `New Guide`, `Open .stepguide`, sidecar image hydration, and `Export HTML`.
- [ ] Add OOXML XML well-formedness & image embedding validator for exported `.docx` and `.pptx` files in `test/unit/exporters.test.ts`.
- [ ] Add Playwright service-worker offline reload test (load PWA -> go offline via `context.setOffline(true)` -> reload -> verify editor still loads and exports).

---

## 6. Appendix: Pre-Release Human Smoke Checklist (15 Minutes)

Run this checklist manually before tagging any minor or major release (`v0.x.0`).

### A. Real Screen Capture & Browser Quirks (5 min)
- [ ] **Single Tab Snapshot:** Pick another browser tab -> verify crisp non-black screenshot lands in the guide.
- [ ] **Floating Snap Bar (Chrome/Edge):** Open Floating Bar -> click `Choose Screen / Window to Share` -> pick Entire Screen -> switch across 2 tabs + 1 desktop app -> verify nothing auto-captures until **Snap Step** is clicked -> verify **Free Limit Reached (3 / 3)** banner appears clearly -> click **Finish**.
- [ ] **Record Workflow (Auto-Capture):** Pick Entire Screen -> switch to another tab and click around -> click browser **Stop sharing** -> return to Step Guide Studio -> verify steps auto-captured (and Step Guide Studio itself was NOT captured).
- [ ] **Firefox / Safari spot check (if available):** Confirm Floating Snap Bar is hidden, Record Workflow works, and dialogs close on `Esc` / backdrop click.

### B. Editing, Privacy & Exports (5 min)
- [ ] **Sidebar keyboard flow:** `Up`/`Down` between steps, `Shift+Down` to select multiple, `Delete` to remove, `Ctrl+Z` to restore.
- [ ] **Destructive Redaction:** Draw a Hide Info box, lock it in, export Single-File Interactive HTML, open the `.html` file via `file://` in a fresh private tab with DevTools Network tab open -> confirm **0 network requests** and redacted pixels cannot be uncovered in DOM/DevTools.
- [ ] **Print / Save as PDF:** Click `Print / Save as PDF` in Export -> verify print preview looks clean (light ink-safe background even if editing in Midnight Slate).
- [ ] **Office & Video Preview:** Toggle **Pro Preview** (or Pro key) -> open exported `.docx` in LibreOffice/Word and `.pptx` in LibreOffice/PowerPoint to visually confirm annotated images, tables, and brand logo render cleanly.

### C. PWA Offline, VS Code & Licensing (5 min)
- [ ] **PWA Offline Reload:** Load `https://stepguide.studio` -> disconnect network / toggle DevTools Offline -> hard-refresh -> confirm app loads from `sw.js` cache.
- [ ] **VS Code Extension:** Open a `.stepguide` file in VS Code -> verify Reader Preview opens cleanly, edit a step title, save, and verify sidecar relative image paths stayed intact in `git diff`.
- [ ] **Polar Pro License Smoke Test (on licensing/pricing changes):** Activate an `SGS-` key -> reload offline -> verify Pro features remain unlocked without network access.
