// Mileage (Builder F): trip log, per-year summary at the IRS standard rate, monthly chart,
// vehicles with business-use percent, favorite routes, rate table, CSV export and trip editor.
// Only business trips are deductible; commuting and personal trips are logged but excluded.
// Deduction = round(miles x rate in cents), rate from the trip's year (ledger.mileageRate).
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, render, on, money, pageHeader, field, customerOptions, projectOptions, mountTable, toast, deleteWithUndo, openModal, assertUnlocked, emptyState, button, icon, kpi } from '../../core/ui.js';
import { fmtDate, todayISO, addDays, parseISO, toISO, toCSV, download, sum, toCents } from '../../core/util.js';
import { barChart } from '../../core/charts.js';

const CSS = `
.mi-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
@media (max-width:820px){.mi-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
.mi-years{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.mi-chips{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.mi-chip{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--line-2);border-radius:20px;background:var(--surface);font-size:13px;color:var(--ink-2);cursor:pointer}
.mi-chip:hover{border-color:var(--accent);color:var(--accent-2)}
.mi-chip small{color:var(--muted)}
.mi-grid{display:grid;grid-template-columns:minmax(0,2fr) minmax(260px,1fr);gap:18px;align-items:start}
@media (max-width:900px){.mi-grid{grid-template-columns:1fr}}
.mi-pad{padding:18px 20px}
.mi-note{font-size:12.5px;color:var(--muted)}
.mi-stats{list-style:none;margin:0;padding:0}
.mi-stats li{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed var(--line);font-size:14px}
.mi-stats li:last-child{border-bottom:0}
.mi-ytd{width:100%;border-collapse:collapse;font-size:13.5px}
.mi-ytd th,.mi-ytd td{padding:9px 6px;border-bottom:1px solid var(--line);text-align:right}
.mi-ytd th:first-child,.mi-ytd td:first-child{text-align:left}
.mi-ytd th{font-size:11.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:600}
.mi-ytd tr.sel td{background:var(--accent-soft)}
.mi-vehicle{display:grid;gap:6px;padding:12px 0;border-bottom:1px solid var(--line)}
.mi-vehicle:last-child{border-bottom:0}
.mi-bar{height:6px;background:var(--surface-3);border-radius:6px;overflow:hidden}
.mi-bar i{display:block;height:100%;background:var(--accent);border-radius:6px}
.mi-form-foot{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;padding:16px 20px;border-top:1px solid var(--line)}
.mi-preview{font:500 15px var(--font-mono);font-variant-numeric:tabular-nums}
`;
function injectStyle() {
  if (document.querySelector('style[data-page="work-mileage"]')) return;
  const s = document.createElement('style');
  s.dataset.page = 'work-mileage';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const PURPOSES = [['business', 'Business'], ['commuting', 'Commuting (not deductible)'], ['medical', 'Medical'], ['charity', 'Charity'], ['moving', 'Moving (military)']];
const PURPOSE_LABEL = Object.fromEntries(PURPOSES);
const deductible = (t) => t.purpose === 'business';
const tripMiles = (t) => (Number(t.miles) || 0) * (t.roundTrip ? 2 : 1);
const dedOf = (t) => (deductible(t) ? ledger.tripDeduction(t) : 0);
const rateFor = (year) => ledger.mileageRate(`${year}-06-01`);
const fmtMi = (n) => `${(Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 1 })}`;
const fmtCents = (c) => `${Number(c).toFixed(1).replace(/\.0$/, '')}¢`;
const currentYear = () => todayISO().slice(0, 4);
const yearOf = (t) => t.date.slice(0, 4);
const vehicles = () => store.profile().vehicles || [];
const favorites = () => store.profile().mileageFavorites || [];
const uidLocal = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---------------------------------------------------------------- page
export default {
  title: (r) => {
    if (r.params[0] === 'new') return 'New trip';
    if (r.params[1] === 'edit') return 'Edit trip';
    return 'Mileage';
  },
  async render(el, ctx) {
    injectStyle();
    const root = document.createElement('div');
    root.className = 'mi-root';
    el.appendChild(root);
    const [a, b] = ctx.params;
    if (a === 'new' || b === 'edit') return formPage(root, ctx, a === 'new' ? null : a);
    return listPage(root, ctx);
  },
};

// ---------------------------------------------------------------- list
function listPage(root, ctx) {
  const S = { year: ctx.query.year || currentYear(), purpose: '', q: '' };
  const draw = () => {
    const all = store.all('mileage');
    const years = [...new Set([...all.map(yearOf), currentYear()])].sort().reverse();
    if (!years.includes(S.year)) years.unshift(S.year);
    const inYear = all.filter((t) => yearOf(t) === S.year);
    const biz = inYear.filter(deductible);
    const bizMi = sum(biz, tripMiles);
    const ded = sum(biz, dedOf);
    const commMi = sum(inYear.filter((t) => t.purpose === 'commuting'), tripMiles);
    const rate = rateFor(S.year);
    render(root, html`
      ${pageHeader({
        title: 'Mileage',
        subtitle: `Standard mileage log. ${S.year} business miles deduct at ${fmtCents(rate)} per mile.`,
        actions: html`${button('Vehicles', { kind: 'ghost', act: 'vehicles', iconName: 'car' })}${button('Rates', { kind: 'ghost', act: 'rates', iconName: 'percent' })}${button('Export CSV', { kind: 'secondary', act: 'csv', iconName: 'download' })}${button('Log trip', { kind: 'primary', href: '#/mileage/new', iconName: 'plus' })}`,
      })}
      <div class="mi-years" role="tablist" aria-label="Tax year" style="margin-bottom:14px">
        ${raw(years.map((y) => `<button type="button" class="chip ${y === S.year ? 'active' : ''}" data-year="${y}" aria-pressed="${y === S.year}" style="cursor:pointer;${y === S.year ? 'background:var(--accent-soft);border-color:var(--accent);color:var(--accent-2)' : ''}">${y}</button>`).join(''))}
      </div>
      <div class="mi-kpis">
        ${kpi({ label: `Business miles ${S.year}`, value: `${fmtMi(bizMi)} mi`, sub: `${biz.length} deductible trip${biz.length === 1 ? '' : 's'}` })}
        ${kpi({ label: 'Deduction', value: money(ded), sub: `${fmtMi(bizMi)} mi × ${fmtCents(rate)}`, tone: 'ok' })}
        ${kpi({ label: 'Standard rate', value: fmtCents(rate), sub: `IRS rate for ${S.year}` })}
        ${kpi({ label: 'Not deductible', value: `${fmtMi(commMi)} mi`, sub: 'Commuting, logged only' })}
      </div>
      <div class="mi-grid" style="margin-top:18px">
        <section class="card mi-pad">
          <div class="card-head" style="padding:0 0 12px;border:0"><h2>Monthly miles</h2><span class="mi-note">${S.year}</span></div>
          <div id="mi-chart"></div>
        </section>
        <div style="display:grid;gap:18px">
          <section class="card mi-pad">
            <h2 class="section-title" style="margin:0 0 10px">Year to date</h2>
            <table class="mi-ytd"><thead><tr><th>Year</th><th>Miles</th><th>Rate</th><th>Deduction</th></tr></thead><tbody>
              ${raw(years.map((y) => { const yb = all.filter((t) => yearOf(t) === y && deductible(t)); return `<tr class="${y === S.year ? 'sel' : ''}"><td><a href="#/mileage?year=${y}">${y}</a></td><td class="num">${fmtMi(sum(yb, tripMiles))}</td><td class="num">${fmtCents(rateFor(y))}</td><td class="num">${esc(String(money(sum(yb, dedOf))).replace(/<[^>]+>/g, ''))}</td></tr>`; }).join(''))}
            </tbody></table>
            <p class="mi-note" style="margin:10px 0 0">Rates are editable under Rates. Trips use the rate for their own tax year.</p>
          </section>
          <section class="card mi-pad">
            <h2 class="section-title" style="margin:0 0 6px">Vehicles</h2>
            ${raw(vehicleSummary(S.year, all))}
          </section>
        </div>
      </div>
      ${raw(favorites().length ? `<section class="card mi-pad" style="margin-top:18px">
        <div class="card-head" style="padding:0 0 12px;border:0"><h2>Quick add</h2><span class="mi-note">Tap a saved route to log it for today</span></div>
        <div class="mi-chips">${favorites().map((f) => `<span class="mi-chip" role="button" tabindex="0" data-fav="${esc(f.id)}">${icon('car', 14)}<span>${esc(f.name)}</span><small>${esc(fmtMi(f.roundTrip ? f.miles * 2 : f.miles))} mi</small><button type="button" class="icon-btn" data-fav-del="${esc(f.id)}" aria-label="Remove ${esc(f.name)}" style="width:22px;height:22px">${icon('x', 12)}</button></span>`).join('')}</div>
      </section>` : '')}
      <section class="card" style="margin-top:18px">
        <div class="card-head"><div class="filters" style="margin:0;gap:8px"><select aria-label="Purpose" data-purpose style="width:auto;min-width:200px"><option value="">All purposes</option>${PURPOSES.map(([k, l]) => `<option value="${k}" ${S.purpose === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div><span class="mi-note">${inYear.length} trip${inYear.length === 1 ? '' : 's'} in ${S.year}</span></div>
        <div id="mi-table" style="padding:0 0 4px"></div>
      </section>`);
    const chartHost = root.querySelector('#mi-chart');
    const labels = Array.from({ length: 12 }, (_, i) => parseISO(`${S.year}-${String(i + 1).padStart(2, '0')}-01`).toLocaleDateString('en-US', { month: 'short' }));
    const bizM = labels.map((_, i) => sum(biz.filter((t) => Number(t.date.slice(5, 7)) === i + 1), tripMiles));
    const otherM = labels.map((_, i) => sum(inYear.filter((t) => !deductible(t) && Number(t.date.slice(5, 7)) === i + 1), tripMiles));
    chartHost.innerHTML = barChart({ labels, series: [{ name: 'Business', values: bizM, color: 'var(--chart-1)' }, { name: 'Other', values: otherM, color: 'var(--chart-8)' }], stacked: true, money: false, height: 220 });
    const rows = inYear
      .filter((t) => !S.purpose || t.purpose === S.purpose)
      .filter((t) => !S.q || `${t.from} ${t.to} ${t.notes || ''} ${t.purpose}`.toLowerCase().includes(S.q.trim().toLowerCase()))
      .map((t) => ({ ...t, _mi: tripMiles(t), _ded: dedOf(t), _cust: t.customerId ? store.find('customers', t.customerId)?.name || '' : '', _proj: t.projectId ? store.find('projects', t.projectId)?.name || '' : '' }));
    mountTable(root.querySelector('#mi-table'), {
      rows, pageSize: 25, search: (r) => `${r.from} ${r.to} ${r.purpose} ${r._cust} ${r._proj}`,
      exportName: `mileage-${S.year}`, defaultSort: { key: 'date', dir: 'desc' },
      rowHref: (r) => `#/mileage/${r.id}/edit`,
      empty: String(emptyState({ title: `No trips in ${S.year}`, text: 'Log a trip as you drive, or add a quick route above.', iconName: 'car', action: html`<a class="btn btn-primary" href="#/mileage/new">Log trip</a>` })),
      footer: (list) => html`<td colspan="3"><b>Totals</b></td><td class="a-right num">${fmtMi(sum(list, (r) => r._mi))} mi</td><td class="a-right">${money(sum(list, (r) => r._ded))}</td><td></td>`,
      columns: [
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date, 'short') },
        { key: 'purpose', label: 'Purpose', render: (r) => html`<span class="badge badge-${r.purpose === 'business' ? 'ok' : r.purpose === 'commuting' ? 'warn' : 'muted'}">${PURPOSE_LABEL[r.purpose] || r.purpose}</span>` },
        { key: 'from', label: 'Route', render: (r) => html`<span class="cell-main">${r.from || '—'} → ${r.to || '—'}</span>${r.roundTrip ? html`<span class="mi-note"> · round trip</span>` : ''}` },
        { key: 'vehicle', label: 'Vehicle', hideSm: true, render: (r) => vehicleName(r.vehicle) },
        { key: '_mi', label: 'Miles', align: 'right', render: (r) => html`<span class="num">${fmtMi(r._mi)}</span>` },
        { key: '_ded', label: 'Deduction', align: 'right', render: (r) => (deductible(r) ? money(r._ded) : html`<span class="muted">Excluded</span>`) },
        { key: '_proj', label: 'Job', hideSm: true, render: (r) => r._proj || r._cust || '—' },
      ],
    });
  };

  on(root, 'click', '[data-year]', (e, t) => { S.year = t.dataset.year; ctx.navigate(`#/mileage?year=${S.year}`); draw(); });
  on(root, 'change', '[data-purpose]', (e, t) => { S.purpose = t.value; draw(); });
  on(root, 'click', '[data-fav]', (e, t) => { if (e.target.closest('[data-fav-del]')) return; quickAdd(t.dataset.fav, draw); });
  on(root, 'keydown', '[data-fav]', (e, t) => { if (e.key === 'Enter') quickAdd(t.dataset.fav, draw); });
  on(root, 'click', '[data-fav-del]', (e, t) => {
    const f = favorites().find((x) => x.id === t.dataset.favDel);
    store.setProfile({ mileageFavorites: favorites().filter((x) => x.id !== t.dataset.favDel) }, { silent: true });
    if (f) toast(`Removed ${f.name}`, { kind: 'info' });
  });
  on(root, 'click', '[data-act]', (e, t) => {
    switch (t.dataset.act) {
      case 'vehicles': return vehiclesModal(S.year);
      case 'rates': return ratesModal();
      case 'csv': return exportCsv(S.year);
      default: return undefined;
    }
  });
  draw();
  ctx.onChange(() => draw());
  return null;
}

function vehicleName(id) {
  if (!id) return '—';
  return vehicles().find((v) => v.id === id)?.name || id;
}

function vehicleSummary(year, all) {
  const vs = vehicles();
  if (!vs.length) return `<p class="mi-note" style="margin:0">Add a vehicle to track business-use percent from odometer readings.</p>`;
  return vs.map((v) => {
    const trips = all.filter((t) => t.vehicle === v.id && yearOf(t) === year && deductible(t));
    const biz = sum(trips, tripMiles);
    const od = v.odometer?.[year] || {};
    const total = od.start != null && od.end != null ? Number(od.end) - Number(od.start) : null;
    const share = total && total > 0 ? biz / total : null;
    const gap = total != null && total < biz;
    return `<div class="mi-vehicle">
      <div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(v.name)}</b><span class="num">${fmtMi(biz)} mi business</span></div>
      ${share != null ? `<div class="mi-bar" role="img" aria-label="${Math.round(share * 100)} percent business use"><i style="width:${Math.min(100, share * 100).toFixed(1)}%"></i></div><div class="mi-note">${Math.round(share * 100)}% business use of ${fmtMi(total)} odometer miles</div>` : `<div class="mi-note">Add odometer readings for ${esc(year)} to see business use.</div>`}
      ${gap ? `<div class="callout callout-danger" style="padding:8px 10px;font-size:12.5px">${icon('alert', 14)}<span>Logged business miles exceed the odometer change. Check the readings or trip log.</span></div>` : ''}
    </div>`;
  }).join('');
}

function quickAdd(favId, draw) {
  const f = favorites().find((x) => x.id === favId);
  if (!f) return;
  const date = todayISO();
  if (!assertUnlocked(date)) return;
  const rec = store.insert('mileage', { date, purpose: f.purpose || 'business', from: f.from, to: f.to, miles: f.miles, roundTrip: !!f.roundTrip, vehicle: f.vehicle || '', customerId: f.customerId || null, projectId: f.projectId || null, notes: '' });
  toast(`Logged ${f.name} for today`, { kind: 'ok', action: { label: 'Undo', onClick: () => deleteWithUndo('mileage', rec.id, 'Trip removed') } });
  draw();
}

function exportCsv(year) {
  const trips = store.where('mileage', (t) => yearOf(t) === year).sort((a, b) => (a.date < b.date ? -1 : 1));
  const head = ['Date', 'Purpose', 'From', 'To', 'Miles (one way)', 'Round trip', 'Miles logged', 'Deductible', 'Rate cents/mile', 'Deduction (cents)', 'Vehicle', 'Customer', 'Project', 'Notes'];
  const rows = trips.map((t) => [t.date, PURPOSE_LABEL[t.purpose] || t.purpose, t.from, t.to, Number(t.miles) || 0, t.roundTrip ? 'yes' : 'no', tripMiles(t), deductible(t) ? 'yes' : 'no', rateFor(year), dedOf(t), vehicleName(t.vehicle), nameOf('customers', t.customerId), nameOf('projects', t.projectId), t.notes || '']);
  download(`mileage-${year}.csv`, toCSV([head, ...rows]), 'text/csv');
  toast(`Exported ${trips.length} trip${trips.length === 1 ? '' : 's'}`, { kind: 'ok' });
}
function nameOf(col, id) { return id ? store.find(col, id)?.name || '' : ''; }

// ---------------------------------------------------------------- modals
function vehiclesModal(year) {
  const list = vehicles().map((v) => ({ ...v, _s: v.odometer?.[year]?.start ?? '', _e: v.odometer?.[year]?.end ?? '' }));
  const rowHtml = (v) => `<div class="form-grid" data-veh="${esc(v.id)}" style="grid-template-columns:minmax(0,2fr) repeat(2,minmax(0,1fr)) auto;align-items:end;margin-bottom:10px">
    <div class="field"><label>Name</label><input data-f="name" value="${esc(v.name)}" placeholder="e.g. Hatchback"></div>
    <div class="field"><label>Odometer, Jan 1</label><input data-f="start" type="number" step="any" value="${esc(v._s)}"></div>
    <div class="field"><label>Odometer, Dec 31</label><input data-f="end" type="number" step="any" value="${esc(v._e)}"></div>
    <button type="button" class="icon-btn" data-rm="${esc(v.id)}" aria-label="Remove vehicle">${icon('trash', 16)}</button>
  </div>`;
  openModal({
    title: `Vehicles · ${year} odometer`,
    size: 'lg',
    body: `<div data-vlist>${list.map(rowHtml).join('') || '<p class="mi-note">No vehicles yet.</p>'}</div>
      <button type="button" class="btn btn-ghost btn-sm" data-addv>${icon('plus', 15)}<span>Add vehicle</span></button>
      <p class="mi-note" style="margin-top:12px">Odometer readings give business-use percent: business miles divided by the year’s total odometer change.</p>`,
    onMount(root) {
      const host = root.querySelector('[data-vlist]');
      root.querySelector('[data-addv]').addEventListener('click', () => {
        const v = { id: uidLocal('veh'), name: '', _s: '', _e: '' };
        if (host.querySelector('p')) host.innerHTML = '';
        host.insertAdjacentHTML('beforeend', rowHtml(v));
      });
      host.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) b.closest('[data-veh]').remove(); });
    },
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Save vehicles', kind: 'primary',
        onClick: (root) => {
          const out = [];
          root.querySelectorAll('[data-veh]').forEach((row) => {
            const id = row.dataset.veh;
            const name = row.querySelector('[data-f="name"]').value.trim();
            if (!name) return;
            const s = row.querySelector('[data-f="start"]').value; const en = row.querySelector('[data-f="end"]').value;
            const prev = vehicles().find((v) => v.id === id);
            const odometer = { ...(prev?.odometer || {}) };
            if (s !== '' || en !== '') odometer[year] = { start: s === '' ? null : Number(s), end: en === '' ? null : Number(en) };
            out.push({ id, name, odometer });
          });
          store.setProfile({ vehicles: out }, { silent: true });
          toast('Vehicles saved', { kind: 'ok' });
        },
      },
    ],
  });
}

function ratesModal() {
  const cur = store.profile().mileageRates || {};
  const years = [2024, 2025, 2026, 2027];
  openModal({
    title: 'IRS standard mileage rates',
    size: 'sm',
    body: `<p class="mi-note" style="margin:0 0 12px">Cents per business mile, by tax year. Trips use the rate for the year of their date. 2026 is 72.5¢ (IRS Notice 2026-10).</p>
      <div class="form-grid" style="grid-template-columns:1fr">
        ${years.map((y) => `<div class="field"><label for="rate-${y}">${y}</label><input id="rate-${y}" data-rate="${y}" type="number" step="0.5" min="0" value="${cur[y] ?? ''}" placeholder="not set"></div>`).join('')}
      </div>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Save rates', kind: 'primary',
        onClick: (root) => {
          const rates = { ...cur };
          root.querySelectorAll('[data-rate]').forEach((i) => { const v = i.value.trim(); if (v !== '') rates[i.dataset.rate] = Number(v); else delete rates[i.dataset.rate]; });
          store.setProfile({ mileageRates: rates }, { silent: true });
          toast('Rates saved', { kind: 'ok' });
        },
      },
    ],
  });
}

// ---------------------------------------------------------------- editor
function formPage(root, ctx, id) {
  const t = id ? store.find('mileage', id) : null;
  if (id && !t) { render(root, html`${emptyState({ title: 'Trip not found', iconName: 'car', action: html`<a class="btn btn-secondary" href="#/mileage">Back to mileage</a>` })}`); return null; }
  const q = ctx.query || {};
  const v = t || { date: todayISO(), purpose: 'business', from: '', to: '', miles: '', roundTrip: false, vehicle: q.vehicle || '', customerId: q.customer || '', projectId: q.project || '', notes: '' };
  const favMode = false;
  render(root, html`
    ${pageHeader({ title: t ? 'Edit trip' : 'Log trip', subtitle: 'Business trips are deductible. Commuting is logged but excluded.', back: '#/mileage' })}
    <section class="card" data-form>
      <div class="form-section">
        <div class="form-grid">
          ${field({ label: 'Date', name: 'date', type: 'date', value: v.date, required: true })}
          ${field({ label: 'Purpose', name: 'purpose', type: 'select', value: v.purpose, options: PURPOSES, hint: 'Required for the log and the deduction.' })}
          ${field({ label: 'From', name: 'from', value: v.from || '', placeholder: 'e.g. Office, Client site', required: true })}
          ${field({ label: 'To', name: 'to', value: v.to || '', placeholder: 'e.g. Print shop', required: true })}
          ${field({ label: 'Miles one way', name: 'miles', type: 'number', step: '0.1', min: '0', value: v.miles, placeholder: '0.0', required: true })}
          <div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" name="roundTrip" ${v.roundTrip ? 'checked' : ''}><span>Round trip (doubles the miles)</span></label></div>
          ${field({ label: 'Vehicle', name: 'vehicle', type: 'select', value: v.vehicle || '', options: [['', 'No vehicle'], ...vehicles().map((x) => [x.id, x.name])] })}
          ${field({ label: 'Client', name: 'customerId', type: 'select', value: v.customerId || '', options: [['', 'None'], ...customerOptions()] })}
          ${field({ label: 'Project', name: 'projectId', type: 'select', value: v.projectId || '', options: [['', 'None'], ...projectOptions(v.customerId || undefined)] })}
          ${field({ label: 'Notes', name: 'notes', type: 'textarea', rows: 2, value: v.notes || '', cls: 'span-all', placeholder: 'Odometer, purpose details, who you met' })}
        </div>
      </div>
      <div class="form-section">
        <div data-warn></div>
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center">
          <div><div class="mi-note">Deduction preview</div><div class="mi-preview" data-preview>—</div></div>
          <label class="check"><input type="checkbox" name="fav"><span>Save this route as a quick add</span></label>
        </div>
        <div class="form-grid" data-favrow style="display:none;margin-top:12px"><div class="field span-all"><label for="favName">Favorite name</label><input id="favName" name="favName" placeholder="e.g. Print shop run"></div></div>
      </div>
      <div data-err></div>
      <div class="mi-form-foot">
        <div>${raw(t ? `<button type="button" class="btn btn-danger btn-sm" data-act="m-delete">${icon('trash', 15)}<span>Delete</span></button>` : '')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn btn-ghost" href="#/mileage">Cancel</a>
          <button type="button" class="btn btn-primary" data-act="m-save">${t ? 'Save trip' : 'Log trip'}</button>
        </div>
      </div>
    </section>`);
  void favMode;
  const g = (n) => root.querySelector(`[name="${n}"]`);
  const refresh = () => {
    const miles = Number(g('miles').value) || 0;
    const rt = root.querySelector('[name="roundTrip"]').checked;
    const purpose = g('purpose').value;
    const date = g('date').value || todayISO();
    const total = miles * (rt ? 2 : 1);
    const rate = rateFor(date.slice(0, 4));
    const pv = root.querySelector('[data-preview]');
    pv.textContent = purpose === 'business' ? `${fmtMi(total)} mi × ${fmtCents(rate)} = ${String(money(Math.round(total * rate)).toString()).replace(/<[^>]+>/g, '')}` : `${fmtMi(total)} mi · not deductible`;
    const w = root.querySelector('[data-warn]');
    const warns = [];
    if (purpose === 'commuting') warns.push('Commuting between home and a regular workplace is not deductible. This trip is logged for your records only.');
    if (purpose === 'business' && /home/i.test(g('from').value)) warns.push('This trip starts at home. If it is a regular commute to a workplace, change the purpose to Commuting.');
    if (purpose !== 'business' && purpose !== 'commuting') warns.push(`${PURPOSE_LABEL[purpose] || 'This purpose'} trips are not part of the business mileage deduction.`);
    w.innerHTML = warns.map((m) => `<div class="callout callout-warn" style="margin-bottom:10px">${icon('alert', 16)}<span>${esc(m)}</span></div>`).join('');
    const favBox = root.querySelector('[name="fav"]');
    root.querySelector('[data-favrow]').style.display = favBox.checked ? '' : 'none';
  };
  on(root, 'input', '[name="miles"],[name="from"],[name="date"]', refresh);
  on(root, 'change', '[name="purpose"],[name="roundTrip"],[name="fav"],[name="date"],[name="from"]', refresh);
  on(root, 'change', '[name="customerId"]', () => {
    const sel = g('projectId');
    const prev = sel.value;
    sel.innerHTML = `<option value="">None</option>${projectOptions(g('customerId').value || undefined).map(([i, n]) => `<option value="${esc(i)}" ${i === prev ? 'selected' : ''}>${esc(n)}</option>`).join('')}`;
  });
  on(root, 'click', '[data-act]', (e, tgt) => {
    if (tgt.dataset.act === 'm-delete') {
      if (t && !assertUnlocked(t.date)) return;
      deleteWithUndo('mileage', id, 'Trip deleted');
      return ctx.navigate('#/mileage');
    }
    if (tgt.dataset.act === 'm-save') return saveTrip(root, ctx, t);
  });
  refresh();
  return null;
}

function saveTrip(root, ctx, t) {
  const g = (n) => root.querySelector(`[name="${n}"]`);
  const err = (m) => { root.querySelector('[data-err]').innerHTML = `<div class="callout callout-danger" style="margin:16px 20px 0">${icon('alert', 16)}<span>${esc(m)}</span></div>`; };
  const date = g('date').value;
  const miles = Number(g('miles').value);
  if (!date) return err('Pick the trip date.');
  if (!g('from').value.trim() || !g('to').value.trim()) return err('Enter where the trip started and ended.');
  if (!(miles > 0) || miles > 2000) return err('Enter the one-way miles (more than 0, up to 2,000).');
  if (!assertUnlocked(date) || (t && !assertUnlocked(t.date))) return;
  const patch = {
    date, purpose: g('purpose').value, from: g('from').value.trim(), to: g('to').value.trim(),
    miles, roundTrip: root.querySelector('[name="roundTrip"]').checked,
    vehicle: g('vehicle').value || '', customerId: g('customerId').value || null, projectId: g('projectId').value || null,
    notes: g('notes').value.trim(),
  };
  let rec;
  if (t) { store.update('mileage', t.id, patch); rec = t; }
  else rec = store.insert('mileage', patch);
  if (root.querySelector('[name="fav"]').checked) {
    const name = root.querySelector('#favName').value.trim() || `${patch.from} to ${patch.to}`;
    store.setProfile({ mileageFavorites: [...favorites(), { id: uidLocal('fav'), name, purpose: patch.purpose, from: patch.from, to: patch.to, miles: patch.miles, roundTrip: patch.roundTrip, vehicle: patch.vehicle, customerId: patch.customerId, projectId: patch.projectId }] }, { silent: true });
  }
  toast(t ? 'Trip saved' : 'Trip logged', { kind: 'ok' });
  ctx.navigate(`#/mileage?year=${date.slice(0, 4)}`);
  void rec;
}
