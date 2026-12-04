<p align="center">
  <img src="docs/media/step-guide-studio.png" alt="Step Guide Studio" width="320" />
</p>

# Step Guide Studio

**A local-first, offline step-by-step guide and interactive walkthrough studio. Turn screenshots, code steps, notes, and SVG diagrams into polished SOPs and single-file clickable HTML demos with zero backend servers and zero cloud uploads.**

---

## Using in VS Code

Step Guide Studio runs 100% locally inside VS Code with no external backend or server required:

1. **Create or open a guide:** Run **`Step Guide Studio: New Step Guide`** from the Command Palette (`Ctrl+Shift+P`), or open any `*.stepguide` file in your workspace.
2. **Edit visually or let your AI agent build it:**
   - Paste screenshots (`Ctrl+V`), drop images, add numbered hotspots, highlights, arrows, callouts, and destructive pixel-baked PII redactions.
   - Switch between **Edit** and **Preview** (Interactive Click-Through Tour or Scrollable Guide) at any time.
3. **Export offline:** Click **Export** (or run **`Step Guide Studio: Export Interactive HTML`**) to save a single self-contained `.html` walkthrough or clean Markdown.

### Dedicated AI Agent Tools (VS Code Language Model Tools)

When installed in VS Code, Step Guide Studio registers four native tools that coding agents can invoke directly in chat:

- **`#stepguideCreate`** (`stepguide_create`): Create a new `.stepguide` walkthrough with initial steps and optionally open it in the visual editor.
- **`#stepguideRead`** (`stepguide_read`): Inspect a `.stepguide` file (compact or full digest) without flooding context with base64 image payloads.
- **`#stepguideEdit`** (`stepguide_edit`): Apply structured edits (`updateMeta`, `addStep`, `updateStep`, `deleteStep`, `reorderSteps`, `addAnnotation`, `deleteAnnotation`) with live updates in the open visual editor.
- **`#stepguideExport`** (`stepguide_export`): Export a `.stepguide` file to a self-contained offline `.html` walkthrough or Markdown (supports autonomous PNG redaction baking with `bakeRedactions: true`).

### Universal MCP Server & CLI for Any Coding Agent

Use the built-in zero-dependency stdio MCP server (`stepguide mcp`) with Antigravity, Claude Code, Cursor, Windsurf, or Codex, or run the CLI directly (`stepguide bake`, `stepguide export-html --bake`, `stepguide add-step --file-ref src/auth.ts:10-40`). See [skills/step-guide-studio/SKILL.md](skills/step-guide-studio/SKILL.md).

---

## Highlights

- **Privacy by default and destructive redaction:** Everything runs locally on your device. Redaction boxes (`pixelate`, `solid`, `blur`) are destructively baked into exported WebP/PNG pixels via offscreen `<canvas>` so unblurred data never leaves your machine.
- **One offline `.html` file, two viewing modes:** Export a single self-contained HTML file (`viewer.js` = 48 KB) that works offline in any browser as both an **Interactive Click-Through Walkthrough** and a **Scrollable Printable Guide**, alongside clean Markdown and deterministic `.stepguide` JSON.
- **Bridging Humans and AI Agents:** Deterministic `.stepguide` v1 JSON (`0..10000` integer permille coordinates), native VS Code Language Model Tools, zero-dependency `stepguide` CLI (`dist/cli.js`), and a Playwright capture helper.
- **Optional Zero-Backend AI Assist:** Core editing works 100% offline with zero AI setup. Optionally connect offline **Demo Mode**, BYOK (**Google Gemini**, **OpenAI**, **Anthropic**, **OpenRouter**), or local **Ollama** to polish step copy, rewrite for different audiences, or draft outlines.

---

## Contributing & Local Development

For building from source, running unit/Playwright E2E tests, packaging `.vsix` releases, or hosting the standalone PWA, see [DEVELOPMENT.md](DEVELOPMENT.md).

| Document | Purpose |
| :--- | :--- |
| **[DEVELOPMENT.md](DEVELOPMENT.md)** | Local build/test commands, `.vsix` packaging, and PWA deployment guide |
| **[docs/ARCHITECTURE_AND_STRATEGY.md](docs/ARCHITECTURE_AND_STRATEGY.md)** | Strategy, `.stepguide` Schema v1, destructive redaction architecture, and roadmap |
| **[docs/PRODUCT_BRIEF.md](docs/PRODUCT_BRIEF.md)** | Product thesis, target users, and competitive positioning |
| **[skills/step-guide-studio/SKILL.md](skills/step-guide-studio/SKILL.md)** | Bundled AI agent skill for the `stepguide` CLI and Playwright recorder |

## License

Licensed under the [PolyForm Shield License 1.0.0](LICENSE).
