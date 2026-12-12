// Reports: catalog (#/reports) and the shared report shell (#/reports/<id>?from=&to=&basis=&compare=&cols=).
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, on, pageHeader, button, rangeControl, bindRange, openModal, field, readForm, toast, printHTML, emptyState, options, accountOptions, customerOptions, vendorOptions, confirmDialog } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { fmtMoney, fmtDate, todayISO, presetRange, toCSV, download } from '../../core/util.js';
import { bindChartTips } from '../../core/charts.js';
import { periodText, asOfText, isAll } from './lib.js';
import { nv } from './model.js';
import * as F from './defs-fin.js';
import * as O from './defs-ops.js';

// ---------------------------------------------------------------- catalog
const G = { biz: 'Business overview', owed: 'Who owes you', sales: 'Sales', pay: 'What you owe', exp: 'Expenses', acct: 'Accountant', tax: 'Taxes' };
const PL_COLS = [['total', 'Total only'], ['month', 'By month'], ['quarter', 'By quarter'], ['customer', 'By customer'], ['project', 'By project'], ['class', 'By class']];
const pl = { id: 'pl', group: G.biz, title: 'Profit & Loss', desc: 'Income, costs and net profit for a period, with drill-down to every transaction.', kind: 'period', basis: true, compare: true, pctInc: true, cols: PL_COLS, defaults: { range: 'ytd' }, run: F.runPL, kw: 'income statement p&l profit loss' };
const bs = { id: 'bs', group: G.biz, title: 'Balance Sheet', desc: 'What you own, what you owe and your equity on a given day.', kind: 'asof', basis: true, compare: true, run: F.runBS, kw: 'assets liabilities equity position' };
const custOpt = () => [['', 'All customers'], ...customerOptions()];
const vendOpt = () => [['', 'All vendors'], ...vendorOptions()];
const accOpt = () => [{ value: '', label: 'All accounts' }, ...accountOptions({ includeArchived: true })];
const STATUS_OPT = [['', 'All statuses'], ['draft', 'Draft'], ['sent', 'Sent'], ['viewed', 'Viewed'], ['partial', 'Partially paid'], ['overdue', 'Overdue'], ['paid', 'Paid']];

export const REPORTS = [
  pl,
  { ...pl, id: 'pl-month', title: 'P&L by Month', desc: 'Profit & Loss with one column per month and a total.', defaults: { range: 'this_year', cols: 'month' } },
  { ...pl, id: 'pl-quarter', title: 'P&L by Quarter', desc: 'Profit & Loss by calendar quarter.', defaults: { range: 'this_year', cols: 'quarter' } },
  { ...pl, id: 'pl-compare', title: 'P&L Comparison (year over year)', desc: 'This period against the same period last year, with $ and % change.', defaults: { range: 'ytd', compare: 'yoy' } },
  { ...pl, id: 'pl-customer', title: 'P&L by Customer', desc: 'Profit & Loss split into one column per customer.', defaults: { range: 'ytd', cols: 'customer' } },
  { ...pl, id: 'pl-project', title: 'P&L by Project', desc: 'Income and costs tagged to each project.', defaults: { range: 'ytd', cols: 'project' } },
  { ...pl, id: 'pl-class', title: 'P&L by Class', desc: 'Profit & Loss by class or tracking tag.', defaults: { range: 'ytd', cols: 'class' } },
  bs,
  { ...bs, id: 'bs-compare', title: 'Balance Sheet Comparison', desc: 'Balance sheet beside last month-end, with change.', defaults: { compare: 'prev' } },
  { id: 'cf', group: G.biz, title: 'Statement of Cash Flows', desc: 'Where cash came from and where it went: operating, investing and financing.', kind: 'period', basis: true, defaults: { range: 'ytd' }, run: F.runCF, kw: 'cash flow statement' },
  { id: 'budget', group: G.biz, title: 'Budget vs Actual', desc: 'Actual results against your budget with variance and status.', kind: 'period', basis: true, defaults: { range: 'ytd' }, extras: [{ name: 'budget', label: 'Budget', options: () => [['', 'Auto'], ...store.all('budgets').map((b) => [b.id, `${b.year} · ${b.name || 'Budget'}`])] }], run: F.runBudget },
  { id: 'project-profit', group: G.biz, title: 'Project Profitability', desc: 'Income, costs and margin for each project.', kind: 'period', basis: true, defaults: { range: 'ytd' }, run: F.runProjectProfit },
  { id: 'time', group: G.biz, title: 'Time by Customer / Project', desc: 'Hours tracked, billable vs non-billable, billed vs unbilled.', kind: 'period', defaults: { range: 'this_year' }, extras: [{ name: 'by', label: 'Group by', options: () => [['customer', 'By customer'], ['project', 'By project']], def: 'customer' }, { name: 'customer', label: 'Customer', options: custOpt }], run: O.runTime },
  { id: 'inventory', group: G.biz, title: 'Inventory Valuation', desc: 'Quantity on hand × cost for every stocked item.', kind: 'asof', run: O.runInventory },

  { id: 'ar-summary', group: G.owed, title: 'A/R Aging Summary', desc: 'Who owes you, by how late the invoices are.', kind: 'asof', run: O.runARSummary, kw: 'receivable aging' },
  { id: 'ar-detail', group: G.owed, title: 'A/R Aging Detail', desc: 'Every open invoice grouped by customer with days past due.', kind: 'asof', run: O.runARDetail },
  { id: 'customer-balance', group: G.owed, title: 'Customer Balance Summary', desc: 'Net amount each customer owes, after credits and unapplied payments.', kind: 'asof', run: O.runBalanceSummary('customer') },
  { id: 'customer-balance-detail', group: G.owed, title: 'Customer Balance Detail', desc: 'Open invoices, credits and unapplied payments per customer.', kind: 'asof', run: O.runCustomerBalanceDetail },
  { id: 'open-invoices', group: G.owed, title: 'Open Invoices', desc: 'All unpaid invoices with amount paid and balance.', kind: 'asof', extras: [{ name: 'customer', label: 'Customer', options: custOpt }], run: O.runOpenInvoices },
  { id: 'collections', group: G.owed, title: 'Collections Report', desc: 'Overdue invoices with contact details, oldest first.', kind: 'asof', run: O.runCollections },

  { id: 'invoice-list', group: G.sales, title: 'Invoice List', desc: 'Every invoice in a period, filter by customer or status.', kind: 'period', defaults: { range: 'this_year' }, extras: [{ name: 'customer', label: 'Customer', options: custOpt }, { name: 'status', label: 'Status', options: () => STATUS_OPT }], run: O.runInvoiceList },
  { id: 'sales-customer', group: G.sales, title: 'Sales by Customer', desc: 'Sales ex. tax per customer with share of total.', kind: 'period', basis: true, defaults: { range: 'ytd' }, run: O.runSalesByCustomer },
  { id: 'sales-item', group: G.sales, title: 'Sales by Product / Service', desc: 'Quantity, amount and average price by item.', kind: 'period', basis: true, defaults: { range: 'ytd' }, run: O.runSalesByItem },
  { id: 'income-customer', group: G.sales, title: 'Income by Customer', desc: 'All income accounts attributed to each customer.', kind: 'period', basis: true, defaults: { range: 'ytd' }, run: O.runIncomeByCustomer },
  { id: 'estimates', group: G.sales, title: 'Estimates by Status', desc: 'Draft, sent, accepted and declined quotes with win rate.', kind: 'period', defaults: { range: 'this_year' }, run: O.runEstimates },

  { id: 'ap-summary', group: G.pay, title: 'A/P Aging Summary', desc: 'What you owe vendors, by how overdue it is.', kind: 'asof', run: O.runAPSummary, kw: 'payable aging' },
  { id: 'ap-detail', group: G.pay, title: 'A/P Aging Detail', desc: 'Each open bill grouped by vendor.', kind: 'asof', run: O.runAPDetail },
  { id: 'vendor-balance', group: G.pay, title: 'Vendor Balance Summary', desc: 'Net amount owed to each vendor.', kind: 'asof', run: O.runBalanceSummary('vendor') },
  { id: 'unpaid-bills', group: G.pay, title: 'Unpaid Bills', desc: 'Open bills by due date.', kind: 'asof', extras: [{ name: 'vendor', label: 'Vendor', options: vendOpt }], run: O.runUnpaidBills },
  { id: 'bill-payments', group: G.pay, title: 'Bill Payment List', desc: 'Payments made to vendors.', kind: 'period', defaults: { range: 'this_year' }, extras: [{ name: 'vendor', label: 'Vendor', options: vendOpt }], run: O.runBillPayments },

  { id: 'exp-vendor', group: G.exp, title: 'Expenses by Vendor', desc: 'Where the money went, vendor by vendor.', kind: 'period', basis: true, defaults: { range: 'ytd' }, run: O.runExpByVendor },
  { id: 'exp-category', group: G.exp, title: 'Expenses by Category', desc: 'Spending by account with percent of total and a chart.', kind: 'period', basis: true, defaults: { range: 'ytd' }, run: O.runExpByCategory },
  { id: 'purchases-item', group: G.exp, title: 'Purchases by Item', desc: 'Quantity and cost of purchased products.', kind: 'period', defaults: { range: 'ytd' }, run: O.runPurchasesByItem },

  { id: 'tb', group: G.acct, title: 'Trial Balance', desc: 'Debit and credit balance of every account; they must tie.', kind: 'asof', basis: true, run: F.runTB },
  { id: 'gl', group: G.acct, title: 'General Ledger', desc: 'Every account with opening balance, transactions and closing balance.', kind: 'period', basis: true, defaults: { range: 'this_month' }, run: F.runGL },
  { id: 'journal', group: G.acct, title: 'Journal', desc: 'All postings grouped by transaction, debits and credits.', kind: 'period', basis: true, defaults: { range: 'this_month' }, run: F.runJournal },
  { id: 'quickreport', group: G.acct, title: 'Account QuickReport', desc: 'The register for a single account (or filtered by customer/project).', kind: 'period', basis: true, defaults: { range: 'ytd' }, extras: [{ name: 'account', label: 'Account', options: accOpt, def: 'acc_1000' }], run: F.runDetail },
  { id: 'txlist', group: G.acct, title: 'Transaction List by Date', desc: 'Every document in a period, newest first.', kind: 'period', defaults: { range: 'this_month' }, extras: [{ name: 'type', label: 'Type', options: () => F.TX_TYPE_OPTIONS }], run: F.runTxList },
  { id: 'uncategorized', group: G.acct, title: 'Uncategorized Transactions', desc: 'Postings sitting in the uncategorized income and expense accounts.', kind: 'period', basis: true, defaults: { range: 'this_year' }, run: F.runUncategorized },
  { id: 'audit', group: G.acct, title: 'Audit Log', desc: 'Who changed what and when.', kind: 'period', defaults: { range: 'last_12' }, extras: [{ name: 'type', label: 'Record', options: () => [['', 'All records'], ...[...new Set(store.all('auditLog').map((e) => e.entity))].map((e) => [e, store.ENTITY_LABEL?.[e] || e])] }], run: F.runAudit },

  { id: 'schedule-c', group: G.tax, title: 'Schedule C Summary', desc: 'Income and expenses mapped to IRS Schedule C lines (meals at 50%).', kind: 'period', basis: true, basisDefault: 'cash', defaults: { range: 'this_year' }, run: O.runSchedC, kw: 'tax 1040 self employed' },
  { id: 'sales-tax', group: G.tax, title: 'Sales Tax Liability', desc: 'Taxable sales, tax collected per rate, payments and balance owed.', kind: 'period', basis: true, defaults: { range: 'this_year' }, run: O.runSalesTax },
  { id: '1099', group: G.tax, title: '1099 Contractor Summary', desc: 'Contractor payments for the year against the filing threshold.', kind: 'year', run: O.run1099 },
  { id: 'mileage-log', group: G.tax, title: 'Mileage Log', desc: 'Trips, miles, rate and deduction.', kind: 'period', defaults: { range: 'this_year' }, run: O.runMileage },
];
const BY_ID = new Map(REPORTS.map((r) => [r.id, r]));
BY_ID.set('detail', BY_ID.get('quickreport'));

// ---------------------------------------------------------------- state <-> url
const prof = () => store.profile();
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

function parseState(def, q) {
  const d = def.defaults || {};
  const S = { preset: q.range || (q.from || q.to ? 'custom' : d.range || 'ytd'), basis: q.basis || def.basisDefault || prof().basis || 'accrual', compare: q.compare || d.compare || 'none', cols: q.cols || d.cols || 'total', whole: q.whole === '1', pctInc: q.pct === '1', year: q.year || String(todayISO().slice(0, 4)), asOf: q.asof || todayISO(), extras: {} };
  if (S.preset === 'custom') { S.from = q.from || '1900-01-01'; S.to = q.to || '2999-12-31'; } else { const r = presetRange(S.preset); S.from = r.from; S.to = r.to; }
  for (const e of def.extras || []) S.extras[e.name] = q[e.name] ?? e.def ?? '';
  for (const k of ['contact', 'project', 'cls', 'accounts']) if (q[k]) S.extras[k] = q[k];
  return S;
}
function stateQuery(def, S, forSave = false) {
  const q = new URLSearchParams(); const d = def.defaults || {};
  if (def.kind === 'period') { if (S.preset !== (d.range || 'ytd')) q.set('range', S.preset); if (S.preset === 'custom') { q.set('from', S.from); q.set('to', S.to); } }
  if (def.kind === 'asof' && S.asOf !== todayISO()) q.set('asof', S.asOf);
  if (def.kind === 'year') q.set('year', S.year);
  if (def.basis && S.basis !== (def.basisDefault || prof().basis || 'accrual')) q.set('basis', S.basis);
  if (def.compare && S.compare !== (d.compare || 'none')) q.set('compare', S.compare);
  if (def.cols && S.cols !== (d.cols || 'total')) q.set('cols', S.cols);
  if (S.whole) q.set('whole', '1');
  if (S.pctInc) q.set('pct', '1');
  for (const [k, v] of Object.entries(S.extras)) if (v) q.set(k, v);
  return q.toString();
}
const paramsFor = (def, S) => ({ from: S.from, to: S.to, asOf: S.asOf, year: S.year, basis: S.basis, compare: S.compare, cols: S.cols, whole: S.whole, pctInc: S.pctInc, ...S.extras });

// ---------------------------------------------------------------- styles
const CSS = `
.rpt-cat-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.rpt-group{padding:0;overflow:hidden}
.rpt-group h2{font:600 15px/1.2 var(--font-ui);padding:14px 18px 10px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line)}
.rpt-group h2 small{color:var(--muted);font-weight:400;font-size:12px}
.rpt-row{display:flex;align-items:flex-start;gap:8px;padding:9px 12px 9px 10px;border-bottom:1px solid var(--line)}
.rpt-row:last-child{border-bottom:0}
.rpt-row:hover{background:var(--surface-2)}
.rpt-row a.rpt-link{flex:1;min-width:0;color:var(--ink);display:block;text-decoration:none}
.rpt-row a.rpt-link b{font-weight:500;display:block}
.rpt-row a.rpt-link:hover b{color:var(--accent)}
.rpt-row a.rpt-link span{display:block;color:var(--muted);font-size:12.5px;line-height:1.35}
.rpt-star{border:0;background:none;color:var(--faint);cursor:pointer;padding:3px;border-radius:6px;line-height:0;margin-top:1px}
.rpt-star:hover{background:var(--surface-3);color:var(--brass)}
.rpt-star.on{color:var(--brass)}
.rpt-star.on svg{fill:currentColor}
.rpt-chips{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;align-items:center}
.rpt-chips a{display:inline-flex}
.rpt-search{max-width:360px;flex:1}
.rpt-controls{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:10px 12px;margin-bottom:16px;align-items:flex-end}
.rpt-controls .ctl{display:flex;flex-direction:column;gap:3px}
.rpt-controls .ctl>span{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-weight:600}
.rpt-controls select,.rpt-controls input[type=date]{min-width:0}
.rpt-controls .seg button{height:28px}
.rpt-controls .check input{min-width:0;width:16px}
.rpt-controls .check{height:36px;flex-wrap:nowrap;white-space:nowrap}
.report.rpt{padding:26px 30px}
.rpt .report-head .rpt-biz{font-size:12px;text-transform:uppercase;letter-spacing:.12em;color:var(--brass);font-weight:600}
.rpt .report-head .rpt-sub{color:var(--muted);font-size:13px}
.rpt-scroll{overflow-x:auto}
.report-table td:not(:first-child).l,.report-table th:not(:first-child).l{text-align:left;font-family:var(--font-ui);white-space:normal}
.report-table td.dt{white-space:nowrap}
.report-table tr.head td{font-weight:700;font-size:11.5px;letter-spacing:.1em;color:var(--muted);padding-top:20px;border-bottom:1px solid var(--line-2)}
.report-table td a{color:inherit;text-decoration:none;border-bottom:1px dotted var(--faint)}
.report-table td a:hover{color:var(--accent);border-bottom-color:var(--accent)}
.report-table td.col-first{white-space:nowrap}
.report-table .caret{border:0;background:none;padding:0 6px 0 0;cursor:pointer;color:var(--muted);vertical-align:middle;line-height:0}
.report-table .caret svg{transition:transform .12s}
.report-table tr.collapsed .caret svg{transform:rotate(-90deg)}
.report-table.flat td:first-child{white-space:nowrap}
.report-table td.neg-cell{color:var(--neg)}
.rpt-banner{margin:0 0 16px;padding:10px 14px;border-radius:8px;font-size:13px;border:1px solid var(--line)}
.rpt-banner.danger{background:var(--danger-soft);color:var(--danger);border-color:var(--danger)}
.rpt-banner.ok{background:var(--ok-soft);color:var(--ok)}
.rpt-notes{margin:18px 0 0;padding:0;list-style:none;font-size:12.5px;color:var(--muted)}
.rpt-notes li{padding:2px 0}
.rpt-chart{max-width:720px;margin:0 auto 20px}
.rpt-donut{display:flex;flex-direction:column;align-items:center;gap:6px}
.rpt-donut svg{max-width:200px}
.rpt-saved .del{border:0;background:none;color:var(--faint);cursor:pointer;padding:3px;line-height:0}
@media(max-width:760px){.rpt-cat-grid{grid-template-columns:1fr}.report.rpt{padding:18px 12px}.rpt-controls{align-items:stretch}.rpt-controls .ctl{flex:1 1 140px}.rpt-controls .range-control input{width:100%}.rpt-controls .range-control{width:100%}.rpt-controls .range-control select{flex:1 1 100%}.rpt-controls .range-control input{flex:1}}
@media print{.rpt-controls{display:none!important}}
`;
export function ensureStyle(name = 'reports', css = CSS) {
  if (document.querySelector(`style[data-page="${name}"]`)) return;
  const s = document.createElement('style'); s.dataset.page = name; s.textContent = css; document.head.appendChild(s);
}

// ---------------------------------------------------------------- cell + table rendering
function cellHTML(c, type, row, o) {
  const v = nv(c); const href = c && typeof c === 'object' ? c.href : null;
  let s;
  if (v == null || v === '') s = '';
  else if (type === 'money' && typeof v === 'number') s = fmtMoney(v, { parens: true, whole: o.whole });
  else if (type === 'pct' && typeof v === 'number') s = `${(v * 100).toFixed(1)}%`;
  else if (type === 'num' && typeof v === 'number') s = v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  else if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) s = esc(fmtDate(v));
  else if (type === 'html') s = String(v);
  else s = esc(v);
  if (href && s) s = `<a href="${esc(href)}">${s}</a>`;
  return s;
}
const CARET = icon('chevron-down', 14);
export function tableHTML(model, o = {}) {
  const collapsed = o.collapsed || new Set(); const cols = model.columns; const n = cols.length;
  const colCls = (c, i) => (i === 0 ? '' : ['money', 'pct', 'num'].includes(c.type) ? '' : 'l');
  let out = `<table class="report-table${model.flat ? ' flat' : ''}"><thead><tr>${cols.map((c, i) => `<th class="${colCls(c, i)}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>`;
  const hidden = new Set();
  for (const r of model.rows) {
    if (r.t === 'spacer') continue;
    if (r.parent && collapsed.has(r.parent) && !o.expandAll) continue;
    if (r.closes && collapsed.has(r.closes) && !o.expandAll) continue;
    const isColl = r.id && collapsed.has(r.id) && !o.expandAll;
    let cells = r.cells;
    if (isColl) cells = r.coll || (r.sum ? [r.cells[0], ...r.sum] : r.cells);
    const cls = [r.t === 'head' ? 'head group' : r.t === 'group' ? 'group' : r.t, r.t === 'item' && r.depth === 1 ? 'indent' : '', r.href ? 'drill' : '', isColl ? 'collapsed' : ''].filter(Boolean).join(' ');
    out += `<tr class="${cls}"${r.href ? ` data-href="${esc(r.href)}"` : ''}>`;
    for (let i = 0; i < n; i++) {
      const c = cols[i]; const cell = cells[i];
      let inner = cellHTML(cell, i === 0 && c.type === 'text' ? 'text' : c.type, r, o);
      if (i === 0 && r.t === 'group' && r.id && !o.print) inner = `<button type="button" class="caret" data-collapse="${esc(r.id)}" aria-label="Collapse or expand">${CARET}</button>${inner}`;
      const neg = typeof nv(cell) === 'number' && nv(cell) < 0 && c.type === 'money' ? ' neg-cell' : '';
      out += `<td class="${colCls(c, i)}${c.type === 'date' ? ' dt' : ''}${neg}">${inner}</td>`;
    }
    out += '</tr>';
  }
  return `${out}</tbody></table>`;
}
function csvOf(model, head_) {
  const strip = (s) => String(s).replace(/<[^>]*>/g, '');
  const val = (c, type) => { const v = nv(c); if (v == null) return ''; if (type === 'money' && typeof v === 'number') return (v / 100).toFixed(2); if (type === 'pct' && typeof v === 'number') return (v * 100).toFixed(2); return strip(v); };
  const rows = [...head_.map((h) => [h]), [], model.columns.map((c, i) => c.label || (i === 0 ? 'Name' : ''))];
  for (const r of model.rows) { if (r.t === 'spacer') continue; rows.push(model.columns.map((c, i) => val(r.cells[i], c.type))); }
  return '﻿' + toCSV(rows);
}

// ---------------------------------------------------------------- the shell
function bannerHTML(b) { return b ? `<div class="rpt-banner ${b.kind || 'danger'}">${esc(b.text)}</div>` : ''; }

async function renderReport(el, ctx, def) {
  ensureStyle();
  const S = parseState(def, ctx.query || {});
  const collapsed = new Set();
  let model = null;
  const recent = [def.id === 'detail' ? 'quickreport' : def.id, ...lsGet('ledgerly.reports.recent', []).filter((x) => x !== def.id)].slice(0, 8);
  lsSet('ledgerly.reports.recent', recent);
  ctx.setTitle(def.title);

  const isFav = () => (prof().favoriteReports || []).includes(def.id);
  const controls = () => {
    const parts = [];
    if (def.kind === 'period') parts.push(html`<div class="ctl"><span>Date range</span>${rangeControl({ preset: S.preset, from: S.from, to: S.to })}</div>`);
    if (def.kind === 'asof') parts.push(html`<div class="ctl"><span>As of</span><input type="date" data-asof value="${S.asOf}" aria-label="As of date"></div>`);
    if (def.kind === 'year') parts.push(html`<div class="ctl"><span>Tax year</span><select data-year>${raw(options(yearOptions(), S.year))}</select></div>`);
    if (def.basis) parts.push(html`<div class="ctl"><span>Basis</span><div class="seg" role="group" aria-label="Accounting basis"><button type="button" data-basis="accrual" class="${S.basis === 'accrual' ? 'active' : ''}">Accrual</button><button type="button" data-basis="cash" class="${S.basis === 'cash' ? 'active' : ''}">Cash</button></div></div>`);
    if (def.cols) parts.push(html`<div class="ctl"><span>Columns</span><select data-cols>${raw(options(def.cols, S.cols))}</select></div>`);
    if (def.compare) {
      const lab = def.kind === 'asof' ? [['none', 'No comparison'], ['prev', 'Previous month end'], ['yoy', 'Previous year']] : [['none', 'No comparison'], ['prev', 'Previous period'], ['yoy', 'Previous year']];
      parts.push(html`<div class="ctl"><span>Compare</span><select data-compare>${raw(options(lab, S.compare))}</select></div>`);
    }
    for (const e of def.extras || []) parts.push(html`<div class="ctl"><span>${e.label}</span><select data-extra="${e.name}">${raw(options(e.options(), S.extras[e.name]))}</select></div>`);
    parts.push(html`<div class="ctl"><span>Display</span><div class="row" style="gap:12px">${def.pctInc ? html`<label class="check small"><input type="checkbox" data-pct ${S.pctInc ? raw('checked') : ''}><span>% of income</span></label>` : ''}<label class="check small"><input type="checkbox" data-whole ${S.whole ? raw('checked') : ''}><span>Whole dollars</span></label></div></div>`);
    return html`<div class="filters rpt-controls" role="group" aria-label="Report options">${parts}</div>`;
  };
  const actions = () => html`${button(isFav() ? 'Favorited' : 'Favorite', { kind: 'secondary', act: 'fav', iconName: 'sparkle' })}${button('Customize', { kind: 'secondary', act: 'save', iconName: 'edit' })}${button('Export CSV', { kind: 'secondary', act: 'csv', iconName: 'download' })}${button('Print / PDF', { kind: 'primary', act: 'print', iconName: 'printer' })}`;

  el.innerHTML = String(html`${pageHeader({ title: def.title, subtitle: def.desc, eyebrow: def.group, back: '#/reports', actions: actions() })}<div id="rpt-ctl">${controls()}</div><div id="rpt-out"></div>`);
  const out = el.querySelector('#rpt-out');
  const headLines = () => {
    const title = model?.title || def.title;
    const per = def.kind === 'asof' ? asOfText(S.asOf) : def.kind === 'year' ? `Tax year ${S.year}` : periodText({ from: S.from, to: S.to });
    const basis = def.basis ? `${S.basis === 'cash' ? 'Cash' : 'Accrual'} basis` : '';
    return { title, sub: model?.subtitle, per, basis };
  };
  const headHTML = () => { const h = headLines(); return `<div class="report-head"><div class="rpt-biz">${esc(prof().businessName || 'Ledgerly')}</div><h2>${esc(h.title)}</h2>${h.sub ? `<div class="rpt-sub">${esc(h.sub)}</div>` : ''}<div class="muted">${esc(h.per)}${h.basis ? ' · ' + esc(h.basis) : ''}</div></div>`; };
  function draw() {
    try { model = def.run(paramsFor(def, S)); } catch (e) { console.error(e); model = { columns: [], rows: [], empty: { title: 'This report could not be built', text: String(e.message || e) } }; }
    const o = { collapsed, whole: S.whole };
    let body;
    if (model.empty) body = String(emptyState({ title: model.empty.title, text: model.empty.text, action: model.empty.action ? raw(model.empty.action) : '', iconName: 'bar-chart' }));
    else body = `${bannerHTML(model.banner)}${!model.banner && model.reconciled ? `<div class="rpt-banner ok">${esc(model.reconciled)}</div>` : ''}${model.chart || ''}<div class="rpt-scroll">${tableHTML(model, o)}</div>${model.notes?.length ? `<ul class="rpt-notes">${model.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`;
    out.innerHTML = `<section class="report rpt" aria-label="${esc(def.title)}">${headHTML()}${body}</section>`;
    bindChartTips(out);
  }
  const sync = () => { history.replaceState(null, '', `#/reports/${def.id === 'detail' ? 'quickreport' : def.id}${stateQuery(def, S) ? '?' + stateQuery(def, S) : ''}`); };
  const refresh = (redrawControls = false) => { sync(); if (redrawControls) { el.querySelector('#rpt-ctl').innerHTML = String(controls()); wire(); } draw(); };
  function wire() {
    const ctl = el.querySelector('#rpt-ctl');
    if (def.kind === 'period') bindRange(ctl, (r) => { S.preset = r.preset; S.from = r.from; S.to = r.to; refresh(); });
  }
  wire();
  const un = [
    on(el, 'change', '[data-asof]', (e, t) => { S.asOf = t.value || todayISO(); refresh(); }),
    on(el, 'change', '[data-year]', (e, t) => { S.year = t.value; refresh(); }),
    on(el, 'click', '[data-basis]', (e, t) => { S.basis = t.dataset.basis; refresh(true); }),
    on(el, 'change', '[data-cols]', (e, t) => { S.cols = t.value; if (S.cols !== 'total') S.compare = 'none'; refresh(true); }),
    on(el, 'change', '[data-compare]', (e, t) => { S.compare = t.value; if (S.compare !== 'none' && def.cols) S.cols = 'total'; refresh(true); }),
    on(el, 'change', '[data-extra]', (e, t) => { S.extras[t.dataset.extra] = t.value; refresh(); }),
    on(el, 'change', '[data-pct]', (e, t) => { S.pctInc = t.checked; refresh(); }),
    on(el, 'change', '[data-whole]', (e, t) => { S.whole = t.checked; refresh(); }),
    on(el, 'click', '[data-collapse]', (e, t) => { e.stopPropagation(); const id = t.dataset.collapse; collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id); draw(); }),
    on(el, 'click', 'tr[data-href]', (e, t) => { if (e.target.closest('a,button,input,select')) return; location.hash = t.dataset.href.replace(/^#/, ''); }),
    on(el, 'click', '[data-act="fav"]', () => {
      const cur = prof().favoriteReports || []; const next = isFav() ? cur.filter((x) => x !== def.id) : [...cur, def.id];
      store.setProfile({ favoriteReports: next }, { summary: 'Updated favorite reports' }); toast(isFav() ? 'Added to favorites' : 'Removed from favorites');
      el.querySelector('[data-act="fav"] span').textContent = isFav() ? 'Favorited' : 'Favorite';
    }),
    on(el, 'click', '[data-act="csv"]', () => {
      const h = headLines();
      download(`${def.id}-${todayISO()}.csv`, csvOf(model, [prof().businessName || 'Ledgerly', h.title, h.per, h.basis, `Generated ${todayISO()}`].filter(Boolean)), 'text/csv;charset=utf-8');
      toast('CSV downloaded');
    }),
    on(el, 'click', '[data-act="print"]', () => {
      const h = headLines();
      const style = document.querySelector('style[data-page="reports"]')?.textContent || '';
      printHTML(`${h.title} — ${prof().businessName || 'Ledgerly'}`, `<style>${style}</style><div class="report rpt">${headHTML()}${model.chart || ''}${model.empty ? '' : tableHTML(model, { expandAll: true, whole: S.whole, print: true })}${model.notes?.length ? `<ul class="rpt-notes">${model.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}<p class="muted small">Generated ${esc(fmtDate(todayISO()))} by Ledgerly</p></div>`);
    }),
    on(el, 'click', '[data-act="save"]', () => {
      openModal({
        title: 'Save as custom report', size: 'sm',
        body: String(html`<p class="muted small">Saves the current options (range, basis, columns, filters) so you can reopen the report from the catalog.</p>${field({ label: 'Report name', name: 'name', value: `${def.title}${S.basis === 'cash' ? ' (cash)' : ''}`, required: true })}`),
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Save report', kind: 'primary', onClick: (root) => {
          const { name } = readForm(root); if (!name.trim()) return false;
          const list = prof().savedReports || [];
          store.setProfile({ savedReports: [...list, { id: `sr_${Date.now().toString(36)}`, name: name.trim(), reportId: def.id === 'detail' ? 'quickreport' : def.id, query: stateQuery(def, S) }] }, { summary: `Saved report "${name.trim()}"` });
          toast('Report saved to the catalog');
        } }],
      });
    }),
  ];
  draw();
  ctx.onChange(() => { if (document.body.classList.contains('modal-open')) return; draw(); });
  return () => un.forEach((u) => u());
}
const yearOptions = () => { const y = +todayISO().slice(0, 4); return [y, y - 1, y - 2, y - 3].map((v) => [String(v), String(v)]); };

// ---------------------------------------------------------------- catalog page
function renderCatalog(el, ctx) {
  ensureStyle();
  let q = ''; let tab = ctx.query?.tab || 'all';
  const fav = () => new Set(prof().favoriteReports || []);
  const rowHTML = (r) => `<div class="rpt-row"><button type="button" class="rpt-star ${fav().has(r.id) ? 'on' : ''}" data-star="${r.id}" aria-label="${fav().has(r.id) ? 'Remove from favorites' : 'Add to favorites'}: ${esc(r.title)}" aria-pressed="${fav().has(r.id)}">${icon('sparkle', 16)}</button><a class="rpt-link" href="#/reports/${r.id}"><b>${esc(r.title)}</b><span>${esc(r.desc)}</span></a></div>`;
  function draw() {
    const f = fav(); const match = (r) => !q || `${r.title} ${r.desc} ${r.kw || ''} ${r.group}`.toLowerCase().includes(q);
    const recent = lsGet('ledgerly.reports.recent', []).map((id) => BY_ID.get(id)).filter(Boolean).filter(match);
    const saved = (prof().savedReports || []).filter((s) => !q || s.name.toLowerCase().includes(q));
    const favs = REPORTS.filter((r) => f.has(r.id) && match(r));
    let groups = Object.values(G).map((g) => [g, REPORTS.filter((r) => r.group === g && match(r))]).filter(([, l]) => l.length);
    if (tab === 'favorites') groups = [];
    const chips = [['all', 'All reports'], ['favorites', `Favorites${f.size ? ` (${f.size})` : ''}`]].map(([id, l]) => `<a class="btn btn-sm ${tab === id ? 'btn-primary' : 'btn-secondary'}" href="#/reports${id === 'all' ? '' : '?tab=' + id}" data-tab="${id}">${l}</a>`).join('');
    let h = `<div class="rpt-chips">${chips}<label class="search-input rpt-search">${icon('search', 15)}<input type="search" data-search placeholder="Search reports…" value="${esc(q)}" aria-label="Search reports"></label></div>`;
    if (saved.length) h += `<div class="card rpt-group rpt-saved mb"><h2>Saved reports <small>${saved.length}</small></h2>${saved.map((s) => `<div class="rpt-row"><span class="rpt-star on" style="cursor:default">${icon('check-square', 16)}</span><a class="rpt-link" href="#/reports/${s.reportId}${s.query ? '?' + esc(s.query) : ''}"><b>${esc(s.name)}</b><span>${esc(BY_ID.get(s.reportId)?.title || s.reportId)}</span></a><button class="del" data-del="${s.id}" aria-label="Delete saved report ${esc(s.name)}">${icon('trash', 15)}</button></div>`).join('')}</div>`;
    if (favs.length && (tab === 'favorites' || !q)) h += `<div class="card rpt-group mb"><h2>Favorites <small>${favs.length}</small></h2>${favs.map(rowHTML).join('')}</div>`;
    else if (tab === 'favorites') h += String(emptyState({ title: 'No favorites yet', text: 'Click the star next to any report to pin it here.', iconName: 'sparkle' }));
    if (tab === 'all' && recent.length && !q) h += `<div class="mb"><div class="section-title"><span>Recently run</span></div><div class="row">${recent.slice(0, 6).map((r) => `<a class="chip" href="#/reports/${r.id}">${esc(r.title)}</a>`).join('')}</div></div>`;
    if (tab === 'all') {
      if (!groups.length) h += String(emptyState({ title: 'No reports match', text: `Nothing matches “${q}”.`, iconName: 'search' }));
      else h += `<div class="rpt-cat-grid">${groups.map(([g, l]) => `<section class="card rpt-group"><h2>${esc(g)} <small>${l.length}</small></h2>${l.map(rowHTML).join('')}</section>`).join('')}</div>`;
    }
    const keep = el.querySelector('[data-search]') === document.activeElement; const pos = keep ? el.querySelector('[data-search]').selectionStart : 0;
    el.querySelector('#rpt-cat').innerHTML = h;
    if (keep) { const i = el.querySelector('[data-search]'); i.focus(); i.setSelectionRange(pos, pos); }
  }
  el.innerHTML = String(html`${pageHeader({ title: 'Reports', subtitle: 'Financial statements, receivables and payables, sales, expenses and tax reports. All built from the same ledger.' })}<div id="rpt-cat"></div>`);
  draw();
  const un = [
    on(el, 'input', '[data-search]', (e, t) => { q = t.value.trim().toLowerCase(); draw(); }),
    on(el, 'click', '[data-star]', (e, t) => { e.preventDefault(); const id = t.dataset.star; const cur = prof().favoriteReports || []; store.setProfile({ favoriteReports: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] }, { summary: 'Updated favorite reports' }); draw(); }),
    on(el, 'click', '[data-tab]', (e, t) => { e.preventDefault(); tab = t.dataset.tab; draw(); }),
    on(el, 'click', '[data-del]', async (e, t) => { if (await confirmDialog({ title: 'Delete saved report?', text: 'The report itself is not affected.', confirmLabel: 'Delete', danger: true })) { store.setProfile({ savedReports: (prof().savedReports || []).filter((s) => s.id !== t.dataset.del) }, { summary: 'Deleted saved report' }); draw(); } }),
  ];
  return () => un.forEach((u) => u());
}

export default {
  title: (r) => { const id = r?.params?.[0]; return id && BY_ID.get(id) ? BY_ID.get(id).title : 'Reports'; },
  async render(el, ctx) {
    const id = ctx.params[0];
    if (!id) return renderCatalog(el, ctx);
    const def = BY_ID.get(id);
    if (!def) { el.innerHTML = String(emptyState({ title: 'Report not found', text: 'That report does not exist.', action: raw('<a class="btn btn-primary" href="#/reports">All reports</a>') })); return; }
    return renderReport(el, ctx, def);
  },
};
