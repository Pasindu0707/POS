# POS-Core — Feature Roadmap

A build plan for the gaps found while reviewing the whole system (see `SYSTEM_REVIEW.md` for the as-built map). Features are grouped, ordered by dependency, and each carries the **schema changes**, **backend module(s)**, **frontend page(s)**, and a rough **effort** estimate.

Effort key: **S** = 1–2 days · **M** = 3–5 days · **L** = 1–2 weeks · **XL** = 2 weeks+.

Build order is top-to-bottom. **Phase 0 (Plan Tiers) is the foundation** — every later feature is gated by it, so it ships first.

---

## Phase 0 — Plan-tiers foundation *(do this first)*

**Why first:** `SubscriptionPlan` currently only carries `maxUsers`, `maxProducts`, `monthlyPrice` — there are no feature flags, so every tenant gets everything. Tiering must exist before any new feature can be sold per tier. The review also flags that plan limits "don't cover locations or gift cards" — this closes that.

### Tiers
- **Essentials** (small business): 1 location, ≤3 users, ≤500 products.
- **Growth** (medium): ≤10 locations, ≤25 users, ≤10k products.
- **Enterprise** (large): unlimited.

### Feature matrix
| Capability | Essentials | Growth | Enterprise |
|---|:--:|:--:|:--:|
| Core POS / offline / numbered receipts | ✅ | ✅ | ✅ |
| Cash drawer / till control + Z-report | ✅ | ✅ | ✅ |
| Basic per-product tax | ✅ | ✅ | ✅ |
| Multi-branch + transfers | — | ✅ | ✅ |
| Full tax engine (jurisdictions, exempt, holidays) | — | ✅ | ✅ |
| Gift cards + loyalty | — | ✅ | ✅ |
| Promotions engine | — | ✅ | ✅ |
| Purchase orders + suppliers + stocktake | — | ✅ | ✅ |
| Variants / modifiers / bundles | — | ✅ | ✅ |
| Customer-facing display + digital receipts | — | ✅ | ✅ |
| Custom roles & permissions | — | — | ✅ |
| API / webhooks / accounting export | — | — | ✅ |
| Multi-currency / SSO / compliance packs | — | — | ✅ |

### Schema
- `SubscriptionPlan`: add `maxLocations Int`, `features Json` (a `{ [featureKey]: boolean }` map, or a string[] of enabled keys).
- Seed three plans (Essentials / Growth / Enterprise) replacing the single "Starter" in `prisma/seed.ts`.

### Backend
- `tenants` module: expose plan features in the login/auth response (alongside currency/logo branding) so the client can gate UI.
- New `FeatureGuard` + `@RequiresFeature('tax-engine')` decorator (mirrors the existing `RolesGuard`/`@Roles`) to gate routes. Enforce `maxLocations` in `locations` create.

### Frontend
- `auth` store: persist `plan.features` + limits.
- A `useFeature(key)` hook + `<FeatureGate>` wrapper to hide/disable nav items and pages. Upsell prompt when a gated feature is tapped.
- Admin panel: plan editor showing the feature matrix (toggles per plan).

**Effort: M.** No other feature should start until this lands.

---

## Phase 1 — Financial & compliance core *(Essentials tier)*

These ship to **all** tiers — a POS can't legally operate without them.

### 1a. Cash management / till control — **M**
**Schema:** new `CashDrawerSession` (id, tenantId, locationId, employeeId, openingFloat, closingCountedCash?, expectedCash?, status OPEN|CLOSED, openedAt, closedAt) and `CashMovement` (sessionId, type PAY_IN|PAY_OUT|DROP|SALE|REFUND|CHANGE, amount, reason, employeeId, createdAt). Link `Payment`/`Transaction` cash to the open session.
**Backend:** new `cash-drawer` module — open session (record float), record pay-in/pay-out/drop, blind close (count → compute over/short), enforce one open session per drawer/location. Hook the checkout engine so cash tenders post a `CashMovement`.
**Frontend:** new `/till` page — open/close drawer, running expected cash, pay-in/out modal, blind-count close screen with over/short result. Block cash sales when no session is open (configurable).
**Tie-in:** feeds the Z-report (1c).

### 1b. Receipt / fiscal sequencing — **S**
**Schema:** `Transaction`: add `receiptNumber Int` (per-tenant, optionally per-location gapless sequence). A `ReceiptCounter` table or Postgres sequence per tenant/location.
**Backend:** allocate the next number **inside** the checkout engine's transaction (so it's gapless and ACID with the sale). Handle offline-sync: reserve a number range or assign on ingest.
**Frontend:** show receipt number on receipt + transactions journal; make it searchable.

### 1c. X / Z end-of-day report — **M**
**Schema:** optional `ZReport` snapshot table (immutable end-of-day totals) or compute on demand.
**Backend:** `reporting` module — aggregate sales, tax collected, payments by method, cash over/short (from 1a), voids/refunds, for a session or business day.
**Frontend:** `/reports` — X-report (mid-day, non-resetting) and Z-report (end-of-day, ties to drawer close), printable.

### 1d. Cash rounding rules — **S**
**Schema:** tenant setting `cashRoundingIncrement Decimal` (e.g. 0.05, 0.00 = off).
**Backend:** apply in the engine to cash tenders only; keep frontend/backend rounding identical (the review flags cross-boundary rounding as fragile — centralize in `lib/money.ts` + engine).
**Frontend:** show rounding line on the payment modal + receipt.

---

## Phase 2 — Tax engine *(Growth tier; biggest compliance gap)*

Today: a single `Product.taxRate`, snapshotted per line. No rules.

### 2a. Tax rules & groups — **L**
**Schema:** `TaxRate` (name, rate, jurisdiction, isCompound), `TaxGroup` (a named set of rates, e.g. "GST+PST"), `Product.taxGroupId` (replaces/augments `taxRate`), tenant setting `pricesIncludeTax Boolean`.
**Backend:** new `tax` module — resolve applicable rates per line (product group × location jurisdiction), support compound tax, inclusive vs exclusive math. The engine snapshots resolved rate(s) per line (extend `LineItem` tax snapshot to a JSON breakdown).
**Frontend:** `/settings/tax` — manage rates/groups; product editor selects a tax group; receipt shows a tax breakdown by rate.

### 2b. Tax-exempt customers — **S** (after 2a)
**Schema:** `Customer.taxExempt Boolean`, `taxExemptId String?` (resale/exemption certificate).
**Backend:** engine zeroes tax for exempt customer on the sale; logs the exemption id for audit.
**Frontend:** customer editor flag; checkout shows "tax-exempt" badge.

### 2c. Tax holidays — **S** (after 2a)
**Schema:** `TaxHoliday` (dateRange, scope: all / category / rate).
**Backend:** engine checks active holidays at sale time and suspends matching tax.
**Frontend:** `/settings/tax` holidays tab.

---

## Phase 3 — Customer-facing display *(Growth tier)* — **M**

**Schema:** none (read-only mirror of the active cart).
**Backend:** none, or a lightweight WebSocket/SSE channel if the display is a separate device; for a second monitor on the same machine, share state in the browser.
**Frontend:** new route `/display` (full-screen, no chrome) — live line items, running total, tax, savings, loyalty prompt, idle/branding screen, "thank you" + QR for digital receipt. Driven from the same `cart` store (BroadcastChannel for a second window, or WS for a second device).

---

## Phase 4 — Inventory depth *(Growth tier)*

### 4a. Suppliers & purchase orders — **L**
**Schema:** `Supplier`, `PurchaseOrder` (supplier, location, status DRAFT|SENT|PARTIAL|RECEIVED), `PurchaseOrderItem` (product, qtyOrdered, qtyReceived, unitCost). Receiving posts `InventoryLog` (RESTOCK) + `BranchStock`.
**Backend:** new `purchasing` module; receiving reuses the locked-stock pattern from `locations.addStock`.
**Frontend:** `/purchasing` — create PO, send, receive (full/partial), updates cost price.

### 4b. Stocktake / counts — **M**
**Schema:** `StockCount` (location, status), `StockCountItem` (product, counted, expected, variance).
**Backend:** `inventory` module — start count, submit counts, post variance as `ADJUSTMENT` logs (locked stock).
**Frontend:** `/stock` — guided count, variance review, commit.

### 4c. Variants & modifiers — **L**
**Schema:** `ProductVariant` (parent product, attributes JSON, own SKU/price/stock) **or** an option/modifier model (`ModifierGroup`, `Modifier`, price delta) for hospitality. Line items reference the chosen variant/modifiers (snapshot).
**Backend:** engine handles variant stock + modifier price deltas in the snapshot.
**Frontend:** product editor (variant matrix / modifier groups); register shows a modifier picker.

### 4d. Low-stock alerts — **S**
**Schema:** none (threshold exists).
**Backend:** a BullMQ scheduled job scanning `BranchStock` vs `lowStockThreshold`; raise notifications.
**Frontend:** notification bell / `/inventory` badge; optional email.

---

## Phase 5 — Sales & customer growth *(Growth tier)*

### 5a. Promotions engine — **L**
**Schema:** `Promotion` (type BOGO|MIX_MATCH|HAPPY_HOUR|COUPON, conditions JSON, reward JSON, schedule, code?). Extends, doesn't replace, simple `Discount`.
**Backend:** new `promotions` module; engine evaluates active promos against the cart (deterministic, snapshotted per line).
**Frontend:** `/promotions` CRUD; coupon entry in checkout; auto-applied promos shown on cart.

### 5b. Parked sales / layaway / quotes — **M**
**Schema:** `Transaction.status` add `PARKED`; or a `ParkedSale` (cart JSON, customer, deposit). Deposits as a `Payment`.
**Backend:** park/resume endpoints; engine resumes a parked cart into the normal write path.
**Frontend:** register "park" + "resume" list.

### 5c. Digital receipts (email/SMS) — **S**
**Schema:** none (customer email/phone exist).
**Backend:** BullMQ job → email (SMTP) / SMS (Twilio); receipt template.
**Frontend:** "email/text receipt" option at checkout.

### 5d. Tipping — **S**
**Schema:** `Payment.tipAmount Decimal?` or a tip line; `Transaction.tipTotal`.
**Backend:** engine accepts tip; Stripe tip on card.
**Frontend:** tip prompt (% presets) on payment modal; reported per employee.

---

## Phase 6 — Platform & enterprise *(Enterprise tier)*

### 6a. Custom roles & permissions — **L**
**Schema:** `Role` model (named, tenant-scoped) + `Permission` set (JSON or join table); `User.roleId`. Migrate the 3 fixed roles to seeded defaults.
**Backend:** replace the enum-based `RolesGuard` with a permission check (`@RequiresPermission('refund.create')`).
**Frontend:** `/settings/roles` editor; nav/actions gate on permissions.

### 6b. Public API + webhooks — **L**
**Schema:** `ApiKey` (scoped, hashed), `WebhookSubscription` (event, url, secret).
**Backend:** API-key guard; emit webhooks on sale/refund/stock events via BullMQ with retries; rate limiting.
**Frontend:** `/settings/developers` — keys + webhook management.

### 6c. Accounting export — **M**
**Backend:** `reporting` — CSV + QuickBooks/Xero-shaped exports (sales, tax, payments) for a date range.
**Frontend:** `/reports` export buttons + scheduled email export.

### 6d. Multi-currency at sale — **L**
**Schema:** `Transaction.currencyCode` + `exchangeRate`; `CurrencyRate` table.
**Backend:** engine snapshots currency + rate; reporting normalizes to base currency.
**Frontend:** currency selector in checkout; receipts show both.

---

## Suggested sequencing

1. **Phase 0** — plan tiers (foundation, gates everything).
2. **Phase 1** — cash management, receipt numbering, Z-report, rounding (legal/operational baseline; ships to all tiers).
3. **Phase 2** — tax engine (biggest compliance gap).
4. **Phase 3** — customer-facing display (high visibility, low risk).
5. **Phases 4–6** — depth & enterprise, prioritized by customer demand.

## Cross-cutting reminders (from `SYSTEM_REVIEW.md`)
- Every new tenant-scoped model must be added to the **tenant-scope allow-list** (`tenant-scope.ts`) so the Prisma extension auto-injects `tenant_id`.
- Anything touching money must settle **inside the checkout engine's transaction** and use the **`SELECT … FOR UPDATE` lock** pattern (gift cards, loyalty, stock all do).
- Keep frontend/backend rounding identical (`lib/money.ts` ↔ engine).
- Preserve the **offline wire format** — resolve branch/session/sequence server-side where possible so offline replay doesn't change.
- Add engine unit tests for each money-affecting feature (split tender / lock tests are the model to copy).
