// Personal accounts: list (with archive toggle), add/edit form (debt terms included), register with a
// running balance, and valuations for investments, property and vehicles.
import * as store from '../../core/store.js';
import { html, raw, on, money, mountTable, field, readForm, pageHeader, button, icon, toast, openModal, confirmDialog, options, kpi } from '../../core/ui.js';
import { todayISO, fmtDate, toCents, uid, centsToInput, addDays } from '../../core/util.js';
import * as P from './pledger.js';

export function render(el, ctx, rest) {
  if (rest[0] === 'new') return formView(el, ctx, null);
  if (rest[0] && rest[1] === 'edit') return formView(el, ctx, rest[0]);
  if (rest[0]) return registerView(el, ctx, rest[0]);
  return listView(el, ctx);
}

// ---------------------------------------------------------------- list
function listView(el, ctx) {
  const state = { archived: false };
  el.innerHTML = String(html`
    ${P.personalTabs('accounts')}
    ${pageHeader({ title: 'Accounts', subtitle: 'Cash, investments, property and debts, with balances as of today.', actions: button('New account', { kind: 'primary', href: '#/personal/accounts/new', iconName: 'plus' }) })}
    <div class="grid grid-4 mb" id="acct-kpis"></div>
    <div id="acct-table"></div>
    <label class="check mt"><input type="checkbox" data-arch> Show archived accounts</label>
  `);
  const kpis = el.querySelector('#acct-kpis');
  const container = el.querySelector('#acct-table');
  const byAcc = P.txnsByAccount();

  const rows = () => P.pAccounts({ archived: state.archived }).map((a) => ({
    id: a.id, acc: a, name: a.name, kind: a.kind, institution: a.institution || '', mask: a.mask || '',
    balance: P.balanceAsOf(a, todayISO(), byAcc), debt: P.isDebt(a), archived: !!a.archived,
    net: a.includeInNetWorth !== false,
  }));
  const drawKpis = () => {
    const b = P.breakdown(todayISO(), byAcc);
    kpis.innerHTML = [
      kpi({ label: 'Cash', value: money(b.cash) }),
      kpi({ label: 'Investments & retirement', value: money(b.invest) }),
      kpi({ label: 'Property & vehicles', value: money(b.property) }),
      kpi({ label: 'Owed on debts', value: money(b.debts), tone: b.debts ? 'danger' : null }),
    ].join('');
  };
  const table = mountTable(container, {
    columns: [
      { key: 'name', label: 'Account', render: (r) => html`<span class="cell-main">${r.name}</span><span class="cell-sub">${[r.institution, r.mask ? '•••• ' + r.mask : ''].filter(Boolean).join(' · ') || '—'}</span>` },
      { key: 'kind', label: 'Type', hideSm: true, render: (r) => html`${P.KIND_LABEL[r.kind] || r.kind}${r.archived ? html` <span class="badge badge-muted">archived</span>` : ''}` },
      { key: 'balance', label: 'Balance', align: 'right', render: (r) => (r.debt ? html`<span class="num">${money(-r.balance)}</span><span class="cell-sub">owed</span>` : money(r.balance)), sort: (r) => (r.debt ? -r.balance : r.balance) },
      { key: 'net', label: 'In net worth', align: 'center', hideSm: true, sort: false, render: (r) => (r.net ? html`<span class="badge badge-ok">yes</span>` : html`<span class="badge badge-muted">no</span>`) },
    ],
    rows: rows(), search: (r) => `${r.name} ${r.institution} ${P.KIND_LABEL[r.kind] || ''}`,
    rowHref: (r) => `#/personal/accounts/${r.id}`, pageSize: 50,
    empty: html`<div class="empty"><div class="empty-icon">${raw(icon('wallet', 26))}</div><h3>No accounts yet</h3><p>Add a checking account, a card or a loan to start tracking.</p><a class="btn btn-primary" href="#/personal/accounts/new">New account</a></div>`,
    defaultSort: { key: 'name', dir: 'asc' },
  });
  const draw = () => { table.update(rows()); drawKpis(); };
  drawKpis();
  const unbind = [on(el, 'change', '[data-arch]', (e, t) => { state.archived = t.checked; table.update(rows()); })];
  ctx.onChange(draw);
  return () => { unbind.forEach((u) => u()); table.destroy(); };
}

// ---------------------------------------------------------------- form
function formView(el, ctx, id) {
  const rec = id ? store.find('pAccounts', id) : null;
  if (id && !rec) { el.innerHTML = String(html`${P.personalTabs('accounts')}<div class="empty"><h3>Account not found</h3><a class="btn btn-secondary" href="#/personal/accounts">Back to accounts</a></div>`); return; }
  const v = rec || {};
  el.innerHTML = String(html`
    ${P.personalTabs('accounts')}
    ${pageHeader({ title: rec ? 'Edit account' : 'New account', back: rec ? `#/personal/accounts/${rec.id}` : '#/personal/accounts', subtitle: 'Opening balances are the starting point; transactions move the balance from there.' })}
    <form class="card" id="acct-form" novalidate>
      <div class="form-section"><h3>Details</h3>
        <div class="form-grid">
          ${field({ name: 'name', label: 'Account name', value: v.name || '', required: true, placeholder: 'Everyday checking' })}
          ${field({ name: 'kind', type: 'select', label: 'Type', options: P.KIND_OPTIONS, value: v.kind || 'checking', required: true })}
          ${field({ name: 'institution', label: 'Institution', value: v.institution || '', placeholder: 'Local credit union' })}
          ${field({ name: 'mask', label: 'Last 4 digits', value: v.mask || '', attrs: 'maxlength="4" inputmode="numeric"', placeholder: '1234' })}
        </div>
      </div>
      <div class="form-section"><h3>Opening position</h3>
        <div class="form-grid">
          ${field({ name: 'openingBalance', type: 'money', label: 'Opening balance', value: v.openingBalance ?? null, hint: 'For debts, the amount owed on this date.' })}
          ${field({ name: 'openingDate', type: 'date', label: 'As of', value: v.openingDate || todayISO() })}
        </div>
      </div>
      <div class="form-section" data-debt-section><h3>Debt terms</h3>
        <div class="form-grid form-grid-3">
          ${field({ name: 'apr', type: 'number', label: 'APR (%)', value: v.apr ?? null, step: '0.01', min: 0, max: 60, hint: 'Used for payoff estimates.' })}
          ${field({ name: 'minPayment', type: 'money', label: 'Minimum payment', value: v.minPayment ?? null })}
          ${field({ name: 'dueDay', type: 'number', label: 'Due day of month', value: v.dueDay ?? null, min: 1, max: 31 })}
          ${field({ name: 'creditLimit', type: 'money', label: 'Credit limit', value: v.creditLimit ?? null, hint: 'Cards only.' })}
          ${field({ name: 'color', type: 'color', label: 'Color', value: v.color || '#1d6b4f' })}
        </div>
      </div>
      <div class="form-section">
        ${field({ name: 'includeInNetWorth', type: 'checkbox', label: 'Include in net worth', value: v.includeInNetWorth !== false, hint: 'Turn off to hide this account from totals.' })}
      </div>
      <div class="form-actions" style="padding:14px 20px;margin:0">
        ${rec ? html`<button type="button" class="btn btn-danger btn-ghost" data-acct-del>${raw(icon('trash', 15))} Delete</button><span class="spacer"></span>` : html`<span class="spacer"></span>`}
        <a class="btn btn-secondary" href="${rec ? `#/personal/accounts/${rec.id}` : '#/personal/accounts'}">Cancel</a>
        <button type="submit" class="btn btn-primary">${rec ? 'Save changes' : 'Create account'}</button>
      </div>
    </form>`);
  const form = el.querySelector('#acct-form');
  const onSubmit = (e) => {
    e.preventDefault();
    const f = readForm(form);
    if (!String(f.name || '').trim()) return toast('Give the account a name', { kind: 'danger' });
    const kind = f.kind || 'checking';
    const patch = {
      name: String(f.name).trim(), kind, institution: String(f.institution || '').trim(),
      mask: String(f.mask || '').replace(/\D/g, '').slice(-4),
      openingBalance: Math.abs(Number(f.openingBalance) || 0), openingDate: f.openingDate || todayISO(),
      apr: P.isDebt({ kind }) ? (Number(f.apr) || 0) : null,
      minPayment: P.isDebt({ kind }) ? (Number(f.minPayment) || 0) : null,
      dueDay: P.isDebt({ kind }) && f.dueDay ? Math.min(31, Math.max(1, Number(f.dueDay))) : null,
      creditLimit: kind === 'credit' ? (Number(f.creditLimit) || 0) : null,
      color: f.color || '#1d6b4f',
      includeInNetWorth: !!f.includeInNetWorth,
      archived: rec ? !!rec.archived : false,
    };
    if (rec) {
      store.update('pAccounts', rec.id, patch, { summary: `Edited account ${patch.name}` });
      toast('Account saved');
      location.hash = `#/personal/accounts/${rec.id}`;
    } else {
      const r = store.insert('pAccounts', patch, { summary: `Account ${patch.name}` });
      toast('Account created');
      location.hash = `#/personal/accounts/${r.id}`;
    }
  };
  form.addEventListener('submit', onSubmit);
  const unbind = [on(el, 'click', '[data-acct-del]', () => deleteAccount(rec))];
  // debt-only fields are shown when the type is a debt
  const kindSel = form.querySelector('[name=kind]');
  const syncDebt = () => { const d = P.isDebt({ kind: kindSel.value }); form.querySelector('[data-debt-section]').hidden = !d; };
  kindSel.addEventListener('change', syncDebt); syncDebt();
  return () => { unbind.forEach((u) => u()); form.removeEventListener('submit', onSubmit); };
}

async function deleteAccount(rec) {
  if (!rec) return;
  const n = store.where('pTransactions', (t) => t.pAccountId === rec.id).length;
  const ok = await confirmDialog({
    title: `Delete ${rec.name}?`, danger: true, confirmLabel: 'Delete account',
    text: `This removes the account, its ${n} transaction${n === 1 ? '' : 's'} and valuations. It cannot be undone. Archive instead to keep the history.`,
  });
  if (!ok) return;
  store.transact(() => {
    const txs = store.where('pTransactions', (t) => t.pAccountId === rec.id);
    for (const t of txs) {
      store.remove('pTransactions', t.id, { silent: true });
      if (t.transferPairId) {
        const other = store.find('pTransactions', t.transferPairId);
        if (other && other.pAccountId !== rec.id) store.update('pTransactions', other.id, { transferPairId: null }, { silent: true });
      }
    }
    store.where('pValuations', (v) => v.pAccountId === rec.id).forEach((v) => store.remove('pValuations', v.id, { silent: true }));
    store.where('goals', (g) => g.pAccountId === rec.id).forEach((g) => store.update('goals', g.id, { pAccountId: null }, { silent: true }));
    store.remove('pAccounts', rec.id, { summary: `Deleted account ${rec.name}` });
  });
  toast('Account deleted', { kind: 'info' });
  location.hash = '#/personal/accounts';
}

// ---------------------------------------------------------------- register
const catNameOf = (t) => { const c = t.categoryId ? store.find('pCategories', t.categoryId) : null; return c ? c.name : (t.splits?.length ? 'Split' : 'Uncategorized'); };

function registerView(el, ctx, id) {
  const acc = store.find('pAccounts', id);
  if (!acc) { el.innerHTML = String(html`${P.personalTabs('accounts')}<div class="empty"><h3>Account not found</h3><a class="btn btn-secondary" href="#/personal/accounts">Back to accounts</a></div>`); return; }
  const debt = P.isDebt(acc);
  const valued = P.isValued(acc);

  const build = () => {
    const today = todayISO();
    const txs = store.where('pTransactions', (t) => t.pAccountId === acc.id && t.date <= today);
    const vals = valued ? store.where('pValuations', (v) => v.pAccountId === acc.id) : [];
    const items = [
      ...txs.map((t) => ({ kind: 'tx', date: t.date, order: 1, rec: t, amount: Number(t.amount) || 0, createdAt: t.createdAt || 0 })),
      ...vals.map((v) => ({ kind: 'val', date: v.date, order: 0, rec: v, value: Number(v.value) || 0, createdAt: v.createdAt || 0 })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.createdAt - b.createdAt);
    let running = Number(acc.openingBalance) || 0;
    const out = [];
    for (const it of items) {
      if (it.kind === 'val') running = it.value;
      else running = debt ? running - it.amount : running + it.amount;
      out.push({ ...it, running });
    }
    return { out, current: P.balanceAsOf(acc, today) };
  };
  const { current } = build();
  const monthStart = todayISO().slice(0, 8) + '01';
  const monthIn = store.where('pTransactions', (t) => t.pAccountId === acc.id && t.date >= monthStart && Number(t.amount) > 0 && !t.transferPairId).reduce((s, t) => s + Number(t.amount), 0);
  const monthOut = store.where('pTransactions', (t) => t.pAccountId === acc.id && t.date >= monthStart && Number(t.amount) < 0 && !t.transferPairId).reduce((s, t) => s + Number(t.amount), 0);

  el.innerHTML = String(html`
    ${P.personalTabs('accounts')}
    ${pageHeader({
      back: '#/personal/accounts',
      eyebrow: `${P.KIND_LABEL[acc.kind] || 'Account'}${acc.archived ? ' · archived' : ''}`,
      title: acc.name,
      subtitle: [acc.institution, acc.mask ? '•••• ' + acc.mask : ''].filter(Boolean).join(' · ') || 'Register and balance history',
      actions: html`
        ${button(debt ? 'Add charge or payment' : 'Add transaction', { kind: 'primary', href: `#/personal/transactions/new?accountId=${encodeURIComponent(acc.id)}`, iconName: 'plus' })}
        ${valued ? button('Record value', { act: 'record-value', iconName: 'trending-up' }) : ''}
        ${button('Edit', { href: `#/personal/accounts/${acc.id}/edit`, iconName: 'edit' })}
        ${button(acc.archived ? 'Unarchive' : 'Archive', { act: 'archive', iconName: 'layers' })}
      `,
    })}
    <div class="grid grid-3 mb" id="reg-kpis"></div>
    ${debt && acc.apr ? html`<div class="callout mb">${raw(icon('info', 16))}<div>${acc.apr}% APR${acc.minPayment ? ` · minimum ${money(acc.minPayment)}` : ''}. See the <a href="#/personal/debts">debt payoff planner</a> for how this balance clears over time.</div></div>` : ''}
    <div id="reg-table"></div>
  `);

  const draw = () => {
    const b = build();
    const cur = P.balanceAsOf(acc);
    el.querySelector('#reg-kpis').innerHTML = [
      kpi({ label: debt ? 'Owed now' : 'Balance now', value: money(cur), tone: debt && cur > 0 ? 'warn' : null, sub: valued ? 'From latest valuation plus later transactions' : (acc.openingDate ? `Opening balance from ${fmtDate(acc.openingDate)}` : '') }),
      kpi({ label: 'In this month', value: money(monthIn), sub: 'Deposits, refunds, payments' }),
      kpi({ label: 'Out this month', value: money(monthOut), sub: 'Charges and withdrawals' }),
    ].join('');
    tbl.update(b.out.slice().reverse());
  };
  const container = el.querySelector('#reg-table');
  const tbl = mountTable(container, {
    columns: [
      { key: 'date', label: 'Date', width: '120px', render: (r) => fmtDate(r.date, 'short') , sort: (r) => r.date },
      { key: 'desc', label: 'Description', sort: false, render: (r) => (r.kind === 'val' ? html`<span class="cell-main">${raw(icon('trending-up', 13))} Valued at ${money(r.value)}</span>` : html`<span class="cell-main">${r.rec.payee || '—'}</span>${r.rec.memo ? html`<span class="cell-sub">${r.rec.memo}</span>` : ''}`), csv: false },
      { key: 'cat', label: 'Category', hideSm: true, sort: false, render: (r) => (r.kind === 'val' ? '' : r.rec.transferPairId ? html`<span class="muted small">Transfer</span>` : html`${catNameOf(r.rec)}`) , csv: false },
      { key: 'amount', label: 'Amount', align: 'right', sort: false, render: (r) => (r.kind === 'val' ? html`<span class="muted">—</span>` : money(r.amount)) },
      { key: 'running', label: 'Balance', align: 'right', sort: false, render: (r) => money(r.running) },
      { key: 'x', label: '', align: 'right', sort: false, csv: false, render: (r) => (r.kind === 'tx' ? html`<a class="icon-btn" href="#/personal/transactions/${r.rec.id}/edit" aria-label="Edit transaction">${raw(icon('edit', 15))}</a>` : html`<button type="button" class="icon-btn" data-val-del="${r.rec.id}" aria-label="Delete valuation">${raw(icon('trash', 15))}</button>`) },
    ],
    rows: build().out.slice().reverse(), pageSize: 40, exportName: `register-${acc.name}`,
    empty: html`<div class="empty-mini">No activity yet. Add a transaction to start the register.</div>`,
    search: (r) => `${r.rec?.payee || ''} ${r.rec?.memo || ''}`,
  });

  const unbind = [
    on(el, 'click', '[data-act="archive"]', () => {
      store.update('pAccounts', acc.id, { archived: !acc.archived }, { summary: `${acc.archived ? 'Unarchived' : 'Archived'} ${acc.name}` });
      toast(acc.archived ? 'Account restored' : 'Account archived', { kind: 'info' });
      location.hash = acc.archived ? `#/personal/accounts/${acc.id}` : '#/personal/accounts';
    }),
    on(el, 'click', '[data-act="record-value"]', () => openValuation(acc)),
    on(el, 'click', '[data-val-del]', (e, t) => {
      const v = store.find('pValuations', t.dataset.valDel);
      if (!v) return;
      store.remove('pValuations', v.id, { summary: `Removed valuation ${fmtDate(v.date)}` });
      toast('Valuation removed', { kind: 'info' });
    }),
  ];
  ctx.onChange(draw);
  return () => { unbind.forEach((u) => u()); tbl.destroy(); };
}

function openValuation(acc) {
  const current = P.balanceAsOf(acc);
  openModal({
    title: `Record value · ${acc.name}`, size: 'sm',
    body: `<form id="val-form" class="stack" novalidate>
      ${String(field({ name: 'date', type: 'date', label: 'As of', value: todayISO(), required: true }))}
      ${String(field({ name: 'value', type: 'money', label: 'Current value', value: current, required: true, hint: 'Transactions after this date are added on top of this value.' }))}
    </form>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Save value', kind: 'primary',
        onClick: (root) => {
          const f = readForm(root.querySelector('#val-form'));
          const val = Number(f.value) || 0;
          if (!f.date) { toast('Choose a date', { kind: 'danger' }); return false; }
          store.insert('pValuations', { pAccountId: acc.id, date: f.date, value: val }, { summary: `Valued ${acc.name} at ${(val / 100).toFixed(2)}` });
          toast('Valuation recorded');
        },
      },
    ],
  });
}
