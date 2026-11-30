import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { subscribeCampusGuide, visibleEntries } from '../guide.js';

/** Campus guide: tips to do well in Caritas. Its own page, opened from the Home card or the Campus contacts page. The admin edits it in Admin > Contacts. */
export const GuidePage: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [data, setData] = useState<any>(undefined);
  const [open, setOpen] = useState<string>('');
  useEffect(() => subscribeCampusGuide((d: any) => setData(d)), []);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  const entries = visibleEntries(data);

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-slate-100 dark:bg-slate-950">
      <div className="max-w-[480px] mx-auto min-h-full px-3 pb-10">
        <div className="flex items-center gap-3 pt-4 pb-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="w-11 h-11 rounded-full flex items-center justify-center bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white leading-tight">Campus guide</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Tips to do well in Caritas</p>
          </div>
        </div>

        {data === undefined && <p className="py-10 text-center text-xs text-slate-400">Loading...</p>}
        {data !== undefined && entries.length === 0 && <p className="py-10 text-center text-xs text-slate-400">No tips yet.</p>}

        <div className="space-y-2">
          {entries.map((e: any) => {
            const isOpen = open === (e.id || e.title);
            return (
              <div key={e.id || e.title} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? '' : e.id || e.title)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center gap-3 p-3.5 text-left cursor-pointer"
                >
                  <span className="flex-1 text-sm font-extrabold text-slate-900 dark:text-white leading-snug">{e.title}</span>
                  <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && <p className="px-3.5 pb-3.5 -mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-line">{e.body}</p>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
