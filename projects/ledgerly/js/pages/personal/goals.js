// Goals: cards with progress, required monthly contribution, on-track status, add/edit/archive,
// and contributions (manual increment, or a transfer from one of your accounts into the goal's account).
import * as store from '../../core/store.js';
import { html, raw, on, money, field, readForm, pageHeader, button, icon, toast, openModal, confirmDialog, badge, emptyState } from '../../core/ui.js';
import { todayISO, fmtDate, fmtMoney, toCents, uid, addDays } from '../../core/util.js';
import * as P from './pledger.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GOAL_COLORS = ['#1d6b4f', '#b8892b', '#2b5f8f', '#6b4fa0', '#b4392f', '#4f8a8b', '#8a6d4f'];
const STATUS_LABEL = { on_track: 'On track', behind: 'Behind', complete: 'Complete' };

export function render(el, ctx) {
  const draw = () => {
    const today = todayISO();
    const byAcc = P.txnsByAccount();
    const all = store.all('goals');
    const active = all.filter((g) => !g.archived).map((g) => ({ g, s: P.goalStatus(g, today) }));
    const archived = all.filter((g) => g.archived).map((g) => ({ g, s: P.goalStatus(g, today) }));
    const totalTarget = active.reduce((s, x) => s + x.s.target, 0);
    const totalSaved = active.reduce((s, x) => s + x.s.saved, 0);
    const behind = active.filter((x) => x.s.status === 'behind').length;

    el.innerHTML = String(html`
      ${P.personalTabs('goals')}
      ${pageHeader({
        title: 'Goals',
        subtitle: 'Savings targets with a date. We estimate what you need to put in each month to get there.',
        actions: button('New goal', { kind: 'primary', act: 'new-goal', iconName: 'plus' }),
      })}
      ${active.length ? html`<div class="grid grid-3 mb">
        <div class="card kpi"><div class="kpi-label">Saved toward goals</div><div class="kpi-value">${money(totalSaved)}</div><div class="kpi-sub">of ${money(totalTarget)} targeted</div></div>
        <div class="card kpi"><div class="kpi-label">Goals</div><div class="kpi-value">${active.length}</div><div class="kpi-sub">${behind ? `${behind} behind pace` : 'All on pace'}</div></div>
        <div class="card kpi"><div class="kpi-label">Completed</div><div class="kpi-value">${active.filter((x) => x.s.status === 'complete').length}</div><div class="kpi-sub">Reached the target</div></div>
      </div>` : ''}
      ${active.length ? html`<div class="pw-goals">${active.map(({ g, s }) => card(g, s))}</div>`
        : emptyState({ title: 'No goals yet', text: 'Try an emergency fund, a trip, or a down payment. Link it to a savings account to track it automatically.', action: button('Create a goal', { kind: 'primary', act: 'new-goal', iconName: 'plus' }), iconName: 'flag' })}
      ${archived.length ? html`<h2 class="section-title mt-lg">Archived</h2><div class="pw-goals">${archived.map(({ g, s }) => card(g, s))}</div>` : ''}
    `);
  };

  const card = (g, s) => {
    const color = g.color || GOAL_COLORS[0];
    const linked = g.pAccountId ? store.find('pAccounts', g.pAccountId) : null;
    const months = s.months != null ? Math.round(s.months) : null;
    const status = g.archived ? 'muted' : s.status;
    return html`<div class="card pw-goal-card" style="--gc:${color}">
      <div class="row-between"><span class="cell-main" style="font-size:15px">${g.name}</span>${g.archived ? badge('closed', 'archived') : badge(s.status, STATUS_LABEL[s.status])}</div>
      <div class="pct">${(s.pct * 100).toFixed(0)}%</div>
      <div class="progress"><i style="width:${(s.pct * 100).toFixed(1)}%;background:${color}"></i></div>
      <div class="meta">
        <div>Saved<b>${money(s.saved)}</b></div>
        <div>Target<b>${money(s.target)}</b></div>
        <div>Target date<b>${g.targetDate ? fmtDate(g.targetDate) : 'None'}</b></div>
        <div>${months != null ? 'Needed each month' : 'Contributing'}<b>${s.status === 'complete' ? '—' : months != null ? fmtMoney(s.required) : fmtMoney(s.contrib) + '/mo'}</b></div>
        <div>Last 3 months avg<b>${fmtMoney(s.contrib)}/mo</b></div>
        <div>${linked ? 'Tracks account' : 'Manual saved'}<b>${linked ? linked.name : 'Manual'}</b></div>
      </div>
      <div class="acts">
        ${!g.archived && s.status !== 'complete' ? button('Contribute', { kind: 'primary', size: 'sm', act: 'contrib', attrs: `data-id="${g.id}"`, iconName: 'plus' }) : ''}
        ${button('Edit', { size: 'sm', act: 'edit-goal', attrs: `data-id="${g.id}"`, iconName: 'edit' })}
        ${button(g.archived ? 'Restore' : 'Archive', { size: 'sm', act: 'arch-goal', attrs: `data-id="${g.id}"`, iconName: 'layers' })}
        ${button('Delete', { size: 'sm', kind: 'ghost', act: 'del-goal', attrs: `data-id="${g.id}"`, iconName: 'trash' })}
      </div>
    </div>`;
  };

  draw();
  const unbind = [
    on(el, 'click', '[data-act="new-goal"]', () => goalForm(null)),
    on(el, 'click', '[data-act="edit-goal"]', (e, t) => goalForm(store.find('goals', t.dataset.id))),
    on(el, 'click', '[data-act="contrib"]', (e, t) => contributeForm(store.find('goals', t.dataset.id))),
    on(el, 'click', '[data-act="arch-goal"]', (e, t) => {
      const g = store.find('goals', t.dataset.id); if (!g) return;
      store.update('goals', g.id, { archived: !g.archived }, { summary: `${g.archived ? 'Restored' : 'Archived'} goal ${g.name}` });
      toast(g.archived ? 'Goal restored' : 'Goal archived', { kind: 'info' });
    }),
    on(el, 'click', '[data-act="del-goal"]', async (e, t) => {
      const g = store.find('goals', t.dataset.id); if (!g) return;
      const ok = await confirmDialog({ title: `Delete ${g.name}?`, text: 'The goal and its contribution history are removed. Linked accounts are not changed.', danger: true, confirmLabel: 'Delete goal' });
      if (!ok) return;
      const snap = JSON.parse(JSON.stringify(g));
      store.remove('goals', g.id);
      toast('Goal deleted', { kind: 'info', action: { label: 'Undo', onClick: () => store.insert('goals', snap, { summary: 'Restored goal' }) } });
    }),
  ];
  ctx.onChange(draw);
  return () => unbind.forEach((u) => u());
}

function goalForm(g) {
  const accounts = P.pAccounts().filter((a) => !P.isDebt(a) && !P.isValued(a));
  openModal({
    title: g ? `Edit ${g.name}` : 'New goal', size: 'md',
    body: `<form id="goal-form" class="form-grid" novalidate>
      ${String(field({ name: 'name', label: 'Goal name', value: g?.name || '', required: true, cls: 'span-2', placeholder: 'Emergency fund' }))}
      ${String(field({ name: 'target', type: 'money', label: 'Target amount', value: g?.target ?? null, required: true }))}
      ${String(field({ name: 'targetDate', type: 'date', label: 'Target date', value: g?.targetDate || addDays(todayISO(), 365) }))}
      ${String(field({ name: 'pAccountId', type: 'select', label: 'Tracks an account', value: g?.pAccountId || '', placeholder: 'None: I will track it by hand', options: accounts.map((a) => ({ value: a.id, label: a.name, group: P.KIND_LABEL[a.kind] })), hint: 'Progress follows this account balance.' }))}
      ${String(field({ name: 'saved', type: 'money', label: 'Saved so far', value: g?.saved ?? null, hint: 'Only used when no account is linked.' }))}
      ${String(field({ name: 'color', type: 'color', label: 'Color', value: g?.color || GOAL_COLORS[0] }))}
    </form>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: g ? 'Save' : 'Create goal', kind: 'primary',
        onClick: (root) => {
          const f = readForm(root.querySelector('#goal-form'));
          const name = String(f.name || '').trim();
          if (!name) { toast('Name the goal', { kind: 'danger' }); return false; }
          if (!(Number(f.target) > 0)) { toast('Enter a target amount', { kind: 'danger' }); return false; }
          const patch = { name, target: Number(f.target), targetDate: f.targetDate || null, pAccountId: f.pAccountId || null, saved: Number(f.saved) || 0, color: f.color || GOAL_COLORS[0] };
          if (g) store.update('goals', g.id, patch, { summary: `Edited goal ${name}` });
          else store.insert('goals', { ...patch, contributions: [], archived: false }, { summary: `New goal ${name}` });
          toast(g ? 'Goal saved' : 'Goal created');
        },
      },
    ],
  });
}

function contributeForm(g) {
  if (!g) return;
  const today = todayISO();
  const s = P.goalStatus(g, today);
  const remaining = s.remaining;
  const sources = P.pAccounts().filter((a) => !P.isDebt(a) && a.id !== g.pAccountId);
  openModal({
    title: `Contribute to ${g.name}`, size: 'sm',
    body: `<form id="contrib-form" class="stack" novalidate>
      <p class="hint" style="margin:0">${g.pAccountId ? 'Creates a transfer from the account you pick into the goal account.' : 'Adds to the saved amount. Link an account on the goal to record real transfers.'}</p>
      ${String(field({ name: 'amount', type: 'money', label: 'Amount', value: remaining ? Math.min(remaining, Math.max(s.required || 0, 10000)) : null, required: true, hint: remaining ? `${fmtMoney(remaining)} left to reach the target.` : 'Target already reached.' }))}
      ${String(field({ name: 'date', type: 'date', label: 'Date', value: today }))}
      ${g.pAccountId ? String(field({ name: 'from', type: 'select', label: 'Take from', options: sources.map((a) => ({ value: a.id, label: a.name, group: P.KIND_LABEL[a.kind] })), value: sources[0]?.id || '', required: true })) : ''}
    </form>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Add contribution', kind: 'primary',
        onClick: (root) => {
          const f = readForm(root.querySelector('#contrib-form'));
          const amt = Number(f.amount) || 0;
          if (amt <= 0) { toast('Enter an amount greater than zero', { kind: 'danger' }); return false; }
          if (!f.date) { toast('Choose a date', { kind: 'danger' }); return false; }
          const wasDone = s.status === 'complete';
          if (g.pAccountId) {
            if (!f.from) { toast('Choose the account to take the money from', { kind: 'danger' }); return false; }
            const aId = uid('ptx'), bId = uid('ptx');
            const label = `Transfer to goal: ${g.name}`;
            store.transact(() => {
              store.insert('pTransactions', { id: aId, date: f.date, pAccountId: f.from, amount: -amt, payee: label, categoryId: null, memo: '', tags: ['goal'], transferPairId: bId }, { summary: `Goal transfer ${g.name}` });
              store.insert('pTransactions', { id: bId, date: f.date, pAccountId: g.pAccountId, amount: amt, payee: label, categoryId: null, memo: '', tags: ['goal'], transferPairId: aId }, { summary: `Goal transfer ${g.name}` });
            });
          } else {
            const contributions = [...(g.contributions || []), { date: f.date, amount: amt }];
            store.update('goals', g.id, { saved: (Number(g.saved) || 0) + amt, contributions }, { summary: `Contributed to ${g.name}` });
          }
          const after = P.goalStatus(store.find('goals', g.id));
          if (after.status === 'complete' && !wasDone) toast(`${g.name} is fully funded. Nice work.`, { kind: 'ok', ms: 4500 });
          else toast('Contribution added');
        },
      },
    ],
  });
}
