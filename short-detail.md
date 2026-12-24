# Productive Feed Guard — Short Overview

**Productive Feed Guard** is a lightweight, 100% local Manifest V3 browser extension for Brave, Chrome, and Firefox that keeps YouTube feeds focused.

- **Problem:** Algorithmic feeds mix study/tech content with Shorts, story recaps, movies, songs, and gaming/meme clips, and naive DOM extensions flicker or leak videos when YouTube recycles card elements.
- **Solution:** A synchronous pre-paint `MutationObserver` engine (`engine.js`) paired with a compiled Unicode-aware JS classifier (`matcher.js`) that evaluates title, channel, and description snippets in ~0.004 ms/card with zero network calls and strict least-privilege permissions (`storage` only).
- **Controls:** Category toggles, reverse Focus Mode, Dry-run mode with "Why hidden?" explanations, one-click Show anyway / Allow channel, presets (`Study`, `Dev`, `Minimal`), chip editors, and sanitized JSON backup/restore.
- **Key files:** `manifest.json` (MV3 config), `engine.js` (pre-paint DOM engine), `matcher.js` (Unicode-aware classifier), `config.js` (settings schema), `content.js` (bootstrap), `popup.html` / `popup.js` / `popup.css` (controls UI), `background.js` (badge/messaging), `icons/` (generated assets).
- **Website (`docs/`):** Static product site served by GitHub Pages from `main` → `/docs` at https://mukund-buddy.github.io/productive-feed-guard/. Files: `docs/index.html` (landing page), `docs/privacy.html` (privacy policy), `docs/styles.css`, `docs/app.js` (tabs, simulated feed demo, scroll reveals), `docs/assets/` (local OFL fonts + licenses, popup screenshot, icons), `docs/.nojekyll`. Zero remote requests — all fonts/assets are bundled locally.
- **Run / verify:** `npm test` (unit, fuzz, engine, scrub checks), `npm run package` (release zip + SHA-256 in `dist/`, uploaded to GitHub Releases), `npm run scrub` (working tree + git history privacy scan). Preview site locally with `python3 -m http.server 8765 --bind 127.0.0.1` from `docs/`.

**Published:** 2026-12-24 — GitHub Release `v1.2.0` (zip + SHA256SUMS.txt assets, download links verified 200) and GitHub Pages live at https://mukund-buddy.github.io/productive-feed-guard/ from `main` `/docs`. Edge / Firefox AMO / Opera store listings still pending (require account login).

**Created:** 2026-12-18 · **Last updated:** 2026-12-24 20:23 IST
