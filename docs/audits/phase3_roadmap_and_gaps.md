# Phase 3+ Roadmap: Current Pain Points, Missing Capabilities & Next Phases

> Date: 2026-12-04 | Status: **Phase 2 Wrapped & Ready for Phase 3 Planning** | Scope: Product gaps, UX pain points, and prioritized roadmap focusing on standardized Agent -> Human visual explanations and IDE workflows.

---

## 1. Honest Audit: What Is Missing & Current Pain Points

Phase 2 shipped the full UX/readability polish (themes, contrast, print, zoomLoupe rendering, viewport-locked editor, direct-manipulation drag/resize handles, multi-guide IndexedDB library, top-bar Settings dialog, CLI improvements) and the working VS Code extension (`CustomTextEditorProvider` + 4 native Language Model Tools).

Testing the extension end-to-end reveals concrete gaps and friction points across three areas:

### A. Agent -> Human Workflow Gaps (Highest Leverage)
1. **No MCP Server yet (VS Code LM Tools only):**
   - Today `#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, and `#stepguideExport` work natively inside VS Code Copilot Chat, while agents in Antigravity, Claude Code, Cursor, Codex, or Windsurf have to shell out to `node dist/cli.js`.
   - Missing a zero-dependency stdio **MCP server** (`stepguide mcp`) sharing the same pure core so any MCP-capable coding agent can create, edit, and export `.stepguide` walkthroughs natively.
2. **No autonomous CLI/LM-tool redaction pixel-baking:**
   - `redactPixels.ts` is pure Node RGBA math, yet `redactBaker.ts` relies on browser `<canvas>`. When an agent captures screenshots with `--redact` / `redactSelectors`, `export-html` and `export-md` block with `UnbakedRedactionError` and require a human to open the UI to bake pixels.
3. **No IDE code-linked steps (`fileRef` jump-to-code):**
   - When a coding agent explains a PR, architecture flow, or bug fix inside VS Code, `code` steps are static snippets. Steps cannot yet link to a workspace file and line range (e.g., `src/auth.ts:42-78`) with a 1-click **"Open in Editor"** jump button.
4. **Agent-created guides open in Edit Mode instead of Reader-First Preview:**
   - When an agent calls `#stepguideCreate` (`openInEditor: true`) to explain something to a human, opening directly in **Preview (Interactive Tour)** mode (with a 1-click switch to **Edit**) gives a much calmer, distraction-free reading experience.
5. **LM Tool media ergonomics:**
   - `stepguide_create` accepts `imagePath` but defaults dimensions to `1280x720` instead of reading real PNG/WebP/SVG dimensions (as `src/cli/stepguide.ts` already does).
   - `stepguide_edit` cannot yet attach or replace a step's `media` screenshot directly.

### B. Editor & Viewer UX Pain Points
1. **No `Zoom Loupe` creation tool in the Editor toolbar:**
   - `zoomLoupe` annotations are validated in Schema v1 and rendered in both Viewer and StageCanvas, but authors cannot yet draw or adjust them directly from the toolbar (JSON/agent-only today).
2. **Non-interactive Markdown checklists in Viewer:**
   - `- [ ]` checklists render visually, but readers following a runbook or agent-generated verification guide cannot click checkboxes to check off completed items during a session.
3. **No inline canvas text editing or keyboard shortcut overlay (`?`):**
   - Editing a hotspot tooltip or callout badge requires moving focus to the right inspector panel instead of double-clicking directly on the canvas badge.
   - Keyboard shortcuts (`Ctrl+Z`, `Ctrl+Y`, `Escape`, arrow nudging, `Home`/`End`) are implemented but undiscoverable without a `?` shortcut sheet.
4. **Long-guide navigation (12+ steps):**
   - `.sg-step-dots` gets crowded on guides with 12+ steps; Scrollable Guide Mode has no mini Table of Contents / step-jump bar.
5. **VS Code theme auto-follow option:**
   - Opening a `.stepguide` inside a dark VS Code theme defaults to `paper-light` unless changed in the file. Offering a non-destructive viewer option (or quick toggle) makes IDE reading feel more native without mutating the Git-tracked file.

### C. Packaging, Testing & Distribution Gaps
1. **Missing Marketplace assets:** No `LICENSE` file yet, no `128x128` PNG VS Code extension icon, and no `192x192` / `512x512` PNG PWA icons (only inline SVG currently).
2. **Not yet installable via `npx` / Marketplace / Open VSX:** CLI requires local repo (`node dist/cli.js`), and the extension is currently packaged manually via `vsce`.
3. **Test coverage gaps:** No automated unit tests yet for `src/cli/playwrightHelper.ts` (`StepGuideRecorder`) and no Playwright E2E test simulating the VS Code `StudioHostAdapter` bridge.

---

## 2. Proposed Next Phases

### Phase 3: Agent-First Superpowers & IDE Deepening (Recommended Next)
Focus squarely on making Step Guide Studio the best standardized medium for **AI agents explaining code, UI, and workflows to humans**:

1. **Zero-Dependency MCP Server (`stepguide mcp`)**
   - Expose `stepguide_read`, `stepguide_create`, `stepguide_edit`, and `stepguide_export` over stdio JSON-RPC MCP, reusing `src/vscode/lmOps.ts`, `src/core/validate.ts`, and exporters.
   - Enables native tool use from Antigravity, Claude Code, Cursor, Windsurf, and Codex.
2. **Clickable Code-Linked Steps (`fileRef`) in Schema v1 (Backward-Compatible Optional Field)**
   - Optional `metadata.fileRef?: { path: string; startLine?: number; endLine?: number }` (or step-level `codeRef`).
   - In VS Code, renders a crisp **"Open `src/foo.ts:42`"** button that opens the file and highlights the exact line range beside the walkthrough. In standalone HTML, renders cleanly as a subtle source badge.
3. **Reader-First Preview Mode & LM Tool Polish**
   - Add `openMode: 'preview' | 'edit'` support (defaulting to `'preview'` when an agent opens a walkthrough for a human to read, with 1 click to switch to `'edit'`).
   - Auto-detect real PNG/WebP/SVG dimensions in `stepguide_create` and add `attachImage` / `media` support in `stepguide_edit`.
4. **Autonomous Headless Redaction Baking (CLI + MCP + LM Tools)**
   - Add a headless redaction-baking path (pure-Node PNG codec or optional Playwright canvas baker) so agents can capture screenshots, apply PII redactions, bake pixels destructively, and export share-ready offline `.html` with zero manual intervention.

### Phase 4: Reader & Authoring Delight
1. **Interactive Runbook Checklists:** Clickable `- [ ]` / `- [x]` checkboxes in `ViewerApp` (session-scoped state + completion count) for human-followed SOPs and verification checklists.
2. **Canvas & Long-Guide Ergonomics:**
   - Add `Zoom Loupe` drawing/resizing tool to `StageCanvas` and Editor toolbar.
   - Double-click hotspot/callout badges on canvas for inline text editing.
   - Add keyboard shortcut cheat sheet (`?`) and compact step-jump selector / mini ToC for 10+ step guides.
3. **Workflow Templates:** Built-in starter templates (*PR / Feature Walkthrough*, *Bug Reproduction*, *Verification Runbook*, *Onboarding Checklist*) accessible from both VS Code (`New Step Guide from Template`) and Web App.
4. **IDE Capture & Assisted Marker Placement (from AI Agent Field Feedback):**
   - Native VS Code workspace screenshot picker / OS screen-capture command (bridging Electron's `getDisplayMedia` restriction in VS Code webviews).
   - Optional local OCR / Playwright DOM-text lookup helper to suggest `0..10000` permille hotspot coordinates for button labels (e.g., `"Install"`, `"Save"`) automatically.

### Phase 5: Public Distribution & Validation (When Ready to Publish)
1. Add `LICENSE` (e.g., MIT), `128x128` PNG extension icon, `192x192` & `512x512` PNG PWA icons, and Marketplace demo GIFs/screenshots.
2. Add GitHub Actions release workflows for:
   - **VS Code Marketplace + Open VSX** (`.vsix` publish on release tag).
   - **npm** (`stepguide` CLI + MCP server runnable via `npx stepguide`).
   - **GitHub Pages / Cloudflare Pages** live PWA on custom domain (`stepguidestudio.com` / `stepguide.app`).
3. **Decision Gate (Parked):** Evaluate real user demand before investing in Tauri v2 OS-level click-hook desktop capture or DOCX/PPTX/Confluence exporters.
