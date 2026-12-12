// Personal-ledger math and shared helpers. Pure functions over the store; personal
// money never touches the business books (no journal entries, no business reports).
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { tabs } from '../../core/ui.js';
import { todayISO, addMonths, addDays, endOfMonth, diffDays, monthLabel } from '../../core/util.js';

export const ASSET_KINDS = ['checking', 'savings', 'cash', 'investment', 'retirement', 'property', 'vehicle', 'other'];
export const DEBT_KINDS = ['credit', 'loan', 'mortgage'];
export const VALUED_KINDS = ['investment', 'retirement', 'property', 'vehicle'];
export const CASH_KINDS = ['checking', 'savings', 'cash'];
export const INVEST_KINDS = ['investment', 'retirement'];

export const KIND_LABEL = {
  checking: 'Checking', savings: 'Savings', cash: 'Cash', credit: 'Credit card', investment: 'Brokerage',
  retirement: 'Retirement (IRA, 401k, SEP, HSA)', loan: 'Loan', mortgage: 'Mortgage', property: 'Property',
  vehicle: 'Vehicle', other: 'Other asset',
};
export const KIND_OPTIONS = [
  ...ASSET_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k], group: 'Assets' })),
  ...DEBT_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k], group: 'Debts' })),
];
export const DEFAULT_GROUPS = ['Housing', 'Food', 'Transport', 'Utilities', 'Health', 'Subscriptions', 'Shopping', 'Fun', 'Family', 'Savings', 'Debt', 'Income', 'Other'];

export const isDebt = (a) => DEBT_KINDS.includes(a.kind);
export const isValued = (a) => VALUED_KINDS.includes(a.kind);
const included = (a) => !a.archived && a.includeInNetWorth !== false;

export const PERSONAL_TABS = [
  ['overview', 'Overview', '#/personal'],
  ['transactions', 'Transactions', '#/personal/transactions'],
  ['accounts', 'Accounts', '#/personal/accounts'],
  ['budget', 'Budget', '#/personal/budget'],
  ['goals', 'Goals', '#/personal/goals'],
  ['debts', 'Debt payoff', '#/personal/debts'],
  ['networth', 'Net worth', '#/personal/networth'],
  ['subscriptions', 'Subscriptions', '#/personal/subscriptions'],
];
export function personalTabs(active) {
  return tabs(PERSONAL_TABS.map(([id, label]) => ({ id, label })), active, (id) => PERSONAL_TABS.find((t) => t[0] === id)[2]);
}

// ---------------------------------------------------------------- months
export const curMonth = () => todayISO().slice(0, 7);
export const shiftMonth = (mk, n) => addMonths(mk + '-01', n).slice(0, 7);
/** Last day of a month, capped at today (so the current month reads "as of today"). */
export const monthEndAsOf = (mk) => { const e = endOfMonth(mk + '-01'); const t = todayISO(); return e > t ? t : e; };
export function monthKeys(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(shiftMonth(curMonth(), -i));
  return out;
}
export const mLabel = (mk) => monthLabel(mk);

// ---------------------------------------------------------------- accounts & balances
export function pAccounts({ archived = false } = {}) {
  return store.all('pAccounts').filter((a) => archived || !a.archived).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}
export function txnsByAccount() {
  const m = new Map();
  for (const t of store.all('pTransactions')) { if (!m.has(t.pAccountId)) m.set(t.pAccountId, []); m.get(t.pAccountId).push(t); }
  return m;
}
/**
 * Balance magnitude as of a date. Assets: opening + movements. Debts: opening (amount owed) - movements.
 * Valued kinds (investment, retirement, property, vehicle): the latest valuation on/before the date
 * replaces the opening balance, and only transactions after that valuation date apply.
 */
export function balanceAsOf(acc, asOf = todayISO(), byAcc = null) {
  const list = byAcc ? (byAcc.get(acc.id) || []) : store.where('pTransactions', (t) => t.pAccountId === acc.id);
  let base = Number(acc.openingBalance) || 0;
  let from = '';
  if (isValued(acc)) {
    let best = null;
    for (const v of store.where('pValuations', (x) => x.pAccountId === acc.id && x.date <= asOf)) {
      if (!best || v.date > best.date || (v.date === best.date && (v.createdAt || 0) >= (best.createdAt || 0))) best = v;
    }
    if (best) { base = Number(best.value) || 0; from = best.date; }
  }
  let move = 0;
  for (const t of list) if (t.date <= asOf && t.date > from) move += Number(t.amount) || 0;
  return isDebt(acc) ? base - move : base + move;
}
/** Signed contribution to net worth: assets positive, debts negative. */
export function netEffect(acc, asOf, byAcc) {
  const b = balanceAsOf(acc, asOf, byAcc);
  return isDebt(acc) ? -b : b;
}
/** Totals as of a date for accounts included in net worth. */
export function breakdown(asOf = todayISO(), byAcc = txnsByAccount()) {
  const out = { cash: 0, invest: 0, property: 0, assets: 0, debts: 0, netWorth: 0, rows: [] };
  for (const a of store.all('pAccounts')) {
    if (!included(a)) continue;
    const bal = balanceAsOf(a, asOf, byAcc);
    out.rows.push({ acc: a, balance: bal, debt: isDebt(a) });
    if (isDebt(a)) out.debts += bal;
    else {
      out.assets += bal;
      if (CASH_KINDS.includes(a.kind)) out.cash += bal;
      else if (INVEST_KINDS.includes(a.kind)) out.invest += bal;
      else out.property += bal;
    }
  }
  out.netWorth = out.assets - out.debts;
  return out;
}
export const netWorthAsOf = (asOf = todayISO(), byAcc) => breakdown(asOf, byAcc || txnsByAccount()).netWorth;
/** Monthly net worth points for the last n months (ending this month). */
export function netWorthSeries(n = 12, keys = null) {
  const byAcc = txnsByAccount();
  return (keys || monthKeys(n)).map((mk) => {
    const b = breakdown(monthEndAsOf(mk), byAcc);
    return { key: mk, label: mLabel(mk), assets: b.assets, liabilities: b.debts, net: b.netWorth };
  });
}
/** Earliest month that has any personal data (for "All" ranges). */
export function firstDataMonth() {
  let min = todayISO();
  for (const t of store.all('pTransactions')) if (t.date && t.date < min) min = t.date;
  for (const a of store.all('pAccounts')) if (a.openingDate && a.openingDate < min) min = a.openingDate;
  return min.slice(0, 7);
}

// ---------------------------------------------------------------- transactions, spending & budgets
/** A transaction split into its category parts (a plain txn is one part). Signed amounts. */
export function txnParts(t) {
  if (Array.isArray(t.splits) && t.splits.length) return t.splits.map((s) => ({ categoryId: s.categoryId || null, amount: Number(s.amount) || 0 }));
  return [{ categoryId: t.categoryId || null, amount: Number(t.amount) || 0 }];
}
let memo = { rev: -1, spend: new Map(), income: new Map() };
function computeMonth(mk) {
  const spend = new Map(), income = new Map();
  const accs = new Map(store.all('pAccounts').map((a) => [a.id, a]));
  for (const t of store.all('pTransactions')) {
    if (!t.date || t.date.slice(0, 7) !== mk || t.transferPairId) continue;
    const acc = accs.get(t.pAccountId);
    for (const p of txnParts(t)) {
      const key = p.categoryId || '';
      if (p.amount < 0) spend.set(key, (spend.get(key) || 0) - p.amount);
      else if (p.amount > 0 && !(acc && isDebt(acc))) income.set(key, (income.get(key) || 0) + p.amount);
    }
  }
  return { spend, income };
}
function monthMemo(mk) {
  const r = store.revision();
  if (memo.rev !== r) memo = { rev: r, spend: new Map(), income: new Map() };
  if (!memo.spend.has(mk)) { const c = computeMonth(mk); memo.spend.set(mk, c.spend); memo.income.set(mk, c.income); }
  return { spend: memo.spend.get(mk), income: memo.income.get(mk) };
}
/** categoryId ('' = uncategorized) -> spent cents this month (transfers excluded) */
export const spendMap = (mk) => monthMemo(mk).spend;
/** categoryId -> received cents this month (positive money, debt-side payments excluded) */
export const incomeMap = (mk) => monthMemo(mk).income;

export const budgetFor = (cat, mk) => (cat.budgets && cat.budgets[mk] != null ? Number(cat.budgets[mk]) || 0 : Number(cat.budget) || 0);
/** Budget status for a category in a month. Rollover carries prior unspent (or overspent) balance, up to 12 months back. */
export function catMonth(cat, mk) {
  const isIncome = cat.kind === 'income';
  const src = (m) => (isIncome ? incomeMap(m) : spendMap(m));
  const budgeted = budgetFor(cat, mk);
  const spent = src(mk).get(cat.id) || 0;
  let carry = 0;
  if (cat.rollover) {
    for (let i = 1; i <= 12; i++) {
      const pm = shiftMonth(mk, -i);
      carry += budgetFor(cat, pm) - (src(pm).get(cat.id) || 0);
    }
  }
  return { budgeted, spent, carry, available: budgeted + carry - spent };
}
export function categories() {
  return store.all('pCategories').slice().sort((a, b) => String(a.group || 'Other').localeCompare(String(b.group || 'Other')) || String(a.name || '').localeCompare(String(b.name || '')));
}
/** Options for field({type:'select'}) grouped by category group */
export function categoryOptions({ kind } = {}) {
  return categories().filter((c) => !kind || c.kind === kind).map((c) => ({ value: c.id, label: c.name, group: c.group || 'Other' }));
}

// ---------------------------------------------------------------- subscriptions
const FREQ = {
  weekly: { lo: 5, hi: 9, factor: 52 / 12, step: (d) => addDays(d, 7), label: 'Weekly' },
  monthly: { lo: 26, hi: 35, factor: 1, step: (d) => addMonths(d, 1), label: 'Monthly' },
  quarterly: { lo: 84, hi: 98, factor: 1 / 3, step: (d) => addMonths(d, 3), label: 'Quarterly' },
  annual: { lo: 350, hi: 380, factor: 1 / 12, step: (d) => addMonths(d, 12), label: 'Annual' },
};
export const FREQ_LABEL = Object.fromEntries(Object.entries(FREQ).map(([k, v]) => [k, v.label]));
const GENERIC = /^(pos|ach|debit|card|pmt|payment|inc|llc|www|com|purchase|recurring|online|the)$/;
export function normPayee(p) {
  return String(p || '').toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/)
    .filter((w) => w.length > 1 && !GENERIC.test(w)).slice(0, 3).join(' ');
}
export const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b); const n = s.length;
  if (!n) return 0;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
/**
 * Detect recurring charges: same normalized payee, 3+ charges, a steady weekly/monthly/quarterly/annual
 * interval, and amounts within 5% of the median. Preferences live in profile.subscriptionPrefs[key]:
 * 'subscription' (confirmed), 'cancelled', 'not' or 'ignore' (hidden).
 */
export function detectSubscriptions(today = todayISO()) {
  const prefs = store.profile().subscriptionPrefs || {};
  const groups = new Map();
  for (const t of store.all('pTransactions')) {
    if (t.transferPairId || t.linkedTransferId || !(Number(t.amount) < 0)) continue;
    const k = normPayee(t.payee);
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const out = [];
  for (const [key, all] of groups) {
    const pref = prefs[key] || null;
    if (pref === 'not' || pref === 'ignore' || all.length < 3) continue;
    const list = [...all].sort((a, b) => a.date.localeCompare(b.date));
    const amts = list.map((t) => -Number(t.amount));
    const med = median(amts);
    if (!med) continue;
    const close = amts.filter((a) => Math.abs(a - med) / med <= 0.05).length;
    if (close / amts.length < 0.8) continue;
    const gaps = [];
    for (let i = 1; i < list.length; i++) gaps.push(diffDays(list[i].date, list[i - 1].date));
    let freq = null;
    for (const name of Object.keys(FREQ)) {
      const f = FREQ[name];
      const inBand = gaps.filter((g) => g >= f.lo && g <= f.hi).length;
      if (gaps.length && inBand / gaps.length >= 0.75) { freq = name; break; }
    }
    if (!freq) continue;
    const f = FREQ[freq];
    const last = list[list.length - 1];
    const lastAmt = amts[amts.length - 1];
    const priorMed = amts.length > 2 ? median(amts.slice(0, -1)) : med;
    let next = last.date; let guard = 0;
    do { next = f.step(next); guard++; } while (next < today && guard < 60);
    const names = new Map();
    for (const t of list) names.set(t.payee, (names.get(t.payee) || 0) + 1);
    const display = [...names.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const catCount = new Map();
    for (const t of list) if (t.categoryId) catCount.set(t.categoryId, (catCount.get(t.categoryId) || 0) + 1);
    const categoryId = [...catCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const lapsed = diffDays(today, last.date) > f.hi * 2.5;
    out.push({
      key, name: String(display || key), freq, freqLabel: f.label, count: list.length,
      avg: Math.round(med), lastAmt, priceUp: list.length > 2 && lastAmt > priorMed * 1.05,
      lastDate: last.date, nextDate: lapsed ? null : next, lapsed,
      monthly: Math.round(med * f.factor), annual: Math.round(med * f.factor * 12),
      categoryId, first: list[0].date, longRunning: diffDays(today, list[0].date) >= 365,
      cancelled: pref === 'cancelled',
    });
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}

// ---------------------------------------------------------------- debt payoff simulation
/**
 * Month-by-month simulation. Interest accrues monthly at APR/12 (an estimate). Every debt gets its
 * minimum; the extra payment plus (when roll=true) freed-up minimums go to the strategy's target.
 * order: 'avalanche' (highest APR first), 'snowball' (smallest balance first), 'custom' (ids in `custom`).
 */
export function simulateDebts(debts, { extra = 0, order = 'avalanche', custom = [], roll = true, maxMonths = 600 } = {}) {
  const st = debts.filter((d) => d.balance > 0).map((d) => ({
    id: d.id, name: d.name, bal: Math.round(d.balance), rate: (Number(d.apr) || 0) / 1200,
    apr: Number(d.apr) || 0,
    min: Math.max(1, Math.round(Number(d.minPayment) || Math.max(2500, d.balance * 0.02))),
    paidAt: null, interest: 0,
  }));
  const minTotal = st.reduce((s, d) => s + d.min, 0);
  const idx = new Map(custom.map((id, i) => [id, i]));
  const ranked = (list) => {
    const arr = [...list];
    if (order === 'avalanche') arr.sort((a, b) => b.rate - a.rate || a.bal - b.bal);
    else if (order === 'snowball') arr.sort((a, b) => a.bal - b.bal);
    else arr.sort((a, b) => (idx.has(a.id) ? idx.get(a.id) : 999) - (idx.has(b.id) ? idx.get(b.id) : 999));
    return arr;
  };
  const series = [st.reduce((s, d) => s + d.bal, 0)];
  let totalInterest = 0; let m = 0;
  while (st.some((d) => d.bal > 0) && m < maxMonths) {
    m++;
    for (const d of st) if (d.bal > 0) { const i = Math.round(d.bal * d.rate); d.bal += i; d.interest += i; totalInterest += i; }
    const activeMin = st.filter((d) => d.bal > 0).reduce((s, d) => s + d.min, 0);
    let budget = (roll ? minTotal : activeMin) + extra;
    for (const d of st) if (d.bal > 0) { const p = Math.min(d.min, d.bal); d.bal -= p; budget -= p; }
    for (const d of ranked(st)) {
      if (budget <= 0) break;
      if (d.bal <= 0) continue;
      const p = Math.min(budget, d.bal); d.bal -= p; budget -= p;
    }
    for (const d of st) if (d.bal <= 0 && d.paidAt == null) d.paidAt = m;
    series.push(st.reduce((s, d) => s + Math.max(0, d.bal), 0));
  }
  const finished = st.every((d) => d.bal <= 0);
  return {
    months: m, finished, minTotal, totalInterest, series,
    payoffDate: finished ? addMonths(todayISO(), m) : null,
    payoff: [...st].sort((a, b) => (a.paidAt ?? 99999) - (b.paidAt ?? 99999)).map((d) => ({ id: d.id, name: d.name, month: d.paidAt, interest: d.interest, apr: d.apr })),
  };
}

// ---------------------------------------------------------------- goals
export function goalSaved(g, asOf = todayISO(), byAcc = null) {
  if (g.pAccountId) {
    const a = store.find('pAccounts', g.pAccountId);
    if (a) return Math.max(0, balanceAsOf(a, asOf, byAcc));
  }
  return Number(g.saved) || 0;
}
/** Average monthly money going into a goal over the last `months` months. */
export function goalContribution(g, months = 3, today = todayISO()) {
  const from = addMonths(today, -months);
  if (g.pAccountId) {
    const inflow = store.where('pTransactions', (t) => t.pAccountId === g.pAccountId && t.date > from && t.date <= today && Number(t.amount) > 0)
      .reduce((s, t) => s + Number(t.amount), 0);
    return Math.round(inflow / months);
  }
  const got = (g.contributions || []).filter((c) => c.date > from && c.date <= today).reduce((s, c) => s + (Number(c.amount) || 0), 0);
  return Math.round(got / months);
}
export function goalStatus(g, today = todayISO()) {
  const byAcc = txnsByAccount();
  const saved = goalSaved(g, today, byAcc);
  const target = Number(g.target) || 0;
  const remaining = Math.max(0, target - saved);
  const pct = target ? Math.min(1, saved / target) : 0;
  let months = null; let required = null;
  if (g.targetDate) { months = Math.max(1, diffDays(g.targetDate, today) / 30.44); required = remaining / months; }
  const contrib = goalContribution(g, 3, today);
  let status;
  if (remaining <= 0) status = 'complete';
  else if (required != null) status = contrib >= required ? 'on_track' : 'behind';
  else status = contrib > 0 ? 'on_track' : 'behind';
  return { saved, target, remaining, pct, required: required == null ? null : Math.ceil(required), months, contrib, status };
}

// ---------------------------------------------------------------- misc
export function debtAccounts() {
  return pAccounts().filter(isDebt);
}
/** Business net income for a year (read-only tie-in to the business books). */
export function businessNetIncome(from, to) {
  try { return ledger.profitAndLoss({ from, to }).totals.netIncome; } catch { return null; }
}
