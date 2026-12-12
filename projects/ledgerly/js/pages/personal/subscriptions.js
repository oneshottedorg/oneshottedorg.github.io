// Subscriptions: recurring charges detected from personal transactions, with monthly and annual totals,
// next expected date, price-increase flags, and confirm / not-a-subscription / cancelled actions.
// Choices are stored in profile.subscriptionPrefs keyed by the normalized payee.
import * as store from '../../core/store.js';
import { html, raw, on, money, mountTable, pageHeader, button, kpi, icon, toast, badge, emptyState } from '../../core/ui.js';
import { todayISO, fmtDate, fmtMoney } from '../../core/util.js';
import * as P from './pledger.js';

export function render(el, ctx) {
  const draw = () => {
    const today = todayISO();
    const all = P.detectSubscriptions(today);
    const prefs = store.profile().subscriptionPrefs || {};
    const live = all.filter((s) => !s.cancelled);
    const cancelled = all.filter((s) => s.cancelled);
    const monthly = live.reduce((s, x) => s + x.monthly, 0);
    const annual = live.reduce((s, x) => s + x.annual, 0);
    const hikes = live.filter((x) => x.priceUp).length;

    el.innerHTML = String(html`
      ${P.personalTabs('subscriptions')}
      ${pageHeader({
        title: 'Subscriptions',
        subtitle: 'Found automatically from repeat charges with the same payee, interval and amount. Confirm or dismiss each one.',
        actions: button('Transactions', { href: '#/personal/transactions', iconName: 'wallet' }),
      })}
      <div class="grid grid-4 mb pw-subs-kpi">
        ${kpi({ label: 'Monthly cost', value: money(-monthly), sub: `${live.length} active` })}
        ${kpi({ label: 'Annual cost', value: money(-annual), sub: 'Monthly × 12' })}
        ${kpi({ label: 'Price increases', value: String(hikes), tone: hikes ? 'warn' : null, sub: 'Charges up more than 5%' })}
        ${kpi({ label: 'Cancelled', value: String(cancelled.length), sub: 'Marked by you' })}
      </div>
      ${all.length ? '' : emptyState({ title: 'No recurring charges found', text: 'We look for at least three charges from the same payee at a steady interval. Import a few months of transactions to detect them.', action: html`<a class="btn btn-primary" href="#/personal/transactions/import">Import CSV</a>`, iconName: 'repeat' })}
      <div id="subs-table"></div>
      ${cancelled.length ? html`<h2 class="section-title mt-lg">Cancelled</h2><div class="card card-pad"><ul class="list-plain">${cancelled.map((s) => html`<li class="list-row"><span class="grow"><span class="cell-main">${s.name}</span><span class="cell-sub">Last charged ${fmtDate(s.lastDate)} · ${money(-s.avg)} ${s.freqLabel.toLowerCase()}</span></span><button class="btn btn-secondary btn-sm" data-sub-act="restore" data-key="${s.key}">Restore</button></li>`)}</ul></div>` : ''}
      <p class="hint mt">Subscriptions here are charges that repeat. Bills (rent, utilities, insurance) show up too; use "Not a subscription" to hide any you do not want tracked.</p>
    `);

    const rows = live.map((s) => ({ ...s, id: s.key, status: s.lapsed ? 'lapsed' : prefs[s.key] === 'subscription' ? 'confirmed' : 'detected' }));
    const table = mountTable(el.querySelector('#subs-table'), {
      columns: [
        { key: 'name', label: 'Payee', render: (r) => html`<span class="cell-main">${r.name}</span>${r.priceUp ? html`<span class="pw-pill">price up</span>` : ''}${r.longRunning ? html`<span class="pw-pill info">12+ months</span>` : ''}${r.lapsed ? html`<span class="pw-pill muted">no recent charge</span>` : ''}<span class="cell-sub">${r.count} charges · ${fmtDate(r.first, 'short')} to ${fmtDate(r.lastDate, 'short')}</span>` },
        { key: 'freq', label: 'Frequency', hideSm: true, sort: (r) => r.freqLabel, render: (r) => badge(r.freq === 'monthly' ? 'active' : 'muted', r.freqLabel) },
        { key: 'avg', label: 'Average', align: 'right', sort: (r) => r.avg, render: (r) => money(-r.avg) },
        { key: 'lastAmt', label: 'Last charge', align: 'right', hideSm: true, sort: (r) => r.lastAmt, render: (r) => money(-r.lastAmt) },
        { key: 'next', label: 'Next expected', hideSm: true, sort: (r) => r.nextDate || '~', render: (r) => (r.nextDate ? fmtDate(r.nextDate, 'short') : '—') },
        { key: 'annual', label: 'Annual cost', align: 'right', sort: (r) => r.annual, render: (r) => money(-r.annual) },
        { key: 'actions', label: '', align: 'right', sort: false, csv: false, render: (r) => html`<span class="row" style="justify-content:flex-end;gap:4px;flex-wrap:nowrap">
          ${r.status === 'confirmed' ? '' : button('Confirm', { size: 'sm', attrs: `data-sub-act="confirm" data-key="${r.key}"` })}
          <button class="btn btn-ghost btn-sm" data-sub-act="cancelled" data-key="${r.key}">Cancelled</button>
          <button class="btn btn-ghost btn-sm" data-sub-act="not" data-key="${r.key}">Not a subscription</button></span>` },
      ],
      rows,
      search: (r) => `${r.name} ${r.freqLabel}`,
      defaultSort: { key: 'annual', dir: 'desc' },
      pageSize: 30, exportName: 'subscriptions',
      footer: (list) => html`<td colspan="5" class="a-right">Total of ${list.length}</td><td class="a-right">${money(-list.reduce((s, r) => s + r.annual, 0))}</td><td></td>`,
    });
    return table;
  };

  let table = draw();
  const setPref = (key, value, label) => {
    const prefsNow = { ...(store.profile().subscriptionPrefs || {}) };
    if (value) prefsNow[key] = value; else delete prefsNow[key];
    store.setProfile({ subscriptionPrefs: prefsNow }, { summary: `${label}: ${key}` });
  };
  const unbind = [
    on(el, 'click', '[data-sub-act]', (e, t) => {
      const act = t.dataset.subAct, key = t.dataset.key;
      if (act === 'confirm') { setPref(key, 'subscription', 'Confirmed subscription'); toast('Marked as a subscription', { ms: 1800 }); }
      if (act === 'cancelled') { setPref(key, 'cancelled', 'Marked cancelled'); toast('Marked as cancelled. It stays out of your totals.', { ms: 2400 }); }
      if (act === 'restore') { setPref(key, null, 'Restored'); toast('Restored to your active list', { ms: 1800 }); }
      if (act === 'not') {
        setPref(key, 'not', 'Not a subscription');
        toast('Hidden from subscriptions', { kind: 'info', action: { label: 'Undo', onClick: () => setPref(key, null, 'Undo') } });
      }
      table?.destroy?.();
      table = draw();
    }),
  ];
  ctx.onChange(() => { table?.destroy?.(); table = draw(); });
  return () => { unbind.forEach((u) => u()); table?.destroy?.(); };
}
