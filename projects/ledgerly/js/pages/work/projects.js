// Projects & job costing (Builder F): project list with budgets, project detail with
// KPIs, burn chart, tasks and linked time / invoices / expenses / trips, and the editor.
// Income = invoice revenue ex-tax on this project's invoices. Direct costs = expense + bill
// lines tagged with the project, plus business mileage. Owner labor is shown at cost but is
// not part of profit (sole-proprietor books). All money in integer cents.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, render, on, money, pageHeader, field, mountTable, toast, confirmDialog, assertUnlocked, emptyState, tabs, button, icon, kpi, nameOf } from '../../core/ui.js';
import { fmtDate, todayISO, addDays, parseISO, toISO, toCents, sum, diffDays, startOfMonth, endOfMonth, addMonths, monthKey, monthLabel } from '../../core/util.js';
import { lineChart, bindChartTips } from '../../core/charts.js';

const CSS = `
.pj-strip{margin-bottom:0}
.pj-toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--line)}
.pj-toolbar .seg{flex-wrap:wrap}
.pj-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.pj-tools select{width:auto;min-width:170px}
.pj-tools input[type=search]{min-width:200px}
.pj-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px;padding:16px}
.pj-card{display:flex;flex-direction:column;gap:12px;padding:18px;color:inherit;text-decoration:none}
a.pj-card:hover{text-decoration:none;border-color:var(--line-2);box-shadow:var(--shadow)}
.pj-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
.pj-top h3{font:600 17px/1.25 var(--font-display);margin-top:2px;overflow-wrap:anywhere}
.pj-cust{font-size:12.5px;color:var(--muted)}
.pj-meta{font-size:12.5px;color:var(--muted)}
.pj-bar{display:grid;gap:6px}
.pj-bar-label{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--ink-2)}
.pj-bar-label b{font-weight:600;font-variant-numeric:tabular-nums}
.pj-nums{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;border-top:1px solid var(--line);padding-top:12px}
.pj-nums span{display:block;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
.pj-nums b{font:600 15px var(--font-mono);font-variant-numeric:tabular-nums;white-space:nowrap}
.pj-nums b.neg{color:var(--danger)}
.pj-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:0}
@media (max-width:820px){.pj-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pj-burn-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}
.pj-chart{min-height:240px}
.pj-stats{list-style:none;margin:0;padding:0}
.pj-stats li{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed var(--line);font-size:14px}
.pj-stats li:last-child{border-bottom:0}
.pj-stats li.total{border-top:1px solid var(--ink);border-bottom:0;font-weight:600;margin-top:4px}
.pj-stats li small{color:var(--muted);font-size:12px;display:block}
.pj-task{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--line)}
.pj-task:last-child{border-bottom:0}
.pj-task label{flex:1;display:flex;gap:10px;align-items:center;cursor:pointer;min-width:0}
.pj-task.done span{text-decoration:line-through;color:var(--muted)}
.pj-task-add{display:flex;gap:8px;margin-top:12px}
.pj-task-add input{flex:1}
.pj-head-meta{display:flex;gap:10px;flex-wrap:wrap;align-items:center;font-size:13.5px;color:var(--muted)}
.pj-form-foot{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;padding:16px 20px;border-top:1px solid var(--line)}
.pj-note{font-size:12.5px;color:var(--muted);margin-top:4px}
`;
function injectStyle() {
  if (document.querySelector('style[data-page="work-projects"]')) return;
  const s = document.createElement('style');
  s.dataset.page = 'work-projects';
  s.textContent = CSS;
  document.head.appendChild(s);
}

// ---------------------------------------------------------------- helpers
const PS = {
  active: ['ok', 'Active'], on_hold: ['warn', 'On hold'], completed: ['info', 'Completed'], complete: ['info', 'Completed'],
  closed: ['muted', 'Closed'], archived: ['muted', 'Archived'],
};
const normStatus = (s) => (s === 'complete' ? 'completed' : s === 'archived' ? 'closed' : s || 'active');
const pill = (s) => { const [t, l] = PS[s] || PS.active; return html`<span class="badge badge-${t}">${l}</span>`; };
const hm = (min) => { const m = Math.round(Number(min) || 0); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const hrs = (min) => ((Number(min) || 0) / 60).toFixed(1);
const pctOf = (used, budget) => (budget > 0 ? used / budget : null);
const toneOf = (r) => (r == null ? '' : r > 1 ? 'danger' : r >= 0.85 ? 'warn' : '');
const fmtRate = (c) => `$${((Number(c) || 0) / 100).toFixed(2)}`;
const weekStart = (iso) => addDays(iso, -((parseISO(iso).getDay() + 6) % 7));
const TASKS_KEY = 'tasks';

function rateFor(e) {
  if (e.rate != null && e.rate !== '') return Number(e.rate) || 0;
  const p = e.projectId ? store.find('projects', e.projectId) : null;
  if (p && Number(p.rate)) return Number(p.rate);
  const c = e.customerId ? store.find('customers', e.customerId) : null;
  if (c && Number(c.hourlyRate)) return Number(c.hourlyRate);
  const it = e.itemId ? store.find('items', e.itemId) : null;
  if (it && Number(it.price)) return Number(it.price);
  return Number(store.profile().defaultHourlyRate) || 0;
}
const valueOf = (e) => (e.billable ? Math.round(((Number(e.minutes) || 0) / 60) * rateFor(e)) : 0);
const tripCost = (t) => (t.purpose === 'business' ? ledger.tripDeduction(t) : 0);

/** One pass over the store, grouped by projectId */
function buildIndex() {
  const idx = { ents: new Map(), invs: new Map(), costs: new Map(), trips: new Map() };
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const e of store.all('timeEntries')) if (e.projectId) push(idx.ents, e.projectId, e);
  for (const i of store.all('invoices')) if (i.projectId && !ledger.isVoid(i) && i.status !== 'draft') push(idx.invs, i.projectId, i);
  for (const x of store.all('expenses')) {
    if (ledger.isVoid(x)) continue;
    for (const l of x.lines || []) if (l.projectId) push(idx.costs, l.projectId, { kind: 'expense', id: x.id, date: x.date, party: x.payee || nameOf('vendors', x.vendorId), desc: l.description || x.memo || '', amount: Number(l.amount) || 0 });
  }
  for (const b of store.all('bills')) {
    if (ledger.isVoid(b)) continue;
    for (const l of b.lines || []) if (l.projectId) push(idx.costs, l.projectId, { kind: 'bill', id: b.id, date: b.date, party: nameOf('vendors', b.vendorId), desc: l.description || b.memo || '', amount: Number(l.amount) || 0 });
  }
  for (const t of store.all('mileage')) if (t.projectId) push(idx.trips, t.projectId, t);
  return idx;
}
function metrics(p, idx) {
  const ents = idx.ents.get(p.id) || [];
  const invs = idx.invs.get(p.id) || [];
  const costs = idx.costs.get(p.id) || [];
  const trips = idx.trips.get(p.id) || [];
  const revenue = sum(invs, (i) => { const t = ledger.docTotals(i); return t.total - t.tax; });
  const collected = sum(invs, (i) => ledger.invoicePaid(i));
  const outstanding = sum(invs, (i) => ledger.invoiceBalance(i));
  const expenseCost = sum(costs, (c) => c.amount);
  const mileage = sum(trips, tripCost);
  const directCost = expenseCost + mileage;
  const mins = sum(ents, (e) => e.minutes);
  const billedMins = sum(ents.filter((e) => e.invoiceId), (e) => e.minutes);
  const unb = ents.filter((e) => e.billable && !e.invoiceId);
  const unbilledMins = sum(unb, (e) => e.minutes);
  const unbilledValue = sum(unb, valueOf);
  const valueUsed = sum(ents.filter((e) => e.billable), valueOf);
  const labor = Math.round((mins / 60) * (Number(p.laborCostRate) || 0));
  const profit = revenue - directCost;
  return {
    ents, invs, costs, trips, revenue, collected, outstanding, expenseCost, mileage, directCost,
    mins, billedMins, unbilledMins, unbilledValue, valueUsed, labor, profit,
    profitAfterLabor: profit - labor, margin: revenue ? profit / revenue : null,
    hoursPct: pctOf(mins / 60, Number(p.budgetHours) || 0),
    amountPct: pctOf(valueUsed, Number(p.budget) || 0),
  };
}
function linkedCount(id) {
  return store.where('timeEntries', (e) => e.projectId === id).length
    + store.where('invoices', (i) => i.projectId === id).length
    + store.where('expenses', (x) => (x.lines || []).some((l) => l.projectId === id)).length
    + store.where('bills', (b) => (b.lines || []).some((l) => l.projectId === id)).length
    + store.where('mileage', (t) => t.projectId === id).length
    + store.where('estimates', (x) => x.projectId === id).length;
}
const billingLabel = (p) => (p.billing === 'fixed' ? 'Fixed fee' : 'Time and materials');
const datesLabel = (p) => [p.startDate && fmtDate(p.startDate, 'short'), p.dueDate && `due ${fmtDate(p.dueDate, 'short')}`].filter(Boolean).join(' · ') || 'No dates set';

function budgetBars(p, m) {
  const bars = [];
  if (Number(p.budgetHours) > 0) bars.push({ label: 'Hours', used: `${hrs(m.mins)} of ${Number(p.budgetHours)} h`, r: m.hoursPct });
  if (Number(p.budget) > 0) bars.push({ label: 'Fee used', used: `${money(m.valueUsed).toString()}`, of: fmtMoneyText(Number(p.budget)), r: m.amountPct, raw: true });
  return bars;
}
const fmtMoneyText = (c) => `$${((Number(c) || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function barsHtml(p, m) {
  const bars = budgetBars(p, m);
  if (!bars.length) return '';
  return `<div class="pj-bar">${bars.map((b) => `<div class="pj-bar-label"><span>${esc(b.label)}</span><b>${b.raw ? String(b.used) : esc(b.used)}${b.of ? ` of ${esc(b.of)}` : ''}${b.r != null ? ` · ${Math.round(b.r * 100)}%` : ''}</b></div><div class="progress ${toneOf(b.r)}"><i style="width:${Math.min(100, (b.r || 0) * 100).toFixed(1)}%"></i></div>`).join('')}</div>`;
}

// ---------------------------------------------------------------- page
export default {
  title: (r) => {
    const [a, b] = r.params;
    if (a === 'new') return 'New project';
    if (b === 'edit') return 'Edit project';
    if (a) { const p = store.find('projects', a); return p ? p.name : 'Project'; }
    return 'Projects';
  },
  async render(el, ctx) {
    injectStyle();
    const root = document.createElement('div');
    root.className = 'pj-root';
    el.appendChild(root);
    const [a, b] = ctx.params;
    if (!a) return listPage(root, ctx);
    if (a === 'new' || b === 'edit') return formPage(root, ctx, a === 'new' ? null : a);
    const p = store.find('projects', a);
    if (!p) {
      render(root, html`${emptyState({ title: 'Project not found', text: 'It may have been deleted.', iconName: 'briefcase', action: html`<a class="btn btn-secondary" href="#/projects">Back to projects</a>` })}`);
      return null;
    }
    ctx.setTitle(p.name);
    return detailPage(root, ctx, p);
  },
};

// ---------------------------------------------------------------- list
function listPage(root, ctx) {
  const S = { status: 'all', cust: '', q: '' };
  let grid = null;
  const draw = () => {
    const idx = buildIndex();
    const all = store.all('projects').map((p) => ({ p, m: metrics(p, idx) }));
    const active = all.filter((x) => normStatus(x.p.status) === 'active').length;
    const hours = sum(all, (x) => x.m.mins) / 60;
    const unb = sum(all, (x) => x.m.unbilledValue);
    const profit = sum(all, (x) => x.m.profit);
    const custs = store.all('customers').filter((c) => !c.archived).sort((x, y) => x.name.localeCompare(y.name));
    render(root, html`
      ${pageHeader({
        title: 'Projects',
        subtitle: 'Jobs with budgets, logged time, direct costs and margin. Each project rolls up its own invoices and expenses.',
        actions: html`${button('New project', { kind: 'primary', href: '#/projects/new', iconName: 'plus' })}`,
      })}
      <div class="pj-kpis">
        ${kpi({ label: 'Active projects', value: String(active), sub: `${all.length} total` })}
        ${kpi({ label: 'Hours logged', value: `${hrs(sum(all, (x) => x.m.mins))} h`, sub: 'All projects' })}
        ${kpi({ label: 'Unbilled time', value: money(unb), sub: 'Ready to invoice', tone: unb ? 'warn' : '', href: '#/time?view=list' })}
        ${kpi({ label: 'Project profit', value: money(profit), sub: 'Revenue less direct costs', tone: profit < 0 ? 'danger' : '' })}
      </div>
      <section class="card" style="margin-top:18px">
        <div class="pj-toolbar">
          <div class="seg" role="tablist" aria-label="Filter by status">
            ${raw([['all', 'All'], ['active', 'Active'], ['completed', 'Completed'], ['closed', 'Closed']].map(([k, l]) => `<button type="button" data-st="${k}" class="${S.status === k ? 'active' : ''}" aria-pressed="${S.status === k}">${l}</button>`).join(''))}
          </div>
          <div class="pj-tools">
            <select aria-label="Client" data-cust>${`<option value="">All clients</option>${custs.map((c) => `<option value="${esc(c.id)}" ${S.cust === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}`}</select>
            <input type="search" placeholder="Search projects" aria-label="Search projects" data-q value="${esc(S.q)}">
          </div>
        </div>
        <div id="pj-grid"></div>
      </section>`);
    grid = root.querySelector('#pj-grid');
    paintGrid(all);
  };
  const paintGrid = (all) => {
    const q = S.q.trim().toLowerCase();
    const rows = all
      .filter(({ p }) => S.status === 'all' || normStatus(p.status) === S.status)
      .filter(({ p }) => !S.cust || p.customerId === S.cust)
      .filter(({ p }) => !q || `${p.name} ${nameOf('customers', p.customerId)} ${p.code || ''}`.toLowerCase().includes(q))
      .sort((x, y) => (normStatus(x.p.status) === 'active' ? 0 : 1) - (normStatus(y.p.status) === 'active' ? 0 : 1) || x.p.name.localeCompare(y.p.name));
    if (!all.length) { grid.innerHTML = String(emptyState({ title: 'No projects yet', text: 'Create a project to track budgets, time and job margin.', iconName: 'briefcase', action: html`<a class="btn btn-primary" href="#/projects/new">New project</a>` })); return; }
    if (!rows.length) { grid.innerHTML = String(emptyState({ title: 'No projects match', text: 'Try another status, client or search term.', iconName: 'filter' })); return; }
    grid.innerHTML = `<div class="pj-grid">${rows.map(({ p, m }) => `
      <a class="card pj-card" href="#/projects/${esc(p.id)}">
        <div class="pj-top">
          <div style="min-width:0"><div class="pj-cust">${esc(nameOf('customers', p.customerId, 'No client'))}</div><h3>${esc(p.name)}</h3></div>
          ${String(pill(normStatus(p.status)))}
        </div>
        <div class="pj-meta">${esc(billingLabel(p))} · ${esc(datesLabel(p))}</div>
        ${barsHtml(p, m)}
        <div class="pj-nums">
          <div><span>Billed</span><b>${esc(fmtMoneyText(m.revenue))}</b></div>
          <div><span>Profit</span><b class="${m.profit < 0 ? 'neg' : ''}">${esc(fmtMoneyText(m.profit))}</b></div>
          <div><span>Unbilled</span><b>${esc(fmtMoneyText(m.unbilledValue))}</b></div>
        </div>
      </a>`).join('')}</div>`;
  };
  on(root, 'click', '[data-st]', (e, t) => { S.status = t.dataset.st; draw(); });
  on(root, 'change', '[data-cust]', (e, t) => { S.cust = t.value; const idx = buildIndex(); paintGrid(store.all('projects').map((p) => ({ p, m: metrics(p, idx) }))); });
  on(root, 'input', '[data-q]', (e, t) => { S.q = t.value; const idx = buildIndex(); paintGrid(store.all('projects').map((p) => ({ p, m: metrics(p, idx) }))); });
  draw();
  ctx.onChange(() => draw());
  return null;
}

// ---------------------------------------------------------------- detail
function detailPage(root, ctx, p) {
  let burnMode = 'hours';
  const tab = ctx.query.tab || 'overview';
  const draw = () => {
    const idx = buildIndex();
    const m = metrics(p, idx);
    const cust = store.find('customers', p.customerId);
    const st = normStatus(p.status);
    const tabItems = [
      { id: 'overview', label: 'Overview' },
      { id: 'time', label: 'Time', count: m.ents.length },
      { id: 'invoices', label: 'Invoices', count: store.where('invoices', (i) => i.projectId === p.id).length },
      { id: 'expenses', label: 'Expenses', count: m.costs.length },
      { id: 'mileage', label: 'Mileage', count: m.trips.length },
    ];
    render(root, html`
      ${pageHeader({
        back: '#/projects',
        eyebrow: cust ? cust.name : 'No client',
        title: p.name,
        subtitle: html`<span class="pj-head-meta">${pill(st)} <span>${billingLabel(p)}</span><span>·</span><span>${datesLabel(p)}</span></span>`,
        actions: html`
          ${button('Log time', { kind: 'secondary', href: `#/time/new?customer=${encodeURIComponent(p.customerId || '')}&project=${encodeURIComponent(p.id)}`, iconName: 'clock' })}
          ${button('Start timer', { kind: 'secondary', act: 'p-timer', iconName: 'play' })}
          ${button('New invoice', { kind: 'primary', href: `#/invoices/new?customer=${encodeURIComponent(p.customerId || '')}&project=${encodeURIComponent(p.id)}`, iconName: 'file-text' })}`,
      })}
      <div class="pj-kpis">
        ${kpi({ label: 'Billed revenue', value: money(m.revenue), sub: html`${money(m.collected)} collected`, href: '#/invoices' })}
        ${kpi({ label: 'Direct costs', value: money(m.directCost), sub: html`${money(m.expenseCost)} expenses · ${money(m.mileage)} mileage` })}
        ${kpi({ label: 'Profit', value: money(m.profit), sub: m.margin == null ? 'No revenue yet' : `${Math.round(m.margin * 100)}% margin`, tone: m.profit < 0 ? 'danger' : 'ok' })}
        ${kpi({ label: 'Hours logged', value: `${hrs(m.mins)} h`, sub: `${hrs(m.billedMins)} h billed · ${hrs(m.unbilledMins)} h unbilled` })}
      </div>
      ${raw(budgetCard(p, m, st))}
      ${tabs(tabItems, tab, (id) => `#/projects/${p.id}?tab=${id}`)}
      <div id="pj-tab">${raw(tabBody(tab, p, m, idx))}</div>`);
    mountTab(root, p, m, idx, tab, burnMode);
    bindChartTips(root);
  };
  const handle = (e, t) => {
    switch (t.dataset.act) {
      case 'p-timer': return startProjectTimer(p);
      case 'p-complete': return setStatus(p, 'completed', ctx);
      case 'p-reopen': return setStatus(p, 'active', ctx);
      case 'p-close': return setStatus(p, 'closed', ctx);
      case 'p-delete': return removeProject(p, ctx);
      case 'task-add': {
        const inp = root.querySelector('[data-task-new]');
        const name = inp?.value.trim();
        if (!name) return;
        const tasks = [...(p.tasks || []), { id: `t${Date.now().toString(36)}`, name, done: false }];
        store.update('projects', p.id, { [TASKS_KEY]: tasks });
        return;
      }
      default: return;
    }
  };
  on(root, 'click', '[data-act]', handle);
  on(root, 'click', '[data-burn]', (e, t) => { burnMode = t.dataset.burn; root.querySelectorAll('[data-burn]').forEach((b) => { b.classList.toggle('active', b === t); b.setAttribute('aria-pressed', b === t); }); const idx = buildIndex(); const box = root.querySelector('#pj-burn'); if (box) box.innerHTML = burnChart(p, metrics(p, idx).ents, burnMode); bindChartTips(root); });
  on(root, 'change', '[data-task-toggle]', (e, t) => toggleTask(p, t.dataset.taskToggle, t.checked));
  on(root, 'click', '[data-task-del]', (e, t) => { const tasks = (p.tasks || []).filter((x) => x.id !== t.dataset.taskDel); store.update('projects', p.id, { [TASKS_KEY]: tasks }); });
  on(root, 'keydown', '[data-task-new]', (e, t) => { if (e.key === 'Enter') { e.preventDefault(); root.querySelector('[data-act="task-add"]')?.click(); } });
  draw();
  ctx.onChange(() => { const cur = store.find('projects', p.id); if (!cur) return ctx.navigate('#/projects'); p = cur; draw(); });
  return null;
}

function budgetCard(p, m, st) {
  const bars = budgetBars(p, m);
  const left = m.unbilledValue ? `${fmtMoneyText(m.unbilledValue)} of time is ready to invoice` : 'No unbilled time';
  return `<section class="card card-pad" style="margin-bottom:18px">
    <div class="pj-burn-head"><h2 class="section-title" style="margin:0">Budget</h2><span class="pj-note">${esc(left)}</span></div>
    ${bars.length ? barsHtml(p, m) : `<div class="pj-note">No budget set. ${st === 'active' ? `<a href="#/projects/${esc(p.id)}/edit">Add an hours or fee budget</a> to track burn.` : 'Add a budget in the editor to track burn.'}</div>`}
    ${m.unbilledValue && st !== 'closed' ? `<div class="callout callout-warn" style="margin-top:14px">${icon('file-text', 16)}<span>${esc(fmtMoneyText(m.unbilledValue))} of logged time is not yet invoiced. <a href="#/invoices/new?customer=${esc(p.customerId || '')}&project=${esc(p.id)}"><b>Create the invoice</b></a>.</span></div>` : ''}
  </section>`;
}

function tabBody(tab, p, m, idx) {
  if (tab === 'time') return `<section class="card"><div id="pj-tbl"></div></section>`;
  if (tab === 'invoices') return `<section class="card"><div id="pj-tbl"></div></section>`;
  if (tab === 'expenses') return `<section class="card"><div id="pj-tbl"></div></section>`;
  if (tab === 'mileage') return `<section class="card"><div id="pj-tbl"></div></section>`;
  // overview
  return `<div class="grid-main-side">
    <section class="card card-pad">
      <div class="pj-burn-head">
        <h2 class="section-title" style="margin:0">Burn</h2>
        <div class="seg" role="group" aria-label="Chart measure">
          <button type="button" data-burn="hours" class="active" aria-pressed="true">Hours</button>
          <button type="button" data-burn="money" aria-pressed="false">Dollars</button>
        </div>
      </div>
      <div class="pj-chart" id="pj-burn"></div>
    </section>
    <div>
      <section class="card card-pad" style="margin-bottom:18px">
        <h2 class="section-title" style="margin:0 0 6px">Job costing</h2>
        <ul class="pj-stats">
          <li><span>Revenue <small>invoices, ex tax</small></span>${String(money(m.revenue))}</li>
          <li><span>Expenses and bills <small>tagged to this job</small></span>${String(money(m.expenseCost))}</li>
          <li><span>Business mileage <small>at IRS rate</small></span>${String(money(m.mileage))}</li>
          <li class="total"><span>Profit</span>${String(money(m.profit))}</li>
          <li><span>Margin</span><b>${m.margin == null ? '—' : `${Math.round(m.margin * 100)}%`}</b></li>
          <li><span>Owner labor at cost <small>job costing only</small></span><span class="num muted">${String(money(m.labor))}</span></li>
          <li><span>Profit after labor</span>${String(money(m.profitAfterLabor))}</li>
          <li><span>Collected</span>${String(money(m.collected))}</li>
          <li><span>Outstanding</span>${String(money(m.outstanding))}</li>
        </ul>
      </section>
      <section class="card card-pad">
        <h2 class="section-title" style="margin:0 0 6px">Milestones</h2>
        <div id="pj-tasks">${tasksHtml(p)}</div>
      </section>
    </div>
  </div>`;
}
function tasksHtml(p) {
  const tasks = p.tasks || [];
  const done = tasks.filter((t) => t.done).length;
  return `${tasks.length ? tasks.map((t) => `<div class="pj-task ${t.done ? 'done' : ''}">
      <label><input type="checkbox" data-task-toggle="${esc(t.id)}" ${t.done ? 'checked' : ''}><span>${esc(t.name)}</span></label>
      <button type="button" class="icon-btn" data-task-del="${esc(t.id)}" aria-label="Remove milestone">${icon('x', 15)}</button>
    </div>`).join('') : '<div class="pj-note">No milestones yet. Add the steps that matter to the client.</div>'}
    ${tasks.length ? `<div class="pj-note" style="margin-top:8px">${done} of ${tasks.length} done</div>` : ''}
    <div class="pj-task-add"><input type="text" placeholder="Add a milestone" aria-label="Milestone name" data-task-new><button type="button" class="btn btn-secondary btn-sm" data-act="task-add">Add</button></div>`;
}

function mountTab(root, p, m, idx, tab, burnMode) {
  if (tab === 'overview') {
    const box = root.querySelector('#pj-burn');
    if (box) box.innerHTML = burnChart(p, m.ents, burnMode);
    return;
  }
  const host = root.querySelector('#pj-tbl');
  if (!host) return;
  if (tab === 'time') {
    const rows = m.ents.map((e) => ({ ...e, _rate: rateFor(e), _amt: valueOf(e), _state: e.invoiceId ? 'billed' : e.billable ? 'unbilled' : 'non' }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    mountTable(host, {
      rows, pageSize: 20, exportName: `${p.code || p.name}-time`,
      rowHref: (r) => `#/time/${r.id}/edit`,
      empty: String(emptyState({ title: 'No time logged yet', text: 'Start the timer or log hours against this project.', iconName: 'clock' })),
      footer: (list) => html`<td colspan="2"><b>Totals</b></td><td class="a-right num">${hm(sum(list, (r) => r.minutes))}</td><td></td><td class="a-right">${money(sum(list, (r) => r._amt))}</td><td></td>`,
      columns: [
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date, 'short') },
        { key: 'description', label: 'Description', render: (r) => html`<span class="cell-main">${r.description || '—'}</span>` },
        { key: 'minutes', label: 'Hours', align: 'right', render: (r) => html`<span class="num">${hm(r.minutes)}</span>` },
        { key: '_rate', label: 'Rate', align: 'right', hideSm: true, render: (r) => html`<span class="num">${money(r._rate)}</span>` },
        { key: '_amt', label: 'Billable', align: 'right', render: (r) => (r.billable ? money(r._amt) : html`<span class="muted">Non-billable</span>`) },
        { key: '_state', label: 'Status', render: (r) => html`<span class="badge badge-${r.invoiceId ? 'ok' : r.billable ? 'warn' : 'muted'}">${r.invoiceId ? 'Billed' : r.billable ? 'Unbilled' : 'Non-billable'}</span>` },
      ],
    });
    return;
  }
  if (tab === 'invoices') {
    const rows = store.where('invoices', (i) => i.projectId === p.id).map((i) => ({ ...i, _total: ledger.docTotals(i).total, _bal: ledger.invoiceBalance(i), _st: ledger.invoiceStatus(i) }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    mountTable(host, {
      rows, pageSize: 20, rowHref: (r) => `#/invoices/${r.id}`, exportName: `${p.code || p.name}-invoices`,
      empty: String(emptyState({ title: 'No invoices for this project', text: 'Invoices tagged to this project appear here.', iconName: 'file-text', action: html`<a class="btn btn-primary" href="#/invoices/new?customer=${encodeURIComponent(p.customerId || '')}&project=${encodeURIComponent(p.id)}">New invoice</a>` })),
      footer: (list) => html`<td colspan="4"><b>Totals</b></td><td class="a-right">${money(sum(list, (r) => r._total))}</td><td class="a-right">${money(sum(list, (r) => r._bal))}</td><td></td>`,
      columns: [
        { key: 'number', label: 'Invoice', render: (r) => html`<span class="cell-main">${r.number || 'Draft'}</span>` },
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date, 'short') },
        { key: 'dueDate', label: 'Due', hideSm: true, render: (r) => fmtDate(r.dueDate, 'short') },
        { key: '_st', label: 'Status', render: (r) => html`<span class="badge badge-${({ paid: 'ok', overdue: 'danger', partial: 'warn', draft: 'muted', void: 'muted' })[r._st] || 'info'}">${r._st}</span>` },
        { key: '_total', label: 'Total', align: 'right', render: (r) => money(r._total) },
        { key: '_bal', label: 'Balance', align: 'right', render: (r) => money(r._bal) },
      ],
    });
    return;
  }
  if (tab === 'expenses') {
    const rows = [...m.costs].sort((a, b) => (a.date < b.date ? 1 : -1));
    mountTable(host, {
      rows, pageSize: 20, exportName: `${p.code || p.name}-costs`,
      rowHref: (r) => `#/${r.kind === 'bill' ? 'bills' : 'expenses'}/${r.id}`,
      empty: String(emptyState({ title: 'No costs tagged to this project', text: 'Tag an expense or bill line with this project to roll its cost into job margin.', iconName: 'receipt' })),
      footer: (list) => html`<td colspan="4"><b>Total direct cost</b></td><td class="a-right">${money(sum(list, (r) => r.amount))}</td>`,
      columns: [
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date, 'short') },
        { key: 'kind', label: 'Type', render: (r) => html`<span class="badge badge-${r.kind === 'bill' ? 'info' : 'muted'}">${r.kind === 'bill' ? 'Bill' : 'Expense'}</span>` },
        { key: 'party', label: 'Payee', hideSm: true, render: (r) => r.party || '—' },
        { key: 'desc', label: 'Description', render: (r) => html`<span class="cell-main">${r.desc || '—'}</span>` },
        { key: 'amount', label: 'Amount', align: 'right', render: (r) => money(r.amount) },
      ],
    });
    return;
  }
  if (tab === 'mileage') {
    const rows = [...m.trips].sort((a, b) => (a.date < b.date ? 1 : -1));
    mountTable(host, {
      rows, pageSize: 20, exportName: `${p.code || p.name}-trips`,
      rowHref: (r) => `#/mileage/${r.id}/edit`,
      empty: String(emptyState({ title: 'No trips for this project', text: 'Log a business trip and tag it with this project.', iconName: 'car', action: html`<a class="btn btn-secondary" href="#/mileage/new?project=${encodeURIComponent(p.id)}&customer=${encodeURIComponent(p.customerId || '')}">Log a trip</a>` })),
      footer: (list) => html`<td colspan="4"><b>Totals</b></td><td class="a-right num">${sum(list, (r) => Number(r.miles) || 0).toFixed(1)} mi</td><td class="a-right">${money(sum(list, tripCost))}</td>`,
      columns: [
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date, 'short') },
        { key: 'purpose', label: 'Purpose', render: (r) => r.purpose || '—' },
        { key: 'from', label: 'Route', hideSm: true, render: (r) => `${r.from || '—'} → ${r.to || '—'}` },
        { key: 'miles', label: 'Miles', align: 'right', render: (r) => html`<span class="num">${((Number(r.miles) || 0) * (r.roundTrip ? 2 : 1)).toFixed(1)}</span>` },
        { key: '_ded', label: 'Deduction', align: 'right', render: (r) => money(tripCost(r)) },
      ],
    });
  }
}

function burnChart(p, ents, mode) {
  if (!ents.length) return String(emptyState({ title: 'No time yet', text: 'Log time to see the burn against budget.', iconName: 'trending-up' }));
  const today = todayISO();
  const last = ents.reduce((mx, e) => (e.date > mx ? e.date : mx), today);
  const first = p.startDate && p.startDate < ents.reduce((mn, e) => (e.date < mn ? e.date : mn), '9999') ? p.startDate : ents.reduce((mn, e) => (e.date < mn ? e.date : mn), '9999');
  const bks = buckets(first, last);
  const sorted = [...ents].sort((a, b) => (a.date < b.date ? -1 : 1));
  let j = 0; let mins = 0; let vals = 0;
  const cumH = []; const cumV = [];
  for (const b of bks) {
    while (j < sorted.length && sorted[j].date <= b.end) { mins += Number(sorted[j].minutes) || 0; vals += valueOf(sorted[j]); j++; }
    cumH.push(Math.round((mins / 60) * 100) / 100); cumV.push(vals);
  }
  const labels = bks.map((b) => b.label);
  if (mode === 'money') {
    const series = [{ name: 'Value logged', values: cumV, area: true }];
    if (Number(p.budget) > 0) series.push({ name: 'Fee budget', values: labels.map(() => Number(p.budget)), dashed: true, color: 'var(--brass)' });
    return lineChart({ labels, series, money: true, height: 240 });
  }
  const series = [{ name: 'Hours logged', values: cumH, area: true }];
  if (Number(p.budgetHours) > 0) series.push({ name: 'Budget hours', values: labels.map(() => Number(p.budgetHours)), dashed: true, color: 'var(--brass)' });
  return lineChart({ labels, series, money: false, height: 240 });
}
function buckets(from, to) {
  const out = [];
  if (!from || from > to) return out;
  if (diffDays(to, from) <= 180) {
    let s = weekStart(from);
    while (s <= to) { out.push({ label: fmtDate(s, 'short'), end: addDays(s, 6) }); s = addDays(s, 7); }
  } else {
    let m = startOfMonth(from);
    while (m <= to) { out.push({ label: monthLabel(monthKey(m)), end: endOfMonth(m) }); m = addMonths(m, 1); }
  }
  return out;
}

function startProjectTimer(p) {
  const t = store.profile().timer;
  if (t && t.startedAt) return toast('A timer is already running. Stop it on Time tracking first.', { kind: 'warn' });
  const now = Date.now();
  store.setProfile({ timer: { startedAt: now, runFrom: now, accMs: 0, paused: false, customerId: p.customerId || null, projectId: p.id, itemId: null, description: '', billable: !!p.customerId } }, { silent: true });
  toast(`Timer started on ${p.name}`, { kind: 'ok' });
  location.hash = '#/time';
}

function setStatus(p, next, ctx) {
  const m = metrics(p, buildIndex());
  const closing = next === 'closed' || next === 'completed';
  const apply = () => { store.update('projects', p.id, { status: next }); toast(`Project ${next === 'active' ? 'reopened' : next === 'completed' ? 'marked complete' : 'closed'}`, { kind: 'ok' }); };
  if (closing && m.unbilledValue > 0) {
    confirmDialog({ title: 'Unbilled time on this project', text: `${fmtMoneyText(m.unbilledValue)} of billable time has not been invoiced. You can still change the status.`, confirmLabel: 'Continue' }).then((ok) => ok && apply());
    return;
  }
  apply();
}

async function removeProject(p, ctx) {
  const n = linkedCount(p.id);
  if (n > 0) {
    return toast(`This project has ${n} linked record${n === 1 ? '' : 's'}. Close it instead to keep the history.`, { kind: 'warn', ms: 5000 });
  }
  const ok = await confirmDialog({ title: `Delete ${p.name}?`, text: 'This project has no linked time, invoices, expenses or trips. This cannot be undone.', confirmLabel: 'Delete project', danger: true });
  if (!ok) return;
  store.remove('projects', p.id);
  toast('Project deleted', { kind: 'info' });
  ctx.navigate('#/projects');
}

function toggleTask(p, id, done) {
  const tasks = (p.tasks || []).map((t) => (t.id === id ? { ...t, done } : t));
  store.update('projects', p.id, { [TASKS_KEY]: tasks });
}

// ---------------------------------------------------------------- editor
function formPage(root, ctx, id) {
  const p = id ? store.find('projects', id) : null;
  if (id && !p) { render(root, html`${emptyState({ title: 'Project not found', iconName: 'briefcase', action: html`<a class="btn btn-secondary" href="#/projects">Back to projects</a>` })}`); return null; }
  const custs = store.all('customers').filter((c) => !c.archived).sort((a, b) => a.name.localeCompare(b.name));
  if (!custs.length) {
    render(root, html`${pageHeader({ title: 'New project', back: '#/projects' })}${emptyState({ title: 'Add a client first', text: 'Every project belongs to a client.', iconName: 'users', action: html`<a class="btn btn-primary" href="#/customers/new">New customer</a>` })}`);
    return null;
  }
  const v = p || { name: '', customerId: ctx.query.customer || '', code: '', status: 'active', billing: 'hourly', rate: null, laborCostRate: null, budgetType: 'hours', budgetHours: '', budget: null, startDate: todayISO(), dueDate: '', notes: '' };
  const bt = v.budgetType || (Number(v.budget) > 0 && !Number(v.budgetHours) ? 'amount' : Number(v.budgetHours) > 0 ? 'hours' : 'none');
  const ents = p ? store.where('timeEntries', (e) => e.projectId === p.id) : [];
  const dis = '';
  render(root, html`
    ${pageHeader({ title: p ? 'Edit project' : 'New project', subtitle: p ? `${ents.length} time entries linked` : 'Set the client, the billing model and an optional budget.', back: p ? `#/projects/${p.id}` : '#/projects' })}
    <section class="card" data-form>
      <div class="form-section">
        <div class="form-grid">
          ${field({ label: 'Project name', name: 'name', value: v.name, required: true, placeholder: 'e.g. Brand refresh', cls: 'span-2', attrs: dis })}
          ${field({ label: 'Client', name: 'customerId', type: 'select', value: v.customerId, required: true, options: custs.map((c) => [c.id, c.name]), attrs: dis })}
          ${field({ label: 'Code', name: 'code', value: v.code || '', placeholder: 'Optional, e.g. BR-24' })}
          ${field({ label: 'Status', name: 'status', type: 'select', value: normStatus(v.status), options: [['active', 'Active'], ['completed', 'Completed'], ['closed', 'Closed']] })}
          ${field({ label: 'Billing', name: 'billing', type: 'select', value: v.billing || 'hourly', options: [['hourly', 'Time and materials (hourly)'], ['fixed', 'Fixed fee']], hint: 'Fixed fee: revenue is the fee on the invoice, time still counts as cost.' })}
          ${field({ label: 'Hourly bill rate', name: 'rate', type: 'money', value: v.rate, placeholder: 'Blank = client or service rate', hint: 'Overrides the client and service rates for this project.' })}
          ${field({ label: 'Owner cost per hour', name: 'laborCostRate', type: 'money', value: v.laborCostRate, placeholder: '0.00', hint: 'For job costing only. Not posted to the books for a sole proprietor.' })}
          ${field({ label: 'Start date', name: 'startDate', type: 'date', value: v.startDate || '' })}
          ${field({ label: 'Due date', name: 'dueDate', type: 'date', value: v.dueDate || '' })}
        </div>
      </div>
      <div class="form-section">
        <h3>Budget</h3>
        <div class="form-grid">
          ${field({ label: 'Budget type', name: 'budgetType', type: 'select', value: bt, options: [['hours', 'Hours'], ['amount', 'Dollar amount'], ['none', 'No budget']] })}
          ${field({ label: 'Budget hours', name: 'budgetHours', type: 'number', step: '0.5', min: '0', value: v.budgetHours || '', placeholder: '0' })}
          ${field({ label: 'Budget amount', name: 'budget', type: 'money', value: v.budget, placeholder: '0.00', hint: 'Compared with the value of billable time logged.' })}
          ${field({ label: 'Notes', name: 'notes', type: 'textarea', rows: 3, value: v.notes || '', cls: 'span-all', placeholder: 'Scope, contacts, anything the team should know' })}
        </div>
      </div>
      <div data-err></div>
      <div class="pj-form-foot">
        <div>${raw(p ? `<button type="button" class="btn btn-danger btn-sm" data-act="f-delete">${icon('trash', 15)}<span>Delete</span></button>` : '')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn btn-ghost" href="${p ? `#/projects/${p.id}` : '#/projects'}">Cancel</a>
          <button type="button" class="btn btn-primary" data-act="f-save">${p ? 'Save changes' : 'Create project'}</button>
        </div>
      </div>
    </section>`);
  on(root, 'click', '[data-act]', (e, t) => {
    if (t.dataset.act === 'f-delete') return removeProject(p, ctx);
    if (t.dataset.act === 'f-save') return saveProject(root, ctx, p);
  });
  return null;
}

function saveProject(root, ctx, p) {
  const g = (n) => root.querySelector(`[name="${n}"]`);
  const err = (msg) => { root.querySelector('[data-err]').innerHTML = `<div class="callout callout-danger" style="margin:16px 20px 0">${icon('alert', 16)}<span>${esc(msg)}</span></div>`; };
  const name = g('name').value.trim();
  const customerId = g('customerId').value;
  if (!name) return err('Give the project a name.');
  if (!customerId) return err('Pick the client this project is for.');
  const startDate = g('startDate').value || null;
  const dueDate = g('dueDate').value || null;
  if (startDate && dueDate && dueDate < startDate) return err('The due date is before the start date.');
  const rv = g('rate').value.trim();
  const lv = g('laborCostRate').value.trim();
  const bv = g('budget').value.trim();
  const bh = Number(g('budgetHours').value);
  const budgetType = g('budgetType').value;
  if (rv && toCents(rv) < 0) return err('Rate cannot be negative.');
  if (p && p.startDate && !assertUnlocked(startDate || p.startDate)) return;
  const patch = {
    name, customerId,
    code: g('code').value.trim(),
    status: g('status').value,
    billing: g('billing').value,
    rate: rv ? toCents(rv) : null,
    laborCostRate: lv ? toCents(lv) : null,
    budgetType,
    budgetHours: budgetType === 'hours' && bh > 0 ? bh : (bh > 0 ? bh : 0),
    budget: budgetType === 'amount' && bv ? toCents(bv) : (bv ? toCents(bv) : 0),
    startDate, dueDate,
    notes: g('notes').value.trim(),
  };
  if (!budgetType || budgetType === 'none') { patch.budgetHours = 0; patch.budget = 0; }
  let rec;
  if (p) { store.update('projects', p.id, patch); rec = p; }
  else { rec = store.insert('projects', { ...patch, tasks: [] }); }
  toast(p ? 'Project saved' : 'Project created', { kind: 'ok' });
  ctx.navigate(`#/projects/${rec.id}`);
}
