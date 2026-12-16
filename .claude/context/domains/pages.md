---
status: VERIFIED
last_verified: 2026-11-01
sources:
  - manifest.webmanifest
  - sw.js
  - index.html
  - pay/index.html
  - share/index.html
  - share/share.js
  - app/index.html
  - app/deliveries/index.html
  - app/profits/index.html
  - app/profits/monthly.js
  - app/daily/index.html
  - app/customer-profit/index.html
  - app/statements/index.html
  - assets/js/statement-pdf.js
  - app/customer-performance/index.html
  - app/meters/index.html
  - app/calculator/index.html
  - app/checks/index.html
  - app/checks/checks.js
  - app/ideas/ideas.js
  - assets/css/site.css
  - assets/js/common.js
  - assets/js/config.js
---
# Pages

## Inventory
| Page | Purpose | Data |
|---|---|---|
| `index.html` | public home: who we are, contact, link to payment | none |
| `pay/` | customer UPI payment (QR + UPI link), Bengali + English | none |
| `share/` (`share/share.js`) | public share link `share/#<token>` (ADR-005): asks for the PIN (Bengali + English), then one customer or business statement as the link's `view` allows: From/To and which of its names are shown are fixed unless the view makes them editable, From never before `minFromDate` (default From = `minFromDate`, To = today); columns are the view's `visibleColumns` minus empty ones, Date and Balance always, Name only for several names. Summary, who pays whom (business), print + Share PDF with letterhead. Errors per refusal (wrong PIN with tries left, locked, expired, not found) | share script (`callShareApi`) |
| `app/` | internal overview, cards built from `Mb.TOOLS` | none |
| `app/deliveries/` | delivered KG per customer by date group, 2023 + current. An Occasion dropdown (`cal.occasions`) replaces the groups with one per year, newest first, from `daysPrepend` days before to `daysAppend` days after that year's date (windows not started yet are left out), highlights each actual date, sets the title and fetches. "Share link" puts the title, date groups and highlighted dates in the query string (`title`, one `g` per group, `h`); opening the link rebuilds them and fetches the report (data itself is never in the link); a QR icon shows the same link as a QR code (version-pinned qrcode-generator from jsDelivr). "Share PDF" redraws the on-screen report tables like its print (portrait, one group per page, highlighted dates) | `deliveries.2023`, `db2.deliveries` |
| `app/profits/` | Dashboards page (named "Business Dashboard" until 2026-11-04) on a sliding switch (`?view=monthly`). Overview tab: KPIs and trend charts. Revenue tab (named "Monthly report" until 2026-11-04; link still `view=monthly`; `app/profits/monthly.js`, `?month=YYYY-MM`, latest month by default) has its own Sales / Balances switch (`sub=balances`), sharing one month and From/To range. From/To dates start at the month's 1st and last day and can be moved (`from`, `to` in the link) to close the month on the 1st or 2nd of the next one after a busy month end, letting collections reduce the dues first (owner, 2026-11-03); comparisons use the same dates one month and one year back. A Period picker chooses Week (the default, owner 2026-11-04; the week holding today, else the latest) or Month (`?month=` in the link). Weeks (`?week=<first day>`): a week runs from the day after one `revenue` worksheet entry up to the next entry, so it is not always 7 days; days with figures after the last entry form an open week (owner, 2026-11-04). Previous/Next/Latest then step by week; comparisons use the week before (or as many days just before From when the dates are moved) and the same dates a year back [inferred: comparison chosen 2026-11-04]. Week mode loads `revenue` even on the Sales view. The From/To calendars are flatpickr (pinned 4.6.13 on jsDelivr, styled in `profits.css` for both themes): in Month mode every date can be picked; in Week mode only days with `cumilativeCalculations` rows, plus the dates already set (owner, 2026-11-04); without the CDN they fall back to plain date inputs, limited in Week mode to the first and last day with figures. In Week mode (Sales and Balances, not Month mode) the calendars also mark (and allow) days with a `revenue` entry (owner, 2026-11-04). KPI tiles (profit, actual money received = profit − rise in dues, sales, paid, expenses, KG loaded, profit/KG, trips, due at close), each with % change vs the previous month and the same month last year; daily profit bars + KG line with last year's daily profit dashed; expense breakdown vs last month; one row per day linking to `app/daily/`. A row's expenses are `total_expenses`, else car + labour + extra [inferred: fallback chosen when the tab was built]. Balances: a card with the monthly average of actual money received after salaries, closed by default, with Month or the average row opening the months, newest first (rule in `product.md`; it ignores the From/To range), and a Revenue table from the `revenue` worksheet (columns in `domains/data-access.md`, rule in `product.md` Networth): Cash, Bank, Direct Debt, Online, Balance, Market Due, Networth at a start and end snapshot, difference for the last three; start = last entry before From, end = last entry on or before To [inferred: snapshot choice made when built]. Then customers with entries in the range by balance change, biggest increase first; decreases show only when the "Show decreased balances" switch is on. Opening/closing per customer follow the Customer Statement rule in `product.md`; "other" is the change the rows' sales, collections and discounts don't explain. Its `revenue` and deliveries load the first time Balances opens, the archive only for dates before 2026. Print / Share link / Share as PDF buttons (`app/profits/share.js`) work on the view on screen and stay disabled until it has loaded; Share PDF captures each block with html2canvas 1.4.1 in the light theme onto A4 with jsPDF 2.5.1 (both pinned on jsDelivr, loaded on first use), long tables split between rows; it opens the share sheet wherever the browser can share files, else downloads. Sales shares the Overview's fetch (`app/profits/profits.js` hands rows to `MonthlyReport.setRows`); the chart draws only while its tab is visible | `cumilativeCalculations`; Balances: `revenue`, `db2.deliveries`, `deliveries.2023` (dates before 2026) |
| `app/daily/` | day summary report for a chosen date (`?date=YYYY-MM-DD`). The Date box is text in yyyy-MM-dd (Enter or leaving the box opens it); a pasted date opens at once and may also be yyyy/M/d, d-M-yyyy or d/M/yyyy (day first [inferred: Indian order, not owner-confirmed]) or an ISO timestamp; the calendar icon is a native date picker laid over it: loading, sales and dues, expenses and profit, trip and staff, notes, customer deliveries. The customers table's "All non-zero balances" switch (off by default) adds every customer with no entry that day whose balance (last `totalBalance` on or before the day, `khataBalance` on archive rows without one) isn't zero, as muted rows, so the Balance total is everyone's dues; turning it on loads the archive for any day, since pre-2026 customers still carry balances | `cumilativeCalculations`, `db2.deliveries`, `deliveries.2023` (days before 2026) |
| `app/statements/` | Nav title **Statement**. Three tabs on a sliding switch: Due per party (default), Statement, Customer Statement. Customer Statement tab: statement for one or more customers over a date range, combined running balance, per-customer summary, print + PDF share; its own controls and dates, data loaded the first time the tab opens (`CustomerStatement` module, ids prefixed `cust` where they would clash); sources `db2.deliveries`, `deliveries.2023` (only for ranges before 2026). MBros tabs: MBros's ledger with one or more parties (suppliers, staff, accounts) over a date range: who pays whom per party at the end date, drawn as payer → amount → payee (green when MBros pays, red when the party pays MBros) with the plain sentence under it; the Share PDF keeps the sentence, running balance (columns with no value in any entry row are hidden, in print and PDF too), per-party table, print + PDF share (portrait). A checkbox adds staged rows from `temp.load`, marked "staged". A "Statement for" switch picks Company (default, owner 2026-11-17) or MBros: the Company side swaps Received and Paid and flips the balance sign (positive = the party owes MBros); its table shows only Date, Description (the type), PC, KG, Rate, Paid, Received, Balance, Notes (Paid before Received in the By party table too) (owner, 2026-11-17), plus Name (the party) after Date when more than one party is picked, in print and PDF too; Notes: MBros side shows `internalNote`, Company side the party's own note by its place in the row (`viaNote` when it is the via, else `senderNote` / `receiverNote`; owner, 2026-11-17), either falling back to the old `description` · `notes` when empty; a balance where the party owes MBros shows red on both sides (positive on Company, negative on MBros; owner 2026-11-17); the who-pays-whom lines stay the same. A sliding switch picks the tab, "Due per party" first and default: every party with a non-zero balance on the "As on" date, biggest first, one equal-width amount column each for "Locked data" and "Staged data" (locked + staged, blank for a party with no staged rows), coloured green when MBros pays and red when the party pays MBros; total per direction and net for both, covering every party; title shown in print and PDF only, counts and colour legend under the table; print and Share PDF follow the active tab. Parties in `HIDDEN_PARTIES` (in the page) are left off entirely Parties (Statement tab) and customers (Customer Statement tab) are picked with one shared type-to-filter multi-select (`createPicker` in the page): picked names show as removable chips, Clear empties the selection. Both tabs have date range chips (`DATE_PRESETS` in the page, relative to today in IST; running ranges end today; FY is 1 April to 31 March) [inferred: FY start is the Indian norm, not confirmed by the owner] | `db2.loads`, `temp.load` |
| `app/customer-profit/` | Nav title **Customer Profile** (named Customer Profit until 2026-11-28; folder and links unchanged). Overview / Balance Tracker sliding switch (`#tracker` opens the tracker), one shared customer + From/To toolbar. Overview: profit and debt movement per customer and date range. Balance Tracker (`app/customer-profit/tracker.js`, `app/customer-profit/tracker.css`): daily closing balance chart, red where the balance rises and green where it falls (a flat day keeps the last move's colour; owner, 2026-11-28: a rising balance is money lost) (each line toggles: daily balance, 7/30-day averages, trend line, peak/low), daily billed vs received bars, and a navigator strip whose draggable window sets the range (its commit writes the shared From/To); range presets, mouse drag-to-zoom, CSV of the range; under the chart a Records table (`app/customer-profit/records.js`: Date, KG, Billed, Paid, Due per day, grouped Smart = latest 4 weeks by week, the 6 months before by month, older by year, or Custom = the same with the number of weeks and months chosen and any level switched off (the last one on takes everything older; none = days); a "Week ends on" weekday applies to both (Thursday = Friday–Thursday weeks); mode, counts and week end are remembered per browser (`localStorage` `mb-records`); groups expand to days, empty weeks/months are not shown, newest first, following the shared customer and range); stat cards and a balance bridge (definitions in `product.md`). Archive-only customers are listed in their own dropdown group (Overview shows nothing for them). Charts draw only while the tab is visible | `db2.deliveries`, `cumilativeCalculations`, `deliveries.2023` (tracker) |
| `app/customer-performance/` | per-customer orders/week and avg order KG over 1/2/3/6/12 months, KG chart by day/week/month/year (timeline or years overlaid, with change vs previous period and last year), all-customer comparison | `deliveries.2023`, `db2.deliveries` |
| `app/ideas/` | Ideas & Bugs (nav group Admin): the Android app's Ideas & Bugs screen on the site, same rules (MBros_v3 repo, activities/WorkTracker). Newest first by the id's number; filters by type, project, status, "needs your answer" and a search; header counts open (not Done/Discarded) and total. Click a card to edit it in place, "+ New" or N to add (Ctrl+Enter saves, Esc cancels). Delete (in the editor, after a confirm) sets status `DELETED`, which only this page knows: deleted entries are left out of the list and counts and shown by the "Deleted" filter, where picking a status and saving restores one (owner asked for Delete, 2026-12-16). The Android app does not know `DELETED` yet and shows such entries as Open (MBros_v3 WorkItemModel.statusEnum). Ids `<PREFIX>-0001` from one shared counter, given on first save from a fresh read. An edit sends only the fields the page edits, and an unchanged choice keeps its sheet text (e.g. `IDEA`). The AI's questions show with their options as pills; answers save to `aiAnswers` as `A<n>: ...`. Every entry is shown (the site has no user, so the app's `whoseToShow` setting does not apply); a new entry's reporter is typed and remembered per browser (`localStorage` `mb-reporter`) [inferred: chosen when built] | `dev` (staging; reads and writes) |
| `app/meters/` | meter reading difference and units to target | `apiData` (meter sheet) |
| `app/calculator/` | discount and commission calculator | none |
| `app/checks/` | Data Checks (nav group Admin): loads every worksheet the site reads, one at a time, and shows pass / warning / fail / skipped per check with the offending rows (`app/checks/checks.js`): each worksheet loads, columns (from `columnReports` in `assets/js/config.js`, so page notices are off here via `data-column-notices="off"`), freshness (warning after 3 days [inferred: threshold chosen when built]), deliveries values, khata arithmetic, previous-balance chain, unique order IDs, archive overlap and 2025 → 2026 carry-over, one daily-totals row per day, `sold_amount`/`deliveredPc` vs deliveries (warning only; PC leaves out rows delivered by others, see `product.md`), corrected dues vs the sum of customer balances (with each day's change in the difference and the day a gap closes, so the day a gap opens is plain). The removed `deliveries` worksheet is a known-issue warning. "Run again" reloads, which clears the data cache; "Copy report" copies a text summary. Spreadsheet IDs are repeated from the pages that own them | every worksheet in `domains/data-access.md` |

## Layout (ADR-003)
- `assets/css/site.css`: design tokens (`:root`), base, components, app shell, public site,
  print. A black theme overrides the tokens under `:root[data-theme="dark"]` (screen only, so print
  and PDFs stay light); `assets/js/common.js` sets it from `localStorage` (`mb-theme`) and the app footer
  has the toggle and fires `mb:themechange` on `document`. Public pages have no toggle. Charts
  (`app/profits/profits.js`, `app/customer-performance/`) read axis, grid and legend colours from the
  tokens and redraw on `mb:themechange`; series colours are the same in both themes, except the
  `app/customer-profit/` Balance Tracker, which has a palette per theme (`PALETTE` in `app/customer-profit/tracker.js`).
- `assets/js/common.js`: `Mb` namespace (`TOOLS`, `url`, `escapeHtml`, `toISTDate`, `todayIST`,
  `formatINR`, `formatNumber`, `formatRate`, `setStatus`, `notice`: dismissible page-wide message) and the app header/footer, inserted on
  DOMContentLoaded. It also runs the password gate: until the password (SHA-256 in `ACCESS_HASH`)
  is entered, the page is hidden and `Mb.ready` stays pending, and `callSheetsApi` awaits it.
  Unlock is remembered per browser in `localStorage` for `SESSION_MS` (30 minutes), then the page
  locks itself (an open page reloads to the gate); the footer "Lock" link clears it early. It resolves the site root from its own URL, so links work under any base path.
- Number display (owner, 2026-10-31): money, counts, units and kilometres show no decimals; KG
  always shows 3; rates show paise only when they have any (`Mb.formatRate`). Percentages and
  orders per week keep 1–2 decimals.
- `pay/` and `index.html` use `assets/css/site.css` only, without `assets/js/common.js`. `share/` loads
  `assets/js/common.js` with `data-public`: `Mb` helpers only, no password gate, app header or service worker.
- `app/statements/` and `share/` take the statement rules from `share-engine/statement-core.js` (ADR-005).
- Installable app (ADR-004): `manifest.webmanifest` and `sw.js` at the root; every app page `<head>`
  links the manifest and has the Apple/theme meta tags, and `assets/js/common.js` registers the worker. Site
  files are network first with an offline fallback; sheet data is never cached by the worker.
  The header shows an "Install app" button only while Chrome/Edge report the app installable
  (`beforeinstallprompt`); Safari and Firefox never show it.

## Shared patterns
- Data pages: load → `Mb.setStatus(…, "info")` → `callSheetsApi([...])` → transform `rows` →
  build DOM with `textContent` → clear status, or show an error status on failure.
- Share buttons: phones get the Web Share sheet, other browsers download the file
  (`app/customer-performance/` PNG; `app/statements/` and `app/deliveries/` PDF via version-pinned jsPDF +
  jspdf-autotable from jsDelivr). `StatementPdf.shareFile` does the share-or-download for any PDF blob;
  `app/deliveries/deliveries.js` (`buildReportPdf`) has its own layout, so a change to its print CSS needs the same change there.
- Statement PDFs: `assets/js/statement-pdf.js` (`StatementPdf.share`) redraws the page's own tables to look like
  its print: same `@page` size and orientation, print CSS sizes × 0.75. A print CSS change on those pages
  needs the same change there. It reads extra `<thead>` rows above the column row as column groups, and gives
  columns whose `th` has class `even` one shared width; `group-locked` / `group-staged` cells get the light group tints. A card can pass `footer` elements, drawn as muted lines under it with their green/red spans. Both pages print the letterhead (`.print-frame` + `.letterhead` in
  `assets/css/site.css`, repeated on every page) and pass it to the PDF; on `app/statements/` a checkbox
  switches it off for both on the Statement tab only (`.no-letterhead`); Due per party and Customer Statement always have it.
- Dates are shown in IST. `Mb.toISTDate` is the shared helper; `app/deliveries/deliveries.js` and
  `customer-profit` still use their own IST helpers (logic kept as it was).
- `app/deliveries/deliveries.js` and `app/profits/profits.js` were moved out of their HTML unchanged; their markup keeps
  the ids, classes and inline `onclick` names those scripts rely on.

## Adding a page
1. New folder `app/<id>/index.html` copying an existing small page's `<head>`; `data-page="<id>"`.
2. Add it to `Mb.TOOLS` in `assets/js/common.js` (nav + overview card).
3. Copy the manifest/meta tags into its `<head>` and add its files to `PRECACHE` in `sw.js`.
4. Add a row above, and to `domains/data-access.md` if it reads a new worksheet.

## Decisions
- ADR-003 folder-per-page site with a shared design system, no build step
- ADR-004 installable PWA
