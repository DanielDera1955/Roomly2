import React, { useEffect, useMemo, useState } from 'react';
import { TrendingUp, TrendingDown, Minus, ChevronLeft, ChevronRight } from 'lucide-react';
import { getDaySummaries, getRequestsRange, getSettlementsRange, getProductsFresh, isOverdue, getCustomerNames, getCreditsRange, getExpensesRange } from '../api.js';
import { storeOfSource, STORE_LABEL, StoreKey, SETTLE_BY_HOUR } from '../config';
import { ProfitDays, TRANSPORT_TRACKED_FROM } from './AdminProfit';

type Range = 1 | 7 | 30 | 'month' | 'year';
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
type Sel = 'all' | StoreKey;
const STORES: StoreKey[] = ['inside', 'store', 'food'];
const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString()}`;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const card = 'bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3';
const title = 'text-xs font-black uppercase tracking-wider text-slate-500';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Add up the chosen stores across days */
function aggregate(days: any[], sel: Sel) {
  const t: any = { itemCost: 0, deliveryOut: 0, refundsDone: 0, costEst: 0, transportMissing: 0, old: {}, placed: 0, unpaid: 0, completed: 0, sales: 0, earnings: 0, late: 0, firstTime: 0, products: {}, categories: {}, hours: {}, hostels: {}, batches: {}, customers: {}, oos: {}, team: {}, weekdays: {}, byStore: {}, v2: { days: 0, from: '', newCust: 0, repeatPhones: {}, completed: 0, tracked: 0, trackedBatch: 0, deliveryPaid: 0, deliveryWaived: 0, transport: 0, trackedMargin: 0, trackedDelivery: 0, trackedRefunds: 0, trackedCredits: 0, realProfit: 0, refundCount: 0, refundTotal: 0, refundReasons: {}, creditUsed: 0 } };
  const addMap = (into: any, from: any) => Object.entries(from || {}).forEach(([k, v]: any) => (into[k] = (into[k] || 0) + v));
  for (const d of days) {
    const wd = new Date(d.date + 'T00:00:00').getDay();
    // Real profit tracking: only days saved after the update carry these numbers (older days stay exactly as they were)
    const isV2 = Number(d.v) >= 2;
    if (isV2) {
      t.v2.days++;
      if (!t.v2.from || d.date < t.v2.from) t.v2.from = d.date;
    }
    for (const k of STORES) {
      if (sel !== 'all' && sel !== k) continue;
      const s = d.stores?.[k];
      if (!s) continue;
      ['placed', 'unpaid', 'completed', 'sales', 'earnings', 'late', 'firstTime'].forEach((f) => (t[f] += s[f] || 0));
      // Profit parts (days saved before the cost breakdown existed carry none of these)
      t.itemCost += s.itemCost || 0;
      t.deliveryOut += s.deliveryOut || 0;
      t.refundsDone += s.refundsDone || 0;
      t.costEst += s.costEstimated || 0;
      if (d.date >= TRANSPORT_TRACKED_FROM) t.transportMissing += s.transportMissing || 0;
      if (Number(d.v || 0) < 3 && (s.completed || 0) > 0) t.old[d.date] = 1;
      if (isV2) {
        ['newCust', 'tracked', 'trackedBatch', 'deliveryPaid', 'deliveryWaived', 'transport', 'trackedMargin', 'trackedDelivery', 'trackedRefunds', 'trackedCredits', 'realProfit', 'refundCount', 'refundTotal', 'creditUsed'].forEach((f) => (t.v2[f] += s[f] || 0));
        t.v2.completed += s.v2completed || 0;
        addMap(t.v2.repeatPhones, s.repeatPhones);
        Object.entries(s.refundReasons || {}).forEach(([key, r]: any) => {
          const c = (t.v2.refundReasons[key] = t.v2.refundReasons[key] || { n: 0, amt: 0 });
          c.n += r.n || 0;
          c.amt += r.amt || 0;
        });
      }
      const bs = (t.byStore[k] = t.byStore[k] || { sales: 0, earnings: 0, completed: 0 });
      bs.sales += s.sales || 0;
      bs.earnings += s.earnings || 0;
      bs.completed += s.completed || 0;
      t.weekdays[wd] = (t.weekdays[wd] || 0) + ((s.placed || 0) - (s.unpaid || 0));
      ['hours', 'hostels', 'batches', 'customers', 'oos'].forEach((f) => addMap(t[f], s[f]));
      Object.entries(s.products || {}).forEach(([key, p]: any) => {
        const c = (t.products[key] = t.products[key] || { name: p.name, category: p.category, qty: 0, sales: 0, earnings: 0 });
        c.qty += p.qty;
        c.sales += p.sales;
        c.earnings += p.earnings;
      });
      Object.entries(s.categories || {}).forEach(([key, p]: any) => {
        const c = (t.categories[key] = t.categories[key] || { qty: 0, sales: 0, earnings: 0 });
        c.qty += p.qty;
        c.sales += p.sales;
        c.earnings += p.earnings;
      });
      Object.entries(s.team || {}).forEach(([key, p]: any) => {
        const c = (t.team[key] = t.team[key] || { orders: 0, confirmMins: 0, confirmed: 0 });
        c.orders += p.orders;
        c.confirmMins += p.confirmMins;
        c.confirmed += p.confirmed;
      });
    }
  }
  return t;
}

const Trend: React.FC<{ now: number; before: number }> = ({ now, before }) => {
  if (!before && !now) return <span className="text-[10px] text-slate-400">no change</span>;
  if (!before) return <span className="text-[10px] font-bold text-[#0e9f55]">new</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const Icon = pct > 0 ? TrendingUp : pct < 0 ? TrendingDown : Minus;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold ${pct > 0 ? 'text-[#0e9f55]' : pct < 0 ? 'text-rose-600' : 'text-slate-400'}`}>
      <Icon className="w-3 h-3" />
      {pct > 0 ? '+' : ''}
      {pct}%
    </span>
  );
};

const Stat: React.FC<{ label: string; value: string; now: number; before: number; sub?: string }> = ({ label, value, now, before, sub }) => (
  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
    <span className="block text-[10px] font-bold uppercase text-slate-500">{label}</span>
    <span className="block text-base font-extrabold text-slate-900 dark:text-white">{value}</span>
    <span className="flex items-center gap-1">
      <Trend now={now} before={before} />
      {sub && <span className="text-[10px] text-slate-400">{sub}</span>}
    </span>
  </div>
);

/** Horizontal bars: rows of [label, value, shown text] */
const Bars: React.FC<{ rows: [string, number, string][]; color?: string; empty?: string }> = ({ rows, color = 'bg-[#0e9f55]', empty = 'Nothing yet.' }) => {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  if (!rows.length) return <p className="text-xs text-slate-400">{empty}</p>;
  return (
    <div className="space-y-1.5">
      {rows.map(([label, v, shown], i) => (
        <div key={i} className="text-xs">
          <div className="flex justify-between gap-2">
            <span className="truncate">{label}</span>
            <span className="shrink-0 font-bold">{shown}</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(3, (v / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
};

const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

// The Dashboard's numbers cost many reads, so each range is kept for 5 minutes (the header Refresh button clears it)
const insightsCache = new Map<string, { at: number; data: [any[], any[], any[], any[], any, any[]] }>();
export function clearInsightsCache() {
  insightsCache.clear();
}

/** Admin Dashboard: where you make money, what sells, who buys, when, what is missing, and how the team performs */
export const AdminInsights: React.FC = () => {
  const [range, setRange] = useState<Range>(7);
  const [anchor, setAnchor] = useState<string>(ymd(new Date()));
  const [expenses, setExpenses] = useState<any[]>([]);
  const [reload, setReload] = useState(0);
  const [sel, setSel] = useState<Sel>('all');
  const [days, setDays] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [credits, setCredits] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const today = new Date();
  const anchorDate = new Date(anchor + 'T00:00:00');
  const ay = anchorDate.getFullYear();
  const am = anchorDate.getMonth();
  let start: Date;
  let end: Date;
  let prevStart: Date;
  if (range === 'month') {
    start = new Date(ay, am, 1);
    end = new Date(ay, am + 1, 0);
    prevStart = new Date(ay, am - 1, 1);
  } else if (range === 'year') {
    start = new Date(ay, 0, 1);
    end = new Date(ay, 11, 31);
    prevStart = new Date(ay - 1, 0, 1);
  } else {
    start = new Date(today);
    start.setDate(today.getDate() - (range - 1));
    end = today;
    prevStart = new Date(start);
    prevStart.setDate(start.getDate() - range);
  }
  if (end > today) end = today;
  const from = ymd(start);
  const to = ymd(end);
  const shiftAnchor = (n: number) => setAnchor(ymd(range === 'year' ? new Date(ay + n, 0, 1) : new Date(ay, am + n, 1)));
  const canNext = range === 'year' ? ay + 1 <= today.getFullYear() : new Date(ay, am + 1, 1) <= today;

  useEffect(() => {
    let alive = true;
    const cacheKey = `${range}|${from}`;
    const hit = insightsCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 5 * 60000) {
      const [d, r, s, p, cr, ex] = hit.data;
      setExpenses(ex);
      setDays(d);
      setRequests(r);
      setSettlements(s);
      setCatalog(p);
      setCredits(cr);
      setLoading(false);
      return () => {
        alive = false;
      };
    }
    setLoading(true);
    const fromMs = new Date(from + 'T00:00:00').getTime();
    Promise.all([getDaySummaries(ymd(prevStart), to), getRequestsRange(from, to), getSettlementsRange(from, to), getProductsFresh(), getCreditsRange(fromMs, new Date(to + 'T23:59:59').getTime()), getExpensesRange(ymd(prevStart), to)]).then(
      ([d, r, s, p, cr, ex]) => {
        if (!alive) return;
        insightsCache.set(cacheKey, { at: Date.now(), data: [d, r, s, p, cr, ex] });
        setExpenses(ex);
        setDays(d);
        setRequests(r);
        setSettlements(s);
        setCatalog(p);
        setCredits(cr);
        setLoading(false);
      }
    );
    return () => {
      alive = false;
    };
  }, [range, anchor, reload]);

  const now = useMemo(() => aggregate(days.filter((d) => d.date >= from), sel), [days, sel, from]);
  const before = useMemo(() => aggregate(days.filter((d) => d.date < from), sel), [days, sel, from]);

  const paidOrders = now.placed - now.unpaid;
  const aov = now.completed ? now.sales / now.completed : 0;
  const aovBefore = before.completed ? before.sales / before.completed : 0;
  const customers = Object.values(now.customers) as number[];
  const active = customers.length;
  const repeaters = customers.filter((n) => n > 1).length;

  const products = Object.values(now.products) as any[];
  const topQty = [...products].sort((a, b) => b.qty - a.qty).slice(0, 10);
  const topEarn = [...products].sort((a, b) => b.earnings - a.earnings).slice(0, 10);
  const cats = (Object.entries(now.categories) as [string, any][]).sort((a, b) => b[1].earnings - a[1].earnings).slice(0, 8);
  const soldNames = new Set(products.map((p) => p.name));
  const slow = catalog.filter((p) => p.isAvailable !== false && (sel === 'all' || storeOfSource(p.source) === sel) && !soldNames.has(p.name));

  const reqCounts: Record<string, number> = {};
  requests
    .filter((r) => sel === 'all' || r.side === sel)
    .forEach((r) => (r.items || []).forEach((i: any) => {
      const k = String(i.name || '').trim().toLowerCase();
      if (k) reqCounts[k] = (reqCounts[k] || 0) + 1;
    }));
  const topReq = Object.entries(reqCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);

  const kindOf: Record<string, StoreKey> = { runner: 'inside', store: 'store', food: 'food' };
  const teamExtra: Record<string, { objections: number; late: number }> = {};
  settlements
    .filter((s) => sel === 'all' || kindOf[s.kind] === sel)
    .forEach((s) => {
      const e = (teamExtra[s.name] = teamExtra[s.name] || { objections: 0, late: 0 });
      e.objections += Object.keys(s.objections || {}).length;
      const due = new Date(s.date + 'T00:00:00');
      due.setDate(due.getDate() + 1);
      due.setHours(SETTLE_BY_HOUR, 0, 0, 0);
      const lateSettle = s.settled ? s.settledAt && Date.parse(s.settledAt) > due.getTime() : (s.due || 0) > 0 && isOverdue([s.date]);
      if (lateSettle) e.late++;
    });
  const teamNames = Array.from(new Set([...Object.keys(now.team), ...Object.keys(teamExtra)]));

  const hours = (Object.entries(now.hours) as [string, number][]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  // Real profit and leaks (tracked from the update; older days are left as they were)
  const v2 = now.v2;
  const v2Repeat = Object.keys(v2.repeatPhones).length;
  const refundRows = (Object.entries(v2.refundReasons) as [string, any][]).sort((a, b) => b[1].amt - a[1].amt);
  const creditsIssued: any[] = (credits?.issued || []).filter((c: any) => c.kind === 'admin');
  const gamesCredits: any[] = (credits?.issued || []).filter((c: any) => c.kind !== 'admin');
  const creditReasons: Record<string, { n: number; amt: number }> = {};
  creditsIssued.forEach((c) => {
    const k = c.reason || 'No reason';
    const e = (creditReasons[k] = creditReasons[k] || { n: 0, amt: 0 });
    e.n++;
    e.amt += c.value;
  });
  const creditsIssuedTotal = creditsIssued.reduce((t: number, c: any) => t + c.value, 0);
  const fromLabel = v2.from ? new Date(v2.from + 'T00:00:00').toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
  const rangeLabel = range === 1 ? 'today' : range === 'month' ? `${MONTH_NAMES[am]} ${ay}` : range === 'year' ? String(ay) : `the last ${range} days`;
  // Profit = sales - item cost - delivery paid out - refunds on delivered orders - expenses (expenses are not split by store)
  const inPeriod = (e: any) => !e.voided && e.date >= from && e.date <= to;
  const exNow = sel === 'all' ? expenses.filter(inPeriod).reduce((t: number, e: any) => t + (Number(e.amount) || 0), 0) : 0;
  const exBefore = sel === 'all' ? expenses.filter((e: any) => !e.voided && e.date < from).reduce((t: number, e: any) => t + (Number(e.amount) || 0), 0) : 0;
  const costNow = now.itemCost + now.deliveryOut + now.refundsDone + exNow;
  const profitNow = now.sales - costNow;
  const profitBefore = before.sales - (before.itemCost + before.deliveryOut + before.refundsDone + exBefore);
  const oldCount = Object.keys(now.old).length;

  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 overflow-x-auto">
        {([1, 7, 30, 'month', 'year'] as Range[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => {
              setRange(r);
              setAnchor(ymd(new Date()));
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${range === r ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}`}
          >
            {r === 1 ? 'Today' : r === 'month' ? 'Month' : r === 'year' ? 'Year' : `${r} days`}
          </button>
        ))}
      </div>
      {(range === 'month' || range === 'year') && (
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => shiftAnchor(-1)} className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer" aria-label="Previous">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-extrabold">{range === 'month' ? `${MONTH_NAMES[am]} ${ay}` : ay}</span>
          <button type="button" onClick={() => shiftAnchor(1)} disabled={!canNext} className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer disabled:opacity-30" aria-label="Next">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
        {(['all', ...STORES] as Sel[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setSel(k)}
            className={`py-1.5 rounded-xl text-[10px] font-bold cursor-pointer ${sel === k ? 'bg-white dark:bg-slate-900 shadow-xs text-[#0e9f55]' : 'text-slate-500'}`}
          >
            {k === 'all' ? 'All stores' : STORE_LABEL[k]}
          </button>
        ))}
      </div>

      {loading ? (
        <div className={card}>
          <p className="text-xs text-slate-400">Counting… The first time can take a moment while past orders are imported.</p>
        </div>
      ) : (
        <>
          {/* 1. Money: sales, costs, profit, orders */}
          <div className={card}>
            <p className={title}>Money ({rangeLabel})</p>
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Sales" value={naira(now.sales)} now={now.sales} before={before.sales} sub="students paid" />
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-slate-500">Costs</span>
                <span className="block text-base font-extrabold text-slate-900 dark:text-white">{naira(costNow)}</span>
                <span className="block text-[10px] text-slate-400 leading-snug">
                  Items {naira(now.itemCost)}
                  <br />
                  Delivery {naira(now.deliveryOut)}
                  {now.refundsDone > 0 && (
                    <>
                      <br />
                      Refunds {naira(now.refundsDone)}
                    </>
                  )}
                  {sel === 'all' && (
                    <>
                      <br />
                      Expenses {naira(exNow)}
                    </>
                  )}
                </span>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-slate-500">Profit</span>
                <span className={`block text-base font-extrabold ${profitNow < 0 ? 'text-rose-600' : 'text-[#0e9f55]'}`}>{naira(profitNow)}</span>
                <span className="flex items-center gap-1">
                  <Trend now={profitNow} before={profitBefore} />
                  {sel !== 'all' && <span className="text-[10px] text-slate-400">before expenses</span>}
                </span>
              </div>
              <Stat label="Orders" value={String(now.completed)} now={now.completed} before={before.completed} sub={`average ${naira(aov)}`} />
            </div>
            {now.transportMissing > 0 && (
              <p className="text-[10px] text-amber-600">
                {now.transportMissing} outside {now.transportMissing === 1 ? 'order has' : 'orders have'} no transport entered, so profit is higher than the real one. Enter it on the order in Orders.
              </p>
            )}
            {now.costEst > 0 && <p className="text-[10px] text-slate-400">Item cost is estimated on {now.costEst} {now.costEst === 1 ? 'item' : 'items'} with no saved cost price.</p>}
            {oldCount > 0 && <p className="text-[10px] text-slate-400">{oldCount} {oldCount === 1 ? 'day was' : 'days were'} saved before the cost breakdown existed, so its profit is not reliable.</p>}

            <ProfitDays
              days={days.filter((d) => d.date >= from)}
              expenses={expenses.filter((e: any) => e.date >= from && e.date <= to)}
              sel={sel}
              from={from}
              to={to}
              byMonth={range === 'year'}
              onChanged={() => {
                insightsCache.clear();
                setReload((n) => n + 1);
              }}
              onOpenMonth={(d) => {
                setRange('month');
                setAnchor(d);
              }}
            />

            {sel === 'all' && (
              <>
                <p className="text-[11px] font-bold text-slate-500 pt-1">Where your sales come from</p>
                <Bars rows={STORES.map((k) => [STORE_LABEL[k], now.byStore[k]?.sales || 0, `${naira(now.byStore[k]?.sales || 0)} · ${now.byStore[k]?.completed || 0} orders`])} />
              </>
            )}
            <p className="text-[10px] text-slate-400">
              Trend arrows compare with the period before. An order counts on the day it was placed. Profit = sales, minus item cost, minus delivery paid out, minus refunds on delivered orders, minus expenses.
            </p>
          </div>


          {/* 1b. Real profit, delivery, refunds and credits (tracked from the update) */}
          <div className={card}>
            <p className={title}>Customers, refunds and credits</p>
            {v2.days === 0 ? (
              <p className="text-[11px] text-slate-500">Nothing tracked in this period yet.</p>
            ) : (
              <>
                <p className="text-[11px] font-bold text-slate-500 pt-1">New and repeat customers</p>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">New customers</span>
                    <span className="block text-base font-extrabold">{v2.newCust}</span>
                    <span className="block text-[10px] text-slate-400">first order</span>
                  </div>
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Repeat customers</span>
                    <span className="block text-base font-extrabold">{v2Repeat}</span>
                    <span className="block text-[10px] text-slate-400">ordered again</span>
                  </div>
                </div>

                <p className="text-[11px] font-bold text-slate-500 pt-1">
                  Refunds: {v2.refundCount} ({naira(v2.refundTotal)})
                </p>
                <Bars rows={refundRows.map(([k, r]) => [k, r.amt, `${naira(r.amt)} · ${r.n}`])} color="bg-rose-500" empty="No refunds in this period." />
              </>
            )}

            <p className="text-[11px] font-bold text-slate-500 pt-1">
              Credits given by hand: {creditsIssued.length} ({naira(creditsIssuedTotal)})
            </p>
            <Bars
              rows={(Object.entries(creditReasons) as [string, { n: number; amt: number }][]).sort((a, b) => b[1].amt - a[1].amt).map(([k, r]) => [k, r.amt, `${naira(r.amt)} · ${r.n}`])}
              color="bg-amber-500"
              empty="No credits given by hand in this period."
            />
            <p className="text-[10px] text-slate-400">
              Games rewards issued: {gamesCredits.length}. Used in this period: {naira(credits?.usedValue || 0)}. Still unused: {naira(credits?.outstanding || 0)} ({credits?.outstandingCount || 0}), which costs you only when the customer uses it.
            </p>
          </div>

          {/* 2. Products */}
          <div className={card}>
            <p className={title}>Products</p>
            <p className="text-[11px] font-bold text-slate-500">Most ordered</p>
            <Bars rows={topQty.map((p) => [p.name, p.qty, `${p.qty} sold`])} empty="No completed orders yet." />
            <p className="text-[11px] font-bold text-slate-500 pt-1">Make you the most money</p>
            <Bars rows={topEarn.map((p) => [p.name, p.earnings, naira(p.earnings)])} color="bg-amber-500" empty="No completed orders yet." />
            <p className="text-[11px] font-bold text-slate-500 pt-1">Best categories</p>
            <Bars rows={cats.map(([k, c]) => [k, c.earnings, `${naira(c.earnings)} · ${c.qty} sold`])} color="bg-teal-600" />
            <p className="text-[11px] font-bold text-slate-500 pt-1">Slow movers: no orders in {rangeLabel} ({slow.length})</p>
            <p className="text-[11px] text-slate-500">
              {slow.length ? slow.slice(0, 12).map((p) => p.name).join(', ') + (slow.length > 12 ? '…' : '') : 'Everything sold at least once.'}
            </p>
          </div>

          {/* 3. Customers */}
          <div className={card}>
            <p className={title}>Customers</p>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-slate-500">Active</span>
                <span className="block text-base font-extrabold">{active}</span>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-slate-500">New orders</span>
                <span className="block text-base font-extrabold">{now.firstTime}</span>
                <span className="block text-[10px] text-slate-400">returning {Math.max(0, paidOrders - now.firstTime)}</span>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-slate-500">Repeat rate</span>
                <span className="block text-base font-extrabold">{active ? Math.round((repeaters / active) * 100) : 0}%</span>
                <span className="block text-[10px] text-slate-400">ordered 2+ times</span>
              </div>
            </div>
            <p className="text-[11px] font-bold text-slate-500">Orders by hostel</p>
            <Bars rows={(Object.entries(now.hostels) as [string, number][]).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, `${v}`])} color="bg-blue-500" />
          </div>

          <QuietRegulars />

          {/* 4. Timing and batches */}
          <div className={card}>
            <p className={title}>Timing and batches</p>
            <p className="text-[11px] font-bold text-slate-500">Busiest days</p>
            <Bars rows={[1, 2, 3, 4, 5, 6, 0].map((d) => [WEEKDAYS[d], now.weekdays[d] || 0, `${now.weekdays[d] || 0}`] as [string, number, string])} color="bg-violet-500" />
            <p className="text-[11px] font-bold text-slate-500 pt-1">Busiest ordering hours</p>
            <Bars rows={hours.map(([h, v]) => [hourLabel(Number(h)), v, `${v}`])} color="bg-violet-500" />
            <p className="text-[11px] font-bold text-slate-500 pt-1">Orders per batch</p>
            <Bars rows={(Object.entries(now.batches) as [string, number][]).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, `${v}`])} color="bg-teal-600" />
            <div className="grid grid-cols-2 gap-2 text-xs pt-1">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-slate-500">Late orders</span>
                <span className="block text-base font-extrabold">{now.late}</span>
                <span className="block text-[10px] text-slate-400">accepted the next batch</span>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                <span className="block text-[10px] font-bold uppercase text-slate-500">Payment drop-off</span>
                <span className="block text-base font-extrabold">{now.placed ? Math.round((now.unpaid / now.placed) * 100) : 0}%</span>
                <span className="block text-[10px] text-slate-400">
                  {now.unpaid} of {now.placed} orders never paid
                </span>
              </div>
            </div>
          </div>

          {/* 5. Demand you're missing */}
          <div className={card}>
            <p className={title}>Demand you're missing</p>
            <p className="text-[11px] font-bold text-slate-500">Most requested products</p>
            <Bars rows={topReq.map(([k, v]) => [k, v, `${v} request${v === 1 ? '' : 's'}`])} color="bg-rose-500" empty="No product requests in this period." />
            <p className="text-[11px] font-bold text-slate-500 pt-1">If out of stock, students chose</p>
            <Bars
              rows={[
                ['Refund', now.oos.refund || 0, `${now.oos.refund || 0}`],
                ["Tomorrow's batch", now.oos.tomorrow || 0, `${now.oos.tomorrow || 0}`],
                ['Same-category swap', now.oos.swap || 0, `${now.oos.swap || 0}`],
              ]}
              color="bg-slate-500"
            />
          </div>

          {/* 6. Team */}
          <div className={card}>
            <p className={title}>Team performance</p>
            {teamNames.length === 0 && <p className="text-xs text-slate-400">No completed orders yet.</p>}
            {teamNames.map((n) => {
              const t = now.team[n] || { orders: 0, confirmMins: 0, confirmed: 0 };
              const e = teamExtra[n] || { objections: 0, late: 0 };
              return (
                <div key={n} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
                  <span className="min-w-0">
                    <strong className="truncate block">{n}</strong>
                    <span className="text-[11px] text-slate-500">
                      {t.confirmed ? `confirms payment in ~${Math.round(t.confirmMins / t.confirmed)} min` : 'no confirm time yet'} · {e.objections} objection(s) ·{' '}
                      <span className={e.late ? 'text-rose-600 font-bold' : ''}>{e.late} late settlement(s)</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <strong className="block">{t.orders}</strong>
                    <span className="text-[10px] text-slate-400">orders</span>
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

/** Regulars going quiet: 4+ orders in the 30 days before last week, none in the last 7 days */
const QuietRegulars: React.FC = () => {
  const [rows, setRows] = useState<{ phone: string; name: string; orders: number; last: string }[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    const today = new Date();
    const from = new Date(today);
    from.setDate(today.getDate() - 37);
    const quietFrom = new Date(today);
    quietFrom.setDate(today.getDate() - 6);
    const [days, names] = await Promise.all([getDaySummaries(ymd(from), ymd(today)), getCustomerNames()]);
    const quietKey = ymd(quietFrom);
    const before: Record<string, number> = {};
    const recent = new Set<string>();
    const last: Record<string, string> = {};
    for (const d of days) {
      for (const st of Object.values(d.stores || {}) as any[]) {
        for (const [phone, n] of Object.entries(st.customers || {}) as [string, number][]) {
          if (d.date >= quietKey) recent.add(phone);
          else before[phone] = (before[phone] || 0) + n;
          if (!last[phone] || d.date > last[phone]) last[phone] = d.date;
        }
      }
    }
    setRows(
      Object.entries(before)
        .filter(([phone, n]) => n >= 4 && !recent.has(phone))
        .map(([phone, n]) => ({ phone, name: names[phone] || '', orders: n, last: last[phone] }))
        .sort((a, b) => b.orders - a.orders)
    );
    setBusy(false);
  };

  const daysAgo = (date: string) => Math.round((Date.now() - new Date(date + 'T12:00:00').getTime()) / 86400000);
  const waLink = (r: { phone: string; name: string }) => {
    const intl = r.phone.replace(/\D/g, '').replace(/^0/, '234');
    const first = r.name.trim().split(/\s+/)[0];
    const msg = `Hi${first ? ' ' + first : ''}, it's Daniel from Roomly. Noticed you haven't ordered in a while. Was anything off with your last order? Your feedback helps us get it right.`;
    return `https://wa.me/${intl}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-black uppercase tracking-wider text-slate-500">Quiet regulars</p>
          <p className="text-[11px] text-slate-400">4+ orders in the month before, none in the last 7 days</p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={load}
          className="shrink-0 px-3 py-1.5 rounded-xl bg-[#0e9f55] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
        >
          {busy ? 'Checking…' : rows ? 'Refresh' : 'Find them'}
        </button>
      </div>
      {rows && rows.length === 0 && <p className="text-xs text-slate-400">No regulars have gone quiet. Good sign.</p>}
      {rows?.map((r) => (
        <div key={r.phone} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
          <span className="min-w-0">
            <strong className="block truncate">{r.name || 'Student'}</strong>
            <span className="text-[11px] text-slate-500">
              {r.phone} · {r.orders} orders · last {daysAgo(r.last)} days ago
            </span>
          </span>
          <a
            href={waLink(r)}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 px-3 py-1.5 rounded-lg bg-[#25D366] text-white font-bold"
          >
            WhatsApp
          </a>
        </div>
      ))}
      <p className="text-[10px] text-slate-400">Send one personal message. If they don't reply, leave it there.</p>
    </div>
  );
};
