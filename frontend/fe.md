The problem it solves
Your POS is offline-first. When the terminal loses connectivity, sales don't stop — each completed sale is written to IndexedDB and queued locally (db.sync_queue) instead of hitting the server. When the connection returns, those queued sales must be replayed to the backend in the order they physically happened, and anything that fails needs a human to review it. Sync Audit is the window into that whole process.

How the engine works (behind the page)
The SyncWorker runs in the background (started in App.tsx):

Triggers — it flushes when (a) the terminal regains connectivity (subscribes to the network store), (b) a 30-second safety timer fires while online, or (c) a manager clicks Flush now.
Drain — it pulls all PENDING rows ordered by created_at, batches them (100 at a time), and POSTs each batch to /sync/flush.
Reconcile the server's report — every transaction comes back in one of three buckets:
processed → marked synced locally, queue row deleted. If the server flags stockConflict (the offline sale drove inventory negative), it also raises a CRITICAL alert.
skipped → server already had it (idempotent replay/duplicate) → finalized locally, no error.
rejected → the queue row is parked as REJECTED and a WARNING alert is logged with the reason.
Retry/park — on network failure each row's retry_count increments; after 8 retries it's auto-parked as REJECTED with a warning, so it stops blocking the queue.
Two IndexedDB tables back it: sync_queue (the jobs) and sync_alerts (the variance trace).

What the page shows
5 stat tiles — Connectivity, Pending count, Rejected count, Open alerts, Last flush time.
Last batch summary — “X processed, Y skipped, Z rejected” + a stock-conflict badge.
Alert trace — the chronological CRITICAL/WARNING log (stock conflicts, rejections, retry-cap parks), each acknowledgeable individually or via Acknowledge all.
Parked jobs — rejected sales, each decoded (item count, payment method, amount tendered, retry count) with a Requeue button.
Pending queue — sales still waiting to sync.
Manager actions
Flush now — force a sync attempt (disabled when offline or already flushing).
Requeue — reset a parked job to PENDING (retries → 0) and immediately reflush — used after a manager resolves the underlying variance (e.g. corrects stock).
Ack / Acknowledge all — clear alerts from the "open" count once reviewed.
In short: it's the audit + recovery console for offline sales — visibility into the queue's health, a trace of every reconciliation variance (especially stock conflicts), and the manual levers to re-drive or dismiss anything the automatic sync couldn't resolve cleanly.

One note tied to our recent work: this page is gated by routeKey: 'sync-audit' (OWNER/MANAGER only), and it's already wired into the new shell's System nav group — so the cutover preserved it fully.