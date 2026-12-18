# Privacy Policy

Productive Feed Guard is built to process everything locally inside your browser.

## What Data We Collect

**None.** Productive Feed Guard:
- Makes **zero** network requests (`fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` are banned and verified absent in CI).
- Uses **no** analytics, telemetry, crash reporting, remote configuration, or external fonts.
- Never reads or transmits your YouTube watch history, cookies, account identity, or browsing activity outside `https://www.youtube.com/*` and `https://m.youtube.com/*`.
- Declares `"data_collection_permissions": { "required": ["none"] }` in `manifest.json` for Firefox AMO transparency.

## What Is Stored Locally (`chrome.storage.local`)

Only your extension settings are stored locally on your device via `chrome.storage.local`:

| Key | Type | Purpose |
| --- | ---- | ------- |
| `version` | integer | Config schema version (`1`) |
| `enabled` | boolean | Master guard on/off toggle |
| `hideShorts` | boolean | Hide Shorts shelves, nav entries, and `/shorts` pages |
| `stories` | boolean | Hide story/manhwa/novel recap filter toggle |
| `moviesSongs` | boolean | Hide movies, songs, and bhajan filter toggle |
| `random` | boolean | Hide gaming, memes, edits, and vlog filter toggle |
| `onlyShow` | boolean | Reverse focus mode toggle |
| `dryRun` | boolean | Dry-run outline mode toggle |
| `customKeywords` | string[] | User-added blocked keywords (capped, normalized) |
| `customChannels` | string[] | User-added blocked channel names |
| `allowedChannels` | string[] | User-added allowed channel names |
| `focusKeywords` | string[] | User-added focus-mode topics |

You can export or reset this local data at any time from the popup, or delete it by uninstalling the extension.
