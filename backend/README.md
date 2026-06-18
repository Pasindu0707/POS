# POS-Core — Multi-Tenant, Offline-First POS SaaS Backend

NestJS · TypeScript · PostgreSQL (Prisma, multi-schema) · Redis (BullMQ) · Stripe Terminal (test mode)

## Architecture highlights

- **UUID v4 primary keys everywhere** — offline clients generate their own ids and sync them later.
- **Shared DB, shared schema multi-tenancy** — every operational table carries `tenant_id`; a Prisma
  Client Extension reads the tenant from AsyncLocalStorage and rewrites *every* query (reads filtered,
  writes stamped, caller-supplied `tenantId` overridden → spoof-proof).
- **Two database contexts** — `PrismaService` (admin schema: tenant registry + plans) and the
  `TENANT_PRISMA` extended client (public schema: store operations).
- **Price snapshotting** — `/sales/checkout` copies price/tax/discount into `line_items` inside the same
  ACID transaction that locks stock (`SELECT … FOR UPDATE`), deducts it, and writes inventory logs.
  Any failure rolls back the entire stack.
- **Append-only void/refund** with a global `AuditLogInterceptor` (before/after JSONB snapshots).
- **Idempotent offline sync** — `/sync/flush` skips known client UUIDs, replays new records in
  Last-Write-Wins (`clientCreatedAt`) order, never rejects offline sales for stock (reports conflicts).

## Quick start

```bash
cd backend
npm install
docker compose up -d          # PostgreSQL :5432 + Redis :6379
copy .env.example .env        # adjust secrets if needed (a dev .env is already provided)
npx prisma migrate dev --name init
npm run prisma:seed           # demo tenant + owner/cashier + products
npm run start:dev             # http://localhost:3000, Swagger at /docs
```

Seeded credentials (tenant id is printed by the seed script):

| Account | Email | Password |
|---|---|---|
| Owner | `owner@demo-shop.com` | `Sup3rSecret!` |
| Cashier | `cashier@demo-shop.com` | `Sup3rSecret!` |

Login flow: `POST /api/v1/auth/login` with header `x-tenant-id: <tenant uuid>` → use the returned
`accessToken` as `Authorization: Bearer …` for everything else.

## Tests

```bash
npm test          # unit: tenant scoping, guards, checkout integrity (no DB needed)
npm run test:e2e  # live-DB tenant isolation proof (requires docker compose up + migrate)
```

## Layout

```
prisma/schema.prisma      admin + public schemas, all UUID PKs
src/common/               ALS tenant context, guards, decorators, audit interceptor
src/prisma/               admin client, tenant extension, scoping logic
src/modules/              auth · tenants · inventory · sales · payments ·
                          employees · customers · reporting · sync
```

See Swagger (`/docs`) for the full API surface.
