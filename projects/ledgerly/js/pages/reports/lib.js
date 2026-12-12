// Shared helpers for the Reports + Tax Center pages: date math, drill-down links,
// posting indexes, sales facts, Schedule C and 1099 calculations.
// Read-only over the store. Posting rules live in js/core/ledger.js; nothing is re-posted here.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { sum, addDays, addMonths, startOfMonth, endOfMonth, diffDays, todayISO, monthKey, monthLabel, startOfQuarter, endOfQuarter, parseISO, toISO } from '../../core/util.js';

export const ALL_FROM = '1900-01-01';
export const ALL_TO = '2999-12-31';
export const isAll = (r) => r.from <= '1901-01-01' || r.to >= '2998-01-01';

// ---------------------------------------------------------------- names
const nameIn = (col, id, fb = '—') => { const r = store.find(col, id); return r ? (r.name || r.number || fb) : fb; };
export const nm = {
  cust: (id) => nameIn('customers', id),
  vend: (id) => nameIn('vendors', id),
  proj: (id) => nameIn('projects', id),
  cls: (id) => nameIn('classes', id),
  item: (id) => nameIn('items', id),
  acct: (id) => ledger.accountName(id),
  contact: (type, id) => (type === 'customer' ? nameIn('customers', id) : type === 'vendor' ? nameIn('vendors', id) : '—'),
};

// ---------------------------------------------------------------- links
/** Route for a source document */
export function docRoute(col, id) {
  switch (col) {
    case 'invoices': return `#/invoices/${id}`;
    case 'estimates': return `#/estimates/${id}`;
    case 'payments': return `#/payments/${id}`;
    case 'creditNotes': return `#/credit-notes/${id}`;
    case 'salesReceipts': return `#/sales-receipts/${id}`;
    case 'expenses': return `#/expenses/${id}`;
    case 'bills': return `#/bills/${id}`;
    case 'billPayments': { const b = store.find('billPayments', id)?.applications?.[0]?.billId; return b ? `#/bills/${b}` : '#/bills'; }
    case 'vendorCredits': return '#/bills';
    case 'purchaseOrders': return `#/purchase-orders/${id}`;
    case 'deposits': return `#/deposits/${id}`;
    case 'transfers': return `#/transfers/${id}/edit`;
    case 'journalEntries': return `#/journal/${id}`;
    case 'taxPayments': return '#/taxes';
    case 'mileage': return '#/mileage';
    case 'fixedAssets': return '#/fixed-assets';
    case 'inventoryAdjustments': return '#/inventory';
    case 'accounts': return '#/accounts';
    case 'customers': return `#/customers/${id}`;
    case 'vendors': return `#/vendors/${id}`;
    case 'projects': return `#/projects/${id}`;
    default: return null;
  }
}
/** Link to the transaction-detail (drill-down) report */
export function detailHref(o = {}) {
  const q = new URLSearchParams();
  for (const k of ['account', 'contact', 'project', 'cls', 'accounts']) if (o[k]) q.set(k, o[k]);
  if (o.from) q.set('from', o.from);
  if (o.to) q.set('to', o.to);
  q.set('basis', o.basis || 'accrual');
  return `#/reports/quickreport?${q}`;
}
export function reportHref(id, o = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v != null && v !== '') q.set(k, v);
  const s = q.toString();
  return `#/reports/${id}${s ? '?' + s : ''}`;
}

// ---------------------------------------------------------------- dates
export function monthsBetween(from, to) { return (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + (+to.slice(5, 7) - +from.slice(5, 7)) + 1; }
const isEOM = (d) => d === endOfMonth(d);
const isSOM = (d) => d === startOfMonth(d);
/** previous period / same period last year for a {from,to} range */
export function shiftRange({ from, to }, mode) {
  if (mode === 'yoy') return { from: addMonths(from, -12), to: isEOM(to) ? endOfMonth(addMonths(to, -12)) : addMonths(to, -12) };
  if (isSOM(from) && isEOM(to)) {
    const n = monthsBetween(from, to);
    return { from: addMonths(from, -n), to: endOfMonth(addMonths(to, -n)) };
  }
  const len = diffDays(to, from) + 1;
  return { from: addDays(from, -len), to: addDays(from, -1) };
}
/** earliest date of any income/expense posting (so "all dates" by-month doesn't start in 2000) */
export function firstActivity(basis = 'accrual') {
  const types = new Map(store.all('accounts').map((a) => [a.id, a.type]));
  let min = null;
  for (const l of ledger.postings({ basis })) { const t = types.get(l.accountId); if ((t === 'income' || t === 'expense') && (!min || l.date < min)) min = l.date; }
  return min || todayISO();
}
export function clampRange(r, basis) {
  if (!isAll(r)) return r;
  return { from: firstActivity(basis), to: todayISO() };
}
/** month columns clipped to the range: [{key,label,from,to}] */
export function monthCols(from, to) {
  const out = [];
  let k = from.slice(0, 7);
  const end = to.slice(0, 7);
  while (k <= end && out.length < 120) {
    const s = k + '-01';
    out.push({ key: k, label: monthLabel(k), from: s < from ? from : s, to: endOfMonth(s) > to ? to : endOfMonth(s) });
    k = addMonths(s, 1).slice(0, 7);
  }
  return out;
}
export function quarterCols(from, to) {
  const out = [];
  let s = startOfQuarter(from);
  while (s <= to && out.length < 60) {
    const e = endOfQuarter(s);
    const q = Math.floor((+s.slice(5, 7) - 1) / 3) + 1;
    out.push({ key: `${s.slice(0, 4)}-Q${q}`, label: `Q${q} ${s.slice(0, 4)}`, from: s < from ? from : s, to: e > to ? to : e });
    s = addMonths(s, 3);
  }
  return out;
}
export function periodText(r) {
  const f = (d) => parseISO(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  if (isAll(r)) return 'All dates';
  return `${f(r.from)} – ${f(r.to)}`;
}
export function asOfText(d) { return `As of ${parseISO(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`; }

// ---------------------------------------------------------------- posting indexes
let _ix = { rev: -1, accrual: null, cash: null };
/** Map accountId -> posting lines (date ordered) for a basis */
export function linesByAccount(basis = 'accrual') {
  const b = basis === 'cash' ? 'cash' : 'accrual';
  const rev = store.revision();
  if (_ix.rev !== rev) _ix = { rev, accrual: null, cash: null };
  if (!_ix[b]) {
    const m = new Map();
    for (const l of ledger.postings({ basis: b })) { let a = m.get(l.accountId); if (!a) m.set(l.accountId, (a = [])); a.push(l); }
    _ix[b] = m;
  }
  return _ix[b];
}
export const cashAccountIds = () => new Set(store.all('accounts').filter((a) => ['bank', 'cash', 'undeposited'].includes(a.subtype)).map((a) => a.id));
export const isPL = (a) => a && (a.type === 'income' || a.type === 'expense');
export const acctLabel = (a) => ledger.accountLabel(a);
/** signed amount in the account's normal direction */
export const normal = (acct, amount) => (ledger.isDebitNormal(acct) ? amount : -amount);

// ---------------------------------------------------------------- sales facts
/** Sales lines (ex tax, net of discount) by basis. Accrual: invoice date. Cash: as payments apply. */
export function salesFacts({ from, to, basis = 'accrual' }) {
  const out = [];
  const inR = (d) => d >= from && d <= to;
  const items = new Map(store.all('items').map((i) => [i.id, i]));
  const incomeAcct = (l) => l.accountId || items.get(l.itemId)?.incomeAccountId || 'acc_4900';
  const add = (col, doc, label, date, ratio, sign) => {
    const t = ledger.docTotals(doc);
    (doc.lines || []).forEach((l, i) => {
      const net = t.amounts[i] - (t.discParts[i] || 0);
      const amount = Math.round(net * ratio * sign);
      if (!amount && !(Number(l.qty) || 0)) return;
      out.push({ date, col, docId: doc.id, label, customerId: doc.customerId || null, projectId: doc.projectId || null, itemId: l.itemId || null, desc: l.description || '', qty: (Number(l.qty) || 0) * ratio * sign, amount, accountId: incomeAcct(l) });
    });
  };
  const live = (d) => !ledger.isVoid(d);
  if (basis === 'cash') {
    const inv = new Map(store.all('invoices').map((i) => [i.id, i]));
    for (const p of store.all('payments')) {
      if (!live(p) || !inR(p.date)) continue;
      for (const a of p.applications || []) {
        const i = inv.get(a.invoiceId); if (!i || !live(i) || i.status === 'draft') continue;
        const tot = ledger.docTotals(i).total; if (tot <= 0) continue;
        add('invoices', i, `Invoice ${i.number}`, p.date, a.amount / tot, 1);
      }
    }
    for (const cn of store.all('creditNotes')) {
      if (!live(cn) || !cn.refund?.amount) continue;
      const d = cn.refund.date || cn.date; const tot = ledger.docTotals(cn).total;
      if (inR(d) && tot > 0) add('creditNotes', cn, `Credit note ${cn.number}`, d, cn.refund.amount / tot, -1);
    }
  } else {
    for (const i of store.all('invoices')) if (live(i) && i.status !== 'draft' && inR(i.date)) add('invoices', i, `Invoice ${i.number}`, i.date, 1, 1);
    for (const cn of store.all('creditNotes')) if (live(cn) && inR(cn.date)) add('creditNotes', cn, `Credit note ${cn.number}`, cn.date, 1, -1);
  }
  for (const s of store.all('salesReceipts')) if (live(s) && inR(s.date)) add('salesReceipts', s, `Sales receipt ${s.number}`, s.date, 1, 1);
  return out;
}

/** Sales tax by tax rate: { rows:[{rate, gross, taxable, nonTaxable, tax}], total } */
export function salesTaxByRate({ from, to, basis = 'accrual' }) {
  const m = new Map();
  const get = (id) => { if (!m.has(id)) m.set(id, { rateId: id, rate: store.find('taxRates', id), gross: 0, taxable: 0, nonTaxable: 0, tax: 0, docs: [] }); return m.get(id); };
  const inR = (d) => d >= from && d <= to;
  const add = (col, doc, date, ratio, sign) => {
    const t = ledger.docTotals(doc);
    const r = get(doc.taxRateId || '');
    const net = (t.subtotal - t.discount) * ratio * sign;
    const taxable = t.taxableBase * ratio * sign;
    r.gross += net; r.taxable += taxable; r.nonTaxable += net - taxable; r.tax += t.tax * ratio * sign;
    r.docs.push({ col, id: doc.id, date });
  };
  const live = (d) => !ledger.isVoid(d);
  if (basis === 'cash') {
    const inv = new Map(store.all('invoices').map((i) => [i.id, i]));
    for (const p of store.all('payments')) {
      if (!live(p) || !inR(p.date)) continue;
      for (const a of p.applications || []) { const i = inv.get(a.invoiceId); if (!i || !live(i) || i.status === 'draft') continue; const tot = ledger.docTotals(i).total; if (tot > 0) add('invoices', i, p.date, a.amount / tot, 1); }
    }
    for (const cn of store.all('creditNotes')) { if (!live(cn) || !cn.refund?.amount) continue; const d = cn.refund.date || cn.date; const tot = ledger.docTotals(cn).total; if (inR(d) && tot > 0) add('creditNotes', cn, d, cn.refund.amount / tot, -1); }
  } else {
    for (const i of store.all('invoices')) if (live(i) && i.status !== 'draft' && inR(i.date)) add('invoices', i, i.date, 1, 1);
    for (const cn of store.all('creditNotes')) if (live(cn) && inR(cn.date)) add('creditNotes', cn, cn.date, 1, -1);
  }
  for (const s of store.all('salesReceipts')) if (live(s) && inR(s.date)) add('salesReceipts', s, s.date, 1, 1);
  const rows = [...m.values()].map((r) => ({ ...r, gross: Math.round(r.gross), taxable: Math.round(r.taxable), nonTaxable: Math.round(r.nonTaxable), tax: Math.round(r.tax) }));
  rows.sort((a, b) => (b.rateId ? 1 : 0) - (a.rateId ? 1 : 0) || b.tax - a.tax);
  const total = { gross: sum(rows, (r) => r.gross), taxable: sum(rows, (r) => r.taxable), nonTaxable: sum(rows, (r) => r.nonTaxable), tax: sum(rows, (r) => r.tax) };
  return { rows, total };
}
export function salesTaxPayments({ from, to }) {
  return store.all('taxPayments').filter((p) => p.kind === 'sales_tax' && !ledger.isVoid(p) && p.date >= from && p.date <= to);
}

// ---------------------------------------------------------------- 1099
export const threshold1099 = (year) => (Number(year) >= 2026 ? 200000 : 60000);
/** Payments to 1099 vendors in a calendar year. Card / third-party-network payments are excluded (reported on 1099-K). */
export function contractorPayments(year) {
  const from = `${year}-01-01`, to = `${year}-12-31`;
  const acctSub = (id) => ledger.account(id)?.subtype;
  const isCard = (id, method) => acctSub(id) === 'credit_card' || ['card', 'stripe', 'paypal'].includes(method);
  const m = new Map();
  const get = (v) => { if (!m.has(v.id)) m.set(v.id, { vendor: v, direct: 0, card: 0, items: [] }); return m.get(v.id); };
  const vend = (id) => store.find('vendors', id);
  for (const e of store.all('expenses')) {
    if (ledger.isVoid(e) || !e.vendorId || e.date < from || e.date > to) continue;
    const v = vend(e.vendorId); if (!v || !v.is1099) continue;
    const amt = ledger.billTotal(e); const r = get(v); const card = isCard(e.paymentAccountId, e.method);
    if (card) r.card += amt; else r.direct += amt;
    r.items.push({ col: 'expenses', id: e.id, date: e.date, label: 'Expense', method: e.method, amount: amt, card });
  }
  for (const p of store.all('billPayments')) {
    if (ledger.isVoid(p) || p.date < from || p.date > to) continue;
    const v = vend(p.vendorId); if (!v || !v.is1099) continue;
    const r = get(v); const card = isCard(p.paymentAccountId, p.method);
    if (card) r.card += p.amount; else r.direct += p.amount;
    r.items.push({ col: 'billPayments', id: p.id, date: p.date, label: 'Bill payment', method: p.method, amount: p.amount, card });
  }
  for (const v of store.all('vendors')) if (v.is1099 && !v.archived) get(v);
  const th = threshold1099(year);
  const rows = [...m.values()].map((r) => ({ ...r, threshold: th, reportable: r.direct >= th, hasTaxId: !!(r.vendor.taxId && String(r.vendor.taxId).trim()) }));
  rows.sort((a, b) => b.direct - a.direct);
  return { rows, threshold: th, year };
}

// ---------------------------------------------------------------- Schedule C
export function homeOfficeSimplified(from, to) {
  const p = store.profile();
  const ho = p.homeOffice || {};
  if (ho.method !== 'simplified') return 0;
  const sq = Math.min(Number(ho.sqft) || 0, 300);
  if (sq <= 0) return 0;
  const days = diffDays(to, from) + 1;
  const y = +from.slice(0, 4);
  const yd = (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 366 : 365;
  return Math.round(500 * sq * Math.min(1, days / yd));
}
const SCH_C_NOTE = {
  6100: 'Retirement contributions go on Form 1040 (Schedule 1), not Schedule C',
  6950: 'Reconciliation discrepancies — review before deducting',
  7000: 'Interest income is reported on Form 1040',
  7900: 'Not mapped to a Schedule C line',
};
/** Schedule C figures from the books. Amounts in cents. */
export function scheduleC({ from, to, basis = 'cash' }) {
  const pl = ledger.profitAndLoss({ from, to, basis });
  const S = pl.sections;
  const lines = new Map(); // line -> {line, accounts:[{account, amount, gross, note}], amount}
  const excluded = [];
  const put = (line, account, amount, extra = {}) => {
    if (!lines.has(line)) lines.set(line, { line, accounts: [], amount: 0 });
    const l = lines.get(line); l.accounts.push({ account, amount, ...extra }); l.amount += amount;
  };
  let mealsDisallowed = 0;
  for (const r of S.income) {
    const a = r.account;
    if (a.taxLine === '2') put('2', a, -r.amount);
    else if (a.taxLine) put(a.taxLine, a, r.amount);
    else excluded.push({ account: a, amount: r.amount, kind: 'income', note: SCH_C_NOTE[a.number] || 'Not mapped to a Schedule C line' });
  }
  for (const r of S.other_income) {
    if (r.account.taxLine) put(r.account.taxLine, r.account, r.amount);
    else excluded.push({ account: r.account, amount: r.amount, kind: 'income', note: SCH_C_NOTE[r.account.number] || 'Not mapped to a Schedule C line' });
  }
  for (const r of [...S.cogs, ...S.expense, ...S.other_expense]) {
    const a = r.account;
    if (!a.taxLine) { excluded.push({ account: a, amount: r.amount, kind: 'expense', note: SCH_C_NOTE[a.number] || 'Not mapped to a Schedule C line' }); continue; }
    if (a.systemKey === 'meals') { const ded = Math.round(r.amount * 0.5); mealsDisallowed += r.amount - ded; put(a.taxLine, a, ded, { gross: r.amount, note: '50% of meals deductible' }); }
    else put(a.taxLine, a, r.amount);
  }
  const L = (k) => lines.get(k)?.amount || 0;
  const posted30 = L('30');
  const simplified = posted30 ? 0 : homeOfficeSimplified(from, to);
  if (simplified) { lines.set('30', { line: '30', accounts: [], amount: simplified, simplified: true }); }
  const gross1 = L('1'), returns2 = L('2'), net3 = gross1 - returns2, cogs4 = L('4'), gross5 = net3 - cogs4, other6 = L('6'), gross7 = gross5 + other6;
  const expKeys = [...lines.keys()].filter((k) => !['1', '2', '4', '6', '30'].includes(k));
  const expenses28 = sum(expKeys, L);
  const tentative29 = gross7 - expenses28;
  const home30 = L('30');
  const net31 = tentative29 - home30;
  return { lines, gross1, returns2, net3, cogs4, gross5, other6, gross7, expenses28, tentative29, home30, net31, excluded, mealsDisallowed, bookNet: pl.totals.netIncome, simplifiedHome: simplified, expKeys };
}
/** ordered Schedule C expense line numbers */
export const EXPENSE_LINE_ORDER = ['8', '9', '10', '11', '13', '14', '15', '16a', '16b', '17', '18', '19', '20a', '20b', '21', '22', '23', '24a', '24b', '25', '26', '27a'];

// ---------------------------------------------------------------- misc
export function whole(n) { return Math.round(n); }
export function pctChange(cur, prev) { return prev ? (cur - prev) / Math.abs(prev) : null; }
export { sum, toISO };
