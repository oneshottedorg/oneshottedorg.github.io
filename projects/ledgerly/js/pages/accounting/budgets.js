// Budgets: yearly plan grid (accounts x 12 months) and Budget vs Actual.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, on, money, pageHeader, kpi, emptyState, button, field, options, readForm, tabs, openModal, confirmDialog, toast, menu, rangeControl, bindRange, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, endOfMonth, sum, toCents, monthLabel } from '../../core/util.js';
import { barChart, legend, bindChartTips } from '../../core/charts.js';
import { ensureStyle } from '../banking/banking.js';

const CSS = `.bg-wrap{overflow:auto;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);box-shadow:var(--shadow-sm)}
.bg-t{border-collapse:separate;border-spacing:0;font-size:13px;min-width:1250px;width:100%}
.bg-t th,.bg-t td{padding:3px 4px;border-bottom:1px solid var(--line);white-space:nowrap}
.bg-t th{position:sticky;top:0;z-index:2;background:var(--surface-2);font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);text-align:right;padding:8px 6px}
.bg-t th:first-child,.bg-t td:first-child{position:sticky;left:0;z-index:1;background:var(--surface);text-align:left;min-width:190px;max-width:230px;overflow:hidden;text-overflow:ellipsis;padding-left:12px;border-right:1px solid var(--line)}
.bg-t th:first-child{z-index:3;background:var(--surface-2)}
.bg-t tr.grp td{background:var(--surface-3);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--ink-2)}
.bg-t tr.grp td:first-child{background:var(--surface-3)}
.bg-t tr.sum td{font-weight:600;background:var(--surface-2)}.bg-t tr.sum td:first-child{background:var(--surface-2)}
.bg-t td.n{text-align:right;font-family:var(--font-mono);font-variant-numeric:tabular-nums;padding:6px 8px}
.bg-c{width:80px;min-height:28px;padding:3px 6px;text-align:right;font:13px var(--font-mono);border-color:transparent;background:transparent}
.bg-c:hover{border-color:var(--line-2)}.bg-c:focus{background:var(--surface)}
.bg-t td.x{width:34px;text-align:center}
.bv-row{display:grid;grid-template-columns:minmax(0,1.5fr) repeat(3,minmax(88px,.6fr)) minmax(110px,.8fr);gap:10px;align-items:center;padding:9px 14px;border-bottom:1px solid var(--line);font-size:13.5px}
.bv-row.h{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);background:var(--surface-2);font-weight:600}
.bv-row>.n{text-align:right;font-family:var(--font-mono);font-variant-numeric:tabular-nums}
.bv-row.g{background:var(--surface-3);font-weight:600}.bv-row.t{font-weight:600;border-top:2px solid var(--line-2)}
.bv-row .pb .progress{height:6px}.bv-row .pb small{font-size:11px;color:var(--muted)}
@media (max-width:760px){.bv-row{grid-template-columns:minmax(0,1fr) 84px 84px 84px}.bv-row .pb{display:none}.bv-row>.n:nth-child(4){display:none}}`;

const MON = (j) => new Date(2000, j, 1).toLocaleString('en-US', { month: 'short' });
const blank12 = () => Array(12).fill(0);
const inBudget = (a) => a.type === 'income' || a.type === 'expense';
const roundDollar = (c) => Math.round(c / 100) * 100;

export default {
  title: 'Budgets',
  async render(el, ctx) {
    ensureStyle('budgets', CSS);
    const offs = [];
    const thisYear = Number(todayISO().slice(0, 4));
    let year = Number(ctx.query.year) || (store.all('budgets').find((b) => b.year === thisYear) ? thisYear : (store.all('budgets').map((b) => b.year).sort().pop() || thisYear));
    let tab = ctx.query.tab === 'actual' ? 'actual' : 'plan';
    const basis = store.profile().basis === 'cash' ? 'cash' : 'accrual';
    let selfWrite = false; let range = null; let rangePreset = 'ytd';
    const budgetFor = (y) => store.all('budgets').find((b) => b.year === y);
    const acctById = (id) => store.find('accounts', id);
    const plAccts = () => store.all('accounts').filter((a) => inBudget(a) && !a.archived).sort((x, y) => (x.number || '').localeCompare(y.number || ''));

    // actuals of a year per account, per month (natural sign: income +, expense +)
    const actualsCache = new Map();
    function monthlyActuals(y) {
      const key = `${y}|${store.revision()}`;
      if (actualsCache.has(key)) return actualsCache.get(key);
      const m = new Map();
      for (let i = 0; i < 12; i++) {
        const from = `${y}-${String(i + 1).padStart(2, '0')}-01`;
        const pl = ledger.profitAndLoss({ from, to: endOfMonth(from), basis });
        for (const sec of Object.values(pl.sections)) for (const r of sec) { if (!m.has(r.account.id)) m.set(r.account.id, blank12()); m.get(r.account.id)[i] = r.amount; }
      }
      actualsCache.clear(); actualsCache.set(key, m); return m;
    }

    function saveLines(b) { selfWrite = true; store.update('budgets', b.id, { lines: b.lines }, { silent: true }); selfWrite = false; }

    function head() {
      const years = [...new Set([thisYear - 1, thisYear, thisYear + 1, year, ...store.all('budgets').map((b) => b.year)])].sort();
      const b = budgetFor(year);
      return html`${pageHeader({ title: 'Budgets', eyebrow: 'Accounting', subtitle: 'Plan the year by account and month, then track actual results against it.',
        actions: html`<select data-year aria-label="Budget year" style="width:auto">${raw(options(years.map((y) => [y, String(y)]), year))}</select>${b ? button('Delete budget', { act: 'delete', iconName: 'trash' }) : ''}` })}
        ${b ? tabs([{ id: 'plan', label: 'Budget plan' }, { id: 'actual', label: 'Budget vs actual' }], tab, (id) => `#/budgets?year=${year}&tab=${id}`) : ''}`;
    }

    function drawEmpty() {
      el.innerHTML = String(html`${head()}${emptyState({ iconName: 'target', title: `No budget for ${year}`, text: 'Start from a blank grid, or let Ledgerly seed it from last year’s actual income and expenses.',
        action: html`<div class="row" style="justify-content:center">${button('Start from last year’s actuals', { kind: 'primary', act: 'create-actual' })}${button('Blank budget', { act: 'create-blank' })}</div>` })}`);
    }

    function create(mode, pct = 100) {
      const lines = [];
      if (mode === 'actual') {
        const act = monthlyActuals(year - 1);
        for (const a of plAccts()) { const m = act.get(a.id); if (m && m.some((x) => x)) lines.push({ accountId: a.id, months: m.slice(0, 12).map((c) => roundDollar((c * pct) / 100)) }); }
        if (!lines.length) toast(`No ${year - 1} activity found. Starting blank.`, { kind: 'info' });
      }
      store.insert('budgets', { year, name: `${year} budget`, lines }, { summary: `Budget ${year}` });
      toast(`${year} budget created.`);
    }

    // ------------------------------------------------ plan grid
    const fmtCell = (c) => (c ? (c % 100 ? (c / 100).toFixed(2) : String(c / 100)) : '');
    function planRows(b) {
      const row = (l, i) => { const a = acctById(l.accountId); return `<tr data-r="${i}"><td title="${esc(a?.name || '')}">${esc(a ? a.number + ' · ' + a.name : 'Unknown')}</td>${l.months.map((c, j) => `<td><input class="bg-c" data-r="${i}" data-m="${j}" value="${fmtCell(c)}" inputmode="decimal" aria-label="${esc(a?.name || '')} ${MON(j)}" placeholder="0"></td>`).join('')}<td class="n" data-rt="${i}">${fmtMoney(sum(l.months))}</td><td class="x"><button type="button" class="icon-btn" data-rowmenu="${i}" aria-label="Row actions">${icon('more', 16)}</button></td></tr>`; };
      const sec = (type, title) => {
        const rows = b.lines.map((l, i) => ({ l, i })).filter(({ l }) => acctById(l.accountId)?.type === type);
        return `<tr class="grp"><td colspan="15">${title}</td></tr>${rows.map(({ l, i }) => row(l, i)).join('') || `<tr><td colspan="15" class="muted" style="padding:10px 12px">No ${title.toLowerCase()} lines yet.</td></tr>`}<tr class="sum" data-sum="${type}"><td>Total ${title.toLowerCase()}</td>${Array.from({ length: 12 }, (_, j) => `<td class="n" data-st="${type}:${j}"></td>`).join('')}<td class="n" data-st="${type}:t"></td><td></td></tr>`;
      };
      return sec('income', 'Income') + sec('expense', 'Expenses') + `<tr class="sum" data-sum="net"><td>Net income</td>${Array.from({ length: 12 }, (_, j) => `<td class="n" data-st="net:${j}"></td>`).join('')}<td class="n" data-st="net:t"></td><td></td></tr>`;
    }
    function planTotals(b) {
      const tot = { income: blank12(), expense: blank12() };
      for (const l of b.lines) { const t = acctById(l.accountId)?.type; if (tot[t]) l.months.forEach((c, j) => { tot[t][j] += c; }); }
      const set = (k, v) => { const e = el.querySelector(`[data-st="${k}"]`); if (e) { e.textContent = fmtMoney(v); e.classList.toggle('neg', v < 0); } };
      for (let j = 0; j < 12; j++) { set(`income:${j}`, tot.income[j]); set(`expense:${j}`, tot.expense[j]); set(`net:${j}`, tot.income[j] - tot.expense[j]); }
      set('income:t', sum(tot.income)); set('expense:t', sum(tot.expense)); set('net:t', sum(tot.income) - sum(tot.expense));
      b.lines.forEach((l, i) => { const e = el.querySelector(`[data-rt="${i}"]`); if (e) e.textContent = fmtMoney(sum(l.months)); });
      return tot;
    }
    function drawPlan(b) {
      const unused = plAccts().filter((a) => !b.lines.some((l) => l.accountId === a.id));
      el.innerHTML = String(html`${head()}
        <div class="row-between mb"><div class="row">${button('Fill from last year', { act: 'fill-last', iconName: 'refresh' })}<select data-addacct aria-label="Add account" style="width:auto"><option value="">+ Add account to budget…</option>${raw(options(unused.map((a) => ({ value: a.id, label: `${a.number} · ${a.name}`, group: a.type === 'income' ? 'Income' : 'Expenses' }))))}</select></div><span class="muted small">Type amounts per month. Use the row menu to fill right or spread a yearly total.</span></div>
        <div class="bg-wrap"><table class="bg-t"><thead><tr><th>Account</th>${raw(Array.from({ length: 12 }, (_, j) => `<th>${MON(j)}</th>`).join(''))}<th>${year}</th><th></th></tr></thead><tbody>${raw(planRows(b))}</tbody></table></div>`);
      planTotals(b);
    }

    // ------------------------------------------------ budget vs actual
    function drawActual(b) {
      const yStart = `${year}-01-01`; const yEnd = `${year}-12-31`;
      if (!range) { const t = todayISO(); range = { from: yStart, to: t < yStart ? yStart : t > yEnd ? yEnd : t }; }
      const from = range.from < yStart ? yStart : range.from; const to = range.to > yEnd ? yEnd : range.to;
      const m0 = Number(from.slice(5, 7)) - 1; const m1 = Math.max(m0, Number(to.slice(5, 7)) - 1);
      const pl = ledger.profitAndLoss({ from, to, basis }); const act = new Map();
      for (const s of Object.values(pl.sections)) for (const r of s) act.set(r.account.id, r.amount);
      const bud = new Map(); for (const l of b.lines) bud.set(l.accountId, sum(l.months.slice(m0, m1 + 1)));
      const ids = new Set([...bud.keys(), ...act.keys()]);
      const rows = [...ids].map((id) => ({ a: acctById(id), budget: bud.get(id) || 0, actual: act.get(id) || 0 })).filter((r) => r.a && inBudget(r.a) && (r.budget || r.actual)).sort((x, y) => (x.a.number || '').localeCompare(y.a.number || ''));
      const grp = (type) => rows.filter((r) => r.a.type === type);
      const T = (type) => ({ budget: sum(grp(type), (r) => r.budget), actual: sum(grp(type), (r) => r.actual) });
      const inc = T('income'), exp = T('expense');
      const varOf = (type, r) => (type === 'income' ? r.actual - r.budget : r.budget - r.actual);
      const line = (type, r) => {
        const v = varOf(type, r); const p = r.budget ? Math.round((r.actual / r.budget) * 100) : null;
        const over = type === 'expense' ? p != null && p > 100 : false; const cls = over ? 'danger' : type === 'expense' && p > 85 ? 'warn' : '';
        return html`<div class="bv-row"><span>${r.a.number ? r.a.number + ' · ' : ''}${r.a.name}</span><span class="n">${raw(fmtMoney(r.budget))}</span><span class="n">${raw(fmtMoney(r.actual))}</span><span class="n ${v < 0 ? 'neg' : ''}">${raw(fmtMoney(v))}${r.budget ? html`<br><small class="muted">${(v / r.budget * 100).toFixed(0)}%</small>` : ''}</span><span class="pb">${p != null ? html`<div class="progress ${cls}"><i style="width:${Math.min(100, p)}%"></i></div><small>${p}% of budget</small>` : html`<small>unbudgeted</small>`}</span></div>`;
      };
      const tot = (label, o, type) => { const v = varOf(type, o); return html`<div class="bv-row t"><span>${label}</span><span class="n">${raw(fmtMoney(o.budget))}</span><span class="n">${raw(fmtMoney(o.actual))}</span><span class="n ${v < 0 ? 'neg' : ''}">${raw(fmtMoney(v))}</span><span></span></div>`; };
      const months = []; for (let j = m0; j <= m1; j++) months.push(j);
      const mAct = months.map((j) => { const f = `${year}-${String(j + 1).padStart(2, '0')}-01`; return ledger.profitAndLoss({ from: f, to: endOfMonth(f), basis }).totals.netIncome; });
      const mBud = months.map((j) => sum(b.lines, (l) => (acctById(l.accountId)?.type === 'income' ? l.months[j] : -l.months[j])));
      const series = [{ name: 'Budgeted net income', values: mBud, color: 'var(--chart-2)' }, { name: 'Actual net income', values: mAct, color: 'var(--chart-1)' }];
      const netB = inc.budget - exp.budget, netA = inc.actual - exp.actual;
      el.innerHTML = String(html`${head()}
        <div class="filters">${rangeControl({ preset: rangePreset, from, to })}<span class="muted small">${basis === 'cash' ? 'Cash' : 'Accrual'} basis · budget summed over the same months</span></div>
        <div class="grid grid-4 mb">${kpi({ label: 'Income', value: raw(fmtMoney(inc.actual)), sub: `Budget ${fmtMoney(inc.budget)}`, tone: inc.actual >= inc.budget ? 'ok' : 'warn' })}${kpi({ label: 'Expenses', value: raw(fmtMoney(exp.actual)), sub: `Budget ${fmtMoney(exp.budget)}`, tone: exp.actual > exp.budget ? 'danger' : 'ok' })}${kpi({ label: 'Net income', value: raw(fmtMoney(netA)), sub: `Budget ${fmtMoney(netB)}`, tone: netA >= netB ? 'ok' : 'danger' })}${kpi({ label: 'Variance', value: raw(fmtMoney(netA - netB)), sub: netA >= netB ? 'Ahead of plan' : 'Behind plan', tone: netA >= netB ? 'ok' : 'danger' })}</div>
        <div class="card card-pad mb"><div class="section-title">Monthly net income <small>budget vs actual</small></div><div id="bv-chart">${raw(barChart({ labels: months.map((j) => MON(j)), series, height: 200 }))}</div>${raw(legend(series))}</div>
        <div class="card" style="overflow:hidden"><div class="bv-row h"><span>Account</span><span class="n">Budget</span><span class="n">Actual</span><span class="n">Variance</span><span>Progress</span></div>
          <div class="bv-row g"><span>Income</span><span></span><span></span><span></span><span></span></div>${grp('income').map((r) => line('income', r))}${tot('Total income', inc, 'income')}
          <div class="bv-row g"><span>Expenses</span><span></span><span></span><span></span><span></span></div>${grp('expense').map((r) => line('expense', r))}${tot('Total expenses', exp, 'expense')}
          ${rows.length ? '' : html`<div class="empty-mini">No budget or activity in this range.</div>`}</div>`);
      bindRange(el, (r) => { rangePreset = r.preset; range = { from: r.from === '1900-01-01' ? yStart : r.from, to: r.to === '2999-12-31' ? yEnd : r.to }; draw(); });
      bindChartTips(el.querySelector('#bv-chart'));
    }

    function draw() {
      const b = budgetFor(year);
      if (!b) return drawEmpty();
      return tab === 'actual' ? drawActual(b) : drawPlan(b);
    }

    // ------------------------------------------------ events
    offs.push(on(el, 'change', '[data-year]', (e, t) => { ctx.navigate(`#/budgets?year=${t.value}&tab=${tab}`); }));
    offs.push(on(el, 'change', '.bg-c', (e, t) => {
      const b = budgetFor(year); const l = b.lines[Number(t.dataset.r)]; l.months[Number(t.dataset.m)] = toCents(t.value);
      t.value = fmtCell(l.months[Number(t.dataset.m)]); saveLines(b); planTotals(b);
    }));
    offs.push(on(el, 'focusin', '.bg-c', (e, t) => t.select()));
    offs.push(on(el, 'change', '[data-addacct]', (e, t) => { if (!t.value) return; const b = budgetFor(year); b.lines.push({ accountId: t.value, months: blank12() }); saveLines(b); drawPlan(b); const last = el.querySelector(`tr[data-r="${b.lines.length - 1}"] .bg-c`); last?.focus(); }));
    offs.push(on(el, 'click', '[data-rowmenu]', (e, btn) => {
      const b = budgetFor(year); const i = Number(btn.dataset.rowmenu); const l = b.lines[i];
      const refresh = () => { saveLines(b); drawPlan(b); };
      menu(btn, [
        { label: 'Fill right from January', iconName: 'arrow-right', onClick: () => { l.months = l.months.map(() => l.months[0]); refresh(); } },
        { label: 'Spread yearly total evenly…', iconName: 'split', onClick: () => openModal({ title: 'Spread yearly total', size: 'sm', body: html`${field({ label: `Annual amount for ${ledger.accountName(l.accountId)}`, name: 'amt', type: 'money', value: sum(l.months) })}`, actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Spread', kind: 'primary', onClick: (root) => { const v = readForm(root).amt; const base = Math.floor(v / 12); l.months = blank12().map((_, j) => base + (j < v - base * 12 ? 1 : 0)); refresh(); } }] }) },
        { label: 'Copy last year’s actuals', iconName: 'copy', onClick: () => { const m = monthlyActuals(year - 1).get(l.accountId); if (!m || !m.some((x) => x)) { toast('No activity last year for this account.', { kind: 'info' }); return; } l.months = m.slice(0, 12).map(roundDollar); refresh(); } },
        { label: 'Clear row', iconName: 'x', onClick: () => { l.months = blank12(); refresh(); } },
        { divider: true },
        { label: 'Remove from budget', iconName: 'trash', danger: true, onClick: () => { b.lines.splice(i, 1); refresh(); } },
      ]);
    }));
    offs.push(on(el, 'click', '[data-act]', async (e, btn) => {
      const a = btn.dataset.act;
      if (a === 'create-blank') create('blank');
      else if (a === 'create-actual') openModal({ title: `Create ${year} budget`, size: 'sm', body: html`<p class="muted small" style="margin-top:-4px">Copies each account’s ${year - 1} monthly actuals, rounded to whole dollars.</p>${field({ label: 'Adjust by (%)', name: 'pct', type: 'number', value: 105, hint: '105 = 5% growth over last year', step: 'any' })}`, actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Create budget', kind: 'primary', onClick: (root) => { create('actual', Number(readForm(root).pct) || 100); } }] });
      else if (a === 'fill-last') { const b = budgetFor(year); const act = monthlyActuals(year - 1); let n = 0; for (const l of b.lines) { const m = act.get(l.accountId); if (m && m.some((x) => x) && !sum(l.months)) { l.months = m.slice(0, 12).map(roundDollar); n++; } } saveLines(b); drawPlan(b); toast(n ? `Filled ${n} empty lines from ${year - 1}.` : 'Nothing to fill: lines already have amounts.', { kind: n ? 'ok' : 'info' }); }
      else if (a === 'delete') { const b = budgetFor(year); if (await confirmDialog({ title: `Delete the ${year} budget?`, text: 'Your plan figures will be removed. Actuals are not affected.', confirmLabel: 'Delete', danger: true })) { const copy = JSON.parse(JSON.stringify(b)); store.remove('budgets', b.id); toast('Budget deleted.', { kind: 'info', action: { label: 'Undo', onClick: () => store.insert('budgets', copy) } }); } }
    }));
    ctx.onChange(() => { if (!selfWrite) draw(); });
    void fmtDate; void esc; void money;
    draw();
    return () => offs.forEach((o) => o());
  },
};
