import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getDaySummaries, getExpensesRange, addExpense, voidExpense } from '../api.js';

type View = 'day' | 'month' | 'year';

const CATEGORIES = ['Delivery or transport', 'Price difference', 'Refund or lost item', 'Games or prizes', 'Data and promotion', 'Other'];
const CATEGORY_HINT: Record<string, string> = {
  'Delivery or transport': 'Transport you paid that is not entered on an order.',
  'Price difference': 'A cost price that changed. Do not add it if the order already carries the new cost.',
  'Refund or lost item': 'Food or items already bought and lost. Refunds on delivered orders are counted for you.',
  Other: 'A short note is required.',
};

const naira = (n: number) => `${n < 0 ? '-' : ''}₦${Math.abs(Math.round(n || 0)).toLocaleString()}`;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s: string) => new Date(s + 'T00:00:00');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const card = 'bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3';
const title = 'text-xs font-black uppercase tracking-wider text-slate-500';

// The Dashboard reads many documents, so each period is kept for 5 minutes (expenses are always read fresh)
const summaryCache = new Map<string, { at: number; days: any[] }>();

interface Totals {
  orders: number;
  paid: number;
  cost: number;
  delivery: number;
  refunds: number;
  missing: number;
  est: number;
  oldDays: number;
}
const zero = (): Totals => ({ orders: 0, paid: 0, cost: 0, delivery: 0, refunds: 0, missing: 0, est: 0, oldDays: 0 });

/** One saved day, all stores together */
function dayTotals(d: any): Totals {
  const t = zero();
  if (!d) return t;
  for (const k of ['inside', 'store', 'food']) {
    const s = d.stores?.[k];
    if (!s) continue;
    t.orders += s.completed || 0;
    t.paid += s.sales || 0;
    t.cost += s.itemCost || 0;
    t.delivery += s.deliveryOut || 0;
    t.refunds += s.refundsDone || 0;
    t.missing += s.transportMissing || 0;
    t.est += s.costEstimated || 0;
  }
  // A day saved before the update that could not be counted again has no cost breakdown
  if (Number(d.v || 0) < 3 && t.orders > 0) t.oldDays = 1;
  return t;
}
const add = (a: Totals, b: Totals): Totals => ({
  orders: a.orders + b.orders,
  paid: a.paid + b.paid,
  cost: a.cost + b.cost,
  delivery: a.delivery + b.delivery,
  refunds: a.refunds + b.refunds,
  missing: a.missing + b.missing,
  est: a.est + b.est,
  oldDays: a.oldDays + b.oldDays,
});

const Lines: React.FC<{ t: Totals; expenses: number }> = ({ t, expenses }) => {
  const profit = t.paid - t.cost - t.delivery - t.refunds - expenses;
  const row = (label: string, value: string, strong = false) => (
    <div className="flex justify-between text-[12px]">
      <span className={strong ? 'font-bold text-slate-800 dark:text-slate-100' : 'text-slate-500'}>{label}</span>
      <span className={strong ? 'font-extrabold' : 'font-bold'}>{value}</span>
    </div>
  );
  return (
    <div className="space-y-1.5">
      {row(`Customers paid (${t.orders} ${t.orders === 1 ? 'order' : 'orders'})`, naira(t.paid), true)}
      {row('Item cost', `- ${naira(t.cost)}`)}
      {row('Delivery paid out', `- ${naira(t.delivery)}`)}
      {t.refunds > 0 && row('Refunds on delivered orders', `- ${naira(t.refunds)}`)}
      {row('Expenses', `- ${naira(expenses)}`)}
      <div className="border-t border-slate-200 dark:border-slate-700 pt-1.5 flex justify-between items-center">
        <span className="text-sm font-black">{profit < 0 ? 'Loss' : 'Profit'}</span>
        <span className={`text-lg font-black ${profit < 0 ? 'text-rose-600' : 'text-[#0e9f55]'}`}>{naira(profit)}</span>
      </div>
    </div>
  );
};

const Warnings: React.FC<{ t: Totals }> = ({ t }) => (
  <div className="space-y-1">
    {t.missing > 0 && (
      <p className="text-[10px] text-amber-600">
        {t.missing} outside {t.missing === 1 ? 'order has' : 'orders have'} no transport entered, so this profit is higher than the real one. Enter it on the order in Orders.
      </p>
    )}
    {t.est > 0 && <p className="text-[10px] text-slate-400">Item cost is estimated on {t.est} {t.est === 1 ? 'item' : 'items'} that have no saved cost price.</p>}
    {t.oldDays > 0 && (
      <p className="text-[10px] text-slate-400">
        {t.oldDays} {t.oldDays === 1 ? 'day was' : 'days were'} saved before this view existed and have no cost breakdown, so {t.oldDays === 1 ? 'its' : 'their'} cost and profit show as ₦0 cost.
      </p>
    )}
  </div>
);

export const AdminProfit: React.FC = () => {
  const todayStr = ymd(new Date());
  const [view, setView] = useState<View>('day');
  const [sel, setSel] = useState<string>(todayStr);
  const [days, setDays] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  // Add-expense form
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState(CATEGORIES[0]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [voidId, setVoidId] = useState('');
  const [voidWhy, setVoidWhy] = useState('');

  const y = parse(sel).getFullYear();
  const m = parse(sel).getMonth();
  // The period read from Firestore: the whole year for the year view, otherwise the month of the selected day
  const loadFrom = view === 'year' ? `${y}-01-01` : ymd(new Date(y, m, 1));
  const loadToFull = view === 'year' ? `${y}-12-31` : ymd(new Date(y, m + 1, 0));
  const loadTo = loadToFull > todayStr ? todayStr : loadToFull;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const key = `${loadFrom}_${loadTo}`;
    const hit = summaryCache.get(key);
    const daysP: Promise<any[]> =
      hit && Date.now() - hit.at < 5 * 60000
        ? Promise.resolve(hit.days)
        : getDaySummaries(loadFrom, loadTo).then((d: any[]) => {
            summaryCache.set(key, { at: Date.now(), days: d });
            return d;
          });
    Promise.all([daysP, getExpensesRange(loadFrom, loadTo)]).then(([d, e]) => {
      if (!alive) return;
      setDays(d);
      setExpenses(e);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [loadFrom, loadTo, reload]);

  const byDate = useMemo(() => {
    const map: Record<string, Totals> = {};
    for (const d of days) map[d.date] = dayTotals(d);
    return map;
  }, [days]);
  const liveExpenses = expenses.filter((e) => !e.voided);
  const expByDate = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of expenses) if (!e.voided) map[e.date] = (map[e.date] || 0) + (Number(e.amount) || 0);
    return map;
  }, [expenses]);

  const profitOf = (t: Totals, ex: number) => t.paid - t.cost - t.delivery - t.refunds - ex;
  const dayStr = (s: string) => {
    const d = parse(s);
    return `${SHORT_DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
  };

  /* ---------- navigation ---------- */
  const clamp = (s: string) => (s > todayStr ? todayStr : s);
  const shiftDay = (n: number) => {
    const d = parse(sel);
    d.setDate(d.getDate() + n);
    setSel(clamp(ymd(d)));
  };
  const shiftMonth = (n: number) => setSel(clamp(ymd(new Date(y, m + n, 1))));
  const shiftYear = (n: number) => setSel(clamp(ymd(new Date(y + n, 0, 1))));
  const canGoNext = view === 'day' ? sel < todayStr : view === 'month' ? ymd(new Date(y, m + 1, 1)) <= todayStr : `${y + 1}-01-01` <= todayStr;
  const step = (n: number) => (view === 'day' ? shiftDay(n) : view === 'month' ? shiftMonth(n) : shiftYear(n));
  const heading = view === 'day' ? (sel === todayStr ? `Today, ${dayStr(sel)}` : `${dayStr(sel)} ${y}`) : view === 'month' ? `${MONTHS[m]} ${y}` : String(y);

  /* ---------- period totals ---------- */
  const rangeDays = useMemo(() => {
    if (view === 'day') return [sel];
    const out: string[] = [];
    for (let d = parse(loadFrom); ymd(d) <= loadTo; d.setDate(d.getDate() + 1)) out.push(ymd(d));
    return out;
  }, [view, sel, loadFrom, loadTo]);
  const periodTotals = rangeDays.reduce((a, k) => add(a, byDate[k] || zero()), zero());
  const periodExpenses = rangeDays.reduce((a, k) => a + (expByDate[k] || 0), 0);
  const dayExpenses = expenses.filter((e) => e.date === sel);

  const submit = async () => {
    setMsg('');
    setSaving(true);
    try {
      await addExpense({ date: sel, amount, category: cat, note });
      setAmount('');
      setNote('');
      setReload((n) => n + 1);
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
      setReload((n) => n + 1);
    } catch (e: any) {
      setMsg(e?.message || 'Could not void. Try again.');
    }
  };

  const monthRows = (() => {
    if (view !== 'month') return [];
    return rangeDays
      .map((k) => ({ k, t: byDate[k] || zero(), ex: expByDate[k] || 0 }))
      .filter((r) => r.t.orders > 0 || r.ex > 0)
      .reverse();
  })();
  const yearRows = (() => {
    if (view !== 'year') return [];
    const rows: { mi: number; t: Totals; ex: number }[] = [];
    for (let mi = 0; mi < 12; mi++) {
      let t = zero();
      let ex = 0;
      for (const k of rangeDays) {
        if (parse(k).getMonth() !== mi) continue;
        t = add(t, byDate[k] || zero());
        ex += expByDate[k] || 0;
      }
      if (t.orders > 0 || ex > 0) rows.push({ mi, t, ex });
    }
    return rows.reverse();
  })();

  return (
    <div className={card}>
      <p className={title}>Profit and loss</p>

      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
        {(['day', 'month', 'year'] as View[]).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`py-1.5 rounded-xl text-[11px] font-bold cursor-pointer capitalize ${view === v ? 'bg-white dark:bg-slate-900 shadow-xs text-[#0e9f55]' : 'text-slate-500'}`}
          >
            {v}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => step(-1)} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 cursor-pointer" aria-label="Previous">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-center">
          <span className="block text-sm font-extrabold">{heading}</span>
          {view === 'day' && (
            <input
              type="date"
              value={sel}
              max={todayStr}
              onChange={(e) => e.target.value && setSel(clamp(e.target.value))}
              className="text-[10px] text-slate-500 bg-transparent text-center"
            />
          )}
        </div>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={!canGoNext}
          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 cursor-pointer disabled:opacity-30"
          aria-label="Next"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {loading ? (
        <p className="text-xs text-slate-400">Counting… The first time can take a moment while older days are counted again.</p>
      ) : (
        <>
          <Lines t={periodTotals} expenses={periodExpenses} />
          <Warnings t={periodTotals} />

          {view === 'day' && (
            <div className="space-y-3 pt-1">
              <p className="text-[11px] font-bold text-slate-500">Expenses for this day</p>
              {dayExpenses.length === 0 && <p className="text-[11px] text-slate-400">No expenses recorded for this day.</p>}
              {dayExpenses.map((e) => (
                <div key={e.id} className={`rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5 text-[12px] ${e.voided ? 'opacity-60' : ''}`}>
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
                      <input
                        value={voidWhy}
                        onChange={(ev) => setVoidWhy(ev.target.value)}
                        placeholder="Why are you voiding it?"
                        className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-[11px]"
                      />
                      <button type="button" onClick={doVoid} className="px-2.5 rounded-xl bg-rose-600 text-white text-[11px] font-bold cursor-pointer">
                        Void
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVoidId('');
                          setVoidWhy('');
                        }}
                        className="px-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-[11px] font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setVoidId(e.id);
                        setVoidWhy('');
                      }}
                      className="text-[10px] font-bold text-rose-600 pt-1 cursor-pointer"
                    >
                      Void this entry
                    </button>
                  )}
                </div>
              ))}

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <p className="text-[11px] font-bold text-slate-500">
                  Add an expense to {sel === todayStr ? 'today' : dayStr(sel)}
                  {sel !== todayStr && <span className="text-amber-600"> (it will be marked as added later)</span>}
                </p>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Amount in naira"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                />
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCat(c)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${cat === c ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                {CATEGORY_HINT[cat] && <p className="text-[10px] text-slate-400">{CATEGORY_HINT[cat]}</p>}
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={cat === 'Other' ? 'What was it for? (required)' : 'Note (optional)'}
                  maxLength={200}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                />
                {msg && <p className="text-[11px] text-rose-600">{msg}</p>}
                <button
                  type="button"
                  onClick={submit}
                  disabled={saving}
                  className="w-full py-2.5 rounded-xl bg-[#0e9f55] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save expense'}
                </button>
              </div>
            </div>
          )}

          {view === 'month' && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-bold text-slate-500">Days with orders or expenses (tap a day to open it)</p>
              {monthRows.length === 0 && <p className="text-[11px] text-slate-400">No orders or expenses this month.</p>}
              {monthRows.map(({ k, t, ex }) => {
                const p = profitOf(t, ex);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setSel(k);
                      setView('day');
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-left cursor-pointer"
                  >
                    <span className="text-[12px]">
                      <span className="font-bold">{dayStr(k)}</span>
                      <span className="block text-[10px] text-slate-400">
                        {t.orders} {t.orders === 1 ? 'order' : 'orders'} · paid {naira(t.paid)}
                        {ex > 0 ? ` · expenses ${naira(ex)}` : ''}
                      </span>
                    </span>
                    <span className={`text-[13px] font-extrabold ${p < 0 ? 'text-rose-600' : 'text-[#0e9f55]'}`}>{naira(p)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {view === 'year' && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-bold text-slate-500">Months (tap a month to open it)</p>
              {yearRows.length === 0 && <p className="text-[11px] text-slate-400">No orders or expenses this year.</p>}
              {yearRows.map(({ mi, t, ex }) => {
                const p = profitOf(t, ex);
                return (
                  <button
                    key={mi}
                    type="button"
                    onClick={() => {
                      setSel(clamp(ymd(new Date(y, mi, 1))));
                      setView('month');
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-left cursor-pointer"
                  >
                    <span className="text-[12px]">
                      <span className="font-bold">{MONTHS[mi]}</span>
                      <span className="block text-[10px] text-slate-400">
                        {t.orders} {t.orders === 1 ? 'order' : 'orders'} · paid {naira(t.paid)}
                        {ex > 0 ? ` · expenses ${naira(ex)}` : ''}
                      </span>
                    </span>
                    <span className={`text-[13px] font-extrabold ${p < 0 ? 'text-rose-600' : 'text-[#0e9f55]'}`}>{naira(p)}</span>
                  </button>
                );
              })}
            </div>
          )}
          <p className="text-[10px] text-slate-400">
            An order counts on the day it was placed. Profit = customers paid, minus item cost, minus delivery paid out, minus refunds on delivered orders, minus expenses.
            {view !== 'day' && liveExpenses.length > 0 ? ` ${liveExpenses.length} expense ${liveExpenses.length === 1 ? 'entry' : 'entries'} counted in this period.` : ''}
          </p>
        </>
      )}
    </div>
  );
};
