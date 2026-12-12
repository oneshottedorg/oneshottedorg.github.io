// Financial statements and accountant reports.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { sum, addDays, addMonths, endOfMonth, fmtDate, fmtDateTime, fmtMoney, todayISO, monthRange } from '../../core/util.js';
import { badge, accountOptions } from '../../core/ui.js';
import { barChart, donutChart, legend, chartColor } from '../../core/charts.js';
import { detailHref, reportHref, docRoute, nm, clampRange, shiftRange, monthCols, quarterCols, linesByAccount, cashAccountIds, normal, isPL, isAll, pctChange } from './lib.js';
import { col, nv, head, group, item, subtotal, total, plain, section, unionLists, addCompare, addTotalColumn, addPctOfBase } from './model.js';

const acctById = () => new Map(store.all('accounts').map((a) => [a.id, a]));
const acctName = (a) => (a.number ? `${a.number} · ${a.name}` : a.name);
const emptyModel = (title, text, action) => ({ columns: [col('')], rows: [], empty: { title, text, action } });
const badgeHtml = (s, l) => String(badge(s, l));

// ================================================================ Profit & Loss
const DIM = {
  customer: { fn: (l) => (l.contactType === 'customer' ? l.contactId : null), name: nm.cust, q: 'contact', label: 'customer' },
  project: { fn: (l) => l.projectId || null, name: nm.proj, q: 'project', label: 'project' },
  class: { fn: (l) => l.classId || null, name: nm.cls, q: 'cls', label: 'class' },
};
export function runPL(p) {
  const basis = p.basis;
  const mode = p.cols || 'total';
  const range = clampRange({ from: p.from, to: p.to }, basis);
  const compare = mode === 'total' && p.compare && p.compare !== 'none';
  let cols = []; let hasTotal = false;
  if (mode === 'total') {
    cols = [{ label: compare ? 'Current' : 'Total', ...range }];
    if (compare) cols.push({ label: p.compare === 'yoy' ? 'Previous year' : 'Previous period', ...shiftRange(range, p.compare) });
  } else if (mode === 'month') { cols = monthCols(range.from, range.to); hasTotal = true; }
  else if (mode === 'quarter') { cols = quarterCols(range.from, range.to); hasTotal = true; }
  else if (DIM[mode]) {
    const d = DIM[mode]; const A = acctById(); const keys = new Set();
    for (const l of ledger.postings({ basis })) { if (l.date < range.from || l.date > range.to || !isPL(A.get(l.accountId))) continue; keys.add(d.fn(l)); }
    const named = [...keys].filter(Boolean).sort((a, b) => d.name(a).localeCompare(d.name(b)));
    cols = named.map((k) => ({ label: d.name(k), ...range, key: k, filter: (l) => d.fn(l) === k }));
    if (keys.has(null)) cols.push({ label: 'Not specified', ...range, key: null, filter: (l) => d.fn(l) === null });
    hasTotal = true;
    if (!cols.length) return emptyModel('No activity in this period', `There is nothing to split by ${d.label}.`);
  }
  if (!cols.length) return emptyModel('No activity in this period', 'Pick a wider date range.');
  const results = cols.map((c) => ledger.profitAndLoss({ from: c.from, to: c.to, basis, filter: c.filter }));
  const sec = (k) => results.map((r) => r.sections[k]);
  const tot = (k) => results.map((r) => r.totals[k]);
  const dim = DIM[mode];
  const cellHref = (a, ci) => {
    const c = cols[ci]; if (dim && c.key == null) return null;
    return detailHref({ account: a.id, from: c.from, to: c.to, basis, ...(dim && c.key ? { [dim.q]: c.key } : {}) });
  };
  const rowHref = (a) => detailHref({ account: a.id, from: range.from, to: range.to, basis });
  const n = cols.length;
  const rows = [];
  const S = (k, label, id, tl) => section(rows, { id, label, lists: sec(k), totalLabel: tl, rowHref, cellHref });
  S('income', 'Income', 'inc', 'Total Income');
  const hasCogs = sec('cogs').some((l) => l.length);
  if (hasCogs) S('cogs', 'Cost of Goods Sold', 'cogs', 'Total Cost of Goods Sold');
  rows.push(subtotal(['Gross Profit', ...tot('grossProfit')]));
  S('expense', 'Expenses', 'exp', 'Total Expenses');
  rows.push(subtotal(['Net Operating Income', ...tot('operatingIncome')]));
  const hasOther = sec('other_income').some((l) => l.length) || sec('other_expense').some((l) => l.length);
  if (hasOther) {
    S('other_income', 'Other Income', 'oi', 'Total Other Income');
    S('other_expense', 'Other Expenses', 'oe', 'Total Other Expenses');
    rows.push(subtotal(['Net Other Income', ...results.map((r) => r.totals.otherIncome - r.totals.otherExpense)]));
  }
  rows.push(total(['Net Income', ...tot('netIncome')]));
  const model = { columns: [col('', 'text'), ...cols.map((c) => col(c.label))], rows, notes: [] };
  const incomeBase = results[0].totals.income;
  if (hasTotal) addTotalColumn(model);
  if (compare) addCompare(model);
  else if (p.pctInc && mode === 'total') addPctOfBase(model, incomeBase);
  if (mode === 'month' || mode === 'quarter') {
    const inc = tot('income'), exp = results.map((r) => r.totals.cogs + r.totals.expense + r.totals.otherExpense - r.totals.otherIncome * 0);
    if (n > 1) model.chart = `<div class="rpt-chart">${barChart({ labels: cols.map((c) => c.label), series: [{ name: 'Income', values: inc, color: 'var(--chart-1)' }, { name: 'Expenses', values: exp, color: 'var(--chart-2)' }], height: 200 })}${legend([{ name: 'Income', color: 'var(--chart-1)' }, { name: 'Expenses', color: 'var(--chart-2)' }])}</div>`;
  }
  if (basis === 'cash') model.notes.push('Cash basis: income and expenses are recognised when money moves, not when invoices and bills are dated.');
  if (isAll(p)) model.notes.push('Showing all activity in the books.');
  return model;
}

// ================================================================ Balance Sheet
export function runBS(p) {
  const basis = p.basis; const asOf = p.asOf;
  const cmp = p.compare && p.compare !== 'none';
  const dates = [asOf]; if (cmp) dates.push(p.compare === 'yoy' ? addMonths(asOf, -12) : endOfMonth(addMonths(asOf, -1)));
  const sheets = dates.map((d) => ledger.balanceSheet({ asOf: d, basis }));
  const fy = ledger.fiscalYearStart(asOf);
  const g = (k) => sheets.map((s) => s.groups[k]);
  const rowHref = (a) => (a.id === '__ni' ? reportHref('pl', { from: fy, to: asOf, basis }) : a.systemKey === 'retained' ? null : detailHref({ account: a.id, from: fy, to: asOf, basis }));
  const rows = []; const n = dates.length;
  const T = (k) => sheets.map((s) => s.totals[k]);
  rows.push(head('ASSETS', n));
  section(rows, { id: 'ca', label: 'Current Assets', lists: g('currentAssets'), totalLabel: 'Total Current Assets', rowHref, keepZero: false });
  section(rows, { id: 'fa', label: 'Fixed Assets', lists: g('fixedAssets'), totalLabel: 'Total Fixed Assets', rowHref });
  rows.push(total(['TOTAL ASSETS', ...T('totalAssets')]));
  rows.push(head('LIABILITIES AND EQUITY', n));
  section(rows, { id: 'cl', label: 'Current Liabilities', lists: g('currentLiabilities'), totalLabel: 'Total Current Liabilities', rowHref });
  section(rows, { id: 'ltl', label: 'Long-Term Liabilities', lists: g('longTermLiabilities'), totalLabel: 'Total Long-Term Liabilities', rowHref });
  rows.push(subtotal(['Total Liabilities', ...T('totalLiabilities')]));
  section(rows, { id: 'eq', label: "Owner's Equity", lists: g('equity'), totalLabel: "Total Owner's Equity", rowHref, keepZero: true });
  rows.push(total(['TOTAL LIABILITIES AND EQUITY', ...T('liabilitiesAndEquity')]));
  const model = { columns: [col('', 'text'), ...dates.map((d, i) => col(fmtDate(d)))], rows, notes: [] };
  if (cmp) addCompare(model);
  const bad = sheets.find((s) => !s.balanced);
  if (bad) model.banner = { kind: 'danger', text: `Out of balance as of ${fmtDate(bad.asOf)}: assets ${fmtMoney(bad.totals.totalAssets)} vs liabilities and equity ${fmtMoney(bad.totals.liabilitiesAndEquity)}.` };
  if (basis === 'cash') model.notes.push('Cash basis balance sheet: receivables and payables are not recorded.');
  return model;
}

// ================================================================ Cash flow
export function runCF(p) {
  const basis = p.basis;
  const range = clampRange({ from: p.from, to: p.to }, basis);
  const start = addDays(range.from, -1);
  const end = ledger.balances({ asOf: range.to, basis }); const beg = ledger.balances({ asOf: start, basis });
  const cash = cashAccountIds();
  const ni = ledger.netIncome({ from: range.from, to: range.to, basis });
  const adj = [], inv = [], fin = [];
  const link = (a) => detailHref({ account: a.id, from: range.from, to: range.to, basis });
  for (const a of store.all('accounts')) {
    if (cash.has(a.id) || isPL(a)) continue;
    const d = (end.get(a.id) || 0) - (beg.get(a.id) || 0);
    if (!d) continue;
    const eff = a.type === 'asset' ? -d : d;
    const line = { a, eff };
    if (a.subtype === 'accum_dep') adj.unshift({ ...line, label: 'Depreciation' });
    else if (a.type === 'asset' && a.subtype === 'fixed') inv.push({ ...line, label: `${eff < 0 ? 'Purchase of' : 'Sale of'} ${a.name}` });
    else if (a.type === 'liability' && a.subtype === 'long_term') fin.push({ ...line, label: `${eff > 0 ? 'Proceeds from' : 'Repayment of'} ${a.name}` });
    else if (a.type === 'equity') fin.push({ ...line, label: a.name });
    else adj.push({ ...line, label: a.type === 'asset' ? `${a.name} ${eff < 0 ? '(increase)' : '(decrease)'}` : `${a.name} ${eff > 0 ? 'increase' : '(decrease)'}` });
  }
  const rows = [];
  const lineRows = (list, id) => list.forEach((l) => rows.push(item([l.label, { v: l.eff, href: link(l.a) }], { parent: id, href: link(l.a) })));
  const opTotal = ni + sum(adj, (x) => x.eff), invTotal = sum(inv, (x) => x.eff), finTotal = sum(fin, (x) => x.eff);
  rows.push(head('OPERATING ACTIVITIES', 1));
  rows.push(item(['Net income', { v: ni, href: reportHref('pl', { from: range.from, to: range.to, basis }) }], { href: reportHref('pl', { from: range.from, to: range.to, basis }) }));
  rows.push(group('Adjustments to reconcile net income to net cash', 'adj', 1, { sum: [sum(adj, (x) => x.eff)] }));
  lineRows(adj, 'adj');
  rows.push(subtotal(['Total adjustments', sum(adj, (x) => x.eff)], { closes: 'adj' }));
  rows.push(subtotal(['Net cash provided by operating activities', opTotal]));
  rows.push(head('INVESTING ACTIVITIES', 1));
  if (inv.length) { lineRows(inv, null); } else rows.push(plain(['No investing activity', null]));
  rows.push(subtotal(['Net cash used in investing activities', invTotal]));
  rows.push(head('FINANCING ACTIVITIES', 1));
  if (fin.length) lineRows(fin, null); else rows.push(plain(['No financing activity', null]));
  rows.push(subtotal(['Net cash provided by (used in) financing activities', finTotal]));
  const net = opTotal + invTotal + finTotal;
  const begCash = sum([...cash], (id) => beg.get(id) || 0), endCash = sum([...cash], (id) => end.get(id) || 0);
  rows.push(total(['Net cash increase (decrease) for period', net]));
  rows.push(plain(['Cash at beginning of period', begCash]));
  rows.push(total(['CASH AT END OF PERIOD', begCash + net]));
  const model = { columns: [col('', 'text'), col('Total')], rows, notes: ['Cash includes bank accounts, petty cash and undeposited funds. Credit cards count as operating liabilities.'] };
  if (begCash + net !== endCash) model.banner = { kind: 'danger', text: `Cash flow does not reconcile: statement ends at ${fmtMoney(begCash + net)} but the books show ${fmtMoney(endCash)}.` };
  else model.reconciled = `Reconciles to cash on the balance sheet (${fmtMoney(endCash)}).`;
  return model;
}

// ================================================================ Trial balance
export function runTB(p) {
  const tb = ledger.trialBalance({ asOf: p.asOf, basis: p.basis });
  const fy = '1900-01-01';
  const rows = tb.rows.slice().sort((a, b) => (a.account.number || '').localeCompare(b.account.number || '')).map((r) => {
    const href = detailHref({ account: r.account.id, from: isPL(r.account) ? ledger.fiscalYearStart(p.asOf) : fy, to: p.asOf, basis: p.basis });
    return item([acctName(r.account), r.debit || null, r.credit || null], { href, depth: 0 });
  });
  rows.push(total(['Total', tb.debit, tb.credit]));
  const model = { columns: [col('Account', 'text'), col('Debit'), col('Credit')], rows, notes: ['Income and expense accounts accumulate all history; there are no year-end closing entries.'] };
  if (tb.debit !== tb.credit) model.banner = { kind: 'danger', text: `Debits and credits differ by ${fmtMoney(Math.abs(tb.debit - tb.credit))}.` };
  else model.reconciled = 'Debits equal credits.';
  return model;
}

// ================================================================ ledger-style rows (GL + detail)
function txCells(l, withAcct, A) {
  const href = docRoute(l.col, l.docId);
  const name = l.contactType ? nm.contact(l.contactType, l.contactId) : '';
  const cells = [l.date, href ? { v: l.label || l.col, href } : (l.label || l.col), name, l.memo || ''];
  if (withAcct) cells.push(A.get(l.accountId) ? acctName(A.get(l.accountId)) : '');
  cells.push(l.debit || null, l.credit || null);
  return cells;
}
const LEDGER_COLS = (withAcct, withBal) => [col('Date', 'date'), col('Transaction', 'text'), col('Name', 'text'), col('Memo', 'text'), ...(withAcct ? [col('Account', 'text')] : []), col('Debit'), col('Credit'), ...(withBal ? [col('Balance')] : [])];

export function runGL(p) {
  const basis = p.basis; const range = clampRange({ from: p.from, to: p.to }, basis);
  const map = linesByAccount(basis); const A = acctById();
  const accts = store.all('accounts').slice().sort((a, b) => (isPL(a) - isPL(b)) || (a.number || '').localeCompare(b.number || ''));
  const rows = []; let td = 0, tc = 0; let count = 0;
  const cols = LEDGER_COLS(false, true); const pad = (arr) => arr;
  for (const a of accts) {
    const all = map.get(a.id) || [];
    const fyStart = isPL(a) ? ledger.fiscalYearStart(range.from) : null;
    let opening = 0; const tx = [];
    for (const l of all) {
      if (l.date < range.from) { if (!fyStart || l.date >= fyStart) opening += normal(a, l.amount); } else if (l.date <= range.to) tx.push(l);
    }
    if (!tx.length && !opening) continue;
    let run = opening, d = 0, c = 0;
    const id = a.id; count++;
    const g = group(acctName(a), id, cols.length - 1);
    rows.push(g);
    rows.push(plain(['', 'Opening balance', '', '', null, null, opening], { parent: id }));
    for (const l of tx) { run += normal(a, l.amount); d += l.debit; c += l.credit; rows.push(item([...txCells(l, false, A), run], { parent: id, depth: 0 })); }
    td += d; tc += c;
    rows.push(subtotal([`Total for ${a.name}`, '', '', '', d, c, run], { closes: id }));
    g.coll = [acctName(a), '', '', '', d, c, run];
  }
  if (!count) return emptyModel('No transactions in this period', 'The general ledger is empty for these dates.');
  rows.push(total(['TOTAL', '', '', '', td, tc, null]));
  return { columns: cols, rows, notes: [isAll(p) ? '' : 'Balance sheet accounts carry their running balance from the opening balance; income and expense accounts restart each fiscal year.'].filter(Boolean) };
}

export function runJournal(p) {
  const basis = p.basis; const range = clampRange({ from: p.from, to: p.to }, basis);
  const A = acctById(); const groups = new Map();
  for (const l of ledger.postings({ basis })) {
    if (l.date < range.from || l.date > range.to) continue;
    if (p.type && l.col !== p.type) continue;
    const k = `${l.col}:${l.docId}:${l.date}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(l);
  }
  if (!groups.size) return emptyModel('No journal activity', 'There are no postings in this period.');
  const list = [...groups.values()].sort((a, b) => (a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : (a[0].label || '').localeCompare(b[0].label || '')));
  const rows = []; let td = 0, tc = 0; let i = 0;
  for (const lines of list) {
    const f = lines[0]; const id = `j${i++}`; const href = docRoute(f.col, f.docId);
    const d = sum(lines, (x) => x.debit), c = sum(lines, (x) => x.credit);
    td += d; tc += c;
    rows.push(group('', id, 5, { cells: [f.date, href ? { v: f.label || f.col, href } : (f.label || f.col), f.contactType ? nm.contact(f.contactType, f.contactId) : '', '', d, c], coll: [f.date, href ? { v: f.label || f.col, href } : (f.label || f.col), '', '', d, c] }));
    for (const l of lines) rows.push(item(['', '', A.get(l.accountId) ? acctName(A.get(l.accountId)) : '', l.memo || '', l.debit || null, l.credit || null], { parent: id, depth: 0 }));
  }
  rows.push(total(['TOTAL', '', '', '', td, tc]));
  const model = { columns: [col('Date', 'date'), col('Transaction', 'text'), col('Account / Name', 'text'), col('Memo', 'text'), col('Debit'), col('Credit')], rows, flat: true };
  if (td !== tc) model.banner = { kind: 'danger', text: `Debits and credits differ by ${fmtMoney(Math.abs(td - tc))}.` };
  return model;
}

/** Transaction detail / account QuickReport. Filters: account, contact, project, cls, accounts(csv) */
export function runDetail(p) {
  const basis = p.basis; const range = { from: p.from, to: p.to };
  const A = acctById(); const acct = p.account ? A.get(p.account) : null;
  const set = p.accounts ? new Set(String(p.accounts).split(',')) : null;
  const filt = (l) => (!p.contact || l.contactId === p.contact) && (!p.project || l.projectId === p.project) && (!p.cls || l.classId === p.cls) && (!set || set.has(l.accountId));
  const subtitleBits = [];
  if (p.contact) subtitleBits.push(nm.cust(p.contact) !== '—' ? nm.cust(p.contact) : nm.vend(p.contact));
  if (p.project) subtitleBits.push(`Project ${nm.proj(p.project)}`);
  if (p.cls) subtitleBits.push(`Class ${nm.cls(p.cls)}`);
  if (acct) {
    const all = linesByAccount(basis).get(acct.id) || [];
    const fyStart = isPL(acct) ? ledger.fiscalYearStart(range.from) : null;
    let opening = 0; const tx = [];
    for (const l of all) {
      if (l.date < range.from) { if (filt(l) || !(p.contact || p.project || p.cls)) { if (!fyStart || l.date >= fyStart) { if (!(p.contact || p.project || p.cls) || filt(l)) opening += normal(acct, l.amount); } } } else if (l.date <= range.to && filt(l)) tx.push(l);
    }
    const cols = LEDGER_COLS(false, true);
    const rows = [plain(['', 'Opening balance', '', '', null, null, opening])];
    let run = opening, d = 0, c = 0;
    for (const l of tx) { run += normal(acct, l.amount); d += l.debit; c += l.credit; rows.push(item([...txCells(l, false, A), run], { depth: 0 })); }
    rows.push(total(['TOTAL', '', '', '', d, c, run]));
    const model = { columns: cols, rows, title: `${acctName(acct)}`, subtitle: ['Transaction detail', ...subtitleBits].join(' · '), flat: true };
    if (!tx.length) model.notes = ['No transactions for this account in the selected period.'];
    return model;
  }
  const lines = ledger.postings({ basis }).filter((l) => l.date >= range.from && l.date <= range.to && filt(l));
  if (!lines.length) return emptyModel('No transactions match', 'Nothing was posted for these filters in this period.');
  const rows = []; let d = 0, c = 0;
  for (const l of lines) { d += l.debit; c += l.credit; rows.push(item(txCells(l, true, A), { depth: 0 })); }
  rows.push(total(['TOTAL', '', '', '', '', d, c]));
  return { columns: LEDGER_COLS(true, false), rows, title: subtitleBits.length ? subtitleBits.join(' · ') : undefined, subtitle: 'Transaction detail', flat: true };
}

export function runUncategorized(p) {
  const A = acctById();
  const ids = ['acc_4900', 'acc_6900'].filter((id) => A.has(id));
  const sysIds = store.all('accounts').filter((a) => ['uncatIncome', 'uncatExpense'].includes(a.systemKey)).map((a) => a.id);
  return runDetail({ ...p, accounts: [...new Set([...ids, ...sysIds])].join(',') });
}

// ================================================================ Budget vs actual
export function runBudget(p) {
  const budgets = store.all('budgets');
  if (!budgets.length) return emptyModel('No budgets yet', 'Create a budget to compare against your actual results.', '<a class="btn btn-primary" href="#/budgets">Create a budget</a>');
  const range = clampRange({ from: p.from, to: p.to }, p.basis);
  const year = +range.to.slice(0, 4);
  const b = budgets.find((x) => x.id === p.budget) || budgets.find((x) => x.year === year) || budgets[0];
  const keys = new Set(monthRange(range.from, range.to).filter((k) => +k.slice(0, 4) === +b.year).map((k) => +k.slice(5, 7) - 1));
  const bud = new Map();
  for (const l of b.lines || []) bud.set(l.accountId, (bud.get(l.accountId) || 0) + sum([...keys], (i) => l.months?.[i] || 0));
  const pl = ledger.profitAndLoss({ from: range.from, to: range.to, basis: p.basis });
  const act = new Map();
  for (const k of ['income', 'other_income', 'cogs', 'expense', 'other_expense']) for (const r of pl.sections[k]) act.set(r.account.id, r.amount);
  const A = acctById(); const ids = new Set([...act.keys(), ...[...bud.entries()].filter(([, v]) => v).map(([k]) => k)]);
  const incomeIds = [...ids].filter((id) => A.get(id)?.type === 'income'), expIds = [...ids].filter((id) => A.get(id)?.type === 'expense');
  const sortA = (x, y) => (A.get(x).number || '').localeCompare(A.get(y).number || '');
  const status = (isInc, a, bg) => {
    if (!bg) return a ? badgeHtml('muted', 'Unbudgeted') : '';
    const r = a / bg;
    if (isInc) return r >= 1 ? badgeHtml('ok', 'Met') : badgeHtml('warn', `${Math.round(r * 100)}%`);
    return r > 1 ? badgeHtml('danger', 'Over budget') : r >= 0.8 ? badgeHtml('warn', 'Near limit') : badgeHtml('ok', 'On track');
  };
  const rows = []; const tot = { ia: 0, ib: 0, ea: 0, eb: 0 };
  const build = (label, idl, isInc) => {
    if (!idl.length) return [0, 0];
    rows.push(group(label, label, 5)); let ta = 0, tb = 0;
    for (const id of idl.sort(sortA)) {
      const a = act.get(id) || 0, bg = bud.get(id) || 0; ta += a; tb += bg;
      const v = a - bg;
      rows.push(item([acctName(A.get(id)), a, bg, v, bg ? a / bg : null, status(isInc, a, bg)], { parent: label, href: detailHref({ account: id, from: range.from, to: range.to, basis: p.basis }) }));
    }
    rows.push(subtotal([`Total ${label}`, ta, tb, ta - tb, tb ? ta / tb : null, ''], { closes: label }));
    return [ta, tb];
  };
  const [ia, ib] = build('Income', incomeIds, true); const [ea, eb] = build('Expenses', expIds, false);
  rows.push(total(['Net Income', ia - ea, ib - eb, (ia - ea) - (ib - eb), null, '']));
  return {
    columns: [col('Account', 'text'), col('Actual'), col('Budget'), col('Variance'), col('% of budget', 'pct'), col('Status', 'html')], rows,
    notes: [`Budget: ${b.name || b.year} (${b.year}). Variance = actual − budget; for expenses a positive variance means overspending.`],
  };
}

// ================================================================ project profitability
export function runProjectProfit(p) {
  const basis = p.basis; const range = clampRange({ from: p.from, to: p.to }, basis);
  const rows = []; let ti = 0, tc = 0;
  const projects = store.all('projects').slice().sort((a, b) => a.name.localeCompare(b.name));
  for (const pr of projects) {
    const r = ledger.profitAndLoss({ from: range.from, to: range.to, basis, filter: (l) => l.projectId === pr.id }).totals;
    const inc = r.income + r.otherIncome, cost = r.cogs + r.expense + r.otherExpense;
    if (!inc && !cost && pr.status === 'closed') continue;
    ti += inc; tc += cost;
    rows.push(item([pr.name, nm.cust(pr.customerId), badgeHtml(pr.status || 'active'), inc, cost, inc - cost, inc ? (inc - cost) / inc : null], { href: detailHref({ project: pr.id, from: range.from, to: range.to, basis }), depth: 0 }));
  }
  if (!rows.length) return emptyModel('No projects yet', 'Projects let you track profitability job by job.', '<a class="btn btn-primary" href="#/projects">Go to projects</a>');
  rows.push(total(['Total', '', '', ti, tc, ti - tc, ti ? (ti - tc) / ti : null]));
  return { columns: [col('Project', 'text'), col('Customer', 'text'), col('Status', 'html'), col('Income'), col('Costs'), col('Profit'), col('Margin', 'pct')], rows, notes: ['Income and costs are the postings tagged to each project (invoices, bills and expenses).'] };
}

// ================================================================ audit log
export function runAudit(p) {
  const from = new Date(p.from + 'T00:00:00').getTime(); const to = new Date(p.to + 'T23:59:59').getTime();
  const list = store.all('auditLog').filter((e) => e.ts >= from && e.ts <= to && (!p.type || e.entity === p.type));
  if (!list.length) return emptyModel('No activity logged', 'Nothing was changed in this period.');
  const rows = list.map((e) => item([fmtDateTime(e.ts), e.action, store.ENTITY_LABEL?.[e.entity] || e.entity, { v: e.summary || '', href: e.entityId ? docRoute(e.entity, e.entityId) : null }], { depth: 0 }));
  return { columns: [col('When', 'text'), col('Action', 'text'), col('Record type', 'text'), col('Summary', 'text')], rows, notes: [`Showing ${list.length} change${list.length === 1 ? '' : 's'}. The log keeps the most recent 600 entries.`], flat: true };
}

// ================================================================ transaction list
const TX_LABEL = { invoices: 'Invoice', estimates: 'Estimate', payments: 'Payment', creditNotes: 'Credit note', salesReceipts: 'Sales receipt', expenses: 'Expense', bills: 'Bill', billPayments: 'Bill payment', vendorCredits: 'Vendor credit', deposits: 'Deposit', transfers: 'Transfer', journalEntries: 'Journal entry', taxPayments: 'Tax payment', mileage: 'Mileage' };
export function runTxList(p) {
  const { from, to } = p; const list = [];
  const live = (d) => !ledger.isVoid(d) && d.date >= from && d.date <= to;
  const push = (col_, d, num, who, memo, amount, status) => { if (!p.type || p.type === col_) list.push({ col: col_, id: d.id, date: d.date, num, who, memo, amount, status }); };
  for (const i of store.all('invoices')) if (live(i) && i.status !== 'draft') push('invoices', i, i.number, nm.cust(i.customerId), i.memo || '', ledger.docTotals(i).total, ledger.invoiceStatus(i));
  for (const x of store.all('payments')) if (live(x)) push('payments', x, x.ref || '', nm.cust(x.customerId), x.memo || '', x.amount);
  for (const x of store.all('creditNotes')) if (live(x)) push('creditNotes', x, x.number, nm.cust(x.customerId), x.memo || '', -ledger.docTotals(x).total);
  for (const x of store.all('salesReceipts')) if (live(x)) push('salesReceipts', x, x.number, nm.cust(x.customerId), x.memo || '', ledger.docTotals(x).total);
  for (const x of store.all('expenses')) if (live(x)) push('expenses', x, x.ref || '', x.vendorId ? nm.vend(x.vendorId) : (x.payee || ''), x.memo || '', -ledger.billTotal(x));
  for (const x of store.all('bills')) if (live(x)) push('bills', x, x.number || '', nm.vend(x.vendorId), x.memo || '', -ledger.billTotal(x), ledger.billStatus(x));
  for (const x of store.all('billPayments')) if (live(x)) push('billPayments', x, x.ref || '', nm.vend(x.vendorId), x.memo || '', -x.amount);
  for (const x of store.all('vendorCredits')) if (live(x)) push('vendorCredits', x, x.number || '', nm.vend(x.vendorId), x.memo || '', ledger.billTotal(x));
  for (const x of store.all('deposits')) if (live(x)) push('deposits', x, '', nm.acct(x.accountId), x.memo || '', sum(x.lines || [], (l) => l.amount));
  for (const x of store.all('transfers')) if (live(x)) push('transfers', x, '', `${nm.acct(x.fromAccountId)} → ${nm.acct(x.toAccountId)}`, x.memo || '', x.amount);
  for (const x of store.all('journalEntries')) if (live(x)) push('journalEntries', x, x.number || '', '', x.memo || '', sum(x.lines || [], (l) => l.debit || 0));
  for (const x of store.all('taxPayments')) if (live(x)) push('taxPayments', x, '', x.kind === 'sales_tax' ? 'Sales tax' : 'Estimated tax', x.memo || '', -x.amount);
  list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  if (!list.length) return emptyModel('No transactions in this period', 'Try a wider date range or a different type.');
  const rows = list.map((x) => { const href = docRoute(x.col, x.id); return item([x.date, href ? { v: TX_LABEL[x.col] || x.col, href } : TX_LABEL[x.col], x.num, x.who, x.memo, x.status ? badgeHtml(x.status) : '', x.amount], { href, depth: 0 }); });
  return { columns: [col('Date', 'date'), col('Type', 'text'), col('No.', 'text'), col('Name', 'text'), col('Memo', 'text'), col('Status', 'html'), col('Amount')], rows, flat: true, notes: ['Amounts: money in is positive, money out is negative. Documents show their face value, not cash movement.'] };
}

export const TX_TYPE_OPTIONS = [['', 'All types'], ...Object.entries(TX_LABEL)];
export { acctName, emptyModel, badgeHtml, acctById };
