import React, { useEffect, useState } from 'react';
import { ArrowLeft, Phone, MessageCircle, BookOpen, ChevronRight, PlusCircle } from 'lucide-react';
import { subscribeCampusContacts, visibleGroups, whatsappNumber, cleanContactPhone } from '../contacts.js';
import { subscribeCampusGuide, visibleEntries } from '../guide.js';
import { STORE_CONFIG } from '../config';

const urgent = /emergenc|clinic|nurse|medical|security/i;

const waLink = (message: string) => `https://wa.me/${STORE_CONFIG.feedbackWhatsApp}?text=${encodeURIComponent(message)}`;

/** Campus contacts: its own page, opened from the Home card. The admin edits the list in Admin > Contacts. Emergency groups are pinned at the top. */
export const ContactsPage: React.FC<{ onClose: () => void; onOpenGuide?: () => void }> = ({ onClose, onOpenGuide }) => {
  const [data, setData] = useState<any>(undefined);
  const [guideCount, setGuideCount] = useState(0);
  useEffect(() => subscribeCampusContacts((d: any) => setData(d)), []);
  useEffect(() => subscribeCampusGuide((d: any) => setGuideCount(visibleEntries(d).length)), []);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  const all = visibleGroups(data);
  // Emergency groups first, in their own block. The rest keep the admin's order.
  const groups = [...all.filter((g: any) => urgent.test(g.name)), ...all.filter((g: any) => !urgent.test(g.name))];
  const updated = data && data.updatedAtMs ? new Date(data.updatedAtMs).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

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
            <h1 className="text-xl font-black text-slate-900 dark:text-white leading-tight">Campus contacts</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Tap Call or WhatsApp. In a serious emergency, call first.</p>
          </div>
        </div>

        {data === undefined && <p className="py-10 text-center text-xs text-slate-400">Loading...</p>}
        {data !== undefined && groups.length === 0 && <p className="py-10 text-center text-xs text-slate-400">No contacts yet.</p>}

        {groups.map((g: any) => {
          const hot = urgent.test(g.name);
          return (
            <section key={g.id || g.name} className={`mt-4 ${hot ? 'rounded-2xl p-2.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60' : ''}`}>
              <h2 className={`px-1 pb-2 text-xs font-bold uppercase tracking-wide ${hot ? 'text-rose-600' : 'text-slate-500 dark:text-slate-400'}`}>{g.name}</h2>
              <div className="space-y-2">
                {g.contacts.map((c: any) => {
                  const wa = c.whatsapp ? whatsappNumber(c.phone) : '';
                  return (
                    <div key={c.id || c.name} className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">{c.name}</p>
                          {c.note && <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">{c.note}</p>}
                          <p className="text-xs text-slate-400">{c.phone}</p>
                        </div>
                        <a href={`tel:${cleanContactPhone(c.phone)}`} className="shrink-0 h-10 px-3.5 rounded-xl bg-[#0e9f55] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                          <Phone className="w-4 h-4" /> Call
                        </a>
                        {wa && (
                          <a
                            href={`https://wa.me/${wa}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <MessageCircle className="w-4 h-4" /> WhatsApp
                          </a>
                        )}
                      </div>
                      <a
                        href={waLink(`Hi Roomly, the number for ${c.name} (${g.name}) on Campus contacts looks wrong.\nThe correct number is: `)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block mt-1.5 text-[11px] font-semibold text-slate-400 underline underline-offset-2 cursor-pointer"
                      >
                        Wrong number? Tell us
                      </a>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {data !== undefined && (
          <a
            href={waLink('Hi Roomly, I want to suggest a contact to add to Campus contacts.\nName: \nWhat they do: \nPhone number: ')}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 flex items-center gap-3 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer"
          >
            <span className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100">
              <PlusCircle className="w-[18px] h-[18px]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-extrabold leading-tight text-slate-900 dark:text-white">Suggest a number to add</span>
              <span className="block mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">Know someone students should have? Send it to us on WhatsApp.</span>
            </span>
            <ChevronRight className="w-[18px] h-[18px] shrink-0 text-slate-300 dark:text-slate-600" />
          </a>
        )}

        {onOpenGuide && guideCount > 0 && (
          <button
            type="button"
            onClick={onOpenGuide}
            className="mt-3 w-full flex items-center gap-3 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-left cursor-pointer"
          >
            <span className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100">
              <BookOpen className="w-[18px] h-[18px]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-extrabold leading-tight text-slate-900 dark:text-white">Campus guide</span>
              <span className="block mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">Tips to do well in Caritas</span>
            </span>
            <ChevronRight className="w-[18px] h-[18px] shrink-0 text-slate-300 dark:text-slate-600" />
          </button>
        )}

        {updated && <p className="mt-5 text-center text-[11px] text-slate-400">Numbers last updated: {updated}</p>}
      </div>
    </div>
  );
};
