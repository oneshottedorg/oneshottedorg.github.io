// Journal entries (manual, adjusting, reversing) and the General Ledger view of every posting.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, on, money, badge, pageHeader, tabs, emptyState, button, field, options, readForm, mountTable, openModal, confirmDialog, toast, assertUnlocked, accountOptions, customerOptions, vendorOptions, rangeControl, bindRange, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, sum, toCents, toCSV, download, presetRange } from '../../core/util.js';
import { ensureStyle, docRoute, COL_LABEL } from '../banking/banking.js';

const CSS = `.je-out{color:var(--danger);font-weight:600}.je-ok{color:var(--ok);font-weight:600}
.je-lines .col-num{width:130px}@media (min-width:641px){.je-lines select[data-k=accountId]{min-width:230px}.je-lines select[data-k=contact]{min-width:150px}}.je-lines td{min-width:0}.money-input{min-width:0}.money-input input{min-width:0;width:100%}.je-lines td>*{min-width:0;max-width:100%}.je-lines select,.je-lines input{min-width:0}
.gl-acct{margin-bottom:16px}.gl-acct h3{display:flex;justify-content:space-between;gap:8px;padding:10px 14px;background:var(--surface-2);border-bottom:1px solid var(--line);font-size:14px}
.gl-acct h3 span.num{font-weight:500;color:var(--muted);font-size:12.5px}
.gl-t{width:100%;border-collapse:collapse;font-size:13px}.gl-t td{padding:6px 14px;border-bottom:1px solid var(--line)}.gl-t td.n{text-align:right;font-family:var(--font-mono);font-variant-numeric:tabular-nums;white-space:nowrap}
.gl-t tr.drill{cursor:pointer}.gl-t tr.drill:hover td{background:var(--surface-2)}.gl-t tr.bf td,.gl-t tr.tot td{font-weight:600;background:var(--surface-2)}
@media (max-width:640px){.gl-t td.hs{display:none}}`;
const totalOf = (je) => sum(je.lines || [], (l) => l.debit || 0);
const contactVal = (l) => (l.contactId ? `${l.contactType}:${l.contactId}` : '');
const contactName = (l) => (l.contactType === 'customer' ? store.find('customers', l.contactId)?.name : l.contactType === 'vendor' ? store.find('vendors', l.contactId)?.name : '') || '';

export default {
  title: 'Journal entries',
  async render(el, ctx) {
    ensureStyle('journal', CSS);
    const [p0, p1] = ctx.params;
    if (p0 === 'new') return editor(el, ctx, null);
    if (p0 && p1 === 'edit') { const je = store.find('journalEntries', p0); if (!je) return notFound(el); return editor(el, ctx, je); }
    if (p0) { const je = store.find('journalEntries', p0); if (!je) return notFound(el); return view(el, ctx, je); }
    return list(el, ctx);
  },
};
const notFound = (el) => { el.innerHTML = String(emptyState({ title: 'Journal entry not found', action: button('All entries', { href: '#/journal' }) })); };

// ---------------------------------------------------------------- list + general ledger
function list(el, ctx) {
  const offs = []; let tbl; const mode = ctx.query.view === 'gl' ? 'gl' : 'list';
  const gl = { preset: 'this_year', from: presetRange('this_year').from, to: presetRange('this_year').to, basis: store.profile().basis === 'cash' ? 'cash' : 'accrual', acct: '' };
  const head = () => pageHeader({ title: mode === 'gl' ? 'General ledger' : 'Journal entries', eyebrow: 'Accounting', subtitle: mode === 'gl' ? 'Every posting in your books, grouped by account. Click a line to open its source.' : 'Manual and adjusting entries. Everything else posts automatically from its source document.', actions: button('New journal entry', { kind: 'primary', iconName: 'plus', href: '#/journal/new' }) });
  const tabsHTML = () => tabs([{ id: 'list', label: 'Entries' }, { id: 'gl', label: 'General ledger' }], mode, (id) => (id === 'gl' ? '#/journal?view=gl' : '#/journal'));

  function drawList() {
    el.innerHTML = String(html`${head()}${tabsHTML()}<div id="je-t"></div>`);
    tbl = mountTable(el.querySelector('#je-t'), {
      rows: store.all('journalEntries'), pageSize: 25, defaultSort: { key: 'date', dir: 'desc' }, exportName: 'journal-entries', rowHref: (j) => `#/journal/${j.id}`,
      search: (j) => `${j.number} ${j.memo || ''} ${(j.lines || []).map((l) => ledger.accountName(l.accountId)).join(' ')}`,
      empty: html`<div class="empty-mini">No journal entries yet. Use them for depreciation, accruals, corrections and opening balances.</div>`,
      columns: [
        { key: 'number', label: 'No.', render: (j) => html`<span class="cell-main">${j.number || '—'}</span>` },
        { key: 'date', label: 'Date', render: (j) => fmtDate(j.date), csv: (j) => j.date },
        { key: 'memo', label: 'Memo', render: (j) => html`${j.memo || ''}${j.adjusting ? html` <span class="chip">adjusting</span>` : ''}${j.void ? html` ${badge('void')}` : ''}${j.reversesId ? html` <span class="chip">reversal</span>` : ''}` , csv: (j) => j.memo },
        { key: 'lines', label: 'Lines', align: 'right', hideSm: true, sort: (j) => j.lines.length, render: (j) => j.lines.length },
        { key: 'total', label: 'Amount', align: 'right', sort: totalOf, render: (j) => money(totalOf(j)), csv: (j) => totalOf(j) / 100 },
      ],
    });
  }

  function glData() {
    const accts = new Map(store.all('accounts').map((a) => [a.id, a]));
    const by = new Map();
    for (const l of ledger.postings({ basis: gl.basis })) {
      if (gl.acct && l.accountId !== gl.acct) continue;
      if (l.date > gl.to) continue;
      let g = by.get(l.accountId); if (!g) { g = { bf: 0, rows: [] }; by.set(l.accountId, g); }
      if (l.date < gl.from) g.bf += l.amount; else g.rows.push(l);
    }
    return [...by.entries()].map(([id, g]) => ({ a: accts.get(id), ...g })).filter((g) => g.a && (g.rows.length || (g.bf && g.a.type !== 'income' && g.a.type !== 'expense'))).sort((x, y) => (x.a.number || '').localeCompare(y.a.number || ''));
  }
  function drawGL() {
    const groups = glData();
    el.innerHTML = String(html`${head()}${tabsHTML()}
      <div class="filters">${rangeControl({ preset: gl.preset, from: gl.from, to: gl.to })}<select data-basis aria-label="Basis"><option value="accrual" ${gl.basis === 'accrual' ? raw('selected') : ''}>Accrual</option><option value="cash" ${gl.basis === 'cash' ? raw('selected') : ''}>Cash</option></select>
        <select data-acct aria-label="Account"><option value="">All accounts</option>${raw(options(accountOptions({ includeArchived: true }), gl.acct))}</select><button class="btn btn-secondary btn-sm" data-csv>${raw(icon('download', 14))}<span>CSV</span></button></div>
      ${groups.length ? groups.map((g) => {
        const sgn = ledger.isDebitNormal(g.a) ? 1 : -1; let run = g.bf * sgn; const d = sum(g.rows, (r) => r.debit), c = sum(g.rows, (r) => r.credit);
        return html`<section class="card gl-acct"><h3><span>${g.a.number} · ${g.a.name}</span><span class="num">${g.rows.length} lines</span></h3><div class="table-scroll"><table class="gl-t"><tbody>
          <tr class="bf"><td colspan="3">Balance forward</td><td class="n hs"></td><td class="n hs"></td><td class="n">${raw(fmtMoney(g.bf * sgn))}</td></tr>
          ${g.rows.map((r) => { run += r.amount * sgn; return html`<tr class="drill" data-href="${docRoute(r.col, r.docId)}"><td style="white-space:nowrap">${fmtDate(r.date, 'short')}</td><td>${r.label}</td><td class="hs muted">${r.memo || ''}</td><td class="n hs">${r.debit ? raw(fmtMoney(r.debit)) : ''}</td><td class="n hs">${r.credit ? raw(fmtMoney(r.credit)) : ''}</td><td class="n">${raw(fmtMoney(run))}</td></tr>`; })}
          <tr class="tot"><td colspan="3">Total · ending balance</td><td class="n hs">${raw(fmtMoney(d))}</td><td class="n hs">${raw(fmtMoney(c))}</td><td class="n">${raw(fmtMoney(run))}</td></tr></tbody></table></div></section>`;
      }) : emptyState({ title: 'No postings in this range', text: 'Try a wider date range.' })}`);
    bindRange(el, (r) => { gl.preset = r.preset; gl.from = r.from === '1900-01-01' ? '1900-01-01' : r.from; gl.to = r.to; drawGL(); });
  }
  offs.push(on(el, 'change', '[data-basis]', (e, t) => { gl.basis = t.value; drawGL(); }));
  offs.push(on(el, 'change', '[data-acct]', (e, t) => { gl.acct = t.value; drawGL(); }));
  offs.push(on(el, 'click', 'tr.drill', (e, tr) => ctx.navigate(tr.dataset.href)));
  offs.push(on(el, 'click', '[data-csv]', () => {
    const rows = [['Account', 'Date', 'Source', 'Memo', 'Debit', 'Credit']];
    for (const g of glData()) for (const r of g.rows) rows.push([`${g.a.number} ${g.a.name}`, r.date, r.label, r.memo || '', r.debit / 100, r.credit / 100]);
    download(`general-ledger-${todayISO()}.csv`, toCSV(rows), 'text/csv');
  }));
  const draw = () => { tbl?.destroy?.(); mode === 'gl' ? drawGL() : drawList(); };
  ctx.onChange(draw); draw();
  return () => { offs.forEach((o) => o()); tbl?.destroy?.(); };
}

// ---------------------------------------------------------------- detail view
function view(el, ctx, je0) {
  const offs = [];
  const draw = () => {
    const je = store.find('journalEntries', je0.id); if (!je) { ctx.navigate('#/journal'); return; }
    ctx.setTitle(je.number || 'Journal entry');
    const d = sum(je.lines, (l) => l.debit), c = sum(je.lines, (l) => l.credit);
    const rev = je.reversesId ? store.find('journalEntries', je.reversesId) : null; const revBy = je.reversedById ? store.find('journalEntries', je.reversedById) : null;
    el.innerHTML = String(html`${pageHeader({ title: je.number || 'Journal entry', back: '#/journal', eyebrow: `Journal entry${je.adjusting ? ' · adjusting' : ''}`, subtitle: `${fmtDate(je.date)}${je.void ? ' · VOID' : ''}`,
      actions: html`${button('Edit', { href: `#/journal/${je.id}/edit`, iconName: 'edit' })}${button('Reverse', { act: 'reverse', iconName: 'refresh' })}${button('Duplicate', { act: 'dup', iconName: 'copy' })}${!je.void ? button('Void', { act: 'void' }) : ''}${button('Delete', { act: 'delete', iconName: 'trash' })}` })}
      ${rev ? html`<div class="callout mb">${raw(icon('info', 16))}<div>Reverses <a href="#/journal/${rev.id}">${rev.number}</a>.</div></div>` : ''}${revBy ? html`<div class="callout mb">${raw(icon('info', 16))}<div>Reversed by <a href="#/journal/${revBy.id}">${revBy.number}</a>.</div></div>` : ''}
      <div class="card"><div class="card-body">${je.memo ? html`<p><b>Memo:</b> ${je.memo}</p>` : ''}<div class="table-scroll"><table class="table"><thead><tr><th>Account</th><th class="hide-sm">Memo</th><th class="hide-sm">Name</th><th class="a-right">Debit</th><th class="a-right">Credit</th></tr></thead><tbody>
        ${je.lines.map((l) => html`<tr><td><a href="#/accounts/${l.accountId}">${ledger.accountLabel(ledger.account(l.accountId))}</a></td><td class="hide-sm">${l.memo || ''}</td><td class="hide-sm">${contactName(l)}</td><td class="a-right">${l.debit ? money(l.debit) : ''}</td><td class="a-right">${l.credit ? money(l.credit) : ''}</td></tr>`)}
        </tbody><tfoot><tr><td colspan="1">Total</td><td class="hide-sm"></td><td class="hide-sm"></td><td class="a-right">${money(d)}</td><td class="a-right">${money(c)}</td></tr></tfoot></table></div></div></div>`);
  };
  offs.push(on(el, 'click', '[data-act]', async (e, b) => {
    const je = store.find('journalEntries', je0.id); const act = b.dataset.act;
    if (act === 'dup') ctx.navigate(`#/journal/new?copy=${je.id}`);
    else if (act === 'reverse') {
      openModal({ title: `Reverse ${je.number}`, size: 'sm', body: html`<p class="muted small">Creates a new entry with debits and credits swapped. Typical for accruals that unwind next period.</p>${field({ label: 'Reversal date', name: 'date', type: 'date', value: todayISO() })}`,
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Create reversal', kind: 'primary', onClick: (root) => {
          const f = readForm(root); if (!f.date || !assertUnlocked(f.date)) return false; let r;
          store.transact(() => {
            r = store.insert('journalEntries', { number: store.nextNumber('journal'), date: f.date, memo: `Reversal of ${je.number}${je.memo ? ' · ' + je.memo : ''}`, adjusting: !!je.adjusting, reversesId: je.id, lines: je.lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })) }, { summary: `Reversal of ${je.number}` });
            store.update('journalEntries', je.id, { reversedById: r.id }, { silent: true });
          });
          toast('Reversing entry created.'); ctx.navigate(`#/journal/${r.id}`); return undefined;
        } }] });
    } else if (act === 'void') {
      if (!assertUnlocked(je.date)) return;
      if (await confirmDialog({ title: `Void ${je.number}?`, text: 'The entry stays on file but stops posting to the ledger.', confirmLabel: 'Void' })) { store.update('journalEntries', je.id, { void: true }); toast('Voided.', { kind: 'info' }); }
    } else if (act === 'delete') {
      if (!assertUnlocked(je.date)) return;
      if (store.all('reconciliations').some((r) => r.adjustmentJeId === je.id)) { toast('This entry is a reconciliation adjustment. Undo the reconciliation to remove it.', { kind: 'warn', ms: 4200 }); return; }
      if (!(await confirmDialog({ title: `Delete ${je.number}?`, text: 'This permanently removes the entry from the ledger.', confirmLabel: 'Delete', danger: true }))) return;
      const copy = JSON.parse(JSON.stringify(je)); store.remove('journalEntries', je.id);
      toast('Entry deleted.', { kind: 'info', action: { label: 'Undo', onClick: () => store.insert('journalEntries', copy) } }); ctx.navigate('#/journal');
    }
  }));
  ctx.onChange(draw); draw();
  return () => offs.forEach((o) => o());
}

// ---------------------------------------------------------------- editor
function editor(el, ctx, je) {
  const offs = [];
  const listen = (t, f) => { el.addEventListener(t, f); offs.push(() => el.removeEventListener(t, f)); };
  const copy = ctx.query.copy ? store.find('journalEntries', ctx.query.copy) : null;
  const src = je || copy;
  const st = { lines: (src?.lines || [{}, {}]).map((l) => ({ accountId: l.accountId || '', debit: l.debit || 0, credit: l.credit || 0, memo: l.memo || '', contact: contactVal(l) })), };
  while (st.lines.length < 2) st.lines.push({ accountId: '', debit: 0, credit: 0, memo: '', contact: '' });
  const accOpts = () => accountOptions({ includeArchived: false });
  const contacts = () => [...customerOptions().map(([v, l]) => ({ value: `customer:${v}`, label: l, group: 'Customers' })), ...vendorOptions().map(([v, l]) => ({ value: `vendor:${v}`, label: l, group: 'Vendors' }))];
  const mi = (k, v, i, lbl) => `<div class="money-input"><span>$</span><input data-k="${k}" data-money="1" inputmode="decimal" value="${v ? (v / 100).toFixed(2) : ''}" placeholder="0.00" aria-label="${lbl}"></div>`;
  function rowsHTML() {
    return st.lines.map((l, i) => `<tr data-i="${i}"><td class="wide"><select data-k="accountId" aria-label="Account"><option value="">Choose account…</option>${options(accOpts(), l.accountId)}</select></td><td class="col-num">${mi('debit', l.debit, i, 'Debit')}</td><td class="col-num">${mi('credit', l.credit, i, 'Credit')}</td><td class="wide"><input type="text" data-k="memo" value="${esc(l.memo)}" placeholder="Line memo" aria-label="Memo"></td><td class="wide"><select data-k="contact" aria-label="Name"><option value="">Name (optional)</option>${options(contacts(), l.contact)}</select></td><td class="col-x"><button type="button" class="icon-btn" data-del="${i}" aria-label="Remove line">${icon('x', 15)}</button></td></tr>`).join('');
  }
  function draw() {
    const d = je || {};
    el.innerHTML = String(html`${pageHeader({ title: je ? `Edit ${je.number}` : 'New journal entry', back: je ? `#/journal/${je.id}` : '#/journal', eyebrow: 'Accounting' })}
      <form class="stack" id="je-form" novalidate>
        <div class="card card-pad"><div class="form-grid form-grid-3">
          ${field({ label: 'Date', name: 'date', type: 'date', value: d.date || todayISO(), required: true })}
          ${field({ label: 'Entry no.', name: 'number', value: d.number || store.peekNumber('journal') })}
          ${field({ label: 'Adjusting entry', name: 'adjusting', type: 'checkbox', value: je ? !!je.adjusting : false, hint: 'Flags period-end adjustments for your accountant' })}
          ${field({ label: 'Memo', name: 'memo', value: d.memo || copy?.memo || '', cls: 'span-all' })}</div></div>
        <div class="card card-pad"><div class="table-scroll"><table class="lines-table je-lines"><thead><tr><th>Account</th><th class="col-num">Debit</th><th class="col-num">Credit</th><th>Memo</th><th>Name</th><th class="col-x"></th></tr></thead><tbody id="je-rows">${raw(rowsHTML())}</tbody></table></div>
          <div class="row-between mt"><button type="button" class="btn btn-ghost btn-sm" data-add>${raw(icon('plus', 14))}<span>Add line</span></button><div class="totals-box" style="margin:0"><ul class="stat-list"><li><span>Total debits</span><span class="num" id="je-d"></span></li><li><span>Total credits</span><span class="num" id="je-c"></span></li><li class="total"><span id="je-status"></span><span class="num" id="je-diff"></span></li></ul></div></div></div>
        <div class="form-actions" style="border:0;margin:0">${button('Cancel', { href: je ? `#/journal/${je.id}` : '#/journal', kind: 'ghost' })}<button class="btn btn-primary" type="submit" id="je-save">Save entry</button></div>
      </form>`);
    totals();
  }
  function totals() {
    const d = sum(st.lines, (l) => l.debit), c = sum(st.lines, (l) => l.credit); const diff = d - c; const bal = diff === 0 && d > 0;
    el.querySelector('#je-d').textContent = fmtMoney(d); el.querySelector('#je-c').textContent = fmtMoney(c);
    const s = el.querySelector('#je-status'); s.textContent = bal ? 'Balanced' : diff === 0 ? 'Enter amounts' : 'Out of balance'; s.className = bal ? 'je-ok' : diff ? 'je-out' : '';
    el.querySelector('#je-diff').textContent = diff ? fmtMoney(Math.abs(diff)) : ''; el.querySelector('#je-save').disabled = !bal;
  }
  const rowsEl = () => el.querySelector('#je-rows');
  const upd = (e) => {
    const t = e.target; const tr = t.closest('tr[data-i]'); if (!tr || !t.dataset.k) return; const l = st.lines[Number(tr.dataset.i)];
    if (t.dataset.k === 'debit' || t.dataset.k === 'credit') {
      l[t.dataset.k] = toCents(t.value);
      if (e.type === 'change' && l[t.dataset.k]) { const o = t.dataset.k === 'debit' ? 'credit' : 'debit'; l[o] = 0; tr.querySelector(`[data-k=${o}]`).value = ''; }
    } else l[t.dataset.k] = t.value;
    totals();
  };
  listen('input', upd); listen('change', upd);
  offs.push(on(el, 'click', '[data-add]', () => { const d = sum(st.lines, (l) => l.debit) - sum(st.lines, (l) => l.credit); st.lines.push({ accountId: '', debit: d < 0 ? -d : 0, credit: d > 0 ? d : 0, memo: '', contact: '' }); rowsEl().innerHTML = rowsHTML(); totals(); }));
  offs.push(on(el, 'click', '[data-del]', (e, b) => { if (st.lines.length <= 2) { toast('An entry needs at least two lines.', { kind: 'warn' }); return; } st.lines.splice(Number(b.dataset.del), 1); rowsEl().innerHTML = rowsHTML(); totals(); }));
  listen('submit', (e) => {
    e.preventDefault();
    const f = readForm(el.querySelector('.card'));
    const used = st.lines.filter((l) => l.debit || l.credit || l.accountId);
    if (used.some((l) => !l.accountId)) { toast('Every line with an amount needs an account.', { kind: 'warn' }); return; }
    if (sum(used, (l) => l.debit) !== sum(used, (l) => l.credit) || !sum(used, (l) => l.debit)) { toast('Debits must equal credits.', { kind: 'warn' }); return; }
    if (!f.date || !assertUnlocked(f.date) || (je && !assertUnlocked(je.date))) return;
    const rec = { date: f.date, memo: f.memo, adjusting: !!f.adjusting, lines: used.map((l) => { const [ct, cid] = l.contact ? l.contact.split(':') : [null, null]; return { accountId: l.accountId, debit: l.debit || 0, credit: l.credit || 0, memo: l.memo, ...(cid ? { contactId: cid, contactType: ct } : {}) }; }) };
    let saved;
    if (je) saved = store.update('journalEntries', je.id, { ...rec, number: f.number || je.number }, { summary: `Journal ${je.number}` });
    else { const num = f.number && f.number !== store.peekNumber('journal') ? f.number : store.nextNumber('journal'); saved = store.insert('journalEntries', { ...rec, number: num }, { summary: `Journal ${num}` }); }
    toast('Journal entry saved.'); ctx.navigate(`#/journal/${saved.id}`);
  });
  draw();
  return () => offs.forEach((o) => o());
}
