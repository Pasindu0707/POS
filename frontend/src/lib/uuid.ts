/**
 * Cryptographic UUID v4 — the single primary-key factory for everything the
 * client creates offline (transactions, line items, queue jobs, customers).
 * Falls back to getRandomValues-based v4 construction on non-secure contexts
 * (plain-HTTP LAN deployments of POS terminals) where crypto.randomUUID is
 * unavailable.
 */
export function uuidv4(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Idempotency key for a checkout attempt (min 8 chars server-side). */
export function newIdempotencyKey(): string {
  return `pos-${uuidv4()}`;
}
