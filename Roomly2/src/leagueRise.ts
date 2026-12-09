/**
 * League rank-up check. Reads the league once (not live), only for phones that already have a Games player,
 * and at most once every 2 hours, so it adds very few database reads.
 * The first check only saves the player's current places. After that, a better place in any game is saved as a "rise"
 * for the red bar on the home screen.
 */
import { knownHubUid, myGamer, subscribeGamers, playsGame, GAMES } from './hub.js';
import { subscribeSeasons, currentSeason, subscribeSeasonJoins, subscribeSeasonMatches, subscribePointAdjust } from './season';
import { computeRows } from './boardCore.js';

export type LeagueRise = { id: string; game: string; label: string; from: number; to: number; atMs: number };

const CHECK_KEY = 'roomly_league_check';
const RANKS_KEY = 'roomly_league_ranks';
const RISE_KEY = 'roomly_league_rise';
const EVENT = 'roomly-league-rise';
const EVERY_MS = 2 * 60 * 60 * 1000;
/** A phone with no Games player is not checked again for a day */
const NOT_A_GAMER_MS = 24 * 60 * 60 * 1000;

const read = (key: string, fallback: any) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '');
    return v ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: any) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked */
  }
};

/** First snapshot only, then stop listening */
const once = <T,>(subscribe: (cb: (v: T) => void) => () => void): Promise<T> =>
  new Promise((resolve) => {
    let un: (() => void) | null = null;
    let done = false;
    un = subscribe((v: T) => {
      if (done) return;
      done = true;
      resolve(v);
      setTimeout(() => un && un(), 0);
    });
  });

export const getRises = (): LeagueRise[] => {
  const list = read(RISE_KEY, []);
  return Array.isArray(list) ? list : [];
};
export const clearRises = (ids: string[]) => {
  write(RISE_KEY, getRises().filter((r) => !ids.includes(r.id)));
  window.dispatchEvent(new Event(EVENT));
};
export const onRises = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
};

let running = false;
export async function checkLeagueRise(): Promise<void> {
  if (running) return;
  const last = read(CHECK_KEY, { at: 0, gamer: true });
  if (Date.now() - Number(last.at || 0) < (last.gamer === false ? NOT_A_GAMER_MS : EVERY_MS)) return;
  running = true;
  try {
    const uid = await knownHubUid();
    if (!uid) {
      write(CHECK_KEY, { at: Date.now(), gamer: false });
      return;
    }
    const gamers: any[] = await once<any[]>(subscribeGamers);
    const me = myGamer(gamers, uid);
    if (!me) {
      write(CHECK_KEY, { at: Date.now(), gamer: false });
      return;
    }
    const seasons: any[] = await once<any[]>((cb) => subscribeSeasons(cb));
    const season = currentSeason(seasons as any, Date.now());
    if (!season) {
      write(CHECK_KEY, { at: Date.now(), gamer: true });
      return;
    }
    const [joins, adjusts, matches] = await Promise.all([
      once<any[]>((cb) => subscribeSeasonJoins(season.id, cb)),
      once<any[]>((cb) => subscribePointAdjust(season.id, cb)),
      once<any[]>((cb) => subscribeSeasonMatches(season.id, cb)),
    ]);
    const joined = new Set(joins.map((j: any) => j.gid));
    const saved = read(RANKS_KEY, null);
    const sameSeason = saved && saved.seasonId === season.id && saved.gid === me.id;
    const oldRanks: Record<string, number> = sameSeason ? saved.ranks || {} : {};
    const newRanks: Record<string, number> = {};
    const rises: LeagueRise[] = [];
    GAMES.forEach((g: { id: string; label: string }) => {
      if (!playsGame(me, g.id) || !joined.has(me.id)) return;
      const rows: any[] = computeRows(g.id, gamers, matches, { seasonId: season.id, joined, adjusts });
      const row = rows.find((r) => r.id === me.id);
      if (!row) return;
      const to = Number(row.rank) || 0;
      if (!to) return;
      newRanks[g.id] = to;
      const from = Number(oldRanks[g.id]) || 0;
      if (from && to < from && Number(row.pts) > 0) {
        rises.push({ id: `${season.id}_${g.id}_${to}_${Date.now()}`, game: g.id, label: g.label, from, to, atMs: Date.now() });
      }
    });
    write(RANKS_KEY, { seasonId: season.id, gid: me.id, ranks: newRanks });
    write(CHECK_KEY, { at: Date.now(), gamer: true });
    if (rises.length) {
      write(RISE_KEY, [...getRises(), ...rises].slice(-8));
      window.dispatchEvent(new Event(EVENT));
    }
  } catch {
    /* offline or blocked: try again next time */
  } finally {
    running = false;
  }
}
