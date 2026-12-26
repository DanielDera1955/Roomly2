import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Home page, under the four cards: "How you get your order". A folded headline for first-time visitors
 * (App decides how long it shows). Two tabs of plain steps, no screenshots, so it stays light on data
 * and never goes out of date.
 */
const LATE = 'If it is late by even a minute, you get your delivery fee refunded.';
const WRONG = 'If anything goes wrong, we contact you.';

const TABS: { id: 'outside' | 'canteen'; label: string; steps: string[] }[] = [
  {
    id: 'outside',
    label: 'Food and Stores',
    steps: [
      'Pick and pay.',
      'Your order arrives at the school gate, packed with your name or phone number.',
      'It arrives exactly by the time shown in the time card.',
      LATE,
      WRONG,
    ],
  },
  {
    id: 'canteen',
    label: 'Canteen items',
    steps: ['Pick and pay.', 'A student runner brings your order to your room.', 'It arrives exactly by the time shown in the time card.', LATE, WRONG],
  },
];

export const HowRoomlyWorks: React.FC<{ storeOpensMs?: number }> = () => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'outside' | 'canteen'>('outside');
  const current = TABS.find((t) => t.id === tab) || TABS[0];

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer">
        <span className="min-w-0">
          <span className="block text-sm font-bold text-slate-900 dark:text-white">How you get your order</span>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">Simple steps for food, store items and canteen items</span>
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3">
          <div className="grid grid-cols-2 gap-1.5" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`py-2 px-1 rounded-xl text-[11px] sm:text-xs font-bold border cursor-pointer leading-tight ${
                  tab === t.id ? 'bg-[#0e9f55] border-[#0e9f55] text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <ol className="space-y-2.5">
            {current.steps.map((s, i) => (
              <li key={s} className="flex gap-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-[#0e9f55] text-[11px] font-black flex items-center justify-center">{i + 1}</span>
                <span className="min-w-0">{s}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
};
