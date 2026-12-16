// Share link page (share/#<token>, ADR-005): asks for the PIN, then shows the statement the link's view allows.
// The share script checks the PIN and sends only this link's rows; this page lays them out and applies the
// view's date limit, editable controls and visible columns.
(() => {
    const $ = id => document.getElementById(id);
    const num = value => Number(value) || 0;
    const token = location.hash.slice(1);
    // Timestamps arrive as YYYY-MM-DD, or as a full timestamp converted to the IST day.
    const dayOf = timestamp => (typeof timestamp === 'string' && timestamp.length === 10) ? timestamp : Mb.toISTDate(timestamp);
    const blankIfZero = (value, decimals = 0) => num(value) ? Mb.formatNumber(value, decimals) : '';
    const rateText = value => num(value) ? Mb.formatRate(value) : '';
    const byDay = (a, b) => a.day.localeCompare(b.day) || a.index - b.index;
    const ALWAYS_SHOWN = ['date', 'balance'];

    const MESSAGES = {
        not_found: 'This link is not valid or has been turned off. · এই লিংকটি সঠিক নয় বা বন্ধ করা হয়েছে।',
        expired: 'This link has expired. · এই লিংকের মেয়াদ শেষ হয়ে গেছে।',
        locked: 'Too many wrong PINs, so this link is locked. Please call Mondal Brothers on 9734075801. · অনেকবার ভুল পিন দেওয়ায় লিংকটি বন্ধ হয়ে গেছে। মন্ডল ব্রাদার্সকে 9734075801 নম্বরে ফোন করুন।',
        not_ready: 'This link is not set up yet. · এই লিংকটি এখনও তৈরি হয়নি।',
        server: 'Something went wrong. Please try again. · কিছু সমস্যা হয়েছে। আবার চেষ্টা করুন।',
        network: 'Could not connect. Check the internet and try again. · সংযোগ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।'
    };
    const wrongPinMessage = left =>
        `Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left. · ভুল পিন। আর ${left} বার চেষ্টা করা যাবে।`;

    let view;
    let rowsByName = new Map();   // customer -> rows, or party -> entries, in date order
    const selected = new Set();

    const sum = (key, decimals = 0) => totals => Mb.formatNumber(totals[key], decimals);

    const CUSTOMER_COLUMNS = [
        { key: 'date', label: 'Date', nowrap: true, cell: row => row.day },
        { key: 'name', label: 'Name', cell: row => row.name },
        { key: 'pc', label: 'PC', num: true, cell: row => blankIfZero(row.deliveredPc), total: sum('pc') },
        { key: 'kg', label: 'KG', num: true, cell: row => blankIfZero(row.deliveredKg, 3), total: sum('kg', 3) },
        { key: 'rate', label: 'Rate', num: true, cell: row => rateText(row.rate) },
        { key: 'delivered', label: 'Delivered', num: true, cell: row => blankIfZero(row.deliverAmount), total: sum('delivered') },
        { key: 'paidCash', label: 'Paid cash', num: true, cell: row => blankIfZero(row.cash), total: sum('cash') },
        { key: 'paidOnline', label: 'Paid online', num: true, cell: row => blankIfZero(row.paidOnline), total: sum('online') },
        { key: 'discount', label: 'Discount', num: true, cell: row => blankIfZero(row.discount), total: sum('discount') },
        { key: 'adjustment', label: 'Adjustment', num: true, cell: row => blankIfZero(row.adjustment), total: sum('adjustment') },
        { key: 'counterBalance', label: 'Counter Balance', num: true, cell: row => Mb.formatNumber(row.totalBalance, 0) },
        { key: 'balance', label: 'Balance', num: true, cell: row => Mb.formatINR(row.running, 0) },
        { key: 'notes', label: 'Notes', className: 'note', cell: row => StatementCore.customerNote(row, Mb.formatNumber) }
    ];

    // Entry amounts here are from the statement's side: + the party received, − it paid. The company side lists
    // Paid before Received, as on app/statements/.
    function businessColumns(companySide) {
        const received = { key: 'received', label: 'Received', num: true, cell: e => e.amount > 0 ? Mb.formatNumber(e.amount, 0) : '', total: sum('received') };
        const paid = { key: 'paid', label: 'Paid', num: true, cell: e => e.amount < 0 ? Mb.formatNumber(-e.amount, 0) : '', total: sum('paid') };
        return [
            { key: 'date', label: 'Date', nowrap: true, cell: e => e.day },
            { key: 'name', label: companySide ? 'Name' : 'Party', cell: e => e.party },
            { key: 'description', label: companySide ? 'Description' : 'Type', cell: e => e.staged ? `${e.type} · staged` : e.type },
            { key: 'route', label: 'Route', className: 'route', cell: e => e.route },
            { key: 'pc', label: 'PC', num: true, cell: e => blankIfZero(e.pc), total: sum('pc') },
            { key: 'kg', label: 'KG', num: true, cell: e => blankIfZero(e.kg, 3), total: sum('kg', 3) },
            { key: 'rate', label: 'Rate', num: true, cell: e => rateText(e.rate) },
            ...(companySide ? [paid, received] : [received, paid]),
            { key: 'method', label: 'Method', cell: e => e.method },
            { key: 'balance', label: 'Balance', num: true, cell: e => Mb.formatINR(e.running, 0) },
            { key: 'notes', label: 'Notes', className: 'note', cell: e => e.note }
        ];
    }

    // ---- PIN ----

    function showLinkError(message) {
        $('pinForm').hidden = true;
        $('linkError').hidden = false;
        $('linkErrorText').textContent = message;
    }

    async function submitPin(event) {
        event.preventDefault();
        const status = $('pinStatus');
        const button = $('pinForm').querySelector('button');
        button.disabled = true;
        Mb.setStatus(status, 'info', 'Checking… · যাচাই হচ্ছে…');
        let reply;
        try {
            reply = await callShareApi(token, $('pin').value.trim());
        } catch (error) {
            console.error('Share link request failed:', error);
            reply = { success: false, error: 'network' };
        }
        button.disabled = false;
        if (reply.success) {
            $('pin').value = '';
            showReport(reply);
        } else if (reply.error === 'wrong_pin') {
            Mb.setStatus(status, 'error', wrongPinMessage(reply.attemptsLeft));
            $('pin').select();
        } else if (reply.error === 'server' || reply.error === 'network') {
            Mb.setStatus(status, 'error', MESSAGES[reply.error]);
        } else {
            showLinkError(MESSAGES[reply.error] || MESSAGES.server);
        }
    }

    // ---- Report ----

    function showReport(reply) {
        view = reply.view;
        if (view.type === 'customer') {
            rowsByName = StatementCore.customerRowsByName(reply.rows, dayOf);
        } else {
            rowsByName = new Map();
            reply.entries.forEach(entry => {
                if (!rowsByName.has(entry.party)) rowsByName.set(entry.party, []);
                rowsByName.get(entry.party).push(entry);
            });
            rowsByName.forEach(entries => entries.sort(byDay));
        }
        view.names.filter(name => rowsByName.has(name)).forEach(name => selected.add(name));

        if (view.label) $('linkLabel').textContent = view.label;
        $('pinForm').hidden = true;
        $('report').hidden = false;
        $('actions').hidden = false;
        setUpControls();
        render();
    }

    function setUpControls() {
        const today = Mb.todayIST();
        $('fromDate').value = view.minFromDate;
        $('fromDate').min = view.minFromDate;
        $('toDate').value = today;
        $('fromField').hidden = !view.isStartDateEditable;
        $('toField').hidden = !view.isEndDateEditable;

        const names = [...selected].sort((a, b) => a.localeCompare(b));
        const pickNames = view.isNameEditable && names.length > 1;
        $('nameToggles').hidden = !pickNames;
        if (pickNames) {
            $('nameToggles').replaceChildren(...names.map(name => {
                const label = document.createElement('label');
                const box = document.createElement('input');
                box.type = 'checkbox';
                box.checked = true;
                box.addEventListener('change', () => {
                    box.checked ? selected.add(name) : selected.delete(name);
                    render();
                });
                label.append(box, ` ${name}`);
                return label;
            }));
        }
        $('controls').hidden = !(view.isStartDateEditable || view.isEndDateEditable || pickNames);
    }

    // From never goes before the link's earliest date.
    function dateRange() {
        let from = $('fromDate').value;
        if (view.minFromDate && (!from || from < view.minFromDate)) from = $('fromDate').value = view.minFromDate;
        return { from, to: $('toDate').value || Mb.todayIST() };
    }

    function render() {
        const { from, to } = dateRange();
        const names = [...selected].sort((a, b) => a.localeCompare(b));
        const status = $('status');
        const companySide = view.type === 'business' && view.side === 'company';
        const titleBase = view.type === 'business' && !companySide ? 'MBros Statement' : 'Statement';
        $('statementTitle').textContent = names.length ? `${titleBase} · ${names.join(', ')}` : titleBase;
        $('statementMeta').textContent = [`Period: ${from || 'start'} to ${to}`,
            view.includeStaged && 'Includes staged transactions', `Generated ${Mb.todayIST()}`].filter(Boolean).join(' · ');

        if (from && from > to) {
            Mb.setStatus(status, 'error', '"From" date is after "To" date. · শুরুর তারিখ শেষের তারিখের পরে।');
            return setReady(false);
        }
        if (!names.length) {
            Mb.setStatus(status, 'error', 'Nothing to show. · দেখানোর মতো কিছু নেই।');
            return setReady(false);
        }
        Mb.setStatus(status, null);
        view.type === 'customer' ? renderCustomer(names, from, to) : renderBusiness(names, from, to, companySide);
        setReady(true);
    }

    function setReady(ready) {
        $('printBtn').disabled = !ready;
        $('sharePdf').disabled = !ready;
    }

    function renderCustomer(names, from, to) {
        let opening = 0;
        const inRange = [];
        names.forEach(name => {
            const rows = rowsByName.get(name);
            opening += StatementCore.customerOpening(rows, from);
            inRange.push(...rows.filter(row => (!from || row.day >= from) && row.day <= to));
        });
        inRange.sort(byDay);

        const totals = { pc: 0, kg: 0, delivered: 0, cash: 0, online: 0, discount: 0, adjustment: 0 };
        let running = opening;
        const lines = inRange.map(row => {
            running += row.change;
            totals.pc += num(row.deliveredPc);
            totals.kg += num(row.deliveredKg);
            totals.delivered += num(row.deliverAmount);
            totals.cash += row.cash;
            totals.online += num(row.paidOnline);
            totals.discount += num(row.discount);
            totals.adjustment += row.adjustment;
            return { ...row, running };
        });

        renderStatementTable(CUSTOMER_COLUMNS, lines, names, { from, to, opening, closing: running, totals, isOwed: balance => Math.round(balance) < 0 });
        renderSummary([
            ['Total delivered PC', Mb.formatNumber(totals.pc, 0)],
            ['Total delivered KG', Mb.formatNumber(totals.kg, 3)],
            ['Opening balance', Mb.formatINR(opening, 0)],
            ['Delivered', Mb.formatINR(totals.delivered, 0)],
            ['Paid', Mb.formatINR(totals.cash + totals.online, 0)],
            ['Discount + adjustments', Mb.formatINR(totals.adjustment - totals.discount, 0)]
        ], Mb.formatINR(running, 0));
        renderSettlement(null);
    }

    // Entry amounts are from MBros's side (+ MBros owes the party); the company side negates them (app/statements/).
    function renderBusiness(names, from, to, companySide) {
        const sign = companySide ? -1 : 1;
        // Red when the party owes MBros: a positive balance on the company side, negative on the MBros side.
        const isOwed = balance => Math.round(sign * balance) < 0;
        let opening = 0;
        const inRange = [];
        const settlement = [];
        names.forEach(name => {
            const entries = rowsByName.get(name);
            const partyOpening = sign * StatementCore.balanceOf(entries.filter(entry => from && entry.day < from));
            const shown = entries.filter(entry => (!from || entry.day >= from) && entry.day <= to);
            opening += partyOpening;
            inRange.push(...shown);
            const partyClosing = partyOpening + sign * StatementCore.balanceOf(shown);
            settlement.push(StatementCore.settlement(name, sign * partyClosing, Mb.formatINR));
        });
        inRange.sort(byDay);

        const totals = { pc: 0, kg: 0, received: 0, paid: 0 };
        let running = opening;
        const lines = inRange.map(entry => {
            const amount = sign * entry.amount;
            running += amount;
            totals.pc += num(entry.pc);
            totals.kg += num(entry.kg);
            if (amount > 0) totals.received += amount;
            else totals.paid -= amount;
            return { ...entry, amount, running };
        });

        renderStatementTable(businessColumns(companySide), lines, names, { from, to, opening, closing: running, totals, isOwed });
        renderSummary([
            ['Opening balance', Mb.formatINR(opening, 0)],
            ['Received', Mb.formatINR(totals.received, 0)],
            ['Paid', Mb.formatINR(totals.paid, 0)]
        ], Mb.formatINR(running, 0));
        renderSettlement(settlement, to);
    }

    // Shows the view's columns that have something in them, plus Date and Balance; Name only for several names.
    function renderStatementTable(columns, lines, names, { from, to, opening, closing, totals, isOwed }) {
        const shown = columns.filter(column => ALWAYS_SHOWN.includes(column.key) || (
            view.visibleColumns.includes(column.key)
            && (column.key !== 'name' || names.length > 1)
            && lines.some(line => String(column.cell(line) ?? '').trim() !== '')));

        const table = $('statementTable');
        table.tHead.rows[0].replaceChildren(...shown.map(column => {
            const th = document.createElement('th');
            th.textContent = column.label;
            if (column.num) th.className = 'num';
            else if (column.nowrap) th.className = 'nowrap';
            return th;
        }));

        const body = table.tBodies[0];
        body.replaceChildren();
        const addRow = (values, className) => {
            const tr = body.insertRow();
            if (className) tr.className = className;
            shown.forEach((column, i) => {
                const td = tr.insertCell();
                td.textContent = values[i] ?? '';
                if (column.num) td.className = 'num';
                else if (column.className && !className) td.className = column.className;
            });
            return tr;
        };
        const markOwed = (tr, balance) => {
            const index = shown.findIndex(column => column.key === 'balance');
            tr.cells[index].classList.toggle('negative', isOwed(balance));
        };
        // Opening and closing put their label in the Date column, their balance in Balance and totals under the sums.
        const edgeRow = (label, balance, rowTotals, className) => markOwed(addRow(shown.map(column =>
            column.key === 'date' ? label
                : column.key === 'balance' ? Mb.formatINR(balance, 0)
                    : rowTotals && column.total ? column.total(rowTotals) : ''), className), balance);

        edgeRow(from ? `Opening · ${from}` : 'Opening balance', opening, null, 'opening-row');
        lines.forEach(line => markOwed(addRow(shown.map(column => column.cell(line))), line.running));
        if (!lines.length) {
            const td = body.insertRow().insertCell();
            td.colSpan = shown.length;
            td.className = 'empty-state';
            td.textContent = 'No entries in this date range. · এই সময়ে কোনো হিসাব নেই।';
        }
        edgeRow(`Closing · ${to}`, closing, totals, 'total-row');
    }

    function renderSummary(items, closing) {
        const body = $('totalsTable').tBodies[0];
        body.replaceChildren(...[...items, ['Closing balance', closing]].map(([label, value], i, all) => {
            const tr = document.createElement('tr');
            if (i === all.length - 1) tr.className = 'total-row';
            const name = tr.insertCell();
            name.textContent = label;
            const amount = tr.insertCell();
            amount.className = 'num';
            amount.textContent = value;
            return tr;
        }));
    }

    function renderSettlement(lines, asOf) {
        $('settlementSection').hidden = !lines;
        if (!lines) return;
        $('settlementTitle').textContent = `Who pays whom · as on ${asOf}`;
        $('settlementList').replaceChildren(...lines.map(({ payer, text }) => {
            const li = document.createElement('li');
            li.textContent = text;
            li.dataset.text = text;
            if (payer) li.className = payer === StatementCore.MBROS ? 'mbros-pays' : 'pays-mbros';
            return li;
        }));
    }

    // Phones get the share sheet (WhatsApp etc.); elsewhere the PDF downloads.
    function sharePdf() {
        const { from, to } = dateRange();
        const title = $('statementTitle').textContent;
        const business = view.type === 'business';
        StatementPdf.share({
            fileName: ['statement', view.label || [...selected].join('-'), from, to].filter(Boolean).join('-'),
            title,
            status: $('status'),
            letterhead: true,
            orientation: 'portrait',
            messages: business ? {
                title: $('settlementTitle').textContent,
                lines: [...$('settlementList').children].map(li => li.dataset.text)
            } : null,
            summary: $('totalsTable'),
            cards: [{ table: $('statementTable'), title, meta: $('statementMeta').textContent }]
        });
    }

    $('pinForm').addEventListener('submit', submitPin);
    $('printBtn').addEventListener('click', () => window.print());
    $('sharePdf').addEventListener('click', sharePdf);
    ['fromDate', 'toDate'].forEach(id => $(id).addEventListener('change', render));

    if (!SHARE_API_URL) showLinkError(MESSAGES.not_ready);
    else if (!token) showLinkError(MESSAGES.not_found);
    else $('pinForm').hidden = false;
})();
