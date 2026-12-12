# 03 - Core Accounting Engine and Banking

Scope: USD-only, single-entity (sole proprietor / freelancer), browser localStorage, no login. This doc defines the ledger, posting rules, banking workflow and the algorithms the rest of the app builds on. Reference products: QuickBooks Online, Xero, FreshBooks, Wave, Zoho Books.

Priority legend: [must] = ship in v1, [should] = ship if time allows, [nice] = polish/stretch.

## 1. Guiding design decisions

1. One source of truth: an append-style **journal of entries with lines**. Invoices, bills, expenses etc. are "documents" that *generate* journal entries. Reports read only journal lines (plus document metadata for aging and cash-basis allocation).
2. Money is stored as **integer cents** (never floats). Rounding happens only when computing tax/percent splits; the last split line absorbs the remainder.
3. Every entry must balance (sum debits = sum credits) before it is saved. The engine refuses unbalanced entries.
4. Documents own their journal entry. Editing a document = regenerate its entry (void-and-repost internally, with an audit record). Users never edit generated lines directly; only manual journal entries are free-form.
5. Dates are plain `YYYY-MM-DD` strings (no time zones) to avoid off-by-one-day bugs. Timestamps for audit use ISO strings.
6. Accrual vs cash is a **report-time switch**, not a stored mode. The ledger is always recorded on an accrual basis with enough linkage (payment applications) to derive cash basis.
7. Normal balance convention: asset/expense = debit-normal; liability/equity/income = credit-normal. Store signed amounts as `debit` and `credit` cents per line, both non-negative, exactly one non-zero.

## 2. Feature checklist

### Ledger core
- [must] Chart of accounts CRUD (number, name, type, subtype, description, active flag, parent for sub-accounts)
- [must] Default COA seeded for US sole proprietor, tied to Schedule C lines
- [must] Double-entry journal, balanced-entry validation
- [must] Manual journal entries (multi-line, memo per line, attachment optional), reversing flag
- [must] General ledger report and trial balance (drill down to source document)
- [must] Cash vs accrual basis toggle on P&L, Balance Sheet, and trial balance
- [must] Opening balances wizard (as-of date, per account, balancing to Opening Balance Equity)
- [must] Lock date (books closed through date) with override prompt
- [must] Audit trail: who/when/what changed (before/after snapshot), void vs delete
- [should] Account merge, account deactivate with balance check, sub-accounts roll-up
- [should] Recurring journal entries
- [should] Year-end close (virtual by default, no physical closing entry needed; see 7.4)
- [nice] Account number auto-suggest by type range; COA import/export CSV

### Banking
- [must] Bank, credit card, cash and loan account types as linked ledger accounts
- [must] Bank feed simulation: generate realistic fake transactions for connected demo accounts, with pending vs posted
- [must] CSV import: column mapping (date, description, amount or debit/credit columns, balance), sign inversion option, duplicate detection, date format guess
- [must] Transaction review inbox with tabs: For Review / Categorized / Excluded
- [must] Per-row actions: categorize (account, payee, memo), match to existing document, split, transfer, exclude, undo
- [must] Bank rules (conditions + actions, priority order, apply to inbox)
- [must] Transfers between accounts (including credit card payments)
- [must] Reconciliation workflow and report
- [must] Undeposited Funds and a "make deposit" screen
- [should] Match suggestions with confidence score (amount, date window, payee similarity)
- [should] Rule auto-suggest ("always categorize payee X as Y?")
- [should] Reconciliation: undo/redo last, resume in-progress, adjustment entry for small difference
- [nice] Receipt attachment matching, bank balance-vs-book dashboard widget, multi-rule AND/OR groups

### Fixed assets
- [must] Asset register: name, purchase date, cost, in-service date, useful life, salvage, method, status
- [should] Straight-line depreciation schedule and monthly/annual auto-posting
- [should] Section 179 / bonus election flag (100% first-year expensing option) and basic limits note
- [should] Disposal/sale with gain/loss entry
- [nice] MACRS GDS tables (5/7 year, half-year convention), listed property / business-use %, Form 4562 summary

## 3. Default chart of accounts (US sole proprietor)

Numbering: 1xxx assets, 2xxx liabilities, 3xxx equity, 4xxx income, 5xxx cost of goods sold, 6xxx operating expenses, 7xxx other income/expense. Gaps of 10 leave room for user accounts. "Sch C" = IRS Schedule C line the account maps to (helps a Schedule C summary report). System accounts (S) cannot be deleted; they are located by `systemKey`, not by number.

| No. | Name | Type | Subtype | Normal | Notes / Sch C |
|---|---|---|---|---|---|
| 1000 | Business Checking | Asset | Bank | Dr | seeded bank account |
| 1010 | Business Savings | Asset | Bank | Dr | |
| 1020 | Petty Cash | Asset | Cash | Dr | |
| 1050 | Undeposited Funds (S) | Asset | Other current | Dr | systemKey `undeposited` |
| 1100 | Accounts Receivable (S) | Asset | Accounts receivable | Dr | systemKey `ar` |
| 1150 | Allowance for Bad Debts | Asset | Contra | Cr | [nice] |
| 1200 | Inventory | Asset | Inventory | Dr | [nice] |
| 1300 | Prepaid Expenses | Asset | Other current | Dr | |
| 1350 | Sales Tax Receivable / Overpaid | Asset | Other current | Dr | [nice] |
| 1500 | Equipment | Asset | Fixed | Dr | |
| 1510 | Computers and Software | Asset | Fixed | Dr | |
| 1520 | Furniture and Fixtures | Asset | Fixed | Dr | |
| 1530 | Vehicles | Asset | Fixed | Dr | |
| 1590 | Accumulated Depreciation (S) | Asset | Fixed contra | Cr | systemKey `accumDep` |
| 2000 | Accounts Payable (S) | Liability | Accounts payable | Cr | systemKey `ap` |
| 2100 | Business Credit Card | Liability | Credit card | Cr | seeded card account |
| 2150 | Personal Credit Card (business use) | Liability | Credit card | Cr | [nice] |
| 2200 | Sales Tax Payable (S) | Liability | Other current | Cr | systemKey `salesTax` |
| 2250 | Payroll Liabilities | Liability | Other current | Cr | [nice] |
| 2300 | Customer Deposits / Unearned Revenue | Liability | Other current | Cr | retainers, prepayments |
| 2400 | Estimated Taxes Payable | Liability | Other current | Cr | optional |
| 2500 | Business Loan | Liability | Long-term | Cr | |
| 2510 | Line of Credit | Liability | Current | Cr | |
| 3000 | Owner's Equity / Capital | Equity | Owner's equity | Cr | |
| 3100 | Owner's Contributions | Equity | Owner's equity | Cr | |
| 3200 | Owner's Draws (S) | Equity | Owner's draw | Dr | contra equity, systemKey `draws` |
| 3900 | Opening Balance Equity (S) | Equity | Opening | Cr | systemKey `openingEquity` |
| 3950 | Retained Earnings (S) | Equity | Retained earnings | Cr | systemKey `retained`; current-year net income is computed, not stored |
| 4000 | Service Revenue | Income | Sales | Cr | Sch C line 1 |
| 4010 | Product Sales | Income | Sales | Cr | line 1 |
| 4020 | Consulting / Hourly Revenue | Income | Sales | Cr | line 1 |
| 4050 | Shipping and Handling Income | Income | Other | Cr | |
| 4800 | Discounts Given | Income | Contra | Dr | line 2 returns/allowances |
| 4850 | Refunds and Returns | Income | Contra | Dr | line 2 |
| 4900 | Uncategorized Income (S) | Income | Other | Cr | bank inbox fallback |
| 5000 | Cost of Goods Sold | COGS | COGS | Dr | line 4 |
| 5100 | Subcontractors / Contract Labor | COGS | COGS | Dr | line 11 if operating |
| 5200 | Materials and Supplies (job) | COGS | COGS | Dr | line 38 |
| 6000 | Advertising and Marketing | Expense | Operating | Dr | line 8 |
| 6010 | Car and Truck Expenses | Expense | Operating | Dr | line 9 (mileage or actual) |
| 6020 | Commissions and Fees | Expense | Operating | Dr | line 10 |
| 6030 | Contract Labor | Expense | Operating | Dr | line 11 |
| 6040 | Depreciation Expense (S) | Expense | Operating | Dr | line 13, systemKey `depExp` |
| 6050 | Employee Benefit Programs | Expense | Operating | Dr | line 14 |
| 6060 | Insurance (not health) | Expense | Operating | Dr | line 15 |
| 6070 | Interest - Mortgage | Expense | Operating | Dr | line 16a |
| 6075 | Interest - Other / Loan Interest | Expense | Operating | Dr | line 16b |
| 6080 | Legal and Professional Services | Expense | Operating | Dr | line 17 |
| 6090 | Office Expense | Expense | Operating | Dr | line 18 |
| 6100 | Pension / Retirement Plans | Expense | Operating | Dr | line 19 |
| 6110 | Rent - Vehicles / Equipment | Expense | Operating | Dr | line 20a |
| 6120 | Rent - Office / Coworking | Expense | Operating | Dr | line 20b |
| 6130 | Repairs and Maintenance | Expense | Operating | Dr | line 21 |
| 6140 | Supplies | Expense | Operating | Dr | line 22 |
| 6150 | Taxes and Licenses | Expense | Operating | Dr | line 23 |
| 6160 | Travel | Expense | Operating | Dr | line 24a |
| 6170 | Meals (50% deductible) | Expense | Operating | Dr | line 24b; report applies 50% limit |
| 6180 | Utilities | Expense | Operating | Dr | line 25 |
| 6190 | Wages | Expense | Operating | Dr | line 26 |
| 6200 | Software and Subscriptions | Expense | Operating | Dr | line 27a other |
| 6210 | Bank and Merchant Fees | Expense | Operating | Dr | line 27a / 10 |
| 6220 | Education and Training | Expense | Operating | Dr | line 27a |
| 6230 | Phone and Internet | Expense | Operating | Dr | line 25/27a |
| 6240 | Postage and Shipping | Expense | Operating | Dr | line 27a |
| 6250 | Dues and Memberships | Expense | Operating | Dr | line 27a |
| 6260 | Home Office (simplified or actual) | Expense | Operating | Dr | line 30 |
| 6270 | Bad Debt Expense | Expense | Operating | Dr | line 27a |
| 6900 | Uncategorized Expense (S) | Expense | Operating | Dr | bank inbox fallback |
| 6950 | Reconciliation Discrepancies (S) | Expense | Other | Dr | systemKey `reconAdj` |
| 7000 | Interest Income | Other income | Other | Cr | |
| 7100 | Gain/Loss on Asset Disposal (S) | Other income | Other | Cr | negative = loss |
| 7200 | Other Income | Other income | Other | Cr | |
| 7900 | Other Expense | Other expense | Other | Dr | |

Notes:
- Types for reporting: Asset, Liability, Equity, Income, COGS, Expense, Other income, Other expense. Balance Sheet = first three; P&L = the rest.
- Personal-finance side: because the user is also a person, provide a toggle "also track personal finances" which adds personal accounts (Personal Checking, Groceries, Rent, etc.) in 8xxx/9xxx ranges, or better, a separate "personal" ledger flag on accounts so P&L can filter business vs personal. Keep as [should]; cheapest approach is a `scope: "business" | "personal"` field on accounts and a report filter.
- Owner's draws and contributions are never expenses/income. Personal spending from a business account = draw.

## 4. Posting rules

`Dr`/`Cr` shown for each document. "Bank" = the chosen bank/cash/card ledger account. Line items use the item's income/expense account. Tax lines go to Sales Tax Payable.

| # | Transaction | Debit | Credit | Notes |
|---|---|---|---|---|
| 1 | Invoice (sent/approved) | Accounts Receivable (total) | Income per line (subtotal, net of line discounts); Sales Tax Payable (tax); Shipping income | Draft invoices post nothing. Discount line as contra income or negative line. |
| 2 | Customer payment, deposit to bank directly | Bank | Accounts Receivable | Applied to one or more invoices; leftover = customer credit |
| 3 | Customer payment, to Undeposited Funds | Undeposited Funds | Accounts Receivable | Default for checks/cards processed in batches |
| 4 | Deposit (group undeposited payments) | Bank (sum) | Undeposited Funds (each payment) | Optional extra lines: cash back (Dr owner draw), merchant fee (Dr fees, reduces bank amount) |
| 5 | Overpayment / prepayment | Bank or Undeposited | Customer Deposits (liability) or AR credit | Later apply to invoice: Dr Customer Deposits, Cr AR |
| 6 | Credit note / customer credit | Income (or Refunds and Returns), Sales Tax Payable | Accounts Receivable | Reduces open balance; if refunded, see #7 |
| 7 | Refund paid to customer | Accounts Receivable (clears credit) | Bank | Or Dr Refunds and Returns / Cr Bank if no document |
| 8 | Sales receipt (immediate sale) | Bank or Undeposited | Income, Sales Tax Payable | No AR |
| 9 | Expense (paid now, bank/card/cash) | Expense account per line (plus tax, if any) | Bank (cash/bank) or Credit Card liability | Credit card charge = Cr card account |
| 10 | Bill (enter vendor bill) | Expense/asset per line | Accounts Payable | Due date drives aging |
| 11 | Bill payment | Accounts Payable | Bank (or card) | Can pay multiple bills with one check; early-pay discount: Cr Discounts Taken |
| 12 | Vendor credit | Accounts Payable | Expense/asset | Applied against bills |
| 13 | Vendor refund received | Bank | Expense (original account) or AP | |
| 14 | Credit card charge | Expense | Credit Card (liability up) | Same as #9 using card |
| 15 | Credit card refund | Credit Card | Expense | Reduces card balance |
| 16 | Credit card payment (transfer) | Credit Card (liability down) | Bank | A transfer, not an expense |
| 17 | Credit card interest / annual fee | Interest Expense or Bank Fees | Credit Card | |
| 18 | Transfer between bank accounts | Destination bank | Source bank | Two bank-feed rows match as one transfer |
| 19 | Owner contribution | Bank | Owner's Contributions | Not income |
| 20 | Owner draw | Owner's Draws | Bank | Not expense; personal spending paid by business |
| 21 | Business expense paid personally | Expense | Owner's Contributions (or due-to-owner liability) | |
| 22 | Loan received | Bank | Loan liability | |
| 23 | Loan payment | Loan liability (principal), Interest Expense (interest) | Bank | Split transaction |
| 24 | Fixed asset purchase | Fixed asset (cost) | Bank / Card / AP / Loan | Capitalize if over threshold (e.g. $2,500 de minimis safe harbor, user setting) |
| 25 | Depreciation (period) | Depreciation Expense | Accumulated Depreciation | Straight-line, see section 9 |
| 26 | Asset disposal (sale) | Bank (proceeds); Accumulated Depreciation (accum.) ; Loss on disposal if any | Asset (cost); Gain on disposal if any | Gain = proceeds - (cost - accum dep) |
| 27 | Sales tax remittance | Sales Tax Payable | Bank | |
| 28 | Bad debt write-off | Bad Debt Expense (or Allowance) | Accounts Receivable | Invoice marked written off |
| 29 | Opening balance, asset | Asset account | Opening Balance Equity | |
| 30 | Opening balance, liability | Opening Balance Equity | Liability account | |
| 31 | Reconciliation adjustment | Bank / Reconciliation Discrepancies (either side) | opposite | Only for small unexplained difference |
| 32 | Void | Reverse of original lines (same date or void date per setting) | | Keep original and reversal visible in audit trail |
| 33 | Manual journal | any | any | Must balance; optional auto-reverse next period |
| 34 | Prepaid expense | Prepaid Expenses | Bank | Then monthly Dr Expense / Cr Prepaid |
| 35 | Estimated tax payment | Owner's Draws (federal income/SE tax is personal) | Bank | Not a business expense for a sole prop |

Payment-application rows: each payment/bill-payment stores `applications: [{documentId, amountCents}]`. This is what makes cash basis, AR/AP aging and "partially paid" status work.

## 5. Cash vs accrual: computing both from one ledger

Accrual P&L: sum journal lines by account for dates in range, status posted, excluding voided-and-reversed pairs (they net to zero anyway). Trivial.

Cash-basis P&L algorithm (the approach QuickBooks/Xero effectively use: recognize income/expense only when money moves):

1. Direct-cash entries (expense paid from bank/card, sales receipt deposited, owner draw, transfers): include as-is on the transaction date. For credit card purchases, treat the card as a cash-equivalent (IRS cash method treats card charges as paid on charge date).
2. Document entries that touch AR or AP (invoices, bills, credit notes, vendor credits): **exclude** their P&L lines on the posting date. Instead, for each payment application dated within range:
   - fraction = application.amount / document.total
   - for each P&L line of the document's journal entry: recognize `line.amount * fraction` on the **payment date**, in the line's account. Distribute rounding by assigning the last application the remainder (per line) so totals match exactly.
3. Credit notes applied to an invoice: recognize on the application date, with the sign flipped; credit notes refunded in cash: recognize on the refund date.
4. Customer deposits / prepayments: income on cash basis is recognized at receipt (cash basis ignores the liability); accrual keeps it as a liability until applied.
5. Sales tax: collected tax on cash basis flows with payment; same fractional rule.
6. Cash-basis Balance Sheet: show AR and AP as zero (exclude AR/AP accounts and the corresponding offsetting equity effect); equivalently compute retained earnings from cash-basis net income. Assets minus liabilities will then equal equity again. Document in UI: "Cash basis balance sheet omits AR/AP".
7. Depreciation: recognized equally on both bases (a sole prop on cash method still depreciates), as are prepaid items only if the user opts into accrual-like handling (tax rule: 12-month rule); keep simple: same on both.
8. Write-offs: on cash basis no entry (income never recognized); the write-off lines are excluded.

Pseudo-code:

```
function plLines(range, basis):
  out = []
  for e in entries where e.status=posted:
    if basis=='accrual' or e.source.kind not in ['invoice','bill','creditNote','vendorCredit']:
      out += e.lines.filter(isPL) within range by e.date
    else:
      doc = docs[e.source.id]
      for app in doc.applications (sorted by date):
        if app.date in range:
          for line in e.lines.filter(isPL):
            out.push({account: line.account, date: app.date,
                      amount: allocate(line, app, doc)})  // proportional, remainder on last app
  return out
```

A documented simplification is fine: apply only to Invoice/Bill/credit documents. Everything else is already cash.

## 6. Banking model

### 6.1 Accounts
Bank account = ledger account with `bank` metadata: institution name (fake), last4, `currentFeedBalance`, opening balance and as-of date, feed connected flag. Credit cards are liability accounts with the same bank metadata plus statement closing day / due day / APR [nice]. Cash accounts have no feed.

### 6.2 Bank feed simulation
- [must] A "Connect bank" modal with a fake institution list. On connect, generate 30-90 days of transactions with deterministic seed (merchant lists: software subscriptions, coffee, fuel, client deposits, ACH payments, transfers, rent, fees). Include a few matchable deposits corresponding to open invoices and a few expense lines matching existing bills.
- Each feed row: `{id, accountId, date, postedDate, description (raw), amountCents (+deposit/-withdrawal from the bank perspective), status: pending|posted, fitid (unique), runningBalance?}`.
- "Refresh feed" button adds a handful of new rows (date >= last date), occasionally a pending row that later becomes posted; never duplicates a `fitid`.
- Imported rows are NOT in the ledger. They sit in the inbox (`bankTransactions` with `reviewStatus: 'review'`) until the user accepts, at which point a journal entry is created and the row links to it. This is the key QuickBooks behavior: the feed is a staging area.
- Amount sign: for bank accounts, positive = money in. For credit cards, feeds usually show charges as positive; normalize on import with a per-account `invertSign` option.

### 6.3 CSV import
- [must] Steps: choose account, upload/paste CSV, map columns, preview first 10 rows with parsed values, choose date format (MM/DD/YYYY, YYYY-MM-DD, DD/MM/YYYY), amount style (single signed column / separate debit and credit columns / amount + in-out indicator), invert sign toggle, skip header rows.
- Duplicate detection key: `accountId|date|amountCents|normalizedDescription`; also match on `fitid` if present; show "N duplicates skipped" and let user override.
- Parse robustly: quoted fields with commas, parentheses negatives `(12.50)`, currency symbols, thousands separators, BOM.
- Preserve import batch id so a batch can be undone.

### 6.4 Review inbox
Tabs: **For review** (new), **Categorized** (accepted), **Excluded**. Row states: `review`, `categorized`, `excluded`, `matched`. Columns: date, description (raw + cleaned payee), spent, received, suggested category/payee, status chip, action button.

Row resolution actions and the resulting entry:
1. **Add / categorize** (no match): creates an expense (money out) or deposit/income (money in) booked Bank vs chosen account. With payee and memo. Equivalent to rule #9 or #8 above. For credit-card rows: Dr expense / Cr card.
2. **Match** to an existing document/payment: money in matches an open invoice or an undeposited payment or a deposit group; money out matches a bill payment, expense or check. No new entry. If match is to an invoice (not a recorded payment), the app records the payment (Dr Bank, Cr AR) and applies it. Mark the existing bank-side line `bankTransactionId`.
3. **Transfer**: choose other account; if the other account's feed has an opposite row with the same amount within +/- 3 days, offer to link both, creating one transfer entry (avoid double counting).
4. **Split**: multiple account/amount lines that must sum to the bank amount; remainder shown live; supports percent splits and a tax line.
5. **Owner draw / contribution** shortcut.
6. **Exclude**: no entry, hidden from review, reversible; store reason (duplicate, personal, already recorded).
7. **Undo**: delete generated entry (or void if period locked) and send the row back to review.
8. Bulk select: bulk categorize, bulk exclude, bulk accept suggestions.

Match scoring: `score = 50*(amount exact) + 25*(date within 5 days; scaled) + 25*(payee/description token similarity)`; surface the top 3 candidates at >= 60. Exact-amount unique candidates within 7 days are auto-suggested.

### 6.5 Bank rules
- [must] Rule: `name`, applies to (money in / out / both), accounts (all or specific), `matchAll|matchAny`, conditions (`description|payee|memo|amount` + `contains|equals|startsWith|regex?|>|<|between`), actions (set category account, payee, memo, class/tag, split percentages, mark as transfer to account X), `autoAccept` boolean (otherwise only pre-fills), `priority`.
- Evaluate in priority order; first rule that matches wins (QuickBooks behavior). Run on new feed rows and on demand via "Apply rules" in the inbox.
- Test panel: show how many existing review rows would match when editing a rule.
- [should] "Create rule from this transaction" button, rule hit counter, rule disabling.

### 6.6 Undeposited Funds / Make Deposit
Payments received via "Undeposited" mode land in account 1050. The Make Deposit screen lists undeposited payments for a chosen bank account, user ticks those physically deposited, optionally adds extra lines (fees, cash back), total must equal the bank amount. The bank row then matches the deposit as a single item (the common "3 checks, one deposit" case). Invariants: Undeposited Funds balance = sum of undeposited, not-yet-deposited payments; flag in health check if non-zero for a long time.

### 6.7 Transfers
Transfer entity has `fromAccountId`, `toAccountId`, amount, date, memo. Posts Dr To / Cr From. Credit-card payment is just a transfer to a liability. Transfers never appear on P&L. Feed matching described in 6.4.

## 7. Reconciliation

### 7.1 Workflow
1. Choose account; the app suggests the next statement period. Enter **statement end date**, **statement ending balance**, plus (credit cards) interest/fee lines optional. Beginning balance = ending balance of last completed reconciliation (opening balance for the first).
2. List uncleared ledger lines for that account with date <= statement end date, as two groups: payments/withdrawals (checks and payments), deposits/credits. Each has a checkbox, plus "mark all"/"unmark all" and sort/filter. Previously cleared lines are excluded; lines in an in-progress draft are remembered.
3. Live summary: beginning balance + cleared deposits - cleared withdrawals = **cleared balance**; **difference = statement ending balance - cleared balance**. Finish enabled at 0.
4. If the difference is non-zero the user may: keep hunting (add missing transaction inline, edit amounts, un-check), save progress ("Finish later"), or post an adjustment: Dr/Cr account vs Reconciliation Discrepancies for the exact difference.
5. On finish: mark every ticked line `reconciliationId`, `clearedDate`; store the reconciliation record (statement date, beginning/ending balances, cleared totals, adjustment entry id); lock editing of reconciled lines (warn on modification, since it reopens a past rec).
6. Generate report: summary (as above), detail of cleared deposits and withdrawals, plus **uncleared items at statement date**, and the register balance at statement date and after. Print/PDF-friendly layout.
7. Undo last reconciliation: clear flags and delete the record and any adjustment (only the latest one per account).

### 7.2 Algorithm

```
openingCleared = lastRec ? lastRec.statementEndingBalance : account.openingBalance
candidates = lines(account) where !reconciled && date <= statementDate
clearedDeposits = sum(selected where sign>0)    // Dr for bank, Cr for card
clearedWithdrawals = sum(selected where sign<0)
clearedBalance = openingCleared + deposits - withdrawals    // cards: flip sign convention
difference = statementEnding - clearedBalance
canFinish = difference == 0
```

For credit cards the "natural" balance is a liability: store as positive amount owed, charges increase it, payments decrease; the same equations with charges as the "withdrawals" analog.

Helpful extras [should]: auto-suggest tick set from bank-feed rows that are already matched/categorized (rows with a bank-feed id that are within the statement period are probable cleared items); difference hint ("difference equals a single transaction of $X: Y" or "difference is a transposition: 54 vs 45"); lock reconciled-period edits.

## 8. Closing the books, lock date, opening balances

### 8.1 Lock date
Setting `closingDate`. Any create/edit/void/delete of an entry dated on or before the lock date is blocked by the engine unless the user confirms an "override" (optionally protected by a passcode set in settings, purely cosmetic for a demo). Also applies to imports and reconciliation changes. Backdated entries after lock show a clear message. [must]. Document status "Locked" badge.

### 8.2 Opening balances
Wizard: pick the conversion date (first day of books). Enter balances for bank/card/loan/asset accounts, AR (as open invoices ideally) and AP (as open bills). One generated "Opening Balance" entry per account, offset to Opening Balance Equity. Editing opening balances later regenerates entries. Provide a trial-balance check at the end ("Opening Balance Equity should end near zero after you reclassify to Owner's Equity"). Allow zero-state start too (sample-data loader for demos).

### 8.3 Fiscal year
Setting: fiscal year start month (default January; sole proprietors usually calendar year).

### 8.4 Year-end close
Do **virtual** closing: Retained Earnings shown = opening RE + net income of all prior fiscal years (computed). No physical closing entries needed, which avoids breaking reports. Offer an optional "Close year" action that: (a) runs checklist (uncategorized items, unreconciled accounts, depreciation posted, open drafts), (b) records an audit record, (c) sets the lock date to year end. After close, draws are shown against equity; the owner's draw account is reset by computed "equity rollforward", not by moving data. [should]

## 9. Fixed assets and depreciation

Asset record: `{id, name, assetAccountId, accumDepAccountId, expenseAccountId, purchaseDate, inServiceDate, costCents, salvageCents, usefulLifeMonths, method: 'sl'|'sec179'|'bonus'|'none'|'macrs'(nice), businessUsePct, status: active|disposed, sourceEntryId, disposal?}`.

Straight-line (monthly, [should]):
- depreciable base = cost * businessUse% - salvage
- monthly = base / life months, rounded to cents; the last month takes the remainder so accumulated = base exactly.
- Start month: in-service month (full month convention; optionally mid-month). Stop when accumulated = base.
- Auto-post: a "Run depreciation" button posts one entry per period up to a chosen date (idempotent; skip periods already posted); also schedule view per asset with per-year table.

Section 179 / bonus (basics, [should] as a flag): the user may elect to expense the full business cost in the year placed in service. Post Dr Depreciation Expense / Cr Accumulated Depreciation for the whole base on the in-service date (or year-end). Show a note: Section 179 has an annual dollar limit and a phase-out threshold, taxable-income limitation, and special rules for vehicles (luxury auto caps) and listed property; amounts change with legislation and 2025 law changes raised limits, so store limits in a settings table and treat the app as informational, not tax advice. De minimis safe harbor: items <= threshold (default $2,500 per invoice/item per IRS election; $500 without an audited financial statement... use $2,500 default as a setting) go straight to expense.

MACRS [nice]: GDS 3/5/7-year property with half-year convention (percent tables: 5-yr 20.00, 32.00, 19.20, 11.52, 11.52, 5.76; 7-yr 14.29, 24.49, 17.49, 12.49, 8.93, 8.92, 8.93, 4.46). Computers/vehicles 5-yr, furniture/equipment 7-yr, with mid-quarter test warning.

Disposal: stop depreciation, post entry #26. Gain/loss = proceeds - book value; for tax, depreciation recapture is a note only.

## 10. Audit trail

- [must] `auditLog` append-only: `{id, ts, action: create|update|void|delete|lock|unlock|reconcile|import|restore, entityType, entityId, summary, before, after, actor: 'me'}` (no login, so actor constant or a device label).
- Journal entries are never hard-deleted once posted: **void** creates reversing entry (or flags `voided: true` and excludes it from all reports); drafts can be deleted. Deleting shows "Void instead?" recommendation; hard-delete only allowed for unposted/draft and for items not in locked periods.
- Show a per-document "history" panel and a global Audit Log report with filters by date, entity, action; exportable CSV.
- Store diffs compactly (changed fields only) so localStorage doesn't blow up; cap log length (e.g. 5,000 entries, with a note and export).

## 11. JSON data model (localStorage)

Single namespaced key `ledgerly:v1` holding one object (or per-collection keys with an index). Wrap saves in try/catch, debounce writes, schema `version` with migrations, plus export/import JSON backup. Estimated capacity: 5 MB typically; a year of one freelancer's data is tiny, but audit log, attachments (store as data URLs sparingly or not at all) and bank feed rows dominate.

```jsonc
{
  "version": 1,
  "settings": { "businessName": "", "fiscalYearStartMonth": 1, "basis": "accrual", "lockDate": null,
                "lockPasscode": null, "capitalizationThresholdCents": 250000, "nextNumbers": {"invoice": 1001, "bill": 1, "je": 1} },
  "accounts": [{ "id": "a_1000", "number": "1000", "name": "Business Checking", "type": "asset", "subtype": "bank",
                 "parentId": null, "active": true, "systemKey": null, "scope": "business", "taxLine": null,
                 "bank": { "institution": "Demo Bank", "last4": "1234", "feed": true, "invertSign": false } }],
  "journalEntries": [{ "id": "je_1", "date": "2026-03-04", "memo": "", "source": { "kind": "invoice", "id": "inv_1001" },
                       "status": "posted", "voidedBy": null, "reverses": null, "autoReverseDate": null,
                       "lines": [{ "accountId": "a_1100", "debit": 50000, "credit": 0, "memo": "",
                                   "contactId": "c_1", "bankTxId": null, "reconId": null, "cleared": false }],
                       "createdAt": "", "updatedAt": "" }],
  "contacts": [{ "id": "c_1", "type": "customer|vendor|both", "name": "" }],
  "documents": { "invoices": [], "bills": [], "expenses": [], "payments": [], "deposits": [], "transfers": [], "creditNotes": [] },
  "paymentApplications": [{ "id": "pa_1", "paymentId": "p_1", "documentId": "inv_1001", "amountCents": 50000, "date": "2026-03-20" }],
  "bankTransactions": [{ "id": "bt_1", "accountId": "a_1000", "date": "", "description": "", "payee": "", "amountCents": -4599,
                         "fitid": "", "status": "posted", "reviewStatus": "review|categorized|matched|excluded",
                         "entryId": null, "matchedDocId": null, "ruleId": null, "importBatchId": "", "excludeReason": null }],
  "bankRules": [{ "id": "r_1", "name": "", "priority": 1, "direction": "out|in|both", "accountIds": [], "match": "all|any",
                  "conditions": [{ "field": "description", "op": "contains", "value": "ADOBE" }],
                  "actions": { "accountId": "a_6200", "payee": "Adobe", "memo": "", "splits": [], "transferTo": null },
                  "autoAccept": false }],
  "reconciliations": [{ "id": "rec_1", "accountId": "a_1000", "statementDate": "", "beginningBalance": 0,
                        "endingBalance": 0, "clearedDeposits": 0, "clearedWithdrawals": 0, "adjustmentEntryId": null,
                        "status": "draft|complete", "clearedLineKeys": ["je_1:0"], "completedAt": "" }],
  "fixedAssets": [], "depreciationRuns": [{ "assetId": "", "period": "2026-03", "entryId": "" }],
  "auditLog": []
}
```

Implementation notes:
- Account balance is computed (reduce over lines), never stored; use memoized selectors with an index by account and by date to keep reports fast (a few thousand lines is fine).
- Line key `entryId:lineIndex` identifies a cleared line for reconciliation.
- Document totals derive from lines; `status` derived from applications (draft, sent, partial, paid, overdue, void).
- Use a single `postEntry()`, `voidEntry()`, `updateDocument()` API; UI never touches `journalEntries` directly. Add `assertBalanced`, `assertNotLocked`.
- Generate IDs with a counter or random string (no external lib); sort stable by (date, createdAt).
- Provide self-check function ("Run integrity check"): trial balance zero, no orphan lines, undeposited funds equals open undeposited payments, AR account equals sum of invoice open balances, AP likewise.

## 12. Core reports (derived from the ledger)

- [must] Profit and Loss (cash/accrual, by month columns, compare prior period), Balance Sheet, Trial Balance, General Ledger, Account Register (running balance), Journal report, AR aging, AP aging.
- [must] Schedule C summary (group P&L by `taxLine`), meals at 50%.
- [should] Cash flow statement (indirect), Owner's equity rollforward, Sales tax liability, reconciliation reports list, depreciation schedule, audit log.

## 13. Edge cases and gotchas

1. **Rounding**: invoice line qty x rate and tax rounding per-line vs per-invoice; pick per-invoice tax rounding and ensure entry balances by pushing cents to the last line. Use banker-safe `Math.round(x*100)/100` only at the edges, with integer math internally.
2. **Partial payments, overpayments, multi-invoice payments**: payment total must equal sum of applications + unapplied credit; unapplied amount posts to Customer Deposits (or AR credit).
3. **Editing paid documents**: changing the total of a paid invoice would break applications; block or require reapply; keep payments if amounts remain valid.
4. **Void vs delete** for items already reconciled, deposited, or in a locked period; voiding a payment re-opens the invoice, un-deposits it, and un-clears reconciled lines (warn).
5. **Backdated entries before opening balance date** or before lock date: block with explanation.
6. **Duplicate imports**: same amount same day legitimately occurs (two coffees); dedupe on fitid when available, else warn but allow keeping.
7. **Pending to posted** transitions in feed: replace instead of duplicate by matching fitid/amount/merchant; do not categorize pending rows automatically.
8. **Transfer double counting**: both sides in the feed; link one entry to two bank rows, or flag when second side is categorized as income/expense (offer to convert).
9. **Credit card sign confusion** (charges positive in many CSVs) and **refunds/returns** appear as credits; payments to the card appear as credit rows (transfers).
10. **Reconciliation**: transactions dated after statement date but in the bank statement (timing), stale outstanding checks, edits to reconciled transactions, first reconciliation with beginning balance mismatch to opening balance; cards with finance charges entered during rec.
11. **Undeposited Funds left orphaned** if payments deleted; ensure deposit lines reference live payments.
12. **Sales tax**: tax applied to some line items only; tax-inclusive pricing; tax-exempt customers. Sole proprietors may not need it at all; [should] a single configurable rate with optional per-item taxable flag.
13. **Meals 50%**: P&L shows full amount; Schedule C view applies limit. Similarly personal-use percentages of vehicle, phone, home office should be handled with a percent field instead of splitting every transaction.
14. **Owner transactions mis-typed** as income or expense: add "Owner's draw" and "Contribution" as first-class quick categories and warn when a personal-looking merchant is expensed.
15. **Deleting an account** with history: only allow deactivation or merge; moving balances via a journal entry.
16. **Cash vs accrual** P&L mismatches: show a banner when comparing; the balance sheet differs only in AR/AP and related equity.
17. **Negative inventory / COGS** if inventory is added: out of scope for v1, keep COGS as direct expensing.
18. **Time/dates**: never construct dates via `new Date('YYYY-MM-DD')` with local time shifts; parse manually. Month arithmetic with end-of-month (Jan 31 + 1 month) for recurring items.
19. **localStorage limits**: handle QuotaExceededError (offer export, prune audit log/old feed rows); multi-tab edits (listen for `storage` event and reload or lock).
20. **Large CSV** (10k rows): parse in chunks, show progress; keep inbox list virtualized or paged.
21. **Idempotent depreciation**: re-running should not double post; check `depreciationRuns`.
22. **Undo stack**: wrap multi-entry operations (deposit, transfer matching, split) in a transaction object so partial failure doesn't leave unbalanced states (apply to a draft copy then commit).

## 14. Suggested build order

1. Engine (accounts, `postEntry`, balances, trial balance, lock/audit) with unit self-tests in-page.
2. Documents (invoice, expense, bill, payments) emitting entries; P&L and balance sheet, cash/accrual toggle.
3. Bank accounts, feed simulator and CSV import, inbox, rules, transfers.
4. Deposits/Undeposited Funds, reconciliation and report.
5. Opening balances wizard, closing, fixed assets, audit log views, integrity check.
