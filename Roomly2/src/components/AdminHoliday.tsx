import React, { useEffect, useState } from 'react';
import { CalendarOff, Power } from 'lucide-react';
import { useHoliday, saveHoliday } from '../holiday';
import { lagosDayStartMs, lagosYmd, returnDayText } from '../holidayCore.js';

/**
 * Holiday mode. While it is on, students can still look around and fill a cart, but checkout (the page with
 * the account number) is closed, new orders are refused by the security rules and the server, and the
 * batch reminders and alert sounds go quiet. It stays on until you switch it off, or reopens by itself on
 * the return date if you set one (the date opens at 12:00AM Lagos time).
 */
export const AdminHoliday: React.FC = () => {
  const { active, h } = useHoliday();
  const [message, setMessage] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  // Fill the boxes from what is saved (only when they are not being edited)
  useEffect(() => {
    setMessage(h.message || '');
    setDate(h.returnAtMs ? lagosYmd(h.returnAtMs) : '');
  }, [h.message, h.returnAtMs]);

  const returnAtMs = date ? lagosDayStartMs(date) : 0;
  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    setNote('');
    try {
      await fn();
      setNote(done);
    } catch (e: any) {
      setNote(e?.message || 'Could not save. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const switchOn = () => {
    if (date && returnAtMs <= Date.now()) {
      setNote('Pick a return date in the future, or clear the date to stay off until you switch it on.');
      return;
    }
    const when = returnAtMs ? `It reopens by itself on ${returnDayText(returnAtMs)}.` : 'It stays closed until you switch it back on.';
    if (!window.confirm(`Switch Holiday mode ON? Students will not be able to check out and the alert sounds go quiet. ${when}`)) return;
    run(
      () => saveHoliday({ on: true, message: message.trim(), returnAtMs, startedAt: new Date().toISOString() }),
      'Holiday mode is ON.'
    );
  };
  const saveChanges = () => {
    if (date && returnAtMs <= Date.now()) {
      setNote('Pick a return date in the future, or clear the date to stay off until you switch it on.');
      return;
    }
    run(() => saveHoliday({ message: message.trim(), returnAtMs }), 'Saved.');
  };
  const switchOff = () => {
    if (!window.confirm('Reopen Roomly now? Students can check out again straight away.')) return;
    run(() => saveHoliday({ on: false }), 'Roomly is open again.');
  };

  const expired = h.on && !active;

  return (
    <div
      className={`rounded-3xl border-2 p-4 space-y-3 ${
        active ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 dark:border-amber-700' : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {active ? <CalendarOff className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0" /> : <Power className="w-5 h-5 text-emerald-600 shrink-0" />}
          <div className="min-w-0">
            <p className="text-sm font-black text-slate-900 dark:text-white leading-tight">{active ? 'Holiday mode is ON' : 'Roomly is open'}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              {active
                ? h.returnAtMs
                  ? `Reopens by itself on ${returnDayText(h.returnAtMs)}, or when you switch it off.`
                  : 'Stays closed until you switch it off.'
                : expired
                ? `Reopened by itself on ${returnDayText(h.returnAtMs)}.`
                : 'Switch it on when you go on break.'}
            </p>
          </div>
        </div>
        <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-black ${active ? 'bg-amber-500 text-white' : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'}`}>
          {active ? 'ON' : 'OFF'}
        </span>
      </div>

      <div className="space-y-2">
        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
          Message for students (optional)
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            maxLength={240}
            placeholder="Leave empty for the standard message"
            className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-white"
          />
        </label>
        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
          Reopen automatically on (optional)
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-white"
          />
          <span className="block mt-1 font-medium text-slate-400">Opens at 12:00AM Lagos time that day. Leave it empty to stay closed until you switch it off.</span>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        {!active ? (
          <button type="button" disabled={busy} onClick={switchOn} className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-black cursor-pointer">
            Switch Holiday mode ON
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={switchOff} className="px-4 py-2.5 rounded-xl bg-[#0e9f55] hover:bg-[#0b8044] disabled:opacity-50 text-white text-xs font-black cursor-pointer">
              Reopen Roomly now
            </button>
            <button type="button" disabled={busy} onClick={saveChanges} className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 disabled:opacity-50 text-xs font-black cursor-pointer">
              Save message and date
            </button>
          </>
        )}
      </div>
      {note && <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{note}</p>}
      {active && (
        <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
          Still working while it is on: browsing and carts, Games, Hostel Hub, student messages, product requests, payments already made, and the arrival bar for orders already paid. Quiet: batch reminders, batch countdowns on this board, alert sounds, and Games push alerts.
        </p>
      )}
    </div>
  );
};
