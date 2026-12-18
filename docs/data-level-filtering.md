# Phase-2 Design Note: Data-Level Filtering (`ytInitialData` / `/youtubei/v1`)

> **Status:** Design note only (not implemented in v1.2.x). The synchronous DOM engine (`engine.js`) remains the primary and fallback defense.

## Motivation

DOM-level filtering hides unwanted cards *after* YouTube constructs their Polymer/Lit view models in memory. Pruning unwanted entries directly from YouTube's initial hydration payload (`window.ytInitialData`) and InnerTube pagination responses (`/youtubei/v1/browse`, `/youtubei/v1/search`, `/youtubei/v1/next`) before Polymer renders them could eliminate wasted layout work and prevent unwanted items from entering the render tree at all.

## Proposed Architecture

1. **MAIN-world response interceptor (`world: "MAIN"`, `run_at: "document_start"`):**
   - Wrap `window.fetch` (and/or `Response.prototype.json`) strictly for same-origin `/youtubei/v1/(browse|search|next)` endpoints, plus a property descriptor trap on `window.ytInitialData`.
   - Walk known renderer containers (`richItemRenderer`, `videoRenderer`, `lockupViewModel`, `reelShelfRenderer`, `gridShelfViewModel`) and prune items matching the active filter config before returning the JSON object to YouTube's client code.
2. **Untrusted-boundary isolation (CRITICAL):**
   - The MAIN world is controlled by YouTube page scripts and MUST be treated as **untrusted**.
   - Never expose extension APIs or `chrome.storage` to the MAIN world.
   - Pass a frozen, sanitized read-only snapshot of filter rules from the isolated content script via `CustomEvent` or `MessageChannel` (never `window.postMessage(..., "*")`; validate `event.source` and `event.origin === "https://www.youtube.com"`).
   - Never let MAIN-world data mutate extension storage without passing through `sanitizeConfig()` and explicit user action.

## Key Risks & Why the DOM Engine Remains the Fallback

- **Schema churn:** YouTube frequently changes InnerTube JSON structures (`richGridRenderer`, `lockupViewModel`, `continuationItems`, `onResponseReceivedActions`). A missing field path must fail safely without breaking pagination or infinite scroll.
- **State desync on settings/focus toggles:** Once an item is pruned from `ytInitialData`, turning off a filter or clicking "Show anyway" cannot un-prune it without a page reload unless pruned items are cached (increasing memory usage).
- **Fallback invariant:** Because YouTube can introduce new endpoints, inline `<script>` payloads, or Service Worker caching paths, the synchronous pre-paint DOM engine (`engine.js`) MUST remain active as the authoritative fallback so zero unwanted cards ever leak onto the screen.
