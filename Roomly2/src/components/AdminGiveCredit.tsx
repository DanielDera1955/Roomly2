import React, { useState } from 'react';
import { issueAdminCredit, phoneHasRoomlyHistory } from '../adminGames';

const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString()}`;
const input =
  'w-full h-10 px-3 text-xs bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]';

/** Admin: give one phone number a Roomly credit (a missed item, a mistake, an event). It takes money off items on Outside Food and Canteen Items. */
export const AdminGiveCredit: React.FC = () => {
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
    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between text-left text-xs font-black text-slate-900 dark:text-white cursor-pointer">
        <span>Give a credit</span>
        <span className="text-slate-400 font-bold">{open ? 'Close' : 'Open'}</span>
      </button>
      {open && (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            For a missed item, a mistake or an event. The customer sees it in their credits and can tick it at checkout on Outside Food and Canteen Items. It takes money off items only, never delivery, and one credit is used in full per order.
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
  );
};
