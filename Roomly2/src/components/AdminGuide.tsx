import React, { useEffect, useRef, useState } from 'react';
import { ChevronUp, ChevronDown, X, Plus, Loader2 } from 'lucide-react';
import { subscribeCampusGuide, saveCampusGuide, seedEntries } from '../guide.js';

const field =
  'w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]/30';
const area =
  'w-full min-h-[96px] px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]/30';
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800';
const iconBtn = 'shrink-0 w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer disabled:opacity-30';

interface Entry {
  id: string;
  title: string;
  body: string;
}
const newId = () => Math.random().toString(36).slice(2, 10);
function move<T>(arr: T[], i: number, d: number): T[] {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const c = arr.slice();
  [c[i], c[j]] = [c[j], c[i]];
  return c;
}

/** Admin > Contacts (below the contacts list): the Campus guide. Each tip has a title and some text. Students see it on the Campus guide page. */
export const AdminGuide: React.FC = () => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const first = useRef(true);

  // Load once. Later changes come from this screen, so the admin's typing is never overwritten.
  useEffect(
    () =>
      subscribeCampusGuide((d: any, bad: boolean) => {
        if (!first.current) return;
        first.current = false;
        setFailed(Boolean(bad));
        setEntries(d && Array.isArray(d.entries) ? d.entries : []);
        setLoaded(true);
      }),
    []
  );

  const setEntry = (i: number, patch: Partial<Entry>) => setEntries((l) => l.map((e, k) => (k === i ? { ...e, ...patch } : e)));

  const save = async () => {
    setBusy(true);
    setMsg('');
    try {
      await saveCampusGuide(entries);
      setMsg('Saved. Students see the new guide now.');
    } catch (e: any) {
      setMsg(e?.message || 'Could not save. Try again.');
    }
    setBusy(false);
  };

  if (!loaded) return <p className="py-10 text-center text-xs text-slate-400">Loading...</p>;

  return (
    <div className="space-y-4 pb-10 pt-6 mt-6 border-t border-slate-200 dark:border-slate-800">
      <div>
        <h2 className="text-base font-black text-slate-900 dark:text-white">Campus guide</h2>
        <p className="text-xs text-slate-500">Tips students see on the Home page under Campus guide. A tip with no title or no text stays hidden. Only the admin can change this.</p>
      </div>

      {failed && <p className="text-xs font-semibold text-rose-600">Could not load the saved guide. Refresh before you save, so nothing is overwritten.</p>}

      {entries.length === 0 && !failed && (
        <button type="button" onClick={() => setEntries(seedEntries())} className="h-10 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
          Start with my first tips
        </button>
      )}

      {entries.map((e, i) => (
        <div key={e.id} className={`${card} p-3.5 space-y-2`}>
          <div className="flex items-center gap-2">
            <input className={`${field} flex-1 min-w-0 font-bold`} value={e.title} maxLength={70} onChange={(ev) => setEntry(i, { title: ev.target.value })} placeholder="Title, for example Clearance" />
            <button type="button" aria-label="Move tip up" disabled={i === 0} onClick={() => setEntries((l) => move(l, i, -1))} className={iconBtn}>
              <ChevronUp className="w-4 h-4" />
            </button>
            <button type="button" aria-label="Move tip down" disabled={i === entries.length - 1} onClick={() => setEntries((l) => move(l, i, 1))} className={iconBtn}>
              <ChevronDown className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Delete tip"
              onClick={() => window.confirm(`Delete "${e.title || 'this tip'}"?`) && setEntries((l) => l.filter((_, k) => k !== i))}
              className={`${iconBtn} text-rose-600`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea className={area} value={e.body} maxLength={1500} onChange={(ev) => setEntry(i, { body: ev.target.value })} placeholder="The tip. Keep it short and clear. New lines are kept." />
          <p className="text-[11px] text-slate-400 text-right">{(e.body || '').length}/1500</p>
        </div>
      ))}

      {entries.length < 30 && (
        <button type="button" onClick={() => setEntries((l) => [...l, { id: newId(), title: '', body: '' }])} className="flex items-center gap-1.5 text-sm font-bold text-[#0e9f55] cursor-pointer">
          <Plus className="w-4 h-4" /> Add a tip
        </button>
      )}

      <div className="sticky bottom-3 space-y-2">
        {msg && <p className="text-xs font-semibold text-[#0e9f55] bg-white dark:bg-slate-900 rounded-xl px-3 py-2">{msg}</p>}
        <button type="button" disabled={busy || failed} onClick={save} className="w-full h-12 rounded-xl bg-[#0e9f55] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Save guide
        </button>
      </div>
    </div>
  );
};
