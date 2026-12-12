// Settings > Data: storage meter, full JSON backup and restore, CSV export per collection,
// reset to sample data or empty company (both behind typed confirmation), and data health checks.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, openModal, toast, icon, confirmDialog } from '../../core/ui.js';
import { todayISO, toCSV, download, fmtDateTime } from '../../core/util.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CAP = 5 * 1024 * 1024;

export function render(el, ctx) {
  const draw = () => {
    const bytes = store.storageBytes();
    const pct = Math.min(100, (bytes / CAP) * 100);
    const checks = safeIntegrity();
    const counts = store.COLLECTIONS.map((c) => [c, store.all(c).length]).filter(([, n]) => n > 0);
    el.innerHTML = String(html`
      <div class="pw-two mb">
        <div class="card"><div class="card-head"><h2>Storage</h2></div><div class="card-body">
          <div class="row-between"><span class="kpi-value" style="font-size:26px">${(bytes / 1024).toFixed(0)} KB</span><span class="muted small">of about 5 MB in this browser</span></div>
          <div class="progress mt ${pct > 80 ? 'danger' : pct > 60 ? 'warn' : ''}"><i style="width:${pct.toFixed(1)}%"></i></div>
          <p class="hint mt">Everything lives in this browser. Export a backup regularly, especially before clearing site data.</p>
          ${store.lastSaveError() ? html`<div class="callout callout-danger mt">Saving failed: browser storage is full or blocked. Export a backup and free space.</div>` : ''}
        </div></div>
        <div class="card"><div class="card-head"><h2>Database</h2></div><div class="card-body">
          <dl class="dl"><dt>Schema version</dt><dd>${store.getDb().schemaVersion}</dd>
          <dt>Last seeded</dt><dd>${store.getDb().seededAt ? fmtDateTime(store.getDb().seededAt) : 'Not seeded'}</dd>
          <dt>Records</dt><dd>${counts.reduce((s, [, n]) => s + n, 0).toLocaleString('en-US')}</dd></dl>
          <div class="mt small muted">${counts.map(([c, n]) => `${c} ${n}`).join(' · ')}</div>
        </div></div>
      </div>

      <div class="pw-two mb">
        <div class="card"><div class="card-head"><h2>Backup and restore</h2></div><div class="card-body stack">
          <div class="row"><button class="btn btn-primary" data-export-backup>${raw(icon('download', 15))} Download full backup</button></div>
          <p class="hint" style="margin:0">A single JSON file with every record, setting and the activity log.</p>
          <div class="field"><label for="restore-file">Restore from a backup file</label><input id="restore-file" type="file" accept="application/json,.json"></div>
          <p class="hint" style="margin:0">Restoring replaces all current data. Download a backup first.</p>
        </div></div>
        <div class="card"><div class="card-head"><h2>Export a collection as CSV</h2></div><div class="card-body stack">
          <div class="row"><select id="csv-col" aria-label="Collection" style="width:auto;min-width:220px">${store.COLLECTIONS.filter((c) => c !== 'notifications').map((c) => `<option value="${c}">${esc(store.ENTITY_LABEL[c] || c)} (${store.all(c).length})</option>`).join('')}</select>
          <button class="btn btn-secondary" data-export-csv>${raw(icon('download', 15))} Export CSV</button></div>
          <p class="hint" style="margin:0">Nested fields such as line items are included as JSON text in their cell.</p>
        </div></div>
      </div>

      <div class="card mb"><div class="card-head"><h2>Data health</h2><span class="small muted">${checks.every((c) => c.ok) ? 'All checks pass' : 'Needs attention'}</span></div>
        <div class="table-scroll"><table class="table"><thead><tr><th>Check</th><th>Detail</th><th>Result</th></tr></thead><tbody>
          ${checks.map((c) => html`<tr><td>${c.name}</td><td class="num small muted">${c.detail}</td><td>${c.ok ? html`<span class="badge badge-ok">pass</span>` : html`<span class="badge badge-danger">fail</span>`}</td></tr>`)}
        </tbody></table></div>
      </div>

      <div class="card" style="border-color:color-mix(in srgb, var(--danger) 35%, var(--line))"><div class="card-head"><h2>Reset</h2></div><div class="card-body">
        <div class="row-between" style="gap:12px;margin-bottom:12px">
          <div><b>Reset to sample data</b><div class="hint">Replaces everything with the demo company. Type RESET to confirm.</div></div>
          <button class="btn btn-secondary" data-reset-sample>Reset sample data</button>
        </div>
        <div class="row-between" style="gap:12px">
          <div><b>Start an empty company</b><div class="hint">Keeps the chart of accounts and tax rates, removes all records. Type EMPTY to confirm.</div></div>
          <button class="btn btn-danger" data-wipe>Start empty</button>
        </div>
      </div></div>
    `);
  };
  draw();
  const unbind = [
    on(el, 'click', '[data-export-backup]', () => {
      download(`ledgerly-backup-${todayISO()}.json`, store.exportJSON(), 'application/json');
      toast('Backup downloaded');
    }),
    on(el, 'click', '[data-export-csv]', () => {
      const name = el.querySelector('#csv-col').value;
      const list = store.all(name);
      if (!list.length) return toast('Nothing to export in that collection', { kind: 'warn' });
      const keys = [...new Set(list.flatMap((r) => Object.keys(r)))];
      const cell = (v) => (v != null && typeof v === 'object' ? JSON.stringify(v) : v);
      download(`${name}-${todayISO()}.csv`, toCSV([keys, ...list.map((r) => keys.map((k) => cell(r[k])))]), 'text/csv');
    }),
    on(el, 'change', '#restore-file', async (e, t) => {
      const f = t.files?.[0]; if (!f) return;
      let text;
      try { text = await f.text(); JSON.parse(text); } catch { t.value = ''; return toast('That file is not valid JSON', { kind: 'danger' }); }
      const ok = await confirmDialog({ title: 'Restore this backup?', danger: true, confirmLabel: 'Replace all data', text: 'Current records, settings and the activity log will be replaced by the backup file. This cannot be undone.' });
      if (!ok) { t.value = ''; return; }
      try { store.importJSON(text); toast('Backup restored'); } catch (err) { toast(`Restore failed: ${err.message}`, { kind: 'danger', ms: 5000 }); }
      t.value = '';
    }),
    on(el, 'click', '[data-reset-sample]', () => typedConfirm('RESET', 'Reset to sample data', 'Replaces every record with the demo company.', async () => { await store.reseed(true); toast('Sample data restored'); })),
    on(el, 'click', '[data-wipe]', () => typedConfirm('EMPTY', 'Start an empty company', 'Removes all records but keeps the chart of accounts and tax rates.', async () => { await store.wipe(); toast('Started with an empty company', { kind: 'info' }); })),
  ];
  const unsub = store.subscribe(() => draw());
  return () => { unbind.forEach((u) => u()); unsub(); };
}

function safeIntegrity() {
  try { return ledger.integrity(); }
  catch (e) { return [{ name: 'Integrity checks ran', ok: false, detail: String(e.message || e) }]; }
}

function typedConfirm(word, title, text, run) {
  openModal({
    title, size: 'sm',
    body: `<p class="confirm-text">${esc(text)} This cannot be undone. Type <b>${word}</b> to continue.</p>
      <div class="field"><label for="typed">Type ${word}</label><input id="typed" type="text" autocomplete="off" autofocus></div>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      { label: title, kind: 'danger', onClick: async (root) => {
        if (root.querySelector('#typed').value.trim() !== word) { toast(`Type ${word} exactly to confirm`, { kind: 'warn' }); return false; }
        await run();
      } },
    ],
  });
}
