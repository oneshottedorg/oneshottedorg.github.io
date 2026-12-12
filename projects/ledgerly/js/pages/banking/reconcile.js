// Reconciliation: pick an account, enter the statement, tick off cleared items until the difference is zero.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, money, badge, pageHeader, emptyState, button, field, readForm, mountTable, confirmDialog, toast, assertUnlocked, printHTML, icon, kpi } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, endOfMonth, addMonths, sum } from '../../core/util.js';
import { ensureStyle, feedAccounts, reconState, docRoute, COL_LABEL } from './banking.js';

const CSS = `
.rc-sum{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:0;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);overflow:hidden;margin-bottom:16px;box-shadow:var(--shadow-sm)}
.rc-sum>div{padding:12px 14px;border-right:1px solid var(--line);min-width:0}
.rc-sum>div:last-child{border-right:0}
.rc-sum small{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:600}
.rc-sum b{display:block;font:600 18px/1.3 var(--font-display);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rc-sum .diff.ok{background:var(--ok-soft)} .rc-sum .diff.ok b{color:var(--ok)}
.rc-sum .diff.bad{background:var(--danger-soft)} .rc-sum .diff.bad b{color:var(--danger)}
.rc-setup{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:12px;align-items:end;padding:16px 18px;margin-bottom:16px}
.rc-panels{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
.rc-panel .card-head{background:var(--surface-2);border-radius:10px 10px 0 0}
.rc-list{max-height:560px;overflow:auto}
.rc-item{display:grid;grid-template-columns:26px 62px minmax(0,1fr) auto;gap:8px;align-items:center;padding:8px 14px;border-bottom:1px solid var(--line);cursor:pointer;font-size:13.5px}
.rc-item:last-child{border-bottom:0}.rc-item:hover{background:var(--surface-2)}
.rc-item.on{background:var(--accent-soft)}
.rc-item .d{color:var(--muted);font-size:12.5px}
.rc-item .t{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rc-item .t small{display:block;color:var(--muted);font-size:11.5px;overflow:hidden;text-overflow:ellipsis}
.rc-item a.lnk{color:inherit}
.rc-actions{position:sticky;bottom:0;z-index:5;display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap;padding:12px 16px;margin-top:16px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow)}
@media (max-width:900px){.rc-sum{grid-template-columns:repeat(2,minmax(0,1fr))}.rc-sum>div{border-bottom:1px solid var(--line)}.rc-panels{grid-template-columns:1fr}.rc-setup{grid-template-columns:1fr}}
`;

export function reportHTML(rec) {
  const a = ledger.account(rec.accountId); const sgn = ledger.isDebitNormal(a) ? 1 : -1; const card = a?.subtype === 'credit_card';
  const p = store.profile();
  const reg = ledger.bankRegister(rec.accountId);
  const cleared = new Set(rec.clearedKeys || []);
  const earlier = new Set();
  for (const r of store.where('reconciliations', (x) => x.accountId === rec.accountId && x.status === 'done' && x.id !== rec.id && (x.completedAt || 0) < (rec.completedAt || Infinity))) (r.clearedKeys || []).forEach((k) => earlier.add(k));
  const items = reg.filter((r) => cleared.has(r.key));
  const dep = items.filter((r) => r.amount > 0); const pay = items.filter((r) => r.amount < 0);
  const outstanding = reg.filter((r) => r.date <= rec.statementDate && !cleared.has(r.key) && !earlier.has(r.key));
  const after = reg.filter((r) => r.date > rec.statementDate && !cleared.has(r.key));
  const registerBal = reg.filter((r) => r.date <= rec.statementDate).reduce((s, r) => s + r.amount * sgn, 0);
  const outSum = sum(outstanding, (r) => r.amount * sgn);
  const rows = (list) => list.map((r) => `<tr><td>${fmtDate(r.date, 'short')}</td><td>${COL_LABEL[r.col] || r.col} ${r.label && r.label !== COL_LABEL[r.col] ? '· ' + escapeH(r.label) : ''}${r.memo ? ' · ' + escapeH(r.memo) : ''}</td><td>${fmtMoney(r.amount)}</td></tr>`).join('') || '<tr><td colspan="3" style="text-align:left;color:#888">None</td></tr>';
  const sec = (title, list) => `<tr class="group"><td colspan="3">${title} · ${list.length} item${list.length === 1 ? '' : 's'} · ${fmtMoney(sum(list, (r) => r.amount))}</td></tr>${rows(list)}`;
  return `<div class="report"><div class="report-head"><h2>Reconciliation report</h2><div class="muted">${escapeH(p.businessName || '')}<br>${escapeH(a?.name || '')} · Statement ending ${fmtDate(rec.statementDate)}${rec.completedAt ? '<br>Reconciled ' + new Date(rec.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '<br>In progress'}</div></div>
  <table class="report-table"><thead><tr><th>Summary</th><th></th><th>Amount</th></tr></thead><tbody>
  <tr><td>Beginning balance</td><td></td><td>${fmtMoney(rec.beginningBalance || 0)}</td></tr>
  <tr class="indent"><td>${card ? 'Payments and credits' : 'Deposits and other credits'} cleared (${dep.length})</td><td></td><td>${fmtMoney(sum(dep, (r) => r.amount * sgn))}</td></tr>
  <tr class="indent"><td>${card ? 'Purchases and charges' : 'Checks and payments'} cleared (${pay.length})</td><td></td><td>${fmtMoney(sum(pay, (r) => r.amount * sgn))}</td></tr>
  <tr class="subtotal"><td>Cleared balance</td><td></td><td>${fmtMoney((rec.beginningBalance || 0) + sum(items, (r) => r.amount * sgn))}</td></tr>
  <tr class="total"><td>Statement ending balance</td><td></td><td>${fmtMoney(rec.statementBalance)}</td></tr>
  <tr><td>Difference</td><td></td><td>${fmtMoney(rec.statementBalance - ((rec.beginningBalance || 0) + sum(items, (r) => r.amount * sgn)))}${rec.adjustmentJeId ? ' (adjusted)' : ''}</td></tr>
  <tr class="group"><td colspan="3">Register</td></tr>
  <tr><td>Register balance as of ${fmtDate(rec.statementDate)}</td><td></td><td>${fmtMoney(registerBal)}</td></tr>
  <tr><td>Uncleared items on or before statement date (${outstanding.length})</td><td></td><td>${fmtMoney(outSum)}</td></tr>
  </tbody></table>
  <table class="report-table" style="margin-top:18px"><thead><tr><th>Date</th><th style="text-align:left">Detail</th><th>Amount</th></tr></thead><tbody>
  ${sec(card ? 'Payments and credits cleared' : 'Deposits and credits cleared', dep)}${sec(card ? 'Charges cleared' : 'Checks and payments cleared', pay)}${sec('Uncleared as of statement date', outstanding)}${sec('Entered after statement date', after)}
  </tbody></table></div>`;
}
const escapeH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export default {
  title: 'Reconcile',
  async render(el, ctx) {
    ensureStyle('reconcile', CSS);
    const offs = [];
    const [p0, p1] = ctx.params;
    if (p0 === 'report' && p1) return reportPage(el, ctx, p1);
    const accts = feedAccounts().filter((a) => a.subtype !== 'cash' || true);
    if (p0 && store.find('accounts', p0)) return worksheet(el, ctx, p0, offs);
    landing(el, ctx, accts, offs);
    return () => offs.forEach((o) => o());
  },
};

function landing(el, ctx, accts, offs) {
  const draw = () => {
    const recs = store.all('reconciliations');
    el.innerHTML = String(html`${pageHeader({ title: 'Reconcile', eyebrow: 'Banking', subtitle: 'Match your books to the bank statement, one account at a time.' })}
      ${accts.length ? html`<div class="grid grid-3 mb">${accts.map((a) => {
        const rs = reconState(a.id); const unrec = ledger.bankRegister(a.id).filter((r) => !rs.done.has(r.key)).length;
        return html`<div class="card card-pad stack" style="gap:6px">
          <div class="row-between"><strong>${a.name}</strong>${rs.inProgress ? badge('in_progress') : rs.last ? badge('done', 'Reconciled') : badge('muted', 'Never')}</div>
          <div class="muted small">${rs.last ? html`Last statement ${fmtDate(rs.last.statementDate)} · <span class="num">${raw(fmtMoney(rs.last.statementBalance))}</span>` : 'No reconciliations yet'}</div>
          <div class="muted small">${unrec} unreconciled transactions · books <span class="num">${raw(fmtMoney(ledger.balance(a.id)))}</span></div>
          <div class="row" style="margin-top:6px">${button(rs.inProgress ? 'Resume' : 'Start reconciling', { kind: 'primary', size: 'sm', href: `#/reconcile/${a.id}` })}</div></div>`;
      })}</div>` : emptyState({ title: 'No bank accounts', text: 'Add a bank or card account in the chart of accounts first.' })}
      <h2 class="section-title">Reconciliation history</h2><div id="rc-hist"></div>`);
    const latest = new Map();
    for (const r of recs.filter((x) => x.status === 'done')) { const c = latest.get(r.accountId); if (!c || (r.completedAt || 0) > (c.completedAt || 0)) latest.set(r.accountId, r); }
    mountTable(el.querySelector('#rc-hist'), {
      rows: recs, defaultSort: { key: 'statementDate', dir: 'desc' }, pageSize: 15, exportName: 'reconciliations',
      empty: html`<div class="empty-mini">No reconciliations yet. Start one above.</div>`,
      rowHref: (r) => `#/reconcile/report/${r.id}`,
      columns: [
        { key: 'statementDate', label: 'Statement date', render: (r) => fmtDate(r.statementDate) },
        { key: 'account', label: 'Account', sort: (r) => ledger.accountName(r.accountId), render: (r) => ledger.accountName(r.accountId), csv: (r) => ledger.accountName(r.accountId) },
        { key: 'statementBalance', label: 'Ending balance', align: 'right', render: (r) => money(r.statementBalance), csv: (r) => r.statementBalance / 100 },
        { key: 'n', label: 'Items', align: 'right', hideSm: true, sort: (r) => (r.clearedKeys || []).length, render: (r) => (r.clearedKeys || []).length },
        { key: 'status', label: 'Status', render: (r) => badge(r.status, r.status === 'done' ? 'Reconciled' : 'In progress') },
        { key: 'completedAt', label: 'Completed', hideSm: true, render: (r) => (r.completedAt ? new Date(r.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'), csv: false },
        { key: 'x', label: '', sort: false, csv: false, align: 'right', render: (r) => html`<a class="btn btn-ghost btn-sm" href="#/reconcile/report/${r.id}">Report</a>${r.status === 'done' && latest.get(r.accountId)?.id === r.id ? html`<button class="btn btn-ghost btn-sm" data-undo="${r.id}">Undo</button>` : r.status === 'in_progress' ? html`<button class="btn btn-ghost btn-sm" data-discard="${r.id}">Discard</button>` : ''}` },
      ],
    });
  };
  offs.push(on(el, 'click', '[data-undo]', async (e, b) => { await undoRecon(b.dataset.undo); }));
  offs.push(on(el, 'click', '[data-discard]', async (e, b) => { if (await confirmDialog({ title: 'Discard this reconciliation?', text: 'Your saved progress will be deleted.', confirmLabel: 'Discard', danger: true })) { store.remove('reconciliations', b.dataset.discard); toast('Discarded.', { kind: 'info' }); } }));
  ctx.onChange(draw); draw();
}

async function undoRecon(id) {
  const r = store.find('reconciliations', id); if (!r) return;
  if (!(await confirmDialog({ title: 'Undo this reconciliation?', text: `Statement ending ${fmtDate(r.statementDate)} will be reopened, and its ${r.adjustmentJeId ? 'adjustment entry deleted, and its ' : ''}transactions will show as unreconciled again.`, confirmLabel: 'Undo reconciliation', danger: true }))) return;
  store.transact(() => {
    if (r.adjustmentJeId) store.remove('journalEntries', r.adjustmentJeId, { summary: 'Removed reconciliation adjustment' });
    store.remove('reconciliations', id, { summary: 'Undid reconciliation' });
  });
  toast('Reconciliation undone.', { kind: 'info' });
}

function reportPage(el, ctx, id) {
  const rec = store.find('reconciliations', id);
  if (!rec) { el.innerHTML = String(emptyState({ title: 'Reconciliation not found', action: button('All reconciliations', { href: '#/reconcile' }) })); return; }
  const draw = () => {
    const r = store.find('reconciliations', id); if (!r) { ctx.navigate('#/reconcile'); return; }
    el.innerHTML = String(html`${pageHeader({ title: 'Reconciliation report', back: '#/reconcile', eyebrow: ledger.accountName(r.accountId), subtitle: `Statement ending ${fmtDate(r.statementDate)}`, actions: html`${button('Print', { iconName: 'printer', act: 'print' })}${r.status === 'in_progress' ? button('Resume', { kind: 'primary', href: `#/reconcile/${r.accountId}` }) : ''}` })}${raw(reportHTML(r))}`);
  };
  const off = on(el, 'click', '[data-act="print"]', () => { const r = store.find('reconciliations', id); printHTML('Reconciliation report', reportHTML(r)); });
  ctx.onChange(draw); draw();
  return off;
}

function worksheet(el, ctx, accId, offs) {
  const acct = ledger.account(accId); const sgn = ledger.isDebitNormal(acct) ? 1 : -1; const card = acct.subtype === 'credit_card';
  const rs0 = reconState(accId);
  const inProg = rs0.inProgress;
  const last = rs0.last;
  const st = {
    date: inProg?.statementDate || (() => { const t = todayISO(); return t; })(),
    bal: inProg?.statementBalance ?? null,
    cleared: new Set(inProg?.clearedKeys || []),
    recId: inProg?.id || null,
  };
  const beginning = () => reconState(accId).last?.statementBalance ?? 0;
  const rowsFor = () => { const rs = reconState(accId); return ledger.bankRegister(accId, { to: st.date }).filter((r) => !rs.done.has(r.key)); };
  const calc = () => {
    const rows = rowsFor(); const keys = new Set(rows.map((r) => r.key));
    const picked = rows.filter((r) => st.cleared.has(r.key));
    const dep = picked.filter((r) => r.amount > 0); const pay = picked.filter((r) => r.amount < 0);
    const clearedBal = beginning() + sum(picked, (r) => r.amount * sgn);
    const diff = (st.bal ?? 0) - clearedBal;
    return { rows, keys, picked, dep, pay, clearedBal, diff };
  };
  const itemHTML = (r) => html`<label class="rc-item ${st.cleared.has(r.key) ? 'on' : ''}"><input type="checkbox" data-k="${r.key}" ${st.cleared.has(r.key) ? raw('checked') : ''} aria-label="Cleared"><span class="d">${fmtDate(r.date, 'short')}</span><span class="t">${COL_LABEL[r.col] || r.col}${r.label && r.label !== COL_LABEL[r.col] ? ' · ' + r.label : ''}<small>${r.memo || ''}</small></span><span class="num ${r.amount < 0 ? 'neg' : ''}">${raw(fmtMoney(Math.abs(r.amount)))}</span></label>`;
  const panel = (title, list, side) => html`<div class="card rc-panel"><div class="card-head"><h3>${title} <span class="muted small">(${list.length})</span></h3><label class="check small"><input type="checkbox" data-all="${side}" ${list.length && list.every((r) => st.cleared.has(r.key)) ? raw('checked') : ''}><span>Select all</span></label></div><div class="rc-list">${list.length ? list.map(itemHTML) : html`<div class="empty-mini">Nothing to reconcile here.</div>`}</div></div>`;

  function draw(full = true) {
    const c = calc();
    const ok = st.bal != null && c.diff === 0;
    if (full) {
      const left = c.rows.filter((r) => r.amount > 0); const right = c.rows.filter((r) => r.amount < 0);
      el.innerHTML = String(html`${pageHeader({ title: `Reconcile ${acct.name}`, back: '#/reconcile', eyebrow: 'Reconcile', subtitle: last ? `Last reconciled ${fmtDate(last.statementDate)} · opening statement balance ${fmtMoney(last.statementBalance)}` : 'First reconciliation for this account.', actions: html`${button('History', { href: '#/reconcile' })}${last ? button('Undo last reconciliation', { act: 'undo-last', iconName: 'refresh' }) : ''}` })}
        <div class="card rc-setup">
          ${field({ label: 'Statement ending date', name: 'date', type: 'date', value: st.date })}
          ${field({ label: card ? 'Statement new balance (amount owed)' : 'Statement ending balance', name: 'bal', type: 'money', value: st.bal })}
          <div class="field"><label>Beginning balance</label><input type="text" readonly value="${fmtMoney(beginning())}" style="font-family:var(--font-mono);text-align:right" aria-label="Beginning balance"></div>
          <div class="muted small" style="padding-bottom:8px">${c.rows.length} transactions up to this date</div>
        </div>
        <div id="rc-sum"></div>
        ${st.bal == null ? html`<div class="callout mb">${raw(icon('info', 16))}<div>Enter the ending date and balance from your statement, then tick each transaction that appears on it. Done when the difference is $0.00.</div></div>` : ''}
        <div class="rc-panels">${panel(card ? 'Payments and credits' : 'Deposits and other credits', left, 'dep')}${panel(card ? 'Purchases and charges' : 'Checks and payments', right, 'pay')}</div>
        <div class="rc-actions"><span class="muted small" id="rc-hint"></span><span class="spacer"></span>${button('Save for later', { act: 'save' })}${button('Finish now', { kind: 'primary', act: 'finish', iconName: 'check' })}</div>`);
    }
    const sumEl = el.querySelector('#rc-sum');
    sumEl.innerHTML = String(html`<div class="rc-sum">
      <div><small>Statement balance</small><b>${raw(fmtMoney(st.bal ?? 0))}</b></div>
      <div><small>Beginning balance</small><b>${raw(fmtMoney(beginning()))}</b></div>
      <div><small>${card ? 'Payments' : 'Deposits'} cleared (${c.dep.length})</small><b>${raw(fmtMoney(sum(c.dep, (r) => r.amount * sgn)))}</b></div>
      <div><small>${card ? 'Charges' : 'Payments'} cleared (${c.pay.length})</small><b>${raw(fmtMoney(sum(c.pay, (r) => r.amount * sgn)))}</b></div>
      <div><small>Cleared balance</small><b>${raw(fmtMoney(c.clearedBal))}</b></div>
      <div class="diff ${ok ? 'ok' : st.bal == null ? '' : 'bad'}"><small>Difference</small><b>${raw(fmtMoney(c.diff))}</b></div></div>`);
    const h = el.querySelector('#rc-hint'); if (h) h.textContent = st.bal == null ? 'Enter the statement balance to begin.' : ok ? 'In balance. Ready to finish.' : `Off by ${fmtMoney(Math.abs(c.diff))}`;
    el.querySelectorAll('.rc-item').forEach((it) => it.classList.toggle('on', it.querySelector('input').checked));
  }

  const persist = (status) => {
    const c = calc();
    const base = { accountId: accId, statementDate: st.date, statementBalance: st.bal ?? 0, beginningBalance: beginning(), clearedKeys: [...st.cleared].filter((k) => c.keys.has(k)), status };
    if (st.recId && store.find('reconciliations', st.recId)) return store.update('reconciliations', st.recId, base, { summary: `Reconciliation ${status === 'done' ? 'completed' : 'saved'}: ${acct.name}` });
    const r = store.insert('reconciliations', base, { summary: `Reconciliation ${status === 'done' ? 'completed' : 'started'}: ${acct.name}` }); st.recId = r.id; return r;
  };

  offs.push(on(el, 'change', '[data-k]', (e, t) => { t.checked ? st.cleared.add(t.dataset.k) : st.cleared.delete(t.dataset.k); draw(false); const c = calc(); el.querySelectorAll('[data-all]').forEach((a) => { const list = a.dataset.all === 'dep' ? c.rows.filter((r) => r.amount > 0) : c.rows.filter((r) => r.amount < 0); a.checked = list.length > 0 && list.every((r) => st.cleared.has(r.key)); }); }));
  offs.push(on(el, 'change', '[data-all]', (e, t) => { const c = calc(); (t.dataset.all === 'dep' ? c.rows.filter((r) => r.amount > 0) : c.rows.filter((r) => r.amount < 0)).forEach((r) => (t.checked ? st.cleared.add(r.key) : st.cleared.delete(r.key))); draw(); }));
  offs.push(on(el, 'change', '[name="date"]', (e, t) => { if (t.value) { st.date = t.value; draw(); } }));
  offs.push(on(el, 'input', '[name="bal"]', (e, t) => { st.bal = readForm(t.parentElement).bal; draw(false); }));
  offs.push(on(el, 'change', '[name="bal"]', (e, t) => { st.bal = readForm(t.parentElement).bal; draw(false); }));
  offs.push(on(el, 'click', '[data-act]', async (e, b) => {
    const act = b.dataset.act;
    if (act === 'undo-last') { const l = reconState(accId).last; if (l) { await undoRecon(l.id); ctx.navigate(`#/reconcile/${accId}`); draw(); } }
    else if (act === 'save') { if (!st.bal && st.bal !== 0) { toast('Enter the statement ending balance first.', { kind: 'warn' }); return; } persist('in_progress'); toast('Progress saved. Pick up where you left off any time.'); }
    else if (act === 'finish') {
      if (st.bal == null) { toast('Enter the statement ending balance first.', { kind: 'warn' }); return; }
      if (!assertUnlocked(st.date)) return;
      const c = calc();
      const last2 = reconState(accId).last;
      if (last2 && st.date <= last2.statementDate) { toast(`A later reconciliation already exists (${fmtDate(last2.statementDate)}). Undo it first or pick a later date.`, { kind: 'danger' }); return; }
      if (c.diff !== 0) {
        const ok = await confirmDialog({ title: `Difference of ${fmtMoney(c.diff)}`, text: `The cleared balance doesn't match your statement. You can post an adjusting entry of ${fmtMoney(Math.abs(c.diff))} to Reconciliation Discrepancies and finish, or go back and find the missing transactions.`, confirmLabel: 'Post adjustment and finish', danger: true });
        if (!ok) return;
        let rec;
        store.transact(() => {
          const reconAdj = ledger.sys('reconAdj').id;
          const debitAcct = sgn === 1 ? c.diff > 0 : c.diff < 0;
          const amt = Math.abs(c.diff);
          const je = store.insert('journalEntries', { number: store.nextNumber('journal'), date: st.date, memo: `Reconciliation adjustment · ${acct.name}`, adjusting: true, lines: [{ accountId: accId, debit: debitAcct ? amt : 0, credit: debitAcct ? 0 : amt, memo: 'Reconciliation difference' }, { accountId: reconAdj, debit: debitAcct ? 0 : amt, credit: debitAcct ? amt : 0, memo: 'Reconciliation difference' }] }, { summary: `Reconciliation adjustment ${acct.name}` });
          st.cleared.add(`journalEntries:${je.id}`);
          rec = persist('done'); store.update('reconciliations', rec.id, { adjustmentJeId: je.id, completedAt: Date.now() }, { silent: true });
        });
      } else { const r = persist('done'); store.update('reconciliations', r.id, { completedAt: Date.now() }, { silent: true }); }
      toast('Reconciliation complete.', { action: { label: 'View report', onClick: () => ctx.navigate(`#/reconcile/report/${st.recId}`) } });
      ctx.navigate(`#/reconcile/report/${st.recId}`);
    }
  }));
  // re-render on external store changes only if nothing is mid-edit (keep checked state)
  ctx.onChange(() => { if (!el.querySelector('#rc-sum')) return; const act = document.activeElement; if (act && act.matches?.('[name="bal"],[name="date"]')) return; draw(); });
  draw();
  return () => offs.forEach((o) => o());
}
