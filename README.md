<p align="center">
  <img src="https://raw.githubusercontent.com/Slate-and-Pulse/step-guide-studio/main/docs/media/step-guide-studio.png" alt="Step Guide Studio" width="340" />
</p>

# Step Guide Studio

**A local-first, offline step-by-step guide and single-file interactive HTML walkthrough studio for VS Code, Cursor, Windsurf, Antigravity, VSCodium, and the Web ([stepguide.studio](https://stepguide.studio)) - bridging human-to-human SOPs and AI-agent visual walkthroughs with zero cloud uploads.**

> **Try it right now in your browser (no signup required):**
> [Launch Step Guide Studio at **stepguide.studio**](https://stepguide.studio) · [Share feedback / issues](https://github.com/Slate-and-Pulse/step-guide-studio/issues) · [Agent Skill (`SKILL.md`)](skills/step-guide-studio/SKILL.md)

Explaining a multi-step software workflow usually forces a bad compromise: hand-annotated screenshots in Word/Notion take 45 minutes and break when one button moves; screen-recording videos are unsearchable and painful to follow; and cloud SOP SaaS tools charge per seat while uploading sensitive internal screens to third-party servers.

**Step Guide Studio** turns screenshots, notes, interactive checklists, code blocks, and SVG diagrams into polished walkthroughs in 90 seconds, 100% locally - inside VS Code or in your browser at **[stepguide.studio](https://stepguide.studio)**. Drop numbered click hotspots, highlights, arrows, callouts, zoom loupes, and **destructive pixel-baked PII redactions**, then export a single self-contained offline **`.html`** file (with both **Interactive Click-Through Tour Mode** and **Scrollable Printable Guide Mode**) or clean **Markdown**.

---

## See It in Action

### 1. Zoom Loupe, Visual Annotations & Destructive PII Redaction
![Visual editor showing a resizable 2x Zoom Loupe magnifying dense UI, drawing a PII redaction box, and 1-click destructive pixel baking with separated left sidebar step cards and right Inspector cards](https://raw.githubusercontent.com/Slate-and-Pulse/step-guide-studio/main/assets/demos/annotate-and-redact.gif)
*Mark up screenshots with numbered click hotspots, highlights, arrows, callouts, and resizable **Zoom Loupes** (`1.25x-4x`) with preset and custom hex colors - then draw **Redact PII** boxes and bake them **destructively into image pixels** before exporting so sensitive emails, tokens, and customer data never leave your device.*

### 2. Interactive Click-Through Tour, Sticky Navigation & Runbook Checklists
![Focused Interactive Tour viewer showing pulsing click hotspots that advance steps, redacted screenshots, interactive runbook checkboxes updating from 2/3 to 3/3 checked, and the sticky top Previous, Next Step, and Finish navigation bar](https://raw.githubusercontent.com/Slate-and-Pulse/step-guide-studio/main/assets/demos/interactive-tour-and-checklists.gif)
*Share one self-contained offline `.html` file that works in any browser with zero network requests: readers step through via pulsing click hotspots or the sticky top **Previous / Next Step / Finish** bar, check off interactive runbook tasks (`X/Y checked`), zoom dense screenshots in a full-size **Lightbox**, or flip to **Scrollable Guide** for clean printing and PDF.*

### 3. Themes, Workflow Templates & Local Offline Export
![Switching to Midnight Slate in the 2x2 palette menu with the theme-adaptive Pulse Step logo, loading the PR Feature Walkthrough template, and opening the local Export Offline Walkthrough dialog](https://raw.githubusercontent.com/Slate-and-Pulse/step-guide-studio/main/assets/demos/themes-templates-and-export.gif)
*Switch seamlessly between **Paper Light**, **Midnight Slate**, **Warm Editorial**, and **High Contrast** via the 2x2 palette menu (with a theme-adaptive logo), start fast from the Welcome Screen, built-in **Workflow Templates**, or **Starter Demos**, and export 100% offline HTML, Markdown, deterministic `.stepguide` JSON, or Pro Word (`.docx`), PowerPoint (`.pptx`), Animated Video Reel (`.webm`), & AES-GCM encrypted HTML.*

---

## Why Step Guide Studio?

- **Privacy by default & destructive pixel redaction** - Zero mandatory backend servers, zero telemetry, and zero silent cloud uploads. Redaction boxes (`pixelate`, `solid`, `blur`) are mathematically baked into exported WebP/PNG pixels (in both browser `<canvas>` and pure-Node headless CLI/MCP baking) and stripped from exported JSON.
- **One offline `.html` file, two viewing modes** - Every exported `.html` walkthrough embeds the compact runtime (`viewer.js`) and WebP-compressed screenshots with a strict Content Security Policy (`default-src 'none'`). Readers get an **Interactive Click-Through Tour** with pulsing hotspots and sticky top navigation plus a **Scrollable Printable Guide** with `@media print` ink-safe light reset.
- **Deterministic `.stepguide` v1 format** - Clean, Git-friendly 2-space JSON with sorted IDs and integer `0..10000` normalized permille coordinates. Click **Replace Screenshot** when a UI changes and every hotspot, highlight, arrow, zoom loupe, and redaction stays accurately aligned across screen resolutions.
- **Humans and AI agents co-author the same walkthrough** - Coding agents and QA pipelines create or update `.stepguide` files via native **VS Code Language Model Tools**, the zero-dependency **stdio MCP server (`stepguide mcp`)**, the **`stepguide` CLI**, or the **Playwright recorder**, and humans polish visuals or open clickable `fileRef` code links side-by-side in VS Code.

---

## Key Capabilities

### Visual Editor & Authoring
- **Fast Capture & Import:** Paste screenshots directly (`Ctrl/Cmd+V`), drag-and-drop PNG/JPG/WebP/SVG images, import a `.zip` bundle of screenshots/Canva/Figma slides, pick files, or capture a browser tab (`getDisplayMedia` on [stepguide.studio](https://stepguide.studio)).
- **Direct On-Stage Editing & Calm Inspector:** Click directly on the full-width center stage to edit step titles, rich Markdown instructions (with formatting toolbar + Split Preview modal), callout banners, code blocks, and all 6 offline Step Widgets (`File Download`, `Checklist`, `Copyable Message`, `Knowledge Check`, `FAQ / Details`, `Quick Links`). Collapse the left Steps (`[`) or right Inspector (`]`) pane anytime for distraction-free writing.
- **Uploaded Image Size Control & Complete Annotation Suite:** Resize uploaded screenshots from `25%` to `100%` (via stage width selector, right-edge drag handle, or Inspector presets/slider) with pixel-locked `0..10000` overlays for **Hotspot** (`1`), **Highlight** (`2`), **Arrow** (`3`), **Callout** (`4`), **Zoom Loupe** (`5` with `1.25x-4x` magnification), and **Hide Info / Redact PII** (`6`), plus **Bake All Guide Redactions**.
- **Explicit Save + Live Local Auto-Save:** Every edit auto-saves privately in IndexedDB (`Saved locally`), and clicking **Save** (`Ctrl/Cmd+S`) saves your editable `.stepguide` file directly to disk (in-place via File System Access API on Chromium, or direct download fallback).
- **Workflow Templates, Starter Demos & Built-in App Guides:** Launch from 4 structured templates, 3 interactive starter demos, or 4 built-in interactive App Guides, plus `?src=<url>` read-only sharing and Brand Kit / Design Token import.
- **Optional Zero-Backend AI Assist:** Core authoring works 100% offline with zero AI setup. Optionally connect offline **Demo Mode**, BYOK (**Google Gemini**, **OpenAI**, **Anthropic**, **OpenRouter**), or local **Ollama** to polish step copy, rewrite for an audience, or draft steps from an outline. API keys stay strictly on your device.

### Using in VS Code, Cursor, Windsurf & Antigravity
1. **Create a guide:** Run **`Step Guide Studio: New Step Guide`** from the Command Palette (`Ctrl+Shift+P`) and pick **Blank Step Guide** or one of the 4 workflow templates.
2. **Open any `.stepguide` file:** Agent-authored guides open in calm **Reader-First Preview** mode (with 1 click to switch into **Edit**) and clickable **`Open file:line`** buttons that jump straight to workspace code beside the walkthrough.
3. **Export offline:** Click the **Export** icon (or run **`Step Guide Studio: Export Interactive HTML`**) to save a self-contained `.html` walkthrough or clean Markdown.

### AI Agent Integration (VS Code LM Tools, MCP Server & CLI)

#### Native VS Code Language Model Tools
When installed in VS Code, Step Guide Studio registers five tools discoverable in Chat / Agent Mode:

| Tool | Reference | Purpose |
| :--- | :--- | :--- |
| `stepguide_read` | `#stepguideRead` | Inspect `.stepguide` metadata, steps, natural dimensions, `fileRef` links, widgets, and annotations without base64 image bloat |
| `stepguide_create` | `#stepguideCreate` | Create a deterministic `.stepguide` file (with or without screenshots), optional one-shot `exportHtmlPath`, and `openInEditor: true` |
| `stepguide_edit` | `#stepguideEdit` | Apply structured batch edits (`updateMeta`, `addStep`, `updateStep`, `deleteStep`, `reorderSteps`, `addAnnotation`, `deleteAnnotation`, `addWidget`, `deleteWidget`) with live visual sync |
| `stepguide_import_images` | `#stepguideImportImages` | Turn a folder or `.zip` bundle of screenshots / Canva / Figma slides into ordered steps (with optional one-shot `exportHtmlPath`) |
| `stepguide_export` | `#stepguideExport` | Export to self-contained offline `.html`, Markdown, Word (`.docx`), or PowerPoint (`.pptx`) with `bakeRedactions: true` |

#### Zero-Dependency Stdio MCP Server & CLI
Connect Antigravity, Claude Code, Cursor, Windsurf, or Codex over stdio JSON-RPC (exposes tools, `explain_as_walkthrough` prompt, and `stepguide://schema` + `stepguide://quickstart` resources):

```bash
npx -y step-guide-studio mcp --root /path/to/workspace
# Or inside a local checkout:
node dist/cli.js mcp
```

Or drive workflows directly from scripts and CI:

```bash
npx -y step-guide-studio create guide.stepguide --title "Deploy Checklist"
npx -y step-guide-studio import-images ./screens.zip --guide guide.stepguide --create
npx -y step-guide-studio add-step guide.stepguide --kind image --title "Open Settings" --image ./shot.png --file-ref src/settings.ts:12-40
npx -y step-guide-studio bake guide.stepguide
npx -y step-guide-studio export-html guide.stepguide --out guide.html --bake
```

See [skills/step-guide-studio/SKILL.md](skills/step-guide-studio/SKILL.md) and [`https://stepguide.studio/llms.txt`](https://stepguide.studio/llms.txt) for the complete agent skill, JSON schema, and Playwright recorder reference.

---

## Commands & Keyboard Shortcuts

### VS Code Commands

| Command | Description |
| :--- | :--- |
| `Step Guide Studio: New Step Guide` | Create a new `.stepguide` file from Blank or a Workflow Template |
| `Step Guide Studio: Open Existing Step Guide` | Pick a `.stepguide` file from the current workspace or browse from disk |
| `Step Guide Studio: Open Visual Editor` | Open the active `.stepguide` file in the Step Guide Studio editor |
| `Step Guide Studio: Export Interactive HTML` | Export the active `.stepguide` file to a standalone offline `.html` walkthrough |

### Keyboard Shortcuts (Press `?` in App)

| Key | Action |
| :--- | :--- |
| `V` | Select / move / resize tool |
| `1` - `6` | Hotspot (`1`), Highlight (`2`), Arrow (`3`), Callout (`4`), Zoom Loupe (`5`), Redact PII (`6`) |
| `Double-click` | Edit hotspot or callout text inline on the canvas |
| `Ctrl/Cmd + S` | Save editable `.stepguide` file to disk (also auto-saved in browser) |
| `Ctrl/Cmd + V` | Paste screenshot from clipboard |
| `Ctrl/Cmd + Z` / `Shift + Z` | Undo / Redo (40-step history) |
| `Arrow Keys` (+ `Shift`) | Nudge selected annotation (hold `Shift` for coarse steps) |
| `Delete` / `Backspace` | Delete selected annotation |
| `[` / `]` | Collapse or expand Left Steps sidebar / Right Inspector |
| `Esc` | Clear selection, close dialog, or return to Select tool |
| `←` / `→` / `Home` / `End` | Step navigation in Interactive Tour Preview & exported HTML |

---

## Documentation & Local Development

| Document | Purpose |
| :--- | :--- |
| **[DEVELOPMENT.md](DEVELOPMENT.md)** | Local build, unit & Playwright E2E testing, `.vsix` packaging, and PWA deployment |
| **[docs/ARCHITECTURE_AND_STRATEGY.md](docs/ARCHITECTURE_AND_STRATEGY.md)** | Architecture, `.stepguide` Schema v1, destructive redaction design, and roadmap |
| **[docs/PRODUCT_BRIEF.md](docs/PRODUCT_BRIEF.md)** | Product vision, target workflows, and positioning |
| **[skills/step-guide-studio/SKILL.md](skills/step-guide-studio/SKILL.md)** | Bundled AI agent skill for MCP, CLI, and Playwright capture |

```bash
npm install
npm run build        # Build web PWA, standalone viewer, CLI/MCP, and VS Code extension
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm run test:all     # Build + typecheck + 54 unit tests + 7 Playwright E2E suites
npm run package      # Build distributable step-guide-studio-*.vsix
```

## License

Licensed under the [PolyForm Shield License 1.0.0](LICENSE).
