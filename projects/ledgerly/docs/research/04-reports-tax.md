# 04 - Reports, Dashboard, Budgets and US Sole-Proprietor Taxes

Scope: USD, US sole proprietor / freelancer, localStorage, no login. Priorities: [must] [should] [nice].
Certainty tags: (V) verified from IRS/SSA sources via web search in Dec 2026; (R) recalled from memory, verify; (E) estimated/derived.

## 1. Feature checklist

### Reports catalog
- [must] Profit and Loss (single period, cash/accrual basis)
- [must] P&L by month (columns = months + total), P&L comparison (previous period / previous year, $ and % change)
- [should] P&L by customer (columns = customers), P&L by class/tag/project if tags exist
- [must] Balance Sheet (as-of date, comparison column)
- [must] Statement of Cash Flows (indirect method)
- [must] Trial Balance (as-of or period; debit/credit columns must tie)
- [must] General Ledger (per account, with running balance and opening balance)
- [must] Journal (all entries by date, debit/credit lines)
- [must] AR Aging Summary and Detail; AP Aging Summary and Detail (buckets Current, 1-30, 31-60, 61-90, 91+)
- [must] Sales by Customer; [should] Sales by Product/Service; [should] Customer balance summary / statement
- [must] Expenses by Vendor; [must] Expenses by Category (with percent of total)
- [must] Schedule C summary (expense accounts mapped to Schedule C lines)
- [must] Sales tax liability report (taxable sales, collected, by jurisdiction/period)
- [must] 1099 summary (vendors paid >= threshold, contractor flag)
- [must] Mileage log + mileage deduction summary
- [must] Budget vs Actual
- [should] Transaction list by account / by payee, Uncategorized transactions, Reconciliation report, Audit/changes log
- [should] Cash flow forecast (see section 6)
- [nice] Estimated-tax summary report, Year-end tax package (one page: Sched C, SE tax, estimate), Owner draws/contributions report, Inventory valuation, Time/billable summary, Unpaid bills, Customer/vendor 1099 prep CSV

### Report options (shared "report shell" component)
- [must] Date range presets: Today, This week, This month, This quarter, This year, Year to date, Last month, Last quarter, Last year, Last 12 months, Trailing 30/90 days, Custom, All dates; fiscal-year start month setting (default January, tax year = calendar for sole prop)
- [must] Basis toggle: Accrual vs Cash
- [must] Compare: none / previous period / same period last year (adds $ change and % change columns)
- [must] Drilldown: every amount is a link to the transaction list filtered by account+date range (and customer/vendor if column-split). Back button preserves report params in URL hash/query.
- [must] Export CSV (flat, one header row, no merged cells, numbers unformatted) and Print/PDF (print stylesheet, via window.print; hide nav; page header = business name, report title, range, basis, generated timestamp)
- [should] Group/columns by: total, month, quarter, year, customer, vendor, tag
- [should] Show/hide zero rows, collapse/expand sections, sort by column, filter by account/customer/tag
- [should] Save as "favorite report" with params in localStorage; scheduled/email is out of scope
- [nice] Chart toggle on P&L (bar income vs expense), percent-of-income column, rounding to whole dollars

### Dashboard
- [must] Date selector (default This month / YTD), KPIs below, bank/account balances, overdue invoices, bills due, recent activity
- [must] Income vs expense chart (last 6-12 months), Net profit trend
- [should] Top expense categories donut/bars, top customers, AR aging mini bar, cash-flow projection mini chart
- [should] Tax widget: YTD net profit, estimated tax owed, next quarterly due date and amount
- [should] "To do" cards: uncategorized txns, unreconciled accounts, unsent invoices, overdue bills
- [nice] Goals, widget reorder/hide (stored in settings), business vs personal toggle

### Taxes
- [must] Schedule C line mapping on every expense/income account (editable)
- [must] SE tax + federal income tax estimator with QBI and standard deduction
- [must] Quarterly estimate schedule with due dates, payments recorded as transactions (category "Estimated tax payments" = owner draw/equity, NOT expense)
- [must] Sales tax tracking (rates, taxable flag on items/customers, liability account, period close/payment)
- [should] Safe-harbor calculator, mileage deduction (standard rate), home-office simplified method ($5/sq ft, max 300 sq ft = $1,500) (R)
- [should] 1099-NEC vendor tracking, W-9 on file flag
- [nice] State income tax rough % setting, retirement (SEP-IRA/Solo 401k) deduction input, health insurance deduction input

### Budgets and forecasting
- [must] Budget per account per month (copy from last year actuals, apply % growth, fill-all-months)
- [must] Budget vs Actual report with variance $ and %
- [should] Cash-flow forecast from AR due dates, AP due dates, recurring transactions, and run-rate
- [nice] Scenario toggle (best/base/worst), alerts when category over budget

## 2. Core data assumptions the reports depend on
- Double-entry underneath: accounts (type: Asset, Liability, Equity, Income, COGS, Expense, OtherIncome, OtherExpense), journal entries with lines {accountId, debitCents, creditCents, date, memo, customerId?, vendorId?, tag?}. Store money in integer cents.
- Sign convention: debit-normal = Asset, COGS, Expense, OtherExpense, owner draws; credit-normal = Liability, Equity, Income, OtherIncome.
- Invoice posting: DR Accounts Receivable / CR Income (+ CR Sales Tax Payable). Payment: DR Bank / CR AR. Bill: DR Expense / CR AP. Bill payment: DR AP / CR Bank.
- Cash basis report: ignore AR/AP postings; include income/expense on the date the payment hits the bank. Implementation tip: for cash basis, derive from payments allocated to invoices/bills (proportionally by line) plus direct bank-coded transactions.
- Retained earnings is computed, not stored: opening equity + all prior-period net income - draws.

## 3. Report definitions

### 3.1 Profit and Loss (row structure)
```
Income
  <each Income account>            sum(credit - debit) in range
Total Income
Cost of Goods Sold
  <each COGS account>              sum(debit - credit)
Total COGS
GROSS PROFIT                       = Total Income - Total COGS
Expenses
  <each Expense account, subaccounts indented, parents roll up>
Total Expenses
NET OPERATING INCOME               = Gross Profit - Total Expenses
Other Income   (interest, gains)
Other Expenses (loan interest if elected, losses)
NET OTHER INCOME                   = Other Income - Other Expenses
NET INCOME                         = Net Operating Income + Net Other Income
```
- Owner draws, owner contributions, estimated-tax payments and personal-tax items NEVER appear on the P&L (equity).
- By month: same rows, one column per month in range plus Total. Comparison: add Prior and $ Change, % Change = (cur - prior) / |prior|; show "n/a" when prior = 0.
- By customer: Income and COGS split by customerId on the journal line; expenses without customer go in a "Not specified" column.
- Percent of income column = row / Total Income.

### 3.2 Balance Sheet (as of date D)
```
ASSETS
  Current: Bank accounts, Accounts Receivable, Other current assets (undeposited funds, prepaid)
  Fixed assets (net of accumulated depreciation)
  Other assets
TOTAL ASSETS
LIABILITIES
  Current: Accounts Payable, Credit cards, Sales Tax Payable, Other current
  Long-term: loans
TOTAL LIABILITIES
EQUITY
  Owner's Investment (contributions)
  Owner's Draws (negative)
  Retained Earnings (prior years' net income to date)
  Net Income (current fiscal-year-to-date)
TOTAL EQUITY
TOTAL LIABILITIES AND EQUITY   must equal TOTAL ASSETS
```
Balance = sum of all lines up to and including D. Show a red "out of balance" banner if |diff| > 0 (should never happen if entries are balanced).

### 3.3 Statement of Cash Flows (indirect), period P
```
OPERATING
  Net income
  Adjustments: + Depreciation/amortization
  Changes in working capital (end - start balance):
    (Increase) / decrease in AR            = -(AR_end - AR_start)
    (Increase) / decrease in other current assets
    Increase / (decrease) in AP            = AP_end - AP_start
    Increase / (decrease) in credit cards, sales tax payable, other current liabilities
  NET CASH FROM OPERATING
INVESTING
  Purchase / sale of fixed assets (-increase in gross fixed assets)
  NET CASH FROM INVESTING
FINANCING
  Loan proceeds / repayments (change in loan liabilities)
  Owner contributions, less owner draws (incl. estimated tax payments paid from business)
  NET CASH FROM FINANCING
NET CHANGE IN CASH = Operating + Investing + Financing
Beginning cash (sum of bank/cash accounts at start) ; Ending cash
CHECK: Beginning + Net change == Ending cash (else show warning)
```
Only accounts of type Bank/Cash count as cash. Credit-card balances are liabilities (operating).

### 3.4 Trial Balance
One row per account with a non-zero balance: Debit column if net debit, Credit column if net credit. Totals must be equal. Include a "Period activity" variant (debits and credits during range) and "Balance as of" variant.

### 3.5 General Ledger
For each account (Balance-sheet accounts first, then P&L): Opening balance row, transactions (date, type, number, name, memo, split/other account, debit, credit, running balance), Closing balance. P&L account opening balance resets to zero at fiscal-year start.

### 3.6 Journal
All journal entries in range ordered by date then entry number; each entry shows its lines (account, name, memo, debit, credit); footer totals debit = credit. Include source type (Invoice, Bill, Payment, Expense, Transfer, Manual).

### 3.7 AR / AP Aging
- Age by days past due date (default) or by invoice date (option). Bucket = asOf - dueDate: <=0 Current; 1-30; 31-60; 61-90; >90.
- Summary: one row per customer/vendor with bucket columns + Total. Detail: one row per open invoice/bill (date, number, due date, days past due, open amount) grouped by customer, with subtotals.
- Open amount = total - payments - credits applied as of the report date (must respect "as of" by filtering payments with date <= asOf).
- Credit memos / unapplied payments show as negative lines in Current.

### 3.8 Sales and expense reports
- Sales by Customer: invoices (or payments for cash basis) grouped by customer: count, total sales (ex-tax), % of total. Sales by Product: qty, amount, avg price. Drilldown to invoices.
- Expenses by Vendor and by Category: sum of debit - credit on Expense/COGS accounts grouped by payee/account; % of total; sorted descending.

### 3.9 Budget vs Actual
Rows = income/expense accounts, columns: Actual, Budget, Variance $ = Actual - Budget (for expenses show Budget - Actual as "remaining"), % of budget used = Actual / Budget. Colors: expense over 100% red, 80-100% amber. Monthly view plus YTD column.

### 3.10 Mileage log
Fields: date, start/end location (free text), purpose, odometer start/end or miles, round trip toggle, vehicle, business/personal. Deduction = business miles * rate for date's year. 2026 standard business rate: 72.5 cents/mile (R, announced Dec 2025; 2025 was 70 cents). Rate table per year editable. Cannot combine standard mileage with actual vehicle expenses for same vehicle. Summary by month and year.

### 3.11 Tax reports
- Schedule C summary: Part I (income lines 1-7, gross profit line 5/7), Part II expenses by line (below), line 31 net profit = SE base start. Show unmapped accounts with warning.
- Sales Tax Liability: per jurisdiction/tax rate per period: taxable sales, non-taxable sales, exempt, tax collected (invoices; cash basis = on payment where jurisdiction requires), tax paid/adjustments, balance owed.
- 1099 summary: vendors flagged "1099 contractor", sum of payments (cash, bank/check/ACH/cash; EXCLUDE credit card and PayPal/third-party-network payments because those go on 1099-K), column showing whether >= threshold, W-9 status. Export CSV.

## 4. Schedule C mapping (suggested default chart-of-accounts tags)
Part I: Line 1 Gross receipts; 2 Returns and allowances; 4 Cost of goods sold (Part III); 6 Other income.
Part II expenses (2025/2026 form layout, (R) verify line numbers vs current form):
- 8 Advertising; 9 Car and truck expenses (mileage/actual); 10 Commissions and fees; 11 Contract labor; 12 Depletion; 13 Depreciation and Sec. 179; 14 Employee benefit programs; 15 Insurance (other than health); 16a Interest - mortgage, 16b Interest - other; 17 Legal and professional services; 18 Office expense; 19 Pension/profit-sharing plans; 20a Rent - vehicles/equipment, 20b Rent - other property; 21 Repairs and maintenance; 22 Supplies; 23 Taxes and licenses; 24a Travel, 24b Meals (50% deductible - store full amount and apply 50% in the Schedule C report); 25 Utilities; 26 Wages; 27a Other expenses (itemized in Part V); 30 Home office (Form 8829 or simplified).
- Line 28 total expenses; 29 tentative profit; 30 home office; 31 net profit.
- Not on Schedule C: owner draws, estimated tax payments, personal expenses, health insurance premiums (go on Schedule 1 as an adjustment if self-employed), retirement contributions (Schedule 1).
- Meals: 50% limit (R); client entertainment 0%. Provide a "deductible %" attribute on category (meals 50%).
- Mapping stored as account.scheduleCLine; default mapping seeded by account name.

## 5. Dashboard KPI formulas (period = selected range; compare to prior equal-length period)
- Revenue = Total Income (accrual or per basis setting). Expenses = COGS + Expenses. Net profit = Revenue - Expenses. Profit margin % = Net profit / Revenue.
- Gross margin % = (Revenue - COGS) / Revenue.
- Cash balance = sum Bank/Cash accounts at end date.
- Outstanding AR = sum open invoice balances; Overdue AR = those with dueDate < today; Overdue % = overdue / outstanding.
- Outstanding AP and Bills due in next 7/30 days.
- DSO = (AR balance / credit sales in last N days) * N (N = 90 default); show "n/a" when sales = 0.
- Average days to pay = mean(paymentDate - invoiceDate) for invoices paid in range.
- Burn rate (monthly) = average monthly (Expenses + draws) over last 3 months; Runway (months) = Cash / burn when burn > 0 (shown only if net cash flow negative).
- Quick ratio style: (Cash + AR) / (AP + credit card + sales tax payable).
- Top customers = top 5 by sales; top expense categories = top 5 by amount, remainder as "Other".
- Tax widget: YTD net profit, projected annual profit = YTD / fraction of year elapsed (or YTD + trailing-3-month avg * remaining months), estimated annual tax from estimator, paid-to-date, next due date and "suggested payment".
- Month-over-month and YoY % change: (cur - prior)/|prior|; arrow color rules differ for expenses (up = bad).
- Edge cases: zero/negative denominators -> "n/a"; empty data -> onboarding card ("Add your first invoice"); future-dated transactions excluded from "to date" metrics but included in forecast.

## 6. Budgets and cash-flow forecasting
- Budget model: budgets[year][accountId] = array(12) of cents. Create from: blank, last year's actuals, last year + X%, or flat annual / 12. Income and expense accounts only.
- Variance: income favorable when actual > budget; expense favorable when actual < budget. Provide pace indicator: elapsed % of period vs spent %.
- Forecast algorithm (13-week or 6-month):
  1. Start = current cash balance.
  2. Inflows: open invoices by due date (optionally shifted by customer's historic average days late); recurring invoices; run-rate of unscheduled sales (optional toggle, trailing-3-month avg excluding invoiced).
  3. Outflows: open bills by due date; recurring expenses (rent, subscriptions); average of non-recurring spending by category (trailing 3 months); loan payments; quarterly estimated tax payments on due dates (from estimator).
  4. Bucket by week/month, running balance, flag first date balance < 0 or < user-defined minimum cash.
  5. Scenario multipliers: income x (0.8/1.0/1.2).
- Display as line chart with weekly balance and table of drivers.

## 7. US federal tax reference (tax year 2026 unless noted)

### 7.1 Self-employment tax
- Net SE earnings = Schedule C net profit (+ other SE income) * 0.9235. If net SE earnings < $400, no SE tax (V rule, long-standing).
- Social Security 12.4% on first $184,500 (2026 wage base) (V: SSA; 2025 base $176,100). Medicare 2.9% on all net SE earnings. Combined 15.3% up to the base.
- SE tax = min(NSE, 184,500 - W2 wages subject to SS) * 12.4% + NSE * 2.9%. If W-2 wages exist, they use up the base first (input field "W-2 SS wages").
- Additional Medicare tax 0.9% on combined wages + NSE above $200,000 single / $250,000 MFJ (threshold not indexed) (R).
- Deduction: 50% of SE tax (excluding Additional Medicare) is an above-the-line adjustment (Schedule 1) and reduces AGI, not Schedule C profit.

### 7.2 Standard deduction and brackets - tax year 2026 (V: IRS Rev. Proc. 2025-32, announced Oct 2025, includes OBBBA changes)
Standard deduction: Single / MFS $16,100; Head of household $24,150; MFJ $32,200.

Single filer brackets (taxable income over -> rate):
| Rate | Single, over | MFJ, over | HoH, over (E) |
|---|---|---|---|
| 10% | $0 | $0 | $0 |
| 12% | $12,400 | $24,800 | $17,700 |
| 22% | $50,400 | $100,800 | $67,450 |
| 24% | $105,700 | $211,400 | $105,700 |
| 32% | $201,775 | $403,550 | $201,750 |
| 35% | $256,225 | $512,450 | $256,200 |
| 37% | $640,600 | $768,700 | $640,600 |
Single and MFJ thresholds are verified; HoH column is estimated from memory, mark "estimated" in UI or ship Single and MFJ only plus an HoH set flagged (E). MFS thresholds equal Single except 37% starts at $384,350 (E). Include a data file `taxTables.js` keyed by year with a `certainty` field so 2027 can be added later; for 2027 show "projected - using 2026 tables" banner.

### 7.3 QBI deduction (Section 199A) basics
- Deduction = lesser of 20% of qualified business income and 20% of (taxable income before QBI - net capital gains). QBI = Schedule C net profit - deductible half of SE tax - SE health insurance deduction - self-employed retirement deduction.
- Made permanent by the 2025 OBBBA (R). Under the income thresholds (2026: about $201,750 single / $403,500 MFJ, phase-out range about $75,000 / $150,000 wide) (E), no W-2/property limitation; above it, specified service trades (consulting, law, health, accounting, financial services) phase out and non-SSTBs are limited by W-2 wages/UBIA. Estimator scope: apply simple 20% rule when taxable income before QBI <= threshold; above threshold, show warning "QBI limited - see a tax pro" and compute SSTB phase-out only if user flags SSTB (nice).
- OBBBA also added a minimum $400 QBI deduction for taxpayers with at least $1,000 QBI (R); low priority, implement as max(computed, 400) when QBI >= 1,000 (nice).

### 7.4 Simplified estimator algorithm (annual)
Inputs: expected net profit (Sched C line 31; default from projection), W-2 SS wages (default 0), other income, filing status, SE health insurance + retirement contributions (adjustments), prior-year total tax, prior-year AGI, state tax % (optional), tax year.
```
nse         = max(0, netProfit) * 0.9235
seTax       = nse < 400 ? 0 : min(nse, max(0, ssBase - w2SSWages))*0.124 + nse*0.029
addlMedicare= 0.009 * max(0, nse + w2Medicare - medThreshold)   // optional
halfSE      = (seTax - addlMedicare) / 2
agi         = netProfit + otherIncome - halfSE - seHealth - retirement
taxableBeforeQBI = max(0, agi - standardDeduction)
qbi         = 0.20 * min( max(0, netProfit - halfSE - seHealth - retirement), taxableBeforeQBI )
taxable     = max(0, taxableBeforeQBI - qbi)
incomeTax   = progressive(taxable, brackets[status])
total       = incomeTax + seTax (+ addlMedicare) (- credits) (+ state estimate)
quarterly   = total / 4   // or annualized-installment, see below
```
- Effective rate = total / netProfit. Marginal rate = bracket rate + SE rate. Show "set aside" guidance: percent of each deposit to reserve (total / netProfit).
- Edge cases: net loss -> SE tax 0, no QBI (loss carries to later years, ignore); NSE just over 400; negative taxable; over SS base; W-2 wages present; filing status MFJ with spouse income (take "household other income" input); itemized deduction override input; credits (child tax credit etc.) as a free dollar input.
- Disclaimer on every tax screen: estimate only, not tax advice; state and local taxes excluded unless entered.

### 7.5 Quarterly estimated tax (Form 1040-ES)
Due dates for 2026 tax year: Q1 Apr 15, 2026 (Jan 1 - Mar 31); Q2 Jun 15, 2026 (Apr 1 - May 31); Q3 Sep 15, 2026 (Jun 1 - Aug 31); Q4 Jan 15, 2027 (Sep 1 - Dec 31). (V pattern, dates computed; none fall on weekends/holidays in 2026 - Apr 15 Wed, Jun 15 Mon, Sep 15 Tue, Jan 15 2027 Fri.)
Due dates for 2027 tax year: Apr 15, 2027 (Thu); Jun 15, 2027 (Tue); Sep 15, 2027 (Wed); Jan 18, 2028 (Jan 15, 2028 is a Saturday and Jan 17 is the MLK federal holiday, so due next business day Tue Jan 18) (E, computed).
Implementation: store base due dates (month/day) and roll forward past weekends and federal holidays; allow a manual override; highlight upcoming within 30 days and overdue.
Safe harbor to avoid underpayment penalty (R, well-established): pay the smaller of (a) 90% of current-year tax or (b) 100% of prior-year tax (110% if prior-year AGI > $150,000, or $75,000 for MFS); no penalty if tax owed after withholding/credits < $1,000. Payments are due in four installments; withholding is treated as paid evenly.
Safe-harbor calculator: show both amounts, recommended = min, quarterly = recommended/4, compare against paid-to-date. Annualized income installment method = nice (for seasonal income).
Payment recording: a transaction type "Estimated tax payment" -> DR Owner Draw/Estimated Taxes (equity), CR Bank. Tag with quarter and tax year (federal / state). Track paid vs due per quarter.
Also: IRS Direct Pay / EFTPS are the payment channels (informational link only, no integration).

## 8. Sales tax
- Settings: business collects sales tax (default off for service freelancers), tax agencies/jurisdictions, rates (name, rate %, agency, filing frequency monthly/quarterly/annual, due day), default taxable flag per product/service, per-customer exempt flag with certificate note.
- Invoice math: tax = round(taxable line subtotal * rate) per invoice (round per invoice total, not per line, unless setting); support combined rates (state + local as a group) with component split in the report.
- Posting: CR Sales Tax Payable at invoice time (accrual). Payment to agency: DR Sales Tax Payable / CR Bank. Rounding differences -> adjustment line.
- Liability report: by agency and period: gross sales, non-taxable, exempt, taxable sales, tax collected, tax paid, balance due. Period = filing frequency; show due date (default 20th of month following period, state-specific; make editable) (R generic).
- Filing workflow: "Prepare return" for period -> summary -> mark as filed + record payment. Dashboard flag when a period is due.
- Edge cases: refund/credit memos reduce taxable sales and tax; partial payments (collected when paid vs invoiced - setting per agency); zero-rate and out-of-state sales (no nexus) tracked as non-taxable; economic nexus thresholds are state-specific (info text only; typically $100k sales or 200 transactions in many states) (R); marketplace-facilitator sales excluded.

## 9. Information returns (1099)
- 1099-NEC: payer must file for non-employee compensation paid in a calendar year at or above $2,000 for payments made in 2026 (up from $600; applies to payments made after Dec 31, 2025; indexed for inflation starting 2027) (V: OBBBA, Avalara/Patriot summaries). Payments made in 2025 and earlier: $600. Same $2,000 for 1099-MISC rents/royalties/other.
- 1099-K (payment settlement entities, e.g. PayPal/Stripe): threshold reverted to the original $20,000 AND more than 200 transactions (V: IRS FAQs Oct 2025, not indexed). Applies retroactively to 2025. All income is still taxable even without a form; the app should NOT depend on 1099-K receipt.
- Filing deadline: 1099-NEC to recipient and IRS by Jan 31 (next business day if weekend/holiday) (R).
- Exclusions in vendor 1099 total: payments to corporations (generally, except attorneys), payments by credit/debit card or third-party network (reported by processor on 1099-K), personal purchases, reimbursed expenses under accountable plan.
- Data to hold on vendor: legal name, business name, TIN type + last 4 only (do NOT store full SSN/EIN in demo; store a "W-9 on file" boolean), address, 1099 eligible flag, box (NEC box 1).
- A freelancer is mainly a recipient: tracking "1099s received" per customer (amount reported vs amount in books) helps reconcile gross receipts. [nice]

## 10. Other 2026 numbers worth surfacing
- Social Security wage base $184,500 (V). SS tax cap: 12.4% * 184,500 = $22,878 max SE-portion.
- Standard mileage rate: 72.5 cents/mile for 2026 (R), 70 cents for 2025 (R), medical/moving different (ignore).
- Home office simplified: $5/sq ft, max 300 sq ft (R).
- Section 179 and bonus depreciation: OBBBA restored 100% bonus depreciation for property acquired after Jan 19, 2025 (R) and raised Sec. 179 limit to $2.5M indexed (R). For a freelancer: expensing equipment in year of purchase is common; provide "Depreciation method" = expense now (Sec. 179) vs straight-line (nice).
- Tax year default: calendar year; cash-basis taxpayer is the norm for sole proprietors; app default basis for tax reports = cash, with accrual available for management reports.

## 11. Edge cases and implementation notes
- Report performance: precompute account balances per month in memory, memoize on (journal version, params). localStorage size limit ~5 MB: keep journal compact (cents ints, short keys) and warn at 80% of quota.
- Date handling: store ISO date strings (YYYY-MM-DD), parse as local dates to avoid UTC off-by-one; never use `new Date('YYYY-MM-DD')` for day math.
- Rounding: sum cents, never floats; percent display with one decimal; negative numbers in parentheses on financial statements, minus sign in CSV.
- Voided/deleted transactions excluded; voided invoices keep a zero-amount audit entry.
- Multi-period: P&L range across fiscal years OK; Balance Sheet is point-in-time; retained earnings rolls automatically at fiscal-year boundary (net income of closed years shown under Retained Earnings).
- Transfers between bank accounts must not hit P&L; credit-card payments are transfers; refunds from vendors reduce expense (credit to same expense account).
- Owner draws and personal expenses: allow "personal" flag on transactions; excluded from business reports; included in the "personal" side if the app also offers personal budgeting (personal categories are not on Schedule C).
- Depreciation: if used, DR Depreciation expense / CR Accumulated depreciation; cash flow adds it back.
- CSV export: UTF-8 with BOM for Excel, quote all text, ISO dates, plain decimals, include header block lines (report title, range, basis) as first rows prefixed with `#` or as separate leading rows (setting).
- Print: `@media print`, page-break-inside: avoid for rows, repeat table header, landscape for by-month report; PDF via browser print dialog.
- Tax tables are data, not logic: `taxTables[year] = {ssBase, stdDeduction{}, brackets{}, qbiThresholds, mileageRate, certainty}` with "verified/estimated" label displayed next to results and an app-version "last reviewed" date.
- All tax output must show the "Estimate, not tax advice" notice and list excluded items (state tax, credits, AMT, NIIT 3.8%, other income).

## 12. Sources consulted (Dec 2026)
- IRS inflation adjustments for tax year 2026 (Rev. Proc. 2025-32, announced Oct 2025): irs.gov newsroom
- SSA 2026 COLA / contribution and benefit base ($184,500): ssa.gov/cola, Federal Register notice
- IRS FAQs on Form 1099-K threshold ($20,000 / 200 transactions) and OBBBA 1099-NEC/MISC $2,000 threshold: irs.gov newsroom, Avalara, Patriot Software summaries
- Items marked (R) come from general knowledge and should be re-verified before release.
