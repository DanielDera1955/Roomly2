import React, { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { CalendarOff } from 'lucide-react';
import { db } from './firebase.ts';
import { HOLIDAY_OFF, holidayActive, holidayText } from './holidayCore.js';

export type Holiday = { on: boolean; message: string; returnAtMs: number; startedAt: string; updatedAt: number };

// One shared live listener for the whole page, so Holiday mode costs a single read per visitor
let current: Holiday = HOLIDAY_OFF;
let started = false;
const listeners = new Set<() => void>();

function start() {
  if (started) return;
  started = true;
  try {
    onSnapshot(
      doc(db, 'adminControl', 'holiday'),
      (s) => {
        current = s.exists() ? ({ ...HOLIDAY_OFF, ...(s.data() as any) } as Holiday) : HOLIDAY_OFF;
        listeners.forEach((f) => f());
      },
      () => {}
    );
  } catch {
    /* offline or blocked: the site simply behaves as normal */
  }
}

/** For code that is not a React component (sounds and the like) */
export function holidayActiveNow(): boolean {
  start();
  return holidayActive(current);
}

/** The live switch. `active` flips back to false by itself when the return time passes. */
export function useHoliday() {
  const [, bump] = useState(0);
  useEffect(() => {
    start();
    const f = () => bump((n) => n + 1);
    listeners.add(f);
    f();
    return () => {
      listeners.delete(f);
    };
  }, []);
  const h = current;
  // Re-check once the automatic return time arrives, so open pages reopen without a refresh
  useEffect(() => {
    if (!h.on || !h.returnAtMs) return;
    const wait = Number(h.returnAtMs) - Date.now();
    if (wait <= 0 || wait > 2147000000) return;
    const id = window.setTimeout(() => bump((n) => n + 1), wait + 500);
    return () => window.clearTimeout(id);
  }, [h.on, h.returnAtMs]);
  const active = holidayActive(h);
  return { active, text: holidayText(h), h };
}

/** Admin: switch on, switch off, or change the message and return date */
export async function saveHoliday(patch: Partial<Holiday>) {
  await setDoc(doc(db, 'adminControl', 'holiday'), { ...patch, updatedAt: Date.now() }, { merge: true });
}

/** The notice students see where ordering would normally be */
export const HolidayCard: React.FC<{ text: string; compact?: boolean }> = ({ text, compact }) => (
  <div className={`rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 ${compact ? 'p-3' : 'p-4'}`}>
    <div className="flex items-start gap-2.5">
      <CalendarOff className="w-5 h-5 shrink-0 mt-0.5" />
      <div className="text-xs space-y-1 leading-snug">
        <strong className="block text-sm">Roomly is on break</strong>
        <span className="block">{text}</span>
      </div>
    </div>
  </div>
);
