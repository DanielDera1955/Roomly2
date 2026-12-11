/**
 * Games credits, read side. A credit is one record: phone (as a hash), game, week, value, issued_at, expires_at,
 * status, used_order_id. The daily server job creates them; the app only reads them and marks one used at checkout.
 * Expiry is worked out when read (see creditState), nothing rewrites a credit when it runs out.
 */
import { collection, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { db } from './firebase.ts';
import { phoneKey, normalizePhone, isValidNigerianPhone } from './api.js';
import { creditState, creditWorksOn } from './boardCore.js';

export type Credit = {
  id: string;
  pk: string;
  game: string;
  weekKey: string;
  rank: number;
  value: number;
  issuedAtMs: number;
  validFromMs: number;
  expiresAtMs: number;
  status: 'active' | 'used' | 'void';
  usedOrderId?: string;
  usedAtMs?: number;
  releaseAfterMs?: number;
  restoredAtMs?: number;
  kind?: string;
  reason?: string;
  noExpiry?: boolean;
};
/** A credit Roomly gave by hand (not from Games) */
export const isRoomlyCredit = (c: { kind?: string } | null | undefined) => Boolean(c && c.kind === 'admin');
const dayMonth = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** "Never expires", "Expires 14 Mar 2027" or, in the last 3 days, "Runs out in 2d 3h" */
export const expiryText = (c: { noExpiry?: boolean; expiresAtMs: number }, nowMs = Date.now()) => {
  if (c.noExpiry) return 'Never expires';
  const left = Number(c.expiresAtMs) - nowMs;
  return left > 3 * 86400000 ? `Expires ${dayMonth(Number(c.expiresAtMs))}` : `Runs out in ${timeLeft(left)}`;
};
/** What a credit is, in plain words: where it came from */
export function creditSource(c: { kind?: string; reason?: string }): string {
  if (c.kind === 'admin') return c.reason ? c.reason : 'Roomly credit';
  if (c.kind === 'referral') return 'Referral reward';
  if (c.kind === 'special') return 'Special 1v1 prize';
  if (c.kind === 'challenge') return 'Challenge prize';
  return 'Games reward';
}
/** Short name for the checkout line */
export const creditShortName = (c: { kind?: string }) => (c.kind === 'admin' ? 'Roomly' : c.kind === 'referral' ? 'Referral' : 'Games');
/** Where a credit works, in one line */
export const creditWhere = (c: { kind?: string }) =>
  c.kind === 'admin' ? 'Works on every order.' : 'Works on Outside Food and Outside Store items.';

/**
 * The end of the semester, for a credit that is being issued. Reads the Games season (the same date you set in the Games admin).
 * 0 = no semester is running, so the credit falls back to 48 hours (see creditExpiryMs).
 */
export async function semesterEndFor(seasonId?: string): Promise<number> {
  try {
    const now = Date.now();
    const snap = await getDocs(collection(db, 'seasons'));
    const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const mine = seasonId ? list.find((s) => s.id === seasonId) : null;
    if (mine && now < Number(mine.endMs)) return Number(mine.endMs);
    const running = list.filter((s) => Number(s.startMs) <= now && now < Number(s.endMs)).sort((a, b) => Number(b.startMs) - Number(a.startMs));
    return running[0] ? Number(running[0].endMs) : 0;
  } catch {
    return 0;
  }
}

/** All of this phone's credits, newest first. A credit stuck on an order that was never paid is given back first. */
export async function getMyCredits(phone: string): Promise<Credit[]> {
  const p = normalizePhone(phone || '');
  if (!isValidNigerianPhone(p)) return [];
  try {
    const pk = await phoneKey(p);
    const idx = await getDoc(doc(db, 'creditIndex', pk));
    const ids: string[] = idx.exists() ? ((idx.data() as any).ids || []).slice(-30) : [];
    const snaps = await Promise.all(ids.map((id) => getDoc(doc(db, 'credits', id))));
    const list: Credit[] = snaps.filter((s) => s.exists()).map((s) => ({ id: s.id, ...(s.data() as any) }));
    const now = Date.now();
    for (const c of list) {
      if (c.status === 'used' && c.usedOrderId && now >= Number(c.releaseAfterMs || 0) && Number(c.releaseAfterMs || 0) > 0) {
        try {
          const o = await getDoc(doc(db, 'orders', c.usedOrderId));
          if (o.exists() && (o.data() as any).paymentStatus === 'unpaid') {
            await updateDoc(doc(db, 'credits', c.id), { status: 'active', usedOrderId: '', usedAtMs: 0, releaseAfterMs: 0 });
            c.status = 'active';
            c.usedOrderId = '';
          }
        } catch {
          /* leave it as used; the next read tries again */
        }
      }
    }
    return list.sort((a, b) => Number(b.issuedAtMs) - Number(a.issuedAtMs));
  } catch {
    return [];
  }
}

/** Credits that can be used now on this cart, soonest to run out first (then the smaller one) */
export function usableCredits(list: Credit[], nowMs = Date.now(), cart?: string): Credit[] {
  return list
    .filter((c) => creditState(c, nowMs) === 'active' && (!cart || creditWorksOn(c, cart)))
    .sort((a, b) => a.expiresAtMs - b.expiresAtMs || Number(a.value) - Number(b.value));
}
/** The soonest credit to run out that can be used on this cart */
export function usableCredit(list: Credit[], nowMs = Date.now(), cart?: string): Credit | null {
  return usableCredits(list, nowMs, cart)[0] || null;
}
export const MAX_CREDITS_PER_ORDER = 4;
/**
 * The credits to use on one order, up to 4. Soonest to run out first, and only credits that fit inside the items total,
 * so nothing is wasted. If every credit is bigger than the items, the first one is used and the rest of it is lost.
 */
export function pickCredits(list: Credit[], itemTotal: number, nowMs = Date.now(), cart?: string): Credit[] {
  const pool = usableCredits(list, nowMs, cart);
  if (!pool.length || itemTotal <= 0) return [];
  const picked: Credit[] = [];
  let left = itemTotal;
  for (const c of pool) {
    if (picked.length >= MAX_CREDITS_PER_ORDER) break;
    if (Number(c.value) <= left) {
      picked.push(c);
      left -= Number(c.value);
    }
  }
  return picked.length ? picked : [pool[0]];
}

/** Total of the credits that can be spent right now */
export const creditBalance = (list: Credit[], nowMs = Date.now()) =>
  list.filter((c) => creditState(c, nowMs) === 'active').reduce((t, c) => t + (Number(c.value) || 0), 0);

/** "3h 20m" / "45m" / "1d 2h" until a moment */
export function timeLeft(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 60000));
  if (total < 1) return 'under 1 minute';
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  if (d > 0) return `${d}d ${h}h`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
