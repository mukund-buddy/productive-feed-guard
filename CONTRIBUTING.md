# Contributing to Productive Feed Guard

Thank you for helping keep Productive Feed Guard fast, simple, and safe!

## Setup

1. Install Node.js (>= 18). No external npm dependencies are required.
2. Enable the repository pre-commit hook:
   ```sh
   sh scripts/setup-hooks.sh
   ```
3. Run the full verification suite:
   ```sh
   npm test
   ```

## Security & Code Rules

- **No network calls or unsafe sinks:** Never introduce `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `importScripts`, `eval`, `new Function`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write` in extension code. CI checks this automatically.
- **Render untrusted text safely:** Always use `document.createElement` and `textContent` for video titles, channel names, and user-entered chips.
- **Sanitize all config:** Every settings load, edit, or JSON import must go through `PFG_CONFIG.sanitizeConfig()` (`config.js`).
- **Synchronous pre-paint DOM invariants:** Keep `engine.js` verdict state keyed by content signature (`id|title|channel|description`), never by DOM element identity. Keep `stats.sweepFixes === 0` in soak tests.
- **Zero personal data:** Never commit emails, local filesystem paths, personal watch histories, or private account handles. `scripts/repo-scrub.js` blocks commits containing personal-data patterns.
- **License:** All contributions are submitted under the repository's [LICENSE](LICENSE).
