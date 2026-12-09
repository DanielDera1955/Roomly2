import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Send } from 'lucide-react';
import { OrderRecord, orderStageOf, gateEndMsOf } from '../types';
import { playChime } from '../sound';
import { ROOMLY_SUPPORT_PHONE, waNumber } from '../api.js';

/** Red bar when an order has just arrived. Change this one class to restyle it (for example bg-[#0e9f55] for green). */
const BAR_COLOR = 'bg-rose-600';
/** An arrived order only counts as "just arrived" for this long */
const FRESH_MS = 6 * 60 * 60 * 1000;
const SEEN_KEY = 'roomly_arrival_seen';

const readSeen = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const writeSeen = (ids: string[]) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-60)));
  } catch {
    /* storage blocked: the bar may show again next time */
  }
};

// Phones only allow sound after one touch of the page; remember if that has happened
let touched = false;
if (typeof window !== 'undefined') {
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, () => (touched = true), { passive: true, capture: true })
  );
}

/** When the order reached the student: the gate time for outside orders, the delivered time for inside ones */
const arrivedAtMs = (o: OrderRecord): number => {
  const outside = o.cart === 'store' || o.cart === 'food';
  if (outside) {
    const end = gateEndMsOf(o);
    if (Number.isFinite(end)) return end;
  }
  const d = Date.parse((o as any).deliveredAt || '');
  if (Number.isFinite(d)) return d;
  const h = (o as any).history;
  if (Array.isArray(h) && h.length) {
    const last = Date.parse(h[h.length - 1]?.timestamp || '');
    if (Number.isFinite(last)) return last;
  }
  return NaN;
};

/** Shows once for each order that has just arrived, with a ring, until the student taps "Got it". */
export const ArrivalBar: React.FC<{ orders: OrderRecord[] }> = ({ orders }) => {
  const [now, setNow] = useState(Date.now());
  const [seen, setSeen] = useState<string[]>(() => readSeen());
  const rung = useRef<Record<string, boolean>>({});

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 20000);
    return () => window.clearInterval(id);
  }, []);

  const arrived = useMemo(
    () =>
      orders.filter((o) => {
        if (!o || o.paymentStatus === 'unpaid' || seen.includes(o.id)) return false;
        if (orderStageOf(o, now) !== 'delivered') return false;
        const at = arrivedAtMs(o);
        return Number.isFinite(at) && now - at <= FRESH_MS;
      }),
    [orders, seen, now]
  );

  const key = arrived.map((o) => o.id).join('|');
  useEffect(() => {
    const fresh = arrived.filter((o) => !rung.current[o.id]);
    if (!fresh.length) return;
    fresh.forEach((o) => (rung.current[o.id] = true));
    const ring = () => playChime('order');
    if (touched) {
      ring();
      return;
    }
    // No touch yet (the app opened by itself): ring on the first tap instead
    const once = () => {
      ring();
      ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.removeEventListener(ev, once, true));
    };
    ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, once, { passive: true, capture: true }));
    return () => ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.removeEventListener(ev, once, true));
  }, [key]);

  if (!arrived.length) return null;

  const dismiss = () => {
    const next = [...seen, ...arrived.map((o) => o.id)];
    setSeen(next);
    writeSeen(next);
  };

  const one = arrived.length === 1 ? arrived[0] : null;
  const outside = one ? one.cart === 'store' || one.cart === 'food' : false;
  const title = one ? 'Your order has arrived' : `${arrived.length} orders have arrived`;
  const where = one ? (outside ? 'Collect it at the school gate.' : '') : 'Check Active Orders for each one.';
  const wa = `https://wa.me/${waNumber(ROOMLY_SUPPORT_PHONE)}?text=${encodeURIComponent(
    one ? `Hi Roomly, about my order ${one.id}: ` : 'Hi Roomly, about my order: '
  )}`;

  return (
    <div role="alert" className={`mx-4 mt-3 p-3 rounded-2xl ${BAR_COLOR} text-white shadow-lg`}>
      <div className="flex items-start gap-2.5">
        <BellRing className="w-5 h-5 shrink-0 mt-0.5 animate-pulse" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-white/90">
            {where} If there is any issue, message us on WhatsApp.
          </p>
        </div>
      </div>
      <div className="mt-2.5 flex gap-2">
        <a
          href={wa}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 h-10 rounded-xl bg-white text-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <Send className="w-3.5 h-3.5" />
          Message on WhatsApp
        </a>
        <button type="button" onClick={dismiss} className="px-4 h-10 rounded-xl bg-white/20 text-xs font-bold cursor-pointer">
          Got it
        </button>
      </div>
    </div>
  );
};
