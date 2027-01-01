import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Share2, Ticket, X } from 'lucide-react';
import { getMyCredits, creditSource, creditWhere, expiryText, type Credit } from '../credits';
import { myInviteCode, inviteLink, inviteMessage, getReferralStats, type ReferralStats } from '../referral';
import { REFERRAL_TARGET, REFERRAL_REWARD } from '../boardCore.js';

const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString()}`;
const dt = (ms: number) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Invite friends: the progress bar, the link and the share buttons */
const InviteCard: React.FC<{ phone: string }> = ({ phone }) => {
  const [code, setCode] = useState('');
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    myInviteCode(phone)
      .then(async (c) => {
        if (!live) return;
        if (!c) return setFailed(true);
        setCode(c);
        const s = await getReferralStats(c);
        if (live) setStats(s);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [phone]);

  const link = code ? inviteLink(code) : '';
  const target = stats?.target || REFERRAL_TARGET;
  const reward = stats?.reward || REFERRAL_REWARD;
  const paid = stats?.paid || 0;
  const signed = stats?.signed || 0;
  // ₦500 for each paying friend, spendable from the 5th
  const unlocked = paid >= target;
  const into = Math.min(paid, target);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const t = document.createElement('textarea');
      t.value = link;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      document.body.removeChild(t);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const status = unlocked
    ? `Unlocked. You have earned ${naira(paid * reward)} from invites, and each new friend adds ${naira(reward)}.`
    : `${naira(paid * reward)} saved. You can spend it once ${target} friends have ordered (${naira(target * reward)}).`;

  return (
    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 p-3.5 space-y-3">
      <div>
        <p className="text-sm font-black text-slate-900 dark:text-white">Refer and earn {naira(reward)} for every friend who orders</p>
        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
          A friend counts when they are new, and their first order of at least ₦2,000 is delivered. Credit lasts until the semester ends.
        </p>
      </div>
      <div>
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-black text-slate-900 dark:text-white">
            {unlocked ? `${paid} friends ordered` : `${into} of ${target} to unlock`}
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            {paid} ordered, {signed} signed up
          </span>
        </div>
        <div className="mt-1.5 h-2.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={target} aria-valuenow={into}>
          <div className="h-full rounded-full bg-[#0e9f55] transition-[width] duration-500" style={{ width: `${(into / target) * 100}%` }} />
        </div>
        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1.5">{status}</p>
      </div>
      {failed ? (
        <p className="text-xs text-slate-500">Your invite link could not load. Check your connection and open Credits again.</p>
      ) : (
        <div className="space-y-2">
          <div className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center text-xs text-slate-700 dark:text-slate-200 overflow-hidden">
            <span className="truncate">{link || 'Getting your link...'}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={!link} onClick={copy} className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
              <Copy className="w-3.5 h-3.5" /> {copied ? 'Copied' : 'Copy link'}
            </button>
            <a
              href={link ? `https://wa.me/?text=${encodeURIComponent(inviteMessage(link))}` : undefined}
              target="_blank"
              rel="noreferrer"
              aria-disabled={!link}
              className={`h-10 rounded-xl bg-[#0e9f55] text-white text-xs font-bold flex items-center justify-center gap-1.5 ${link ? 'cursor-pointer' : 'opacity-50 pointer-events-none'}`}
            >
              <Share2 className="w-3.5 h-3.5" /> Share on WhatsApp
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

/** Small pill: shows "Credits" or the balance. Opens the credits panel: balance, where each credit came from, and the two ways to earn more. */
export const CreditsPill: React.FC<{ phone?: string; onOpenGames?: () => void; inGames?: boolean }> = ({ phone, onOpenGames, inGames }) => {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Credit[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(Date.now());
  // The "Refer and earn" link on the home page opens this panel
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener('roomly-open-credits', show);
    return () => window.removeEventListener('roomly-open-credits', show);
  }, []);
  useEffect(() => {
    if (!phone) return;
    let live = true;
    getMyCredits(phone)
      .then((l) => live && (setList(l), setLoaded(true)))
      .catch(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [phone, open]);
  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);
  if (!phone) return null;
  const now = tick;
  const live = list.filter((c) => c.status === 'active' && Number(c.expiresAtMs) > now);
  const balance = live.filter((c) => Number(c.validFromMs) <= now).reduce((t, c) => t + Number(c.value || 0), 0);
  const history = list.filter((c) => !live.includes(c));
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${inGames ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-[13px]'} rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200 font-bold flex items-center gap-1.5 cursor-pointer`}
      >
        <Ticket className="w-3.5 h-3.5" /> {loaded && balance > 0 ? `Credits ${naira(balance)}` : 'Credits'}
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/60">
          <div className="absolute inset-0" onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-[480px] max-h-[90vh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 dark:text-white">Your credits</h3>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-3.5">
              <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200">Ready to spend</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white">{naira(balance)}</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">Tick the credit at checkout. It takes money off your items.</p>
            </div>

            {live.length > 0 && (
              <div className="space-y-2">
                {live.map((c) => {
                  const locked = Number(c.validFromMs) > now;
                  return (
                    <div key={c.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                      <p className="text-sm font-black text-slate-900 dark:text-white">
                        {naira(Number(c.value))} <span className="font-bold text-slate-600 dark:text-slate-300">{creditSource(c)}</span>
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {locked ? `Held until ${dt(Number(c.validFromMs))} while results are checked.` : `${creditWhere(c)} ${expiryText(c, now)}.`}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-2.5">
              <p className="text-sm font-black text-slate-900 dark:text-white">Two ways to win credit</p>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 w-6 h-6 shrink-0 rounded-full bg-[#0e9f55] text-white text-xs font-black flex items-center justify-center">1</span>
                <div className="min-w-0 flex-1">
                  <InviteCard phone={phone} />
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 w-6 h-6 shrink-0 rounded-full bg-[#0e9f55] text-white text-xs font-black flex items-center justify-center">2</span>
                <div className="min-w-0 flex-1 rounded-2xl border border-slate-200 dark:border-slate-700 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-black text-slate-900 dark:text-white">Win it in Games</p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">Finish in the top 3 of a reward week with enough points.</p>
                  </div>
                  {!inGames && onOpenGames && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenGames();
                      }}
                      className="h-9 px-3 shrink-0 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
                    >
                      Open Games
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Credits from rewards run out at the end of the semester. Refund credits for a missing item never run out.</p>
            </div>

            {history.length > 0 && (
              <div className="space-y-1">
                <p className="font-black text-slate-900 dark:text-white text-sm">History</p>
                {history.slice(0, 10).map((c) => (
                  <p key={c.id} className="text-xs text-slate-500">
                    {naira(Number(c.value))} {creditSource(c)}: {c.status === 'used' ? 'Used' : c.status === 'void' ? 'Cancelled' : 'Expired'}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
