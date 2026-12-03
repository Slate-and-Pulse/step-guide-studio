# Strategy & Technical Architecture - Step Guide Studio

> Status: Confirmed Strategy & Architecture v1.1 (aligned with [PRODUCT_BRIEF.md](./PRODUCT_BRIEF.md) and proven `semantic_canvas` engineering patterns).
> Brand: **Step Guide Studio** | File extension: **`.stepguide`** | CLI: **`stepguide`** (chosen over `.stepbook` to match the brand cleanly and avoid collision with `stepbook.dev`).

---

## 1. Product Vision: The Human <-> AI Visual Walkthrough Medium

Most step-by-step documentation tools assume a one-way human workflow (record screen -> upload to cloud -> share link). **Step Guide Studio** widens that into a privacy-first, local-first visual communication medium that bridges **three symmetric workflows** over one open, deterministic `.stepguide` file format:

1. **Human -> Human (Core SOP & Interactive Demo Utility):**
   - Capture screenshots (paste, drop, file picker, or browser tab capture), place pixel-exact numbered click hotspots, draw arrows/highlights/callouts, apply **destructive pixel-baked PII redaction**, and export a self-contained **Single-File Interactive HTML Guide**, clean **Markdown**, or **Print-Ready PDF** - with zero cloud uploads.
2. **AI Agent -> Human (Visual Explanations Instead of Text Walls):**
   - Today, coding agents, browser agents, QA pipelines, and DevOps assistants dump long prose or disconnected PNGs when explaining UI changes, bug reproductions, or manual setup steps (OAuth, DNS, cloud consoles, internal ERPs).
   - Using the zero-dependency `stepguide` CLI, thin Playwright helper, and bundled `SKILL.md`, any AI agent can assemble a crisp, clickable, step-by-step visual walkthrough (combining real screenshots, hotspots, callouts, terminal commands, or SVG diagrams) and hand the human a single offline `.html` or editable `.stepguide` file.
3. **Human -> AI Agent (Structured Visual Context):**
   - A human documents a real internal workflow, UX change request, or bug reproduction in 60 seconds, redacting sensitive customer fields.
   - An AI agent runs `stepguide inspect --compact` to read the structured steps, normalized click coordinates, intent labels, and notes without drowning its context window in raw base64 image payloads.

### Mixed-Media Step Support
Screenshots with interactive click hotspots are the primary experience, complemented by lightweight non-image steps so both humans and AI agents can explain full end-to-end workflows:
- **`image` (default):** Screenshot with interactive click hotspots, highlight boxes, arrows, callouts, zoom loupes, and destructive redaction regions.
- **`code`:** Syntax-clean terminal command or config snippet with 1-click copy (prerequisites, CLI verification steps, agent-authored runbooks).
- **`diagram`:** Sanitized inline SVG diagram (architecture overviews, flow diagrams, agent-drawn concept steps).
- **`note`:** Clean intro, decision checkpoint, interactive Markdown checklist (`- [ ]` / `- [x]`), or completion summary step.

---

## 2. Reusing the `semantic_canvas` Playbook

We deliberately carry over every high-leverage engineering, UX, and distribution pattern validated in `semantic_canvas`, while adapting for binary media, destructive redaction, and interactive walkthrough viewing.

| Learning from `semantic_canvas` | How We Reuse / Adapt It in Step Guide Studio |
| :--- | :--- |
| **Zero-bloat UI stack** (strict TS + Preact + modern vanilla CSS + `esbuild`) | Identical stack: `jsx: "automatic"` (`preact`), Baseline + Chromium modern CSS (`Popover API`, `CSS Anchor Positioning`, `color-mix()`, `:has()`, container queries, `@starting-style`), zero heavy UI frameworks. |
| **Multi-target `esbuild` pipeline** | One `esbuild.config.mjs` outputs `dist/viewer.js` (minified standalone viewer IIFE), `dist/web/` (installable PWA), and `dist/cli.js` (zero-dependency Node 22 CLI) - plus `dist/extension.js` in Phase 3. |
| **Deterministic Git-friendly JSON schema** | `.stepguide` v1 uses canonical 2-space JSON, sorted keys/IDs, integer normalized coordinates (`0..10000`), and zero ephemeral viewport noise. |
| **Single-File Interactive HTML export** (`viewerMain.tsx` -> `viewer.js`) | Same embedding pattern: compiled `viewer.js` + CSS + sanitized JSON payload inside one offline `.html` file, with a subtle *"Created offline with Step Guide Studio"* footer badge for organic viral growth. |
| **Zero-signup `$0` PWA + `?src=<url>` viewer** | Static PWA on GitHub Pages / Cloudflare Pages with version-stamped `?v=` asset URLs, versioned SW cache keys, localhost SW auto-unregister, and `?src=<url>` read-only opening + 1-click *"Open Editable Copy"*. |
| **Optional Zero-Backend AI Engine** | Same BYOK + Local Ollama + Offline Demo pattern (`demo`, `gemini`, `openai`, `anthropic`, `openrouter`, `openai-compatible`), keeping API keys strictly in local browser storage and core editing 100% functional with zero LLM calls. |
| **Built-in starter demos & Visual Guide** | 3 realistic, zero-network synthetic starter guides on the empty state (*Configure 2FA in Admin Panel*, *Reproduce a Checkout Bug*, *Deploy via CLI + Verify UI*) plus an in-app Visual Guide. |
| **Calm multi-theme system** | Shared design tokens across Editor and Exported Viewer: **Paper Light**, **Midnight Slate**, **Warm Editorial**, and **High Contrast**. |
| **Agent-native CLI + `SKILL.md`** | Zero-dependency `dist/cli.js` sharing `src/core/` with token-efficient compact digests (`inspect --compact`), atomic batch edits, `validate --fix`, and a bundled `SKILL.md`. |
| **Test & CI rigor** | Single `npm test` runs `esbuild`, `tsc --noEmit`, Node unit tests, and Playwright E2E covering BOTH the Web Editor and actual exported standalone `.html` files (Ubuntu DejaVu font tolerance, IME `isComposing` guards, no em dashes). |
| **Shared cross-chat audits** | Roadmaps, release audits, and design decisions live under `docs/audits/` in Git. |

---

## 3. System Architecture & Module Boundaries

```mermaid
flowchart TD
    subgraph Core["Shared Pure Core (Zero DOM / Zero Node)"]
        Schema["schema.ts (.stepguide v1 types & canonical serializer)"]
        Validate["validate.ts (normalizer, migrations, --fix)"]
        Markdown["safeMarkdown.ts (CSP-safe AST parser)"]
        Theme["themes.ts (Light / Dark / Warm / High Contrast tokens)"]
    end

    subgraph Media["Media & Redaction Engine"]
        Compress["imageCodec.ts (resize & WebP/PNG encode)"]
        Redact["redactBaker.ts (destructive pixelate / blur / solid bake)"]
        Assets["assetResolver.ts (inline data-URI & sidecar file resolver)"]
    end

    subgraph AI["Optional Zero-Backend AI Assist"]
        AiProviders["providers.ts (Demo / Gemini / OpenAI / Anthropic / OpenRouter / Ollama)"]
        AiTasks["guideAssist.ts (polish step, rewrite audience, draft outline)"]
    end

    subgraph Exporters["Deterministic Exporters"]
        HtmlExp["htmlExporter.ts (embeds viewer.js + baked assets)"]
        MdExp["markdownExporter.ts (clean MD + image bundle / inline)"]
    end

    subgraph Surfaces["Build Targets (esbuild.config.mjs)"]
        WebApp["Phase 1-2: Web App / PWA (dist/web/web.js)"]
        Viewer["Phase 1: Standalone HTML Viewer (dist/viewer.js)"]
        CLI["Phase 1: Agent & CI CLI (dist/cli.js)"]
        VSCode["Phase 3: VS Code / Open VSX Extension (dist/extension.js)"]
    end

    Core --> Media
    Core --> AI
    Core --> Exporters
    Media --> Exporters
    Core --> WebApp
    Media --> WebApp
    AI --> WebApp
    Exporters --> WebApp
    Core --> Viewer
    Core --> CLI
    Exporters --> CLI
    WebApp -. "reused Preact UI" .-> VSCode
```

### Repository Layout

```text
step-guide-studio/
├── docs/
│   ├── PRODUCT_BRIEF.md
│   ├── ARCHITECTURE_AND_STRATEGY.md
│   └── audits/
├── src/
│   ├── core/
│   │   ├── schema.ts             # .stepguide v1 types, constants, canonical JSON serializer
│   │   ├── validate.ts           # Strict validator + --fix normalizer + compact agent digest
│   │   ├── safeMarkdown.ts       # XSS-safe inline/block Markdown AST parser (no innerHTML)
│   │   ├── themes.ts             # Theme definitions & CSS custom property maps
│   │   └── demos.ts              # 3 lightweight synthetic starter guides (inline SVG/Canvas)
│   ├── media/
│   │   ├── redactPixels.ts       # Pure RGBA ImageData destructive pixelate/blur/solid kernels
│   │   ├── redactBaker.ts        # Browser OffscreenCanvas/Canvas baker wrapping redactPixels
│   │   ├── imageCodec.ts         # Downscale + WebP/PNG encoding with size budget
│   │   └── assetResolver.ts      # Transparent inline data-URI vs sidecar ./assets/ handling
│   ├── ai/
│   │   ├── providers.ts          # Optional BYOK (Gemini/OpenAI/Anthropic/OpenRouter) + Ollama + Demo
│   │   └── guideAssist.ts        # Step polish, audience rewrite, and outline-to-steps generator
│   ├── export/
│   │   ├── htmlExporter.ts       # Builds self-contained single-file interactive HTML
│   │   ├── markdownExporter.ts   # Exports Markdown (relative assets or inline data)
│   │   └── brandConfig.ts        # Footer badge / custom branding options
│   ├── ui/
│   │   ├── EditorApp.tsx         # Main Preact editor shell
│   │   ├── StepSidebar.tsx       # Reorder, duplicate, delete, replace screenshot
│   │   ├── StageCanvas.tsx       # Interactive annotation canvas (hotspots, arrows, blurs)
│   │   ├── InspectorPanel.tsx    # Step title, safe Markdown notes, code block, AI polish trigger
│   │   ├── CaptureBar.tsx        # Paste, Drop, File Picker, getDisplayMedia tab capture
│   │   └── styles/app.css        # Modern vanilla CSS (shared design tokens)
│   ├── viewer/
│   │   ├── viewerMain.tsx        # Standalone Interactive Tour + Scrollable Guide entry
│   │   ├── TourMode.tsx          # Pulsing click hotspots, anchored callouts, progress bar
│   │   ├── GuideMode.tsx         # Scrollable SOP & @media print view
│   │   └── viewer.css            # Compact self-contained viewer stylesheet
│   ├── web/
│   │   ├── webMain.tsx           # PWA bootstrap (?src= loader, IndexedDB autosave, SW)
│   │   ├── index.html
│   │   ├── manifest.webmanifest
│   │   └── sw.js
│   └── cli/
│       ├── stepguide.ts          # Zero-dependency Node 22 CLI (inspect/create/add-step/export)
│       └── playwrightHelper.ts   # Thin Playwright step-capture adapter
├── skills/
│   └── step-guide-studio/SKILL.md # Agent skill for Antigravity, Claude Code, Codex, Copilot
├── test/
│   ├── unit.test.ts              # Schema, normalization, redaction pixel math, exporters, CLI
│   ├── e2e-editor.spec.ts        # Playwright tests for Web Editor flows
│   └── e2e-viewer.spec.ts        # Playwright tests loading exported .html (tour, redaction, 0 net)
├── esbuild.config.mjs
├── package.json
└── tsconfig.json
```

---

## 4. Core Data Model: `.stepguide` Schema v1

### Design Principles
1. **Normalized Integer Permille Coordinates (`0..10000`):**
   - Every coordinate (`x`, `y`, `w`, `h`) on an image annotation is stored as an integer in `[0, 10000]` representing `0.00%` to `100.00%` of the image's natural width/height.
   - **Why:** Integers guarantee clean, noise-free Git diffs (learned from `semantic_canvas`), and normalized coordinates mean clicking **"Replace Screenshot"** with a 2x Retina or resized window keeps every hotspot, arrow, and redaction box accurately positioned.
2. **Dual Asset Mode (`inline` and `sidecar`):**
   - **Portable single-file `.stepguide`:** `media.src` stores an optimized `data:image/webp;base64,...` URI (best for drag-and-drop sharing, browser IndexedDB storage, and `?src=<url>` links).
   - **Git-friendly sidecar `.stepguide`:** `media.src` stores a relative path such as `./assets/step-01.webp` (best for Git repositories and AI agent co-editing so JSON diffs remain tiny and human-readable).
   - Both modes share the exact same schema and convert losslessly via CLI (`--inline-assets` / `--extract-assets`).
3. **Deterministic Serialization:**
   - Stable key order, 2-space indentation, explicit `steps[]` order with stable IDs (`step-01`), integer coordinates, and zero ephemeral editor UI state.

### Schema v1 Structure (TypeScript)

```ts
export interface StepGuideV1 {
  schemaVersion: 1;
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  createdAt: string; // ISO-8601 UTC
  updatedAt: string; // ISO-8601 UTC
  theme: 'paper-light' | 'midnight-slate' | 'warm-editorial' | 'high-contrast';
  frameStyle: 'none' | 'browser' | 'window' | 'minimal';
  defaultViewMode: 'tour' | 'guide';
  brand?: {
    accentColor?: string;
    logoSrc?: string;
    footerText?: string;
    hideAttribution?: boolean;
  };
  steps: StepItem[];
}

export interface StepItem {
  id: string;                 // Stable slug/id, e.g. "step-01"
  kind: 'image' | 'note' | 'code' | 'diagram';
  title: string;
  bodyMarkdown?: string;      // Rendered via CSP-safe Markdown parser
  callout?: {
    tone: 'info' | 'tip' | 'warning';
    text: string;
  };
  media?: {
    src: string;              // data:image/webp;base64,... OR ./assets/step-01.webp
    mimeType: 'image/webp' | 'image/png' | 'image/jpeg' | 'image/svg+xml';
    width: number;            // Natural pixel width (integer)
    height: number;           // Natural pixel height (integer)
    alt: string;
    redactionsBaked?: boolean;
  };
  codeBlock?: {
    language: string;
    code: string;
    caption?: string;
  };
  annotations: StepAnnotation[];
  metadata?: {
    url?: string;
    selector?: string;
    source?: 'manual' | 'capture' | 'playwright' | 'agent';
  };
}
```

---

## 5. Privacy, Security & Destructive Redaction Architecture

Privacy is our primary competitive wedge against cloud SOP tools (Scribe, Tango, Arcade). It is enforced as an **engineering invariant**:

1. **Pure RGBA Pixel Kernels (`src/media/redactPixels.ts`):**
   - Operates directly on `Uint8ClampedArray` RGBA buffers (works identically in Browser `ImageData` and Node unit tests without DOM mocks!).
   - **`pixelate` (default):** Downsamples each block (configurable strength `1..10`, e.g. 10-28 px blocks) to its flat average RGBA color and overwrites every pixel in the block. Mathematically destroys fine text glyphs.
   - **`solid`:** Overwrites the region with a uniform opaque color (dark charcoal or auto-sampled border tone).
   - **`blur`:** Multi-pass downsample + box-blur + flat block blend so original glyph edges cannot be deconvolved.
2. **Destructive Export Pipeline (`src/media/redactBaker.ts`):**
   - Editor keeps redaction rectangles editable while authoring, with an explicit **"Bake Redactions Permanently"** action for sharing `.stepguide` source files themselves.
   - On **every export** (Interactive HTML, Markdown, Print/PDF, PNG), offscreen `<canvas>` pixel-baking overwrites every redaction region BEFORE WebP/PNG encoding (also stripping EXIF/PNG metadata), and strips all `type: 'redaction'` entries from the exported JSON payload.
3. **Automated Security Tests:**
   - Unit tests verify high-contrast secret pixel patterns inside redaction rects are mathematically destroyed while pixels outside the rect stay untouched.
   - Playwright E2E tests open the exported standalone `.html` file, assert **0 outbound network requests**, verify baked redaction pixels via canvas readback, and confirm no unredacted source data URI exists in the `.html`.
4. **CSP & XSS Safety:**
   - Zero `innerHTML` for user-authored Markdown or text.
   - Sanitized SVG handling for `diagram` steps (allowlist of safe geometric SVG tags & attributes; zero `<script>`, `on*` handlers, `foreignObject`, or `javascript:` URLs).
   - Strict CSP meta tag in exported HTML (`default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';`).

---

## 6. Paced Optional AI Assist (Zero-Backend)

Core direct-manipulation editing works 100% offline with zero AI setup. Optional AI Assist is designed cleanly from the start (reusing the `semantic_canvas` multi-provider pattern) and shipped in a dedicated, paced milestone:

- **Supported Providers:** Offline **Demo AI** (built-in deterministic sample responses for testing & exploration), **Google Gemini** (free personal tier available), **OpenAI**, **Anthropic**, **OpenRouter**, and **Local Ollama / LM Studio** (`http://localhost:11434/v1`).
- **Privacy Contract:** API keys live only in local browser storage (never inside `.stepguide` files). Screenshots are **never** sent to an AI provider unless the user explicitly enables vision assist and clicks a vision action.
- **3 Focused Phase 1 AI Actions:**
  1. **Polish Step Copy:** Turn rough bullet notes into a clear imperative step title + concise explanation.
  2. **Rewrite Guide for Audience:** Adapt copy tone across *Internal IT SOP*, *Customer Help Article*, or *Concise Executive Walkthrough* (preserving all screenshots, coordinates, and redactions untouched).
  3. **Draft Guide from Outline:** Turn a pasted procedure or prompt into structured `note` / `code` / `image` placeholder steps so humans (or agents) can drop screenshots right into place.

---

## 7. Phased Roadmap

### Phase 1: Core Web App / PWA, Single-File Interactive HTML, Paced AI Assist & Agent CLI
Built in 5 clean, verifiable milestones:
- **Milestone 1 (Foundation & Core Engine):** Project scaffold (`package.json`, `tsconfig.json`, `esbuild.config.mjs`), `.stepguide` Schema v1, validator/normalizer/compact digest, CSP-safe Markdown parser, 4 themes, pure RGBA destructive redaction engine (`redactPixels.ts`), and Node unit test suite.
- **Milestone 2 (Standalone Interactive HTML Viewer & Exporters):** Compact Preact `dist/viewer.js` (Interactive Tour Mode + Scrollable Guide / `@media print` Mode), single-file HTML exporter, Markdown exporter, and automated viewer/export tests.
- **Milestone 3 (Web Editor & Installable PWA):** Full Preact editor (paste/drop/tab-capture import, step sidebar with drag-reorder & 1-click **Replace Screenshot**, annotation stage for hotspots/highlights/arrows/callouts/redactions, mixed-media steps, undo/redo, 3 built-in starter demos, in-app Visual Guide, `?src=<url>` read-only viewer, IndexedDB autosave, PWA manifest + versioned SW).
- **Milestone 4 (Optional Zero-Backend AI Assist):** Provider selector (`Demo`, `Gemini`, `OpenAI`, `Anthropic`, `OpenRouter`, `Ollama`) + Polish Step, Rewrite for Audience, and Draft Guide from Outline.
- **Milestone 5 (Agent CLI, Playwright Bridge, `SKILL.md` & CI/Pages):** Zero-dependency `dist/cli.js` (`inspect`, `create`, `add-step`, `edit`, `validate --fix`, `export-html`, `export-md`), thin Playwright step-capture helper, `skills/step-guide-studio/SKILL.md`, full Playwright E2E suite (Editor + exported `.html` zero-network & pixel-redaction verification), and GitHub Actions CI + GitHub Pages deploy.

### Phase 2: PWA Power-User Enhancements & Validation
Deepen the zero-signup Web App / PWA based on real user feedback before committing to native desktop packaging:
- Zoom-loupe annotations, multi-hotspot / branching step flows, and improved multi-shot browser tab capture flow.
- Local guide library management (folders/tags in IndexedDB, `.stepguide` ZIP/folder import & export, batch redaction presets).
- Custom brand kits (accent color, logo, custom footer) and enhanced print/PDF/DOCX templates.
- **Decision Gate:** Evaluate real user demand for OS-level global click-hook capture before deciding whether to invest in a **Tauri Desktop** wrapper.

### Phase 3: VS Code / Open VSX Extension
Reuse the exact `semantic_canvas` VS Code architecture:
- Custom editor for `.stepguide` files inside VS Code, Cursor, Windsurf, Antigravity, and VSCodium.
- Native VS Code Language Model Tools (`#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, `#stepguideExport`) so coding agents can generate and live-update visual walkthroughs right inside the IDE.
- Automated `.vsix` packaging and VS Code Marketplace + Open VSX release workflows.
