# Project Agent Instructions - Step Guide Studio

## Project Overview

**Step Guide Studio** is a local-first, offline-capable standalone utility for creating step-by-step guides, SOPs, and **single-file interactive click-through HTML walkthroughs** without uploading sensitive screens to cloud SaaS servers. It bridges human-to-human and human-to-AI visual workflows via the deterministic `.stepguide` format and zero-dependency `stepguide` CLI.

Read `docs/PRODUCT_BRIEF.md` and `docs/ARCHITECTURE_AND_STRATEGY.md` before proposing architectural or product changes.

## Modern Web Guidance (Mandatory for UI Work)

When building, updating, or refactoring anything in the web app, editor, or interactive HTML viewer (HTML, CSS, DOM, accessibility, popovers/dialogs, layout, canvas overlays, or client-side JS):

1. **Always consult Google's `modern-web-guidance` skill first** before implementing custom JS/CSS workarounds or adding dependencies.
2. **Zero-Bloat Frontend Policy:** Keep the frontend minimal (TypeScript + Preact + `esbuild` + modern vanilla CSS). Avoid heavy UI frameworks or unnecessary runtime dependencies.
3. **Strict Security & Privacy:**
   - Zero mandatory backend servers, zero telemetry, zero silent network uploads.
   - CSP-safe rendering: never use unsafe `innerHTML` for user-authored Markdown/text; sanitize all exported HTML cleanly.
   - Redaction/blur regions **must be destructively baked into exported image pixels** (never leave original unblurred screenshots underneath CSS overlays in exported HTML/PDF/Markdown!).
4. **IME & Accessibility:** Always guard custom `keydown` `Enter` submission/rename handlers with `if (e.isComposing || e.keyCode === 229) return;`.

## Engineering & Testing Conventions

- **Deterministic Local File Format (`.stepguide`):** Keep project files clean, deterministic, Git-friendly JSON (sorted IDs, integer `0..10000` normalized coordinates, stable asset references) so both humans and AI agents / Playwright scripts can read, generate, and update guides cleanly.
- **Single-File Interactive HTML Export:** Keep the exported viewer self-contained, offline-capable, and compact (auto-downscale & WebP-encode screenshots client-side so a 15-step guide stays around ~0.6-1.5 MB).
- **Test Discipline:** Maintain strict TypeScript (`tsc --noEmit`), deterministic unit tests (schema, export, redaction pixel-baking, Markdown/HTML generation), and headless Chromium Playwright E2E tests for both the Web Editor and the exported Interactive HTML Viewer.
- **Ubuntu CI Font Tolerance:** Keep Playwright visual/layout assertions tolerant of Ubuntu DejaVu Sans font metrics.
- **No Em Dashes:** Never use em dashes (`—`) in UI copy, tooltips, SVG diagrams, or documentation. Use plain hyphens (`-`), colons, parentheses, or separate sentences instead.
- **Shared Project Audits & Plans:** Store cross-chat audits, roadmaps, and design notes under `docs/audits/` rather than conversation-scoped artifact folders; check `docs/audits/` when starting work on a release.
