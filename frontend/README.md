# POS-Client

Offline-first point-of-sale terminal client for the **POS-Core** multi-tenant
backend. Built with React 19, TypeScript (strict), Vite, Tailwind CSS v4,
Dexie (IndexedDB), Zustand, Axios and Recharts.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173 (proxies /api → http://localhost:3000)
```

Point `VITE_API_URL` at your backend if it isn't on `localhost:3000` (see
`.env.example`).

```bash
npm run typecheck  # tsc --noEmit (strict)
npm test           # vitest run — 37 tests across stores, money, Dexie, sync
npm run build      # tsc + vite production build
```

## How it maps to POS-Core

| Backend boundary | Where it lives in the client |
| --- | --- |
| Client-generated UUID v4 primary keys | `src/lib/uuid.ts` — used for every offline transaction, line item, queue job |
| Invariant price/tax/discount snapshots | `src/stores/cart.store.ts` freezes them on add; `checkout.service.ts` hard-codes them into the line item + wire payload |
| `Authorization: Bearer` + `x-tenant-id` on every request | `src/services/api.ts` request interceptor; transparent `/auth/refresh` on 401 |
| IndexedDB as the register's source of truth | `src/db/pos-database.ts`; the Register screen reads/writes only Dexie and works with the network unplugged |
| `/sync/flush` `{ processed, skipped, rejected, stockConflict }` | `src/services/sync-worker.ts` parses the report, marks `synced`, purges the queue, and raises audit alerts on conflicts |
| Keyboard-wedge barcode scanner (<30ms keystrokes) | `src/hooks/useBarcodeScanner.ts` — global capture-phase interceptor |

## Routes

- **Public** — `/login`, `/signup` (tenant onboarding), `/admin` (platform
  back-office, `x-admin-api-key`).
- **Authenticated** (role-gated via `ROUTE_PERMISSIONS`) — `/register`,
  `/transactions`, `/customers`, `/inventory`*, `/employees`*, `/reports`*,
  `/sync-audit`* (`*` = OWNER/MANAGER only).

## Architecture notes

- **Cash checkout is fully offline.** It writes the transaction, line items and
  a `sync_queue` job in one Dexie transaction, then decrements the cached stock
  mirror. The background worker flushes the queue the moment connectivity
  returns.
- **Card checkout requires connectivity** — it drives
  `POST /sales/checkout` → terminal connection-token → intent → confirm, then
  mirrors the settled sale into Dexie with `synced: 1`.
- **The sync worker** subscribes to the network store, batches queued sales
  (≤100/req) in `clientCreatedAt` order, and on `stockConflict` writes a
  CRITICAL entry to the audit trace surfaced on `/sync-audit`.
