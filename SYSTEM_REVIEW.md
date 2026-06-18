# POS-Core — System Review

A multi-tenant, offline-first Point-of-Sale SaaS. This document maps the **backend** and **frontend**, the data model, the critical flows, and an honest list of **issues & flaws** found while reviewing the whole system (phases 1–5).

---

## 1. Stack

| Layer | Tech |
|---|---|
| Backend | NestJS 10 (TypeScript), Prisma 5 → PostgreSQL 16, BullMQ + Redis (jobs), Stripe (terminal) |
| Frontend | React 19 + Vite + TypeScript, Zustand (state), Dexie/IndexedDB (offline mirror), Recharts |
| Infra (dev) | Docker Compose (Postgres on host **:5433**, Redis :6379) |

Auth: JWT access/refresh; tenant resolved from the JWT (or `x-tenant-id` on login). Platform admin gated by `x-admin-api-key`.

---

## 2. Backend

### Module map (`backend/src/modules`)
| Module | Responsibility |
|---|---|
| `auth` | Login / refresh / logout; returns user + **tenant branding** (currency, logo) + **branch** |
| `tenants` | Platform control plane: subscription plans, **admin-only shop onboarding** (currency + logo) |
| `inventory` | Catalog (products, categories); **branch-resolved stock** on reads; delegates stock writes to `locations` |
| `discounts` | Discount CRUD (PERCENT/FIXED, PRODUCT/BILL scope) |
| `locations` | Branches & warehouses, **per-location stock**, **atomic stock transfers** |
| `gift-cards` | Issue / top-up / lookup / deactivate gift cards (ledgered) |
| `sales` | The checkout **engine** (single write path), void, refund, **sale edit (customer) + reprint data** |
| `payments` | Stripe Terminal connection token / intent / confirm |
| `customers` | CRM + derived **loyalty** balance/redemption |
| `reporting` | Raw-SQL aggregates: daily sales, shifts, tax, top SKUs, **sales-by-branch, payment-methods, stock-by-location** |
| `sync` | Idempotent batch ingestion of offline (cash) sales |
| `employees` | Staff accounts (+ **branch assignment**), shifts |

### Tenant isolation (`prisma/tenant-prisma.extension.ts`, `tenant-scope.ts`)
A Prisma client extension reads the current `tenantId` from `AsyncLocalStorage` and **auto-injects it** into every query on tenant-scoped models (an allow-list in `tenant-scope.ts`). Admin-schema models (`Tenant`, `SubscriptionPlan`) pass through untouched. Raw SQL (reporting, the engine's row lock) **bypasses the extension and scopes `tenant_id` manually**.

### The checkout engine (`sales/checkout.engine.ts`)
The single, ACID write path for every sale (POS + offline replay):
1. Idempotency/replay check (by idempotency key or client UUID).
2. `SELECT … FOR UPDATE` lock on the product rows.
3. Read **per-branch stock** (`branch_stock`) for the sale's branch; validate; snapshot price/tax/discount into line items.
4. Decrement branch stock (and the denormalized product total); append inventory logs (with `location_id`).
5. Create the transaction, then **one payment row per tender** (split tender), applying gift-card / loyalty deductions inside the same transaction.

`branchId` is resolved **server-side** from the acting user's `locationId` (sales) or the syncing user's branch (sync) — so the offline wire format never had to change.

### Data model highlights (`prisma/schema.prisma`)
- `admin` schema: `Tenant` (+ `currencyCode`, `logo`), `SubscriptionPlan`.
- `public` schema (all carry `tenant_id`): `User` (+ `locationId`), `Category`, `Product` (+ `discountId`), `Discount`, `Location` (BRANCH|WAREHOUSE), `BranchStock` (unique per location+product), `StockTransfer`(+`Item`), `Transaction` (+ `branchId`), `LineItem`, `Payment` (+ `giftCardId`), `Refund`, `GiftCard`(+`GiftCardTxn`), `LoyaltyRedemption` (+ `transactionId`), `Shift`, `AuditLog`, `Customer`.
- Money is `Decimal(12,2)`; all PKs are client-generatable UUID v4 (offline-first).

---

## 3. Frontend

### Page / route map (`frontend/src/pages`)
| Route | Page | Role |
|---|---|---|
| `/login`, `/admin` | Login, **Platform admin** (onboard shops, plans) | public / admin key |
| `/register` | Register (POS terminal) | all |
| `/transactions` | Sales journal + **reprint + edit** | all (edit = manager) |
| `/customers` | CRM + loyalty | all |
| `/inventory` | Catalog + product discounts | OWNER/MANAGER |
| `/discounts` | Discount CRUD | OWNER/MANAGER |
| `/branches` | Branches & warehouses | OWNER/MANAGER |
| `/stock` | Per-location stock, receive, **transfers** | OWNER/MANAGER |
| `/gift-cards` | Issue / manage gift cards | OWNER/MANAGER |
| `/employees` | Staff (+ branch) & shifts | OWNER/MANAGER |
| `/reports` | Analytics (sales, branch, payment, stock, transfers) | OWNER/MANAGER |

### State & offline
- **Zustand** stores: `auth` (persisted: tokens, user, **tenant branding**, **branch**), `cart` (lines, **bill discount**), `network`, `sync`.
- **Dexie (IndexedDB)** is the register's source of truth: `products` (mirror incl. per-product discount + **caller-branch stock**), `categories`, `customers`, `discounts`, `local_transactions`, `local_line_items`, `sync_queue`, `sync_alerts`. Hydrated from the server on entry/reconnect.
- **Offline-first**: pure-cash sales are written locally + queued; a background **sync worker** flushes them when online. Card / gift card / loyalty / split tenders are online-only (they need shared server state) and are disabled offline in the payment modal.

### Money math (`lib/money.ts`)
Cent-safe `round2`, per-line tax-on-discounted-base, `computeDiscountAmount`, and `applyBillDiscount` (distributes a bill discount across lines so the displayed total exactly equals what the engine charges). `formatMoney` uses the active shop currency.

---

## 4. Key flows

- **Onboarding** → admin panel creates tenant + owner (+ currency, logo). Public signup is disabled.
- **Selling** → cart → split-tender modal → `checkoutCash` (offline queue) **or** `checkoutCard` (Stripe) **or** `checkoutTender` (online split/manual) → receipt.
- **Stock** → receive into a warehouse → **transfer** to a branch → branch sells from its own stock.
- **Reporting** → raw-SQL aggregates over completed transactions + branch stock.

---

## 5. Issues & flaws found

> **Update — fixes applied in the latest pass are marked ✅ below.** Both high-severity
> concurrency races and the medium consistency items are resolved; remaining items are
> documented hardening/coverage work.

### 🔴 High — correctness under concurrency
1. ✅ **FIXED — Gift-card / loyalty over-redemption (TOCTOU).** `applyPayment` now `SELECT … FOR UPDATE`-locks the `gift_cards` row before the read-check-write, and locks the `customers` row before computing a loyalty balance, so concurrent redemptions of the same card/customer serialize and can't over-draw. (A DB `CHECK (balance >= 0)` was deliberately **not** added — Prisma doesn't model CHECK constraints, so it would surface as schema drift on every `migrate dev`; the row lock is the correct, sufficient fix.)
2. ✅ **FIXED — Stock transfer / receive over-draw (TOCTOU).** `createTransfer` and `addStock` now `SELECT … FOR UPDATE`-lock the involved **product** rows up front — the same lock the sales engine takes — so transfers, receives and sales of a product all serialize on one lock. (No `CHECK (qty >= 0)` on `branch_stock`: offline sales are *intentionally* allowed to go negative and are reconciled later.)

### 🟠 Medium — consistency & cost
3. ✅ **FIXED — Loyalty redeem rate.** The rate now ships from the server in the login response (`config.loyaltyRedeemPointsPerCurrency`, sourced from the same env the engine validates against). The payment modal reads it from the auth store instead of a hard-coded constant — no drift.
4. ✅ **FIXED — Logo on token refresh.** `issueTokenPair(user, includeLogo)` sends the base64 logo **only on login**; refresh omits it (the client cached it at login).
5. ✅ **ADDRESSED — Inventory page stock semantics.** The column is now labelled **"Stock @ branch"** with a subtitle clarifying it shows the user's branch and pointing to the Stock page for all locations.
6. **`Product.stockQty` is a denormalized total** maintained alongside `branch_stock` with no reconciliation. _Recommendation (open):_ periodically reconcile or compute the total from `branch_stock` on read. Low risk today.

### 🟡 Low — hardening & polish
7. **Gift-card lookup is any-authenticated.** `GET /gift-cards/lookup?code=` lets any logged-in user resolve a balance by code (enumeration risk, though codes are random). _Fix:_ rate-limit or restrict.
8. **Cross-boundary rounding.** Frontend computes tender amounts; backend re-validates `sum == total` on 2-dp Decimals. Aligned today via `round2`, but any divergence surfaces as a "tenders total X but bill is Y" rejection. Keep the rounding rules identical.
9. **`findUnique` + tenant extension** relies on Prisma 5 accepting an extra non-unique `tenantId` in a `whereUnique`. Works, but is a subtle dependency to watch across Prisma upgrades.
10. **Plan limits** (`maxUsers`, `maxProducts`) don't cover locations or gift cards.
11. **Secrets**: `.env` ships `change-me…` JWT secrets and a default admin key — must be rotated before any real deployment.
12. **Migration portability**: the branches backfill uses `gen_random_uuid()` (Postgres 13+ core) — fine on 16, would fail on older servers.

### 🧪 Test coverage gaps
13. ✅ **PARTLY ADDRESSED** — added engine unit tests for **split tender**, **tender-sum mismatch rejection**, and the **gift-card balance lock** (backend 32/32). The frontend split-tender modal and the transfer race still have no dedicated test (open).
14. `useBarcodeScanner.test.ts` is **timing-flaky** (cadence detection via `performance.now()` + real timers); it fails intermittently in full runs but passes in isolation. _Recommendation (open):_ inject a clock or use fake timers.

---

## 6. What's healthy
- One ACID write path for all sales; idempotent offline replay; append-only void/refund.
- Strong tenant isolation by construction (extension + allow-list), with raw SQL the only manually-scoped surface.
- Offline-first preserved across every phase — the offline wire format never changed.
- Split tender, gift cards, and loyalty redemptions all settle **inside the sale's transaction** (all-or-nothing), and balance reads are now **row-locked**.
- Typecheck clean both apps; **backend 32/32** and **frontend 37/37** tests pass (modulo the known flaky barcode test).

---

## 7. Branch switching — how to change the operating branch

Two ways, by design:

1. **Assignment (persistent).** An **OWNER** assigns each staff member a home branch on the **Staff** page (`User.locationId`). A cashier is fixed to that branch — their sales deduct its stock.
2. **Self-service switch (OWNER/MANAGER).** A manager or owner who runs more than one location gets an **"Operating branch" selector in the sidebar footer**. Choosing a branch calls `PATCH /employees/me/branch`, updates their `locationId`, refreshes the cached branch badge, and **re-hydrates the IndexedDB catalog** so the register immediately reflects the new branch's stock. Cashiers don't see the switcher (they can't list locations and stay fixed).

Because the engine resolves the sale's branch **server-side from the live `User.locationId`** (not from the JWT), a switch takes effect on the **very next sale** without re-login.
