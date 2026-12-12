# 05 - Personal finance side (individual, Quicken / YNAB / Monarch / Copilot style)

Scope: the individual's own money, kept separate from the one-person US business (USD only). Covers personal vs business separation, personal budgeting, net worth, savings goals, debt payoff, bills and subscriptions, bill calendar, retirement accounts for a self-employed person, spending insights, cash-flow calendar, owner's draw, and alerts.

Demo constraints that shape the design: localStorage only, no login, one profile with sample data. Everything here must work offline and with fake data.

---

## 1. Overview

Personal finance apps converge on a few ideas:

- **Accounts are the source of truth.** Every transaction belongs to an account. Balances, net worth and cash flow are derived, not typed in.
- **Budgets are monthly and per category.** Two dominant styles: zero-based / envelope (every dollar assigned, with carry-over) and classic category budgets (fixed monthly limit, no carry-over).
- **Net worth is a time series.** Assets minus liabilities, snapshotted over time, with a chart.
- **Forward-looking views matter as much as history.** Upcoming bills, projected balance, savings goal progress, and debt payoff dates.
- **Automation with a human override.** Auto-categorization, recurring-charge detection, and rules, always editable.

For this demo, the most valuable pieces to show are: an envelope-style budget with rollover, a net worth chart built from a monthly snapshot, a debt payoff comparison (avalanche vs snowball), a subscription detector that runs over sample transactions, a bill calendar, and a self-employed retirement contribution calculator.

---

## 2. Feature checklist

Priority key: **[must]** needed for a convincing demo, **[should]** strong differentiator, **[nice]** stretch.

### 2.1 Personal vs business separation

- Entity tag on every account and transaction: `personal` or `business`. [must]
- Dedicated "Personal" and "Business" workspace switch in the header; each shows only its own accounts, budgets, and reports. [must]
- Shared accounts (for example a card used for both) can be split: a transaction can be assigned a percentage or amount to each side. [should]
- Mixed-use warning: flag a business-tagged transaction at a grocery or personal-looking merchant, and a personal-tagged transaction with a business-looking merchant (software, office supplies). [should]
- Cross-entity transfers are a first-class type, not an expense, so they never inflate either side's totals. [must]
- Reconciliation view that shows how much of the month's card spend is personal vs business. [nice]

### 2.2 Personal budgeting

- Monthly budget with categories grouped (Housing, Food, Transport, Subscriptions, Savings, Debt, Fun). [must]
- Two budget modes, switchable per category group:
  - **Zero-based / envelope:** you assign every dollar to a category until "Ready to assign" hits zero. Money you do not spend stays in the envelope. [must]
  - **Fixed limit:** each category has a monthly cap; unspent money does not carry over. [must]
- Rollover toggle per category: when on, the unspent or overspent balance carries into next month. [must]
- Target per category: "Spend $400 a month" or "Save $1,200 by December". Shows whether the category is on track. [should]
- Overspending handling: negative envelope balance shows red and asks you to cover it from another envelope (a move, not a hidden deficit). [must]
- Move money between categories with a single action, recorded in history. [must]
- Budget templates: copy last month, or apply a 50/30/20 style template. [should]
- Income planning: expected paychecks and freelance income feed "Ready to assign". [should]
- Split transaction across categories (a $120 Target run = $70 groceries, $50 household). [must]
- Auto-categorization by merchant rules, editable and remembered. [must]

### 2.3 Net worth tracking

- Asset types: cash, checking, savings, brokerage, retirement (IRA, 401k, SEP, Solo 401k), HSA, property, vehicle, other. [must]
- Liability types: credit card, loan (auto, student, personal), mortgage, line of credit, business loan if personally guaranteed. [must]
- Manual-value accounts for items with no feed (house, car, private investment): user enters value and date. [must]
- Monthly net worth snapshot, automatically captured on the first of the month and on demand. [must]
- Net worth line chart with range selector (1M, 6M, 1Y, All) and a breakdown stacked by asset class. [must]
- Change summary: "Up $4,210 this quarter, driven by brokerage +$3,900". [should]
- Asset allocation pie for investable accounts. [should]
- Projected net worth from current savings rate and an assumed return rate. [nice]

### 2.4 Savings goals

- Goal with name, target amount, target date, and optional linked account. [must]
- Progress bar and "on track" status: required monthly contribution versus actual contributions over the last 3 months. [must]
- Automatic contribution rule: "Move $250 from checking to Emergency fund on the 1st". [should]
- Sinking funds: goals that are budgeted monthly like a bill (car registration, holiday gifts). [should]
- Goal completion celebration and archive. [nice]

### 2.5 Debt payoff

- Debt list: name, balance, APR, minimum payment, due day. [must]
- Strategy selector: **avalanche** (highest APR first), **snowball** (smallest balance first), and a **custom order**. [must]
- Extra monthly payment slider; shows payoff date, total interest, and months saved versus minimum-only. [must]
- Side-by-side comparison of avalanche vs snowball for the same debts and extra payment. [must]
- Payoff timeline chart: stacked balance by debt over time. [should]
- "What if" scenario: consolidate debts at a new APR and fee, compare totals. [should]
- Interest accrual shown as a monthly estimate, labeled as an estimate. [must]

### 2.6 Recurring bills and subscriptions

- Bill entity: name, amount, due day or schedule, pay-from account, category, autopay flag, status (upcoming, paid, late). [must]
- Subscription detection over transaction history, with a "confirm / not a subscription / ignore merchant" choice. [must]
- Subscription list: monthly and annual cost totals, next charge date, and "price increased" flags. [must]
- Price change alert when a recurring charge rises by more than a set threshold. [should]
- Unused-subscription hint: no matching usage signal is not available from bank data, so label this as "charged for 12+ months, review it" rather than claiming it is unused. [nice]
- Mark bill paid manually, or auto-match a transaction to a bill by amount and date window. [must]
- Bill vs subscription distinction: bills are obligations (rent, utilities, insurance); subscriptions are optional. [should]

### 2.7 Bill calendar

- Month grid with due dates, amounts, and paid/unpaid state. [must]
- List view for the next 30 days, sorted by date, with running projected balance on the pay-from account. [must]
- Warning when a projected balance goes below a chosen floor before the next paycheck. [must]
- Drag a bill to a different date (demo: updates the schedule). [nice]
- Export to .ics for calendar apps. [nice]

### 2.8 Retirement accounts (self-employed)

- Retirement account entities: Traditional IRA, Roth IRA, SEP-IRA, Solo 401(k), HSA. Balance, contributions this year, and cost basis where relevant. [must]
- Contribution room calculator for the current tax year, based on net self-employment income. [must]
- Solo 401(k) two-part calculator: employee deferral plus employer profit-sharing contribution, both shown and summed against the combined cap. [must]
- SEP-IRA calculator: employer-only contribution. [must]
- Contribution deadline reminder (see Section 5 for the tax-year note). [should]
- Warning when a combined contribution would exceed the limit, with the amount over. [must]
- Limits are stored in a config file with a "last verified" date, so the demo is honest about what it knows. [must]

### 2.9 Owner's draw and business-to-personal link

- Owner's draw transaction: a transfer from the business account to a personal account, typed as "owner's draw", not income. [must]
- Owner's draw total for the year, shown on the personal side as "income received from business" (not wages). [must]
- Estimated quarterly tax reminder linked to owner's draw and business profit. [should]
- Business profit is shown as a read-only figure on the personal dashboard, with a link to the business report. [should]
- Pay-yourself rule: "Each month, move 30% of net business profit to personal checking as draw". Proposal only; the user confirms. [nice]

### 2.10 Spending trends and insights

- Spending by category, this month versus last month and versus a 3-month average. [must]
- Top merchants list for the month. [must]
- Insight cards: "Dining is up 38% versus your 3-month average", "You spent $212 on subscriptions this month". [should]
- Income vs expense by month bar chart, with savings rate line. [must]
- Anomaly flag: a single transaction well above that merchant's usual amount. [should]
- Seasonal comparison: this December versus last December. [nice]

### 2.11 Cash-flow calendar

- Daily view of inflows and outflows, with running balance per account. [must]
- Upcoming paycheck and bill markers on the same calendar. [must]
- Low-balance window highlighted (days where projected balance is under the floor). [should]
- "Can I afford this?" check: pick a date and amount, see whether every account stays above the floor. [should]

### 2.12 Alerts

- Budget threshold alert: 80% and 100% of a category spent. [must]
- Bill due in N days (default 3). [must]
- Large transaction alert over a set amount. [should]
- Low balance alert for a chosen account. [should]
- Subscription price increase alert. [should]
- Unusual activity alert: first-time merchant over a set amount. [nice]
- Alerts appear in an in-app inbox. Demo has no push or email. [must]

---

## 3. Data fields per entity

Money is stored as integer cents (USD). Dates are ISO `YYYY-MM-DD`. Every entity has `id`, `createdAt`, `updatedAt`, and `entity` (`personal` | `business`) where relevant.

**Account**
- `id`, `name`, `institution` (text, optional), `type` (checking, savings, credit, brokerage, retirement, loan, mortgage, property, vehicle, other)
- `isAsset` (boolean, derived from type), `entity`, `balanceCents` (manual accounts only), `balanceAsOf`
- `apr` (liabilities), `minimumPaymentCents`, `dueDay`
- `includeInNetWorth`, `includeInBudget`, `archived`

**Transaction**
- `id`, `accountId`, `date`, `postedDate` (optional), `amountCents` (negative = outflow), `merchant`, `memo`
- `categoryId` (nullable), `entity`, `type` (normal, transfer, owner_draw, split_parent, split_child)
- `transferPeerId` (for transfers), `splitParentId`, `billId` (if matched), `pending` (boolean)

**Category**
- `id`, `name`, `group`, `budgetMode` (zero_based | fixed), `rollover` (boolean), `targetCents`, `targetType` (monthly_spend | save_by_date | monthly_save), `targetDate`, `sortOrder`, `hidden`

**Budget month (per category)**
- `categoryId`, `month` (`YYYY-MM`), `assignedCents`, `activityCents` (derived), `rolloverInCents` (derived), `availableCents` (derived)
- Stored as assignments; activity is computed from transactions.

**Money move (budget)**
- `id`, `date`, `fromCategoryId`, `toCategoryId`, `amountCents`, `note`

**Net worth snapshot**
- `id`, `date` (usually the 1st), `assetsCents`, `liabilitiesCents`, `netWorthCents`, `breakdown` (object keyed by account type)

**Savings goal**
- `id`, `name`, `targetCents`, `targetDate`, `startingCents`, `linkedAccountId` (optional), `status` (active | complete | archived), `autoRule` (optional: amount, frequency, fromAccountId)

**Debt**
- Same as liability Account, plus `strategy` (avalanche | snowball | custom), `customOrder`, `extraPaymentCents` (plan-level)

**Bill**
- `id`, `name`, `amountCents`, `schedule` (monthly | weekly | biweekly | quarterly | annual), `dueDay` or `nextDueDate`, `payFromAccountId`, `categoryId`, `autopay` (boolean), `kind` (bill | subscription), `status` (upcoming | paid | late), `lastPaidDate`, `priceHistory` (array of `{date, amountCents}`)

**Subscription candidate**
- `id`, `merchantKey` (normalized), `detectedIntervalDays`, `typicalAmountCents`, `occurrences` (count), `lastDate`, `nextExpectedDate`, `confidence` (0-1), `userStatus` (unreviewed | confirmed | dismissed)

**Retirement account**
- `id`, `accountId` (link to Account), `kind` (traditional_ira, roth_ira, sep_ira, solo_401k, hsa), `taxYear`, `contributionsYtdCents` (employee and employer shown separately for solo 401k), `netSelfEmploymentIncomeCents`, `ageAtYearEnd` (for catch-up)

**Owner's draw**
- Stored as a transaction with `type = owner_draw`, plus `businessAccountId` and `personalAccountId`. Excluded from business expense totals and from personal income totals.

**Alert**
- `id`, `kind` (budget_threshold | bill_due | large_txn | low_balance | price_increase | new_merchant), `severity`, `message`, `refId`, `createdAt`, `readAt`, `dismissedAt`

**Limits config (retirement)**
- `taxYear`, `sepLimitCents`, `soloCombinedCapCents`, `employeeDeferralCents`, `catchup50Cents`, `catchup6063Cents`, `compensationCapCents`, `verifiedOn` (date). Keep this in one JSON file so it can be updated.

---

## 4. Algorithms

### 4.1 Debt payoff (avalanche, snowball, custom)

Inputs: list of debts `{balance, apr, minPayment}`, total monthly budget `B` (sum of minimums plus extra).

1. Sort debts by strategy:
   - Avalanche: APR descending. Ties broken by balance ascending.
   - Snowball: balance ascending. Ties broken by APR descending.
   - Custom: user order.
2. Each month, for each debt `d`:
   - Interest = `balance * (apr / 12)` (round to cents). Add to balance.
   - Pay `minPayment` (capped at balance after interest).
3. Take remaining budget `R = B - sum(minimums actually paid)`. Apply `R` to the first debt in sort order still open. When it closes, its freed minimum rolls into `R` next month (the "snowball" of payments).
4. Repeat until all balances are zero or a 600-month cap is hit (flag as "does not pay off at this payment").
5. Output per strategy: payoff month per debt, total interest, total paid, and the month-by-month balance series for charting.

Edge cases:
- Minimum payment below monthly interest: the balance grows. Show a warning and the cap.
- Extra payment of zero: avalanche and snowball still differ if the minimums alone pay off debts in a different order. Show this honestly.
- Payment dates: monthly model is good enough for a demo. Note the approximation.

Comparison text: when the total interest gap is small (a few dollars), say so, and suggest the snowball's early wins. When the gap is large, recommend the avalanche. Keep both numbers visible.

### 4.2 Budget rollover (zero-based and fixed)

For each category `c` in month `m`:

- `available[m] = rolloverIn[m] + assigned[m] + activity[m]`, where activity is negative for spending and positive for refunds.
- `rolloverIn[m] = rollover ? available[m-1] : 0`, but only when `available[m-1] >= 0` for the zero-based mode, or when rollover is on for fixed mode (negative balances carry as debt).

Rules to implement:

- Zero-based mode: "Ready to assign" for the month is `incomeInMonth + rolloverFromPriorMonth_unassigned - sum(assigned)`. Target is zero. Money moves between categories do not change the total assigned.
- Fixed mode with rollover off: `rolloverIn = 0` every month. Unspent money disappears; overspend does not carry.
- Fixed mode with rollover on: unspent carries forward; overspend carries as a negative number that reduces next month's cap.
- Targets: for `save_by_date`, required monthly assignment = `(target - current available) / monthsRemaining`, rounded up. For `monthly_spend`, the target is the cap and the envelope is refilled to the target each month before the first transaction, if the user picks "refill to target".
- Month close: freeze `available` into the next month's `rolloverIn`. Re-running history must give the same numbers (pure function of transactions and assignments).

### 4.3 Subscription and recurring-charge detection

Goal: find merchants charging on a regular cycle with a stable amount, without needing a vendor feed.

1. **Normalize merchant names.** Lowercase, strip store numbers, dates, trailing location codes and payment-processor prefixes (for example `SQ *`, `PAYPAL *`, `APL*`). Group by the normalized key.
2. **Filter to outflows** and drop transfers, owner's draws, and split parents.
3. **For each group with at least 3 transactions**, compute the gaps in days between consecutive dates.
4. **Match an interval:**
   - Weekly: gap about 7 (6-8).
   - Biweekly: gap about 14 (13-16).
   - Monthly: gap about 30 (27-34).
   - Quarterly: gap about 91 (85-98).
   - Annual: gap about 365 (340-390).
   - Accept the group if at least 70% of gaps fall in one band.
5. **Check the amount.** Amounts within a tolerance (for example plus or minus 5% or $2, whichever is larger) count as the same charge.
6. **Price change.** If the most recent 2 or more charges are stable at a new level after an earlier stable level, record a price change with the date and percentage. Do not flag single outliers as price changes.
7. **Confidence score.** Combine interval fit, number of occurrences (more is better, capped), and amount stability. Show candidates above a threshold (for example 0.6).
8. **Predict next date** from the last date plus the matched interval, for the bill calendar.
9. **Human review.** Users confirm, dismiss, or mark a merchant as "not a subscription" (for example a regular grocery run). Dismissals are remembered per merchant.

Known blind spots to label in the UI:
- App-store billing: many subscriptions appear under one processor name, so the app cannot say which service they belong to. Show the merchant as shown on the statement.
- Accounts not connected: missing subscriptions are normal.
- Irregular charges (usage billing, tips, fuel) look recurring but are not. The stability check should reject them.

### 4.4 Net worth

- `assets = sum of balance for accounts where isAsset and includeInNetWorth`
- `liabilities = sum of abs(balance) for accounts where not isAsset and includeInNetWorth`
- `netWorth = assets - liabilities`
- Snapshot the first of each month and on any manual "refresh snapshot". Backfill with balances derived from transactions when possible; mark backfilled points as estimated.

### 4.5 Cash-flow projection

- Start from the current balance for each pay-from account.
- Add expected inflows (paycheck schedules, owner's draw, freelance receipts) and subtract scheduled bills and subscriptions on their next dates.
- Day-by-day running balance for 60 days. Flag any day under the floor.
- Affordability check: insert the proposed amount on the proposed date and re-run the projection.

### 4.6 Self-employed retirement room

Keep the formulas plain and label them as estimates.

- Net self-employment earnings (Schedule C profit less the deductible half of self-employment tax) is the base for both plans. Use a simplified approximation in the demo and say so.
- SEP-IRA employer contribution: up to 20% of net self-employment earnings after the self-employment tax deduction (equivalent to 25% of compensation at the employer level). Capped at the annual SEP limit.
- Solo 401(k) employee deferral: up to the employee limit (plus catch-up if age 50+), not more than net self-employment earnings.
- Solo 401(k) employer profit-sharing: up to 20% of net self-employment earnings (after SE tax deduction), so the combined total stays under the combined cap.
- Combined cap check: `employee + employer <= combinedCap`. Show remaining room.
- Do not allow contributions that exceed earned income. Show which constraint binds.
- Show a worked example with a sample net profit, so a demo viewer can follow the math.

---

## 5. Limits and tax-year notes

Figures below come from secondary sources found during research (search results, not IRS pages). They must be confirmed against IRS publications before any real use. Store them in the limits config with a `verifiedOn` date.

2026 (per multiple secondary sources, reported as consensus):
- Combined cap for SEP-IRA and Solo 401(k) (employer plus employee): $72,000, up from $70,000 in 2025.
- Compensation used for the SEP calculation is capped at $360,000 in 2026.
- Solo 401(k) employee deferral: $24,500 (shared with any other 401(k) at another job).
- Catch-up for age 50 and over: $8,000. Age 60 to 63: $11,250 (reported; confirm).

Reported for 2027 (one secondary source, not verified):
- Employee deferral $25,500 and combined cap $75,000. Treat as unconfirmed until IRS notice text is checked.

Notes:
- Some sources still cite the 2025 cap of $70,000 or a $24,000 deferral. Use the newer figures and show the "verified on" date.
- SEP-IRA and Solo 401(k) employer contributions for a sole proprietor are a percentage of net self-employment earnings, not gross revenue. The demo should make this explicit.
- Contribution deadlines differ: the employee deferral for a Solo 401(k) generally must be made by the end of the tax year, while SEP-IRA and employer contributions can usually be made up to the tax filing deadline including extensions. Confirm before showing a deadline.
- Roth versus traditional treatment and income-based phase-outs are out of scope for the demo, but the data model should have room for them.

---

## 6. UX patterns worth copying

- **Envelope view (YNAB-style):** rows grouped by category group, each with assigned, activity, and available columns. "Ready to assign" pinned at the top. Negative envelopes in red with a one-tap cover action. Rollover visible as a small badge.
- **Monthly review (Monarch-style):** a dashboard with a short list of insight cards rather than a wall of charts. Net worth chart with range pills at the top.
- **Account-first setup (Quicken/Monarch-style):** a guided "add accounts" step that asks for type and balance, then shows net worth immediately so the value of the app is visible on day one.
- **Subscription review queue (Copilot/Monarch-style):** detected items shown as cards with "Confirm / Not a subscription" buttons. Confirmed subscriptions move to a list with a monthly total.
- **Debt strategy comparison:** two columns with the same debts, showing payoff date and total interest, with the winning option labeled and the gap shown in dollars.
- **Bill calendar:** month grid with colored dots (unpaid, paid, late) and a side list for the next 30 days with the projected balance beside each due date.
- **Plain-language estimates:** every projection carries an "estimate" label and a one-line explanation, so the demo never claims false precision.
- **Undo for moves and assignments:** budget moves and bulk categorization changes can be undone from a toast.
- **Empty states with sample data:** sample profile loads with realistic history so every chart renders at first open.

---

## 7. Edge cases

Money and dates
- Rounding: keep cents as integers. Interest rounds to the nearest cent each month, and the rounding rule is documented.
- Negative balances on credit accounts: treat as liabilities in net worth; never sum a credit balance as an asset.
- Pending transactions: exclude from budget activity by default, show them separately, and avoid double-counting when the posted version arrives.
- Transactions dated in the future (scheduled bills): show on the calendar, not in actuals.
- Time zones: store dates without time. Do not use local timestamps for due dates.
- Leap years and month-end: a bill due on the 31st needs a rule (use the last day of shorter months).
- Biweekly pay that lands three times in some months: the cash-flow projection must count each occurrence, not assume two per month.

Budgets
- A category renamed or deleted mid-year: keep history under its ID; merge or archive rather than losing money from past months.
- Moving money into a negative envelope: allowed, but shows a warning.
- Rollover on a category whose target was changed: the new target applies from the next month, so past months do not change.
- Re-computing a past month after a late transaction: the rollover into later months changes. Warn the user, or lock closed months.
- Split transactions: parent totals must equal the sum of children; reject any mismatch.

Business and personal
- An expense paid personally for the business (reimbursable): needs a reimbursement link, not a plain personal expense, or the business is understated.
- Owner's draw must not appear as personal income or business expense in any report.
- Shared accounts: when a transaction is split between entities, both sides must sum to the original amount.
- Owner's draw exceeding profit: allowed (it can come from savings), but flag it.

Debt and retirement
- Debts with variable rates: the APR field is a snapshot; note that projections assume a fixed rate.
- Minimum payment below interest: show "balance will grow" instead of a payoff date.
- Retirement limits change yearly: the limit config must be per tax year, and the calculator must refuse to use a year with no config.
- Catch-up eligibility depends on age at year end; a birthday near year end changes the answer.
- Net self-employment income is not known until the year is nearly done; the calculator must show a range or let the user type an estimate.

Subscriptions and alerts
- A subscription that is billed annually shows up once a year; the detector needs at least 2 or 3 years to be confident, so mark these as "possible annual".
- Free trials converting to paid look like a new recurring charge with a price step.
- Duplicate alerts for the same event: dedupe by `kind + refId + date`.
- Alerts for a bill the user already paid manually: clear the alert when the bill status changes.

Privacy (demo)
- Sample data only; no real institution names, account numbers, or personal details. Merchant names in the sample should be generic.

---

## 8. Priority summary

Must-have for the demo:
- Two entities (personal and business) with transfer and owner's draw handling
- Zero-based and fixed budgets with rollover, plus moves and overspend cover
- Net worth with manual assets and a monthly snapshot chart
- Savings goals with required-monthly progress
- Debt list with avalanche, snowball, and a side-by-side comparison
- Bills, subscription detection with review, and the bill calendar
- Self-employed retirement room calculator (SEP-IRA and Solo 401(k)) with a limits config
- Spending trends for this month versus average, and income versus expense by month
- Core alerts (budget threshold, bill due, low balance) in an in-app inbox

Should-have: price change alerts, cash-flow projection with affordability check, split transactions, mixed-use warnings, insight cards, anomaly flags.

Nice-to-have: projected net worth, bill drag-to-reschedule, .ics export, consolidation scenarios, pay-yourself rules, seasonal comparisons.

---

## Sources

Search results used for this note (secondary sources; verify figures and product details against the official sites before relying on them):

- Retirement limits: [selfemployed.com, Solo 401(k) and SEP IRA limits for 2026](https://www.selfemployed.com/news/solo-401k-sep-ira-limits-72000-2026/), [selfemployed.com, 2027 limits](https://www.selfemployed.com/news/irs-2027-401k-ira-limits-solo-401k-sep-self-employed/), [Collective, self-employed retirement limits 2026](https://www.collective.com/blog/tax-tips/self-employed-retirement-plan-limits-2026)
- Budgeting methods: [YNAB, what is a zero-based budget](https://www.ynab.com/what-is-a-zero-based-budget/), [YNAB, master your monthly rollovers](https://www.ynab.com/blog/master-your-monthly-rollovers)
- Debt payoff: [LendingTree avalanche vs snowball study](https://www.lendingtree.com/debt-consolidation/debt-avalanche-snowball-study/), [Experian, avalanche vs snowball](https://www.experian.com/blogs/ask-experian/avalanche-vs-snowball-which-repayment-strategy-is-best), [ChooseFI, snowball vs avalanche](https://choosefi.com/debt-freedom/debt-snowball-vs-avalanche)
- Recurring charges: [Plaid, recurring transactions](https://plaid.com/blog/recurring-transactions/), [Mastercard Recurring Analytics](https://developer.mastercard.com/open-finance-us/documentation/products/manage/recurring-transactions/)
- Competitor features and pricing: [Monarch Money review 2026](https://getfinny.app/blog/monarch-money-review-2026), [Copilot Money review 2026](https://www.thepennyhoarder.com/budgeting/budgeting-copilot-money-review/), [Quicken Simplifi review 2026](https://money.com/land/budgeting-apps-quicken/?ag=quicken-review)
