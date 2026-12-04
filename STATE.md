# STATE - Step Guide Studio

- **Status:** Active Product (Phase 3 v0.2.1 shipped; 29 unit + 2 Playwright E2E tests green; VS Code Marketplace CI release pipeline configured)
- **Last Updated:** 2026-12-04
- **Category:** Local-First Offline Walkthrough PWA, Agent CLI, MCP Server & VS Code Extension
- **Agent Model:** Human-led + CI/CD + MCP Server (`stepguide mcp`) + VS Code Language Model Tools (`#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, `#stepguideExport`)
- **Repo:** `micstn/step-guide-studio` (`main`, SHA-256)
- **Drive Folder:** `QUESTS/Step Guide Studio` (ID `14qEZpXVl2dFPEdtxHB9cVmwVuAmO7Q60`)
- **Strategy Doc:** `Step Guide Studio - Strategy & Technical Architecture (v1.1)` (ID `1SAl4tK_PU22X4_HbN02SdTPA77jKmgFJ4UvC-iYGql4`)
- **Current Milestone:** Phase 3 v0.2.1 Complete (MCP Server, Clickable Code-Linked `fileRef`, Reader-First Preview, Pure-Node PNG Redaction Baker, Marketplace Release Pipeline)

## Now (Max 2)
- [ ] Verify `marketplace-release` environment secrets (`VSCE_PAT` / Azure OIDC, optional `OVSX_PAT`) in GitHub so v0.2.1 publishes cleanly to VS Code Marketplace
- [ ] Plan Phase 4 reader & authoring polish (interactive checklists, Zoom Loupe editor tool, inline canvas text editing, workflow templates)

## Next Human Action
- Ensure `VSCE_PAT` (or Azure OIDC vars) is configured in the `marketplace-release` environment of `micstn/step-guide-studio` if the release job awaits credentials, and verify the live Marketplace listing for `micstn.step-guide-studio` v0.2.1.

## Explicitly Parked
- Tauri v2 Desktop Pro wrapper (deferred until PWA + VS Code extension adoption validates demand for OS global click-hook capture).
