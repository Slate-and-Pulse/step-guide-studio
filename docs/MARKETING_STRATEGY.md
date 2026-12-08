# Marketing Strategy - Step Guide Studio

> Status: Working Strategy v1.0 | Date: 2026-12-08 | Target Surface: `https://stepguide.studio`, VS Code Marketplace, Open VSX, npm (`stepguide` CLI + MCP Server)

---

## 1. Core Positioning & Value Proposition

**One-line pitch:**
Create interactive click-through software guides and SOPs 100% locally - with mathematically destructive PII redaction, zero cloud uploads, and native AI-agent MCP support.

### Two Sharp Competitive Wedges
1. **Privacy-First SOP & Demo Buyers (IT, MSPs, Regulated SMBs, Agencies):**
   - Cloud SOP tools (Scribe, Tango, Arcade, Supademo) charge \$20-\$50/user/month and upload internal screenshots to third-party cloud servers.
   - Step Guide Studio runs 100% offline in the browser (`stepguide.studio`) or VS Code, bakes redaction boxes destructively into exported pixels, and exports one self-contained interactive `.html` file (~0.6-1.5 MB for 15 steps) that works forever with zero hosting or subscription lock-in.
2. **Agent-to-Human Visual Walkthroughs (Developers & AI Power Users):**
   - Coding and browser agents normally dump walls of text or disconnected PNGs when explaining UI changes, PRs, setup steps, or bug reproductions.
   - With `stepguide mcp`, VS Code Language Model Tools (`#stepguideCreate`, `#stepguideEdit`, `#stepguideExport`), and clickable `fileRef` jump-to-code links, agents output structured, interactive `.stepguide` walkthroughs that open in Reader-First Preview mode inside the IDE.

---

## 2. Target Audience Segments & Channels

| Segment | Pain Point | Core Message | Primary Channels |
| :--- | :--- | :--- | :--- |
| **AI-Native Developers & Tech Leads** | Agents explain UI/PRs with text walls; onboarding docs rot fast | "Give your coding agent an interactive visual walkthrough format (`stepguide mcp` + VS Code)" | Show HN, `r/vscode`, `r/ClaudeAI`, `r/cursor`, `r/LocalLLaMA`, MCP directories (Smithery, Glama, PulseMCP, `awesome-mcp-servers`), X / Dev.to |
| **IT Teams & MSPs** | Scribe/Tango cloud uploads violate client privacy; per-seat fees add up | "Offline Scribe alternative with destructive pixel-baked PII redaction and single-file clickable HTML" | `r/sysadmin`, `r/msp`, `r/selfhosted`, `r/homelab`, IT Discord/Slack communities |
| **Technical Writers & Support Leads** | Maintaining screenshots & clickable help docs without SaaS lock-in | "Zero-signup offline walkthrough studio: replace 1 screenshot and keep every hotspot & blur aligned" | `r/technicalwriting`, Write the Docs Slack, `r/SaaS`, Indie Hackers |
| **QA Engineers & Agencies** | Slow bug repros and client handover docs | "Turn screenshots or Playwright runs into clickable offline bug repros & client handover guides" | `r/QualityAssurance`, Playwright community, agency forums |

---

## 3. Sequenced Go-To-Market Playbook

### Phase 0: Pre-Launch Readiness (Alongside `v0.3.1`)
- [ ] Verify `https://stepguide.studio` live over HTTPS with clean OpenGraph / Twitter card metadata (`docs/media/step-guide-studio.png`).
- [ ] Verify `v0.3.0` / `v0.3.1` listings on **VS Code Marketplace** and **Open VSX** with all 3 demo GIFs rendering cleanly.
- [ ] Publish `stepguide` CLI + MCP server to **npm** so developers can run `npx stepguide mcp` or `npx stepguide export-html` with zero clone/build step.
- [ ] Prepare 3 clickable `?src=<url>` live demo links hosted on `stepguide.studio` (e.g., *2FA Admin Setup*, *Bug Reproduction Report*, *PR Walkthrough with Code Links*) so visitors experience Interactive Tour Mode in 1 click without signup.
- [ ] Verify the subtle *"Created offline with Step Guide Studio"* footer link in free exported HTML files points cleanly to `https://stepguide.studio` (built-in viral loop).

### Phase 1: Developer & AI Agent Wave (Weeks 1-2, \$0 Spend)
- [ ] **MCP Directory Submissions:** List `stepguide mcp` on Smithery, Glama, PulseMCP, and submit a PR to `awesome-mcp-servers`.
- [ ] **Show HN Launch:**
  - Angle: *"Show HN: Step Guide Studio - Offline interactive walkthroughs (single-file HTML + VS Code + MCP)"*
  - Lead with the 15-second demo GIF, zero-backend privacy architecture, destructive RGBA pixel baking, and the `.stepguide` deterministic JSON format.
- [ ] **Targeted Dev Posts:** Share focused, non-spammy workflow demos on `r/vscode`, `r/ClaudeAI`, `r/cursor`, and `r/selfhosted` (tailor each post to that community's real workflow, e.g., VS Code `fileRef` jump-to-code in `r/vscode`, MCP walkthroughs in `r/ClaudeAI`, zero-cloud offline HTML in `r/selfhosted`).

### Phase 2: Privacy-First SOP & MSP Wave (Weeks 3-4)
- [ ] **IT / MSP Community Outreach:** Post in `r/sysadmin` and `r/msp` highlighting:
  - No account, no cloud upload, no telemetry.
  - Pixel-baked redaction (not reversible CSS blur overlays) verified by automated tests.
  - Single-file HTML output that can be dropped into SharePoint, Confluence, local file shares, or client tickets.
- [ ] **Technical Writing & SaaS Communities:** Post in `r/technicalwriting` and `r/SaaS` showcasing 1-click *Replace Screenshot* (normalized `0..10000` coordinates keep hotspots/blurs aligned across Retina/resized captures) and interactive runbook checklists.

### Phase 3: Compounding Organic & SEO Loops (Month 2+)
- [ ] **High-Intent Static Landing Pages on `stepguide.studio`:**
  - `/offline-scribe-alternative` (comparison vs Scribe / Tango / Folge)
  - `/interactive-html-walkthrough-generator` (single-file clickable HTML demos)
  - `/pii-safe-sop-redaction` (destructive pixel baking explained)
  - `/mcp-visual-walkthroughs` (agent-to-human visual guides setup guide)
- [ ] **Built-In Viral Loop:** Every free exported HTML guide includes a clean, non-intrusive attribution badge linking back to `stepguide.studio`.
- [ ] **Playwright Integration Story:** Publish a short tutorial showing how CI/Playwright tests can auto-generate up-to-date `.stepguide` visual docs on every release using `StepGuideRecorder`.

---

## 4. Key Metrics to Track (Privacy-Respecting)

Because Step Guide Studio has **zero in-app telemetry**, measure traction through external, privacy-respecting signals:
- **Distribution:** VS Code Marketplace + Open VSX installs, npm weekly downloads (`stepguide`), GitHub stars/clones.
- **Web Demand:** Cloudflare/edge aggregate pageviews (no cookies/PII) on `stepguide.studio` and `?src=` demo clicks.
- **Commercial Intent:** Inbound waitlist/checkout clicks on Pro features (White-Label Brand Kits, Password-Protected HTML, DOCX/PPTX/SCORM) and user feature requests in GitHub Issues.
- **Desktop Decision Gate:** Track how often users explicitly request OS-level global click-hook capture before pulling Tauri v2 out of the backlog.

---

## 5. Messaging Guardrails

- **Lead with proof, not hype:** Always link to a live clickable demo or GIF and explain *how* destructive redaction works (RGBA pixel overwrite + zero network requests in exported HTML).
- **Respect community norms:** Never spam multiple subreddits on the same day with identical copy. Share genuine technical write-ups and respond directly to feedback.
- **Consistent brand voice:** Calm, practical, developer-respecting, privacy-first. Avoid em dashes (`-` or colons instead).
