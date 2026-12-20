import React, { useEffect, useRef, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { playChime } from '../sound';
import { holidayActiveNow } from '../holiday';
import { getRises, clearRises, onRises, checkLeagueRise, type LeagueRise } from '../leagueRise';

/** Same colour as the arrival bar */
const BAR_COLOR = 'bg-rose-600';

// Phones only allow sound after one touch of the page; remember if that has happened
let touched = false;
if (typeof window !== 'undefined') {
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, () => (touched = true), { passive: true, capture: true })
  );
}

/** Red bar with a ring when the student has moved up in a league table. Gone once they tap "Got it". */
export const RankUpBar: React.FC<{ onOpenGames: (game?: string) => void }> = ({ onOpenGames }) => {
  const [rises, setRises] = useState<LeagueRise[]>(() => getRises());
  const rung = useRef<Record<string, boolean>>({});

  // Check the league when the app opens and each time the student comes back to it (the check limits itself)
  useEffect(() => {
    const run = () => {
      if (document.visibilityState === 'visible') checkLeagueRise();
    };
    run();
    document.addEventListener('visibilitychange', run);
    const off = onRises(() => setRises(getRises()));
    return () => {
      document.removeEventListener('visibilitychange', run);
      off();
    };
  }, []);

  const key = rises.map((r) => r.id).join('|');
  useEffect(() => {
    const fresh = rises.filter((r) => !rung.current[r.id]);
    if (!fresh.length) return;
    fresh.forEach((r) => (rung.current[r.id] = true));
    const ring = () => {
      if (!holidayActiveNow()) playChime('order');
    };
    if (touched) {
      ring();
      return;
    }
    // No touch yet: ring on the first tap instead
    const once = () => {
      ring();
      ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.removeEventListener(ev, once, true));
    };
    ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, once, { passive: true, capture: true }));
    return () => ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.removeEventListener(ev, once, true));
  }, [key]);

  if (!rises.length) return null;

  // Show the biggest climb first
  const best = [...rises].sort((a, b) => b.from - b.to - (a.from - a.to))[0];
  const more = rises.length - 1;

  return (
    <div role="alert" className={`mx-4 mt-3 p-3 rounded-2xl ${BAR_COLOR} text-white shadow-lg`}>
      <div className="flex items-start gap-2.5">
        <TrendingUp className="w-5 h-5 shrink-0 mt-0.5 animate-pulse" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black">You moved up in the league</p>
          <p className="mt-0.5 text-xs leading-relaxed text-white/90">
            You are now #{best.to} in {best.label}, up from #{best.from}.
            {more > 0 ? ` You also moved up in ${more} more ${more === 1 ? 'game' : 'games'}.` : ''} Keep winning to climb higher.
          </p>
        </div>
      </div>
      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          onClick={() => {
            clearRises(rises.map((r) => r.id));
            onOpenGames(best.game);
          }}
          className="flex-1 h-10 rounded-xl bg-white text-slate-900 text-xs font-bold cursor-pointer"
        >
          See the table
        </button>
        <button type="button" onClick={() => clearRises(rises.map((r) => r.id))} className="px-4 h-10 rounded-xl bg-white/20 text-xs font-bold cursor-pointer">
          Got it
        </button>
      </div>
    </div>
  );
};
