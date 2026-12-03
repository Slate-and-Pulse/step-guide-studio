# Product Brief - Step-Guide Studio *(Working Title)*

## 1. Core Problem & Plain-English Pitch

Explaining a multi-step software workflow to a teammate, new hire, customer, or client forces a bad choice:
- **Manual docs (45 minutes):** Take 10 screenshots, crop, draw arrows/numbers in Paint/Preview, blur passwords/emails, paste into Word/Notion/Confluence, and maintain captions by hand.
- **Screen-recording video (Loom):** Fast to record, annoying to follow (constant pausing/rewinding), unsearchable, and impossible to update when one button moves.
- **Cloud SOP / Demo SaaS (Scribe, Tango, Arcade, Supademo):** Cost \$20-\$50/user/month and upload sensitive internal screenshots to third-party US cloud servers - a non-starter for IT/MSPs, healthcare, schools, legal, finance, and privacy-conscious SMBs.

**Step-Guide Studio** turns that workflow into 90 seconds, 100% locally:
1. **Capture or Drop:** Paste/drop screenshots or capture a browser tab in the free Web App (or use native auto-click desktop recording in Desktop Pro).
2. **Polish Visually:** Drop crisp numbered click hotspots, draw arrows/callouts, apply **destructive pixel-baked blur/redaction** over PII, add optional zoom-loupe highlights, and write concise step titles/notes.
3. **Export Anywhere:** One click generates:
   - A **Single-File Interactive HTML Guide** (self-contained offline webpage with both **Interactive Click-Through Tour Mode** and **Scrollable Guide Mode**, WebP-compressed so 15 steps stay ~0.6-1.5 MB).
   - Clean **Markdown** (with bundled/inline images) and **Print-Ready PDF** (and DOCX/PPTX in Pro).

---

## 2. Target Customers & Competitive Positioning

### Primary Buyers
- **IT Teams & Managed Service Providers (MSPs):** Internal setup docs, VPN/2FA guides, client onboarding SOPs (`r/msp`, `r/sysadmin`).
- **Customer Support & SaaS Founders:** Embeddable clickable help-center guides and onboarding walkthroughs without recurring per-seat SaaS bills.
- **Regulated SMBs & Education:** Healthcare, legal, finance, and schools documenting internal/legacy apps where cloud upload is prohibited.
- **Freelancers, Agencies & QA Engineers:** Client handover documentation and bug-reproduction guides.

### Competitor Matrix

| Competitor | Core Offer | Pricing | Gap We Exploit |
| :--- | :--- | :--- | :--- |
| **Scribe / Tango** | Cloud auto-capture SOP builder | \$20-\$29/user/mo | Forces cloud upload of sensitive screens; expensive per-seat subscription; desktop capture gated to Pro |
| **Arcade / Supademo** | Cloud interactive clickable product demos | \$32-\$50+/mo | Cloud-only; breaks if subscription lapses; no offline single-file HTML export |
| **Folge (`folge.me`)** | Solo-indie offline desktop SOP app (Win/Mac), 4.8/5 on Capterra | **\$89 one-time/seat** | Proves strong \$89 one-time WTP, but has **no free zero-signup web app**, dated UI polish, and no modern **interactive click-through tour mode** |
| **FlowShare** | Enterprise local desktop SOP recorder (SAP/Citrix) | High enterprise B2B | Heavy corporate software, Windows-centric |

---

## 3. AI-Era Durability Thesis (Why Direct-Manipulation UI Wins)

A key strategic question: *Won't personal AIs automate creating how-to guides?*
- **Where AI helps:** Drafting rough step descriptions or navigating *public* well-known apps.
- **Where direct-manipulation UI remains irreplaceable:**
  1. **Internal / proprietary / custom software** that public AI models have never seen.
  2. **Pixel-accurate compliance redaction** (guaranteed destructive pixel blurring of customer PII, IBANs, emails, and passwords - never trusting a prompt).
  3. **Precision visual updates** (clicking *"Replace Screenshot"* on Step 6 when one button moves, keeping all hotspots, blurs, and captions intact).
  4. **Deterministic human-ready output** (an offline clickable HTML artifact that loads identically in any browser or help center).
- **Turning AI into a Tailwind:** Design a clean, Git-friendly `.stepbook` JSON format + CLI so **AI browser agents / Playwright tests can auto-generate a draft `.stepbook`**, and humans open it in Step-Guide Studio to polish hotspots, blur PII, and export!

---

## 4. Freemium Business Model & Delivery Mechanism

Reuses the proven **Semantic Canvas** zero-backend architecture (Preact + `esbuild` + Playwright + static Web PWA + Single-File Interactive HTML viral loop):

- **Free Web App / PWA (Zero Signup, \$0 Hosting):**
  - Paste/drop screenshots or capture a browser tab via `getDisplayMedia`.
  - Full visual editor: numbered click hotspots, arrows, destructive blur boxes, step reordering, 1-click screenshot replacement, and 3 built-in interactive starter demos.
  - Export Markdown, Print-to-PDF, and **Single-File Interactive HTML** (with a subtle *"Created offline with [AppName]"* footer badge -> organic viral loop).
- **Desktop Personal Pro (Tauri v2 - \$49 one-time, 1 yr updates):**
  - Native Windows / macOS / Linux app with **Automatic Click-to-Step Recording** (global mouse click hook + active window capture across any native desktop app).
  - Local guide library, unlimited steps, GIF/MP4 step-reel export.
- **Business / Agency License (\$99 one-time/seat or \$349 5-pack):**
  - **Unbranded / White-Label Interactive HTML & PDF Exports** (custom logo, accent color, footer).
  - DOCX / PPTX / Confluence / Notion / SCORM exports + CLI batch exporter.
- **Zero-Backend Licensing:** Offline-verifiable Ed25519-signed license keys sold via Lemon Squeezy / Paddle / Polar.

---

## 5. Phased Roadmap

### Phase 1: Free Web App & Interactive HTML MVP (Weeks 1-3)
- [ ] Finalize brand name & domain check.
- [ ] Define deterministic `.stepbook` v1 JSON schema + asset packaging (base64/WebP data model).
- [ ] Build Preact + `esbuild` Web Editor:
  - [ ] Paste (`Ctrl/Cmd+V`), drag-and-drop image import, and browser tab capture.
  - [ ] Step sidebar (drag-to-reorder, duplicate, delete, replace screenshot).
  - [ ] Canvas annotation tools: numbered click hotspot, highlight box, arrow, **destructive blur/pixelate redaction** (baked at export via offscreen `<canvas>`).
  - [ ] Clean themes (Light / Dark / Warm Editorial) + browser/window frame toggle.
- [ ] Build **Single-File Interactive HTML Exporter** (`viewer.js` embedded):
  - [ ] **Interactive Tour Mode:** Pulsing hotspot overlay; clicking advances to the next step with smooth transitions and progress bar.
  - [ ] **Scrollable Guide Mode:** Clean vertical numbered SOP view with print CSS.
  - [ ] Client-side WebP compression targeting < 1.5 MB for a 15-step guide.
- [ ] Add Markdown + Print-to-PDF export.
- [ ] Add 3 realistic built-in starter demos (e.g., *Configure 2FA in Admin Panel*, *Submit an Expense Report*, *Reproduce a Checkout Bug*).
- [ ] Ship unit + Playwright E2E test suite (editor + exported standalone HTML viewer verification).
- [ ] Deploy static PWA to GitHub Pages / Cloudflare Pages and validate demand on `r/sysadmin`, `r/msp`, `r/SaaS`, `r/technicalwriting`, and `Show HN`.

### Phase 2: Desktop Pro & Auto-Click Capture (Weeks 4-7)
- [ ] Wrap web bundle in **Tauri v2** (macOS / Windows / Linux).
- [ ] Implement native Rust global mouse-click hook + active window screenshot capture.
- [ ] Implement offline Ed25519 license verification + unbranded export / brand kit settings.
- [ ] Add DOCX/PPTX export and headless CLI (`stepbook export guide.stepbook --html out.html`).
