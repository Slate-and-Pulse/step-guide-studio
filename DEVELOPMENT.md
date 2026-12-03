# Step Guide Studio - Development & PWA Deployment Guide

Quick reference for running, testing, and deploying **Step Guide Studio** (installable Web App / PWA, standalone Interactive HTML Viewer, and zero-dependency `stepguide` CLI).

> **Node version:** This repo pins Node 22 via `.mise.toml`. Prefix `npm` / `node` commands with `mise exec --` if Node 22 is not active in your shell.

---

## 1. Local Development & Preview

```bash
# Install dependencies (9 packages total)
mise exec -- npm install

# Build all targets (dist/web/, dist/viewer.js, dist/cli.js, dist/test/)
mise exec -- npm run build

# Serve the built Web App / PWA locally
python3 -m http.server 8080 -d dist/web
# Open http://localhost:8080
```

Alternatively, serve with Node:

```bash
mise exec -- npx serve dist/web
```

> **Note:** On `localhost` / `127.0.0.1`, `src/web/webMain.tsx` automatically unregisters any service worker so fresh builds always load immediately without stale caches.

### Fast Watch Mode
Run watch builds in one terminal and serve `dist/web/` in another:

```bash
mise exec -- npm run watch
```

---

## 2. Build, Test & CLI Commands

| Task | Command |
| :--- | :--- |
| Build all bundles (`web`, `viewer`, `cli`, `unit tests`) | `mise exec -- npm run build` |
| Build Web App / PWA only (`dist/web/`) | `mise exec -- npm run build:web` |
| Watch mode (auto-rebuild on save) | `mise exec -- npm run watch` |
| Strict TypeScript check | `mise exec -- npm run typecheck` |
| Unit & CLI test suite (18 tests) | `mise exec -- npm run test:unit` |
| Headless Chromium Playwright E2E suite (Editor + exported HTML) | `mise exec -- npm run test:e2e` |
| Run build + typecheck + unit tests | `mise exec -- npm test` |
| **Run full suite including Playwright E2E** | `mise exec -- npm run test:all` |
| **Inspect CLI help** | `mise exec -- node dist/cli.js --help` |

---

## 3. Deploying the Static PWA (`$0` Hosting)

Because Step Guide Studio has **zero backend servers**, `dist/web/` is a pure static directory (`index.html`, `web.js`, `viewer.js`, `app.css`, `viewer.css`, `manifest.webmanifest`, `sw.js`, `.nojekyll`).

### Option A: GitHub Pages (Already Wired via `.github/workflows/pages.yml`)
This matches the proven `semantic_canvas` (`semcanvas.com`) setup:

1. Push this repository to GitHub (`main` branch).
2. In your GitHub repo: **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**.
3. Push to `main` (or trigger **Actions -> Deploy Standalone Web App (GitHub Pages) -> Run workflow**).
4. Your PWA is live at `https://<username>.github.io/<repo-name>/` with zero cost and automatic updates on every push to `main`.

#### Connecting a Custom Domain on GitHub Pages
Once you register a domain (e.g. `stepguidestudio.com` or `stepguide.app`):
1. Uncomment / add a `CNAME` emit line in [esbuild.config.mjs](./esbuild.config.mjs) inside `copyAssets()`:
   ```js
   fs.writeFileSync(path.join(webOutDir, 'CNAME'), 'your-domain.com\n', 'utf8');
   ```
2. Point your apex domain DNS `A` records to GitHub Pages:
   - `185.199.108.153`
   - `185.199.109.153`
   - `185.199.110.153`
   - `185.199.111.153`
   *(Optional `www` CNAME -> `<username>.github.io`)*
3. In GitHub **Settings -> Pages**, enter your custom domain and check **Enforce HTTPS**.

### Option B: Cloudflare Pages (Great Alternative for Faster Global Edge)
1. Connect the GitHub repository in **Cloudflare Dashboard -> Workers & Pages -> Create -> Pages**.
2. Set **Build command:** `npm run build:web` and **Build output directory:** `dist/web`.
3. Add your custom domain under **Custom domains** (automatic SSL + global CDN + PR preview URLs).

### PWA Installability Note (Phase 2 Polish)
Before public launch, add crisp `192x192` and `512x512` PNG app icons (`assets/icon-192.png`, `assets/icon-512.png`) and reference them in `src/web/manifest.webmanifest` + `esbuild.config.mjs` so Chrome/Edge/Safari display the native **"Install App"** prompt and home-screen icon.
