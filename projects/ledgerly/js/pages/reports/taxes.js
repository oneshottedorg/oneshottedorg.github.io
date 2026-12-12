// Tax Center (#/taxes): estimator, Schedule C, sales tax, 1099s, deductions. Estimates only.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, on, pageHeader, button, kpi, tabs, openModal, field, readForm, toast, printHTML, emptyState, options, accountOptions, assertUnlocked, badge, confirmDialog } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import { fmtMoney, fmtDate, todayISO, diffDays, toCSV, download, startOfMonth, endOfMonth, sum } from '../../core/util.js';
import { barChart, donutChart, legend, bindChartTips } from '../../core/charts.js';
import { scheduleC, salesTaxByRate, salesTaxPayments, contractorPayments, homeOfficeSimplified, detailHref, docRoute } from './lib.js';
import { estimateTax, safeHarbor, quarterDates, salesTaxDue, yearFraction, tableFor, STATUS_LABEL, FEDERAL_NOTE, TAX_TABLES } from './taxcalc.js';
import { runSchedC } from './defs-ops.js';
import { tableHTML, ensureStyle } from './reports.js';

const CSS = `
.tx-note{display:flex;gap:10px;align-items:flex-start;padding:10px 14px;border-radius:8px;background:var(--brass-soft);color:var(--ink-2);font-size:12.5px;margin-bottom:16px;border:1px solid color-mix(in srgb,var(--brass) 35%,transparent)}
.tx-note svg{flex:none;color:var(--brass);margin-top:1px}
.tx-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.tx-top select{width:auto;min-width:96px}
.tx-calc{width:100%;border-collapse:collapse;font-size:13.5px}
.tx-calc td{padding:7px 0;border-bottom:1px dashed var(--line)}
.tx-calc td:last-child{text-align:right;font-family:var(--font-mono);font-variant-numeric:tabular-nums;white-space:nowrap}
.tx-calc tr.sub td{font-weight:600;border-bottom:1px solid var(--line-2)}
.tx-calc tr.tot td{font-weight:700;border-top:1px solid var(--ink);border-bottom:3px double var(--ink);padding-top:9px}
.tx-calc td small{color:var(--muted);display:block;font-size:11.5px}
.tx-big{font:600 34px/1.1 var(--font-display);letter-spacing:-.01em}
.tx-q td.due-soon{color:var(--warn);font-weight:600}
.tx-bar{height:8px;border-radius:6px;background:var(--surface-3);overflow:hidden}
.tx-bar i{display:block;height:100%;background:var(--accent)}
.tx-check{display:flex;gap:10px;padding:9px 0;border-bottom:1px dashed var(--line);align-items:flex-start}
.tx-check:last-child{border-bottom:0}
.tx-check input{margin-top:3px}
.tx-check b{font-weight:500;display:block}
.tx-check span{color:var(--muted);font-size:12.5px}
.tx-form{font:13px/1.5 var(--font-ui);color:#111;background:#fff;border:2px solid #444;padding:18px;max-width:640px;margin:0 auto}
.tx-form h3{font:700 16px var(--font-ui);margin-bottom:2px}
.tx-form .box{border:1px solid #444;padding:6px 8px;margin:6px 0}
.tx-form .watermark{color:#b00;font-weight:700;letter-spacing:.1em;font-size:11px;text-transform:uppercase}
.tx-sec-card{padding:16px 18px}
.tx-sec-card h3{font-size:14.5px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:8px}
@media(max-width:760px){.tx-big{font-size:28px}}
`;
const $0 = (c) => fmtMoney(c, { whole: true });
const prof = () => store.profile();
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
const TABS = [['overview', 'Overview'], ['estimated', 'Estimated taxes'], ['schedc', 'Schedule C'], ['sales', 'Sales tax'], ['1099', '1099s'], ['deductions', 'Deductions']];
const note = () => html`<div class="tx-note">${raw(icon('info', 16))}<div><b>Estimate, not tax advice.</b> ${FEDERAL_NOTE}</div></div>`;

// ---------------------------------------------------------------- data
function compute(year, ann) {
  const today = todayISO(); const y = Number(year); const cur = today.slice(0, 4) === String(y);
  const from = `${y}-01-01`; const to = cur ? today : `${y}-12-31`;
  const sc = scheduleC({ from, to, basis: 'cash' });
  const frac = cur ? yearFraction(y, today) : 1;
  const annualize = cur && ann;
  const projected = annualize ? Math.round(sc.net31 / frac) : sc.net31;
  const t = prof().tax || {};
  const est = estimateTax({ year: y, netProfit: projected, tax: t, seHealth: t.seHealth || 0, retirement: t.retirement || 0 });
  const sh = safeHarbor({ currentFederal: est.federal, priorYearTax: t.priorYearTax || 0, priorYearAGI: t.priorYearAGI || 0 });
  const pays = store.all('taxPayments').filter((p) => !ledger.isVoid(p) && p.kind !== 'sales_tax' && Number(p.year) === y);
  const qd = quarterDates(y);
  const quarterly = Math.round(sh.required / 4);
  const rows = qd.map((d) => {
    const paid = sum(pays.filter((p) => p.kind === 'federal_est' && Number(p.quarter) === d.q), (p) => p.amount);
    const remaining = Math.max(0, quarterly - paid); const days = diffDays(d.due, today);
    const status = !quarterly ? 'none' : paid >= quarterly ? 'paid' : days < 0 ? 'overdue' : days <= 30 ? 'soon' : 'upcoming';
    return { ...d, paid, remaining, days, status, due_amt: quarterly };
  });
  const paidFed = sum(pays.filter((p) => p.kind === 'federal_est'), (p) => p.amount), paidState = sum(pays.filter((p) => p.kind === 'state_est'), (p) => p.amount);
  const unpaid = rows.filter((r) => r.status !== 'paid' && r.status !== 'none');
  const next = unpaid.find((r) => r.days >= 0) || unpaid[unpaid.length - 1] || null;
  return { y, cur, from, to, sc, frac, annualize, projected, est, sh, pays, rows, quarterly, paidFed, paidState, next, today };
}
const bankOpts = () => accountOptions({ subtypes: ['bank', 'cash'] });

// ---------------------------------------------------------------- modals
function settingsModal(done) {
  const t = prof().tax || {}; const ho = prof().homeOffice || {};
  openModal({
    title: 'Tax settings', size: 'md',
    body: String(html`<p class="muted small">Used by the estimator. Stored only in this browser.</p><div class="form-grid">
      ${field({ label: 'Filing status', name: 'filingStatus', type: 'select', options: Object.entries(STATUS_LABEL), value: t.filingStatus || 'single' })}
      ${field({ label: 'State income tax rate (%)', name: 'stateRate', type: 'number', step: '0.01', value: t.stateRate ?? 0, hint: 'Flat estimate on AGI' })}
      ${field({ label: 'W-2 wages (annual)', name: 'w2Wages', type: 'money', value: t.w2Wages || 0, hint: 'Uses up the Social Security wage base' })}
      ${field({ label: 'Other taxable income', name: 'otherIncome', type: 'money', value: t.otherIncome || 0 })}
      ${field({ label: 'Prior-year total tax', name: 'priorYearTax', type: 'money', value: t.priorYearTax || 0, hint: 'For safe harbor' })}
      ${field({ label: 'Prior-year AGI', name: 'priorYearAGI', type: 'money', value: t.priorYearAGI || 0, hint: 'Over $150,000 means 110% rule' })}
      ${field({ label: 'Self-employed health insurance', name: 'seHealth', type: 'money', value: t.seHealth || 0, hint: 'Annual premiums, deducted on Schedule 1' })}
      ${field({ label: 'Retirement contribution (SEP / Solo 401k)', name: 'retirement', type: 'money', value: t.retirement || 0, hint: 'Annual, deducted on Schedule 1' })}
      ${field({ label: 'Home office method', name: 'hoMethod', type: 'select', options: [['simplified', 'Simplified ($5 per sq ft)'], ['none', 'None']], value: ho.method || 'none' })}
      ${field({ label: 'Home office square feet', name: 'sqft', type: 'number', min: 0, max: 5000, value: ho.sqft || 0, hint: 'Max 300 sq ft counts' })}
    </div>`),
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Save settings', kind: 'primary', onClick: (root) => {
      const v = readForm(root);
      store.setProfile({ tax: { ...t, filingStatus: v.filingStatus, stateRate: Number(v.stateRate) || 0, w2Wages: v.w2Wages, otherIncome: v.otherIncome, priorYearTax: v.priorYearTax, priorYearAGI: v.priorYearAGI, seHealth: v.seHealth, retirement: v.retirement }, homeOffice: { ...ho, method: v.hoMethod, sqft: Number(v.sqft) || 0 } }, { summary: 'Tax settings updated' });
      toast('Tax settings saved'); done?.();
    } }],
  });
}
function paymentModal(d, { kind = 'federal_est', quarter, amount }) {
  const rows = d.rows;
  openModal({
    title: 'Record estimated tax payment', size: 'sm',
    body: String(html`<p class="muted small">Recorded as an owner's draw: estimated tax is not a business expense.</p><div class="form-grid">
      ${field({ label: 'Tax', name: 'kind', type: 'select', options: [['federal_est', 'Federal (Form 1040-ES)'], ['state_est', 'State estimated']], value: kind })}
      ${field({ label: 'Quarter', name: 'quarter', type: 'select', options: rows.map((r) => [r.q, `${r.label} · due ${fmtDate(r.due, 'short')}`]), value: quarter })}
      ${field({ label: 'Date paid', name: 'date', type: 'date', value: todayISO(), required: true })}
      ${field({ label: 'Amount', name: 'amount', type: 'money', value: amount || 0, required: true })}
      ${field({ label: 'Paid from', name: 'accountId', type: 'select', options: bankOpts(), value: 'acc_1000', cls: 'span-all' })}
      ${field({ label: 'Memo', name: 'memo', value: '', placeholder: 'e.g. IRS Direct Pay confirmation', cls: 'span-all' })}
    </div>`),
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Record payment', kind: 'primary', onClick: (root) => {
      const v = readForm(root);
      if (!v.amount || v.amount <= 0 || !v.date) { toast('Enter a date and an amount', { kind: 'danger' }); return false; }
      if (!assertUnlocked(v.date)) return false;
      store.insert('taxPayments', { date: v.date, kind: v.kind, year: d.y, quarter: Number(v.quarter), amount: v.amount, accountId: v.accountId, memo: v.memo || '' });
      toast('Payment recorded');
    } }],
  });
}
function salesPaymentModal(y, q, amount) {
  openModal({
    title: 'File return / record sales tax payment', size: 'sm',
    body: String(html`<p class="muted small">Reduces Sales Tax Payable. Filing itself happens on your state's website.</p><div class="form-grid">
      ${field({ label: 'Period', name: 'q', type: 'select', options: [1, 2, 3, 4].map((n) => [n, `Q${n} ${y}`]), value: q })}
      ${field({ label: 'Date paid', name: 'date', type: 'date', value: todayISO(), required: true })}
      ${field({ label: 'Amount', name: 'amount', type: 'money', value: amount || 0, required: true })}
      ${field({ label: 'Paid from', name: 'accountId', type: 'select', options: bankOpts(), value: 'acc_1000' })}
      ${field({ label: 'Memo', name: 'memo', value: '', cls: 'span-all' })}
    </div>`),
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Record payment', kind: 'primary', onClick: (root) => {
      const v = readForm(root);
      if (!v.amount || v.amount <= 0) { toast('Enter an amount', { kind: 'danger' }); return false; }
      if (!assertUnlocked(v.date)) return false;
      store.insert('taxPayments', { date: v.date, kind: 'sales_tax', year: Number(y), quarter: Number(v.q), period: `${y}-Q${v.q}`, amount: v.amount, accountId: v.accountId, memo: v.memo || '' });
      toast('Sales tax payment recorded');
    } }],
  });
}
function form1099(r, year) {
  const p = prof();
  const body = `<div class="tx-form"><div class="watermark">Practice copy · not for filing</div><h3>Form 1099-NEC · ${esc(year)}</h3><div class="muted">Nonemployee compensation</div>
    <div class="box"><b>Payer</b><br>${esc(p.legalName || p.businessName || '')}<br>${esc(p.address?.line1 || '')} ${esc(p.address?.city || '')} ${esc(p.address?.state || '')} ${esc(p.address?.zip || '')}<br>EIN ${esc(p.ein || 'XX-XXXXXXX')}</div>
    <div class="box"><b>Recipient</b><br>${esc(r.vendor.name)}${r.vendor.company ? ' · ' + esc(r.vendor.company) : ''}<br>${esc(r.vendor.address?.line1 || '')} ${esc(r.vendor.address?.city || '')} ${esc(r.vendor.address?.state || '')} ${esc(r.vendor.address?.zip || '')}<br>TIN ${esc(r.vendor.taxId || 'MISSING: request Form W-9')}</div>
    <div class="box"><b>Box 1 · Nonemployee compensation</b><div style="font:700 22px ui-monospace,monospace">${esc(fmtMoney(r.direct))}</div></div>
    <div class="box"><b>Box 4 · Federal income tax withheld</b> $0.00</div>
    <p class="muted" style="font-size:11px">Simulation generated by Ledgerly. Official forms are filed with the IRS by Jan 31 using IRS-approved software or the IRS IRIS portal. Card payments (${esc(fmtMoney(r.card))}) are excluded; they are reported by the card processor on Form 1099-K.</p></div>`;
  openModal({ title: `1099-NEC · ${r.vendor.name}`, size: 'md', body, actions: [{ label: 'Close', kind: 'ghost' }, { label: 'Print', kind: 'primary', onClick: () => { printHTML(`1099-NEC ${r.vendor.name}`, `<style>${CSS}</style>${body}`); return false; } }] });
}

// ---------------------------------------------------------------- tabs
function overview(d) {
  const e = d.est; const n = d.next; const tot = e.totalTax;
  const chartItems = [{ label: 'Federal income tax', value: Math.max(0, e.incomeTax), color: 'var(--chart-1)' }, { label: 'Self-employment tax', value: Math.max(0, e.seTax + e.addl), color: 'var(--chart-2)' }, { label: 'State (flat estimate)', value: Math.max(0, e.state), color: 'var(--chart-3)' }];
  const alerts = [];
  const c = contractorPayments(d.y); const miss = c.rows.filter((r) => r.reportable && !r.hasTaxId);
  if (miss.length) alerts.push(html`<li>${raw(icon('alert', 14))} ${miss.length} contractor${miss.length > 1 ? 's' : ''} over the 1099 threshold ${miss.length > 1 ? 'are' : 'is'} missing a tax ID. <a href="#/taxes?tab=1099&year=${d.y}">Review 1099s</a></li>`);
  const stBal = ledger.balance(ledger.sys('salesTax').id);
  if (stBal > 0) alerts.push(html`<li>${raw(icon('percent', 14))} Sales tax payable is ${$0(stBal)}. <a href="#/taxes?tab=sales&year=${d.y}">Sales tax</a></li>`);
  if (!(prof().tax?.priorYearTax)) alerts.push(html`<li>${raw(icon('info', 14))} Add last year's total tax to enable the safe-harbor shortcut. <a href="#" data-act="settings">Tax settings</a></li>`);
  if (d.next?.status === 'overdue') alerts.push(html`<li>${raw(icon('alert', 14))} ${d.next.label} estimated payment was due ${fmtDate(d.next.due)}.</li>`);
  return html`<div class="grid grid-4 mb">
    ${kpi({ label: d.cur ? 'Net profit so far' : 'Net profit', value: $0(d.sc.net31), sub: 'Schedule C line 31, cash basis' })}
    ${kpi({ label: d.annualize ? 'Projected full-year profit' : 'Profit used for estimate', value: $0(d.projected), sub: d.annualize ? `YTD ÷ ${(d.frac * 100).toFixed(0)}% of year` : 'Actual' })}
    ${kpi({ label: 'Estimated total tax', value: $0(tot), tone: tot > 0 ? '' : 'ok', sub: `Effective rate ${(e.effective * 100).toFixed(1)}%` })}
    ${kpi({ label: 'Set aside', value: `${(e.setAside * 100).toFixed(0)}%`, sub: 'of every payment you receive' })}
  </div>
  <div class="grid grid-main-side mb">
    <div class="card tx-sec-card"><h3>Estimated payments · ${d.y}</h3>
      ${d.cur || d.y > +todayISO().slice(0, 4) || true ? raw(barChart({ labels: d.rows.map((r) => r.label), series: [{ name: 'Suggested', values: d.rows.map((r) => d.quarterly), color: 'var(--chart-2)' }, { name: 'Paid', values: d.rows.map((r) => r.paid), color: 'var(--chart-1)' }], height: 190 })) : ''}
      ${raw(legend([{ name: 'Suggested per quarter', color: 'var(--chart-2)' }, { name: 'Paid', color: 'var(--chart-1)' }]))}
      <div class="row-between mt"><div>${n ? html`<b>${n.label} · ${fmtDate(n.due)}</b> <span class="muted">(${n.days < 0 ? `${-n.days} days late` : n.days === 0 ? 'today' : `in ${n.days} days`})</span><div class="tx-big">${$0(n.remaining)}</div>` : html`<b>All estimated payments are up to date.</b>`}</div>${n ? button('Record payment', { kind: 'primary', act: 'pay', attrs: `data-q="${n.q}" data-amt="${n.remaining}"`, iconName: 'plus' }) : ''}</div>
    </div>
    <div class="card tx-sec-card"><h3>Where the tax comes from</h3>
      ${tot > 0 ? html`<div class="row" style="justify-content:center">${raw(donutChart({ items: chartItems, size: 150, centerLabel: 'Total', centerValue: fmtMoney(tot, { whole: true }) }))}</div>${raw(legend(chartItems.map((c) => ({ name: c.label, color: c.color }))))}` : html`<p class="muted">No tax expected yet: profit is below the filing threshold.</p>`}
      <ul class="stat-list mt"><li><span>Income tax</span><span class="num">${$0(e.incomeTax)}</span></li><li><span>Self-employment tax</span><span class="num">${$0(e.seTax + e.addl)}</span></li><li><span>State</span><span class="num">${$0(e.state)}</span></li></ul>
    </div>
  </div>
  <div class="card tx-sec-card"><h3>Heads up</h3>${alerts.length ? html`<ul class="stat-list">${alerts}</ul>` : html`<p class="muted">Nothing needs attention.</p>`}</div>`;
}
function calcRow(label, val, cls = '', sub = '') { return html`<tr class="${cls}"><td>${label}${sub ? html`<small>${sub}</small>` : ''}</td><td>${val}</td></tr>`; }
function estimated(d) {
  const e = d.est; const t = prof().tax || {}; const T = e.table; const sh = d.sh;
  const qrows = d.rows.map((r) => html`<tr><td><b>${r.label}</b><span class="cell-sub">${r.covers}</span></td><td class="${r.status === 'soon' || r.status === 'overdue' ? 'due-soon' : ''}">${fmtDate(r.due)}${r.status === 'overdue' ? html` <span class="badge badge-danger">overdue</span>` : r.status === 'soon' ? html` <span class="badge badge-warn">due soon</span>` : ''}</td><td class="a-right num">${$0(r.due_amt)}</td><td class="a-right num">${$0(r.paid)}</td><td class="a-right num">${$0(r.remaining)}</td><td class="a-right">${r.status === 'paid' ? badge('paid') : button('Record', { kind: 'secondary', size: 'sm', act: 'pay', attrs: `data-q="${r.q}" data-amt="${r.remaining}"` })}</td></tr>`);
  const payList = d.pays.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  return html`<div class="grid grid-2 mb">
    <div class="card tx-sec-card"><h3>Tax estimate ${d.y}${raw(` <span class="badge badge-muted">${esc(STATUS_LABEL[e.status])}</span>`)}</h3>
      <table class="tx-calc"><tbody>
        ${calcRow('Net profit (Schedule C)', $0(d.projected), '', d.annualize ? `Annualized from ${$0(d.sc.net31)} year to date` : 'Actual for the year')}
        ${calcRow('Net earnings from self-employment', $0(e.nse), '', '92.35% of profit')}
        ${calcRow('Social Security 12.4%', $0(e.ss), '', `Up to ${$0((T.ssBase * 100) - (t.w2Wages || 0))} of the wage base`)}
        ${calcRow('Medicare 2.9%', $0(e.medicare))}
        ${e.addl ? calcRow('Additional Medicare 0.9%', $0(e.addl)) : ''}
        ${calcRow('Self-employment tax', $0(e.seTax + e.addl), 'sub')}
        ${calcRow('Deduction: half of SE tax', `−${$0(e.halfSE)}`)}
        ${calcRow('Adjusted gross income', $0(e.agi), 'sub', `Includes ${$0((t.w2Wages || 0) + (t.otherIncome || 0))} other income, less health/retirement entered in settings`)}
        ${calcRow(`Standard deduction (${STATUS_LABEL[e.status]})`, `−${$0(e.std)}`)}
        ${calcRow('QBI deduction (20%, simplified)', `−${$0(e.qbi)}`)}
        ${calcRow('Taxable income', $0(e.taxable), 'sub')}
        ${calcRow('Federal income tax', $0(e.incomeTax), '', `${T.projected ? 'Projected' : ''} ${T.year} brackets`)}
        ${calcRow(`State estimate (${t.stateRate || 0}%)`, $0(e.state))}
        ${calcRow('Total estimated tax', $0(e.totalTax), 'tot')}
      </tbody></table>
      ${e.qbiWarn ? html`<div class="tx-note mt">${raw(icon('alert', 16))}<div>${e.qbiWarn}</div></div>` : ''}
      <p class="muted small mt">Effective rate ${(e.effective * 100).toFixed(1)}% · marginal about ${(e.marginal * 100).toFixed(0)}% on the next dollar. ${T.certainty}</p>
      <div class="row mt">${button('Tax settings', { kind: 'secondary', size: 'sm', act: 'settings', iconName: 'settings' })}</div>
    </div>
    <div class="stack">
      <div class="card tx-sec-card"><h3>Safe harbor</h3>
        <table class="tx-calc"><tbody>
          ${calcRow("90% of this year's federal tax", $0(sh.h90))}
          ${calcRow(`${Math.round(sh.mult * 100)}% of last year's tax`, sh.hPrior != null ? $0(sh.hPrior) : 'Add in settings')}
          ${calcRow('Pay at least', $0(sh.required), 'tot', sh.basis)}
        </tbody></table>
        <p class="muted small mt">Paying the smaller amount in four equal installments avoids the underpayment penalty. Suggested per quarter: <b>${$0(d.quarterly)}</b>.</p>
      </div>
      <div class="card tx-sec-card"><h3>Set-aside rule</h3><div class="tx-big">${(e.setAside * 100).toFixed(0)}%</div><p class="muted small">Move this share of every customer payment into your tax savings account. On a ${$0(100000)} payment that is ${$0(Math.round(100000 * e.setAside))}.</p></div>
    </div>
  </div>
  <div class="table-wrap mb"><div class="table-scroll"><table class="table tx-q"><thead><tr><th>Installment</th><th>Due</th><th class="a-right">Suggested</th><th class="a-right">Paid</th><th class="a-right">Remaining</th><th></th></tr></thead><tbody>${qrows}</tbody>
    <tfoot><tr><td colspan="3">Federal paid for ${d.y}</td><td class="a-right num">${$0(d.paidFed)}</td><td class="a-right num">${$0(Math.max(0, sh.required - d.paidFed))}</td><td></td></tr></tfoot></table></div></div>
  <div class="card"><div class="card-head"><h3>Payments recorded</h3>${button('Record payment', { kind: 'primary', size: 'sm', act: 'pay', iconName: 'plus' })}</div>
    ${payList.length ? html`<div class="table-scroll"><table class="table"><thead><tr><th>Date</th><th>Tax</th><th>Quarter</th><th>Memo</th><th class="a-right">Amount</th><th></th></tr></thead><tbody>${payList.map((p) => html`<tr><td>${fmtDate(p.date)}</td><td>${p.kind === 'state_est' ? 'State' : 'Federal'}</td><td>Q${p.quarter}</td><td class="muted">${p.memo || ''}</td><td class="a-right num">${$0(p.amount)}</td><td class="a-right"><button class="btn btn-ghost btn-sm" data-del-pay="${p.id}" aria-label="Delete payment">${raw(icon('trash', 14))}</button></td></tr>`)}</tbody></table></div>` : html`<div class="empty-mini">No estimated payments recorded for ${d.y}.</div>`}</div>`;
}
function schedc(d) {
  const model = runSchedC({ from: d.from, to: d.to, basis: 'cash' }); const s = d.sc;
  return html`<div class="grid grid-4 mb">
    ${kpi({ label: 'Gross receipts', value: $0(s.gross1), sub: 'Line 1' })}${kpi({ label: 'Gross profit', value: $0(s.gross5), sub: 'Line 5' })}${kpi({ label: 'Total expenses', value: $0(s.expenses28 + s.home30), sub: 'Lines 28 + 30' })}${kpi({ label: 'Net profit', value: $0(s.net31), sub: 'Line 31', tone: s.net31 < 0 ? 'danger' : 'ok' })}
  </div>
  <div class="row mb">${button('Edit tax settings', { kind: 'secondary', size: 'sm', act: 'settings', iconName: 'settings' })}${button('Print Schedule C', { kind: 'secondary', size: 'sm', act: 'print-c', iconName: 'printer' })}${button('Open full report', { kind: 'ghost', size: 'sm', href: `#/reports/schedule-c?range=custom&from=${d.from}&to=${d.to}&basis=cash` })}</div>
  <section class="report rpt" id="schedc-report"><div class="report-head"><div class="rpt-biz">${prof().businessName || ''}</div><h2>Schedule C · Profit or Loss From Business</h2><div class="muted">${fmtDate(d.from)} – ${fmtDate(d.to)} · Cash basis${d.cur ? ' · year to date' : ''}</div></div><div class="rpt-scroll">${raw(tableHTML(model, { collapsed: collapsedSet }))}</div><ul class="rpt-notes">${model.notes.map((n) => html`<li>${n}</li>`)}</ul></section>`;
}
let collapsedSet = new Set();
function salesTab(d) {
  const y = d.y; const qs = [1, 2, 3, 4].map((q) => {
    const from = `${y}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`; const to = endOfMonth(`${y}-${String(q * 3).padStart(2, '0')}-01`);
    const r = salesTaxByRate({ from, to, basis: 'accrual' });
    const paid = sum(store.all('taxPayments').filter((p) => p.kind === 'sales_tax' && !ledger.isVoid(p) && Number(p.year) === Number(y) && Number(p.quarter) === q), (p) => p.amount);
    const due = salesTaxDue(y, q); const owed = r.total.tax - paid; const days = diffDays(due, todayISO());
    const status = from > todayISO() ? 'future' : owed <= 0 ? 'paid' : days < 0 ? 'overdue' : 'open';
    return { q, from, to, r, paid, due, owed, days, status };
  });
  const yr = salesTaxByRate({ from: `${y}-01-01`, to: `${y}-12-31`, basis: 'accrual' });
  const hasTax = yr.total.tax > 0 || qs.some((q) => q.paid);
  if (!hasTax) return String(emptyState({ title: 'No sales tax collected', text: `You have not collected sales tax in ${y}. If you sell taxable goods, add a tax rate to your invoices.`, iconName: 'percent' }));
  const liab = ledger.balance(ledger.sys('salesTax').id);
  const next = qs.find((q) => q.status === 'open' || q.status === 'overdue');
  return html`<div class="grid grid-4 mb">
    ${kpi({ label: 'Tax payable today', value: $0(liab), sub: 'Per ledger', tone: liab > 0 ? 'warn' : 'ok' })}
    ${kpi({ label: `Collected in ${y}`, value: $0(yr.total.tax) })}
    ${kpi({ label: 'Taxable sales', value: $0(yr.total.taxable), sub: `${$0(yr.total.nonTaxable)} non-taxable` })}
    ${kpi({ label: 'Next return due', value: next ? fmtDate(next.due, 'short') : '—', sub: next ? `Q${next.q}: ${$0(next.owed)} owed` : 'Nothing due' })}
  </div>
  <div class="table-wrap mb"><div class="table-scroll"><table class="table"><thead><tr><th>Period</th><th class="a-right">Taxable sales</th><th class="a-right">Tax collected</th><th class="a-right">Paid</th><th class="a-right">Balance</th><th>Due</th><th></th></tr></thead><tbody>
    ${qs.map((q) => html`<tr><td><b>Q${q.q} ${y}</b></td><td class="a-right num">${$0(q.r.total.taxable)}</td><td class="a-right num">${$0(q.r.total.tax)}</td><td class="a-right num">${$0(q.paid)}</td><td class="a-right num">${$0(q.owed)}</td><td>${fmtDate(q.due)} ${q.status === 'overdue' ? html`<span class="badge badge-danger">overdue</span>` : q.status === 'paid' && q.r.total.tax ? badge('paid') : ''}</td><td class="a-right">${q.status === 'future' ? '' : button(q.owed > 0 ? 'File / pay' : 'Record payment', { kind: q.owed > 0 ? 'primary' : 'secondary', size: 'sm', act: 'pay-sales', attrs: `data-q="${q.q}" data-amt="${Math.max(0, q.owed)}"` })}</td></tr>`)}
  </tbody></table></div></div>
  <div class="table-wrap"><div class="card-head"><h3>By tax rate · ${y}</h3></div><div class="table-scroll"><table class="table"><thead><tr><th>Rate</th><th class="a-right">Total sales</th><th class="a-right">Taxable</th><th class="a-right">Tax collected</th></tr></thead><tbody>${yr.rows.map((r) => html`<tr><td>${r.rate ? `${r.rate.name} (${r.rate.rate}%)` : 'No sales tax'}</td><td class="a-right num">${$0(r.gross)}</td><td class="a-right num">${$0(r.taxable)}</td><td class="a-right num">${$0(r.tax)}</td></tr>`)}</tbody></table></div></div>`;
}
function tab1099(d) {
  const c = contractorPayments(d.y);
  if (!c.rows.length) return String(emptyState({ title: 'No 1099 contractors', text: 'Mark a vendor as a 1099 contractor and their payments are tracked here.', action: raw('<a class="btn btn-primary" href="#/vendors">Go to vendors</a>'), iconName: 'users' }));
  const over = c.rows.filter((r) => r.reportable);
  return html`<div class="grid grid-3 mb">${kpi({ label: 'Threshold', value: $0(c.threshold), sub: `Payments made in ${d.y}` })}${kpi({ label: '1099-NEC to file', value: String(over.length), sub: 'Due Jan 31', tone: over.length ? 'warn' : '' })}${kpi({ label: 'Missing tax ID', value: String(over.filter((r) => !r.hasTaxId).length), tone: over.some((r) => !r.hasTaxId) ? 'danger' : 'ok', sub: 'Request a Form W-9' })}</div>
  <div class="table-wrap"><div class="card-head"><h3>Contractors · ${d.y}</h3>${button('Export CSV', { kind: 'secondary', size: 'sm', act: 'csv-1099', iconName: 'download' })}</div><div class="table-scroll"><table class="table"><thead><tr><th>Vendor</th><th>Tax ID</th><th class="a-right">Check / ACH / cash</th><th class="a-right">Card (excluded)</th><th>Status</th><th></th></tr></thead><tbody>
  ${c.rows.map((r) => html`<tr><td><a class="cell-main" href="#/vendors/${r.vendor.id}">${r.vendor.name}</a></td><td>${r.hasTaxId ? html`<span class="mono">${r.vendor.taxId}</span>` : html`<span class="badge badge-danger">Missing</span>`}</td><td class="a-right num">${$0(r.direct)}</td><td class="a-right num">${r.card ? $0(r.card) : '—'}</td><td>${r.reportable ? badge('ok', 'File 1099-NEC') : badge('muted', r.direct ? 'Under threshold' : 'No payments')}</td><td class="a-right">${r.reportable ? button('Prepare 1099', { kind: 'secondary', size: 'sm', act: 'prep', attrs: `data-v="${r.vendor.id}"` }) : ''}</td></tr>`)}
  </tbody></table></div></div><p class="muted small mt">Payments by credit card or third-party networks are reported by the processor on Form 1099-K and are not included. 1099-NEC is due to recipients and the IRS by Jan 31.</p>`;
}
const CHECKLIST = [
  ['Home office', 'Simplified method is $5 per square foot up to 300 sq ft.'], ['Mileage', 'Log every business trip; the standard rate beats guessing.'], ['Health insurance premiums', 'Self-employed health insurance is an adjustment on Schedule 1.'],
  ['Retirement contributions', 'SEP-IRA or Solo 401(k) contributions lower your taxable income.'], ['Software and subscriptions', 'Design tools, cloud storage, accounting software.'], ['Phone and internet', 'The business-use share of your plan.'],
  ['Professional development', 'Courses, books, conferences in your field.'], ['Equipment and Section 179', 'Computers, cameras and tools may be expensed in the year bought.'], ['Business insurance and licenses', 'Liability policies, permits, state fees.'],
  ['Bank and merchant fees', 'Card processing, invoice-payment fees, wire fees.'], ['Professional services', 'Accountant, lawyer, bookkeeper fees.'], ['Advertising and website costs', 'Hosting, domains, ads, portfolio costs.'], ['Meals with clients (50%)', 'Keep who, what and why; only half is deductible.'], ['Qualified business income (QBI)', 'Up to 20% of qualified profit; handled automatically in the estimate.'],
];
function deductions(d) {
  const from = `${d.y}-01-01`, to = `${d.y}-12-31`; const t = prof().tax || {}; const ho = prof().homeOffice || {};
  const trips = store.all('mileage').filter((m) => m.date >= from && m.date <= to); const miles = sum(trips, ledger.tripMiles), ded = sum(trips, ledger.tripDeduction);
  const homeAmt = homeOfficeSimplified(from, to);
  const dep = store.all('fixedAssets').map((fa) => ({ fa, amt: sum(ledger.depreciationSchedule(fa, to < todayISO() ? to : todayISO()).filter((m) => m.date >= from && m.date <= to), (m) => m.amount) })).filter((x) => x.amt);
  const T = d.est.table; const np = d.projected; const base = Math.max(0, np - d.est.halfSE);
  const sep = Math.min(T.sepCap * 100, Math.round(base * 0.2)); const solo = Math.min(T.sepCap * 100, Math.round(base * 0.2) + T.deferral * 100);
  const pl = ledger.profitAndLoss({ from, to, basis: 'cash' }); const retAcct = [...pl.sections.other_expense, ...pl.sections.expense].find((r) => r.account.number === '6100');
  const done = new Set(lsGet(`ledgerly.taxcheck.${d.y}`, []));
  return html`<div class="grid grid-2 mb">
    <div class="card tx-sec-card"><h3>Mileage ${raw(`<a class="btn btn-ghost btn-sm" href="#/mileage">Open log</a>`)}</h3><div class="tx-big">${$0(ded)}</div><p class="muted small">${trips.length} trips · ${miles.toLocaleString('en-US', { maximumFractionDigits: 1 })} miles at ${ledger.mileageRate(`${d.y}-06-01`)}¢ per mile (standard rate). ${prof().postMileage === false ? 'Not posted to the books.' : 'Posted to Car & Truck.'}</p></div>
    <div class="card tx-sec-card"><h3>Home office ${raw(`<button class="btn btn-ghost btn-sm" data-act="settings">Edit</button>`)}</h3><div class="tx-big">${$0(homeAmt)}</div><p class="muted small">${ho.method === 'simplified' ? `Simplified method: ${Math.min(ho.sqft || 0, 300)} sq ft × $5.` : 'Not set up. Add your office square footage in tax settings.'}</p></div>
    <div class="card tx-sec-card"><h3>Depreciation</h3><div class="tx-big">${$0(sum(dep, (x) => x.amt))}</div>${dep.length ? html`<ul class="stat-list mt">${dep.map((x) => html`<li><span>${x.fa.name}</span><span class="num">${$0(x.amt)}</span></li>`)}</ul>` : html`<p class="muted small">No depreciation recorded in ${d.y}.</p>`}</div>
    <div class="card tx-sec-card"><h3>Retirement contribution room</h3>
      <table class="tx-calc"><tbody>${calcRow('SEP-IRA maximum', $0(sep), '', `About 20% of profit after half of SE tax, capped at ${$0(T.sepCap * 100)}`)}${calcRow('Solo 401(k) maximum', $0(solo), '', `${$0(T.deferral * 100)} employee deferral + 20% employer share, capped at ${$0(T.sepCap * 100)}`)}${calcRow('Contributed so far', $0(retAcct?.amount || 0))}${calcRow('Entered in tax settings', $0(t.retirement || 0))}</tbody></table>
      <p class="muted small mt">Age 50+ can add a catch-up of ${$0(T.catchUp * 100)} to a Solo 401(k). Contributions are deducted on Form 1040 (Schedule 1), not Schedule C.</p></div>
  </div>
  <div class="card tx-sec-card mb"><h3>Health insurance</h3><p class="muted">Self-employed health insurance premiums (${$0(t.seHealth || 0)} entered) reduce your income tax but not your self-employment tax. Enter the annual amount in <a href="#" data-act="settings">tax settings</a>.</p></div>
  <div class="card tx-sec-card"><h3>Commonly missed deductions <small class="muted" style="font-weight:400">${done.size} of ${CHECKLIST.length} reviewed</small></h3>${CHECKLIST.map(([a, b], i) => html`<label class="tx-check"><input type="checkbox" data-check="${i}" ${done.has(i) ? raw('checked') : ''}><div><b>${a}</b><span>${b}</span></div></label>`)}</div>`;
}

// ---------------------------------------------------------------- page
export default {
  title: 'Tax center',
  async render(el, ctx) {
    ensureStyle('taxes', CSS);
    const q = ctx.query || {}; const thisYear = +todayISO().slice(0, 4);
    const year = String(q.year || thisYear); const tab = TABS.some(([id]) => id === q.tab) ? q.tab : 'overview';
    const ann = q.ann !== '0';
    const href = (o) => `#/taxes?${new URLSearchParams({ tab, year, ...(q.ann ? { ann: q.ann } : {}), ...o })}`;
    const draw = () => {
      const d = compute(year, ann);
      const body = tab === 'overview' ? overview(d) : tab === 'estimated' ? estimated(d) : tab === 'schedc' ? schedc(d) : tab === 'sales' ? salesTab(d) : tab === '1099' ? tab1099(d) : deductions(d);
      const ctlr = html`<div class="tx-top"><label class="sr-only" for="tx-year">Tax year</label><select id="tx-year" data-year>${raw(options([thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((v) => [String(v), `Tax year ${v}`]), year))}</select>${d.cur && ['overview', 'estimated'].includes(tab) ? html`<div class="seg" role="group" aria-label="Projection"><button type="button" data-ann="1" class="${ann ? 'active' : ''}">Annualize YTD</button><button type="button" data-ann="0" class="${ann ? '' : 'active'}">Actual YTD</button></div>` : ''}<span class="muted small">${d.est.table.projected ? 'Projected: uses latest published tables.' : ''}</span></div>`;
      el.innerHTML = String(html`${pageHeader({ title: 'Tax center', subtitle: 'Estimated taxes, Schedule C, sales tax and 1099s for a one-person business.', actions: button('Tax settings', { kind: 'secondary', act: 'settings', iconName: 'settings' }) })}${tabs(TABS.map(([id, label]) => ({ id, label })), tab, (id) => href({ tab: id }))}${ctlr}${tab !== 'sales' && tab !== '1099' ? note() : ''}${raw(String(body))}`);
      bindChartTips(el);
      el._d = d;
    };
    draw();
    const un = [
      on(el, 'change', '[data-year]', (e, t) => { location.hash = href({ year: t.value }).slice(1); }),
      on(el, 'click', '[data-ann]', (e, t) => { location.hash = href({ ann: t.dataset.ann }).slice(1); }),
      on(el, 'click', '[data-act="settings"]', (e) => { e.preventDefault(); settingsModal(); }),
      on(el, 'click', '[data-act="pay"]', (e, t) => { const d = el._d; const qn = Number(t.dataset.q) || d.next?.q || 1; paymentModal(d, { quarter: qn, amount: Number(t.dataset.amt) || d.next?.remaining || d.quarterly }); }),
      on(el, 'click', '[data-act="pay-sales"]', (e, t) => salesPaymentModal(year, Number(t.dataset.q), Number(t.dataset.amt))),
      on(el, 'click', '[data-del-pay]', async (e, t) => {
        const rec = store.find('taxPayments', t.dataset.delPay); if (!rec || !assertUnlocked(rec.date)) return;
        if (await confirmDialog({ title: 'Delete this payment?', text: `${fmtMoney(rec.amount)} on ${fmtDate(rec.date)} will be removed from your books.`, confirmLabel: 'Delete', danger: true })) { const copy = { ...rec }; store.remove('taxPayments', rec.id); toast('Payment deleted', { kind: 'info', action: { label: 'Undo', onClick: () => store.insert('taxPayments', copy) } }); }
      }),
      on(el, 'click', '[data-collapse]', (e, t) => { const id = t.dataset.collapse; collapsedSet.has(id) ? collapsedSet.delete(id) : collapsedSet.add(id); draw(); }),
      on(el, 'click', 'tr[data-href]', (e, t) => { if (e.target.closest('a,button,input,select')) return; location.hash = t.dataset.href.replace(/^#/, ''); }),
      on(el, 'click', '[data-act="print-c"]', () => { const r = el.querySelector('#schedc-report'); const m = runSchedC({ from: el._d.from, to: el._d.to, basis: 'cash' }); printHTML(`Schedule C ${year}`, `<style>${document.querySelector('style[data-page="reports"]')?.textContent || ''}</style><div class="report rpt">${r.querySelector('.report-head').outerHTML}${tableHTML(m, { expandAll: true, print: true })}<p class="muted small">Estimate prepared by Ledgerly from your books; not an IRS form.</p></div>`); }),
      on(el, 'click', '[data-act="prep"]', (e, t) => { const r = contractorPayments(year).rows.find((x) => x.vendor.id === t.dataset.v); if (r) form1099(r, year); }),
      on(el, 'click', '[data-act="csv-1099"]', () => { const c = contractorPayments(year); download(`1099-${year}.csv`, '﻿' + toCSV([['Vendor', 'Tax ID', 'Paid by check/ACH/cash', 'Paid by card (excluded)', 'Meets threshold'], ...c.rows.map((r) => [r.vendor.name, r.vendor.taxId || '', (r.direct / 100).toFixed(2), (r.card / 100).toFixed(2), r.reportable ? 'Yes' : 'No'])]), 'text/csv;charset=utf-8'); toast('CSV downloaded'); }),
      on(el, 'change', '[data-check]', (e, t) => { const s = new Set(lsGet(`ledgerly.taxcheck.${year}`, [])); t.checked ? s.add(Number(t.dataset.check)) : s.delete(Number(t.dataset.check)); lsSet(`ledgerly.taxcheck.${year}`, [...s]); const h = el.querySelector('.tx-sec-card h3 small'); if (h) h.textContent = `${s.size} of ${CHECKLIST.length} reviewed`; }),
    ];
    ctx.onChange((evt) => { if (evt?.col === 'taxPayments' || evt?.type === 'profile' || evt?.type === 'batch' || evt?.type === 'reset') draw(); });
    return () => un.forEach((u) => u());
  },
};
