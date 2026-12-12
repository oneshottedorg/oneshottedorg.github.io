// Operational reports: receivables, payables, sales, expenses, inventory, time, tax reports.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { sum, fmtDate, fmtMoney, diffDays, todayISO, addMonths } from '../../core/util.js';
import { donutChart, legend, chartColor } from '../../core/charts.js';
import { esc } from '../../core/ui.js';
import { detailHref, reportHref, docRoute, nm, clampRange, salesFacts, salesTaxByRate, salesTaxPayments, contractorPayments, scheduleC, EXPENSE_LINE_ORDER, isPL } from './lib.js';
import { col, nv, head, group, item, subtotal, total, plain } from './model.js';
import { emptyModel, badgeHtml, acctName } from './defs-fin.js';
import { SCHEDULE_C } from '../../data/coa.js';

const BK = ledger.AGING_BUCKETS;
const custLink = (id) => ({ v: nm.cust(id), href: docRoute('customers', id) });
const vendLink = (id) => ({ v: nm.vend(id), href: docRoute('vendors', id) });

// ================================================================ A/R
function agingModel(ag, asOf, detail, who, link, docCol, numKey, glBal, unappliedLabel) {
  if (!ag.rows.length) return emptyModel('Nothing outstanding', 'Every document is settled as of this date.');
  const rows = [];
  if (!detail) {
    for (const r of ag.rows) rows.push(item([link(r.contactId), ...BK.map(([k]) => r.buckets[k] || null), r.total], { depth: 0, href: link(r.contactId).href }));
    rows.push(total(['Total', ...BK.map(([k]) => ag.totals[k]), ag.totals.total]));
  } else {
    ag.rows.forEach((r, i) => {
      const id = `g${i}`;
      rows.push(group(who(r.contactId), id, 6, { sum: [r.total] , coll: [who(r.contactId), '', '', '', '', r.total] }));
      for (const d of r.docs.slice().sort((a, b) => (a.doc.dueDate || a.doc.date) < (b.doc.dueDate || b.doc.date) ? -1 : 1)) {
        const href = docRoute(docCol, d.doc.id);
        rows.push(item([d.doc.date, { v: `${numKey === 'number' ? (docCol === 'invoices' ? 'Invoice' : 'Bill') : ''} ${d.doc.number || ''}`.trim(), href }, d.doc.dueDate || '', d.days > 0 ? d.days : 0, BK.find(([k]) => k === d.bucket)[1], d.balance], { parent: id, href, depth: 0 }));
      }
      rows.push(subtotal([`Total ${who(r.contactId)}`, '', '', '', '', r.total], { closes: id }));
    });
    rows.push(total(['TOTAL', '', '', '', '', ag.totals.total]));
  }
  const model = detail
    ? { columns: [col('Date', 'date'), col('Number', 'text'), col('Due date', 'date'), col('Days past due', 'num'), col('Bucket', 'text'), col('Open balance')], rows }
    : { columns: [col('', 'text'), ...BK.map(([, l]) => col(l)), col('Total')], rows };
  if (glBal != null && glBal !== ag.totals.total) model.notes = [`${unappliedLabel}: ${fmtMoney(glBal - ag.totals.total)} (ledger balance ${fmtMoney(glBal)} vs open documents ${fmtMoney(ag.totals.total)}).`];
  return model;
}
export const runARSummary = (p) => agingModel(ledger.arAging(p.asOf), p.asOf, false, nm.cust, custLink, 'invoices', 'number', ledger.balance(ledger.sys('ar').id, { asOf: p.asOf }), 'Unapplied payments and credits not shown');
export const runARDetail = (p) => agingModel(ledger.arAging(p.asOf), p.asOf, true, nm.cust, custLink, 'invoices', 'number', null);
export const runAPSummary = (p) => agingModel(ledger.apAging(p.asOf), p.asOf, false, nm.vend, vendLink, 'bills', 'number', ledger.balance(ledger.sys('ap').id, { asOf: p.asOf }), 'Unapplied vendor payments and credits not shown');
export const runAPDetail = (p) => agingModel(ledger.apAging(p.asOf), p.asOf, true, nm.vend, vendLink, 'bills', 'number', null);

function balanceRows(kind, asOf, detail) {
  const cust = kind === 'customer';
  const ag = cust ? ledger.arAging(asOf) : ledger.apAging(asOf);
  const per = new Map();
  const get = (id) => { if (!per.has(id)) per.set(id, { id, open: 0, credit: 0, docs: [], extra: [] }); return per.get(id); };
  for (const r of ag.rows) { const x = get(r.contactId); x.open = r.total; x.docs = r.docs; }
  const pays = cust ? store.all('payments') : store.all('billPayments');
  for (const pm of pays) { if (pm.date > asOf) continue; const u = cust ? ledger.paymentUnapplied(pm) : ledger.billPaymentUnapplied(pm); if (u > 0) { const x = get(cust ? pm.customerId : pm.vendorId); x.credit += u; x.extra.push({ label: cust ? 'Unapplied payment' : 'Unapplied bill payment', date: pm.date, amount: -u, col: cust ? 'payments' : 'billPayments', id: pm.id }); } }
  const creds = cust ? store.all('creditNotes') : store.all('vendorCredits');
  for (const c of creds) { if (c.date > asOf) continue; const u = cust ? ledger.creditNoteRemaining(c) : ledger.vendorCreditRemaining(c); if (u > 0) { const x = get(cust ? c.customerId : c.vendorId); x.credit += u; x.extra.push({ label: `${cust ? 'Credit note' : 'Vendor credit'} ${c.number || ''}`.trim(), date: c.date, amount: -u, col: cust ? 'creditNotes' : 'vendorCredits', id: c.id }); } }
  return [...per.values()].filter((x) => x.open || x.credit).sort((a, b) => (b.open - b.credit) - (a.open - a.credit));
}
export function runBalanceSummary(kind) {
  return (p) => {
    const list = balanceRows(kind, p.asOf); if (!list.length) return emptyModel('No balances', 'Nobody owes anything as of this date.');
    const nmf = kind === 'customer' ? custLink : vendLink;
    const rows = list.map((x) => item([nmf(x.id), x.open, -x.credit || null, x.open - x.credit], { depth: 0, href: nmf(x.id).href }));
    rows.push(total(['Total', sum(list, (x) => x.open), -sum(list, (x) => x.credit) || null, sum(list, (x) => x.open - x.credit)]));
    return { columns: [col(kind === 'customer' ? 'Customer' : 'Vendor', 'text'), col('Open invoices'.replace('invoices', kind === 'customer' ? 'invoices' : 'bills')), col('Credits & unapplied'), col('Balance')], rows };
  };
}
export function runCustomerBalanceDetail(p) {
  const list = balanceRows('customer', p.asOf); if (!list.length) return emptyModel('No balances', 'Nobody owes anything as of this date.');
  const rows = []; let tot = 0;
  list.forEach((x, i) => {
    const id = `c${i}`; const bal = x.open - x.credit; tot += bal;
    rows.push(group(nm.cust(x.id), id, 4, { coll: [nm.cust(x.id), '', '', '', bal] }));
    for (const d of x.docs) { const href = docRoute('invoices', d.doc.id); rows.push(item([d.doc.date, { v: `Invoice ${d.doc.number}`, href }, d.doc.dueDate || '', badgeHtml(ledger.invoiceStatus(d.doc)), d.balance], { parent: id, href, depth: 0 })); }
    for (const e of x.extra) { const href = docRoute(e.col, e.id); rows.push(item([e.date, { v: e.label, href }, '', '', e.amount], { parent: id, href, depth: 0 })); }
    rows.push(subtotal([`Total ${nm.cust(x.id)}`, '', '', '', bal], { closes: id }));
  });
  rows.push(total(['TOTAL', '', '', '', tot]));
  return { columns: [col('Date', 'date'), col('Transaction', 'text'), col('Due date', 'date'), col('Status', 'html'), col('Amount')], rows };
}

export function runOpenInvoices(p) {
  const today = todayISO();
  const list = store.all('invoices').filter((i) => !ledger.isVoid(i) && i.status !== 'draft' && ledger.invoiceBalance(i, p.asOf) > 0 && i.date <= p.asOf && (!p.customer || i.customerId === p.customer)).sort((a, b) => (a.dueDate || a.date) < (b.dueDate || b.date) ? -1 : 1);
  if (!list.length) return emptyModel('No open invoices', 'Everything has been paid.');
  const rows = list.map((i) => { const t = ledger.docTotals(i).total, bal = ledger.invoiceBalance(i, p.asOf); const href = docRoute('invoices', i.id); return item([i.date, { v: i.number, href }, custLink(i.customerId), i.dueDate || '', badgeHtml(ledger.invoiceStatus(i, today)), t, t - bal, bal], { href, depth: 0 }); });
  const tt = sum(list, (i) => ledger.docTotals(i).total), tb = sum(list, (i) => ledger.invoiceBalance(i, p.asOf));
  rows.push(total(['Total', '', '', '', '', tt, tt - tb, tb]));
  return { columns: [col('Date', 'date'), col('Invoice', 'text'), col('Customer', 'text'), col('Due date', 'date'), col('Status', 'html'), col('Amount'), col('Paid'), col('Balance')], rows, flat: true };
}
export function runInvoiceList(p) {
  const today = todayISO();
  const list = store.all('invoices').filter((i) => i.date >= p.from && i.date <= p.to && !ledger.isVoid(i) && (!p.customer || i.customerId === p.customer) && (!p.status || (p.status === 'draft' ? i.status === 'draft' : ledger.invoiceStatus(i, today) === p.status))).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!list.length) return emptyModel('No invoices', 'No invoices match these filters.');
  const rows = list.map((i) => { const href = docRoute('invoices', i.id); const t = ledger.docTotals(i).total; return item([i.date, { v: i.number, href }, custLink(i.customerId), i.dueDate || '', badgeHtml(ledger.invoiceStatus(i, today)), t, ledger.invoiceBalance(i)], { href, depth: 0 }); });
  rows.push(total(['Total', '', '', '', '', sum(list, (i) => ledger.docTotals(i).total), sum(list, (i) => ledger.invoiceBalance(i))]));
  return { columns: [col('Date', 'date'), col('Invoice', 'text'), col('Customer', 'text'), col('Due date', 'date'), col('Status', 'html'), col('Amount'), col('Open balance')], rows, flat: true };
}
export function runCollections(p) {
  const today = p.asOf; const rows = []; let tot = 0;
  const list = ledger.arAging(today).rows.flatMap((r) => r.docs.filter((d) => d.days > 0).map((d) => ({ ...d, cust: store.find('customers', r.contactId) }))).sort((a, b) => b.days - a.days);
  if (!list.length) return emptyModel('Nothing overdue', 'No invoices are past due. Nice.');
  for (const d of list) { tot += d.balance; const href = docRoute('invoices', d.doc.id); const c = d.cust || {}; rows.push(item([c.name || '—', c.email ? { v: c.email, href: `mailto:${c.email}` } : '', c.phone || '', { v: d.doc.number, href }, d.doc.dueDate, d.days, d.balance], { depth: 0 })); }
  rows.push(total(['Total overdue', '', '', '', '', '', tot]));
  return { columns: [col('Customer', 'text'), col('Email', 'text'), col('Phone', 'text'), col('Invoice', 'text'), col('Due date', 'date'), col('Days overdue', 'num'), col('Balance')], rows, flat: true, notes: ['Sorted by days overdue. Open the invoice to send a reminder.'] };
}
export function runEstimates(p) {
  const list = store.all('estimates').filter((e) => e.date >= p.from && e.date <= p.to && (!p.status || e.status === p.status));
  if (!list.length) return emptyModel('No estimates', 'No estimates in this period.');
  const order = ['draft', 'sent', 'accepted', 'converted', 'declined']; const rows = [];
  const st = [...new Set(list.map((e) => e.status))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  let gt = 0;
  st.forEach((s) => {
    const ls = list.filter((e) => e.status === s); const t = sum(ls, (e) => ledger.docTotals(e).total); gt += t;
    rows.push(group(`${s[0].toUpperCase()}${s.slice(1)} (${ls.length})`, s, 5, { coll: [`${s[0].toUpperCase()}${s.slice(1)} (${ls.length})`, '', '', '', t] }));
    for (const e of ls.sort((a, b) => (a.date < b.date ? -1 : 1))) { const href = docRoute('estimates', e.id); rows.push(item([e.date, { v: e.number, href }, custLink(e.customerId), e.expiryDate || '', ledger.docTotals(e).total], { parent: s, href, depth: 0 })); }
    rows.push(subtotal([`Total ${s}`, '', '', '', t], { closes: s }));
  });
  const won = list.filter((e) => ['accepted', 'converted'].includes(e.status)).length, decided = list.filter((e) => ['accepted', 'converted', 'declined'].includes(e.status)).length;
  rows.push(total(['TOTAL', '', '', '', gt]));
  return { columns: [col('Date', 'date'), col('Estimate', 'text'), col('Customer', 'text'), col('Expires', 'date'), col('Amount')], rows, notes: [decided ? `Win rate on decided estimates: ${Math.round((won / decided) * 100)}%.` : ''].filter(Boolean) };
}

// ================================================================ sales
export function runSalesByCustomer(p) {
  const facts = salesFacts({ from: p.from, to: p.to, basis: p.basis });
  const m = new Map();
  for (const f of facts) { const k = f.customerId || ''; if (!m.has(k)) m.set(k, { id: k, amount: 0, docs: new Set() }); const x = m.get(k); x.amount += f.amount; x.docs.add(f.col + f.docId); }
  const list = [...m.values()].sort((a, b) => b.amount - a.amount); if (!list.length) return emptyModel('No sales', 'No sales were recorded in this period.');
  const tot = sum(list, (x) => x.amount);
  const rows = list.map((x) => item([x.id ? custLink(x.id) : 'No customer', x.docs.size, x.amount, tot ? x.amount / tot : null], { depth: 0, href: x.id ? detailHref({ contact: x.id, from: p.from, to: p.to, basis: p.basis, accounts: store.all('accounts').filter((a) => a.type === 'income').map((a) => a.id).join(',') }) : null }));
  rows.push(total(['Total', sum(list, (x) => x.docs.size), tot, 1]));
  return { columns: [col('Customer', 'text'), col('Documents', 'num'), col('Sales (ex. tax)'), col('% of sales', 'pct')], rows, notes: ['Net of discounts and credit notes, excluding sales tax and shipping.'] };
}
export function runSalesByItem(p) {
  const facts = salesFacts({ from: p.from, to: p.to, basis: p.basis }); const m = new Map();
  for (const f of facts) { const k = f.itemId || `d:${f.desc || 'Uncategorised'}`; if (!m.has(k)) m.set(k, { k, name: f.itemId ? nm.item(f.itemId) : (f.desc || 'No product/service'), qty: 0, amount: 0 }); const x = m.get(k); x.qty += f.qty; x.amount += f.amount; }
  const list = [...m.values()].sort((a, b) => b.amount - a.amount); if (!list.length) return emptyModel('No sales', 'No sales were recorded in this period.');
  const tot = sum(list, (x) => x.amount);
  const rows = list.map((x) => item([x.name, Math.round(x.qty * 100) / 100, x.amount, x.qty ? Math.round(x.amount / x.qty) : null, tot ? x.amount / tot : null], { depth: 0 }));
  rows.push(total(['Total', null, tot, null, 1]));
  return { columns: [col('Product / service', 'text'), col('Qty', 'num'), col('Amount'), col('Avg price'), col('% of sales', 'pct')], rows };
}
export function runIncomeByCustomer(p) {
  const A = new Map(store.all('accounts').map((a) => [a.id, a])); const m = new Map();
  for (const l of ledger.postings({ basis: p.basis })) {
    if (l.date < p.from || l.date > p.to) continue; const a = A.get(l.accountId); if (!a || a.type !== 'income') continue;
    const k = l.contactType === 'customer' ? l.contactId : ''; m.set(k, (m.get(k) || 0) - l.amount);
  }
  const list = [...m.entries()].filter(([, v]) => v).sort((a, b) => b[1] - a[1]); if (!list.length) return emptyModel('No income', 'Nothing was earned in this period.');
  const tot = sum(list, ([, v]) => v);
  const rows = list.map(([k, v]) => item([k ? custLink(k) : 'Not specified', v, tot ? v / tot : null], { depth: 0, href: k ? detailHref({ contact: k, from: p.from, to: p.to, basis: p.basis, accounts: [...A.values()].filter((a) => a.type === 'income').map((a) => a.id).join(',') }) : null }));
  rows.push(total(['Total income', tot, 1]));
  return { columns: [col('Customer', 'text'), col('Income'), col('% of income', 'pct')], rows, notes: ['All income accounts, including shipping, fees and other income, net of discounts.'] };
}

// ================================================================ A/P
export function runUnpaidBills(p) {
  const today = todayISO();
  const list = store.all('bills').filter((b) => !ledger.isVoid(b) && b.date <= p.asOf && ledger.billBalance(b, p.asOf) > 0 && (!p.vendor || b.vendorId === p.vendor)).sort((a, b) => ((a.dueDate || a.date) < (b.dueDate || b.date) ? -1 : 1));
  if (!list.length) return emptyModel('No unpaid bills', 'All bills are paid.');
  const rows = list.map((b) => { const href = docRoute('bills', b.id); const t = ledger.billTotal(b), bal = ledger.billBalance(b, p.asOf); return item([b.date, { v: b.number || 'Bill', href }, vendLink(b.vendorId), b.dueDate || '', badgeHtml(ledger.billStatus(b, today)), t, bal], { href, depth: 0 }); });
  rows.push(total(['Total', '', '', '', '', sum(list, ledger.billTotal), sum(list, (b) => ledger.billBalance(b, p.asOf))]));
  return { columns: [col('Date', 'date'), col('Bill', 'text'), col('Vendor', 'text'), col('Due date', 'date'), col('Status', 'html'), col('Amount'), col('Open balance')], rows, flat: true };
}
export function runBillPayments(p) {
  const list = store.all('billPayments').filter((x) => !ledger.isVoid(x) && x.date >= p.from && x.date <= p.to && (!p.vendor || x.vendorId === p.vendor)).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!list.length) return emptyModel('No bill payments', 'Nothing was paid in this period.');
  const rows = list.map((x) => { const href = docRoute('billPayments', x.id); return item([x.date, { v: x.ref || 'Payment', href }, vendLink(x.vendorId), x.method || '', nm.acct(x.paymentAccountId), x.amount], { href, depth: 0 }); });
  rows.push(total(['Total', '', '', '', '', sum(list, (x) => x.amount)]));
  return { columns: [col('Date', 'date'), col('Reference', 'text'), col('Vendor', 'text'), col('Method', 'text'), col('Paid from', 'text'), col('Amount')], rows, flat: true };
}

// ================================================================ expenses
function expenseLines(p) {
  const A = new Map(store.all('accounts').map((a) => [a.id, a])); const out = [];
  for (const l of ledger.postings({ basis: p.basis })) {
    if (l.date < p.from || l.date > p.to) continue; const a = A.get(l.accountId); if (!a || a.type !== 'expense') continue; out.push({ ...l, a });
  }
  return out;
}
export function runExpByVendor(p) {
  const m = new Map();
  for (const l of expenseLines(p)) { const k = l.contactType === 'vendor' ? l.contactId : ''; m.set(k, (m.get(k) || 0) + l.amount); }
  const list = [...m.entries()].filter(([, v]) => v).sort((a, b) => b[1] - a[1]); if (!list.length) return emptyModel('No expenses', 'No expenses were recorded in this period.');
  const tot = sum(list, ([, v]) => v); const expIds = store.all('accounts').filter((a) => a.type === 'expense').map((a) => a.id).join(',');
  const rows = list.map(([k, v]) => item([k ? vendLink(k) : 'No vendor', v, tot ? v / tot : null], { depth: 0, href: k ? detailHref({ contact: k, from: p.from, to: p.to, basis: p.basis, accounts: expIds }) : null }));
  rows.push(total(['Total', tot, 1]));
  return { columns: [col('Vendor', 'text'), col('Expenses'), col('% of total', 'pct')], rows };
}
export function runExpByCategory(p) {
  const m = new Map(); for (const l of expenseLines(p)) m.set(l.a.id, (m.get(l.a.id) || 0) + l.amount);
  const A = new Map(store.all('accounts').map((a) => [a.id, a])); const list = [...m.entries()].filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
  if (!list.length) return emptyModel('No expenses', 'No expenses were recorded in this period.');
  const tot = sum(list, ([, v]) => v);
  const rows = list.map(([k, v]) => item([acctName(A.get(k)), v, v / tot], { depth: 0, href: detailHref({ account: k, from: p.from, to: p.to, basis: p.basis }) }));
  rows.push(total(['Total', tot, 1]));
  const top = list.slice(0, 7).map(([k, v], i) => ({ label: A.get(k).name, value: Math.max(v, 0), color: chartColor(i) }));
  const rest = sum(list.slice(7), ([, v]) => v); if (rest > 0) top.push({ label: 'Other', value: rest, color: 'var(--chart-8)' });
  return { columns: [col('Category', 'text'), col('Amount'), col('% of total', 'pct')], rows, chart: `<div class="rpt-chart rpt-donut">${donutChart({ items: top, size: 180, centerLabel: 'Expenses', centerValue: fmtMoney(tot, { whole: true }) })}${legend(top.map((t) => ({ name: t.label, color: t.color })))}</div>` };
}
export function runPurchasesByItem(p) {
  const m = new Map(); const add = (itemId, qty, amt) => { if (!itemId) return; const x = m.get(itemId) || { qty: 0, amount: 0 }; x.qty += Number(qty) || 0; x.amount += amt; m.set(itemId, x); };
  for (const b of store.all('bills')) if (!ledger.isVoid(b) && b.date >= p.from && b.date <= p.to) for (const l of b.lines || []) add(l.itemId, l.qty, l.amount);
  for (const e of store.all('expenses')) if (!ledger.isVoid(e) && e.date >= p.from && e.date <= p.to) for (const l of e.lines || []) add(l.itemId, l.qty, l.amount);
  const list = [...m.entries()].sort((a, b) => b[1].amount - a[1].amount); if (!list.length) return emptyModel('No item purchases', 'Purchases are listed here when bill or expense lines use a product/service.');
  const rows = list.map(([k, x]) => item([nm.item(k), x.qty, x.amount, x.qty ? Math.round(x.amount / x.qty) : null], { depth: 0 }));
  rows.push(total(['Total', null, sum(list, ([, x]) => x.amount), null]));
  return { columns: [col('Product / service', 'text'), col('Qty', 'num'), col('Amount'), col('Avg cost')], rows };
}

// ================================================================ work
export function runMileage(p) {
  const list = store.all('mileage').filter((t) => t.date >= p.from && t.date <= p.to).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!list.length) return emptyModel('No trips logged', 'Log business trips to track your mileage deduction.', '<a class="btn btn-primary" href="#/mileage/new">Log a trip</a>');
  const rows = list.map((t) => item([t.date, t.purpose || '', `${t.from || ''}${t.to ? ' → ' + t.to : ''}${t.roundTrip ? ' (round trip)' : ''}`, t.vehicle || '', ledger.tripMiles(t), ledger.mileageRate(t.date) / 100, ledger.tripDeduction(t)], { href: '#/mileage', depth: 0 }));
  rows.push(total(['Total', '', '', '', sum(list, ledger.tripMiles), null, sum(list, ledger.tripDeduction)]));
  const model = { columns: [col('Date', 'date'), col('Purpose', 'text'), col('Route', 'text'), col('Vehicle', 'text'), col('Miles', 'num'), col('Rate $/mi', 'num'), col('Deduction')], rows, flat: true, notes: ['Standard mileage method: miles × the IRS rate for the year of the trip.'] };
  return model;
}
export function runTime(p) {
  const list = store.all('timeEntries').filter((t) => t.date >= p.from && t.date <= p.to && (!p.customer || t.customerId === p.customer));
  if (!list.length) return emptyModel('No time tracked', 'No time entries in this period.', '<a class="btn btn-primary" href="#/time">Track time</a>');
  const by = p.by === 'project' ? 'projectId' : 'customerId'; const nmf = p.by === 'project' ? (id) => (id ? nm.proj(id) : 'No project') : nm.cust;
  const m = new Map(); for (const t of list) { const k = t[by] || ''; (m.get(k) || m.set(k, []).get(k)).push(t); }
  const h = (mins) => Math.round((mins / 60) * 100) / 100; const rows = []; const T = { all: 0, bill: 0, billed: 0, amt: 0 };
  for (const [k, ts] of [...m.entries()].sort((a, b) => nmf(a[0]).localeCompare(nmf(b[0])))) {
    const all = sum(ts, (t) => t.minutes), bill = sum(ts.filter((t) => t.billable), (t) => t.minutes), billed = sum(ts.filter((t) => t.billable && t.invoiceId), (t) => t.minutes);
    const amt = sum(ts.filter((t) => t.billable), (t) => Math.round((t.minutes / 60) * (t.rate || 0)));
    T.all += all; T.bill += bill; T.billed += billed; T.amt += amt;
    rows.push(item([nmf(k), h(all), h(bill), h(all - bill), h(billed), h(bill - billed), amt], { depth: 0 }));
  }
  rows.push(total(['Total', h(T.all), h(T.bill), h(T.all - T.bill), h(T.billed), h(T.bill - T.billed), T.amt]));
  return { columns: [col(p.by === 'project' ? 'Project' : 'Customer', 'text'), col('Hours', 'num'), col('Billable', 'num'), col('Non-billable', 'num'), col('Billed', 'num'), col('Unbilled', 'num'), col('Billable value')], rows };
}
export function runInventory(p) {
  const items = store.all('items').filter((i) => i.type === 'inventory'); if (!items.length) return emptyModel('No inventory items', 'Items of type inventory appear here.', '<a class="btn btn-primary" href="#/items">Go to products</a>');
  const rows = []; let tv = 0;
  const data = items.map((i) => { const q = ledger.itemQtyOnHand(i.id, p.asOf) || 0; return { i, q, v: Math.round(q * (i.cost || 0)) }; }).sort((a, b) => b.v - a.v);
  for (const d of data) { tv += d.v; rows.push(item([d.i.name, d.i.sku || '', d.q, d.i.cost || 0, d.v], { href: '#/inventory', depth: 0 })); }
  rows.push(total(['Total', '', sum(data, (d) => d.q), null, tv]));
  const gl = ledger.balance(ledger.sys('inventory').id, { asOf: p.asOf });
  return { columns: [col('Item', 'text'), col('SKU', 'text'), col('Qty on hand', 'num'), col('Unit cost'), col('Value')], rows, notes: [gl === tv ? `Matches the inventory asset on the balance sheet (${fmtMoney(gl)}).` : `Inventory asset on the balance sheet is ${fmtMoney(gl)}; difference ${fmtMoney(gl - tv)} (opening balances or adjustments).`] };
}

// ================================================================ tax reports
export function runSalesTax(p) {
  const basis = p.basis; const r = salesTaxByRate({ from: p.from, to: p.to, basis }); const pays = salesTaxPayments({ from: p.from, to: p.to });
  if (!r.rows.some((x) => x.rateId) && !pays.length) return emptyModel('No sales tax collected', 'Invoices with a sales tax rate will appear here.');
  const rows = [];
  for (const x of r.rows) rows.push(item([x.rate ? `${x.rate.name} (${x.rate.rate}%)` : 'No sales tax', x.gross, x.nonTaxable, x.taxable, x.tax], { depth: 0 }));
  rows.push(total(['Total sales and tax collected', r.total.gross, r.total.nonTaxable, r.total.taxable, r.total.tax]));
  const paid = sum(pays, (x) => x.amount);
  for (const x of pays) rows.push(item([`Payment ${fmtDate(x.date)}${x.period ? ' · ' + x.period : ''}`, null, null, null, -x.amount], { href: '#/taxes?tab=sales', depth: 0 }));
  rows.push(subtotal(['Tax payments in period', null, null, null, -paid]));
  const bal = ledger.balance(ledger.sys('salesTax').id, { asOf: p.to > todayISO() ? todayISO() : p.to });
  rows.push(total(['Sales tax payable per ledger (end of period)', null, null, null, bal]));
  return { columns: [col('Tax rate', 'text'), col('Total sales'), col('Non-taxable'), col('Taxable sales'), col('Tax collected')], rows, notes: ['Taxable sales are net of discounts. Under cash basis, tax is counted when the customer pays.'] };
}
export function run1099(p) {
  const year = Number(p.year); const c = contractorPayments(year);
  if (!c.rows.length) return emptyModel('No 1099 vendors', 'Mark vendors as 1099 contractors to track their payments.', '<a class="btn btn-primary" href="#/vendors">Go to vendors</a>');
  const rows = c.rows.map((r) => item([vendLink(r.vendor.id), r.hasTaxId ? r.vendor.taxId : '⚠ Missing', r.direct, r.card || null, r.reportable ? badgeHtml('ok', 'File 1099-NEC') : badgeHtml('muted', r.direct ? 'Under threshold' : 'No payments')], { depth: 0 }));
  rows.push(total(['Total', '', sum(c.rows, (r) => r.direct), sum(c.rows, (r) => r.card) || null, '']));
  return { columns: [col('Vendor', 'text'), col('Tax ID', 'text'), col('Paid by check / ACH / cash'), col('Paid by card'), col('Status', 'html')], rows, notes: [`${year} reporting threshold: ${fmtMoney(c.threshold, { whole: true })}. Card and third-party-network payments are excluded; the processor reports them on Form 1099-K. File by Jan 31.`] };
}
export function runSchedC(p) {
  const s = scheduleC({ from: p.from, to: p.to, basis: p.basis });
  const rows = [];
  const lineRow = (k, label, v, accts, id) => {
    const href = null;
    if (accts && accts.length) {
      rows.push(group(`${k ? 'Line ' + k + ' · ' : ''}${label}`, id, 2, { sum: [v], coll: [`${k ? 'Line ' + k + ' · ' : ''}${label}`, k, v] }));
      for (const a of accts) rows.push(item([a.account.name + (a.note ? ` (${a.note})` : ''), '', a.amount], { parent: id, href: detailHref({ account: a.account.id, from: p.from, to: p.to, basis: p.basis }) }));
      rows.push(subtotal([`Total line ${k}`, k, v], { closes: id }));
    } else rows.push(plain([label, k, v]));
  };
  rows.push(head('PART I · INCOME', 2));
  const L = (k) => s.lines.get(k);
  lineRow('1', SCHEDULE_C['1'], s.gross1, L('1')?.accounts, 'l1');
  if (s.returns2) lineRow('2', SCHEDULE_C['2'], s.returns2, L('2')?.accounts, 'l2');
  rows.push(subtotal(['Net receipts (line 3)', '3', s.net3]));
  if (s.cogs4) lineRow('4', SCHEDULE_C['4'], s.cogs4, L('4')?.accounts, 'l4');
  rows.push(subtotal(['Gross profit (line 5)', '5', s.gross5]));
  if (s.other6) lineRow('6', SCHEDULE_C['6'], s.other6, L('6')?.accounts, 'l6');
  rows.push(total(['Gross income (line 7)', '7', s.gross7]));
  rows.push(head('PART II · EXPENSES', 2));
  for (const k of EXPENSE_LINE_ORDER) { const l = L(k); if (l && l.amount) lineRow(k, SCHEDULE_C[k] || k, l.amount, l.accounts, `l${k}`); }
  rows.push(subtotal(['Total expenses (line 28)', '28', s.expenses28]));
  rows.push(subtotal(['Tentative profit (line 29)', '29', s.tentative29]));
  if (s.home30) rows.push(plain([`Business use of home (line 30)${s.simplifiedHome ? ' · simplified method' : ''}`, '30', s.home30]));
  rows.push(total(['NET PROFIT (line 31)', '31', s.net31]));
  const notes = [];
  if (s.mealsDisallowed) notes.push(`Meals are 50% deductible: ${fmtMoney(s.mealsDisallowed)} of meals was added back.`);
  if (s.excluded.length) notes.push(`Not on Schedule C: ${s.excluded.map((e) => `${e.account.name} ${fmtMoney(e.amount)} (${e.note})`).join('; ')}.`);
  notes.push(`Book net income for the period is ${fmtMoney(s.bookNet)}; the difference to line 31 is meals, home office and items reported elsewhere on Form 1040.`);
  return { columns: [col('', 'text'), col('Line', 'text'), col('Amount')], rows, notes };
}
