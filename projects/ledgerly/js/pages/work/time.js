// Time tracking: live timer (persisted in profile.timer), weekly timesheet grid,
// entries list with bulk "create invoice", and the entry editor.
// Money in cents, durations in integer minutes, dates YYYY-MM-DD.
import * as store from '../../core/store.js';
import { html, raw, esc, render, on, money, pageHeader, field, options, customerOptions, projectOptions, itemOptions, mountTable, toast, deleteWithUndo, confirmDialog, assertUnlocked, emptyState, tabs, rangeControl, bindRange, button, icon, nameOf, kpi } from '../../core/ui.js';
import { fmtDate, todayISO, addDays, parseISO, toISO, toCents, presetRange } from '../../core/util.js';

const CSS = `
.tt-root{display:grid;gap:18px;min-width:0}
.tt-root>*{min-width:0;max-width:100%}
@media (max-width:640px){.tt-toolbar .filters{width:100%}.tt-toolbar .filters select{flex:1 1 100%;min-width:0}.tt-toolbar .range-control{width:100%;flex-wrap:wrap}}
.tt-timer{display:flex;flex-wrap:wrap;gap:18px 24px;align-items:center;justify-content:space-between}
.tt-timer-body{flex:1 1 280px;min-width:0}
.tt-state{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.07em;font-weight:600}
.tt-dot{width:9px;height:9px;border-radius:50%;background:var(--faint);flex:none}
.tt-running .tt-dot{background:var(--danger);animation:tt-pulse 1.6s ease-in-out infinite}
.tt-paused .tt-dot{background:var(--warn)}
.tt-clock{font:500 clamp(36px,9vw,52px)/1 var(--font-mono);letter-spacing:-.03em;font-variant-numeric:tabular-nums;margin:12px 0 8px;color:var(--ink)}
.tt-running .tt-clock{color:var(--accent)}
.tt-meta{font-size:14px;color:var(--ink-2);min-height:1.4em;overflow-wrap:anywhere}
.tt-actions{display:flex;gap:8px;flex-wrap:wrap}
.tt-idle-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;margin-top:14px}
.tt-idle-grid .span-all{grid-column:1/-1}
.tt-idle-foot{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
@media (max-width:640px){.tt-idle-grid{grid-template-columns:1fr}.tt-actions{width:100%}.tt-actions .btn{flex:1 1 auto}}
.tt-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 16px}
.tt-week-nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tt-week-nav strong{font:600 15px var(--font-display);padding:0 6px;white-space:nowrap}
.tt-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;border-top:1px solid var(--line)}
.tt-grid{width:100%;min-width:680px;border-collapse:separate;border-spacing:0;font-size:13px}
.tt-grid th,.tt-grid td{padding:8px 6px;border-bottom:1px solid var(--line);text-align:right;vertical-align:middle;white-space:nowrap}
.tt-grid th{font-size:11.5px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.05em;background:var(--surface-2)}
.tt-grid th span{display:block;color:var(--ink-2)}
.tt-grid th small{display:block;font-weight:500;text-transform:none;letter-spacing:0;font-size:12px;color:var(--muted)}
.tt-grid th.is-today span{color:var(--accent)}
.tt-grid td.is-today{background:var(--accent-soft)}
.tt-grid td:first-child,.tt-grid th:first-child{position:sticky;left:0;z-index:1;text-align:left;background:var(--surface);min-width:180px;max-width:240px;white-space:normal}
.tt-grid th:first-child{background:var(--surface-2)}
.tt-grid input{width:72px;text-align:right;padding:6px 8px;font:500 13px var(--font-mono);font-variant-numeric:tabular-nums}
.tt-grid input[readonly]{background:var(--surface-3);color:var(--muted);border-color:transparent}
.tt-grid tfoot td{font-weight:600;border-bottom:0;border-top:1px solid var(--ink-2)}
.tt-sub{display:block;font-size:12px;color:var(--muted);font-weight:400;white-space:normal}
.tt-add{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;padding:14px 16px;border-top:1px solid var(--line)}
.tt-add .field{flex:1 1 180px;min-width:160px;margin:0}
.tt-strip{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
@media (max-width:820px){.tt-strip{grid-template-columns:repeat(2,minmax(0,1fr))}}
.tt-foot{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:16px 20px;border-top:1px solid var(--line);align-items:center}
.tt-hint{font-size:12.5px;color:var(--muted);margin-top:4px}
.tt-err{margin:0 20px 0}
@keyframes tt-pulse{50%{opacity:.25}}
`;

function injectStyle() {
  if (document.querySelector('style[data-page="work-time"]')) return;
  const s = document.createElement('style');
  s.dataset.page = 'work-time';
  s.textContent = CSS;
  document.head.appendChild(s);
}

// ---------------------------------------------------------------- state & helpers
const ST = { extraRows: [], addCust: '', timerCust: '', lf: { cust: '', proj: '', status: 'all' }, range: { preset: 'ytd' } };

const keyOf = (c, p) => `${c || ''}|${p || ''}`;
const hrs = (min) => ((Number(min) || 0) / 60).toFixed(2).replace(/\.?0+$/, '');
const hm = (min) => { const m = Math.round(Number(min) || 0); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const hms = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
};
/** "1:30" | "1.5" | "1h 30m" | "90m" -> minutes (null if invalid) */
function parseDur(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return null;
  let m = s.match(/^(\d+):([0-5]?\d)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = s.match(/^(?:(\d+(?:\.\d+)?)h)?(?:(\d+)m)?$/);
  if (m && (m[1] || m[2])) return Math.round(Number(m[1] || 0) * 60 + Number(m[2] || 0));
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 60);
  return null;
}
/** Rounding happens at save time only (profile.timeRounding: 0 | 6 | 15 minutes) */
function roundMin(min) {
  const inc = Number(store.profile().timeRounding) || 0;
  if (!inc) return Math.max(1, Math.round(min));
  return Math.max(inc, Math.round(min / inc) * inc);
}
/** Effective hourly rate in cents: entry > project > client > service item > profile default */
function rateFor(e) {
  if (e.rate != null && e.rate !== '') return Number(e.rate) || 0;
  const p = e.projectId ? store.find('projects', e.projectId) : null;
  if (p && Number(p.rate)) return Number(p.rate);
  const c = e.customerId ? store.find('customers', e.customerId) : null;
  if (c && Number(c.hourlyRate)) return Number(c.hourlyRate);
  const it = e.itemId ? store.find('items', e.itemId) : null;
  if (it && Number(it.price)) return Number(it.price);
  return Number(store.profile().defaultHourlyRate) || 0;
}
const valueOf = (e) => (e.billable ? Math.round(((Number(e.minutes) || 0) / 60) * rateFor(e)) : 0);
const stateOf = (e) => (e.invoiceId ? 'billed' : e.billable ? 'unbilled' : 'non_billable');
const STATE = { billed: ['ok', 'Billed'], unbilled: ['warn', 'Unbilled'], non_billable: ['muted', 'Non-billable'] };
const stateBadge = (k) => html`<span class="badge badge-${STATE[k][0]}">${STATE[k][1]}</span>`;
const weekStart = (iso) => addDays(iso, -((parseISO(iso).getDay() + 6) % 7));
const dayName = (iso, style = 'short') => parseISO(iso).toLocaleDateString('en-US', { weekday: style });
const rangeOf = () => (ST.range.preset === 'custom' ? { from: ST.range.from, to: ST.range.to } : presetRange(ST.range.preset));

function timerNow(t) { return (t.accMs || 0) + (t.paused || !t.runFrom ? 0 : Date.now() - t.runFrom); }

/** Refill a project <select> when the customer changes */
function refillProjects(select, custId, keepValue = true) {
  if (!select) return;
  const prev = keepValue ? select.value : '';
  const list = projectOptions(custId || undefined);
  select.innerHTML = options([['', 'No project'], ...list], prev);
  if (prev && !list.some(([id]) => id === prev)) select.value = '';
}

// ---------------------------------------------------------------- page
export default {
  title: (r) => (r.params[0] === 'new' ? 'Log time' : r.params[1] === 'edit' ? 'Edit time entry' : 'Time tracking'),
  async render(el, ctx) {
    injectStyle();
    const root = document.createElement('div');
    root.className = 'tt-root';
    el.appendChild(root);
    const [a, b] = ctx.params;

    // ---- entry editor (#/time/new, #/time/<id>/edit)
    if (a === 'new' || b === 'edit') {
      const id = a === 'new' ? null : a;
      drawForm(root, ctx, id);
      on(root, 'click', '[data-act]', (ev, t) => formAct(root, ctx, id, t.dataset.act));
      on(root, 'change', '[data-form-cust]', (ev, t) => { refillProjects(root.querySelector('[name="projectId"]'), t.value); updateHint(root); });
      on(root, 'change', '[name="projectId"],[name="itemId"],[name="rate"]', () => updateHint(root));
      return null;
    }

    // ---- timesheet & entries list (#/time)
    ST.view = ctx.query.view === 'list' ? 'list' : 'week';
    const draw = () => {
      const keep = document.activeElement?.getAttribute?.('data-focus');
      render(root, html`${pageHeader({
        title: 'Time tracking',
        subtitle: 'Track hours live or type them in. Billable time rolls into invoices with one click.',
        actions: html`${button('Log time', { kind: 'secondary', href: '#/time/new', iconName: 'plus' })}`,
      })}
      ${raw(timerCard())}
      ${tabs([{ id: 'week', label: 'Timesheet' }, { id: 'list', label: 'Entries' }], ST.view, (id) => `#/time?view=${id}`)}
      ${raw(ST.view === 'list' ? listView() : weekView(ctx))}`);
      afterDraw(root, ctx, draw);
      if (keep) root.querySelector(`[data-focus="${keep}"]`)?.focus();
    };
    draw();

    on(root, 'click', '[data-act]', (ev, t) => actClick(root, ctx, t.dataset.act, draw));
    on(root, 'change', '[data-k]', (ev, t) => saveCell(t, ctx, draw));
    on(root, 'change', '[data-timer="customer"]', (ev, t) => { ST.timerCust = t.value; refillProjects(root.querySelector('[data-timer="project"]'), t.value, false); });
    on(root, 'change', '[data-ar="customer"]', (ev, t) => { ST.addCust = t.value; draw(); });
    on(root, 'change', '[data-tf]', (ev, t) => { ST.lf[t.dataset.tf] = t.value; draw(); });

    // live clock: only the number changes, the page is not redrawn
    const iv = setInterval(() => {
      const c = root.querySelector('#tt-clock');
      const t = store.profile().timer;
      if (c && t && t.startedAt && !t.paused) c.textContent = hms(timerNow(t));
    }, 1000);
    ctx.onChange(() => draw());
    return () => clearInterval(iv);
  },
};

// ---------------------------------------------------------------- timer card
function timerCard() {
  const t = store.profile().timer;
  if (t && t.startedAt) return runningCard(t);
  const cust = ST.timerCust;
  return `<section class="card card-pad tt-timer tt-idle">
    <div class="tt-timer-body" style="width:100%">
      <div class="tt-state"><span class="tt-dot"></span>Timer stopped</div>
      <div class="tt-idle-grid">
        ${field({ label: 'Client', name: 'timerCustomer', type: 'select', value: cust, options: [['', 'No client (internal)'], ...customerOptions()], attrs: 'data-timer="customer"' })}
        ${field({ label: 'Project', name: 'timerProject', type: 'select', options: [['', 'No project'], ...projectOptions(cust || undefined)], attrs: 'data-timer="project"' })}
        ${field({ label: 'What are you working on?', name: 'timerDesc', placeholder: 'e.g. Logo concepts, round 2', attrs: 'data-timer="desc"' })}
        ${field({ label: 'Service', name: 'timerItem', type: 'select', options: [['', 'Default rate'], ...itemOptions((i) => i.type === 'service')], attrs: 'data-timer="item"' })}
        <div class="span-all"><label class="check"><input type="checkbox" data-timer="billable" checked><span>Billable to the client</span></label></div>
        <div class="tt-idle-foot">
          <span class="tt-hint">The timer keeps running across reloads. Stop it to save a time entry.</span>
          <button type="button" class="btn btn-primary btn-lg" data-act="t-start">${icon('play', 16)}<span>Start timer</span></button>
        </div>
      </div>
    </div>
  </section>`;
}
function runningCard(t) {
  const c = t.customerId ? store.find('customers', t.customerId) : null;
  const p = t.projectId ? store.find('projects', t.projectId) : null;
  const paused = !!t.paused;
  const el = timerNow(t);
  const meta = [c && c.name, p && p.name, t.description].filter(Boolean).join(' · ') || 'No client or description yet';
  return `<section class="card card-pad tt-timer ${paused ? 'tt-paused' : 'tt-running'}">
    <div class="tt-timer-body">
      <div class="tt-state"><span class="tt-dot"></span>${paused ? 'Paused' : 'Tracking'}${t.billable === false ? ' · not billable' : ''}</div>
      <div class="tt-clock" id="tt-clock">${hms(el)}</div>
      <div class="tt-meta">${esc(meta)}</div>
      ${el > 8 * 3600000 ? `<div class="callout callout-warn" style="margin-top:12px">${icon('alert', 16)}<span>This timer has run for over 8 hours. Stop it and check the time before you save.</span></div>` : ''}
    </div>
    <div class="tt-actions">
      <button type="button" class="btn btn-secondary btn-lg" data-act="t-pause">${icon(paused ? 'play' : 'pause', 16)}<span>${paused ? 'Resume' : 'Pause'}</span></button>
      <button type="button" class="btn btn-primary btn-lg" data-act="t-stop">${icon('stop', 16)}<span>Stop and save</span></button>
      <button type="button" class="btn btn-ghost btn-lg" data-act="t-discard">Discard</button>
    </div>
  </section>`;
}

function actClick(root, ctx, act, draw) {
  switch (act) {
    case 't-start': return startTimer(root, draw);
    case 't-pause': return togglePause();
    case 't-stop': return stopTimer(draw);
    case 't-discard': return discardTimer();
    case 'tt-add-row': return addRow(root, draw);
    case 'tt-copy': return copyLastWeek(ctx, draw);
    case 'bulk-invoice': return bulkInvoice(root);
    case 'week-prev': return ctx.navigate(`#/time?view=week&week=${addDays(weekStart(ctx.query.week || todayISO()), -7)}`);
    case 'week-next': return ctx.navigate(`#/time?view=week&week=${addDays(weekStart(ctx.query.week || todayISO()), 7)}`);
    case 'week-this': return ctx.navigate('#/time?view=week');
    default: return undefined;
  }
}

function startTimer(root, draw) {
  if (store.profile().timer?.startedAt) return toast('A timer is already running. Stop it first.', { kind: 'warn' });
  const g = (k) => root.querySelector(`[data-timer="${k}"]`);
  let customerId = g('customer').value || null;
  const projectId = g('project').value || null;
  const p = projectId ? store.find('projects', projectId) : null;
  if (!customerId && p) customerId = p.customerId || null;
  const now = Date.now();
  store.setProfile({
    timer: {
      startedAt: now, runFrom: now, accMs: 0, paused: false,
      customerId, projectId, itemId: g('item').value || null,
      description: g('desc').value.trim(), billable: !!g('billable').checked && !!customerId,
    },
  }, { silent: true });
  draw();
}
function togglePause() {
  const t = store.profile().timer; if (!t) return;
  const now = Date.now();
  const next = t.paused ? { ...t, paused: false, runFrom: now } : { ...t, paused: true, accMs: timerNow(t), runFrom: null };
  store.setProfile({ timer: next }, { silent: true });
}
function stopTimer(draw) {
  const t = store.profile().timer; if (!t) return;
  const date = toISO(new Date(t.startedAt));
  if (!assertUnlocked(date)) return;
  const minutes = roundMin(timerNow(t) / 60000);
  store.transact(() => {
    store.insert('timeEntries', {
      date, customerId: t.customerId || null, projectId: t.projectId || null, itemId: t.itemId || null,
      description: t.description || '', minutes, rate: null, billable: !!t.customerId && t.billable !== false,
    });
    store.setProfile({ timer: null }, { silent: true });
  });
  toast(`Saved ${hm(minutes)} to the timesheet`, { kind: 'ok' });
  draw();
}
async function discardTimer() {
  const ok = await confirmDialog({ title: 'Discard this timer?', text: 'The elapsed time will not be saved.', confirmLabel: 'Discard', danger: true });
  if (ok) store.setProfile({ timer: null }, { silent: true });
}

// ---------------------------------------------------------------- timesheet (week grid)
function weekView(ctx) {
  const today = todayISO();
  const mon = weekStart(ctx.query.week || today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const sun = days[6];
  const ents = store.where('timeEntries', (e) => e.date >= mon && e.date <= sun);
  const rows = new Map();
  const addKey = (k) => {
    if (rows.has(k)) return;
    const [c, p] = k.split('|');
    rows.set(k, { key: k, customerId: c || null, projectId: p || null });
  };
  ents.forEach((e) => addKey(keyOf(e.customerId, e.projectId)));
  ST.extraRows.forEach(addKey);
  const rowLabel = (r) => {
    const p = r.projectId ? store.find('projects', r.projectId) : null;
    const c = r.customerId ? store.find('customers', r.customerId) : null;
    return { primary: p?.name || c?.name || 'Internal time', sub: p && c ? c.name : c ? 'Client work' : 'No client' };
  };
  const list = [...rows.values()].sort((a, b) => rowLabel(a).primary.localeCompare(rowLabel(b).primary));
  const cells = new Map();
  for (const e of ents) {
    const k = `${keyOf(e.customerId, e.projectId)}|${e.date}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(e);
  }
  const dayMin = (d) => ents.filter((e) => e.date === d).reduce((s, e) => s + (Number(e.minutes) || 0), 0);
  const weekMin = ents.reduce((s, e) => s + (Number(e.minutes) || 0), 0);
  const billMin = ents.filter((e) => e.billable).reduce((s, e) => s + (Number(e.minutes) || 0), 0);
  const weekValue = ents.reduce((s, e) => s + valueOf(e), 0);
  const unbilled = store.where('timeEntries', (e) => e.billable && !e.invoiceId);
  const unbilledValue = unbilled.reduce((s, e) => s + valueOf(e), 0);
  const overDay = days.find((d) => dayMin(d) > 24 * 60);

  const head = `<tr><th>Client / project</th>${days.map((d) => `<th class="${d === today ? 'is-today' : ''}"><span>${dayName(d)}</span><small>${esc(fmtDate(d, 'short'))}</small></th>`).join('')}<th><span>Total</span></th></tr>`;
  const body = list.map((r) => {
    const lab = rowLabel(r);
    const rowMin = days.reduce((s, d) => s + (cells.get(`${r.key}|${d}`) || []).reduce((x, e) => x + (Number(e.minutes) || 0), 0), 0);
    const tds = days.map((d) => {
      const es = cells.get(`${r.key}|${d}`) || [];
      const min = es.reduce((x, e) => x + (Number(e.minutes) || 0), 0);
      const billed = es.some((e) => e.invoiceId);
      const readonly = es.length > 1 || billed;
      const title = billed ? 'Billed on an invoice' : es.length > 1 ? `${es.length} entries. Open the Entries tab to edit them.` : 'Enter hours (decimal or 1:30)';
      return `<td class="${d === today ? 'is-today' : ''}"><input type="number" inputmode="decimal" step="0.25" min="0" max="24" value="${min ? hrs(min) : ''}" data-k="${esc(r.key)}" data-d="${d}" ${readonly ? 'readonly' : ''} title="${esc(title)}" aria-label="${esc(lab.primary)} ${esc(fmtDate(d, 'short'))} hours"></td>`;
    }).join('');
    return `<tr><td><strong>${esc(lab.primary)}</strong><span class="tt-sub">${esc(lab.sub)}</span></td>${tds}<td class="tt-total">${hrs(rowMin) || '—'}</td></tr>`;
  }).join('');
  const foot = `<tr><td>Daily total</td>${days.map((d) => `<td class="${d === today ? 'is-today' : ''}">${hrs(dayMin(d)) || '—'}</td>`).join('')}<td>${hrs(weekMin)}</td></tr>`;

  const grid = list.length
    ? `<div class="tt-scroll"><table class="tt-grid"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>`
    : `<div class="tt-scroll">${String(emptyState({ title: 'No time logged this week', text: 'Type hours into a row, add a client or project below, or start the timer above.', iconName: 'clock' }))}</div>`;

  const addCust = ST.addCust;
  const addBar = `<div class="tt-add">
    ${field({ label: 'Client', name: 'addCust', type: 'select', value: addCust, options: [['', 'Internal (no client)'], ...customerOptions()], attrs: 'data-ar="customer" data-focus="addCust"' })}
    ${field({ label: 'Project', name: 'addProj', type: 'select', options: [['', 'No project'], ...projectOptions(addCust || undefined)], attrs: 'data-role="addProj"' })}
    <button type="button" class="btn btn-secondary" data-act="tt-add-row">${icon('plus', 16)}<span>Add row</span></button>
  </div>`;

  return `
    <div class="tt-strip">
      ${String(kpi({ label: 'Hours this week', value: `${hrs(weekMin) || '0'} h`, sub: `${hrs(billMin) || '0'} h billable` }))}
      ${String(kpi({ label: 'Billable value this week', value: money(weekValue), sub: 'At each entry’s rate' }))}
      ${String(kpi({ label: 'Unbilled value', value: money(unbilledValue), sub: `${unbilled.length} billable entr${unbilled.length === 1 ? 'y' : 'ies'} ready to invoice`, tone: unbilledValue ? 'warn' : '', href: '#/time?view=list' }))}
      ${String(kpi({ label: 'Week', value: `${fmtDate(mon, 'short')} – ${fmtDate(sun, 'short')}`, sub: parseISO(mon).getFullYear() + '' }))}
    </div>
    <section class="card">
      <div class="tt-toolbar">
        <div class="tt-week-nav">
          <button type="button" class="icon-btn" data-act="week-prev" aria-label="Previous week">${icon('chevron-left', 18)}</button>
          <strong>${esc(fmtDate(mon))} – ${esc(fmtDate(sun))}</strong>
          <button type="button" class="icon-btn" data-act="week-next" aria-label="Next week">${icon('chevron-right', 18)}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-act="week-this">This week</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-ghost btn-sm" data-act="tt-copy" title="Copy last week's rows and hours into this week">${icon('repeat', 15)}<span>Copy last week</span></button>
        </div>
      </div>
      ${overDay ? `<div class="callout callout-warn" style="margin:0 16px 12px">${icon('alert', 16)}<span>${esc(fmtDate(overDay))} has more than 24 hours logged. Check for duplicates.</span></div>` : ''}
      ${grid}
      ${addBar}
    </section>`;
}

function listRowsFor() {
  const { from, to } = rangeOf();
  const f = ST.lf;
  return store.where('timeEntries', (e) => e.date >= from && e.date <= to
    && (!f.cust || e.customerId === f.cust) && (!f.proj || e.projectId === f.proj)
    && (f.status === 'all' || stateOf(e) === f.status))
    .map((e) => ({ ...e, _cust: nameOf('customers', e.customerId, '—'), _proj: e.projectId ? nameOf('projects', e.projectId, '—') : '—', _rate: rateFor(e), _amt: valueOf(e), _state: stateOf(e), _min: Number(e.minutes) || 0 }));
}

let tbl = null;
function listView() {
  const r = ST.range;
  const f = ST.lf;
  const projs = projectOptions(f.cust || undefined);
  return `
    <section class="card">
      <div class="tt-toolbar" style="padding-bottom:0">
        <div class="filters" style="margin:0">
          ${field({ name: 'fCust', type: 'select', value: f.cust, options: [['', 'All clients'], ...customerOptions()], attrs: 'data-tf="cust" data-focus="cust" aria-label="Client"' })}
          ${field({ name: 'fProj', type: 'select', value: f.proj, options: [['', 'All projects'], ...projs], attrs: 'data-tf="proj" data-focus="proj" aria-label="Project"' })}
          ${field({ name: 'fStatus', type: 'select', value: f.status, options: [['all', 'All entries'], ['unbilled', 'Unbilled'], ['billed', 'Billed'], ['non_billable', 'Non-billable']], attrs: 'data-tf="status" data-focus="status" aria-label="Status"' })}
        </div>
        ${String(rangeControl({ preset: r.preset, from: r.from, to: r.to }))}
      </div>
      <div id="tt-table" style="padding:0 0 4px"></div>
    </section>`;
}

function afterDraw(root, ctx, draw) {
  bindRange(root, (range) => { ST.range = range; draw(); });
  if (ST.view !== 'list') return;
  const host = root.querySelector('#tt-table');
  if (!host) return;
  const rows = listRowsFor();
  const tot = rows.reduce((s, r) => s + r._min, 0);
  const totAmt = rows.reduce((s, r) => s + r._amt, 0);
  tbl = mountTable(host, {
    rows,
    selectable: true,
    search: (r) => `${r._cust} ${r._proj} ${r.description || ''}`,
    exportName: 'time-entries',
    defaultSort: { key: 'date', dir: 'desc' },
    rowHref: (r) => `#/time/${r.id}/edit`,
    pageSize: 25,
    toolbar: String(button('Create invoice from selected', { kind: 'primary', size: 'sm', iconName: 'file-text', act: 'bulk-invoice', attrs: 'disabled' })),
    onSelect: (ids) => { const b = root.querySelector('[data-act="bulk-invoice"]'); if (b) b.disabled = !ids.length; },
    empty: String(emptyState({ title: 'No time entries', text: 'Nothing matches these filters. Log time or widen the date range.', iconName: 'clock', action: html`<a class="btn btn-primary" href="#/time/new">Log time</a>` })),
    footer: () => html`<td colspan="4" class="a-right"><b>Totals</b></td><td class="a-right num">${hm(tot)}</td><td></td><td class="a-right">${money(totAmt)}</td><td></td>`,
    columns: [
      { key: 'date', label: 'Date', render: (r) => fmtDate(r.date, 'short') },
      { key: '_cust', label: 'Client', render: (r) => html`${r._cust}` },
      { key: '_proj', label: 'Project', hideSm: true, render: (r) => html`${r._proj}` },
      { key: 'description', label: 'Description', render: (r) => html`<span class="cell-main">${r.description || '—'}</span>` },
      { key: '_min', label: 'Hours', align: 'right', render: (r) => html`<span class="num">${hm(r._min)}</span>` },
      { key: '_rate', label: 'Rate', align: 'right', hideSm: true, render: (r) => (r._rate ? html`<span class="num">${money(r._rate)}</span>` : html`<span class="muted">—</span>`) },
      { key: '_amt', label: 'Billable', align: 'right', render: (r) => (r.billable ? money(r._amt) : html`<span class="muted">—</span>`) },
      { key: '_state', label: 'Status', render: (r) => stateBadge(r._state) },
    ],
  });
  // rows created by the table are not in the DOM until mounted; keep selection state in sync
  const b = root.querySelector('[data-act="bulk-invoice"]');
  if (b) b.disabled = true;
}

function bulkInvoice(root) {
  const ids = tbl ? tbl.selected() : [];
  const es = ids.map((id) => store.find('timeEntries', id)).filter(Boolean);
  if (!es.length) return toast('Select unbilled entries first.', { kind: 'info' });
  const notBillable = es.filter((e) => e.invoiceId || !e.billable);
  if (notBillable.length) return toast(`${notBillable.length} selected entr${notBillable.length === 1 ? 'y is' : 'ies are'} already billed or non-billable. Select unbilled entries only.`, { kind: 'warn', ms: 5000 });
  const customers = new Set(es.map((e) => e.customerId));
  if (customers.size > 1) return toast('Pick entries for one client at a time.', { kind: 'warn' });
  const cid = [...customers][0];
  if (!cid) return toast('These entries have no client. Assign a client before invoicing.', { kind: 'warn' });
  const noRate = es.find((e) => !rateFor(e));
  if (noRate) return toast(`An entry from ${fmtDate(noRate.date, 'short')} has no rate. Set a rate on the entry, project or service first.`, { kind: 'danger', ms: 6000 });
  location.hash = `#/invoices/new?customer=${encodeURIComponent(cid)}&time=${encodeURIComponent(ids.join(','))}`;
}

function saveCell(input, ctx, draw) {
  const key = input.dataset.k; const date = input.dataset.d;
  const [c, p] = key.split('|');
  const es = store.where('timeEntries', (e) => e.date === date && keyOf(e.customerId, e.projectId) === key);
  if (es.length > 1 || es.some((e) => e.invoiceId)) return draw();
  const one = es[0];
  const h = parseFloat(input.value);
  const minutes = Number.isFinite(h) ? Math.round(h * 60) : 0;
  if (minutes > 24 * 60) { toast('A single day cannot exceed 24 hours.', { kind: 'danger' }); return draw(); }
  if (!assertUnlocked(date)) return draw();
  if (!minutes) {
    if (one) deleteWithUndo('timeEntries', one.id, 'Entry removed');
    return draw();
  }
  if (one) store.update('timeEntries', one.id, { minutes });
  else {
    const item = lastItemFor(p || null, c || null);
    store.insert('timeEntries', { date, customerId: c || null, projectId: p || null, itemId: item, description: '', minutes, rate: null, billable: !!c });
  }
  draw();
}

function lastItemFor(projectId, customerId) {
  const last = store.where('timeEntries', (e) => e.itemId && (projectId ? e.projectId === projectId : e.customerId === customerId))
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return last?.itemId || null;
}

function addRow(root, draw) {
  const c = ST.addCust;
  const p = root.querySelector('[data-role="addProj"]')?.value || '';
  const k = keyOf(c, p);
  if (!ST.extraRows.includes(k)) ST.extraRows.push(k);
  draw();
}

function copyLastWeek(ctx, draw) {
  const mon = weekStart(ctx.query.week || todayISO());
  const prevMon = addDays(mon, -7);
  const prev = store.where('timeEntries', (e) => e.date >= prevMon && e.date < mon);
  let n = 0;
  store.transact(() => {
    for (const e of prev) {
      const nd = addDays(e.date, 7);
      if (!assertUnlocked(nd)) continue;
      const clash = store.where('timeEntries', (x) => x.date === nd && keyOf(x.customerId, x.projectId) === keyOf(e.customerId, e.projectId));
      if (clash.length) continue;
      store.insert('timeEntries', { date: nd, customerId: e.customerId || null, projectId: e.projectId || null, itemId: e.itemId || null, description: e.description || '', minutes: e.minutes, rate: e.rate ?? null, billable: !!e.billable });
      n++;
    }
  });
  toast(n ? `Copied ${n} entr${n === 1 ? 'y' : 'ies'} from last week` : 'Nothing to copy from last week', { kind: n ? 'ok' : 'info' });
  draw();
}

// ---------------------------------------------------------------- entry editor
function drawForm(root, ctx, id) {
  const e = id ? store.find('timeEntries', id) : null;
  if (id && !e) {
    render(root, html`${emptyState({ title: 'Time entry not found', text: 'It may have been deleted.', iconName: 'clock', action: html`<a class="btn btn-secondary" href="#/time">Back to time tracking</a>` })}`);
    return;
  }
  const q = ctx.query || {};
  const v = e || { date: todayISO(), customerId: q.customer || '', projectId: q.project || '', itemId: q.item || '', description: '', minutes: 60, rate: null, billable: !!(q.customer) };
  const billed = !!e?.invoiceId;
  const dis = billed ? ' disabled' : '';
  const inv = billed ? store.find('invoices', e.invoiceId) : null;
  const dur = hm(v.minutes);
  render(root, html`
    ${pageHeader({
      title: e ? 'Edit time entry' : 'Log time',
      subtitle: billed ? 'This entry is billed and locked.' : 'Hours are stored in minutes and rounded only when you bill.',
      back: '#/time?view=list',
    })}
    <section class="card" data-form>
      ${billed ? raw(`<div class="callout callout-ok" style="margin:16px 20px 0">${icon('check', 16)}<span>Billed on <a href="#/invoices/${esc(e.invoiceId)}"><b>${esc(inv?.number || 'an invoice')}</b></a>. Void or edit that invoice to change the time.</span></div>`) : ''}
      <div class="form-section">
        <div class="form-grid">
          ${field({ label: 'Date', name: 'date', type: 'date', value: v.date, required: true, attrs: dis })}
          ${field({ label: 'Duration', name: 'duration', value: dur, placeholder: '1:30', hint: 'Type 1:30, 1.5 or 90m', attrs: `inputmode="text"${dis}` })}
          ${field({ label: 'Client', name: 'customerId', type: 'select', value: v.customerId || '', options: [['', 'No client (internal)'], ...customerOptions()], attrs: `data-form-cust${dis}` })}
          ${field({ label: 'Project', name: 'projectId', type: 'select', value: v.projectId || '', options: [['', 'No project'], ...projectOptions(v.customerId || undefined)], attrs: dis })}
          ${field({ label: 'Service', name: 'itemId', type: 'select', value: v.itemId || '', options: [['', 'No service item'], ...itemOptions((i) => i.type === 'service')], attrs: dis })}
          ${field({ label: 'Rate per hour', name: 'rate', type: 'money', value: v.rate ?? '', placeholder: 'Inherit', hint: 'Leave blank to inherit the project, client or service rate.', attrs: dis })}
          <div class="span-2"><div class="tt-hint" data-rate-hint></div></div>
          ${field({ label: 'Description', name: 'description', type: 'textarea', value: v.description || '', rows: 2, placeholder: 'What was done', cls: 'span-all', attrs: dis })}
          <div class="span-all">${field({ name: 'billable', type: 'checkbox', value: !!v.billable, label: 'Billable to the client', hint: 'Billable hours roll into invoices. Non-billable hours still count for reporting.', attrs: dis })}</div>
        </div>
      </div>
      <div data-err></div>
      <div class="tt-foot">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${raw(e && !billed ? `<button type="button" class="btn btn-danger btn-sm" data-act="f-delete">${icon('trash', 15)}<span>Delete</span></button>` : '')}
          ${raw(e ? `<button type="button" class="btn btn-ghost btn-sm" data-act="f-dup">${icon('copy', 15)}<span>Duplicate to today</span></button>` : '')}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn btn-ghost" href="#/time?view=list">Cancel</a>
          ${raw(billed ? '' : `<button type="button" class="btn btn-primary" data-act="f-save">${e ? 'Save changes' : 'Save time entry'}</button>`)}
        </div>
      </div>
    </section>`);
  updateHint(root);
}

function updateHint(root) {
  const hint = root.querySelector('[data-rate-hint]');
  if (!hint) return;
  const g = (n) => root.querySelector(`[name="${n}"]`)?.value || '';
  const cust = g('customerId'); const proj = g('projectId'); const item = g('itemId'); const rv = g('rate').trim();
  if (rv) { hint.textContent = `Rate set on this entry: ${fmtRate(toCents(rv))}/h`; return; }
  const r = rateFor({ rate: null, customerId: cust || null, projectId: proj || null, itemId: item || null });
  const src = proj && store.find('projects', proj)?.rate ? 'project' : cust && store.find('customers', cust)?.hourlyRate ? 'client' : item && store.find('items', item)?.price ? 'service item' : 'profile default';
  hint.textContent = r ? `Will bill at ${fmtRate(r)}/h from the ${src}.` : 'No rate found. Set one here, on the project, or on the service.';
}
const fmtRate = (c) => `$${((Number(c) || 0) / 100).toFixed(2)}`;

function formErr(root, msg) {
  root.querySelector('[data-err]').innerHTML = `<div class="callout callout-danger" style="margin:16px 20px 0">${icon('alert', 16)}<span>${esc(msg)}</span></div>`;
}

function formAct(root, ctx, id, act) {
  const e = id ? store.find('timeEntries', id) : null;
  if (act === 'f-delete') {
    if (e && !assertUnlocked(e.date)) return;
    deleteWithUndo('timeEntries', id, 'Time entry deleted');
    return ctx.navigate('#/time?view=list');
  }
  if (act === 'f-dup') {
    if (!assertUnlocked(todayISO())) return;
    const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = e;
    const copy = store.insert('timeEntries', { ...rest, date: todayISO(), invoiceId: null });
    toast('Duplicated to today', { kind: 'ok' });
    return ctx.navigate(`#/time/${copy.id}/edit`);
  }
  if (act !== 'f-save') return;
  const g = (n) => root.querySelector(`[name="${n}"]`);
  const date = g('date').value;
  const minutes = parseDur(g('duration').value);
  const customerId = g('customerId').value || null;
  const billable = !!root.querySelector('[name="billable"]').checked;
  const rv = g('rate').value.trim();
  if (!date) return formErr(root, 'Pick a date for this entry.');
  if (!minutes || minutes > 24 * 60) return formErr(root, 'Enter a duration between 0:01 and 24:00, such as 1:30 or 1.5.');
  if (billable && !customerId) return formErr(root, 'Billable time needs a client. Pick a client or untick billable.');
  if (rv && toCents(rv) < 0) return formErr(root, 'Rate cannot be negative.');
  if (!assertUnlocked(date) || (e && !assertUnlocked(e.date))) return;
  const patch = {
    date, customerId, billable,
    projectId: g('projectId').value || null,
    itemId: g('itemId').value || null,
    description: g('description').value.trim(),
    minutes,
    rate: rv ? toCents(rv) : null,
  };
  if (e) store.update('timeEntries', e.id, patch);
  else store.insert('timeEntries', patch);
  toast(e ? 'Time entry updated' : 'Time logged', { kind: 'ok' });
  ctx.navigate('#/time?view=list');
}
