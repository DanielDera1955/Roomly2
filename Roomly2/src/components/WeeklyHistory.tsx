import React, { useMemo, useState } from 'react';
import { Trophy, X, Crown, ChevronDown, ChevronUp } from 'lucide-react';
import { GAMES, gameLabel } from '../hub.js';
import { computeRows, isV2Week, rewardConfigFor, creditState, DISPUTE_HOURS } from '../boardCore.js';

const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800';
const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString()}`;
const LAGOS = 'Africa/Lagos';
const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: LAGOS });
const whenOf = (ms: number) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: LAGOS });
const range = (w: { startMs: number; endMs: number }) => `${dayOf(w.startMs)} to ${dayOf(w.endMs - 1)}`;

export type WeekRow = { rank: number; id: string; name: string; pts: number; blocked: boolean };
export type PastWeek = {
  id: string;
  game: string;
  startMs: number;
  endMs: number;
  min: number;
  value: number;
  /** Until this moment a result can still change (dispute window after the week closes) */
  finalAtMs: number;
  /** Top 3 who reached the minimum points and are allowed rewards */
  winners: WeekRow[];
  /** Everyone else in the top 5 with points, with how far they were */
  close: (WeekRow & { note: string })[];
  /** Top 5 with points, for the admin */
  top5: WeekRow[];
};

/**
 * Every finished weekly reward of the current season, newest first. Worked out from the matches and point changes the app
 * already holds (the same way the admin review does), so nothing is stored and older weeks appear too.
 */
export function buildPastWeeks(a: { weeks: any[]; gamers: any[]; matches: any[]; joins: any[]; rewardJoins: any[]; adjusts: any[]; config: any; seasonId: string; nowMs: number }): PastWeek[] {
  if (!a.seasonId) return [];
  const seasonJoined = new Set(a.joins.map((j: any) => j.gid));
  const byId = new Map(a.gamers.map((g: any) => [g.id, g]));
  const out: PastWeek[] = [];
  a.weeks
    .filter((w: any) => Number(w.endMs) <= a.nowMs)
    .forEach((w: any) => {
      const v2 = isV2Week(w);
      const joined = v2 ? seasonJoined : new Set(a.rewardJoins.filter((r: any) => r.game === w.game).map((r: any) => r.gid));
      const base = v2
        ? { seasonId: a.seasonId, joined, fromMs: Number(w.startMs), toMs: Number(w.endMs), weekKey: w.id, weeklyCap: true }
        : { seasonId: a.seasonId, contest: 'reward', joined, fromMs: Number(w.startMs), toMs: Number(w.endMs), weekKey: w.id };
      const table: any[] = computeRows(w.game, a.gamers, a.matches, { ...base, adjusts: a.adjusts });
      const min = Number(w.minPoints) || rewardConfigFor(a.config, w.game).minPoints;
      const blocked = (id: string) => Boolean((byId.get(id) as any)?.rewardBlocked?.[w.game]);
      const row = (r: any): WeekRow => ({ rank: r.rank, id: r.id, name: r.name, pts: Number(r.pts) || 0, blocked: blocked(r.id) });
      const top5 = table.filter((r) => r.pts > 0).slice(0, 5).map(row);
      const winners = table.slice(0, 3).filter((r) => r.pts >= min && r.pts > 0 && !blocked(r.id)).map(row);
      const winIds = new Set(winners.map((x) => x.id));
      const third = Number(table[2]?.pts) || 0;
      const close = top5
        .filter((r) => !winIds.has(r.id) && !r.blocked)
        .map((r) => ({
          ...r,
          note: r.rank <= 3 ? `${Math.max(0, min - r.pts)} pts short of the ${min} needed` : third - r.pts <= 0 ? 'level with 3rd place' : `${third - r.pts} ${third - r.pts === 1 ? 'pt' : 'pts'} behind 3rd`,
        }));
      out.push({
        id: w.id,
        game: w.game,
        startMs: Number(w.startMs),
        endMs: Number(w.endMs),
        min,
        value: Number(w.creditValue) || rewardConfigFor(a.config, w.game).creditValue,
        finalAtMs: Number(w.endMs) + DISPUTE_HOURS * 3600000,
        winners,
        close,
        top5,
      });
    });
  return out.sort((x, y) => y.endMs - x.endMs || String(x.game).localeCompare(String(y.game)));
}

const medal = (rank: number) => (rank === 1 ? 'bg-amber-400 text-amber-950' : rank === 2 ? 'bg-slate-300 text-slate-800' : rank === 3 ? 'bg-orange-300 text-orange-950' : 'bg-slate-100 dark:bg-slate-800 text-slate-500');

/* ------------------------------ public: Games home ------------------------------ */

export const WeeklyWinnersButton: React.FC<{ weeks: PastWeek[]; meId?: string; nowMs: number }> = ({ weeks, meId, nowMs }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${card} w-full p-3.5 flex items-center gap-3 text-left cursor-pointer hover:border-[#0e9f55]/50`}>
        <span className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/40 flex items-center justify-center text-amber-600">
          <Trophy className="w-5 h-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black text-slate-900 dark:text-white">Weekly winners</span>
          <span className="block text-[11px] text-slate-500">Who won each reward week, and who came close</span>
        </span>
      </button>
      {open && <WeeklyWinnersSheet weeks={weeks} meId={meId} nowMs={nowMs} onClose={() => setOpen(false)} />}
    </>
  );
};

const WeeklyWinnersSheet: React.FC<{ weeks: PastWeek[]; meId?: string; nowMs: number; onClose: () => void }> = ({ weeks, meId, nowMs, onClose }) => {
  const [game, setGame] = useState('all');
  const games = useMemo(() => GAMES.filter((g: { id: string }) => weeks.some((w) => w.game === g.id)), [weeks]);
  const list = game === 'all' ? weeks : weeks.filter((w) => w.game === game);
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative w-full max-w-[480px] max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-5 py-4 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-base font-black text-slate-900 dark:text-white">Weekly winners</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          {weeks.length === 0 ? (
            <p className="text-sm text-slate-500">No reward week has finished yet. Winners show here as soon as a week ends.</p>
          ) : (
            <>
              {games.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {[{ id: 'all', label: 'All' }, ...games].map((g: { id: string; label: string }) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGame(g.id)}
                      className={`shrink-0 px-3 h-8 rounded-full text-xs font-bold cursor-pointer ${game === g.id ? 'bg-[#0e9f55] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              )}
              {list.map((w) => {
                const provisional = nowMs < w.finalAtMs;
                return (
                  <div key={w.id} className={`${card} p-4 space-y-3`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-black text-slate-900 dark:text-white">{gameLabel(w.game)}</p>
                        <p className="text-[11px] text-slate-500">{range(w)}</p>
                      </div>
                      <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${provisional ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300' : 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'}`}>
                        {provisional ? 'Provisional' : 'Final'}
                      </span>
                    </div>
                    {provisional && <p className="text-[11px] text-amber-700 dark:text-amber-300">Results can still change until {whenOf(w.finalAtMs)}.</p>}
                    <p className="text-[11px] text-slate-500">Top 3 with at least {w.min} pts win a {naira(w.value)} food credit.</p>
                    {w.winners.length === 0 ? (
                      <p className="text-xs text-slate-600 dark:text-slate-300">Nobody reached {w.min} points this week.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {w.winners.map((r) => (
                          <div key={r.id} className="flex items-center gap-2.5">
                            <span className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center ${medal(r.rank)}`}>{r.rank}</span>
                            <span className="min-w-0 flex-1 text-sm font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                              {r.rank === 1 && <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                              {r.name}
                              {meId === r.id && <span className="text-[10px] font-bold text-[#0e9f55]">You</span>}
                            </span>
                            <span className="text-xs font-black tabular-nums text-slate-700 dark:text-slate-200">{r.pts} pts</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {w.close.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                        <p className="text-[11px] font-bold text-slate-500">Came close</p>
                        {w.close.map((r) => (
                          <div key={r.id} className="flex items-center gap-2.5">
                            <span className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center ${medal(r.rank > 3 ? 0 : r.rank)}`}>{r.rank}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {r.name}
                                {meId === r.id && <span className="ml-1 text-[10px] font-bold text-[#0e9f55]">You</span>}
                              </span>
                              <span className="block text-[11px] text-slate-500">{r.note}</span>
                            </span>
                            <span className="text-xs font-bold tabular-nums text-slate-600 dark:text-slate-300">{r.pts} pts</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/* ------------------------------ admin: Weeks tab ------------------------------ */

const STATE_LABEL: Record<string, string> = { locked: 'Credit issued, opens soon', active: 'Credit issued, usable', used: 'Credit used', expired: 'Credit expired', void: 'Credit cancelled' };

/** Past weekly rewards for the admin: every finished week with its top 3 (credit status) and 4th and 5th */
export const PastRewards: React.FC<{ weeks: PastWeek[]; credits: any[]; nowMs: number }> = ({ weeks, credits, nowMs }) => {
  const [open, setOpen] = useState(false);
  const [game, setGame] = useState('all');
  const list = game === 'all' ? weeks : weeks.filter((w) => w.game === game);
  return (
    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between gap-2 cursor-pointer">
        <span className="text-xs font-bold text-slate-900 dark:text-white">Past rewards ({weeks.length})</span>
        {open ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
      </button>
      {open && (
        <div className="space-y-3">
          <select value={game} onChange={(e) => setGame(e.target.value)} className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-700">
            <option value="all">All games</option>
            {GAMES.map((g: { id: string; label: string }) => (
              <option key={g.id} value={g.id}>{g.label}</option>
            ))}
          </select>
          {list.length === 0 && <p className="text-[11px] text-slate-500">No finished weekly reward yet.</p>}
          {list.map((w) => (
            <div key={w.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {gameLabel(w.game)}: {range(w)}
                <span className="font-normal text-slate-500"> · minimum {w.min} pts, credit {naira(w.value)}{nowMs < w.finalAtMs ? ' · still in dispute window' : ''}</span>
              </p>
              {w.top5.length === 0 && <p className="text-[11px] text-slate-500">Nobody scored this week.</p>}
              {w.top5.map((r) => {
                const cr = credits.filter((c: any) => c.weekKey === w.id && c.gid === r.id);
                const live = cr.filter((c: any) => c.status !== 'void');
                const status =
                  r.rank > 3
                    ? ''
                    : live.length
                    ? live.map((c: any) => STATE_LABEL[creditState(c, nowMs)] || c.status).join(', ')
                    : cr.length
                    ? STATE_LABEL.void
                    : r.blocked
                    ? 'Blocked from rewards'
                    : r.pts < w.min
                    ? 'Below the minimum points'
                    : 'No credit issued yet';
                return (
                  <p key={r.id} className="text-[11px] text-slate-700 dark:text-slate-200">
                    <span className="font-bold">#{r.rank} {r.name}</span> {r.pts} pts{status ? <span className="text-slate-500">, {status}</span> : ''}
                  </p>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
