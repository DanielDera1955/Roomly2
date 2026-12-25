import { HEARD_OPTIONS, HEARD_ASK_NAME, getHeardFrom, setHeardFrom, getHeardName, setHeardName } from '../tracking.js';
import { getStudy, saveStudy, studyDone } from '../levels';
import React, { useState, useEffect, useRef } from 'react';
import { NoPhoto } from './NoPhoto';
import { HolidayCard } from '../holiday';
import {
  X,
  Plus,
  Minus,
  Trash2,
  MapPin,
  Clock,
  CreditCard,
  Banknote,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Zap,
  Lock,
} from 'lucide-react';
import { CartItem, CustomerProfile, DeliveryBatchId } from '../types';
import { getMyCredits, usableCredits, pickCredits, timeLeft, isRoomlyCredit, expiryText, creditShortName, creditSource, type Credit } from '../credits';
import { HOSTELS, BOYS_HOSTELS, GIRLS_HOSTELS, GIRLS_SIDE_OPEN, GIRLS_SOON_MSG, HOSTEL_FLOORS, hostelSideOf, splitFloorRoom, DELIVERY_FEES, deliveryFeeFor, isBagOfWater, CartKind, CART_LABEL, OUT_OF_STOCK_LABEL, OutOfStockChoice, slotsForDay, cartOf, EXPRESS_FEE, EXPRESS_REFUND, EXPRESS_MINUTES, dayWord, longDayLabel, outsideDeliveryText, outsideBannerFor, outsideArriveByFor, timeLabel, timeLabelFull, OUTSIDE_DELIVERY_FEE, outsideLaunchOn, requestReplyInfo, arrivalText, OUTSIDE_STORE_GRACE_END_MIN, isLateFoodOpen, lateFoodFee, FREE_FIRST_DELIVERY_ON, FREE_DELIVERY_VALUE } from '../config';
import { getNextBatch, getOutsideChoices, getExpressRunners, paystackFor, collectsAsRoomly, storeGraceOpen } from '../api.js';
import { isValidNigerianPhone, isValidPin, normalizePhone, getFreeDeliveryState } from '../api.js';

interface CartSheetProps {
  /** When this cart's section starts taking orders (ms). Before then the cart is kept but can't be paid. 0 = open now. */
  startsAtMs?: number;
  /** Holiday mode: checkout is closed and this notice shows instead */
  holiday?: { text: string } | null;
  /** Food cart items whose dish is not on the batch now taking orders (lunch or dinner) */
  offMenuIds?: string[];
  /** "Lunch batch" / "Dinner batch": the food batch now taking orders */
  foodBatchName?: string;
  /** Inside cart: a bag of water to suggest when the cart has none */
  /** Soft drinks to suggest (already filtered: the cart has food or snacks but no drink) */
  suggestDrinks?: { id: string; name: string; price: number; imageUrl?: string; unit?: string }[];
  onAddDrink?: (p: any) => void;
  /** Close the cart and open the full drinks list for this cart's store */
  onSeeAllDrinks?: () => void;
  isOpen: boolean;
  onClose: () => void;
  /** Which of the three carts is open; items are only that cart's items */
  cart: CartKind;
  cartCounts: Record<CartKind, number>;
  onSwitchCart: (c: CartKind) => void;
  /** Every item in every cart, for the "all carts" overview */
  allItems: CartItem[];
  items: CartItem[];
  customRequest: string;
  onUpdateQuantity: (cartItemId: string, delta: number) => void;
  onRemoveItem: (cartItemId: string) => void;
  onRemoveCustomRequest: () => void;
  customer: CustomerProfile | null;
  /** Name typed at sign-in by a student with no saved profile yet. The checkout name still wins. */
  guestName?: string;
  phone: string;
  onPhoneChange: (phone: string) => void;
  /** PIN: new students create one here (4 digits); returning students on a new phone enter theirs */
  pin?: string;
  onPinChange?: (pin: string) => void;
  /** Already signed in on this phone: no PIN field */
  signedIn?: boolean;
  onPlaceOrder: (orderPayload: {
    phone: string;
    name: string;
    callName?: string;
    area: string;
    building: string;
    room: string;
    isCustomLocation?: boolean;
    items: CartItem[];
    customRequest: string;
    deliveryBatch: DeliveryBatchId;
    deliveryTime: string;
    deliveryDate?: string;
    paymentDeadline?: string;
    paymentMethod: 'pay_now' | 'pay_on_delivery';
    subtotal: number;
    deliveryFee: number;
    /** Free first delivery applied on this order */
    freeDelivery?: boolean;
    totalAmount: number;
    cart: CartKind;
    operatorId?: string;
    operatorName?: string;
    turnRunner?: string;
    outOfStock: OutOfStockChoice;
    /** Item name -> a different choice for that item (optional) */
    outOfStockItems?: Record<string, OutOfStockChoice>;
    gatePickup?: boolean;
    payTo?: { bankName: string; accountNumber: string; accountName: string } | null;
    lateBatch?: boolean;
    /** Express run: ₦1,200 instead of the normal delivery fee */
    express?: boolean;
    /** The first credit used on this order (kept for older code) */
    credit?: { id: string; value: number };
    /** Every credit used on this order (up to 4): a fixed amount off the items */
    credits?: { id: string; value: number }[];
  }) => void | Promise<void>;
}

export const CartSheet: React.FC<CartSheetProps> = ({
  isOpen,
  onClose,
  cart,
  cartCounts,
  onSwitchCart,
  allItems,
  suggestDrinks = [],
  onAddDrink,
  onSeeAllDrinks,
  items,
  customRequest,
  onUpdateQuantity,
  onRemoveItem,
  onRemoveCustomRequest,
  customer,
  guestName = '',
  phone,
  onPhoneChange,
  pin = '',
  onPinChange,
  signedIn = false,
  onPlaceOrder,
  startsAtMs = 0,
  offMenuIds = [],
  foodBatchName = '',
  holiday = null,
}) => {
  if (!isOpen) return null;
  const onBreak = Boolean(holiday);
  const notStarted = startsAtMs > Date.now();
  const startsText = notStarted ? new Date(startsAtMs).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  const sectionName = cart === 'inside' ? 'Inside school delivery' : cart === 'store' ? 'Outside store delivery' : 'Delivery';

  // Form states
  const [name, setName] = useState(customer?.name || guestName || '');
  // "What should we call you?": follows the first word of the name until the student edits it
  const firstWordOf = (n: string) => n.trim().split(/\s+/)[0] || '';
  const [callName, setCallName] = useState((customer as any)?.callName || firstWordOf(customer?.name || guestName || ''));
  const [callNameEdited, setCallNameEdited] = useState(Boolean((customer as any)?.callName));
  // Location: hostel (JV, TA, New Hostel) plus a typed room number
  const area = 'Hostels';
  const savedHostel = (b?: string) => (b && HOSTELS.includes(b) ? b : HOSTELS[0]);
  const [building, setBuilding] = useState(savedHostel(customer?.building));
  // London (and any hostel listed in HOSTEL_FLOORS): rooms repeat on every floor, so the floor is picked too
  const [room, setRoom] = useState(splitFloorRoom(customer?.room).room);
  const [floor, setFloor] = useState(splitFloorRoom(customer?.room).floor);
  const floors = HOSTEL_FLOORS[building] || [];
  const [customMode, setCustomMode] = useState(false);
  const [customLocation, setCustomLocation] = useState('');

  // The order always joins the next batch (no batch picker)
  const [, setBatchTick] = useState(0);
  const [paymentChoice, setPaymentChoice] = useState<'pay_now' | 'pay_on_delivery'>('pay_now');
  const [acknowledgedNoCancel, setAcknowledgedNoCancel] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [girlsNote, setGirlsNote] = useState(false);
  const [outOfStock, setOutOfStock] = useState<OutOfStockChoice | ''>('');
  // Optional: a different out-of-stock choice for single items
  const [oosItems, setOosItems] = useState<Record<string, OutOfStockChoice>>({});
  const [oosOpen, setOosOpen] = useState(false);
  // With items in more than one cart, start on the overview of all carts
  const filledCarts = (['inside', 'store', 'food'] as CartKind[]).filter((k) => cartCounts[k] > 0);
  const [overview, setOverview] = useState(filledCarts.length > 1);
  // Bringing a parcel from the gate to the room is requested later, from the order screen, once the order has reached the gate
  const gatePickup = false;
  const [operatorId, setOperatorId] = useState('');

  // Is repeat customer?
  const [study, setStudy] = useState(() => getStudy());
  const [askStudy] = useState(() => !studyDone(getStudy()));
  const [heard, setHeard] = useState<string>(() => getHeardFrom());
  const [heardName, setHeardNameState] = useState<string>(() => getHeardName());
  const isRepeatCustomer = Boolean(customer && (customer.isReturning || (customer.ordersCount && customer.ordersCount > 0)));

  // Auto-fill when customer profile is available
  useEffect(() => {
    if (customer) {
      if (customer.name) setName(customer.name);
      // Older saved locations (Hostel A, Lodge 1...) fall back to the first hostel
      if (customer.building) setBuilding(savedHostel(customer.building));
      if (customer.room && HOSTELS.includes(customer.building)) {
        const fr = splitFloorRoom(customer.room);
        setRoom(fr.room);
        setFloor(fr.floor);
      }
    }
  }, [customer]);

  // Repeat customer payment rule enforcement:
  // "phone number will be used to detect a reap customer who won't be able to order without making payment and clicking they have made the payment."
  useEffect(() => {
    if (isRepeatCustomer || cart !== 'inside') {
      setPaymentChoice('pay_now');
    }
  }, [isRepeatCustomer, cart]);

  // Financial calculations
  const itemTotal = items.reduce((sum, item) => sum + item.totalPrice, 0);
  const hasOutside = cart !== 'inside';
  const mustPrepay = isRepeatCustomer || hasOutside;
  const hasBag = items.some((i) => isBagOfWater(i.name));
  // Express (inside only): shows only while a runner has "Express available" switched on
  const [speed, setSpeed] = useState<'normal' | 'express'>('normal');
  // Boys' or girls' side, from the hostel picked: only that side's runners can take the order
  const hostelSide = customMode ? 'boys' : hostelSideOf(building);
  // Girls' side not open yet: no inside room delivery to a girls' hostel (outside orders go to the gate, so they still work)
  const girlsClosed = !GIRLS_SIDE_OPEN && cart === 'inside' && !customMode && hostelSide === 'girls';
  const expressRunners = cart === 'inside' ? getExpressRunners(new Date(), hostelSide) : [];
  const expressOn = expressRunners.length > 0;
  const isExpress = speed === 'express' && expressOn;
  useEffect(() => {
    if (speed === 'express' && !expressOn) setSpeed('normal');
  }, [speed, expressOn]);

  // Batches that are still open, refreshed when a runner switches one on or off
  useEffect(() => {
    const h = () => setBatchTick((n) => n + 1);
    window.addEventListener('roomly-batches', h);
    const id = window.setInterval(h, 60000);
    return () => {
      window.removeEventListener('roomly-batches', h);
      window.clearInterval(id);
    };
  }, []);
  // Next batch only. Inside: the runner whose turn it is. Outside: the operators taking that batch;
  // the student picks one (the one with fewer orders today is suggested).
  const insideNext = cart === 'inside' ? getNextBatch('inside', new Date(), hostelSide) : null;
  const outside = cart !== 'inside' ? getOutsideChoices(cart) : null;
  // Every store / food vendor with its status for this batch; 'off' ones are shown but can't be picked
  const operators: any[] = outside?.operators || [];
  const selectable = operators.filter((o) => o.status !== 'off');
  const chosenOp = selectable.find((o) => o.uid === operatorId) || selectable[0];
  const currentBatch = (outside as any)?.current || null;
  const anyNow = Boolean((outside as any)?.anyNow);
  // Picked an operator who isn't on this batch: the order joins their next batch, and the student ticks to accept
  const nextBatch = cart !== 'inside' && chosenOp?.status === 'next';
  const chosen: any = cart === 'inside'
    ? insideNext?.next || null
    : (chosenOp?.batch || outside?.batch) && chosenOp
    ? { batch: chosenOp.batch || outside!.batch, start: chosenOp.start, startText: chosenOp.startText, late: Boolean(chosenOp.late), by: chosenOp.name, unconfirmed: Boolean((outside as any).unconfirmed) }
    : outside?.batch && (outside as any).start
    ? { batch: outside.batch, start: (outside as any).start, startText: (outside as any).startText, late: Boolean((outside as any).late), by: '', unconfirmed: true, noProvider: true }
    : null;
  // Late food: the chosen batch is past its normal cut-off but still taking late orders (higher delivery fee)
  const lateFood = cart === 'food' && !isExpress && Boolean(chosen?.batch) && isLateFoodOpen(chosen.batch, new Date());
  const deliveryFee = isExpress ? EXPRESS_FEE : deliveryFeeFor(itemTotal, hasOutside, hasBag, lateFood);
  const grandTotal = itemTotal + deliveryFee;
  // Nobody has switched this batch on and nobody can take it yet: ordering still works
  const noProvider = Boolean(chosen?.noProvider);
  // The batch has not been opened by a runner / operator yet: ordering still works, the student just accepts it
  const unconfirmed = Boolean((chosen as any)?.unconfirmed);
  const selectedBatch = chosen?.batch;
  const payBy = chosen ? chosen.start : null;
  // "8:50pm": same style as every other time in the app
  const payByTime = payBy ? timeLabelFull(payBy.getHours() * 60 + payBy.getMinutes()) : '';
  // Outside orders for a later day: say which day the payment time is on
  const payByText = payBy && cart !== 'inside' && selectedBatch && dayWord(selectedBatch.date) !== 'today' ? `${payByTime} ${dayWord(selectedBatch.date)}` : payByTime;
  const pauseNote = cart === 'inside' ? insideNext?.note : outside?.note;
  const pausedText = chosen
    ? ''
    : cart !== 'inside'
    ? `${cart === 'food' ? 'Food orders' : 'Store orders'} are paused right now. Check back soon, or send a request for what you need.`
    : `Ordering is paused right now.${pauseNote ? ' ' + pauseNote : ' Please check back soon.'}`;
  // Outside: which day this order is for ("today" / "tomorrow" / "on Friday"), and the fixed date
  const outsideDay = cart !== 'inside' && selectedBatch ? dayWord(selectedBatch.date) : '';
  const outsideDate = cart !== 'inside' && selectedBatch ? longDayLabel(selectedBatch.date) : '';
  // Gate time for an outside batch: 1:30pm lunch, 7:00pm store and dinner
  const gateTimeOf = (id?: string) => timeLabelFull(outsideArriveByFor(id, lateFood));
  // Today's outside orders closed (5:00pm store, 6:00pm food): "this batch" is already another day
  const outsideClosedToday = cart !== 'inside' && Boolean(currentBatch) && dayWord(currentBatch.date) !== 'today';
  const otherCarts = (['inside', 'store', 'food'] as CartKind[]).filter((k) => k !== cart && cartCounts[k] > 0);
  const atGate = cart !== 'inside' && !gatePickup;

  // Requested products still waiting for a price: the cart cannot be checked out yet
  const waitingCount = items.filter((i) => i.pendingQuote).length;
  // Food: dishes from a batch that has closed (e.g. a lunch dish after 12:30pm when dinner doesn't cook it)
  const offMenu = cart === 'food' ? items.filter((i) => offMenuIds.includes(i.id)) : [];

  // Late order: a batch earlier today has already gone, or the next batch is another day.
  // The student must accept that the order joins the next batch.
  const nowDate = new Date();
  const dayStart = new Date(nowDate);
  dayStart.setHours(0, 0, 0, 0);
  // Done for today: the batch is closed (switched OFF or past its last moment), so the order goes to another day
  const isLate = Boolean(selectedBatch && selectedBatch.dayLabel !== 'Today') && !nextBatch;
  // Any of these need the student to tick that the order comes in a later batch
  const needTick = isLate || unconfirmed || nextBatch;
  const pastBatchTime = Boolean((chosen as any)?.late);
  void pastBatchTime;
  // "6:00pm": a time of day from ms
  const clockOf = (ms: number) => {
    const d = new Date(ms);
    const h = d.getHours();
    return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${h >= 12 ? 'pm' : 'am'}`;
  };
  // The latest the inside order reaches the room: the end of its batch
  const byMaxText =
    cart === 'inside' && selectedBatch && Number.isFinite((selectedBatch as any).endMin)
      ? clockOf(new Date(selectedBatch.date + 'T00:00:00').getTime() + (selectedBatch as any).endMin * 60000) +
        (selectedBatch.dayLabel === 'Today' ? '' : ` ${selectedBatch.dayLabel.toLowerCase()}`)
      : '';
  void dayStart;
  const [lateAccepted, setLateAccepted] = useState(false);
  useEffect(() => setLateAccepted(false), [selectedBatch?.key]);
  // Credit: a fixed amount off the items (never delivery). Reward credits work on Outside Food and Outside Store items; Roomly credits on every cart
  const [credits, setCredits] = useState<Credit[]>([]);
  const [useCredit, setUseCredit] = useState(true);
  useEffect(() => {
    if (!isValidNigerianPhone(phone)) return;
    let live = true;
    getMyCredits(phone).then((l) => live && setCredits(l));
    return () => {
      live = false;
    };
  }, [phone]);
  const creditEligible = !isExpress && collectsAsRoomly(cart);
  const creditPool = creditEligible ? usableCredits(credits, Date.now(), cart) : [];
  const picked = creditEligible ? pickCredits(credits, itemTotal, Date.now(), cart) : [];
  const credit = picked[0] || null;
  const creditSum = picked.reduce((t, c) => t + Number(c.value || 0), 0);
  const creditApplied = picked.length && useCredit ? Math.min(creditSum, itemTotal) : 0;
  // Free first delivery: the standard delivery fee is free on a phone number's first order (never express)
  const [freeFirst, setFreeFirst] = useState<{ eligible: boolean; hasHistory: boolean } | null>(null);
  useEffect(() => {
    if (!FREE_FIRST_DELIVERY_ON || !isValidNigerianPhone(phone)) {
      setFreeFirst(null);
      return;
    }
    let live = true;
    getFreeDeliveryState(phone).then((s: any) => live && setFreeFirst(s));
    return () => {
      live = false;
    };
  }, [phone]);
  const deliveryDiscount = FREE_FIRST_DELIVERY_ON && freeFirst?.eligible && !isExpress && hasOutside && deliveryFee > 0 ? Math.min(FREE_DELIVERY_VALUE, deliveryFee) : 0;
  const payTotal = grandTotal - creditApplied - deliveryDiscount;

  const hasCustomRequest = Boolean(customRequest && customRequest.trim().length > 0);
  const isPhoneValid = isValidNigerianPhone(phone);
  // This number has ordered before but isn't signed in here: ask for their PIN instead of creating one
  const needsExistingPin = Boolean(customer?.wrongPin);
  // PIN matched a saved profile (any length), or a new student created 4 digits
  const pinMatched = Boolean(customer && !customer.wrongPin && isValidPin(pin));
  const pinOk = signedIn || pinMatched || (!customer && /^\d{4}$/.test(pin));
  // Has this number completed a checkout before? An account alone (Games sign-up) does not count
  const hasOrderedBefore = Boolean(customer && (customer.wrongPin || (customer.orderIds || []).length > 0 || customer.lastOrder));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (study.joinLevel && study.finalLevel && study.joinLevel > study.finalLevel) return window.alert('Your level cannot be higher than your final level.');
    setErrorMessage('');
    if (onBreak) {
      setErrorMessage(holiday?.text || 'Roomly is on break.');
      return;
    }
    if (notStarted) {
      setErrorMessage(`${sectionName} starts ${startsText}. Your cart is saved, come back then to order.`);
      return;
    }
    if (girlsClosed) {
      setErrorMessage(GIRLS_SOON_MSG);
      return;
    }

    if (!isPhoneValid) {
      setErrorMessage('Please enter a valid 11-digit Nigerian phone number (e.g. 08012345678)');
      return;
    }

    if (!signedIn && needsExistingPin) {
      setErrorMessage(
        isValidPin(pin)
          ? 'Wrong PIN for this number. Try again, or ask Roomly on WhatsApp to reset it.'
          : 'This number has ordered before. Enter your PIN to continue.'
      );
      return;
    }

    if (!pinOk) {
      setErrorMessage('Please create a 4-digit PIN');
      return;
    }

    if (!name.trim()) {
      setErrorMessage('Please enter your student name');
      return;
    }

    if (!isExpress && (!selectedBatch || !payBy)) {
      setErrorMessage(pausedText || 'No delivery batch is open right now. Please check back soon.');
      return;
    }

    if (customMode && !customLocation.trim()) {
      setErrorMessage('Please tell us where to deliver (for example: Faculty of Science gate)');
      return;
    }

    if ((cart === 'inside' || gatePickup) && !customMode && floors.length && !floor) {
      setErrorMessage(`Please pick your floor in ${building}`);
      return;
    }
    if ((cart === 'inside' || gatePickup) && !customMode && !/\d/.test(room)) {
      setErrorMessage('Please type your room, for example A12');
      return;
    }

    if (items.length === 0 && !hasCustomRequest) {
      setErrorMessage('Your cart is empty. Please add items or a custom request.');
      return;
    }

    if (waitingCount > 0) {
      setErrorMessage("You can't check out until your requested items are priced.");
      return;
    }

    if (offMenu.length > 0) {
      setErrorMessage(`Remove the dishes that aren't on the ${foodBatchName.toLowerCase() || 'current'} menu to check out.`);
      return;
    }

    if (!isExpress && needTick && !lateAccepted) {
      setErrorMessage('Please tick that you accept your order coming in the next batch.');
      return;
    }

    if (!outOfStock) {
      setErrorMessage('Please choose what we should do if an item is out of stock.');
      return;
    }

    if (!acknowledgedNoCancel) {
      setErrorMessage('Please confirm that you have rechecked your order details (No cancellation policy).');
      return;
    }


    setSubmitting(true);
    try {
      await onPlaceOrder({
        phone: normalizePhone(phone),
        name: name.trim(),
        callName: callName.trim(),
        // Outside orders stop at the school gate unless a runner is bringing them to the room
        area: atGate ? 'Custom' : customMode ? 'Custom' : area,
        building: atGate ? 'School gate' : customMode ? customLocation.trim() : building,
        room: atGate || customMode ? '-' : `${room.replace(/\s+/g, '').toUpperCase()}${floors.length && floor ? ` (${floor})` : ''}`,
        isCustomLocation: atGate || customMode,
        items,
        customRequest: customRequest.trim(),
        deliveryBatch: (selectedBatch?.id || 'afternoon') as DeliveryBatchId,
        // Outside: a fixed date ("Thursday 29 Oct: at the school gate before 6pm") so it never reads "Tomorrow" a day later
        deliveryTime: cart !== 'inside' && selectedBatch ? outsideDeliveryText(selectedBatch.date, selectedBatch.id, lateFood) : selectedBatch?.label || '',
        deliveryDate: selectedBatch?.date,
        paymentDeadline: isExpress ? undefined : payBy?.toISOString(),
        paymentMethod: 'pay_now',
        subtotal: itemTotal,
        deliveryFee,
        freeDelivery: deliveryDiscount > 0,
        totalAmount: payTotal,
        credit: creditApplied > 0 && credit ? { id: credit.id, value: credit.value } : undefined,
        credits: creditApplied > 0 ? picked.map((c) => ({ id: c.id, value: Number(c.value) })) : undefined,
        cart,
        operatorId: cart !== 'inside' ? chosenOp?.uid : undefined,
        operatorName: cart !== 'inside' ? chosenOp?.name : undefined,
        turnRunner: cart === 'inside' && !isExpress ? insideNext?.next?.by || '' : undefined,
        outOfStock,
        outOfStockItems: Object.fromEntries(
          Object.entries(oosItems).filter(([name, c]) => c && c !== outOfStock && items.some((i) => i.name === name))
        ) as Record<string, OutOfStockChoice>,
        lateBatch: !isExpress && needTick, // for the dashboard: student accepted the next batch
        express: isExpress,
        gatePickup: cart !== 'inside' && gatePickup,
        // Students pay the runner or operator handling the order (Roomly's account if they have not set one)
        // Express: the account shows once a runner accepts
        payTo: isExpress ? null : (cart === 'inside' ? insideNext?.next?.payTo : chosenOp?.payTo) || null,
      });
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to place order');
    }
    setSubmitting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-[480px] bg-white dark:bg-slate-900 rounded-t-3xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden border-t border-slate-200/80 dark:border-slate-800">
        {/* Drag Bar */}
        <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 mb-1 shrink-0" />

        {/* Top Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {overview ? 'Your carts' : CART_LABEL[cart]}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {items.length} {items.length === 1 ? 'item' : 'items'}
              {hasCustomRequest ? ' · 1 custom request' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer"
            aria-label="Close cart"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* With several carts: back to the overview of all carts */}
        {filledCarts.length > 1 && !overview && (
          <div className="px-5 py-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
            <button type="button" onClick={() => setOverview(true)} className="text-xs font-bold text-[#0e9f55] cursor-pointer">
              ← All carts ({filledCarts.length})
            </button>
          </div>
        )}

        {/* All carts at once: each with its items, prices and its own checkout */}
        {overview && (
          <div className="overflow-y-auto p-5 space-y-4 flex-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your items are in {filledCarts.length} carts. Each one is delivered and paid for separately. Check out one at a time.
            </p>
            {filledCarts.map((k) => {
              const list = allItems.filter((i) => cartOf(i) === k);
              const subtotal = list.reduce((t, i) => t + (i.totalPrice || 0), 0);
              const waiting = list.some((i) => i.pendingQuote);
              return (
                <div key={k} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{CART_LABEL[k]}</h3>
                    <span className="text-[11px] text-slate-500">{k === 'inside' ? 'To your room' : 'To the school gate'}</span>
                  </div>
                  {list.map((i) => (
                    <div key={i.id} className="flex justify-between gap-2 text-xs">
                      <span className="truncate text-slate-700 dark:text-slate-200">
                        {i.quantity}x {i.name}
                      </span>
                      <span className="shrink-0 font-mono font-semibold">
                        {i.pendingQuote ? <span className="text-amber-600">{waitingLabel(i)}</span> : `₦${i.totalPrice.toLocaleString()}`}
                      </span>
                    </div>
                  ))}
                  {k === 'inside' && customRequest && (
                    <p className="text-[11px] italic text-amber-700 dark:text-amber-300">Request: "{customRequest}"</p>
                  )}
                  <div className="flex justify-between text-xs font-bold pt-1.5 border-t border-slate-100 dark:border-slate-800">
                    <span>Items subtotal</span>
                    <span className="font-mono">₦{subtotal.toLocaleString()}</span>
                  </div>
                  <p className="text-[10px] text-slate-400">Delivery fee is added at checkout.</p>
                  <button
                    type="button"
                    disabled={waiting}
                    onClick={() => {
                      onSwitchCart(k);
                      setOverview(false);
                    }}
                    className="w-full py-2.5 rounded-xl bg-[#0e9f55] hover:bg-[#0b8044] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {waiting ? 'Waiting for a price before checkout' : 'Check out this cart'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Scrollable Checkout Content */}
        {!overview && (
        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-5 flex-1">

          {/* Cart Items Summary */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Order Items ({items.length})
              </h3>
              <span className="text-[11px] text-slate-400">Adjust or remove anytime</span>
            </div>

            {items.length === 0 && !hasCustomRequest ? (
              <div className="text-center py-6 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-slate-400 text-xs">
                Your cart is empty. Add food, drinks or essentials from the store.
              </div>
            ) : (
              <div className="space-y-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 shrink-0 flex items-center justify-center">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-full h-full object-contain"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <NoPhoto name={item.name} className="text-xl" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {item.name}
                        </h4>
                        {item.extras && item.extras.length > 0 && (() => {
                          const extrasCost = item.extras.reduce((s, e) => s + e.price * (e.quantity || 1), 0);
                          const dishCost = item.unitPrice - extrasCost;
                          return (
                            <div className="mt-0.5 space-y-0.5 text-[10px]">
                              {item.plates !== undefined && item.plates > 0 && (
                                <div className="flex justify-between gap-2 text-slate-500 dark:text-slate-400">
                                  <span>
                                    {item.plates} {item.plates === 1 ? 'plate' : 'plates'}
                                  </span>
                                  <span className="font-mono">₦{dishCost.toLocaleString()}</span>
                                </div>
                              )}
                              {item.extras.map((e) => (
                                <div key={e.id} className="flex justify-between gap-2 text-amber-700 dark:text-amber-400">
                                  <span className="break-words">
                                    + {e.quantity || 1}x {e.name}
                                  </span>
                                  <span className="font-mono shrink-0">₦{(e.price * (e.quantity || 1)).toLocaleString()}</span>
                                </div>
                              ))}
                              {item.quantity > 1 && (
                                <span className="block text-slate-400">× {item.quantity} of this dish</span>
                              )}
                            </div>
                          );
                        })()}
                        {(!item.extras || item.extras.length === 0) && item.plates !== undefined && item.plates > 0 && (
                          <span className="text-[10px] text-slate-400 block">
                            {item.plates} {item.plates === 1 ? 'plate' : 'plates'}
                          </span>
                        )}
                        {item.pendingQuote ? (
                          <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">{waitingLabel(item)}</p>
                        ) : (
                          <p className="text-xs font-mono font-semibold text-[#0e9f55]">
                            ₦{item.totalPrice.toLocaleString()}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.id, -1)}
                          className="w-6 h-6 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                          aria-label="Decrease"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-bold font-mono">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.id, 1)}
                          className="w-6 h-6 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                          aria-label="Increase"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}

                {/* Custom Request Line */}
                {hasCustomRequest && (
                  <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-800/60 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                        <span>Custom Campus Request</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 italic">
                        "{customRequest}"
                      </p>
                      <span className="inline-block mt-1 text-[10px] text-amber-700 dark:text-amber-300 font-medium">
                        Quote will be sent before purchase (Pre-paid)
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={onRemoveCustomRequest}
                      className="p-1.5 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer shrink-0"
                      aria-label="Remove custom request"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Requested items still waiting for a price: checkout is locked */}
          {waitingCount > 0 && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                <strong className="block">You can't check out until your requested items are priced.</strong>
                As soon as the price arrives, it's saved into this cart and the total updates. Then you can pay as normal.
              </span>
            </div>
          )}

          {/* Food: dishes from a batch that has closed and the batch now cooking doesn't make */}
          {offMenu.length > 0 && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-2">
              <span className="flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  <strong className="block">
                    {offMenu.map((i) => i.name).join(', ')} {offMenu.length === 1 ? "isn't" : "aren't"} on the {foodBatchName.toLowerCase() || 'current'} menu.
                  </strong>
                  {offMenu.length === 1 ? 'It was' : 'They were'} in a batch that has closed. Order {offMenu.length === 1 ? 'it' : 'them'} next time
                  that batch opens, or pick from the {foodBatchName.toLowerCase() || 'current'} menu.
                </span>
              </span>
              <button
                type="button"
                onClick={() => offMenu.forEach((i) => onRemoveItem(i.id))}
                className="w-full py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                Remove {offMenu.length === 1 ? 'it' : 'them'} and continue
              </button>
            </div>
          )}

          {/* Delivery Details */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#0e9f55]" />
              <span>{cart === 'inside' ? 'Delivered to your room' : 'Your details'}</span>
            </h3>
            {cart !== 'inside' && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                <strong className="text-slate-900 dark:text-white">Delivered to the school gate.</strong> Collect it there when it arrives. You can track it live from your
                order screen.
              </div>
            )}
            <div className="grid grid-cols-1 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => onPhoneChange(e.target.value.replace(/[^\d]/g, '').slice(0, 11))}
                  placeholder="08012345678"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]/30 focus:border-[#0e9f55]"
                />
              </div>

              {!signedIn && !pinMatched && isPhoneValid && onPinChange && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {needsExistingPin ? 'Enter your PIN' : 'Create a 4-digit PIN'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={pin}
                    onChange={(e) => onPinChange(e.target.value.replace(/[^\d]/g, '').slice(0, needsExistingPin ? 6 : 4))}
                    placeholder="••••"
                    maxLength={needsExistingPin ? 6 : 4}
                    className="w-full px-3 py-2 text-sm font-mono tracking-[0.4em] bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]/30 focus:border-[#0e9f55]"
                  />
                  <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {needsExistingPin
                      ? isValidPin(pin)
                        ? 'Wrong PIN for this number. Try again, or ask Roomly on WhatsApp to reset it.'
                        : 'This number has ordered before. Enter your PIN and we will fill in your details.'
                      : "One time only. This helps us remember you for next orders and keeps your account secure. Don't use your bank or ATM PIN."}
                  </p>
                </div>
              )}

              {/* Asked once per phone: level, final level and gender */}
              {isPhoneValid && askStudy && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">About you (asked once, so Roomly can serve you better)</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['joinLevel', 'Level', [100, 200, 300, 400, 500, 600]],
                        ['finalLevel', 'Final level', [400, 500, 600]],
                        ['gender', 'Gender', ['Male', 'Female']],
                      ] as const
                    ).map(([key, label, options]) => (
                      <select
                        key={key}
                        required
                        aria-label={label}
                        value={study[key] || ''}
                        onChange={(e) => setStudy(saveStudy({ [key]: key === 'gender' ? e.target.value : Number(e.target.value) }))}
                        className="w-full px-2 py-2 text-xs bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                      >
                        <option value="">{label}</option>
                        {options.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    ))}
                  </div>
                </div>
              )}

              {/* First order only, optional: helps Roomly know which promotion works.
                  A first-time customer is anyone who has not completed a checkout yet, even with an account (e.g. from Games) */}
              {isPhoneValid && !hasOrderedBefore && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    How did you hear about Roomly? <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {HEARD_OPTIONS.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        aria-pressed={heard === h.id}
                        onClick={() => {
                          const v = heard === h.id ? '' : h.id;
                          setHeard(v);
                          setHeardFrom(v);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                          heard === h.id
                            ? 'bg-[#0e9f55] border-[#0e9f55] text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                  {HEARD_ASK_NAME.includes(heard) && (
                    <input
                      type="text"
                      value={heardName}
                      maxLength={40}
                      onChange={(e) => {
                        setHeardNameState(e.target.value);
                        setHeardName(e.target.value);
                      }}
                      placeholder={heard === 'courserep' ? "Course rep's name (optional)" : heard === 'runner' ? "Runner's name (optional)" : "Friend's name (optional)"}
                      className="mt-2 w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]/30 focus:border-[#0e9f55]"
                    />
                  )}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Student Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!callNameEdited) setCallName(firstWordOf(e.target.value));
                  }}
                  placeholder="e.g. Chidi Okon"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]/30 focus:border-[#0e9f55]"
                />
              </div>

              {/* "What should we call you?" lives in Settings now: the first name is used automatically */}

              {(cart === 'inside' || gatePickup) && !customMode && (
              <>
              {/* Hostel: one tap on a button, grouped by boys' and girls' hostels (no phone popup) */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Hostel</label>
                {([
                  ["Boys' hostels", BOYS_HOSTELS],
                  ["Girls' hostels", GIRLS_HOSTELS],
                ] as [string, string[]][]).map(([label, list]) => {
                  const soon = !GIRLS_SIDE_OPEN && cart === 'inside' && list === GIRLS_HOSTELS;
                  return (
                  <div key={label} className="mb-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      {label}
                      {soon && <span className="ml-1.5 normal-case tracking-normal font-semibold text-amber-600 dark:text-amber-400">Coming soon</span>}
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {list.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => {
                            if (soon) {
                              setGirlsNote(true);
                              return;
                            }
                            setGirlsNote(false);
                            if (b !== building) setFloor('');
                            setBuilding(b);
                          }}
                          aria-pressed={building === b}
                          aria-disabled={soon}
                          className={`py-2 px-1 rounded-xl text-xs font-bold border truncate ${
                            soon
                              ? 'bg-slate-100 dark:bg-slate-800/40 border-dashed border-slate-300 dark:border-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                              : building === b
                              ? 'bg-[#0e9f55] border-[#0e9f55] text-white cursor-pointer'
                              : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer'
                          }`}
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                  </div>
                  );
                })}
                {(girlsNote || girlsClosed) && (
                  <p className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200">
                    {GIRLS_SOON_MSG}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Room number{floors.length ? ` in ${building}` : ''}
                </label>
                <input
                  type="text"
                  value={room}
                  onChange={(e) => setRoom(e.target.value.toUpperCase().slice(0, 8))}
                  placeholder={floors.length ? 'e.g. 12' : 'e.g. A12'}
                  autoCapitalize="characters"
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]/30 focus:border-[#0e9f55]"
                />
              </div>
              {floors.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">Floor in {building}</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {floors.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFloor(f)}
                        aria-pressed={floor === f}
                        className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                          floor === f
                            ? 'bg-[#0e9f55] border-[#0e9f55] text-white'
                            : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <p className="text-[11px] text-slate-500 dark:text-slate-400 -mt-1">
                Enter the room where you will be when the delivery arrives.
              </p>
              </>
              )}

              {cart === 'inside' && customMode && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Where should we deliver?
                  </label>
                  <input
                    type="text"
                    value={customLocation}
                    onChange={(e) => setCustomLocation(e.target.value)}
                    placeholder="e.g. Library entrance, Science Faculty gate"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0e9f55]/30 focus:border-[#0e9f55]"
                  />
                </div>
              )}

              {cart === 'inside' && (
              <button
                type="button"
                onClick={() => setCustomMode(!customMode)}
                className="text-left text-[11px] font-bold text-[#0e9f55] hover:underline cursor-pointer"
              >
                {customMode ? 'Deliver to my room instead' : 'Not in your room? Deliver somewhere else'}
              </button>
              )}
            </div>
          </div>

          {/* DELIVERY SPEED: express only while a runner has it switched on */}
          {cart === 'inside' && expressOn && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#0e9f55]" />
                <span>Delivery speed</span>
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSpeed('normal')}
                  className={`p-3 rounded-2xl border text-left text-xs cursor-pointer ${
                    !isExpress ? 'border-[#0e9f55] bg-emerald-50/60 dark:bg-emerald-950/40' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <span className="block font-bold text-slate-900 dark:text-white">Normal batch</span>
                  <span className="block text-[11px] text-slate-500">₦{deliveryFeeFor(itemTotal, false, hasBag).toLocaleString()} · next batch</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSpeed('express')}
                  className={`p-3 rounded-2xl border text-left text-xs cursor-pointer ${
                    isExpress ? 'border-[#0e9f55] bg-emerald-50/60 dark:bg-emerald-950/40' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <span className="block font-bold text-slate-900 dark:text-white">Express</span>
                  <span className="block text-[11px] text-slate-500">₦{EXPRESS_FEE.toLocaleString()} · within {EXPRESS_MINUTES} minutes</span>
                </button>
              </div>
              {isExpress && (
                <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-[11px] text-emerald-900 dark:text-emerald-100 space-y-1">
                  <p className="font-bold">
                    The {EXPRESS_MINUTES} minutes starts from your payment time. If it arrives late, you get ₦{EXPRESS_REFUND.toLocaleString()} back.
                  </p>
                  <p>
                    ₦{EXPRESS_FEE.toLocaleString()} replaces the normal delivery fee. A runner accepts first, then you pay them. When your order
                    arrives, tap <strong>"I've received it"</strong> to stop the clock.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Nobody has switched a batch on yet: the order is scheduled with whoever can take it */}
          {cart !== 'inside' && (outside as any)?.unconfirmed && chosenOp && (
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 text-xs">
              Your order goes to <strong>{chosenOp.name}</strong>.
            </div>
          )}

          {/* STORE / FOOD VENDOR: every one, with whether they're on this batch or the next */}
          {cart !== 'inside' && operators.length > 0 && !(outside as any)?.unconfirmed && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {cart === 'food' ? 'Choose a food vendor' : 'Choose a store'}
              </h3>
              {cart === 'store' && storeGraceOpen() && !outsideClosedToday ? (
                <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/40 text-xs text-emerald-900 dark:text-emerald-200">
                  <strong>Late orders still open.</strong> Today's run hasn't left yet. Pay before {timeLabelFull(OUTSIDE_STORE_GRACE_END_MIN)} to join it, at the school gate before{' '}
                  {selectedBatch ? gateTimeOf(selectedBatch.id) : timeLabelFull(OUTSIDE_STORE_GRACE_END_MIN + 60)}. If the run leaves first, your order comes tomorrow.
                </div>
              ) : outsideClosedToday ? (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 text-xs text-amber-900 dark:text-amber-200">
                  {cart === 'store' ? (
                    <>
                      <strong>Today's store orders have closed.</strong> Orders placed now come {outsideDay || 'on the next day'}, at the school gate before{' '}
                      {selectedBatch ? gateTimeOf(selectedBatch.id) : '7:00pm'}.
                    </>
                  ) : (
                    <>Today's orders have closed. Anything you order now will be delivered {outsideDay || 'on the next day'}.</>
                  )}
                </div>
              ) : !anyNow && currentBatch ? (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 text-xs text-amber-900 dark:text-amber-200">
                  {cart === 'food' ? 'Every food vendor' : 'Every store'} is fully booked today. Orders placed now will be delivered {outsideDay || 'on the next day'}.
                </div>
              ) : (
                <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  {cart === 'food' && selectedBatch
                    ? `${selectedBatch.name}: order before ${timeLabelFull(selectedBatch.startMin)}, at the school gate before ${gateTimeOf(selectedBatch.id)}.`
                    : outsideBannerFor(cart)}
                </p>
              )}
              {operators.map((op) => {
                const on = (chosenOp?.uid || '') === op.uid;
                const off = op.status === 'off';
                const suggested = !off && op.uid === selectable[0]?.uid && selectable.filter((o) => o.status === op.status).length > 1;
                return (
                  <button
                    key={op.uid}
                    type="button"
                    disabled={off}
                    onClick={() => setOperatorId(op.uid)}
                    className={`w-full p-3 rounded-2xl border text-left text-xs ${
                      off
                        ? 'border-slate-200 dark:border-slate-800 opacity-50 cursor-not-allowed'
                        : on
                        ? 'border-[#0e9f55] bg-emerald-50/60 dark:bg-emerald-950/40 cursor-pointer'
                        : 'border-slate-200 dark:border-slate-800 cursor-pointer'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${op.status === 'now' ? 'bg-[#0e9f55]' : op.status === 'next' ? 'bg-amber-500' : 'bg-slate-400'}`}
                      />
                      <span className="font-bold text-slate-900 dark:text-white">{op.name}</span>
                      {suggested && <span className="text-[10px] font-bold text-[#0e9f55]">Fewer orders now</span>}
                    </span>
                    <span className="block text-[11px] text-slate-500 mt-0.5">
                      {op.status === 'now'
                        ? `Delivering ${dayWord(op.batch.date)}, to the school gate before ${gateTimeOf(op.batch.id)}`
                        : op.status === 'next'
                        ? `${op.name} ${op.reason === 'dayoff' ? 'is closed' : 'is fully booked'} ${currentBatch ? dayWord(currentBatch.date) : 'today'}. Orders placed now will be delivered ${dayWord(op.batch.date)}.`
                        : 'Not available yet'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* DELIVERY BATCHES (normal delivery) */}
          {!isExpress && (
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#0e9f55]" />
                <span>Your delivery batch</span>
              </h3>
            </div>

            {unconfirmed && !isLate && selectedBatch && (
              <label className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lateAccepted}
                  onChange={(e) => setLateAccepted(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#0e9f55]"
                />
                <span>
                  {noProvider && cart === 'inside' ? (
                    <>
                      <strong>
                        {hostelSide === 'girls'
                          ? "No runner for the girls' hostels has confirmed they'll be active for the next batch yet."
                          : "No runner has confirmed they'll be active for the next batch yet."}
                      </strong>{' '}
                      You can still order. Your order is scheduled for{' '}
                      {selectedBatch.dayLabel === 'Today' ? 'today' : selectedBatch.dayLabel.toLowerCase()}, {selectedBatch.window}. The
                      account to pay shows on your order screen as soon as a runner confirms. Don't send money to anyone before then. If no
                      runner confirms, your order moves to the batch after. Tick to accept.
                    </>
                  ) : noProvider ? (
                    <>
                      <strong>No operator has switched on this batch yet.</strong>{' '}
                      You can still order. Your order is scheduled for{' '}
                      {selectedBatch.dayLabel === 'Today' ? 'today' : selectedBatch.dayLabel.toLowerCase()}, {selectedBatch.window}. The
                      account to pay will show on your order screen as soon as a {cart === 'inside' ? 'runner' : 'operator'} takes it. If
                      nobody does, your order moves to the batch after. Tick to accept.
                    </>
                  ) : (
                    <>
                      <strong>This batch is not open yet.</strong> You can still order now. Your order will come in the next batch:{' '}
                      {selectedBatch.dayLabel === 'Today' ? 'today' : selectedBatch.dayLabel.toLowerCase()}, {selectedBatch.window}, once
                      the {cart === 'inside' ? 'runner' : 'operator'} starts it (or the batch after). Tick to accept.
                    </>
                  )}
                </span>
              </label>
            )}
            {nextBatch && selectedBatch && (
              <label className="flex items-start gap-2 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 text-xs text-blue-900 dark:text-blue-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lateAccepted}
                  onChange={(e) => setLateAccepted(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#0e9f55]"
                />
                <span>
                  <strong>This order is for {outsideDay.replace(/^on /, '')}, {outsideDate}.</strong> {chosenOp?.name} {chosenOp?.reason === 'dayoff' ? 'is closed' : 'is fully booked'}{' '}
                  {currentBatch ? dayWord(currentBatch.date) : 'today'}, so it reaches the school gate {outsideDay}. Tick to accept.
                </span>
              </label>
            )}
            {isLate && selectedBatch && (
              <label className="flex items-start gap-2 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 text-xs text-blue-900 dark:text-blue-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lateAccepted}
                  onChange={(e) => setLateAccepted(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#0e9f55]"
                />
                {cart === 'inside' ? (
                  <span>
                    <strong>The runners have stopped taking orders for today.</strong> Your order will go in the next batch:{' '}
                    {selectedBatch.dayLabel.toLowerCase()}, {selectedBatch.window}. Tick to accept.
                  </span>
                ) : (
                  <span>
                    <strong>This order is for {outsideDay.replace(/^on /, '')}, {outsideDate}.</strong>{' '}
                    {outsideClosedToday ? "Today's orders have closed." : `${chosenOp?.name || 'The operator'} is fully booked today.`} It
                    reaches the school gate {outsideDay}. Tick to accept.
                  </span>
                )}
              </label>
            )}
            {selectedBatch && chosen ? (
              <div className="p-3 rounded-2xl border border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800/60">
                <div className="flex items-center justify-between gap-2">
                  {cart === 'inside' ? (
                    <div>
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {selectedBatch.dayLabel === 'Today' ? "Tonight's batch" : `${selectedBatch.dayLabel}'s batch`}
                      </span>
                      <span className="block text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                        {unconfirmed
                          ? `No runner has confirmed this batch yet. Once one does, it's in your room before ${byMaxText}.`
                          : `Pay before ${payByText} · In your room before ${byMaxText}`}
                      </span>
                    </div>
                  ) : (
                    <div>
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {selectedBatch.name}
                        {outsideDay && outsideDay !== 'today' ? `, ${outsideDate}` : ''}
                      </span>
                      <span className="block text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                        Pay before {payByText} · At the gate before {gateTimeOf(selectedBatch.id)}
                        {outsideDay && outsideDay !== 'today' ? ` ${outsideDay}` : ''}
                      </span>
                    </div>
                  )}
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 text-right">
                    {lateFood && <span className="block text-[10px] font-bold text-amber-600 dark:text-amber-400">Late order</span>}
                    {deliveryDiscount > 0 ? (
                      <>
                        <span className="block text-[10px] font-medium line-through text-slate-400">₦{deliveryFee.toLocaleString()}</span>
                        <span className="text-[#0e9f55]">{deliveryFee - deliveryDiscount > 0 ? `₦${(deliveryFee - deliveryDiscount).toLocaleString()}` : 'Free'}</span>
                      </>
                    ) : (
                      <>
                        {cart !== 'inside' && !lateFood && outsideLaunchOn() && (
                          <span className="block text-[10px] font-medium line-through text-slate-400">₦{OUTSIDE_DELIVERY_FEE.toLocaleString()}</span>
                        )}
                        ₦{deliveryFee.toLocaleString()}
                      </>
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 text-xs text-amber-900 dark:text-amber-200">
                {pausedText || 'No delivery batch is open right now. Please check back soon.'}
              </div>
            )}
          </div>
          )}

          {/* WHO HANDLES THIS ORDER */}
          {chosen && cart === 'inside' && chosen.by && (
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 text-xs">
              Your order goes to <strong>{chosen.by}</strong>, the runner on this batch.
            </div>
          )}
          {/* OUT OF STOCK */}
          <div
            className={`space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 ${
              !outOfStock ? 'p-3 rounded-2xl border-2 border-amber-400 dark:border-amber-600 bg-amber-50/70 dark:bg-amber-950/30' : ''
            }`}
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              If an item is out of stock <span className="text-rose-600">*</span>
            </h3>
            {!outOfStock && (
              <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Choose one to continue. You can't check out without it.</p>
            )}
            {/* "Tomorrow's batch" only makes sense for outside store items, not cooked food */}
            {((cart === 'store' ? ['refund', 'tomorrow', 'swap'] : ['refund', 'swap']) as OutOfStockChoice[]).map((k) => (
              <label key={k} className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="radio"
                  name="oos"
                  checked={outOfStock === k}
                  onChange={() => setOutOfStock(k)}
                  className="w-4 h-4 accent-[#0e9f55]"
                />
                <span>{OUT_OF_STOCK_LABEL[k]}</span>
              </label>
            ))}
            {/* Optional: a different choice for a single item (the main choice above still applies to the rest) */}
            {outOfStock && items.filter((i) => !i.pendingQuote).length > 1 && (
              <div className="pt-1">
                <button type="button" onClick={() => setOosOpen((v) => !v)} className="text-[11px] font-bold text-[#0e9f55] cursor-pointer">
                  {oosOpen ? 'Hide item choices' : 'Different choice for a specific item? (optional)'}
                </button>
                {oosOpen && (
                  <div className="mt-2 space-y-1.5">
                    {items
                      .filter((i) => !i.pendingQuote)
                      .map((i) => (
                        <div key={i.id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate text-slate-700 dark:text-slate-200">{i.name}</span>
                          <select
                            value={oosItems[i.name] || ''}
                            onChange={(e) => setOosItems((p) => ({ ...p, [i.name]: e.target.value as OutOfStockChoice }))}
                            className="shrink-0 max-w-[55%] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                          >
                            <option value="">Same as above</option>
                            {((cart === 'store' ? ['refund', 'tomorrow', 'swap'] : ['refund', 'swap']) as OutOfStockChoice[])
                              .filter((k) => k !== outOfStock)
                              .map((k) => (
                                <option key={k} value={k}>
                                  {k === 'refund' ? 'Refund it' : k === 'tomorrow' ? 'Get it tomorrow' : 'Same-category swap'}
                                </option>
                              ))}
                          </select>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PAYMENT: everyone pays first */}
          <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#0e9f55]" />
              <span>Payment</span>
            </h3>
            {isExpress ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                An express runner accepts your order first. Then you'll see their account: transfer and tap <strong>"I have made payment"</strong>.
              </p>
            ) : paystackFor(phone) ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Pay first. After you place the order, tap <strong>Pay</strong> and pay with bank transfer, card or USSD
                {payByText ? ` before ${payByText}` : ''}. Your payment is confirmed automatically.
              </p>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                After you place the order, you'll see {collectsAsRoomly(cart) ? "Roomly's" : cart === 'inside' ? "the runner's" : "the vendor's"} account. Transfer and tap{' '}
                <strong>"I have made payment"</strong>.
              </p>
            )}
          </div>

          {/* Price Breakdown */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Items Subtotal</span>
              <span className="font-mono tabular-nums">₦{itemTotal.toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>
                {isExpress ? 'Express delivery' : lateFood ? 'Late delivery' : 'Delivery'}
              </span>
              <span className="font-mono tabular-nums">
                {cart !== 'inside' && !isExpress && !lateFood && outsideLaunchOn() && (
                  <span className="mr-1.5 line-through text-slate-400">₦{OUTSIDE_DELIVERY_FEE.toLocaleString()}</span>
                )}
                ₦{deliveryFee.toLocaleString()}
              </span>
            </div>
            {cart !== 'inside' && !isExpress && !lateFood && outsideLaunchOn() && (
              <p className="-mt-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">Discounted price</p>
            )}
            {lateFood && (
              <p className="-mt-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                Late order: ₦{lateFoodFee().toLocaleString()} delivery, at the gate before {gateTimeOf(chosen?.batch?.id)}. Order before the normal cut-off next time to pay ₦{deliveryFeeFor(itemTotal, true, false, false).toLocaleString()}.
              </p>
            )}
            {deliveryDiscount > 0 && (
              <div className="flex justify-between font-semibold text-[#0b8044] dark:text-emerald-400">
                <span>First order free delivery</span>
                <span className="font-mono tabular-nums">-₦{deliveryDiscount.toLocaleString()}</span>
              </div>
            )}
            {deliveryDiscount > 0 && lateFood && deliveryFee > deliveryDiscount && (
              <p className="-mt-1 text-[11px] font-bold text-[#0b8044] dark:text-emerald-400">
                Your first-order discount covers ₦{deliveryDiscount.toLocaleString()} of the ₦{deliveryFee.toLocaleString()} late delivery fee. You pay ₦{(deliveryFee - deliveryDiscount).toLocaleString()} for delivery.
              </p>
            )}
            {deliveryDiscount === 0 && !isExpress && hasOutside && FREE_FIRST_DELIVERY_ON && freeFirst && !freeFirst.eligible && freeFirst.hasHistory && (
              <div className="flex justify-between text-slate-400 dark:text-slate-600 line-through">
                <span>First order free delivery</span>
                <span className="font-mono tabular-nums">-₦{FREE_DELIVERY_VALUE.toLocaleString()}</span>
              </div>
            )}
            {!isExpress && hasOutside && FREE_FIRST_DELIVERY_ON && !isValidNigerianPhone(phone) && (
              <p className="-mt-1 text-[11px] font-bold text-[#0b8044] dark:text-emerald-400">New to Roomly? Your first outside food or store order has ₦500 off delivery. It is applied when you enter your number. Canteen orders always pay delivery.</p>
            )}
            {/* Delivery is per order, not per item: show what it comes to when roommates share one cart */}
            {!isExpress && deliveryFee > 0 && (
              <div className="-mt-1 text-[11px] leading-snug text-[#0b8044] dark:text-emerald-400">
                <p className="font-semibold">Order with friends and roommates:</p>
                <ul className="list-disc pl-4">
                  <li>2 of you: ₦{Math.ceil(deliveryFee / 2).toLocaleString()} each</li>
                  <li>4 of you: ₦{Math.ceil(deliveryFee / 4).toLocaleString()} each</li>
                </ul>
              </div>
            )}
            {picked.length > 0 && credit && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900 p-2.5">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input type="checkbox" checked={useCredit} onChange={(e) => setUseCredit(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#0e9f55]" />
                  <span className="text-[11px] leading-snug text-emerald-900 dark:text-emerald-200">
                    <span className="block font-bold">
                      Use my {picked.length > 1 ? 'credits' : `${creditShortName(credit)} credit`}: ₦{creditSum.toLocaleString()} off your items
                    </span>
                    <span className="block">
                      {picked.length > 1
                        ? `${picked.map((c) => `₦${Number(c.value).toLocaleString()} ${creditSource(c)}`).join(', ')}. `
                        : `${isRoomlyCredit(credit) && credit.reason ? `${credit.reason}. ` : ''}${expiryText(credit)}. `}
                      {picked.length === 1 && itemTotal < creditSum ? `Add ₦${(creditSum - itemTotal).toLocaleString()} more items to use all of it, the rest is lost. ` : ''}
                      {creditPool.length > picked.length ? 'Your other credit stays for your next order.' : ''}
                    </span>
                  </span>
                </label>
              </div>
            )}
            {creditApplied > 0 && (
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>{picked.length > 1 ? 'Credits' : credit ? `${creditShortName(credit)} credit` : 'Credit'}</span>
                <span className="font-mono tabular-nums text-[#0e9f55]">-₦{creditApplied.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-extrabold text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-slate-800">
              <span>Total to Pay</span>
              <span className="font-mono text-[#0e9f55] text-base tabular-nums">
                ₦{payTotal.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Drink add-on: the cart has food or snacks but no drink yet */}
          {(cart === 'inside' || cart === 'food') && suggestDrinks.length > 0 && (
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900 space-y-2">
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">Add a drink?</p>
              <div className="grid grid-cols-3 gap-2">
                {suggestDrinks.map((d) => (
                  <div key={d.id} className="flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-1.5">
                    {d.imageUrl ? (
                      <img src={d.imageUrl} alt="" className="w-full h-14 object-cover rounded-lg" />
                    ) : (
                      <div className="w-full h-14 rounded-lg bg-emerald-100/70 dark:bg-emerald-950 flex items-center justify-center text-lg font-black text-emerald-700 dark:text-emerald-300">
                        {d.name.charAt(0)}
                      </div>
                    )}
                    <p className="mt-1 text-[11px] font-bold leading-tight text-slate-900 dark:text-white line-clamp-2 min-h-[26px]">{d.name}</p>
                    <span className="mt-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-300">₦{d.price.toLocaleString()}</span>
                    <button
                      type="button"
                      onClick={() => onAddDrink && onAddDrink(d)}
                      aria-label={`Add ${d.name}`}
                      className="mt-1 w-full py-1 rounded-lg bg-[#0e9f55] text-white text-[11px] font-bold whitespace-nowrap cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                ))}
              </div>
              {onSeeAllDrinks && (
                <button
                  type="button"
                  onClick={onSeeAllDrinks}
                  className="w-full text-center text-xs font-bold text-[#0b8044] dark:text-emerald-400 pt-0.5 cursor-pointer"
                >
                  See all drinks ›
                </button>
              )}
            </div>
          )}

          {/* Why the inside delivery fee is what it is */}
          {cart === 'inside' && itemTotal > 0 && DELIVERY_FEES.small !== DELIVERY_FEES.large && deliveryFee === DELIVERY_FEES.large && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {hasBag
                ? `A bag of water is heavy, so delivery is ₦${DELIVERY_FEES.large.toLocaleString()}.`
                : `Orders from ₦${DELIVERY_FEES.threshold.toLocaleString()} pay ₦${DELIVERY_FEES.large.toLocaleString()} delivery.`}
            </p>
          )}

          {/* MANDATORY WARNING BEFORE FINAL CHECKOUT */}
          <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60">
            <label className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200 font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acknowledgedNoCancel}
                onChange={(e) => setAcknowledgedNoCancel(e.target.checked)}
                className="w-4 h-4 rounded text-[#0e9f55] accent-[#0e9f55] cursor-pointer"
              />
              <span>
                I've checked my {cart === 'inside' ? 'room and ' : ''}items. Orders can't be cancelled once placed.
              </span>
            </label>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Submit Button (before this section starts: a notice instead, the cart stays saved) */}
          {onBreak ? (
            <HolidayCard text={holiday?.text || ''} compact />
          ) : notStarted ? (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <strong className="block text-sm">{sectionName} starts {startsText}.</strong>
              <span className="block">Your cart is saved on this phone, so come back then to order. Prices are still being updated and may change before then.</span>
            </div>
          ) : (
          <div className="pt-1">
            <button
              type="submit"
              disabled={submitting || girlsClosed || !outOfStock || !acknowledgedNoCancel || (!isExpress && !selectedBatch) || waitingCount > 0 || offMenu.length > 0 || (!isExpress && needTick && !lateAccepted)}
              className="w-full h-12 bg-[#0e9f55] hover:bg-[#0b8044] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold flex items-center justify-between px-5 shadow-lg shadow-[#0e9f55]/20 active:scale-[0.98] transition-all cursor-pointer"
            >
              <span>{submitting ? 'Placing Order...' : 'Confirm & Place Order'}</span>
              <span className="font-mono text-base">₦{payTotal.toLocaleString()}</span>
            </button>
            <p className="text-[10px] text-center text-slate-400 mt-2">
              {girlsClosed
                ? "Girls' hostel room delivery is coming soon. Pick a boys' hostel to order."
                : !outOfStock
                ? 'Choose what we should do if an item is out of stock, above.'
                : waitingCount > 0
                ? `You can't check out until your requested items are priced (${waitingCount} waiting). We'll update your cart total as soon as the price arrives.`
                : offMenu.length > 0
                ? `Remove the dishes that aren't on the ${foodBatchName.toLowerCase() || 'current'} menu, above.`
                : isExpress
                ? 'Goes to the express runners. One accepts, then you pay them.'
                : cart === 'inside'
                ? 'Goes to the runner on this batch'
                : `Goes to ${chosenOp?.name || 'the operator'}, delivered to the school gate before ${gateTimeOf(selectedBatch?.id)}`}
            </p>
          </div>
          )}
        </form>
        )}
      </div>
    </div>
  );
};

/** A requested item still waiting for its price: "Waiting for price · reply by 4:30pm" */
function waitingLabel(i: any): string {
  const side = i.source === 'outside' ? 'store' : i.source === 'food' ? 'food' : 'inside';
  const { replyBy, late } = requestReplyInfo(side, i.requestAt || Date.now());
  if (late || Date.now() >= replyBy.getTime()) return 'Waiting for price · reply soon';
  return `Waiting for price · reply by ${arrivalText(replyBy.getTime())}`;
}
