import React, { useEffect, useMemo, useState } from 'react';
import { addExpense, voidExpense, getOrdersOfDay, markOrderTest } from '../api.js';

const CATEGORIES = ['Delivery or transport', 'Price difference', 'Refund or lost item', 'Games or prizes', 'Data and promotion', 'Other'];
const CATEGORY_HINT: Record<string, string> = {
  'Delivery or transport': 'Transport you paid that is not entered on an order.',
  'Price difference': 'A cost price that changed. Do not add it if the order already carries the new cost.',
  'Refund or lost item': 'Food or items already bought and lost. Refunds on delivered orders are counted for you.',
  Other: 'A short note is required.',
};
// The day you started entering transport on outside orders. Earlier days get a quiet note instead of a warning.
export const TRANSPORT_TRACKED_FROM = '2026-12-08';

const naira = (n: number) => `${n < 0 ? '-' : ''}₦${Math.abs(Math.round(n || 0)).toLocaleString()}`;
const parse = (s: string) => new Date(s + 'T00:00:00');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayLabel = (s: string) => {
  const d = parse(s);
  return `${SHORT_DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
};
const input = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm';

export interface PTotals {
  sales: number;
  cost: number;
  delivery: number;
  refunds: number;
  orders: number;
  missing: number;
  est: number;
  old: number;
}
const zero = (): PTotals => ({ sales: 0, cost: 0, delivery: 0, refunds: 0, orders: 0, missing: 0, est: 0, old: 0 });

/** One saved day, for the chosen store (or all) */
export function dayTotals(d: any, sel: string): PTotals {
  const t = zero();
  for (const k of ['inside', 'store', 'food']) {
    if (sel !== 'all' && sel !== k) continue;
    const s = d?.stores?.[k];
    if (!s) continue;
    t.sales += s.sales || 0;
    t.cost += s.itemCost || 0;
    t.delivery += s.deliveryOut || 0;
    t.refunds += s.refundsDone || 0;
    t.orders += s.completed || 0;
    t.missing += d.date >= TRANSPORT_TRACKED_FROM ? s.transportMissing || 0 : 0;
    t.est += s.costEstimated || 0;
  }
  // Saved before the cost breakdown existed and could not be counted again
  if (Number(d?.v || 0) < 3 && t.orders > 0) t.old = 1;
  return t;
}
export const addTotals = (a: PTotals, b: PTotals): PTotals => ({
  sales: a.sales + b.sales,
  cost: a.cost + b.cost,
  delivery: a.delivery + b.delivery,
  refunds: a.refunds + b.refunds,
  orders: a.orders + b.orders,
  missing: a.missing + b.missing,
  est: a.est + b.est,
  old: a.old + b.old,
});
export const profitOf = (t: PTotals, expenses: number) => t.sales - t.cost - t.delivery - t.refunds - expenses;

interface Props {
  days: any[]; // saved day summaries inside the period
  expenses: any[]; // expenses inside the period (voided ones included)
  sel: string;
  from: string;
  to: string;
  byMonth: boolean;
  onChanged: () => void;
  onOpenMonth: (ymd: string) => void;
}

/** Bars and a short list per day (or per month), with a panel to record expenses and mark test orders */
export const ProfitDays: React.FC<Props> = ({ days, expenses, sel, from, to, byMonth, onChanged, onOpenMonth }) => {
  const [showAll, setShowAll] = useState(false);
  const [openDay, setOpenDay] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState(CATEGORIES[0]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [voidId, setVoidId] = useState('');
  const [voidWhy, setVoidWhy] = useState('');
  const [orders, setOrders] = useState<any[] | null>(null);

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const dayShown = openDay || (from === to ? from : '');

  const rows = useMemo(() => {
    const exByDate: Record<string, number> = {};
    if (sel === 'all') for (const e of expenses) if (!e.voided) exByDate[e.date] = (exByDate[e.date] || 0) + (Number(e.amount) || 0);
    const keys = new Set<string>([...days.map((d) => d.date), ...Object.keys(exByDate)]);
    const perDay = Array.from(keys)
      .filter((k) => k >= from && k <= to)
      .sort()
      .map((k) => {
        const d = days.find((x) => x.date === k);
        const t = d ? dayTotals(d, sel) : zero();
        const ex = exByDate[k] || 0;
        return { key: k, t, ex, profit: profitOf(t, ex) };
      })
      .filter((r) => r.t.orders > 0 || r.ex > 0);
    if (!byMonth) return perDay;
    const m: Record<string, { key: string; t: PTotals; ex: number; profit: number }> = {};
    for (const r of perDay) {
      const k = r.key.slice(0, 7);
      const c = (m[k] = m[k] || { key: k + '-01', t: zero(), ex: 0, profit: 0 });
      c.t = addTotals(c.t, r.t);
      c.ex += r.ex;
    }
    return Object.keys(m)
      .sort()
      .map((k) => ({ ...m[k], profit: profitOf(m[k].t, m[k].ex) }));
  }, [days, expenses, sel, from, to, byMonth]);

  // Orders of the opened day (to find test orders)
  useEffect(() => {
    let alive = true;
    setOrders(null);
    if (dayShown && !byMonth) getOrdersOfDay(dayShown).then((o: any[]) => alive && setOrders(o));
    return () => {
      alive = false;
    };
  }, [dayShown, byMonth]);

  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.profit)));
  const list = [...rows].reverse();
  const shown = showAll ? list : list.slice(0, 5);
  const dayExpenses = dayShown ? expenses.filter((e) => e.date === dayShown) : [];
  const label = (k: string) => (byMonth ? MONTHS[parse(k).getMonth()] : dayLabel(k));

  const submit = async () => {
    setMsg('');
    setSaving(true);
    try {
      await addExpense({ date: dayShown, amount, category: cat, note });
      setAmount('');
      setNote('');
      setShowForm(false);
      onChanged();
    } catch (e: any) {
      setMsg(e?.message || 'Could not save. Try again.');
    }
    setSaving(false);
  };
  const doVoid = async () => {
    setMsg('');
    try {
      await voidExpense(voidId, voidWhy);
      setVoidId('');
      setVoidWhy('');
      onChanged();
    } catch (e: any) {
      setMsg(e?.message || 'Could not void. Try again.');
    }
  };
  const toggleTest = async (o: any) => {
    setMsg('');
    try {
      await markOrderTest(o.id, dayShown, !o.isTest);
      setOrders((list0) => (list0 || []).map((x) => (x.id === o.id ? { ...x, isTest: !o.isTest } : x)));
      onChanged();
    } catch (e: any) {
      setMsg('Could not update the order. Check your connection.');
    }
  };

  return (
    <div className="space-y-3">
      {rows.length > 1 && (
        <div>
          <p className="text-[11px] font-bold text-slate-500 pb-1.5">Profit by {byMonth ? 'month' : 'day'}</p>
          <div className="flex items-end gap-[3px] h-20">
            {rows.map((r) => (
              <button
                key={r.key}
                type="button"
                title={`${label(r.key)}: ${naira(r.profit)}`}
                onClick={() => (byMonth ? onOpenMonth(r.key) : setOpenDay(r.key))}
                className="flex-1 h-full flex items-end cursor-pointer"
              >
                <span
                  className={`block w-full rounded-t ${r.profit < 0 ? 'bg-rose-500' : 'bg-[#0e9f55]'} ${dayShown === r.key ? 'opacity-100' : 'opacity-80'}`}
                  style={{ height: `${Math.max(6, (Math.abs(r.profit) / maxAbs) * 100)}%` }}
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {list.length > 0 && (
        <div className="space-y-1.5">
          {shown.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => (byMonth ? onOpenMonth(r.key) : setOpenDay(openDay === r.key ? '' : r.key))}
              className={`w-full flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-left cursor-pointer ${dayShown === r.key ? 'bg-slate-100 dark:bg-slate-800' : 'bg-slate-50 dark:bg-slate-800/60'}`}
            >
              <span className="text-[12px]">
                <span className="font-bold">{label(r.key)}</span>
                <span className="block text-[10px] text-slate-400">
                  {r.t.orders} {r.t.orders === 1 ? 'order' : 'orders'} · paid {naira(r.t.sales)}
                  {r.ex > 0 ? ` · expenses ${naira(r.ex)}` : ''}
                </span>
              </span>
              <span className={`text-[13px] font-extrabold ${r.profit < 0 ? 'text-rose-600' : 'text-[#0e9f55]'}`}>{naira(r.profit)}</span>
            </button>
          ))}
          {list.length > 5 && (
            <button type="button" onClick={() => setShowAll((s) => !s)} className="text-[11px] font-bold text-[#0e9f55] cursor-pointer">
              {showAll ? 'Show fewer' : `Show all ${list.length}`}
            </button>
          )}
        </div>
      )}
      {list.length === 0 && <p className="text-[11px] text-slate-400">No orders or expenses in this period.</p>}

      {dayShown && !byMonth && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-extrabold">{dayShown === todayStr ? `Today, ${dayLabel(dayShown)}` : dayLabel(dayShown)}</p>
            {openDay && from !== to && (
              <button type="button" onClick={() => setOpenDay('')} className="text-[10px] font-bold text-slate-500 cursor-pointer">
                Close
              </button>
            )}
          </div>

          <p className="text-[11px] font-bold text-slate-500">Expenses</p>
          {dayExpenses.length === 0 && <p className="text-[11px] text-slate-400">No expenses recorded for this day.</p>}
          {dayExpenses.map((e) => (
            <div key={e.id} className={`rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 text-[12px] ${e.voided ? 'opacity-60' : ''}`}>
              <div className="flex justify-between gap-2">
                <span className={`font-bold ${e.voided ? 'line-through' : ''}`}>
                  {e.category}
                  {e.addedLate && <span className="ml-1.5 text-[9px] font-bold uppercase text-amber-600">Added later</span>}
                </span>
                <span className={`font-extrabold ${e.voided ? 'line-through' : ''}`}>{naira(e.amount)}</span>
              </div>
              {e.note && <p className="text-[11px] text-slate-500">{e.note}</p>}
              {e.voided ? (
                <p className="text-[10px] text-slate-400">Voided: {e.voidReason}</p>
              ) : voidId === e.id ? (
                <div className="flex gap-1.5 pt-1.5">
                  <input value={voidWhy} onChange={(ev) => setVoidWhy(ev.target.value)} placeholder="Why are you voiding it?" className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-[11px]" />
                  <button type="button" onClick={doVoid} className="px-2.5 rounded-xl bg-rose-600 text-white text-[11px] font-bold cursor-pointer">Void</button>
                  <button type="button" onClick={() => { setVoidId(''); setVoidWhy(''); }} className="px-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-[11px] font-bold cursor-pointer">Cancel</button>
                </div>
              ) : (
                <button type="button" onClick={() => { setVoidId(e.id); setVoidWhy(''); }} className="text-[10px] font-bold text-rose-600 pt-1 cursor-pointer">
                  Void this entry
                </button>
              )}
            </div>
          ))}

          {!showForm ? (
            <button type="button" onClick={() => setShowForm(true)} className="w-full py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[12px] font-bold cursor-pointer">
              Add expense{dayShown !== todayStr ? ' (will be marked as added later)' : ''}
            </button>
          ) : (
            <div className="space-y-2">
              <input type="number" inputMode="numeric" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount in naira" className={input} />
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" onClick={() => setCat(c)} className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${cat === c ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                    {c}
                  </button>
                ))}
              </div>
              {CATEGORY_HINT[cat] && <p className="text-[10px] text-slate-400">{CATEGORY_HINT[cat]}</p>}
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={cat === 'Other' ? 'What was it for? (required)' : 'Note (optional)'} maxLength={200} className={input} />
              <div className="flex gap-2">
                <button type="button" onClick={submit} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-[#0e9f55] text-white text-sm font-bold cursor-pointer disabled:opacity-60">
                  {saving ? 'Saving…' : 'Save expense'}
                </button>
                <button type="button" onClick={() => { setShowForm(false); setMsg(''); }} className="px-4 rounded-xl bg-slate-200 dark:bg-slate-700 text-sm font-bold cursor-pointer">
                  Cancel
                </button>
              </div>
            </div>
          )}
          {msg && <p className="text-[11px] text-rose-600">{msg}</p>}

          <p className="text-[11px] font-bold text-slate-500 pt-1">Orders placed this day</p>
          {orders === null && <p className="text-[11px] text-slate-400">Loading…</p>}
          {orders && orders.length === 0 && <p className="text-[11px] text-slate-400">No orders this day.</p>}
          {orders &&
            orders.map((o) => (
              <div key={o.id} className={`flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2 ${o.isTest ? 'opacity-60' : ''}`}>
                <span className="text-[11px] min-w-0">
                  <span className={`font-bold block truncate ${o.isTest ? 'line-through' : ''}`}>{o.name || o.phone || 'Customer'}</span>
                  <span className="text-[10px] text-slate-400">
                    {naira(o.total)} · {o.status}
                    {o.paid ? '' : ' · unpaid'}
                    {o.isTest ? ' · test' : ''}
                  </span>
                </span>
                <button type="button" onClick={() => toggleTest(o)} className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[10px] font-bold cursor-pointer ${o.isTest ? 'bg-slate-200 dark:bg-slate-700' : 'bg-amber-100 text-amber-800'}`}>
                  {o.isTest ? 'Undo test' : 'Mark as test'}
                </button>
              </div>
            ))}
          <p className="text-[10px] text-slate-400">A test order is left out of every dashboard number. Nothing is deleted.</p>
        </div>
      )}
    </div>
  );
};
