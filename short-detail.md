# Productive Feed Guard — Short Overview

**Productive Feed Guard** is a lightweight, 100% local Manifest V3 browser extension for Brave, Chrome, and Firefox that keeps YouTube feeds focused.

- **Problem:** Algorithmic feeds mix study/tech content with Shorts, story recaps, movies, songs, and gaming/meme clips, and naive DOM extensions flicker or leak videos when YouTube recycles card elements.
- **Solution:** A synchronous pre-paint `MutationObserver` engine (`engine.js`) paired with a compiled Unicode-aware JS classifier (`matcher.js`) that evaluates title, channel, and description snippets in ~0.004 ms/card with zero network calls and strict least-privilege permissions (`storage` only).
- **Controls:** Category toggles, reverse Focus Mode, Dry-run mode with "Why hidden?" explanations, one-click Show anyway / Allow channel, presets (`Study`, `Dev`, `Minimal`), chip editors, and sanitized JSON backup/restore.
- **Key files:** `manifest.json` (MV3 config), `engine.js` (pre-paint DOM engine), `matcher.js` (Unicode-aware classifier), `config.js` (settings schema), `content.js` (bootstrap), `popup.html` / `popup.js` / `popup.css` (controls UI), `background.js` (badge/messaging), `icons/` (generated assets).
- **Run / verify:** `npm test` (unit, fuzz, engine, scrub checks), `node tests/live-soak-brave.js` (live headless Brave soak on YouTube), `npm run package` (release zip + SHA-256), `npm run scrub` (working tree + git history privacy scan). Install unpacked via `brave://extensions` -> Developer mode -> Load unpacked.

**Created:** 2026-12-18 · **Last updated:** 2026-12-18 19:15 IST
