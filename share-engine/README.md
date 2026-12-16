# Share links script

Serves `share/#<token>`: checks the token and PIN, then returns only that link's statement rows (ADR-005).
Links live in the `urls` tab of the staging spreadsheet. That spreadsheet's ID is public in the site code and
GridBase reads any tab, so the tab holds only hashes of tokens and PINs, never the values.

## One-time setup

1. Open the staging spreadsheet → Extensions → Apps Script. **If it already has a script project, stop:** `clasp
   push` would replace its files. In the editor: Project Settings → copy the **Script ID** into
   `share-engine/.clasp.json` (`scriptId`).
2. From `share-engine/`: `clasp push`. Then, in the editor: Deploy → New deployment → Web app,
   Execute as **Me**, Who has access **Anyone**. Approve the access request.
3. Copy the web app URL (`…/exec`) into `SHARE_API_URL` in `assets/js/config.js`.
4. Project Settings → Script properties: add `SITE_URL` = where the site is hosted (e.g.
   `https://example.github.io/mbros-internal/`).
5. Reload the spreadsheet: a **Share links** menu appears.

After a code change: `clasp push`, then Deploy → Manage deployments → edit → New version
(keeps the same URL).

## Adding a link

1. Add a row to `urls` and fill `label`, `active`, `expiresOn` and `view`.
2. Select the row → **Share links → New link for selected row**, type the PIN. The link is shown **once**:
   copy it then. Only its hash is stored, so a lost link can't be shown again; make a new one (the old
   one stops working).
3. **Share links → Change PIN for selected row** sets a new PIN on the same link.

| Column | Meaning |
|---|---|
| `tokenHash` | Written by the menu. SHA-256 of the link's token. Never edit it. |
| `label` | Shown at the top of the page, e.g. the person's name. |
| `pinHash` | Written by the menu. SHA-256 of `<tokenHash>:<pin>`. |
| `active` | TRUE turns the link on, FALSE off. |
| `expiresOn` | Optional. The link stops working after this date. |
| `failedAttempts` | Wrong PINs in a row. At 5 the link locks; set it back to 0 to unlock. |
| `view` | JSON: what the link shows (below). Readable by anyone who reads the tab through GridBase. |

`view` examples:

```json
{"type":"customer","names":["Ramesh"],"minFromDate":"2025-04-01","isNameEditable":false,"isStartDateEditable":true,"isEndDateEditable":true}
```

```json
{"type":"business","names":["Hatchery Ltd"],"side":"company","includeStaged":false,"isStartDateEditable":true,"isEndDateEditable":true,"visibleColumns":["date","description","kg","rate","paid","received","balance","notes"]}
```

| Field | Meaning |
|---|---|
| `type` | `customer` (deliveries) or `business` (loads). |
| `names` | Customers or parties the link may show, exactly as in the sheet. |
| `side` | Business only: `company` (default, the party's view) or `mbros`. |
| `includeStaged` | Business only: also show staged rows from `temp.load`. Default false. |
| `minFromDate` | `YYYY-MM-DD`. Nothing earlier is shown. Blank: the whole history. |
| `isNameEditable` | The viewer may pick which of `names` to show. Default false (all of them). |
| `isStartDateEditable`, `isEndDateEditable` | The viewer may change From / To. Default false: From = `minFromDate`, To = today. |
| `visibleColumns` | Columns to show. Blank: the default set in `Code.js` (`COLUMNS_WHEN_UNLISTED`). Columns with nothing in them are hidden anyway. |

Columns: customer `date`, `name`, `pc`, `kg`, `rate`, `delivered`, `paidCash`, `paidOnline`, `discount`,
`adjustment`, `counterBalance`, `balance`, `notes`. Business `date`, `name`, `description`, `route`, `pc`,
`kg`, `rate`, `paid`, `received`, `method`, `balance`, `notes`.

## What the viewer can and cannot see

- Rate and notes are sent only when their column is visible. A business link never receives other
  parties' amounts or notes from the same row, nor `internalNote` unless `side` is `mbros`.
- The person's whole history is sent, because balances are running totals; the page hides rows before
  `minFromDate`, but they can be read with browser developer tools.
