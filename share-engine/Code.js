// Share links (ADR-005): one person's statement behind a link token + PIN. This script is bound to the staging
// spreadsheet and deployed as a web app (execute as me, access anyone). The PIN is checked here, never in the
// browser, and only rows the link may show leave this script. Setup: share-engine/README.md.
// The staging spreadsheet's ID is public and GridBase reads any tab, so the links tab holds only hashes:
// tokenHash = SHA-256 of the token, pinHash = SHA-256 of "<tokenHash>:<pin>". A reader can't rebuild a link from them.

const LINKS_SHEET = 'urls';
const LINK_COLUMNS = ['tokenHash', 'label', 'pinHash', 'active', 'expiresOn', 'failedAttempts', 'view'];
const MAX_FAILED_ATTEMPTS = 5;   // then the link stays locked until failedAttempts is cleared in the sheet
const LOCK_TIMEOUT_MS = 30000;
const TIME_ZONE = 'Asia/Kolkata';
const TOKEN_LENGTH = 22;
const TOKEN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const MAIN_SHEET_ID = '11TA2pPlxqajVwkPEigNMPNfsV-12CExxmySk1OMw_v8';
const STAGING_SHEET_ID = '1X6HriHjIE0XfAblDlE7Uf5a8JTHu00kW2SWvTFKL78w';
const ARCHIVE_SHEET_ID = '1-uKyCderO-4Zq-YRb8HEzPgbSZPJ_vdzWs2P3BqE2kw';   // 2023–2025 deliveries
const CURRENT_START = '2026-01-01';   // first day in db2.deliveries; earlier days live in the archive

// Statement columns shown when a link's view lists none in visibleColumns.
const COLUMNS_WHEN_UNLISTED = {
    customer: ['date', 'name', 'pc', 'kg', 'rate', 'delivered', 'paidCash', 'paidOnline', 'discount', 'adjustment', 'balance'],
    company: ['date', 'name', 'description', 'pc', 'kg', 'rate', 'paid', 'received', 'balance', 'notes'],
    mbros: ['date', 'name', 'description', 'route', 'pc', 'kg', 'rate', 'received', 'paid', 'method', 'balance', 'notes']
};

// Deliveries columns the customer statement maths needs; columns only some statement columns show are added per link.
const CUSTOMER_FIELDS = ['timestamp', 'name', 'prevAmount', 'deliverAmount', 'paidCash', 'paidOnline', 'discount',
    'autoAdjust', 'adjustments', 'khataBalance', 'totalBalance', 'deliveredPc', 'deliveredKg'];
const CUSTOMER_FIELDS_BY_COLUMN = {
    rate: ['rate'],
    notes: ['discountNote', 'autoAdjustNote', 'adjustmentNote', 'notes']
};

function doPost(e) {
    let reply;
    try {
        const { token, pin } = JSON.parse(e.postData.contents);
        reply = openLink(String(token || '').trim(), String(pin || '').trim());
    } catch (error) {
        console.error(error);
        reply = refused('server');
    }
    return ContentService.createTextOutput(JSON.stringify(reply)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
    return ContentService.createTextOutput('Share links running');
}

function refused(error, details) {
    return { success: false, error, ...details };
}

// The link's view and statement data, or why not. Reading and updating failedAttempts happen under the script lock,
// so two wrong PINs at once both count.
function openLink(token, pin) {
    if (!token) return refused('not_found');
    const lock = LockService.getScriptLock();
    lock.waitLock(LOCK_TIMEOUT_MS);
    let link;
    try {
        link = findLink(token);
        if (!link) return refused('not_found');
        const refusal = checkLink(link, pin);
        if (refusal) return refusal;
    } finally {
        SpreadsheetApp.flush();
        lock.releaseLock();
    }
    return { success: true, view: link.view, ...readStatement(link.view) };
}

function linksSheet() {
    const sheet = SpreadsheetApp.openById(STAGING_SHEET_ID).getSheetByName(LINKS_SHEET);
    if (!sheet) throw new Error(`Worksheet not found: ${LINKS_SHEET}`);
    return sheet;
}

function sha256Hex(text) {
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
        .map(byte => ((byte & 255) + 256).toString(16).slice(1)).join('');
}

const pinHashOf = (tokenHash, pin) => sha256Hex(`${tokenHash}:${pin}`);

// The links tab's header positions; throws when a column is missing.
function linkColumns(headers) {
    const missing = LINK_COLUMNS.filter(name => !headers.includes(name));
    if (missing.length) throw new Error(`${LINKS_SHEET} has no column: ${missing.join(', ')}`);
    return name => headers.indexOf(name);
}

// The link row whose tokenHash matches the token, as { rowNumber, column, cells }, or null.
function findLink(token) {
    const sheet = linksSheet();
    const [headers, ...rows] = sheet.getDataRange().getValues();
    const column = linkColumns(headers);
    const tokenHash = sha256Hex(token);
    const index = rows.findIndex(row => String(row[column('tokenHash')]).trim() === tokenHash);
    if (index < 0) return null;
    const cells = {};
    LINK_COLUMNS.forEach(name => { cells[name] = rows[index][column(name)]; });
    return { sheet, rowNumber: index + 2, column, cells };
}

// A refusal, or null when the link opens. Sets link.view. A wrong PIN counts towards the lock; a right one clears it.
function checkLink(link, pin) {
    const { cells } = link;
    if (!isOn(cells.active)) return refused('not_found');
    if (cells.expiresOn !== '' && todayIST() > dayOf(cells.expiresOn)) return refused('expired');
    const failed = Number(cells.failedAttempts) || 0;
    if (failed >= MAX_FAILED_ATTEMPTS) return refused('locked');
    const view = parseView(cells.view, cells.label);
    const expectedPinHash = String(cells.pinHash).trim();
    if (!view || !expectedPinHash) return refused('not_ready');

    if (pinHashOf(String(cells.tokenHash).trim(), pin) !== expectedPinHash) {
        setFailedAttempts(link, failed + 1);
        const attemptsLeft = MAX_FAILED_ATTEMPTS - failed - 1;
        return attemptsLeft ? refused('wrong_pin', { attemptsLeft }) : refused('locked');
    }
    if (failed) setFailedAttempts(link, 0);
    link.view = view;
    return null;
}

function setFailedAttempts(link, count) {
    link.sheet.getRange(link.rowNumber, link.column('failedAttempts') + 1).setValue(count);
}

const isOn = value => value === true || /^(true|yes|1)$/i.test(String(value).trim());

function todayIST() {
    return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
}

function dayOf(value) {
    return value instanceof Date ? Utilities.formatDate(value, TIME_ZONE, 'yyyy-MM-dd') : String(value).trim();
}

// The view JSON cell with defaults filled in: what the page may show and what the viewer may change. Null when invalid.
function parseView(json, label) {
    let view;
    try {
        view = JSON.parse(json);
    } catch (error) {
        return null;
    }
    const names = Array.isArray(view.names) ? view.names.map(String).filter(Boolean) : [];
    if (!['customer', 'business'].includes(view.type) || !names.length) return null;
    const side = view.type === 'business' && view.side === 'mbros' ? 'mbros' : 'company';
    const columnSet = view.type === 'customer' ? 'customer' : side;
    return {
        label: String(label || ''),
        type: view.type,
        names,
        side,
        includeStaged: view.type === 'business' && view.includeStaged === true,
        minFromDate: /^\d{4}-\d{2}-\d{2}$/.test(view.minFromDate) ? view.minFromDate : '',
        isNameEditable: view.isNameEditable === true,
        isStartDateEditable: view.isStartDateEditable === true,
        isEndDateEditable: view.isEndDateEditable === true,
        visibleColumns: Array.isArray(view.visibleColumns) ? view.visibleColumns.map(String) : COLUMNS_WHEN_UNLISTED[columnSet]
    };
}

// Full history for the link's names (opening balances need rows before minFromDate; the page hides them).
function readStatement(view) {
    const wanted = new Set(view.names);
    const visible = column => view.visibleColumns.includes(column);

    if (view.type === 'customer') {
        const fields = [...CUSTOMER_FIELDS, ...Object.keys(CUSTOMER_FIELDS_BY_COLUMN).filter(visible)
            .flatMap(column => CUSTOMER_FIELDS_BY_COLUMN[column])];
        // Rows from 2026 carry the balance brought in from the archive, so the archive is needed only before that.
        const sources = [[MAIN_SHEET_ID, 'db2.deliveries']];
        if (!view.minFromDate || view.minFromDate < CURRENT_START) sources.unshift([ARCHIVE_SHEET_ID, 'deliveries.2023']);
        const rows = sources.flatMap(([id, worksheet]) => readRows(id, worksheet))
            .filter(row => wanted.has(row.name))
            .map(row => pick(row, fields));
        return { rows };
    }

    const loads = readRows(MAIN_SHEET_ID, 'db2.loads');
    const staged = view.includeStaged ? readRows(STAGING_SHEET_ID, 'temp.load') : [];
    const entriesByParty = StatementCore.loadEntriesByParty(loads, staged, []);
    // Each entry already holds only this party's side of its row; the rest of the row never leaves.
    const entries = view.names.flatMap(name => (entriesByParty.get(name) || []).map(entry => {
        const shared = pick(entry, ['day', 'index', 'party', 'amount', 'staged', 'type', 'pc', 'kg']);
        ['rate', 'route', 'method'].filter(visible).forEach(field => { shared[field] = entry[field]; });
        if (visible('notes')) shared.note = view.side === 'mbros' ? entry.internalNote : entry.partyNote;
        return shared;
    }));
    return { entries };
}

// A worksheet's rows as objects keyed by header, in the same JSON form the GridBase engine sends (dates as ISO strings).
function readRows(spreadsheetId, worksheet) {
    const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(worksheet);
    if (!sheet) throw new Error(`Worksheet not found: ${worksheet}`);
    const [headers, ...rows] = sheet.getDataRange().getValues();
    const objects = rows.map(row => {
        const object = {};
        headers.forEach((header, i) => { if (header !== '') object[header] = row[i]; });
        return object;
    });
    return JSON.parse(JSON.stringify(objects));
}

function pick(object, fields) {
    const picked = {};
    fields.forEach(field => { if (field in object) picked[field] = object[field]; });
    return picked;
}

// ---- Spreadsheet menu, for setting up links by hand ----

function onOpen() {
    SpreadsheetApp.getUi().createMenu('Share links')
        .addItem('New link for selected row', 'createLinkForSelectedRow')
        .addItem('Change PIN for selected row', 'changePinForSelectedRow')
        .addToUi();
}

// The selected row of the links tab as { sheet, row, column, tokenHash }, or null after telling the user why.
function selectedLinkRow() {
    const ui = SpreadsheetApp.getUi();
    const sheet = SpreadsheetApp.getActiveSheet();
    const row = SpreadsheetApp.getActiveRange().getRow();
    if (sheet.getName() !== LINKS_SHEET || row < 2) {
        ui.alert(`Select a row in the ${LINKS_SHEET} tab first.`);
        return null;
    }
    const column = linkColumns(sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]);
    const tokenHash = String(sheet.getRange(row, column('tokenHash') + 1).getValue()).trim();
    return { sheet, row, column, tokenHash };
}

// The PIN typed into a prompt (4 to 8 digits), or null when cancelled or invalid.
function promptPin(title) {
    const ui = SpreadsheetApp.getUi();
    const reply = ui.prompt(title, 'PIN, 4 to 8 digits:', ui.ButtonSet.OK_CANCEL);
    if (reply.getSelectedButton() !== ui.Button.OK) return null;
    const pin = reply.getResponseText().trim();
    if (/^\d{4,8}$/.test(pin)) return pin;
    ui.alert('The PIN must be 4 to 8 digits.');
    return null;
}

// Gives the selected row a new random token and PIN and shows the link once: only hashes are stored, so the link
// can't be shown again later. SITE_URL (Project Settings → Script properties) is where the site is hosted.
function createLinkForSelectedRow() {
    const ui = SpreadsheetApp.getUi();
    const siteUrl = PropertiesService.getScriptProperties().getProperty('SITE_URL');
    if (!siteUrl) {
        ui.alert('Set the SITE_URL script property first (Extensions → Apps Script → Project Settings → Script properties).');
        return;
    }
    const selected = selectedLinkRow();
    if (!selected) return;
    const { sheet, row, column, tokenHash } = selected;
    if (tokenHash && ui.alert('This row already has a link. Replace it? The old link stops working.',
        ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    const pin = promptPin('New link');
    if (!pin) return;

    const token = newToken();
    const newTokenHash = sha256Hex(token);
    sheet.getRange(row, column('tokenHash') + 1).setValue(newTokenHash);
    sheet.getRange(row, column('pinHash') + 1).setValue(pinHashOf(newTokenHash, pin));
    sheet.getRange(row, column('failedAttempts') + 1).setValue(0);

    const link = `${siteUrl.replace(/\/?$/, '/')}share/#${token}`;
    const escaped = link.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
    ui.showModalDialog(HtmlService.createHtmlOutput(
        `<p style="font:13px sans-serif">Copy this link now. It is not stored and can't be shown again.</p>`
        + `<input value="${escaped}" style="width:100%;font:14px monospace;padding:6px" readonly onclick="this.select()">`
    ).setWidth(560).setHeight(110), 'Share link');
}

// Sets a new PIN on the selected row's link (same link) and clears its wrong-PIN count.
function changePinForSelectedRow() {
    const selected = selectedLinkRow();
    if (!selected) return;
    const { sheet, row, column, tokenHash } = selected;
    if (!tokenHash) {
        SpreadsheetApp.getUi().alert('This row has no link yet. Use "New link for selected row".');
        return;
    }
    const pin = promptPin('Change PIN');
    if (!pin) return;
    sheet.getRange(row, column('pinHash') + 1).setValue(pinHashOf(tokenHash, pin));
    sheet.getRange(row, column('failedAttempts') + 1).setValue(0);
}

// 22 characters from a SHA-256 of two random UUIDs: about 130 bits, not guessable.
function newToken() {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
    return bytes.slice(0, TOKEN_LENGTH).map(byte => TOKEN_ALPHABET[(byte & 255) % TOKEN_ALPHABET.length]).join('');
}
