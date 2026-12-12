// Dashboard: the owner's morning view. Everything here is read-only; numbers come from the ledger.
import * as store from '../core/store.js';
import * as ledger from '../core/ledger.js';
import { html, raw, render, on, money, badge, pageHeader, kpi, button, icon } from '../core/ui.js';
import { barChart, lineChart, donutChart, sparkline, legend, bindChartTips, chartColor } from '../core/charts.js';
import {
  fmtMoney, fmtCompact, fmtDate, fmtDateTime, relDays, todayISO, addDays, addMonths, startOfMonth, endOfMonth, startOfYear,
  monthRange, monthLabel, presetRange, diffDays, sum,
} from '../core/util.js';

const CSS = `
.dash-kpis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.dash-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; align-items: start; }
.dash-grid > .card { min-width: 0; }
.s12 { grid-column: span 12; } .s8 { grid-column: span 8; } .s7 { grid-column: span 7; } .s6 { grid-column: span 6; } .s5 { grid-column: span 5; } .s4 { grid-column: span 4; }
.dash-hello .eyebrow { margin-bottom: 4px; }
.insights { display: flex; gap: 10px; flex-wrap: wrap; margin: 4px 0 18px; }
.insight { display: inline-flex; align-items: center; gap: 8px; padding: 7px 12px 7px 10px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--surface); font-size: 13px; color: var(--ink-2); text-decoration: none !important; box-shadow: var(--shadow-sm); transition: border-color .12s, transform .12s; }
.insight:hover { border-color: var(--faint); transform: translateY(-1px); }
.insight b { font-family: var(--font-mono); font-weight: 500; color: var(--ink); }
.insight .ico { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; }
.insight.t-danger .ico { background: var(--danger-soft); color: var(--danger); }
.insight.t-warn .ico { background: var(--warn-soft); color: var(--warn); }
.insight.t-info .ico { background: var(--info-soft); color: var(--info); }
.insight.t-ok .ico { background: var(--ok-soft); color: var(--ok); }
.dash-sec { margin: 22px 0 10px; }
.dash-card-sub { font-size: 12.5px; color: var(--muted); }
.chart-meta { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.pl-row { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px dashed var(--line); font-size: 13.5px; }
.pl-row.sub { padding-left: 14px; color: var(--muted); font-size: 13px; }
.pl-row.strong { font-weight: 600; border-bottom: 1px solid var(--line-2); }
.pl-row.net { border-top: 1px solid var(--ink); border-bottom: 0; font-weight: 600; font-size: 15px; margin-top: 4px; padding-top: 10px; }
.donut-wrap { display: flex; gap: 18px; align-items: center; flex-wrap: wrap; justify-content: center; }
.donut-legend { flex: 1; min-width: 160px; display: flex; flex-direction: column; gap: 7px; font-size: 13px; }
.donut-legend div { display: flex; justify-content: space-between; gap: 10px; align-items: center; }
.donut-legend span { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.donut-legend span em { font-style: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.donut-legend i { width: 9px; height: 9px; border-radius: 3px; flex: none; }
.aging-bars { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; align-items: end; height: 118px; }
.aging-col { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; height: 100%; gap: 4px; min-width: 0; }
.aging-col .bar { width: 100%; max-width: 46px; border-radius: 5px 5px 2px 2px; background: var(--accent); min-height: 3px; }
.aging-col.late .bar { background: var(--warn); } .aging-col.later .bar { background: var(--danger); }
.aging-col b { font: 500 11.5px var(--font-mono); color: var(--ink); }
.aging-labels { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; text-align: center; font-size: 11.5px; color: var(--muted); margin-top: 6px; }
.acct-row { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.acct-row:last-child { border-bottom: 0; }
.acct-row .grow { flex: 1; min-width: 0; } .acct-row small { display: block; color: var(--muted); font-size: 12px; }
.acct-ico { width: 32px; height: 32px; border-radius: 8px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-2); flex: none; }
.acct-ico.card { background: var(--brass-soft); color: var(--brass); }
.item-row { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.item-row:last-child { border-bottom: 0; }
.item-row .grow { flex: 1; min-width: 0; } .item-row .grow > div:first-child { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item-row small { color: var(--muted); font-size: 12px; }
.item-row .amt { text-align: right; white-space: nowrap; }
.link-sm { font-size: 12.5px; font-weight: 500; white-space: nowrap; }
.tax-big { font: 600 28px/1.1 var(--font-display); letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
.proj-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
.proj-stats > div { background: var(--surface-2); border: 1px solid var(--line); border-radius: 9px; padding: 9px 11px; min-width: 0; }
.proj-stats small { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
.proj-stats b { font: 500 14px var(--font-mono); display: block; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.act-row { display: flex; gap: 11px; padding: 8px 0; align-items: flex-start; }
.act-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--brass); margin-top: 6px; flex: none; }
.act-row small { color: var(--muted); font-size: 12px; display: block; }
.dash-select { height: 30px; font-size: 12.5px; padding: 0 28px 0 10px; width: auto; }
.dash-empty { color: var(--muted); font-size: 13.5px; padding: 14px 0; text-align: center; }
.ok-dot { color: var(--ok); }
@media (max-width: 1100px) { .s8, .s7, .s5, .s4 { grid-column: span 12; } .s6 { grid-column: span 12; } }
@media (min-width: 1500px) { .dash-kpis { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
@media (max-width: 700px) { .dash-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .kpi { padding: 12px 13px; } .proj-stats { grid-template-columns: 1fr 1fr 1fr; } .proj-stats b { font-size: 12.5px; } .tax-big { font-size: 24px; } }
@media (max-width: 420px) { .kpi-label { font-size: 11px; letter-spacing: .03em; } .kpi-value { font-size: 19px !important; } }
`;
function injectCSS() {
  if (document.querySelector('style[data-page="dashboard"]')) return;
  const s = document.createElement('style'); s.dataset.page = 'dashboard'; s.textContent = CSS; document.head.appendChild(s);
}

// ---- view state (survives re-renders within the session)
const state = { basis: null, period: 'ytd' };
const PERIODS = [['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'], ['ytd', 'Year to date'], ['last_12', 'Last 12 months'], ['last_year', 'Last year']];

// ---- helpers
const FREQ_STEP = { weekly: (d, n) => addDays(d, 7 * n), monthly: (d, n) => addMonths(d, n), quarterly: (d, n) => addMonths(d, 3 * n), yearly: (d, n) => addMonths(d, 12 * n) };

function personalValue(acc, asOf) {
  const debt = ['credit', 'loan', 'mortgage'].includes(acc.kind);
  const txns = store.all('pTransactions').filter((t) => t.pAccountId === acc.id && t.date <= asOf);
  const vals = store.all('pValuations').filter((v) => v.pAccountId === acc.id && v.date <= asOf).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!debt && vals.length) return vals[0].value + sum(txns.filter((t) => t.date > vals[0].date), (t) => t.amount);
  const flow = sum(txns, (t) => t.amount);
  return debt ? (acc.openingBalance || 0) - flow : (acc.openingBalance || 0) + flow;
}
function netWorth(asOf) {
  let assets = 0, debts = 0;
  for (const a of store.all('pAccounts')) {
    if (a.archived || a.includeInNetWorth === false) continue;
    const v = personalValue(a, asOf);
    if (['credit', 'loan', 'mortgage'].includes(a.kind)) debts += v; else assets += v;
  }
  return { assets, debts, net: assets - debts };
}
function nextEstDue(today) {
  const y = +today.slice(0, 4);
  const q = [[`${y}-01-15`, 'Q4', y - 1], [`${y}-04-15`, 'Q1', y], [`${y}-06-15`, 'Q2', y], [`${y}-09-15`, 'Q3', y], [`${y + 1}-01-15`, 'Q4', y]];
  return q.find(([d]) => d >= today);
}
const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

// ---- data gathering
function gather() {
  const T = todayISO(); const p = store.profile();
  const basis = state.basis || (p.basis === 'cash' ? 'cash' : 'accrual');
  const yStart = startOfYear(T);
  const ytd = ledger.profitAndLoss({ from: yStart, to: T, basis }).totals;
  const last12 = monthRange(addMonths(startOfMonth(T), -11), T);
  const monthly = ledger.monthlyPL(last12, basis);
  const cashSeries = last12.map((m) => ledger.cashBalance(endOfMonth(m + '-01') > T ? T : endOfMonth(m + '-01')));
  const cash = ledger.cashBalance();
  const bankAccts = store.all('accounts').filter((a) => ledger.isBankAccount(a) && !a.archived);
  const bal = ledger.balances({});

  const invoices = store.all('invoices').map((i) => ({ i, status: ledger.invoiceStatus(i, T), bal: ledger.invoiceBalance(i) })).filter((x) => x.bal > 0);
  const overdue = invoices.filter((x) => x.status === 'overdue');
  const arTotal = sum(invoices, (x) => x.bal); const overdueAmt = sum(overdue, (x) => x.bal);
  const attention = invoices.filter((x) => x.i.dueDate <= addDays(T, 7)).sort((a, b) => (a.i.dueDate < b.i.dueDate ? -1 : 1));
  const bills = store.all('bills').map((b) => ({ b, status: ledger.billStatus(b, T), bal: ledger.billBalance(b) })).filter((x) => x.bal > 0).sort((a, b) => (a.b.dueDate < b.b.dueDate ? -1 : 1));
  const apTotal = sum(bills, (x) => x.bal);
  const billsSoon = bills.filter((x) => x.b.dueDate <= addDays(T, 7));
  const review = store.where('bankTransactions', (t) => t.status === 'review');
  const lowStock = store.all('items').filter((it) => it.type === 'inventory' && !it.archived && (ledger.itemQtyOnHand(it.id) ?? 1e9) <= (Number(it.reorderPoint) || 0));
  const drafts = store.where('invoices', (i) => i.status === 'draft');
  const unbilled = store.where('timeEntries', (t) => t.billable && !t.invoiceId);
  const unbilledAmt = sum(unbilled, (t) => Math.round((t.minutes / 60) * t.rate));
  const aging = ledger.arAging(T).totals;

  // period P&L
  const pr = presetRange(state.period, T); const per = ledger.profitAndLoss({ from: pr.from, to: pr.to > T ? T : pr.to, basis });
  const cats = [...per.sections.cogs, ...per.sections.expense, ...per.sections.other_expense].filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount);

  // tax
  const se = Math.max(0, Math.round(ytd.netIncome * 0.9235 * 0.153));
  const [dueDate, dueQ, dueYear] = nextEstDue(T);
  const paidYTD = sum(store.where('taxPayments', (t) => t.kind !== 'sales_tax' && t.date >= yStart && t.date <= T), (t) => t.amount);
  const setAside = Math.round(Math.max(0, ytd.netIncome) * 0.27);

  // projection
  const horizon = 90; const events = [];
  for (const x of invoices) events.push([x.i.dueDate < T ? addDays(T, 10) : x.i.dueDate, x.bal, 'ar']);
  for (const x of bills) events.push([x.b.dueDate < T ? addDays(T, 3) : x.b.dueDate, -x.bal, 'ap']);
  let recurNet = 0;
  for (const r of store.all('recurring')) {
    if (!r.active || !r.template) continue;
    const amt = r.type === 'invoice' ? ledger.docTotals({ lines: r.template.lines || [], discount: r.template.discount, taxRateId: r.template.taxRateId }).total : sum(r.template.lines || [], (l) => l.amount);
    const sign = r.type === 'invoice' ? 1 : -1; const step = FREQ_STEP[r.frequency] || FREQ_STEP.monthly;
    let d = r.nextDate || T; let n = 0;
    while (d <= addDays(T, horizon) && n < 40) { if (d >= T) { events.push([d, sign * amt, 'rec']); recurNet += sign * amt; } n++; d = step(r.nextDate || T, n * (r.interval || 1)); }
  }
  const points = []; const labels = [];
  for (let k = 0; k <= 13; k++) {
    const d = addDays(T, Math.round((k * horizon) / 13));
    points.push(cash + sum(events.filter((e) => e[0] <= d), (e) => e[1])); labels.push(fmtDate(d, 'short'));
  }
  const proj = (days) => cash + sum(events.filter((e) => e[0] <= addDays(T, days)), (e) => e[1]);

  const personal = p.personalEnabled ? (() => {
    const nw = netWorth(T);
    const hist = Array.from({ length: 7 }, (_, k) => netWorth(k === 6 ? T : endOfMonth(addMonths(startOfMonth(T), k - 7) )).net);
    return { ...nw, hist };
  })() : null;

  return { T, p, basis, ytd, last12, monthly, cashSeries, cash, bankAccts, bal, invoices, overdue, arTotal, overdueAmt, attention, bills, apTotal, billsSoon, review, lowStock, drafts, unbilled, unbilledAmt, aging, per, cats, pr, se, dueDate, dueQ, dueYear, paidYTD, setAside, points, labels, proj, recurNet, personal };
}

// ---- view pieces
function insightsStrip(d) {
  const it = [];
  if (d.overdue.length) it.push(['alert', 'danger', `<b>${d.overdue.length}</b> overdue ${d.overdue.length === 1 ? 'invoice' : 'invoices'} · ${fmtMoney(d.overdueAmt, { whole: true })}`, '#/invoices?status=overdue']);
  if (d.review.length) it.push(['landmark', 'warn', `<b>${d.review.length}</b> bank ${d.review.length === 1 ? 'transaction' : 'transactions'} to review`, '#/banking']);
  if (d.billsSoon.length) it.push(['file-minus', 'warn', `<b>${d.billsSoon.length}</b> ${d.billsSoon.length === 1 ? 'bill' : 'bills'} due this week`, '#/bills?status=open']);
  if (d.unbilled.length) it.push(['clock', 'info', `<b>${fmtMoney(d.unbilledAmt, { whole: true })}</b> unbilled time`, '#/time']);
  if (d.drafts.length) it.push(['file-text', 'info', `<b>${d.drafts.length}</b> draft ${d.drafts.length === 1 ? 'invoice' : 'invoices'}`, '#/invoices?status=draft']);
  if (d.lowStock.length) it.push(['package', 'warn', `<b>${d.lowStock.length}</b> ${d.lowStock.length === 1 ? 'item' : 'items'} low on stock`, '#/inventory']);
  const dd = diffDays(d.dueDate, d.T);
  if (dd <= 30) it.push(['percent', 'info', `Estimated tax due ${relDays(d.dueDate)}`, '#/taxes']);
  if (!it.length) it.push(['check', 'ok', 'All caught up. Nothing needs your attention today.', '#/reports']);
  return html`<div class="insights" aria-label="Things that need attention">${it.map(([ic, tone, text, href]) => html`<a class="insight t-${tone}" href="${href}"><span class="ico">${raw(icon(ic, 13))}</span><span>${raw(text)}</span></a>`)}</div>`;
}

function kpiRow(d) {
  const margin = d.ytd.income ? Math.round((d.ytd.netIncome / d.ytd.income) * 100) : 0;
  const yr = d.T.slice(0, 4);
  return html`<section class="dash-kpis" aria-label="Key figures">
    ${kpi({ label: 'Cash on hand', value: fmtMoney(d.cash, { whole: true }), sub: `${d.bankAccts.filter((a) => a.subtype !== 'credit_card').length} bank accounts`, href: '#/banking', spark: sparkline(d.cashSeries, { height: 30 }) })}
    ${kpi({ label: `Income ${yr}`, value: fmtMoney(d.ytd.income, { whole: true }), sub: `Year to date · ${d.basis}`, href: '#/reports' })}
    ${kpi({ label: `Expenses ${yr}`, value: fmtMoney(d.ytd.cogs + d.ytd.expense + d.ytd.otherExpense, { whole: true }), sub: 'Year to date', href: '#/reports' })}
    ${kpi({ label: 'Net profit', value: fmtMoney(d.ytd.netIncome, { whole: true }), sub: `${margin}% margin`, tone: d.ytd.netIncome >= 0 ? 'ok' : 'danger', href: '#/reports' })}
    ${kpi({ label: 'Open A/R', value: fmtMoney(d.arTotal, { whole: true }), sub: d.overdueAmt ? `${fmtMoney(d.overdueAmt, { whole: true })} overdue` : 'Nothing overdue', tone: d.overdueAmt ? 'warn' : '', href: '#/invoices' })}
    ${kpi({ label: 'Open A/P', value: fmtMoney(d.apTotal, { whole: true }), sub: d.billsSoon.length ? `${d.billsSoon.length} due within 7 days` : `${d.bills.length} open ${d.bills.length === 1 ? 'bill' : 'bills'}`, href: '#/bills?status=open' })}
  </section>`;
}

function chartCard(d) {
  const labels = d.last12.map((m) => monthLabel(m).replace(/ \d+$/, ''));
  const series = [{ name: 'Income', values: d.monthly.map((m) => m.income), color: 'var(--chart-1)' }, { name: 'Expenses', values: d.monthly.map((m) => m.expense), color: 'var(--chart-2)' }];
  const net12 = sum(d.monthly, (m) => m.net); const inc12 = sum(d.monthly, (m) => m.income);
  return html`<div class="card s8"><div class="card-head"><div><h2>Income vs. expenses</h2><div class="dash-card-sub">Last 12 months</div></div>
    <div class="seg" role="group" aria-label="Accounting basis"><button type="button" data-basis="accrual" class="${d.basis === 'accrual' ? 'active' : ''}">Accrual</button><button type="button" data-basis="cash" class="${d.basis === 'cash' ? 'active' : ''}">Cash</button></div></div>
    <div class="card-body" data-chart>${raw(barChart({ labels, series, height: 250 }))}
      <div class="chart-meta">${raw(legend(series))}<span class="dash-card-sub">12-month net <b class="num ${net12 < 0 ? 'neg' : ''}">${fmtMoney(net12, { whole: true })}</b> · ${inc12 ? Math.round((net12 / inc12) * 100) : 0}% margin</span></div></div></div>`;
}

function plCard(d) {
  const t = d.per.totals;
  const row = (label, v, cls = '') => html`<div class="pl-row ${cls}"><span>${label}</span>${money(v)}</div>`;
  return html`<div class="card s4"><div class="card-head"><h2>Profit &amp; loss</h2>
    <select class="dash-select" data-period aria-label="Period">${PERIODS.map(([k, l]) => html`<option value="${k}" ${k === state.period ? raw('selected') : ''}>${l}</option>`)}</select></div>
    <div class="card-body">${row('Income', t.income, 'strong')}${t.cogs ? row('Cost of goods sold', -t.cogs, 'sub') : ''}${row('Gross profit', t.grossProfit)}${row('Operating expenses', -t.expense, 'sub')}${t.otherIncome - t.otherExpense ? row('Other income / expense', t.otherIncome - t.otherExpense, 'sub') : ''}
    <div class="pl-row net"><span>Net profit</span>${money(t.netIncome)}</div>
    <div class="dash-card-sub" style="margin-top:6px">${fmtDate(d.pr.from, 'short')} to ${fmtDate(d.pr.to > d.T ? d.T : d.pr.to, 'short')} · ${t.income ? Math.round((t.netIncome / t.income) * 100) : 0}% margin · <a href="#/reports">Full report</a></div></div></div>`;
}

function donutCard(d) {
  const top = d.cats.slice(0, 6); const rest = sum(d.cats.slice(6), (r) => r.amount);
  const items = top.map((r, i) => ({ label: r.account.name, value: r.amount, color: chartColor(i) }));
  if (rest > 0) items.push({ label: 'Other', value: rest, color: 'var(--chart-8)' });
  const tot = sum(items, (x) => x.value);
  return html`<div class="card s6"><div class="card-head"><div><h2>Where the money goes</h2><div class="dash-card-sub">${PERIODS.find((p) => p[0] === state.period)[1]}</div></div><a class="link-sm" href="#/reports">Expense report</a></div>
    <div class="card-body">${items.length ? html`<div class="donut-wrap" data-chart>${raw(donutChart({ items, size: 170, centerLabel: 'Total spent', centerValue: fmtCompact(tot) }))}
      <div class="donut-legend">${items.map((x) => html`<div><span><i style="background:${raw(x.color)}"></i><em>${x.label}</em></span><b class="num">${fmtMoney(x.value, { whole: true })}</b></div>`)}</div></div>` : html`<div class="dash-empty">No expenses in this period.</div>`}</div></div>`;
}

function agingCard(d) {
  const a = d.aging; const keys = ledger.AGING_BUCKETS;
  const max = Math.max(1, ...keys.map(([k]) => a[k]));
  return html`<div class="card s6"><div class="card-head"><div><h2>Receivables aging</h2><div class="dash-card-sub">${fmtMoney(a.total, { whole: true })} outstanding</div></div><a class="link-sm" href="#/reports">Aging report</a></div>
    <div class="card-body">${a.total ? html`<div class="aging-bars">${keys.map(([k], i) => html`<div class="aging-col ${i >= 3 ? 'later' : i >= 1 ? 'late' : ''}" title="${keys[i][1]}: ${fmtMoney(a[k])}"><b>${a[k] ? fmtCompact(a[k]) : ''}</b><div class="bar" style="height:${a[k] ? Math.max(4, (a[k] / max) * 86) : 3}px;${a[k] ? '' : 'opacity:.25'}"></div></div>`)}</div>
      <div class="aging-labels">${keys.map(([, l]) => html`<span>${l}</span>`)}</div>` : html`<div class="dash-empty">No open receivables. Nice.</div>`}</div></div>`;
}

function banksCard(d) {
  const rows = d.bankAccts.map((a) => ({ a, v: d.bal.get(a.id) || 0 }));
  return html`<div class="card s5"><div class="card-head"><h2>Bank &amp; card accounts</h2><a class="link-sm" href="#/banking">${d.review.length ? html`${d.review.length} to review` : 'Open banking'}</a></div>
    <div class="card-body" style="padding-top:6px;padding-bottom:6px">${rows.length ? rows.map(({ a, v }) => {
    const card = a.subtype === 'credit_card';
    const rev = d.review.filter((t) => t.accountId === a.id).length;
    return html`<div class="acct-row"><div class="acct-ico ${card ? 'card' : ''}">${raw(icon(card ? 'credit-card' : 'landmark', 17))}</div><div class="grow"><div>${a.name}</div><small>${a.institution || (card ? 'Credit card' : 'Cash')}${a.mask ? ` ···${a.mask}` : ''}${rev ? ` · ${rev} to review` : ''}</small></div><div class="amt"><b class="num ${card && v > 0 ? 'neg' : ''}">${card && v > 0 ? '-' : ''}${fmtMoney(Math.abs(v))}</b>${card ? html`<small style="text-align:right">owed</small>` : ''}</div></div>`;
  }) : html`<div class="dash-empty">No bank accounts yet.</div>`}</div></div>`;
}

function attentionCard(d) {
  const rows = d.attention.slice(0, 6);
  return html`<div class="card s7"><div class="card-head"><div><h2>Invoices needing attention</h2><div class="dash-card-sub">Overdue and due within 7 days</div></div><a class="link-sm" href="#/invoices">All invoices</a></div>
    <div class="card-body" style="padding-top:6px;padding-bottom:6px">${rows.length ? rows.map(({ i, status, bal }) => {
    const c = store.find('customers', i.customerId);
    return html`<div class="item-row"><span class="avatar-sm">${initials(c?.name)}</span><div class="grow"><div><a href="#/invoices/${i.id}">${i.number}</a> · ${c?.name || 'Customer'}</div><small>${status === 'overdue' ? html`${badge('overdue')} ${-diffDays(i.dueDate, d.T)} days late` : html`Due ${relDays(i.dueDate)}`}</small></div>
      <div class="amt"><b class="num">${fmtMoney(bal)}</b><small style="display:block"><a href="#/payments/new?invoice=${i.id}">Record payment</a></small></div></div>`;
  }) : html`<div class="dash-empty">Nothing is overdue or due this week.</div>`}</div></div>`;
}

function billsCard(d) {
  const rows = d.bills.slice(0, 5);
  return html`<div class="card s5"><div class="card-head"><div><h2>Upcoming bills</h2><div class="dash-card-sub">${fmtMoney(d.apTotal, { whole: true })} open</div></div><a class="link-sm" href="#/bills?status=open">All bills</a></div>
    <div class="card-body" style="padding-top:6px;padding-bottom:6px">${rows.length ? rows.map(({ b, status, bal }) => {
    const v = store.find('vendors', b.vendorId);
    return html`<div class="item-row"><div class="grow"><div><a href="#/bills/${b.id}">${v?.name || 'Vendor'}</a></div><small>${status === 'overdue' ? html`${badge('overdue')} due ${fmtDate(b.dueDate, 'short')}` : `Due ${relDays(b.dueDate)} · ${fmtDate(b.dueDate, 'short')}`}</small></div><div class="amt"><b class="num">${fmtMoney(bal)}</b></div></div>`;
  }) : html`<div class="dash-empty">No unpaid bills.</div>`}
      ${rows.length ? html`<div style="padding:10px 0 2px"><a class="btn btn-secondary btn-sm" href="#/bills/pay">Pay bills</a></div>` : ''}</div></div>`;
}

function taxCard(d) {
  return html`<div class="card s4"><div class="card-head"><h2>Estimated taxes</h2><a class="link-sm" href="#/taxes">Tax center</a></div>
    <div class="card-body"><div class="dash-card-sub">Self-employment tax on ${new Date().getFullYear()} profit so far</div><div class="tax-big">${fmtMoney(d.se, { whole: true })}</div>
    <div class="proj-stats"><div><small>YTD profit</small><b>${fmtCompact(d.ytd.netIncome)}</b></div><div><small>Paid YTD</small><b>${fmtCompact(d.paidYTD)}</b></div><div><small>Set aside</small><b>${fmtCompact(d.setAside)}</b></div></div>
    <div class="callout" style="margin-top:14px"><span class="ico">${raw(icon('calendar', 17))}</span><div>Next estimated payment <b>${d.dueQ} ${d.dueYear}</b> is due <b>${fmtDate(d.dueDate)}</b> (${relDays(d.dueDate)}).</div></div>
    <div class="dash-card-sub" style="margin-top:8px">Rough figure: 15.3% of 92.35% of net profit. Income tax is extra.</div></div></div>`;
}

function projectionCard(d) {
  const v30 = d.proj(30), v60 = d.proj(60), v90 = d.proj(90);
  return html`<div class="card s8"><div class="card-head"><div><h2>Cash flow projection</h2><div class="dash-card-sub">Cash + open receivables due − open bills due ${d.recurNet ? '± recurring items' : ''}</div></div></div>
    <div class="card-body" data-chart>${raw(lineChart({ labels: d.labels, series: [{ name: 'Projected cash', values: d.points, color: 'var(--chart-1)', area: true }], height: 200 }))}
    <div class="proj-stats"><div><small>In 30 days</small><b class="${v30 < 0 ? 'neg' : ''}">${fmtMoney(v30, { whole: true })}</b></div><div><small>In 60 days</small><b class="${v60 < 0 ? 'neg' : ''}">${fmtMoney(v60, { whole: true })}</b></div><div><small>In 90 days</small><b class="${v90 < 0 ? 'neg' : ''}">${fmtMoney(v90, { whole: true })}</b></div></div></div></div>`;
}

function activityCard() {
  const rows = store.all('auditLog').slice(0, 8);
  return html`<div class="card s7"><div class="card-head"><h2>Recent activity</h2></div><div class="card-body" style="padding-top:8px;padding-bottom:8px">${rows.length ? rows.map((r) => html`<div class="act-row"><span class="act-dot"></span><div><div>${r.summary}</div><small>${fmtDateTime(r.ts)}</small></div></div>`) : html`<div class="dash-empty">Activity will show up here as you work.</div>`}</div></div>`;
}

function personalCard(d) {
  const pz = d.personal; if (!pz) return '';
  const goal = store.all('goals').filter((g) => !g.archived)[0];
  return html`<div class="card s12"><div class="card-head"><div><h2>Personal snapshot</h2><div class="dash-card-sub">Kept separate from the business books</div></div><a class="link-sm" href="#/personal">Open personal finances</a></div>
    <div class="card-body"><div class="grid grid-main-side" style="align-items:center"><div><div class="dash-card-sub">Net worth</div><div class="tax-big ${pz.net < 0 ? 'neg' : ''}">${fmtMoney(pz.net, { whole: true })}</div>${raw(sparkline(pz.hist, { height: 38, color: 'var(--brass)' }))}</div>
    <div class="proj-stats" style="margin-top:0"><div><small>Assets</small><b>${fmtMoney(pz.assets, { whole: true })}</b></div><div><small>Debts</small><b>${fmtMoney(pz.debts, { whole: true })}</b></div><div><small>${goal ? 'Goal' : 'Goals'}</small><b>${goal ? goal.name.slice(0, 14) : 'None yet'}</b></div></div></div></div></div>`;
}

function buildPage(d) {
  const first = (d.p.ownerName || '').split(' ')[0];
  return html`${pageHeader({ eyebrow: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), title: `${greeting()}${first ? ', ' + first : ''}`, subtitle: d.p.businessName,
    actions: html`${button('New invoice', { kind: 'primary', href: '#/invoices/new', iconName: 'plus' })}${button('Record expense', { href: '#/expenses/new', iconName: 'receipt' })}`})}
  ${insightsStrip(d)}${kpiRow(d)}
  <div class="dash-grid" style="margin-top:18px">${chartCard(d)}${plCard(d)}${attentionCard(d)}${billsCard(d)}${donutCard(d)}${agingCard(d)}${projectionCard(d)}${taxCard(d)}${banksCard(d)}${activityCard()}${personalCard(d)}</div>`;
}

export default {
  title: 'Dashboard',
  async render(el, ctx) {
    injectCSS();
    const draw = () => {
      const y = window.scrollY;
      render(el, buildPage(gather()));
      bindChartTips(el);
      window.scrollTo(0, y);
    };
    draw();
    const unbind = [
      on(el, 'click', '[data-basis]', (e, t) => { state.basis = t.dataset.basis; draw(); }),
      on(el, 'change', '[data-period]', (e, t) => { state.period = t.value; draw(); }),
    ];
    ctx.onChange(() => draw());
    return () => unbind.forEach((u) => u());
  },
};
