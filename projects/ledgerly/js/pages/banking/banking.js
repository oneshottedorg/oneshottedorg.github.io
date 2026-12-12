// Banking: account cards, review inbox, categorized/excluded lists, register, CSV import, simulated bank sync.
// Also exports helpers shared by the other banking/accounting pages (docRoute, rule matching, feed -> document creation).
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import {
  html, raw, esc, on, money, badge, pageHeader, kpi, emptyState, tabs, button, field, options, readForm, mountTable,
  openModal, confirmDialog, toast, menu, assertUnlocked, icon, accountOptions, vendorOptions, customerOptions, rangeControl, bindRange, readRange,
} from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, addDays, diffDays, sum, parseCSV, toCSV, download, toCents, debounce } from '../../core/util.js';

// ---------------------------------------------------------------- shared helpers
export function ensureStyle(id, css) {
  if (document.querySelector(`style[data-page="${id}"]`)) return;
  const s = document.createElement('style'); s.dataset.page = id; s.textContent = css; document.head.appendChild(s);
}

const ROUTE_OF = {
  invoices: 'invoices', estimates: 'estimates', payments: 'payments', creditNotes: 'credit-notes', salesReceipts: 'sales-receipts',
  expenses: 'expenses', bills: 'bills', vendorCredits: 'bills', purchaseOrders: 'purchase-orders', deposits: 'deposits',
  journalEntries: 'journal', fixedAssets: 'fixed-assets', mileage: 'mileage', accounts: 'accounts',
};
/** Route for the source document behind a ledger posting / register row */
export function docRoute(col, id) {
  if (col === 'transfers') return `#/transfers/${id}/edit`;
  if (col === 'taxPayments') return '#/taxes';
  if (col === 'inventoryAdjustments') return '#/inventory';
  if (col === 'billPayments') { const p = store.find('billPayments', id); const b = p?.applications?.[0]?.billId; return b ? `#/bills/${b}` : '#/bills'; }
  if (ROUTE_OF[col]) return col === 'fixedAssets' || col === 'mileage' ? `#/${ROUTE_OF[col]}` : `#/${ROUTE_OF[col]}/${id}`;
  return '#/accounts';
}
export const COL_LABEL = {
  invoices: 'Invoice', estimates: 'Estimate', payments: 'Payment', creditNotes: 'Credit note', salesReceipts: 'Sales receipt', expenses: 'Expense',
  bills: 'Bill', billPayments: 'Bill payment', vendorCredits: 'Vendor credit', deposits: 'Deposit', transfers: 'Transfer', journalEntries: 'Journal',
  taxPayments: 'Tax payment', accounts: 'Opening balance', fixedAssets: 'Depreciation', mileage: 'Mileage', inventoryAdjustments: 'Inventory adj.',
};
export const feedAccounts = () => store.all('accounts').filter((a) => !a.archived && ledger.isBankAccount(a)).sort((a, b) => (a.number || '').localeCompare(b.number || ''));
const sgnOf = (a) => (ledger.isDebitNormal(a) ? 1 : -1);

/** Cleared/reconciled keys for an account: {done:Set, progress:Set, last, inProgress} */
export function reconState(accountId) {
  const recs = store.where('reconciliations', (r) => r.accountId === accountId);
  const done = new Set(); const progress = new Set(); let last = null; let inProgress = null;
  for (const r of recs) {
    if (r.status === 'done') { (r.clearedKeys || []).forEach((k) => done.add(k)); if (!last || r.statementDate > last.statementDate || (r.statementDate === last.statementDate && (r.completedAt || 0) > (last.completedAt || 0))) last = r; }
    else { (r.clearedKeys || []).forEach((k) => progress.add(k)); inProgress = r; }
  }
  return { done, progress, last, inProgress };
}

// ---- rule + suggestion engine
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
export function ruleMatches(rule, tx) {
  const m = rule.match || {};
  const d = norm(tx.description); const v = norm(m.value);
  if (v) {
    if (m.op === 'equals' ? d !== v : m.op === 'starts' ? !d.startsWith(v) : !d.includes(v)) return false;
  }
  if (m.direction === 'in' && !(tx.amount > 0)) return false;
  if (m.direction === 'out' && !(tx.amount < 0)) return false;
  const abs = Math.abs(tx.amount);
  if (m.amountMin != null && m.amountMin !== '' && abs < m.amountMin) return false;
  if (m.amountMax != null && m.amountMax !== '' && abs > m.amountMax) return false;
  return !!(v || m.amountMin || m.amountMax || (m.direction && m.direction !== 'any'));
}
export const activeRules = () => store.all('bankRules').filter((r) => r.active !== false).sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
/** Suggested category for a feed row: rule -> stored suggestion -> vendor default -> history of same description */
export function suggestFor(tx) {
  for (const r of activeRules()) if (ruleMatches(r, tx)) {
    const a = r.action || {};
    return { accountId: a.accountId || null, vendorId: a.vendorId || null, customerId: a.customerId || null, memo: a.memo || '', ruleId: r.id, autoAdd: !!a.autoAdd, source: 'rule', label: `Rule: ${r.name}` };
  }
  if (tx.suggestion?.accountId) return { ...tx.suggestion, source: tx.suggestion.ruleId ? 'rule' : 'feed', label: tx.suggestion.ruleId ? 'Rule' : 'Suggested' };
  const d = norm(tx.description);
  for (const t of store.all('bankTransactions')) {
    if (t.id === tx.id || t.status !== 'added' || !t.link || norm(t.description) !== d) continue;
    const doc = store.find(t.link.col, t.link.id); const l = doc?.lines?.[0];
    if (l?.accountId && (t.amount < 0) === (tx.amount < 0)) return { accountId: l.accountId, vendorId: doc.vendorId || null, customerId: l.customerId || null, source: 'history', label: 'Seen before' };
  }
  if (tx.amount < 0) {
    for (const v of store.all('vendors')) if (!v.archived && v.defaultAccountId && v.name.length > 2 && d.includes(norm(v.name))) return { accountId: v.defaultAccountId, vendorId: v.id, source: 'vendor', label: `Vendor: ${v.name}` };
  }
  return null;
}

/** Existing, not-yet-linked documents that could be the other side of a feed row (±5 days, same amount) */
export function candidatesFor(tx) {
  const A = tx.accountId; const abs = Math.abs(tx.amount); const out = [];
  const near = (d) => Math.abs(diffDays(d, tx.date)) <= 5;
  const used = new Set(store.all('bankTransactions').filter((t) => t.link && (t.status === 'added' || t.status === 'matched')).map((t) => `${t.link.col}:${t.link.id}`));
  const add = (col, doc, label, date) => { if (!used.has(`${col}:${doc.id}`) && near(date)) out.push({ col, id: doc.id, label, date }); };
  const acct = ledger.account(A);
  const out_ = tx.amount < 0;
  // for a card (credit-normal): negative feed = charge (a credit) -> expenses; positive = payment/refund -> transfers/deposits
  if (out_) {
    for (const e of store.all('expenses')) if (!ledger.isVoid(e) && e.paymentAccountId === A && ledger.billTotal(e) === abs) add('expenses', e, `Expense · ${e.vendorId ? store.find('vendors', e.vendorId)?.name || '' : e.payee || ''}`, e.date);
    for (const p of store.all('billPayments')) if (!ledger.isVoid(p) && p.paymentAccountId === A && p.amount === abs) add('billPayments', p, `Bill payment · ${store.find('vendors', p.vendorId)?.name || ''}`, p.date);
    for (const t of store.all('transfers')) if (t.fromAccountId === A && t.amount === abs) add('transfers', t, `Transfer · ${ledger.accountName(t.toAccountId)}`, t.date);
    for (const t of store.all('taxPayments')) if (t.accountId === A && t.amount === abs) add('taxPayments', t, `Tax payment · ${t.kind.replace('_', ' ')}`, t.date);
  } else {
    for (const d of store.all('deposits')) if (!ledger.isVoid(d) && d.accountId === A && sum(d.lines, (l) => l.amount) === abs) add('deposits', d, 'Deposit', d.date);
    for (const p of store.all('payments')) if (!ledger.isVoid(p) && p.depositAccountId === A && p.amount === abs) add('payments', p, `Payment · ${store.find('customers', p.customerId)?.name || ''}`, p.date);
    for (const s of store.all('salesReceipts')) if (!ledger.isVoid(s) && s.depositAccountId === A && ledger.docTotals(s).total === abs) add('salesReceipts', s, `Sales receipt ${s.number}`, s.date);
    for (const t of store.all('transfers')) if (t.toAccountId === A && t.amount === abs) add('transfers', t, `Transfer · ${ledger.accountName(t.fromAccountId)}`, t.date);
  }
  void acct;
  return out.sort((a, b) => Math.abs(diffDays(a.date, tx.date)) - Math.abs(diffDays(b.date, tx.date))).slice(0, 3);
}

/** Create the real document for a feed row and mark it added. d: {lines:[{accountId,amount,description}], vendorId, payee, memo, customerId, billable} */
export function addFromFeed(tx, d) {
  if (!assertUnlocked(tx.date)) return false;
  const abs = Math.abs(tx.amount);
  const lines = (d.lines && d.lines.length ? d.lines : [{ accountId: d.accountId, amount: abs, description: d.memo || '' }]).map((l) => ({ ...l }));
  if (sum(lines, (l) => l.amount) !== abs || lines.some((l) => !l.accountId)) return false;
  const acct = ledger.account(tx.accountId);
  let link;
  store.transact(() => {
    if (tx.amount < 0) {
      const e = store.insert('expenses', {
        date: tx.date, vendorId: d.vendorId || null, payee: d.vendorId ? '' : (d.payee || tx.description), paymentAccountId: tx.accountId,
        method: acct?.subtype === 'credit_card' ? 'card' : 'ach', ref: '', memo: d.memo || '', fromFeedId: tx.id,
        lines: lines.map((l) => ({ accountId: l.accountId, amount: l.amount, description: l.description || d.memo || '', billable: !!d.billable && !!d.customerId, customerId: d.customerId || null })),
      }, { summary: `Expense from bank feed: ${tx.description}` });
      link = { col: 'expenses', id: e.id };
    } else {
      const dep = store.insert('deposits', {
        date: tx.date, accountId: tx.accountId, memo: d.memo || tx.description, fromFeedId: tx.id,
        lines: lines.map((l) => ({ accountId: l.accountId, amount: l.amount, customerId: d.customerId || null, description: l.description || d.payee || tx.description })),
      }, { summary: `Deposit from bank feed: ${tx.description}` });
      link = { col: 'deposits', id: dep.id };
    }
    store.update('bankTransactions', tx.id, { status: 'added', link }, { summary: `Added ${tx.description}` });
  });
  return true;
}
export function matchFeed(tx, cand) {
  store.update('bankTransactions', tx.id, { status: 'matched', link: { col: cand.col, id: cand.id } }, { summary: `Matched ${tx.description}` });
}
export function excludeFeed(tx) { store.update('bankTransactions', tx.id, { status: 'excluded', link: null }, { summary: `Excluded ${tx.description}` }); }
/** Undo an added / matched / excluded row. Removes the document if it was created from the feed. Returns true on success. */
export function undoFeed(tx) {
  if (tx.link) {
    const doc = store.find(tx.link.col, tx.link.id);
    if (tx.status === 'added' && doc && doc.fromFeedId === tx.id) {
      if (!assertUnlocked(doc.date)) return false;
      if (reconState(tx.accountId).done.has(`${tx.link.col}:${tx.link.id}`)) { toast('That transaction is already reconciled. Undo the reconciliation first.', { kind: 'danger' }); return false; }
    }
  }
  store.transact(() => {
    if (tx.link && tx.status === 'added') {
      const doc = store.find(tx.link.col, tx.link.id);
      if (doc && doc.fromFeedId === tx.id) store.remove(tx.link.col, tx.link.id, { summary: `Removed document created from feed row ${tx.description}` });
    }
    store.update('bankTransactions', tx.id, { status: 'review', link: null }, { summary: `Moved back to review: ${tx.description}` });
  });
  return true;
}
/** Apply bank rules to review rows. Auto-add rules create documents immediately. */
export function applyRules({ accountId } = {}) {
  let suggested = 0; let added = 0;
  const rows = store.where('bankTransactions', (t) => t.status === 'review' && (!accountId || t.accountId === accountId));
  for (const tx of rows) {
    const s = suggestFor(tx);
    if (!s || s.source !== 'rule') continue;
    suggested++;
    if (s.autoAdd && s.accountId && !ledger.isLocked(tx.date)) {
      if (addFromFeed(tx, { accountId: s.accountId, vendorId: s.vendorId, customerId: s.customerId, memo: s.memo, payee: tx.description })) added++;
    } else store.update('bankTransactions', tx.id, { suggestion: { accountId: s.accountId, vendorId: s.vendorId, ruleId: s.ruleId } }, { silent: true });
  }
  return { suggested, added };
}

// ---------------------------------------------------------------- page
const CSS = `
.bk-cards{display:flex;gap:12px;overflow-x:auto;padding:2px 2px 10px;margin:0 -2px 14px;scrollbar-width:thin}
.bk-card{flex:0 0 232px;padding:14px 16px;color:inherit;display:flex;flex-direction:column;gap:3px;border-top:3px solid var(--line-2);transition:border-color .12s,box-shadow .12s}
a.bk-card:hover{text-decoration:none;box-shadow:var(--shadow);border-color:var(--line-2)}
.bk-card.sel{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent) inset,var(--shadow)}
.bk-card.sel{border-top-color:var(--brass)}
.bk-card h3{font-size:13.5px;font-weight:600;display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.bk-card h3 small{font:400 11.5px var(--font-mono);color:var(--muted)}
.bk-bal{font:600 22px/1.2 var(--font-display);letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.bk-meta{font-size:12px;color:var(--muted);display:flex;justify-content:space-between;gap:6px}
.bk-meta b{font-weight:500;color:var(--ink-2)}
.bk-list{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow-sm);overflow:hidden}
.bk-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid var(--line);background:var(--surface-2)}
.bk-bar .grow{flex:1}
.bk-row{display:grid;grid-template-columns:28px 64px minmax(0,1.6fr) minmax(150px,1fr) 112px auto;gap:10px;align-items:start;padding:11px 12px;border-bottom:1px solid var(--line)}
.bk-row:last-child{border-bottom:0}
.bk-row:hover{background:var(--surface-2)}
.bk-row.autoadd{background:linear-gradient(90deg,var(--brass-soft),transparent 40%)}
.bk-date{font-size:12.5px;color:var(--muted);padding-top:2px}
.bk-desc b{font-weight:500;display:block;overflow-wrap:anywhere}
.bk-desc small{display:flex;gap:6px;flex-wrap:wrap;align-items:center;color:var(--muted);font-size:12px;margin-top:2px}
.bk-hint{display:inline-flex;gap:4px;align-items:center;padding:0 7px;border-radius:12px;background:var(--accent-soft);color:var(--accent-2);font-size:11px;font-weight:600}
.bk-hint.brass{background:var(--brass-soft);color:var(--brass)}
.bk-match{display:flex;gap:8px;align-items:center;margin-top:6px;font-size:12.5px;padding:5px 8px;border:1px dashed var(--ok);border-radius:8px;background:var(--ok-soft);color:var(--ink-2)}
.bk-match span{flex:1;min-width:0}
.bk-amt{font:500 14px var(--font-mono);text-align:right;font-variant-numeric:tabular-nums;padding-top:2px}
.bk-amt.in{color:var(--ok)}
.bk-cat select{min-height:32px;padding-top:3px;padding-bottom:3px;font-size:12.5px}
.bk-actions{display:flex;gap:6px;align-items:center;justify-content:flex-end}
.bk-more{padding:0;width:30px}
.reg-flag{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:5px;font:600 11px var(--font-mono);background:var(--surface-3);color:var(--faint)}
.reg-flag.R{background:var(--ok-soft);color:var(--ok)} .reg-flag.C{background:var(--info-soft);color:var(--info)}
.bk-split-row>*{min-width:0}.money-input{min-width:0}.money-input input{min-width:0;width:100%}.bk-split-row{display:grid;grid-template-columns:minmax(0,1.4fr) 110px minmax(0,1fr) 30px;gap:8px;margin-bottom:8px;align-items:center}
.bk-map{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
.bk-prev{max-height:230px;overflow:auto;border:1px solid var(--line);border-radius:8px;margin-top:10px}
.bk-prev table{width:100%;border-collapse:collapse;font-size:12.5px}
.bk-prev td,.bk-prev th{padding:5px 9px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}
.bk-prev th{position:sticky;top:0;background:var(--surface-2);font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
@media (max-width:760px){
 .bk-row{grid-template-columns:24px minmax(0,1fr) auto;grid-template-areas:"chk desc amt" ". cat cat" ". act act"}
 .bk-row>.bk-chk{grid-area:chk}.bk-row>.bk-desc{grid-area:desc}.bk-row>.bk-amt{grid-area:amt}.bk-row>.bk-cat{grid-area:cat}.bk-row>.bk-actions{grid-area:act;justify-content:flex-start}
 .bk-row>.bk-date{display:none}
 .bk-card{flex-basis:200px}
 .bk-split-row{grid-template-columns:1fr 100px 28px}.bk-split-row .sp-memo{display:none}
 .bk-map{grid-template-columns:1fr}
}`;

const MERCHANTS_OUT = [
  ['ADOBE *CREATIVE CLOUD', 5499, 5499], ['GITHUB INC', 400, 2100], ['SHELL OIL 5742', 3800, 6400], ['BLUE BOTTLE COFFEE', 650, 1450], ['AMAZON MKTPLACE PMTS', 1899, 11200],
  ['STAPLES 0143', 1450, 9800], ['USPS PO 0344', 890, 2400], ['SQSP* WEBSITE', 2300, 2300], ['ZOOM.US 888-799', 1599, 1599], ['UBER *TRIP', 1250, 3400],
  ['WHOLEFDS MKT #10234', 1800, 6200], ['GOOGLE *GSUITE', 1260, 1260], ['COMCAST BUSINESS', 12900, 12900], ['STATE FARM INSURANCE', 14200, 14200], ['FEDEX 9981', 1850, 5600],
];
const MERCHANTS_IN = [['ACH CREDIT CLIENT REMITTANCE', 40000, 240000], ['STRIPE TRANSFER', 18000, 160000], ['PAYPAL TRANSFER', 9000, 75000], ['ZELLE PAYMENT FROM CLIENT', 15000, 90000]];
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function simulateSync(accountIds) {
  const today = todayISO();
  const seed = [...today].reduce((a, c) => a + c.charCodeAt(0) * 31, 0) + store.all('bankTransactions').length * 97;
  const r = rng(seed); let n = 0;
  store.transact(() => {
    for (const id of accountIds) {
      const a = ledger.account(id); if (!a || a.subtype === 'cash') continue;
      const count = 3 + Math.floor(r() * 3);
      for (let i = 0; i < count; i++) {
        const inflow = a.subtype === 'bank' && r() < 0.28;
        const m = (inflow ? MERCHANTS_IN : MERCHANTS_OUT)[Math.floor(r() * (inflow ? MERCHANTS_IN : MERCHANTS_OUT).length)];
        const cents = Math.round((m[1] + r() * (m[2] - m[1])) / 100) * 100 + (r() < 0.6 ? Math.floor(r() * 99) : 0);
        const date = addDays(today, -Math.floor(r() * 3));
        const amount = inflow ? cents : -cents;
        store.insert('bankTransactions', { accountId: id, date, description: m[0], amount, status: 'review', link: null, fitid: `sim-${date}-${Math.floor(r() * 1e9)}`, source: 'feed', suggestion: null }, { silent: true });
        n++;
      }
      // mirror the most recent unlinked expense so the "Match" flow has something to show
      const linked = new Set(store.all('bankTransactions').filter((t) => t.link).map((t) => `${t.link.col}:${t.link.id}`));
      const e = [...store.all('expenses')].filter((x) => x.paymentAccountId === id && !ledger.isVoid(x) && !linked.has(`expenses:${x.id}`) && x.date <= today && !x.fromFeedId).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
      if (e && diffDays(today, e.date) < 25) {
        const name = e.vendorId ? store.find('vendors', e.vendorId)?.name : e.payee;
        const exists = store.all('bankTransactions').some((t) => t.accountId === id && t.amount === -ledger.billTotal(e) && Math.abs(diffDays(t.date, e.date)) <= 5);
        if (!exists) { store.insert('bankTransactions', { accountId: id, date: addDays(e.date, 1), description: `${(name || 'PAYMENT').toUpperCase()} PURCHASE`, amount: -ledger.billTotal(e), status: 'review', link: null, fitid: `sim-m-${e.id}`, source: 'feed', suggestion: null }, { silent: true }); n++; }
      }
    }
    store.setProfile({ lastSync: Date.now() }, { silent: true });
  });
  return n;
}

function categoryOptions(tx, selected) {
  const out = tx.amount < 0;
  const types = out ? ['expense', 'asset', 'liability', 'equity', 'income'] : ['income', 'equity', 'liability', 'asset', 'expense'];
  const skip = new Set(['bank', 'cash', 'credit_card', 'ar', 'ap', 'undeposited', 'accum_dep', 'sales_tax']);
  const list = store.all('accounts').filter((a) => !a.archived && !skip.has(a.subtype) && a.id !== tx.accountId && a.systemKey !== 'openingEquity' && a.systemKey !== 'retained')
    .sort((a, b) => types.indexOf(a.type) - types.indexOf(b.type) || (a.number || '').localeCompare(b.number || ''))
    .map((a) => ({ value: a.id, label: `${a.number} · ${a.name}`, group: { expense: 'Expenses', asset: 'Assets', liability: 'Liabilities', equity: 'Equity', income: 'Income' }[a.type] }));
  return options(list, selected);
}

export function linkInfo(tx) {
  if (!tx.link) return { label: '—', cat: '—', route: null };
  const { col, id } = tx.link; const d = store.find(col, id);
  if (!d) return { label: 'Deleted document', cat: '—', route: null };
  let cat = '—';
  if (col === 'expenses' || col === 'deposits') { const ls = d.lines || []; cat = ls.length > 1 ? `Split (${ls.length})` : ledger.accountName(ls[0]?.accountId); }
  else if (col === 'transfers') cat = `Transfer ${tx.amount < 0 ? 'to' : 'from'} ${ledger.accountName(tx.amount < 0 ? d.toAccountId : d.fromAccountId)}`;
  else if (col === 'payments') cat = 'Customer payment';
  else if (col === 'billPayments') cat = 'Bill payment';
  else if (col === 'salesReceipts') cat = 'Sales receipt';
  else if (col === 'taxPayments') cat = 'Tax payment';
  return { label: `${COL_LABEL[col] || col}${d.number ? ' ' + d.number : ''}`, cat, route: docRoute(col, id) };
}

export default {
  title: 'Banking',
  async render(el, ctx) {
    ensureStyle('banking', CSS);
    const accts = feedAccounts();
    const accId = ctx.params[0] && store.find('accounts', ctx.params[0]) ? ctx.params[0] : null;
    let tab = ['review', 'categorized', 'excluded', 'register'].includes(ctx.query.tab) ? ctx.query.tab : 'review';
    const st = { picks: {}, sel: new Set(), q: '', dir: 'all', shown: 40, tabs: tab };
    let regTable = null; let regRange = { from: '1900-01-01', to: '2999-12-31' };
    const regAcct = () => accId || accts[0]?.id;

    const reviewRows = () => store.where('bankTransactions', (t) => t.status === 'review' && (!accId || t.accountId === accId)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const feedBalance = (a) => {
      const pend = sum(store.where('bankTransactions', (t) => t.accountId === a.id && t.status === 'review'), (t) => t.amount);
      return ledger.balance(a.id) + pend * sgnOf(a);
    };

    function cardsHTML() {
      const all = store.where('bankTransactions', (t) => t.status === 'review');
      const total = all.length;
      return html`<div class="bk-cards" role="list">
        <a class="card bk-card ${!accId ? 'sel' : ''}" role="listitem" href="#/banking?tab=${tab === 'register' ? 'review' : tab}">
          <h3>All accounts</h3>
          <div class="bk-bal">${total}</div>
          <div class="bk-meta"><span>to review across ${accts.length} accounts</span></div>
          <div class="bk-meta"><span><b>${money(sum(accts.filter((a) => a.subtype !== 'credit_card'), (a) => ledger.balance(a.id)) - sum(accts.filter((a) => a.subtype === 'credit_card'), (a) => ledger.balance(a.id)))}</b> net cash</span></div>
        </a>
        ${accts.map((a) => {
          const n = all.filter((t) => t.accountId === a.id).length; const rs = reconState(a.id);
          const bal = ledger.balance(a.id); const fb = feedBalance(a);
          return html`<a class="card bk-card ${accId === a.id ? 'sel' : ''}" role="listitem" href="#/banking/${a.id}?tab=${tab}">
            <h3><span>${a.name}</span><small>${a.mask ? '••' + a.mask : a.subtype === 'credit_card' ? 'card' : a.subtype}</small></h3>
            <div class="bk-bal ${bal < 0 && a.subtype !== 'credit_card' ? 'neg' : ''}">${raw(fmtMoney(bal))}</div>
            <div class="bk-meta"><span>${a.subtype === 'credit_card' ? 'Owed (books)' : 'In books'}</span><b class="num">${raw(fmtMoney(bal))}</b></div>
            <div class="bk-meta"><span>${a.subtype === 'cash' ? 'Cash on hand' : 'Per bank'}</span><b class="num">${raw(fmtMoney(a.subtype === 'cash' ? bal : fb))}</b></div>
            <div class="bk-meta"><span>${n ? badge('review', `${n} to review`) : html`<span class="muted">All caught up</span>`}</span><span>${rs.last ? 'Reconciled ' + fmtDate(rs.last.statementDate, 'short') : 'Never reconciled'}</span></div>
          </a>`;
        })}
      </div>`;
    }

    function headHTML() {
      const a = accId ? ledger.account(accId) : null;
      return pageHeader({
        title: a ? a.name : 'Banking', eyebrow: 'Banking', subtitle: a ? `${a.subtype === 'credit_card' ? 'Credit card' : a.subtype === 'cash' ? 'Cash' : 'Bank account'}${a.mask ? ' ending ' + a.mask : ''}` : 'Review your feeds, categorize transactions, and keep the books in step with the bank.',
        actions: html`${button('Simulate bank sync', { iconName: 'refresh', act: 'sync' })}${button('Import CSV', { iconName: 'upload', act: 'import' })}${button('Reconcile', { iconName: 'check-square', kind: 'primary', href: `#/reconcile${accId ? '/' + accId : ''}` })}`,
      });
    }

    function drawAll() {
      const rv = reviewRows();
      const cnt = (s) => store.where('bankTransactions', (t) => t.status === s && (!accId || t.accountId === accId)).length;
      const base = `#/banking${accId ? '/' + accId : ''}`;
      el.innerHTML = String(html`${headHTML()}${cardsHTML()}
        ${tabs([{ id: 'review', label: 'For review', count: rv.length }, { id: 'categorized', label: 'Categorized', count: cnt('added') + cnt('matched') }, { id: 'excluded', label: 'Excluded', count: cnt('excluded') }, { id: 'register', label: 'Register' }], tab, (id) => `${base}?tab=${id}`)}
        <div id="bk-body"></div>`);
      drawBody();
    }
    function drawBody() {
      const host = el.querySelector('#bk-body'); if (!host) return;
      regTable?.destroy?.(); regTable = null;
      if (tab === 'review') drawReview(host);
      else if (tab === 'register') drawRegister(host);
      else drawDone(host, tab);
    }

    // ------------------------------------------------ review inbox
    function rowHTML(tx) {
      const s = suggestFor(tx); const cands = candidatesFor(tx);
      const pick = st.picks[tx.id] ?? s?.accountId ?? '';
      const a = ledger.account(tx.accountId);
      const out = tx.amount < 0;
      const cardPay = a?.subtype === 'credit_card' && !out;
      return html`<div class="bk-row ${s?.autoAdd ? 'autoadd' : ''}" data-id="${tx.id}">
        <label class="bk-chk"><input type="checkbox" data-sel="${tx.id}" ${st.sel.has(tx.id) ? raw('checked') : ''} aria-label="Select transaction"></label>
        <div class="bk-date">${fmtDate(tx.date, 'short')}</div>
        <div class="bk-desc"><b>${tx.description}</b>
          <small>${!accId ? html`<span>${a?.name}</span>` : ''}${tx.source === 'csv' ? html`<span class="chip">CSV</span>` : ''}${s ? html`<span class="bk-hint ${s.source === 'rule' ? 'brass' : ''}">${raw(icon(s.source === 'rule' ? 'zap' : 'sparkle', 11))}${s.label || 'Suggested'}${s.autoAdd ? ' · auto-add' : ''}</span>` : ''}${cardPay ? html`<span class="muted">Looks like a card payment</span>` : ''}</small>
          ${cands.map((c) => html`<div class="bk-match">${raw(icon('link', 14))}<span>Possible match: ${c.label} · ${fmtDate(c.date, 'short')}</span><button type="button" class="btn btn-secondary btn-sm" data-act="match" data-id="${tx.id}" data-col="${c.col}" data-doc="${c.id}">Match</button></div>`)}
        </div>
        <div class="bk-cat"><select data-pick="${tx.id}" aria-label="Category">${raw(`<option value="">${out ? 'Choose category…' : 'Choose income account…'}</option>`)}${raw(categoryOptions(tx, pick))}</select></div>
        <div class="bk-amt ${out ? 'out' : 'in'}">${raw((out ? '−' : '+') + fmtMoney(Math.abs(tx.amount)))}</div>
        <div class="bk-actions"><button type="button" class="btn btn-primary btn-sm" data-act="add" data-id="${tx.id}">Add</button><button type="button" class="btn btn-ghost btn-sm bk-more" data-act="more" data-id="${tx.id}" aria-label="More actions">${raw(icon('more', 16))}</button></div>
      </div>`;
    }
    function filteredReview() {
      let rows = reviewRows();
      if (st.dir === 'in') rows = rows.filter((t) => t.amount > 0); else if (st.dir === 'out') rows = rows.filter((t) => t.amount < 0);
      if (st.q) { const q = st.q.toLowerCase(); rows = rows.filter((t) => t.description.toLowerCase().includes(q) || String(Math.abs(t.amount) / 100).includes(q)); }
      return rows;
    }
    function drawReview(host) {
      const all = reviewRows();
      if (!all.length) {
        host.innerHTML = String(emptyState({ iconName: 'check-square', title: 'Inbox zero', text: accts.length ? 'Every bank transaction has been reviewed. Pull in more activity to see the flow again.' : 'No bank or card accounts yet.', action: html`<div class="row" style="justify-content:center">${button('Simulate bank sync', { iconName: 'refresh', act: 'sync', kind: 'primary' })}${button('Import CSV', { iconName: 'upload', act: 'import' })}</div>` }));
        return;
      }
      host.innerHTML = String(html`<div class="bk-list">
        <div class="bk-bar">
          <label class="check"><input type="checkbox" data-selall aria-label="Select all"><span class="muted small" data-selcount>Select all</span></label>
          <span class="grow"></span>
          <select data-dir style="width:auto;min-height:32px" aria-label="Direction">${raw(options([['all', 'In and out'], ['in', 'Money in'], ['out', 'Money out']], st.dir))}</select>
          <label class="search-input">${raw(icon('search', 15))}<input type="search" data-q placeholder="Search…" value="${st.q}" aria-label="Search transactions"></label>
          <button type="button" class="btn btn-secondary btn-sm" data-act="accept-sel">Accept suggested</button>
          <button type="button" class="btn btn-ghost btn-sm" data-act="exclude-sel">Exclude</button>
        </div>
        <div id="bk-rows"></div></div>`);
      drawRows();
    }
    function drawRows() {
      const host = el.querySelector('#bk-rows'); if (!host) return;
      const rows = filteredReview();
      host.innerHTML = rows.length ? String(html`${rows.slice(0, st.shown).map(rowHTML)}${rows.length > st.shown ? html`<div style="padding:12px;text-align:center"><button class="btn btn-secondary btn-sm" data-act="more-rows">Show ${Math.min(40, rows.length - st.shown)} more (${rows.length - st.shown} left)</button></div>` : ''}`) : '<div class="empty-mini">No transactions match.</div>';
      const c = el.querySelector('[data-selcount]'); if (c) c.textContent = st.sel.size ? `${st.sel.size} selected` : `${rows.length} to review`;
    }

    // ------------------------------------------------ categorized / excluded
    function drawDone(host, which) {
      const want = which === 'excluded' ? ['excluded'] : ['added', 'matched'];
      const rows = store.where('bankTransactions', (t) => want.includes(t.status) && (!accId || t.accountId === accId));
      mountTable(host, {
        rows, pageSize: 25, search: (t) => `${t.description} ${linkInfo(t).label} ${linkInfo(t).cat}`, exportName: `bank-${which}`,
        defaultSort: { key: 'date', dir: 'desc' },
        empty: html`<div class="empty-mini">${which === 'excluded' ? 'Nothing excluded.' : 'Nothing categorized yet. Add or match transactions from the review inbox.'}</div>`,
        columns: [
          { key: 'date', label: 'Date', render: (t) => fmtDate(t.date, 'short'), csv: (t) => t.date },
          { key: 'description', label: 'Description', render: (t) => html`<span class="cell-main">${t.description}</span>${!accId ? html`<span class="cell-sub">${ledger.accountName(t.accountId)}</span>` : ''}` },
          ...(which === 'excluded' ? [] : [
            { key: 'link', label: 'Posted as', hideSm: true, sort: (t) => linkInfo(t).label, csv: (t) => linkInfo(t).label, render: (t) => { const i = linkInfo(t); return i.route ? html`<a href="${i.route}">${i.label}</a>` : i.label; } },
            { key: 'cat', label: 'Category', hideSm: true, sort: (t) => linkInfo(t).cat, csv: (t) => linkInfo(t).cat, render: (t) => linkInfo(t).cat },
          ]),
          { key: 'status', label: 'Status', hideSm: true, render: (t) => badge(t.status === 'matched' ? 'matched' : t.status) },
          { key: 'amount', label: 'Amount', align: 'right', render: (t) => money(t.amount) },
          { key: 'act', label: '', sort: false, csv: false, align: 'right', render: (t) => html`<button class="btn btn-ghost btn-sm" data-act="undo" data-id="${t.id}">Undo</button>` },
        ],
      });
    }

    // ------------------------------------------------ register
    function drawRegister(host) {
      const aid = regAcct(); const a = ledger.account(aid);
      if (!a) { host.innerHTML = String(emptyState({ title: 'No account', text: 'Add a bank account in the chart of accounts.' })); return; }
      const rs = reconState(aid); const card = a.subtype === 'credit_card';
      const reg = ledger.bankRegister(aid).map((r, i) => ({ ...r, id: r.key, idx: i }));
      const flag = (r) => (rs.done.has(r.key) ? 'R' : rs.progress.has(r.key) ? 'C' : '');
      host.innerHTML = String(html`<div class="filters">${rangeControl({ preset: 'all' })}<span class="muted small">${reg.length} entries · <span class="reg-flag R">R</span> reconciled <span class="reg-flag C">C</span> cleared (reconciliation in progress)</span></div><div id="bk-reg"></div>`);
      const apply = () => reg.filter((r) => r.date >= regRange.from && r.date <= regRange.to);
      regTable = mountTable(host.querySelector('#bk-reg'), {
        rows: apply(), pageSize: 30, exportName: `register-${a.name.toLowerCase().replace(/\W+/g, '-')}`, defaultSort: { key: 'date', dir: 'desc' },
        search: (r) => `${r.label} ${r.memo || ''} ${r.contactId ? ui_name(r) : ''}`,
        rowHref: (r) => docRoute(r.col, r.docId),
        footer: (rows) => { const i = sum(rows.filter((r) => r.amount > 0), (r) => r.amount), o = sum(rows.filter((r) => r.amount < 0), (r) => -r.amount); return html`<td>Totals</td><td></td><td class="a-right">${raw(fmtMoney(i))}</td><td class="a-right">${raw(fmtMoney(o))}</td><td class="hide-sm"></td><td class="hide-sm"></td>`; },
        columns: [
          { key: 'date', label: 'Date', sort: (r) => r.date + String(r.idx).padStart(6, '0'), render: (r) => fmtDate(r.date, 'short'), csv: (r) => r.date },
          { key: 'label', label: 'Description', render: (r) => html`<span class="cell-main">${COL_LABEL[r.col] || r.col}${r.label && r.label !== COL_LABEL[r.col] ? ' · ' + r.label : ''}</span><span class="cell-sub">${ui_name(r)}${r.memo ? (ui_name(r) ? ' · ' : '') + r.memo : ''}</span>`, csv: (r) => `${r.label} ${r.memo || ''}` },
          { key: 'in', label: card ? 'Payments' : 'Money in', align: 'right', sort: (r) => (r.amount > 0 ? r.amount : 0), render: (r) => (r.amount > 0 ? money(r.amount) : ''), csv: (r) => (r.amount > 0 ? r.amount / 100 : '') },
          { key: 'out', label: card ? 'Charges' : 'Money out', align: 'right', sort: (r) => (r.amount < 0 ? -r.amount : 0), render: (r) => (r.amount < 0 ? money(-r.amount) : ''), csv: (r) => (r.amount < 0 ? -r.amount / 100 : '') },
          { key: 'running', label: 'Balance', align: 'right', hideSm: true, render: (r) => money(r.running), csv: (r) => r.running / 100 },
          { key: 'flag', label: 'R', align: 'center', hideSm: true, sort: (r) => flag(r), render: (r) => html`<span class="reg-flag ${flag(r)}">${flag(r) || '·'}</span>`, csv: (r) => flag(r) },
        ],
      });
      bindRange(host, (rg) => { regRange = rg; regTable.update(apply()); });
    }
    const ui_name = (r) => (r.contactType === 'customer' ? store.find('customers', r.contactId)?.name : r.contactType === 'vendor' ? store.find('vendors', r.contactId)?.name : '') || '';

    // ------------------------------------------------ actions
    const txOf = (id) => store.find('bankTransactions', id);
    function quickAdd(tx, accountId) {
      const s = suggestFor(tx);
      const ok = addFromFeed(tx, { accountId, vendorId: s?.vendorId, customerId: s?.customerId, memo: s?.memo || '', payee: tx.description });
      if (ok) { st.sel.delete(tx.id); toast(`Added “${tx.description}”`, { action: { label: 'Undo', onClick: () => undoFeed(store.find('bankTransactions', tx.id) || tx) } }); }
      return ok;
    }
    function openDetails(tx) {
      const s = suggestFor(tx); const out = tx.amount < 0; const pick = st.picks[tx.id] ?? s?.accountId ?? '';
      const v = store.all('vendors').find((x) => x.id === s?.vendorId);
      openModal({
        title: out ? 'Add expense' : 'Add deposit', size: 'md',
        body: html`<p class="muted small" style="margin-top:-4px">${fmtDate(tx.date)} · ${tx.description} · <b class="num">${raw(fmtMoney(Math.abs(tx.amount)))}</b> ${out ? 'out of' : 'into'} ${ledger.accountName(tx.accountId)}</p>
          <div class="form-grid">
            <div class="field span-all"><label>Category</label><select name="accountId"><option value="">Choose…</option>${raw(categoryOptions(tx, pick))}</select></div>
            ${out ? field({ label: 'Vendor', name: 'vendorId', type: 'select', options: vendorOptions(), value: v?.id || '', placeholder: '— none (use description) —' }) : ''}
            ${field({ label: out ? 'Payee (if no vendor)' : 'From', name: 'payee', value: tx.description })}
            ${field({ label: out ? 'Customer (optional)' : 'Customer (optional)', name: 'customerId', type: 'select', options: customerOptions(), value: s?.customerId || '', placeholder: '— none —' })}
            ${out ? field({ label: 'Billable to customer', name: 'billable', type: 'checkbox', value: false, cls: 'span-all' }) : ''}
            ${field({ label: 'Memo', name: 'memo', value: s?.memo || '', cls: 'span-all' })}
          </div>`,
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: out ? 'Add expense' : 'Add deposit', kind: 'primary', onClick: (root) => {
          const f = readForm(root); if (!f.accountId) { toast('Choose a category first.', { kind: 'warn' }); return false; }
          return addFromFeed(tx, { accountId: f.accountId, vendorId: f.vendorId, payee: f.payee, customerId: f.customerId, billable: f.billable, memo: f.memo }) ? undefined : false;
        } }],
      });
    }
    function openSplit(tx) {
      const abs = Math.abs(tx.amount); const s = suggestFor(tx);
      let rows = [{ accountId: st.picks[tx.id] ?? s?.accountId ?? '', amount: abs, description: '' }, { accountId: '', amount: 0, description: '' }];
      const m = openModal({
        title: 'Split transaction', size: 'md',
        body: html`<p class="muted small" style="margin-top:-4px">${tx.description} · <b class="num">${raw(fmtMoney(abs))}</b></p><div id="sp-rows"></div>
          <div class="row-between"><button type="button" class="btn btn-ghost btn-sm" data-sp="add">${raw(icon('plus', 14))}<span>Add line</span></button><div class="small" id="sp-diff"></div></div>`,
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Save split', kind: 'primary', onClick: () => {
          const used = rows.filter((r) => r.amount || r.accountId);
          if (used.some((r) => !r.accountId || !r.amount)) { toast('Every split line needs a category and an amount.', { kind: 'warn' }); return false; }
          if (sum(used, (r) => r.amount) !== abs) { toast('Split lines must add up to the transaction amount.', { kind: 'warn' }); return false; }
          return addFromFeed(tx, { lines: used, payee: tx.description, memo: '' }) ? undefined : false;
        } }],
        onMount: (root) => {
          const draw = () => {
            root.querySelector('#sp-rows').innerHTML = rows.map((r, i) => `<div class="bk-split-row" data-i="${i}"><select data-k="accountId" aria-label="Category"><option value="">Category…</option>${categoryOptions(tx, r.accountId)}</select><div class="money-input"><span>$</span><input data-k="amount" data-money="1" inputmode="decimal" value="${r.amount ? (r.amount / 100).toFixed(2) : ''}" placeholder="0.00"></div><input type="text" class="sp-memo" data-k="description" value="${esc(r.description)}" placeholder="Memo"><button type="button" class="icon-btn" data-sp="del" data-i="${i}" aria-label="Remove line">${icon('x', 15)}</button></div>`).join('');
            diff();
          };
          const diff = () => { const d = abs - sum(rows, (r) => r.amount); const e = root.querySelector('#sp-diff'); e.innerHTML = d === 0 ? '<span class="pos">Fully allocated</span>' : `<span class="${d < 0 ? 'neg' : 'muted'}">${d > 0 ? 'Left to allocate' : 'Over by'}: <b class="num">${fmtMoney(Math.abs(d))}</b></span>`; };
          root.addEventListener('input', (e) => { const t = e.target; const i = Number(t.closest('[data-i]')?.dataset.i); if (!t.dataset.k || Number.isNaN(i)) return; rows[i][t.dataset.k] = t.dataset.k === 'amount' ? toCents(t.value) : t.value; diff(); });
          root.addEventListener('change', (e) => { const t = e.target; const i = Number(t.closest('[data-i]')?.dataset.i); if (t.dataset.k === 'accountId' && !Number.isNaN(i)) rows[i].accountId = t.value; });
          root.addEventListener('click', (e) => {
            const b = e.target.closest('[data-sp]'); if (!b) return;
            if (b.dataset.sp === 'add') { rows.push({ accountId: '', amount: Math.max(0, abs - sum(rows, (r) => r.amount)), description: '' }); draw(); }
            if (b.dataset.sp === 'del') { rows.splice(Number(b.dataset.i), 1); if (!rows.length) rows.push({ accountId: '', amount: 0, description: '' }); draw(); }
          });
          draw();
        },
      });
      void m;
    }
    function openTransfer(tx) {
      const a = ledger.account(tx.accountId); const out = tx.amount < 0;
      const others = store.all('accounts').filter((x) => !x.archived && x.id !== tx.accountId && (ledger.isBankAccount(x) || ['draws', 'equity'].includes(x.subtype) && ['acc_3200', 'acc_3100'].includes(x.id) || ['other_current', 'long_term'].includes(x.subtype) && x.type !== 'income'))
        .sort((p, q) => (p.number || '').localeCompare(q.number || ''));
      const guess = a?.subtype === 'credit_card' && !out ? others.find((x) => x.subtype === 'bank') : others.find((x) => x.subtype === 'bank' || x.subtype === 'cash');
      openModal({
        title: 'Record as transfer', size: 'sm',
        body: html`<p class="muted small" style="margin-top:-4px">${tx.description} · <b class="num">${raw(fmtMoney(Math.abs(tx.amount)))}</b> ${out ? 'leaving' : 'entering'} ${a?.name}</p>
          <div class="field"><label>${out ? 'Transfer to' : 'Transfer from'}</label><select name="other">${raw(options(others.map((x) => ({ value: x.id, label: `${x.number} · ${x.name}`, group: x.type === 'equity' ? 'Owner' : 'Accounts' })), guess?.id))}</select></div>
          <p class="hint" style="margin-top:8px">Use this for credit card payments, moving money between your own accounts, owner's draws and contributions.</p>`,
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Create transfer', kind: 'primary', onClick: (root) => {
          const f = readForm(root); if (!f.other) return false; if (!assertUnlocked(tx.date)) return false;
          const other = ledger.account(f.other);
          const from = out ? tx.accountId : f.other; const to = out ? f.other : tx.accountId;
          const fa = ledger.account(from), ta = ledger.account(to);
          const kind = to === 'acc_3200' || ta?.systemKey === 'draws' ? 'draw' : fa?.systemKey === 'contrib' ? 'contribution' : ta?.subtype === 'credit_card' && fa?.subtype === 'bank' ? 'cc_payment' : 'transfer';
          let twin = null;
          store.transact(() => {
            const t = store.insert('transfers', { date: tx.date, fromAccountId: from, toAccountId: to, amount: Math.abs(tx.amount), memo: tx.description, kind, fromFeedId: tx.id }, { summary: `Transfer from bank feed: ${tx.description}` });
            store.update('bankTransactions', tx.id, { status: 'added', link: { col: 'transfers', id: t.id } }, { summary: `Transfer ${tx.description}` });
            // the other side of the transfer usually shows up in that account's feed too: link it
            twin = store.all('bankTransactions').find((o) => o.status === 'review' && o.accountId === f.other && o.amount === -tx.amount && Math.abs(diffDays(o.date, tx.date)) <= 3);
            if (twin) store.update('bankTransactions', twin.id, { status: 'matched', link: { col: 'transfers', id: t.id } }, { summary: `Matched transfer ${twin.description}` });
          });
          if (twin) toast(`Transfer created and matched to the ${other?.name} feed.`);
          return undefined;
        } }],
      });
    }
    function openRuleFrom(tx) {
      const word = tx.description.replace(/[#*].*$/, '').replace(/\b\d{3,}\b/g, '').trim().split(/\s+/).slice(0, 2).join(' ');
      const s = suggestFor(tx);
      store.insert('bankRules', { name: word || tx.description, active: true, priority: (Math.max(0, ...store.all('bankRules').map((r) => r.priority || 0)) + 1), match: { op: 'contains', value: word, direction: tx.amount < 0 ? 'out' : 'in' }, action: { accountId: st.picks[tx.id] || s?.accountId || '', autoAdd: false } }, { summary: `Rule from ${tx.description}` });
      toast('Rule created. Review and fine-tune it on the Bank rules page.', { action: { label: 'Open rules', onClick: () => ctx.navigate('#/rules') } });
    }
    async function openImport() {
      const preAcc = accId || accts.find((a) => a.subtype === 'bank')?.id || accts[0]?.id;
      let buildFn = null; let text = ''; let parsed = []; let header = true; const map = { date: 0, desc: 1, amount: 2, debit: -1, credit: -1 }; let mode = 'single'; let invert = false; let fmt = 'auto';
      const m = openModal({
        title: 'Import bank transactions (CSV)', size: 'lg',
        body: html`<div class="form-grid mb">
          ${field({ label: 'Import into', name: 'acc', type: 'select', value: preAcc, options: accts.map((a) => [a.id, a.name]) })}
          <div class="field"><label>CSV file</label><input type="file" accept=".csv,text/csv,text/plain" data-file></div>
          <div class="field span-all"><label>…or paste CSV text <button type="button" class="btn-link" data-sample style="margin-left:8px">Use sample data</button></label><textarea data-text rows="4" placeholder="Date,Description,Amount"></textarea></div></div>
          <div id="imp-map"></div><div id="imp-prev"></div>`,
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Import', kind: 'primary', onClick: (root) => {
          const rows = buildFn(root).filter((r) => r.ok && !r.dup);
          if (!rows.length) { toast('Nothing to import.', { kind: 'warn' }); return false; }
          const acc = root.querySelector('[name=acc]').value;
          store.transact(() => rows.forEach((r) => store.insert('bankTransactions', { accountId: acc, date: r.date, description: r.desc, amount: r.amount, status: 'review', link: null, fitid: r.fitid, source: 'csv', suggestion: null }, { silent: true })));
          const res = applyRules({ accountId: acc });
          toast(`Imported ${rows.length} transactions${res.added ? `, auto-added ${res.added}` : ''}.`);
          ctx.navigate(`#/banking/${acc}?tab=review`);
          return undefined;
        } }],
        onMount: (root) => {
          const hdrs = () => (header && parsed[0] ? parsed[0] : (parsed[0] || []).map((_, i) => `Column ${i + 1}`));
          const guess = () => {
            const h = hdrs().map((x) => String(x).toLowerCase());
            const find = (re) => h.findIndex((x) => re.test(x));
            const d = find(/date|posted/); map.date = d >= 0 ? d : 0;
            const de = find(/desc|memo|payee|name|detail|narr/); map.desc = de >= 0 ? de : 1;
            const am = find(/^amount|amt/); const db = find(/debit|withdraw|out/); const cr = find(/credit|deposit|in$/);
            if (am >= 0) { mode = 'single'; map.amount = am; } else if (db >= 0 && cr >= 0) { mode = 'split'; map.debit = db; map.credit = cr; } else { mode = 'single'; map.amount = Math.min(2, h.length - 1); }
          };
          const parseDate = (s) => {
            s = String(s || '').trim(); let y, mo, d, x;
            if ((x = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/))) [y, mo, d] = [x[1], x[2], x[3]];
            else if ((x = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/))) {
              const [a, b, c] = [x[1], x[2], x[3]]; y = c.length === 2 ? '20' + c : c;
              if (fmt === 'dmy' || (fmt === 'auto' && +a > 12)) [d, mo] = [a, b]; else [mo, d] = [a, b];
            } else { const t = Date.parse(s); if (Number.isNaN(t)) return null; const dt = new Date(t); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`; }
            const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            return Number.isNaN(Date.parse(iso)) || +mo > 12 || +d > 31 ? null : iso;
          };
          const build = (rt) => {
            const acc = rt.querySelector('[name=acc]').value;
            const existing = store.where('bankTransactions', (t) => t.accountId === acc);
            const seen = new Set(existing.map((t) => t.fitid).filter(Boolean)); const seen2 = new Set(existing.map((t) => `${t.date}|${t.amount}|${norm(t.description)}`));
            const body = header ? parsed.slice(1) : parsed;
            return body.map((r) => {
              const date = parseDate(r[map.date]);
              let amount = mode === 'single' ? toCents(r[map.amount]) : toCents(r[map.credit]) - Math.abs(toCents(r[map.debit]));
              if (mode === 'split' && !toCents(r[map.credit]) && toCents(r[map.debit])) amount = -Math.abs(toCents(r[map.debit]));
              if (invert) amount = -amount;
              const desc = String(r[map.desc] || '').trim();
              const ok = !!date && !!desc && amount !== 0;
              const fitid = `csv-${date}-${amount}-${[...norm(desc)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`;
              return { date, desc, amount, ok, fitid, dup: ok && (seen.has(fitid) || seen2.has(`${date}|${amount}|${norm(desc)}`)) };
            });
          };
          buildFn = build;
          const drawMap = () => {
            const cols = hdrs().map((h, i) => [i, `${i + 1}. ${h}`]); const none = [[-1, '— none —']];
            root.querySelector('#imp-map').innerHTML = parsed.length ? `<div class="bk-map">
              <label class="check"><input type="checkbox" data-hdr ${header ? 'checked' : ''}><span>First row is a header</span></label>
              <div class="field"><label>Amounts</label><select data-mode><option value="single" ${mode === 'single' ? 'selected' : ''}>One signed amount column</option><option value="split" ${mode === 'split' ? 'selected' : ''}>Separate debit / credit columns</option></select></div>
              <div class="field"><label>Date column</label><select data-map="date">${options(cols, map.date)}</select></div>
              <div class="field"><label>Description column</label><select data-map="desc">${options(cols, map.desc)}</select></div>
              ${mode === 'single' ? `<div class="field"><label>Amount column</label><select data-map="amount">${options(cols, map.amount)}</select></div>` : `<div class="field"><label>Debit (money out)</label><select data-map="debit">${options(none.concat(cols), map.debit)}</select></div><div class="field"><label>Credit (money in)</label><select data-map="credit">${options(none.concat(cols), map.credit)}</select></div>`}
              <div class="field"><label>Date format</label><select data-fmt>${options([['auto', 'Auto-detect'], ['mdy', 'MM/DD/YYYY'], ['dmy', 'DD/MM/YYYY'], ['iso', 'YYYY-MM-DD']], fmt)}</select></div>
              <label class="check"><input type="checkbox" data-inv ${invert ? 'checked' : ''}><span>Invert signs (card exports list charges as positive)</span></label></div>` : '';
            drawPrev();
          };
          const drawPrev = () => {
            const host = root.querySelector('#imp-prev');
            if (!parsed.length) { host.innerHTML = '<p class="muted small">Upload or paste a CSV to see a preview.</p>'; return; }
            const rows = build(root); const good = rows.filter((r) => r.ok && !r.dup).length; const dups = rows.filter((r) => r.dup).length; const bad = rows.filter((r) => !r.ok).length;
            host.innerHTML = `<p class="small" style="margin:12px 0 0"><b>${good}</b> new · <span class="muted">${dups} duplicates skipped · ${bad} unreadable</span></p><div class="bk-prev"><table><thead><tr><th>Date</th><th>Description</th><th style="text-align:right">Amount</th><th></th></tr></thead><tbody>${rows.slice(0, 12).map((r) => `<tr><td>${r.date ? esc(fmtDate(r.date)) : '<span class="neg">invalid</span>'}</td><td>${esc(r.desc)}</td><td class="num" style="text-align:right">${fmtMoney(r.amount)}</td><td>${r.dup ? '<span class="badge badge-muted">duplicate</span>' : r.ok ? '<span class="badge badge-ok">new</span>' : '<span class="badge badge-danger">skip</span>'}</td></tr>`).join('')}</tbody></table></div>`;
          };
          const load = (t) => { text = t; parsed = parseCSV(t.trim()); if (parsed.length) { const first = parsed[0]; header = !(first.some((c) => /^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/.test(String(c).trim()))); guess(); } drawMap(); };
          root.querySelector('[data-file]').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) { const t = await f.text(); root.querySelector('[data-text]').value = t; load(t); } });
          root.querySelector('[data-text]').addEventListener('input', debounce((e) => load(e.target.value), 200));
          root.querySelector('[name=acc]').addEventListener('change', drawPrev);
          root.querySelector('[data-sample]').addEventListener('click', () => {
            const t = todayISO(); const d = (n) => { const x = addDays(t, -n); return `${x.slice(5, 7)}/${x.slice(8)}/${x.slice(0, 4)}`; };
            const csv = ['Date,Description,Debit,Credit', `${d(1)},ADOBE *CREATIVE CLOUD,54.99,`, `${d(2)},SHELL OIL 5742,41.20,`, `${d(2)},ACH CREDIT CLIENT REMITTANCE,,1850.00`, `${d(3)},BLUE BOTTLE COFFEE,12.75,`, `${d(4)},STAPLES 0143,86.40,`, `${d(5)},USPS PO 0344,9.80,`].join('\n');
            root.querySelector('[data-text]').value = csv; load(csv);
          });
          root.addEventListener('change', (e) => {
            const t = e.target;
            if (t.dataset.hdr !== undefined) { header = t.checked; guess(); drawMap(); }
            else if (t.dataset.mode) { mode = t.value; drawMap(); }
            else if (t.dataset.map) { map[t.dataset.map] = Number(t.value); drawPrev(); }
            else if (t.dataset.fmt !== undefined) { fmt = t.value; drawPrev(); }
            else if (t.dataset.inv !== undefined) { invert = t.checked; drawPrev(); }
          });
          drawMap();
        },
      });
      void m; void text;
    }

    // ------------------------------------------------ events
    const offs = [];
  const listen = (t, f) => { el.addEventListener(t, f); offs.push(() => el.removeEventListener(t, f)); };
    const bulkRows = () => { const ids = [...st.sel]; return (ids.length ? ids.map(txOf) : filteredReview()).filter((t) => t && t.status === 'review'); };
    offs.push(on(el, 'click', '[data-act]', async (e, b) => {
      const act = b.dataset.act; const tx = b.dataset.id ? txOf(b.dataset.id) : null;
      if (act === 'sync') { const n = simulateSync(accId ? [accId] : accts.filter((a) => a.subtype !== 'cash').map((a) => a.id)); const r = applyRules({ accountId: accId || undefined }); toast(`Bank sync complete: ${n} new transactions${r.added ? `, ${r.added} auto-added by rules` : ''}.`); if (tab !== 'review') ctx.navigate(`#/banking${accId ? '/' + accId : ''}?tab=review`); }
      else if (act === 'import') openImport();
      else if (act === 'add' && tx) { const pick = st.picks[tx.id] ?? suggestFor(tx)?.accountId; if (pick) quickAdd(tx, pick); else openDetails(tx); }
      else if (act === 'match' && tx) { matchFeed(tx, { col: b.dataset.col, id: b.dataset.doc }); toast('Matched to existing transaction.'); }
      else if (act === 'undo' && tx) { if (undoFeed(tx)) toast('Moved back to review.'); }
      else if (act === 'more-rows') { st.shown += 40; drawRows(); }
      else if (act === 'more' && tx) {
        menu(b, [
          { label: 'Add with details…', iconName: 'edit', onClick: () => openDetails(tx) },
          { label: 'Split…', iconName: 'split', onClick: () => openSplit(tx) },
          { label: 'Record as transfer…', iconName: 'arrow-left-right', onClick: () => openTransfer(tx) },
          { label: 'Create rule from this', iconName: 'filter', onClick: () => openRuleFrom(tx) },
          { divider: true },
          { label: 'Exclude', iconName: 'x', onClick: () => { excludeFeed(tx); toast('Excluded.', { kind: 'info', action: { label: 'Undo', onClick: () => undoFeed(txOf(tx.id)) } }); } },
        ]);
      } else if (act === 'accept-sel') {
        let added = 0; let matched = 0;
        for (const t of bulkRows()) {
          const c = candidatesFor(t); const pick = st.picks[t.id] ?? suggestFor(t)?.accountId;
          if (c.length === 1 && !pick) { matchFeed(t, c[0]); matched++; } else if (pick && quickAddSilent(t, pick)) added++; else if (c.length === 1) { matchFeed(t, c[0]); matched++; }
        }
        st.sel.clear(); toast(added || matched ? `Accepted ${added} added, ${matched} matched.` : 'Nothing had a suggestion. Pick categories first.', { kind: added || matched ? 'ok' : 'warn' });
      } else if (act === 'exclude-sel') {
        const rows = bulkRows(); if (!rows.length) return;
        if (rows.length > 1 && !(await confirmDialog({ title: `Exclude ${rows.length} transactions?`, text: 'They will not be posted to your books. You can restore them from the Excluded tab.', confirmLabel: 'Exclude' }))) return;
        store.transact(() => rows.forEach(excludeFeed)); st.sel.clear(); toast(`Excluded ${rows.length}.`);
      }
    }));
    const quickAddSilent = (tx, accountId) => { const s = suggestFor(tx); return addFromFeed(tx, { accountId, vendorId: s?.vendorId, customerId: s?.customerId, memo: s?.memo || '', payee: tx.description }); };
    offs.push(on(el, 'change', '[data-pick]', (e, t) => { st.picks[t.dataset.pick] = t.value; }));
    offs.push(on(el, 'change', '[data-sel]', (e, t) => { t.checked ? st.sel.add(t.dataset.sel) : st.sel.delete(t.dataset.sel); const c = el.querySelector('[data-selcount]'); if (c) c.textContent = st.sel.size ? `${st.sel.size} selected` : `${filteredReview().length} to review`; }));
    offs.push(on(el, 'change', '[data-selall]', (e, t) => { const rows = filteredReview().slice(0, st.shown); rows.forEach((r) => (t.checked ? st.sel.add(r.id) : st.sel.delete(r.id))); drawRows(); }));
    offs.push(on(el, 'change', '[data-dir]', (e, t) => { st.dir = t.value; st.shown = 40; drawRows(); }));
    listen('input', (e) => { const t = e.target.closest('[data-q]'); if (t) { st.q = t.value; st.shown = 40; drawRows(); } });

    ctx.onChange(() => { drawAll(); });
    drawAll();
    return () => { offs.forEach((o) => o()); regTable?.destroy?.(); };
  },
};
