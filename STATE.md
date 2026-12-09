# STATE - Step Guide Studio

- **Status:** Active Product (v0.4.1 releasing to `stepguide.studio`, VS Code Marketplace & Open VSX; 55 unit + 7 Playwright E2E tests green)
- **Last Updated:** 2026-12-09
- **Category:** Local-First Offline Walkthrough PWA, Agent CLI, MCP Server & VS Code Extension
- **Agent Model:** Human-led + CI/CD + MCP Server (`stepguide mcp` with prompts/resources) + VS Code Language Model Tools (`#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, `#stepguideImportImages`, `#stepguideExport`)
- **Repo:** `Slate-and-Pulse/step-guide-studio` (`main`, SHA-256)
- **Domain:** `https://stepguide.studio` (`src/web/CNAME`, `/llms.txt`, `/schema-v1.json`)
- **Drive Folder:** `QUESTS/Step Guide Studio` (ID `14qEZpXVl2dFPEdtxHB9cVmwVuAmO7Q60`)
- **Strategy Doc:** `Step Guide Studio - Strategy & Technical Architecture (v1.1)` (ID `1SAl4tK_PU22X4_HbN02SdTPA77jKmgFJ4UvC-iYGql4`)
- **Current Milestone:** v0.4.0 (Direct on-stage editing for titles/Markdown/callouts/code/6 Step Widgets, calm Right Inspector, Save button + `Ctrl/Cmd+S` + live Saved indicator, uploaded image display sizing, reorganized top header menu, offline ZIP bundles + Brand Kit/token import, built-in App Guides, and MCP/agent discoverability)

## Now (Max 2)
- [ ] Publish public `step-guide-studio` npm CLI/MCP package and register `server.json` on MCP registries + `skills.sh`
- [ ] Run final \$0 Polar discount smoke test on `stepguide.studio` and VS Code Extension to verify `SGS-` Pro activation end-to-end

## Next Human Action
- Verify v0.4.1 live on `https://stepguide.studio` and VS Code Marketplace / Open VSX, test a \$0 Polar checkout key, and run `npm publish` if desired.

## Explicitly Parked
- Tauri v2 Desktop Pro wrapper (deferred until PWA + VS Code extension adoption validates demand for OS global click-hook capture).
