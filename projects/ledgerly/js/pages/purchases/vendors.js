// Vendors: list, detail (KPIs, 1099 tracking, transactions), editor, CSV import.
// Also hosts helpers shared by the other purchases pages (styles, quick vendor modal, 1099 math).
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, render, on, money, badge, pageHeader, kpi, emptyState, tabs, button, field, readForm, accountOptions, TERMS, mountTable, openModal, confirmDialog, toast, assertUnlocked, menu, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, toCSV, parseCSV, download, toCents } from '../../core/util.js';

// ------------------------------------------------------------------ shared helpers (exported)
const CSS = `
.pl-line{border:1px solid var(--line);border-radius:9px;padding:10px;margin-bottom:8px;background:var(--surface-2)}
.pl-main{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1.6fr) 140px 34px;gap:8px;align-items:start}
.pl-main .icon-btn{width:34px;height:34px}
.pl-more{display:none;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:8px;padding-top:8px;border-top:1px dashed var(--line-2);align-items:end}
.pl-line.open .pl-more{display:grid}
.pl-more .check{min-height:34px}
.pl-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:10px}
.pl-total{font:600 20px/1.2 var(--font-display);font-variant-numeric:tabular-nums}
.pl-tog{font-size:12px;color:var(--accent);background:none;border:0;cursor:pointer;padding:2px 0;margin-top:6px}
.cat-strip{display:flex;height:12px;border-radius:7px;overflow:hidden;background:var(--surface-3);gap:2px}
.cat-strip i{display:block;height:100%;min-width:3px}
.cat-legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:10px;font-size:12.5px;color:var(--ink-2)}
.cat-legend span{display:inline-flex;align-items:center;gap:6px}
.cat-legend b{font-family:var(--font-mono);font-weight:500}
.cat-legend i{width:10px;height:10px;border-radius:3px;display:inline-block}
.age-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:12px}
.age-cell{padding:8px 10px;border-radius:8px;background:var(--surface-2);border:1px solid var(--line)}
.age-cell small{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.age-cell b{font:500 14px var(--font-mono)}
.due-soon{color:var(--warn);font-weight:600}.due-over{color:var(--danger);font-weight:600}
.rcpt-box{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.rcpt-box img{width:84px;height:84px;object-fit:cover;border-radius:8px;border:1px solid var(--line);cursor:zoom-in}
.rcpt-box .dropzone{flex:1;min-width:200px;padding:14px}
.doc-paper.po .tot{margin-left:auto;width:260px}
.vend-grid{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;align-items:start}
.sticky-bar{position:sticky;bottom:0;z-index:5;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:12px 16px;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);margin-top:14px}
.amt-in{width:120px;text-align:right}
.mono{font-family:var(--font-mono);font-variant-numeric:tabular-nums}
.muted{color:var(--muted)}
@media (max-width:760px){
 .pl-main{grid-template-columns:minmax(0,1fr) 34px}
 .pl-main .pl-acct,.pl-main .pl-desc{grid-column:1/-1}
 .age-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
 .vend-grid{grid-template-columns:minmax(0,1fr)}
 .doc-paper.po{padding:22px 16px}
 .doc-paper.po .tot{width:100%}
 .form-grid,.form-grid-3,.form-grid-4{grid-template-columns:minmax(0,1fr)}
 .form-grid .span-2{grid-column:auto}
}`;
export function ensureStyles() {
  if (document.querySelector('style[data-page="purchases"]')) return;
  const s = document.createElement('style');
  s.dataset.page = 'purchases';
  s.textContent = CSS;
  document.head.appendChild(s);
}

export const vname = (id, fallback = '—') => store.find('vendors', id)?.name || fallback;
export const termOptions = () => TERMS.map((t) => [t[0], t[1]]);
export const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)', 'var(--chart-7)', 'var(--chart-8)'];

export const threshold1099 = (year) => (Number(year) >= 2026 ? 200000 : 60000);
const isCardPaid = (accId, method) => method === 'card' || ledger.account(accId)?.subtype === 'credit_card';
/** Reportable 1099 payments to a vendor in a calendar year: bank/check/ACH only, no card payments */
export function paid1099(vendorId, year = todayISO().slice(0, 4)) {
  let t = 0;
  for (const p of store.all('billPayments')) if (p.vendorId === vendorId && !ledger.isVoid(p) && p.date.startsWith(year) && !isCardPaid(p.paymentAccountId, p.method)) t += p.amount;
  for (const e of store.all('expenses')) if (e.vendorId === vendorId && !ledger.isVoid(e) && e.date.startsWith(year) && !isCardPaid(e.paymentAccountId, e.method)) t += ledger.billTotal(e);
  return t;
}
export function ytdSpend(vendorId, year = todayISO().slice(0, 4)) {
  let t = 0;
  for (const e of store.all('expenses')) if (e.vendorId === vendorId && !ledger.isVoid(e) && e.date.startsWith(year)) t += ledger.billTotal(e);
  for (const b of store.all('bills')) if (b.vendorId === vendorId && !ledger.isVoid(b) && b.date.startsWith(year)) t += ledger.billTotal(b);
  return t;
}
export const maskTax = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  if (!d) return '';
  return d.length <= 4 && String(v).includes('•') ? String(v) : `•••-••-${d.slice(-4)}`;
};

/** Quick-create vendor modal; onSaved(vendor) */
export function openVendorModal({ name = '', onSaved } = {}) {
  ensureStyles();
  const m = openModal({
    title: 'New vendor', size: 'md',
    body: html`<div class="form-grid">
      ${field({ label: 'Vendor name', name: 'name', value: name, required: true, cls: 'span-all' })}
      ${field({ label: 'Email', name: 'email', type: 'email' })}
      ${field({ label: 'Phone', name: 'phone', type: 'tel' })}
      ${field({ label: 'Default category', name: 'defaultAccountId', type: 'select', placeholder: '— None —', options: accountOptions({ types: ['expense'] }) })}
      ${field({ label: 'Payment terms', name: 'terms', type: 'select', options: termOptions(), value: 'net30' })}
      ${field({ label: 'Track for 1099 reporting', name: 'is1099', type: 'checkbox', cls: 'span-all' })}
    </div>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      { label: 'Create vendor', kind: 'primary', onClick: (root) => {
        const d = readForm(root);
        if (!d.name.trim()) { toast('Vendor name is required', { kind: 'danger' }); return false; }
        const v = store.insert('vendors', { name: d.name.trim(), company: '', email: d.email, phone: d.phone, address: {}, is1099: !!d.is1099, taxId: '', defaultAccountId: d.defaultAccountId || '', terms: d.terms || 'net30', notes: '', archived: false });
        toast(`Vendor “${v.name}” created`);
        onSaved?.(v);
      } },
    ],
  });
  return m;
}

// ------------------------------------------------------------------ transactions per vendor
function vendorTxns(id) {
  const rows = [];
  for (const e of store.all('expenses')) if (e.vendorId === id) rows.push({ kind: 'Expense', id: e.id, date: e.date, desc: e.lines?.[0]?.description || e.memo || ledger.accountName(e.lines?.[0]?.accountId), amount: ledger.billTotal(e), status: ledger.isVoid(e) ? 'void' : 'paid', href: `#/expenses/${e.id}` });
  for (const b of store.all('bills')) if (b.vendorId === id) rows.push({ kind: 'Bill', id: b.id, date: b.date, desc: `${b.number || 'Bill'} · due ${fmtDate(b.dueDate, 'short')}`, amount: ledger.billTotal(b), status: ledger.billStatus(b), href: `#/bills/${b.id}`, bal: ledger.billBalance(b) });
  for (const p of store.all('billPayments')) if (p.vendorId === id) rows.push({ kind: 'Payment', id: p.id, date: p.date, desc: `${p.method || ''} ${p.ref || ''}`.trim() || 'Bill payment', amount: -p.amount, status: ledger.isVoid(p) ? 'void' : 'paid', href: p.applications?.[0] ? `#/bills/${p.applications[0].billId}` : `#/vendors/${id}` });
  for (const c of store.all('vendorCredits')) if (c.vendorId === id) rows.push({ kind: 'Credit', id: c.id, date: c.date, desc: c.number || 'Vendor credit', amount: -ledger.billTotal(c), status: ledger.isVoid(c) ? 'void' : (ledger.vendorCreditRemaining(c) > 0 ? 'open' : 'applied'), href: '#/bills?status=credits' });
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

// ------------------------------------------------------------------ list
function listPage(el, ctx) {
  let tab = ctx.query.tab || 'active';
  let tableApi;
  const rowsFor = () => {
    const y = todayISO().slice(0, 4);
    return store.all('vendors').filter((v) => (tab === 'archived' ? v.archived : !v.archived) && (tab !== '1099' || v.is1099)).map((v) => ({ ...v, _bal: ledger.vendorBalance(v.id), _ytd: ytdSpend(v.id, y), _p1099: paid1099(v.id, y) }));
  };
  const draw = () => {
    const all = store.all('vendors');
    const y = todayISO().slice(0, 4);
    const active = all.filter((v) => !v.archived);
    const owed = active.reduce((s, v) => s + Math.max(0, ledger.vendorBalance(v.id)), 0);
    const need1099 = active.filter((v) => v.is1099 && paid1099(v.id, y) >= threshold1099(y)).length;
    render(el, html`
      ${pageHeader({ title: 'Vendors', subtitle: 'Everyone you buy from — balances, spend and 1099 status.', actions: html`${button('Import CSV', { kind: 'secondary', act: 'import', iconName: 'upload' })}${button('New vendor', { kind: 'primary', href: '#/vendors/new', iconName: 'plus' })}` })}
      <div class="grid grid-3 mb">
        ${kpi({ label: 'Active vendors', value: active.length, sub: `${all.length - active.length} archived` })}
        ${kpi({ label: 'You owe vendors', value: fmtMoney(owed), tone: owed ? 'warn' : '', href: '#/bills?status=open', sub: 'Open bills less credits' })}
        ${kpi({ label: `1099 filings due (${y})`, value: need1099, sub: `Paid ≥ ${fmtMoney(threshold1099(y), { whole: true })} by bank/check/ACH`, tone: need1099 ? 'danger' : '' })}
      </div>
      ${tabs([{ id: 'active', label: 'Active', count: active.length }, { id: '1099', label: '1099 vendors', count: active.filter((v) => v.is1099).length }, { id: 'archived', label: 'Archived', count: all.length - active.length }], tab, (t) => `#/vendors?tab=${t}`)}
      <div id="vtable"></div>`);
    tableApi = mountTable(el.querySelector('#vtable'), {
      rows: rowsFor(), search: (r) => `${r.name} ${r.company || ''} ${r.email || ''} ${r.phone || ''}`, exportName: 'vendors', defaultSort: { key: 'name', dir: 'asc' },
      rowHref: (r) => `#/vendors/${r.id}`,
      empty: emptyState({ title: tab === 'archived' ? 'No archived vendors' : 'No vendors yet', text: 'Add the companies and people you pay so bills and expenses are tracked by vendor.', iconName: 'truck', action: button('Add a vendor', { kind: 'primary', href: '#/vendors/new', iconName: 'plus' }) }),
      columns: [
        { key: 'name', label: 'Vendor', render: (r) => html`<span class="cell-main">${r.name}</span>${r.company ? html`<span class="cell-sub">${r.company}</span>` : ''}` },
        { key: 'email', label: 'Contact', hideSm: true, render: (r) => html`${r.email || '—'}${r.phone ? html`<span class="cell-sub">${r.phone}</span>` : ''}`, csv: (r) => `${r.email || ''} ${r.phone || ''}`.trim() },
        { key: 'terms', label: 'Terms', hideSm: true, render: (r) => (TERMS.find((t) => t[0] === r.terms) || [0, '—'])[1], sort: (r) => r.terms },
        { key: 'is1099', label: '1099', align: 'center', render: (r) => (r.is1099 ? (r._p1099 >= threshold1099(todayISO().slice(0, 4)) ? badge('over', 'File 1099') : badge('info', 'Tracked')) : html`<span class="muted">—</span>`), sort: (r) => (r.is1099 ? 1 : 0), csv: (r) => (r.is1099 ? 'yes' : 'no') },
        { key: '_ytd', label: 'YTD spend', align: 'right', render: (r) => money(r._ytd), csv: (r) => (r._ytd / 100).toFixed(2) },
        { key: '_bal', label: 'Open balance', align: 'right', render: (r) => money(r._bal), csv: (r) => (r._bal / 100).toFixed(2) },
      ],
      footer: (rows) => html`<td>Total</td><td class="hide-sm"></td><td class="hide-sm"></td><td></td><td class="a-right">${money(rows.reduce((s, r) => s + r._ytd, 0))}</td><td class="a-right">${money(rows.reduce((s, r) => s + r._bal, 0))}</td>`,
    });
  };
  draw();
  ctx.onChange(() => tableApi && draw());
  on(el, 'click', '[data-tab]', (e, t) => { e.preventDefault(); tab = t.dataset.tab; draw(); });
  on(el, 'click', '[data-act="import"]', () => importModal());
  return () => tableApi?.destroy();
}

function importModal() {
  const m = openModal({
    title: 'Import vendors from CSV', size: 'lg',
    body: html`<p class="muted">Columns recognised (header row required): <b>name</b>, company, email, phone, terms (net30…), category (account name), 1099 (yes/no), notes. Existing vendor names are skipped.</p>
      <div class="row mb"><input type="file" accept=".csv,text/csv" data-file><button type="button" class="btn btn-ghost btn-sm" data-sample>Download sample</button></div>
      <textarea data-csv rows="8" placeholder="name,email,phone,terms,1099&#10;Acme Supplies,ap\u0040example.com,555-0100,net30,no"></textarea>
      <div class="hint" data-preview style="margin-top:8px"></div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Import', kind: 'primary', onClick: (root) => {
      const res = parseVendorCSV(root.querySelector('[data-csv]').value);
      if (!res.ok.length) { toast(res.err || 'Nothing to import', { kind: 'danger' }); return false; }
      store.transact(() => res.ok.forEach((v) => store.insert('vendors', v, { silent: true })));
      toast(`Imported ${res.ok.length} vendor${res.ok.length > 1 ? 's' : ''}${res.skipped ? `, skipped ${res.skipped}` : ''}`);
    } }],
    onMount: (root) => {
      const ta = root.querySelector('[data-csv]'), pv = root.querySelector('[data-preview]');
      const upd = () => { const r = parseVendorCSV(ta.value); pv.textContent = ta.value.trim() ? (r.err ? r.err : `${r.ok.length} to import, ${r.skipped} skipped (duplicate or blank).`) : ''; };
      ta.addEventListener('input', upd);
      root.querySelector('[data-file]').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) { ta.value = await f.text(); upd(); } });
      root.querySelector('[data-sample]').addEventListener('click', () => download('vendors-sample.csv', toCSV([['name', 'company', 'email', 'phone', 'terms', 'category', '1099', 'notes'], ['Example Print Shop', '', 'ap\u0040example.com', '555-0142', 'net30', 'Office Supplies', 'no', ''], ['Sample Freelance Designer', '', 'design\u0040example.com', '', 'due_on_receipt', 'Contract Labor', 'yes', '']]), 'text/csv'));
    },
  });
  return m;
}
function parseVendorCSV(text) {
  const rows = parseCSV(text || '');
  if (rows.length < 2) return { ok: [], skipped: 0, err: rows.length ? 'Add at least one data row below the header.' : '' };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const ix = (n) => head.indexOf(n);
  if (ix('name') < 0) return { ok: [], skipped: 0, err: 'A "name" column is required.' };
  const have = new Set(store.all('vendors').map((v) => v.name.toLowerCase()));
  const accs = store.all('accounts');
  const ok = []; let skipped = 0;
  for (const r of rows.slice(1)) {
    const g = (n) => (ix(n) >= 0 ? (r[ix(n)] || '').trim() : '');
    const name = g('name');
    if (!name || have.has(name.toLowerCase())) { skipped++; continue; }
    have.add(name.toLowerCase());
    const cat = g('category') || g('default category');
    const acc = cat && accs.find((a) => a.name.toLowerCase() === cat.toLowerCase() || a.number === cat);
    const terms = TERMS.find((t) => t[0] === g('terms').toLowerCase() || t[1].toLowerCase() === g('terms').toLowerCase());
    ok.push({ name, company: g('company'), email: g('email'), phone: g('phone'), address: {}, is1099: /^(y|yes|true|1)$/i.test(g('1099')), taxId: '', defaultAccountId: acc?.id || '', terms: terms ? terms[0] : 'net30', notes: g('notes'), archived: false });
  }
  return { ok, skipped };
}

// ------------------------------------------------------------------ detail
function detailPage(el, ctx, id) {
  let tableApi;
  const draw = () => {
    const v = store.find('vendors', id);
    if (!v) { render(el, emptyState({ title: 'Vendor not found', text: 'It may have been deleted.', iconName: 'truck', action: button('All vendors', { kind: 'primary', href: '#/vendors' }) })); return; }
    ctx.setTitle(v.name);
    const y = todayISO().slice(0, 4);
    const bal = ledger.vendorBalance(id), ytd = ytdSpend(id, y), p99 = paid1099(id, y), th = threshold1099(y);
    const pctv = Math.min(100, Math.round((p99 / th) * 100));
    const credits = store.all('vendorCredits').filter((c) => c.vendorId === id).reduce((s, c) => s + ledger.vendorCreditRemaining(c), 0);
    const a = v.address || {};
    const addr = [a.line1, [a.city, a.state].filter(Boolean).join(', ') + (a.zip ? ' ' + a.zip : '')].filter((x) => x && x.trim());
    const cat = v.defaultAccountId ? ledger.accountName(v.defaultAccountId) : '—';
    render(el, html`
      ${pageHeader({ title: v.name, eyebrow: v.archived ? 'Archived vendor' : 'Vendor', back: '#/vendors', subtitle: v.company || '', actions: html`
        ${button('New expense', { href: `#/expenses/new?vendor=${id}`, iconName: 'receipt' })}
        ${button('New bill', { href: `#/bills/new?vendor=${id}`, iconName: 'file-minus' })}
        ${button('Edit', { href: `#/vendors/${id}/edit`, iconName: 'edit' })}
        ${button('', { kind: 'ghost', act: 'more', iconName: 'more', attrs: 'aria-label="More actions"' })}` })}
      <div class="grid grid-4 mb">
        ${kpi({ label: 'Open balance', value: fmtMoney(bal), tone: bal > 0 ? 'warn' : '', sub: credits ? `${fmtMoney(credits)} credit available` : 'Bills owed to this vendor' })}
        ${kpi({ label: `Spend ${y}`, value: fmtMoney(ytd), sub: 'Expenses + bills' })}
        ${kpi({ label: `Paid ${y} (1099 basis)`, value: fmtMoney(p99), sub: v.is1099 ? 'Bank, check and ACH only' : 'Not tracked for 1099' })}
        ${kpi({ label: 'Terms', value: (TERMS.find((t) => t[0] === v.terms) || [0, '—'])[1], sub: `Default category: ${cat}` })}
      </div>
      ${v.is1099 ? html`<div class="callout ${p99 >= th ? 'callout-warn' : ''} mb">${raw(icon(p99 >= th ? 'alert' : 'info', 18))}<div style="flex:1"><b>${p99 >= th ? `Reportable: file Form 1099-NEC for ${y}` : `1099 threshold: ${fmtMoney(th, { whole: true })} for ${y}`}</b>
        <div class="muted" style="margin:2px 0 8px">${fmtMoney(p99)} paid by bank transfer, check or ACH (credit-card payments are reported by the card processor on 1099-K and excluded). ${p99 >= th ? '' : `${fmtMoney(th - p99)} to go.`}${!v.taxId ? ' No tax ID on file — collect a W-9.' : ''}</div>
        <div class="progress ${p99 >= th ? 'danger' : pctv > 70 ? 'warn' : ''}"><i style="width:${pctv}%"></i></div></div></div>` : ''}
      <div class="vend-grid">
        <div><h2 class="section-title">Transactions</h2><div id="vtx"></div></div>
        <div class="stack">
          <div class="card card-pad"><h2 class="section-title">Details</h2>
            <dl class="dl" style="grid-template-columns:90px 1fr">
              <dt>Email</dt><dd>${v.email ? html`<a href="mailto:${v.email}">${v.email}</a>` : '—'}</dd>
              <dt>Phone</dt><dd>${v.phone || '—'}</dd>
              <dt>Address</dt><dd>${addr.length ? addr.map((l) => html`${l}<br>`) : '—'}</dd>
              <dt>Tax ID</dt><dd class="mono">${v.taxId ? maskTax(v.taxId) : '—'}</dd>
              <dt>1099</dt><dd>${v.is1099 ? 'Eligible' : 'No'}</dd>
            </dl></div>
          <div class="card card-pad"><h2 class="section-title">Notes</h2><p style="margin:0;white-space:pre-wrap">${v.notes || 'No notes. Add some from Edit.'}</p></div>
        </div>
      </div>`);
    tableApi = mountTable(el.querySelector('#vtx'), {
      rows: vendorTxns(id), search: (r) => `${r.kind} ${r.desc}`, exportName: `vendor-${v.name.replace(/\W+/g, '-').toLowerCase()}`, pageSize: 15,
      rowHref: (r) => r.href,
      empty: emptyState({ title: 'No transactions yet', text: 'Expenses, bills and payments to this vendor will list here.', iconName: 'receipt' }),
      columns: [
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date), sort: (r) => r.date },
        { key: 'kind', label: 'Type', render: (r) => badge(r.kind === 'Payment' ? 'paid' : r.kind === 'Credit' ? 'applied' : 'draft', r.kind) },
        { key: 'desc', label: 'Details', hideSm: true },
        { key: 'status', label: 'Status', render: (r) => badge(r.status) },
        { key: 'amount', label: 'Amount', align: 'right', render: (r) => money(r.amount), csv: (r) => (r.amount / 100).toFixed(2) },
      ],
    });
  };
  draw();
  ctx.onChange(() => { tableApi?.destroy(); draw(); });
  on(el, 'click', '[data-act="more"]', (e, btn) => {
    const v = store.find('vendors', id); if (!v) return;
    menu(btn, [
      { label: v.archived ? 'Restore vendor' : 'Archive vendor', iconName: 'inbox', onClick: () => { store.update('vendors', id, { archived: !v.archived }); toast(v.archived ? 'Vendor restored' : 'Vendor archived'); } },
      { label: 'New purchase order', iconName: 'shopping-cart', onClick: () => ctx.navigate(`#/purchase-orders/new?vendor=${id}`) },
      { divider: true },
      { label: 'Delete vendor', iconName: 'trash', danger: true, onClick: async () => {
        const used = vendorTxns(id).length;
        if (used) { toast('This vendor has transactions. Archive it instead of deleting.', { kind: 'warn', ms: 4000 }); return; }
        if (await confirmDialog({ title: 'Delete vendor?', text: `“${v.name}” will be removed permanently.`, confirmLabel: 'Delete', danger: true })) { store.remove('vendors', id); ctx.navigate('#/vendors'); toast('Vendor deleted', { kind: 'info' }); }
      } },
    ]);
  });
  return () => tableApi?.destroy();
}

// ------------------------------------------------------------------ editor
function editorPage(el, ctx, id) {
  const ex = id ? store.find('vendors', id) : null;
  if (id && !ex) { render(el, emptyState({ title: 'Vendor not found', iconName: 'truck', action: button('All vendors', { href: '#/vendors', kind: 'primary' }) })); return; }
  const v = ex || { name: ctx.query.name || '', address: {}, terms: 'net30', is1099: false };
  const a = v.address || {};
  ctx.setTitle(ex ? `Edit ${v.name}` : 'New vendor');
  render(el, html`
    ${pageHeader({ title: ex ? 'Edit vendor' : 'New vendor', back: ex ? `#/vendors/${id}` : '#/vendors' })}
    <form class="card" id="vf" novalidate>
      <div class="form-section"><h3>Basics</h3><div class="form-grid">
        ${field({ label: 'Vendor name', name: 'name', value: v.name, required: true })}
        ${field({ label: 'Company / legal name', name: 'company', value: v.company })}
        ${field({ label: 'Email', name: 'email', type: 'email', value: v.email })}
        ${field({ label: 'Phone', name: 'phone', type: 'tel', value: v.phone })}
      </div></div>
      <div class="form-section"><h3>Address</h3><div class="form-grid">
        ${field({ label: 'Street', name: 'line1', value: a.line1, cls: 'span-all' })}
        ${field({ label: 'City', name: 'city', value: a.city })}
        <div class="form-grid" style="gap:14px">${field({ label: 'State', name: 'state', value: a.state })}${field({ label: 'ZIP', name: 'zip', value: a.zip })}</div>
      </div></div>
      <div class="form-section"><h3>Defaults</h3><div class="form-grid">
        ${field({ label: 'Default expense category', name: 'defaultAccountId', type: 'select', placeholder: '— None —', value: v.defaultAccountId, options: accountOptions({ types: ['expense'] }), hint: 'Pre-fills new expenses and bills.' })}
        ${field({ label: 'Payment terms', name: 'terms', type: 'select', options: termOptions(), value: v.terms })}
      </div></div>
      <div class="form-section"><h3>1099 &amp; tax</h3><div class="form-grid">
        ${field({ label: 'Eligible for 1099-NEC reporting', name: 'is1099', type: 'checkbox', value: v.is1099, hint: 'Independent contractors paid by check, ACH or bank transfer.', cls: 'span-all' })}
        ${field({ label: v.taxId ? 'Tax ID (SSN / EIN) — replace' : 'Tax ID (SSN / EIN)', name: 'taxIdNew', placeholder: v.taxId ? `On file: ${maskTax(v.taxId)}` : '12-3456789', attrs: 'autocomplete="off"', hint: 'Only the last 4 digits are kept; the rest is discarded.' })}
      </div></div>
      <div class="form-section"><h3>Notes</h3>${field({ name: 'notes', type: 'textarea', value: v.notes, placeholder: 'Account numbers, contact preferences, contract details…' })}</div>
      <div class="form-section"><div class="form-actions" style="border:0;margin:0;padding:0">
        ${button('Cancel', { kind: 'ghost', href: ex ? `#/vendors/${id}` : '#/vendors' })}${button(ex ? 'Save changes' : 'Create vendor', { kind: 'primary', act: 'save' })}
      </div></div>
    </form>`);
  const form = el.querySelector('#vf');
  const save = () => {
    const d = readForm(form);
    if (!d.name.trim()) { toast('Vendor name is required', { kind: 'danger' }); form.querySelector('[name=name]').focus(); return; }
    const dup = store.all('vendors').find((x) => x.id !== id && x.name.toLowerCase() === d.name.trim().toLowerCase());
    if (dup) { toast(`A vendor named “${dup.name}” already exists`, { kind: 'warn' }); return; }
    const digits = (d.taxIdNew || '').replace(/\D/g, '');
    const rec = { name: d.name.trim(), company: d.company, email: d.email, phone: d.phone, address: { line1: d.line1, city: d.city, state: d.state, zip: d.zip }, defaultAccountId: d.defaultAccountId || '', terms: d.terms, is1099: d.is1099, notes: d.notes, taxId: digits.length >= 4 ? maskTax(digits) : (ex?.taxId || '') };
    const saved = ex ? store.update('vendors', id, rec) : store.insert('vendors', { ...rec, archived: false });
    toast(ex ? 'Vendor updated' : 'Vendor created');
    ctx.navigate(`#/vendors/${saved.id}`);
  };
  on(el, 'click', '[data-act="save"]', save);
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
}

export default {
  title: 'Vendors',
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
