// Statement rules shared by the browser (app/statements/, share/) and the share script (share-engine/Code.js).
// No DOM and no Mb: it runs in Apps Script too. It lives here, not in assets/js/, because clasp pushes only
// files under share-engine/ (ADR-005). Rules: .claude/context/product.md.
var StatementCore = (() => {
    const num = value => Number(value) || 0;
    const MBROS = 'MBros';

    // What one loads row does to MBros's balance with each party, as [party, amount, rate]:
    // + means MBros owes that party more (it received goods or money), − means less (it paid or delivered).
    function flows(row) {
        const { sender, via, receiver } = row;
        const sent = { amount: num(row.senderAmount), rate: row.senderRate };
        // A blank viaSellAmount falls back to senderAmount; an entered 0 stays 0.
        const sellBlank = row.viaSellAmount === '' || row.viaSellAmount == null;
        const resold = via ? { amount: sellBlank ? sent.amount : num(row.viaSellAmount), rate: row.viaSellRate } : sent;
        if (via === MBROS) return [[sender, sent.amount, sent.rate], [receiver, -resold.amount, resold.rate]];
        if (receiver === MBROS) return [[via || sender, resold.amount, resold.rate]];
        if (sender === MBROS) return [[via || receiver, -sent.amount, sent.rate]];
        return [];
    }

    // The party's place in a loads row, naming its note column (senderNote, viaNote, receiverNote).
    // via first: when a row has a via, flows() books the party there.
    const roleOf = (row, party) => party === row.via ? 'via' : party === row.sender ? 'sender' : 'receiver';

    const oldNotes = row => [row.description, row.notes].filter(Boolean).join(' · ');

    // Loads rows (db2.loads) and staged rows (temp.load, same columns) as party -> entries in date order.
    // Staged rows sort after the sheet's own rows of the same day.
    function loadEntriesByParty(loadRows, stagedRows, hiddenParties) {
        const entriesByParty = new Map();
        const rows = [...loadRows.map(row => ({ row })), ...stagedRows.map(row => ({ row, staged: true }))];
        rows.forEach(({ row, staged }, index) => {
            flows(row).forEach(([party, amount, rate]) => {
                if (!party || party === MBROS || hiddenParties.includes(party) || !amount) return;
                if (!entriesByParty.has(party)) entriesByParty.set(party, []);
                entriesByParty.get(party).push({
                    day: row.deliverySession, index, party, amount, rate, staged: !!staged,
                    type: row.transactionType,
                    route: [row.sender, row.via, row.receiver].filter(Boolean).join(' → '),
                    pc: row.loadPc, kg: row.loadKg, method: row.paymentMethod,
                    // MBros side shows internalNote; the company side shows the note for this party's place in the row.
                    // Either falls back to the old description · notes when empty (rows from before these columns).
                    internalNote: row.internalNote || oldNotes(row),
                    partyNote: row[`${roleOf(row, party)}Note`] || oldNotes(row)
                });
            });
        });
        entriesByParty.forEach(entries => entries.sort((a, b) => a.day.localeCompare(b.day) || a.index - b.index));
        return entriesByParty;
    }

    const balanceOf = entries => entries.reduce((sum, entry) => sum + entry.amount, 0);

    // Deliveries rows (archive first, then current) as customer -> rows in date order. `dayOf` turns a row's
    // timestamp into YYYY-MM-DD. Each row's `change` is its total balance minus the customer's previous one, so the
    // running balance always lands on the sheet's own balances. The part of that change the row's columns don't
    // explain (2023 rows often lack payment amounts, and a few archive rows' prevAmount differs from the previous
    // row's balance) counts as a cash payment when the balance fell, and as an adjustment when it rose.
    function customerRowsByName(rows, dayOf) {
        const rowsByCustomer = new Map();
        rows.forEach((row, index) => {
            row.day = dayOf(row.timestamp);
            row.index = index;
            if (!rowsByCustomer.has(row.name)) rowsByCustomer.set(row.name, []);
            rowsByCustomer.get(row.name).push(row);
        });
        rowsByCustomer.forEach(customerRows => {
            customerRows.sort((a, b) => a.day.localeCompare(b.day) || a.index - b.index);
            customerRows.forEach((row, i) => {
                // totalBalance = khataBalance + other balances. A move in other balances is an adjustment, not a payment.
                const other = entry => num(entry.totalBalance) - num(entry.khataBalance);
                const otherChange = i ? other(row) - other(customerRows[i - 1]) : 0;
                const previous = i ? num(customerRows[i - 1].totalBalance) : num(row.prevAmount) + other(row);
                row.change = num(row.totalBalance) - previous;
                // khataBalance = prevAmount + deliverAmount − paidCash − paidOnline − discount + autoAdjust + adjustments
                const explained = num(row.deliverAmount) - num(row.paidCash) - num(row.paidOnline)
                    - num(row.discount) + num(row.autoAdjust) + num(row.adjustments) + otherChange;
                const unrecorded = row.change - explained;
                row.unrecordedPayment = unrecorded < -0.5 ? -unrecorded : 0;
                row.unrecordedIncrease = unrecorded > 0.5 ? unrecorded : 0;
                row.cash = num(row.paidCash) + row.unrecordedPayment;
                row.adjustment = num(row.autoAdjust) + num(row.adjustments) + otherChange + row.unrecordedIncrease;
            });
        });
        return rowsByCustomer;
    }

    // Balance before the range: last total balance before `from`, else the first row's balance before it.
    function customerOpening(rows, from) {
        const carriedIn = num(rows[0].prevAmount) + num(rows[0].totalBalance) - num(rows[0].khataBalance);
        if (!from) return carriedIn;
        let opening = carriedIn;
        for (const row of rows) {
            if (row.day >= from) break;
            opening = num(row.totalBalance);
        }
        return opening;
    }

    // Notes column of a customer statement row; `formatNumber(value, decimals)` formats the amounts.
    function customerNote(row, formatNumber) {
        return [row.discountNote, row.autoAdjustNote, row.adjustmentNote, row.notes,
            row.unrecordedPayment && `Payment not entered in sheet ${formatNumber(row.unrecordedPayment, 0)}`,
            row.unrecordedIncrease && `Unrecorded balance change +${formatNumber(row.unrecordedIncrease, 0)}`]
            .filter(Boolean).join(' · ');
    }

    // Who pays whom for one party from its closing balance (positive: MBros owes the party), with a plain sentence.
    // `formatINR(value, decimals)` formats the amount.
    function settlement(name, balance, formatINR) {
        const rounded = Math.round(balance);
        const amount = formatINR(Math.abs(rounded), 0);
        if (rounded > 0) return { payer: MBROS, payee: name, amount, text: `MBros has to pay ${name} ${amount}.` };
        if (rounded < 0) return { payer: name, payee: MBROS, amount, text: `${name} has to pay MBros ${amount}.` };
        return { text: `MBros and ${name} are settled. Nobody has to pay anything.` };
    }

    return { MBROS, loadEntriesByParty, balanceOf, customerRowsByName, customerOpening, customerNote, settlement };
})();
