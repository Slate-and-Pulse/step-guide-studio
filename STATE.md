# STATE - Step Guide Studio

- **Status:** Active Product (v0.5.0 released to `stepguide.studio`, VS Code Marketplace & Open VSX; 60 unit + 8 Playwright E2E tests green)
- **Last Updated:** 2026-12-10
- **Category:** Local-First Offline Walkthrough PWA, Agent CLI, MCP Server & VS Code Extension
- **Agent Model:** Human-led + CI/CD + MCP Server (`stepguide mcp` with prompts/resources) + VS Code Language Model Tools (`#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, `#stepguideImportImages`, `#stepguideExport`)
- **Repo:** `Slate-and-Pulse/step-guide-studio` (`main`, SHA-256)
- **Domain:** `https://stepguide.studio` (`src/web/CNAME`, `/llms.txt`, `/schema-v1.json`)
- **Drive Folder:** `QUESTS/Step Guide Studio` (ID `14qEZpXVl2dFPEdtxHB9cVmwVuAmO7Q60`)
- **Strategy Doc:** `Step Guide Studio - Strategy & Technical Architecture (v1.1)` (ID `1SAl4tK_PU22X4_HbN02SdTPA77jKmgFJ4UvC-iYGql4`)
- **Current Milestone:** v0.5.0 shipped (Floating Snap Bar + Auto-Capture + Keyframe Extractor, Parameterized Runbooks `{{VAR}}` + Brand Kits, Reusable Redaction Masks + Confidentiality Watermarks + SHA-256 Compliance Receipts, Watermarked Pro Preview, redesigned Welcome screen, sidebar keyboard navigation & multi-select delete, plus v0.4.2 modular dialogs & upgraded DOCX/PPTX/Video exports)

## Now (Max 2)
- [ ] Publish public `step-guide-studio` npm CLI/MCP package and register `server.json` on MCP registries + `skills.sh`
- [ ] Run final \$0 Polar discount smoke test on `stepguide.studio` and VS Code Extension to verify `SGS-` Pro activation end-to-end

## Next Human Action
- Verify the v0.5.0 GitHub Actions deploy (`stepguide.studio`, VS Code Marketplace, Open VSX), then run the \$0 Polar checkout smoke test and `npm publish`.

## Explicitly Parked
- Tauri v2 Desktop Pro wrapper (deferred until PWA + VS Code extension adoption validates demand for OS global click-hook capture).
