/**
 * Games admin: reads and writes for the Players tab, credits, week review, challenge log and per-game settings.
 * Runs with the staff (admin) login, so the security rules decide who can use it.
 */
import { collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc, query, where, limit, arrayUnion, writeBatch } from 'firebase/firestore';
import { db } from './firebase.ts';
import { phoneKey, normalizePhone } from './api.js';
import { creditExpiryMs, matchCounts, WEEK_MS, weekKeyOf } from './boardCore.js';
import { semesterEndFor } from './credits';
import { RULES_VERSION } from './season';
import { gamerIdOf } from './hub.js';

const HOUR = 3600000;
/** A credit with no expiry runs out in the year 2100 */
export const NO_EXPIRY_MS = 4102444800000;

/** gamer id -> WhatsApp number */
export async function loadPhones(): Promise<Map<string, string>> {
  const snap = await getDocs(collection(db, 'gamerContact'));
  const m = new Map<string, string>();
  snap.docs.forEach((d) => {
    const p = String((d.data() as any).phone || '');
    if (p) m.set(d.id, p);
  });
  return m;
}
export async function loadCredits(): Promise<any[]> {
  const snap = await getDocs(collection(db, 'credits'));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => Number(b.issuedAtMs) - Number(a.issuedAtMs));
}
export async function loadTaps(seasonId: string): Promise<any[]> {
  if (!seasonId) return [];
  const snap = await getDocs(query(collection(db, 'challengeTaps'), where('seasonId', '==', seasonId), limit(3000)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => Number(b.atMs) - Number(a.atMs));
}

/** Player reports (harassing, fake results, farming points). Newest first. */
export async function loadReports(): Promise<any[]> {
  const snap = await getDocs(query(collection(db, 'gameReports'), limit(500)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => Number(b.atMs) - Number(a.atMs));
}
export async function setReportHandled(id: string, on: boolean) {
  await updateDoc(doc(db, 'gameReports', id), { handledMs: on ? Date.now() : 0 });
}

/** Contacted mark for one player in one game (date kept, so "not contacted" can be listed first) */
export async function markContacted(gid: string, game: string, on: boolean) {
  await updateDoc(doc(db, 'gamers', gid), { [`contacted.${game}`]: on ? Date.now() : 0 });
}
/** "Not on WhatsApp": the admin tried the number and it does not reach WhatsApp. Shown with the losing-streak flag. */
export async function markNoWhatsapp(gid: string, on: boolean) {
  await updateDoc(doc(db, 'gamers', gid), { 'contacted.noWa': on ? Date.now() : 0 });
}
/** "Number checked": the admin tried the number and it works, so the losing-streak flag no longer applies */
export async function markNumberChecked(gid: string, on: boolean) {
  await updateDoc(doc(db, 'gamers', gid), { 'contacted.numberChecked': on ? Date.now() : 0, ...(on ? { 'contacted.noWa': 0 } : {}) });
}
/**
 * Remove an account for farming: block it and void every match of theirs that counts this season (league and reward),
 * so the points their opponents earned against it disappear. Credits already issued are not touched: cancel them in Credits.
 * Returns how many matches were voided.
 */
export async function removeFarmAccount(gid: string, seasonId: string, matches: any[]): Promise<number> {
  const mine = matches.filter((m) => m.seasonId === seasonId && matchCounts(m) && (m.aUid === gid || m.bUid === gid));
  for (let i = 0; i < mine.length; i += 400) {
    const batch = writeBatch(db);
    mine.slice(i, i + 400).forEach((m) => batch.update(doc(db, 'matches', m.id), { status: 'void', voidedFor: 'farming', voidedAtMs: Date.now() }));
    await batch.commit();
  }
  await updateDoc(doc(db, 'gamers', gid), { banned: true, 'contacted.removed': Date.now() });
  return mine.length;
}
/**
 * Remove a player completely: the profile, PIN record, number, every match they played (so their opponents lose the
 * points those matches gave them, because the tables are worked out from the matches), season and reward sign-ups,
 * challenge entries, taps, hides and point adjustments. Credits already issued are left alone.
 * Returns how many records were deleted.
 */
export async function removePlayerEntirely(gid: string): Promise<number> {
  if (!gid) throw new Error('No player chosen.');
  const refs: any[] = [];
  const addAll = async (col: string, field: string) => {
    try {
      const snap = await getDocs(query(collection(db, col), where(field, '==', gid)));
      snap.docs.forEach((d) => refs.push(d.ref));
    } catch {
      // A collection with nothing for this player, or one the rules do not let us list: skip it
    }
  };
  await Promise.all([
    addAll('matches', 'aUid'),
    addAll('matches', 'bUid'),
    addAll('seasonJoins', 'gid'),
    addAll('rewardRegs', 'gid'),
    addAll('rewardJoins', 'gid'),
    addAll('specialBookings', 'gid'),
    addAll('challengeApps', 'gid'),
    addAll('challengeTaps', 'from'),
    addAll('challengeTaps', 'to'),
    addAll('gameContacts', 'from'),
    addAll('gameContacts', 'to'),
    addAll('gamerHides', 'hider'),
    addAll('gamerHides', 'blocked'),
    addAll('pointAdjust', 'gid'),
    addAll('gamerClaims', 'gid'),
    addAll('gamerPhones', 'gid'),
  ]);
  // The same record can show up twice (a match found by both players' fields is never the same player, but be safe)
  const seen = new Set<string>();
  const unique = refs.filter((r) => (seen.has(r.path) ? false : (seen.add(r.path), true)));
  for (let i = 0; i < unique.length; i += 400) {
    const batch = writeBatch(db);
    unique.slice(i, i + 400).forEach((r) => batch.delete(r));
    await batch.commit();
  }
  // The profile goes last, so a failure part-way leaves a player that can still be found and removed again
  await deleteDoc(doc(db, 'gamerSecret', gid)).catch(() => {});
  await deleteDoc(doc(db, 'gamerContact', gid)).catch(() => {});
  await deleteDoc(doc(db, 'gamers', gid));
  return unique.length + 1;
}


/* ------------------------------ Merge players ------------------------------ */

export type MergeRow = { m: any; action: 'move' | 'drop'; why: string };
export type MergePlan = {
  keepId: string;
  keepName: string;
  keepOwnerUid: string;
  dups: { id: string; name: string; ownerUid: string; games: string[] }[];
  rows: MergeRow[];
  extras: Record<string, { id: string; data: any }[]>;
  credits: number;
};

const LAGOS_OFFSET = HOUR;
const dayOf = (ms: number) => Math.floor((Number(ms || 0) + LAGOS_OFFSET) / 86400000);
/** Same result seen from one player's side: game, contest, opponent, my score, their score and the Lagos day */
function resultKey(m: any, me: string): string {
  const iA = m.aUid === me;
  const opp = iA ? m.bUid : m.aUid;
  const mine = iA ? m.scoreA : m.scoreB;
  const theirs = iA ? m.scoreB : m.scoreA;
  return [m.game, m.contest || 'league', m.weekKey || '', opp, mine, theirs, dayOf(m.loggedAtMs)].join('|');
}

/**
 * Merge players, step 1: work out what would happen, change nothing.
 * keepId stays. Every id in dupIds is folded into it: their matches move to the kept player (a result that is already on
 * the kept player, or that sits on two duplicates, is marked as a duplicate and dropped), and the duplicates are deleted.
 */
export async function planMerge(keepId: string, dupIds: string[]): Promise<MergePlan> {
  const dupList = Array.from(new Set(dupIds.filter((x) => x && x !== keepId)));
  if (!keepId) throw new Error('Choose the player to keep.');
  if (!dupList.length) throw new Error('Choose at least one player to merge into it.');
  const keeper = await getDoc(doc(db, 'gamers', keepId));
  if (!keeper.exists()) throw new Error('The player to keep no longer exists.');
  const k: any = keeper.data();
  if (k.banned) throw new Error('The player to keep is blocked. Unblock it first, or keep a different one.');
  const dups: MergePlan['dups'] = [];
  for (const id of dupList) {
    const d = await getDoc(doc(db, 'gamers', id));
    if (!d.exists()) throw new Error('One of the players to merge no longer exists. Refresh and try again.');
    const dd: any = d.data();
    dups.push({ id, name: String(dd.name || ''), ownerUid: String(dd.ownerUid || ''), games: Array.isArray(dd.games) ? dd.games : [] });
  }
  const all = new Set<string>([keepId, ...dupList]);
  const dupSet = new Set<string>(dupList);

  // Every match any of them played
  const byId = new Map<string, any>();
  for (const id of all) {
    for (const f of ['aUid', 'bUid']) {
      const snap = await getDocs(query(collection(db, 'matches'), where(f, '==', id)));
      snap.docs.forEach((d) => byId.set(d.id, { id: d.id, ...(d.data() as any) }));
    }
  }
  const seen = new Map<string, string>();
  [...byId.values()]
    .filter((m) => (m.aUid === keepId || m.bUid === keepId) && matchCounts(m))
    .forEach((m) => seen.set(resultKey(m, keepId), m.id));

  const rows: MergeRow[] = [];
  const dupMatches = [...byId.values()]
    .filter((m) => dupSet.has(m.aUid) || dupSet.has(m.bUid))
    .sort((a, b) => Number(a.loggedAtMs || 0) - Number(b.loggedAtMs || 0));
  for (const m of dupMatches) {
    if (all.has(m.aUid) && all.has(m.bUid)) {
      rows.push({ m, action: 'drop', why: 'Both sides become the same player' });
      continue;
    }
    const me = dupSet.has(m.aUid) ? m.aUid : m.bUid;
    if (matchCounts(m)) {
      const key = resultKey(m, me);
      if (seen.has(key)) {
        rows.push({ m, action: 'drop', why: 'Looks like the same result already on the kept player' });
        continue;
      }
      seen.set(key, m.id);
    }
    rows.push({ m, action: 'move', why: '' });
  }

  // The rest of what belongs to the duplicates
  const extras: MergePlan['extras'] = {};
  const grab = async (col: string, field: string) => {
    const out: { id: string; data: any }[] = [];
    for (const id of dupList) {
      try {
        const snap = await getDocs(query(collection(db, col), where(field, '==', id)));
        snap.docs.forEach((d) => out.push({ id: d.id, data: d.data() }));
      } catch {
        // Nothing for this player, or the rules do not let us list it: skip
      }
    }
    extras[col + ':' + field] = out;
    return out.length;
  };
  await Promise.all([
    grab('seasonJoins', 'gid'),
    grab('rewardRegs', 'gid'),
    grab('rewardJoins', 'gid'),
    grab('challengeApps', 'gid'),
    grab('pointAdjust', 'gid'),
    grab('specialBookings', 'gid'),
    grab('challengeTaps', 'from'),
    grab('challengeTaps', 'to'),
    grab('gameContacts', 'from'),
    grab('gameContacts', 'to'),
    grab('gamerHides', 'hider'),
    grab('gamerHides', 'blocked'),
    grab('gamerClaims', 'gid'),
    grab('gamerPhones', 'gid'),
    grab('credits', 'gid'),
  ]);
  return { keepId, keepName: String(k.name || ''), keepOwnerUid: String(k.ownerUid || ''), dups, rows, extras, credits: (extras['credits:gid'] || []).length };
}

/**
 * Merge players, step 2: do it. keepMatchIds are the matches (from the preview) to move onto the kept player; every other
 * match of the duplicates is deleted. Matches go first and the duplicate profiles last, so if something fails part-way the
 * duplicates still exist and the merge can simply be run again.
 */
export async function executeMerge(plan: MergePlan, keepMatchIds: string[]): Promise<{ moved: number; dropped: number }> {
  const { keepId, keepName, keepOwnerUid } = plan;
  const dupSet = new Set(plan.dups.map((d) => d.id));
  const keep = new Set(keepMatchIds);
  let moved = 0;
  let dropped = 0;

  // 1. Matches
  let batch = writeBatch(db);
  let n = 0;
  const flush = async () => {
    if (n > 0) await batch.commit();
    batch = writeBatch(db);
    n = 0;
  };
  for (const r of plan.rows) {
    const ref = doc(db, 'matches', r.m.id);
    const selfMatch = (dupSet.has(r.m.aUid) || r.m.aUid === keepId) && (dupSet.has(r.m.bUid) || r.m.bUid === keepId);
    if (!selfMatch && keep.has(r.m.id)) {
      const upd: any = {};
      if (dupSet.has(r.m.aUid)) {
        upd.aUid = keepId;
        upd.aName = keepName;
      }
      if (dupSet.has(r.m.bUid)) {
        upd.bUid = keepId;
        upd.bName = keepName;
      }
      if (dupSet.has(r.m.homeUid)) upd.homeUid = keepId;
      batch.update(ref, upd);
      moved++;
    } else {
      batch.delete(ref);
      dropped++;
    }
    n++;
    if (n >= 400) await flush();
  }
  await flush();

  // 2. Records with an id built from the player id: move to the kept player if it has none, otherwise drop the duplicate's
  const moveDoc = async (col: string, oldId: string, newId: string, data: any, patch: any) => {
    const target = doc(db, col, newId);
    const ex = await getDoc(target);
    if (!ex.exists()) await setDoc(target, { ...data, ...patch });
    await deleteDoc(doc(db, col, oldId));
    return ex;
  };
  for (const j of plan.extras['seasonJoins:gid'] || []) {
    const d = j.data;
    if (!d.seasonId) { await deleteDoc(doc(db, 'seasonJoins', j.id)); continue; }
    const ex = await moveDoc('seasonJoins', j.id, `${d.seasonId}_${keepId}`, d, { gid: keepId, ownerUid: keepOwnerUid });
    // The kept player takes the rules acceptance of the duplicate if it had not accepted yet
    if (ex.exists() && Number(d.rulesVersion || 0) > Number((ex.data() as any).rulesVersion || 0)) {
      await updateDoc(doc(db, 'seasonJoins', ex.id), { rulesVersion: d.rulesVersion, rulesAtMs: d.rulesAtMs || Date.now() });
    }
  }
  for (const j of plan.extras['rewardRegs:gid'] || []) {
    const d = j.data;
    if (!d.seasonId || !d.game) { await deleteDoc(doc(db, 'rewardRegs', j.id)); continue; }
    await moveDoc('rewardRegs', j.id, `${d.seasonId}_${keepId}_${d.game}`, d, { gid: keepId, ownerUid: keepOwnerUid });
  }
  for (const j of plan.extras['rewardJoins:gid'] || []) {
    const d = j.data;
    if (!d.weekKey) { await deleteDoc(doc(db, 'rewardJoins', j.id)); continue; }
    await moveDoc('rewardJoins', j.id, `${d.weekKey}_${keepId}`, d, { gid: keepId, ownerUid: keepOwnerUid });
  }
  for (const j of plan.extras['challengeApps:gid'] || []) {
    const d = j.data;
    if (!d.challengeId) { await deleteDoc(doc(db, 'challengeApps', j.id)); continue; }
    await moveDoc('challengeApps', j.id, `${d.challengeId}_${keepId}`, d, { gid: keepId, ownerUid: keepOwnerUid, name: keepName });
  }

  // 3. Point adjustments follow the player
  for (const a of plan.extras['pointAdjust:gid'] || []) {
    await updateDoc(doc(db, 'pointAdjust', a.id), { gid: keepId, ...(a.data.name ? { name: keepName } : {}) });
  }

  // 4. Taps, bookings, hides and claims of the duplicates are no longer needed
  const dropAll: [string, string][] = [
    ['specialBookings', 'gid'],
    ['challengeTaps', 'from'],
    ['challengeTaps', 'to'],
    ['gameContacts', 'from'],
    ['gameContacts', 'to'],
    ['gamerHides', 'hider'],
    ['gamerHides', 'blocked'],
    ['gamerClaims', 'gid'],
  ];
  for (const [col, field] of dropAll) {
    for (const x of plan.extras[`${col}:${field}`] || []) await deleteDoc(doc(db, col, x.id)).catch(() => {});
  }

  // 5. Every number the duplicates used now points to the kept player, so nobody can register them again as a new player
  const phoneDocs = new Set<string>((plan.extras['gamerPhones:gid'] || []).map((x) => x.id));
  for (const d of plan.dups) {
    phoneDocs.add(d.id);
    try {
      const c = await getDoc(doc(db, 'gamerContact', d.id));
      const p = c.exists() ? String((c.data() as any).phone || '') : '';
      if (p) phoneDocs.add(await gamerIdOf(p));
    } catch {
      // No number saved
    }
  }
  const now = Date.now();
  for (const key of phoneDocs) await setDoc(doc(db, 'gamerPhones', key), { gid: keepId, atMs: now, mergedAtMs: now }, { merge: true });

  // 6. The kept player takes the games of the duplicates too
  const keeper = await getDoc(doc(db, 'gamers', keepId));
  const have: string[] = Array.isArray((keeper.data() as any)?.games) ? (keeper.data() as any).games : [];
  const union = Array.from(new Set([...have, ...plan.dups.flatMap((d) => d.games)]));
  await updateDoc(doc(db, 'gamers', keepId), { ...(union.length !== have.length ? { games: union } : {}), updatedAtMs: now });

  // 7. The duplicate profiles go last
  for (const d of plan.dups) {
    await deleteDoc(doc(db, 'gamerSecret', d.id)).catch(() => {});
    await deleteDoc(doc(db, 'gamerContact', d.id)).catch(() => {});
    await deleteDoc(doc(db, 'gamers', d.id));
  }
  return { moved, dropped };
}

export async function setRewardBlocked(gid: string, game: string, on: boolean) {
  await updateDoc(doc(db, 'gamers', gid), { [`rewardBlocked.${game}`]: on });
}

/**
 * Schedule weekly rewards that live inside the league: each runs 7 days from the start (12:00AM Lagos) and its table is
 * counted from the same league matches. Weeks that already exist are left alone. Returns how many were created.
 */
export async function scheduleWeeks(a: { seasonId: string; game: string; firstStartMs: number; count: number; minPoints: number; creditValue: number }) {
  const count = Math.max(1, Math.min(12, Math.round(Number(a.count))));
  if (!Number.isFinite(a.firstStartMs) || a.firstStartMs < Date.now() - 6 * 3600000) throw new Error('Pick a start day that has not passed.');
  if (!(Number(a.minPoints) > 0) || !(Number(a.creditValue) > 0)) throw new Error('Minimum points and credit value must be numbers above zero.');
  let made = 0;
  for (let i = 0; i < count; i++) {
    const startMs = a.firstStartMs + i * WEEK_MS;
    const id = weekKeyOf(a.seasonId, a.game, startMs);
    const ref = doc(db, 'rewardWeeks', id);
    if ((await getDoc(ref)).exists()) continue;
    await setDoc(ref, {
      seasonId: a.seasonId,
      game: a.game,
      startMs,
      endMs: startMs + WEEK_MS,
      minPlayers: 0,
      minPoints: Number(a.minPoints),
      creditValue: Number(a.creditValue),
      status: 'scheduled',
      v: 2,
      createdAtMs: Date.now(),
    });
    made++;
  }
  return made;
}
/** Remove a week that has not started yet */
export async function removeWeek(id: string) {
  await deleteDoc(doc(db, 'rewardWeeks', id));
}

/** Add or remove points for one player. With a week, it only changes that week's table (and the season table too). */
export async function adjustPoints(a: { seasonId: string; weekKey: string; game: string; gid: string; name: string; pts: number; reason: string }) {
  const pts = Math.round(Number(a.pts));
  if (!Number.isFinite(pts) || pts === 0) throw new Error('Enter a number of points, like 3 or -3.');
  if (Math.abs(pts) > 100) throw new Error('That is too many points at once.');
  await addDoc(collection(db, 'pointAdjust'), { ...a, pts, reason: String(a.reason || '').slice(0, 200), atMs: Date.now() });
}

export async function voidCredit(id: string) {
  await updateDoc(doc(db, 'credits', id), { status: 'void', voidedAtMs: Date.now() });
}
/** Give a player a fresh credit for a week (after a settlement). It opens now, because the results are already settled, and lasts until the end of the semester. Also writes the public winner line for the game page. */
export async function issueCredit(week: any, gid: string, name: string, rank: number, phone: string, value: number) {
  const p = normalizePhone(phone || '');
  if (!p) throw new Error('No phone number saved for this player.');
  const pk = await phoneKey(p);
  const now = Date.now();
  const validFromMs = now;
  const id = `${week.id}_${gid}_m${now}`;
  const expiresAtMs = creditExpiryMs(validFromMs, await semesterEndFor(week.seasonId));
  await setDoc(doc(db, 'credits', id), {
    pk,
    gid,
    name,
    game: week.game,
    weekKey: week.id,
    seasonId: week.seasonId,
    rank,
    value: Number(value),
    issuedAtMs: now,
    validFromMs,
    expiresAtMs,
    status: 'active',
    usedOrderId: '',
    usedAtMs: 0,
    manual: true,
  });
  await setDoc(doc(db, 'creditIndex', pk), { ids: arrayUnion(id) }, { merge: true });
  // The public winner line on the game page (one per player per week)
  await setDoc(doc(db, 'gameWinners', `week_${week.id}_${gid}`), {
    kind: 'weekly',
    game: week.game,
    ref: week.id,
    gid,
    name,
    rank,
    value: Number(value),
    atMs: now,
  });
}

/** Does this phone number already have a Roomly account or order? (to catch a mistyped number before a credit is issued) */
export async function phoneHasRoomlyHistory(phone: string): Promise<boolean> {
  const p = normalizePhone(phone || '');
  if (!p) return false;
  try {
    const snap = await getDoc(doc(db, 'phones', await phoneKey(p)));
    return snap.exists();
  } catch {
    return false;
  }
}
/** Roomly credit by hand (a missed item, a mistake, an event). days = 0 means it never expires. Works like a Games credit at checkout. */
export async function issueAdminCredit(phone: string, value: number, reason: string, days: number) {
  const p = normalizePhone(phone || '');
  const amount = Math.round(Number(value));
  if (!p) throw new Error('Enter a valid phone number.');
  if (!Number.isFinite(amount) || amount < 50 || amount > 20000) throw new Error('Enter an amount between ₦50 and ₦20,000.');
  const d = Math.round(Number(days) || 0);
  if (d < 0 || d > 3650) throw new Error('Days valid must be 0 (no expiry) or up to 3650.');
  const pk = await phoneKey(p);
  const now = Date.now();
  const id = `admin_${now}_${Math.random().toString(36).slice(2, 6)}`;
  await setDoc(doc(db, 'credits', id), {
    pk,
    gid: '',
    name: '',
    game: '',
    weekKey: '',
    seasonId: '',
    kind: 'admin',
    reason: String(reason || 'Roomly credit').trim().slice(0, 120),
    rank: 0,
    value: amount,
    issuedAtMs: now,
    validFromMs: now,
    expiresAtMs: d > 0 ? now + d * 24 * HOUR : NO_EXPIRY_MS,
    noExpiry: d === 0,
    status: 'active',
    usedOrderId: '',
    usedAtMs: 0,
    manual: true,
  });
  await setDoc(doc(db, 'creditIndex', pk), { ids: arrayUnion(id) }, { merge: true });
  return id;
}

/** Put every registered player on the season. Their own games decide which tables they appear in.
 *  A player who already accepted the current rules in an earlier season keeps that acceptance (also fixed for players added earlier
 *  with the rules unticked). Everyone else ticks the rules on first open. */
export async function addAllToSeason(season: { id: string }, gamers: any[], _existing?: Set<string>) {
  const snap = await getDocs(collection(db, 'seasonJoins'));
  const accepted = new Set<string>();
  const here = new Map<string, any>();
  snap.docs.forEach((d) => {
    const j: any = { id: d.id, ...(d.data() as any) };
    if (j.seasonId === season.id) here.set(j.gid, j);
    else if (Number(j.rulesVersion || 0) >= RULES_VERSION) accepted.add(j.gid);
  });
  let added = 0;
  let carried = 0;
  let pending = 0;
  for (const g of gamers) {
    if (!g.ownerUid || g.banned || !(g.games || []).length) continue;
    const cur = here.get(g.id);
    if (cur) {
      if (Number(cur.rulesVersion || 0) >= RULES_VERSION) continue;
      if (accepted.has(g.id)) {
        await updateDoc(doc(db, 'seasonJoins', cur.id), { rulesVersion: RULES_VERSION, rulesAtMs: Date.now(), rulesCarriedOver: true });
        carried++;
      } else pending++;
      continue;
    }
    const carry = accepted.has(g.id);
    await setDoc(doc(db, 'seasonJoins', `${season.id}_${g.id}`), {
      seasonId: season.id,
      gid: g.id,
      ownerUid: g.ownerUid,
      name: g.name,
      off: {},
      rulesVersion: carry ? RULES_VERSION : 0,
      rulesAtMs: carry ? Date.now() : 0,
      ...(carry ? { rulesCarriedOver: true } : {}),
      joinedAtMs: Date.now(),
      addedByAdmin: true,
    });
    added++;
    if (carry) carried++;
    else pending++;
  }
  return { added, carried, pending };
}

/** Per-game reward settings. They apply from the next reward week. */
export async function saveGameSettings(game: string, cfg: { minPlayers: number; minPoints: number; creditValue: number }) {
  await setDoc(doc(db, 'settings', 'gamesConfig'), { perGame: { [game]: cfg } }, { merge: true });
}

/** Official WhatsApp group link (shown in Games and in the bell) */
export async function saveGroupLink(link: string) {
  const v = String(link || '').trim();
  if (v && !/^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\//i.test(v)) throw new Error('Paste the full WhatsApp group invite link, starting with https://chat.whatsapp.com/');
  await setDoc(doc(db, 'settings', 'gamesConfig'), { groupLink: v }, { merge: true });
}
/** How many games run a reward week at the same time (1 or 2) */
export async function saveSlots(n: number) {
  await setDoc(doc(db, 'settings', 'gamesConfig'), { slots: Number(n) === 2 ? 2 : 1 }, { merge: true });
}
/** Notice of the day: shows until the end of today (Lagos). Posting a new one replaces the old one. */
export async function postDailyNotice(text: string) {
  const t = String(text || '').trim().slice(0, 280);
  const now = Date.now();
  const LAGOS = 3600000;
  const endMs = (Math.floor((now + LAGOS) / 86400000) + 1) * 86400000 - LAGOS;
  await setDoc(doc(db, 'settings', 'gamesConfig'), { notice: t ? { text: t, atMs: now, endMs } : { text: '', atMs: now, endMs: 0 } }, { merge: true });
}

/* ------------------------------ Special 1v1 ------------------------------ */

/** Create a Special 1v1: one game, one special player (X), one day. Players see its card on that game's page. */
export async function createSpecialEvent(e: {
  seasonId: string;
  game: string;
  xId: string;
  xName: string;
  startMs: number;
  endMs: number;
  prizeChallenger: number;
  prizeX: number;
}) {
  if (!e.game || !e.xId) throw new Error('Pick the game and the special player.');
  if (!Number.isFinite(e.startMs) || !Number.isFinite(e.endMs) || e.endMs <= e.startMs) throw new Error('The end time must be after the start time.');
  const id = `sp_${e.game}_${e.startMs}`;
  await setDoc(doc(db, 'specialEvents', id), {
    ...e,
    prizeChallenger: Math.max(0, Math.round(Number(e.prizeChallenger) || 0)),
    prizeX: Math.max(0, Math.round(Number(e.prizeX) || 0)),
    needWins: 3,
    ofMatches: 5,
    status: 'on',
    createdAtMs: Date.now(),
  });
  return id;
}
/** Pause: stops new special matches and hides the Challenge button. Matches already logged stay. */
export async function setSpecialStatus(id: string, status: 'on' | 'paused') {
  await updateDoc(doc(db, 'specialEvents', id), { status });
}
/** Remove the event card. Matches already logged are not touched. */
export async function removeSpecialEvent(id: string) {
  await deleteDoc(doc(db, 'specialEvents', id));
}
/** The admin has checked the matches: publish the winner on the game page and close the event. */
export async function confirmSpecialWinner(
  event: any,
  result: { kind: 'challenger' | 'x'; gid: string; name: string; text: string; value: number }
) {
  const now = Date.now();
  await setDoc(doc(db, 'gameWinners', `special_${event.id}`), {
    kind: 'special',
    game: event.game,
    ref: event.id,
    gid: result.gid,
    name: result.name,
    winKind: result.kind,
    text: String(result.text || '').slice(0, 160),
    value: Number(result.value) || 0,
    atMs: now,
  });
  await updateDoc(doc(db, 'specialEvents', event.id), {
    status: 'done',
    winner: { kind: result.kind, gid: result.gid, name: result.name, atMs: now },
  });
}
/** Reopen an event that was closed by mistake: removes the published winner line. */
export async function reopenSpecial(event: any) {
  await deleteDoc(doc(db, 'gameWinners', `special_${event.id}`)).catch(() => {});
  await updateDoc(doc(db, 'specialEvents', event.id), { status: 'paused', winner: null });
}
export async function removeWinnerLine(id: string) {
  await deleteDoc(doc(db, 'gameWinners', id));
}
/** Credit for a Special 1v1 prize. Only the admin issues it, after checking the matches. Opens now and lasts until the end of the semester. */
export async function issueSpecialCredit(event: any, gid: string, name: string, phone: string, value: number, reason: string) {
  const p = normalizePhone(phone || '');
  if (!p) throw new Error('No phone number saved for this player.');
  const pk = await phoneKey(p);
  const now = Date.now();
  const id = `${event.id}_${gid}_m${now}`;
  const expiresAtMs = creditExpiryMs(now, await semesterEndFor(event.seasonId));
  await setDoc(doc(db, 'credits', id), {
    pk,
    gid,
    name,
    game: event.game,
    weekKey: event.id,
    seasonId: event.seasonId || '',
    kind: 'special',
    reason: String(reason || 'Special 1v1').slice(0, 120),
    rank: 0,
    value: Number(value),
    issuedAtMs: now,
    validFromMs: now,
    expiresAtMs,
    status: 'active',
    usedOrderId: '',
    usedAtMs: 0,
    manual: true,
  });
  await setDoc(doc(db, 'creditIndex', pk), { ids: arrayUnion(id) }, { merge: true });
}
export async function removeBooking(id: string) {
  await deleteDoc(doc(db, 'specialBookings', id));
}
/** Take back a points adjustment */
export async function undoAdjust(id: string) {
  await deleteDoc(doc(db, 'pointAdjust', id));
}
