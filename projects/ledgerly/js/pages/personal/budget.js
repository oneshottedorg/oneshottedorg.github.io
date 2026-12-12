// Personal budget: month navigator, zero-based "ready to assign", grouped categories with rollover,
// inline budget edits per month, move money between categories, copy last month, and category editing.
import * as store from '../../core/store.js';
import { html, raw, on, money, field, readForm, pageHeader, button, icon, toast, openModal, confirmDialog, options, kpi } from '../../core/ui.js';
import { todayISO, monthLabel, toCents, centsToInput, fmtMoney } from '../../core/util.js';
import * as P from './pledger.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f$ = (c) => fmtMoney(c);

export function render(el, ctx) {
  const mk = /^\d{4}-\d{2}$/.test(ctx.query?.month || '') ? ctx.query.month : P.curMonth();
  const draw = () => {
    const cats = P.categories();
    const expense = cats.filter((c) => c.kind !== 'income');
    const income = cats.filter((c) => c.kind === 'income');
    const rowsFor = (list) => list.map((c) => ({ c, m: P.catMonth(c, mk) }));
    const ex = rowsFor(expense), inc = rowsFor(income);
    const budgetedExp = ex.reduce((s, r) => s + r.m.budgeted, 0);
    const spentExp = ex.reduce((s, r) => s + r.m.spent, 0);
    const plannedIncome = inc.reduce((s, r) => s + r.m.budgeted, 0);
    const receivedIncome = inc.reduce((s, r) => s + r.m.spent, 0);
    // No income planned yet: plan against what actually arrived this month.
    const incomeBase = plannedIncome > 0 ? plannedIncome : receivedIncome;
    const readyToAssign = incomeBase - budgetedExp;
    const groups = new Map();
    for (const r of ex) { const g = r.c.group || 'Other'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
    const groupOrder = [...groups.keys()].sort((a, b) => (P.DEFAULT_GROUPS.indexOf(a) + 99) % 99 - (P.DEFAULT_GROUPS.indexOf(b) + 99) % 99 || a.localeCompare(b));
    const isCur = mk === P.curMonth();

    el.innerHTML = String(html`
      ${P.personalTabs('budget')}
      ${pageHeader({
        title: 'Budget',
        subtitle: 'Give every dollar a job. Unspent money stays where it is when a category rolls over.',
        actions: html`
          ${button('Copy last month', { act: 'copy-prev', iconName: 'copy' })}
          ${button('Move money', { act: 'move', iconName: 'arrow-left-right' })}
          ${button('Add category', { kind: 'primary', act: 'new-cat', iconName: 'plus' })}`,
      })}
      <div class="row-between mb" style="gap:12px">
        <div class="row" style="gap:6px">
          <button class="btn btn-secondary btn-sm" data-month="-1" aria-label="Previous month">${raw(icon('chevron-left', 15))}</button>
          <strong style="min-width:150px;text-align:center;font-size:16px">${monthLabel(mk, true)}</strong>
          <button class="btn btn-secondary btn-sm" data-month="1" aria-label="Next month">${raw(icon('chevron-right', 15))}</button>
          ${isCur ? '' : html`<a class="btn btn-ghost btn-sm" href="#/personal/budget">This month</a>`}
        </div>
      </div>
      <div class="grid grid-4 mb">
        ${kpi({ label: 'Ready to assign', value: money(readyToAssign), tone: readyToAssign < 0 ? 'danger' : readyToAssign === 0 ? 'ok' : null, sub: readyToAssign < 0 ? 'You have budgeted more than planned income' : 'Planned income minus budgets' })}
        ${kpi({ label: 'Budgeted', value: money(budgetedExp), sub: plannedIncome > 0 ? `${f$(plannedIncome)} planned income` : 'No income planned: using received' })}
        ${kpi({ label: 'Spent', value: money(spentExp), sub: budgetedExp ? `${Math.round((spentExp / budgetedExp) * 100)}% of budget` : 'No budget set yet', tone: spentExp > budgetedExp && budgetedExp ? 'danger' : null })}
        ${kpi({ label: 'Income received', value: money(receivedIncome), sub: `${f$(Math.max(0, plannedIncome - receivedIncome))} still expected` })}
      </div>

      <div class="table-wrap">
        <div class="table-scroll">
          <table class="table pw-budget">
            <thead><tr>
              <th>Category</th><th class="a-right">Budgeted</th><th class="a-right hide-sm">Rollover</th><th class="a-right">Spent</th><th class="a-right">Available</th><th style="width:28%" class="hide-sm">Progress</th>
            </tr></thead>
            <tbody>
              ${groupOrder.length ? groupOrder.map((g) => {
                const list = groups.get(g);
                const gb = list.reduce((s, r) => s + r.m.budgeted, 0), gs = list.reduce((s, r) => s + r.m.spent, 0), ga = list.reduce((s, r) => s + r.m.available, 0);
                return html`<tr class="grp"><th colspan="2">${g}</th><th class="hide-sm"></th><th class="a-right">${money(gs)}</th><th class="a-right">${money(ga)}</th><th class="hide-sm a-right muted small">${f$(gb)} budgeted</th></tr>
                ${list.map(({ c, m }) => catRow(c, m, mk))}`;
              }) : html`<tr><td colspan="6"><div class="empty"><div class="empty-icon">${raw(icon('pie-chart', 26))}</div><h3>No budget categories yet</h3><p>Categories carry budgets month to month. Add a few to start.</p></div></td></tr>`}
            </tbody>
            <tbody>
              <tr class="grp"><th colspan="6">Income</th></tr>
              ${inc.length ? inc.map(({ c, m }) => catRow(c, m, mk, true)) : html`<tr><td colspan="6" class="muted small">Add an income category (e.g. Salary) to plan paychecks.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
      <p class="hint mt">Edit any budgeted amount directly. Changes apply to ${monthLabel(mk, true)} only; the category default applies to months you have not edited. Rolled-over balances are the total unspent (or overspent) from up to 12 earlier months.</p>
    `);
  };

  const catRow = (c, m, mk2, isIncome = false) => {
    const pct = m.budgeted + m.carry > 0 ? Math.min(100, ((m.spent) / (m.budgeted + Math.max(0, m.carry))) * 100) : (m.spent ? 100 : 0);
    const over = m.available < 0;
    const tone = over ? 'danger' : pct >= 85 ? 'warn' : '';
    const label = isIncome ? 'Received' : 'Spent';
    return raw(`<tr class="${over ? 'over' : ''}" data-cat-row="${c.id}">
      <td><span class="cell-main">${esc(c.name)}</span>${c.target ? `<span class="cell-sub">${esc(c.target)}</span>` : ''} ${c.rollover ? '<span class="pw-pill info">rollover</span>' : ''}</td>
      <td class="a-right"><div class="money-input" style="width:132px;margin-left:auto"><span>$</span><input data-budget="${c.id}" data-money="1" inputmode="decimal" value="${(m.budgeted / 100).toFixed(2)}" aria-label="Budgeted for ${esc(c.name)}" style="min-height:30px;font-size:13px"></div></td>
      <td class="a-right hide-sm num ${m.carry < 0 ? 'neg' : m.carry > 0 ? 'pos' : 'muted'}">${c.rollover ? f$(m.carry) : '—'}</td>
      <td class="a-right" title="${label}">${money(m.spent)}</td>
      <td class="a-right">${money(m.available)}${over && !isIncome ? `<div><button class="btn btn-ghost btn-sm pw-cover" data-cover="${c.id}" style="height:24px;padding:0 6px;font-size:12px;color:var(--danger)">Cover</button></div>` : ''}</td>
      <td class="hide-sm"><div class="progress ${tone}"><i style="width:${pct.toFixed(1)}%"></i></div></td>
    </tr>`);
  };

  draw();
  const unbind = [
    on(el, 'click', '[data-month]', (e, t) => ctx.navigate(`#/personal/budget?month=${P.shiftMonth(mk, Number(t.dataset.month))}`)),
    on(el, 'change', '[data-budget]', (e, t) => {
      const c = store.find('pCategories', t.dataset.budget);
      if (!c) return;
      const v = toCents(t.value);
      store.update('pCategories', c.id, { budgets: { ...(c.budgets || {}), [mk]: v } }, { summary: `Budget ${c.name} ${monthLabel(mk)} ${f$(v)}` });
      toast(`${c.name} budget saved`, { ms: 1400 });
    }),
    on(el, 'click', '[data-act="copy-prev"]', async () => {
      const prev = P.shiftMonth(mk, -1);
      const cats = P.categories();
      const ok = await confirmDialog({ title: `Copy ${monthLabel(prev, true)} budget?`, text: `This sets every category's ${monthLabel(mk, true)} budget to what it was in ${monthLabel(prev, true)}. Your other months are not changed.`, confirmLabel: 'Copy budget' });
      if (!ok) return;
      store.transact(() => cats.forEach((c) => {
        const amt = P.budgetFor(c, prev);
        store.update('pCategories', c.id, { budgets: { ...(c.budgets || {}), [mk]: amt } }, { silent: true });
      }));
      store.setProfile({}, { summary: `Copied budget into ${monthLabel(mk)}` });
      toast(`Copied ${monthLabel(prev, true)} budget`);
    }),
    on(el, 'click', '[data-act="move"]', () => moveMoney(mk, null)),
    on(el, 'click', '[data-cover]', (e, t) => moveMoney(mk, t.dataset.cover)),
    on(el, 'click', '[data-act="new-cat"]', () => categoryForm(null, mk)),
    on(el, 'click', '[data-edit-cat]', (e, t) => categoryForm(store.find('pCategories', t.dataset.editCat), mk)),
  ];
  // row names are clickable to edit the category
  const nameUnbind = on(el, 'click', 'tr[data-cat-row] .cell-main', (e, t) => categoryForm(store.find('pCategories', t.closest('tr').dataset.catRow), mk));
  ctx.onChange(draw);
  return () => { unbind.forEach((u) => u()); nameUnbind(); };
}

/** Move money: lowers one category's budget for the month and raises another's by the same amount. */
function moveMoney(mk, toId) {
  const cats = P.categories();
  const avail = (c) => P.catMonth(c, mk).available;
  const sources = cats.filter((c) => c.id !== toId && c.kind !== 'income');
  const dests = cats.filter((c) => c.kind !== 'income');
  const defaultFrom = sources.slice().sort((a, b) => avail(b) - avail(a))[0];
  openModal({
    title: 'Move money between categories', size: 'sm',
    body: `<form id="move-form" class="stack" novalidate>
      ${String(field({ name: 'from', type: 'select', label: 'From', options: sources.map((c) => ({ value: c.id, label: `${c.name} · ${f$(avail(c))} available`, group: c.group || 'Other' })), value: defaultFrom?.id }))}
      ${String(field({ name: 'to', type: 'select', label: 'To', options: dests.map((c) => ({ value: c.id, label: c.name, group: c.group || 'Other' })), value: toId || '' }))}
      ${String(field({ name: 'amount', type: 'money', label: 'Amount', value: null, required: true, hint: `Recorded for ${monthLabel(mk, true)}.` }))}
    </form>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Move money', kind: 'primary',
        onClick: (root) => {
          const f = readForm(root.querySelector('#move-form'));
          const amt = Number(f.amount) || 0;
          if (!f.from || !f.to || f.from === f.to) { toast('Pick two different categories', { kind: 'danger' }); return false; }
          if (amt <= 0) { toast('Enter an amount', { kind: 'danger' }); return false; }
          const a = store.find('pCategories', f.from), b = store.find('pCategories', f.to);
          store.transact(() => {
            store.update('pCategories', a.id, { budgets: { ...(a.budgets || {}), [mk]: P.budgetFor(a, mk) - amt } }, { silent: true });
            store.update('pCategories', b.id, { budgets: { ...(b.budgets || {}), [mk]: P.budgetFor(b, mk) + amt } }, { silent: true });
          });
          store.setProfile({}, { summary: `Moved ${f$(amt)} from ${a.name} to ${b.name} (${monthLabel(mk)})` });
          toast(`Moved ${f$(amt)} to ${b.name}`);
        },
      },
    ],
  });
}

function categoryForm(cat, mk) {
  const groups = [...new Set(P.categories().map((c) => c.group).filter(Boolean)), ...P.DEFAULT_GROUPS];
  const uniq = [...new Set(groups)];
  openModal({
    title: cat ? `Edit ${cat.name}` : 'New budget category', size: 'md',
    body: `<form id="cat-form" class="form-grid" novalidate>
      ${String(field({ name: 'name', label: 'Name', value: cat?.name || '', required: true, cls: 'span-2', placeholder: 'Groceries' }))}
      ${String(field({ name: 'group', label: 'Group', value: cat?.group || 'Other', attrs: 'list="pw-groups"', hint: 'Choose or type a group.' }))}
      <datalist id="pw-groups">${uniq.map((g) => `<option value="${esc(g)}"></option>`).join('')}</datalist>
      ${String(field({ name: 'kind', type: 'select', label: 'Type', value: cat?.kind || 'expense', options: [['expense', 'Spending'], ['income', 'Income']] }))}
      ${String(field({ name: 'budget', type: 'money', label: 'Default monthly budget', value: cat?.budget ?? null, hint: 'Applies to any month you have not set.' }))}
      <div class="span-2">${String(field({ name: 'rollover', type: 'checkbox', label: 'Roll over unspent (or overspent) balance', value: !!cat?.rollover }))}</div>
      <div class="span-2">${String(field({ name: 'target', label: 'Goal note (optional)', value: cat?.target || '', placeholder: 'Spend under $400 a month' }))}</div>
    </form>`,
    actions: [
      ...(cat ? [{ label: 'Delete', kind: 'danger', onClick: async () => {
        const n = store.where('pTransactions', (t) => (t.categoryId === cat.id) || (t.splits || []).some((s) => s.categoryId === cat.id)).length;
        const ok = await confirmDialog({ title: `Delete ${cat.name}?`, danger: true, confirmLabel: 'Delete', text: n ? `${n} transaction${n === 1 ? '' : 's'} will become uncategorized.` : 'The category has no transactions.' });
        if (!ok) return false;
        store.transact(() => {
          store.where('pTransactions', (t) => t.categoryId === cat.id).forEach((t) => store.update('pTransactions', t.id, { categoryId: null }, { silent: true }));
          store.remove('pCategories', cat.id, { summary: `Deleted budget category ${cat.name}` });
        });
        toast('Category deleted', { kind: 'info' });
      } }] : []),
      { label: 'Cancel', kind: 'ghost' },
      {
        label: cat ? 'Save' : 'Add category', kind: 'primary',
        onClick: (root) => {
          const f = readForm(root.querySelector('#cat-form'));
          const name = String(f.name || '').trim();
          if (!name) { toast('Name the category', { kind: 'danger' }); return false; }
          const patch = { name, group: String(f.group || 'Other').trim() || 'Other', kind: f.kind === 'income' ? 'income' : 'expense', budget: Number(f.budget) || 0, rollover: !!f.rollover, target: String(f.target || '').trim() };
          if (cat) store.update('pCategories', cat.id, patch, { summary: `Edited budget category ${name}` });
          else store.insert('pCategories', { ...patch, color: '#1d6b4f', budgets: {} }, { summary: `New budget category ${name}` });
          toast(cat ? 'Category saved' : 'Category added');
        },
      },
    ],
  });
}
