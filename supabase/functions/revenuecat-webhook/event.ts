// Reads one RevenueCat webhook event and says which accounts' AI chat plan changes, and until when.
// Pure (no Deno or npm imports), so node --test can run it.
// The app calls Purchases.logIn(<Supabase user id>), so RevenueCat's app_user_id is the Supabase user id.

export const CHAT_ENTITLEMENT = 'chat';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FOREVER = '9999-12-31T00:00:00.000Z'; // a one-time purchase has no expiry

// eventMs: RevenueCat's event time (event_timestamp_ms), so the database can ignore late retries of older events.
export type MemberUpdate = { userIds: string[]; expiresAt: string; lastEvent: string; eventMs: number };

type RcEvent = Record<string, unknown>;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

const accounts = (ids: unknown[]): string[] =>
  [...new Set(ids.filter((x): x is string => typeof x === 'string' && UUID.test(x)).map((x) => x.toLowerCase()))];

export function memberUpdate(raw: unknown, now: number = Date.now()): MemberUpdate | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as RcEvent;
  if (typeof e.type !== 'string') return null;

  // A purchase moved to another account: the old account loses the plan now. The new account
  // gets its own event from RevenueCat.
  const eventMs = typeof e.event_timestamp_ms === 'number' ? e.event_timestamp_ms : now;
  if (e.type === 'TRANSFER') {
    const from = accounts(strings(e.transferred_from));
    return from.length ? { userIds: from, expiresAt: new Date(now).toISOString(), lastEvent: 'TRANSFER', eventMs } : null;
  }

  const ents = [...strings(e.entitlement_ids), ...(typeof e.entitlement_id === 'string' ? [e.entitlement_id] : [])];
  if (!ents.includes(CHAT_ENTITLEMENT)) return null;

  const userIds = accounts([e.app_user_id, e.original_app_user_id, ...strings(e.aliases)]);
  if (!userIds.length) return null;

  const expiresAt = typeof e.expiration_at_ms === 'number' ? new Date(e.expiration_at_ms).toISOString()
    : e.type === 'NON_RENEWING_PURCHASE' ? FOREVER : null;
  if (!expiresAt) return null;

  return { userIds, expiresAt, lastEvent: e.type.slice(0, 40), eventMs };
}
