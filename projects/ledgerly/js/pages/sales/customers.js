// Customers: list (+CSV import), create/edit, detail with overview, transactions, statements, projects, notes.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, kpi, badge, tabs, pageHeader, button, emptyState, field, readForm, mountTable, openModal, confirmDialog, toast, menu, assertUnlocked, TERMS, taxRateOptions, rangeControl, bindRange, readRange, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, sum, parseCSV, diffDays, presetRange } from '../../core/util.js';
import { go, mountRoot, renderStatement, openEmailModal, statusLabel, invoicePayments } from '../../core/docview.js';
import { printHTML } from '../../core/ui.js';
import { recordPaymentModal } from './invoices.js';

export default {
  title: 'Customers',
  async render(el, ctx) {
    const [a, b] = ctx.params;
    if (a === 'new') return form(el, ctx, null);
    if (a && b === 'edit') return form(el, ctx, a);
    if (a) return detail(el, ctx, a);
    return list(el, ctx);
  },
};

// ---- per-customer stats
function activityOf(cid) {
  const dates = [];
  for (const col of ['invoices', 'estimates', 'payments', 'creditNotes', 'salesReceipts']) for (const d of store.all(col)) if (d.customerId === cid) dates.push(d.date);
  return dates.sort().pop() || '';
}
function statsOf(cid) {
  const today = todayISO();
  const invs = store.all('invoices').filter((i) => i.customerId === cid && i.status !== 'draft' && !ledger.isVoid(i));
  const overdue = sum(invs.filter((i) => ledger.invoiceStatus(i, today) === 'overdue'), (i) => ledger.invoiceBalance(i));
  const lifetime = sum(invs, (i) => ledger.docTotals(i).total) + sum(store.all('salesReceipts').filter((s) => s.customerId === cid && !ledger.isVoid(s)), (s) => ledger.docTotals(s).total);
  const days = [];
  for (const i of invs) {
    if (ledger.invoiceStatus(i, today) !== 'paid') continue;
    const pays = invoicePayments(i); if (!pays.length) continue;
    days.push(Math.max(0, diffDays(pays[pays.length - 1].date, i.date)));
  }
  return { balance: ledger.customerBalance(cid), overdue, lifetime, avgDays: days.length ? Math.round(sum(days) / days.length) : null, open: invs.filter((i) => ledger.invoiceBalance(i) > 0) };
}
const hasTransactions = (cid) => ['invoices', 'estimates', 'payments', 'creditNotes', 'salesReceipts', 'timeEntries', 'projects', 'mileage'].some((c) => store.all(c).some((d) => d.customerId === cid)) || store.all('expenses').some((e) => (e.lines || []).some((l) => l.customerId === cid));

// ------------------------------------------------------------------ list
function list(host, ctx) {
  const el = mountRoot(host);
  const tab = ['active', 'archived', 'all'].includes(ctx.query.status) ? ctx.query.status : 'active';
  const all = store.all('customers').map((c) => { const s = statsOf(c.id); return { ...c, _bal: s.balance, _overdue: s.overdue, _last: activityOf(c.id) }; });
  const rows = all.filter((c) => tab === 'all' || (tab === 'archived') === !!c.archived);
  const act = all.filter((c) => !c.archived);
  el.innerHTML = String(html`
    ${pageHeader({ title: 'Customers', subtitle: 'Everyone you bill, with balances and history.', actions: html`${button('Import CSV', { act: 'import', iconName: 'upload' })}${button('New customer', { kind: 'primary', href: '#/customers/new', iconName: 'plus' })}` })}
    <div class="sales-kpis k3">
      ${kpi({ label: 'Active customers', value: String(act.length) })}
      ${kpi({ label: 'Total receivable', value: fmtMoney(sum(act, (c) => Math.max(0, c._bal))), href: '#/invoices?status=unpaid' })}
      ${kpi({ label: 'Overdue', value: fmtMoney(sum(act, (c) => c._overdue)), tone: act.some((c) => c._overdue) ? 'danger' : undefined, href: '#/invoices?status=overdue' })}
    </div>
    ${tabs([{ id: 'active', label: 'Active' }, { id: 'archived', label: 'Archived' }, { id: 'all', label: 'All' }], tab, (id) => `#/customers?status=${id}`)}
    <div id="tbl"></div>`);
  const table = mountTable(el.querySelector('#tbl'), {
    rows, search: (r) => `${r.name} ${r.company || ''} ${r.email || ''} ${r.phone || ''}`, exportName: 'customers', rowHref: (r) => `#/customers/${r.id}`, defaultSort: { key: 'name', dir: 'asc' },
    columns: [
      { key: 'name', label: 'Customer', render: (r) => html`<div class="row" style="flex-wrap:nowrap"><span class="avatar-sm">${(r.name || '?').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase()}</span><div><a href="#/customers/${r.id}"><b>${r.name}</b></a>${r.company && r.company !== r.name ? html`<div class="hint">${r.company}</div>` : ''}</div></div>` },
      { key: 'email', label: 'Email', hideSm: true, render: (r) => r.email || '—' },
      { key: 'phone', label: 'Phone', hideSm: true, render: (r) => r.phone || '—' },
      { key: '_bal', label: 'Balance', align: 'right', render: (r) => html`<span class="num">${fmtMoney(r._bal)}</span>` , csv: (r) => (r._bal / 100).toFixed(2) },
      { key: '_overdue', label: 'Overdue', align: 'right', hideSm: true, render: (r) => (r._overdue ? html`<span class="num neg">${fmtMoney(r._overdue)}</span>` : html`<span class="muted">—</span>`), csv: (r) => (r._overdue / 100).toFixed(2) },
      { key: '_last', label: 'Last activity', hideSm: true, render: (r) => (r._last ? fmtDate(r._last) : '—') },
    ],
    empty: emptyState({ title: 'No customers here', text: 'Add your first customer or import a CSV.', action: button('New customer', { kind: 'primary', href: '#/customers/new', iconName: 'plus' }), iconName: 'users' }),
  });
  const offs = [on(el, 'click', '[data-act=import]', () => importModal(() => go(ctx, '#/customers?status=active')))];
  return () => { offs.forEach((o) => o()); table.destroy(); };
}

function importModal(done) {
  openModal({
    title: 'Import customers from CSV', size: 'md',
    body: html`<div class="stack" style="gap:12px"><p class="muted" style="margin:0">Columns: <code>name, email, phone, company</code> (a header row is optional). Existing customers with the same name are skipped.</p>
      <input type="file" accept=".csv,text/csv" id="csv-file" aria-label="CSV file">
      ${field({ label: 'Or paste CSV', name: 'csv', type: 'textarea', rows: 6, placeholder: 'name,email,phone,company\nAda Example,ada\u0040example.com,555-0100,Example Co' })}
      <div class="hint" id="csv-info"></div></div>`,
    onMount(root) {
      const ta = root.querySelector('[name=csv]');
      root.querySelector('#csv-file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) { ta.value = await f.text(); ta.dispatchEvent(new Event('input')); } });
      ta.addEventListener('input', () => { const r = parse(ta.value); root.querySelector('#csv-info').textContent = r.length ? `${r.length} customer${r.length === 1 ? '' : 's'} ready to import` : ''; });
    },
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Import', kind: 'primary', onClick: (root) => {
      const rows = parse(readForm(root).csv);
      if (!rows.length) { toast('No customers found in that CSV', { kind: 'warn' }); return false; }
      const existing = new Set(store.all('customers').map((c) => c.name.toLowerCase()));
      let n = 0;
      store.transact(() => rows.forEach((r) => { if (existing.has(r.name.toLowerCase())) return; existing.add(r.name.toLowerCase()); store.insert('customers', { name: r.name, company: r.company, email: r.email, phone: r.phone, website: '', billingAddress: {}, terms: store.profile().invoiceDefaults?.terms || 'net30', taxable: true, notes: '', archived: false }); n++; }));
      toast(`Imported ${n} customer${n === 1 ? '' : 's'}${n < rows.length ? ` (${rows.length - n} duplicates skipped)` : ''}`);
      done?.();
    } }],
  });
  function parse(text) {
    let rows = parseCSV(text || '');
    if (!rows.length) return [];
    const head = rows[0].map((h) => h.trim().toLowerCase());
    let idx = { name: 0, email: 1, phone: 2, company: 3 };
    if (head.includes('name')) { idx = { name: head.indexOf('name'), email: head.indexOf('email'), phone: head.indexOf('phone'), company: head.indexOf('company') }; rows = rows.slice(1); }
    return rows.map((r) => ({ name: (r[idx.name] || '').trim(), email: idx.email >= 0 ? (r[idx.email] || '').trim() : '', phone: idx.phone >= 0 ? (r[idx.phone] || '').trim() : '', company: idx.company >= 0 ? (r[idx.company] || '').trim() : '' })).filter((r) => r.name);
  }
}

// ------------------------------------------------------------------ form
function form(host, ctx, id) {
  const el = mountRoot(host);
  const c = id ? store.find('customers', id) : null;
  if (id && !c) { el.innerHTML = String(emptyState({ title: 'Customer not found', action: button('All customers', { href: '#/customers' }) })); return; }
  ctx.setTitle(c ? `Edit ${c.name}` : 'New customer');
  const a = c?.billingAddress || {}; const s = c?.shippingAddress || {};
  el.innerHTML = String(html`
    ${pageHeader({ title: c ? `Edit ${c.name}` : 'New customer', back: c ? `#/customers/${id}` : '#/customers', eyebrow: 'Sales' })}
    <div class="card" style="max-width:860px">
      <div class="form-section"><h3>Contact</h3><div class="form-grid">
        ${field({ label: 'Customer / contact name', name: 'name', value: c?.name, required: true })}
        ${field({ label: 'Company', name: 'company', value: c?.company })}
        ${field({ label: 'Email', name: 'email', type: 'email', value: c?.email, placeholder: 'name\u0040example.com' })}
        ${field({ label: 'Phone', name: 'phone', type: 'tel', value: c?.phone })}
        ${field({ label: 'Website', name: 'website', value: c?.website, cls: 'span-2' })}
      </div></div>
      <div class="form-section"><h3>Billing address</h3><div class="form-grid">
        ${field({ label: 'Street', name: 'b_line1', value: a.line1, cls: 'span-2' })}
        ${field({ label: 'Suite / unit', name: 'b_line2', value: a.line2, cls: 'span-2' })}
        ${field({ label: 'City', name: 'b_city', value: a.city })}
        <div class="form-grid" style="grid-template-columns:1fr 1fr">${field({ label: 'State', name: 'b_state', value: a.state })}${field({ label: 'ZIP', name: 'b_zip', value: a.zip })}</div>
      </div></div>
      <div class="form-section"><h3>Shipping address <small class="muted" style="text-transform:none;letter-spacing:0">(optional)</small></h3><div class="form-grid">
        ${field({ label: 'Street', name: 's_line1', value: s.line1, cls: 'span-2' })}
        ${field({ label: 'City', name: 's_city', value: s.city })}
        <div class="form-grid" style="grid-template-columns:1fr 1fr">${field({ label: 'State', name: 's_state', value: s.state })}${field({ label: 'ZIP', name: 's_zip', value: s.zip })}</div>
      </div></div>
      <div class="form-section"><h3>Billing preferences</h3><div class="form-grid">
        ${field({ label: 'Payment terms', name: 'terms', type: 'select', options: TERMS.map((t) => [t[0], t[1]]), value: c?.terms || store.profile().invoiceDefaults?.terms || 'net30' })}
        ${field({ label: 'Sales tax rate', name: 'taxRateId', type: 'select', options: taxRateOptions(), value: c?.taxRateId || '', placeholder: 'Default rate' })}
        ${field({ label: 'Charge sales tax to this customer', name: 'taxable', type: 'checkbox', value: c ? c.taxable !== false : true, hint: 'Turn off for tax-exempt or out-of-state customers' })}
        ${field({ label: 'Notes', name: 'notes', type: 'textarea', value: c?.notes, cls: 'span-2', rows: 3 })}
      </div></div>
      <div class="form-section"><div class="form-actions" style="border:0;margin:0;padding:0">${button('Cancel', { kind: 'ghost', href: c ? `#/customers/${id}` : '#/customers' })}${button(c ? 'Save changes' : 'Create customer', { kind: 'primary', act: 'save', iconName: 'check' })}</div></div>
    </div>`);
  const off = on(el, 'click', '[data-act=save]', () => {
    const f = readForm(el);
    if (!f.name.trim()) { toast('Name is required', { kind: 'warn' }); return; }
    if (f.email && !/.+@.+\..+/.test(f.email)) { toast('That email address looks invalid', { kind: 'warn' }); return; }
    const rec = {
      name: f.name.trim(), company: f.company.trim(), email: f.email.trim(), phone: f.phone.trim(), website: f.website.trim(),
      billingAddress: { line1: f.b_line1, line2: f.b_line2, city: f.b_city, state: f.b_state, zip: f.b_zip },
      shippingAddress: f.s_line1 || f.s_city ? { line1: f.s_line1, city: f.s_city, state: f.s_state, zip: f.s_zip } : undefined,
      terms: f.terms, taxRateId: f.taxRateId || undefined, taxable: f.taxable, notes: f.notes,
    };
    const saved = c ? store.update('customers', id, rec) : store.insert('customers', { ...rec, archived: false });
    toast(c ? 'Customer updated' : 'Customer created');
    ctx.navigate(`#/customers/${saved.id}`);
  });
  return off;
}

// ------------------------------------------------------------------ detail
const DETAIL_TABS = [['overview', 'Overview'], ['transactions', 'Transactions'], ['statement', 'Statement'], ['projects', 'Projects'], ['notes', 'Notes']];

function transactionsOf(cid) {
  const out = [];
  const add = (col, kind, label, d, amt, status, href) => out.push({ col, kind, number: d.number || '', date: d.date, amount: amt, status, href, id: d.id });
  for (const d of store.all('invoices')) if (d.customerId === cid) add('invoices', 'Invoice', 'invoice', d, ledger.docTotals(d).total, ledger.invoiceStatus(d), `#/invoices/${d.id}`);
  for (const d of store.all('estimates')) if (d.customerId === cid) add('estimates', 'Estimate', 'estimate', d, ledger.docTotals(d).total, statusLabel('estimate', d), `#/estimates/${d.id}`);
  for (const d of store.all('payments')) if (d.customerId === cid) add('payments', 'Payment', 'payment', { ...d, number: d.ref || '' }, d.amount, ledger.isVoid(d) ? 'void' : ledger.paymentUnapplied(d) ? 'partial' : 'applied', `#/payments/${d.id}`);
  for (const d of store.all('creditNotes')) if (d.customerId === cid) add('creditNotes', 'Credit note', 'credit', d, ledger.creditNoteTotal(d), statusLabel('credit_note', d), `#/credit-notes/${d.id}`);
  for (const d of store.all('salesReceipts')) if (d.customerId === cid) add('salesReceipts', 'Sales receipt', 'receipt', d, ledger.docTotals(d).total, d.void ? 'void' : 'paid', `#/sales-receipts/${d.id}`);
  return out;
}

function detail(host, ctx, id) {
  const el = mountRoot(host);
  if (!store.find('customers', id)) { el.innerHTML = String(emptyState({ title: 'Customer not found', action: button('All customers', { href: '#/customers' }) })); return; }
  const tab = DETAIL_TABS.some((t) => t[0] === ctx.query.tab) ? ctx.query.tab : 'overview';
  const offs = [];
  let cleanup = () => {};
  function draw() {
    cleanup(); cleanup = () => {};
    const c = store.find('customers', id); if (!c) return;
    ctx.setTitle(c.name);
    const st = statsOf(id);
    el.innerHTML = String(html`
      ${pageHeader({ title: html`<span class="cust-head"><span class="cust-av">${(c.name || '?').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase()}</span><span>${c.name}${c.archived ? html` ${badge('void', 'Archived')}` : ''}</span></span>`, subtitle: [c.company, c.email, c.phone].filter(Boolean).join(' · ') || 'No contact details yet', back: '#/customers',
        actions: html`${button('Edit', { href: `#/customers/${id}/edit`, iconName: 'edit' })}${button('New estimate', { href: `#/estimates/new?customer=${id}`, iconName: 'clipboard' })}${button('Receive payment', { href: `#/payments/new?customer=${id}`, iconName: 'credit-card' })}${button('New invoice', { kind: 'primary', href: `#/invoices/new?customer=${id}`, iconName: 'plus' })}${button('More', { act: 'more', iconName: 'more' })}` })}
      <div class="tabs-scroll">${tabs(DETAIL_TABS.map(([i, l]) => ({ id: i, label: l })), tab, (t) => `#/customers/${id}?tab=${t}`)}</div>
      <div id="pane"></div>`);
    const pane = el.querySelector('#pane');
    if (tab === 'overview') overview(pane, c, st);
    else if (tab === 'transactions') cleanup = transactions(pane);
    else if (tab === 'statement') statement(pane, c);
    else if (tab === 'projects') projects(pane, c);
    else notes(pane, c);
  }

  function overview(pane, c, st) {
    const a = c.billingAddress || {};
    const recent = transactionsOf(id).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 6);
    pane.innerHTML = String(html`
      <div class="sales-kpis">
        ${kpi({ label: 'Open balance', value: fmtMoney(st.balance), sub: `${st.open.length} open invoice${st.open.length === 1 ? '' : 's'}` })}
        ${kpi({ label: 'Overdue', value: fmtMoney(st.overdue), tone: st.overdue ? 'danger' : undefined })}
        ${kpi({ label: 'Lifetime sales', value: fmtMoney(st.lifetime) })}
        ${kpi({ label: 'Avg. days to pay', value: st.avgDays == null ? '—' : String(st.avgDays), sub: st.avgDays == null ? 'No paid invoices yet' : 'From invoice date' })}
      </div>
      <div class="grid grid-main-side">
        <div class="stack">
          <div class="card"><div class="card-head"><h2>Open invoices</h2><a class="btn btn-ghost btn-sm" href="#/invoices?customer=${id}">View all</a></div>
            ${st.open.length ? html`<div class="table-scroll"><table class="table"><thead><tr><th>Invoice</th><th>Due</th><th class="a-right">Balance</th><th></th></tr></thead><tbody>
              ${st.open.map((i) => html`<tr><td><a class="inv-link" href="#/invoices/${i.id}">${i.number}</a></td><td>${fmtDate(i.dueDate)} ${badge(ledger.invoiceStatus(i))}</td><td class="a-right num">${fmtMoney(ledger.invoiceBalance(i))}</td><td class="a-right"><button class="btn btn-secondary btn-sm" data-pay="${i.id}">Record payment</button></td></tr>`)}</tbody></table></div>` : html`<div class="empty-mini">Nothing owed. Nice.</div>`}</div>
          <div class="card"><div class="card-head"><h2>Recent activity</h2></div>
            ${recent.length ? html`<ul class="list-plain" style="padding:0 18px">${recent.map((r) => html`<li class="list-row"><div class="grow"><a href="${r.href}">${r.kind} ${r.number}</a><div class="hint">${fmtDate(r.date)}</div></div>${badge(r.status)}<span class="num">${fmtMoney(r.amount)}</span></li>`)}</ul>` : html`<div class="empty-mini">No activity yet.</div>`}</div>
        </div>
        <div class="card card-pad"><div class="section-title">Details</div><dl class="dl" style="grid-template-columns:100px 1fr">
          <dt>Email</dt><dd>${c.email || '—'}</dd><dt>Phone</dt><dd>${c.phone || '—'}</dd><dt>Website</dt><dd>${c.website || '—'}</dd>
          <dt>Billing</dt><dd>${[a.line1, a.line2, [a.city, a.state, a.zip].filter(Boolean).join(' ')].filter(Boolean).map((l) => html`${l}<br>`)}${a.line1 || a.city ? '' : '—'}</dd>
          <dt>Terms</dt><dd>${TERMS.find((t) => t[0] === c.terms)?.[1] || c.terms || '—'}</dd><dt>Sales tax</dt><dd>${c.taxable === false ? 'Exempt' : 'Charged'}</dd><dt>Portal views</dt><dd>${c.portalViews || 0}</dd></dl></div>
      </div>`);
    pane.addEventListener('click', (e) => { const b = e.target.closest('[data-pay]'); if (b) recordPaymentModal(store.find('invoices', b.dataset.pay), draw); });
  }

  function transactions(pane) {
    const all = transactionsOf(id);
    let type = '';
    pane.innerHTML = '<div class="filters"><select id="tt" aria-label="Type"><option value="">All types</option>' + ['Invoice', 'Estimate', 'Payment', 'Credit note', 'Sales receipt'].map((t) => `<option>${t}</option>`).join('') + '</select></div><div id="tbl"></div>';
    const table = mountTable(pane.querySelector('#tbl'), {
      rows: all.map((r) => ({ ...r, id: r.id })), search: (r) => `${r.kind} ${r.number} ${r.status}`, exportName: 'customer-transactions', defaultSort: { key: 'date', dir: 'desc' }, rowHref: (r) => r.href,
      columns: [
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
        { key: 'kind', label: 'Type' },
        { key: 'number', label: 'Number', render: (r) => html`<a class="inv-link" href="${r.href}">${r.number || '—'}</a>` },
        { key: 'status', label: 'Status', render: (r) => badge(r.status) },
        { key: 'amount', label: 'Amount', align: 'right', render: (r) => html`<span class="num">${fmtMoney(r.amount)}</span>`, csv: (r) => (r.amount / 100).toFixed(2) },
      ],
      empty: emptyState({ title: 'No transactions yet', text: 'Invoices, payments and estimates for this customer show up here.', iconName: 'list' }),
    });
    pane.querySelector('#tt').addEventListener('change', (e) => { type = e.target.value; table.update(all.filter((r) => !type || r.kind === type)); });
    return () => table.destroy();
  }

  function statement(pane, c) {
    const fy = store.profile();
    pane.innerHTML = String(html`<div class="row-between mb"><div class="row">${rangeControl({ preset: 'this_year' })}</div><div class="row">${button('Email statement', { act: 'email', iconName: 'mail' })}${button('Print / PDF', { kind: 'primary', act: 'print', iconName: 'printer' })}</div></div><div class="doc-wrap" id="stmt"></div>`);
    let r = presetRange('this_year');
    const redraw = () => { pane.querySelector('#stmt').innerHTML = renderStatement(id, r.from, r.to); };
    redraw();
    bindRange(pane, (x) => { r = x; redraw(); });
    pane.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'print') printHTML(`Statement ${c.name}`, renderStatement(id, r.from, r.to));
      if (b.dataset.act === 'email') openEmailModal({ mode: 'statement', customerId: id });
    });
    void fy;
  }

  function projects(pane, c) {
    const list = store.all('projects').filter((p) => p.customerId === id);
    pane.innerHTML = String(html`${list.length ? html`<div class="grid grid-3">${list.map((p) => {
      const unbilled = store.all('timeEntries').filter((t) => t.projectId === p.id && t.billable !== false && !t.invoiceId);
      const hrs = sum(unbilled, (t) => t.minutes) / 60;
      return html`<div class="card card-pad"><div class="row-between"><b>${p.name}</b>${badge(p.status === 'active' ? 'active' : 'closed', p.status)}</div><p class="muted" style="margin:6px 0">${p.billing === 'fixed' ? `Fixed fee · ${fmtMoney(p.budget || 0)}` : `Hourly · ${fmtMoney(p.rate || 0)}/hr`}</p><div class="hint">${hrs.toFixed(1)} unbilled hours</div><div class="row mt">${button('Invoice', { size: 'sm', href: `#/invoices/new?customer=${id}&project=${p.id}` })}${button('Open', { size: 'sm', kind: 'ghost', href: `#/projects/${p.id}` })}</div></div>`;
    })}</div>` : emptyState({ title: 'No projects for this customer', text: 'Projects group time, expenses and invoices for a job.', action: button('Go to projects', { href: '#/projects' }), iconName: 'briefcase' })}`);
    void c;
  }

  function notes(pane, c) {
    pane.innerHTML = String(html`<div class="card card-pad" style="max-width:760px">${field({ label: 'Private notes', name: 'notes', type: 'textarea', value: c.notes, rows: 8, hint: 'Only you can see these.', cls: 'notes-area' })}<div class="form-actions">${button('Save notes', { kind: 'primary', act: 'save', iconName: 'check' })}</div></div>`);
    pane.querySelector('[data-act=save]').addEventListener('click', () => { store.update('customers', id, { notes: pane.querySelector('[name=notes]').value }); toast('Notes saved'); });
  }

  draw();
  offs.push(on(el, 'click', '[data-act=more]', (e, btn) => {
    const c = store.find('customers', id);
    menu(btn, [
      { label: 'New sales receipt', iconName: 'receipt', onClick: () => ctx.navigate(`#/sales-receipts/new?customer=${id}`) },
      { label: 'New credit note', iconName: 'file-minus', onClick: () => ctx.navigate(`#/credit-notes/new?customer=${id}`) },
      { label: 'Email statement', iconName: 'mail', onClick: () => ctx.navigate(`#/customers/${id}?tab=statement`) },
      { divider: true },
      { label: c.archived ? 'Restore customer' : 'Archive customer', iconName: 'inbox', onClick: () => { store.update('customers', id, { archived: !c.archived }); toast(c.archived ? 'Customer restored' : 'Customer archived', { kind: 'info' }); draw(); } },
      { label: 'Delete customer', iconName: 'trash', danger: true, onClick: async () => {
        if (hasTransactions(id)) { toast('This customer has transactions. Archive them instead.', { kind: 'warn' }); return; }
        if (await confirmDialog({ title: `Delete ${c.name}?`, text: 'This permanently removes the customer.', confirmLabel: 'Delete', danger: true })) { store.remove('customers', id); toast('Customer deleted', { kind: 'info' }); ctx.navigate('#/customers'); }
      } },
    ]);
  }));
  return () => { cleanup(); offs.forEach((o) => o()); };
}
