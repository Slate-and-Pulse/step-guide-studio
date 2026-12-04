# STATE - Step Guide Studio

- **Status:** Active Product (Phase 2 UX/Readability Polish + VS Code Extension shipped; 26 unit + 2 Playwright E2E tests green)
- **Last Updated:** 2026-12-04
- **Category:** Local-First Offline Walkthrough PWA, Agent CLI & VS Code Extension
- **Agent Model:** Human-led + CI/CD + Agent-Native CLI (`stepguide` + `SKILL.md`) + VS Code Language Model Tools (`#stepguideRead`, `#stepguideCreate`, `#stepguideEdit`, `#stepguideExport`)
- **Repo:** `micstn/step-guide-studio` (`main`)
- **Drive Folder:** `QUESTS/Step Guide Studio` (ID `14qEZpXVl2dFPEdtxHB9cVmwVuAmO7Q60`)
- **Strategy Doc:** `Step Guide Studio - Strategy & Technical Architecture (v1.1)` (ID `1SAl4tK_PU22X4_HbN02SdTPA77jKmgFJ4UvC-iYGql4`)
- **Current Milestone:** Phase 2 Complete (UX/Readability Polish + VS Code Extension) -> Local VS Code Testing & Marketplace/Pages Packaging

## Now (Max 2)
- [ ] Test the VS Code extension locally (`F5` Extension Development Host or `.vsix` install) with `#stepguideCreate` / `#stepguideEdit` live sync
- [ ] Enable GitHub Pages (`Source: GitHub Actions`) and pick custom domain (`stepguidestudio.com` / `stepguide.app`)

## Next Human Action
- Open `step-guide-studio` in VS Code and press `F5` to launch the Extension Development Host, test opening/editing a `.stepguide` file and invoking `#stepguideCreate`, then decide on `.vsix` release + GitHub Pages domain.

## Explicitly Parked
- Tauri v2 native Desktop Pro wrapper (deferred until PWA and VS Code extension adoption validates demand for OS global click-hook capture).
