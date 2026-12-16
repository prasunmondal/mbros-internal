---
paths:
  - "assets/js/config.js"
---
# Data access (`assets/js/config.js`): invariants

- `assets/js/config.js` is the only GridBase client. Every page that reads data depends on it, so a change
  here affects all of them.
- Keep the POST body a JSON string with no Content-Type header (no CORS preflight, ADR-002).
- `fetchWithRetry` retries because failed Apps Script calls return an HTML page without CORS
  headers, which the browser reports as a CORS error. Reads (SELECT) are retried; a batch with a
  write is sent once (GridBase ADR-004), and clears the cached reads of the worksheets it wrote. `callShareApi` (share script,
  ADR-005) is retried too; its only write is a wrong-PIN count (`known-issues.md`).
- `callSheetsApi` throws on `success: false`; callers rely on getting `results` back.
- Request and response shapes are the GridBase wire contract: see the GridBase repo,
  .claude/context/domains/wire-contract.md (there). Do not invent fields here.
- `checkColumns` only reads results; it must never throw into `callSheetsApi` or change rows.
- More: `context/domains/data-access.md`.
