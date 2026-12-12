# Ledgerly research: sales side

Scope: customers, estimates, invoices, recurring invoices, payments, credits and refunds, deposits, late fees, reminders, statements, sales receipts, products and services, sales tax on invoices, templates and branding, client portal, AR aging. US and USD only. Data lives in browser localStorage, no login.

Priority tags: **[must]** needed for a believable demo, **[should]** makes it feel complete, **[nice]** extra polish or depth.

## 1. Overview

Every mainstream small-business tool (QuickBooks Online, Xero, FreshBooks, Wave, Zoho Books) follows the same sales pipeline: a customer is created, optionally sent an estimate that converts to an invoice, the invoice is sent, the customer pays in one or more payments, and any overpayment, return or goodwill adjustment is handled with a credit note or refund. Reminders and late fees run on the side. Reporting (statements and AR aging) is a read-only view over the same records.

What the research showed, in short:

- Core invoicing is the same everywhere: line items, tax, discounts, terms, due dates, reminders, late fees, recurring schedules, and a shareable link for the client.
- Quote-to-invoice conversion is the expected flow. Accepting a quote online and turning it into an invoice is a headline feature in Xero and others.
- Late fees and reminders are configured in settings and applied automatically to overdue invoices. Products warn that fees only apply to invoices created or flagged after the setting is turned on, and that reminders must go out or the client never learns about the fee. Ledgerly should make this visible.
- Partial payments are common, and the weak spot is how they show on the invoice and in AR. Migration forum posts show users confused by partial payments counted twice (once as a sale, once as a payment). Ledgerly should keep invoice totals and payments strictly separate.
- Deposits are handled either as a separate invoice or as a deposit line item later credited on the final invoice. Some products restrict deposit collection to invoices rather than quotes. Users repeatedly ask for clear deposit-as-credit handling.
- Credit handling is the messiest area. Users report overpayments sitting on a customer account until manually allocated, and credit notes being hard to see on the printed invoice. A clean model (credit note with a balance, explicit allocation to invoices, explicit refund) will stand out.
- Client portals in FreshBooks and Zoho/Wave let clients view invoices, pay, and see a statement. FreshBooks prompts clients to create an account when an invoice or estimate is sent, and stores saved payment methods there. Ledgerly has no login, so the portal should be a tokenized link per customer or per invoice.
- Statements and AR aging are standard reports. Common aging buckets are 0-30, 31-60, 61-90 and 90+ days past due (QuickBooks uses 30-day steps; Zoho uses finer early buckets such as 0-15 and 15-30). Pick one and apply it everywhere.

Caveat: most product-level findings come from vendor help pages and marketing pages. Some feature details (credit note display, deposit rules, overpayment handling) come from user forum posts and may have changed. Treat them as patterns to copy, not as specs.

## 2. Feature checklist

### 2.1 Customers (clients)

- **Customer record** [must]: Create, edit, archive a customer with name, company, email(s), phone, billing address, and shipping address.
- **Contact persons** [should]: Multiple emails per customer; choose who receives invoices and reminders.
- **Default terms and currency** [must]: Per-customer default payment terms (Net 15, Net 30, Due on receipt), default tax rate or tax-exempt flag, and default discount.
- **Tax exemption** [should]: Mark a customer tax-exempt, with an exemption certificate number and expiry date. Exempt customers get no tax on new invoices.
- **Customer balance** [must]: Show open balance, overdue balance, unapplied credits, and total paid year to date on the customer page.
- **Activity timeline** [should]: Per customer log of invoices, estimates, payments, reminders and credits in date order.
- **Duplicate check** [nice]: Warn when a name or email matches an existing customer.
- **Archive, do not delete** [must]: Customers with history cannot be hard-deleted. Archive hides them from pickers but keeps history.
- **Import and export** [nice]: CSV import of customers and CSV export of the customer list.

### 2.2 Products and services catalog

- **Item list** [must]: Products (physical goods, with optional SKU) and services (hourly or fixed), each with name, description, unit price, unit label (hour, each, project), and default tax.
- **Pick-from-catalog on line items** [must]: Typing in a line item searches the catalog; picking fills name, description, price and tax, all still editable per line.
- **Active or inactive flag** [must]: Inactive items hide from pickers but stay on old invoices.
- **Cost and income account link** [nice]: Each item maps to an income category for reporting. Keep it simple: a single "Sales" category is fine for the demo.
- **Taxable flag per item** [should]: Some items are non-taxable (for example, a service that is exempt in the demo state).
- **Quantity-based and tiered pricing** [nice]: Keep out of v1.

### 2.3 Estimates and quotes

- **Create estimate** [must]: Same line-item editor as invoices, with a valid-until date and a title or scope text.
- **Send and track** [must]: Send by link or email; statuses Sent, Viewed, Accepted, Declined, Expired.
- **Client accept or decline** [should]: Client portal page with Accept and Decline buttons, plus an optional signature name and date. Acceptance is recorded with a timestamp.
- **Convert to invoice** [must]: One click creates an invoice with the same lines, terms and customer. The estimate is marked Converted and linked to the invoice both ways.
- **Partial conversion** [nice]: Convert only some lines or a percentage (progress billing).
- **Revision history** [nice]: Keep prior versions when an estimate is edited after sending.
- **Expiry** [should]: Expired estimates cannot be accepted; the client sees a notice and the owner can renew.

### 2.4 Invoices: creation and line items

- **Header** [must]: Invoice number (auto, sequential, editable prefix), issue date, due date, customer, bill-to, ship-to, PO number, and status.
- **Line items** [must]: Name, description, quantity, unit price, discount (percent or amount per line), tax (per line), amount. Drag to reorder [nice].
- **Subtotal, discount, tax, shipping, total** [must]: Order of operations is fixed and shown on the invoice (see 2.5).
- **Shipping or extra charges** [should]: Separate line for shipping with its own tax treatment.
- **Notes to client and internal memo** [must]: Customer-facing notes and terms text, plus an internal memo that never prints.
- **Terms text** [must]: Free-text payment terms and late-fee wording on the invoice.
- **Attachments** [nice]: Attach a PDF or image to the invoice (localStorage size limits apply, so keep this out of v1 unless small).
- **Duplicate invoice** [must]: One-click copy of any invoice as a new draft.
- **Edit rules** [must]: Drafts are fully editable. Sent invoices can be edited with a warning. Invoices with payments can only change non-financial fields, or the payment must be unapplied first.
- **Save as draft and send later** [must]: Drafts do not get numbers until sent (or get a provisional number, decided per design).
- **Keyboard entry** [nice]: Tab moves through line fields; Enter adds a row.

### 2.5 Discounts and tax on invoices

- **Discount types** [must]: Percentage or fixed amount, at line level and at invoice level. Pick one rule for ordering and document it (recommended: line discounts before tax; invoice-level discount applied to subtotal before tax).
- **Tax-inclusive vs tax-exclusive pricing** [should]: Prices can be entered with tax included. Tax is then backed out. Tax-exclusive is the default for US B2B.
- **Sales tax rates** [must]: Named rates (for example, "State 6.0%" and "Local 1.5%"), each with a percentage. Allow compound or stacked rates on one line (two rates added together is enough for v1).
- **Tax on shipping** [should]: Per-state toggle; default off.
- **Tax on discounts** [should]: Tax is computed on the discounted amount, not the list price. State this on the invoice.
- **Tax-exempt customer** [should]: Skips all tax with a printed note such as "Exempt, certificate on file" (the note text is the owner's choice).
- **Rounding** [must]: Round tax to the cent per line or per invoice, fixed for the whole app, and say which in the settings.
- **Tax summary block** [must]: Print tax by rate, with the rate name and amount, on the invoice.

### 2.6 Payment terms and due dates

- **Term presets** [must]: Due on receipt, Net 7, Net 15, Net 30, Net 45, Net 60, end of month, custom days.
- **Due date auto-calculation** [must]: Due date follows the issue date and the chosen term; changing the issue date recalculates the due date unless the user has overridden it.
- **Plain-language term text** [should]: The invoice says "Due in 30 days", not just "Net 30", with an explainer in the tooltip.
- **Calendar days** [must]: Use calendar days for all terms. (Xero's guidance is that Net 30 means 30 calendar days.)

### 2.7 Invoice statuses (visible to the owner)

- **Draft** [must], **Sent** [must], **Viewed** [must], **Partially paid** [must], **Paid** [must], **Overdue** [must, as an overlay], **Void** [must].
- **Viewed tracking** [should]: Record the first time the client opens the portal link.
- **Overdue as a computed flag** [must]: Overdue is derived from balance above zero and due date before today. It is not a stored status.

### 2.8 Recurring invoices

- **Recurring template** [must]: Built from an invoice; choose frequency (weekly, every 2 weeks, monthly, quarterly, yearly), start date, optional end date or occurrence count.
- **Next run date** [must]: Shows on the template. Ledgerly has no backend, so generation happens when the app opens (catch-up on load, capped to avoid a flood).
- **Auto-send or draft-only** [must]: Each template chooses whether generated invoices are sent or kept as drafts for review.
- **Pause, resume, end** [must]: Pausing stops generation without losing the schedule.
- **Generated invoice link** [must]: Each generated invoice records its parent template and its run number.
- **Price changes** [should]: Editing the template affects future invoices only; past invoices are untouched.
- **Autopay** [nice]: QuickBooks enrols clients into automatic payment. Not relevant without real payments; a demo can show a "payment method on file" label only.

### 2.9 Recording payments

- **Record payment against an invoice** [must]: Amount, date, method, reference or check number, deposit account (for reporting), and memo.
- **Partial payments** [must]: Multiple payments per invoice; status changes to Partially paid until the balance reaches zero.
- **Payment methods** [must]: Cash, check, ACH or bank transfer, credit card, debit card, PayPal (as a label), other. Each method stores a reference field where it matters (check number, last four digits).
- **Overpayment** [must]: If amount exceeds balance, the excess becomes a customer credit with a visible balance. Never silently drop it.
- **Apply credit to invoice** [must]: Pick an open credit or customer credit and allocate it to an open invoice.
- **Payment history on invoice** [must]: Each payment listed with date, method and amount, with a running balance.
- **Void or delete a payment** [must]: Reversing a payment restores the invoice balance and sets status back. Require a reason. Keep an audit entry.
- **Multi-invoice payment** [should]: One payment from a customer, allocated across several open invoices, oldest first by default with manual override.
- **Payment receipt** [should]: Auto-generated sales receipt or payment receipt document on each recorded payment, optional to send.
- **Payment processor simulation** [nice]: A fake "pay now" button on the client portal that records a card payment with a test label. Must be clearly marked as a demo.

### 2.10 Credit notes and refunds

- **Create credit note** [must]: Built from scratch or from an existing invoice (full or partial). Same line structure as an invoice, with a negative total.
- **Apply to invoice** [must]: Allocate the credit note balance to one or more open invoices. Balance shown on both sides.
- **Refund a credit** [must]: Pay out an unapplied credit to the customer by a chosen method. Reduces the credit balance and records an outflow.
- **Credit note status** [must]: Open, Partially applied, Fully applied, Refunded, Void.
- **Overpayment as credit** [must]: Overpayments create credits automatically (see 2.9), so the owner can apply or refund them.
- **Void a credit note** [should]: Only allowed while no allocations or refunds exist.
- **Print on invoice** [should]: Invoice PDF shows applied credits as separate lines with the credit number, so the client sees why the balance is lower.

### 2.11 Deposits

- **Deposit invoice** [must]: Invoice for a percentage or fixed amount of a future job, marked as a deposit. Can be sent and paid like any invoice.
- **Deposit applied to final invoice** [must]: Final invoice shows the deposit as a negative line ("Less: deposit paid, invoice #..."), with the balance due shown clearly.
- **Deposit as a line item** [should]: Alternative: a line on the final invoice that carries the deposit percentage. Pick one approach for the demo and document it. Recommended: separate deposit invoice applied as a credit (keeps payment and invoice records clean).
- **Deposit label** [must]: Show the percentage on the deposit line, such as "Deposit, 30% of project total."
- **Refund of deposit** [should]: A refundable deposit is a credit refund. Show the policy text on the deposit invoice (refund and cancellation terms in plain language).
- **Deposit on estimate** [nice]: Accepting an estimate can generate the deposit invoice automatically.

### 2.12 Late fees and reminders

- **Late fee settings** [must]: Flat or percentage fee, grace period in days, max fee cap, and whether fees compound. Recommended: one-time fee, no compounding, optional cap.
- **Apply late fee** [must]: Adds a fee line to overdue invoices. Each fee is a visible line item with the date it was applied. Never silently change a total.
- **Auto vs manual** [must]: Auto mode applies fees on app open; manual mode shows a "Apply late fees" review list first.
- **Late fee only once per invoice** [must]: Avoid repeated fees on every app open.
- **Apply only to invoices after setting turned on** [should]: Document this behaviour. Vendor products warn that older overdue invoices need manual handling.
- **Reminder schedule** [must]: Days before due (for example, 3 days before), on due date, and days after due (7, 14, 30). Each step can be on or off.
- **Reminder templates** [must]: Short editable email text with placeholders (customer, amount, due date, invoice number, pay link). Include a friendly default and a firm default.
- **Reminder log** [must]: Each reminder sent is recorded on the invoice with date and template name.
- **Manual reminder** [must]: "Send reminder now" button on any open invoice.
- **Reminders attach PDF** [should]: Option to attach the invoice PDF or only link to the portal.
- **Stop reminders on payment** [must]: Paid or void invoices stop all scheduled reminders.
- **Mail is simulated** [must for demo]: Reminders produce a copy-to-clipboard email or a mailto link. Nothing is sent from the browser.

### 2.13 Statements and receipts

- **Customer statement** [must]: List of invoices, payments, credits and late fees for a date range, with opening balance, closing balance, and aging of open items.
- **Statement types** [should]: Open items only, or all activity for the range (FreshBooks and Zoho both offer account-style statements; Wave places them under Sales).
- **Statement delivery** [should]: Print, PDF, or send by link.
- **Sales receipt** [must]: Point-of-sale style document for a paid sale with no invoice (cash or card at the time of sale). Shows items, tax, total and payment method.
- **Payment receipt** [should]: Receipt for a payment applied to invoices.
- **Receipt numbering** [must]: Separate number series from invoices.

### 2.14 AR aging

- **Aging report** [must]: Open invoices grouped by days past due into buckets, with totals per customer and grand totals per bucket.
- **Bucket definitions** [must]: Recommended: Current, 1-30, 31-60, 61-90, 90+ days. Stored in settings.
- **Aging basis** [should]: Aging by due date (standard). Aging by invoice date is a toggle option.
- **Drill-down** [must]: Click a customer total to see the invoices in that bucket.
- **Export** [should]: CSV and print.
- **Summary card on dashboard** [should]: Total owed, total overdue, and the single oldest bucket.
- **Reconcile to balances** [must]: Aging totals must equal the sum of customer balances. Use this as a test assertion.

### 2.15 Invoice templates and branding

- **Logo upload** [must]: Stored as a small data URL with a size cap.
- **Brand colour and font choice** [should]: Two or three preset palettes, one accent colour.
- **Layout options** [should]: Header position, show or hide ship-to, show or hide item codes, column order.
- **Footer text** [must]: Thank-you line, bank or payment instructions (free text, not bank account numbers in the demo).
- **Multiple templates** [nice]: Pick a template per invoice or per customer.
- **Preview** [must]: Live preview of the invoice as the client will see it, with sample data.
- **Print and PDF** [must]: Print stylesheet that produces clean output, plus a save-as-PDF path via the browser's print dialog.
- **Currency and number format** [must]: USD only, with the $ symbol and comma thousands separators.

### 2.16 Client portal behaviour

- **Shareable link per invoice** [must]: Each invoice and estimate gets a URL with a random token. No login is needed, but the token must be unguessable.
- **Customer-facing view** [must]: The client sees the invoice, line items, totals, payment history, balance due, and terms.
- **Pay button** [should]: Demo-only payment flow that records a test payment in the same localStorage (see 2.9). Clearly labelled as a demo.
- **Accept or decline estimate** [should]: Buttons on the estimate view (see 2.3).
- **Statement link per customer** [should]: One link shows all open items for that customer.
- **Viewed event** [should]: Opening the link records a viewed timestamp visible to the owner.
- **Read-only** [must]: The portal cannot edit amounts, customer data or status beyond accept, decline or pay.
- **Privacy note** [must]: Tokens are per document and shown in the owner's UI. The demo shows that anyone with the link can see the document.

### 2.17 Sales reporting (light)

- **Sales by customer** [should]: Total invoiced and paid per customer for a period.
- **Sales by item** [nice]: Quantity and revenue per product or service.
- **Sales tax liability** [should]: Tax collected per rate for a period (needed for a US sole proprietor's filing).
- **Income summary** [should]: Invoices issued versus cash received, by month.

## 3. Data fields per entity

Money is stored as integer cents in localStorage. Dates are ISO 8601 date strings (YYYY-MM-DD). Every record has `id`, `createdAt`, `updatedAt`, and an optional `archivedAt`.

### 3.1 Customer

- `id`, `displayName` (required), `companyName`, `contacts[]` (name, email, phone, isPrimary)
- `billingAddress`, `shippingAddress` (line1, line2, city, state, postalCode, country default "US")
- `defaultTermsId`, `defaultTaxRateId`, `defaultDiscountPct`
- `taxExempt` (bool), `taxExemptCertNo`, `taxExemptExpires`
- `notes` (internal), `portalToken`
- Derived: `openBalanceCents`, `overdueBalanceCents`, `creditBalanceCents`

### 3.2 Product or service (catalog item)

- `id`, `type` ("product" | "service"), `name`, `sku` (optional), `description`
- `unitPriceCents`, `unitLabel` (each, hour, project, month)
- `taxRateId` (or null), `taxable` (bool)
- `incomeCategory` (default "Sales"), `active` (bool)

### 3.3 Invoice

- `id`, `number` (string, from sequence), `status`, `customerId`
- `issueDate`, `dueDate`, `termsId`, `poNumber`
- `billTo` (snapshot of address), `shipTo` (snapshot)
- `lines[]` (see 3.4), `discount` (type, value), `shippingCents`, `taxRateIds[]` for invoice-level tax if used
- `subtotalCents`, `discountCents`, `taxCents`, `totalCents`, `amountPaidCents`, `balanceCents`, `creditsAppliedCents`
- `notesToClient`, `memoInternal`, `footerText`, `templateId`
- `isDeposit` (bool), `depositPct`, `parentRecurringId`, `recurringRunNo`
- `estimateId` (if converted), `sentAt`, `firstViewedAt`, `voidedAt`, `voidReason`
- `portalToken`, `lateFeeAppliedAt`, `remindersSent[]` (date, templateName, channel)

### 3.4 Invoice line item

- `id`, `position`, `itemId` (nullable), `name`, `description`
- `quantity` (decimal, up to 3 places), `unitLabel`, `unitPriceCents`
- `discountType` ("pct" | "amount"), `discountValue`
- `taxRateId` (nullable), `taxable` (bool)
- `amountCents` (computed), `taxCents` (computed)

### 3.5 Payment

- `id`, `customerId`, `date`, `amountCents`, `method` (cash, check, ach, card, debit, paypal, other)
- `reference` (check number, last four, transaction id label), `depositAccount` (label)
- `memo`, `status` ("applied" | "partially_applied" | "unapplied" | "voided")
- `allocations[]` (invoiceId, amountCents), `creditId` (if the excess became a credit)
- `voidedAt`, `voidReason`

### 3.6 Credit note

- `id`, `number`, `customerId`, `date`, `status` (open, partially_applied, fully_applied, refunded, void)
- `sourceInvoiceId` (optional), `lines[]` (same shape as invoice lines), `totalCents`
- `balanceCents`, `allocations[]` (invoiceId, amountCents, date), `refunds[]` (date, amountCents, method, reference)
- `reason`, `voidedAt`

### 3.7 Estimate

- `id`, `number`, `customerId`, `issueDate`, `expiresOn`, `status` (draft, sent, viewed, accepted, declined, expired, converted)
- `title`, `lines[]`, `discount`, `shippingCents`, `totals` (same as invoice)
- `acceptedAt`, `acceptedByName`, `declinedAt`, `declineReason`
- `convertedInvoiceId`, `revisions[]` (version number, snapshot, changedAt)
- `portalToken`, `sentAt`, `firstViewedAt`

### 3.8 Recurring template

- `id`, `customerId`, `sourceInvoiceSnapshot` (lines and terms)
- `frequency` (weekly, biweekly, monthly, quarterly, yearly), `interval` (number), `startDate`, `endDate` or `maxRuns`
- `nextRunDate`, `runCount`, `status` (active, paused, ended)
- `autoSend` (bool), `termsId`, `generatedInvoiceIds[]`

### 3.9 Tax rate

- `id`, `name` (display label), `percent` (decimal, 4 places), `active`, `appliesTo` (products, services, shipping)

### 3.10 Reminder and late fee settings (app-level)

- `reminderSteps[]` (offsetDays, enabled, templateId), `templates[]` (id, name, subject, body with placeholders)
- `lateFee` (enabled, mode "flat" | "pct", amountCents or pct, graceDays, capCents, autoApply bool)
- `agingBuckets[]` (label, minDays, maxDays)

### 3.11 Late fee record

Stored as a line on the invoice with `source: "late_fee"` and `appliedOn`. A separate record is not needed for v1.

## 4. Status workflows

### 4.1 Invoice

```
Draft --send--> Sent --client views--> Viewed
  |               |                       |
  |               +--payment (partial)--> Partially paid --balance 0--> Paid
  |               |                       |
  |               +---payment (full)----------------------------------> Paid
  |               |
  |               +--(due date passes, balance > 0)--> Overdue (overlay on Sent/Viewed/Partially paid)
  |
  +--void (no payments)--> Void
Sent/Viewed/Partially paid/Overdue --void (after unapplying payments and credits)--> Void
Paid --payment voided or credit refunded--> Partially paid or Sent (recomputed)
```

Rules:

- Status is recomputed from balance, payments and send or view events. Do not hand-edit status.
- Overdue is a flag computed on read, not a stored status.
- Void is terminal. It keeps the number, so numbering has no gaps.
- A paid invoice cannot be edited in money fields. Reversing a payment is the way back.

### 4.2 Payment

```
Recorded (applied) --partial allocation--> Partially applied (excess to credit)
Recorded --void--> Voided (invoice balances restored)
```

### 4.3 Credit note

```
Open --allocate part--> Partially applied --allocate rest--> Fully applied
Open or Partially applied --refund remainder--> Refunded (when balance is 0 after refund)
Open (no allocations, no refunds) --void--> Void
```

### 4.4 Estimate

```
Draft --send--> Sent --client views--> Viewed
Sent/Viewed --client accepts--> Accepted --convert--> Converted (linked invoice)
Sent/Viewed --client declines--> Declined
Sent/Viewed --valid-until passes--> Expired (derived)
Expired --renew (new valid-until)--> Sent
```

### 4.5 Recurring template

```
Active --pause--> Paused --resume--> Active
Active --end date or max runs reached--> Ended
```

### 4.6 Reminder and late fee lifecycle

- A reminder is scheduled from the due-date offsets. It is skipped if the invoice is paid, void, or already reminded for that step.
- A late fee is applied at most once per invoice, after the grace period, only if the balance is still open.

## 5. UX patterns worth copying

- **Quote to invoice in one click.** The converted invoice keeps the estimate link and the lines, and the estimate shows "Converted to INV-1042."
- **Totals box that updates live.** Subtotal, discount, tax, shipping and total change as lines are edited, with the tax lines named by rate.
- **Item picker with inline create.** Type in a line, pick from catalog, or create the item without leaving the invoice.
- **Due date that follows terms.** Change the issue date and the due date moves, until the user types a due date by hand.
- **Payment drawer on the invoice.** Record a payment from the invoice page with the amount prefilled to the balance, and a clear "remaining balance after this payment" line.
- **Overpayment prompt.** When the amount exceeds the balance, show the excess and ask: keep as credit, or apply to another open invoice.
- **Credit allocation on the invoice.** Show "Credit available: $X, apply" next to the balance, and list applied credits on the invoice.
- **Aging with drill-down.** Each bucket total is clickable and opens the invoices behind it.
- **Reminder preview.** Show the rendered email before saving a reminder template, with sample customer data.
- **Plain-language status pills.** "Viewed by client on 12 Mar" is better than a raw status name. Use colour sparingly: overdue in one colour, paid in another, void struck through.
- **Client portal that reads like the PDF.** Same layout, a single Pay or Accept action, and the balance due at the top.
- **Activity timeline on the customer and invoice.** Sent, viewed, reminded, paid, voided, all in one list.
- **Send step with a preview and a checklist.** Confirm recipient, due date, total and attachments before the simulated send.
- **Empty states with one action.** "No invoices yet. Create your first invoice" with a sample data button for the demo.
- **Duplicate and recurring from any invoice.** Both are one menu item away from the invoice.
- **Undo for destructive actions in the demo.** Voiding and deleting show a reason prompt and a clear "this cannot be undone" warning, with an audit entry afterward.

## 6. Edge cases

- **Rounding drift.** Line amounts, tax per line and invoice total can differ by a cent. Pick one rounding rule and test that the invoice total equals the sum of printed parts.
- **Tax on discounts and shipping.** Test a 10 percent invoice discount with one taxed and one exempt line, plus shipping with and without tax.
- **Tax-exempt customer changed mid-stream.** Existing open invoices keep their tax; only new invoices change. Show a note if it happens.
- **Overpayment then void.** Voiding an invoice that absorbed a credit must return the credit to the customer, not lose it.
- **Payment voided after a credit is applied.** The credit has to be unapplied first, or the payment void is blocked with a clear message.
- **Partial payment on a deposit invoice then final invoice.** The deposit credit must be applied once only, even if the final invoice is edited.
- **Refund larger than credit balance.** Block the refund and show the maximum allowed.
- **Late fee on an invoice already partly paid.** Fee is calculated on the open balance, not the original total, unless the settings say otherwise.
- **Late fee after due date changed.** Recalculate from the new due date only if the invoice has not already had a fee applied.
- **Recurring catch-up.** Opening the app after a long absence can create many invoices. Cap the catch-up (for example, at 12 runs), ask the owner, and show what was generated.
- **Recurring template edited.** Future runs use the new lines; already generated invoices stay as they were.
- **Customer changed name after invoices.** Invoices keep a snapshot of the bill-to name and address at issue, so printed copies do not change.
- **Currency.** USD only. Reject non-USD input with a clear message. Do not let a locale change swap separators in stored data.
- **Dates across time zones.** Store dates as calendar dates, not timestamps, for due dates and terms. Avoid "one day late" bugs from UTC conversion.
- **Due date falls on a weekend or holiday.** For a demo, keep the due date as entered. Note that some tools shift it; this is a setting, not a default.
- **Negative quantities and zero-price lines.** Allow zero-price lines (for example, a free item). Block negative quantities on invoices; use a credit note for returns.
- **Invoice number gaps.** Voided numbers stay in place. Deleting a draft frees its number only if it was never assigned.
- **Duplicate payment entry.** Warn when an identical amount, date and method already exists on the same invoice.
- **Estimate accepted after expiry.** Block, or let the owner renew. Do not silently accept.
- **Estimate edited after acceptance.** Lock the accepted version and require a new estimate or an explicit revision.
- **Very long line descriptions.** Wrap in print, and cap the field length so the PDF does not break.
- **Localstorage limits.** A full ledger can approach the browser quota. Keep logos small and warn when storage is close to full.
- **Multiple tabs open.** Changes in one tab can overwrite another. Use a storage event listener to refresh, or lock the write.
- **Private browsing or cleared storage.** The app must show an empty state and a clear message rather than crash.
- **Late reminders after payment.** A reminder queued before payment must not send after payment. Check status at send time, not at schedule time.
- **Reminder for a voided invoice.** Skip and log the skip.
- **Customer deleted with history.** Archive only. Hard delete is blocked when any invoice, payment or credit references the customer.

## 7. Sources consulted

Vendor help and marketing pages, read for patterns only. Wording is paraphrased, not copied.

- QuickBooks Online: late fees, reminders, recurring invoices, payment terms and AR aging pages (quickbooks.intuit.com)
- Xero: quotes, invoice and payment terms guides, and the public product feedback forum for credit note, deposit and overpayment behaviour (xero.com, productideas.xero.com)
- FreshBooks: late payment fees and reminders support article, client account statement and retainer pages (support.freshbooks.com, freshbooks.com)
- Zoho Books and Wave: partial payment help topics, customer statement steps, and the Zoho AR aging guide (zoho.com/books, help.zoho.com, waveapps.com)
- Deposit and payment terms guides from Stripe, Zoom and PayPal for deposit line-item and net-30 wording

Reliability notes: forum posts were used only to flag pain points (overpayment handling, partial-payment double counting, credit note visibility). Feature availability differs by plan and region.
