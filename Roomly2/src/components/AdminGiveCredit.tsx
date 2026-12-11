import React, { useEffect, useMemo, useState } from 'react';
import { issueAdminCredit, phoneHasRoomlyHistory, loadCredits } from '../adminGames';
import { phoneKey } from '../api.js';
import { creditState } from '../boardCore.js';
import { gameLabel } from '../hub.js';
import { expiryText } from '../credits';

const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString()}`;
const input =
  'w-full h-10 px-3 text-xs bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]';

/** Admin: give one phone number a Roomly credit (a missed item, a mistake, an event). It takes money off items on Outside Food and Outside Store orders, not on Canteen Items. */
export const AdminGiveCredit: React.FC<{ customers?: any[] }> = ({ customers = [] }) => {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('0');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  const save = async () => {
    setDone('');
    const value = Number(amount);
    if (!phone.trim() || !(value > 0)) {
      window.alert('Enter the phone number and the amount.');
      return;
    }
    setBusy(true);
    try {
      const known = await phoneHasRoomlyHistory(phone);
      const expiry = Number(days) > 0 ? `valid for ${days} days` : 'that never expires';
      const ok = window.confirm(
        `${known ? '' : 'This number has never used Roomly. Check it again.\n\n'}Give ${naira(value)} credit to ${phone.trim()} (${expiry})${reason.trim() ? `\nReason: ${reason.trim()}` : ''}?`
      );
      if (!ok) return;
      await issueAdminCredit(phone, value, reason, Number(days) || 0);
      setDone(`${naira(value)} credit given to ${phone.trim()}.`);
      setPhone('');
      setAmount('');
      setReason('');
    } catch (e: any) {
      window.alert(e?.message || 'That did not save. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between text-left text-xs font-black text-slate-900 dark:text-white cursor-pointer">
        <span>Give a credit</span>
        <span className="text-slate-400 font-bold">{open ? 'Close' : 'Open'}</span>
      </button>
      {open && (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            For a missed item, a mistake or an event. The customer sees it in their credits and can tick it at checkout on Outside Food and Outside Store orders. It takes money off items only, never delivery, and one credit is used in full per order.
          </p>
          <input className={input} inputMode="tel" placeholder="Customer phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <input className={input} inputMode="numeric" placeholder="Amount in naira, e.g. 300" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))} />
          <input className={input} placeholder="Reason, e.g. Missing can of water" value={reason} onChange={(e) => setReason(e.target.value)} />
          <select className={input} value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="0">Never expires (until they use it)</option>
            <option value="7">Valid for 7 days</option>
            <option value="14">Valid for 14 days</option>
            <option value="30">Valid for 30 days</option>
            <option value="90">Valid for 90 days</option>
          </select>
          <button type="button" disabled={busy} onClick={save} className="w-full h-10 rounded-xl bg-[#0e9f55] text-white text-xs font-bold cursor-pointer disabled:opacity-60">
            {busy ? 'Saving...' : 'Give credit'}
          </button>
          {done && <p className="text-[11px] font-bold text-[#0b8044] dark:text-emerald-400">{done}</p>}
        </div>
      )}
    </div>
    <CreditHolders customers={customers} />
    </div>
  );
};

const shortDate = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' });
const sourceOf = (c: any) =>
  c.kind === 'admin' ? c.reason || 'Roomly credit' : c.kind === 'special' ? 'Special 1v1' : c.kind === 'challenge' ? 'Challenge' : `${c.game ? gameLabel(c.game) : 'Games'} weekly${c.rank ? ` #${c.rank}` : ''}`;
const STATE_TEXT: Record<string, string> = { locked: 'Opens soon', active: 'Can be used', used: 'Used', expired: 'Expired', void: 'Cancelled' };

/** Admin: who holds credits and how much each person can spend now. Loads when opened. */
const CreditHolders: React.FC<{ customers: any[] }> = ({ customers }) => {
  const [open, setOpen] = useState(false);
  const [credits, setCredits] = useState<any[] | null>(null);
  const [byPk, setByPk] = useState<Record<string, { name: string; phone: string }>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [find, setFind] = useState('');
  const [all, setAll] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setCredits(await loadCredits());
    } catch {
      setError('Could not load the credits. Check your connection and try again.');
    }
    setLoading(false);
  };
  useEffect(() => {
    if (open && credits === null && !loading) load();
  }, [open]);

  // Credits are stored against a scrambled phone number, so match them to the customers list
  useEffect(() => {
    let live = true;
    (async () => {
      const entries = await Promise.all(
        customers.filter((c) => c?.phone).map(async (c) => [await phoneKey(c.phone), { name: String(c.name || ''), phone: String(c.phone) }] as const)
      );
      if (live) setByPk(Object.fromEntries(entries));
    })();
    return () => {
      live = false;
    };
  }, [customers]);

  const nowMs = Date.now();
  const people = useMemo(() => {
    const groups = new Map<string, any>();
    (credits || []).forEach((c) => {
      const key = c.pk || `gid:${c.gid}` || c.id;
      const st = creditState(c, nowMs) as string;
      const g = groups.get(key) || { key, who: byPk[c.pk], fallbackName: c.name || '', balance: 0, soon: 0, items: [] as any[] };
      if (st === 'active') g.balance += Number(c.value) || 0;
      if (st === 'locked') g.soon += Number(c.value) || 0;
      g.items.push({ c, st });
      groups.set(key, g);
    });
    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        who: byPk[g.key] || g.who,
        items: g.items.sort((a: any, b: any) => Number(b.c.issuedAtMs) - Number(a.c.issuedAtMs)),
      }))
      .filter((g) => (all ? true : g.balance > 0 || g.soon > 0))
      .sort((a, b) => b.balance - a.balance || b.soon - a.soon);
  }, [credits, byPk, all, nowMs]);

  const q = find.trim().toLowerCase();
  const shown = people.filter((g) => !q || `${g.who?.name || g.fallbackName} ${g.who?.phone || ''}`.toLowerCase().includes(q));
  const holders = people.filter((g) => g.balance > 0);
  const total = holders.reduce((t, g) => t + g.balance, 0);

  return (
    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between text-left text-xs font-black text-slate-900 dark:text-white cursor-pointer">
        <span>Who has credits</span>
        <span className="text-slate-400 font-bold">{open ? 'Close' : 'Open'}</span>
      </button>
      {open && (
        <div className="space-y-2">
          {loading && <p className="text-[11px] text-slate-500">Loading...</p>}
          {error && <p className="text-[11px] font-bold text-rose-600">{error}</p>}
          {credits !== null && (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="font-black text-slate-900 dark:text-white">{holders.length}</span> {holders.length === 1 ? 'person' : 'people'} can spend <span className="font-black text-slate-900 dark:text-white">{naira(total)}</span> now
                </p>
                <button type="button" onClick={load} disabled={loading} className="shrink-0 px-3 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                  Refresh
                </button>
              </div>
              <input className={input} placeholder="Find by name or number" value={find} onChange={(e) => setFind(e.target.value)} />
              <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
                Show used and expired credits too
              </label>
              {shown.length === 0 && <p className="text-[11px] text-slate-500">{q ? 'No one matches.' : 'Nobody holds a credit right now.'}</p>}
              {shown.slice(0, 100).map((g) => (
                <div key={g.key} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 text-xs font-bold text-slate-900 dark:text-white">
                      {g.who?.name || g.fallbackName || 'Unknown number'}
                      {g.who?.phone && <span className="block font-normal text-[11px] text-slate-500">{g.who.phone}</span>}
                    </p>
                    <p className="shrink-0 text-xs font-black text-[#0b8044] dark:text-emerald-400">{naira(g.balance)}</p>
                  </div>
                  {g.soon > 0 && <p className="text-[11px] text-slate-500">{naira(g.soon)} more opens soon</p>}
                  {g.items
                    .filter(({ st }: any) => all || st === 'active' || st === 'locked')
                    .map(({ c, st }: any) => (
                      <p key={c.id} className="text-[11px] text-slate-600 dark:text-slate-300">
                        {naira(c.value)} · {sourceOf(c)} · {STATE_TEXT[st] || st}
                        {st === 'active' || st === 'locked' ? ` · ${expiryText(c, nowMs)}` : ''}
                        {st === 'used' && c.usedAtMs ? ` · ${shortDate(Number(c.usedAtMs))}` : ''}
                      </p>
                    ))}
                </div>
              ))}
              {shown.length > 100 && <p className="text-[11px] text-slate-500">Showing the first 100. Search to find someone else.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
};
