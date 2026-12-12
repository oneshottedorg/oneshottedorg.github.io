// Settings > Activity log: the audit trail of every change, with filters by entity, action and date,
// search, and CSV export.
import * as store from '../../core/store.js';
import { html, raw, on, mountTable, badge, field, options } from '../../core/ui.js';
import { fmtDateTime, todayISO, addDays } from '../../core/util.js';

const ACTION_LABEL = { created: 'Created', updated: 'Changed', deleted: 'Deleted', imported: 'Imported' };
const ACTION_TONE = { created: 'ok', updated: 'info', deleted: 'danger', imported: 'warn' };

export function render(el, ctx) {
  const state = { entity: '', action: '', from: '', to: '' };
  const entities = [...new Set(store.all('auditLog').map((l) => l.entity))].sort((a, b) => (store.ENTITY_LABEL[a] || a).localeCompare(store.ENTITY_LABEL[b] || b));

  el.innerHTML = String(html`
    <div class="card mb"><div class="card-head"><h2>Activity log</h2><span class="small muted">Keeps the most recent 600 changes</span></div>
      <div class="card-body">
        <div class="filters" role="search">
          <select data-f="entity" aria-label="Record type">${raw(options([{ value: '', label: 'All record types' }, ...entities.map((e) => ({ value: e, label: store.ENTITY_LABEL[e] || e }))], ''))}</select>
          <select data-f="action" aria-label="Action">${raw(options([{ value: '', label: 'All actions' }, ...Object.entries(ACTION_LABEL).map(([v, l]) => ({ value: v, label: l }))], ''))}</select>
          <input type="date" data-f="from" aria-label="From date">
          <input type="date" data-f="to" aria-label="To date">
          <button type="button" class="btn btn-ghost btn-sm" data-last="7">Last 7 days</button>
          <button type="button" class="btn btn-ghost btn-sm" data-last="0">Clear dates</button>
        </div>
      </div>
    </div>
    <div id="log-table"></div>`);

  const rowsFor = () => store.all('auditLog').filter((l) => {
    if (state.entity && l.entity !== state.entity) return false;
    if (state.action && l.action !== state.action) return false;
    const d = new Date(l.ts);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (state.from && iso < state.from) return false;
    if (state.to && iso > state.to) return false;
    return true;
  }).map((l) => ({ ...l, id: l.id }));

  const table = mountTable(el.querySelector('#log-table'), {
    columns: [
      { key: 'ts', label: 'When', width: '180px', render: (r) => fmtDateTime(r.ts), csv: false },
      { key: 'action', label: 'Action', render: (r) => badge(r.action === 'deleted' ? 'void' : r.action === 'created' ? 'ok' : r.action === 'updated' ? 'open' : 'partial', ACTION_LABEL[r.action] || r.action), csv: false },
      { key: 'entity', label: 'Record type', hideSm: true, render: (r) => store.ENTITY_LABEL[r.entity] || r.entity },
      { key: 'summary', label: 'Summary', render: (r) => html`<span class="cell-main">${r.summary || '—'}</span>` },
      { key: 'entityId', label: 'Reference', hideSm: true, render: (r) => html`<span class="num small muted">${r.entityId || '—'}</span>` },
    ],
    rows: rowsFor(), search: (r) => `${r.summary} ${store.ENTITY_LABEL[r.entity] || ''} ${r.action} ${r.entityId || ''}`,
    pageSize: 50, exportName: 'activity-log',
    empty: html`<div class="empty-mini">No activity matches these filters.</div>`,
  });
  const unbind = [
    on(el, 'change', '[data-f]', (e, t) => { state[t.dataset.f] = t.value; table.update(rowsFor()); }),
    on(el, 'click', '[data-last]', (e, t) => {
      if (t.dataset.last === '0') { state.from = ''; state.to = ''; }
      else { state.from = addDays(todayISO(), -7); state.to = todayISO(); }
      el.querySelector('[data-f=from]').value = state.from;
      el.querySelector('[data-f=to]').value = state.to;
      table.update(rowsFor());
    }),
  ];
  ctx.onChange(() => table.update(rowsFor()));
  return () => { unbind.forEach((u) => u()); table.destroy(); };
}
