# 06 - Operations and Platform Research

Scope: time tracking, projects and job costing, simple inventory, owner pay and contractors, company settings, global search and keyboard UX, notifications and audit trail, import/export and backup, attachments, tags/classes/locations, dark mode, accessibility, onboarding, demo reset, and localStorage constraints (schema versioning, the ~5 MB quota).

Audience: the Ledgerly build team. Everything here is a demo of a US sole proprietor using USD only. No login, one profile, data in browser localStorage.

---

## 1. Overview

Ledgerly is a small-business accounting demo. This file covers the "operations and platform" layer: the features that sit around the core ledger and make the app feel complete. Most of them are not accounting per se, but a reviewer will notice their absence quickly. A sole proprietor expects to:

- Log hours against a client or project and turn them into an invoice in a couple of clicks.
- See whether a job made money.
- Track a small stock of goods, and know what they cost to sell.
- Pay themselves correctly (an owner's draw, not a paycheck) and pay contractors.
- Set up the business profile once, with a fiscal year, accounting basis, invoice numbering, and default terms.
- Find anything fast, with a search box or a keyboard shortcut.
- Back up their data and move it in and out as CSV or JSON.

Research findings in one paragraph: the mainstream products (QuickBooks Online, Xero, FreshBooks, Wave, Zoho Books) all handle billable time by turning entries into invoice line items, and they tie time to a project or customer. They keep job costing light. Inventory with FIFO or average cost is usually an add-on or a higher tier, so a demo can keep it simple and label the method clearly. For owner pay, the sole-proprietor rule is firm: no payroll, no W-2 for the owner, and draws are equity transfers. Keyboard-driven UX centers on a Cmd/Ctrl+K command palette and a searchable shortcut list. Those patterns are well established across modern finance tools.

---

## 2. Feature checklist

Priority key: **[must]** needed for a convincing demo; **[should]** expected by a reviewer who knows the category; **[nice]** adds polish or differentiates.

### 2.1 Time tracking

- Start/stop timer on a task, with a running clock visible in the header. [must]
- Manual time entry (date, start/end or duration, description). [must]
- Timesheet view: a week grid by day and project, with totals per day and per week. [must]
- Billable flag per entry, with a default rate from the service or client. [must]
- Convert unbilled billable entries into an invoice (grouped by client/project, one line per entry or summarized by task). [must]
- Mark entries as invoiced so they can't be billed twice; show invoice link on each entry. [must]
- Rate hierarchy: entry rate overrides project rate, which overrides client rate, which overrides the default service rate. [should]
- Non-billable time that still counts for internal reporting. [should]
- Approval state (draft / submitted / approved). Not needed for a sole prop, so mark as optional. [nice]
- Idle or "forgot to stop" warning when a timer runs past a threshold (e.g., 8 hours). [nice]
- Mini timer that stays visible across pages (sticky bar). [nice]
- Duplicate yesterday's entries. [nice]

### 2.2 Projects and job costing

- Project list with client, status (active / on hold / complete), budget, and dates. [must]
- Project detail page: revenue billed, time logged (hours and cost), expenses tagged to project, and margin. [must]
- Budget in hours or in dollars, with a progress bar and an over-budget warning. [must]
- Project profitability: revenue minus direct labor cost minus direct expenses (job costing). [should]
- Labor cost: hours multiplied by an internal cost rate per person or the owner's rate for a sole prop. [should]
- Link expenses (receipts, bills) to a project so they roll into job cost. [should]
- Milestones or task list with simple done/not-done. [nice]
- Fixed-fee vs. time-and-materials project type. [nice]

### 2.3 Inventory (simple)

- Item list: SKU, name, description, unit of measure, sales price, purchase cost, tracked-or-not toggle. [must]
- Quantity on hand, with a stock movement log (purchase, sale, adjustment, count). [must]
- Cost basis method selector for the company: FIFO or weighted average (moving average). State it clearly; do not mix methods. [must]
- COGS posted when an invoice with inventory items is paid or sold (see the accounting basis setting). [must]
- Reorder point and reorder quantity per item, with a "low stock" list on the dashboard. [should]
- Stock adjustment with reason codes (damage, shrink, count correction). [should]
- Physical count screen: enter counted quantity, post the variance as an adjustment. [nice]
- Lot or serial tracking. Out of scope for the demo. [nice, low priority]
- Negative stock policy: block sale or allow with a warning. Pick one and document it. [should]

### 2.4 Owner pay and contractors

- Owner's draw entry: amount, date, business account, note. Posts to owner's equity, not to expense. [must]
- Owner's contribution entry, a reverse of a draw. [should]
- Explicit "no payroll" message for sole proprietors, with a short explanation that the owner's profit is taxed on Schedule C and SE whether or not drawn. [must]
- Contractor (1099) payee list: name, TIN flag (masked), business or individual, address, and payments made in the year. [must]
- Contractor payment entry, tagged to the 1099 payee and counted toward the year's total. [must]
- 1099-NEC threshold warning when a payee's yearly total passes the threshold (see section 6, edge cases). [should]
- Report: 1099 summary for the year, with a clear "for demo only, not tax advice" banner. [should]
- Payroll is out of scope for a sole proprietor. An optional toggle to say "LLC with employees" would be needed for real payroll, so leave it out of the demo. [nice to note]

### 2.5 Company settings

- Business profile: legal name, DBA, address, phone, email, website, logo. [must]
- EIN field, masked on display (e.g., last four digits only). Note it is an identifier, so no real EIN goes in the demo data. [must]
- Entity type (sole proprietor, single-member LLC, etc.) that drives the owner-pay UI. [must]
- Fiscal year start month (default January). [must]
- Accounting basis: cash or accrual. Changes when income and expenses are recognized in reports. [must]
- Invoice numbering: prefix, next number, padding (e.g., INV-0001), and a rule that numbers never repeat. [must]
- Default payment terms (Net 15, Net 30, Due on receipt, custom), applied to new invoices. [must]
- Default tax rate(s) and per-item tax flags. Keep sales tax simple (one or a few rates), and mention that real sales tax is set by jurisdiction. [should]
- Default currency: USD, locked. [must]
- Date format and number format preferences. [should]
- Time zone field. Keep it set to a generic value in the demo. [nice]
- Sales tax rate table with effective dates. [nice]

### 2.6 Global search and command palette

- Global search box in the header, grouped results: customers, invoices, bills, transactions, items, projects. [must]
- Cmd/Ctrl+K opens a command palette that searches both records and actions ("New invoice", "Go to reports"). [must]
- Search by number, name, amount, and date fragments ("1,200", "INV-00"). [should]
- Recent items list when the palette opens with no query. [should]
- Keyboard navigation inside results (up/down, Enter, Esc). [must]
- Search across the full local dataset, but keep it fast. Use an in-memory index built on load (see section 5). [should]
- Scoped search: a filter chip to limit results to one entity type. [nice]

### 2.7 Keyboard shortcuts

- Shortcut help sheet opened with "?" (Shift+/). [must]
- Global navigation shortcuts such as "g then i" (go to invoices) or "g then c" (go to customers). Ignore them while typing in a field. [should]
- New-record shortcuts such as "n" then type ("n i" for new invoice). [should]
- Save shortcut (Cmd/Ctrl+S) in forms, with a visible "saved" cue. [must]
- Escape closes dialogs and clears the search box. [must]
- User-rebindable shortcuts. [nice]
- A shortcut catalog page with searchable names. [should]

### 2.8 Notifications, reminders, and activity

- Toast notifications for success and error, auto-dismiss, with a keyboard-reachable close button. [must]
- In-app notification center listing reminders: invoice due in 3 days, overdue invoice, low stock, unbilled time older than 14 days, budget near limit. [should]
- Overdue invoice reminders with a "send reminder" stub (the demo does not send email). [should]
- Activity feed on each record and a global audit log: who did what, when, with a before/after diff. The "who" is always the demo owner, so keep it simple. [should]
- Audit log is append-only in the UI, and clearing it is an explicit action. [should]
- Undo for the last destructive action within a short window (e.g., 8 seconds). [should]
- Snooze or dismiss reminders. [nice]

### 2.9 Data import and export

- Export all data as a single JSON backup file (versioned, see section 5). [must]
- Restore from JSON backup with a preview of counts per entity before commit, and a confirmation step. [must]
- CSV export for each list view (invoices, customers, transactions, items, time entries). [must]
- CSV import for customers and items, with a column mapping step and a dry run that lists row errors. [should]
- Import of bank transactions as CSV (date, description, amount), a common pattern. [should]
- Export of reports to CSV and print-friendly PDF-style view (print CSS, not a real PDF generator). [should]
- Validation messages that name the row and column. [must]
- Import never overwrites existing IDs silently. Offer merge or replace. [should]

### 2.10 Attachments

- Attach receipts and documents to expenses, bills, projects, and customers. [should]
- Storage: store file metadata in localStorage and file contents as data URLs only for small files (under about 200 KB). Recommend IndexedDB for anything bigger (see section 5). [must, decision needed]
- Image preview for receipts (thumbnail). [should]
- Attachment size and count limits shown in the UI. [must]
- Remove attachment and show what is freed. [should]

### 2.11 Tags, classes, and locations

- Tags: free-form labels on any record, with autocomplete from existing tags. [should]
- Classes: a single-select category for reporting, for example "Consulting" vs "Product". [should]
- Locations: single-select, for a physical site or a home office split. [nice]
- Filter list views by tag, class, or location. [should]
- Reports can group or filter by class and location. [nice]

### 2.12 Appearance and theming

- Light and dark mode with a three-way toggle: light, dark, system. [should]
- Respect the OS setting by default, and store the user choice. [should]
- Color tokens as CSS variables so both themes share one set of components. [must]
- Contrast of text and charts meets WCAG AA in both themes (see section 2.13). [must]
- Chart palette tuned for dark backgrounds. [should]

### 2.13 Accessibility

- Semantic HTML: buttons are buttons, tables are tables, forms use labels. [must]
- Full keyboard path through every flow, with visible focus rings. [must]
- Skip-to-content link and landmark regions (header, nav, main). [must]
- ARIA live region for toasts and form errors. [must]
- Dialogs: focus trap, focus returns to the trigger on close, Escape closes. [must]
- Tables: sortable headers announce sort state (aria-sort). [should]
- Color is never the only signal (status pills include text). [must]
- Respect reduced motion. [should]
- Minimum touch target of about 44 px on touch layouts. [should]
- Run an automated audit (axe-core or similar) as a check before release. [should]

### 2.14 Onboarding and empty states

- First-run wizard: business profile, fiscal year, accounting basis, invoice prefix, default terms. Skippable, with a "finish later" banner. [must]
- Sample data load prompt: "Load demo data" to fill every entity with a realistic set. [must]
- Empty state on each list: one sentence on what the list is for, and one primary action. [must]
- Checklist on the dashboard for setup tasks (add first customer, first item, first invoice). [should]
- Contextual tips that can be dismissed and restored. [nice]

### 2.15 Demo utilities

- "Reset demo data" action in settings, with a confirmation dialog and a count of what will be cleared. [must]
- Reset restores the seed dataset exactly, from a versioned seed file. [must]
- "Clear all data" that returns to the empty onboarding state, separate from reset. [should]
- Version badge in settings showing schema version and seed version. [nice]

---

## 3. Data fields per entity

Only the fields that matter for these operations are listed. Other entities (invoice, bill, transaction, account, customer) are covered in other research files.

### 3.1 Company (single record)
- id (fixed "company"), legalName, dbaName, entityType (sole_prop | single_member_llc | ...)
- ein (stored masked or as a demo value), address (street, city, state, zip), phone, email, website, logoRef
- fiscalYearStartMonth (1-12), accountingBasis (cash | accrual)
- currency ("USD", fixed)
- invoicePrefix, invoiceNextNumber, invoiceNumberPadding
- defaultTermsDays, defaultTermsLabel
- defaultTaxRateId, dateFormat, numberFormat, timeZone (generic)
- schemaVersion, createdAt, updatedAt

### 3.2 Time entry
- id, date (YYYY-MM-DD), startedAt, endedAt (nullable while timer runs), durationMinutes (integer)
- description, taskId (nullable), projectId (nullable), customerId (nullable)
- billable (bool), rateCents (nullable; null means inherit), serviceItemId (nullable)
- status (unbilled | invoiced | non_billable), invoiceId (nullable), invoiceLineId (nullable)
- userId (single owner, kept for shape), tags[], createdAt, updatedAt

Store duration in integer minutes, not floats, to avoid rounding drift.

### 3.3 Project
- id, name, customerId, code (short), status (active | on_hold | complete | archived)
- startDate, dueDate, type (time_and_materials | fixed_fee | non_billable)
- budgetType (hours | amount | none), budgetHours, budgetAmountCents
- defaultRateCents, laborCostRateCents (for job costing), notes
- class, location, tags[]

### 3.4 Task (optional, within project)
- id, projectId, name, done (bool), billableDefault (bool), createdAt

### 3.5 Inventory item
- id, sku, name, description, uom (each | box | hour | ...), type (inventory | non_inventory | service)
- salePriceCents, purchaseCostCents (last purchase, informational), taxable (bool)
- trackQuantity (bool), reorderPoint, reorderQuantity
- costMethodOverride (usually none, company default applies)
- incomeAccountId, cogsAccountId, assetAccountId, active (bool)

### 3.6 Stock lot (for FIFO)
- id, itemId, receivedDate, quantityReceived, quantityRemaining, unitCostCents, sourceRef (bill or adjustment id)

Used only when the company method is FIFO. Average cost can be derived from item totals (quantity and total value) and does not need lots.

### 3.7 Stock movement
- id, itemId, date, type (purchase | sale | adjustment | count | return), quantityDelta (signed integer), unitCostCents, totalCostCents, costMethodUsed, sourceRef (invoice or bill id), reason (for adjustments), createdAt

### 3.8 Owner transaction (draw or contribution)
- id, date, type (draw | contribution), amountCents, bankAccountId, equityAccountId, memo, createdAt

### 3.9 Contractor payee (1099)
- id, displayName, businessName, isIndividual (bool), tinType (ssn | ein | none), tinMasked (last 4 only in demo), address, email, phone
- is1099Eligible (bool), defaultAccountId (expense account), active (bool), tags[]

### 3.10 Contractor payment
- id, payeeId, date, amountCents, bankAccountId, expenseAccountId, memo, projectId (nullable), taxYear, reportable (bool)

### 3.11 Notification
- id, type (overdue_invoice | due_soon | low_stock | unbilled_time | budget_warning | reminder), entityRef, message, severity (info | warn | error), createdAt, readAt (nullable), dismissedAt (nullable)

Notifications can be derived on each load rather than stored, except for user dismissals. Store only the dismissals to keep storage small.

### 3.12 Audit event
- id, at (ISO timestamp), actor (fixed owner label), action (create | update | delete | import | restore | reset), entityType, entityId, summary, changes (small before/after object, truncated), source (ui | import | system)

Cap the log (for example, the last 2,000 events) to protect the storage quota.

### 3.13 Tag, class, location
- Tag: id, name (unique, lowercase slug), color (optional)
- Class: id, name, parentId (optional), active
- Location: id, name, address (optional), active

Tags are stored as a string array on each record, not joined through a separate table, for demo simplicity.

### 3.14 Attachment
- id, fileName, mimeType, sizeBytes, sha256 (for dedupe), createdAt, linkedEntityType, linkedEntityId
- storageRef (IndexedDB key) or inlineDataUrl (only for small files)

### 3.15 Settings (key-value)
- key, value (JSON), updatedAt. Holds UI preferences: theme, density, default list page size, shortcuts overrides, onboarding state, last backup date.

---

## 4. UX patterns worth copying

1. **Timer in the header.** A single running timer is visible on every page with the project name and elapsed time. Stop it from anywhere. Only one timer runs at a time, and starting a new one stops the old one with a notice.

2. **Convert time to invoice from a checklist.** Show unbilled billable entries grouped by customer and project, with check boxes, totals, and a "Create invoice" button that opens a prefilled invoice draft. The draft can be edited before save. Keep the link both ways so each time entry shows its invoice.

3. **Week grid for timesheets.** Days as columns, projects or tasks as rows, cells editable inline. Totals on the right and bottom. Arrow keys move between cells. Copy last week.

4. **Project health card.** Four numbers at the top: budget used (hours and dollars), billed to date, cost to date, and margin. Use a single progress bar with a clear over-budget color and text label.

5. **Inventory movements as a ledger.** Show each item's history as a list of movements with running quantity and value. This is easier to trust than a single number, and it makes FIFO layers visible.

6. **Owner's draw as a separate action.** Put "Owner's draw" in the same menu as "Expense" and "Transfer" so it does not look like a payroll run. Show a one-line explainer the first time.

7. **Contractor threshold banner.** When a payee passes the reporting threshold in the year, show a dismissible banner on that payee and a row flag in the list. Link to the 1099 summary.

8. **Command palette as the front door.** Cmd/Ctrl+K opens one box that finds records and runs actions. Show shortcut hints next to actions. Recent items appear before typing. Esc closes it and returns focus.

9. **Shortcut help sheet.** Press "?" for a searchable list grouped by area (navigation, create, lists, forms). Show the shortcut next to each button in the UI too.

10. **Setup checklist on the dashboard.** A progress card, "3 of 6 steps done", that fades out once complete. Each step links to the screen that fixes it.

11. **Empty states that say what to do next.** One sentence, one primary button, and optionally a link to load demo data. Avoid blank tables with only a header.

12. **Bulk actions bar.** When rows are selected in a list, show a sticky bar at the bottom with counts and actions (tag, export selected, mark paid). Clear the selection with Esc.

13. **Save as you go, but make it explicit.** Forms show "Saved" with a time, or "Unsaved changes" when dirty. A leave-page prompt appears only when there are unsaved changes.

14. **Undo for destructive actions.** Delete removes the item immediately, shows a toast with "Undo" for about 8 seconds, and then commits. Hard delete is a separate action in a trash view, if the trash exists.

15. **Settings as a single page with a left index.** Business profile, invoicing, taxes, accounting basis, data (backup, restore, reset), appearance, shortcuts, and about. Each section saves independently with a clear confirmation.

16. **Import wizard with dry run.** Step 1 upload, step 2 map columns (auto-matched, editable), step 3 preview with error rows highlighted, step 4 import. Nothing is written until the final step.

17. **Print view for reports.** A print stylesheet hides the nav and shows a clean header with business name, date range, and basis. Useful even without PDF generation.

18. **Dark mode without surprises.** Theme toggle in the header or settings. Charts and status colors are re-tuned, not just inverted.

19. **Table density control.** Comfortable and compact row heights, remembered per user. Helps reviewers who scan many rows.

20. **Inline help that does not block.** A small "?" icon next to fields with a non-obvious meaning (accounting basis, cost method, 1099 threshold) that opens a short popover. Do not use modal walls.

---

## 5. Platform: localStorage, schema versioning, and limits

### 5.1 Storage budget

- Browsers commonly cap localStorage at about 5 MB per origin, counted in UTF-16 characters, so roughly 2.5 million ASCII characters in the best case. The exact number varies by browser. Treat 5 MB as the working ceiling and keep a margin (target under 3 MB of JSON for the demo seed plus growth).
- The MDN Web Storage documentation is the place to confirm the quota and the `QuotaExceededError` behavior. The search run for this file did not return a source confirming the 5 MB figure, so verify before publishing any claim about it.
- Writes can throw. Every `setItem` must be wrapped in try/catch, and the app must show a clear message instead of failing silently. Offer a backup export when quota is hit.
- localStorage stores strings only. Serialize with JSON and watch for `Date` objects, which become strings on read. Store dates as ISO strings from the start.
- Do not store binary data in localStorage. Use IndexedDB for attachments and large lists. IndexedDB has a much larger quota and handles blobs.

### 5.2 Storage layout

- Keep one localStorage key per entity collection (e.g., `ledgerly:v1:invoices`) rather than one giant blob. Smaller writes are faster and a failure in one collection does not wipe the others.
- Put the schema version in a dedicated key, `ledgerly:meta`, holding `{ schemaVersion, seedVersion, lastBackupAt }`.
- Use a short, consistent prefix to avoid collisions with other apps on the same origin (for a demo this matters less, but it is good practice).
- Keep derived data (search index, totals, dashboard numbers) in memory and rebuild on load. Do not persist derived data.
- Store IDs as strings with a prefix and a counter (e.g., `inv_0001`), so they stay readable in exports.

### 5.3 Schema versioning and migrations

- Keep a single integer `schemaVersion`. Bump it when the shape of any collection changes in a way old code cannot read. Do not use a commit hash or build number, because that would trigger migrations on every release.
- Write migrations as an ordered list of pure functions: `migrations[1]` takes v1 data and returns v2 data. On load, run each step from the stored version up to the current version.
- Before running migrations, write a backup copy of the old data to a separate key, `ledgerly:backup:pre-v{n}`. If a migration throws, restore the backup and show an error rather than leaving a half-migrated store.
- Make migrations idempotent. Running the same step twice on already migrated data should be a no-op. Test that explicitly.
- Refuse to load data with a higher version than the code knows. Show a read-only notice instead of overwriting newer data with an older schema. This is the common trap when a user opens two tabs or rolls back a deploy.
- Validate on read. Each collection gets a small validator (even a hand-written check of required keys is enough). Invalid records are quarantined into a `ledgerly:quarantine` key with the reason, rather than crashing the page.
- Keep the seed dataset versioned too (`seedVersion`). Reset compares it to the seed in the build and re-seeds cleanly.
- Test migrations with fixture files: one fixture per past version, loaded into a clean profile, then checked against the current shape.

### 5.4 Backup and restore format

- JSON backup envelope: `{ app: "ledgerly", format: 1, schemaVersion, exportedAt, counts: { ... }, data: { collection: [...] } }`.
- Restore must run the same migration path as load, so an old backup file still works.
- Verify counts and referential integrity on restore (every time entry points to a real project, every invoice line to a real item). Report orphans instead of failing the whole restore.
- Offer an automatic backup download reminder when the last backup is more than N days old.

### 5.5 Multi-tab and consistency

- Two tabs can write the same key. Listen to the `storage` event to refresh in-memory state, and show a banner if another tab changed data while a form is open.
- Serialize writes through one module (a store object) so a single code path controls every `setItem` call.
- Keep writes batched: one save after a burst of changes, not one per keystroke.

### 5.6 Performance

- Parse localStorage once on load. Build indexes (by customer, by project, by search text) once and update incrementally.
- Debounce search and autosave.
- Paginate or virtualize long lists once they pass a few hundred rows.

### 5.7 Privacy and safety in a demo

- Do not put real personal data, real EIN values, or real account numbers in seed data. Use obviously fake values.
- The demo has no login, so do not store anything that looks like a credential. Strip tokens and secrets from any imported file before saving.
- Make it clear in the UI that data lives in this browser only, and that clearing site data deletes it.

---

## 6. Edge cases

### Time tracking
- Timer left running across midnight or across days: split the entry at midnight, or ask the user.
- Timer running in a second tab when the first tab stops it: reconcile on the `storage` event and show the current state.
- Entry edited after it was invoiced: block the change to billable fields, or create a credit line, and show the invoice link.
- Rounding: round to a set increment (e.g., 6 minutes = 0.1 hour) only at billing time, never on the stored duration.
- Negative or zero duration, or end before start: reject with an inline error.
- Overlapping entries on the same day: warn, do not block.
- Billable entry with no rate: block conversion to invoice and point to the missing rate.
- Deleting a project that has invoiced time: archive instead of delete.

### Projects and job costing
- Budget exceeded: show the warning but still allow more time.
- Expense tagged to a project and later reclassified: recalculate job cost and keep the audit entry.
- Fixed-fee project with time logged: time still counts for cost, but revenue is the fixed amount.
- Project closed with unbilled time: warn before closing.
- Currency: USD only, so no conversion logic is needed. Say so in the UI rather than hiding the field.

### Inventory
- Sale before purchase (negative stock): block, or allow with a warning and a flag on the item. Pick one and document it.
- FIFO with a purchase that arrives after a sale: the sale consumes lots that existed at sale time, so back-dated purchases need a recalculation or a warning.
- Changing the company cost method after data exists: block the change, or require a reset or a documented conversion. Mixing methods breaks COGS history.
- Average cost recalculation after a return or adjustment.
- Rounding of unit cost: store cost in integer cents per unit as well as total cost, and make the rounding rule explicit (for example, round the total, then derive the unit).
- Reorder alert on an item with no sales: show "no recent movement" instead of a misleading zero.
- Inventory item marked inactive but still on open invoices: keep it visible on those invoices.
- Zero-cost items (free samples): allowed, but flag the COGS as zero on purpose.

### Owner pay and contractors
- Owner draw recorded as an expense: wrong. Make the draw type clearly equity, and show the net profit impact in a note.
- Owner tries to add payroll or a W-2 in a sole prop: show the explainer, do not create the record.
- Contractor paid by credit card: the card processor may issue a 1099-K instead of the payer issuing a 1099-NEC. Note this as a reporting edge case in the help text.
- Contractor paid in a non-reportable way (for example, a corporation): flag the payee as not reportable.
- Missing or wrong TIN: show a masked placeholder and a "missing" badge. Do not store full TINs.
- Payment across the year boundary: assign the tax year by payment date.
- Refund or correction to a contractor payment: record a correction, not an edit to the original, so the 1099 total is explainable.
- Threshold rules: see the note below on the 1099-NEC threshold.

### Company settings
- Changing the fiscal year start after data exists: reports shift, so warn and show a preview.
- Changing accounting basis after invoices exist: reports recompute, but the data does not change. Make that explicit.
- Invoice number gap or duplicate after import or restore: validate and offer a renumber option rather than silently repeating numbers.
- Deleting an invoice that used the last number: do not reuse the number. Mark it void instead.
- Default tax rate changed: only applies to new documents, never retroactively.

### Search and palette
- Search with special characters or a leading "#" or "$": escape input and handle gracefully.
- Results from many entity types with the same name ("Acme" as customer, project, and item): show the type badge and sort by recency.
- Search index stale after an edit in another tab: rebuild on `storage` event.
- Palette opened while a text field is focused: Cmd/Ctrl+K should still work; single-letter shortcuts should not.

### Notifications
- Reminder for an invoice that was paid after the reminder was generated: recompute on each load, do not cache.
- Too many notifications: group by type and cap the list.
- Dismissed reminders coming back after a reset: clear dismissals on reset.

### Import and export
- CSV with a byte-order mark, Windows line endings, or quoted commas: handle all three.
- Dates in an ambiguous format (01/02/2026): use the company date format as the tie-breaker, and show the parsed result in the preview.
- Amounts with currency symbols or thousands separators: strip and parse, but reject ambiguous decimal commas.
- Import of a row that duplicates an existing record: match on a key (invoice number, email, SKU) and show merge or skip.
- Export of very large lists: stream or chunk to avoid freezing the tab.
- Restore from a backup made by a newer app version: refuse with a clear message.
- Restore that would exceed the storage quota: check the size before writing and abort with a message.

### Attachments
- Large file upload: enforce a size cap before reading into memory.
- Same file attached twice: dedupe by hash, but still allow two links.
- Attachment linked to a deleted record: keep it as orphaned, offer cleanup in settings.
- Unsupported file type: reject with a list of allowed types.
- Images with EXIF rotation: normalize the thumbnail.

### Tags, classes, and locations
- Duplicate tag with different case ("Design" vs "design"): normalize to lowercase slug for matching, but show the original casing.
- Renaming a tag: update every record, in one batch, and record it in the audit log.
- Deleting a class that is in use: reassign or block with a count.
- Nested classes: keep it flat for the demo unless a report needs a hierarchy.

### Accessibility and themes
- Focus lost after a dialog closes or a row is deleted: move focus to the next logical element.
- Keyboard trap in a palette or dropdown: test with Tab and Shift+Tab.
- Dark mode contrast on status pills and chart series: test each color pair.
- Screen reader announces a toast only once: use a polite live region for success and an assertive one for errors.

### Demo reset and onboarding
- Reset during a timer running: stop the timer first and confirm.
- Reset while another tab is open: the other tab should detect it and refresh.
- Onboarding skipped and then the user navigates to an empty list: the empty state must still show the next step.
- Storage cleared by the browser while the app is open: detect on the next write and show a recovery message.

### Storage limits
- Quota reached mid-save: roll back the batch, keep the last good state, and show an error with a backup button.
- Private browsing with a smaller quota: test in a private window.
- Large seed dataset pushing the demo near the limit: keep the seed under about 1 MB so there is room for user data.

---

## 7. Open decisions for the team

1. Attachment storage: IndexedDB only, or data URLs under a small cap. Recommendation: IndexedDB for files, with a metadata record in localStorage.
2. Inventory cost method: offer FIFO and weighted average as a company setting (recommended), or pick one and state it. Either way, lock the method once data exists.
3. Negative stock: block or warn. Recommendation: warn with a flag, since a demo that blocks every edge case feels rigid.
4. Time tracking granularity: store minutes, bill in 6-minute or 15-minute increments as a setting.
5. Trash versus hard delete: recommend a trash view with 30-day retention in the demo, to show the pattern without a real recovery window.
6. Reset scope: "Reset demo data" should only restore the seed. "Clear all data" should go back to onboarding. Keep them separate in the UI.

---

## 8. Notes on the sources and facts used

- The sole-proprietor rule (no payroll, no W-2 for the owner, draws are not deductible, profit is taxed on Schedule C and SE regardless of draws) is consistent across the sources reviewed. Confirm against the IRS Schedule C instructions before writing help text.
- The 1099-NEC reporting threshold was reported as $600 with a change to $2,000 for later years. The search results did not include an IRS page confirming the change. Verify on IRS.gov before setting the banner threshold, and make the threshold a constant in one place so it is easy to change.
- Inventory valuation: FIFO is the common default in small-business guides, and weighted average is the usual alternative. US GAAP allows LIFO but IFRS does not. For a US demo, FIFO and average cost are the two to offer.
- Some software vendors note that core accounting products do not value inventory with FIFO or average cost without an add-on. Ledgerly can present this as a built-in capability, since it is a demo, but the copy should not claim parity with a specific product.
- Keyboard and command palette patterns (Cmd/Ctrl+K entry point, searchable shortcut list, record search inside the palette, user rebinding) appear across several finance tools. Xero, QuickBooks, and Wave were not covered by the search run, so do not attribute specific behavior to them without checking their help centers.
- QuickBooks Online handles billable time to invoice conversion through entries marked billable and linked to a service item, with a setting that allows time to be billable. Those mechanics are a good model for the convert-to-invoice flow, though the exact menu names change over time.
- For localStorage, the versioning and migration approach (version key, ordered migrations, backup before migrate, refuse newer versions, idempotent steps) is consistent across the sources reviewed. The 5 MB figure still needs confirmation from MDN.

## 9. Sources consulted

- QuickBooks Online billable time and invoicing help pages (Intuit), via search results on billable time by job and converting time entries to invoices.
- Xero, Sage, QuickBooks, and Square small-business guides on inventory valuation (FIFO, weighted average), COGS, and reorder points.
- IRS Instructions for Schedule C (Form 1040), plus accounting-firm and software-vendor guides on owner draws and the 1099-NEC threshold.
- Vendor and community write-ups on localStorage versioning and migrations, and the Fuchsia storage versioning doc (applied by analogy only).
- DualEntry, Kick, Digits, Hyperline, and Expense product documentation on keyboard shortcuts and command palettes.

Verify before publishing: the 1099-NEC threshold, the localStorage quota figure, and any specific competitor UI behavior.
