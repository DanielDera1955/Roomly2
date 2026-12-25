import { NotifyBanner } from './NotifyBanner';
import { phoneKey } from '../api.js';
import React, { useState, useEffect } from 'react';
import { NoPhoto } from './NoPhoto';
import { OrderChat } from './OrderChat';
import { Phone as PhoneIcon } from 'lucide-react';
import {
  X,
  CheckCircle2,
  Package,
  Truck,
  Home,
  Copy,
  Check,
  Search,
  Building,
  RefreshCw,
  Clock,
  Phone,
  MapPin,
  CreditCard,
  Banknote,
  Send,
  AlertTriangle,
  Zap,
  Loader2,
} from 'lucide-react';
import { OrderRecord, locationText, shortLocation, roomText, partLabel, expressTiming, orderStageOf, gateEndMsOf } from '../types';
import {
  STORE_CONFIG,
  OUT_OF_STOCK_LABEL,
  HOSTELS,
  EXPRESS_MINUTES,
  EXPRESS_REFUND,
  EXPRESS_ACCEPT_MINUTES,
  EXPRESS_CONFIRM_MINUTES,
  GATE_ARRIVAL_MINUTES,
  INSIDE_ARRIVAL_MINUTES,
  insideArrivalLeftMs,
  arrivalDeadlineMs,
  arrivalText,
  countdownText,
  orderCloseMinFor,
} from '../config';
import { payWithPaystack, preloadPaystack, paystackFor, isRoomlyOrder, collectsAsRoomly, ROOMLY_SUPPORT_PHONE, waNumber } from '../api.js';
import { markPaymentSent, paymentState, getPayProvider, cancelExpress, markExpressReceived, markExpressNotHere, markNotReceived, canFlagNotReceived, contactPhoneFor } from '../api.js';
import { InstallBanner } from './InstallPrompt';

const mmss = (ms: number) => {
  const t = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

interface OrderTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: OrderRecord | null;
  onSearchOrderId: (orderId: string) => Promise<OrderRecord | null>;
  onAdvanceStatus: (orderId: string) => Promise<OrderRecord | null>;
  userOrders?: OrderRecord[];
  onSelectOrder?: (order: OrderRecord) => void;
  onPaymentSent?: (updatedOrder: OrderRecord) => void;
  /** Opens the Active Orders & History list */
  onOpenAll?: () => void;
}

// Inside orders: three steps the student follows (the runner taps Delivered at the end)
const STATUS_STEPS = [
  { key: 'received', label: 'Received', icon: Clock, desc: 'You told us you paid' },
  { key: 'packaging', label: 'Confirmed & Packaging', icon: Package, desc: 'Your runner confirmed your payment and is packing it' },
  { key: 'onway', label: 'On the way to the hostel', icon: Truck, desc: 'Your runner is bringing it to you' },
] as const;

export const OrderTrackerModal: React.FC<OrderTrackerModalProps> = ({
  isOpen,
  onClose,
  order,
  onSearchOrderId,
  onAdvanceStatus,
  userOrders = [],
  onSelectOrder,
  onPaymentSent,
  onOpenAll,
}) => {
  if (!isOpen) return null;

  const [searchQuery, setSearchQuery] = useState('');
  const [currentOrder, setCurrentOrder] = useState<OrderRecord | null>(order);
  // The customer's phone key, so alerts that are just for them (credit ready, referral credit) can find this phone
  const [alertPk, setAlertPk] = useState('');
  useEffect(() => {
    let live = true;
    if (currentOrder && currentOrder.phone) {
      Promise.resolve(phoneKey(currentOrder.phone))
        .then((k: string) => live && setAlertPk(k))
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [currentOrder?.phone]);
  const [isSearching, setIsSearching] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [markingPayment, setMarkingPayment] = useState(false);
  const [errorSearch, setErrorSearch] = useState('');

  // 15-minute countdown calculation
  const [timeRemaining, setTimeRemaining] = useState<string>('');

  React.useEffect(() => {
    setCurrentOrder(order);
  }, [order]);

  // Live 15-min countdown timer effect
  useEffect(() => {
    if (!currentOrder || currentOrder.paymentStatus === 'payment_confirmed' || currentOrder.paymentMethod === 'pay_on_delivery') {
      return;
    }

    const updateTimer = () => {
      const deadline = currentOrder.paymentDeadline
        ? new Date(currentOrder.paymentDeadline).getTime()
        : new Date(currentOrder.createdAt).getTime() + 15 * 60 * 1000;

      const diff = deadline - Date.now();
      if (diff <= 0) {
        setTimeRemaining('00:00 (Time expired)');
      } else {
        const hrs = Math.floor(diff / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        const mmss = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        setTimeRemaining(hrs > 0 ? `${hrs}h ${mmss}` : mmss);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [currentOrder]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setErrorSearch('');
    try {
      const found = await onSearchOrderId(searchQuery.trim());
      if (found) {
        setCurrentOrder(found);
      } else {
        setErrorSearch(`No order found matching "${searchQuery.trim()}"`);
      }
    } catch {
      setErrorSearch('Failed to find order');
    } finally {
      setIsSearching(false);
    }
  };

  const copyToClipboard = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleStudentClickPaymentMade = async () => {
    if (!currentOrder) return;
    // Two taps, not one: a curious tap would send a fake order to the runner or vendor
    const who = isRoomlyOrder(currentOrder)
      ? 'Roomly'
      : currentOrder.operatorName || currentOrder.turnRunner || ((currentOrder as any).payTo)?.accountName || 'your runner';
    if (
      !window.confirm(
        `Only tap this after your transfer of ₦${(currentOrder.totalAmount || 0).toLocaleString()} is complete.\n\n${who} will check their account before packing your order. Have you sent the money?`
      )
    )
      return;
    setMarkingPayment(true);
    try {
      const updated = await markPaymentSent(currentOrder.id);
      if (updated) {
        setCurrentOrder(updated);
        if (onPaymentSent) onPaymentSent(updated);
      } else {
        window.alert('Could not record your payment. If this order has expired, please place a new order.');
      }
    } finally {
      setMarkingPayment(false);
    }
  };

  // Paystack: one Pay button, confirmed automatically (no "I have made payment" tap)
  const [payUi, setPayUi] = useState<'' | 'opening' | 'checking'>('');
  const handlePaystack = async () => {
    if (!currentOrder) return;
    setPayUi('opening');
    let next: '' | 'checking' = '';
    try {
      const r: any = await payWithPaystack(currentOrder);
      if (r.status === 'paid' && r.order) {
        setCurrentOrder(r.order);
        if (onPaymentSent) onPaymentSent(r.order);
      } else if (r.status === 'checking') {
        next = 'checking';
      }
    } catch (e: any) {
      window.alert(e?.message || 'Could not start the payment. Please try again.');
    } finally {
      setPayUi(next);
    }
  };

  const handleAdvance = async () => {
    if (!currentOrder) return;
    setAdvancing(true);
    try {
      const updated = await onAdvanceStatus(currentOrder.id);
      if (updated) {
        setCurrentOrder(updated);
      }
    } finally {
      setAdvancing(false);
    }
  };

  const getCurrentStepIndex = () => {
    if (!currentOrder) return 0;
    const st = orderStageOf(currentOrder);
    return st === 'onway' || st === 'delivered' ? 2 : st === 'packaging' ? 1 : 0;
  };

  const stepIndex = getCurrentStepIndex();
  // Students pay the runner or operator on this order; older orders use Roomly's account
  // Students only ever see the runner's or operator's own account (never Roomly's)
  // An order placed while nobody was available shows the account of whoever has taken the batch since
  const [provTick, setProvTick] = useState(0);
  useEffect(() => {
    const h = () => setProvTick((n) => n + 1);
    window.addEventListener('roomly-batches', h);
    window.addEventListener('roomly-payments', h);
    const id = window.setInterval(h, 30000);
    return () => {
      window.removeEventListener('roomly-batches', h);
      window.removeEventListener('roomly-payments', h);
      window.clearInterval(id);
    };
  }, []);
  void provTick;
  // Express orders are paid to the runner who accepted, never to the batch runner
  const liveProvider = currentOrder && !(currentOrder as any).payTo && !currentOrder.express ? getPayProvider(currentOrder) : null;
  const payAcct = (currentOrder as any)?.payTo || liveProvider?.payTo || null;
  const usePaystack = Boolean(currentOrder && !currentOrder.express && paystackFor(currentOrder.phone));
  const showPayButton = usePaystack && currentOrder?.paymentStatus === 'unpaid';
  useEffect(() => {
    if (showPayButton) preloadPaystack();
  }, [showPayButton]);
  // Live clock for express orders and the outside "at the gate in under 15 minutes" countdown
  const [nowMs, setNowMs] = useState(Date.now());
  const ex = currentOrder?.express || null;
  const isOutside = currentOrder?.cart === 'store' || currentOrder?.cart === 'food';
  // "Arrives before" countdown: from the student's payment tap to the end of their batch (inside) or 6pm at the gate (outside)
  const arrivalMs = currentOrder ? arrivalDeadlineMs(currentOrder) : null;
  // Outside: after "on its way" the total countdown stays up next to the 15-minute gate countdown
  const gateRunningNow =
    isOutside && currentOrder?.status === 'Delivered' && Boolean(currentOrder?.deliveredAt) && Date.now() < gateEndMsOf(currentOrder);
  const showArrival = arrivalMs !== null && (currentOrder?.status !== 'Delivered' || gateRunningNow);
  const clockRunning = Boolean(
    showArrival ||
    (ex && ex.status !== 'cancelled' && !ex.receivedAt) ||
      (isOutside && currentOrder?.status === 'Delivered' && currentOrder?.deliveredAt && Date.now() < gateEndMsOf(currentOrder)) ||
      (currentOrder?.status === 'On the way' && (insideArrivalLeftMs(currentOrder, Date.now()) ?? 0) > 0)
  );
  useEffect(() => {
    if (!clockRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [clockRunning]);
  const timing = currentOrder ? expressTiming(currentOrder, nowMs, EXPRESS_CONFIRM_MINUTES * 60000, EXPRESS_MINUTES * 60000) : null;
  const [exBusy, setExBusy] = useState(false);
  const switchToNormal = async () => {
    if (!currentOrder) return;
    if (!window.confirm('Switch to normal delivery? Your order joins the next batch with the normal delivery fee.')) return;
    setExBusy(true);
    try {
      const updated = await cancelExpress(currentOrder.id);
      if (updated) setCurrentOrder(updated as OrderRecord);
    } catch (e: any) {
      window.alert(e?.message || 'Could not change the order.');
    }
    setExBusy(false);
  };
  const confirmReceived = async () => {
    if (!currentOrder) return;
    setExBusy(true);
    const updated = await markExpressReceived(currentOrder.id);
    if (updated) setCurrentOrder(updated as OrderRecord);
    else window.alert('Could not save. Please try again.');
    setExBusy(false);
  };
  const notHereYet = async () => {
    if (!currentOrder) return;
    if (!window.confirm("Tell the runner you haven't received it yet? The clock keeps running until it arrives.")) return;
    setExBusy(true);
    const updated = await markExpressNotHere(currentOrder.id);
    if (updated) setCurrentOrder(updated as OrderRecord);
    else window.alert('Could not save. Please try again.');
    setExBusy(false);
  };
  const waitingMs = ex && ex.status === 'requested' ? nowMs - Date.parse(ex.requestedAt) : 0;
  // Inside: 15-minute countdown from "Done packing, on my way". When it runs out the order shows as delivered.
  const insideLeftMs = currentOrder && currentOrder.status === 'On the way' ? insideArrivalLeftMs(currentOrder, nowMs) : null;
  const insideTimeUp = insideLeftMs !== null && insideLeftMs <= 0;
  const shownDelivered = currentOrder?.status === 'Delivered' || insideTimeUp;
  const [flagBusy, setFlagBusy] = useState(false);
  const flagNotReceived = async () => {
    if (!currentOrder) return;
    if (!window.confirm("Tell Roomly you haven't received this order? Your runner and admin will be told right away.")) return;
    setFlagBusy(true);
    const updated = await markNotReceived(currentOrder.id);
    if (updated) setCurrentOrder(updated as OrderRecord);
    else window.alert('Could not send. Please try again or call your runner.');
    setFlagBusy(false);
  };
  // Outside: after "Order delivered", a 15-minute countdown to the gate
  const gateLeftMs =
    isOutside && currentOrder?.status === 'Delivered' && currentOrder?.deliveredAt
      ? gateEndMsOf(currentOrder) - nowMs
      : null;
  // Total time from the student's payment to arrival (at the gate, or the room), e.g. "2h 30m 23s"
  const paidAtMs = currentOrder ? Date.parse((currentOrder as any).paymentSentAt || currentOrder.createdAt || '') : NaN;
  const arrivedAtMs = (() => {
    if (!currentOrder) return NaN;
    if (isOutside) return currentOrder.deliveredAt ? gateEndMsOf(currentOrder) : NaN;
    if (currentOrder.status === 'Delivered' && currentOrder.deliveredAt) return Date.parse(currentOrder.deliveredAt);
    if (insideTimeUp && insideLeftMs !== null) return nowMs + insideLeftMs;
    return NaN;
  })();
  const tookText = (() => {
    const ms = arrivedAtMs - paidAtMs;
    if (!Number.isFinite(ms) || ms <= 0) return '';
    const t = Math.floor(ms / 1000);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const sec = t % 60;
    return h ? `${h}h ${m}m ${sec}s` : `${m}m ${sec}s`;
  })();
  const gateDone = gateLeftMs !== null && gateLeftMs <= 0;
  // After arrival: how long it has been waiting, and whether it beat the promised time (never the total from payment)
  const promisedMs = currentOrder ? arrivalDeadlineMs(currentOrder) : null;
  const arrivedOnTime = Number.isFinite(arrivedAtMs) && promisedMs !== null && arrivedAtMs <= promisedMs;
  const sinceText = (() => {
    if (!Number.isFinite(arrivedAtMs) || arrivedAtMs > nowMs) return '';
    const m = Math.floor((nowMs - arrivedAtMs) / 60000);
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)}h ${m % 60}m ago`;
  })();
  const atClock = Number.isFinite(arrivedAtMs) ? new Date(arrivedAtMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  const ArrivalNote: React.FC<{ where: string }> = ({ where }) =>
    !atClock ? null : (
      <div className="mt-1 space-y-0.5">
        <p className="text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
          {where} since {atClock}
          {sinceText ? ` (${sinceText})` : ''}
        </p>
        {promisedMs !== null &&
          (arrivedOnTime ? (
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300">Arrived before the promised {arrivalText(promisedMs)} ✓</p>
          ) : (
            <p className="text-[11px] text-amber-800 dark:text-amber-300">Sorry this came later than promised. Message us if anything is wrong.</p>
          ))}
      </div>
    );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-[480px] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden border-t sm:border border-slate-200/80 dark:border-slate-800">
        {/* Grab bar on mobile */}
        <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 mb-1 shrink-0 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Order status
            </h2>
            {onOpenAll ? (
              <button
                type="button"
                onClick={onOpenAll}
                className="text-xs font-bold text-[#0e9f55] hover:underline cursor-pointer"
              >
                See all active orders &amp; history
              </button>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">Live updates directly to your room door</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer"
            aria-label="Close tracker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="overflow-y-auto p-5 space-y-4 flex-1">
          {currentOrder && <InstallBanner variant="order" />}
          {currentOrder && <NotifyBanner pk={alertPk} />}
          {/* Active Order Card */}
          {currentOrder ? (
            <div className="space-y-4">
              {/* The runner or operator checked their account and the money never arrived */}
              {currentOrder.paymentStatus === 'payment_sent' && currentOrder.paymentNotReceived && currentOrder.status !== 'Cancelled' && (() => {
                const markedBy = currentOrder.paymentNotReceived.by;
                // Marked by the admin: the student should still see who they paid
                const who = (markedBy && markedBy !== 'Roomly admin' ? markedBy : '') || currentOrder.operatorName || currentOrder.turnRunner || 'Your runner';
                const phone = contactPhoneFor(currentOrder);
                return (
                  <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 space-y-2.5">
                    <p className="text-sm font-extrabold text-rose-800 dark:text-rose-200">Payment not received</p>
                    <p className="text-xs text-rose-900 dark:text-rose-200 leading-snug">
                      {who} hasn't received your payment of ₦{(currentOrder.totalAmount || 0).toLocaleString()} yet, so this order won't be packed. If you paid, call {who} or message Roomly on WhatsApp with your transfer receipt.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {phone ? (
                        <a href={`tel:${phone}`} className="py-2 rounded-xl bg-rose-600 text-white text-xs font-bold text-center">
                          Call {who.split(' ')[0]}
                        </a>
                      ) : (
                        <span />
                      )}
                      <a
                        href={`https://wa.me/${STORE_CONFIG.feedbackWhatsApp}?text=${encodeURIComponent(`Hi Roomly, I paid for order ${currentOrder.id} (₦${(currentOrder.totalAmount || 0).toLocaleString()}) but it says payment not received. Here is my receipt.`)}`}
                        target="_blank"
                        rel="noreferrer"
                        className={`py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold text-center ${phone ? '' : 'col-span-2'}`}
                      >
                        Message Roomly
                      </a>
                    </div>
                  </div>
                );
              })()}

              {/* The operator's photo of the packed order: what to collect at the gate */}
              {currentOrder.packPhoto && <PackagePhotoCard url={currentOrder.packPhoto} by={currentOrder.packPhotoBy || currentOrder.operatorName || ''} />}
              {/* How the pack is marked (shown with or without a photo), so the student can spot it at the gate */}
              {currentOrder.packMark && (
                <div className="rounded-2xl border-2 border-[#0e9f55] bg-white dark:bg-slate-900 px-3 py-3">
                  <p className="text-xs font-extrabold text-[#0b8044] dark:text-emerald-400">How to spot your order</p>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                    {currentOrder.packMark === 'phone'
                      ? `Packed with your phone number on it: ${currentOrder.phone}`
                      : `Packed with your name on it: ${currentOrder.name}`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Look for this when you collect it at the gate.</p>
                </div>
              )}

              {/* Delivery window and location */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                <div>
                  <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400">Delivery window</span>
                  <p className="text-sm font-extrabold text-[#0e9f55] mt-0.5">{currentOrder.deliveryTime}</p>
                  {currentOrder.movedAt && currentOrder.status !== 'Delivered' && (
                    <p className="mt-1.5 p-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 text-[11px] font-semibold text-blue-800 dark:text-blue-200 leading-snug">
                      {currentOrder.movedBy || 'The operator'} is fully booked, so your order was moved to this day. Same price, no extra fee.
                    </p>
                  )}
                </div>
                <div className="flex items-start gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  <Building className="w-4 h-4 text-[#0e9f55] shrink-0 mt-0.5" />
                  <span>{locationText(currentOrder)}</span>
                </div>
                {(currentOrder.operatorName || currentOrder.turnRunner || currentOrder.outOfStock) && (
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5 pt-1 border-t border-slate-200 dark:border-slate-700">
                    {currentOrder.operatorName && <p>From: <strong>{currentOrder.operatorName}</strong> (delivered to the school gate)</p>}
                    {!currentOrder.operatorName && currentOrder.turnRunner && <p>Runner: <strong>{currentOrder.turnRunner}</strong></p>}
                    {currentOrder.outOfStock && <p>If out of stock: {OUT_OF_STOCK_LABEL[currentOrder.outOfStock]}</p>}
                    {Object.entries((currentOrder as any).outOfStockItems || {}).map(([n, c]: [string, any]) => (
                      <p key={n}>
                        Except {n}: {OUT_OF_STOCK_LABEL[c as keyof typeof OUT_OF_STOCK_LABEL] || c}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Outside orders: the student collects at the school gate */}
              {(currentOrder.cart === 'store' || currentOrder.cart === 'food') && currentOrder.paymentStatus !== 'unpaid' && (
                <p className="px-1 text-[11px] text-slate-500">Outside orders come to the school gate. Collect it there when it arrives.</p>
              )}

              {/* EXPRESS: waiting for a runner, the 20-minute clock, received, refund */}
              {ex && ex.status !== 'cancelled' && (
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800/60 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-extrabold text-emerald-950 dark:text-emerald-100">
                      <Zap className="w-4 h-4 text-[#0e9f55]" /> Express delivery
                    </span>
                    {timing && !timing.finished && (
                      <span className={`font-mono font-bold px-2 py-0.5 rounded-md ${timing.late ? 'bg-rose-600 text-white' : 'bg-[#0e9f55] text-white'}`}>
                        {timing.late ? `Late +${mmss(-timing.leftMs)}` : mmss(timing.leftMs)}
                      </span>
                    )}
                  </div>

                  {ex.status === 'requested' && (
                    <>
                      <p className="text-emerald-900 dark:text-emerald-200">
                        Waiting for an express runner to accept. You don't pay anything until one does.
                      </p>
                      {waitingMs >= EXPRESS_ACCEPT_MINUTES * 60000 ? (
                        <>
                          <p className="text-amber-800 dark:text-amber-300 font-semibold">No express runner has accepted yet.</p>
                          <button
                            type="button"
                            disabled={exBusy}
                            onClick={switchToNormal}
                            className="w-full py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold disabled:opacity-50 cursor-pointer"
                          >
                            Switch to normal delivery
                          </button>
                        </>
                      ) : (
                        <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                          If nobody accepts within {EXPRESS_ACCEPT_MINUTES} minutes, you can switch to normal delivery.
                        </p>
                      )}
                    </>
                  )}

                  {ex.status === 'accepted' && (
                    <>
                      <p className="text-emerald-900 dark:text-emerald-200">
                        <strong>{ex.runnerName || 'A runner'}</strong> accepted your express order.
                        {currentOrder.paymentStatus === 'unpaid' ? ' Pay them below to start the clock.' : ''}
                      </p>
                      <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                        The {EXPRESS_MINUTES} minutes starts from your payment time. If it arrives late, you get ₦{EXPRESS_REFUND.toLocaleString()} back.
                      </p>
                      {timing && !timing.finished && !timing.awaitingReceipt && (
                        <p className="text-emerald-900 dark:text-emerald-200">
                          {timing.late
                            ? `It's past ${EXPRESS_MINUTES} minutes. You'll get ₦${EXPRESS_REFUND.toLocaleString()} back from the runner once it arrives.`
                            : 'Your runner is on it.'}
                        </p>
                      )}
                      {timing?.awaitingReceipt && (
                        <div className="space-y-1.5">
                          <p className="text-emerald-900 dark:text-emerald-200">The runner says it's delivered. Got it? Tap below to stop the clock.</p>
                          <button
                            type="button"
                            disabled={exBusy}
                            onClick={confirmReceived}
                            className="w-full py-2.5 rounded-xl bg-[#0e9f55] text-white font-bold disabled:opacity-50 cursor-pointer"
                          >
                            I've received it
                          </button>
                          <button
                            type="button"
                            disabled={exBusy}
                            onClick={notHereYet}
                            className="w-full py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold disabled:opacity-50 cursor-pointer"
                          >
                            Not here yet
                          </button>
                        </div>
                      )}
                      {timing && !timing.finished && !timing.awaitingReceipt && currentOrder.status !== 'Delivered' && (
                        <button
                          type="button"
                          disabled={exBusy}
                          onClick={confirmReceived}
                          className="w-full py-2 rounded-xl border border-emerald-400 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 font-bold disabled:opacity-50 cursor-pointer"
                        >
                          I've received it
                        </button>
                      )}
                      {timing?.finished && (
                        <p className={`font-bold ${timing.late ? 'text-rose-700 dark:text-rose-300' : 'text-[#0e9f55]'}`}>
                          {timing.late
                            ? ex.refunded
                              ? `Arrived after ${Math.round(timing.usedMs / 60000)} minutes. ${ex.runnerName || 'The runner'} refunded your ₦${EXPRESS_REFUND.toLocaleString()}.`
                              : `Arrived after ${Math.round(timing.usedMs / 60000)} minutes, so you get ₦${EXPRESS_REFUND.toLocaleString()} back. ${ex.runnerName || 'The runner'} will send it to you. Message them below if it doesn't arrive.`
                            : `Delivered in ${Math.max(1, Math.round(timing.usedMs / 60000))} minutes. On time!`}
                        </p>
                      )}
                      {ex.runnerPhone && (
                        <a href={`tel:${ex.runnerPhone}`} className="inline-block font-bold text-[#0e9f55]">
                          Call {ex.runnerName}
                        </a>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* PAYMENT: bank details until the student taps "payment made", then a short note, then nothing once confirmed */}
              {ex && ex.status === 'requested' ? null : currentOrder.paymentMethod === 'pay_now' && paymentState(currentOrder) === 'expired' ? (
                <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-800 dark:text-rose-200 font-medium">
                  This order was not paid for and expired at the end of the day. Please place a new order.
                </div>
              ) : currentOrder.paymentMethod === 'pay_now' ? (
                currentOrder.paymentStatus === 'payment_confirmed' ? (
                  currentOrder.status === 'Delivered' || currentOrder.status === 'On the way' || currentOrder.status === 'Cancelled' ? null : (
                  <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-900 dark:text-emerald-200 font-bold flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#0e9f55] stroke-[3] shrink-0" />
                    <span>Payment confirmed. Your order is being packed.</span>
                  </div>
                  )
                ) : currentOrder.paymentStatus === 'payment_sent' ? (
                  (() => {
                    // Checking by hand: say when every payment for this batch is confirmed, and when the order arrives
                    const day = new Date(String(currentOrder.deliveryDate || '') + 'T00:00:00');
                    const lateFood = currentOrder.cart === 'food' && Boolean(currentOrder.lateFood);
                    const closeMin = orderCloseMinFor(currentOrder.cart, currentOrder.deliveryBatch, lateFood, Number.isFinite(day.getTime()) ? day.getDay() : undefined);
                    const confirmBy = Number.isFinite(day.getTime()) ? arrivalText(day.getTime() + closeMin * 60000) : '';
                    const batchName =
                      currentOrder.cart === 'food'
                        ? `${lateFood ? 'late ' : ''}${currentOrder.deliveryBatch === 'midday' ? 'lunch batch' : 'dinner batch'}`
                        : currentOrder.cart === 'store'
                        ? 'store batch'
                        : 'evening batch';
                    return (
                      <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                        <Loader2 className="w-4 h-4 text-[#0e9f55] shrink-0 mt-0.5 animate-spin" />
                        <span className="space-y-1">
                          <strong className="block text-sm">Checking your payment</strong>
                          <span className="block">
                            {confirmBy ? `All payments for this batch are confirmed before ${confirmBy}. ` : ''}
                            Your order is in the {batchName}
                            {arrivalMs !== null
                              ? ` and reaches ${isOutside ? 'the school gate' : 'your room'} before ${arrivalText(arrivalMs)}. Your countdown has already started.`
                              : '.'}
                          </span>
                          <span className="block text-emerald-800/80 dark:text-emerald-300/80">
                            If we can't find your payment, your order won't be packed and we'll contact you.
                          </span>
                        </span>
                      </div>
                    );
                  })()
                ) : usePaystack ? (
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                        <CreditCard className="w-4 h-4 text-[#0e9f55]" />
                        <span>Pay for your order</span>
                      </div>
                      {timeRemaining && (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-200/70 dark:bg-emerald-900/60 text-emerald-950 dark:text-emerald-100">
                          {timeRemaining}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-snug">
                      {paymentState(currentOrder) === 'missed' && (
                        <strong className="block mb-1 text-rose-700 dark:text-rose-300">
                          You missed this batch. If you pay now, your order joins the next batch. Unpaid orders expire at the end of the day.
                        </strong>
                      )}
                      {paymentState(currentOrder) === 'open' && currentOrder.paymentDeadline && (
                        <strong className="block mb-1">
                          Pay before{' '}
                          {new Date(currentOrder.paymentDeadline).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} to
                          join this batch.
                        </strong>
                      )}
                      Pay with bank transfer, card or USSD. Your payment is confirmed automatically, so there's nothing else to tap.
                    </p>
                    {payUi === 'checking' ? (
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/40 text-xs text-emerald-900 dark:text-emerald-200">
                        Paystack has your payment. Your order will show as confirmed in a moment. You don't need to pay again.
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handlePaystack}
                        disabled={payUi !== ''}
                        className="w-full py-3 disabled:opacity-60 disabled:cursor-not-allowed bg-[#0e9f55] hover:bg-[#0b8044] text-white rounded-xl text-sm font-bold shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CreditCard className="w-4 h-4" />
                        <span>{payUi === 'opening' ? 'Opening payment...' : `Pay ₦${(currentOrder.totalAmount || 0).toLocaleString()}`}</span>
                      </button>
                    )}
                    <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 text-center">Secured by Paystack. Payments go to Roomly.</p>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-amber-500/10 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                        <CreditCard className="w-4 h-4 text-amber-600" />
                        <span>Bank Transfer Payment</span>
                      </div>
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-amber-200 dark:bg-amber-900/60 text-amber-950 dark:text-amber-100">
                        {timeRemaining ? timeRemaining : 'Pay soon'}
                      </span>
                    </div>
                    <p className="text-xs text-amber-900 dark:text-amber-200 leading-snug">
                      {paymentState(currentOrder) === 'missed' && (
                        <strong className="block mb-1 text-rose-700 dark:text-rose-300">
                          You missed this batch. If you pay now, your order joins the next batch. Unpaid orders expire at the end of the day.
                        </strong>
                      )}
                      {paymentState(currentOrder) === 'open' && currentOrder.paymentDeadline ? (
                        <strong className="block">
                          Transfer ₦{currentOrder.totalAmount.toLocaleString()} before{' '}
                          {new Date(currentOrder.paymentDeadline).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} to
                          join this batch.
                        </strong>
                      ) : (
                        <>
                          Please transfer <strong>₦{currentOrder.totalAmount.toLocaleString()}</strong> to:
                        </>
                      )}
                    </p>
                    {collectsAsRoomly(currentOrder.cart) && payAcct && (
                      <p className="text-[11px] text-amber-900 dark:text-amber-200 leading-snug">
                        This is <strong>Roomly's official account</strong>, managed by a Roomly operator. Pay only to this account.
                      </p>
                    )}
                    {payAcct ? (
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/40 text-xs space-y-1.5">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Bank</span>
                          <span className="font-bold">{payAcct.bankName}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-400">Account number</span>
                          <div className="flex items-center gap-1">
                            <span className="font-bold">{payAcct.accountNumber}</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(payAcct.accountNumber, 'acc')}
                              className="p-1 text-slate-400 hover:text-slate-700"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Account name</span>
                          <span className="font-semibold">{payAcct.accountName}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/40 text-xs">
                        Nobody has taken your batch yet, so there is no account to pay. Your order is saved and scheduled. The account will show here as soon as a {currentOrder.cart === 'inside' || !currentOrder.cart ? 'runner' : 'operator'} takes it. Check back soon.
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleStudentClickPaymentMade}
                      disabled={markingPayment || !payAcct}
                      className="w-full py-2.5 disabled:opacity-50 disabled:cursor-not-allowed bg-[#0e9f55] hover:bg-[#0b8044] text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>I have made payment</span>
                    </button>
                    {collectsAsRoomly(currentOrder.cart) && (
                      <p className="text-[11px] font-semibold text-center text-emerald-700 dark:text-emerald-300 leading-snug">
                        Not {isOutside ? 'at the gate' : 'in your room'} before your countdown ends? You get your delivery fee back.
                      </p>
                    )}
                  </div>
                )
              ) : (
                <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200">
                    <Banknote className="w-4 h-4 text-blue-600" />
                    <span>Pay on delivery</span>
                  </div>
                  <span className="font-bold text-blue-900 dark:text-blue-200">
                    ₦{currentOrder.totalAmount.toLocaleString()}
                  </span>
                </div>
              )}

              {/* ROOMLY SUPPORT: orders Roomly handles get one number for questions */}
              {(isRoomlyOrder(currentOrder) || collectsAsRoomly(currentOrder.cart)) && currentOrder.status !== 'Cancelled' && (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Roomly support</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Paid the wrong amount or have a question? Message or call us.</p>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <a
                      href={`https://wa.me/${waNumber(ROOMLY_SUPPORT_PHONE)}?text=${encodeURIComponent(`Hi Roomly, about my order ${currentOrder.id}: `)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-xl bg-[#0e9f55] text-white text-xs font-bold flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                    <a
                      href={`tel:${ROOMLY_SUPPORT_PHONE}`}
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center gap-1"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Call
                    </a>
                  </div>
                </div>
              )}

              {/* ARRIVES BEFORE: countdown from payment to the latest arrival time */}
              {showArrival && arrivalMs !== null && (() => {
                const left = arrivalMs - nowMs;
                const late = left <= 0;
                const phone = contactPhoneFor(currentOrder);
                const who = isOutside ? 'vendor' : 'runner';
                const where = isOutside ? 'at the school gate' : 'at your room';
                return late ? (
                  <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-bold text-rose-800 dark:text-rose-200">Your order is running late</p>
                        <p className="text-[11px] text-rose-700 dark:text-rose-300">
                          It should have been {where} before {arrivalText(arrivalMs)}. Call your {who} to check where it is.
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {phone ? (
                        <a href={`tel:${phone}`} className="flex items-center justify-center gap-1 py-2 rounded-xl bg-[#0e9f55] text-white text-xs font-bold">
                          <Phone className="w-3 h-3" />
                          <span>Call {who}</span>
                        </a>
                      ) : null}
                      <a
                        href={`https://wa.me/${STORE_CONFIG.feedbackWhatsApp}?text=${encodeURIComponent(`Hi Roomly, my order ${currentOrder.id} is late and hasn't arrived yet.`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`flex items-center justify-center py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold ${phone ? '' : 'col-span-2'}`}
                      >
                        Tell Roomly
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">{isOutside ? 'At the school gate' : 'At your room'}</p>
                      <p className="text-sm font-extrabold text-emerald-950 dark:text-emerald-100">Arrives before {arrivalText(arrivalMs)}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-lg font-extrabold text-[#0e9f55] leading-none">{countdownText(left)}</p>
                      <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-1">left</p>
                    </div>
                  </div>
                );
              })()}

              {/* PACKAGING & RUNNER STATUS CARD (User requirement: no live location; shows packaging, then packaged & on the way) */}
              <div className="space-y-3">
                {currentOrder.status === 'Packing' ? (
                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-amber-500 text-white flex items-center justify-center font-bold text-xs">
                          <Package className="w-4 h-4 animate-pulse" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-amber-950 dark:text-amber-200 block">
                            Your order is being packaged!
                          </span>
                          <span className="text-[11px] text-amber-800 dark:text-amber-400">
                            {currentOrder.runnerName ? `Runner: ${currentOrder.runnerName}` : 'Runner assigned'}
                          </span>
                        </div>
                      </div>

                      {currentOrder.runnerPhone && (
                        <a
                          href={`tel:${currentOrder.runnerPhone}`}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#0e9f55] text-white text-xs font-bold shadow-xs hover:bg-[#0b8044] transition-colors"
                        >
                          <Phone className="w-3 h-3" />
                          <span>Call</span>
                        </a>
                      )}
                    </div>

                    <p className="text-xs text-amber-900 dark:text-amber-300 leading-snug">
                      Your items are currently being gathered and packaged at the campus kitchen / store. Once complete, your runner will head directly to {shortLocation(currentOrder)}.
                    </p>
                  </div>
                ) : currentOrder.status === 'On the way' && !insideTimeUp ? (
                  <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-300 dark:border-blue-800/60 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
                          <Truck className="w-4 h-4 animate-bounce" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-blue-950 dark:text-blue-200 block">
                            Order Packaged & On The Way!
                          </span>
                          <span className="text-[11px] text-blue-700 dark:text-blue-400">
                            {currentOrder.runnerName ? `Runner: ${currentOrder.runnerName}` : 'Dispatched'}
                          </span>
                        </div>
                      </div>

                      {currentOrder.runnerPhone && (
                        <a
                          href={`tel:${currentOrder.runnerPhone}`}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#0e9f55] text-white text-xs font-bold shadow-xs hover:bg-[#0b8044] transition-colors"
                        >
                          <Phone className="w-3 h-3" />
                          <span>Call</span>
                        </a>
                      )}
                    </div>

                    <p className="text-xs text-blue-900 dark:text-blue-300 leading-snug">
                      Your order has been packaged and is en route to <strong>{shortLocation(currentOrder)}</strong>. Please listen for your runner!
                    </p>

                    {insideLeftMs !== null && insideLeftMs > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900">
                          <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">Your runner should be at your room in</span>
                          <span className="font-mono text-sm font-extrabold text-[#0e9f55]">{mmss(insideLeftMs)}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950 overflow-hidden">
                          <div
                            className="h-full bg-[#0e9f55] transition-all"
                            style={{ width: `${Math.min(100, Math.max(4, 100 - (insideLeftMs / (INSIDE_ARRIVAL_MINUTES * 60000)) * 100))}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ) : currentOrder.status === 'Delivered' && isOutside ? (
                  // Outside: the operator tapped "Order delivered". A green bar counts down to the gate.
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800/60 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#0e9f55] text-white flex items-center justify-center font-bold shrink-0">
                        <Truck className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                          {gateLeftMs !== null && gateLeftMs > 0 ? 'Your order is on its way to the gate' : 'Your order is at the school gate'}
                        </h4>
                        <p className="text-[11px] text-emerald-800 dark:text-emerald-400">
                          {gateLeftMs !== null && gateLeftMs > 0
                            ? `It will be at the school gate in under ${GATE_ARRIVAL_MINUTES} minutes. Head to the gate when the timer is nearly done.`
                            : 'Please collect it. Match it with the name, phone number or package photo in your order.'}
                        </p>
                        {gateDone && <ArrivalNote where="At the school gate" />}
                      </div>
                      {gateLeftMs !== null && gateLeftMs > 0 && (
                        <span className="shrink-0 font-mono text-sm font-extrabold text-[#0e9f55]">{mmss(gateLeftMs)}</span>
                      )}
                    </div>
                    {gateLeftMs !== null && (
                      <div className="h-2.5 rounded-full bg-emerald-100 dark:bg-emerald-950 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0e9f55] transition-all duration-1000"
                          style={{ width: `${Math.min(100, Math.max(4, 100 - (Math.max(0, gateLeftMs) / (GATE_ARRIVAL_MINUTES * 60000)) * 100))}%` }}
                        />
                      </div>
                    )}
                  </div>
                ) : shownDelivered ? (
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800/60 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#0e9f55] text-white flex items-center justify-center font-bold shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-emerald-950 dark:text-emerald-200">Order Delivered & Handed Over!</h4>
                        <p className="text-[11px] text-emerald-800 dark:text-emerald-400">Delivered to {shortLocation(currentOrder)}. Enjoy your order!</p>
                        {!isOutside && <ArrivalNote where="Delivered to your room" />}
                      </div>
                    </div>

                    {currentOrder.notReceived ? (
                      <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl p-2.5">
                        {currentOrder.notReceived.resolvedAt
                          ? 'Roomly has looked into this. Thanks for letting us know.'
                          : "We've told your runner and Roomly that you haven't received it. You'll be contacted shortly."}
                      </p>
                    ) : (
                      canFlagNotReceived(currentOrder, nowMs) && (
                        <div className="space-y-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-900">
                          <p className="text-[11px] text-emerald-900 dark:text-emerald-300">Still waiting? Call your runner.</p>
                          <div className="grid grid-cols-2 gap-2">
                            {currentOrder.runnerPhone ? (
                              <a
                                href={`tel:${currentOrder.runnerPhone}`}
                                className="flex items-center justify-center gap-1 py-2 rounded-xl bg-[#0e9f55] text-white text-xs font-bold"
                              >
                                <Phone className="w-3 h-3" />
                                <span>Call runner</span>
                              </a>
                            ) : (
                              <span />
                            )}
                            <button
                              type="button"
                              onClick={flagNotReceived}
                              disabled={flagBusy}
                              className="py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer disabled:opacity-60"
                            >
                              I haven't received it
                            </button>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2.5">
                    <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>
                      {currentOrder.paymentStatus === 'payment_confirmed'
                        ? isOutside
                          ? `Payment confirmed. ${currentOrder.operatorName || 'The operator'} is packaging your order.`
                          : 'Payment confirmed. Your runner will start packaging soon.'
                        : currentOrder.paymentStatus === 'payment_sent' && currentOrder.paymentNotReceived
                        ? 'Payment not received yet. See the note above.'
                        : currentOrder.paymentStatus === 'payment_sent'
                        ? 'Payment submitted! Awaiting verification from runner/admin to start packaging.'
                        : currentOrder.paymentMethod === 'pay_on_delivery'
                        ? 'Order placed. Awaiting runner to accept and begin packaging.'
                        : 'Awaiting bank transfer confirmation before packaging begins.'}
                    </span>
                  </div>
                )}
              </div>

              {/* 4-Step Progress Tracker (inside orders; outside carts show the store/food status below) */}
              {currentOrder.cart !== 'store' && currentOrder.cart !== 'food' && (
              <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Order Progress
                  </h3>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#0e9f55] dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800/40">
                    {shownDelivered ? 'Delivered' : STATUS_STEPS[stepIndex].key === 'onway' && currentOrder.area === 'Custom' ? `On the way to ${currentOrder.building}` : STATUS_STEPS[stepIndex].label}
                  </span>
                </div>

                {/* Timeline */}
                <div className="relative pl-6 space-y-5 before:absolute before:left-3 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
                  {STATUS_STEPS.map((step, idx) => {
                    const isDone = idx < stepIndex || shownDelivered;
                    const isCurrent = idx === stepIndex && !shownDelivered;
                    const IconComponent = step.icon;

                    return (
                      <div key={step.key} className="relative flex items-start gap-3">
                        <div
                          className={`absolute -left-6 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                            isDone
                              ? 'bg-[#0e9f55] text-white ring-4 ring-emerald-50 dark:ring-emerald-950/60'
                              : isCurrent
                              ? 'bg-[#0e9f55] text-white ring-4 ring-emerald-100 dark:ring-emerald-900 animate-pulse'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                          }`}
                        >
                          {isDone ? (
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          ) : (
                            <IconComponent className="w-3 h-3" />
                          )}
                        </div>

                        <div className="min-w-0 pl-1">
                          <h4
                            className={`text-xs font-bold ${
                              isDone || isCurrent
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {step.key === 'onway' && currentOrder.area === 'Custom' ? `On the way to ${currentOrder.building}` : step.label}
                          </h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {step.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              )}

              {/* OUTSIDE ORDERS: live steps, moving as the operator taps */}
              {isOutside && currentOrder.paymentStatus !== 'unpaid' && (() => {
                const st = orderStageOf(currentOrder, nowMs);
                const steps = [
                  { key: 'received', label: 'Received', desc: 'You told us you paid' },
                  { key: 'packaging', label: 'Confirmed & Packaging', desc: `${currentOrder.operatorName || 'The operator'} confirmed your payment and is packing it` },
                  {
                    key: 'delivered',
                    label: st === 'onway' ? 'On its way to the gate' : 'Delivered',
                    desc: st === 'onway' ? `At the school gate in under ${GATE_ARRIVAL_MINUTES} minutes` : 'At the school gate',
                  },
                ];
                const at = st === 'received' ? 0 : st === 'packaging' ? 1 : 2;
                const done = st === 'delivered';
                return (
                  <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Order progress</h3>
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#0e9f55] dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800/40">
                        {steps[at].label}
                      </span>
                    </div>
                    {/* Progress bar: fills a third per step */}
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-[#0e9f55] transition-all duration-700" style={{ width: `${done ? 100 : ((at + 1) / 3) * 100}%` }} />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {steps.map((step, idx) => {
                        const reached = idx < at || done || (idx === at);
                        const current = idx === at && !done;
                        return (
                          <div key={step.key} className="text-center">
                            <div
                              className={`mx-auto w-6 h-6 rounded-full flex items-center justify-center ${
                                reached ? 'bg-[#0e9f55] text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                              } ${current ? 'ring-4 ring-emerald-100 dark:ring-emerald-900 animate-pulse' : ''}`}
                            >
                              {idx < at || done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <span className="text-[10px] font-bold">{idx + 1}</span>}
                            </div>
                            <p className={`mt-1 text-[11px] font-bold leading-tight ${reached ? 'text-slate-900 dark:text-white' : 'text-slate-400'}`}>{step.label}</p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">{step.desc}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Order Items Breakdown with Recognizable Product Photos */}
              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Products in this Order ({currentOrder.items?.length || 0})
                  </span>
                  <span className="text-[10px] text-slate-400">Visual product review</span>
                </div>

                <div className="space-y-2 text-xs">
                  {currentOrder.items?.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800">
                      {/* Product Image Thumbnail */}
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-center">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <NoPhoto name={item.name} className="text-xl" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <h5 className="font-bold text-slate-900 dark:text-white truncate">
                          {item.quantity}x {item.name}
                        </h5>
                        {item.extras && item.extras.length > 0 && (
                          <div className="text-[10px] text-amber-700 dark:text-amber-400">
                            {item.extras.map((e) => (
                              <span key={e.id} className="block truncate">
                                + {e.quantity || 1}x {e.name} (₦{(e.price * (e.quantity || 1)).toLocaleString()})
                              </span>
                            ))}
                          </div>
                        )}
                        {item.plates !== undefined && item.plates > 0 && (
                          <span className="text-[10px] text-slate-400">
                            {item.plates} {item.plates === 1 ? 'plate' : 'plates'}
                          </span>
                        )}
                      </div>

                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                        ₦{item.totalPrice.toLocaleString()}
                      </span>
                    </div>
                  ))}

                  {currentOrder.customRequest && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-900/40 text-amber-800 dark:text-amber-200 italic text-xs">
                      <strong>Custom Request:</strong> "{currentOrder.customRequest}"
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>Items</span>
                      <span>₦{(currentOrder.subtotal || 0).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>Delivery</span>
                      <span>₦{(currentOrder.deliveryFee || 0).toLocaleString()}</span>
                    </div>
                    {(currentOrder.deliveryDiscount || 0) > 0 && (
                      <div className="flex justify-between text-[#0b8044] dark:text-emerald-400 font-semibold">
                        <span>First order free delivery</span>
                        <span>-₦{(currentOrder.deliveryDiscount || 0).toLocaleString()}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-bold text-slate-900 dark:text-white pt-1">
                      <span>Total</span>
                      <span className="text-[#0e9f55]">₦{currentOrder.totalAmount.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Rate your experience: one rating per delivered cart, straight to Roomly */}

              {/* Chat and call, under the items and total */}
              <div className="space-y-2">
                {currentOrder.runnerPhone && (
                  <a
                    href={`tel:${currentOrder.runnerPhone}`}
                    className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#0e9f55] hover:bg-[#0b8044] text-white text-xs font-bold"
                  >
                    <PhoneIcon className="w-3.5 h-3.5" />
                    <span>Call {currentOrder.runnerName || 'your runner'}</span>
                  </a>
                )}
                <OrderChat
                  orderId={currentOrder.id}
                  role="customer"
                  senderName={currentOrder.name}
                  closed={currentOrder.status === 'Delivered'}
                  defaultOpen
                  title="Order taking long? Message your runner"
                />
              </div>
            </div>
          ) : (
            <div className="text-center py-10 space-y-3">
              <Package className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No order selected. Open Active Orders &amp; History to pick one.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/** Student: the operator's photo of their packed order, large, with a tap to see it full screen */
const PackagePhotoCard: React.FC<{ url: string; by: string }> = ({ url, by }) => {
  const [big, setBig] = useState(false);
  return (
    <div className="rounded-2xl overflow-hidden border-2 border-[#0e9f55] bg-white dark:bg-slate-900">
      <div className="px-3 py-2 bg-[#0e9f55] text-white text-xs font-extrabold">Your package{by ? `, packed by ${by}` : ''}</div>
      <button type="button" onClick={() => setBig(true)} className="block w-full cursor-pointer">
        <img src={url} alt="Your packed order" className="w-full max-h-72 object-cover" />
      </button>
      <p className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">This is what you will collect. Tap the photo to see it full size.</p>
      {big && (
        <div className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-3" onClick={() => setBig(false)}>
          <img src={url} alt="Your packed order" className="max-w-full max-h-full rounded-xl" />
        </div>
      )}
    </div>
  );
};
