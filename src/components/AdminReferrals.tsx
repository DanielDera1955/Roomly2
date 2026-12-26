import React, { useState } from 'react';
import { collection, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '../firebase.ts';
import { phoneKey } from '../api.js';
import { voidCredit } from '../adminGames';
import { REFERRAL_TARGET } from '../boardCore.js';

const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString()}`;
const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

type Friend = { id: string; label: string; status: string; orderId: string; paidMs: number; joinedMs: number; total: number | null };
type Row = { code: string; ownerPk: string; owner: string; friends: Friend[]; signed: number; paid: number; rewards: { creditId: string; n: number; atMs: number; status: string }[] };

/**
 * Admin: who invited whom. Each inviter, their friends, whether the friend's first order was delivered (and what it came to),
 * and the credit when someone reaches the target. A friend you do not trust can be removed; a credit not yet spent can be cancelled.
 */
export const AdminReferrals: React.FC<{ customers?: any[] }> = ({ customers = [] }) => {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setBusy(true);
    setError('');
    try {
      const who = new Map<string, string>();
      await Promise.all(
        customers.map(async (c) => {
          if (!c || !c.phone) return;
          who.set(await phoneKey(c.phone), `${c.name || 'Customer'} ${c.phone}`);
        })
      );
      const [joinsSnap, ownersSnap, rewardsSnap] = await Promise.all([
        getDocs(collection(db, 'refJoins')),
        getDocs(collection(db, 'refOwners')),
        getDocs(collection(db, 'referralRewards')),
      ]);
      const ownerByCode = new Map<string, string>();
      ownersSnap.docs.forEach((d) => ownerByCode.set(String((d.data() as any).code), d.id));
      const rewardsByOwner = new Map<string, any[]>();
      rewardsSnap.docs.forEach((d) => {
        const r: any = d.data();
        rewardsByOwner.set(String(r.ownerPk), [...(rewardsByOwner.get(String(r.ownerPk)) || []), r]);
      });
      const byCode = new Map<string, any[]>();
      joinsSnap.docs.forEach((d) => {
        const j: any = { id: d.id, ...d.data() };
        byCode.set(j.code, [...(byCode.get(j.code) || []), j]);
      });
      const out: Row[] = [];
      for (const [code, joins] of byCode) {
        const ownerPk = ownerByCode.get(code) || '';
        const friends: Friend[] = [];
        for (const j of joins) {
          let total: number | null = null;
          if (j.orderId) {
            try {
              const o = await getDoc(doc(db, 'orders', j.orderId));
              if (o.exists()) total = Number((o.data() as any).totalAmount) || 0;
            } catch {
              /* leave blank */
            }
          }
          friends.push({ id: j.id, label: who.get(j.id) || 'Games or new account', status: j.status, orderId: j.orderId || '', paidMs: Number(j.paidMs) || 0, joinedMs: Number(j.joinedMs) || 0, total });
        }
        const live = friends.filter((f) => f.status !== 'void' && f.id !== ownerPk);
        const rewards: Row['rewards'] = [];
        for (const rw of (rewardsByOwner.get(ownerPk) || []).sort((x, y) => Number(x.n) - Number(y.n))) {
          const c = await getDoc(doc(db, 'credits', String(rw.creditId)));
          rewards.push({ creditId: String(rw.creditId), n: Number(rw.n) || 0, atMs: Number(rw.atMs) || 0, status: c.exists() ? String((c.data() as any).status) : 'missing' });
        }
        out.push({ code, ownerPk, owner: who.get(ownerPk) || 'Unknown (not in the customers list)', friends, signed: live.length, paid: live.filter((f) => f.status === 'paid').length, rewards });
      }
      out.sort((a, b) => b.rewards.length - a.rewards.length || b.paid - a.paid || b.signed - a.signed);
      setRows(out);
    } catch (e: any) {
      setError(e?.message || 'Could not load. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const removeFriend = async (f: Friend) => {
    if (!window.confirm(`Stop counting ${f.label}? Use this for a fake account. It cannot be undone here.`)) return;
    try {
      await updateDoc(doc(db, 'refJoins', f.id), { status: 'void' });
      await load();
    } catch (e: any) {
      window.alert(e?.message || 'That did not save.');
    }
  };
  const cancelCredit = async (id: string) => {
    if (!window.confirm('Cancel this credit? It only works if the customer has not spent it yet.')) return;
    try {
      await voidCredit(id);
      await load();
    } catch (e: any) {
      window.alert(e?.message || 'That did not save.');
    }
  };

  const btn = 'h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold cursor-pointer';
  return (
    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && !rows) load();
        }}
        className="w-full flex items-center justify-between text-left text-xs font-black text-slate-900 dark:text-white cursor-pointer"
      >
        <span>Referrals</span>
        <span className="text-slate-400 font-bold">{open ? 'Close' : 'Open'}</span>
      </button>
      {open && (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            A friend counts once their first order is delivered. Each friend is worth ₦500. Credit is released at {REFERRAL_TARGET} friends, then one more for every friend after.
          </p>
          <button type="button" onClick={load} disabled={busy} className={`${btn} text-[#0e9f55]`}>
            {busy ? 'Loading...' : 'Refresh'}
          </button>
          {error && <p className="text-xs text-red-600">{error}</p>}
          {rows && rows.length === 0 && <p className="text-xs text-slate-500">No invites yet.</p>}
          {(rows || []).map((r) => (
            <div key={r.code} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2.5 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-black text-slate-900 dark:text-white">{r.owner}</p>
                  <p className="text-[11px] text-slate-500">
                    {r.paid} of {REFERRAL_TARGET} ordered, {r.signed} signed up
                  </p>
                </div>
                {r.rewards.length > 0 && (
                  <div className="text-right space-y-0.5">
                    <p className="text-[11px] font-black text-[#0e9f55]">{r.rewards.length} {r.rewards.length === 1 ? 'credit' : 'credits'} earned</p>
                    {r.rewards.map((w) => (
                      <p key={w.creditId} className="text-[11px] text-slate-500">
                        #{w.n} on {day(w.atMs)}: {w.status}
                        {w.status === 'active' && (
                          <button type="button" onClick={() => cancelCredit(w.creditId)} className="ml-1.5 text-red-600 font-bold cursor-pointer">
                            Cancel
                          </button>
                        )}
                      </p>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-1">
                {r.friends.map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className={f.status === 'void' ? 'line-through text-slate-400' : ''}>
                      {f.label}: {f.status === 'paid' ? `ordered${f.total !== null ? ` ${naira(f.total)}` : ''} on ${day(f.paidMs)}` : f.status === 'void' ? 'removed' : `signed up ${day(f.joinedMs)}`}
                    </span>
                    {f.status !== 'void' && (
                      <button type="button" onClick={() => removeFriend(f)} className="text-[11px] font-bold text-slate-400 cursor-pointer">
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
