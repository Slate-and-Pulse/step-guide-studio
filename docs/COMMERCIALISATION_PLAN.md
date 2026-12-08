# Commercialisation Plan - Step Guide Studio

> Status: Working Plan v1.0 | Date: 2026-12-08 | Model: Local-First Freemium + Zero-Backend Offline Licensing (Tauri v2 Desktop kept in backlog until demand validates it)

---

## 1. Core Commercial Philosophy

1. **Free Core Forever (Frictionless Adoption & Viral Loop):**
   - The zero-signup Web PWA (`stepguide.studio`), VS Code extension, CLI, MCP server, destructive PII redaction, Markdown export, Print-to-PDF, BYOK/Ollama AI Assist, and Single-File Interactive HTML export (with a subtle *"Created offline with Step Guide Studio"* footer badge) stay **100% free**.
   - Why: Developers and IT staff adopt tools they can try in 10 seconds with zero procurement friction, and every shared free HTML guide organically markets `stepguide.studio`.
2. **One-Time Licensing Beats Subscription Fatigue:**
   - Competitors charge \$20-\$50/user/month (Scribe, Tango, Arcade, Supademo).
   - Folge (`folge.me`) already validates strong willingness to pay at **\$89 one-time/seat** for offline SOP software.
   - Selling **perpetual one-time licenses (with 1 year of updates)** aligns with our privacy-first, anti-bloat positioning and converts MSPs, solo founders, agencies, and regulated SMBs far faster than another SaaS seat subscription.
3. **Zero-Backend Offline License Verification:**
   - Use **Ed25519-signed offline license keys** distributed via a Merchant of Record (**Polar**, **Lemon Squeezy**, or **Paddle** - handles EU VAT / global sales tax automatically).
   - The app verifies the signed key locally with an embedded public key - **zero phone-home license servers**, reinforcing our privacy guarantee (*"Even license verification works 100% offline"*).

---

## 2. Tier & Pricing Architecture (Web + VS Code + CLI First)

> **Backlog Note:** Native Desktop Pro (Tauri v2 with OS-level global click-hook capture) remains explicitly parked in the backlog. All Pro tiers below work across our existing **Web PWA, VS Code Extension, and CLI** surfaces first.

| Tier | Target Buyer | Proposed Price | What They Get |
| :--- | :--- | :--- | :--- |
| **Free (Community)** | Solo devs, open-source, personal SOPs, AI agent users | **\$0 forever** | Full Web PWA + VS Code Editor + CLI + MCP Server, destructive pixel-baked redaction, Zoom Loupe, interactive checklists, Markdown, Print-to-PDF, Single-File Interactive HTML (with subtle *"Created offline with Step Guide Studio"* badge), BYOK / Ollama AI. |
| **Pro Solo** | Freelancers, SaaS founders, IT admins, consultants | **\$49 one-time** *(intro \$39; includes 1 yr updates)* | Everything in Free + White-Label & Brand Kits, Password-Protected (AES-GCM) Offline HTML, DOCX / PPTX / Confluence / SCORM exporters, Branching Step Flows, GIF/MP4 step-reel export, Multi-language (i18n) guide tracks, Batch CLI export. |
| **Pro Team / Agency (5-Pack)** | MSPs, agencies, support & ops teams | **\$179 one-time** *(5 seats, ~\$36/seat; 1 yr updates)* | Everything in Pro Solo for 5 seats + Git-friendly shared Brand Kit config (`stepguide.brand.json`), bulk redaction presets, priority issue support. |
| **Enterprise / Site License** | Regulated SMBs, schools, internal IT orgs (20+ seats) | **\$499+ one-time** *(or annual support invoice)* | Unlimited org seats, offline site license file, custom invoice/PO, custom export template support. |

*Optional future renewal:* After 12 months, users keep their Pro version forever; optional discounted update renewal (~40-50% off) unlocks new major features if they want them.

---

## 3. Premium Feature Ideas (Ranked by Buyer Value vs Build Effort)

### Tier 1 - High WTP, Fast to Ship on Current Stack (Recommended First Pro Release)
1. **White-Label & Reusable Brand Kits (`hideAttribution` + Presets):**
   - Remove the *"Created offline with Step Guide Studio"* footer badge cleanly.
   - Save multiple reusable **Brand Kits** (client/company logo, accent palette, custom footer text, optional end-of-tour CTA button like *"Book onboarding call"* or *"Open support ticket"*).
   - *Who pays:* Agencies, MSPs (different kit per client), SaaS founders embedding interactive demos on their site.
2. **Password-Protected Offline HTML (AES-GCM Client-Side Encryption):**
   - Encrypt the `.stepguide` JSON + baked images using Web Crypto **AES-GCM + PBKDF2** inside the exported single `.html` file.
   - Recipients enter the passphrase and the guide decrypts 100% locally in their browser - zero servers, safe to attach to emails or tickets.
   - *Who pays:* MSPs, IT teams, healthcare/legal/finance SMBs sharing internal runbooks or client credentials/procedures.
3. **Office & LMS Document Exporters (DOCX, PPTX, SCORM 1.2):**
   - Pure-JS client-side/Node generation of clean `.docx` (corporate SOPs), `.pptx` (client training decks), and `.zip` **SCORM 1.2** packages (corporate LMS / compliance training).
   - *Who pays:* Technical writers, HR/training teams, MSPs delivering Word SOPs to non-technical clients.

### Tier 2 - Strong Differentiation & Expansion Value
4. **Branching / Conditional Walkthrough Flows:**
   - Add decision/branch steps (e.g., *"Which OS are you on?" -> macOS / Windows / Linux* or *"Did verification succeed?" -> Yes / Troubleshoot*) inside Interactive Tour Mode.
   - *Who pays:* Customer support teams, IT helpdesks, interactive product demo builders.
5. **Auto-Play GIF / MP4 Step-Reel Export:**
   - Render a smooth animated walkthrough video/GIF directly in the browser (using Canvas + WebCodecs / MediaRecorder) showing hotspot pulses and step transitions for social posts, changelogs, and tickets.
   - *Who pays:* SaaS founders, product marketers, QA teams.
6. **Multi-Language (i18n) Guides:**
   - Keep **one shared set of screenshots, hotspots, and redactions** with multiple language text tracks (`en`, `de`, `fr`, `es`, `pl`, etc.) and a language switcher inside the exported standalone HTML viewer.
   - *Who pays:* Global SaaS teams, international SMBs, agencies serving multilingual clients.
7. **Smart Redaction Presets & Local PII Helper:**
   - Reusable redaction profiles (e.g., *"Redact Top Browser Bar + Bottom Taskbar"*) and optional local regex/OCR scan suggestions for emails, IPs, and API tokens before baking.
   - *Who pays:* Compliance-heavy IT and support teams.
8. **Batch CLI & CI Documentation Pipelines (`stepguide batch`):**
   - Export entire folders of `.stepguide` files into a linked static offline portal / index page with search in CI (`GitHub Actions` / `GitLab CI`).
   - *Who pays:* Engineering orgs and DevRel teams maintaining versioned docs in Git.

### Tier 3 - Backlog (Demand-Gated)
9. **Tauri v2 Native Desktop App (Auto-Click Capture):**
   - Global OS mouse-click hook + active window screenshot capture across any native desktop app (SAP, Excel, terminal, VPN clients).
   - *Trigger to build:* Build only after Web PWA + VS Code Pro validates real revenue and users consistently ask for automatic desktop click recording.

---

## 4. Licensing & Engineering Architecture (Zero-Backend)

1. **Key Format:** Compact base64url payload (`{ lic, tier, seats, emailHash, issuedAt, updatesUntil }`) + detached **Ed25519** signature, e.g. `SGS-PRO-XXXX...`.
2. **Local Verification:** Embed the 32-byte Ed25519 public key in `src/core/license.ts` using Web Crypto (`crypto.subtle.verify`) in the browser and `node:crypto` in CLI/VS Code - zero third-party dependencies, zero network calls.
3. **Graceful Upgrade UX:**
   - Never cripple or watermark core editing or basic HTML export.
   - Show Pro capabilities transparently in Export / Settings dialogs with a clean **"Pro"** badge and a 1-click **"Unlock with License Key"** modal + purchase link.
4. **License File / Repo Compatibility:**
   - Keep `PolyForm Shield 1.0.0` (already in `LICENSE`) so source remains inspectable/trustworthy for security-conscious buyers while preventing third-party commercial clones.

---

## 5. Validation & Rollout Milestones

1. **Step 1 - Demand Smoke Test (Right after `v0.3.1` launch):**
   - Add a lightweight *"Pro & Brand Kits (Coming Soon)"* link on `stepguide.studio` / About dialog pointing to a simple waitlist/pre-order page (Polar or Lemon Squeezy) listing the top 3 Pro features (White-Label Brand Kits, Password-Protected HTML, DOCX/PPTX).
   - Measure real click-through and early-bird signups during Wave 1 & Wave 2 marketing pushes.
2. **Step 2 - Ship Pro MVP (`v0.4.0`):**
   - Implement `src/core/license.ts` (Ed25519 offline verification).
   - Ship the 3 highest-signal Pro features: **White-Label & Brand Kits**, **AES-GCM Password-Protected Offline HTML**, and **DOCX Export**.
   - Connect checkout via Polar / Lemon Squeezy webhook (only a tiny serverless function or MoR license-key generator to mint signed keys on purchase; the app itself stays 100% zero-backend).
3. **Step 3 - Expand Based on Paying Customer Pull (`v0.5.0+`):**
   - Prioritize Branching Flows, PPTX/SCORM, Multi-Language i18n, or Tauri v2 Desktop based strictly on what paying Pro users ask for most.
