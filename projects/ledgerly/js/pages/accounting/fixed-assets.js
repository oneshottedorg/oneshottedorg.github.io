// Fixed assets: register, straight-line / Section 179 depreciation schedules, disposal with gain/loss.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, money, badge, pageHeader, kpi, emptyState, button, field, options, readForm, mountTable, openModal, confirmDialog, toast, assertUnlocked, accountOptions, vendorOptions, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, sum } from '../../core/util.js';
import { ensureStyle } from '../banking/banking.js';

const CSS = `.fa-meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
.fa-proj td{color:var(--muted);font-style:italic}
.fa-bar{height:6px;background:var(--surface-3);border-radius:6px;overflow:hidden;min-width:70px}.fa-bar i{display:block;height:100%;background:var(--brass)}
@media (max-width:720px){.fa-meta{grid-template-columns:1fr 1fr}}`;
const FUTURE = '2999-12-31';
const accum = (fa, asOf = todayISO()) => ledger.accumulatedDepreciation(fa, asOf);

export default {
  title: 'Fixed assets',
  async render(el, ctx) {
    ensureStyle('fixed-assets', CSS);
    const [p0] = ctx.params;
    if (p0 && p0 !== 'new' && store.find('fixedAssets', p0)) return detail(el, ctx, p0);
    return list(el, ctx, p0 === 'new');
  },
};

function openEditor(fa, ctx, done) {
  const isNew = !fa; const r = fa || { purchaseDate: todayISO(), inServiceDate: todayISO(), lifeMonths: 60, method: 'sl', salvage: 0 };
  const assetAccts = accountOptions({ types: ['asset'], subtypes: ['fixed'] });
  openModal({
    title: isNew ? 'Add fixed asset' : `Edit ${r.name}`, size: 'md',
    body: html`<div class="form-grid">
      ${field({ label: 'Asset name', name: 'name', value: r.name || '', required: true, cls: 'span-all', placeholder: 'e.g. Camera body & lenses' })}
      ${field({ label: 'Asset account', name: 'assetAccountId', type: 'select', options: assetAccts, value: r.assetAccountId || assetAccts[0]?.value })}
      ${field({ label: 'Vendor', name: 'vendorId', type: 'select', options: vendorOptions(), value: r.vendorId || '', placeholder: '— none —' })}
      ${field({ label: 'Purchase date', name: 'purchaseDate', type: 'date', value: r.purchaseDate })}
      ${field({ label: 'In-service date', name: 'inServiceDate', type: 'date', value: r.inServiceDate, hint: 'Depreciation starts this month' })}
      ${field({ label: 'Cost', name: 'cost', type: 'money', value: r.cost || '' })}
      ${field({ label: 'Salvage value', name: 'salvage', type: 'money', value: r.salvage || 0 })}
      ${field({ label: 'Method', name: 'method', type: 'select', options: [['sl', 'Straight-line'], ['s179', 'Section 179 (expense in full)']], value: r.method })}
      ${field({ label: 'Useful life (months)', name: 'lifeMonths', type: 'number', value: r.lifeMonths || 60, min: 1 })}
      ${field({ label: 'Serial / tag', name: 'serial', value: r.serial || '', cls: 'span-all' })}
      ${isNew ? html`<div class="field span-all"><label>How was it paid for?</label><select name="record"><option value="expense">Record the purchase now (expense paid from an account)</option><option value="contrib">Owner contributed it (personal equipment)</option><option value="none">Already recorded elsewhere</option></select></div>
        <div class="field span-all" id="fa-pay"><label>Paid from</label><select name="paymentAccountId">${raw(options(accountOptions({ subtypes: ['bank', 'cash', 'credit_card'] }), 'acc_1000'))}</select></div>` : ''}
    </div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: isNew ? 'Add asset' : 'Save', kind: 'primary', onClick: (root) => {
      const f = readForm(root);
      if (!f.name.trim() || !(f.cost > 0)) { toast('Name and cost are required.', { kind: 'warn' }); return false; }
      if (f.salvage >= f.cost) { toast('Salvage must be less than cost.', { kind: 'warn' }); return false; }
      if (isNew && f.record !== 'none' && !assertUnlocked(f.purchaseDate)) return false;
      const rec = { name: f.name.trim(), assetAccountId: f.assetAccountId, vendorId: f.vendorId || null, purchaseDate: f.purchaseDate, inServiceDate: f.inServiceDate || f.purchaseDate, cost: f.cost, salvage: f.salvage || 0, lifeMonths: Number(f.lifeMonths) || 60, method: f.method, serial: f.serial };
      if (!isNew) { store.update('fixedAssets', fa.id, rec, { summary: `Fixed asset ${rec.name}` }); toast('Asset saved.'); done?.(fa); return undefined; }
      let created;
      store.transact(() => {
        created = store.insert('fixedAssets', rec, { summary: `Fixed asset ${rec.name}` });
        if (f.record === 'expense') { const e = store.insert('expenses', { date: f.purchaseDate, vendorId: f.vendorId || null, payee: f.vendorId ? '' : rec.name, paymentAccountId: f.paymentAccountId, method: 'ach', ref: '', memo: `Purchase of ${rec.name}`, lines: [{ accountId: rec.assetAccountId, amount: rec.cost, description: rec.name }] }, { summary: `Purchase of ${rec.name}` }); store.update('fixedAssets', created.id, { purchaseDoc: { col: 'expenses', id: e.id } }, { silent: true }); }
        else if (f.record === 'contrib') { const je = store.insert('journalEntries', { number: store.nextNumber('journal'), date: f.purchaseDate, memo: `Owner contributed ${rec.name}`, adjusting: false, lines: [{ accountId: rec.assetAccountId, debit: rec.cost, credit: 0 }, { accountId: ledger.sys('contrib').id, debit: 0, credit: rec.cost }] }, { summary: `Contribution of ${rec.name}` }); store.update('fixedAssets', created.id, { purchaseDoc: { col: 'journalEntries', id: je.id } }, { silent: true }); }
      });
      toast('Asset added.'); done?.(created); return undefined;
    } }],
    onMount: (root) => { const s = root.querySelector('[name=record]'); const pay = root.querySelector('#fa-pay'); if (s) s.addEventListener('change', () => { pay.style.display = s.value === 'expense' ? '' : 'none'; }); },
  });
}

function openDispose(fa) {
  const cost = fa.cost; openModal({
    title: `Dispose of ${fa.name}`, size: 'sm',
    body: html`<div class="form-grid">${field({ label: 'Disposal date', name: 'date', type: 'date', value: todayISO(), cls: 'span-all' })}${field({ label: 'Sale proceeds', name: 'proceeds', type: 'money', value: 0, hint: '$0 if scrapped or donated' })}${field({ label: 'Proceeds deposited to', name: 'accountId', type: 'select', options: accountOptions({ subtypes: ['bank', 'cash'] }), value: 'acc_1000' })}</div><div class="callout mt" id="fa-gl"></div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Record disposal', kind: 'primary', onClick: (root) => {
      const f = readForm(root); if (!f.date || !assertUnlocked(f.date)) return false;
      const a = accum({ ...fa, disposed: { date: f.date } }, FUTURE); const loss = cost - a - (f.proceeds || 0);
      const lines = [];
      if (a) lines.push({ accountId: ledger.sys('accumDep').id, debit: a, credit: 0, memo: 'Remove accumulated depreciation' });
      if (f.proceeds) lines.push({ accountId: f.accountId, debit: f.proceeds, credit: 0, memo: 'Sale proceeds' });
      if (loss > 0) lines.push({ accountId: 'acc_7900', debit: loss, credit: 0, memo: 'Loss on disposal' });
      lines.push({ accountId: fa.assetAccountId, debit: 0, credit: cost, memo: `Remove ${fa.name}` });
      if (loss < 0) lines.push({ accountId: 'acc_7200', debit: 0, credit: -loss, memo: 'Gain on disposal' });
      store.transact(() => {
        const je = store.insert('journalEntries', { number: store.nextNumber('journal'), date: f.date, memo: `Disposal of ${fa.name}`, adjusting: true, lines }, { summary: `Disposal of ${fa.name}` });
        store.update('fixedAssets', fa.id, { disposed: { date: f.date, proceeds: f.proceeds || 0, accountId: f.accountId, jeId: je.id } }, { summary: `Disposed ${fa.name}` });
      });
      toast(loss > 0 ? `Disposed. Loss of ${fmtMoney(loss)} recorded.` : loss < 0 ? `Disposed. Gain of ${fmtMoney(-loss)} recorded.` : 'Disposed with no gain or loss.'); return undefined;
    } }],
    onMount: (root) => {
      const run = () => { const f = readForm(root); const a = accum({ ...fa, disposed: { date: f.date || todayISO() } }, FUTURE); const book = cost - a; const diff = (f.proceeds || 0) - book; root.querySelector('#fa-gl').innerHTML = `Book value at disposal: <b>${fmtMoney(book)}</b> (cost ${fmtMoney(cost)} less ${fmtMoney(a)} depreciation).<br>${diff === 0 ? 'No gain or loss.' : diff > 0 ? `Gain of <b>${fmtMoney(diff)}</b> to Other Income.` : `Loss of <b>${fmtMoney(-diff)}</b> to Other Expense.`}`; };
      root.addEventListener('input', run); root.addEventListener('change', run); run();
    },
  });
}
async function undoDispose(fa) {
  if (!(await confirmDialog({ title: 'Reverse this disposal?', text: 'The disposal entry is deleted and the asset becomes active again.', confirmLabel: 'Reverse disposal' }))) return;
  store.transact(() => { if (fa.disposed?.jeId) store.remove('journalEntries', fa.disposed.jeId, { summary: 'Removed disposal entry' }); store.update('fixedAssets', fa.id, { disposed: null }); });
  toast('Disposal reversed.', { kind: 'info' });
}
const status = (fa) => (fa.disposed ? 'disposed' : accum(fa) >= fa.cost - (fa.salvage || 0) ? 'fully depreciated' : 'in service');

function list(el, ctx, openNew) {
  const offs = []; let tbl;
  const draw = () => {
    const fas = store.all('fixedAssets'); const t = todayISO(); const y = t.slice(0, 4);
    const live = fas.filter((f) => !f.disposed);
    const cost = sum(live, (f) => f.cost); const acc = sum(live, (f) => accum(f));
    const yr = sum(fas, (f) => sum(ledger.depreciationSchedule(f, t).filter((m) => m.month.startsWith(y)), (m) => m.amount));
    el.innerHTML = String(html`${pageHeader({ title: 'Fixed assets', eyebrow: 'Accounting', subtitle: 'Equipment and other long-lived purchases, depreciated monthly.', actions: button('Add asset', { kind: 'primary', iconName: 'plus', act: 'new' }) })}
      <div class="grid grid-4 mb">${kpi({ label: 'Total cost', value: raw(fmtMoney(cost)), sub: `${live.length} active assets` })}${kpi({ label: 'Accumulated depreciation', value: raw(fmtMoney(acc)) })}${kpi({ label: 'Net book value', value: raw(fmtMoney(cost - acc)) })}${kpi({ label: `Depreciation in ${y}`, value: raw(fmtMoney(yr)) })}</div>
      <div id="fa-t"></div>`);
    tbl = mountTable(el.querySelector('#fa-t'), {
      rows: fas, pageSize: 25, exportName: 'fixed-assets', rowHref: (f) => `#/fixed-assets/${f.id}`, defaultSort: { key: 'inServiceDate', dir: 'desc' },
      search: (f) => `${f.name} ${ledger.accountName(f.assetAccountId)} ${f.serial || ''}`,
      empty: html`<div class="empty-mini">No fixed assets yet. Add equipment, computers, furniture or vehicles to depreciate them.</div>`,
      columns: [
        { key: 'name', label: 'Asset', render: (f) => html`<span class="cell-main">${f.name}</span><span class="cell-sub">${ledger.accountName(f.assetAccountId)}${f.serial ? ' · ' + f.serial : ''}</span>`, csv: (f) => f.name },
        { key: 'inServiceDate', label: 'In service', hideSm: true, render: (f) => fmtDate(f.inServiceDate || f.purchaseDate), csv: (f) => f.inServiceDate },
        { key: 'cost', label: 'Cost', align: 'right', render: (f) => money(f.cost), csv: (f) => f.cost / 100 },
        { key: 'acc', label: 'Accum. dep.', align: 'right', hideSm: true, sort: (f) => accum(f), render: (f) => money(accum(f)), csv: (f) => accum(f) / 100 },
        { key: 'book', label: 'Book value', align: 'right', sort: (f) => (f.disposed ? 0 : f.cost - accum(f)), render: (f) => money(f.disposed ? 0 : f.cost - accum(f)), csv: (f) => (f.cost - accum(f)) / 100 },
        { key: 'method', label: 'Method', hideSm: true, sort: (f) => f.method, render: (f) => (f.method === 's179' ? 'Section 179' : `SL · ${Math.round(f.lifeMonths / 12 * 10) / 10} yr`), csv: (f) => f.method },
        { key: 'status', label: 'Status', sort: status, render: (f) => badge(f.disposed ? 'closed' : status(f) === 'in service' ? 'active' : 'complete', status(f)), csv: status },
      ],
    });
  };
  offs.push(on(el, 'click', '[data-act="new"]', () => openEditor(null, ctx, (a) => ctx.navigate(`#/fixed-assets/${a.id}`))));
  ctx.onChange(draw); draw();
  if (openNew) openEditor(null, ctx, (a) => ctx.navigate(`#/fixed-assets/${a.id}`));
  return () => { offs.forEach((o) => o()); tbl?.destroy?.(); };
}

function detail(el, ctx, id) {
  const offs = [];
  const draw = () => {
    const fa = store.find('fixedAssets', id); if (!fa) { ctx.navigate('#/fixed-assets'); return; }
    ctx.setTitle(fa.name);
    const t = todayISO(); const sched = ledger.depreciationSchedule(fa, FUTURE); let cum = 0;
    const acc = accum(fa); const base = fa.cost - (fa.salvage || 0); const pct = base ? Math.min(100, Math.round((acc / base) * 100)) : 0;
    el.innerHTML = String(html`${pageHeader({ title: fa.name, back: '#/fixed-assets', eyebrow: `${ledger.accountName(fa.assetAccountId)} · ${status(fa)}`, subtitle: fa.disposed ? `Disposed ${fmtDate(fa.disposed.date)} for ${fmtMoney(fa.disposed.proceeds || 0)}` : `${fa.method === 's179' ? 'Section 179 expensing' : `Straight-line over ${fa.lifeMonths} months`}`,
      actions: html`${button('Edit', { act: 'edit', iconName: 'edit' })}${fa.disposed ? button('Reverse disposal', { act: 'undispose' }) : button('Dispose', { act: 'dispose' })}${button('Delete', { act: 'delete', iconName: 'trash' })}` })}
      <div class="fa-meta">${kpi({ label: 'Cost', value: raw(fmtMoney(fa.cost)), sub: `Salvage ${fmtMoney(fa.salvage || 0)}` })}${kpi({ label: 'Accumulated', value: raw(fmtMoney(acc)), sub: html`<div class="fa-bar"><i style="width:${pct}%"></i></div>` })}${kpi({ label: 'Book value', value: raw(fmtMoney(fa.disposed ? 0 : fa.cost - acc)) })}${kpi({ label: 'In service', value: fmtDate(fa.inServiceDate || fa.purchaseDate, 'short'), sub: `Purchased ${fmtDate(fa.purchaseDate)}` })}</div>
      <div class="card"><div class="card-head"><h3>Depreciation schedule</h3><span class="muted small">Future months are projected</span></div><div class="table-scroll"><table class="table"><thead><tr><th>Month</th><th class="a-right">Depreciation</th><th class="a-right hide-sm">Accumulated</th><th class="a-right">Book value</th><th></th></tr></thead><tbody>
        ${sched.length ? sched.map((m) => { cum += m.amount; const proj = m.date > t; return html`<tr class="${proj ? 'fa-proj' : ''}"><td>${fmtDate(m.date, 'short').replace(/\d+,?\s?/, '')} ${m.month.slice(0, 4)}</td><td class="a-right">${money(m.amount)}</td><td class="a-right hide-sm">${money(cum)}</td><td class="a-right">${money(fa.cost - cum)}</td><td>${proj ? 'projected' : ''}</td></tr>`; }) : html`<tr><td colspan="5"><div class="empty-mini">No depreciation scheduled.</div></td></tr>`}
      </tbody></table></div></div>`);
  };
  offs.push(on(el, 'click', '[data-act]', async (e, b) => {
    const fa = store.find('fixedAssets', id); const a = b.dataset.act;
    if (a === 'edit') openEditor(fa, ctx);
    else if (a === 'dispose') openDispose(fa);
    else if (a === 'undispose') { if (!assertUnlocked(fa.disposed.date)) return; await undoDispose(fa); }
    else if (a === 'delete') {
      if (fa.disposed) { toast('Reverse the disposal before deleting.', { kind: 'warn' }); return; }
      if (!(await confirmDialog({ title: `Delete ${fa.name}?`, text: 'Depreciation stops posting. The original purchase entry (if any) is not deleted.', confirmLabel: 'Delete', danger: true }))) return;
      const copy = JSON.parse(JSON.stringify(fa)); store.remove('fixedAssets', id); toast('Asset deleted.', { kind: 'info', action: { label: 'Undo', onClick: () => store.insert('fixedAssets', copy) } }); ctx.navigate('#/fixed-assets');
    }
  }));
  ctx.onChange(draw); draw();
  void emptyState; void icon;
  return () => offs.forEach((o) => o());
}
