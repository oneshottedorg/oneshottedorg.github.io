// Personal overview: net worth headline and trend, cash/investments/debts, this month's spending,
// upcoming bills, goals, owner's draws from the business, accounts and recent transactions.
import * as store from '../../core/store.js';
import { html, raw, on, money, pageHeader, button, kpi, icon, badge, emptyState } from '../../core/ui.js';
import { lineChart, donutChart, bindChartTips, chartColor } from '../../core/charts.js';
import { todayISO, fmtDate, fmtMoney, startOfYear, startOfMonth, addDays, monthLabel } from '../../core/util.js';
import * as P from './pledger.js';

export function render(el, ctx) {
  const draw = () => {
    const today = todayISO();
    const mk = today.slice(0, 7);
    const byAcc = P.txnsByAccount();
    const now = P.breakdown(today, byAcc);
    const prevEnd = P.shiftMonth(mk, -1);
    const prevNw = P.netWorthAsOf(P.monthEndAsOf(prevEnd), byAcc);
    const monthChange = now.netWorth - prevNw;
    const series = P.netWorthSeries(12);
    const spendM = P.spendMap(mk);
    const cats = P.categories();
    const expenseCats = cats.filter((c) => c.kind !== 'income');
    let spentTotal = 0, budgetTotal = 0;
    const catRows = [];
    for (const c of expenseCats) {
      const m = P.catMonth(c, mk);
      if (c.group !== 'Savings' && c.group !== 'Debt') spentTotal += m.spent;
      if (c.group !== 'Savings' && c.group !== 'Debt') budgetTotal += m.budgeted;
      if (m.spent > 0) catRows.push({ id: c.id, name: c.name, color: c.color, spent: m.spent, budgeted: m.budgeted });
    }
    const uncat = spendM.get('') || 0;
    if (uncat > 0) catRows.push({ id: '', name: 'Uncategorized', color: '#9aa39f', spent: uncat, budgeted: 0 });
    catRows.sort((a, b) => b.spent - a.spent);
    const top = catRows.slice(0, 6);
    const rest = catRows.slice(6).reduce((s, r) => s + r.spent, 0);
    const donutItems = [...top.map((r, i) => ({ label: r.name, value: r.spent, color: r.color || chartColor(i) })), ...(rest ? [{ label: 'Other', value: rest, color: 'var(--chart-8)' }] : [])];

    const merchants = new Map();
    for (const t of store.where('pTransactions', (x) => x.date.slice(0, 7) === mk && Number(x.amount) < 0 && !x.transferPairId)) {
      const k = t.payee || 'Unknown';
      merchants.set(k, (merchants.get(k) || 0) - Number(t.amount));
    }
    const topMerch = [...merchants.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

    const subs = P.detectSubscriptions(today).filter((s) => !s.cancelled && !s.lapsed && s.nextDate);
    const soon = addDays(today, 30);
    const upcoming = subs.filter((s) => s.nextDate <= soon).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
    const goals = store.where('goals', (g) => !g.archived).map((g) => ({ g, s: P.goalStatus(g, today) }));
    const draws = store.where('pTransactions', (t) => t.linkedTransferId && Number(t.amount) > 0 && t.date >= startOfYear(today) && t.date <= today);
    const drawTotal = draws.reduce((s, t) => s + Number(t.amount), 0);
    const bizNet = P.businessNetIncome(startOfYear(today), today);
    const recent = store.all('pTransactions').slice().sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 8);
    const accounts = P.pAccounts().map((a) => ({ a, bal: P.balanceAsOf(a, today, byAcc) }));
    const hasAny = store.all('pAccounts').length || store.all('pTransactions').length;

    el.innerHTML = String(html`
      ${P.personalTabs('overview')}
      ${pageHeader({
        eyebrow: 'Household money',
        title: 'Personal overview',
        subtitle: `As of ${fmtDate(today)}. Kept apart from the business books.`,
        actions: html`${button('Add transaction', { kind: 'primary', href: '#/personal/transactions/new', iconName: 'plus' })}${button('New account', { href: '#/personal/accounts/new', iconName: 'wallet' })}`,
      })}
      ${!hasAny ? emptyState({ title: 'Start with an account', text: 'Add a checking account, a credit card or an investment account, then log a few transactions to see your net worth move.', action: html`<a class="btn btn-primary" href="#/personal/accounts/new">Add an account</a>` }) : ''}
      <div class="pw-hero">
        <div class="card pw-hero-main">
          <div class="kpi-label">Net worth</div>
          <div class="pw-big ${now.netWorth < 0 ? 'neg' : ''}">${raw(fmtMoney(now.netWorth))}</div>
          <div class="pw-delta">
            <b class="${monthChange >= 0 ? 'pw-up' : 'pw-down'}">${monthChange >= 0 ? '▲' : '▼'} ${raw(fmtMoney(Math.abs(monthChange)))}</b> this month
            · assets ${raw(fmtMoney(now.assets))} less debts ${raw(fmtMoney(now.debts))}
          </div>
        </div>
        <div class="card pw-hero-chart">
          <div class="row-between" style="padding:4px 6px 0"><span class="section-title" style="margin:0">Last 12 months</span><a href="#/personal/networth" class="small">Details</a></div>
          <div data-nw-chart>${raw(lineChart({ labels: series.map((s) => s.label), series: [{ name: 'Net worth', values: series.map((s) => s.net), color: 'var(--accent)', area: true }], height: 170 }))}</div>
        </div>
      </div>

      <div class="grid grid-4 mb">
        ${kpi({ label: 'Cash', value: money(now.cash), sub: 'Checking, savings, cash' })}
        ${kpi({ label: 'Investments', value: money(now.invest), sub: 'Brokerage and retirement' })}
        ${kpi({ label: 'Property & vehicles', value: money(now.property), sub: 'Manual valuations' })}
        ${kpi({ label: 'Owed on debts', value: money(now.debts), tone: now.debts ? 'warn' : null, sub: `${P.debtAccounts().length} debt account${P.debtAccounts().length === 1 ? '' : 's'}`, href: '#/personal/debts' })}
      </div>

      <div class="pw-two">
        <div class="pw-stack">
          <div class="card">
            <div class="card-head"><h2>Spending this month</h2><a href="#/personal/budget" class="small">${budgetTotal ? `${raw(fmtMoney(spentTotal))} of ${raw(fmtMoney(budgetTotal))} budget` : 'Set up budget'}</a></div>
            <div class="card-body">
              ${top.length ? html`<div class="pw-donut-wrap">
                <div data-donut>${raw(donutChart({ items: donutItems, size: 160, centerLabel: monthLabel(mk, true), centerValue: fmtMoney(spentTotal, { whole: true }) }))}</div>
                <ul class="pw-legend-list">${donutItems.map((d, i) => html`<li><i class="pw-dot" style="background:${d.color || chartColor(i)}"></i>${d.label}<span>${raw(fmtMoney(d.value))}</span></li>`)}</ul>
              </div>` : html`<div class="empty-mini">No spending recorded this month yet.</div>`}
              ${top.length ? html`<div class="mt">${top.map((r) => html`<div class="pw-cat"><span>${r.name}</span>${money(r.spent)}${r.budgeted ? html`<div class="progress ${r.spent > r.budgeted ? 'danger' : r.spent > r.budgeted * 0.8 ? 'warn' : ''}"><i style="width:${Math.min(100, (r.spent / r.budgeted) * 100).toFixed(1)}%"></i></div><small>${raw(fmtMoney(r.budgeted))} budget</small>` : ''}</div>`)}</div>` : ''}
            </div>
          </div>
          <div class="card">
            <div class="card-head"><h2>Top merchants this month</h2></div>
            <div class="card-body">
              ${topMerch.length ? html`<ul class="stat-list">${topMerch.map(([n, v]) => html`<li><span>${n}</span>${money(-v)}</li>`)}</ul>` : html`<div class="empty-mini">Nothing yet.</div>`}
            </div>
          </div>
        </div>

        <div class="pw-stack">
          <div class="card">
            <div class="card-head"><h2>Upcoming bills and subscriptions</h2><a href="#/personal/subscriptions" class="small">All</a></div>
            <div class="card-body">
              ${upcoming.length ? upcoming.map((s) => html`<div class="pw-bill">
                <div class="pw-date"><small>${monthLabel(s.nextDate.slice(0, 7)).slice(0, 3)}</small><b>${s.nextDate.slice(8, 10)}</b></div>
                <div style="flex:1;min-width:0"><div class="cell-main" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${s.name}</div><span class="cell-sub">${s.freqLabel}</span></div>
                ${money(-s.avg)}
              </div>`) : html`<div class="empty-mini">Nothing due in the next 30 days.</div>`}
              ${subs.length ? html`<p class="hint mt" style="margin-bottom:0">${subs.length} recurring charge${subs.length === 1 ? '' : 's'} detected, about ${raw(fmtMoney(subs.reduce((s, x) => s + x.monthly, 0)))} a month.</p>` : ''}
            </div>
          </div>
          <div class="card">
            <div class="card-head"><h2>Goals</h2><a href="#/personal/goals" class="small">Manage</a></div>
            <div class="card-body">
              ${goals.length ? goals.slice(0, 5).map(({ g, s }) => html`<div class="pw-goal">
                <div class="pw-goal-top"><span class="cell-main">${g.name}</span>${badge(s.status, s.status === 'on_track' ? 'on track' : s.status === 'complete' ? 'done' : s.status)}</div>
                <div class="progress ${s.status === 'behind' ? 'warn' : s.status === 'complete' ? '' : ''}"><i style="width:${(s.pct * 100).toFixed(1)}%;background:${g.color || 'var(--accent)'}"></i></div>
                <div class="small muted" style="margin-top:4px">${raw(fmtMoney(s.saved))} of ${raw(fmtMoney(s.target))} · ${(s.pct * 100).toFixed(0)}%</div>
              </div>`) : html`<div class="empty-mini">Set a savings goal to track progress here.</div>`}
            </div>
          </div>
          <div class="card card-pad">
            <div class="kpi-label">Owner's draws this year</div>
            <div class="kpi-value" style="font-size:24px">${raw(fmtMoney(drawTotal))}</div>
            <div class="kpi-sub">Money moved from the business to you. This is a transfer, not wages or income.</div>
            ${bizNet != null ? html`<hr><div class="kpi-label">Business net income YTD</div><div class="row-between"><span class="kpi-value" style="font-size:20px">${raw(fmtMoney(bizNet))}</span><a class="small" href="#/reports">Open report</a></div><div class="kpi-sub">Read only, from the business books.</div>` : ''}
          </div>
        </div>
      </div>

      <div class="grid grid-2 mt">
        <div class="card">
          <div class="card-head"><h2>Accounts</h2><a href="#/personal/accounts" class="small">Manage</a></div>
          <div class="card-body">
            ${accounts.length ? accounts.map(({ a, bal }) => html`<a class="pw-acct-link" href="#/personal/accounts/${a.id}">
              <span class="pw-dot" style="background:${a.color || 'var(--accent)'}"></span>
              <span class="grow"><span class="cell-main">${a.name}</span><small>${P.KIND_LABEL[a.kind] || a.kind}${a.mask ? ' · •••• ' + a.mask : ''}</small></span>
              <span class="num ${P.isDebt(a) ? 'neg' : ''}">${raw(fmtMoney(P.isDebt(a) ? -bal : bal))}</span>
            </a>`) : html`<div class="empty-mini">No accounts yet. <a href="#/personal/accounts/new">Add one</a>.</div>`}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Recent transactions</h2><a href="#/personal/transactions" class="small">All transactions</a></div>
          <div class="card-body" style="padding-top:4px">
            ${recent.length ? html`<ul class="list-plain">${recent.map((t) => html`<li class="list-row">
              <span class="grow"><a class="cell-main" href="#/personal/transactions/${t.id}/edit" style="color:var(--ink)">${t.payee || '—'}</a><span class="cell-sub">${fmtDate(t.date, 'short')} · ${t.transferPairId ? 'Transfer' : (store.find('pCategories', t.categoryId)?.name || 'Uncategorized')}</span></span>
              ${money(t.amount)}
            </li>`)}</ul>` : html`<div class="empty-mini">No transactions yet.</div>`}
          </div>
        </div>
      </div>
    `);
    bindChartTips(el.querySelector('[data-nw-chart]'));
    bindChartTips(el.querySelector('[data-donut]'));
  };
  draw();
  ctx.onChange(draw);
}
