# ADR-005: Share links served by a separate share script

## Status
Accepted. Adds an exception to ADR-001 (share links do not go through GridBase) and to ADR-003
(`share-engine/statement-core.js` is shared browser code outside `assets/`).

## Date
2026-12-01

## Context
The owner wants person-specific links to a statement (customer or business party), opened with a
numeric PIN, configured per link in a sheet tab: what is shown, the earliest date, which view
settings (names, start, end date) the viewer may change, visible columns, on/off, expiry and a
lockout after wrong PINs (owner, 2026-12-01). The GridBase engine answers any SELECT without a password,
so a PIN checked in the browser or a config tab it can read would protect nothing. The owner chose
to check the PIN on a server and not to change GridBase.

## Decision
- `share-engine/`: an Apps Script web app bound to the staging spreadsheet; links are rows of its tab
  `urls` (owner, 2026-12-01). That spreadsheet's ID is public and GridBase reads any tab, so the row
  stores only SHA-256 hashes: of the token, and of "<tokenHash>:<pin>". It finds the row by the token's
  hash, checks on/off, expiry,
  lockout and PIN under the script lock, and returns only that link's rows: deliveries rows of the
  link's customers, or the link's parties' loads entries reduced to their own side of each row.
  Columns a link does not show and the maths does not need are dropped there.
- `share/#<token>` (public page) sends token + PIN via `callShareApi` in `assets/js/config.js` and
  lays the statement out. Dates, names and columns are applied in the page.
- The statement rules the browser and the script both need (`flows`, notes per role, customer
  balance change, opening, settlement sentence) live once, in `share-engine/statement-core.js`:
  clasp pushes only from `share-engine/`, and the browser pages load it from there.
- Tokens are 22 random characters made by a spreadsheet menu, which stores their hash and shows the link
  once; a lost link is replaced, not recovered.

## Alternatives
- PIN check in the browser: anyone reading the page source gets every link's data.
- A shared-view operation in GridBase: generic, but the owner declined GridBase changes.
- Copy the statement rules into the script: two copies of a business rule drift.

## Consequences
- A second deployment to keep up: a change to `share-engine/` needs `clasp push` + a new version.
- The link's whole history for its names reaches the browser (balances are running totals); rows
  before `minFromDate` are hidden on screen only.
- GridBase stays open: business data can still be read straight from the engine (`known-issues.md`).
