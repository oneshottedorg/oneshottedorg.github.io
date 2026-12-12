// Expenses: list with filters + category strip, receipt inbox ("Snap receipt"), split-line editor, detail view.
// Also exports the split-line editor, receipt widget and journal view reused by bills.js / purchase-orders.js.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, render, on, money, badge, pageHeader, kpi, emptyState, button, field, readForm, accountOptions, paymentAccountOptions, customerOptions, itemOptions, projectOptions, METHODS, rangeControl, bindRange, readRange, mountTable, openModal, confirmDialog, toast, deleteWithUndo, assertUnlocked, menu, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, toCents, centsToInput, readImageFile, presetRange } from '../../core/util.js';
import { ensureStyles, openVendorModal, COLORS } from './vendors.js';

// ------------------------------------------------------------------ shared: category picker
export function categoryOptions() {
  const bad = new Set(store.all('accounts').filter((a) => a.type === 'asset' && (ledger.isBankAccount(a) || ['ar', 'undeposited', 'inventory'].includes(a.systemKey))).map((a) => a.id));
  return accountOptions({ types: ['expense', 'asset'], exclude: [...bad] });
}

// ------------------------------------------------------------------ shared: split-line editor
/** kind: 'expense' | 'bill' | 'credit' */
export function lineRow(l = {}, kind = 'expense') {
  const more = kind !== 'credit';
  const open = more && (l.itemId || l.billable || l.qty);
  const projOpts = projectOptions(l.customerId);
  return html`<div class="pl-line ${open ? 'open' : ''}" data-line ${l.invoiceId ? raw(`data-invoice="${esc(l.invoiceId)}"`) : ''}>
    <div class="pl-main">
      <div class="pl-acct">${field({ name: 'accountId', type: 'select', placeholder: 'Category…', value: l.accountId, options: categoryOptions(), attrs: 'aria-label="Category"' })}</div>
      <div class="pl-desc">${field({ name: 'description', value: l.description, placeholder: 'Description', attrs: 'aria-label="Description"' })}</div>
      <div>${field({ name: 'amount', type: 'money', value: l.amount, attrs: 'aria-label="Amount"' })}</div>
      <button type="button" class="icon-btn" data-act="rm-line" aria-label="Remove line" title="Remove line">${raw(icon('x', 16))}</button>
    </div>
    ${more ? html`<button type="button" class="pl-tog" data-act="tog-line">${open ? 'Hide' : 'More'} options · ${kind === 'bill' ? 'inventory, billable' : 'inventory, billable, markup'}</button>
    <div class="pl-more">
      ${field({ label: 'Inventory / product', name: 'itemId', type: 'select', placeholder: '— none —', value: l.itemId, options: itemOptions((i) => i.type !== 'service') })}
      ${field({ label: 'Qty', name: 'qty', type: 'number', step: 'any', min: 0, value: l.qty })}
      ${field({ label: 'Billable to customer', name: 'billable', type: 'checkbox', value: l.billable })}
      ${field({ label: 'Customer', name: 'customerId', type: 'select', placeholder: '— choose —', value: l.customerId, options: customerOptions() })}
      ${field({ label: 'Project', name: 'projectId', type: 'select', placeholder: '— none —', value: l.projectId, options: projOpts })}
      ${kind === 'expense' ? field({ label: 'Markup %', name: 'markup', type: 'number', step: 'any', min: 0, value: l.markup }) : ''}
    </div>` : ''}
  </div>`;
}
export function linesEditor(lines, kind = 'expense') {
  const rows = lines && lines.length ? lines : [{}];
  return html`<div data-lines-wrap data-kind="${kind}"><div data-lines>${rows.map((l) => lineRow(l, kind))}</div>
    <div class="pl-foot"><button type="button" class="btn btn-secondary btn-sm" data-act="add-line">${raw(icon('plus', 14))}<span>Add line</span></button>
    <div>Total <span class="pl-total" data-lines-total>$0.00</span></div></div></div>`;
}
export function bindLines(root, { onTotal, onChange } = {}) {
  const wrap = root.querySelector('[data-lines-wrap]');
  const kind = wrap.dataset.kind;
  const box = wrap.querySelector('[data-lines]');
  const total = () => {
    let t = 0;
    box.querySelectorAll('[name=amount]').forEach((i) => { const v = Math.round((parseFloat(String(i.value).replace(/[$,\s]/g, '')) || 0) * 100); t += v; });
    wrap.querySelector('[data-lines-total]').textContent = fmtMoney(t);
    onTotal?.(t);
    return t;
  };
  total();
  const refreshProjects = (line) => {
    const cust = line.querySelector('[name=customerId]')?.value; const sel = line.querySelector('[name=projectId]'); if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = `<option value="">— none —</option>${projectOptions(cust).map(([v, n]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}`;
  };
  const unbind = [
    on(wrap, 'click', '[data-act="add-line"]', () => { box.insertAdjacentHTML('beforeend', String(lineRow({}, kind))); box.lastElementChild.querySelector('select')?.focus(); onChange?.(); }),
    on(wrap, 'click', '[data-act="rm-line"]', (e, b) => { const lines = box.querySelectorAll('[data-line]'); const l = b.closest('[data-line]'); if (lines.length <= 1) { l.querySelectorAll('input,select').forEach((i) => { if (i.type === 'checkbox') i.checked = false; else i.value = ''; }); } else l.remove(); total(); onChange?.(); }),
    on(wrap, 'click', '[data-act="tog-line"]', (e, b) => { const l = b.closest('[data-line]'); l.classList.toggle('open'); b.textContent = `${l.classList.contains('open') ? 'Hide' : 'More'} options · ${kind === 'bill' ? 'inventory, billable' : 'inventory, billable, markup'}`; }),
    on(wrap, 'input', '[name=amount]', (e, i) => { i.dataset.auto = ''; total(); onChange?.(); }),
    on(wrap, 'input', '[name=qty]', (e, q) => autoAmount(q.closest('[data-line]'), total)),
    on(wrap, 'change', '[name=itemId]', (e, s) => {
      const line = s.closest('[data-line]'); const it = store.find('items', s.value);
      if (it) {
        const d = line.querySelector('[name=description]'); if (!d.value) d.value = it.name;
        const q = line.querySelector('[name=qty]'); if (!q.value) q.value = 1;
        if (it.type !== 'inventory' && it.expenseAccountId) { const a = line.querySelector('[name=accountId]'); if (!a.value) a.value = it.expenseAccountId; }
        autoAmount(line, total, true);
      }
      onChange?.();
    }),
    on(wrap, 'change', '[name=billable]', (e, c) => { if (c.checked) { const cu = c.closest('[data-line]').querySelector('[name=customerId]'); if (!cu.value) cu.focus(); } }),
    on(wrap, 'change', '[name=customerId]', (e, s) => refreshProjects(s.closest('[data-line]'))),
  ];
  return () => unbind.forEach((u) => u());
}
function autoAmount(line, total, force) {
  const it = store.find('items', line.querySelector('[name=itemId]')?.value);
  const amt = line.querySelector('[name=amount]');
  if (!it || !it.cost) return;
  if (force ? !amt.value || amt.dataset.auto === '1' : amt.dataset.auto === '1' || !amt.value) {
    const q = parseFloat(line.querySelector('[name=qty]').value) || 0;
    amt.value = ((Math.round(q * it.cost)) / 100).toFixed(2); amt.dataset.auto = '1';
    total();
  }
}
/** Read editor lines -> [{accountId, description, amount, ...}]; returns { lines, error } */
export function readLines(root, kind = 'expense') {
  const lines = [];
  for (const el of root.querySelectorAll('[data-line]')) {
    const d = readForm(el);
    const amount = d.amount || 0;
    if (!amount && !d.description && !d.accountId && !d.itemId) continue;
    const it = store.find('items', d.itemId);
    if (!amount) return { error: 'Every line needs an amount.' };
    if (!d.accountId && !(it && it.type === 'inventory')) return { error: 'Pick a category for every line.' };
    const l = { accountId: d.accountId || '', description: (d.description || '').trim(), amount };
    if (d.itemId) { l.itemId = d.itemId; l.qty = Number(d.qty) || 1; }
    if (kind !== 'credit' && d.billable) {
      if (!d.customerId) return { error: 'Choose a customer for billable lines.' };
      l.billable = true; l.customerId = d.customerId; if (d.projectId) l.projectId = d.projectId;
      if (kind === 'expense' && Number(d.markup) > 0) l.markup = Number(d.markup);
    } else if (kind !== 'credit' && d.projectId) l.projectId = d.projectId;
    if (el.dataset.invoice) l.invoiceId = el.dataset.invoice;
    lines.push(l);
  }
  if (!lines.length) return { error: 'Add at least one line with an amount.' };
  return { lines };
}

// ------------------------------------------------------------------ shared: receipt / attachment
export function viewImage(src, title = 'Receipt') {
  openModal({ title, size: 'lg', body: html`<img src="${src}" alt="${title}" style="max-width:100%;display:block;margin:0 auto;border-radius:8px">`, actions: [{ label: 'Close', kind: 'secondary' }] });
}
export function receiptBox(label = 'Receipt') {
  return html`<div class="rcpt-box" data-rcpt data-label="${label}"></div>`;
}
/** state: { value: dataURL|'' }; call after rendering receiptBox() */
export function bindReceipt(root, state, { onPick } = {}) {
  const box = root.querySelector('[data-rcpt]'); const label = box.dataset.label || 'Receipt';
  const draw = () => {
    box.innerHTML = String(state.value
      ? html`<img src="${state.value}" alt="${label} thumbnail" title="View larger"><div class="stack" style="gap:6px"><button type="button" class="btn btn-secondary btn-sm" data-view>${raw(icon('eye', 14))}<span>View</span></button><button type="button" class="btn btn-ghost btn-sm" data-rm>${raw(icon('trash', 14))}<span>Remove</span></button></div>`
      : html`<div class="dropzone" tabindex="0" role="button" aria-label="Attach ${label}">${raw(icon('upload', 20))}<div><b>Drop ${label.toLowerCase()} here</b> or click to upload</div><small>JPG / PNG / HEIC photo, downscaled and stored in this browser</small></div>`)
      + '<input type="file" accept="image/*" hidden>';
  };
  draw();
  const take = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('Please choose an image file.', { kind: 'warn' }); return; }
    try { state.value = await readImageFile(file); onPick?.(file); } catch { toast('Could not read that image.', { kind: 'danger' }); }
    draw();
  };
  on(box, 'click', '.dropzone', () => box.querySelector('input[type=file]').click());
  on(box, 'keydown', '.dropzone', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); box.querySelector('input[type=file]').click(); } });
  on(box, 'click', 'img,[data-view]', () => viewImage(state.value, label));
  on(box, 'click', '[data-rm]', () => { state.value = ''; draw(); });
  on(box, 'change', 'input[type=file]', (e, i) => take(i.files[0]));
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.querySelector('.dropzone')?.classList.add('over'); });
  box.addEventListener('dragleave', () => box.querySelector('.dropzone')?.classList.remove('over'));
  box.addEventListener('drop', (e) => { e.preventDefault(); box.querySelector('.dropzone')?.classList.remove('over'); take(e.dataTransfer.files[0]); });
  return { redraw: draw };
}

// ------------------------------------------------------------------ shared: journal (ledger) view
export function journalView(col, id) {
  const rows = ledger.docPostings(col, id);
  if (!rows.length) return html`<p class="muted" style="margin:0">This document has no ledger impact under the current report basis.</p>`;
  const dr = rows.reduce((s, r) => s + (r.debit || 0), 0), cr = rows.reduce((s, r) => s + (r.credit || 0), 0);
  return html`<div class="table-scroll"><table class="table"><thead><tr><th>Date</th><th>Account</th><th>Memo</th><th class="a-right">Debit</th><th class="a-right">Credit</th></tr></thead><tbody>
    ${rows.map((r) => html`<tr><td>${fmtDate(r.date, 'short')}</td><td>${ledger.accountLabel(ledger.account(r.accountId))}</td><td class="muted">${r.memo || ''}</td><td class="a-right">${r.debit ? fmtMoney(r.debit) : ''}</td><td class="a-right">${r.credit ? fmtMoney(r.credit) : ''}</td></tr>`)}
    </tbody><tfoot><tr><td colspan="3">Total</td><td class="a-right">${fmtMoney(dr)}</td><td class="a-right">${fmtMoney(cr)}</td></tr></tfoot></table></div>`;
}

// ------------------------------------------------------------------ expense helpers
const expTotal = (e) => ledger.billTotal(e);
const payeeOf = (e) => (e.vendorId ? store.find('vendors', e.vendorId)?.name : '') || e.payee || '—';
function catLabel(e) {
  const ls = e.lines || [];
  if (!ls.length) return '—';
  if (ls.length > 1) return `Split · ${ls.length} lines`;
  const it = ls[0].itemId && store.find('items', ls[0].itemId);
  return it?.type === 'inventory' ? 'Inventory' : ledger.accountName(ls[0].accountId);
}
const billState = (e) => { const b = (e.lines || []).filter((l) => l.billable); if (!b.length) return 'none'; return b.every((l) => l.invoiceId) ? 'billed' : 'billable'; };
let snap = null; // receipt prefill from "Snap receipt"
const F = { preset: 'this_year', from: '', to: '', cat: '', vendor: '', acct: '', bill: '' };

/** simulated OCR: vendor_12.34.jpg -> { vendor, amount } */
function readFilename(name) {
  const base = name.replace(/\.[a-z0-9]+$/i, '');
  const m = base.match(/^(.*?)[_\s-]+\$?(\d+(?:[.,]\d{1,2})?)$/);
  if (!m) return {};
  const words = m[1].replace(/[_-]+/g, ' ').trim();
  const v = store.all('vendors').find((x) => !x.archived && (x.name.toLowerCase() === words.toLowerCase() || x.name.toLowerCase().includes(words.toLowerCase()) || (words.length > 2 && words.toLowerCase().includes(x.name.toLowerCase().split(' ')[0]))));
  return { vendorId: v?.id || '', payee: v ? '' : words.replace(/\b\w/g, (c) => c.toUpperCase()), amount: toCents(m[2].replace(',', '.')) };
}

// ------------------------------------------------------------------ list
function listPage(el, ctx) {
  if (ctx.query.vendor) F.vendor = ctx.query.vendor;
  let table;
  const fromTo = () => (F.preset === 'custom' ? { from: F.from || '1900-01-01', to: F.to || '2999-12-31' } : presetRange(F.preset));
  const filtered = () => {
    const r = fromTo();
    return store.all('expenses').filter((e) => e.date >= r.from && e.date <= r.to
      && (!F.vendor || e.vendorId === F.vendor) && (!F.acct || e.paymentAccountId === F.acct)
      && (!F.cat || (e.lines || []).some((l) => l.accountId === F.cat))
      && (!F.bill || billState(e) === F.bill));
  };
  const catOpts = () => {
    const ids = new Set(store.all('expenses').flatMap((e) => (e.lines || []).map((l) => l.accountId)).filter(Boolean));
    return [['', 'All categories'], ...[...ids].map((id) => [id, ledger.accountName(id)]).sort((a, b) => a[1].localeCompare(b[1]))];
  };
  const sel = (name, opts, v) => html`<select data-f="${name}" aria-label="${name}">${raw(opts.map(([val, l]) => `<option value="${esc(val)}"${val === v ? ' selected' : ''}>${esc(l)}</option>`).join(''))}</select>`;
  el.innerHTML = String(html`
    ${pageHeader({ title: 'Expenses', subtitle: 'Money out the door — paid from a bank account or card.', actions: html`${button('Snap receipt', { act: 'snap', iconName: 'upload' })}${button('New expense', { kind: 'primary', href: '#/expenses/new', iconName: 'plus' })}` })}
    <div class="grid grid-3 mb" data-kpis></div>
    <div class="card card-pad mb" data-strip></div>
    <div class="filters" data-filters>
      ${rangeControl({ preset: F.preset, from: F.from, to: F.to })}
      ${sel('cat', catOpts(), F.cat)}
      ${sel('vendor', [['', 'All vendors'], ...store.all('vendors').sort((a, b) => a.name.localeCompare(b.name)).map((v) => [v.id, v.name])], F.vendor)}
      ${sel('acct', [['', 'All payment accounts'], ...paymentAccountOptions().map((o) => [o.value, o.label])], F.acct)}
      ${sel('bill', [['', 'Any billable status'], ['billable', 'Billable, not invoiced'], ['billed', 'Billed to customer'], ['none', 'Non-billable']], F.bill)}
    </div>
    <div id="etable"></div>`);
  const draw = () => {
    const rows = filtered();
    const live = rows.filter((e) => !ledger.isVoid(e));
    const total = live.reduce((s, e) => s + expTotal(e), 0);
    const unbilled = live.reduce((s, e) => s + (e.lines || []).filter((l) => l.billable && !l.invoiceId).reduce((a, l) => a + Math.round(l.amount * (1 + (l.markup || 0) / 100)), 0), 0);
    const noReceipt = live.filter((e) => !e.receipt && expTotal(e) >= 7500).length;
    el.querySelector('[data-kpis]').innerHTML = String(html`
      ${kpi({ label: 'Total spent', value: fmtMoney(total), sub: `${live.length} expense${live.length === 1 ? '' : 's'} in range` })}
      ${kpi({ label: 'Billable, not invoiced', value: fmtMoney(unbilled), tone: unbilled ? 'warn' : '', sub: 'Ready to bill to customers' })}
      ${kpi({ label: 'Missing receipts', value: noReceipt, tone: noReceipt ? 'warn' : 'ok', sub: 'Expenses $75+ without an image' })}`);
    // category strip
    const byCat = new Map();
    for (const e of live) for (const l of e.lines || []) { const k = l.itemId && store.find('items', l.itemId)?.type === 'inventory' ? 'Inventory' : ledger.accountName(l.accountId); byCat.set(k, (byCat.get(k) || 0) + l.amount); }
    let cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
    if (cats.length > 7) { const rest = cats.slice(7).reduce((s, c) => s + c[1], 0); cats = [...cats.slice(0, 7), ['Other', rest]]; }
    const sum = cats.reduce((s, c) => s + Math.max(c[1], 0), 0) || 1;
    el.querySelector('[data-strip]').innerHTML = cats.length ? String(html`<div class="section-title">Where it went <small>${fmtMoney(total)}</small></div>
      <div class="cat-strip" role="img" aria-label="Spending by category">${cats.map((c, i) => html`<i style="width:${(Math.max(c[1], 0) / sum * 100).toFixed(2)}%;background:${raw(COLORS[i % COLORS.length])}" title="${c[0]}: ${fmtMoney(c[1])}"></i>`)}</div>
      <div class="cat-legend">${cats.map((c, i) => html`<span><i style="background:${raw(COLORS[i % COLORS.length])}"></i>${c[0]} <b>${fmtMoney(c[1])}</b></span>`)}</div>`)
      : String(html`<div class="muted">No spending in this range — adjust the filters or add an expense.</div>`);
    table.update(rows);
  };
  table = mountTable(el.querySelector('#etable'), {
    rows: [], search: (e) => `${payeeOf(e)} ${catLabel(e)} ${e.ref || ''} ${e.memo || ''} ${(e.lines || []).map((l) => l.description).join(' ')}`,
    exportName: 'expenses', rowHref: (e) => `#/expenses/${e.id}`, defaultSort: { key: 'date', dir: 'desc' },
    empty: emptyState({ title: 'No expenses found', text: 'Record a purchase, or snap a receipt and Ledgerly will start the entry for you.', iconName: 'receipt', action: button('Add expense', { kind: 'primary', href: '#/expenses/new', iconName: 'plus' }) }),
    columns: [
      { key: 'date', label: 'Date', render: (e) => fmtDate(e.date), sort: (e) => e.date },
      { key: 'payee', label: 'Payee', sort: (e) => payeeOf(e).toLowerCase(), render: (e) => html`<span class="cell-main">${payeeOf(e)}</span>${e.memo ? html`<span class="cell-sub">${e.memo}</span>` : ''}`, csv: (e) => payeeOf(e) },
      { key: 'cat', label: 'Category', sort: (e) => catLabel(e), render: (e) => catLabel(e), hideSm: false },
      { key: 'acct', label: 'Paid from', hideSm: true, sort: (e) => ledger.accountName(e.paymentAccountId), render: (e) => ledger.accountName(e.paymentAccountId) },
      { key: 'ref', label: 'Ref', hideSm: true, render: (e) => e.ref || '', csv: (e) => e.ref || '' },
      { key: 'flags', label: '', sort: false, csv: false, render: (e) => html`${ledger.isVoid(e) ? badge('void') : ''}${billState(e) === 'billable' ? badge('billable') : billState(e) === 'billed' ? badge('billed') : ''}${e.receipt ? html` <span class="muted" title="Receipt attached">${raw(icon('paperclip', 14))}</span>` : ''}` },
      { key: 'amount', label: 'Amount', align: 'right', sort: (e) => expTotal(e), render: (e) => money(ledger.isVoid(e) ? 0 : expTotal(e)), csv: (e) => (ledger.isVoid(e) ? 0 : expTotal(e) / 100).toFixed(2) },
    ],
    footer: (rows) => html`<td colspan="6">Total · ${rows.filter((e) => !ledger.isVoid(e)).length} expenses</td><td class="a-right">${money(rows.filter((e) => !ledger.isVoid(e)).reduce((s, e) => s + expTotal(e), 0))}</td>`,
  });
  draw();
  bindRange(el, (r) => { F.preset = r.preset; F.from = r.preset === 'custom' ? (r.from === '1900-01-01' ? '' : r.from) : ''; F.to = r.preset === 'custom' ? (r.to === '2999-12-31' ? '' : r.to) : ''; draw(); });
  on(el, 'change', '[data-f]', (e, s) => { F[s.dataset.f] = s.value; draw(); });
  on(el, 'click', '[data-act="snap"]', () => snapModal(ctx));
  ctx.onChange(draw);
  return () => table.destroy();
}

function snapModal(ctx) {
  const st = { value: '' };
  let info = {}; let fname = '';
  openModal({
    title: 'Snap a receipt', size: 'md',
    body: html`<p class="muted" style="margin-top:0">Upload or drop a photo of a receipt and Ledgerly starts an expense with the image attached. Name the file <b>vendor_12.34.jpg</b> and the vendor and amount are filled in automatically (demo OCR).</p>${receiptBox('Receipt')}<p class="hint" data-note style="margin-bottom:0"></p>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Create expense', kind: 'primary', onClick: () => {
      if (!st.value) { toast('Add a receipt image first.', { kind: 'warn' }); return false; }
      snap = { img: st.value, ...info, note: info.amount || info.vendorId || info.payee ? `Read from filename “${fname}”. Please check the details.` : 'Could not read details from the image automatically — enter the vendor, date and amount.' };
      ctx.navigate('#/expenses/new?snap=1');
    } }],
    onMount: (root) => bindReceipt(root, st, { onPick: (f) => { fname = f.name; info = readFilename(f.name); root.querySelector('[data-note]').textContent = info.amount ? `Detected ${fmtMoney(info.amount)}${info.vendorId ? ' · ' + store.find('vendors', info.vendorId).name : info.payee ? ' · ' + info.payee : ''}` : 'No details detected from the filename — you can fill them in next.'; } }),
  });
}

// ------------------------------------------------------------------ editor
function editorPage(el, ctx, id) {
  const ex = id ? store.find('expenses', id) : null;
  if (id && !ex) { render(el, emptyState({ title: 'Expense not found', iconName: 'receipt', action: button('All expenses', { kind: 'primary', href: '#/expenses' }) })); return; }
  const useSnap = !ex && ctx.query.snap && snap ? snap : null;
  if (!ex && !useSnap) snap = null;
  const lastAcct = [...store.all('expenses')].sort((a, b) => b.date.localeCompare(a.date))[0]?.paymentAccountId;
  const payOpts = paymentAccountOptions();
  const vend = ctx.query.vendor || useSnap?.vendorId || '';
  const vRec = store.find('vendors', vend);
  const e = ex || {
    date: todayISO(), vendorId: vend, payee: useSnap?.payee || '', paymentAccountId: payOpts.find((o) => o.value === lastAcct)?.value || payOpts[0]?.value,
    method: '', ref: '', memo: '', receipt: useSnap?.img || '',
    lines: [{ accountId: vRec?.defaultAccountId || '', amount: useSnap?.amount || undefined, description: '' }],
  };
  const accSub = (a) => ledger.account(a)?.subtype;
  if (!e.method) e.method = accSub(e.paymentAccountId) === 'credit_card' ? 'card' : 'ach';
  ctx.setTitle(ex ? 'Edit expense' : 'New expense');
  const rc = { value: e.receipt || '' };
  let methodTouched = !!ex;
  render(el, html`
    ${pageHeader({ title: ex ? 'Edit expense' : 'New expense', back: ex ? `#/expenses/${id}` : '#/expenses' })}
    ${useSnap ? html`<div class="callout callout-warn mb">${raw(icon('info', 18))}<div>${useSnap.note}</div></div>` : ''}
    <form class="card" id="ef" novalidate>
      <div class="form-section"><div class="form-grid form-grid-3">
        ${field({ label: 'Date', name: 'date', type: 'date', value: e.date, required: true })}
        <div class="field"><label for="ev">Vendor</label><div class="row" style="flex-wrap:nowrap"><select id="ev" name="vendorId" style="flex:1"><option value="">— No vendor —</option>${raw(store.all('vendors').filter((v) => !v.archived || v.id === e.vendorId).sort((a, b) => a.name.localeCompare(b.name)).map((v) => `<option value="${esc(v.id)}"${v.id === e.vendorId ? ' selected' : ''}>${esc(v.name)}</option>`).join(''))}</select><button type="button" class="btn btn-secondary btn-sm" data-act="new-vendor" title="Create vendor">${raw(icon('plus', 14))}<span>New</span></button></div></div>
        <div data-payee>${field({ label: 'Payee (if not a vendor)', name: 'payee', value: e.payee, placeholder: 'e.g. Corner Cafe' })}</div>
        ${field({ label: 'Paid from', name: 'paymentAccountId', type: 'select', options: payOpts, value: e.paymentAccountId, required: true })}
        ${field({ label: 'Method', name: 'method', type: 'select', options: METHODS, value: e.method })}
        ${field({ label: 'Reference / check #', name: 'ref', value: e.ref })}
      </div></div>
      <div class="form-section"><h3>Categories &amp; items</h3>${linesEditor(e.lines, 'expense')}</div>
      <div class="form-section"><div class="form-grid">
        <div>${field({ label: 'Memo', name: 'memo', type: 'textarea', value: e.memo, rows: 3, placeholder: 'Internal note' })}</div>
        <div class="field"><label>Receipt</label>${receiptBox('Receipt')}</div>
      </div></div>
      <div class="form-section"><div class="form-actions" style="border:0;margin:0;padding:0">
        ${button('Cancel', { kind: 'ghost', href: ex ? `#/expenses/${id}` : '#/expenses' })}
        ${!ex ? button('Save & add another', { act: 'save-new' }) : ''}${button(ex ? 'Save changes' : 'Save expense', { kind: 'primary', act: 'save' })}
      </div></div>
    </form>`);
  const form = el.querySelector('#ef');
  const unLines = bindLines(form);
  bindReceipt(form, rc);
  const vSel = form.querySelector('[name=vendorId]');
  const syncPayee = () => { form.querySelector('[data-payee]').style.display = vSel.value ? 'none' : ''; };
  syncPayee();
  vSel.addEventListener('change', () => {
    syncPayee();
    const v = store.find('vendors', vSel.value);
    const first = form.querySelector('[data-line] [name=accountId]');
    if (v?.defaultAccountId && first && !first.value) first.value = v.defaultAccountId;
  });
  const acctSel = form.querySelector('[name=paymentAccountId]'), methSel = form.querySelector('[name=method]');
  methSel.addEventListener('change', () => { methodTouched = true; });
  acctSel.addEventListener('change', () => { if (!methodTouched) methSel.value = accSub(acctSel.value) === 'credit_card' ? 'card' : 'ach'; });
  on(form, 'click', '[data-act="new-vendor"]', () => openVendorModal({ name: form.querySelector('[name=payee]').value, onSaved: (v) => { vSel.insertAdjacentHTML('beforeend', `<option value="${esc(v.id)}">${esc(v.name)}</option>`); vSel.value = v.id; vSel.dispatchEvent(new Event('change')); form.querySelector('[name=payee]').value = ''; } }));
  const save = (again) => {
    const d = readForm(form.querySelector('.form-section'));
    if (!d.date) { toast('Pick a date', { kind: 'danger' }); return; }
    if (!d.paymentAccountId) { toast('Choose the account this was paid from', { kind: 'danger' }); return; }
    const r = readLines(form, 'expense');
    if (r.error) { toast(r.error, { kind: 'danger' }); return; }
    if (!assertUnlocked(d.date) || (ex && !assertUnlocked(ex.date))) return;
    const rec = { date: d.date, vendorId: d.vendorId || '', payee: d.vendorId ? '' : (d.payee || '').trim(), paymentAccountId: d.paymentAccountId, method: d.method, ref: (d.ref || '').trim(), lines: r.lines, memo: form.querySelector('[name=memo]').value.trim(), receipt: rc.value || '' };
    if (ex) { store.update('expenses', id, rec); toast('Expense updated'); ctx.navigate(`#/expenses/${id}`); }
    else { const s = store.insert('expenses', rec); snap = null; toast(`Expense saved · ${fmtMoney(expTotal(rec))}`); ctx.navigate(again ? `#/expenses/new?r=${Date.now()}` : `#/expenses/${s.id}`); }
  };
  on(form, 'click', '[data-act="save"]', () => save(false));
  on(form, 'click', '[data-act="save-new"]', () => save(true));
  form.addEventListener('submit', (ev) => { ev.preventDefault(); save(false); });
  return () => unLines();
}

// ------------------------------------------------------------------ detail
function detailPage(el, ctx, id) {
  const draw = () => {
    const e = store.find('expenses', id);
    if (!e) { render(el, emptyState({ title: 'Expense not found', text: 'It may have been deleted.', iconName: 'receipt', action: button('All expenses', { kind: 'primary', href: '#/expenses' }) })); return; }
    const v = store.find('vendors', e.vendorId);
    const total = expTotal(e); const void_ = ledger.isVoid(e);
    ctx.setTitle(`Expense · ${payeeOf(e)}`);
    render(el, html`
      ${pageHeader({ title: html`${payeeOf(e)} ${void_ ? badge('void') : ''}`, eyebrow: `Expense · ${fmtDate(e.date)}`, back: '#/expenses', actions: html`${button('Edit', { href: `#/expenses/${id}/edit`, iconName: 'edit' })}${button('', { kind: 'ghost', act: 'more', iconName: 'more', attrs: 'aria-label="More actions"' })}` })}
      ${void_ ? html`<div class="callout callout-warn mb">${raw(icon('alert', 18))}<div>This expense is void and no longer counts in your books. <button class="btn-link" data-act="unvoid">Restore it</button></div></div>` : ''}
      <div class="vend-grid">
        <div class="stack">
          <div class="card"><div class="card-head"><h2>Lines</h2><span class="mono"><b>${fmtMoney(total)}</b></span></div>
            <div class="table-scroll"><table class="table"><thead><tr><th>Category</th><th>Description</th><th>Billing</th><th class="a-right">Amount</th></tr></thead><tbody>
            ${(e.lines || []).map((l) => { const it = l.itemId && store.find('items', l.itemId); const c = l.customerId && store.find('customers', l.customerId); return html`<tr><td>${it?.type === 'inventory' ? 'Inventory' : ledger.accountName(l.accountId)}${it ? html`<span class="cell-sub">${it.name} × ${l.qty || 1}</span>` : ''}</td><td>${l.description || '—'}</td><td>${l.billable ? html`${badge(l.invoiceId ? 'billed' : 'billable')}<span class="cell-sub">${c?.name || ''}${l.markup ? ` · +${l.markup}%` : ''}</span>` : html`<span class="muted">—</span>`}</td><td class="a-right">${fmtMoney(l.amount)}</td></tr>`; })}
            </tbody></table></div></div>
          <details class="card"><summary class="card-head" style="cursor:pointer"><h2>Journal entry</h2><span class="muted" style="font-size:12.5px">How this posts to the books</span></summary><div class="card-body">${journalView('expenses', id)}</div></details>
        </div>
        <div class="stack">
          <div class="card card-pad"><dl class="dl" style="grid-template-columns:100px 1fr">
            <dt>Vendor</dt><dd>${v ? html`<a href="#/vendors/${v.id}">${v.name}</a>` : (e.payee || '—')}</dd>
            <dt>Date</dt><dd>${fmtDate(e.date)}</dd>
            <dt>Paid from</dt><dd>${ledger.accountName(e.paymentAccountId)}</dd>
            <dt>Method</dt><dd>${(METHODS.find((m) => m[0] === e.method) || [0, e.method || '—'])[1]}</dd>
            <dt>Reference</dt><dd>${e.ref || '—'}</dd>
            <dt>Memo</dt><dd>${e.memo || '—'}</dd>
          </dl></div>
          <div class="card card-pad"><h2 class="section-title">Receipt</h2>${e.receipt ? html`<img class="receipt-thumb" style="width:100%;height:auto;max-height:260px;object-fit:contain;background:var(--surface-2)" src="${e.receipt}" alt="Receipt" data-act="view-rcpt">` : html`<div class="muted">No receipt attached. ${button('Attach one', { kind: 'link', href: `#/expenses/${id}/edit` })}</div>`}</div>
        </div>
      </div>`);
  };
  draw();
  ctx.onChange(draw);
  on(el, 'click', '[data-act="view-rcpt"]', () => viewImage(store.find('expenses', id).receipt));
  on(el, 'click', '[data-act="unvoid"]', () => { const e = store.find('expenses', id); if (!assertUnlocked(e.date)) return; store.update('expenses', id, { void: false }); toast('Expense restored'); });
  on(el, 'click', '[data-act="more"]', (ev, btn) => {
    const e = store.find('expenses', id); if (!e) return;
    menu(btn, [
      { label: 'Duplicate', iconName: 'copy', onClick: () => { const { id: _i, createdAt, updatedAt, void: _v, ...rest } = JSON.parse(JSON.stringify(e)); rest.date = todayISO(); rest.lines = rest.lines.map(({ invoiceId, ...l }) => l); const c = store.insert('expenses', rest); toast('Expense duplicated — review the date'); ctx.navigate(`#/expenses/${c.id}/edit`); } },
      ...(ledger.isVoid(e) ? [] : [{ label: 'Void', iconName: 'x', onClick: async () => { if (!assertUnlocked(e.date)) return; if (await confirmDialog({ title: 'Void this expense?', text: 'It stays on record but is removed from your books and reports.', confirmLabel: 'Void', danger: true })) { store.update('expenses', id, { void: true }); toast('Expense voided', { kind: 'info' }); } } }]),
      { divider: true },
      { label: 'Delete', iconName: 'trash', danger: true, onClick: () => { if (!assertUnlocked(e.date)) return; if ((e.lines || []).some((l) => l.invoiceId)) { toast('This expense was billed to a customer. Void it instead.', { kind: 'warn', ms: 4000 }); return; } ctx.navigate('#/expenses'); deleteWithUndo('expenses', id, 'Expense deleted'); } },
    ]);
  });
}

export default {
  title: 'Expenses',
  async render(root, ctx) {
    const el = root.appendChild(document.createElement("div")); // fresh host so delegated listeners die with the page
    ensureStyles();
    const [a, b] = ctx.params;
    if (!a) return listPage(el, ctx);
    if (a === 'new') return editorPage(el, ctx, null);
    if (b === 'edit') return editorPage(el, ctx, a);
    return detailPage(el, ctx, a);
  },
};
