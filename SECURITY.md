# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 1.2.x   | Yes       |
| < 1.2.0 | No        |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately through **GitHub Security Advisories** ("Report a vulnerability" in the repository's **Security** tab). Include:
- Affected file(s) and browser/extension version
- Steps to reproduce or minimal proof of concept
- Expected vs. actual security impact

## Response Timeline

- **Acknowledgment:** within 72 hours
- **Triage & severity assessment:** within 7 days
- **Fix & coordinated disclosure:** target 14–30 days depending on severity

## Security Design Guarantees

- **Least privilege:** Manifest V3 with `permissions: ["storage"]` only; no `tabs`, `host_permissions`, `webRequest`, `cookies`, `history`, `scripting`, `externally_connectable`, or `web_accessible_resources`.
- **Strict CSP:** `script-src 'self'; object-src 'self'` (no `unsafe-eval`, no `wasm-unsafe-eval`, no remote scripts).
- **Zero network I/O:** No `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, telemetry, or remote config.
- **XSS-safe rendering:** All untrusted page/storage/user strings are rendered exclusively via `textContent` and `createElement`.
- **Config hardening:** All configuration inputs pass through `sanitizeConfig()` (`config.js`) with strict schema checks, size caps, NFKC normalization, zero-width/bidi stripping, and prototype-pollution immunity.
