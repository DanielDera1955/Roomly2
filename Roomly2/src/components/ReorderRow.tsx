import React from 'react';
import { RotateCcw } from 'lucide-react';

/** One slim row on the home screen: the last delivered order, one tap to put it back in the cart */
export const ReorderRow: React.FC<{ summary: string; total: number; note?: string; onReorder: () => void }> = ({ summary, total, note, onReorder }) => (
  <div className="space-y-1">
    <div className="flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pl-3.5 pr-2 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{summary}</p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">Last order, ₦{Math.round(total).toLocaleString()}</p>
      </div>
      <button
        type="button"
        onClick={onReorder}
        className="h-9 px-3.5 shrink-0 rounded-xl bg-[#0e9f55] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" /> Reorder
      </button>
    </div>
    {note ? <p className="px-1 text-[11px] text-amber-700 dark:text-amber-300">{note}</p> : null}
  </div>
);
