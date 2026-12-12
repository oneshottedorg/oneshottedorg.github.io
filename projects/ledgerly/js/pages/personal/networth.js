// Net worth: range selector (1M, 6M, 1Y, All), change this month and year, assets vs liabilities
// history, asset-class breakdown and allocation, and a per-account table.
import * as store from '../../core/store.js';
import { html, raw, on, money, mountTable, pageHeader, button, kpi, icon } from '../../core/ui.js';
import { lineChart, barChart, donutChart, bindChartTips, chartColor } from '../../core/charts.js';
import { todayISO, fmtMoney, monthRange, addMonths } from '../../core/util.js';
import * as P from './pledger.js';

const RANGES = [['1m', '1M'], ['6m', '6M'], ['1y', '1Y'], ['all', 'All']];

export function render(el, ctx) {
  const range = RANGES.some((r) => r[0] === ctx.query?.range) ? ctx.query.range : '1y';
  const draw = () => {
    const today = todayISO();
    const mk = today.slice(0, 7);
    const byAcc = P.txnsByAccount();
    const now = P.breakdown(today, byAcc);
    const startMonth = P.shiftMonth(mk, -1);
    const nwStartMonth = P.netWorthAsOf(P.monthEndAsOf(startMonth), byAcc);
    const nwStartYear = P.netWorthAsOf(`${Number(today.slice(0, 4)) - 1}-12-31`, byAcc);
    const monthDelta = now.netWorth - nwStartMonth;
    const yearDelta = now.netWorth - nwStartYear;

    const n = range === '1m' ? 2 : range === '6m' ? 7 : range === '1y' ? 13 : Math.min(120, Math.max(2, monthRange(P.firstDataMonth() + '-01', today).length));
    const keys = monthRange(addMonths(today, -(n - 1)).slice(0, 7) + '-01', today);
    const series = P.netWorthSeries(0, keys.length ? keys : [mk]);
    const labels = series.map((s) => s.label);
    const ranged = series.length ? series : [];

    const accountRows = P.breakdown(today, byAcc).rows.map((r) => {
      const prev = P.netEffect(r.acc, P.monthEndAsOf(startMonth), byAcc);
      const yStart = P.netEffect(r.acc, `${Number(today.slice(0, 4)) - 1}-12-31`, byAcc);
      const cur = P.netEffect(r.acc, today, byAcc);
      return { id: r.acc.id, acc: r.acc, debt: r.debt, now: cur, month: cur - prev, year: cur - yStart, kind: r.acc.kind };
    });
    const investable = accountRows.filter((r) => !r.debt && r.now > 0).map((r, i) => ({ label: r.acc.name, value: r.now, color: r.acc.color || chartColor(i) }));
    const classes = [
      { label: 'Cash', value: now.cash, color: 'var(--chart-1)' },
      { label: 'Investments', value: now.invest, color: 'var(--chart-3)' },
      { label: 'Property & vehicles', value: now.property, color: 'var(--chart-2)' },
    ].filter((c) => c.value > 0);

    el.innerHTML = String(html`
      ${P.personalTabs('networth')}
      ${pageHeader({
        title: 'Net worth',
        subtitle: 'Assets minus debts, rebuilt month by month from your transactions and valuations.',
        actions: html`${button('Record a valuation', { href: '#/personal/accounts', iconName: 'trending-up' })}`,
      })}
      <div class="grid grid-3 mb">
        ${kpi({ label: 'Net worth today', value: money(now.netWorth), tone: now.netWorth < 0 ? 'danger' : null, sub: `Assets ${fmtMoney(now.assets)} · debts ${fmtMoney(now.debts)}` })}
        ${kpi({ label: 'Change this month', value: money(monthDelta), tone: monthDelta < 0 ? 'danger' : 'ok', sub: `Since the end of ${P.mLabel(startMonth)}` })}
        ${kpi({ label: 'Change this year', value: money(yearDelta), tone: yearDelta < 0 ? 'danger' : 'ok', sub: `Since 31 December ${Number(today.slice(0, 4)) - 1}` })}
      </div>

      <div class="card mb">
        <div class="card-head">
          <h2>Net worth over time</h2>
          <div class="pw-nw-seg" role="group" aria-label="Range">${RANGES.map(([k, l]) => html`<button type="button" data-range="${k}" class="${range === k ? 'active' : ''}" aria-pressed="${range === k}">${l}</button>`)}</div>
        </div>
        <div class="card-body" data-nw-line>${raw(lineChart({ labels, series: [{ name: 'Net worth', values: ranged.map((s) => s.net), color: 'var(--accent)', area: true }], height: 240 }))}</div>
      </div>
      <div class="pw-two mb">
        <div class="card">
          <div class="card-head"><h2>Assets vs liabilities</h2><span class="small muted">Debts shown below zero</span></div>
          <div class="card-body" data-nw-bars>${raw(barChart({ labels, stacked: true, series: [{ name: 'Assets', values: ranged.map((s) => s.assets), color: 'var(--chart-1)' }, { name: 'Debts', values: ranged.map((s) => -s.liabilities), color: 'var(--chart-4)' }], height: 220 }))}</div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Where it sits today</h2></div>
          <div class="card-body">
            ${classes.length ? html`<div class="pw-donut-wrap"><div data-nw-donut>${raw(donutChart({ items: classes, size: 150, centerLabel: 'assets', centerValue: fmtMoney(now.assets, { whole: true }) }))}</div>
              <ul class="pw-legend-list">${classes.map((c) => html`<li><i class="pw-dot" style="background:${c.color}"></i>${c.label}<span>${raw(fmtMoney(c.value))}</span></li>`)}</ul></div>` : html`<div class="empty-mini">Add accounts with balances to see allocation.</div>`}
            ${investable.length ? html`<h3 class="section-title mt" style="font-size:13px">Investable allocation</h3><ul class="pw-legend-list">${investable.map((i) => html`<li><i class="pw-dot" style="background:${i.color}"></i>${i.label}<span>${raw(fmtMoney(i.value))}</span></li>`)}</ul>` : ''}
          </div>
        </div>
      </div>

      <div id="nw-table"></div>
      <p class="hint mt">Accounts marked "not in net worth" are left out of these totals. Property and vehicles use your latest valuation.</p>
    `);

    const table = mountTable(el.querySelector('#nw-table'), {
      columns: [
        { key: 'name', label: 'Account', render: (r) => html`<span class="cell-main">${r.acc.name}</span><span class="cell-sub">${P.KIND_LABEL[r.kind] || r.kind}</span>` },
        { key: 'now', label: 'Now', align: 'right', render: (r) => money(r.now) },
        { key: 'month', label: 'This month', align: 'right', hideSm: true, render: (r) => money(r.month) },
        { key: 'year', label: 'This year', align: 'right', hideSm: true, render: (r) => money(r.year) },
      ],
      rows: accountRows.sort((a, b) => b.now - a.now), exportName: 'net-worth-accounts', pageSize: 50,
      search: (r) => r.acc.name, rowHref: (r) => `#/personal/accounts/${r.id}`,
      footer: (list) => html`<td class="a-right" colspan="1">Net worth</td><td class="a-right">${money(list.reduce((s, r) => s + (r.debt ? -r.now : r.now), 0))}</td><td class="a-right hide-sm">${money(list.reduce((s, r) => s + (r.debt ? -r.month : r.month), 0))}</td><td class="a-right hide-sm">${money(list.reduce((s, r) => s + (r.debt ? -r.year : r.year), 0))}</td>`,
    });
    bindChartTips(el.querySelector('[data-nw-line]'));
    bindChartTips(el.querySelector('[data-nw-bars]'));
    bindChartTips(el.querySelector('[data-nw-donut]'));
    return table;
  };
  let table = draw();
  const unbind = [on(el, 'click', '[data-range]', (e, t) => ctx.navigate(`#/personal/networth?range=${t.dataset.range}`))];
  ctx.onChange(() => { table?.destroy?.(); table = draw(); });
  return () => { unbind.forEach((u) => u()); table?.destroy?.(); };
}
