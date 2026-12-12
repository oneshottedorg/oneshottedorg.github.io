// Chart of accounts: grouped list with balances, editor, archive/delete rules, account register.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, money, badge, pageHeader, kpi, emptyState, button, field, options, readForm, mountTable, openModal, confirmDialog, toast, rangeControl, bindRange, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, sum } from '../../core/util.js';
import { SUBTYPES, SUBTYPE_LABEL, SCHEDULE_C, TYPE_LABEL } from '../../data/coa.js';
import { ensureStyle, docRoute, COL_LABEL } from '../banking/banking.js';

const CSS = `.ca-group{margin-bottom:18px}
.ca-group h2{font:600 15px var(--font-ui);display:flex;justify-content:space-between;align-items:baseline;padding:0 4px 8px}
.ca-group h2 small{font:500 13px var(--font-mono);color:var(--muted)}
.ca-num{font-family:var(--font-mono);color:var(--muted);font-size:12.5px}
.ca-sys{font-size:10.5px;color:var(--brass);border:1px solid var(--brass);border-radius:10px;padding:0 6px;margin-left:6px;text-transform:uppercase;letter-spacing:.05em}`;
const TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];
const TYPE_PLURAL = { asset: 'Assets', liability: 'Liabilities', equity: 'Equity', income: 'Income', expense: 'Expenses' };
const OPENING_OK = (a) => a.type === 'asset' || a.type === 'liability';

function isUsed(id) {
  if (ledger.postings().some((l) => l.accountId === id && l.col !== 'accounts')) return true;
  for (const col of store.COLLECTIONS) {
    if (['accounts', 'auditLog', 'notifications', 'bankTransactions'].includes(col)) continue;
    if (JSON.stringify(store.all(col)).includes(`"${id}"`)) return true;
  }
  return false;
}

export default {
  title: (r) => (r?.params?.[0] && r.params[0] !== 'new' ? 'Account register' : 'Chart of accounts'),
  async render(el, ctx) {
    ensureStyle('accounts', CSS);
    const [p0] = ctx.params;
    if (p0 && p0 !== 'new' && store.find('accounts', p0)) return detail(el, ctx, p0);
    return list(el, ctx, p0 === 'new');
  },
};

function openEditor(a, ctx, onDone) {
  const isNew = !a; const r = a || { type: 'expense', subtype: 'expense', openingBalance: 0, openingDate: todayISO() };
  const locked = !!r.systemKey;
  const subOpts = (type) => (SUBTYPES[type] || []).map((s) => [s, SUBTYPE_LABEL[s] || s]);
  const taxOpts = [['', '— none —'], ...Object.entries(SCHEDULE_C).map(([k, v]) => [k, `Line ${k} · ${v}`])];
  openModal({
    title: isNew ? 'New account' : `Edit ${r.name}`, size: 'md',
    body: html`<div class="form-grid">
      ${field({ label: 'Type', name: 'type', type: 'select', options: TYPES.map((t) => [t, TYPE_LABEL[t]]), value: r.type, attrs: locked ? 'disabled' : '' })}
      <div class="field"><label>Detail type</label><select name="subtype" ${locked ? 'disabled' : ''}>${raw(options(subOpts(r.type), r.subtype))}</select></div>
      ${field({ label: 'Number', name: 'number', value: r.number || '', hint: 'e.g. 6150', required: true })}
      ${field({ label: 'Name', name: 'name', value: r.name || '', required: true })}
      <div class="field span-all" id="ca-tax"><label>Schedule C tax line</label><select name="taxLine">${raw(options(taxOpts, r.taxLine || ''))}</select><small class="hint">Maps this account onto your tax return.</small></div>
      ${field({ label: 'Description', name: 'description', value: r.description || '', cls: 'span-all' })}
      <div class="span-all form-grid" id="ca-open">${field({ label: 'Opening balance', name: 'openingBalance', type: 'money', value: r.openingBalance || 0 })}${field({ label: 'As of', name: 'openingDate', type: 'date', value: r.openingDate || todayISO() })}</div>
    </div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: isNew ? 'Create account' : 'Save', kind: 'primary', onClick: (root) => {
      const f = readForm(root); const type = locked ? r.type : f.type; const subtype = locked ? r.subtype : f.subtype;
      f.number = String(f.number || '').trim(); f.name = String(f.name || '').trim();
      if (!f.number || !f.name) { toast('Number and name are required.', { kind: 'warn' }); return false; }
      if (store.all('accounts').some((x) => x.id !== r.id && x.number === f.number)) { toast(`Account number ${f.number} is already in use.`, { kind: 'warn' }); return false; }
      const rec = { number: f.number, name: f.name, type, subtype, taxLine: f.taxLine || null, description: f.description };
      if (OPENING_OK({ type })) { rec.openingBalance = f.openingBalance || 0; rec.openingDate = f.openingDate || todayISO(); }
      if (isNew) { const id = `acc_${f.number}`; const created = store.insert('accounts', { ...rec, id: store.find('accounts', id) ? undefined : id, systemKey: null, archived: false, openingBalance: rec.openingBalance || 0 }, { summary: `Account ${f.number} ${f.name}` }); toast('Account created.'); onDone?.(created); }
      else { store.update('accounts', r.id, rec, { summary: `Account ${f.number} ${f.name}` }); toast('Account saved.'); onDone?.(r); }
      return undefined;
    } }],
    onMount: (root) => {
      const sync = () => {
        const t = root.querySelector('[name=type]').value;
        const subSel = root.querySelector('[name=subtype]');
        if (!locked && ![...subSel.options].some((o) => o.value === subSel.value && SUBTYPES[t]?.includes(o.value))) subSel.innerHTML = options(subOpts(t), subOpts(t)[0]?.[0]);
        root.querySelector('#ca-tax').style.display = t === 'income' || t === 'expense' ? '' : 'none';
        root.querySelector('#ca-open').style.display = OPENING_OK({ type: t }) ? '' : 'none';
      };
      root.querySelector('[name=type]').addEventListener('change', () => { const t = root.querySelector('[name=type]').value; root.querySelector('[name=subtype]').innerHTML = options(subOpts(t), subOpts(t)[0]?.[0]); sync(); });
      sync();
    },
  });
}

async function archiveAccount(a) {
  if (a.systemKey) { toast('System accounts can’t be archived.', { kind: 'warn' }); return; }
  const bal = ledger.balance(a.id);
  if (bal !== 0 && !(await confirmDialog({ title: `${a.name} has a balance of ${fmtMoney(bal)}`, text: 'Archiving hides it from pickers but keeps its history and balance in reports. Archive anyway?', confirmLabel: 'Archive' }))) return;
  store.update('accounts', a.id, { archived: true }, { summary: `Archived ${a.name}` }); toast('Account archived.', { kind: 'info', action: { label: 'Undo', onClick: () => store.update('accounts', a.id, { archived: false }) } });
}
async function deleteAccount(a, ctx) {
  if (a.systemKey) { toast('System accounts can’t be deleted.', { kind: 'warn' }); return false; }
  if (isUsed(a.id)) { toast('This account has activity or is referenced elsewhere. Archive it instead.', { kind: 'warn', ms: 4200 }); return false; }
  if (!(await confirmDialog({ title: `Delete ${a.name}?`, text: 'This account has never been used, so nothing else changes.', confirmLabel: 'Delete', danger: true }))) return false;
  const copy = JSON.parse(JSON.stringify(a)); store.remove('accounts', a.id);
  toast('Account deleted.', { kind: 'info', action: { label: 'Undo', onClick: () => store.insert('accounts', copy) } }); void ctx; return true;
}

function list(el, ctx, openNew) {
  const offs = []; let showArchived = false; let q = ''; let typeF = '';
  const draw = () => {
    const bal = ledger.balances();
    const accts = store.all('accounts').filter((a) => (showArchived || !a.archived) && (!typeF || a.type === typeF) && (!q || `${a.number} ${a.name} ${SUBTYPE_LABEL[a.subtype] || ''}`.toLowerCase().includes(q)))
      .sort((x, y) => (x.number || '').localeCompare(y.number || ''));
    const tot = (t) => sum(store.all('accounts').filter((a) => a.type === t && !a.archived), (a) => bal.get(a.id) || 0);
    const focus = document.activeElement?.matches?.('[data-q]');
    el.innerHTML = String(html`${pageHeader({ title: 'Chart of accounts', eyebrow: 'Accounting', subtitle: `${store.all('accounts').filter((a) => !a.archived).length} active accounts across your books.`, actions: button('New account', { kind: 'primary', iconName: 'plus', act: 'new' }) })}
      <div class="filters"><label class="search-input">${raw(icon('search', 15))}<input type="search" data-q placeholder="Search accounts…" value="${q}" aria-label="Search accounts"></label>
        <select data-type aria-label="Type"><option value="">All types</option>${raw(options(TYPES.map((t) => [t, TYPE_PLURAL[t]]), typeF))}</select>
        <label class="check"><input type="checkbox" data-arch ${showArchived ? raw('checked') : ''}><span>Show archived</span></label></div>
      ${accts.length ? TYPES.map((t) => {
        const rows = accts.filter((a) => a.type === t); if (!rows.length) return '';
        return html`<section class="ca-group"><h2>${TYPE_PLURAL[t]} <small>${raw(fmtMoney(tot(t)))}</small></h2><div class="table-wrap"><div class="table-scroll"><table class="table"><thead><tr><th style="width:70px">No.</th><th>Name</th><th class="hide-sm">Detail type</th><th class="hide-sm">Tax line</th><th class="a-right">Balance</th><th style="width:90px"></th></tr></thead><tbody>
          ${rows.map((a) => html`<tr class="clickable ${a.archived ? 'muted' : ''}" data-href="#/accounts/${a.id}"><td class="ca-num">${a.number}</td><td><span class="cell-main">${a.name}</span>${a.systemKey ? html`<span class="ca-sys">system</span>` : ''}${a.archived ? html` ${badge('void', 'archived')}` : ''}${a.description ? html`<span class="cell-sub">${a.description}</span>` : ''}</td><td class="hide-sm">${SUBTYPE_LABEL[a.subtype] || a.subtype}</td><td class="hide-sm">${a.taxLine ? `Line ${a.taxLine}` : ''}</td><td class="a-right">${money(bal.get(a.id) || 0)}</td><td class="a-right"><button class="btn btn-ghost btn-sm" data-edit="${a.id}" aria-label="Edit ${a.name}">${raw(icon('edit', 14))}</button></td></tr>`)}
        </tbody></table></div></div></section>`;
      }) : emptyState({ title: 'No accounts match', text: 'Try a different search or show archived accounts.' })}`);
    if (focus) { const i = el.querySelector('[data-q]'); i.focus(); i.setSelectionRange(q.length, q.length); }
  };
  offs.push(on(el, 'input', '[data-q]', (e, t) => { q = t.value.toLowerCase(); draw(); }));
  offs.push(on(el, 'change', '[data-type]', (e, t) => { typeF = t.value; draw(); }));
  offs.push(on(el, 'change', '[data-arch]', (e, t) => { showArchived = t.checked; draw(); }));
  offs.push(on(el, 'click', '[data-edit]', (e, b) => { e.stopPropagation(); openEditor(store.find('accounts', b.dataset.edit), ctx); }));
  offs.push(on(el, 'click', 'tr[data-href]', (e, tr) => { if (e.target.closest('button,a,input')) return; ctx.navigate(tr.dataset.href); }));
  offs.push(on(el, 'click', '[data-act="new"]', () => openEditor(null, ctx, (a) => ctx.navigate(`#/accounts/${a.id}`))));
  ctx.onChange(draw); draw();
  if (openNew) openEditor(null, ctx, (a) => ctx.navigate(`#/accounts/${a.id}`));
  return () => offs.forEach((o) => o());
}

function detail(el, ctx, id) {
  const offs = []; let range = { from: '1900-01-01', to: '2999-12-31' }; let basis = store.profile().basis === 'cash' ? 'cash' : 'accrual'; let tbl; let preset = 'all';
  const draw = () => {
    const a = store.find('accounts', id); if (!a) { ctx.navigate('#/accounts'); return; }
    ctx.setTitle(a.name);
    const reg = ledger.register(id, { from: range.from === '1900-01-01' ? undefined : range.from, to: range.to === '2999-12-31' ? undefined : range.to, basis });
    const debitN = ledger.isDebitNormal(a);
    const rows = reg.rows.map((r, i) => ({ ...r, id: `${i}`, i }));
    el.innerHTML = String(html`${pageHeader({ title: a.name, back: '#/accounts', eyebrow: `${a.number} · ${TYPE_LABEL[a.type]} · ${SUBTYPE_LABEL[a.subtype] || ''}`, subtitle: a.description || (a.taxLine ? `Schedule C line ${a.taxLine}: ${SCHEDULE_C[a.taxLine]}` : ''),
      actions: html`${button('Edit', { act: 'edit', iconName: 'edit' })}${a.archived ? button('Restore', { act: 'restore' }) : button('Archive', { act: 'archive' })}${button('Delete', { act: 'delete', iconName: 'trash' })}` })}
      <div class="grid grid-3 mb">${kpi({ label: 'Balance today', value: raw(fmtMoney(ledger.balance(id, { asOf: todayISO(), basis }))), sub: debitN ? 'Debit-normal account' : 'Credit-normal account' })}${kpi({ label: 'Balance forward', value: raw(fmtMoney(reg.opening)), sub: range.from === '1900-01-01' ? 'Before first entry' : `Before ${fmtDate(range.from)}` })}${kpi({ label: 'Entries in range', value: String(rows.length), sub: ledger.isBankAccount(a) ? html`<a href="#/banking/${a.id}">Open in Banking</a>` : '' })}</div>
      <div class="filters">${rangeControl({ preset, from: range.from, to: range.to })}<select data-basis aria-label="Basis"><option value="accrual" ${basis === 'accrual' ? raw('selected') : ''}>Accrual basis</option><option value="cash" ${basis === 'cash' ? raw('selected') : ''}>Cash basis</option></select></div>
      <div id="ca-reg"></div>`);
    bindRange(el, (r) => { range = r; preset = r.preset; draw(); });
    tbl = mountTable(el.querySelector('#ca-reg'), {
      rows, pageSize: 40, exportName: `account-${a.number}`, search: (r) => `${r.label} ${r.memo || ''}`, rowHref: (r) => docRoute(r.col, r.docId),
      empty: html`<div class="empty-mini">No activity in this period.</div>`,
      toolbar: reg.opening ? html`<span class="muted small">Balance forward ${raw(fmtMoney(reg.opening))}</span>` : '',
      columns: [
        { key: 'date', label: 'Date', sort: (r) => r.date + String(r.i).padStart(6, '0'), render: (r) => fmtDate(r.date, 'short'), csv: (r) => r.date },
        { key: 'src', label: 'Source', hideSm: true, render: (r) => COL_LABEL[r.col] || r.col, csv: (r) => COL_LABEL[r.col] || r.col },
        { key: 'label', label: 'Description', render: (r) => html`<span class="cell-main">${r.label}</span><span class="cell-sub">${r.memo || ''}</span>`, csv: (r) => `${r.label} ${r.memo || ''}` },
        { key: 'debit', label: 'Debit', align: 'right', sort: (r) => r.debit, render: (r) => (r.debit ? money(r.debit) : ''), csv: (r) => (r.debit ? r.debit / 100 : '') },
        { key: 'credit', label: 'Credit', align: 'right', sort: (r) => r.credit, render: (r) => (r.credit ? money(r.credit) : ''), csv: (r) => (r.credit ? r.credit / 100 : '') },
        { key: 'running', label: 'Balance', align: 'right', sort: (r) => r.i, render: (r) => money(r.running), csv: (r) => r.running / 100 },
      ],
      defaultSort: { key: 'date', dir: 'asc' },
    });
  };
  offs.push(on(el, 'change', '[data-basis]', (e, t) => { basis = t.value; draw(); }));
  offs.push(on(el, 'click', '[data-act]', async (e, b) => {
    const a = store.find('accounts', id);
    if (b.dataset.act === 'edit') openEditor(a, ctx);
    else if (b.dataset.act === 'archive') await archiveAccount(a);
    else if (b.dataset.act === 'restore') store.update('accounts', id, { archived: false });
    else if (b.dataset.act === 'delete') { if (await deleteAccount(a, ctx)) ctx.navigate('#/accounts'); }
  }));
  ctx.onChange(draw); draw();
  return () => { offs.forEach((o) => o()); tbl?.destroy?.(); };
}
