import React, { useEffect, useMemo, useState } from 'react';
import { Trophy, Crown, Camera, Loader2, Users, Calendar, MessageCircle, Gamepad2, ChevronRight, ArrowLeft, Plus, Check, X, MapPin, Lock } from 'lucide-react';
import { HOSTELS, ROOMLY_GROUP_LINK } from '../config';
import {
  GAMES,
  isScored,
  gameLabel,
  playsGame,
  knownHubUid,
  hubUid,
  restoreGamerFromLogin,
  myGamer,
  subscribeGamers,
  registerGamer,
  myGamerPhone,
  getRecentOpponents,
  logResult,
  confirmMatch,
  disputeMatch,
  cancelMatch,
  addMatchProof,
  resultText,
  winnerOf,
  shareWinLink,
  inviteLink,
  gameInviteLink,
  subscribeTournaments,
  subscribeEntries,
  subscribeHubSettings,
  schoolsList,
  canonicalSchool,
  joinTournament,
  markEntryPaid,
  leaveTournament,
} from '../hub.js';
import { computeRows, matchCounts, matchRecorded, canDispute, canTakeBack, proofOf, weekPhase, lagosDay, DISPUTE_HOURS, AUTO_CONFIRM_HOURS, TAKEBACK_MINUTES, rewardConfigFor, rewardRegsFor, qualifiedAtMs, contestOf, lagosWeek, specialFor, weeklyWeekFor, capPairs, SPECIAL_MAX_PAIR, MAX_PAIR_LEAGUE_WEEK, MAX_PAIR_REWARD_WEEK } from '../boardCore.js';
import ProofThumb from './ProofThumb';
import {
  subscribeSeasons,
  currentSeason,
  upcomingSeason,
  subscribeSeasonJoins,
  subscribeRewardWeeks,
  subscribeRewardJoins,
  subscribeGamesConfig,
  subscribeHiddenFromMe,
  subscribePointAdjust,
  subscribeSeasonMatches,
  activeWeekFor,
  queuedWeek,
  isChallengeable,
  rulesAccepted,
  RULES_VERSION,
  setChallengeable,
  tapChallenge,
  refreshContact,
  subscribeSpecialEvents,
  subscribeSpecialBookings,
  subscribeGameWinners,
  joinSeason,
  acceptRules,
  registerReward,
  pairContext,
  leagueMainRulesFor,
  rewardRulesFor,
  rewardHeadlineFor,
  rewardShortRulesFor,
  type Season,
} from '../season';
import { RaceBars } from './RaceBars';
import { SeasonRulesCard, RewardIntro, GameRulesToggle, MainRulesDropdown, ChallengeTable, AnnouncementsCard, RulesBody, SpecialCard, WinnerCard, WeeklyBanner, SpecialStrip } from './SeasonGames';
import { HistoryButton } from './GamesHistory';
import { WeeklyWinnersButton, buildPastWeeks, type PastWeek } from './WeeklyHistory';
import { ChallengesSection, GreenBadge } from './Challenges';
import { subscribeChallenges, subscribeChallengeApps, viewChallenge, badgeCount, type Challenge, type ChallengeView } from '../challenges';

const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800';
const input =
  'w-full h-11 px-3 text-sm bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]/30';
const label = 'block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1';
const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString()}`;
const go = (url: string) => {
  window.location.href = url;
};
const ago = (ms: number) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 60) return m < 1 ? 'just now' : `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return h < 48 ? 'Yesterday' : `${Math.round(h / 24)} days ago`;
};
const countdown = (ms: number) => {
  const t = Math.max(0, ms);
  const d = Math.floor(t / 86400000);
  const h = Math.floor((t % 86400000) / 3600000);
  const m = Math.floor((t % 3600000) / 60000);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${m}m`;
};
const openDay = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** A WhatsApp link (?game= or ?match=) opens straight on that game */
const linkParams = (() => {
  try {
    const p = new URLSearchParams(window.location.search);
    return { game: p.get('game') || '', match: p.get('match') || '' };
  } catch {
    return { game: '', match: '' };
  }
})();

/* ================================================================== */

export const Gaming: React.FC<{ session: { name?: string; phone?: string; pin?: string }; /** Open straight on this game (from a Home tile) */ initialGame?: string }> = ({ session, initialGame }) => {
  const [game, setGame] = useState<string>(
    GAMES.some((g) => g.id === linkParams.game) ? linkParams.game : GAMES.some((g) => g.id === initialGame) ? String(initialGame) : ''
  );
  const [focusMatch, setFocusMatch] = useState(linkParams.match);
  const [uid, setUid] = useState('');
  const [gamers, setGamers] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>({});
  const [registering, setRegistering] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [joins, setJoins] = useState<any[]>([]);
  const [weeks, setWeeks] = useState<any[]>([]);
  const [rewardJoins, setRewardJoins] = useState<any[]>([]);
  const [adjusts, setAdjusts] = useState<any[]>([]);
  const [config, setConfig] = useState<any>({});
  const [hiddenFromMe, setHiddenFromMe] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'best' | 'special'>('best');
  const [specials, setSpecials] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [winners, setWinners] = useState<any[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [challengeApps, setChallengeApps] = useState<any[]>([]);

  useEffect(() => {
    knownHubUid().then(setUid);
    // Logged in to Roomly but this browser is not recognised as the player: take the profile back quietly
    if (session.phone && session.pin) {
      restoreGamerFromLogin(session.phone, session.pin).then((ok: boolean) => {
        if (ok) hubUid().then(setUid);
      });
    }
    if (linkParams.game || linkParams.match) {
      try {
        window.history.replaceState(null, '', window.location.pathname);
      } catch {}
    }
  }, []);
  useEffect(() => subscribeGamers(setGamers), []);
  useEffect(() => subscribeTournaments(setTournaments), []);
  useEffect(() => subscribeHubSettings(setSettings), []);
  useEffect(() => subscribeSeasons(setSeasons), []);
  useEffect(() => subscribeGamesConfig(setConfig), []);
  useEffect(() => subscribeSpecialEvents(setSpecials), []);
  useEffect(() => subscribeSpecialBookings(setBookings), []);
  useEffect(() => subscribeGameWinners(setWinners), []);
  useEffect(() => subscribeChallenges(setChallenges), []);
  useEffect(() => subscribeChallengeApps(setChallengeApps), []);
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);
  // A confirm link names the match: open its game
  useEffect(() => {
    if (!focusMatch || game) return;
    const m = matches.find((x) => x.id === focusMatch);
    if (m) setGame(m.game);
  }, [focusMatch, matches, game]);

  const me = myGamer(gamers, uid);
  const season = currentSeason(seasons, nowMs);
  const upcoming = upcomingSeason(seasons, nowMs);
  // The league's start date is the only date that opens results and challenges
  const opensAt = Number((season || upcoming)?.startMs || 0);
  const isOpen = Boolean(season);
  const target = season || upcoming;
  useEffect(() => subscribeSeasonJoins(target?.id || '', setJoins), [target?.id]);
  useEffect(() => subscribeRewardWeeks(season?.id || '', setWeeks), [season?.id]);
  useEffect(() => subscribeRewardJoins(season?.id || '', setRewardJoins), [season?.id]);
  useEffect(() => subscribePointAdjust(season?.id || '', setAdjusts), [season?.id]);
  useEffect(() => subscribeSeasonMatches(season?.id || '', setMatches), [season?.id]);
  useEffect(() => subscribeHiddenFromMe(me?.id || '', setHiddenFromMe), [me?.id]);
  const myJoin = me ? joins.find((j) => j.gid === me.id) || null : null;
  /** Challenges: each one worked out from the matches players already logged */
  const challengeViews: ChallengeView[] = useMemo(
    () => challenges.map((c) => viewChallenge(c, challengeApps, matches, gamers, nowMs)),
    [challenges, challengeApps, matches, gamers, Math.floor(nowMs / 30000)]
  );
  /** The green number per game: challenges the player can still join */
  const challengeBadges: Record<string, number> = useMemo(() => {
    const out: Record<string, number> = {};
    GAMES.forEach((g: { id: string }) => (out[g.id] = badgeCount(challengeViews, g.id, me ? me.id : null, nowMs)));
    return out;
  }, [challengeViews, me?.id, Math.floor(nowMs / 30000)]);
  useEffect(() => {
    if (me && target && myJoin) refreshContact(me, target, myJoin).catch(() => {});
  }, [me?.id, target?.id, myJoin?.rulesVersion]);

  /** The tables: players who joined the season and play the game. "ready" here means open to challenges. */
  const boards = useMemo(() => {
    const out: Record<string, any[]> = {};
    const joinById = new Map(joins.map((j) => [j.gid, j]));
    const joined = new Set(joins.map((j) => j.gid));
    GAMES.forEach((g: { id: string }) => {
      // Players are listed from the moment they join, even before the league starts (0 points)
      if (!target) {
        out[g.id] = [];
        return;
      }
      const w = activeWeekFor(weeks, g.id, nowMs);
      const rj = new Set(rewardJoins.filter((x) => x.game === g.id).map((x) => x.gid));
      out[g.id] = computeRows(g.id, gamers, matches, { seasonId: target.id, joined, adjusts }).map((r: any) => ({
        ...r,
        ready: isChallengeable(joinById.get(r.id), g.id, rj.has(r.id)),
        accepted: rulesAccepted(joinById.get(r.id)),
      }));
    });
    return out;
  }, [gamers, matches, target?.id, joins, weeks, rewardJoins, adjusts, nowMs]);

  /** The reward tables: only matches inside the running week, from zero, only players who joined that week */
  const rewardBoards = useMemo(() => {
    const out: Record<string, any[]> = {};
    GAMES.forEach((g: { id: string }) => {
      const w = activeWeekFor(weeks, g.id, nowMs);
      if (!season || !w) {
        out[g.id] = [];
        return;
      }
      const rj = new Set(rewardJoins.filter((x) => x.game === g.id).map((x) => x.gid));
      out[g.id] = computeRows(g.id, gamers, matches, { seasonId: season.id, joined: rj, fromMs: Number(w.startMs), toMs: Number(w.endMs), adjusts, weekKey: w.id, contest: 'reward' });
    });
    return out;
  }, [gamers, matches, season?.id, weeks, rewardJoins, adjusts, nowMs]);

  /** The weekly reward inside the league: points earned in the week from the same league matches, 2 per pair */
  const weeklyWeeks = useMemo(() => {
    const out: Record<string, any> = {};
    GAMES.forEach((g: { id: string }) => (out[g.id] = weeklyWeekFor(weeks, g.id, nowMs)));
    return out;
  }, [weeks, nowMs]);
  const weeklyBoards = useMemo(() => {
    const out: Record<string, any[]> = {};
    const joined = new Set(joins.map((j) => j.gid));
    GAMES.forEach((g: { id: string }) => {
      const w = weeklyWeeks[g.id];
      out[g.id] = season && w ? computeRows(g.id, gamers, matches, { seasonId: season.id, joined, fromMs: Number(w.startMs), toMs: Number(w.endMs), adjusts, weekKey: w.id, weeklyCap: true }) : [];
    });
    return out;
  }, [gamers, matches, joins, weeklyWeeks, season?.id, adjusts]);

  /** Finished weekly rewards of this season (this past week included), for the Weekly winners sheet */
  const pastWeeks: PastWeek[] = useMemo(
    () => (season ? buildPastWeeks({ weeks, gamers, matches, joins, rewardJoins, adjusts, config, seasonId: season.id, nowMs }) : []),
    [season?.id, weeks, gamers, matches, joins, rewardJoins, adjusts, config, Math.floor(nowMs / 60000)]
  );

  const [regGame, setRegGame] = useState('');
  const openRegister = () => {
    setRegGame('');
    setRegistering(true);
  };
  const openRewardRegister = (g: string) => {
    setRegGame(g);
    setRegistering(true);
  };

  /** Registered players (profiles), per game and overall. The tables list those who joined the season. */
  const counts: Counts = useMemo(() => {
    const byGame: Record<string, number> = {};
    GAMES.forEach((g: { id: string }) => (byGame[g.id] = gamers.filter((x) => playsGame(x, g.id)).length));
    return { all: gamers.filter((x) => GAMES.some((g: { id: string }) => playsGame(x, g.id))).length, byGame };
  }, [gamers]);
  /** Players registered for each game's reward contest (these count toward the players needed to start a reward week) */
  const acceptedCount = useMemo(() => {
    const out: Record<string, number> = {};
    GAMES.forEach((g: { id: string }) => (out[g.id] = rewardRegsFor(rewardJoins, gamers, g.id).length));
    return out;
  }, [gamers, rewardJoins]);
  /** Who has registered for each game's reward contest, in the order they joined */
  const rewardRegistered = useMemo(() => {
    const out: Record<string, { id: string; name: string; atMs: number }[]> = {};
    const byId = new Map(gamers.map((x: any) => [x.id, x]));
    GAMES.forEach((g: { id: string }) => {
      out[g.id] = rewardRegsFor(rewardJoins, gamers, g.id).map((r: any) => ({ id: r.gid, name: String((byId.get(r.gid) as any)?.name || r.name || 'Player'), atMs: Number(r.atMs || 0) }));
    });
    return out;
  }, [gamers, rewardJoins]);
  /** The exact moment each game reached its minimum registered players (decides the order of reward weeks) */
  const qualAt = useMemo(() => {
    const out: Record<string, number> = {};
    GAMES.forEach((g: { id: string }) => (out[g.id] = qualifiedAtMs(rewardJoins, gamers, g.id, rewardConfigFor(config, g.id).minPlayers)));
    return out;
  }, [rewardJoins, gamers, config]);
  const acceptedAll = joins.filter((j) => rulesAccepted(j)).length;

  const gameMatches = (g: string) => matches.filter((m) => m.game === g && season && m.seasonId === season.id);
  const rewardAcceptedFor = (g: string) => {
    const x = me ? rewardJoins.find((r) => r.gid === me.id && r.game !== g && Number(r.rulesVersion || 0) >= RULES_VERSION) : null;
    return x ? String(x.game) : '';
  };
  const rewardJoinedFor = (g: string) => {
    return Boolean(me && rewardJoins.some((x) => x.game === g && x.gid === me.id));
  };

  return (
    <div className="space-y-4">
      {game ? (
        <GamePage
          game={game}
          me={me}
          board={boards[game]}
          matches={gameMatches(game)}
          tournaments={tournaments.filter((t) => t.game === game && t.status !== 'cancelled')}
          isOpen={isOpen}
          opensAt={opensAt}
          nowMs={nowMs}
          focusMatch={focusMatch}
          onFocusDone={() => setFocusMatch('')}
          onBack={() => setGame('')}
          onRegister={openRegister}
          onRewardRegister={openRewardRegister}
          season={season}
          join={myJoin}
          week={weeklyWeeks[game] || null}
          weeklyRows={weeklyBoards[game] || []}
          otherWeek={queuedWeek(weeks, nowMs)}
          rewardRows={rewardBoards[game] || []}
          rewardJoined={rewardJoinedFor(game)}
          acceptedGame={rewardAcceptedFor(game)}
          config={rewardConfigFor(config, game)}
          hiddenFromMe={hiddenFromMe}
          mode={mode}
          onMode={setMode}
          registered={counts.byGame[game] || 0}
          acceptedCount={acceptedCount[game] || 0}
          rewardRegistered={rewardRegistered[game] || []}
          specials={specials}
          bookings={bookings}
          winners={winners}
          challengeViews={challengeViews}
          challengeBadge={challengeBadges[game] || 0}
        />
      ) : (
        <GamesHome
          me={me}
          pastWeeks={pastWeeks}
          isCustomer={Boolean(session.phone && session.pin)}
          boards={boards}
          isOpen={isOpen}
          opensAt={opensAt}
          nowMs={nowMs}
          onPick={setGame}
          onRegister={openRegister}
          season={season}
          upcoming={upcoming}
          join={myJoin}
          joinsCount={acceptedAll}
          weeks={weeks}
          rewardJoins={rewardJoins}
          config={config}
          mode={mode}
          onMode={setMode}
          rewardBoards={rewardBoards}
          counts={counts}
          acceptedCount={acceptedCount}
          qualAt={qualAt}
          challengeBadges={challengeBadges}
        />
      )}
      {registering && (
        <RegisterSheet
          me={me}
          season={target}
          session={session}
          schools={schoolsList(settings)}
          rewardGame={regGame}
          rewardCfg={regGame ? rewardConfigFor(config, regGame) : null}
          join={myJoin}
          onClose={() => setRegistering(false)}
          onSaved={() => {
            knownHubUid().then(setUid);
            setRegistering(false);
          }}
        />
      )}
    </div>
  );
};

/* ================================================================== */
/* Games home                                                          */
/* ================================================================== */

const ModeToggle: React.FC<{ mode: 'best' | 'special'; onMode: (m: 'best' | 'special') => void; badge?: number }> = ({ mode, onMode, badge = 0 }) => (
  <div>
    <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800">
      {([['best', 'Best in Caritas'], ['special', 'Challenges']] as ['best' | 'special', string][]).map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => onMode(id)}
          className={`h-11 rounded-xl text-sm font-bold cursor-pointer flex items-center justify-center gap-1.5 ${mode === id ? 'bg-white dark:bg-slate-950 text-[#0e9f55] shadow-sm' : 'text-slate-500'}`}
        >
          {label}
          {id === 'special' && <GreenBadge n={badge} />}
        </button>
      ))}
    </div>
  </div>
);

const Switch: React.FC<{ on: boolean }> = ({ on }) => (
  <span className={`w-11 h-6 rounded-full p-0.5 transition-colors ${on ? 'bg-[#0e9f55]' : 'bg-slate-300 dark:bg-slate-700'}`}>
    <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
  </span>
);

type Counts = { all: number; byGame: Record<string, number> };

const GamesHome: React.FC<{
  me: any;
  isCustomer?: boolean;
  boards: Record<string, any[]>;
  isOpen: boolean;
  opensAt: number;
  nowMs: number;
  onPick: (g: string) => void;
  onRegister: () => void;
  season: Season | null;
  upcoming: Season | null;
  join: any;
  joinsCount: number;
  weeks: any[];
  rewardJoins: any[];
  config: any;
  mode: 'best' | 'special';
  onMode: (m: 'best' | 'special') => void;
  rewardBoards: Record<string, any[]>;
  counts: Counts;
  acceptedCount: Record<string, number>;
  qualAt: Record<string, number>;
  challengeBadges?: Record<string, number>;
  pastWeeks?: PastWeek[];
}> = ({ pastWeeks = [], me, isCustomer = false, boards, isOpen, opensAt, nowMs, onPick, onRegister, season, upcoming, join, joinsCount, weeks, rewardJoins, config, mode, onMode, rewardBoards, counts, acceptedCount, qualAt, challengeBadges = {} }) => {
  const myGames = me ? GAMES.filter((g: { id: string }) => playsGame(me, g.id)) : [];
  const hasAccount = myGames.length > 0;
  const myBest = hasAccount
    ? myGames
        .map((g: { id: string; label: string }) => ({ g, row: boards[g.id].find((r) => r.id === me.id) }))
        .filter((x: any) => x.row)
        .sort((a: any, b: any) => a.row.rank - b.row.rank)[0]
    : null;
  const myReward = hasAccount
    ? myGames
        .map((g: { id: string; label: string }) => {
          const w = activeWeekFor(weeks, g.id, nowMs);
          const row = w && weekPhase(w, nowMs) === 'running' && rewardJoins.some((x) => x.game === g.id && x.gid === me.id) ? (rewardBoards[g.id] || []).find((r) => r.id === me.id) : null;
          return { g, row, min: w ? Number(w.minPoints) : 0 };
        })
        .filter((x: any) => x.row)
        .sort((a: any, b: any) => a.row.rank - b.row.rank)[0]
    : null;

  /** The highest league points any player has in a single game (not added up across games), and who holds them */
  const topAll = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; label: string; pts: number }>();
    let max = 0;
    GAMES.forEach((g: { id: string; label: string }) => {
      (boards[g.id] || []).forEach((r: any) => {
        const pts = Number(r.pts || 0);
        if (pts <= 0) return;
        if (pts > max) max = pts;
        const old = seen.get(r.id);
        if (!old || pts > old.pts) seen.set(r.id, { id: r.id, name: r.name, label: g.label, pts });
      });
    });
    const leaders = [...seen.values()].filter((x) => x.pts === max);
    return { max, leaders };
  }, [boards]);
  const myTopPts = me ? Math.max(0, ...GAMES.map((g: { id: string }) => Number((boards[g.id] || []).find((r: any) => r.id === me.id)?.pts || 0))) : 0;
  const iLead = Boolean(me && topAll.leaders.some((l) => l.id === me.id));
  const others = topAll.leaders.filter((l) => !me || l.id !== me.id);
  const nameCls = 'text-amber-200';
  const winsToBeat = Math.floor((topAll.max - myTopPts) / 3) + 1;
  let heroHead: React.ReactNode = 'Nobody has points yet. Win a match to take #1.';
  let heroSub = '';
  let heroSub2 = '';
  if (topAll.max > 0) {
    if (topAll.leaders.length === 1) {
      const l = topAll.leaders[0];
      heroSub = `${l.pts} pts in ${l.label}`;
      if (iLead) {
        heroHead = 'You are #1 overall. Defend it.';
      } else {
        heroHead = (
          <>
            #1 <span className={nameCls}>{l.name}</span> Overall
          </>
        );
        heroSub2 = myTopPts > 0 ? `Win ${winsToBeat} ${winsToBeat === 1 ? 'match' : 'matches'} to beat them` : 'Win a match to get on the board';
      }
    } else {
      heroSub = `${topAll.max} pts each`;
      if (iLead) {
        heroHead =
          others.length === 1 ? (
            <>
              You and <span className={nameCls}>{others[0].name}</span> share #1 overall
            </>
          ) : (
            <>You and {others.length} others share #1 overall</>
          );
        heroSub2 = 'Win a match to take #1 alone';
      } else {
        heroHead =
          topAll.leaders.length === 2 ? (
            <>
              <span className={nameCls}>{topAll.leaders[0].name}</span> and <span className={nameCls}>{topAll.leaders[1].name}</span> share #1 overall
            </>
          ) : (
            <>{topAll.leaders.length} players share #1 overall</>
          );
        heroSub2 = myTopPts > 0 ? `Win ${winsToBeat} ${winsToBeat === 1 ? 'match' : 'matches'} to beat them` : 'Win a match to get on the board';
      }
    }
  }

  /** Reward tab order: running, next, then games that are full in the order they filled, then the rest by players */
  const rewardOrder = useMemo(() => {
    const items = GAMES.map((g: { id: string; label: string }) => {
      const cfg = rewardConfigFor(config, g.id);
      const week = activeWeekFor(weeks, g.id, nowMs);
      const ph = week ? weekPhase(week, nowMs) : '';
      const at = qualAt[g.id] || 0;
      const lastEnd = weeks.filter((w) => w.game === g.id).reduce((m, w) => Math.max(m, Number(w.endMs)), 0);
      return { g, week: ph === 'running' || ph === 'scheduled' ? week : null, ph, qualified: Boolean(at), at, lastEnd, count: acceptedCount[g.id] || 0, waitPos: 0 };
    });
    const running = items.filter((x) => x.ph === 'running').sort((a, b) => Number(a.week.startMs) - Number(b.week.startMs));
    const next = items.filter((x) => x.ph === 'scheduled').sort((a, b) => Number(a.week.startMs) - Number(b.week.startMs));
    const waiting = items.filter((x) => !x.week && x.qualified).sort((a, b) => a.lastEnd - b.lastEnd || a.at - b.at);
    waiting.forEach((x, i) => (x.waitPos = next.length + running.length + i + 1));
    const filling = items.filter((x) => !x.week && !x.qualified).sort((a, b) => b.count - a.count);
    return [...running, ...next, ...waiting, ...filling];
  }, [config, weeks, qualAt, nowMs, acceptedCount]);

  return (
    <>
      {/* Summary: who you are in the league, and how you stand */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0e9f55] to-emerald-700 text-white p-5 shadow-lg shadow-emerald-900/20">
        <div className="absolute top-4 right-4 w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center">
          <Trophy className="w-6 h-6" />
        </div>
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-100">Roomly Caritas League</p>
        {hasAccount ? (
          <>
            <p className="mt-1 text-xs text-emerald-50/90">Playing as {me.name}</p>
            <h2 className="mt-0.5 text-2xl font-black tracking-tight pr-14">{heroHead}</h2>
            {heroSub && <p className="text-xs font-semibold text-emerald-50/90 mt-1">{heroSub}</p>}
            {heroSub2 && <p className="text-xs text-emerald-50/90 mt-0.5">{heroSub2}</p>}
            {!myBest && <p className="text-xs text-emerald-50/90 mt-1">Your own place appears once the season table has your first match.</p>}
          </>
        ) : (
          <>
            <h2 className="mt-1 text-2xl font-black tracking-tight">Best in Caritas</h2>
            <p className="text-xs text-emerald-50/90 mt-1">Your hostel. Your game. Your chance to lead.</p>
          </>
        )}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="px-3 py-2 rounded-xl bg-white/15">
            <p className="text-[10px] text-emerald-50/90">{myBest ? `Players in ${myBest.g.label}` : isOpen ? 'Challenges' : opensAt > 0 ? 'Challenges open in' : 'Challenges'}</p>
            <p className="text-lg font-black leading-tight">{myBest ? counts.byGame[myBest.g.id] || 0 : isOpen ? 'Open now' : opensAt > 0 ? countdown(opensAt - nowMs) : 'Soon'}</p>
          </div>
          <div className="px-3 py-2 rounded-xl bg-white/15">
            <p className="text-[10px] text-emerald-50/90">Players across all games</p>
            <p className="text-lg font-black leading-tight flex items-center gap-1.5">
              <Users className="w-4 h-4" /> {counts.all}
            </p>
          </div>
        </div>
        {myReward && (
          <div className="mt-2 px-3 py-2 rounded-xl bg-white/15 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] text-emerald-50/90">Weekly reward, {myReward.g.label}</p>
              <p className="text-sm font-black leading-tight">#{myReward.row.rank} with {myReward.row.pts} pts</p>
            </div>
            <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/20">{myReward.row.pts >= myReward.min ? 'Winning' : `Needs ${myReward.min - myReward.row.pts} more`}</span>
          </div>
        )}
        {!isOpen && opensAt > 0 && <p className="mt-3 text-[11px] text-emerald-50/90">Registration week. Challenges open {openDay(opensAt)}.</p>}
        {!me && <p className="mt-3 text-[11px] text-emerald-50/80">Registered before on another phone or browser? Tap Join and use the same number and PIN to get your profile back.</p>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={onRegister} className="h-11 rounded-xl bg-white text-[#0e9f55] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer">
            {hasAccount ? 'Edit profile' : <><Plus className="w-4 h-4" /> {isCustomer ? 'Join as a player' : 'Join'}</>}
          </button>
          <button type="button" onClick={() => go(inviteLink(me, opensAt))} className="h-11 rounded-xl bg-white/15 border border-white/30 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer">
            <MessageCircle className="w-4 h-4" /> Invite friends
          </button>
        </div>
        <button
          type="button"
          onClick={() => window.open(String(config?.groupLink || '') || ROOMLY_GROUP_LINK, '_blank', 'noopener')}
          className="mt-2 w-full h-11 rounded-xl bg-white/15 border border-white/30 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <MessageCircle className="w-4 h-4" /> Join Roomly updates on WhatsApp
        </button>
      </div>

      {true && (
        <>
          <SeasonRulesCard season={season} upcoming={upcoming} me={me} join={join} joinsCount={joinsCount} nowMs={nowMs} onRegister={onRegister} />

          <div className={`${card} p-4 space-y-2`}>
            <h3 className="text-base font-black text-slate-900 dark:text-white">Choose your game</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">Compete for the best in Caritas for the featured games below.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {GAMES.map((g: { id: string; label: string }) => {
              const b = boards[g.id];
              const leader = b.find((r) => r.crown);
              const mine = me && playsGame(me, g.id) ? b.find((r) => r.id === me.id) : null;
              const plays = Boolean(me && playsGame(me, g.id));
              return (
                <div key={g.id} className={`${card} p-3.5 hover:border-[#0e9f55]/50 transition-colors`}>
                  <button type="button" onClick={() => onPick(g.id)} className="w-full text-left cursor-pointer">
                  <div className="flex items-start justify-between">
                    <GameIcon game={g.id} />
                    <span className="flex items-center gap-1.5">
                      <GreenBadge n={challengeBadges[g.id] || 0} />
                      <ChevronRight className="w-4 h-4 text-slate-300" />
                    </span>
                  </div>
                  <p className="mt-3 text-sm font-black text-slate-900 dark:text-white">{g.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 flex items-center gap-1 truncate">
                    <Crown className="w-3 h-3 text-amber-500 shrink-0" />
                    <span className="truncate">{leader ? `Crown: ${leader.name}, ${leader.pts} pts` : 'Crown is empty'}</span>
                  </p>
                  {plays && (
                    <p className="mt-0.5 text-[11px] font-bold text-[#0e9f55] truncate">{mine ? `You: #${mine.rank} in Caritas` : 'You are registered'}</p>
                  )}
                  <p className="mt-2 text-[10px] text-slate-400">{playersText(counts.byGame[g.id] || 0, 'registered')}</p>
                </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      <AnnouncementsCard config={config} nowMs={nowMs} />
      <WeeklyWinnersButton weeks={pastWeeks} meId={me?.id} nowMs={nowMs} />
      <HistoryButton meId={me?.id} />
      <p className="text-center text-[10px] text-slate-400">Roomly is not affiliated with or endorsed by the makers of these games.</p>
    </>
  );
};

/** The game's own icon (public/images/games/<id>.webp). A game without one shows the gamepad instead. */
const GameIcon: React.FC<{ game: string; className?: string }> = ({ game, className = 'w-11 h-11 rounded-xl' }) => {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span className={`${className} shrink-0 bg-emerald-50 dark:bg-emerald-950/50 text-[#0e9f55] flex items-center justify-center`}>
        <Gamepad2 className="w-1/2 h-1/2" />
      </span>
    );
  return <img src={`/images/games/${game}.webp`} alt="" loading="lazy" onError={() => setFailed(true)} className={`${className} shrink-0 object-cover bg-slate-200 dark:bg-slate-800`} />;
};
const ordinal = (n: number) => `${n}${[, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;
const playersText = (n: number, adj = '') => `${n} ${adj ? adj + ' ' : ''}${n === 1 ? 'player' : 'players'}`;

/* ================================================================== */
/* Game page                                                           */
/* ================================================================== */

const GamePage: React.FC<{
  game: string;
  me: any;
  board: any[];
  matches: any[];
  tournaments: any[];
  isOpen: boolean;
  opensAt: number;
  nowMs: number;
  focusMatch: string;
  onFocusDone: () => void;
  onBack: () => void;
  onRegister: () => void;
  onRewardRegister: (g: string) => void;
  season: Season | null;
  join: any;
  week: any | null;
  otherWeek: any | null;
  rewardRows: any[];
  rewardJoined: boolean;
  acceptedGame: string;
  config: { minPlayers: number; minPoints: number; creditValue: number };
  hiddenFromMe: Set<string>;
  mode: 'best' | 'special';
  onMode: (m: 'best' | 'special') => void;
  weeklyRows?: any[];
  registered: number;
  acceptedCount: number;
  rewardRegistered?: { id: string; name: string; atMs: number }[];
  specials?: any[];
  bookings?: any[];
  winners?: any[];
  challengeViews?: ChallengeView[];
  challengeBadge?: number;
}> = ({ game, me, board, matches, tournaments, isOpen, opensAt, nowMs, focusMatch, onFocusDone, onBack, onRegister, onRewardRegister, season, join, week, otherWeek, rewardRows, rewardJoined, acceptedGame, config, hiddenFromMe, mode, onMode, registered, acceptedCount , rewardRegistered = [], specials = [], bookings = [], winners = [], weeklyRows = [], challengeViews = [], challengeBadge = 0}) => {
  const [logging, setLogging] = useState(false);
  const [busy, setBusy] = useState(false);
  const plays = playsGame(me, game);
  const accepted = rulesAccepted(join);
  const myRow = me ? board.find((r) => r.id === me.id) : null;
  const champ = board.find((r) => r.crown);
  const tiedTop = Boolean(champ && board[1] && board[1].pts === champ.pts);
  const best = mode === 'best';
  const weeklyPhase = week ? weekPhase(week, nowMs) : '';
  const weeklyMap = week ? new Map(weeklyRows.map((r: any) => [r.id, r])) : null;
  const [rulesMoved, setRulesMoved] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const canLog = Boolean(plays && accepted && season && isOpen);
  const toConfirm = me
    ? matches.filter((m) => m.bUid === me.id && m.status === 'pending' && canDispute(m, nowMs)).sort((a) => (a.id === focusMatch ? -1 : 0))
    : [];
  const mineOpen = me
    ? matches.filter((m) => (m.aUid === me.id || m.bUid === me.id) && (m.status === 'disputed' || canTakeBack(m, matches, me.id, nowMs)))
    : [];
  const recent = matches
    .filter((m) => matchCounts(m) && contestOf(m) === 'league')
    .sort((a, b) => (b.loggedAtMs || 0) - (a.loggedAtMs || 0))
    .slice(0, 8);
  const logLabel = !plays
    ? `Join ${gameLabel(game)} League`
    : !season
    ? 'No season is running yet'
    : !accepted
    ? 'Accept the league rules to log results'
    : !isOpen
    ? `Results open ${openDay(opensAt)}`
    : "I've played a match, log your result";
  const rulesNewMember = !accepted && !rulesMoved;
  const playChallengeOn = challengeViews.some(
    (v) => v.challenge.template === 'play' && (v.challenge.game === game || v.challenge.game === 'all') && ['upcoming', 'running'].includes(v.phase)
  );
  const logButton = (
    <button
      type="button"
      disabled={!canLog && !(season && !plays)}
      onClick={() => (!plays ? onRegister() : setLogging(true))}
      className="w-full h-12 rounded-2xl bg-[#0e9f55] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-400 disabled:cursor-default"
    >
      {canLog || !plays ? <Plus className="w-4 h-4" /> : <Lock className="w-4 h-4" />} {logLabel}
    </button>
  );

  return (
    <>
      {/* Header */}
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to games" className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <GameIcon game={game} className="w-10 h-10 rounded-xl" />
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#0e9f55]">Roomly Caritas League</p>
          <h2 className="text-xl font-black text-slate-900 dark:text-white leading-tight">{gameLabel(game)}</h2>
        </div>
      </div>

      <ModeToggle mode={mode} onMode={onMode} badge={challengeBadge} />

      {best ? (
        /* The leader, then where you stand, then your two buttons */
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0e9f55] to-emerald-700 text-white p-5">
          <div className="absolute top-4 right-4 w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center">
            <Trophy className="w-6 h-6" />
          </div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-100 flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5" /> Best in Caritas, {gameLabel(game)}
          </p>
          {champ ? (
            <>
              <h3 className="mt-1 text-2xl font-black pr-14 flex items-center gap-2">
                <span className="text-amber-300">#1</span> <span className="truncate">{champ.name}</span>
              </h3>
              <p className="text-xs text-emerald-50/90 mt-0.5">
                {tiedTop ? `Leading the ${gameLabel(game)} table. Beat them to take the crown.` : `The undisputed ${gameLabel(game)} player in Caritas.`}
              </p>
              <span className="mt-2 inline-block px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold">
                {champ.pts} pts{Number(champ.w) > 0 ? ` · ${champ.w} ${Number(champ.w) === 1 ? 'win' : 'wins'}` : ''}
              </span>
            </>
          ) : (
            <>
              <h3 className="mt-1 text-xl font-black">The crown is empty</h3>
              <p className="text-xs text-emerald-50/90 mt-0.5">{!season ? 'The race starts when a season begins.' : isOpen ? "Win the first match and it's yours." : `The race starts ${openDay(opensAt)}.`}</p>
            </>
          )}
          <div className="mt-4 pt-3 border-t border-white/20 space-y-2.5">
            {plays ? (
              myRow ? (
                champ && champ.id === me.id ? (
                  <>
                    <p className="text-sm font-bold">You hold the crown. Defend it.</p>
                    <p className="text-[11px] text-emerald-50/90">Tap any player to schedule a match and increase your gap.</p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold">
                      You are #{myRow.rank} in Caritas.{champ ? ` ${Math.max(0, champ.pts - myRow.pts)} ${Math.max(0, champ.pts - myRow.pts) === 1 ? 'point' : 'points'} to the crown.` : ''}
                    </p>
                    <p className="text-[11px] text-emerald-50/90">Tap any player in the table to schedule a match on WhatsApp.</p>
                  </>
                )
              ) : (
                <p className="text-sm font-bold">You are registered. Your place appears after your first match.</p>
              )
            ) : (
              <>
                <p className="text-sm font-bold">Think you can take the crown?</p>
                <p className="text-[11px] text-emerald-50/90">Free to join. League players schedule 1v1 matches on WhatsApp. Tap any player to challenge them.</p>
              </>
            )}
            <p className="text-[11px] text-emerald-50/90">{playersText(registered, 'registered')} in {gameLabel(game)}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onRegister} className="h-10 rounded-xl bg-white text-[#0e9f55] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer">
                {plays ? 'Edit profile' : <><Plus className="w-3.5 h-3.5" /> Join {gameLabel(game)} League</>}
              </button>
              <button
                type="button"
                onClick={() => go(gameInviteLink(game, plays && myRow ? myRow.rank : 0))}
                className="h-10 rounded-xl bg-white/15 border border-white/30 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" /> Invite friends
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Registration week */}
      {!isOpen && opensAt > 0 && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-900 dark:text-amber-200">
            <strong>Challenges open {openDay(opensAt)}</strong> (in {countdown(opensAt - nowMs)}). Join now and invite your rivals so they're on the table.
          </p>
        </div>
      )}

      {/* Results waiting for me */}
      {toConfirm.map((m) => (
        <ConfirmCard key={m.id} m={m} highlight={m.id === focusMatch} onDone={onFocusDone} nowMs={nowMs} />
      ))}
      {mineOpen.map((m) => (
        <MyOpenResult key={m.id} m={m} me={me} nowMs={nowMs} allowTakeBack={canTakeBack(m, matches, me.id, nowMs)} />
      ))}

      {/* New members read the main rules first. Once they tick or close them, the rules move below the table. */}
      {best && rulesNewMember && (
        <div className={`${card} p-3.5`}>
          <MainRulesDropdown title={`${gameLabel(game)} league rules`} lines={leagueMainRulesFor(game)} defaultOpen onToggle={(o) => !o && setRulesMoved(true)} />
        </div>
      )}

      {/* A player who has not accepted yet: the rules stay open and one tick accepts them (no second button) */}
      {best && me && season && !accepted && (
        <label className={`${card} p-3.5 flex items-start gap-2 cursor-pointer ${accepting ? 'opacity-60' : ''}`}>
          <input
            type="checkbox"
            checked={accepting}
            disabled={accepting}
            onChange={async () => {
              setAccepting(true);
              try {
                if (join) await acceptRules(join, season, me);
                else await joinSeason(season, me);
              } catch (e: any) {
                window.alert(e?.message || 'Could not save. Try again.');
                setAccepting(false);
              }
            }}
            className="mt-0.5 h-4 w-4 accent-[#0e9f55]"
          />
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">I have read the game rules and accept them. Other players can challenge me once I tick.</span>
        </label>
      )}

      {best ? (
        <>
          <SpecialStrip game={game} events={specials} nowMs={nowMs} onOpen={() => onMode('special')} />
          <WinnerCard game={game} winners={winners} nowMs={nowMs} />
        </>
      ) : (
        <>
          <WinnerCard game={game} winners={winners} nowMs={nowMs} />
          <ChallengesSection game={game} views={challengeViews} me={me} season={season} member={plays && accepted} isOpen={isOpen} nowMs={nowMs} onJoin={onRegister} action={{ label: logLabel, disabled: !canLog && !(season && !plays), join: !plays, onClick: () => (!plays ? onRegister() : setLogging(true)) }} />
          <SpecialCard game={game} events={specials} bookings={bookings} matches={matches} me={me} season={season} join={join} board={board} hiddenFromMe={hiddenFromMe} isOpen={isOpen} nowMs={nowMs} onJoin={onRegister} />
          {!specials.some((e: any) => e.game === game && e.status !== 'done' && nowMs < Number(e.endMs)) &&
            !challengeViews.some((v) => (v.challenge.game === game || v.challenge.game === 'all') && ['upcoming', 'running', 'closed', 'over'].includes(v.phase)) && (
              <div className={`${card} p-4 space-y-1`}>
                <p className="text-sm font-black text-slate-900 dark:text-white">No challenges for {gameLabel(game)} right now</p>
                <p className="text-xs text-slate-500">Roomly sets challenges with big food credit prizes, like winning 3 of 5 different players or beating a strong player. Watch this tab for a green number and the WhatsApp group.</p>
              </div>
            )}
        </>
      )}

      {/* Log a result. On the League tab it sits directly above the table (see below). On the Challenges tab the play challenge card carries this same button, so only one is shown. */}
      {!best && !playChallengeOn && logButton}

      {/* The table, with a Challenge button on every row */}
      {best && (
        <>
          <WeeklyBanner game={game} week={week} rows={weeklyRows} me={me} playersReady={board.filter((r: any) => r.ready).length || registered} nowMs={nowMs} onInvite={() => go(gameInviteLink(game, plays && myRow ? myRow.rank : 0))} />
          <RaceBars week={week} weeklyRows={weeklyRows} challengeViews={challengeViews} game={game} me={me} member={plays && accepted} nowMs={nowMs} />
          {logButton}
          <ChallengeTable
            game={game}
            rows={board}
            me={me}
            season={season}
            join={join}
            hiddenFromMe={hiddenFromMe}
            rewardRunning={false}
            isOpen={isOpen}
            matches={matches}
            weekly={weeklyMap}
            title={season ? `${season.name} Standing` : 'League standing'}
            note="The top player is the Best in Caritas. Tap a player to schedule a 1v1."
          />
        </>
      )}

      {best && !rulesNewMember && (
        <div className={`${card} p-3.5`}>
          <MainRulesDropdown title={`${gameLabel(game)} league rules`} lines={leagueMainRulesFor(game)} defaultOpen={false} />
        </div>
      )}

      {best && tournaments.length > 0 && (
        <div className={`${card} overflow-hidden`}>
          <p className="px-4 pt-3 text-sm font-black text-slate-900 dark:text-white">Tournaments ({tournaments.length})</p>
          <Tournaments list={tournaments} me={me} onRegister={onRegister} />
        </div>
      )}

      {/* Recent results */}
      {best && (
        <div className="space-y-2">
          <div className="flex items-end justify-between">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Recent results</h3>
            <span className="text-[11px] text-slate-400">Counting matches</span>
          </div>
          {recent.length === 0 ? (
            <div className={`${card} p-4 text-center text-xs text-slate-400`}>No results yet.</div>
          ) : (
            <div className={`${card} divide-y divide-slate-100 dark:divide-slate-800`}>
              {recent.map((m) => {
                const iWon = me && winnerOf(m) === me.id;
                return (
                  <div key={m.id} className="flex items-start gap-3 p-3">
                    <span className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                      <Check className={`w-4 h-4 ${matchRecorded(m, nowMs) ? 'text-[#0e9f55]' : 'text-slate-400'}`} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900 dark:text-white break-words">{resultText(m)}</p>
                      <p className="text-[11px] text-slate-400">
                        {ago(m.loggedAtMs)}
                        {matchRecorded(m, nowMs) ? ' · recorded' : ''}
                        {iWon && (
                          <>
                            {' · '}
                            <button type="button" onClick={() => go(shareWinLink(m, me.id, myRow?.rank))} className="font-bold text-[#0e9f55] cursor-pointer">
                              Share
                            </button>
                          </>
                        )}
                      </p>
                    </div>
                    {!m.status.startsWith('disp') && <ProofThumb url={proofOf(m)} size={40} />}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {logging && season && <LogResultSheet game={game} me={me} board={board} matches={matches} season={season} contest="league" weekKey="" weeklyWeek={week} onClose={() => setLogging(false)} />}
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

const DisputeForm: React.FC<{ m: any; onClose: () => void }> = ({ m, onClose }) => {
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30">
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className={input} placeholder="What was the real result?" />
      <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
        <Camera className="w-4 h-4 text-rose-600" />
        <span>{file ? file.name : 'Screenshot of the final score (recommended)'}</span>
        <input type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await disputeMatch(m, note, file);
              onClose();
            } catch (e: any) {
              window.alert(e?.message || 'Could not send.');
            }
            setBusy(false);
          }}
          className="flex-1 h-10 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          Send to Roomly
        </button>
        <button type="button" onClick={onClose} className="px-4 h-10 text-xs font-bold text-slate-500 cursor-pointer">
          Cancel
        </button>
      </div>
    </div>
  );
};

const ConfirmCard: React.FC<{ m: any; highlight: boolean; onDone: () => void; nowMs: number }> = ({ m, highlight, onDone, nowMs }) => {
  const [busy, setBusy] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const hoursLeft = Math.max(0, Math.ceil((AUTO_CONFIRM_HOURS * 3600000 - (nowMs - (m.loggedAtMs || 0))) / 3600000));
  return (
    <div className={`p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border ${highlight ? 'border-[#0e9f55]' : 'border-emerald-200 dark:border-emerald-900'} space-y-3`}>
      <div>
        <p className="text-[11px] text-slate-500">{m.aName} logged a result. It already counts. {hoursLeft > 0 ? `It is confirmed automatically in ${hoursLeft}h.` : 'It is confirmed.'} Report it within {DISPUTE_HOURS} hours if it is wrong.</p>
        <div className="flex items-center justify-between gap-3">
          <p className="text-base font-black text-slate-900 dark:text-white">{resultText(m)}</p>
          <ProofThumb url={proofOf(m)} size={52} />
        </div>
        {proofOf(m) && <p className="text-[11px] text-slate-400">Tap the screenshot to check the score.</p>}
      </div>
      {disputing ? (
        <DisputeForm m={m} onClose={() => setDisputing(false)} />
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await confirmMatch(m);
                onDone();
              } catch (e: any) {
                window.alert(e?.message || 'Could not confirm.');
              }
              setBusy(false);
            }}
            className="h-10 px-4 rounded-xl bg-[#0e9f55] text-white text-sm font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" /> Confirm
          </button>
          <button type="button" onClick={() => setDisputing(true)} className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
            That's not the result
          </button>
        </div>
      )}
    </div>
  );
};

/** My latest result for its first 10 minutes (Take it back), and any result that is disputed */
const MyOpenResult: React.FC<{ m: any; me: any; nowMs: number; allowTakeBack: boolean }> = ({ m, me, nowMs, allowTakeBack }) => {
  const [busy, setBusy] = useState(false);
  const iLogged = m.aUid === me.id;
  const minsLeft = Math.max(1, Math.ceil((TAKEBACK_MINUTES * 60000 - (nowMs - (m.loggedAtMs || 0))) / 60000));
  return (
    <div className={`${card} p-3.5 space-y-2`}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-slate-900 dark:text-white">{resultText(m)}</p>
        <ProofThumb url={iLogged ? m.proofA : m.proofB} size={44} />
      </div>
      <p className="text-[11px] text-slate-500">
        {m.status === 'disputed'
          ? 'Disputed. Roomly will check the screenshots and decide.'
          : `Counts now. ${m.bName} can confirm it or report it.`}
      </p>
      {m.status === 'pending' && iLogged && allowTakeBack && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await cancelMatch(m).catch(() => window.alert('Too late to take it back.'));
            setBusy(false);
          }}
          className="text-[11px] font-semibold text-slate-400 underline cursor-pointer"
        >
          Wrong score? Take it back ({minsLeft} min left)
        </button>
      )}
      {m.status === 'disputed' && (
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
          <Camera className="w-4 h-4 text-[#0e9f55]" />
          <span>{(iLogged ? m.proofA : m.proofB) ? 'Screenshot sent. Replace it' : 'Add a screenshot of the final score'}</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) addMatchProof(m, me.id, f).catch(() => window.alert('Could not upload.'));
            }}
          />
        </label>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Sheets                                                              */
/* ------------------------------------------------------------------ */

const Sheet: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60">
    <div className="absolute inset-0" onClick={onClose} />
    <div className="relative w-full max-w-[480px] max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl">
      <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
        <h3 className="text-base font-black text-slate-900 dark:text-white">{title}</h3>
        <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 space-y-4">{children}</div>
    </div>
  </div>
);

const RegisterSheet: React.FC<{ me: any; season: Season | null; session: { name?: string; phone?: string; pin?: string }; schools: string[]; rewardGame?: string; rewardCfg?: { minPlayers: number; minPoints: number; creditValue: number } | null; join?: any; onClose: () => void; onSaved: () => void }> = ({
  me,
  season,
  session,
  schools,
  rewardGame = '',
  rewardCfg = null,
  join = null,
  onClose,
  onSaved,
}) => {
  const [rulesRead, setRulesRead] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [name, setName] = useState(me?.name || session.name || '');
  const [hostel, setHostel] = useState(me?.hostel || '');
  const [school, setSchool] = useState<'caritas' | 'other' | 'guest'>(me?.school || 'caritas');
  const [schoolName, setSchoolName] = useState(me?.schoolName || '');
  // "Other school": pick from the list, or "My school isn't listed" and type it
  const [typingSchool, setTypingSchool] = useState(Boolean(me?.schoolName) && !schools.some((x) => canonicalSchool(me.schoolName, schools) === x));
  const [phone, setPhone] = useState(() => {
    try {
      return localStorage.getItem('roomly_gamer_phone') || session.phone || '';
    } catch {
      return session.phone || '';
    }
  });
  const [pin, setPin] = useState(session.pin || '');
  // A player already registered: show the number their profile really has (not the number this phone logged in with),
  // so saving a small edit never changes it by accident. Typing a different number moves this same player to it.
  const [savedPhone, setSavedPhone] = useState('');
  useEffect(() => {
    if (!me?.id) return;
    let live = true;
    myGamerPhone(me.id)
      .then((p: string) => {
        if (live && p) {
          setSavedPhone(p);
          setPhone(p);
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [me?.id]);
  const changingNumber = Boolean(me?.id && savedPhone && phone !== savedPhone);
  // A player who already has a profile but not this game: they join the game and its reward contest in one go
  const addingGame = Boolean(me && rewardGame && !(me.games || []).includes(rewardGame));
  const needsTick = Boolean(season && season.autoJoin !== false && (!me || addingGame));
  const [games, setGames] = useState<string[]>(addingGame ? [...(me.games || []), rewardGame] : me?.games || (rewardGame ? [rewardGame] : []));
  const [ids, setIds] = useState<Record<string, string>>(me?.ids || {});
  const [freeNote, setFreeNote] = useState(me?.freeNote || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toggle = (g: string) => setGames(games.includes(g) ? games.filter((x) => x !== g) : [...games, g]);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const auto = Boolean(season && season.autoJoin !== false);
      if (needsTick && !rulesRead) throw new Error('Tick the box to accept the game rules and join.');
      const created = await registerGamer({ meId: me?.id, name, school, schoolName: canonicalSchool(schoolName, schools), hostel, phone, pin, games, ids, freeNote });
      // A new player, or one adding this game, goes straight onto the season table (the rules tick is stored with the join)
      if (needsTick && auto && season) {
        if (!join) await joinSeason(season, created);
        else if (!rulesAccepted(join)) await acceptRules(join, season, created);
        if (rewardGame && (created.games || games).includes(rewardGame)) {
          await registerReward(season, created, { off: {}, rulesVersion: RULES_VERSION }, rewardGame, null);
        }
      }
      onSaved();
    } catch (e: any) {
      setError(e?.message || 'Could not save.');
    }
    setBusy(false);
  };

  return (
    <Sheet title={addingGame ? `Join ${gameLabel(rewardGame)}` : me ? 'Your player profile' : 'Join the Roomly Caritas League'} onClose={onClose}>
      <p className="text-xs text-slate-500">One profile for the games you play, tied to your Roomly account. Joining the league lets other league players message you on WhatsApp to challenge you.</p>
      <div>
        <label className={label}>Gamer name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={input} placeholder="e.g. Tobi" />
      </div>
      <div>
        <label className={label}>School</label>
        <div className="grid grid-cols-3 gap-1.5">
          {([
            ['caritas', 'Caritas'],
            ['other', 'Other school'],
            ['guest', 'Guest'],
          ] as const).map(([k, t]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSchool(k)}
              aria-pressed={school === k}
              className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                school === k ? 'bg-[#0e9f55] border-[#0e9f55] text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        {school === 'guest' && <p className="mt-1 text-[11px] text-slate-400">Not a student? You can still play and challenge anyone.</p>}
      </div>
      {school === 'other' && (
        <div>
          <label className={label}>Your school</label>
          <div className="grid grid-cols-2 gap-1.5">
            {schools.map((x) => (
              <button
                key={x}
                type="button"
                onClick={() => {
                  setSchoolName(x);
                  setTypingSchool(false);
                }}
                aria-pressed={!typingSchool && schoolName === x}
                className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer truncate ${
                  !typingSchool && schoolName === x ? 'bg-[#0e9f55] border-[#0e9f55] text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {x}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setTypingSchool(true);
                setSchoolName('');
              }}
              aria-pressed={typingSchool}
              className={`col-span-2 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                typingSchool ? 'bg-[#0e9f55] border-[#0e9f55] text-white' : 'border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400'
              }`}
            >
              My school isn't listed
            </button>
          </div>
          {typingSchool && (
            <input value={schoolName} onChange={(e) => setSchoolName(e.target.value)} maxLength={30} className={`${input} mt-2`} placeholder="Type your school's name" />
          )}
        </div>
      )}
      {school === 'caritas' && (
      <div>
        <label className={label}>Hostel</label>
        <select value={hostel} onChange={(e) => setHostel(e.target.value)} className={input}>
          <option value="">Choose your hostel</option>
          {HOSTELS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
          <option value="Lodge">Lodge</option>
        </select>
      </div>
      )}
      <div className="grid grid-cols-[1fr_110px] gap-2">
        <div>
          <label className={label}>Your WhatsApp number</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={11} className={input} placeholder="080..." />
        </div>
        <div>
          <label className={label}>Roomly PIN</label>
          <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} inputMode="numeric" type="password" maxLength={6} className={input} placeholder="4 digits" />
        </div>
      </div>
      {me?.id && (
        <p className={`-mt-2 text-[10px] ${changingNumber ? 'text-amber-600 font-semibold' : 'text-slate-400'}`}>
          {changingNumber
            ? 'You are changing your WhatsApp number. You keep your points, matches and history. Enter your Roomly PIN to confirm. You can change it once every 7 days.'
            : 'Need a different WhatsApp number? Type it here and save. You keep your points, matches and history.'}
        </p>
      )}
      <p className="-mt-2 text-[10px] text-slate-400">Use a number that is on WhatsApp. Roomly reaches you there about results and rewards. Same number and PIN you use at checkout. New to Roomly? Choose a 4-digit PIN now.</p>
      <div>
        <label className={label}>Which games do you play?</label>
        <div className="flex flex-wrap gap-2">
          {GAMES.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => toggle(g.id)}
              className={`h-10 px-4 rounded-full text-xs font-bold border cursor-pointer ${
                games.includes(g.id)
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-[#0e9f55] text-[#0e9f55]'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>
      {games.length > 0 && (
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 space-y-2.5">
          <p className="text-[11px] font-bold text-slate-500">Player ID is optional</p>
          {games.map((g) => (
            <div key={g}>
              <label className="block text-[11px] text-slate-500 mb-1">{gameLabel(g)} ID</label>
              <input value={ids[g] || ''} onChange={(e) => setIds({ ...ids, [g]: e.target.value })} maxLength={40} className={input} placeholder="Add ID if you use one" />
            </div>
          ))}
        </div>
      )}
      <div>
        <label className={label}>When are you usually free? (optional)</label>
        <input value={freeNote} onChange={(e) => setFreeNote(e.target.value)} maxLength={60} className={input} placeholder="e.g. Evenings after 8pm" />
      </div>
      {rewardGame && rewardCfg && needsTick && (
        <ul className="space-y-1.5 list-disc pl-5 marker:text-[#0e9f55]">
          {rewardRulesFor(rewardGame, rewardCfg).map((l, i) => (
            <li key={i} className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {l}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
      {needsTick && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <button type="button" onClick={() => setRulesOpen(!rulesOpen)} aria-expanded={rulesOpen} className="w-full px-3 py-2.5 flex items-center justify-between cursor-pointer">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Read the game rules{rewardGame ? ' and reward contest rules' : ''}</span>
            <span className="text-[11px] font-semibold text-[#0e9f55]">{rulesOpen ? 'Hide' : 'Show'}</span>
          </button>
          {rulesOpen && (
            <div className="px-3 pb-3">
              <RulesBody />
            </div>
          )}
        </div>
      )}
      {needsTick && (
        <label className="flex items-start gap-2 cursor-pointer">
          <input type="checkbox" checked={rulesRead} onChange={(e) => setRulesRead(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#0e9f55]" />
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Ticking this and joining accepts the game rules{rewardGame ? <> and the {gameLabel(rewardGame)} reward contest rules above</> : null}. You only do this once. It puts me on the {season?.name} table{rewardGame ? <> and in the {gameLabel(rewardGame)} reward contest</> : null}.
          </span>
        </label>
      )}
      <button type="button" disabled={busy || (needsTick && !rulesRead)} onClick={save} className="w-full h-12 rounded-2xl bg-[#0e9f55] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
        {busy && <Loader2 className="w-4 h-4 animate-spin" />} {addingGame ? `Join ${gameLabel(rewardGame)} League and reward contest` : me ? 'Save profile' : season && season.autoJoin !== false ? 'Join the league' : 'Save registration'}
      </button>
    </Sheet>
  );
};

const LogResultSheet: React.FC<{ game: string; me: any; board: any[]; matches: any[]; season: Season; contest: 'league' | 'reward'; weekKey: string; weeklyWeek?: any | null; onClose: () => void }> = ({ game, me, board, matches, season, contest, weekKey, weeklyWeek = null, onClose }) => {
  const [recentIds, setRecentIds] = useState<string[] | null>(null); // players challenged through Roomly in the last 3 days
  const [tapped, setTapped] = useState(0);
  const [challenging, setChallenging] = useState(false);
  const [opp, setOpp] = useState('');
  const [mine, setMine] = useState('');
  const [theirs, setTheirs] = useState('');
  const [kills, setKills] = useState('');
  const [damage, setDamage] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ctx, setCtx] = useState<{ challengerId: string } | null>(null);
  const scored = isScored(game);

  useEffect(() => {
    getRecentOpponents(me, game)
      .then((ids: string[]) => setRecentIds(ids))
      .catch(() => setRecentIds([]));
  }, [game]);
  useEffect(() => {
    setCtx(null);
    if (opp) pairContext(me, opp, game).then(setCtx).catch(() => setCtx(null));
  }, [opp, tapped]);
  // Everyone in the league, the players challenged in the last 3 days first
  const everyone = board.filter((r) => r.id !== me.id);
  const recentList = recentIds ? everyone.filter((r) => recentIds.includes(r.id)) : [];
  const otherList = recentIds ? everyone.filter((r) => !recentIds.includes(r.id)) : [];
  const needsChallenge = Boolean(opp && recentIds && !recentIds.includes(opp));

  const thisWeek = lagosWeek(Date.now());
  // On a Special 1v1 day, matches against the special player have their own limit (5 for the day)
  const sp = opp && contest === 'league' ? specialFor(game, me.id, opp, Date.now(), true) : null;
  const cap = sp ? SPECIAL_MAX_PAIR : contest === 'reward' ? MAX_PAIR_REWARD_WEEK : MAX_PAIR_LEAGUE_WEEK;
  const playedWeek = sp
    ? matches.filter(
        (m) =>
          matchCounts(m) &&
          contestOf(m) === 'league' &&
          ((m.aUid === me.id && m.bUid === opp) || (m.aUid === opp && m.bUid === me.id)) &&
          Number(m.loggedAtMs || 0) >= Number(sp.startMs) &&
          Number(m.loggedAtMs || 0) < Number(sp.endMs)
      ).length
    : opp
    ? matches.filter(
        (m) =>
          matchCounts(m) &&
          contestOf(m) === contest &&
          ((m.aUid === me.id && m.bUid === opp) || (m.aUid === opp && m.bUid === me.id)) &&
          (contest === 'reward' ? m.weekKey === weekKey : lagosWeek(m.loggedAtMs || 0) === thisWeek)
      ).length
    : 0;
  const o = board.find((r) => r.id === opp);
  /** The weekly reward counts only the first 2 matches per opponent inside the week. Everything else still counts in the league. */
  const weeklyRunning = Boolean(weeklyWeek && contest === 'league' && weekPhase(weeklyWeek, Date.now()) === 'running');
  const weeklyUsed =
    weeklyRunning && opp
      ? capPairs(
          matches.filter(
            (m) =>
              m.game === game &&
              matchCounts(m) &&
              contestOf(m) === 'league' &&
              ((m.aUid === me.id && m.bUid === opp) || (m.aUid === opp && m.bUid === me.id)) &&
              Number(m.loggedAtMs || 0) >= Number(weeklyWeek.startMs) &&
              Number(m.loggedAtMs || 0) < Number(weeklyWeek.endMs)
          ),
          String(weeklyWeek.id)
        ).length
      : 0;

  const submit = async () => {
    setError('');
    if (!o) return setError('Pick your opponent.');
    if (needsChallenge) return setError('Challenge this player on WhatsApp first.');
    if (playedWeek >= cap) return setError(`You have already logged ${cap} ${contest} matches against this player ${sp ? 'in this Special 1v1' : 'this week'}. More will not count.`);
    let a = 1;
    let b = 0;
    if (scored) {
      if (mine === '' || theirs === '') return setError('Enter both scores.');
      a = Number(mine);
      b = Number(theirs);
      if (a < b) return setError('Only the winner logs the result. Ask your opponent to log it.');
    }
    if (!file) return setError('Add a screenshot of the final score.');
    setBusy(true);
    try {
      const link = await logResult(game, me, o, a, b, file, {
        seasonId: season.id,
        kills: scored ? 0 : Number(kills) || 0,
        damage: scored ? 0 : Number(damage) || 0,
        homeUid: ctx?.challengerId === me.id ? o.id : me.id,
        contest,
        weekKey,
      });
      onClose();
      go(link);
    } catch (e: any) {
      setError(e?.message || 'Could not save.');
    }
    setBusy(false);
  };

  return (
    <Sheet title={`Log a ${gameLabel(game)} ${contest} win`} onClose={onClose}>
      {recentIds === null ? (
        <p className="text-sm text-slate-400">Loading...</p>
      ) : everyone.length === 0 ? (
        <p className="text-sm text-slate-500">No other player is in this league yet. Invite friends to join, then log your match.</p>
      ) : (
        <>
          <p className="text-[11px] text-slate-500">
            {contest === 'reward' ? 'This match counts in the reward table only, not the league.' : 'This match counts in the league standing only, not a reward week.'} Only the winner logs the result. If you lost, ask your opponent to log it. A screenshot of the final score is required.
          </p>
          <div>
            <label className={label}>Opponent</label>
            <select value={opp} onChange={(e) => setOpp(e.target.value)} className={input}>
              <option value="">Choose your opponent</option>
              {recentList.length > 0 && (
                <optgroup label="Challenged in the last 3 days">
                  {recentList.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} ({x.school === 'guest' ? 'Guest' : x.school === 'other' ? x.schoolName || 'Other school' : x.hostel})
                    </option>
                  ))}
                </optgroup>
              )}
              {otherList.length > 0 && (
                <optgroup label="Everyone in the league">
                  {otherList.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} ({x.school === 'guest' ? 'Guest' : x.school === 'other' ? x.schoolName || 'Other school' : x.hostel})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          {needsChallenge && o && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2">
              <p className="text-[11px] text-slate-700 dark:text-slate-200">You have not challenged {o.name} in the last 3 days. Send the usual WhatsApp challenge first, then come back here to log the result.</p>
              <button
                type="button"
                disabled={challenging}
                onClick={async () => {
                  setError('');
                  setChallenging(true);
                  try {
                    const link = await tapChallenge(game, me, o, season.id, weeklyRunning);
                    setRecentIds((ids) => [...(ids || []), o.id]);
                    setTapped((n) => n + 1);
                    go(link);
                  } catch (e: any) {
                    setError(e?.message || 'Could not open WhatsApp.');
                  }
                  setChallenging(false);
                }}
                className="w-full h-10 rounded-xl bg-[#0e9f55] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {challenging && <Loader2 className="w-4 h-4 animate-spin" />} Challenge {o.name} on WhatsApp
              </button>
            </div>
          )}
          {!needsChallenge && (
            <>
          {scored ? (
            <>
              {o && ctx && <p className="text-[11px] text-slate-500">Home team: {ctx.challengerId === me.id ? o.name : 'you'} (the player who was challenged).</p>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label}>Your goals</label>
                  <input value={mine} onChange={(e) => setMine(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" className={`${input} text-center text-lg font-black`} placeholder="0" />
                </div>
                <div>
                  <label className={label}>Their goals</label>
                  <input value={theirs} onChange={(e) => setTheirs(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" className={`${input} text-center text-lg font-black`} placeholder="0" />
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>Your kills</label>
                <input value={kills} onChange={(e) => setKills(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" className={`${input} text-center text-lg font-black`} placeholder="0" />
              </div>
              <div>
                <label className={label}>Your damage</label>
                <input value={damage} onChange={(e) => setDamage(e.target.value.replace(/\D/g, '').slice(0, 5))} inputMode="numeric" className={`${input} text-center text-lg font-black`} placeholder="0" />
              </div>
              <p className="col-span-2 text-[11px] text-slate-500">You are logging that you won this match.</p>
            </div>
          )}
          {playedWeek >= cap && <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">You already logged {cap} {contest} matches against this player this week. More will not count.</p>}
          {o && weeklyRunning && (
            <p className={`text-[11px] font-semibold ${weeklyUsed < MAX_PAIR_REWARD_WEEK ? 'text-[#0e9f55]' : 'text-amber-700 dark:text-amber-300'}`}>
              {weeklyUsed < MAX_PAIR_REWARD_WEEK
                ? `Counts in the league and in this week's reward points (${weeklyUsed + 1} of ${MAX_PAIR_REWARD_WEEK} with ${o.name}).`
                : `League only: the weekly limit of ${MAX_PAIR_REWARD_WEEK} with ${o.name} is already used. It still counts in the league.`}
            </p>
          )}
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
            <Camera className="w-4 h-4 text-[#0e9f55]" />
            <span>{file ? file.name : 'Screenshot of the final score (required)'}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
          <button type="button" disabled={busy} onClick={submit} className="w-full h-12 rounded-2xl bg-[#0e9f55] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Save to table and share
          </button>
          <p className="text-[11px] text-slate-400 text-center">It counts now. Your opponent can report it within {DISPUTE_HOURS} hours.</p>
            </>
          )}
        </>
      )}
    </Sheet>
  );
};

/* ------------------------------------------------------------------ */
/* Tournaments                                                         */
/* ------------------------------------------------------------------ */

const Tournaments: React.FC<{ list: any[]; me: any; onRegister: () => void }> = ({ list, me, onRegister }) => {
  const [account, setAccount] = useState<any>(null);
  useEffect(() => subscribeHubSettings((s: any) => setAccount(s?.tourneyAccount || null)), []);
  if (!list.length) return <p className="p-5 text-center text-xs text-slate-400">No tournament for this game yet. Watch this space.</p>;
  const order: Record<string, number> = { open: 0, closed: 1, done: 2 };
  const sorted = [...list].sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || (a.startAtMs || 0) - (b.startAtMs || 0));
  return (
    <div className="p-3 space-y-3">
      {sorted.map((t) => (
        <TournamentCard key={t.id} t={t} me={me} account={account} onRegister={onRegister} />
      ))}
    </div>
  );
};

const TournamentCard: React.FC<{ t: any; me: any; account: any; onRegister: () => void }> = ({ t, me, account, onRegister }) => {
  const [entries, setEntries] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => subscribeEntries(t.id, setEntries), [t.id]);
  const mine = me ? entries.find((e) => e.id === me.id) : null;
  const confirmed = entries.filter((e) => e.confirmed);
  const full = entries.length >= t.slots;
  const fee = Number(t.fee) || 0;
  const pct = Math.min(100, Math.round((entries.length / Math.max(1, t.slots)) * 100));
  const run = async (fn: () => Promise<any>) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e: any) {
      setErr(e?.message || 'Could not save.');
    }
    setBusy(false);
  };

  return (
    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-black text-slate-900 dark:text-white">{t.title}</p>
          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
            <Calendar className="w-3 h-3" />
            {new Date(t.startAtMs).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
            {t.format ? ` · ${t.format}` : ''}
          </p>
        </div>
        <span className="shrink-0 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[10px] font-bold text-[#0e9f55]">
          {fee ? `${naira(fee)} entry` : 'Free entry'}
        </span>
      </div>

      {t.status === 'done' && t.results ? (
        <div className="text-xs space-y-0.5 text-slate-700 dark:text-slate-200">
          {t.results.first?.name && <p><strong>1st:</strong> {t.results.first.name}</p>}
          {t.results.second?.name && <p><strong>2nd:</strong> {t.results.second.name}</p>}
          {t.results.third?.name && <p><strong>3rd:</strong> {t.results.third.name}</p>}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500">
              {entries.length}/{t.slots} slots filled
            </span>
            {t.prizeText && <span className="font-bold text-slate-700 dark:text-slate-200 truncate ml-2">Prize: {t.prizeText.split('\n')[0]}</span>}
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-[#0e9f55] rounded-full" style={{ width: `${pct}%` }} />
          </div>
        </>
      )}

      {t.prizeText && t.prizeText.includes('\n') && <p className="text-[11px] text-slate-500 whitespace-pre-line">{t.prizeText}</p>}
      {t.bracketText && <p className="text-[11px] text-slate-500 whitespace-pre-line border-t border-slate-100 dark:border-slate-800 pt-2">{t.bracketText}</p>}

      {t.status === 'open' && !mine && (
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-slate-400">{full ? 'Full' : `${t.slots - entries.length} slots left`}</span>
          {!me || !playsGame(me, t.game) ? (
            <button type="button" onClick={onRegister} className="h-10 px-4 rounded-xl bg-[#0e9f55] text-white text-xs font-bold cursor-pointer">
              {me ? `Add ${gameLabel(t.game)}` : 'Join to enter'}
            </button>
          ) : (
            <button type="button" disabled={busy || full} onClick={() => run(() => joinTournament(t, me))} className="h-10 px-5 rounded-xl bg-[#0e9f55] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
              Join
            </button>
          )}
        </div>
      )}
      {mine && !mine.confirmed && fee > 0 && (
        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 space-y-2 text-xs">
          {account?.number ? (
            <>
              <p className="text-blue-900 dark:text-blue-200">
                Send <strong>{naira(fee)}</strong> to {account.bank} <strong>{account.number}</strong> ({account.name}), then tap below.
              </p>
              {mine.paid ? (
                <p className="font-bold text-blue-900 dark:text-blue-200">Payment sent. Waiting for Roomly to confirm.</p>
              ) : (
                <button type="button" disabled={busy} onClick={() => run(() => markEntryPaid(t.id, me.id))} className="w-full h-10 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer">
                  I've paid
                </button>
              )}
            </>
          ) : (
            <p className="text-blue-900 dark:text-blue-200">Payment details will show here soon. Your slot is held.</p>
          )}
          {!mine.paid && (
            <button type="button" disabled={busy} onClick={() => run(() => leaveTournament(t.id, me.id))} className="text-rose-600 font-bold cursor-pointer">
              Leave
            </button>
          )}
        </div>
      )}
      {mine?.confirmed && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
          <p className="font-bold">You're in. Good luck!</p>
          {t.whatsapp && (
            <a href={t.whatsapp} target="_blank" rel="noreferrer" className="font-bold text-[#0e9f55] underline">
              Join the players' WhatsApp group
            </a>
          )}
        </div>
      )}
      {err && <p className="text-xs font-semibold text-rose-600">{err}</p>}
      {confirmed.length > 0 && (
        <details className="text-[11px]">
          <summary className="font-bold text-slate-600 dark:text-slate-300 cursor-pointer">Confirmed players ({confirmed.length})</summary>
          <p className="mt-1 text-slate-500 leading-relaxed">{confirmed.map((e) => e.name).join(' · ')}</p>
        </details>
      )}
      <details className="text-[10px] text-slate-500">
        <summary className="font-bold cursor-pointer">Rules</summary>
        <ul className="mt-1 space-y-0.5 list-disc pl-4">
          <li>Both players screenshot the final score.</li>
          <li>Each round has a deadline. A no-show loses the match.</li>
          <li>The host's decision is final.</li>
          <li>If the slots aren't full by the start, everyone gets a full refund within 24 hours.</li>
          <li>Skill only. No side bets on matches.</li>
        </ul>
      </details>
    </div>
  );
};
