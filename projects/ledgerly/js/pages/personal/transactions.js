// Personal transactions: filterable list, inline categories, bulk recategorize, add/edit (split,
// transfer), and CSV import with column mapping and a preview.
import * as store from '../../core/store.js';
import { html, raw, on, money, mountTable, field, options, pageHeader, button, icon, toast, badge } from '../../core/ui.js';
import { todayISO, fmtDate, fmtMoney, monthLabel, toCents, uid, parseCSV, addDays } from '../../core/util.js';
import * as P from './pledger.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const accName = (id) => { const a = store.find('pAccounts', id); return a ? a.name : '—'; };
const catName = (id) => { const c = id ? store.find('pCategories', id) : null; return c ? c.name : ''; };

export function render(el, ctx, rest) {
  if (rest[0] === 'import') return importView(el, ctx);
  if (rest[0] === 'new') return formView(el, ctx, null);
  if (rest[0] && rest[1] === 'edit') return formView(el, ctx, rest[0]);
  return listView(el, ctx);
}

// ---------------------------------------------------------------- list
function listView(el, ctx) {
  const q = ctx.query || {};
  const state = { acc: q.account || '', cat: q.category || '', month: q.month || '', uncat: q.uncategorized === '1', q: '' };
  const months = [...new Set(store.all('pTransactions').map((t) => t.date.slice(0, 7)))].sort().reverse();
  const accounts = P.pAccounts({ archived: true });

  el.innerHTML = '';
  el.insertAdjacentHTML('beforeend', String(html`
    ${P.personalTabs('transactions')}
    ${pageHeader({
      title: 'Transactions',
      subtitle: 'Personal money in and out. Business books are never touched from here.',
      actions: html`${button('Import CSV', { href: '#/personal/transactions/import', iconName: 'upload' })}${button('Add transaction', { kind: 'primary', href: '#/personal/transactions/new', iconName: 'plus' })}`,
    })}
    <div class="filters pw-filters">
      <select data-f="acc" aria-label="Account">${raw(options([{ value: '', label: 'All accounts' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))], state.acc))}</select>
      <select data-f="cat" aria-label="Category">${raw(options([{ value: '', label: 'All categories' }, ...P.categoryOptions()], state.cat))}</select>
      <select data-f="month" aria-label="Month">${raw(options([{ value: '', label: 'All months' }, ...months.map((m) => ({ value: m, label: monthLabel(m, true) }))], state.month))}</select>
      <label class="pw-chip"><input type="checkbox" data-f="uncat" ${state.uncat ? 'checked' : ''}> Uncategorized only</label>
    </div>
    <div class="pw-bulk" hidden data-bulk>
      <span data-bulk-count></span>
      <select data-bulk-cat aria-label="Category for selected">${raw(options([{ value: '', label: 'Choose category…' }, { value: '__none', label: 'Remove category' }, ...P.categoryOptions()], ''))}</select>
      <button type="button" class="btn btn-primary btn-sm" data-bulk-apply>Recategorize</button>
      <button type="button" class="btn btn-ghost btn-sm" data-bulk-clear>Clear selection</button>
    </div>
    <datalist id="pw-payees">${raw(payeeList().map((p) => `<option value="${esc(p)}"></option>`).join(''))}</datalist>
    <div id="pw-tx-table"></div>
  `));

  const root = el;
  const container = el.querySelector('#pw-tx-table');
  const bulk = el.querySelector('[data-bulk]');
  let table;
  const columns = [
    { key: 'date', label: 'Date', width: '110px', render: (r) => html`<span class="nowrap">${fmtDate(r.date, 'short')}</span><span class="cell-sub">${r.date.slice(0, 4)}</span>` , csv: false },
    { key: 'payee', label: 'Payee', render: (r) => html`<span class="cell-main">${r.payee || '—'}</span>${r.memo ? html`<span class="cell-sub">${r.memo}</span>` : ''}${r.splits?.length ? html`<span class="cell-sub">Split across ${r.splits.length} categories</span>` : ''}` },
    { key: 'category', label: 'Category', sort: (r) => (r.transferPairId ? 'zz Transfer' : r.splits?.length ? 'zz Split' : catName(r.categoryId) || 'zzz'), render: (r) => categoryCell(r) },
    { key: 'account', label: 'Account', hideSm: true, sort: (r) => accName(r.pAccountId), render: (r) => html`${accName(r.pAccountId)}` },
    { key: 'amount', label: 'Amount', align: 'right', sort: (r) => Number(r.amount) || 0, render: (r) => money(r.amount) },
    { key: 'actions', label: '', align: 'right', sort: false, csv: false, render: (r) => html`<button type="button" class="icon-btn" data-del="${r.id}" aria-label="Delete transaction" title="Delete">${raw(icon('trash', 16))}</button>` },
  ];

  const current = () => store.all('pTransactions').filter((t) => {
    if (state.acc && t.pAccountId !== state.acc) return false;
    if (state.cat && !P.txnParts(t).some((p) => p.categoryId === state.cat)) return false;
    if (state.month && t.date.slice(0, 7) !== state.month) return false;
    if (state.uncat && (t.transferPairId || !P.txnParts(t).some((p) => !p.categoryId))) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

  table = mountTable(container, {
    columns, rows: current(), search: (r) => `${r.payee || ''} ${r.memo || ''} ${catName(r.categoryId)} ${accName(r.pAccountId)} ${(r.tags || []).join(' ')}`,
    rowHref: (r) => `#/personal/transactions/${r.id}/edit`, selectable: true, pageSize: 30, exportName: 'personal-transactions',
    defaultSort: { key: 'date', dir: 'desc' },
    empty: html`<div class="empty"><div class="empty-icon">${raw(icon('wallet', 26))}</div><h3>No transactions match</h3><p>Add one by hand, or import a bank CSV.</p><a class="btn btn-primary" href="#/personal/transactions/new">Add transaction</a></div>`,
    footer: (list) => {
      const net = list.reduce((s, t) => s + (t.transferPairId ? 0 : Number(t.amount) || 0), 0);
      return html`<td colspan="4" class="a-right">Net of ${list.length} shown (transfers excluded)</td><td class="a-right">${money(net)}</td><td></td>`;
    },
    onSelect: (ids) => {
      bulk.hidden = ids.length === 0;
      bulk.querySelector('[data-bulk-count]').textContent = `${ids.length} selected`;
    },
  });

  const apply = () => table.update(current());
  const refilter = () => {
    el.querySelectorAll('[data-f]').forEach((c) => {
      const k = c.dataset.f;
      if (k === 'uncat') state.uncat = c.checked; else state[k] = c.value;
    });
    apply();
  };
  el.querySelectorAll('[data-f]').forEach((c) => c.addEventListener('change', refilter));
  const unbind = [
    on(root, 'change', 'select[data-cat]', (e, t) => {
      const val = t.value || null;
      store.update('pTransactions', t.dataset.cat, { categoryId: val }, { summary: `Categorized ${store.find('pTransactions', t.dataset.cat)?.payee || 'transaction'}` });
      toast(val ? 'Category saved' : 'Category cleared', { ms: 1500 });
    }),
    on(root, 'click', '[data-del]', (e, t) => removeTxn(t.dataset.del)),
    on(root, 'click', '[data-bulk-apply]', () => {
      const cat = el.querySelector('[data-bulk-cat]').value;
      const ids = table.selected();
      if (!cat || !ids.length) return toast('Choose a category first', { kind: 'warn' });
      store.transact(() => ids.forEach((id) => {
        const t = store.find('pTransactions', id);
        if (!t) return;
        store.update('pTransactions', id, { categoryId: cat === '__none' ? null : cat, splits: undefined }, { summary: `Recategorized ${t.payee || 'transaction'}` });
      }));
      table.clearSelection(); bulk.hidden = true;
      toast(`${ids.length} transaction${ids.length === 1 ? '' : 's'} updated`);
      apply();
    }),
    on(root, 'click', '[data-bulk-clear]', () => { table.clearSelection(); bulk.hidden = true; }),
  ];
  ctx.onChange(() => apply());
  return () => { unbind.forEach((u) => u()); table.destroy(); };
}

function categoryCell(r) {
  if (r.transferPairId) {
    const other = store.find('pTransactions', r.transferPairId);
    return html`<span class="muted small">${raw(icon('arrow-left-right', 13))} Transfer ${other ? (Number(r.amount) < 0 ? 'to ' : 'from ') + accName(other.pAccountId) : ''}</span>`;
  }
  if (r.splits?.length) return html`<span class="badge badge-muted">Split</span>`;
  return html`<select class="pw-inline" data-cat="${r.id}" aria-label="Category">${raw(options([{ value: '', label: 'Uncategorized' }, ...P.categoryOptions()], r.categoryId || ''))}</select>`;
}

function payeeList() {
  const count = new Map();
  for (const t of store.all('pTransactions')) if (t.payee) count.set(t.payee, (count.get(t.payee) || 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map((x) => x[0]);
}

/** Delete a transaction (and its transfer partner) with an undo toast. */
function removeTxn(id) {
  const t = store.find('pTransactions', id);
  if (!t) return;
  const copies = [t];
  const pair = t.transferPairId ? store.find('pTransactions', t.transferPairId) : null;
  if (pair) copies.push(pair);
  const snap = copies.map((c) => JSON.parse(JSON.stringify(c)));
  store.transact(() => copies.forEach((c) => store.remove('pTransactions', c.id, { summary: `Deleted ${c.payee || 'transaction'}` })));
  toast(pair ? 'Transfer deleted' : 'Transaction deleted', {
    kind: 'info',
    action: { label: 'Undo', onClick: () => store.transact(() => snap.forEach((c) => store.insert('pTransactions', c, { summary: `Restored ${c.payee || 'transaction'}` }))) },
  });
}

// ---------------------------------------------------------------- add / edit form
function formView(el, ctx, id) {
  const rec = id ? store.find('pTransactions', id) : null;
  if (id && !rec) {
    el.innerHTML = String(html`${P.personalTabs('transactions')}<div class="empty"><h3>Transaction not found</h3><a class="btn btn-secondary" href="#/personal/transactions">Back to transactions</a></div>`);
    return;
  }
  const q = ctx.query || {};
  const pair = rec?.transferPairId ? store.find('pTransactions', rec.transferPairId) : null;
  const isTransfer = !!pair;
  const kind = isTransfer ? 'transfer' : rec ? (Number(rec.amount) < 0 ? 'out' : 'in') : 'out';
  const transferFromSide = isTransfer ? Number(rec.amount) < 0 : true;
  const fromRec = isTransfer ? (transferFromSide ? rec : pair) : null;
  const toRec = isTransfer ? (transferFromSide ? pair : rec) : null;
  const amount = rec ? Math.abs(Number(rec.amount) || 0) : 0;
  const accounts = P.pAccounts({ archived: true }).map((a) => ({ value: a.id, label: a.name, group: P.KIND_LABEL[a.kind] || 'Accounts' }));
  let splits = rec?.splits?.length ? rec.splits.map((s) => ({ categoryId: s.categoryId || '', amount: Math.abs(Number(s.amount) || 0) })) : null;

  el.innerHTML = '';
  el.insertAdjacentHTML('beforeend', String(html`
    ${P.personalTabs('transactions')}
    ${pageHeader({ title: rec ? (isTransfer ? 'Edit transfer' : 'Edit transaction') : 'New transaction', back: '#/personal/transactions', subtitle: rec ? (rec.payee || '') : 'Spending, income, or a transfer between your own accounts.' })}
    <form class="card pw-form-card" id="tx-form" novalidate>
      <div class="form-section">
        <div class="row-between" style="margin-bottom:12px">
          <div class="pw-type" role="radiogroup" aria-label="Transaction type">
            ${[['out', 'Spending'], ['in', 'Income'], ['transfer', 'Transfer']].map(([v, l]) => html`<label><input type="radio" name="kind" value="${v}" ${kind === v ? 'checked' : ''} ${isTransfer && rec ? 'disabled' : ''}><span>${l}</span></label>`)}
          </div>
          ${isTransfer ? html`<span class="hint">Transfers can't change type. Edit the amount, date, or accounts.</span>` : ''}
        </div>
        <div class="form-grid">
          ${field({ name: 'date', type: 'date', label: 'Date', value: rec?.date || q.date || todayISO(), required: true })}
          ${field({ name: 'amount', type: 'money', label: 'Amount', value: amount || null, required: true, placeholder: '0.00' })}
          ${field({ name: 'pAccountId', type: 'select', label: kind === 'transfer' ? 'From account' : 'Account', options: accounts, value: fromRec?.pAccountId || rec?.pAccountId || q.accountId || '', required: true })}
          <div class="field" data-show="transfer" ${kind === 'transfer' ? '' : 'hidden'}>
            <label for="f_to">To account <i class="req">*</i></label>
            <select id="f_to" name="toAccountId">${raw(options(accounts, toRec?.pAccountId || ''))}</select>
          </div>
          ${field({ name: 'payee', label: kind === 'transfer' ? 'Description' : 'Payee', value: rec?.payee || '', attrs: 'list="pw-payees" autocomplete="off"', placeholder: kind === 'in' ? 'Employer, client, refund' : 'Store, service, person' })}
          <div class="field" data-show="cat" ${kind === 'transfer' ? 'hidden' : ''}>
            <label for="f_cat">Category</label>
            <select id="f_cat" name="categoryId">${raw(options([{ value: '', label: 'Uncategorized' }, ...P.categoryOptions()], rec?.categoryId || ''))}</select>
          </div>
          ${field({ name: 'memo', label: 'Memo', value: rec?.memo || '' })}
          ${field({ name: 'tags', label: 'Tags', value: (rec?.tags || []).join(', '), hint: 'Comma separated, e.g. vacation, reimbursable' })}
        </div>
      </div>
      <div class="form-section" data-show="cat2" ${kind === 'transfer' ? 'hidden' : ''}>
        <div class="row-between" style="margin-bottom:10px">
          <h3 style="margin:0">Split across categories</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-split-toggle>${splits ? 'Remove split' : 'Split transaction'}</button>
        </div>
        <div id="splits" ${splits ? '' : 'hidden'}></div>
      </div>
      <div class="form-actions" style="padding:14px 20px;margin:0">
        ${rec ? html`<button type="button" class="btn btn-danger btn-ghost" data-tx-del>${raw(icon('trash', 15))} Delete</button><span class="spacer"></span>` : html`<span class="spacer"></span>`}
        <a class="btn btn-secondary" href="#/personal/transactions">Cancel</a>
        <button type="submit" class="btn btn-primary">${rec ? 'Save changes' : 'Save transaction'}</button>
      </div>
    </form>
    <datalist id="pw-payees">${raw(payeeList().map((p) => `<option value="${esc(p)}"></option>`).join(''))}</datalist>
  `));

  const form = el.querySelector('#tx-form');
  const box = el.querySelector('#splits');

  const splitRow = (s, i) => `<div class="pw-split" data-split-row="${i}">
      <select data-sc aria-label="Split category">${options([{ value: '', label: 'Uncategorized' }, ...P.categoryOptions()], s.categoryId || '')}</select>
      <div class="money-input"><span>$</span><input data-sa data-money="1" inputmode="decimal" value="${s.amount ? (s.amount / 100).toFixed(2) : ''}" placeholder="0.00" aria-label="Split amount"></div>
      <button type="button" class="icon-btn" data-split-del="${i}" aria-label="Remove split">${icon('x', 16)}</button>
    </div>`;
  const readSplits = () => [...box.querySelectorAll('[data-split-row]')].map((r) => ({ categoryId: r.querySelector('[data-sc]').value || '', amount: toCents(r.querySelector('[data-sa]').value) }));
  const totalAmt = () => toCents(form.querySelector('[name=amount]').value);
  const drawSplits = () => {
    if (!splits) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<div class="pw-split-box">${splits.map(splitRow).join('')}
      <div class="row-between"><button type="button" class="btn btn-secondary btn-sm" data-split-add>${icon('plus', 14)} Add split</button>
      <span class="pw-split-status" data-split-status></span></div></div>`;
    updateStatus();
  };
  const updateStatus = () => {
    const rows = readSplits();
    const s = rows.reduce((a, r) => a + Math.abs(r.amount), 0);
    const target = Math.abs(totalAmt());
    const st = box.querySelector('[data-split-status]');
    if (!st) return;
    const diff = target - s;
    st.className = `pw-split-status ${diff === 0 && target ? 'good' : 'bad'}`;
    st.textContent = diff === 0 ? `Split adds up to ${fmtMoneyLocal(s)}` : `${fmtMoneyLocal(s)} of ${fmtMoneyLocal(target)} allocated · ${fmtMoneyLocal(Math.abs(diff))} ${diff > 0 ? 'left' : 'over'}`;
  };
  const fmtMoneyLocal = (c) => (Number(c) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  drawSplits();

  const unbind = [
    on(form, 'click', '[data-split-toggle]', () => {
      if (splits) splits = null;
      else splits = [{ categoryId: '', amount: totalAmt() }];
      drawSplits();
      form.querySelector('[data-split-toggle]').textContent = splits ? 'Remove split' : 'Split transaction';
    }),
    on(form, 'click', '[data-split-add]', () => { splits = readSplits(); splits.push({ categoryId: '', amount: 0 }); drawSplits(); }),
    on(form, 'click', '[data-split-del]', (e, t) => { splits = readSplits(); splits.splice(Number(t.dataset.splitDel), 1); drawSplits(); }),
    on(form, 'input', '[data-sa]', updateStatus),
    on(form, 'input', '[name=amount]', updateStatus),
    on(form, 'change', 'input[name=kind]', (e, t) => {
      const k = t.value;
      form.querySelector('[data-show="transfer"]').hidden = k !== 'transfer';
      form.querySelector('[data-show="cat"]').hidden = k === 'transfer';
      form.querySelector('[data-show="cat2"]').hidden = k === 'transfer';
    }),
    on(form, 'click', '[data-tx-del]', () => { if (rec) { removeTxn(rec.id); location.hash = '#/personal/transactions'; } }),
  ];
  const onSubmit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form).entries());
    const k = (form.querySelector('input[name=kind]:checked') || { value: 'out' }).value;
    const amt = toCents(f.amount);
    if (!(amt > 0)) return toast('Enter an amount greater than zero', { kind: 'danger' });
    if (!f.date) return toast('Choose a date', { kind: 'danger' });
    if (!f.pAccountId) return toast('Choose an account', { kind: 'danger' });
    const tags = String(f.tags || '').split(',').map((x) => x.trim()).filter(Boolean);
    const payee = String(f.payee || '').trim();
    const memo = String(f.memo || '').trim();

    if (k === 'transfer') {
      if (!f.toAccountId) return toast('Choose the account the money goes to', { kind: 'danger' });
      if (f.toAccountId === f.pAccountId) return toast('Pick two different accounts', { kind: 'danger' });
      const fromAcc = f.pAccountId, toAcc = f.toAccountId;
      const label = payee || `Transfer to ${accName(toAcc)}`;
      store.transact(() => {
        if (pair) {
          const side = Number(rec.amount) < 0;
          store.update('pTransactions', rec.id, { date: f.date, pAccountId: side ? fromAcc : toAcc, amount: side ? -amt : amt, payee: label, memo, tags, categoryId: null, splits: undefined }, { summary: `Edited transfer ${label}` });
          store.update('pTransactions', pair.id, { date: f.date, pAccountId: side ? toAcc : fromAcc, amount: side ? amt : -amt, payee: label, memo, tags, categoryId: null, splits: undefined }, { summary: `Edited transfer ${label}` });
        } else {
          const aId = rec?.id || uid('ptx'); const bId = uid('ptx');
          const base = { date: f.date, payee: label, memo, tags, categoryId: null };
          if (rec) {
            store.update('pTransactions', rec.id, { ...base, pAccountId: fromAcc, amount: -amt, transferPairId: bId, splits: undefined }, { summary: `Converted to transfer ${label}` });
          } else {
            store.insert('pTransactions', { ...base, id: aId, pAccountId: fromAcc, amount: -amt, transferPairId: bId }, { summary: `Transfer ${label}` });
          }
          store.insert('pTransactions', { ...base, id: bId, pAccountId: toAcc, amount: amt, transferPairId: rec?.id || aId }, { summary: `Transfer ${label}` });
        }
      });
      toast('Transfer saved');
      location.hash = '#/personal/transactions';
      return;
    }

    const sign = k === 'in' ? 1 : -1;
    let splitArr = null;
    if (splits) {
      const rows = readSplits();
      const s = rows.reduce((a, r) => a + r.amount, 0);
      if (s !== amt) return toast(`Splits add to ${fmtMoneyLocal(s)} but the amount is ${fmtMoneyLocal(amt)}`, { kind: 'danger', ms: 4000 });
      splitArr = rows.filter((r) => r.amount > 0).map((r) => ({ categoryId: r.categoryId || null, amount: sign * r.amount }));
    }
    const patch = {
      date: f.date, pAccountId: f.pAccountId, amount: sign * amt, payee, memo, tags,
      categoryId: splitArr ? null : (f.categoryId || null), splits: splitArr || undefined,
    };
    store.transact(() => {
      if (rec) {
        store.update('pTransactions', rec.id, { ...patch, splits: splitArr || null }, { summary: `Edited ${payee || 'transaction'}` });
        if (pair) store.update('pTransactions', pair.id, { transferPairId: null }, { silent: true });
      } else store.insert('pTransactions', patch, { summary: `${k === 'in' ? 'Income' : 'Spending'} ${payee || ''}`.trim() });
    });
    toast(rec ? 'Transaction updated' : 'Transaction added');
    location.hash = q.back || '#/personal/transactions';
  };
  form.addEventListener('submit', onSubmit);
  return () => { unbind.forEach((u) => u()); form.removeEventListener('submit', onSubmit); };
}

// ---------------------------------------------------------------- CSV import
function parseDate(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) { let y = Number(m[3]); if (y < 100) y += 2000; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; }
  return null;
}
const SAMPLE_CSV = () => {
  const d = (n) => addDays(todayISO(), -n);
  return ['Date,Description,Amount', `${d(2)},Green Grocer,-84.12`, `${d(4)},Metro Transit,-2.75`, `${d(6)},Payroll ACME Health,2450.00`, `${d(9)},Coffee Lab,-5.40`, `${d(12)},Pharmacy Plus,-23.18`].join('\n');
};

function importView(el, ctx) {
  const accounts = P.pAccounts();
  el.innerHTML = '';
  el.insertAdjacentHTML('beforeend', String(html`
    ${P.personalTabs('transactions')}
    ${pageHeader({ title: 'Import transactions', back: '#/personal/transactions', subtitle: 'Paste or choose a CSV from your bank. Map the columns, check the preview, then import.' })}
    <div class="stack">
      <div class="card card-pad">
        <div class="form-grid">
          <div class="field span-2"><label for="csv-file">CSV file</label><input id="csv-file" type="file" accept=".csv,text/csv"></div>
          <div class="field span-2"><label for="csv-text">Or paste CSV text</label><textarea id="csv-text" rows="5" placeholder="Date,Description,Amount"></textarea></div>
        </div>
        <div class="row" style="margin-top:12px">
          <button type="button" class="btn btn-secondary btn-sm" data-sample>Load sample CSV</button>
          <button type="button" class="btn btn-primary btn-sm" data-parse>Read columns</button>
        </div>
      </div>
      <div class="card card-pad" id="map-card" hidden>
        <h3 class="section-title" style="margin-bottom:12px">Map columns</h3>
        <div class="pw-mapping">
          <div class="field"><label for="m-date">Date column</label><select id="m-date"></select></div>
          <div class="field"><label for="m-payee">Payee / description</label><select id="m-payee"></select></div>
          <div class="field"><label for="m-amount">Amount column</label><select id="m-amount"></select></div>
          <div class="field"><label for="m-memo">Memo (optional)</label><select id="m-memo"></select></div>
          <div class="field"><label for="m-acc">Import into account</label><select id="m-acc">${raw(options(accounts.map((a) => ({ value: a.id, label: a.name, group: P.KIND_LABEL[a.kind] })), ''))}</select></div>
          <div class="field"><label for="m-sign">Sign convention</label>
            <select id="m-sign"><option value="signed">Negative = money out (bank checking)</option><option value="flip">Positive = charge (credit card)</option></select>
          </div>
        </div>
      </div>
      <div class="card" id="prev-card" hidden>
        <div class="card-head"><h3 id="prev-summary">Preview</h3><button type="button" class="btn btn-primary btn-sm" data-do-import>Import</button></div>
        <div class="table-scroll"><table class="table pw-preview"><thead><tr><th>Date</th><th>Payee</th><th class="a-right">Amount</th><th>Status</th></tr></thead><tbody id="prev-body"></tbody></table></div>
      </div>
    </div>
  `));

  let rows = [];
  let header = [];
  let parsed = [];
  const fill = (sel, withNone) => {
    const opts = header.map((h, i) => `<option value="${i}">${esc(h || `Column ${i + 1}`)}</option>`).join('');
    return (withNone ? '<option value="">None</option>' : '') + opts;
  };
  const guess = (re, fallback) => { const i = header.findIndex((h) => re.test(h)); return i >= 0 ? i : fallback; };

  const readText = (text) => {
    rows = parseCSV(text);
    if (!rows.length) { toast('No rows found in that CSV', { kind: 'warn' }); return; }
    header = rows[0];
    el.querySelector('#map-card').hidden = false;
    ['#m-date', '#m-payee', '#m-amount', '#m-memo'].forEach((s, idx) => {
      const sel = el.querySelector(s);
      sel.innerHTML = fill(sel, idx === 3);
      sel.value = String([guess(/date/i, 0), guess(/desc|payee|merchant|name/i, 1), guess(/amount|value/i, 2), -1][idx] ?? '');
      if (sel.value === '-1') sel.value = '';
    });
    preview();
  };

  const preview = () => {
    const iD = Number(el.querySelector('#m-date').value), iP = Number(el.querySelector('#m-payee').value), iA = Number(el.querySelector('#m-amount').value);
    const iM = el.querySelector('#m-memo').value;
    const flip = el.querySelector('#m-sign').value === 'flip';
    const body = rows.slice(1);
    parsed = body.map((r) => {
      const date = parseDate(r[iD]);
      const raw_ = String(r[iA] ?? '');
      const amount = /\d/.test(raw_) ? toCents(raw_) * (flip ? -1 : 1) : null;
      return { date, payee: String(r[iP] ?? '').trim(), amount, memo: iM !== '' ? String(r[Number(iM)] ?? '').trim() : '' };
    });
    const accId = el.querySelector('#m-acc').value;
    const existing = new Set(store.where('pTransactions', (t) => t.pAccountId === accId).map((t) => `${t.date}|${t.payee}|${t.amount}`));
    let ok = 0, dupes = 0, bad = 0;
    const tbody = el.querySelector('#prev-body');
    tbody.innerHTML = parsed.slice(0, 12).map((p) => {
      let status = 'Ready', cls = '';
      if (!p.date || p.amount == null || !p.payee) { status = 'Skipped: missing date, payee or amount'; cls = 'bad'; }
      else if (existing.has(`${p.date}|${p.payee}|${p.amount}`)) { status = 'Already imported'; cls = 'muted'; }
      return `<tr class="${cls}"><td>${p.date ? fmtDate(p.date, 'short') : '—'}</td><td>${esc(p.payee || '—')}</td><td class="a-right num">${p.amount == null ? '—' : esc(fmtMoney(p.amount))}</td><td>${esc(status)}</td></tr>`;
    }).join('') || '<tr><td colspan="4" class="empty-mini">No data rows</td></tr>';
    parsed.forEach((p) => {
      if (!p.date || p.amount == null || !p.payee) bad++;
      else if (existing.has(`${p.date}|${p.payee}|${p.amount}`)) dupes++;
      else ok++;
    });
    el.querySelector('#prev-card').hidden = false;
    el.querySelector('#prev-summary').textContent = `Preview · ${ok} ready, ${dupes} already imported, ${bad} skipped`;
    el.querySelector('[data-do-import]').disabled = ok === 0 || !accId;
  };

  const unbind = [
    on(el, 'click', '[data-parse]', () => { const t = el.querySelector('#csv-text').value; if (!t.trim()) return toast('Choose a file or paste CSV text first', { kind: 'warn' }); readText(t); }),
    on(el, 'click', '[data-sample]', () => { el.querySelector('#csv-text').value = SAMPLE_CSV(); readText(SAMPLE_CSV()); }),
    on(el, 'click', '[data-do-import]', () => {
      const accId = el.querySelector('#m-acc').value;
      const existing = new Set(store.where('pTransactions', (t) => t.pAccountId === accId).map((t) => `${t.date}|${t.payee}|${t.amount}`));
      const add = parsed.filter((p) => p.date && p.amount != null && p.payee && !existing.has(`${p.date}|${p.payee}|${p.amount}`));
      const seen = new Set();
      const uniq = add.filter((p) => { const k = `${p.date}|${p.payee}|${p.amount}`; if (seen.has(k)) return false; seen.add(k); return true; });
      store.transact(() => uniq.forEach((p) => store.insert('pTransactions', { date: p.date, pAccountId: accId, amount: p.amount, payee: p.payee, memo: p.memo, categoryId: null, tags: ['imported'] }, { summary: `Imported ${p.payee}` })));
      toast(`Imported ${uniq.length} transaction${uniq.length === 1 ? '' : 's'}`);
      location.hash = '#/personal/transactions';
    }),
  ];
  const fileInput = el.querySelector('#csv-file');
  const onFile = async () => {
    const f = fileInput.files?.[0]; if (!f) return;
    const text = await f.text();
    el.querySelector('#csv-text').value = text;
    readText(text);
  };
  fileInput.addEventListener('change', onFile);
  ['#m-date', '#m-payee', '#m-amount', '#m-memo', '#m-acc', '#m-sign'].forEach((s) => el.querySelector(s).addEventListener('change', () => { if (rows.length) preview(); }));
  return () => { unbind.forEach((u) => u()); fileInput.removeEventListener('change', onFile); };
}
