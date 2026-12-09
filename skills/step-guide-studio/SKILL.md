---
name: step-guide-studio
description: Create, inspect, edit, validate, and export offline interactive step-by-step guides (.stepguide) and single-file clickable HTML walkthroughs using the zero-dependency Step Guide Studio CLI. Use when an AI agent needs to explain a multi-step UI/CLI workflow visually to a human, turn Playwright browser runs into clickable walkthroughs, or inspect a human-authored .stepguide file cleanly without drowning context in base64 image payloads.
---

# Step Guide Studio - Agent Skill

**Step Guide Studio** bridges human-to-human and human-to-AI visual workflows via deterministic `.stepguide` Schema v1 JSON files and single-file offline interactive HTML walkthroughs.

## Core Rules for Agents
1. **Inspect with `--compact` first, then `--full` / `--step` as needed:** Never `cat` a `.stepguide` file with inline screenshots or embedded attachments directly into your context window. Start with `node dist/cli.js inspect <file.stepguide> --compact` to see titles, normalized coordinates (`0..10000`), hotspot labels, selectors, widget counts, choice counts, and redaction flags. When you need full `bodyMarkdown`, `callout`, `codeBlock`, `diagramSvg`, `choices`, `widgets` (with attachment base64 safely redacted), `metadata`, or `annotations` without payload bloat, run `inspect <file.stepguide> --full` (or `--no-compact`) and optionally `--step <id>`.
2. **Use normalized integer permille coordinates (`0..10000`):** Every image annotation (`hotspot`, `highlight`, `arrow`, `callout`, `redaction`, `zoomLoupe`) uses integers from `0` to `10000` relative to natural image width and height.
3. **Never bypass PII redaction:** If a `.stepguide` contains unbaked `type: "redaction"` annotations, `export-html`, `export-md`, `export-docx`, and `export-pptx` refuse to export by default. Run `node dist/cli.js bake <file.stepguide>` or pass `--bake` (`bakeRedactions: true` in MCP / VS Code LM tools) to destructively pixel-bake PNG redactions in Node before exporting.
4. **Mix media, interactive widgets, and code links:** Combine `image` steps (screenshots + hotspots), `code` steps (copyable terminal commands), `diagram` steps (clean inline SVG), `note` steps (prerequisites), `--file-ref src/auth.ts:12-40` (1-click **Open** jump button in VS Code), branching `choices` (`{ label, targetStepId, description }`), and structured `widgets` (`checklist`, `templateText` with `{{placeholder}}` live fill-in + Copy, `quiz` self-check, `accordion` collapsible FAQ/troubleshooting, `links` curated resource cards, and `attachment` downloadable offline files).

## MCP Server & VS Code Copilot LM Tools

Start the zero-dependency stdio MCP server exposing `stepguide_read`, `stepguide_create`, `stepguide_edit`, and `stepguide_export` (also registered natively as VS Code `contributes.languageModelTools` for GitHub Copilot):

```bash
node dist/cli.js mcp --root /path/to/workspace
```

- `stepguide_read`: Returns compact digest by default (or `includeFull: true` + optional `stepIds` for full `bodyMarkdown`, `choices`, and redacted `widgets`).
- `stepguide_create`: Creates a guide with `image`, `code`, `diagram`, or `note` steps, optional `choices`, and any of the 6 `widgets`.
- `stepguide_edit`: Applies atomic batch ops (`updateMeta`, `addStep`, `updateStep`, `deleteStep`, `reorderSteps`, `addAnnotation`, `deleteAnnotation`, `addWidget`, `deleteWidget`).
- `stepguide_export`: Exports to `html`, `markdown`, `docx` (Word), or `pptx` (PowerPoint) with optional `bakeRedactions: true` and `password` (AES-256-GCM HTML).

## CLI Quick Reference

```bash
# 1. Create a new guide (with optional frame style and default view mode)
node dist/cli.js create ./walkthrough.stepguide \
  --title "Configure Webhook Signing" \
  --theme paper-light \
  --frame browser \
  --mode tour

# 2. Add an annotated screenshot step (sidecar path by default; pass --inline to embed)
node dist/cli.js add-step ./walkthrough.stepguide \
  --title "Open Developer Webhooks" \
  --image ./assets/step-01.png \
  --hotspot "2400,3200:Click Webhooks" \
  --highlight "1800,2800,1500,800:accent" \
  --callout "warning:Never commit signing secrets to git." \
  --note-file ./notes/step-01.md

# 3. Add a copyable terminal command step (inline --code or --code-file)
node dist/cli.js add-step ./walkthrough.stepguide \
  --kind code \
  --title "Verify webhook signature locally" \
  --lang bash \
  --code-file ./scripts/verify-webhooks.sh \
  --caption "Run local signature verification"

# 4. Add an inline SVG diagram step without creating a temp file
node dist/cli.js add-step ./walkthrough.stepguide \
  --kind diagram \
  --title "Webhook Verification Flow" \
  --svg '<svg viewBox="0 0 640 160"><rect width="640" height="160" rx="12" fill="#0f172a"/></svg>'

# 5. Inspect compactly or fetch full step content (safe for LLM context windows)
node dist/cli.js inspect ./walkthrough.stepguide --compact
node dist/cli.js inspect ./walkthrough.stepguide --full --step step-01

# 6. Apply batch edits (meta, step updates/inserts, reordering, annotation deletes)
node dist/cli.js edit ./walkthrough.stepguide --ops ./ops.json

# 7. Validate and auto-normalize coordinates / sanitize SVGs
node dist/cli.js validate ./walkthrough.stepguide --fix

# 8. Destructively bake PNG PII redactions and export offline HTML, Markdown, Word, or PowerPoint
node dist/cli.js bake ./walkthrough.stepguide
node dist/cli.js export-html ./walkthrough.stepguide -o ./walkthrough.html --mode tour --bake
node dist/cli.js export-md ./walkthrough.stepguide -o ./walkthrough.md --assets-dir ./assets --bake
node dist/cli.js export-docx ./walkthrough.stepguide -o ./walkthrough.docx --bake
node dist/cli.js export-pptx ./walkthrough.stepguide -o ./walkthrough.pptx --bake
```

### Batch Operations (`edit --ops <ops.json>`)

Pass a JSON array of deterministic operations:

```json
[
  { "op": "updateMeta", "frameStyle": "window", "defaultViewMode": "tour", "author": "Coding Agent" },
  {
    "op": "updateStep",
    "id": "step-01",
    "callout": { "tone": "tip", "text": "Use test mode keys while verifying locally." },
    "choices": [{ "label": "Already configured?", "targetStepId": "step-03" }],
    "metadata": { "selector": "[data-testid='webhooks-link']", "source": "agent" }
  },
  {
    "op": "addWidget",
    "stepId": "step-01",
    "widget": {
      "type": "templateText",
      "title": "Escalation Slack message",
      "template": "Webhook failure on {{env}} for endpoint {{endpoint}}."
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
        "title": "Pre-flight checklist",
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
