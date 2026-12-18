# Threat Model & Permission Justification

## Threat Model

| Asset | Adversary | Attack Path | Mitigations | Residual Gap |
| ----- | --------- | ----------- | ----------- | ------------ |
| Extension popup & DOM (`popup.html`) | Malicious YouTube uploader / crafted JSON config | Crafted channel name `<img src=x onerror=alert(1)>` or title rendered into popup chips or hidden-items inspector | Strict `textContent` + `createElement` rendering; `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write` banned by CI static scan; CSP `script-src 'self'; object-src 'self'` | None known within extension pages |
| Local configuration (`chrome.storage.local`) | Untrusted shared JSON config / corrupted storage | Prototype pollution (`__proto__`, `constructor`), 10 MB JSON DoS, deep nesting, non-string array items, `1e6`-item arrays | Single `sanitizeConfig()` gate (`config.js`): JSON size cap (100 KB), array scan & item caps (500 items, 80 chars), known-key-only copy, type enforcement | User may intentionally block broad keywords causing over-hiding (reversible via Dry-run / Show anyway) |
| Browser main-thread responsiveness | Hostile uploader / pathological feed DOM | 100 KB titles/descriptions, ReDoS bait, zero-width/bidi evasion (`\u200B`, `\u202E`), homoglyphs (`𝙎𝙮𝙧𝙪𝙭𝟬𝟵`) | Raw input capped before `normalize('NFKC')`; control/zero-width/bidi stripping; literal alternation RegExps only (user regex disabled); `BATCH` + 6 ms per-pass time budget | Extreme YouTube page script churn outside extension control |
| Content/background messaging | Compromised page script or malicious third-party extension | Forged `chrome.runtime.sendMessage` spoofing stats/actions or triggering privileged actions | No `externally_connectable`; no `web_accessible_resources`; `onMessage` verifies `sender.id === chrome.runtime.id` and extension/YouTube origin | Extension runs on `https://www.youtube.com/*` and `https://m.youtube.com/*` DOM; relies on browser isolated-world boundary |
| Build & distribution supply chain | Compromised dependency, CI action, or contributor commit | Malicious npm/cargo packages, mutable GitHub Actions tags, accidental secret or personal data commit | Zero runtime/dev npm dependencies (`package-lock.json` committed); WASM binary removed in favor of auditable JS; GitHub Actions pinned by full commit SHA; `permissions: contents: read`; pre-commit & CI `repo-scrub` + `npm audit` | Maintainer workstation compromise; unsigned browser unpacked loads |

## Permission Justification Table

| Permission / Capability | Why Needed | Alternative Considered |
| ----------------------- | ---------- | ---------------------- |
| `"storage"` | Persist user filter toggles and custom keyword/channel lists locally via `chrome.storage.local` (avoids `sync` 8 KB/item cap). | `localStorage` on `youtube.com` (rejected: readable/writable by page scripts and lost on site data clear). |
| `content_scripts.matches`: `https://www.youtube.com/*`, `https://m.youtube.com/*` | Inject DOM filtering script (`all_frames: false`, `run_at: "document_start"`) strictly on HTTPS YouTube origins. | `"activeTab"` + `"scripting"` (rejected: requires manual click per page load and cannot filter before first paint at `document_start`). |
| `"tabs"` (NOT requested) | **Not used.** Popup uses `chrome.tabs.query({ active: true, currentWindow: true })` solely to obtain `tab.id` for `sendMessage` without reading `tab.url` or `tab.title`. | Request `"tabs"` (rejected: unnecessary over-privilege). |
| `"host_permissions"` (NOT requested) | **Not used.** Extension makes zero background/popup network requests to YouTube or any other origin. | Add `host_permissions` (rejected: violates least privilege). |
| `'wasm-unsafe-eval'` / `web_accessible_resources` (NOT requested) | **Not used.** Compiled JS matcher benchmarked ~12x faster end-to-end than Rust/WASM, eliminating WASM CSP relaxation and resource exposure. | Keep WASM core (rejected: slower end-to-end, async init race, larger attack surface). |
