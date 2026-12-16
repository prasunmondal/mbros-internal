---
status: VERIFIED
last_verified: 2026-10-30
sources:
  - app/customer-profit/index.html
  - pay/index.html
  - assets/js/common.js
  - assets/js/config.js
---
# Known issues

- `app/customer-profit/`: if the first matching delivery has no `cumilativeCalculations` row
  on the same timestamp and "All customers" is selected, `profitEntry.prev_due_balance` throws.
- The internal app (`app/`) has only a client-side password gate (`assets/js/common.js`) plus
  `noindex`. The hash is public and the engine URL in `assets/js/config.js` answers without a
  password, so anyone who reads the source can still fetch balances and profits. Real protection
  needs a check in the GridBase engine. Share links (`share/`) check their PIN in the share script,
  but the same open engine still serves their data to anyone who asks it directly (owner chose to
  lock the rest of the engine later, 2026-12-01).
- `callShareApi` retries like a read: a retry after a timed-out wrong PIN can count it twice.

## Open questions
- [?] Where is the site hosted (GitHub Pages project path, custom domain)? Paths are relative,
  so both work.
