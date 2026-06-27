# VendEasy POS — How It Works

A plain-language guide to the system for anyone picking it up: store staff, new
developers, or whoever is testing it. It explains the big pieces, then the parts
people get confused about (offline sync, "unsynced", audit, flush, loyalty,
change/cash, discounts, gift cards, printing).

---

## 1. The three projects

| Folder | What it is | Tech |
|---|---|---|
| `backend/` | The API + database. Source of truth. | NestJS + Prisma + PostgreSQL |
| `beautech-master-web-app/` | The app staff actually use (this project). | Angular 19 + PrimeNG |
| `frontend/` | An earlier React build of the same app (reference only). | React + Vite |

The Angular app talks to the backend at `/api/v1`. In development the Angular
dev server proxies `/api` → `http://localhost:3000` (see `proxy.conf.json`), so
the browser only ever calls same-origin URLs — no CORS headaches.

**Run it:**
- Backend: `cd backend && npm run start:dev` (listens on `:3000`)
- Frontend: `cd beautech-master-web-app && npx ng serve` (listens on `:4200`)

---

## 2. Accounts, shops, and "tenant"

This is **multi-tenant** SaaS: one backend serves many shops. Each shop is a
**tenant**. A user (owner/manager/cashier) belongs to exactly one tenant.

- **Login** (`/auth/login`) takes just email + password. The server figures out
  which shop you belong to and returns an **access token** (short-lived, ~15 min)
  and a **refresh token** (long-lived). The access token is attached to every
  later request as `Authorization: Bearer …`.
- When the access token expires, the app silently calls `/auth/refresh` to get a
  new one (you won't notice).
- **Roles** decide what you can see: `OWNER` > `MANAGER` > `CASHIER`. The sidebar
  hides pages your role can't use.
- **Plan/features**: each shop is on a subscription plan. Some pages (e.g. Gift
  Cards, multi-branch Stock Transfers) only work if the plan includes that
  feature. If your plan doesn't, the backend returns **403** and the menu hides
  the page. That's expected, not a bug.

---

## 3. Offline-first: the part everyone asks about

A till must keep working even if the internet drops. So the app is
**offline-first**: it keeps a local copy of the catalog and can record sales
without the server, then catches up later.

It uses **IndexedDB** (a database *inside the browser*, via Dexie). Think of it as
a small notebook the app writes to instantly, even with no internet.

### The pieces, in plain terms

- **Catalog mirror** — when you log in (and whenever you come back online), the
  app downloads products, categories, customers, and discounts into IndexedDB so
  the Register screen works instantly and offline.

- **A sale** — when you take a payment:
  - **Cash-only** sales are saved straight into IndexedDB and added to a
    **sync queue** (a to-do list of things to send to the server). They show as
    **Unsynced** until the server confirms them. This works with zero internet.
  - **Card / split / gift-card / loyalty** sales need the server right away (to
    validate the card, gift balance, etc.), so they go directly to
    `/sales/checkout` and come back already settled.

- **"Unsynced" (on the Transactions page)** — these are sales saved locally that
  the server hasn't acknowledged yet. They're real, completed sales; they just
  haven't been *uploaded*. Normally they disappear within seconds.

- **Flush** — the act of **uploading the queued (unsynced) sales to the server**.
  A background worker flushes automatically every 30 seconds, when you come back
  online, and right after login. You can also press **"Flush now"** on the Sync
  Audit page. Flush calls `POST /sync/flush` with the queued sales; the server
  replies which were **processed** (accepted), **skipped** (already had them —
  safe to ignore), or **rejected** (something was wrong).

- **Audit (the "Sync Audit" page)** — a **dashboard for the sync system**. It
  shows: are we online? how many sales are pending upload? how many were
  rejected? any alerts (e.g. a stock conflict)? and a button to flush manually.
  It is *not* a separate server feature — it's a window into the local queue.

### Why a flush can fail (and what we changed)

If a queued sale has a malformed payload, the server rejects the whole upload
with **HTTP 400**. Previously the worker treated that like a temporary network
blip and retried forever, so the Audit page kept showing a 400. Now: a **4xx**
(the payload is genuinely invalid) is **parked immediately** as *rejected* with
the server's reason shown under "Parked jobs", instead of retrying. Genuine
network/5xx errors still retry and back off. Fresh, valid sales upload normally.

If you ever see an old parked job, you can **Requeue** it from the Audit page
once the underlying cause is fixed.

---

## 4. Taking payment, cash, and change

On the Register screen you build a cart, then press **Charge** to open the
**Take Payment** modal.

- The **Amount** field is pre-filled with the full amount due when the modal
  opens (you no longer start at 0).
- Pick a method. For **Cash**, enter **Cash received**; the modal shows the
  **Change** to give back live as you type (`cash received − amount applied`).
- You can split across several tenders (e.g. part cash, part card). The modal
  tracks **Remaining** until the bill is covered, then flips to
  **Change to give back**.
- Only the portion of cash up to what's still owed counts toward the bill; any
  extra is shown as change (and printed on the receipt).

Payment methods map to the backend enum: `CASH`, `CARD_TERMINAL`, `VISA`,
`MASTERCARD`, `BANK_TRANSFER`, `GIFT_CARD`, `LOYALTY`.

---

## 5. Discounts

Two kinds:

- **Product discount** — attached to a product (e.g. "10% off croissants"). When
  you add that product to the cart, the discount is applied to its line
  automatically. On the Register, discounted products show a small discount
  badge. You attach these in **Inventory → edit product → Discount** (only
  *PRODUCT-scope* discounts appear there).
- **Bill discount** — applied to the whole cart (e.g. "Happy Hour 10% off
  everything"). Choose it from the **bill-discount dropdown** on the Register.
  It's spread proportionally across the cart lines.

Discounts are created/managed on the **Discounts** page (scope = PRODUCT or BILL).

---

## 6. Loyalty points (how they work)

Loyalty is **earned automatically from spend** and **spent at checkout**.

- **Earning:** points are *derived*, not stored as a running counter. The balance
  is calculated as:

  ```
  pointsEarned   = floor(lifetime completed spend × LOYALTY_POINTS_PER_CURRENCY_UNIT)
  pointsBalance  = pointsEarned − pointsRedeemed
  ```

  With the default `LOYALTY_POINTS_PER_CURRENCY_UNIT = 1`, a customer earns **1
  point per 1 unit of currency** spent (e.g. spend $50 → 50 points). Only
  `COMPLETED`/`PARTIALLY_REFUNDED` sales count.

- **Redeeming:** a separate rate, `LOYALTY_REDEEM_POINTS_PER_CURRENCY` (default
  **100**), sets how many points equal 1 unit of currency when paying. So 100
  points = $1 of payment. The app shows the cash value of a balance as
  `points ÷ 100`.

- **Where you see it:** the **Customers** page shows a customer's point balance
  and its cash value, and lets you redeem points (which records a redemption and
  lowers the balance). At the till, **Loyalty** is a payment method — redeeming
  points covers part of the bill.

> Note: the balance is computed server-side every time, so it's always correct
> even across devices — there's no counter to get out of sync.

---

## 7. Customers

- The **Customers** page now **loads on search** — start typing a name, email, or
  phone and it queries the server (`/customers?search=…`). It doesn't download the
  whole customer book up front.
- **Adding a customer:** only the **name is required**. Email and phone are
  optional and are simply omitted if left blank (sending an empty email used to
  fail validation — fixed).

---

## 8. Inventory & stock

- **Products** live under Inventory. Create/edit sets price, tax rate (as a
  fraction, e.g. `0.08` = 8%), cost, low-stock threshold, category, and an
  optional product discount.
- **Restock / adjust** (Inventory → Restock, and the Stock page) changes the
  quantity on hand. The reason is one of **RESTOCK** (received a delivery) or
  **ADJUSTMENT** (recount/correction), with an optional note. Quantity can be
  positive (add) or negative (remove); it just can't be zero. Every change is
  written to an inventory log.
- **Stock page** also handles per-location stock and (on multi-branch plans)
  transfers between locations.

---

## 9. Gift cards

Issue a card with a starting balance (a code is generated, or you can supply
one). Cards can be **looked up**, **topped up**, and **deactivated**, and used as
a payment method at the till. The Gift Cards page shows the **full code**, balance,
and status.

---

## 10. Transactions & receipts

- **Transactions page**: top section is **Unsynced** (see §3); below is
  **Settled** transactions confirmed by the server (paginated). You can re-attach
  a customer to a settled sale.
- **Receipt**: after a sale, a thermal-style (80mm) receipt overlay appears with
  a **Print** and **Done** button. Printing now prints **only the receipt** (the
  rest of the app is hidden for print), and the receipt ends with
  **"Developed by VendEasy"**.

---

## 11. Notifications

Any message to the user (success, error, info, warning) appears as a **toast in
the top-right corner for ~5 seconds**. Confirmations (yes/no, e.g. "Delete this
customer?") use a centered dialog because they need an answer.

---

## 12. Quick glossary

| Term | Meaning |
|---|---|
| Tenant | One shop/business on the platform |
| Access / refresh token | Short / long-lived login credentials |
| IndexedDB | The browser-local database for offline use |
| Catalog mirror | Local copy of products/categories/customers/discounts |
| Sync queue | The local to-do list of sales waiting to upload |
| Unsynced | A completed sale not yet uploaded to the server |
| Flush | Uploading queued sales to the server (`/sync/flush`) |
| Audit | The Sync Audit dashboard showing queue health |
| Processed / Skipped / Rejected | Server's verdict on each uploaded sale |
| Parked job | A rejected sale held aside; can be requeued |
