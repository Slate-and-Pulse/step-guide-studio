# STATE - Step Guide Studio

- **Status:** Active Product (Phase 1 MVP shipped to GitHub; 18 unit/CLI + 2 Playwright E2E tests green)
- **Last Updated:** 2026-12-03
- **Category:** Local-First Offline Walkthrough PWA & Agent CLI Product
- **Agent Model:** Human-led + CI/CD + Agent-Native CLI (`stepguide` + `SKILL.md`)
- **Repo:** `micstn/step-guide-studio` (`main`, SHA-256)
- **Drive Folder:** `QUESTS/Step Guide Studio` (ID `14qEZpXVl2dFPEdtxHB9cVmwVuAmO7Q60`)
- **Strategy Doc:** `Step Guide Studio - Strategy & Technical Architecture (v1.1)` (ID `1SAl4tK_PU22X4_HbN02SdTPA77jKmgFJ4UvC-iYGql4`)
- **Current Milestone:** Phase 1 MVP Complete -> Phase 2 PWA Polish & Live GitHub Pages Launch

## Now (Max 2)
- [ ] Enable GitHub Pages (`Source: GitHub Actions`) and pick custom domain (`stepguidestudio.com` / `stepguide.app`) + add PWA 192/512 install icons
- [ ] Phase 2 PWA UX polish: draggable/resizable highlight & redaction handles, Visual Guide modal, and multi-guide IndexedDB library

## Next Human Action
- Enable GitHub Pages in `micstn/step-guide-studio` Settings -> Pages -> GitHub Actions, and decide on custom domain (`stepguidestudio.com` vs `stepguide.app`).

## Explicitly Parked
- Tauri v2 native Desktop Pro wrapper (deferred until PWA adoption validates demand for OS global click-hook capture) and Phase 3 VS Code / Open VSX `.stepguide` extension (queued after Phase 2 PWA polish).
