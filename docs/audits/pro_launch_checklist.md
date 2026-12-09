# Step Guide Studio Pro ($29 Launch) - Handoff & Missing Steps Checklist

> Date: 2026-12-08 | Baseline: **v0.3.1** (`bfe5d5b` on `Slate-and-Pulse/step-guide-studio`) | Status: **Ready for Polar Checkout & Key Delivery Wiring**

---

## 1. What Is Already Built & Verified (`v0.3.1`)

All 5 Pro capabilities and the unlock shell are implemented, tested (38 unit + 4 Playwright E2E), and deployed to `main`:
- **White-Label & Saved Brand Kits:** Pro-gated `hideAttribution`, reusable local Brand Kits (`src/core/brandKits.ts`), local logo upload, and End-of-Tour CTA (`brand.ctaLabel` + `brand.ctaUrl`).
- **Password-Protected Offline HTML:** `PBKDF2-SHA256` (210k iterations) + `AES-GCM-256` encryption inside a single CSP-safe offline `.html` file (`src/export/htmlExporter.ts`, Web + VS Code + CLI `--password`).
- **Native Word (`.docx`) & PowerPoint (`.pptx`) Exporters:** Pure-JS OOXML generators sharing `src/export/zipWriter.ts` (`src/export/docxExporter.ts`, `src/export/pptxExporter.ts`, Web + VS Code + CLI `export-docx` / `export-pptx`).
- **100% Local Animated Video Step-Reel Exporter:** 1280x720 HD Canvas + `MediaRecorder` `.webm`/`.mp4` renderer with animated pulsing hotspots (`src/export/videoExporter.ts`).
- **Interactive Branching Choices:** Simple `step.choices` buttons in Tour Mode with history-aware `Previous` navigation and anchor links in Guide Mode.
- **License Shell & Persistence:** `src/ui/ProLicenseDialog.tsx`, `src/core/license.ts` (Ed25519 `SGS1` offline verifier), `scripts/mint-license.mjs`, local browser storage, and VS Code `ExtensionContext.globalState` sync.

---

## 2. Missing Admin / Business Steps (Polar.sh & Domain)

- [ ] **Complete Polar Organization & Review (`polar.sh`):**
  - Fill out organization profile (`Slate & Pulse`), live website (`https://stepguide.studio`), GitHub org (`https://github.com/Slate-and-Pulse/step-guide-studio`), product description, and support email.
  - Under **Finance -> Account**, complete **Stripe Connect Express** payout onboarding as **Individual** (KYC government ID + bank IBAN).
  - Wait for Polar automated + manual account approval.
- [ ] **Create the \$29 Product & Checkout Link in Polar:**
  - Product name: **Step Guide Studio Pro**
  - Price: **\$29 one-time (USD)**
  - Create a Polar Checkout Link (`https://buy.polar.sh/polar_cl_...`).
- [ ] **Support Email & Minimal Terms/Refund Note:**
  - Set up `support@stepguide.studio` (e.g., via Cloudflare Email Routing forwarding to personal inbox).
  - Publish a short refund/license note (14-day refund, perpetual license for current major version + 1 year of updates) in Polar checkout copy and/or a static `/terms.html` on `stepguide.studio`.
- [ ] **Post-Org-Transfer CI Check:**
  - Verify `release.yml` and `pages.yml` succeeded on `https://github.com/Slate-and-Pulse/step-guide-studio/actions` (update Azure OIDC federated credential subject if using OIDC for VS Code Marketplace).

---

## 3. Missing Functionality / Code Steps (Pick Path A or Path B)

Current placeholders in `src/core/license.ts`:
- `PRO_CHECKOUT_URL = 'https://stepguide.studio'` -> replace with live Polar checkout link.
- `STUDIO_PUBLIC_KEY_SPKI_B64` -> replace with production Ed25519 public key (if using Path B or manual offline enterprise keys).

### Option A - Polar Built-In License Keys *(Recommended Fastest Path, Zero Extra Server)*
- [ ] Enable Polar's built-in **License Key** benefit on the \$29 product (prefix `SGS-`, e.g., 5 activations).
- [ ] Update `src/core/license.ts` to support **both** offline `SGS1.` Ed25519 keys AND Polar license keys:
  - Call `POST https://api.polar.sh/v1/customer-portal/license-keys/validate` with public `organization_id` once during **Activate Pro**.
  - Cache the validated license payload locally (`localStorage` on Web, `globalState` in VS Code) so Pro continues working 100% offline afterwards.
- [ ] For VS Code webview CSP: route the single Polar validation call through `extension.cjs` (`validatePolarLicense` webview message) so the VS Code webview CSP stays `default-src 'none'` with zero outbound network permissions!

### Option B - 100% Offline Ed25519 Keys (`SGS1...`) *(Zero App Network Calls, Needs 1 Cloudflare Worker)*
- [ ] Run `mise exec -- node scripts/mint-license.mjs --init-keys` locally:
  - Paste printed public key into `STUDIO_PUBLIC_KEY_SPKI_B64` in `src/core/license.ts`.
  - Store private key strictly offline (password manager + Cloudflare Worker secret; never commit to Git).
- [ ] Deploy a ~50-line Cloudflare Worker listening to Polar's `order.paid` webhook:
  - Verify Polar webhook signature.
  - Mint a signed `SGS1.<payload>.<sig>` key with the Ed25519 private key secret.
  - Email the key to the customer (e.g., via Resend or Cloudflare Email Sending).

---

## 4. Next Iteration UX Improvements (`v0.3.2`)

- [x] **Clear Guide / Start New Guide Directly from UI:** Added direct **New** button in top bar + `⋮` menu (Web & VS Code) and undoable **Clear Current Guide** confirmation dialog from sidebar, `⋮` menu, and `My Guides & Files`.
- [x] **Decluttered Preview & Full-Screen View:** Unified Preview into a single slim control/navigation bar plus a distraction-free Full-Screen Preview toggle (`F` / `Esc`).
- [x] **Plain-English Copywriting & Corporate Example Guides:** Full copywriting pass across all UI surfaces plus 3 new workplace example guides (including an 8-step Travel Expense Report) and broadened Starter Templates.

---

## 5. Final Pre-Launch Smoke Test (Before Tagging `v0.3.2` / `v0.4.0`)

- [ ] Test full purchase flow in **Polar Sandbox (`sandbox.polar.sh`)** with a \$0 test card.
- [ ] Activate the received license key in both **Web PWA (`stepguide.studio`)** and **VS Code Extension** (`dist/vsix/`).
- [ ] Smoke-test all 5 Pro features once unlocked:
  1. Save & apply a Brand Kit + export White-Label HTML (verify footer attribution removed).
  2. Export AES-GCM Password-Protected HTML and decrypt locally in an incognito tab.
  3. Export Word `.docx` and open in LibreOffice/Word.
  4. Export PowerPoint `.pptx` and open in LibreOffice/PowerPoint.
  5. Export Animated Video Reel `.webm` and test Interactive Branching Choices in Tour Mode.
- [ ] Bump version in `package.json`, update `CHANGELOG.md` and `STATE.md`, and push to `main` to publish.
