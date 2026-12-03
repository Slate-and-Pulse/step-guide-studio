---
name: step-guide-studio
description: Create, inspect, edit, validate, and export offline interactive step-by-step guides (.stepguide) and single-file clickable HTML walkthroughs using the zero-dependency Step Guide Studio CLI. Use when an AI agent needs to explain a multi-step UI/CLI workflow visually to a human, turn Playwright browser runs into clickable walkthroughs, or inspect a human-authored .stepguide file cleanly without drowning context in base64 image payloads.
---

# Step Guide Studio - Agent Skill

**Step Guide Studio** bridges human-to-human and human-to-AI visual workflows via deterministic `.stepguide` Schema v1 JSON files and single-file offline interactive HTML walkthroughs.

## Core Rules for Agents
1. **Always inspect with `inspect --compact` first:** Never `cat` a `.stepguide` file with inline screenshots directly into your context window. `node dist/cli.js inspect <file.stepguide> --compact` strips raw base64 blobs while preserving all step titles, normalized coordinates (`0..10000`), hotspot labels, selectors, and redaction flags.
2. **Use normalized integer permille coordinates (`0..10000`):** Every image annotation (`hotspot`, `highlight`, `arrow`, `callout`, `redaction`) uses integers from `0` to `10000` relative to natural image width and height.
3. **Never bypass PII redaction:** If a `.stepguide` contains unbaked `type: "redaction"` annotations, `export-html` and `export-md` refuse to export by default. Ask the human to bake redactions permanently in the Step Guide Studio Web App (or bake pixels via offscreen canvas) before publishing.
4. **Mix media when it clarifies the walkthrough:** Combine `image` steps (screenshots + hotspots), `code` steps (copyable terminal commands), `diagram` steps (clean inline SVG), and `note` steps (prerequisites & checklists).

## CLI Quick Reference

```bash
# 1. Create a new guide
node dist/cli.js create ./walkthrough.stepguide \
  --title "Configure Webhook Signing" \
  --theme paper-light \
  --mode tour

# 2. Add an annotated screenshot step (sidecar path by default; pass --inline to embed)
node dist/cli.js add-step ./walkthrough.stepguide \
  --title "Open Developer Webhooks" \
  --image ./assets/step-01.png \
  --hotspot "2400,3200:Click Webhooks" \
  --highlight "1800,2800,1500,800:accent" \
  --note "Open **Settings -> Webhooks** to copy your signing secret."

# 3. Add a copyable terminal command step
node dist/cli.js add-step ./walkthrough.stepguide \
  --kind code \
  --title "Verify webhook signature locally" \
  --lang bash \
  --code "npm run test:webhooks" \
  --caption "Run local signature verification"

# 4. Inspect a guide compactly (safe for LLM context windows)
node dist/cli.js inspect ./walkthrough.stepguide --compact

# 5. Validate and auto-normalize coordinates / sanitize SVGs
node dist/cli.js validate ./walkthrough.stepguide --fix

# 6. Export self-contained offline Interactive HTML or Markdown
node dist/cli.js export-html ./walkthrough.stepguide -o ./walkthrough.html --mode tour
node dist/cli.js export-md ./walkthrough.stepguide -o ./walkthrough.md --assets-dir ./assets
```

## Playwright Automation Helper
When running Playwright tests or browser agent workflows, import `StepGuideRecorder` from `src/cli/playwrightHelper.ts` to auto-capture screenshots and resolve DOM element bounding boxes directly into normalized `0..10000` hotspots and PII redaction rectangles.
