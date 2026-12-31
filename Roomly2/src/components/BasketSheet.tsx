import { useEffect, useState } from 'react';
import { Product, deliveryFeeFor, getNextOutsideSlot, outsideArriveByFor, timeLabelFull, dayWord, FREE_FIRST_DELIVERY_ON } from '../config';

const money = (n: number) => `₦${n.toLocaleString()}`;
export const basketItems = (products: Product[]) =>
  products.filter((p) => p.source === 'outside' && p.inBasket && p.isAvailable !== false);

const SAVED = 'roomly_restock_list';
const isFuel = (p: Product) => /kerosene|stove/i.test(p.name);
// Picked quantities stay on this phone, so the list can be built now and ordered later
const savedQty = (): Record<string, number> => {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED) || 'null');
    return s?.qty || {};
  } catch {
    return {};
  }
};

/** Card shown in Store items, and on the homepage for the new semester */
export function RestockCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="w-full text-left p-4 mb-3 rounded-2xl bg-[#0e9f55] text-white cursor-pointer">
      <span className="block font-extrabold text-base">Student Restock List</span>
      <span className="block text-xs mt-1">15+ essential items you already need</span>
      <span className="mt-3 block text-center w-full py-2.5 rounded-xl bg-white text-[#0e9f55] text-sm font-bold">View and edit your list</span>
    </button>
  );
}

/** Until 15 February 2027, Nigerian time, including the break */
export const restockOnHome = (now = Date.now()) =>
  now < Date.parse('2027-02-16T00:00:00+01:00');

/** Student restock list: admin-ticked store items, all starting at zero, grouped by category */
export function BasketSheet({ products, onClose, onOrder, closedLabel }: {
  products: Product[];
  onClose: () => void;
  onOrder: (quantities: Record<string, number>) => void;
  /** Set while ordering is closed: shown on the order button, which cannot be tapped */
  closedLabel?: string;
}) {
  const store = products.filter((p) => p.source === 'outside' && p.isAvailable !== false);
  const [qty, setQty] = useState<Record<string, number>>(savedQty);
  useEffect(() => {
    try {
      localStorage.setItem(SAVED, JSON.stringify({ qty }));
    } catch {
      /* storage blocked: the list still works */
    }
  }, [qty]);
  const [more, setMore] = useState('');
  // Kerosene and stove come first
  const listed = [...basketItems(products)].sort((a, b) => Number(isFuel(b)) - Number(isFuel(a)));
  const categories = Array.from(new Set(listed.map((p) => p.category)));
  const total = store.reduce((s, p) => s + p.price * (qty[p.id] || 0), 0);
  const slot = getNextOutsideSlot('store');
  const change = (id: string, by: number) => setQty((q) => ({ ...q, [id]: Math.max(0, (q[id] || 0) + by) }));
  const btn = 'w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60">
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-t-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-extrabold text-base">Student Restock List</h2>
          <button type="button" onClick={onClose} className="text-sm font-bold cursor-pointer">Close</button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {categories.map((cat) => {
            const inCat = store.filter((p) => p.category === cat).sort((a, b) => Number(isFuel(b)) - Number(isFuel(a)));
            const shown = inCat.filter((p) => p.inBasket || qty[p.id] || more === cat);
            return (
              <section key={cat}>
                <h3 className="font-bold text-sm mb-2">{cat}</h3>
                {shown.map((p) => (
                  <div key={p.id} className={`flex items-center gap-3 py-2 ${qty[p.id] ? '' : 'opacity-60'}`}>
                    {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="w-11 h-11 rounded-lg object-cover" />}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold">{p.name}</p>
                      <p className="text-xs text-slate-500">{money(p.price)}</p>
                    </div>
                    <button type="button" aria-label={`Reduce ${p.name}`} onClick={() => change(p.id, -1)} className={btn}>-</button>
                    <span className="w-5 text-center text-xs font-bold">{qty[p.id] || 0}</span>
                    <button type="button" aria-label={`Add ${p.name}`} onClick={() => change(p.id, 1)} className={btn}>+</button>
                  </div>
                ))}
                {more !== cat && shown.length < inCat.length && (
                  <button type="button" onClick={() => setMore(cat)} className="text-xs font-bold text-[#0e9f55] cursor-pointer">Add more {cat}</button>
                )}
              </section>
            );
          })}
        </div>
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex justify-between text-sm font-extrabold"><span>Items total</span><span>{money(total)}</span></div>
          <p className="text-xs text-slate-500">
            Delivery {money(deliveryFeeFor(total, true))}{FREE_FIRST_DELIVERY_ON ? ' (free on your first order)' : ''}
            {slot && !closedLabel ? `. Arrives ${dayWord(slot.date)}, at the school gate before ${timeLabelFull(outsideArriveByFor(slot.id))}.` : ''}
          </p>
          <p className="text-xs font-semibold text-[#0e9f55]">Your list stays saved on this phone until you are ready to order.</p>
          <button type="button" disabled={!total || !!closedLabel} onClick={() => onOrder(qty)} className="w-full py-3 rounded-xl bg-[#0e9f55] text-white font-bold disabled:opacity-50 cursor-pointer">
            {closedLabel || 'Order my list'}
          </button>
        </div>
      </div>
    </div>
  );
}
