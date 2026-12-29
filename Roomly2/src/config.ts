/**
 * Roomly - Central Configuration
 * Easy to edit categories, subcategories, products, prices, locations, and rules.
 */

import { CategoryDefinition, DeliveryRunner, DeliveryBatchId } from './types';

export interface Product {
  id: string;
  name: string;
  category: string; // e.g. 'Food', 'Everyday', 'Drinks', 'Toiletries', 'Books & Stationery'
  subcategory: string; // e.g. 'Bread', 'Water', 'Soft Drinks', 'Course Textbooks'
  price: number;
  unit?: string;
  isFood?: boolean;
  /** Outside food: the batches this dish is cooked for ('midday' lunch, 'evening' dinner). Not set = dinner. */
  foodBatches?: string[];
  /** Outside food: switched off by that batch's vendor for today */
  batchOff?: Record<string, boolean>;
  imageUrl?: string;
  emoji: string;
  gradient: string;
  description?: string;
  isAvailable?: boolean;
  costPrice?: number; // what you pay (admin only)
  /** Food only: this item's own extras (chicken, egg...). Students can pick any number of each. */
  extras?: FoodExtraOption[];
  /** Food only: pick exactly one per plate (e.g. Swallow: fufu, garri, semo). Price is added per plate. */
  choiceTitle?: string;
  choices?: FoodExtraOption[];
  /** Shown in the Featured row at the top of the homepage (when in stock) */
  featured?: boolean;
  /** Store items: preselected in the Student Restock Basket, at this quantity */
  inBasket?: boolean;
  basketQty?: number;
  /** "Goes well with": up to 4 product ids suggested right after this one is added */
  pairsWith?: string[];
  /** Outside: each operator's own cost (login uid -> cost). Students pay from the highest; settlement uses the serving operator's. */
  opCosts?: Record<string, number>;
  /** Outside: login uid of the operator who added it */
  addedByUid?: string;
  source?: 'school' | 'outside' | 'food'; // school = canteen, outside = store, food = food operator
}

export interface FoodExtraOption {
  id: string;
  name: string;
  price: number; // what the student pays
  cost?: number; // what you pay (kept on the product, not in the cart)
  /** Outside: each operator's own cost for this extra (login uid -> cost) */
  opCosts?: Record<string, number>;
  /** Switched off in Today's menu (hidden from students) */
  off?: boolean;
}

export interface PresetImageOption {
  label: string;
  url: string;
}

export const PRESET_PRODUCT_IMAGES: PresetImageOption[] = [
  { label: 'Smoky Jollof Rice', url: '/images/jollof_rice_plate_1792185951038.jpg' },
  { label: 'Fried Chicken', url: '/images/fried_chicken_piece_1792245638899.jpg' },
  { label: 'Sliced Bread Loaf', url: '/images/loaf_of_bread_1792185951610.jpg' },
  { label: 'Instant Noodles Pack', url: '/images/noodles_pack_1792185951495.jpg' },
  { label: 'Coca-Cola Bottle', url: '/images/coke_bottle_drink_1792245593261.jpg' },
  { label: 'Malt Drink Bottle', url: '/images/malt_drink_bottle_1792185952073.jpg' },
  { label: 'Chilled Spring Water', url: '/images/chilled_water_bottle_1792245608205.jpg' },
  { label: 'Engineering Textbook', url: '/images/math_textbook_1792245624167.jpg' },
];

/** The school this Roomly runs at. Change this one word for each school (e.g. 'ESUT'). */
export const SCHOOL_NAME = 'Caritas';

export const STORE_CONFIG = {
  brandName: 'Roomly',
  tagline: 'Hostel & Lodge Room Delivery',
  deliveryEstimate: '30 to 60 mins',
  openHour: 6, // 6 AM
  closeHour: 23, // 11 PM
  // Delivery Batches: 3 batches (morning, afternoon, evening) @ ₦1,000 + 1 Premium instant @ ₦1,500
  deliveryFeePremium: 1500,
  deliveryFeeBatch: 1000,
  paymentTimeoutMinutes: 15,
  adminPin: '1234',
  // Roomly's own account: runners and operators send what they owe here. Students never see it.
  bankDetails: {
    bankName: 'Opay',
    accountNumber: '8141850484',
    accountName: 'Chidera Ugwu Daniel',
    instructions: 'Use your Order ID as payment narration/reference',
  },
  supportPhone: '08012345678',
  supportWhatsApp: '+2348012345678',
  // Students use this to suggest a feature or send a complaint (08141850484)
  feedbackWhatsApp: '2348141850484',
};

export interface DeliveryBatchOption {
  id: DeliveryBatchId;
  name: string;
  timeWindow: string;
  price: number;
  badge: string;
  description: string;
}

// Labels for every batch that can appear (used by the cart and the admin charts)
export const DELIVERY_BATCHES: DeliveryBatchOption[] = [
  { id: 'morning', name: 'Morning Batch', timeWindow: 'Saturday morning', price: 0, badge: '', description: 'Free-day morning delivery' },
  { id: 'midday', name: 'Midday Batch', timeWindow: 'Midday', price: 0, badge: '', description: 'Midday delivery' },
  { id: 'afternoon', name: 'Afternoon Batch', timeWindow: '2:30 to 3:00pm', price: 0, badge: '', description: 'Afternoon delivery' },
  { id: 'late', name: 'Early Evening Batch', timeWindow: 'Early evening', price: 0, badge: '', description: 'Early evening delivery' },
  { id: 'evening', name: 'Evening Batch', timeWindow: '8:30 to 9:00pm', price: 0, badge: '', description: 'Evening delivery' },
];

/**
 * Calculate delivery fee based on selected batch option:
 * Premium delivery = ₦1,500; Morning/Afternoon/Evening batches = ₦1,000
 */
// ---------- Pricing engine ----------
export type ProductSource = 'school' | 'outside' | 'food';

/** Outside-school items: 'outside' = trusted store, 'food' = food operator */
export const isOutsideSource = (s?: string) => s === 'outside' || s === 'food';

export const PRICING = {
  schoolMargin: 0, // canteen items (bought inside school): no margin for now. Raise it here when demand is clear, then use Admin > Products > Reprice canteen items
  foodMargin: 0.3, // outside cooked food and drinks from a food vendor (from 20 Dec 2026; was 18%)
  outsideMargin: 0.25, // outside store items costing under outsideBigFrom (from 20 Dec 2026; was 18%)
  outsideBigMargin: 0.15, // outside store items costing outsideBigFrom or more, per single item (from 20 Dec 2026; was 12%)
  outsideBigFrom: 10000,
};

/**
 * "Behind every order" on the home page. Count only partners who are active right now.
 * Change a number here when you add or lose a store, vendor, runner or keke rider.
 */
/** Roomly's main WhatsApp group (games and everything else). An admin group link, if one is set, takes its place. */
export const ROOMLY_GROUP_LINK = 'https://chat.whatsapp.com/DxNn262Vgj3DAzQCzjTAPD';

export const BEHIND_EVERY_ORDER: { count: number; label: string }[] = [
  { count: 5, label: 'Oye stores' },
  { count: 3, label: 'Food vendors' },
  { count: 4, label: 'Student Runners' },
  { count: 5, label: 'Keke riders' },
];

/** Outside delivery to the school gate: ₦1,000 normal price (shown crossed out while the discount is on) */
export const OUTSIDE_DELIVERY_FEE = 1000;
/** Discounted price for outside delivery while OUTSIDE_DISCOUNT_ON is true */
export const OUTSIDE_LAUNCH_FEE = 800;
/**
 * The delivery discount switch. It has no end date: it stays on until this is set to false by hand.
 * true  = outside delivery ₦800 (₦1,000 crossed out), late food delivery ₦1,000.
 * false = outside delivery ₦1,000, late food delivery ₦1,200.
 */
export const OUTSIDE_DISCOUNT_ON = true;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const outsideLaunchOn = (_nowMs: number = Date.now()) => OUTSIDE_DISCOUNT_ON;
/** What an outside order pays for delivery right now */
export const outsideDeliveryFee = (nowMs: number = Date.now()) => (outsideLaunchOn(nowMs) ? OUTSIDE_LAUNCH_FEE : OUTSIDE_DELIVERY_FEE);
/** Late food delivery fee right now (₦1,000 while the discount is on, ₦1,200 once it is switched off) */
export const lateFoodFee = (nowMs: number = Date.now()) => (outsideLaunchOn(nowMs) ? LATE_FOOD_FEE_LAUNCH : LATE_FOOD_FEE);

// ---------- Three carts (Phase 4) ----------
/** inside = one cart for inside store items and cooked food (runner); store / food = the two outside carts */
export type CartKind = 'inside' | 'store' | 'food';
export const cartOf = (i: { source?: string }): CartKind => (i.source === 'outside' ? 'store' : i.source === 'food' ? 'food' : 'inside');
export const CART_LABEL: Record<CartKind, string> = {
  inside: 'Inside school',
  store: 'Outside: store items',
  food: 'Outside: cooked food and drinks',
};
/** Daily settlement: a day must be cleared before this hour the next morning */
export const SETTLE_BY_HOUR = 6;
/**
 * Inside runners (from 2 Nov 2026): the runner keeps the delivery fee (₦600, or ₦600 on express)
 * plus what they spent on the items, and owes Roomly the item margin.
 * Orders placed before RUNNER_PAY_CHANGE_MS keep the old rule: runners kept 30% of the profit.
 */
export const RUNNER_SHARE = 0.3; // old rule, only for orders placed before the change
export const RUNNER_PAY_CHANGE_MS = Date.parse('2026-11-02T00:00:00+01:00');
/** True when this order was placed under the old 30% rule */
export const isOldPayOrder = (o: any): boolean => {
  const t = Date.parse(o?.createdAt || '');
  return Number.isFinite(t) && t < RUNNER_PAY_CHANGE_MS;
};
/** What the runner earns on one delivery under the current rule (before any helper split) */
export const runnerPayFor = (deliveryFee: number, express: boolean): number => (express ? EXPRESS_RUNNER_SHARE : deliveryFee);
/**
 * Gate pickup: an inside runner brings the parcel from the gate to the room for a flat ₦1,000.
 * The student pays the runner; the runner keeps ₦800 and owes Roomly ₦200 in the daily settlement.
 */
export const GATE_PICKUP_FEE = 1000;
export const GATE_PICKUP_ROOMLY = 200;
/** Kept for older code: both are the flat fee now */
export const GATE_PICKUP_FEES = { normal: GATE_PICKUP_FEE, heavy: GATE_PICKUP_FEE };

/**
 * Express (inside school only): ₦1,200 replaces the normal inside delivery fee.
 * Split 50/50: the runner keeps ₦600 and owes Roomly ₦600, plus the item margin as on any order.
 * The 20 minutes start from the student's payment time; if it arrives later, the runner refunds their ₦600.
 */
export const EXPRESS_FEE = 1200;
export const EXPRESS_RUNNER_SHARE = 600;
export const EXPRESS_ROOMLY_SHARE = 600;
export const EXPRESS_REFUND = 600;
export const EXPRESS_MINUTES = 20;
/** No runner accepted an express request in this time: the student can switch to normal delivery */
export const EXPRESS_ACCEPT_MINUTES = 5;
/** The student forgot to tap "Received": the runner's "Delivered" time stands after this */
export const EXPRESS_CONFIRM_MINUTES = 10;

/** Outside orders: after the operator taps "Order delivered", they reach the school gate within this */
export const GATE_ARRIVAL_MINUTES = 15;

/** Inside orders: after the runner taps "Done packing, on my way", they should be at the room within this.
 *  When it runs out the order is marked Delivered automatically (the student can still say it never came). */
export const INSIDE_ARRIVAL_MINUTES = 15;
/** How long after delivery the student can still tap "I haven't received it" */
export const NOT_RECEIVED_WINDOW_HOURS = 3;

/** A normal inside order on its way to the room (express and outside orders have their own clocks) */
export const insideTimerOrder = (o: any): boolean =>
  Boolean(o) &&
  (!o.cart || o.cart === 'inside') &&
  (!o.express || o.express.status === 'cancelled') &&
  Number(o.onTheWayAtMs) > 0;

/** Milliseconds left on the 15-minute runner timer (negative once it has run out); null when there is no timer */
export const insideArrivalLeftMs = (o: any, nowMs: number): number | null =>
  insideTimerOrder(o) ? INSIDE_ARRIVAL_MINUTES * 60000 - (nowMs - Number(o.onTheWayAtMs)) : null;

/** Rate your experience: the options a student can tick (plus Other with their own words) */
/** After delivery the student ticks one or more of these. The first means no problem and can't be ticked with a problem. */
export const RATING_GOOD = 'Arrived as expected';
export const RATING_REASONS = [RATING_GOOD, 'Came late', 'Wrong or missing item', 'Damaged or spilled', 'Runner or operator attitude', 'Other'] as const;
/** Hidden score kept for the runner and operator ratings: as expected = 5, each problem ticked lowers it */
export function ratingScore(reasons: string[]): number {
  if (reasons.includes(RATING_GOOD)) return 5;
  const problems = reasons.filter((r) => r !== 'Other').length;
  if (problems === 0) return 3; // only "Other": we read the note
  return Math.max(1, 4 - problems); // 1 problem = 3, 2 = 2, 3 or more = 1
}
/** What the student wants if an item is out of stock */
export type OutOfStockChoice = 'refund' | 'tomorrow' | 'swap';
export const OUT_OF_STOCK_LABEL: Record<OutOfStockChoice, string> = {
  refund: 'Refund that item',
  tomorrow: "Get it in tomorrow's batch (no extra delivery)",
  swap: 'Buy a same-category item at the same price',
};
/** Short forms for the order summary line */
export const OUT_OF_STOCK_SHORT: Record<OutOfStockChoice, string> = {
  refund: 'refund',
  tomorrow: "get it in tomorrow's batch",
  swap: 'same-category item at the same price',
};
/**
 * The out-of-stock line for an order: the main choice, then any item the student set differently.
 * "If out of stock: refund. Except: Stove wick, get it in tomorrow's batch"
 */
export function outOfStockSummary(o: { outOfStock?: string; outOfStockItems?: Record<string, string> } | null | undefined): string {
  if (!o) return '';
  const main = (o.outOfStock || 'refund') as OutOfStockChoice;
  const extra = Object.entries(o.outOfStockItems || {}).filter(([, c]) => c && c !== main && (OUT_OF_STOCK_SHORT as any)[c]);
  const head = `If out of stock: ${OUT_OF_STOCK_SHORT[main] || 'refund'}`;
  return extra.length ? `${head}. ${outOfStockExcept(o)}` : head;
}
/** Only the exceptions: "Except: Stove wick, get it in tomorrow's batch" ('' when none) */
export function outOfStockExcept(o: { outOfStock?: string; outOfStockItems?: Record<string, string> } | null | undefined): string {
  if (!o) return '';
  const main = o.outOfStock || 'refund';
  const extra = Object.entries(o.outOfStockItems || {}).filter(([, c]) => c && c !== main && (OUT_OF_STOCK_SHORT as any)[c]);
  return extra.length ? `Except: ${extra.map(([name, c]) => `${name}, ${(OUT_OF_STOCK_SHORT as any)[c]}`).join('; ')}` : '';
}

const roundUp10 = (n: number) => Math.ceil((n - 0.000001) / 10) * 10;

/** Customer price for one item from the price you pay, rounded up to the next 10 naira */
export function sellingPrice(cost: number, source: ProductSource = 'school'): number {
  if (!cost || cost <= 0) return 0;
  if (!isOutsideSource(source)) return roundUp10(cost * (1 + PRICING.schoolMargin));
  if (source === 'food') return roundUp10(cost * (1 + PRICING.foodMargin));
  if (cost >= PRICING.outsideBigFrom) return roundUp10(cost * (1 + PRICING.outsideBigMargin));
  // Under the big-item line: 25%, but never more than the price of a big item,
  // so an item costing 9,999 can't sell for more than one costing 10,000.
  const capped = Math.min(cost * (1 + PRICING.outsideMargin), PRICING.outsideBigFrom * (1 + PRICING.outsideBigMargin));
  return roundUp10(capped);
}

// ---------- Weekly delivery schedule (inside school) ----------
export interface BatchSlotDef {
  id: DeliveryBatchId;
  name: string;
  startMin: number; // minutes after midnight
  endMin: number;
  orderByMin: number;
}
const T = (h: number, m: number = 0) => h * 60 + m;
const SLOT_NAMES: Record<string, string> = {
  morning: 'Morning Batch',
  midday: 'Midday Batch',
  afternoon: 'Afternoon Batch',
  late: 'Early Evening Batch',
  evening: 'Evening Batch',
};
const slot = (id: DeliveryBatchId, start: number, end: number, orderBy: number): BatchSlotDef => ({
  id,
  name: SLOT_NAMES[id],
  startMin: start,
  endMin: end,
  orderByMin: orderBy,
});
/**
 * Each batch is 30 minutes: runners are at the canteen by the start and deliver everything by the end.
 * Orders close 30 minutes before the start, so students waiting at the hostel gate at 1pm can still make 2:30pm.
 */
const ORDER_GAP = 30;
const run = (id: DeliveryBatchId, start: number, end: number) => slot(id, start, end, start - ORDER_GAP);
void run;
/**
 * Inside school: one batch a day, every day. Runners start at 8:30pm, orders are taken until 8:50pm,
 * and every order must be in the student's room before 9:30pm.
 */
export const INSIDE_EVENING_START_MIN = T(20, 30);
export const INSIDE_ORDER_BY_MIN = T(20, 50);
export const INSIDE_ARRIVE_BY_MIN = T(21, 30);
const EVENING_ONLY = [slot('evening', INSIDE_EVENING_START_MIN, INSIDE_ARRIVE_BY_MIN, INSIDE_ORDER_BY_MIN)];
/** 0 = Sunday ... 6 = Saturday. Runners and admin can switch any batch off for a day. */
export const WEEKLY_BATCHES: Record<number, BatchSlotDef[]> = {
  0: EVENING_ONLY,
  1: EVENING_ONLY,
  2: EVENING_ONLY,
  3: EVENING_ONLY,
  4: EVENING_ONLY,
  5: EVENING_ONLY,
  6: EVENING_ONLY,
};

export interface BatchOption {
  key: string; // "2026-10-20|afternoon"
  id: DeliveryBatchId;
  name: string;
  date: string;
  dayLabel: string;
  window: string; // "2 to 3pm"
  label: string; // "Today, Afternoon Batch (2 to 3pm)"
  orderBy: Date;
  startMin: number; // scheduled start, minutes after midnight
  endMin: number; // latest arrival, minutes after midnight
}

export const timeLabel = (min: number): string => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`;
};
/** "2:30 to 3:00pm", "11:30am to 12:00pm": the end always shows its minutes */
export const timeLabelFull = (min: number): string => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h >= 12 ? 'pm' : 'am'}`;
};
const windowLabel = (a: number, b: number): string => {
  const same = (a >= 720) === (b >= 720);
  const start = timeLabel(a);
  return same ? `${start.replace(/(am|pm)$/, '')} to ${timeLabelFull(b)}` : `${start} to ${timeLabelFull(b)}`;
};
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function buildOption(day: Date, dayOffset: number, s: BatchSlotDef): BatchOption {
  const date = ymd(day);
  const dayLabel = dayOffset === 0 ? 'Today' : dayOffset === 1 ? 'Tomorrow' : DAY_NAMES[day.getDay()];
  const window = windowLabel(s.startMin, s.endMin);
  return {
    key: `${date}|${s.id}`,
    id: s.id,
    name: s.name,
    date,
    dayLabel,
    window,
    label: `${dayLabel}, ${s.name} (${window})`,
    orderBy: new Date(day.getTime() + s.orderByMin * 60000),
    startMin: s.startMin,
    endMin: s.endMin,
  };
}

/** Every batch on a day (for the runner and admin switches), whether or not orders are still open */
export function listDaySlots(base: Date, dayOffset: number): BatchOption[] {
  const day = new Date(base);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + dayOffset);
  return (WEEKLY_BATCHES[day.getDay()] || []).map((s) => buildOption(day, dayOffset, s));
}

/** Batches a student can still order into, soonest first. Outside-school orders stop at 6pm (school rule). */
export function getBookableSlots(now: Date = new Date(), hasOutside: boolean = false, off: Iterable<string> = []): BatchOption[] {
  const offSet = new Set(off);
  const out: BatchOption[] = [];
  for (let d = 0; d < 3; d++) {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + d);
    for (const s of WEEKLY_BATCHES[day.getDay()] || []) {
      if (hasOutside && s.endMin > T(18)) continue;
      const opt = buildOption(day, d, s);
      if (opt.orderBy.getTime() <= now.getTime()) continue;
      if (offSet.has(opt.key)) continue;
      out.push(opt);
    }
  }
  return out.slice(0, 8);
}

export function formatRemaining(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  if (totalMin < 1) return 'under 1 minute';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h ? `${h}h ${m}m` : `${m}m`;
}

// ---------- Outside school schedule ----------
/**
 * Outside orders reach the school gate.
 * Store items: one delivery a day, order before 5:00pm, at the gate before 7:00pm.
 * Cooked food: a lunch batch (day vendor, Tuesday to Sunday: order before 11:30am, 12:30pm on Sunday, at the gate before 1:30pm)
 * and a dinner batch (evening vendor: order before 6:00pm, at the gate before 7:00pm).
 * After the cut-off, or when the operator has switched the day off, the order is for their next day that is on.
 * Operators switch whole days on or off: today, tomorrow and the day after. Every day starts on.
 */
/** Outside store items: same-day orders close at 5:00pm */
export const OUTSIDE_ORDER_BY_MIN = T(17);
/**
 * Store grace: after 5:00pm, late store orders still join today's run until it leaves
 * (the first "Order delivered" tap on today's last orders) or 6:00pm, whichever comes first.
 */
export const OUTSIDE_STORE_GRACE_END_MIN = T(18);
/** Orders placed from 4:50pm are the last of the day: delivering one means the run has left */
export const OUTSIDE_STORE_LAST_ORDERS_MIN = T(16, 50);
/** Outside cooked food, dinner batch: same-day orders close at 6:00pm */
export const OUTSIDE_FOOD_ORDER_BY_MIN = T(18);
/** Outside cooked food, lunch batch (day vendor): orders close at 11:30am (the day vendor is not reliable later than that) */
export const DAY_FOOD_ORDER_BY_MIN = T(11, 30);
/** Sunday lunch keeps the later cut-off: students order after mass */
export const DAY_FOOD_SUNDAY_ORDER_BY_MIN = T(12, 30);
/** The lunch order-by time for a weekday (0 = Sunday) */
export const dayFoodOrderByMin = (weekday?: number): number => (weekday === 0 ? DAY_FOOD_SUNDAY_ORDER_BY_MIN : DAY_FOOD_ORDER_BY_MIN);
/** Lunch arrival range starts here: "at the gate from 12:30pm, no later than 1:30pm" */
export const LUNCH_GATE_FROM_MIN = T(12, 30);
/** Promised gate arrival: before 7:00pm for store and dinner, before 1:30pm for lunch */
export const OUTSIDE_ARRIVE_BY_MIN = T(19);
export const DAY_FOOD_ARRIVE_BY_MIN = T(13, 30);
/** The lunch batch does not run on Monday (the day vendor's day off) */
export const DAY_FOOD_OFF_DAYS = [1];
/** The dinner batch does not run on Sunday (only the day vendor cooks on Sundays) */
export const EVENING_FOOD_OFF_DAYS = [0];
/**
 * Late food orders: after a food batch's normal cut-off, students can still order for a late run
 * at a higher delivery fee. Late lunch: from the lunch cut-off to 2:30pm, at the gate before 3:30pm.
 * Late dinner: 6:00 to 7:00pm, at the gate before 8:00pm. After that the next batch's menu shows.
 */
export const DAY_FOOD_LATE_ORDER_BY_MIN = T(14, 30);
export const DAY_FOOD_LATE_ARRIVE_BY_MIN = T(15, 30);
export const OUTSIDE_FOOD_LATE_ORDER_BY_MIN = T(19);
export const OUTSIDE_FOOD_LATE_ARRIVE_BY_MIN = T(20);
/** Late food delivery: ₦1,000 while the delivery discount is on, ₦1,200 after it is switched off */
export const LATE_FOOD_FEE_LAUNCH = 1000;
export const LATE_FOOD_FEE = 1200;
/** Minutes after midnight when a food batch's late orders close */
export const foodLateOrderByMin = (batchId?: string): number => (batchId === 'midday' ? DAY_FOOD_LATE_ORDER_BY_MIN : OUTSIDE_FOOD_LATE_ORDER_BY_MIN);
/** When a food batch (date + id) stops taking late orders */
export const foodLateCloseDate = (opt: { date: string; id: string }): Date =>
  new Date(new Date(opt.date + 'T00:00:00').getTime() + foodLateOrderByMin(opt.id) * 60000);
/** True while a food batch is past its normal cut-off but still taking late orders */
export const isLateFoodOpen = (opt: { date: string; id: string; orderBy: Date } | null | undefined, now: Date = new Date()): boolean =>
  Boolean(opt && opt.orderBy instanceof Date) && now.getTime() >= opt!.orderBy.getTime() && now.getTime() < foodLateCloseDate(opt!).getTime();
/** Same-day cut-off for an outside kind */
export const outsideOrderByFor = (kind: string) => (kind === 'food' ? OUTSIDE_FOOD_ORDER_BY_MIN : OUTSIDE_ORDER_BY_MIN);
export const OUTSIDE_DAYS_AHEAD = 3;
/** Launch dates (Lagos time). The admin can change both in Admin > Hub & Games; these are the defaults. */
export const DEFAULT_OUTSIDE_STORE_OPEN_MS = Date.parse('2026-11-09T00:00:00+01:00');
/** Inside-school delivery (runners) starts on this date. Until then new visitors open on Outside > Cooked Food. */
// Demo mode (?demo=1) shows room delivery as already open
const DEMO_LINK = (() => {
  try {
    return new URLSearchParams(window.location.search).get('demo') === '1';
  } catch {
    return false;
  }
})();
export const INSIDE_LAUNCH_MS = DEMO_LINK ? 0 : Date.parse('2026-11-04T00:00:00+01:00');
export const DEFAULT_GAMES_OPEN_MS = Date.parse('2026-11-08T00:00:00+01:00');
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekdayName = (d: number) => WEEKDAYS[d] || '';
/** "Monday 9 November" */
export const openDateText = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const OUTSIDE_BANNER = 'Order before 5:00pm to get it at the school gate before 7:00pm.';
export const OUTSIDE_FOOD_BANNER = 'Lunch: order before 11:30am (12:30pm on Sunday). Dinner: order before 6:00pm. Late orders until 2:30pm and 7:00pm.';
/** The order-before banner for the store or food side */
export const outsideBannerFor = (kind: string) => (kind === 'food' ? OUTSIDE_FOOD_BANNER : OUTSIDE_BANNER);
/** Outside store items: one delivery a day */
export const OUTSIDE_STORE_BATCHES: BatchSlotDef[] = [
  { id: 'late', name: 'Store delivery', startMin: OUTSIDE_ORDER_BY_MIN, endMin: OUTSIDE_ARRIVE_BY_MIN, orderByMin: OUTSIDE_ORDER_BY_MIN },
];
/** Outside food, dinner batch (evening vendor) */
export const OUTSIDE_FOOD_BATCH: BatchSlotDef = {
  id: 'evening',
  name: 'Dinner batch',
  startMin: OUTSIDE_FOOD_ORDER_BY_MIN,
  endMin: OUTSIDE_ARRIVE_BY_MIN,
  orderByMin: OUTSIDE_FOOD_ORDER_BY_MIN,
};
/** Outside food, lunch batch (day vendor) */
export const OUTSIDE_FOOD_DAY_BATCH: BatchSlotDef = {
  id: 'midday',
  name: 'Lunch batch',
  startMin: DAY_FOOD_ORDER_BY_MIN,
  endMin: DAY_FOOD_ARRIVE_BY_MIN,
  orderByMin: DAY_FOOD_ORDER_BY_MIN,
};
/** Sunday lunch batch: same delivery, later cut-off */
export const OUTSIDE_FOOD_DAY_BATCH_SUNDAY: BatchSlotDef = {
  ...OUTSIDE_FOOD_DAY_BATCH,
  startMin: DAY_FOOD_SUNDAY_ORDER_BY_MIN,
  orderByMin: DAY_FOOD_SUNDAY_ORDER_BY_MIN,
};
/** The food batches on one weekday, earliest first */
export const foodBatchesFor = (weekday: number): BatchSlotDef[] => [
  ...(DAY_FOOD_OFF_DAYS.includes(weekday) ? [] : [weekday === 0 ? OUTSIDE_FOOD_DAY_BATCH_SUNDAY : OUTSIDE_FOOD_DAY_BATCH]),
  ...(EVENING_FOOD_OFF_DAYS.includes(weekday) ? [] : [OUTSIDE_FOOD_BATCH]),
];
/**
 * Food batch ids a dish belongs to ('midday' lunch, 'evening' dinner).
 * Dishes not marked are dinner dishes (the dinner vendor's menu); drinks and other non-dish items sell in both.
 */
export type FoodBatchId = 'midday' | 'evening';
export const dishBatches = (p: { foodBatches?: string[]; isFood?: boolean } | null | undefined): FoodBatchId[] => {
  const list = ((p && p.foodBatches) || []).filter((b) => b === 'midday' || b === 'evening') as FoodBatchId[];
  if (list.length) return list;
  return p && p.isFood === false ? ['midday', 'evening'] : ['evening'];
};
/** On this batch's menu right now: belongs to the batch and the vendor of that batch has not switched it off */
export const onFoodMenu = (p: { foodBatches?: string[]; isFood?: boolean; batchOff?: Record<string, boolean> } | null | undefined, batch: string): boolean =>
  Boolean(p) && dishBatches(p).includes(batch as FoodBatchId) && !(p!.batchOff && p!.batchOff[batch]);
export const FOOD_BATCH_LABEL: Record<FoodBatchId, string> = { midday: 'Lunch batch', evening: 'Dinner batch' };
/** The latest gate arrival for an outside batch id */
export const outsideArriveByFor = (batchId?: string, lateFood: boolean = false): number =>
  lateFood
    ? batchId === 'midday'
      ? DAY_FOOD_LATE_ARRIVE_BY_MIN
      : OUTSIDE_FOOD_LATE_ARRIVE_BY_MIN
    : batchId === 'midday'
    ? DAY_FOOD_ARRIVE_BY_MIN
    : OUTSIDE_ARRIVE_BY_MIN;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-10-29" -> "Thursday 29 Oct" (a fixed date, so it never goes stale like "Tomorrow") */
export const longDayLabel = (date: string): string => {
  const d = new Date(date + 'T00:00:00');
  return Number.isFinite(d.getTime()) ? `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}` : date;
};
/** "2026-10-29" -> "today" / "tomorrow" / "on Friday", relative to now */
export const dayWord = (date: string, now: Date = new Date()): string => {
  const a = new Date(date + 'T00:00:00');
  const b = new Date(now);
  b.setHours(0, 0, 0, 0);
  const diff = Math.round((a.getTime() - b.getTime()) / 86400000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  return Number.isFinite(a.getTime()) ? `on ${DAY_NAMES[a.getDay()]}` : '';
};
/** What an outside order's delivery line says, e.g. "Thursday 29 Oct: at the school gate before 7:00pm" */
export const outsideDeliveryText = (date: string, batchId?: string, lateFood: boolean = false): string =>
  `${longDayLabel(date)}: ${lateFood ? 'late order, ' : ''}at the school gate before ${timeLabelFull(outsideArriveByFor(batchId, lateFood))}`;

/** Next outside batch still taking orders. kind 'store' or 'food'. */
export function getNextOutsideSlot(kind: 'store' | 'food', now: Date = new Date()): BatchOption | null {
  for (let d = 0; d < 3; d++) {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + d);
    const slots = kind === 'food' ? foodBatchesFor(day.getDay()) : OUTSIDE_STORE_BATCHES;
    for (const s of slots) {
      const opt = buildOption(day, d, s);
      if (opt.orderBy.getTime() > now.getTime()) return opt;
    }
  }
  return null;
}

/** Every slot on a day for one side: inside batches, outside store batches, or the food batch */
export type SwitchSide = 'inside' | 'store' | 'food';
export function slotsForDay(side: SwitchSide, base: Date, dayOffset: number): BatchOption[] {
  if (side === 'inside') return listDaySlots(base, dayOffset);
  const day = new Date(base);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + dayOffset);
  const defs = side === 'food' ? foodBatchesFor(day.getDay()) : OUTSIDE_STORE_BATCHES;
  return defs.map((s) => buildOption(day, dayOffset, s));
}
/** Switches turn themselves off at night: 10pm inside. Outside, today's orders close at 5:00pm for store and 6:00pm for food */
export const SWITCH_CUTOFF_MIN = { inside: T(22), outside: OUTSIDE_ORDER_BY_MIN, food: OUTSIDE_FOOD_LATE_ORDER_BY_MIN };

/** "will start sending by 2pm" style label for a batch */
export const startLabel = (opt: BatchOption): string => {
  const t = opt.window.split(' to ')[0];
  const end = opt.window.match(/(am|pm)$/)?.[1] || '';
  return /(am|pm)$/.test(t) ? t : `${t}${end}`;
};

/**
 * Inside school: a flat ₦600 on every order (the runner's pay). Outside-school items: ₦800.
 * small/large are kept equal so older screens that compare them stay quiet.
 */
/**
 * Free first delivery: a phone number's first order has ₦800 off the delivery fee, on outside (food and store) orders only.
 * Canteen orders always pay their delivery fee, because Roomly makes no margin on canteen items.
 * A late-order fee or express is not covered (the student pays the difference). Set the switch to false to stop it.
 */
export const FREE_FIRST_DELIVERY_ON = true;
export const FREE_DELIVERY_VALUE = 800;

// Canteen (inside school) delivery: a flat ₦600 on every order, from 20 Dec 2026 (was ₦500). The runner keeps it, and it is never discounted.
export const DELIVERY_FEES = { small: 600, large: 600, threshold: 4000 };
/** A bag of water, by name: it has "bag" and "water" in it (for example "Sachet Water (Full Bag of 20)") */
export const isBagOfWater = (name?: string): boolean => /bag/i.test(name || '') && /water/i.test(name || '');
export function deliveryFeeFor(itemTotal: number, hasOutside: boolean = false, hasBagOfWater: boolean = false, lateFood: boolean = false): number {
  if (hasOutside && lateFood) return lateFoodFee();
  if (hasOutside) return outsideDeliveryFee();
  return DELIVERY_FEES.large;
}

export function nextBatchId(now: Date = new Date()): DeliveryBatchId {
  return getBookableSlots(now)[0]?.id || 'afternoon';
}

export function calculateDeliveryFee(batchId: string = 'morning'): number {
  if (batchId === 'premium') {
    return STORE_CONFIG.deliveryFeePremium;
  }
  return STORE_CONFIG.deliveryFeeBatch;
}

// Campus hostels (students type their own room, e.g. A12)
// Boys' and girls' hostels are served by separate runners: only girls can enter the girls' hostels.
export const BOYS_HOSTELS = ['JV', 'TA', 'New Hostel'];
export const GIRLS_HOSTELS = ['Emmanuel', 'London', 'St Mary'];
export const HOSTELS = [...BOYS_HOSTELS, ...GIRLS_HOSTELS];
/** Girls' hostel room delivery: false until there are female runners. Change to true to open it. */
export const GIRLS_SIDE_OPEN = false;
export const GIRLS_SOON_MSG = "Room delivery to girls' hostels is coming soon. You can still use Hostel Hub and Games now.";
export type HostelSide = 'boys' | 'girls';
/** Which runners serve this hostel. Anything that isn't a girls' hostel (including custom spots) is the boys' side. */
export const hostelSideOf = (building?: string): HostelSide => (GIRLS_HOSTELS.includes(String(building || '')) ? 'girls' : 'boys');
export const HOSTEL_SIDE_LABEL: Record<HostelSide, string> = { boys: "Boys' hostels", girls: "Girls' hostels" };
/** Hostels where every floor repeats the same room numbers, so students also pick their floor */
export const HOSTEL_FLOORS: Record<string, string[]> = {
  London: ['Ground floor', 'First floor', 'Second floor', 'Third floor'],
};
/** London: "12 (Second floor)" -> { room: '12', floor: 'Second floor' } */
export function splitFloorRoom(room?: string): { room: string; floor: string } {
  const m = String(room || '').match(/^(.*?)\s*\((.+)\)\s*$/);
  return m ? { room: m[1].trim(), floor: m[2].trim() } : { room: String(room || ''), floor: '' };
}
export const CAMPUS_LOCATIONS: Record<string, string[]> = {
  Hostels: HOSTELS,
};

// ---------- Home screen categories (two per side) ----------
export type ShopGroup = 'store' | 'food';
/** Cooked food goes to Food, everything else to Store Items, decided from the product itself */
export function shopGroupOf(p: Product): ShopGroup {
  // Outside school: the tab follows the store, so Cooked Food always goes to the Food cart
  if (p.source === 'food') return 'food';
  if (p.source === 'outside') return 'store';
  // Inside school: one cart, so the tab follows the product
  if (p.isFood || String(p.category).toLowerCase() === 'food') return 'food';
  return 'store';
}
export function shopGroupLabel(group: ShopGroup, side: 'inside' | 'outside'): string {
  if (group === 'store') return 'Store Items';
  return 'Cooked Food';
}
export const ITEMS_PER_PAGE = 20;

/** Roomly's standard categories and subcategories for each store, in the order students see them.
 *  Admin > Categories > "Set up Roomly categories" adds any that are missing (it never deletes). */
export interface CategorySetup { name: string; emoji: string; subs: string[] }
const FOOD_MENU_SUBS = ['Rice Meals', 'Swallow & Soup', 'Beans, Yam & Plantain', 'Pasta & Noodles', 'Local Specials', 'Small Chops & Snacks'];
export const CATEGORY_SETUP: Record<'inside' | 'store' | 'food', CategorySetup[]> = {
  inside: [
    { name: 'Bread & Pastries', emoji: '🥖', subs: [] },
    { name: 'Drinks', emoji: '🥤', subs: ['Water', 'Soft Drinks', 'Juice', 'Malt & Yoghurt', 'Energy Drinks'] },
    { name: 'Sweets & Treats', emoji: '🍬', subs: [] },
    { name: 'Biscuits & Snacks', emoji: '🍪', subs: ['Biscuits', 'Crunchy Snacks'] },
    { name: 'Breakfast & Quick Meals', emoji: '🥣', subs: ['Noodles & Pasta', 'Beverages', 'Milk', 'Cereal & Pap', 'Eggs & Spreads'] },
    { name: 'Cooking Items', emoji: '🍳', subs: ['Grains & Swallow', 'Cooking Oil', 'Seasoning & Spices', 'Soup Ingredients', 'Fire & Fuel', 'Kitchen Items'] },
    { name: 'Toiletries & Care', emoji: '🧼', subs: ['Bath & Skin', 'Oral Care', 'Fragrance', 'Hygiene & Paper'] },
    { name: 'Laundry & Room', emoji: '🧺', subs: ['Laundry', 'Cleaning', 'Pest Control', 'Room Essentials'] },
    { name: 'Stationery', emoji: '✏️', subs: [] },
    { name: 'Phone & Gadgets', emoji: '🔌', subs: ['Chargers & Cords', 'Power', 'Audio'] },
    { name: 'Food', emoji: '🍛', subs: FOOD_MENU_SUBS },
  ],
  store: [
    { name: 'Foodstuff', emoji: '🍚', subs: ['Rice', 'Beans & Grains', 'Garri & Flour', 'Tubers & Plantain', 'Pasta & Noodles'] },
    { name: 'Cooking Essentials', emoji: '🌶️', subs: ['Cooking Oil', 'Seasoning & Spices', 'Soup Ingredients', 'Protein'] },
    { name: 'Fruits & Vegetables', emoji: '🥕', subs: ['Vegetables', 'Fruits', 'Tomatoes, Pepper & Onions'] },
    { name: 'Kitchen & Stove', emoji: '🔥', subs: ['Stove & Fuel', 'Cookware', 'Food Storage', 'Plates & Cutlery'] },
    { name: 'Provisions', emoji: '📦', subs: ['Beverages & Spreads', 'Cereal & Breakfast', 'Biscuits & Snacks', 'Sweets & Chocolate'] },
    { name: 'Toiletries & Laundry', emoji: '🧴', subs: ['Bath & Skin', 'Oral Care', 'Hygiene & Paper', 'Laundry', 'Cleaning & Pest Control'] },
    { name: 'Drinks', emoji: '🥤', subs: ['Water', 'Soft Drinks', 'Juice', 'Malt & Yoghurt', 'Energy Drinks'] },
    { name: 'Clothing & Wear', emoji: '👕', subs: ["Sportswear", "Men's Underwear", "Women's Underwear", 'Socks & Nightwear', 'Other Accessories'] },
    { name: 'Phone & Gadgets', emoji: '🔌', subs: ['Chargers & Cords', 'Power', 'Audio', 'Phone Accessories'] },
  ],
  food: [
    // Soft Drinks first (right after All): drinks go with every meal
    { name: 'Soft Drinks', emoji: '🥤', subs: [] },
    { name: 'Rice Meals', emoji: '🍚', subs: [] },
    { name: 'Swallow & Soup', emoji: '🥣', subs: [] },
    { name: 'Beans, Yam & Plantain', emoji: '🍠', subs: [] },
    { name: 'Pasta & Noodles', emoji: '🍝', subs: [] },
    { name: 'Local Specials', emoji: '🫔', subs: [] },
    { name: 'Small Chops & Snacks', emoji: '🌯', subs: [] },
  ],
};
const plainCats = (list: CategorySetup[]) => list.map(({ name, emoji }) => ({ name, emoji }));
/** Store Items categories, in the order students see them */
export const INSIDE_CATEGORIES: { name: string; emoji: string }[] = plainCats(CATEGORY_SETUP.inside.filter((c) => c.name !== 'Food'));
export const OUTSIDE_CATEGORIES: { name: string; emoji: string }[] = plainCats(CATEGORY_SETUP.store);
export const FOOD_CATEGORIES: { name: string; emoji: string }[] = plainCats(CATEGORY_SETUP.food);

// ---------- Three stores (Fix batch 3a) ----------
/** inside = inside school, store = outside store items, food = outside cooked food and drinks */
export type StoreKey = 'inside' | 'store' | 'food';
export const STORE_LABEL: Record<StoreKey, string> = { inside: 'Inside School', store: 'Outside Store', food: 'Outside Food' };
export const STORE_SOURCE: Record<StoreKey, 'school' | 'outside' | 'food'> = { inside: 'school', store: 'outside', food: 'food' };
/** Each store's standard categories. Inside also keeps "Food" for its Cooked Food tab. */
export const STORE_CATEGORIES: Record<StoreKey, { name: string; emoji: string }[]> = {
  inside: plainCats(CATEGORY_SETUP.inside),
  store: OUTSIDE_CATEGORIES,
  food: FOOD_CATEGORIES,
};
/** Which store a product belongs to, from where it is sold */
export const storeOfSource = (source?: string): StoreKey => (source === 'outside' ? 'store' : source === 'food' ? 'food' : 'inside');
/** A store's categories: the standard ones first (in order), then any extra you created for that store */
export function categoriesForStore<T extends { name: string; stores?: string[] }>(cats: T[], store: StoreKey): T[] {
  const std = STORE_CATEGORIES[store].map((c) => c.name.toLowerCase());
  return cats
    .filter((c) => (c.stores || []).includes(store) || std.includes(c.name.toLowerCase()))
    .sort((a, b) => {
      const ia = std.indexOf(a.name.toLowerCase());
      const ib = std.indexOf(b.name.toLowerCase());
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
}

/** Sort category names by the standard order; anything else goes last */
export function categoryRank(name: string, side: 'inside' | 'outside' | 'food'): number {
  const list = side === 'food' ? FOOD_CATEGORIES : side === 'outside' ? OUTSIDE_CATEGORIES : INSIDE_CATEGORIES;
  const i = list.findIndex((c) => c.name.toLowerCase() === String(name).toLowerCase());
  return i < 0 ? 999 : i;
}

// Initial Categories & Subcategories
export const INITIAL_CATEGORIES: CategoryDefinition[] = [
  {
    id: 'cat-everyday',
    name: 'Everyday',
    emoji: '🍞',
    subcategories: ['All', 'Bread', 'Biscuits & Snacks', 'Noodles & Quick Meals', 'Provisions & Milk', 'Laundry & Cleaning'],
  },
  {
    id: 'cat-food',
    name: 'Food',
    emoji: '🍛',
    subcategories: ['All', 'Rice Dishes', 'Pasta & Noodles', 'Beans & Porridge', 'Swallow & Soups', 'Proteins Only'],
  },
  {
    id: 'cat-drinks',
    name: 'Drinks',
    emoji: '🥤',
    subcategories: ['All', 'Water', 'Soft Drinks', 'Malt & Energy', 'Juices & Traditional'],
  },
  {
    id: 'cat-toiletries',
    name: 'Toiletries',
    emoji: '🧼',
    subcategories: ['All', 'Bath & Body', 'Oral Care', 'Sanitary & Paper', 'First Aid & Health'],
  },
  {
    id: 'cat-books',
    name: 'Books & Stationery',
    emoji: '📚',
    subcategories: ['All', 'Course Textbooks', 'Notebooks & Note Pads', 'Writing & Materials'],
  },
  {
    id: 'cat-request',
    name: 'Request',
    emoji: '✨',
    subcategories: ['All'],
  },
];

export const DELIVERY_TIMES = [
  { id: 'asap', label: 'As soon as possible (30 to 60 mins)', badge: 'Fastest' },
  { id: '1hr', label: 'In about 1 hour', badge: '' },
  { id: '2hr', label: 'In about 2 hours', badge: '' },
  { id: 'tomorrow', label: 'Tomorrow morning from 6am', badge: 'Pre-order' },
];

// Delivery Runners
export const INITIAL_RUNNERS: DeliveryRunner[] = [
  { id: 'run-1', name: 'Runner Musa', phone: '08033311122', isOnline: true, activeDeliveriesCount: 1, currentZone: 'Hostel A & B' },
  { id: 'run-2', name: 'Runner Emeka', phone: '08044422233', isOnline: true, activeDeliveriesCount: 0, currentZone: 'Hostel C & D' },
  { id: 'run-3', name: 'Runner Blessing', phone: '08055533344', isOnline: true, activeDeliveriesCount: 1, currentZone: 'Lodge 1, 2, 3' },
];

// Standard Runner Checkpoints
export const RUNNER_CHECKPOINTS = [
  'At Campus Store / Kitchen (Collecting items)',
  'Order Packed & Leaving Kitchen',
  'Walking across Main Campus Quad',
  'Arrived at Hostel / Lodge Security Gate',
  'Entering Building & Walking up Stairwell',
  'Outside Room Door / Knocking',
  'Package Handed over & Delivered',
];

// Comprehensive Seed Catalog
export const INITIAL_PRODUCTS: Product[] = [
  // --- EVERYDAY -> BREAD ---
  {
    id: 'prod-bread-sliced',
    name: 'Sliced Family Loaf Bread',
    category: 'Everyday',
    subcategory: 'Bread',
    price: 1500,
    unit: '1 large sliced loaf',
    imageUrl: '/images/loaf_of_bread_1792185951610.jpg',
    emoji: '🍞',
    gradient: 'from-amber-500/20 to-orange-500/20',
    description: 'Freshly baked soft family sliced loaf',
    isAvailable: true,
  },
  {
    id: 'prod-bread-agege',
    name: 'Agege Butter Bread',
    category: 'Everyday',
    subcategory: 'Bread',
    price: 1200,
    unit: '1 unsliced loaf',
    imageUrl: '',
    emoji: '🥖',
    gradient: 'from-amber-400/20 to-yellow-500/20',
    description: 'Classic warm and chewy soft Agege bread',
    isAvailable: true,
  },
  {
    id: 'prod-bread-chocolate',
    name: 'Chocolate Brioche Roll',
    category: 'Everyday',
    subcategory: 'Bread',
    price: 1800,
    unit: '2 pack',
    imageUrl: '',
    emoji: '🥐',
    gradient: 'from-amber-700/20 to-yellow-600/20',
    description: 'Sweet pastry filled with rich chocolate',
    isAvailable: true,
  },

  // --- EVERYDAY -> BISCUITS & SNACKS ---
  {
    id: 'prod-bisc-digestive',
    name: 'McVitie\'s Digestive Biscuits',
    category: 'Everyday',
    subcategory: 'Biscuits & Snacks',
    price: 600,
    unit: '1 roll pack',
    imageUrl: '',
    emoji: '🍪',
    gradient: 'from-amber-600/20 to-yellow-600/20',
    description: 'Whole wheat classic crunchy biscuits',
    isAvailable: true,
  },
  {
    id: 'prod-bisc-cabin',
    name: 'Cabin Crispy Biscuits',
    category: 'Everyday',
    subcategory: 'Biscuits & Snacks',
    price: 500,
    unit: '1 packet',
    imageUrl: '',
    emoji: '🍘',
    gradient: 'from-yellow-500/20 to-amber-500/20',
    description: 'Light campus staple cabin crackers',
    isAvailable: true,
  },
  {
    id: 'prod-bisc-purebliss',
    name: 'Pure Bliss Milk Cookies',
    category: 'Everyday',
    subcategory: 'Biscuits & Snacks',
    price: 450,
    unit: '1 pack',
    imageUrl: '',
    emoji: '🧁',
    gradient: 'from-orange-400/20 to-amber-400/20',
    description: 'Rich creamy center filled cookies',
    isAvailable: true,
  },

  // --- EVERYDAY -> NOODLES & QUICK MEALS ---
  {
    id: 'prod-noodles-hungry',
    name: 'Indomie Hungry Man Size',
    category: 'Everyday',
    subcategory: 'Noodles & Quick Meals',
    price: 400,
    unit: '1 large pack (180g)',
    imageUrl: '/images/noodles_pack_1792185951495.jpg',
    emoji: '🍜',
    gradient: 'from-orange-500/20 to-red-500/20',
    description: 'Student size extra portion instant noodles',
    isAvailable: true,
  },
  {
    id: 'prod-noodles-onion',
    name: 'Indomie Onion Chicken',
    category: 'Everyday',
    subcategory: 'Noodles & Quick Meals',
    price: 300,
    unit: '1 regular pack',
    imageUrl: '',
    emoji: '🥢',
    gradient: 'from-amber-500/20 to-orange-500/20',
    description: 'Spicy onion aroma instant noodles',
    isAvailable: true,
  },
  {
    id: 'prod-spag-pack',
    name: 'Golden Penny Spaghetti Pack',
    category: 'Everyday',
    subcategory: 'Noodles & Quick Meals',
    price: 850,
    unit: '500g pack',
    imageUrl: '',
    emoji: '🍝',
    gradient: 'from-yellow-400/20 to-amber-500/20',
    description: 'Non-sticky pure semolina pasta',
    isAvailable: true,
  },

  // --- EVERYDAY -> PROVISIONS & MILK ---
  {
    id: 'prod-milk-sachet',
    name: 'Peak Milk Sachet',
    category: 'Everyday',
    subcategory: 'Provisions & Milk',
    price: 250,
    unit: '1 sachet (16g)',
    imageUrl: '',
    emoji: '🥛',
    gradient: 'from-blue-400/20 to-indigo-500/20',
    description: 'Rich full cream powdered milk',
    isAvailable: true,
  },
  {
    id: 'prod-milo-sachet',
    name: 'Milo Chocolate Sachet',
    category: 'Everyday',
    subcategory: 'Provisions & Milk',
    price: 250,
    unit: '1 sachet (20g)',
    imageUrl: '',
    emoji: '☕',
    gradient: 'from-emerald-700/20 to-green-700/20',
    description: 'Malt chocolate energy breakfast drink',
    isAvailable: true,
  },
  {
    id: 'prod-goldenmorn',
    name: 'Golden Morn Maize & Soya',
    category: 'Everyday',
    subcategory: 'Provisions & Milk',
    price: 1800,
    unit: '500g pouch',
    imageUrl: '',
    emoji: '🥣',
    gradient: 'from-yellow-400/20 to-orange-400/20',
    description: 'Instant fortified breakfast cereal',
    isAvailable: true,
  },

  // --- EVERYDAY -> LAUNDRY & CLEANING ---
  {
    id: 'prod-detergent',
    name: 'Ariel Detergent Sachet',
    category: 'Everyday',
    subcategory: 'Laundry & Cleaning',
    price: 200,
    unit: '1 sachet',
    imageUrl: '',
    emoji: '🧼',
    gradient: 'from-cyan-400/20 to-blue-500/20',
    description: 'Deep stain removal washing powder',
    isAvailable: true,
  },
  {
    id: 'prod-hypo-bleach',
    name: 'Hypo Bleach Sachet',
    category: 'Everyday',
    subcategory: 'Laundry & Cleaning',
    price: 150,
    unit: '1 sachet',
    imageUrl: '',
    emoji: '🧴',
    gradient: 'from-blue-500/20 to-sky-500/20',
    description: 'Disinfectant and fabric brightener',
    isAvailable: true,
  },

  // --- FOOD -> RICE DISHES ---
  {
    id: 'prod-jollof',
    name: 'Smoky Jollof Rice',
    category: 'Food',
    subcategory: 'Rice Dishes',
    price: 1200,
    unit: 'per plate',
    isFood: true,
    imageUrl: '/images/jollof_rice_plate_1792185951038.jpg',
    emoji: '🍛',
    gradient: 'from-red-500/20 to-orange-500/20',
    description: 'Smoky firewood party jollof with rich seasoning',
    isAvailable: true,
  },
  {
    id: 'prod-fried-rice',
    name: 'Campus Special Fried Rice',
    category: 'Food',
    subcategory: 'Rice Dishes',
    price: 1200,
    unit: 'per plate',
    isFood: true,
    imageUrl: '',
    emoji: '🍚',
    gradient: 'from-emerald-500/20 to-yellow-500/20',
    description: 'Loaded with diced sweet carrots, peas and liver',
    isAvailable: true,
  },
  {
    id: 'prod-white-rice',
    name: 'White Rice & Spicy Ofada Sauce',
    category: 'Food',
    subcategory: 'Rice Dishes',
    price: 1400,
    unit: 'per plate',
    isFood: true,
    imageUrl: '',
    emoji: '🍲',
    gradient: 'from-rose-500/20 to-amber-600/20',
    description: 'Steamed white rice with bleached palm oil pepper stew',
    isAvailable: true,
  },

  // --- FOOD -> PASTA & NOODLES ---
  {
    id: 'prod-spaghetti-cook',
    name: 'Seasoned Stir-Fry Spaghetti',
    category: 'Food',
    subcategory: 'Pasta & Noodles',
    price: 1000,
    unit: 'per plate',
    isFood: true,
    imageUrl: '',
    emoji: '🍝',
    gradient: 'from-orange-500/20 to-amber-500/20',
    description: 'Stir-fried pasta with peppers, herbs and sweet corn',
    isAvailable: true,
  },

  // --- FOOD -> BEANS & PORRIDGE ---
  {
    id: 'prod-beans-dodo',
    name: 'Honey Beans & Fried Dodo',
    category: 'Food',
    subcategory: 'Beans & Porridge',
    price: 1000,
    unit: 'per plate',
    isFood: true,
    imageUrl: '',
    emoji: '🍲',
    gradient: 'from-amber-700/20 to-yellow-600/20',
    description: 'Slow-simmered Oloyin beans topped with sweet plantain',
    isAvailable: true,
  },

  // --- FOOD -> SWALLOW & SOUPS ---
  {
    id: 'prod-eba-egusi',
    name: 'Yellow Garri (Eba) & Egusi Soup',
    category: 'Food',
    subcategory: 'Swallow & Soups',
    price: 1300,
    unit: '1 wrap + thick bowl',
    isFood: true,
    imageUrl: '',
    emoji: '🥘',
    gradient: 'from-yellow-600/20 to-emerald-600/20',
    description: 'Hearty melon seed soup with bitter leaf and hot eba',
    isAvailable: true,
  },

  // --- FOOD -> PROTEINS ONLY (Can be ordered with 0 plates!) ---
  {
    id: 'prod-protein-chicken',
    name: 'Crispy Fried Chicken',
    category: 'Food',
    subcategory: 'Proteins Only',
    price: 1500,
    unit: '1 portion',
    isFood: true,
    imageUrl: '/images/fried_chicken_piece_1792245638899.jpg',
    emoji: '🍗',
    gradient: 'from-amber-600/20 to-orange-600/20',
    description: 'Crispy golden fried quarter chicken seasoned with garlic',
    isAvailable: true,
  },
  {
    id: 'prod-protein-beef',
    name: 'Peppered Beef Chunks',
    category: 'Food',
    subcategory: 'Proteins Only',
    price: 500,
    unit: '1 large cut',
    isFood: true,
    imageUrl: '',
    emoji: '🥩',
    gradient: 'from-red-600/20 to-amber-700/20',
    description: 'Tender beef tossed in spicy scotch bonnet sauce',
    isAvailable: true,
  },
  {
    id: 'prod-protein-fish',
    name: 'Fried Titus / Croaker Fish',
    category: 'Food',
    subcategory: 'Proteins Only',
    price: 800,
    unit: '1 cut',
    isFood: true,
    imageUrl: '',
    emoji: '🐟',
    gradient: 'from-sky-600/20 to-blue-700/20',
    description: 'Well-seasoned deep fried fish portion',
    isAvailable: true,
  },

  // --- DRINKS -> WATER ---
  {
    id: 'prod-water-bag',
    name: 'Sachet Water (Full Bag of 20)',
    category: 'Drinks',
    subcategory: 'Water',
    price: 450,
    unit: '1 bag (20 sachets)',
    imageUrl: '',
    emoji: '🧊',
    gradient: 'from-cyan-400/20 to-blue-500/20',
    description: 'Complete bag of clean tested campus pure water delivered to your floor',
    isAvailable: true,
  },
  {
    id: 'prod-water-eva-75cl',
    name: 'Eva Bottled Water 75cl',
    category: 'Drinks',
    subcategory: 'Water',
    price: 200,
    unit: '75cl chilled bottle',
    imageUrl: '/images/chilled_water_bottle_1792245608205.jpg',
    emoji: '💧',
    gradient: 'from-sky-400/20 to-cyan-500/20',
    description: 'Pure cold natural spring water',
    isAvailable: true,
  },
  {
    id: 'prod-water-nestle-15l',
    name: 'Nestle Pure Life 1.5L',
    category: 'Drinks',
    subcategory: 'Water',
    price: 450,
    unit: '1.5 Litre Big Bottle',
    imageUrl: '',
    emoji: '🚰',
    gradient: 'from-blue-400/20 to-indigo-500/20',
    description: 'Large dispenser-size chilled drinking water',
    isAvailable: true,
  },
  {
    id: 'prod-water-canned',
    name: 'Canned Sparkling Water',
    category: 'Drinks',
    subcategory: 'Water',
    price: 500,
    unit: '33cl can',
    imageUrl: '',
    emoji: '🫧',
    gradient: 'from-teal-400/20 to-sky-400/20',
    description: 'Crisp zero-sugar fizzy mineral water',
    isAvailable: true,
  },

  // --- DRINKS -> SOFT DRINKS ---
  {
    id: 'prod-coke-50cl',
    name: 'Coca-Cola Original 50cl',
    category: 'Drinks',
    subcategory: 'Soft Drinks',
    price: 400,
    unit: '50cl PET bottle',
    imageUrl: '/images/coke_bottle_drink_1792245593261.jpg',
    emoji: '🥤',
    gradient: 'from-red-600/20 to-rose-700/20',
    description: 'Ice-cold classic Coke refreshment',
    isAvailable: true,
  },
  {
    id: 'prod-pepsi-50cl',
    name: 'Pepsi Cola 50cl',
    category: 'Drinks',
    subcategory: 'Soft Drinks',
    price: 400,
    unit: '50cl PET bottle',
    imageUrl: '',
    emoji: '🥤',
    gradient: 'from-blue-600/20 to-red-600/20',
    description: 'Bold refreshment with maximum fizz',
    isAvailable: true,
  },
  {
    id: 'prod-fanta-50cl',
    name: 'Fanta Orange 50cl',
    category: 'Drinks',
    subcategory: 'Soft Drinks',
    price: 400,
    unit: '50cl PET bottle',
    imageUrl: '',
    emoji: '🍊',
    gradient: 'from-orange-500/20 to-amber-500/20',
    description: 'Bright fruity sparkling orange drink',
    isAvailable: true,
  },
  {
    id: 'prod-sprite-50cl',
    name: 'Sprite Lemon-Lime 50cl',
    category: 'Drinks',
    subcategory: 'Soft Drinks',
    price: 400,
    unit: '50cl PET bottle',
    imageUrl: '',
    emoji: '🍋',
    gradient: 'from-emerald-500/20 to-lime-500/20',
    description: 'Crisp, clean lemon-lime quench',
    isAvailable: true,
  },

  // --- DRINKS -> MALT & ENERGY ---
  {
    id: 'prod-malt-can',
    name: 'Maltina Can / Bottle',
    category: 'Drinks',
    subcategory: 'Malt & Energy',
    price: 500,
    unit: '33cl can',
    imageUrl: '/images/malt_drink_bottle_1792185952073.jpg',
    emoji: '🍺',
    gradient: 'from-amber-900/20 to-amber-700/20',
    description: 'Smooth nourishing premium malt drink',
    isAvailable: true,
  },
  {
    id: 'prod-fearless-energy',
    name: 'Fearless Energy Drink (Red Berry)',
    category: 'Drinks',
    subcategory: 'Malt & Energy',
    price: 400,
    unit: '50cl bottle',
    imageUrl: '',
    emoji: '⚡',
    gradient: 'from-red-600/20 to-orange-600/20',
    description: 'Taurine & caffeine late-night study booster',
    isAvailable: true,
  },
  {
    id: 'prod-monster-energy',
    name: 'Monster Energy Original 500ml',
    category: 'Drinks',
    subcategory: 'Malt & Energy',
    price: 1200,
    unit: '500ml can',
    imageUrl: '',
    emoji: '🔋',
    gradient: 'from-green-600/20 to-emerald-800/20',
    description: 'High performance energy blend',
    isAvailable: true,
  },

  // --- DRINKS -> JUICES & TRADITIONAL ---
  {
    id: 'prod-zobo-chilled',
    name: 'Special Chilled Spiced Zobo',
    category: 'Drinks',
    subcategory: 'Juices & Traditional',
    price: 350,
    unit: '50cl bottle',
    imageUrl: '',
    emoji: '🍷',
    gradient: 'from-rose-600/20 to-purple-700/20',
    description: 'Fresh hibiscus brewed with ginger, pineapple and cloves',
    isAvailable: true,
  },
  {
    id: 'prod-hollandia-yoghurt',
    name: 'Hollandia Yoghurt 1 Litre',
    category: 'Drinks',
    subcategory: 'Juices & Traditional',
    price: 2200,
    unit: '1 Litre pack',
    imageUrl: '',
    emoji: '🧃',
    gradient: 'from-amber-400/20 to-yellow-400/20',
    description: 'Thick and creamy sweetened strawberry yoghurt',
    isAvailable: true,
  },

  // --- TOILETRIES & HEALTH -> BATH & BODY ---
  {
    id: 'prod-dettol-soap',
    name: 'Dettol Original Antiseptic Soap',
    category: 'Toiletries',
    subcategory: 'Bath & Body',
    price: 450,
    unit: '1 bar',
    imageUrl: '',
    emoji: '🧼',
    gradient: 'from-emerald-500/20 to-teal-500/20',
    description: 'Antibacterial skin protection bar',
    isAvailable: true,
  },
  {
    id: 'prod-premier-soap',
    name: 'Premier Cool Menthol Soap',
    category: 'Toiletries',
    subcategory: 'Bath & Body',
    price: 400,
    unit: '1 bar',
    imageUrl: '',
    emoji: '🧊',
    gradient: 'from-blue-500/20 to-cyan-500/20',
    description: 'Icy cold freshness after hostel sports',
    isAvailable: true,
  },

  // --- TOILETRIES & HEALTH -> ORAL CARE ---
  {
    id: 'prod-closeup-paste',
    name: 'Close-Up Red Gel Toothpaste',
    category: 'Toiletries',
    subcategory: 'Oral Care',
    price: 700,
    unit: '140g tube',
    imageUrl: '',
    emoji: '🪥',
    gradient: 'from-red-500/20 to-rose-500/20',
    description: '12-hour fresh breath and antibacterial zinc',
    isAvailable: true,
  },

  // --- TOILETRIES & HEALTH -> SANITARY & PAPER ---
  {
    id: 'prod-pads-always',
    name: 'Always Ultra Night Pads',
    category: 'Toiletries',
    subcategory: 'Sanitary & Paper',
    price: 900,
    unit: 'Pack of 8',
    imageUrl: '',
    emoji: '🌸',
    gradient: 'from-pink-500/20 to-purple-500/20',
    description: 'Comfort lock wings with up to 100% leak protection',
    isAvailable: true,
  },
  {
    id: 'prod-tissue-roll',
    name: 'Soft Touch 2-Ply Toilet Tissue',
    category: 'Toiletries',
    subcategory: 'Sanitary & Paper',
    price: 400,
    unit: '1 roll',
    imageUrl: '',
    emoji: '🧻',
    gradient: 'from-slate-300/30 to-slate-400/20',
    description: 'Soft absorbent 2-ply bathroom roll',
    isAvailable: true,
  },

  // --- TOILETRIES & HEALTH -> FIRST AID & HEALTH ---
  {
    id: 'prod-panadol-extra',
    name: 'Panadol Extra Pack (ActiFast)',
    category: 'Toiletries',
    subcategory: 'First Aid & Health',
    price: 600,
    unit: '1 blister card (10 tablets)',
    imageUrl: '',
    emoji: '💊',
    gradient: 'from-red-500/20 to-amber-500/20',
    description: 'Rapid headache and exam fever relief',
    isAvailable: true,
  },

  // --- BOOKS & STATIONERY -> COURSE TEXTBOOKS ---
  {
    id: 'prod-book-maths',
    name: 'Engineering Mathematics (K.A. Stroud)',
    category: 'Books & Stationery',
    subcategory: 'Course Textbooks',
    price: 4500,
    unit: 'Paperback edition',
    imageUrl: '/images/math_textbook_1792245624167.jpg',
    emoji: '📐',
    gradient: 'from-blue-600/20 to-indigo-700/20',
    description: 'Comprehensive undergraduate calculus, algebra & engineering solutions',
    isAvailable: true,
  },
  {
    id: 'prod-book-econ',
    name: 'Introduction to Micro & Macro Economics',
    category: 'Books & Stationery',
    subcategory: 'Course Textbooks',
    price: 3800,
    unit: 'Campus Textbook',
    imageUrl: '',
    emoji: '📈',
    gradient: 'from-emerald-600/20 to-teal-700/20',
    description: 'Standard faculty curriculum guide with review past questions',
    isAvailable: true,
  },
  {
    id: 'prod-book-gst',
    name: 'GST 101: Use of English & Communication',
    category: 'Books & Stationery',
    subcategory: 'Course Textbooks',
    price: 2000,
    unit: 'Official Study Manual',
    imageUrl: '',
    emoji: '📖',
    gradient: 'from-amber-500/20 to-orange-600/20',
    description: 'Mandatory university general studies manual with test exercises',
    isAvailable: true,
  },
  {
    id: 'prod-book-chem',
    name: 'General Chemistry Principles & Lab Manual',
    category: 'Books & Stationery',
    subcategory: 'Course Textbooks',
    price: 3500,
    unit: 'Handbook',
    imageUrl: '',
    emoji: '🧪',
    gradient: 'from-cyan-600/20 to-blue-700/20',
    description: 'Physical & organic chemistry formulas and lab practical guide',
    isAvailable: true,
  },

  // --- BOOKS & STATIONERY -> NOTEBOOKS & NOTE PADS ---
  {
    id: 'prod-note-60leaves',
    name: '60 Leaves Ruled Exercise Book',
    category: 'Books & Stationery',
    subcategory: 'Notebooks & Note Pads',
    price: 250,
    unit: '1 book',
    imageUrl: '',
    emoji: '📝',
    gradient: 'from-yellow-400/20 to-amber-500/20',
    description: 'Standard lined student lecture exercise book',
    isAvailable: true,
  },
  {
    id: 'prod-note-hardcover-2b',
    name: 'Higher Education 2B Hardcover Notebook',
    category: 'Books & Stationery',
    subcategory: 'Notebooks & Note Pads',
    price: 1200,
    unit: '1 heavy hardcover note',
    imageUrl: '',
    emoji: '📓',
    gradient: 'from-slate-600/20 to-zinc-700/20',
    description: 'Durable cloth bound notebook for semester note-taking',
    isAvailable: true,
  },
  {
    id: 'prod-note-folder',
    name: 'Clear A4 Document Filing Folder',
    category: 'Books & Stationery',
    subcategory: 'Notebooks & Note Pads',
    price: 300,
    unit: '1 folder',
    imageUrl: '',
    emoji: '📁',
    gradient: 'from-sky-400/20 to-blue-500/20',
    description: 'Waterproof transparent folder for submitting project printouts',
    isAvailable: true,
  },

  // --- BOOKS & STATIONERY -> WRITING & MATERIALS ---
  {
    id: 'prod-pen-bic-pack',
    name: 'Bic Original Blue Ballpoint Pens (Pack of 10)',
    category: 'Books & Stationery',
    subcategory: 'Writing & Materials',
    price: 1000,
    unit: 'Box of 10 pens',
    imageUrl: '',
    emoji: '🖊️',
    gradient: 'from-blue-600/20 to-indigo-600/20',
    description: 'Smooth writing medium point exam pens',
    isAvailable: true,
  },
  {
    id: 'prod-pen-bic-single',
    name: 'Bic Ballpoint Pen (Single)',
    category: 'Books & Stationery',
    subcategory: 'Writing & Materials',
    price: 120,
    unit: '1 pen',
    imageUrl: '',
    emoji: '✒️',
    gradient: 'from-blue-500/20 to-sky-500/20',
    description: 'Quick single replacement pen for class',
    isAvailable: true,
  },
  {
    id: 'prod-math-set',
    name: 'Oxford Mathematical Instrument Set',
    category: 'Books & Stationery',
    subcategory: 'Writing & Materials',
    price: 1500,
    unit: 'Complete metal tin box',
    imageUrl: '',
    emoji: '📏',
    gradient: 'from-teal-600/20 to-emerald-700/20',
    description: 'Compass, protractor, set squares, ruler and stencil set',
    isAvailable: true,
  },
  {
    id: 'prod-highlighters',
    name: 'Fluorescent Highlighters (Pack of 4 Colors)',
    category: 'Books & Stationery',
    subcategory: 'Writing & Materials',
    price: 1200,
    unit: '4 pack (Yellow, Green, Pink, Blue)',
    imageUrl: '',
    emoji: '🖍️',
    gradient: 'from-yellow-400/20 to-pink-500/20',
    description: 'Smudge-proof quick dry textbook highlighters',
    isAvailable: true,
  },
];


// ---------- Home announcement ----------
export interface Announcement {
  on?: boolean;
  title?: string;
  message?: string;
  buttonLabel?: string;
  buttonType?: 'search' | 'whatsapp' | 'link';
  buttonTarget?: string;
  startDate?: string; // yyyy-mm-dd, optional
  endDate?: string; // yyyy-mm-dd, optional
  repeatFriday?: boolean; // shows Thursday from 5pm to Friday 12 noon, every week
  updatedAt?: string;
}
/** Is this announcement showing right now? */
export function announcementActive(a: Announcement | null | undefined, now: Date = new Date()): boolean {
  if (!a || a.on === false || !(a.title || a.message)) return false;
  const today = ymd(now);
  if (a.startDate && today < a.startDate) return false;
  if (a.endDate && today > a.endDate) return false;
  if (a.repeatFriday) {
    const mins = now.getHours() * 60 + now.getMinutes();
    const day = now.getDay();
    return (day === 4 && mins >= 17 * 60) || (day === 5 && mins < 12 * 60);
  }
  return true;
}
/** Dismissal key: a dismissed announcement returns when it is edited, or the next day for weekly ones */
export function announcementKey(a: Announcement, now: Date = new Date()): string {
  return `${a.updatedAt || ''}|${a.repeatFriday ? ymd(new Date(now.getTime() - (now.getDay() === 5 ? 86400000 : 0))) : 'once'}`;
}


// ---------- Home banner: lines about life at Caritas (Inside school only) ----------
/**
 * One line per moment of the Caritas week, shown under the greeting when Inside school is selected
 * (only once inside delivery has started). Edit freely: days 0 = Sunday ... 6 = Saturday, from/to in minutes
 * after midnight (to may pass midnight, e.g. 22:00 to 1:00). The first matching line wins.
 * These fill in from the real schedule:
 *   {next delivery}  start of the next batch, e.g. "2:30pm" or "11:30am tomorrow"
 *   {cutoff}         when orders for the next batch close, e.g. "2pm"
 *   {delivery end}   when the next batch should be done, e.g. "3:00pm"
 *   {last delivery}  start of today's last batch, e.g. "8:30pm"
 */
export interface CaritasLine { days: number[]; from: number; to: number; text: string }
const MON_FRI = [1, 2, 3, 4, 5];
export const CARITAS_LINES: CaritasLine[] = [
  // Room delivery runs once a day (8:30pm). Daytime lines point to lunch at the gate (Outside school > Cooked Food).
  { days: [5], from: T(5), to: T(9), text: "Good morning. Even the CSO knows you don't like Ayi. Lunch can be at the gate before 1:30pm." },
  { days: [2, 3, 4], from: T(5), to: T(11, 30), text: 'Thinking of lunch already? Order cooked food before 11:30am and pick it up at the gate before 1:30pm.' },
  { days: [1], from: T(5), to: T(18), text: 'Dinner from Oye: order before 6pm and pick it up at the gate before 7pm.' },
  { days: [2, 3, 4, 5], from: T(11, 30), to: T(18), text: 'Ball first, food after. Order dinner before 6pm and grab it at the gate on your way in.' },
  { days: [3], from: T(18), to: T(20, 50), text: 'Adoration tonight. Order before {cutoff} and it reaches your room before {delivery end}.' },
  { days: [5], from: T(17), to: T(20, 50), text: 'Washing and cleanup tomorrow. Get your detergent tonight, in your room before {delivery end}.' },
  { days: MON_FRI, from: T(18), to: T(20, 50), text: 'Field done, bath done. Order before {cutoff} and eat in your room before {delivery end}.' },
  { days: [6], from: T(7), to: T(11, 30), text: 'Cleanup done soon. Order lunch before 11:30am, at the gate before 1:30pm.' },
  { days: [6], from: T(11, 30), to: T(20, 50), text: "Free Saturday. Tonight's room delivery: order before {cutoff}." },
  { days: [0], from: T(5), to: T(12, 30), text: 'After mass, lunch is sorted. Order before 12:30pm and pick it up at the gate before 1:30pm.' },
  { days: [0], from: T(12, 30), to: T(20, 50), text: "Quiet Sunday. Tonight's room delivery: order before {cutoff}." },
  { days: [0, 1, 2, 3, 4, 5, 6], from: T(22), to: T(1), text: "You're supposed to be reading, not scrolling socials or playing games. Your next delivery is {next delivery}." },
];

/** The Caritas line for this moment, with the schedule parts filled in. '' when nothing fits. */
export function caritasLineFor(now: Date = new Date()): string {
  const min = now.getHours() * 60 + now.getMinutes();
  const today = now.getDay();
  const yesterday = (today + 6) % 7;
  const line = CARITAS_LINES.find((l) =>
    l.from <= l.to
      ? l.days.includes(today) && min >= l.from && min < l.to
      : (l.days.includes(today) && min >= l.from) || (l.days.includes(yesterday) && min < l.to)
  );
  if (!line) return '';
  const next = getBookableSlots(now)[0];
  const daySuffix = (o: BatchOption) => (o.dayLabel === 'Today' ? '' : o.dayLabel === 'Tomorrow' ? ' tomorrow' : ` on ${o.dayLabel}`);
  const startText = (o: BatchOption) => timeLabel(o.startMin) + daySuffix(o);
  const todaySlots = listDaySlots(now, 0);
  const last = todaySlots[todaySlots.length - 1];
  const fill: Record<string, string> = {
    '{next delivery}': next ? startText(next) : 'soon',
    '{cutoff}': next ? timeLabel(next.orderBy.getHours() * 60 + next.orderBy.getMinutes()) : 'the next batch',
    '{delivery end}': next ? next.window.split(' to ')[1] || next.window : 'the next batch',
    '{last delivery}': last ? timeLabel(last.startMin) : 'tonight',
  };
  return line.text.replace(/\{[a-z ]+\}/g, (k) => fill[k] ?? k);
}

/**
 * The live line for the customers' card: what is actually open right now, short enough for one chip.
 * open = true shows a green dot, false an amber one. side = which toggle is selected.
 */
export function liveStatusFor(side: 'inside' | 'outside', now: Date = new Date()): { text: string; open: boolean } {
  if (side === 'inside') {
    if (now.getTime() < INSIDE_LAUNCH_MS) {
      const d = new Date(INSIDE_LAUNCH_MS).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
      return { text: `Room delivery: ${d}`, open: false };
    }
    const next = getBookableSlots(now)[0];
    if (!next) return { text: '', open: false };
    if (next.dayLabel === 'Today') return { text: `Next delivery: ${timeLabel(next.startMin)}`, open: true };
    const when = next.dayLabel === 'Tomorrow' ? 'tomorrow' : next.dayLabel;
    return { text: `Next: ${timeLabel(next.startMin)} ${when}`, open: true };
  }
  // Outside food: the next food batch still taking orders (lunch or dinner)
  const next = getNextOutsideSlot('food', now);
  if (!next) return { text: '', open: false };
  if (next.dayLabel === 'Today') return { text: `Food: order till ${timeLabelFull(next.startMin)}`, open: true };
  const when = next.dayLabel === 'Tomorrow' ? 'tomorrow' : next.dayLabel;
  return { text: `Food: next ${when}`, open: false };
}
/** Text only (kept for any older screen that uses it) */
export const liveLineFor = (side: 'inside' | 'outside', now: Date = new Date()): string => liveStatusFor(side, now).text;


// ---------- "Arrives before" countdown (from the student's payment tap) ----------
/** Outside orders reach the school gate before this time on their delivery day (lunch food: 1:30pm) */
export const OUTSIDE_GATE_BY_MIN = OUTSIDE_ARRIVE_BY_MIN;
/**
 * The latest moment an order should arrive: the end of its inside batch (9:30pm for the 8:30pm batch),
 * or the gate time for outside orders (7:00pm, or 1:30pm for lunch food). Null when there is no countdown:
 * not paid yet, delivered, cancelled, express (it has its own 20 minutes), or the batch is unknown.
 */
export function arrivalDeadlineMs(o: any): number | null {
  if (!o || o.paymentStatus === 'unpaid' || o.status === 'Cancelled') return null;
  if (o.express && o.express.status !== 'cancelled') return null;
  const outside = o.cart === 'store' || o.cart === 'food';
  const date = String(o.deliveryDate || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = new Date(date + 'T00:00:00');
  if (!Number.isFinite(day.getTime())) return null;
  let endMin: number | null = null;
  if (outside) endMin = outsideArriveByFor(o.deliveryBatch, o.cart === 'food' && Boolean(o.lateFood));
  else {
    const slot = (WEEKLY_BATCHES[day.getDay()] || []).find((s) => s.id === o.deliveryBatch);
    endMin = slot ? slot.endMin : null;
  }
  return endMin === null ? null : day.getTime() + endMin * 60000;
}
/** When an order's batch stops taking orders (minutes after midnight): all its payments are confirmed by then */
export function orderCloseMinFor(cart?: string, batchId?: string, lateFood: boolean = false, weekday?: number): number {
  if (cart === 'store') return OUTSIDE_ORDER_BY_MIN;
  if (cart === 'food' && lateFood) return foodLateOrderByMin(batchId);
  if (cart === 'food') return batchId === 'midday' ? dayFoodOrderByMin(weekday) : OUTSIDE_FOOD_ORDER_BY_MIN;
  return INSIDE_ORDER_BY_MIN;
}
/** "3:00pm", "3:00pm tomorrow" or "3:00pm on Friday", relative to now */
export function arrivalText(ms: number, now: Date = new Date()): string {
  const d = new Date(ms);
  const min = d.getHours() * 60 + d.getMinutes();
  const h = Math.floor(min / 60);
  const t = `${h % 12 || 12}:${String(min % 60).padStart(2, '0')}${h >= 12 ? 'pm' : 'am'}`;
  const a = new Date(d);
  a.setHours(0, 0, 0, 0);
  const b = new Date(now);
  b.setHours(0, 0, 0, 0);
  const diff = Math.round((a.getTime() - b.getTime()) / 86400000);
  if (diff === 0) return t;
  if (diff === 1) return `${t} tomorrow`;
  return `${t} on ${DAY_NAMES[d.getDay()]}`;
}
/** "1h 49m", "12:05" (under an hour, minutes and seconds) */
export function countdownText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/* ---------- Product requests: when the student can expect a reply ---------- */
/** Reply target: 30 minutes before the next order close for the side asked */
export const REQUEST_REPLY_LEAD_MIN = 30;
/** Order close times (minutes from midnight) for a request side on a given weekday */
function requestCloseMins(side: string, weekday: number): number[] {
  if (side === 'store') return [OUTSIDE_ORDER_BY_MIN];
  if (side === 'food') return foodBatchesFor(weekday).map((b) => b.orderByMin);
  return [INSIDE_ORDER_BY_MIN];
}
/**
 * For a request made at `from`: the next order close for its side, the reply target
 * (30 min before it) and whether the request came in too late for that target.
 */
export function requestReplyInfo(side: string, from: Date | string | number = new Date()): { closeAt: Date; replyBy: Date; late: boolean } {
  const t = new Date(from);
  for (let add = 0; add < 8; add++) {
    const day = new Date(t);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + add);
    for (const m of requestCloseMins(side, day.getDay()).sort((a, b) => a - b)) {
      const closeAt = new Date(day.getTime() + m * 60000);
      if (closeAt.getTime() <= t.getTime()) continue;
      const replyBy = new Date(closeAt.getTime() - REQUEST_REPLY_LEAD_MIN * 60000);
      return { closeAt, replyBy, late: t.getTime() > replyBy.getTime() };
    }
  }
  const closeAt = new Date(t.getTime() + 86400000);
  return { closeAt, replyBy: closeAt, late: false };
}
/** "42 min" / "1 hr 5 min" until a time (never negative) */
export function minsLeftText(to: Date, now: Date = new Date()): string {
  const m = Math.max(0, Math.ceil((to.getTime() - now.getTime()) / 60000));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
}
