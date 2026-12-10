# Pro Ideas Ranking, Core Sell Points & Folge Reality Check

> Date: 2026-12-09 | Source: Aggregated conclusions from Nova & Kael Dialog #1 + competitive audit vs. Folge (`folge.me`).

---

## 1. Core Sell Points (Lead Messaging)

1. **Clickable Visual Steps (Not Slow Video, Not Static Docs):**
   - Readers click pulsing hotspots directly on the UI to step through workflows at their own pace, with optional branching choice paths and interactive checklists.
   - Beats Loom (no pausing/rewinding, searchable, 1-click screenshot updates) and beats static PDFs/Word docs (feels like using the real app).
2. **100% Local & Mathematically Destructive PII Redaction:**
   - Zero cloud uploads, zero accounts, zero telemetry, and zero outbound network requests inside exported HTML files.
   - Redaction regions destructively overwrite RGBA image pixels before WebP encoding (not reversible CSS overlays).
3. **One Offline File (~0.6-1.5 MB), Zero Hosting, One-Time Price:**
   - Export a self-contained interactive `.html` file that runs forever offline, inside tickets, emails, SharePoint, or air-gapped networks - with no \$20-\$50/user/month SaaS lock-in.
4. **Human <-> AI Agent Native (`.stepguide` + VS Code + CLI + MCP):**
   - Deterministic Git-friendly JSON (`0..10000` normalized coordinates) so coding agents, Playwright tests, and humans co-author and refresh visual walkthroughs cleanly.

---

## 2. Strategic Conclusions from the Dialog

1. **Paywall Rule - Keep Craft Free, Charge for Scale & Outcomes:**
   - Do **not** lock accessibility (High Contrast) or basic polish (Dark Mode, clean Browser Frame) behind Pro. Great-looking free HTML exports power the organic *"Created offline with Step Guide Studio"* viral loop.
   - Gate **client-ready deliverables, security/compliance, branding, and workflow multipliers**.
2. **Show Value Before Checkout (Watermarked Pro Preview):**
   - Let Free users preview Pro exports (White-Label, DOCX, PPTX, Video) with a subtle preview watermark on their own guide so conversion happens on real proof.
3. **Solve First-90-Second Capture Friction Without Tauri Bloat:**
   - Ship the **Live Multi-Shot Browser Capture Dock** (Web PWA) first, then a **Chrome/Edge MV3 Companion Extension** (covers 80%+ of SaaS/MSP/admin workflows cross-platform with zero native code-signing tax). Keep Tauri Desktop parked until demand proves it.
4. **Ship Distribution Before Overbuilding v0.6+:**
   - Complete `npm publish`, MCP directory listings, Polar `SGS-` end-to-end smoke test, and targeted community launches (`r/msp`, `r/sysadmin`, `r/vscode`, `r/ClaudeAI`, Show HN) before investing months in speculative features.

---

## 3. Ranked Pro Ideas (Prioritized by Workflow Multiplier ROI)

A **workflow multiplier** eliminates repetitive weekly work across clients, releases, or compliance reviews - making a \$49-\$199 one-time license pay for itself on day one.

| Rank | Idea | Category | Buyer Pull | Build Effort | Why It Ranks Here |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Parameterized Runbooks (`{{VAR}}`) tied to Brand Kits** | Workflow Multiplier | Very High (MSPs, Agencies, IT) | Low (2-3 days) | Write one master SOP (`{{COMPANY_NAME}}`, `{{VPN_HOST}}`, `{{SUPPORT_EMAIL}}`), pick a client Brand Kit, export personalized white-label HTML + DOCX in 5 seconds. Rare among competitors; fits `.stepguide` JSON natively. |
| **2** | **Reusable Redaction Masks + Compliance Receipt** | Workflow Multiplier & Security | High (IT, MSPs, Healthcare, Legal) | Low-Medium | 1-click batch masking of recurring regions (browser header, tenant sidebar) across all steps + optional tamper-evident redaction manifest (SHA-256 fingerprint, region count, EXIF stripped, zero-network proof). |
| **3** | **Pro Multi-Shot Screen Recording with Floating Overlay UI + Watermarked Pro Preview** | Pro Capture & Conversion Enabler | Very High (All Segments) | Low-Medium | Keeps `getDisplayMedia` alive via a floating overlay UI (Document PiP / dock) to snap multiple screenshots or extract clip keyframes in one continuous session without OS picker friction; paired with try-before-you-buy Pro previews. |
| **4** | **Chrome/Edge MV3 Companion + DOM-Aware Auto-Redaction** | Workflow Multiplier & Growth Engine | Very High (SaaS, Ops, MSPs) | Medium | Free auto-click capture (`0..10000` hotspots + accessible button labels) drives Chrome Web Store discovery; **Pro DOM-aware auto-masking** blurs passwords, emails, or custom CSS selectors automatically before export. |
| **5** | **Offline Multi-Guide "SOP Portal" / Client Handover Vault** | Agency/Team Anchor | High (Agencies, MSPs, HR/IT) | Medium | Bundles 5-50 guides into one searchable, client-branded, optionally AES-GCM password-protected offline hub. Justifies the \$179-\$499 Agency/Site tier effortlessly. |
| **6** | **Playwright `stepguide refresh` (Living Docs + Visual Diff)** | Dev/CI Workflow Multiplier | High (DevRel, QA, SaaS Devs) | Medium | Re-runs Playwright flows to replace screenshots while preserving `0..10000` annotations and flagging drifted steps. Uniquely bridges our Git/CLI/AI moat into paid Team/CI use. |
| **7** | **AES-GCM Password-Protected HTML + Annotated DOCX/PPTX/Video** | Core Pro Baseline (v0.4.2) | High (Broad B2B) | Already Built / Polishing | Essential client-ready deliverable baseline already underway in `v0.4.2`. |

### Ideas Explicitly Killed
- **Cloud Analytics / View Tracking Pixel:** Violates the zero-network privacy invariant and destroys credibility with IT/MSP buyers.
- **Built-in TTS / AI Voiceover Narration:** Fights our core **"clickable visual steps"** advantage; users adopt Step Guide Studio specifically to escape narrated videos.

---

## 4. Honest Reality Check: Step Guide Studio vs. Folge (`folge.me`)

Folge (`folge.me`, \$89 one-time, Windows/macOS desktop app) was already noted in `docs/PRODUCT_BRIEF.md` and `docs/COMMERCIALISATION_PLAN.md` as validation of one-time offline SOP willingness to pay. Here is an unvarnished comparison so we do not accidentally build a "worse Folge clone."

### Where We Overlap (Same Category)
- **3-pane editor layout** (left step list, center annotated canvas, right inspector/text) - this is the standard category convention shared by Folge, Scribe, Tango, and slide editors.
- **Offline-first privacy + one-time licensing** (vs. Scribe/Tango subscriptions).
- **Document exports & annotations** (DOCX, PPTX, PDF, Markdown, GIF, SCORM, arrows, blur, zoom loupes).
- **Where Folge is ahead today:** Native Windows/macOS global click-hook recording across desktop apps (SAP, Excel, etc.), Focused View auto-crop, and direct push integrations (Confluence, Notion, Hudu, WordPress).

### Where Step Guide Studio Is Genuinely Different (Our Real Moats)
1. **True Clickable Visual Steps (Interactive Click-Through Tours + Branching):**
   - Folge's "Interactive HTML" is a scrollable SOP document with a scroll-tracking table of contents and checkboxes.
   - Step Guide Studio exports an **Arcade/Supademo-style interactive click-through walkthrough** (pulsing hotspots on screenshots, click-to-advance, branching choice paths, inline step widgets/quizzes) inside a single offline HTML file.
2. **Zero-Install Cross-Platform Web PWA + Linux Support:**
   - Folge requires installing a native Win/Mac app (and limits free use to 5 guides). Step Guide Studio opens instantly at `stepguide.studio` on Windows, macOS, Linux, and Chromebooks with zero signup and shareable `?src=<url>` links.
3. **AI-Agent & Developer Native (`.stepguide` + VS Code + CLI + MCP + Playwright):**
   - Folge is a closed desktop SOP app. Step Guide Studio is an open, Git-diffable format with `0..10000` normalized coordinates, zero-dependency CLI, MCP server (`stepguide mcp`), VS Code custom editor + Language Model Tools, clickable `fileRef` jump-to-code links, and Playwright automation.
4. **Offline Client-Side Encryption & MSP Workflow Multipliers:**
   - Zero-server AES-GCM password-protected HTML, Brand-Kit-linked `{{variables}}` for multi-client SOP templating, and offline searchable Client Handover Portals.

### Strategic Takeaway
Do **not** compete with Folge by rushing to clone native SAP/Excel desktop capture or 12 wiki push connectors. Compete by owning the intersection Folge does not cover: **Offline Clickable Interactive Walkthroughs (Arcade/Supademo without cloud or subscriptions) + AI/Dev/Playwright Living Docs + Multi-Client MSP Workflow Multipliers.**
