---
name: step-guide-studio
description: Use when explaining a multi-step setup, onboarding flow, codebase/PR walkthrough, bug reproduction, or UI SOP to a human so they receive a clickable offline HTML guide instead of a long wall of text. Also use to inspect, edit, batch-import screenshots/ZIPs, validate, or export existing .stepguide files without blowing up context with raw base64 images. Works with or without screenshots.
---

# Step Guide Studio - Agent Skill

**Step Guide Studio** bridges human-to-human and human-to-AI visual workflows via deterministic `.stepguide` Schema v1 JSON files and self-contained offline interactive HTML walkthroughs.

## When to Use This Skill
- Explaining a multi-step setup, deployment, migration, or PR/codebase walkthrough where a clickable offline `.html` walkthrough beats a long Markdown text wall.
- Turning Playwright screenshots, a directory of images, or a `.zip` bundle (Canva/Figma slides) into a structured interactive SOP.
- Inspecting or updating a human-authored `.stepguide` file without loading raw base64 image blobs into your context window.

## Explicit No-Screenshot Path
Guides do **not** require screenshots. You can immediately build clear, visual walkthroughs from:
- `note` steps (clean prose, Markdown tables, checklists)
- `code` steps (syntax-highlighted copyable terminal commands or config snippets)
- `diagram` steps (clean inline SVG architecture or flow diagrams)
- Interactive offline `widgets` (`checklist`, `templateText`, `quiz`, `accordion`, `links`, `attachment`)
- Branching `choices` (`{ id, label, targetStepId }`) and clickable VS Code `fileRef` links (`{ path, startLine, endLine, symbol }`)

## Core Rules for Agents
1. **Inspect with `--compact` first, then `--full` / `--step` as needed:** Never `cat` a `.stepguide` file with inline screenshots or embedded attachments directly into your context window. Start with `npx -y step-guide-studio inspect <file.stepguide> --compact` (or `stepguide_read` in MCP) to see titles, normalized coordinates (`0..10000`), hotspot labels, selectors, widget counts, choice counts, and redaction flags. Fetch details for a single step with `stepId` / `--step <id>` or `--full`.
2. **Use permille (`0..10000`) OR `unit: "px"` + `targets` shorthand:** Every persisted image annotation uses integer permille coordinates (`0..10000`: `0`=left/top, `5000`=center, `10000`=right/bottom). In `stepguide_create`, `stepguide_edit`, and `stepguide_import_images` (`manifest`), you may also pass `unit: "px"` (auto-converted from natural screenshot dimensions, or CSS pixels via `viewport: { width, height }`), `targets: [{ box: { x, y, w, h }, unit: "px", label: "Click Save" }]` (auto-creates a highlight + centered numbered hotspot), and `redactBoxes`.
3. **Never bypass PII redaction:** If a `.stepguide` contains unbaked `type: "redaction"` annotations, exporters refuse by default. Run `npx -y step-guide-studio bake <file.stepguide>` or pass `--bake` (`bakeRedactions: true` in MCP / VS Code LM tools) to destructively pixel-bake PNG redactions in Node before exporting.
4. **Lint before exporting:** Run `stepguide_validate` (or `stepguide validate <file.stepguide> --lint`) to catch tiny annotation boxes (`< 10` permille), out-of-bounds boxes, raw filename titles, unannotated screenshots, duplicate image paths, and unbaked redactions.
5. **Deliver a ready-to-open `.html` in 1 call:** In MCP or VS Code Copilot LM tools, pass `exportHtmlPath` to `stepguide_create` (or `stepguide_import_images`) to write both the `.stepguide` source and the standalone offline `.html` walkthrough in a single tool call. Pass `returnDigest: false` on large batches for a compact response.

## MCP Server & VS Code Copilot LM Tools

Start the zero-dependency stdio MCP server (when working inside a local checkout, `node dist/cli.js mcp --root /path/to/workspace` works identically):

```bash
npx -y step-guide-studio mcp --root /path/to/workspace
```

### Exposed MCP Tools
- `stepguide_read`: Returns compact digest by default (or `includeFull: true` + optional singular `stepId` for full `bodyMarkdown`, `choices`, and redacted `widgets`).
- `stepguide_create`: Creates a guide with `image`, `code`, `diagram`, or `note` steps, optional `targets`, `redactBoxes`, `unit: "px"`, `viewport`, `choices`, and any of the 6 `widgets`. Unknown fields throw explicit errors. Pass `exportHtmlPath` (and optional `exportViewMode`, `bakeRedactions`, `returnDigest`) to generate the standalone `.html` in one call.
- `stepguide_edit`: Applies strict atomic batch ops (`updateMeta`, `addStep`, `updateStep`, `duplicateStep`, `deleteStep`, `reorderSteps`, `addAnnotation`, `deleteAnnotation`, `addWidget`, `deleteWidget`). Always standardize on `stepId` (`id` is accepted for backwards compatibility). Multiple steps can share the same `imagePath` without copying files.
- `stepguide_import_images`: Turns a folder or `.zip` bundle of screenshots/slides into ordered steps (natural numeric order, SVG -> diagram). With `create: true`, refuses to overwrite existing files unless `overwrite: true` is passed. Supports single-pass `manifest` metadata (`[{ image, title, bodyMarkdown, callout, targets, redactBoxes, unit, viewport }]`) and one-shot `exportHtmlPath`.
- `stepguide_validate`: Validates Schema v1 and runs blind-agent quality lint checks (tiny boxes `< 10` permille, out-of-bounds coordinates, filename-like titles, 0-annotation image steps, duplicate image paths, missing sidecar assets, unbaked redactions). Pass `fix: true` to repair schema issues in place.
- `stepguide_export`: Exports to `html`, `markdown`, `docx` (Word), or `pptx` (PowerPoint) with optional `bakeRedactions: true`.

### Exposed MCP Prompts & Resources
- Prompt `explain_as_walkthrough` (`topic`, `audience`, `outputDir`) for reusable visual walkthrough generation.
- Resources `stepguide://schema` (exact JSON examples for all annotations and widgets) and `stepguide://quickstart`.

## CLI Quick Reference

```bash
# 1. Create a new guide (with optional frame style and default view mode)
npx -y step-guide-studio create ./walkthrough.stepguide \
  --title "Configure Webhook Signing" \
  --theme paper-light \
  --frame browser \
  --mode tour

# 2. Import a folder or .zip bundle of screenshots / Canva / Figma exports
npx -y step-guide-studio import-images ./screens.zip \
  --guide ./walkthrough.stepguide \
  --create \
  --title "Onboarding Walkthrough"

# 3. Add an annotated screenshot step (sidecar path by default; pass --inline to embed)
npx -y step-guide-studio add-step ./walkthrough.stepguide \
  --title "Open Developer Webhooks" \
  --image ./assets/step-01.png \
  --hotspot "2400,3200:Click Webhooks" \
  --highlight "1800,2800,1500,800:accent" \
  --callout "warning:Never commit signing secrets to git." \
  --note-file ./notes/step-01.md

# 4. Add a copyable terminal command step (inline --code or --code-file)
npx -y step-guide-studio add-step ./walkthrough.stepguide \
  --kind code \
  --title "Verify webhook signature locally" \
  --lang bash \
  --code-file ./scripts/verify-webhooks.sh \
  --caption "Run local signature verification"

# 5. Add an inline SVG diagram step without creating a temp file
npx -y step-guide-studio add-step ./walkthrough.stepguide \
  --kind diagram \
  --title "Webhook Verification Flow" \
  --svg '<svg viewBox="0 0 640 160"><rect width="640" height="160" rx="12" fill="#0f172a"/></svg>'

# 6. Inspect compactly or fetch full step content (safe for LLM context windows)
npx -y step-guide-studio inspect ./walkthrough.stepguide --compact
npx -y step-guide-studio inspect ./walkthrough.stepguide --full --step step-01

# 7. Apply batch edits and validate + lint
npx -y step-guide-studio edit ./walkthrough.stepguide --ops ./ops.json
npx -y step-guide-studio validate ./walkthrough.stepguide --fix --lint

# 8. Destructively bake PNG PII redactions and export offline HTML, Markdown, Word, or PowerPoint
npx -y step-guide-studio bake ./walkthrough.stepguide
npx -y step-guide-studio export-html ./walkthrough.stepguide -o ./walkthrough.html --mode tour --bake
npx -y step-guide-studio export-md ./walkthrough.stepguide -o ./walkthrough.md --assets-dir ./assets --bake
npx -y step-guide-studio export-docx ./walkthrough.stepguide -o ./walkthrough.docx --bake
npx -y step-guide-studio export-pptx ./walkthrough.stepguide -o ./walkthrough.pptx --bake
```

### Batch Operations (`edit --ops <ops.json>`)

Pass a JSON array of deterministic operations (strictly validated; standardize on `stepId`):

```json
[
  { "op": "updateMeta", "frameStyle": "window", "defaultViewMode": "tour", "author": "Coding Agent" },
  {
    "op": "updateStep",
    "stepId": "step-01",
    "callout": { "tone": "tip", "text": "Use test mode keys while verifying locally." },
    "targets": [{ "box": { "x": 320, "y": 140, "w": 180, "h": 42 }, "unit": "px", "label": "Open Webhooks" }],
    "choices": [{ "id": "ch-1", "label": "Already configured?", "targetStepId": "step-03" }],
    "metadata": { "selector": "[data-testid='webhooks-link']", "source": "agent" }
  },
  {
    "op": "duplicateStep",
    "stepId": "step-01",
    "newStepId": "step-01b",
    "title": "Verify signing secret",
    "copyAnnotations": false
  },
  {
    "op": "addWidget",
    "stepId": "step-01",
    "widget": {
      "type": "templateText",
      "title": "Escalation Slack message",
      "body": "Webhook failure on {{env}} for endpoint {{endpoint}}.",
      "placeholders": ["env", "endpoint"]
    }
  },
  {
    "op": "addStep",
    "index": 0,
    "kind": "note",
    "title": "Prerequisites",
    "bodyMarkdown": "Verify local tooling before starting.",
    "widgets": [
      {
        "type": "checklist",
        "heading": "Pre-flight checklist",
        "items": [{ "id": "chk-1", "text": "Node 22 installed", "checked": true }]
      }
    ]
  },
  { "op": "reorderSteps", "order": ["step-04", "step-01", "step-02", "step-03"] },
  { "op": "deleteAnnotation", "stepId": "step-01", "annotationId": "hl-01" },
  { "op": "deleteWidget", "stepId": "step-01", "widgetId": "wdg-01" }
]
```

## Playwright Automation Helper
When running Playwright tests or browser agent workflows, import `StepGuideRecorder` from `src/cli/playwrightHelper.ts` to auto-capture screenshots and resolve DOM element bounding boxes directly into normalized `0..10000` hotspots and PII redaction rectangles.
