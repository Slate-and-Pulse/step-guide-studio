# STATE - Step Guide Studio

- **Status:** Active Product (v0.5.2 released to `stepguide.studio`, VS Code Marketplace & Open VSX; 67 unit + 9 Playwright E2E + QA static/visual/package gates green)
- **Last Updated:** 2026-12-11
- **Category:** Local-First Offline Walkthrough PWA, Agent CLI, MCP Server & VS Code Extension
- **Agent Model:** Human-led + CI/CD + MCP Server (`stepguide mcp` with 6 tools, prompts & resources) + VS Code Language Model Tools (`#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, `#stepguideImportImages`, `#stepguideValidate`, `#stepguideExport`)
- **Repo:** `Slate-and-Pulse/step-guide-studio` (`main`, SHA-256)
- **Domain:** `https://stepguide.studio` (`src/web/CNAME`, `/privacy.html`, `/robots.txt`, `/sitemap.xml`, `/.well-known/security.txt`, `/llms.txt`, `/schema-v1.json`)
- **Drive Folder:** `QUESTS/Step Guide Studio` (ID `14qEZpXVl2dFPEdtxHB9cVmwVuAmO7Q60`)
- **Strategy Doc:** `Step Guide Studio - Strategy & Technical Architecture (v1.1)` (ID `1SAl4tK_PU22X4_HbN02SdTPA77jKmgFJ4UvC-iYGql4`)
- **Current Milestone:** v0.5.2 shipped (browser-only local PWA install top bar, header icon, More menu item, cross-platform fallback `<dialog>`, synchronous `beforeinstallprompt` capture, network-first SW freshness, split maskable/any manifest icons, and Shift+ArrowDown sidebar fix)

## Now (Max 2)
- [ ] Submit `https://stepguide.studio` recategorization to Zscaler Site Review + major URL filters after confirming live `/privacy.html` & JSON-LD
- [ ] Publish npm CLI/MCP package (`step-guide-studio@0.5.2`) and run final \$0 Polar discount smoke test

## Next Human Action
- Confirm `https://stepguide.studio/privacy.html` & JSON-LD live after Pages deploy, then submit `https://stepguide.studio` at https://sitereview.zscaler.com/ (category: Information Technology / Productivity / Software).

## Explicitly Parked
- Tauri v2 Desktop Pro wrapper (deferred until PWA + VS Code extension adoption validates demand for OS global click-hook capture).
