// Double-entry engine. Source documents (invoices, expenses, ...) are the truth;
// the general ledger is DERIVED from them on demand (cached per store revision + basis).
// Cash vs accrual is decided at report time: same documents, different posting rules.
//
// A posting line: { date, accountId, amount, debit, credit, col, docId, label, memo,
//                   contactId, contactType: 'customer'|'vendor'|null, projectId, classId }
// amount is signed: +debit / -credit (integer cents).
import * as store from './store.js';
import { sum, allocate, todayISO, addMonths, startOfMonth, endOfMonth, monthKey, diffDays, addDays, parseISO, toISO } from './util.js';

const DEBIT_NORMAL = { asset: true, expense: true, liability: false, equity: false, income: false };
export const isDebitNormal = (acc) => !!DEBIT_NORMAL[acc?.type];
export const BANK_SUBTYPES = ['bank', 'cash', 'credit_card'];
export const isBankAccount = (acc) => !!acc && BANK_SUBTYPES.includes(acc.subtype);
export const isVoid = (doc) => !!doc && (doc.status === 'void' || doc.void === true);

/** System account by key (see data/coa.js), e.g. sys('ar') */
export function sys(key) {
  const a = store.all('accounts').find((x) => x.systemKey === key);
  if (!a) throw new Error(`System account "${key}" missing`);
  return a;
}
export function account(id) { return store.find('accounts', id); }
export function accountName(id) { const a = account(id); return a ? a.name : '—'; }
export function accountLabel(a) { return a ? `${a.number ? a.number + ' · ' : ''}${a.name}` : '—'; }

// ---------------------------------------------------------------- document math
export function lineAmount(l) { return Math.round((Number(l.qty ?? 1) || 0) * (Number(l.rate) || 0)); }

/** Totals for invoice / estimate / credit note / sales receipt (anything with qty×rate lines) */
export function docTotals(doc) {
  const lines = doc.lines || [];
  const amounts = lines.map(lineAmount);
  const subtotal = sum(amounts);
  let discount = 0;
  const d = doc.discount;
  if (d && Number(d.value)) discount = d.type === 'percent' ? Math.round(subtotal * Number(d.value) / 100) : Math.round(Number(d.value));
  discount = Math.min(discount, Math.max(subtotal, 0));
  // discount spread across lines so taxable base is net of discount
  const discParts = allocate(discount, amounts);
  const rate = taxRateValue(doc.taxRateId);
  let taxableBase = 0;
  lines.forEach((l, i) => { if (l.taxable) taxableBase += amounts[i] - discParts[i]; });
  const tax = Math.round(taxableBase * rate / 100);
  const shipping = Math.round(Number(doc.shipping) || 0);
  const total = subtotal - discount + tax + shipping;
  return { subtotal, discount, discParts, amounts, taxableBase, taxRate: rate, tax, shipping, total };
}
/** Split `amount` across signed `weights` (e.g. income +, discount −) so signed parts sum exactly to amount. */
export function prorate(amount, weights) {
  const total = sum(weights);
  if (!total) return weights.map((_, i) => (i === 0 ? amount : 0));
  const f = amount / total;
  const out = weights.map(() => 0);
  let negSum = 0;
  weights.forEach((w, i) => { if (w < 0) { out[i] = Math.round(w * f); negSum += out[i]; } });
  const posIdx = weights.map((w, i) => (w > 0 ? i : -1)).filter((i) => i >= 0);
  const posParts = allocate(amount - negSum, posIdx.map((i) => weights[i]));
  posIdx.forEach((i, k) => { out[i] = posParts[k]; });
  return out;
}
export function taxRateValue(id) { const t = store.find('taxRates', id); return t ? Number(t.rate) || 0 : 0; }

/** Bills / expenses / vendor credits: lines are {accountId, amount} (amount in cents) */
export function billTotal(doc) { return sum(doc.lines || [], (l) => l.amount); }

function appliedTo(col, field, id, asOf) {
  let t = 0;
  for (const p of store.all(col)) {
    if (isVoid(p)) continue;
    if (asOf && p.date > asOf) continue;
    for (const a of p.applications || []) if (a[field] === id) t += a.amount;
  }
  return t;
}
export function invoicePaid(inv, asOf) { return appliedTo('payments', 'invoiceId', inv.id, asOf) + appliedTo('creditNotes', 'invoiceId', inv.id, asOf); }
export function invoiceBalance(inv, asOf) { return isVoid(inv) || inv.status === 'draft' ? 0 : docTotals(inv).total - invoicePaid(inv, asOf); }
/** draft | sent | viewed | partial | overdue | paid | void (computed, never stored except draft/sent/void) */
export function invoiceStatus(inv, today = todayISO()) {
  if (isVoid(inv)) return 'void';
  if (inv.status === 'draft') return 'draft';
  const total = docTotals(inv).total;
  const paid = invoicePaid(inv);
  if (total > 0 && paid >= total) return 'paid';
  if (total <= 0) return 'paid';
  if (inv.dueDate && inv.dueDate < today) return 'overdue';
  if (paid > 0) return 'partial';
  return inv.viewedAt ? 'viewed' : 'sent';
}
export function billPaid(b, asOf) { return appliedTo('billPayments', 'billId', b.id, asOf) + appliedTo('vendorCredits', 'billId', b.id, asOf); }
export function billBalance(b, asOf) { return isVoid(b) ? 0 : billTotal(b) - billPaid(b, asOf); }
export function billStatus(b, today = todayISO()) {
  if (isVoid(b)) return 'void';
  const total = billTotal(b); const paid = billPaid(b);
  if (paid >= total) return 'paid';
  if (b.dueDate && b.dueDate < today) return 'overdue';
  if (paid > 0) return 'partial';
  return 'open';
}
export function creditNoteTotal(cn) { return docTotals(cn).total; }
export function creditNoteRemaining(cn) {
  if (isVoid(cn)) return 0;
  return creditNoteTotal(cn) - sum(cn.applications || [], (a) => a.amount) - (cn.refund?.amount || 0);
}
export function vendorCreditRemaining(vc) { return isVoid(vc) ? 0 : billTotal(vc) - sum(vc.applications || [], (a) => a.amount); }
export function paymentUnapplied(p) { return isVoid(p) ? 0 : p.amount - sum(p.applications || [], (a) => a.amount); }
export function billPaymentUnapplied(p) { return isVoid(p) ? 0 : p.amount - sum(p.applications || [], (a) => a.amount); }

/** Customer balance owed (open invoices minus unused credits/payments) */
export function customerBalance(customerId) {
  let bal = 0;
  for (const i of store.all('invoices')) if (i.customerId === customerId) bal += invoiceBalance(i);
  for (const p of store.all('payments')) if (p.customerId === customerId) bal -= paymentUnapplied(p);
  for (const c of store.all('creditNotes')) if (c.customerId === customerId) bal -= creditNoteRemaining(c);
  return bal;
}
export function vendorBalance(vendorId) {
  let bal = 0;
  for (const b of store.all('bills')) if (b.vendorId === vendorId) bal += billBalance(b);
  for (const p of store.all('billPayments')) if (p.vendorId === vendorId) bal -= billPaymentUnapplied(p);
  for (const c of store.all('vendorCredits')) if (c.vendorId === vendorId) bal -= vendorCreditRemaining(c);
  return bal;
}
/** Payments sitting in Undeposited Funds that no deposit has picked up yet */
export function undepositedPayments() {
  const und = sys('undeposited').id;
  const used = new Set();
  for (const d of store.all('deposits')) if (!isVoid(d)) for (const l of d.lines || []) if (l.paymentId) used.add(l.paymentId);
  const out = [];
  for (const p of store.all('payments')) if (!isVoid(p) && p.depositAccountId === und && !used.has(p.id)) out.push({ col: 'payments', doc: p, amount: p.amount });
  for (const s of store.all('salesReceipts')) if (!isVoid(s) && s.depositAccountId === und && !used.has(s.id)) out.push({ col: 'salesReceipts', doc: s, amount: docTotals(s).total });
  return out;
}

// ---------------------------------------------------------------- inventory
export function itemQtyOnHand(itemId, asOf) {
  const it = store.find('items', itemId);
  if (!it || it.type !== 'inventory') return null;
  let q = Number(it.openingQty) || 0;
  const ok = (d) => !isVoid(d) && (!asOf || d.date <= asOf);
  for (const b of store.all('bills')) if (ok(b)) for (const l of b.lines || []) if (l.itemId === itemId) q += Number(l.qty) || 0;
  for (const e of store.all('expenses')) if (ok(e)) for (const l of e.lines || []) if (l.itemId === itemId) q += Number(l.qty) || 0;
  for (const i of store.all('invoices')) if (ok(i) && i.status !== 'draft') for (const l of i.lines || []) if (l.itemId === itemId) q -= Number(l.qty) || 0;
  for (const s of store.all('salesReceipts')) if (ok(s)) for (const l of s.lines || []) if (l.itemId === itemId) q -= Number(l.qty) || 0;
  for (const a of store.all('inventoryAdjustments')) if (ok(a) && a.itemId === itemId) q += Number(a.qtyChange) || 0;
  return q;
}

// ---------------------------------------------------------------- fixed assets
/** Monthly depreciation schedule [{month:'YYYY-MM', date, amount}] up to `through` (default today) */
export function depreciationSchedule(fa, through = todayISO()) {
  const out = [];
  const start = fa.inServiceDate || fa.purchaseDate;
  if (!start) return out;
  const base = Math.max(0, (fa.cost || 0) - (fa.salvage || 0));
  const stop = fa.disposed?.date && fa.disposed.date < through ? fa.disposed.date : through;
  if (fa.method === 's179') {
    const d = endOfMonth(start);
    if (d <= endOfMonth(stop)) out.push({ month: monthKey(start), date: d, amount: base });
    return out;
  }
  const n = Math.max(1, Number(fa.lifeMonths) || 60);
  const parts = allocate(base, Array(n).fill(1));
  let m = startOfMonth(start);
  for (let i = 0; i < n; i++) {
    const d = endOfMonth(m);
    if (d > endOfMonth(stop) || d > through && monthKey(d) > monthKey(through)) break;
    if (d > through) break;
    out.push({ month: monthKey(m), date: d, amount: parts[i] });
    m = addMonths(m, 1);
  }
  return out;
}
export function accumulatedDepreciation(fa, asOf = todayISO()) { return sum(depreciationSchedule(fa, asOf), (x) => x.amount); }

// ---------------------------------------------------------------- mileage
export function mileageRate(dateISO) {
  const p = store.profile();
  const y = dateISO.slice(0, 4);
  const rates = p.mileageRates || { 2024: 67, 2025: 70, 2026: 72.5 };
  return Number(rates[y] ?? rates[Object.keys(rates).sort().pop()]) || 70; // cents per mile
}
export function tripMiles(t) { return (Number(t.miles) || 0) * (t.roundTrip ? 2 : 1); }
export function tripDeduction(t) { return Math.round(tripMiles(t) * mileageRate(t.date)); }

// ---------------------------------------------------------------- posting rules
let cache = { rev: -1, accrual: null, cash: null };

/** All GL lines. opts.basis: 'accrual' (default) | 'cash' */
export function postings(opts = {}) {
  const basis = opts.basis === 'cash' ? 'cash' : 'accrual';
  const rev = store.revision();
  if (cache.rev !== rev) cache = { rev, accrual: null, cash: null };
  if (!cache[basis]) cache[basis] = build(basis);
  return cache[basis];
}

function build(basis) {
  const L = [];
  const cash = basis === 'cash';
  const S = {};
  for (const a of store.all('accounts')) if (a.systemKey) S[a.systemKey] = a.id;
  const today = todayISO();
  const push = (date, accountId, amount, meta) => {
    if (!amount || !accountId) return;
    L.push({ date, accountId, amount, debit: amount > 0 ? amount : 0, credit: amount < 0 ? -amount : 0, ...meta });
  };
  const items = new Map(store.all('items').map((i) => [i.id, i]));
  const incomeAcct = (l) => l.accountId || items.get(l.itemId)?.incomeAccountId || S.uncatIncome;

  // income side lines of a sales doc: [{accountId, amount(credit, positive)}]
  const salesCredits = (doc) => {
    const t = docTotals(doc);
    const out = [];
    (doc.lines || []).forEach((l, i) => out.push({ accountId: incomeAcct(l), amount: t.amounts[i], memo: l.description }));
    if (t.discount) out.push({ accountId: S.discounts, amount: -t.discount, memo: 'Discount' });
    if (t.tax) out.push({ accountId: S.salesTax, amount: t.tax, memo: 'Sales tax' });
    if (t.shipping) out.push({ accountId: 'acc_4050', amount: t.shipping, memo: 'Shipping' });
    return { t, out };
  };
  const cogsLines = (doc, meta) => {
    for (const l of doc.lines || []) {
      const it = items.get(l.itemId);
      if (it && it.type === 'inventory') {
        const c = Math.round((Number(l.qty) || 0) * (Number(it.cost) || 0));
        push(doc.date, it.cogsAccountId || S.cogs, c, { ...meta, memo: `COGS ${it.name}` });
        push(doc.date, S.inventory, -c, { ...meta, memo: `COGS ${it.name}` });
      }
    }
  };
  const expAcct = (l) => {
    const it = l.itemId && items.get(l.itemId);
    if (it && it.type === 'inventory') return S.inventory;
    return l.accountId || it?.expenseAccountId || S.uncatExpense;
  };

  // opening balances
  for (const a of store.all('accounts')) {
    if (!a.openingBalance) continue;
    const amt = isDebitNormal(a) ? a.openingBalance : -a.openingBalance;
    const meta = { col: 'accounts', docId: a.id, label: 'Opening balance', memo: 'Opening balance' };
    const d = a.openingDate || '2000-01-01';
    push(d, a.id, amt, meta); push(d, S.openingEquity, -amt, meta);
  }

  // invoices
  const invById = new Map();
  for (const inv of store.all('invoices')) {
    invById.set(inv.id, inv);
    if (isVoid(inv) || inv.status === 'draft') continue;
    const meta = { col: 'invoices', docId: inv.id, label: `Invoice ${inv.number}`, contactId: inv.customerId, contactType: 'customer', projectId: inv.projectId || null, classId: inv.classId || null };
    if (!cash) {
      const { t, out } = salesCredits(inv);
      push(inv.date, S.ar, t.total, meta);
      for (const c of out) push(inv.date, c.accountId, -c.amount, { ...meta, memo: c.memo });
    }
    cogsLines(inv, meta);
  }
  // customer payments
  for (const p of store.all('payments')) {
    if (isVoid(p)) continue;
    const meta = { col: 'payments', docId: p.id, label: `Payment${p.ref ? ' ' + p.ref : ''}`, contactId: p.customerId, contactType: 'customer', memo: p.memo || '' };
    push(p.date, p.depositAccountId, p.amount, meta);
    if (!cash) { push(p.date, S.ar, -p.amount, meta); continue; }
    let applied = 0;
    for (const a of p.applications || []) {
      const inv = invById.get(a.invoiceId);
      if (!inv) continue;
      applied += a.amount;
      const { t, out } = salesCredits(inv);
      if (!t.total) continue;
      const parts = prorate(a.amount, out.map((c) => c.amount));
      out.forEach((c, i) => push(p.date, c.accountId, -parts[i], { ...meta, projectId: inv.projectId || null, memo: c.memo }));
    }
    if (p.amount - applied) push(p.date, S.deposits, -(p.amount - applied), { ...meta, memo: 'Unapplied payment' });
  }
  // credit notes
  for (const cn of store.all('creditNotes')) {
    if (isVoid(cn)) continue;
    const meta = { col: 'creditNotes', docId: cn.id, label: `Credit note ${cn.number}`, contactId: cn.customerId, contactType: 'customer' };
    const { t, out } = salesCredits(cn);
    const refundAcct = (c) => (c.accountId === S.salesTax ? S.salesTax : (cn.accountId || S.refunds));
    if (!cash) {
      push(cn.date, S.ar, -t.total, meta);
      for (const c of out) push(cn.date, refundAcct(c), c.amount, { ...meta, memo: c.memo });
      if (cn.refund?.amount) {
        push(cn.refund.date || cn.date, S.ar, cn.refund.amount, { ...meta, memo: 'Refund' });
        push(cn.refund.date || cn.date, cn.refund.accountId, -cn.refund.amount, { ...meta, memo: 'Refund' });
      }
    } else if (cn.refund?.amount && t.total) {
      const parts = prorate(cn.refund.amount, out.map((c) => c.amount));
      out.forEach((c, i) => push(cn.refund.date || cn.date, refundAcct(c), parts[i], { ...meta, memo: c.memo }));
      push(cn.refund.date || cn.date, cn.refund.accountId, -cn.refund.amount, { ...meta, memo: 'Refund' });
    }
  }
  // sales receipts (paid on the spot — same on both bases)
  for (const s of store.all('salesReceipts')) {
    if (isVoid(s)) continue;
    const meta = { col: 'salesReceipts', docId: s.id, label: `Sales receipt ${s.number}`, contactId: s.customerId || null, contactType: 'customer' };
    const { t, out } = salesCredits(s);
    push(s.date, s.depositAccountId, t.total, meta);
    for (const c of out) push(s.date, c.accountId, -c.amount, { ...meta, memo: c.memo });
    cogsLines(s, meta);
  }
  // expenses (paid immediately from a bank / card)
  for (const e of store.all('expenses')) {
    if (isVoid(e)) continue;
    const meta = { col: 'expenses', docId: e.id, label: `Expense${e.ref ? ' ' + e.ref : ''}`, contactId: e.vendorId || null, contactType: e.vendorId ? 'vendor' : null, memo: e.memo || e.payee || '' };
    const total = billTotal(e);
    for (const l of e.lines || []) push(e.date, expAcct(l), l.amount, { ...meta, memo: l.description || meta.memo, projectId: l.projectId || null, classId: l.classId || null });
    push(e.date, e.paymentAccountId, -total, meta);
  }
  // bills
  const billById = new Map();
  for (const b of store.all('bills')) {
    billById.set(b.id, b);
    if (isVoid(b) || cash) continue;
    const meta = { col: 'bills', docId: b.id, label: `Bill ${b.number || ''}`.trim(), contactId: b.vendorId, contactType: 'vendor' };
    for (const l of b.lines || []) push(b.date, expAcct(l), l.amount, { ...meta, memo: l.description, projectId: l.projectId || null });
    push(b.date, S.ap, -billTotal(b), meta);
  }
  // bills under cash basis: inventory purchases still hit inventory when paid
  for (const bp of store.all('billPayments')) {
    if (isVoid(bp)) continue;
    const meta = { col: 'billPayments', docId: bp.id, label: `Bill payment${bp.ref ? ' ' + bp.ref : ''}`, contactId: bp.vendorId, contactType: 'vendor', memo: bp.memo || '' };
    push(bp.date, bp.paymentAccountId, -bp.amount, meta);
    if (!cash) { push(bp.date, S.ap, bp.amount, meta); continue; }
    let applied = 0;
    for (const a of bp.applications || []) {
      const b = billById.get(a.billId); if (!b) continue;
      applied += a.amount;
      const lines = b.lines || [];
      const parts = prorate(a.amount, lines.map((l) => l.amount));
      lines.forEach((l, i) => push(bp.date, expAcct(l), parts[i], { ...meta, memo: l.description, projectId: l.projectId || null }));
    }
    if (bp.amount - applied) push(bp.date, 'acc_1300', bp.amount - applied, { ...meta, memo: 'Unapplied bill payment' });
  }
  // vendor credits (accrual only)
  for (const vc of store.all('vendorCredits')) {
    if (isVoid(vc) || cash) continue;
    const meta = { col: 'vendorCredits', docId: vc.id, label: `Vendor credit ${vc.number || ''}`.trim(), contactId: vc.vendorId, contactType: 'vendor' };
    push(vc.date, S.ap, billTotal(vc), meta);
    for (const l of vc.lines || []) push(vc.date, expAcct(l), -l.amount, { ...meta, memo: l.description });
  }
  // bank deposits (from undeposited funds or direct lines)
  for (const d of store.all('deposits')) {
    if (isVoid(d)) continue;
    const meta = { col: 'deposits', docId: d.id, label: 'Bank deposit', memo: d.memo || '' };
    const total = sum(d.lines || [], (l) => l.amount);
    push(d.date, d.accountId, total, meta);
    for (const l of d.lines || []) push(d.date, l.paymentId ? S.undeposited : (l.accountId || S.uncatIncome), -l.amount, { ...meta, memo: l.description || meta.memo, contactId: l.customerId || null, contactType: l.customerId ? 'customer' : null });
  }
  // transfers (incl. owner draws/contributions, card payments)
  for (const t of store.all('transfers')) {
    if (isVoid(t)) continue;
    const kindLabel = { draw: "Owner's draw", contribution: 'Owner contribution', cc_payment: 'Card payment' }[t.kind] || 'Transfer';
    const meta = { col: 'transfers', docId: t.id, label: kindLabel, memo: t.memo || '' };
    push(t.date, t.toAccountId, t.amount, meta);
    push(t.date, t.fromAccountId, -t.amount, meta);
  }
  // tax payments
  for (const tp of store.all('taxPayments')) {
    if (isVoid(tp)) continue;
    const meta = { col: 'taxPayments', docId: tp.id, label: tp.kind === 'sales_tax' ? 'Sales tax payment' : `Estimated tax Q${tp.quarter || ''} ${tp.year || ''}`.trim(), memo: tp.memo || '' };
    push(tp.date, tp.kind === 'sales_tax' ? S.salesTax : S.draws, tp.amount, meta);
    push(tp.date, tp.accountId, -tp.amount, meta);
  }
  // manual journal entries
  for (const je of store.all('journalEntries')) {
    if (isVoid(je)) continue;
    const meta = { col: 'journalEntries', docId: je.id, label: `Journal ${je.number || ''}`.trim() };
    for (const l of je.lines || []) push(je.date, l.accountId, (l.debit || 0) - (l.credit || 0), { ...meta, memo: l.memo || je.memo || '', contactId: l.contactId || null, contactType: l.contactType || null, projectId: l.projectId || null });
  }
  // inventory adjustments
  for (const a of store.all('inventoryAdjustments')) {
    const it = items.get(a.itemId); if (!it) continue;
    const v = Math.round((Number(a.qtyChange) || 0) * (Number(a.unitCost ?? it.cost) || 0));
    const meta = { col: 'inventoryAdjustments', docId: a.id, label: `Inventory adj. ${it.name}`, memo: a.reason || '' };
    push(a.date, S.inventory, v, meta); push(a.date, a.accountId || S.cogs, -v, meta);
  }
  // depreciation (virtual monthly entries)
  for (const fa of store.all('fixedAssets')) {
    const meta = { col: 'fixedAssets', docId: fa.id, label: `Depreciation ${fa.name}` };
    for (const m of depreciationSchedule(fa, today)) {
      push(m.date, S.depExp, m.amount, meta); push(m.date, S.accumDep, -m.amount, meta);
    }
  }
  // standard mileage deduction (owner's personal vehicle → treated as owner contribution)
  if (store.profile().postMileage !== false) {
    for (const t of store.all('mileage')) {
      if (t.purpose && t.purpose !== 'business') continue; // commuting/medical/charity aren't business deductions
      const v = tripDeduction(t);
      const meta = { col: 'mileage', docId: t.id, label: 'Mileage', memo: t.notes || `${t.from || ''} → ${t.to || ''}`, contactId: t.customerId || null, contactType: t.customerId ? 'customer' : null, projectId: t.projectId || null };
      push(t.date, S.mileage, v, meta); push(t.date, S.contrib, -v, meta);
    }
  }
  L.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return L;
}

// ---------------------------------------------------------------- balances & reports
function inRange(l, from, to) { return (!from || l.date >= from) && (!to || l.date <= to); }

/** Map accountId -> net signed (debit-positive) activity in range */
export function activity({ from, to, basis } = {}) {
  const m = new Map();
  for (const l of postings({ basis })) if (inRange(l, from, to)) m.set(l.accountId, (m.get(l.accountId) || 0) + l.amount);
  return m;
}
/** Balance of one account as of a date, in its NORMAL sign (asset positive, liability positive...) */
export function balance(accountId, { asOf, from, basis } = {}) {
  const a = account(accountId); if (!a) return 0;
  let t = 0;
  for (const l of postings({ basis })) if (l.accountId === accountId && inRange(l, from, asOf)) t += l.amount;
  return isDebitNormal(a) ? t : -t;
}
/** Map accountId -> balance (normal sign) as of date */
export function balances({ asOf, from, basis } = {}) {
  const act = activity({ from, to: asOf, basis });
  const out = new Map();
  for (const a of store.all('accounts')) { const t = act.get(a.id) || 0; out.set(a.id, isDebitNormal(a) ? t : -t); }
  return out;
}
/** Lines for one account with running balance (normal sign). Opening balance before `from` included. */
export function register(accountId, { from, to, basis } = {}) {
  const a = account(accountId); const sgn = isDebitNormal(a) ? 1 : -1;
  let run = 0; const rows = [];
  for (const l of postings({ basis })) {
    if (l.accountId !== accountId) continue;
    if (from && l.date < from) { run += l.amount * sgn; continue; }
    if (to && l.date > to) break;
    run += l.amount * sgn;
    rows.push({ ...l, signed: l.amount * sgn, running: run });
  }
  const opening = rows.length ? rows[0].running - rows[0].signed : run;
  return { opening, rows, closing: rows.length ? rows[rows.length - 1].running : run };
}
/** Bank-style register for bank/card accounts: aggregates per document, key `${col}:${docId}` */
export function bankRegister(accountId, { to } = {}) {
  const a = account(accountId); const sgn = isDebitNormal(a) ? 1 : -1;
  const map = new Map();
  for (const l of postings()) {
    if (l.accountId !== accountId || (to && l.date > to)) continue;
    const key = `${l.col}:${l.docId}`;
    const r = map.get(key) || { key, date: l.date, col: l.col, docId: l.docId, label: l.label, memo: l.memo, contactId: l.contactId, contactType: l.contactType, amount: 0 };
    r.amount += l.amount; // debit-positive: for bank + = money in; for card + = payment
    map.set(key, r);
  }
  const rows = [...map.values()].filter((r) => r.amount !== 0).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
  let run = 0; for (const r of rows) { run += r.amount * sgn; r.running = run; }
  return rows;
}

export function trialBalance({ asOf, basis } = {}) {
  const act = activity({ to: asOf, basis });
  const rows = store.all('accounts').map((a) => { const t = act.get(a.id) || 0; return { account: a, debit: t > 0 ? t : 0, credit: t < 0 ? -t : 0 }; }).filter((r) => r.debit || r.credit);
  return { rows, debit: sum(rows, (r) => r.debit), credit: sum(rows, (r) => r.credit) };
}

/** Profit & loss. Amounts in natural sign (income +, expense +). */
export function profitAndLoss({ from, to, basis, filter } = {}) {
  const act = new Map();
  for (const l of postings({ basis })) {
    if (!inRange(l, from, to)) continue;
    if (filter && !filter(l)) continue;
    act.set(l.accountId, (act.get(l.accountId) || 0) + l.amount);
  }
  const sec = { income: [], cogs: [], expense: [], other_income: [], other_expense: [] };
  for (const a of store.all('accounts')) {
    const t = act.get(a.id); if (!t) continue;
    if (a.type === 'income') {
      const key = a.subtype === 'other_income' ? 'other_income' : 'income';
      sec[key].push({ account: a, amount: -t });
    } else if (a.type === 'expense') {
      const key = a.subtype === 'cogs' ? 'cogs' : a.subtype === 'other_expense' ? 'other_expense' : 'expense';
      sec[key].push({ account: a, amount: t });
    }
  }
  for (const k in sec) sec[k].sort((x, y) => (x.account.number || '').localeCompare(y.account.number || ''));
  const tot = (k) => sum(sec[k], (r) => r.amount);
  const income = tot('income'), cogs = tot('cogs'), expense = tot('expense'), oi = tot('other_income'), oe = tot('other_expense');
  const grossProfit = income - cogs;
  const operatingIncome = grossProfit - expense;
  return { sections: sec, totals: { income, cogs, grossProfit, expense, operatingIncome, otherIncome: oi, otherExpense: oe, netIncome: operatingIncome + oi - oe } };
}
export function netIncome(opts) { return profitAndLoss(opts).totals.netIncome; }

export function fiscalYearStart(asOf) {
  const m = Number(store.profile().fiscalYearStartMonth || 1);
  const y = +asOf.slice(0, 4); const mm = +asOf.slice(5, 7);
  const sy = mm >= m ? y : y - 1;
  return `${sy}-${String(m).padStart(2, '0')}-01`;
}

/** Balance sheet as of a date. Retained earnings & current-year earnings are computed. */
export function balanceSheet({ asOf = todayISO(), basis } = {}) {
  const bal = balances({ asOf, basis });
  const fy = fiscalYearStart(asOf);
  const ni = netIncome({ from: fy, to: asOf, basis });
  const priorNI = netIncome({ to: addDays(fy, -1), basis });
  const groups = {
    currentAssets: [], fixedAssets: [], currentLiabilities: [], longTermLiabilities: [], equity: [],
  };
  for (const a of store.all('accounts')) {
    const v = bal.get(a.id) || 0;
    if (!v && a.systemKey !== 'retained') continue;
    if (a.type === 'asset') {
      // contra (accum dep) shows as negative
      const val = a.subtype === 'accum_dep' ? v : v;
      (['fixed', 'accum_dep'].includes(a.subtype) ? groups.fixedAssets : groups.currentAssets).push({ account: a, amount: val });
    } else if (a.type === 'liability') {
      (a.subtype === 'long_term' ? groups.longTermLiabilities : groups.currentLiabilities).push({ account: a, amount: v });
    } else if (a.type === 'equity') {
      if (a.systemKey === 'retained') groups.equity.push({ account: a, amount: v + priorNI });
      else if (v) groups.equity.push({ account: a, amount: v });
    }
  }
  groups.equity.push({ account: { id: '__ni', name: 'Net Income (current year)', number: '' }, amount: ni });
  for (const k in groups) groups[k].sort((x, y) => (x.account.number || 'z').localeCompare(y.account.number || 'z'));
  const t = (k) => sum(groups[k], (r) => r.amount);
  const totalAssets = t('currentAssets') + t('fixedAssets');
  const totalLiabilities = t('currentLiabilities') + t('longTermLiabilities');
  const totalEquity = t('equity');
  return {
    asOf, groups,
    totals: { currentAssets: t('currentAssets'), fixedAssets: t('fixedAssets'), totalAssets, currentLiabilities: t('currentLiabilities'), longTermLiabilities: t('longTermLiabilities'), totalLiabilities, totalEquity, liabilitiesAndEquity: totalLiabilities + totalEquity },
    balanced: totalAssets === totalLiabilities + totalEquity,
  };
}

/** Cash on hand = sum of bank + cash + undeposited balances (credit cards excluded) */
export function cashBalance(asOf) {
  const bal = balances({ asOf });
  return sum(store.all('accounts').filter((a) => ['bank', 'cash', 'undeposited'].includes(a.subtype)), (a) => bal.get(a.id) || 0);
}

const BUCKETS = [['current', 'Current'], ['1_30', '1–30'], ['31_60', '31–60'], ['61_90', '61–90'], ['90p', '90+']];
export const AGING_BUCKETS = BUCKETS;
function bucketOf(days) { return days <= 0 ? 'current' : days <= 30 ? '1_30' : days <= 60 ? '31_60' : days <= 90 ? '61_90' : '90p'; }
/** AR aging: { rows:[{contactId, buckets:{...}, total, docs:[{doc,balance,days}]}], totals } */
export function arAging(asOf = todayISO()) {
  return aging(store.all('invoices').filter((i) => !isVoid(i) && i.status !== 'draft' && i.date <= asOf), (i) => invoiceBalance(i, asOf), 'customerId', asOf);
}
export function apAging(asOf = todayISO()) {
  return aging(store.all('bills').filter((b) => !isVoid(b) && b.date <= asOf), (b) => billBalance(b, asOf), 'vendorId', asOf);
}
function aging(docs, balFn, key, asOf) {
  const rows = new Map(); const totals = Object.fromEntries(BUCKETS.map(([k]) => [k, 0])); totals.total = 0;
  for (const d of docs) {
    const b = balFn(d); if (b <= 0) continue;
    const days = diffDays(asOf, d.dueDate || d.date);
    const bk = bucketOf(days);
    const r = rows.get(d[key]) || { contactId: d[key], buckets: Object.fromEntries(BUCKETS.map(([k]) => [k, 0])), total: 0, docs: [] };
    r.buckets[bk] += b; r.total += b; r.docs.push({ doc: d, balance: b, days, bucket: bk });
    totals[bk] += b; totals.total += b;
    rows.set(d[key], r);
  }
  return { rows: [...rows.values()].sort((a, b) => b.total - a.total), totals };
}

/** Monthly series for charts: [{month:'YYYY-MM', income, expense, net}] */
export function monthlyPL(months, basis) {
  return months.map((mk) => {
    const from = mk + '-01'; const to = endOfMonth(from);
    const t = profitAndLoss({ from, to, basis }).totals;
    return { month: mk, income: t.income + t.otherIncome, expense: t.cogs + t.expense + t.otherExpense, net: t.netIncome };
  });
}

/** Lines that hit a set of accounts for a document (for "view journal" on any doc) */
export function docPostings(col, docId, basis) { return postings({ basis }).filter((l) => l.col === col && l.docId === docId); }

/** Integrity checks used by Settings > Data health */
export function integrity() {
  const tb = trialBalance();
  const bs = balanceSheet();
  const arGL = balance(sys('ar').id);
  const arDocs = sum(store.all('invoices'), (i) => invoiceBalance(i)) - sum(store.all('payments'), paymentUnapplied) - sum(store.all('creditNotes'), creditNoteRemaining);
  const apGL = balance(sys('ap').id);
  const apDocs = sum(store.all('bills'), (b) => billBalance(b)) - sum(store.all('billPayments'), billPaymentUnapplied) - sum(store.all('vendorCredits'), vendorCreditRemaining);
  return [
    { name: 'Trial balance debits equal credits', ok: tb.debit === tb.credit, detail: `${tb.debit} vs ${tb.credit}` },
    { name: 'Balance sheet balances', ok: bs.balanced, detail: `${bs.totals.totalAssets} vs ${bs.totals.liabilitiesAndEquity}` },
    { name: 'A/R ledger matches open invoices', ok: arGL === arDocs, detail: `${arGL} vs ${arDocs}` },
    { name: 'A/P ledger matches open bills', ok: apGL === apDocs, detail: `${apGL} vs ${apDocs}` },
  ];
}

/** Lock date guard: true if a document dated `date` may be changed */
export function isLocked(date) { const ld = store.profile().lockDate; return !!(ld && date && date <= ld); }

export { parseISO, toISO };
