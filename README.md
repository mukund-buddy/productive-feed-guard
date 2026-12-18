# Productive Feed Guard

A fast, privacy-preserving, local Manifest V3 browser extension that filters distractions from your YouTube feed — or switches into **Focus Mode** to show only the study, dev, or career topics you choose.

## Features

- **Zero-flicker synchronous DOM engine:** Classifies cards inside `MutationObserver` callbacks before paint, tracks verdicts by content signature (`id | title | channel | description`) so YouTube DOM recycling never leaks stale verdicts, and hides the outermost container to avoid empty grid gaps.
- **Built-in distraction filters:**
  - **Shorts:** Hides Shorts shelves, Shorts navigation/chips, Shorts cards, and redirects `/shorts/...` visits back to `/`.
  - **Manhwa / Story Recaps:** Catches manga, manhua, webtoon, novel, chapter-range (`Chapter 81-90`), and AI-story recaps across title, channel, and description snippets.
  - **Movies / Songs / Bhajans:** Filters full movies, trailers, music videos, lyrics, and devotional/music label uploads.
  - **Random / Gaming / Memes:** Filters gameplay, memes, reaction/prank/parody clips, edits, and daily vlogs.
- **Productive guard:** Educational and technical titles (Linux, programming, CS courses, study, jobs, science) are protected against description-only false positives.
- **Reverse Focus Mode (`Only show`):** Hide everything unless it matches your chosen focus topics (supports English, Hinglish, and Devanagari keywords with Unicode-aware word boundaries).
- **Dry-run mode & transparency:** Outline matched cards with a **"Why hidden?"** tooltip, one-click **Show anyway**, and **Allow channel** — both inline (in dry-run mode) and in the popup's **Hidden on this page** inspector.
- **Presets & chip editors:** Built-in `Study`, `Dev`, and `Minimal` presets, quick-add chips (`linux`, `tech`, `job`, `ai alerts`, `study`, `padhai`, `coding`), auto-saved chip editors for all 4 lists, and sanitized JSON import/export.
- **100% local & zero telemetry:** No accounts, no analytics, no network calls.

## Install (Brave / Chrome — Load Unpacked)

1. Clone or download this repository (or extract a verified release `.zip`).
2. Open `brave://extensions` (Brave) or `chrome://extensions` (Chrome).
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `productive-feed-guard` folder (the directory containing `manifest.json`).
5. Visit `https://www.youtube.com/` and click the **Productive Feed Guard** icon in the toolbar to customize filters, presets, or Focus Mode.

### Firefox

`manifest.json` includes `browser_specific_settings.gecko` (`strict_min_version: "140.0"` and `data_collection_permissions: { required: ["none"] }`). For temporary testing, open `about:debugging#/runtime/this-firefox` -> **Load Temporary Add-on** -> select `manifest.json`. *(Firefox MV3 background service-worker compatibility may require switching `background.service_worker` to `background.scripts` on older Firefox versions; live Firefox verification is currently UNVERIFIED.)*

## Architecture & Performance

End-to-end benchmark on 10,000 synthetic cards (including normalization and field extraction):

| Engine | 10,000 cards total | Per-card | Notes |
| ------ | ------------------ | -------- | ----- |
| **Compiled JS Matcher (shipped)** | ~42 ms | **~0.004 ms** | Synchronous at `document_start`, no `wasm-unsafe-eval` CSP, no `web_accessible_resources` |
| Previous Rust/WASM Core | ~518 ms | ~0.052 ms | TextEncoder + WASM boundary overhead + async startup race |

## Development & Verification

```bash
npm test       # Manifest lint, forbidden-API static scan, fuzz/XSS tests, engine & repo-scrub tests
npm run scrub  # Scan working tree (and git history) for secrets or personal data
npm run package # Build deterministic dist/productive-feed-guard-<version>.zip + SHA256SUMS.txt
```

See [SECURITY.md](SECURITY.md), [PRIVACY.md](PRIVACY.md), [THREAT_MODEL.md](THREAT_MODEL.md), and [CONTRIBUTING.md](CONTRIBUTING.md).

## FAQ

- **Does any data leave my browser?** No. All matching runs locally in memory and settings live only in `chrome.storage.local`.
- **Why isn't user-supplied regex enabled?** Arbitrary regexes expose users to ReDoS (browser freezes) and bypass pitfalls. Literal matching with Unicode-aware word boundaries for short tokens (`ai`, `job`, etc.) runs in guaranteed bounded time.
- **Why are playlist management pages (`/playlist`) excluded?** So you can always see and manage videos inside your own playlists.
