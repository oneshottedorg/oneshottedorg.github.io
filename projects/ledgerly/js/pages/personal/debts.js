// Debt payoff: debts list, extra-payment slider, avalanche vs snowball vs custom order side by side,
// balance-over-time chart, payoff order, and a consolidation what-if. Interest is an estimate (APR/12 monthly).
import * as store from '../../core/store.js';
import { html, raw, on, money, pageHeader, button, icon, toast, emptyState, badge } from '../../core/ui.js';
import { lineChart, bindChartTips } from '../../core/charts.js';
import { todayISO, fmtDate, fmtMoney, addMonths, monthLabel, toCents } from '../../core/util.js';
import * as P from './pledger.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STRATS = [['minimum', 'Minimums only'], ['avalanche', 'Avalanche'], ['snowball', 'Snowball'], ['custom', 'Custom order']];

export function render(el, ctx) {
  const st = { strategy: ctx.query?.strategy || 'avalanche', extra: Number(ctx.query?.extra) || 0 };
  const draw = () => {
    const debts = P.debtAccounts().filter((d) => P.balanceAsOf(d) > 0);
    const list = debts.map((d) => ({ id: d.id, name: d.name, balance: P.balanceAsOf(d), apr: Number(d.apr) || 0, minPayment: Number(d.minPayment) || 0, dueDay: d.dueDay, kind: d.kind }));
    const profile = store.profile();
    const custom = (profile.debtOrder || []).filter((id) => list.some((d) => d.id === id));
    const customOrder = [...custom, ...list.map((d) => d.id).filter((id) => !custom.includes(id))];
    const totalBal = list.reduce((s, d) => s + d.balance, 0);
    const totalMin = list.reduce((s, d) => s + (d.minPayment || Math.max(2500, Math.round(d.balance * 0.02))), 0);
    const maxSlider = Math.max(10000, Math.ceil((totalBal / 4) / 2500) * 2500);
    st.extra = Math.min(st.extra, maxSlider);

    const run = (strategy, extra, roll = true) => P.simulateDebts(list, { extra, order: strategy === 'custom' ? 'custom' : strategy, custom: customOrder, roll });
    const minimum = run('minimum', 0, false);
    const avalanche = run('avalanche', st.extra);
    const snowball = run('snowball', st.extra);
    const customRes = run('custom', st.extra);
    const res = { minimum, avalanche, snowball, custom: customRes };
    const selected = res[st.strategy] || avalanche;
    const bestKey = ['avalanche', 'snowball', 'custom'].sort((a, b) => res[a].totalInterest - res[b].totalInterest || res[a].months - res[b].months)[0];
    const interestSaved = (r) => Math.max(0, minimum.totalInterest - r.totalInterest);
    const monthsSaved = (r) => (minimum.finished && r.finished ? Math.max(0, minimum.months - r.months) : null);

    const maxLen = Math.max(...Object.values(res).map((r) => r.series.length), 2);
    const labelFor = (i) => monthLabel(addMonths(todayISO(), i).slice(0, 7));
    const labels = Array.from({ length: Math.min(maxLen, 120) }, (_, i) => labelFor(i));
    const pad = (arr) => labels.map((_, i) => (i < arr.length ? arr[i] : null));
    const chart = lineChart({
      labels,
      series: [
        { name: 'Minimums only', values: pad(minimum.series), color: 'var(--chart-8)', dashed: true },
        { name: 'Avalanche', values: pad(avalanche.series), color: 'var(--chart-1)' },
        { name: 'Snowball', values: pad(snowball.series), color: 'var(--chart-2)' },
      ],
      height: 240,
    });

    const cells = (r, key) => {
      const label = { minimum: 'Minimums only', avalanche: 'Avalanche', snowball: 'Snowball', custom: 'Custom order' }[key];
      return html`<div class="card pw-strat ${bestKey === key && key !== 'minimum' ? 'best' : ''}">
        <h3>${label}</h3>
        <div class="big">${r.finished ? fmtDate(r.payoffDate) : 'Not paid off'}</div>
        <div class="row-k"><span>Months</span><b>${r.finished ? r.months : '—'}</b></div>
        <div class="row-k"><span>Total interest (est.)</span><b class="num">${raw(fmtMoney(r.totalInterest))}</b></div>
        <div class="row-k"><span>Interest saved vs minimums</span><b class="num pos">${key === 'minimum' ? '—' : raw(fmtMoney(interestSaved(r)))}</b></div>
        ${monthsSaved(r) != null && key !== 'minimum' ? html`<div class="row-k"><span>Months saved</span><b>${monthsSaved(r)}</b></div>` : ''}
        ${bestKey === key && key !== 'minimum' ? html`<span class="badge badge-ok" style="align-self:flex-start">Lowest interest</span>` : ''}
      </div>`;
    };

    el.innerHTML = String(html`
      ${P.personalTabs('debts')}
      ${pageHeader({
        title: 'Debt payoff',
        subtitle: 'Compare ways to clear your debts. Interest is an estimate: each month balance × APR ÷ 12.',
        actions: html`${button('Add debt', { kind: 'primary', href: '#/personal/accounts/new', iconName: 'plus' })}`,
      })}
      ${!list.length ? emptyState({ title: 'No debts to plan', text: 'Add a credit card, loan or mortgage with its APR and minimum payment to compare payoff plans.', action: html`<a class="btn btn-primary" href="#/personal/accounts/new">Add a debt</a>`, iconName: 'trending-down' }) : html`
      <div class="grid grid-3 mb">
        <div class="card kpi"><div class="kpi-label">Total owed</div><div class="kpi-value tone-warn">${money(totalBal)}</div><div class="kpi-sub">${list.length} debt${list.length === 1 ? '' : 's'}</div></div>
        <div class="card kpi"><div class="kpi-label">Minimums per month</div><div class="kpi-value">${money(totalMin)}</div><div class="kpi-sub">Required across all debts</div></div>
        <div class="card kpi"><div class="kpi-label">Debt-free date</div><div class="kpi-value">${selected.finished ? fmtDate(selected.payoffDate, 'short') : '—'}</div><div class="kpi-sub">${selected.finished ? `${selected.months} months with ${STRATS.find((s) => s[0] === st.strategy)?.[1] || ''}` : 'Increase payments to finish'}</div></div>
      </div>

      <div class="card card-pad mb">
        <div class="pw-slider-row">
          <div>
            <div class="row-between" style="margin-bottom:6px"><label class="kpi-label" for="extra-range">Extra payment each month</label><b class="num" data-extra-out>${fmtMoney(st.extra)}</b></div>
            <input type="range" class="pw-range" id="extra-range" min="0" max="${maxSlider}" step="2500" value="${st.extra}" aria-label="Extra monthly payment">
          </div>
          <div class="field"><label for="extra-money">Or type an amount</label>
            <div class="money-input"><span>$</span><input id="extra-money" data-money="1" inputmode="decimal" value="${(st.extra / 100).toFixed(2)}"></div>
          </div>
        </div>
        <div class="row mt" style="gap:6px" role="group" aria-label="Strategy">
          <div class="seg">${STRATS.map(([k, l]) => html`<button type="button" class="${st.strategy === k ? 'active' : ''}" data-strat="${k}" aria-pressed="${st.strategy === k}">${l}</button>`)}</div>
        </div>
      </div>

      <div class="pw-strats mb">${cells(minimum, 'minimum')}${cells(avalanche, 'avalanche')}${cells(snowball, 'snowball')}${cells(customRes, 'custom')}</div>

      <div class="pw-two">
        <div class="card">
          <div class="card-head"><h2>Balance over time</h2><span class="small muted">Total owed, by plan</span></div>
          <div class="card-body" data-debt-chart>${raw(chart)}</div>
          <div class="card-body" style="padding-top:0">${raw(legendHtml())}</div>
        </div>
        <div class="card">
          <div class="card-head"><h2>Payoff order · ${STRATS.find((s) => s[0] === st.strategy)?.[1] || ''}</h2></div>
          <div class="card-body">
            ${st.strategy === 'custom' ? html`<p class="hint">Move debts up or down. Custom order is saved with your profile.</p>` : ''}
            <ol class="pw-order list-plain" style="margin:0">
              ${(st.strategy === 'custom' ? customOrder.map((id) => list.find((d) => d.id === id)).filter(Boolean) : selected.payoff.map((p) => list.find((d) => d.id === p.id)).filter(Boolean)).map((d, i) => {
                const pay = selected.payoff.find((p) => p.id === d.id);
                return html`<li><span class="rank">${i + 1}</span><span><span class="cell-main">${d.name}</span><span class="cell-sub">${d.apr}% APR · ${money(d.balance)} · min ${money(d.minPayment || 0)}</span></span>
                  <span class="row" style="gap:4px;justify-content:flex-end">
                    ${st.strategy === 'custom' ? html`<button class="icon-btn" data-move="${d.id}" data-dir="-1" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button><button class="icon-btn" data-move="${d.id}" data-dir="1" aria-label="Move down" ${i === customOrder.length - 1 ? 'disabled' : ''}>↓</button>` : ''}
                    <span class="small muted">${pay?.month ? `Month ${pay.month}` : '—'}</span>
                  </span></li>`;
              })}
            </ol>
          </div>
        </div>
      </div>

      <div class="card mt">
        <div class="card-head"><h2>Your debts</h2><span class="small muted">Edit APR and minimums on each account</span></div>
        <div class="table-scroll"><table class="table">
          <thead><tr><th>Debt</th><th class="a-right">Balance</th><th class="a-right">APR</th><th class="a-right hide-sm">Minimum</th><th class="a-right hide-sm">Due day</th><th class="a-right hide-sm">Monthly interest (est.)</th></tr></thead>
          <tbody>${list.map((d) => html`<tr class="clickable" data-href="#/personal/accounts/${d.id}">
            <td><span class="cell-main">${d.name}</span><span class="cell-sub">${P.KIND_LABEL[d.kind]}</span></td>
            <td class="a-right">${money(d.balance)}</td>
            <td class="a-right num">${d.apr ? d.apr + '%' : '—'}</td>
            <td class="a-right hide-sm">${money(d.minPayment || Math.max(2500, Math.round(d.balance * 0.02)))}</td>
            <td class="a-right hide-sm">${d.dueDay || '—'}</td>
            <td class="a-right hide-sm">${money(Math.round(d.balance * d.apr / 1200))}</td>
          </tr>`)}</tbody>
        </table></div>
      </div>

      <div class="card card-pad mt">
        <h2 class="section-title">What if I consolidate?</h2>
        <p class="hint">Model one new loan that pays off all debts, with a fee, paid at the same total monthly amount plus your extra.</p>
        <div id="consol"></div>
      </div>
      `}
    `);

    if (list.length) {
      bindChartTips(el.querySelector('[data-debt-chart]'));
      drawConsolidation(el.querySelector('#consol'), list, totalMin, st.extra, selected, STRATS.find((s) => s[0] === st.strategy)?.[1] || 'selected');
    }
  };

  const legendHtml = () => `<div class="chart-legend"><span><i style="background:var(--chart-8)"></i>Minimums only</span><span><i style="background:var(--chart-1)"></i>Avalanche</span><span><i style="background:var(--chart-2)"></i>Snowball</span></div>`;

  draw();
  const unbind = [
    on(el, 'input', '#extra-range', (e, t) => { st.extra = Number(t.value); ctx.navigate(`#/personal/debts?strategy=${st.strategy}&extra=${st.extra}`); }),
    on(el, 'change', '#extra-money', (e, t) => { st.extra = Math.max(0, toCents(t.value)); ctx.navigate(`#/personal/debts?strategy=${st.strategy}&extra=${st.extra}`); }),
    on(el, 'click', '[data-strat]', (e, t) => ctx.navigate(`#/personal/debts?strategy=${t.dataset.strat}&extra=${st.extra}`)),
    on(el, 'click', '[data-move]', (e, t) => {
      const profile = store.profile();
      const debts = P.debtAccounts().filter((d) => P.balanceAsOf(d) > 0).map((d) => d.id);
      const order = [...(profile.debtOrder || []).filter((id) => debts.includes(id)), ...debts.filter((id) => !(profile.debtOrder || []).includes(id))];
      const i = order.indexOf(t.dataset.move); const j = i + Number(t.dataset.dir);
      if (i < 0 || j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      store.setProfile({ debtOrder: order }, { silent: true });
      draw();
    }),
  ];
  unbind.push(on(el, 'click', 'tr[data-href]', (e, t) => { if (!e.target.closest('a,button,input')) location.hash = t.dataset.href.replace(/^#/, ''); }));
  ctx.onChange(draw);
  return () => unbind.forEach((u) => u());
}

/** Consolidation what-if: one loan at a new APR plus a fee, paid at the same total monthly amount. */
function drawConsolidation(root, list, totalMin, extra, base, planName) {
  const totalBal = list.reduce((s, d) => s + d.balance, 0);
  root.innerHTML = String(html`<form class="form-grid form-grid-3" id="consol-form" novalidate>
    <div class="field"><label for="c-apr">New APR (%)</label><input id="c-apr" type="number" step="0.01" min="0" value="9.9"></div>
    <div class="field"><label for="c-fee">Fee (USD)</label><div class="money-input"><span>$</span><input id="c-fee" data-money="1" inputmode="decimal" value="250.00"></div></div>
    <div class="field" style="justify-content:flex-end"><button type="button" class="btn btn-secondary" data-consol>Compare</button></div>
  </form><div id="consol-out" class="mt"></div>`);
  const out = root.querySelector('#consol-out');
  const compute = () => {
    const apr = Number(root.querySelector('#c-apr').value) || 0;
    const fee = toCents(root.querySelector('#c-fee').value);
    const newDebt = [{ id: 'consol', name: 'Consolidation loan', balance: totalBal + fee, apr, minPayment: totalMin }];
    const r = P.simulateDebts(newDebt, { extra, order: 'avalanche' });
    const diffInterest = base.totalInterest - r.totalInterest;
    const diffMonths = base.finished && r.finished ? base.months - r.months : null;
    out.innerHTML = String(html`<div class="callout ${diffInterest > 0 ? 'callout-ok' : 'callout-warn'}">${raw(icon(diffInterest > 0 ? 'check' : 'alert', 16))}<div>
      With a ${apr}% loan and ${fmtMoney(fee)} fee: about <b>${raw(fmtMoney(Math.abs(diffInterest)))}</b> ${diffInterest > 0 ? 'less' : 'more'} interest than the ${planName} plan above${diffMonths != null ? ` and ${Math.abs(diffMonths)} month${Math.abs(diffMonths) === 1 ? '' : 's'} ${diffMonths >= 0 ? 'sooner' : 'later'}` : ''}. Estimate only.
    </div></div>`);
  };
  root.querySelector('[data-consol]').addEventListener('click', compute);
  compute();
}
