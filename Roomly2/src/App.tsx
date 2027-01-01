/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  getProducts,
  getCategories,
  getCustomerByPhone,
  ensureCustomerProfile,
  subscribeAnnouncement,
  createOrder,
  DEMO,
  getOrderById,
  getMyOrders,
  subscribeOrder,
  advanceOrderStatus,
  getStoreStatus,
  setStoreOverride,
  isValidNigerianPhone,
  isValidPin,
  createProductRequest,
  subscribeProductRequest,
  getOutsideChoices,
  saveCustomerCart,
  touchCustomerSeen,
} from './api.js';
import { onFoodMenu, FOOD_BATCH_LABEL, dayWord, timeLabelFull, openDateText, INSIDE_LAUNCH_MS, caritasLineFor, liveStatusFor, SCHOOL_NAME, ShopGroup, Product, isOutsideSource, shopGroupOf, shopGroupLabel, ITEMS_PER_PAGE, STORE_CONFIG, cartOf, CartKind, categoriesForStore, Announcement, announcementActive, announcementKey } from './config';
import { MessageCircle, Info, ChevronRight, ChevronLeft } from 'lucide-react';
import { StaffGate } from './components/StaffGate';
import { playChime } from './sound';
import { notify } from './notify';
import { AdminSwitcher } from './components/AdminSwitcher';
import { OperatorPortal } from './components/OperatorPortal';
import { CartItem, CustomerProfile, OrderRecord, CategoryDefinition, orderStageOf, isActiveOrder } from './types';
import { Header, PortalMode } from './components/Header';
import { PhoneLookupBar } from './components/PhoneLookupBar';
import { SearchBar } from './components/SearchBar';
import { DeliveryPromiseBanner } from './components/DeliveryPromiseBanner';
import { CategoryNav, ShopTab } from './components/CategoryNav';
import { HostelHub } from './components/HostelHub';
import { GamesPage } from './components/GamesPage';
import { ContactsPage } from './components/ContactsPage';
import { GuidePage } from './components/GuidePage';
import { ShopFlow } from './components/ShopPages';
import { ListBusiness } from './components/ListBusiness';
import { VendorEditor } from './components/VendorEditor';
import { HowRoomlyWorks } from './components/HowRoomlyWorks';
import { BecomeRunner } from './components/BecomeRunner';
import { GuestHero } from './components/GuestHero';
import { FeedbackBox } from './components/FeedbackBox';
import { ProfileSettings } from './components/ProfileSettings';
import { HomeQuickCards, QuickTarget } from './components/HomeQuickCards';
import { subscribeHubSettings, outsideStoreOpensAt } from './hub.js';
import { getLinkTarget, linkOpensGames, setHubSection } from './links.js';
import { ProductCard } from './components/ProductCard';
import { BasketSheet, RestockCard, restockOnHome, basketItems } from './components/BasketSheet';
import { FoodCustomizerSheet } from './components/FoodCustomizerSheet';
import { ProductSheet, OrderAgainRow, FeaturedRow, PairingsBar } from './components/ShopExtras';
import { HomeBanner } from './components/HomeBanner';
import { ReorderRow } from './components/ReorderRow';
import { RequestTab, RequestSide, RequestItemInput } from './components/RequestTab';
import { FloatingCartBar } from './components/FloatingCartBar';
import { CartSheet } from './components/CartSheet';
import { useHoliday, HolidayCard } from './holiday';
import { OrderTrackerModal } from './components/OrderTrackerModal';
import { ArrivalBar } from './components/ArrivalBar';
import { RankUpBar } from './components/RankUpBar';
import { InstallBanner } from './components/InstallPrompt';
import { OrderHistoryModal } from './components/OrderHistoryModal';
import { RunnerPortal } from './components/RunnerPortal';
import { AdminView } from './components/AdminView';

/** The section's name, the way the home cards call it */
const sectionTitle = (side: 'inside' | 'outside', tab: string) =>
  side === 'inside' ? (tab === 'food' ? 'Cooked Food' : 'School Canteen Items') : tab === 'food' ? 'Food Outside School' : 'Store Items Outside School';

const PENDING_ORDER_KEY = 'roomly_pending_order';

/** Remember an order that still needs payment, in the page link and on this device, so a refresh brings it back */
function rememberPendingOrder(id: string) {
  try {
    localStorage.setItem(PENDING_ORDER_KEY, id);
  } catch (e) {}
  try {
    const u = new URL(window.location.href);
    u.searchParams.set('order', id);
    window.history.replaceState(null, '', u.pathname + u.search + u.hash);
  } catch (e) {}
}
function pendingOrderId(): string {
  let id = '';
  try {
    id = new URLSearchParams(window.location.search).get('order') || localStorage.getItem(PENDING_ORDER_KEY) || '';
  } catch (e) {}
  id = id.trim().toUpperCase();
  return /^RM-\d{4}-[A-Z0-9]{4}$/.test(id) ? id : '';
}
function forgetPendingOrder() {
  try {
    localStorage.removeItem(PENDING_ORDER_KEY);
  } catch (e) {}
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.has('order')) {
      u.searchParams.delete('order');
      window.history.replaceState(null, '', u.pathname + u.search + u.hash);
    }
  } catch (e) {}
}
/** Not paid yet, not cancelled, and the payment window is still open */
function isPayableOrder(o: any): boolean {
  return Boolean(
    o && o.paymentStatus === 'unpaid' && o.status !== 'Cancelled' && (!o.paymentDeadline || Date.parse(o.paymentDeadline) > Date.now())
  );
}

export default function App() {
  // Theme state
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('roomly_dark_mode');
      if (saved !== null) return saved === 'true';
      return false; // light is the default; dark only when the student switches to it
    }
    return false;
  });

  // Portal Mode: 'customer' | 'runner' | 'admin'
  const [currentPortal, setCurrentPortal] = useState<PortalMode>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      // The runner sign-up page (yourlink/#join) is a customer page, even on a staff phone
      if (hash === '#join') return 'customer';
      if (hash.includes('admin')) return 'admin';
      if (hash.includes('operator')) return 'operator';
      if (hash.includes('runner')) return 'runner';
      if (window.location.pathname.includes('/admin')) return 'admin';
      if (window.location.pathname.includes('/runner')) return 'runner';
      // Staff reopen where they left off (only staff ever save a work screen here)
      try {
        const last = localStorage.getItem('roomly_last_portal');
        if (last === 'runner' || last === 'operator' || last === 'admin') return last;
      } catch {
        /* storage blocked: start on the customer screen */
      }
    }
    return 'customer';
  });
  // "Become a Roomly Runner" page: yourlink/#join
  const [hubKey, setHubKey] = useState(0);
  // The page below the hero swaps: first the choice screen, then one section (batch card, search, featured, items).
  // A post link (#outside-food etc.) opens its section straight away.
  const [sectionOpen, setSectionOpen] = useState(() => Boolean(getLinkTarget()?.tab));
  const sectionPushed = useRef(false);
  const openSection = () => {
    setSectionOpen(true);
    // One history step, so the phone's Back button returns to the choice screen instead of leaving Roomly
    if (!sectionPushed.current) {
      try {
        // A reload keeps the old section step, so reuse it instead of stacking a second one
        if (!window.history.state?.roomlySection) window.history.pushState({ roomlySection: 1 }, '');
        sectionPushed.current = true;
      } catch {
        /* ignore */
      }
    }
    window.setTimeout(() => document.getElementById('section-top')?.scrollIntoView({ block: 'start' }), 60);
  };
  const closeSection = () => {
    // Show the homepage at once, on the first tap, then tidy up the history step
    setSectionOpen(false);
    if (sectionPushed.current) {
      sectionPushed.current = false;
      window.history.back();
    }
    window.setTimeout(() => document.getElementById('home-choices')?.scrollIntoView({ block: 'start' }), 60);
  };
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if (e.state && e.state.roomlySection) return;
      if (window.location.hash) return; // a #join or other link: leave the section as it is
      if (sectionPushed.current) {
        sectionPushed.current = false;
        setSectionOpen(false);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [joinOpen, setJoinOpen] = useState(() => typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#join');

  // Store status (6am - 11pm)
  const [storeStatus, setStoreStatus] = useState(() => getStoreStatus());

  // Categories & Products from API
  const [categories, setCategories] = useState<CategoryDefinition[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  // Outside store items open on launch day (Admin > Hub & Games can change the date or open it now)
  const [hubSettings, setHubSettings] = useState<any>({});
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => subscribeHubSettings(setHubSettings), []);
  // Demo mode (?demo=1) shows outside store items as already open
  const storeOpensMs = DEMO ? 0 : outsideStoreOpensAt(hubSettings);
  const [clockMs, setClockMs] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setClockMs(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);
  const storeLocked = storeOpensMs > clockMs;
  // Food shows one menu at a time: the batch now taking orders (lunch until 12:30pm, then dinner)
  const [batchTick, setBatchTick] = useState(0);
  useEffect(() => {
    const h = () => setBatchTick((n) => n + 1);
    window.addEventListener('roomly-batches', h);
    return () => window.removeEventListener('roomly-batches', h);
  }, []);
  const foodBatchNow = useMemo(() => {
    const c = getOutsideChoices('food', new Date(clockMs));
    return ((c.batch || c.current) && (c.batch || c.current).id) || 'evening';
  }, [clockMs, batchTick]);

  // Opening the app on Outside school before the store opens: show Food first
  useEffect(() => {
    if (sourceMode === 'outside' && storeLocked && selectedTab === 'store') setSelectedTab('food');
    // only when the open date is first known
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeLocked]);
  // The app opens on the side and category of the student's last placed order (saved on this phone).
  // Nothing saved, or unreadable storage: Inside school > Store Items
  // (Outside > Cooked Food before inside delivery launches, so first visitors land where they can order).
  const lastShop = useMemo(() => {
    // A post link (e.g. #outside-food or #hub-buysell) opens that section
    const link = getLinkTarget();
    if (link) return { side: link.side, tab: link.tab } as { side: 'inside' | 'outside'; tab: 'store' | 'food' | 'hub' };
    try {
      const saved = localStorage.getItem('roomly_last_shop');
      if (!saved && Date.now() < INSIDE_LAUNCH_MS) {
        return { side: 'outside', tab: 'food' } as { side: 'inside' | 'outside'; tab: 'store' | 'food' | 'hub' };
      }
      const v = JSON.parse(saved || '{}');
      return {
        side: v.side === 'outside' ? 'outside' : 'inside',
        tab: v.tab === 'food' ? 'food' : 'store',
      } as { side: 'inside' | 'outside'; tab: 'store' | 'food' | 'hub' };
    } catch {
      return { side: 'inside', tab: 'store' } as { side: 'inside' | 'outside'; tab: 'store' | 'food' | 'hub' };
    }
  }, []);
  // Two categories per side: 'store' (Store Items) and 'food' (Cooked Food), plus the Request form
  const [selectedTab, setSelectedTab] = useState<ShopTab>(lastShop.tab);
  const [selectedFilter, setSelectedFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  // Games has its own page (Home > Roomly Hostel League). A #games link or a WhatsApp ?game= / ?match= link opens it straight away.
  const [gamesOpen, setGamesOpen] = useState<{ game?: string } | null>(() => (linkOpensGames() ? {} : null));
  const [contactsOpen, setContactsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  // A Hostel Hub vendor or service page (with items to start from when reordering)
  // A shared vendor or service link (?shop=ID) opens that page straight away
  const [shopOpen, setShopOpen] = useState<{ id: string; prefill?: Record<string, number> } | null>(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const id = q.get('shop');
      if (id) {
        q.delete('shop');
        const rest = q.toString();
        window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
        return { id };
      }
    } catch {}
    return null;
  });
  // "List your business" form
  const [listOpen, setListOpen] = useState<'vendor' | 'service' | null>(null);
  // A vendor's private edit link (?edit=TOKEN): the first time it is opened, the link is saved on this phone and removed
  // from the address bar. After that the vendor uses "Manage my shop" in Hostel Hub, inside the main app like everyone else.
  const [arrivedByLink] = useState<boolean>(() => {
    try {
      return /^[a-f0-9]{64}$/.test(new URLSearchParams(window.location.search).get('edit') || '');
    } catch {
      return false;
    }
  });
  const [editToken, setEditToken] = useState<string>(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const t = q.get('edit') || '';
      if (/^[a-f0-9]{64}$/.test(t)) {
        localStorage.setItem('roomly_vendor_edit', t);
        q.delete('edit');
        const rest = q.toString();
        window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
      }
      const saved = localStorage.getItem('roomly_vendor_edit') || '';
      return /^[a-f0-9]{64}$/.test(saved) ? saved : '';
    } catch {
      return '';
    }
  });
  // Opens straight away only when the vendor just arrived by their link
  const [editOpen, setEditOpen] = useState<boolean>(arrivedByLink);
  // Header "Sign in" popup for guests (returning students on a new phone)
  const [signInOpen, setSignInOpen] = useState(false);
  const [sourceMode, setSourceMode] = useState<'inside' | 'outside'>(lastShop.side);
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
  // The last section browsed (store or food), so the request form and delivery card know where the student is
  const [lastGroup, setLastGroup] = useState<'store' | 'food'>(lastShop.tab === 'food' ? 'food' : 'store');
  useEffect(() => {
    if (selectedTab !== 'Request' && selectedTab !== 'hub') setLastGroup(selectedTab);
  }, [selectedTab]);
  // Hostel Hub is inside school only
  useEffect(() => {
    if (sourceMode === 'outside' && selectedTab === 'hub') setSelectedTab('store');
  }, [sourceMode, selectedTab]);

  // Customer & Phone Lookup
  // Remember the customer on this device until they press Sign out
  const savedSession = (() => {
    try {
      return JSON.parse(localStorage.getItem('roomly_customer') || '{}');
    } catch (e) {
      return {};
    }
  })();
  const [phone, setPhone] = useState<string>(savedSession.phone || '');
  const [pin, setPin] = useState<string>(savedSession.pin || '');
  // A new student can type a name at sign-in (optional). It is kept on this device only until their first order saves a profile.
  const [localName, setLocalName] = useState<string>(savedSession.name || '');
  const [introPhone, setIntroPhone] = useState<string>(savedSession.intro || '');
  const [customerLoaded, setCustomerLoaded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyOrders, setHistoryOrders] = useState<OrderRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);

  // Cart State
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [customRequest, setCustomRequest] = useState<string>('');

  // Product requests: ids kept on this device; each is followed live until priced
  const [requestIds, setRequestIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('roomly_requests') || '[]').slice(0, 20);
    } catch (e) {
      return [];
    }
  });
  const [requests, setRequests] = useState<Record<string, any>>({});
  const [requestPrefill, setRequestPrefill] = useState('');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const holiday = useHoliday();
  // Three carts: inside (runner), outside store items, outside cooked food and drinks
  const [cartKind, setCartKind] = useState<CartKind>('inside');

  // Food Customizer Bottom Sheet
  const [customizingFood, setCustomizingFood] = useState<Product | null>(null);

  // Order Tracking State
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const [isTrackerOpen, setIsTrackerOpen] = useState(false);
  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>([]);

  // Dark mode effect
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('roomly_dark_mode', 'true');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('roomly_dark_mode', 'false');
    }
  }, [darkMode]);

  // Keep the theme state in step with toggles made on other screens
  useEffect(() => {
    const sync = () => setDarkMode(document.documentElement.classList.contains('dark'));
    window.addEventListener('roomly-theme', sync);
    return () => window.removeEventListener('roomly-theme', sync);
  }, []);

  // Remember the last screen (the staff link or switch), so staff reopen straight into their work screen
  useEffect(() => {
    try {
      localStorage.setItem('roomly_last_portal', currentPortal);
    } catch {
      /* storage blocked: start on the customer screen next time */
    }
  }, [currentPortal]);

  // Sync hash routing
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.toLowerCase();
      setJoinOpen(hash === '#join');
      if (hash === '#join') setCurrentPortal('customer');
      else if (hash.includes('admin')) setCurrentPortal('admin');
      else if (hash.includes('operator')) setCurrentPortal('operator');
      else if (hash.includes('runner')) setCurrentPortal('runner');
      else setCurrentPortal('customer');
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleSelectPortal = (portal: PortalMode) => {
    setCurrentPortal(portal);
    window.location.hash = portal === 'customer' ? '' : portal;
  };

  // Fetch initial catalog data
  const refreshCatalog = async () => {
    const [cats, prods] = await Promise.all([getCategories(), getProducts()]);
    setCategories(cats);
    setProducts(prods);
  };

  useEffect(() => {
    refreshCatalog();
  }, []);

  // Look up customer when valid phone number is entered
  useEffect(() => {
    setCustomerLoaded(false);
    if (isValidNigerianPhone(phone)) {
      let stale = false;
      getCustomerByPhone(phone, pin).then((cust) => {
        if (stale) return;
        setCustomer(cust);
        setCustomerLoaded(true);
      });
      return () => {
        stale = true;
      };
    }
    setCustomer(null);
  }, [phone, pin]);

  // Save the login on this device once the PIN is confirmed
  useEffect(() => {
    if (customer && !customer.wrongPin && isValidPin(pin) && phone) {
      try {
        localStorage.setItem('roomly_customer', JSON.stringify({ phone, pin, name: localName, intro: introPhone }));
      } catch (e) {
        /* ignore */
      }
    }
  }, [customer, pin, phone, localName, introPhone]);

  // "Continue" for a new number: remember the phone, PIN and optional name on this device
  const handleContinueNew = () => {
    const nm = localName.trim();
    setLocalName(nm);
    setIntroPhone(phone);
    try {
      localStorage.setItem('roomly_customer', JSON.stringify({ phone, pin, name: nm, intro: phone }));
    } catch (e) {
      /* ignore */
    }
  };

  const handleSignOut = () => {
    try {
      localStorage.removeItem('roomly_customer');
    } catch (e) {
      /* ignore */
    }
    setPhone('');
    setPin('');
    setLocalName('');
    setIntroPhone('');
    setCustomer(null);
    setHistoryOrders([]);
  };

  // "Active Orders & History": one screen that replaces My orders and Track
  const handleOpenHistory = async () => {
    setIsTrackerOpen(false);
    setHistoryOpen(true);
    if (!isValidNigerianPhone(phone) || !isValidPin(pin)) return;
    setHistoryLoading(true);
    setHistoryOrders(await getMyOrders(phone, pin));
    setHistoryLoading(false);
  };

  // Each step of an order (packaging, on its way, delivered): a sound and a phone notification if allowed
  const stageSeen = useRef<Record<string, string>>({});
  const announceStage = (o: OrderRecord) => {
    const st = orderStageOf(o);
    const before = stageSeen.current[o.id];
    stageSeen.current[o.id] = st;
    if (!before || before === st) return;
    const outside = o.cart === 'store' || o.cart === 'food';
    const msg =
      st === 'packaging'
        ? 'Payment confirmed. Your order is being packaged.'
        : st === 'onway'
        ? outside
          ? 'Your order is on its way to the gate. It will be there in under 15 minutes.'
          : 'Your order is on its way to you.'
        : st === 'delivered'
        ? outside
          ? 'Your order should be at the school gate now. Please collect it.'
          : 'Your order has been delivered. Enjoy!'
        : '';
    if (!msg) return;
    playChime('chat');
    notify('Roomly', msg, 'roomly-order-' + o.id);
  };
  // One live order changed: update it everywhere it is shown
  const applyLiveOrder = (o: OrderRecord) => {
    announceStage(o);
    setRecentOrders((prev) => prev.map((r) => (r.id === o.id ? o : r)));
    setHistoryOrders((prev) => prev.map((r) => (r.id === o.id ? o : r)));
  };

  // An order still waiting for payment comes back after a refresh: the app can reload while the student is in their bank app
  useEffect(() => {
    const id = pendingOrderId();
    if (!id) return;
    let live = true;
    getOrderById(id).then((o: any) => {
      if (!live) return;
      if (o && isPayableOrder(o)) {
        setActiveOrder(o as OrderRecord);
        setIsTrackerOpen(true);
      } else {
        forgetPendingOrder();
      }
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (activeOrder && !isPayableOrder(activeOrder) && pendingOrderId() === activeOrder.id) forgetPendingOrder();
  }, [activeOrder]);

  // Live updates for the order the customer is tracking
  useEffect(() => {
    if (!activeOrder?.id) return;
    return subscribeOrder(activeOrder.id, (o: any) => {
      setActiveOrder(o as OrderRecord);
      applyLiveOrder(o as OrderRecord);
    });
  }, [activeOrder?.id]);

  // Store open/closed changes made by the admin
  useEffect(() => {
    const h = () => setStoreStatus(getStoreStatus());
    window.addEventListener('roomly-settings', h);
    return () => window.removeEventListener('roomly-settings', h);
  }, []);

  // ---------- Saved carts (on this phone): one for guests, one per signed-in number ----------
  const cartOwner =
    customer && customer.name && !customer.wrongPin && isValidNigerianPhone(phone) && isValidPin(pin) ? `u_${customer.phone || phone}` : 'guest';
  const [loadedOwner, setLoadedOwner] = useState('');
  const readCart = (owner: string): CartItem[] => {
    try {
      const v = JSON.parse(localStorage.getItem(`roomly_cart_${owner}`) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  };
  const writeCart = (owner: string, items: CartItem[]) => {
    try {
      if (items.length) localStorage.setItem(`roomly_cart_${owner}`, JSON.stringify(items));
      else localStorage.removeItem(`roomly_cart_${owner}`);
    } catch (e) {
      /* storage blocked: the cart still works for this visit */
    }
  };
  const mergeCarts = (a: CartItem[], b: CartItem[]) => {
    const out = [...a];
    b.forEach((it) => {
      const same = out.findIndex((x) => x.id === it.id && !it.isFood);
      if (same >= 0) {
        const q = out[same].quantity + it.quantity;
        out[same] = { ...out[same], quantity: q, totalPrice: q * out[same].unitPrice };
      } else out.push(it);
    });
    return out;
  };
  // Switch carts when someone signs in or out
  useEffect(() => {
    if (loadedOwner === cartOwner) return;
    if (!loadedOwner) {
      setCartItems(readCart(cartOwner));
    } else if (loadedOwner === 'guest') {
      // Guest signed in: what they picked joins their account cart
      setCartItems((prev) => mergeCarts(readCart(cartOwner), prev));
      writeCart('guest', []);
    } else {
      // Signed out: their cart stays saved under their number
      setCartItems(readCart(cartOwner));
    }
    setLoadedOwner(cartOwner);
  }, [cartOwner, loadedOwner]);
  // Save every change for the current owner
  useEffect(() => {
    if (loadedOwner && loadedOwner === cartOwner) writeCart(cartOwner, cartItems);
  }, [cartItems, cartOwner, loadedOwner]);
  // Signed-in students: a short cart summary also goes to their profile (a few seconds after the
  // last change), so admin can see carts left without an order
  const lastCloudCart = useRef('');
  useEffect(() => {
    if (cartOwner === 'guest' || loadedOwner !== cartOwner) return;
    const sig = JSON.stringify(cartItems.map((it) => [it.id, it.quantity]));
    if (sig === lastCloudCart.current) return;
    const t = window.setTimeout(() => {
      lastCloudCart.current = sig;
      saveCustomerCart(customer?.phone || phone, pin, cartItems);
    }, 5000);
    return () => window.clearTimeout(t);
  }, [cartItems, cartOwner, loadedOwner]);
  // Signed-in students: note when they open the app (admin sees it on completed outside orders)
  useEffect(() => {
    if (!phone || !pin) return;
    const stamp = () => {
      if (document.visibilityState === 'visible') touchCustomerSeen(phone, pin);
    };
    stamp();
    document.addEventListener('visibilitychange', stamp);
    return () => document.removeEventListener('visibilitychange', stamp);
  }, [phone, pin]);
  // Today's prices: a saved cart follows the current store price; deleted products drop out
  useEffect(() => {
    if (!products.length) return;
    const byId = new Map(products.map((p) => [p.id, p]));
    setCartItems((prev) => {
      let changed = false;
      const next = prev
        .filter((it) => {
          if (it.pendingQuote || it.requestId || byId.has(it.productId)) return true;
          changed = true;
          return false;
        })
        .map((it) => {
          const p = byId.get(it.productId);
          if (!p || it.pendingQuote) return it;
          let unit = p.price;
          if (it.isFood && (it.plates !== undefined || it.extras?.length)) {
            const opts = [...(p.extras || []), ...(p.choices || []).map((c) => ({ ...c, id: `choice-${c.id}` }))];
            const extras = (it.extras || []).map((e) => ({ ...e, price: opts.find((f) => f.id === e.id)?.price ?? e.price }));
            unit = (it.plates || 0) * p.price + extras.reduce((sum, e) => sum + e.price * (e.quantity || 0), 0);
            if (unit === it.unitPrice) return it;
            changed = true;
            return { ...it, extras, unitPrice: unit, totalPrice: unit * it.quantity };
          }
          if (unit === it.unitPrice) return it;
          changed = true;
          return { ...it, unitPrice: unit, totalPrice: unit * it.quantity };
        });
      return changed ? next : prev;
    });
  }, [products, loadedOwner]);

  // "Goes well with": which product's suggestions are showing (and a counter so each add restarts the timer)
  const [pairFor, setPairFor] = useState<{ id: string; n: number } | null>(null);
  const showPairs = (p?: Product | null) => {
    if (p && (p.pairsWith || []).length) setPairFor((cur) => ({ id: p.id, n: (cur?.n || 0) + 1 }));
  };
  useEffect(() => {
    if (!pairFor) return;
    const t = window.setTimeout(() => setPairFor(null), 12000);
    return () => window.clearTimeout(t);
  }, [pairFor]);

  // Sections that haven't started yet: items go in the cart with no message; the home notices and checkout say when it starts.
  const startsAtFor = (kind: CartKind): number =>
    kind === 'inside' ? (clockMs < INSIDE_LAUNCH_MS ? INSIDE_LAUNCH_MS : 0) : kind === 'store' ? (storeLocked ? storeOpensMs : 0) : 0;
  // Cart operations
  const [basketOpen, setBasketOpen] = useState(false);
  // The basket quantity replaces what is already in the store cart, so nothing doubles
  const orderBasket = (quantities: Record<string, number>) => {
    setCartItems((prev) => [
      ...prev.filter((i) => i.isFood || quantities[i.productId] === undefined),
      ...products
        .filter((p) => (quantities[p.id] || 0) > 0)
        .map((p) => ({
          ...(prev.find((i) => i.productId === p.id && !i.isFood) || { id: `${p.id}-simple`, productId: p.id, name: p.name, imageUrl: p.imageUrl, emoji: p.emoji, source: p.source }),
          unitPrice: p.price,
          quantity: quantities[p.id],
          totalPrice: p.price * quantities[p.id],
        } as CartItem)),
    ]);
    setBasketOpen(false);
    setCartKind('store');
    setIsCartOpen(true);
  };

  const handleAddSimpleProduct = (product: Product) => {
    addSimpleToCart(product);
    showPairs(product);
  };
  const addSimpleToCart = (product: Product) => {
    setCartItems((prev) => {
      const existing = prev.find((i) => i.productId === product.id && !i.isFood);
      if (existing) {
        return prev.map((item) =>
          item.id === existing.id
            ? {
                ...item,
                quantity: item.quantity + 1,
                totalPrice: (item.quantity + 1) * item.unitPrice,
              }
            : item
        );
      }
      const newItem: CartItem = {
        id: `${product.id}-simple`,
        productId: product.id,
        name: product.name,
        unitPrice: product.price,
        quantity: 1,
        totalPrice: product.price,
        imageUrl: product.imageUrl,
        emoji: product.emoji,
        source: product.source,
        isFood: false,
      };
      return [...prev, newItem];
    });
  };

  const handleRemoveSimpleProduct = (productId: string) => {
    setCartItems((prev) => {
      const existing = prev.find((i) => i.productId === productId && !i.isFood);
      if (!existing) return prev;
      if (existing.quantity <= 1) {
        return prev.filter((i) => i.id !== existing.id);
      }
      return prev.map((item) =>
        item.id === existing.id
          ? {
              ...item,
              quantity: item.quantity - 1,
              totalPrice: (item.quantity - 1) * item.unitPrice,
            }
          : item
      );
    });
  };

  const handleAddCustomizedFood = (foodItem: CartItem) => {
    // Keep the product's source so outside food reaches the food operator
    const source = foodItem.source ?? customizingFood?.source;
    setCartItems((prev) => [...prev, source ? { ...foodItem, source } : foodItem]);
    showPairs(products.find((p) => p.id === foodItem.productId));
  };

  const handleUpdateCartQuantity = (cartItemId: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.id === cartItemId) {
            const newQty = item.quantity + delta;
            if (newQty <= 0) return null;
            return {
              ...item,
              quantity: newQty,
              totalPrice: newQty * item.unitPrice,
            };
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveCartItem = (cartItemId: string) => {
    setCartItems((prev) => prev.filter((i) => i.id !== cartItemId));
  };

  // Reorder / Load Last Order into cart
  const handleQuickReorder = (items: CartItem[]) => {
    setCartItems(
      items.map((item) => ({
        ...item,
        id: `${item.productId}-${Date.now()}-${Math.random()}`,
      }))
    );
    openCart();
  };

  // ---------- Product requests ----------
  useEffect(() => {
    try {
      localStorage.setItem('roomly_requests', JSON.stringify(requestIds.slice(0, 20)));
    } catch (e) {
      /* ignore */
    }
    const subs = requestIds.map((id) => subscribeProductRequest(id, (r: any) => setRequests((prev) => ({ ...prev, [id]: r }))));
    return () => subs.forEach((u) => u());
  }, [requestIds.join('|')]);

  const sideSource = (side: RequestSide) => (side === 'store' ? 'outside' : side === 'food' ? 'food' : 'school') as CartItem['source'];

  const handleSubmitRequest = async (side: RequestSide, items: RequestItemInput[], note: string, addToCart: boolean, contactPhone = '') => {
    const id = await createProductRequest({
      side,
      items,
      note,
      category: selectedFilter !== 'All' ? selectedFilter : '',
      phone: phone || contactPhone,
      name: customer?.name || '',
    });
    setRequestIds((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 20));
    if (addToCart) {
      // Placeholders: the cart cannot be checked out until the price comes back
      setCartItems((prev) => [
        ...prev,
        ...items.map((it, i) => ({
          id: `req-${id}-${i}`,
          productId: `req:${id}:${i}`,
          name: it.name.trim(),
          unitPrice: 0,
          quantity: 1,
          totalPrice: 0,
          imageUrl: it.photoUrl || '',
          emoji: '🛍️',
          source: sideSource(side),
          isFood: false,
          pendingQuote: true,
          requestId: id,
          requestIdx: i,
          requestAt: new Date().toISOString(),
        })) as CartItem[],
      ]);
    }
  };

  const handleAddQuoteToCart = (r: any) => {
    const side = r.side as RequestSide;
    setCartItems((prev) => [
      ...prev.filter((i) => i.requestId !== r.id),
      ...r.quotes
        .map((q: any, i: number) =>
          q.available
            ? {
                id: `req-${r.id}-${i}`,
                productId: q.productId,
                name: q.name,
                unitPrice: q.price,
                quantity: 1,
                totalPrice: q.price,
                imageUrl: r.items[i]?.photoUrl || '',
                emoji: '🛍️',
                source: sideSource(side),
                isFood: false,
                requestId: r.id,
                requestIdx: i,
              }
            : null
        )
        .filter(Boolean),
    ]);
    openCart();
  };

  // A price came back: tell the student (phone notification if allowed, plus a banner here)
  const [priceReady, setPriceReady] = useState('');
  const requestStatus = useRef<Record<string, string>>({});
  useEffect(() => {
    Object.entries(requests).forEach(([id, r]: [string, any]) => {
      if (!r) return;
      const before = requestStatus.current[id];
      requestStatus.current[id] = r.status;
      // A reply that came while Roomly was closed: shown once when the student comes back
      const fresh = before === 'open' || (before === undefined && replyUnseen(id, r));
      if (fresh && r.status !== 'open') markReplySeen(id);
      if (fresh && r.status === 'quoted') {
        const names = (r.quotes || []).filter((q: any) => q.available).map((q: any) => q.name);
        const text = r.reply
          ? String(r.reply)
          : names.length
            ? `${names.slice(0, 2).join(', ')}${names.length > 2 ? ' and more' : ''} priced and saved in your cart. You can check out now.`
            : 'Sorry, your requested item is not available right now.';
        setPriceReady(text);
        playChime('chat');
        notify('Your price is ready', text, 'roomly-price-' + id);
      }
      // Already in the store: the request is closed and the student is pointed to the product
      if (fresh && r.status === 'closed' && r.closedReason !== 'dismissed') {
        const names = (r.items || []).map((q: any) => q.name).filter(Boolean);
        const text = `${names.slice(0, 2).join(', ') || 'Your item'} is already in the store. Search for it to add it to your cart.`;
        setPriceReady(text);
        playChime('chat');
        notify('Already in the store', text, 'roomly-price-' + id);
      }
    });
  }, [requests]);

  // When a price comes back, fill it into the waiting cart items (or drop items that are not available)
  useEffect(() => {
    setCartItems((prev) => {
      let changed = false;
      const next = prev
        .map((i) => {
          if (!i.pendingQuote || !i.requestId) return i;
          const r = requests[i.requestId];
          // Closed because it's already in the store: the waiting item leaves the cart so checkout isn't blocked
          if (r && r.status === 'closed') {
            changed = true;
            return null;
          }
          // Moved to another side (e.g. food to store): the waiting item follows it to that cart
          if (r && r.status === 'open' && sideSource(r.side) !== i.source) {
            changed = true;
            return { ...i, source: sideSource(r.side) };
          }
          if (!r || r.status !== 'quoted') return i;
          changed = true;
          const q = r.quotes?.[i.requestIdx ?? -1];
          if (!q || !q.available) return null;
          return { ...i, productId: q.productId, unitPrice: q.price, totalPrice: q.price * i.quantity, pendingQuote: false };
        })
        .filter(Boolean) as CartItem[];
      return changed ? next : prev;
    });
  }, [requests]);

  // Place Order flow
  const handlePlaceOrder = async (orderPayload: any) => {
    if (customer?.wrongPin) {
      window.alert('This phone number is already registered. Enter your PIN in the checkout form, or ask Roomly on WhatsApp to reset it.');
      return;
    }
    if (!isValidPin(pin)) {
      window.alert('Please create your 4-digit PIN in the checkout form. It saves your details for next time.');
      return;
    }
    try {
      const order = await createOrder({ ...orderPayload, pin });
      const newOrder = order as OrderRecord;
      setActiveOrder(newOrder);
      setRecentOrders((prev) => [newOrder, ...prev]);
      rememberPendingOrder(newOrder.id);

      // Only the cart that was checked out is emptied; the other carts stay
      const placed: CartKind = orderPayload.cart || 'inside';

      // Remember this order's side and category so the app opens there next time.
      // Inside: Food only when every item in the cart was food, otherwise Store Items.
      try {
        const placedItems = cartItems.filter((i) => cartOf(i) === placed);
        const insideAllFood = placedItems.length > 0 && placedItems.every((i) => i.isFood);
        const shop =
          placed === 'store'
            ? { side: 'outside', tab: 'store' }
            : placed === 'food'
              ? { side: 'outside', tab: 'food' }
              : { side: 'inside', tab: insideAllFood ? 'food' : 'store' };
        localStorage.setItem('roomly_last_shop', JSON.stringify(shop));
      } catch {
        // Storage blocked (private browsing): the app just opens on the normal default
      }

      setCartItems((prev) => prev.filter((i) => cartOf(i) !== placed));
      if (placed === 'inside') setCustomRequest('');
      setIsCartOpen(false);

      if (orderPayload.phone) {
        const updatedCust = await getCustomerByPhone(orderPayload.phone, pin);
        setCustomer(updatedCust);
      }

      setIsTrackerOpen(true);
    } catch (err: any) {
      console.error('Order creation error:', err);
      window.alert(err?.message || 'Could not place your order. Check your connection and try again.');
    }
  };

  // Cart sizes, and which cart opens: the side being browsed, else the first cart with items
  const cartCounts = useMemo(() => {
    const c: Record<CartKind, number> = { inside: customRequest ? 1 : 0, store: 0, food: 0 };
    cartItems.forEach((i) => (c[cartOf(i)] += i.quantity));
    return c;
  }, [cartItems, customRequest]);
  const openCart = () => {
    const preferred: CartKind[] = sourceMode === 'outside' ? ['store', 'food', 'inside'] : ['inside', 'store', 'food'];
    setCartKind(preferred.find((k) => cartCounts[k] > 0) || preferred[0]);
    setIsCartOpen(true);
  };

  // Advance Status Demo Handler
  const handleAdvanceStatus = async (orderId: string) => {
    const rawUpdated = await advanceOrderStatus(orderId);
    const updated = rawUpdated as OrderRecord | null;
    if (updated) {
      if (activeOrder?.id === orderId) {
        setActiveOrder(updated);
      }
      setRecentOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));

      if (updated.status === 'Delivered' && customer?.phone === updated.phone) {
        const refreshed = await getCustomerByPhone(updated.phone, pin);
        setCustomer(refreshed);
      }
    }
    return updated;
  };

  // Items count & subtotal calculation
  const totalItemsCount = useMemo(() => {
    return cartItems.reduce((acc, item) => acc + item.quantity, 0);
  }, [cartItems]);

  const totalItemsPrice = useMemo(() => {
    return cartItems.reduce((acc, item) => acc + item.totalPrice, 0);
  }, [cartItems]);

  // Product quantity lookup map
  const productQuantityMap = useMemo(() => {
    const map: Record<string, number> = {};
    cartItems.forEach((item) => {
      if (!item.isFood) {
        map[item.productId] = (map[item.productId] || 0) + item.quantity;
      }
    });
    return map;
  }, [cartItems]);

  // Food dishes in the cart that the batch now cooking doesn't make (added before the lunch batch closed)
  const offMenuFoodIds = useMemo(
    () =>
      cartItems
        .filter((i) => cartOf(i) === 'food' && !i.pendingQuote)
        .filter((i) => {
          const p = products.find((x) => x.id === i.productId);
          return p && p.source === 'food' && !onFoodMenu(p, foodBatchNow);
        })
        .map((i) => i.id),
    [cartItems, products, foodBatchNow]
  );
  // Products on the chosen side (inside or outside school)
  const sideProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.isAvailable !== false && // out-of-stock items are hidden from students
          (sourceMode === 'outside' ? isOutsideSource(p.source) : !isOutsideSource(p.source)) &&
          (p.source !== 'food' || onFoodMenu(p, foodBatchNow))
      ),
    [products, sourceMode, foodBatchNow]
  );

  // Quick filters inside a category, taken from the products' own categories (Drinks, Toiletries...)
  const groupFilters = useMemo(() => {
    if (selectedTab === 'Request' || selectedTab === 'hub') return [];
    // Every category of this store always shows (even empty), in the store's standard order.
    // Products without a category, or with another store's category, show under All only.
    if (sourceMode === 'inside') {
      // Inside: Store Items gets the inside categories; the Cooked Food tab needs none
      if (selectedTab === 'food') return [];
      return categoriesForStore(categories, 'inside')
        .map((c) => c.name)
        .filter((n) => n.toLowerCase() !== 'food');
    }
    return categoriesForStore(categories, selectedTab === 'food' ? 'food' : 'store').map((c) => c.name);
  }, [categories, selectedTab, sourceMode]);

  // Search first; otherwise the chosen category and filter
  const filteredProducts = useMemo(() => {
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      // A word that STARTS with what was typed ("oil" finds Power Oil, not Toiletries or Boiled)
      const wordStart = new RegExp('(^|[^a-z0-9])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      // 0 = a word in the name starts with it, 1 = the name contains it, 2 = a word in the category or description starts with it
      const scoreOf = (p: Product) => {
        const name = String(p.name || '').toLowerCase();
        if (wordStart.test(name)) return 0;
        if (name.includes(q)) return 1;
        if (
          wordStart.test(String(p.category || '').toLowerCase()) ||
          wordStart.test(String(p.subcategory || '').toLowerCase()) ||
          (p.description && wordStart.test(p.description.toLowerCase()))
        ) {
          return 2;
        }
        return -1;
      };
      return sideProducts
        .map((p, i) => ({ p, i, s: scoreOf(p) }))
        .filter((x) => x.s >= 0)
        .sort((a, b) => a.s - b.s || a.i - b.i)
        .map((x) => x.p);
    }
    if (selectedTab === 'Request' || selectedTab === 'hub') return [];
    let list = sideProducts.filter((p) => shopGroupOf(p) === selectedTab);
    if (selectedFilter !== 'All') list = list.filter((p) => p.category.toLowerCase() === selectedFilter.toLowerCase());
    // Cooked food: Rice Meals, then Swallow & Soup, then the other dishes (menu order), drinks last.
    // Within a category the order stays as it is.
    if (selectedTab === 'food') {
      const order = ['rice meals', 'swallow & soup', 'beans, yam & plantain', 'pasta & noodles', 'local specials', 'small chops & snacks'];
      const rank = (p: Product) => {
        if (!p.isFood) return 100; // drinks and other add-ons
        const i = order.indexOf(String(p.category || '').toLowerCase());
        return i < 0 ? 50 : i; // a dish in another category comes after the known ones
      };
      list = list.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).map((x) => x.p);
    }
    return list;
  }, [sideProducts, selectedTab, selectedFilter, searchQuery]);

  // Only 10 items load at a time; Show more loads the next 10
  useEffect(() => {
    setVisibleCount(ITEMS_PER_PAGE);
  }, [sourceMode, selectedTab, selectedFilter, searchQuery]);
  const visibleProducts = filteredProducts.slice(0, visibleCount);

  // Orders for the Active Orders & History screen: paid ones (or pay on delivery), plus an unpaid order that can still be paid
  // (the one just placed, or one the student can find again after a refresh)
  const screenOrders = useMemo(() => {
    const byId = new Map<string, OrderRecord>();
    [...historyOrders, ...recentOrders].forEach((o) => byId.set(o.id, o));
    if (activeOrder) byId.set(activeOrder.id, activeOrder);
    return Array.from(byId.values())
      .filter((o) => o.paymentStatus !== 'unpaid' || o.id === activeOrder?.id || isPayableOrder(o))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      // History keeps the latest 20 paid orders; orders still in progress or waiting for payment always show
      .reduce<{ list: OrderRecord[]; paid: number }>(
        (acc, o) => {
          const isPaid = o.paymentStatus !== 'unpaid';
          if (!isPaid || acc.paid < 20 || isActiveOrder(o)) acc.list.push(o);
          if (isPaid) acc.paid += 1;
          return acc;
        },
        { list: [], paid: 0 }
      ).list;
  }, [historyOrders, recentOrders, activeOrder]);
  const activeOrderCount = screenOrders.filter((o) => isActiveOrder(o)).length;

  // Live updates for every active order (not only the one open), so each step shows the moment it happens
  const liveIds = screenOrders
    .filter((o) => o.paymentStatus !== 'unpaid' && isActiveOrder(o) && o.id !== activeOrder?.id)
    .map((o) => o.id)
    .slice(0, 8)
    .join('|');
  useEffect(() => {
    if (!liveIds) return;
    const subs = liveIds.split('|').map((id) => subscribeOrder(id, (o: any) => o && applyLiveOrder(o as OrderRecord)));
    return () => subs.forEach((u: any) => typeof u === 'function' && u());
  }, [liveIds]);

  // The 15-minute gate countdown ends without any change to the order, so check the steps every 30 seconds
  const screenRef = useRef<OrderRecord[]>([]);
  screenRef.current = screenOrders;
  useEffect(() => {
    screenRef.current.forEach((o) => (stageSeen.current[o.id] = stageSeen.current[o.id] || orderStageOf(o)));
    const id = window.setInterval(() => screenRef.current.forEach((o) => announceStage(o)), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Hero greeting: guests, signed-in students without a finished order, and returning students
  const signedInCustomer =
    (Boolean(customer?.name) || (introPhone !== '' && introPhone === phone)) &&
    !customer?.wrongPin &&
    isValidNigerianPhone(phone) &&
    isValidPin(pin);
  useEffect(() => {
    if (signedInCustomer) setSignInOpen(false);
  }, [signedInCustomer]);
  // Greeting name: what they asked to be called, else the first word of their name
  const firstName = String((customer as any)?.callName || '').trim() || String(customer?.name || localName || '').trim().split(/\s+/)[0] || '';
  const hasCompletedOrder =
    signedInCustomer &&
    ((customer?.deliveredOrdersCount || 0) > 0 || screenOrders.some((o) => o.status === 'Delivered' && o.paymentStatus !== 'unpaid'));
  // The chip next to the greeting: the food batch (the most ordered section), from the vendors actually cooking
  const foodLive = useMemo(() => {
    const now = new Date(clockMs);
    const b = getOutsideChoices('food', now).batch;
    if (!b) return { text: 'Food: back soon', open: false };
    const name = b.id === 'midday' ? 'Lunch' : 'Dinner';
    if (dayWord(b.date, now) === 'today') return { text: `${name}: order till ${timeLabelFull(b.startMin)}`, open: true };
    return { text: `Food closed. Next: ${name.toLowerCase()} ${dayWord(b.date, now).replace(/^on /, '')}`, open: false };
  }, [clockMs, batchTick]);
  // The last paid order, for the "order again" strip
  const lastPaidOrder = useMemo(
    () => screenOrders.find((o) => o.paymentStatus !== 'unpaid' && o.status !== 'Cancelled' && (o.items || []).length > 0) || null,
    [screenOrders]
  );
  // Order again: the last order's items go back into their own cart at today's prices (other carts are kept)
  const handleReorderOrder = (o: OrderRecord) => {
    const kind: CartKind = o.cart === 'food' ? 'food' : o.cart === 'store' ? 'store' : 'inside';
    const fresh = (o.items || [])
      .map((item: any) => {
        const p = products.find((x) => x.id === item.productId);
        if (!p || p.isAvailable === false) return null;
        const unit = item.isFood ? item.unitPrice : p.price;
        return { ...item, unitPrice: unit, totalPrice: unit * item.quantity, id: `${item.productId}-${Date.now()}-${Math.random()}` };
      })
      .filter(Boolean) as CartItem[];
    if (!fresh.length) {
      window.alert('The items from your last order are not available right now.');
      return;
    }
    setCartItems((cur) => [...cur.filter((i) => cartOf(i) !== kind), ...fresh]);
    setCartKind(kind);
    setIsCartOpen(true);
  };
  // "How Roomly works" shows until a student has completed 3 orders
  const completedCount = Math.max(
    customer?.deliveredOrdersCount || 0,
    screenOrders.filter((o) => o.status === 'Delivered' && o.paymentStatus !== 'unpaid').length
  );
  const showHowItWorks = !(signedInCustomer && completedCount >= 1);
  // Midnight to noon is morning (the banner keeps a night sky until 5am)
  const hour = new Date(clockMs).getHours();
  const dayPart = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const heroGreeting = "Hi there, we've got you covered.";

  // Home announcement: one at a time, set by the admin. A student can dismiss it.
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string>(() => {
    try {
      return localStorage.getItem('roomly_ann_dismissed') || '';
    } catch (e) {
      return '';
    }
  });
  useEffect(() => {
    const unsub = subscribeAnnouncement((a: Announcement | null) => setAnnouncement(a));
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);
  const liveAnnouncement =
    announcement && announcementActive(announcement) && announcementKey(announcement) !== dismissedKey ? announcement : null;
  const handleDismissAnnouncement = () => {
    if (!announcement) return;
    const k = announcementKey(announcement);
    setDismissedKey(k);
    try {
      localStorage.setItem('roomly_ann_dismissed', k);
    } catch (e) {
      /* ignore */
    }
  };
  const handleAnnouncementAction = (a: Announcement) => {
    const target = String(a.buttonTarget || '').trim();
    if (!target) return;
    if (a.buttonType === 'search') {
      setSearchQuery(target);
    } else if (a.buttonType === 'whatsapp') {
      const digits = target.replace(/[^\d]/g, '');
      if (digits) window.open(`https://wa.me/${digits}`, '_blank', 'noopener');
    } else if (/^https?:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener');
    }
  };

  // Signed-in students: load their order history once, for "Order again" and the greeting
  const historyLoadedFor = useRef('');
  useEffect(() => {
    if (!signedInCustomer) {
      historyLoadedFor.current = '';
      return;
    }
    if (historyLoadedFor.current === phone) return;
    historyLoadedFor.current = phone;
    getMyOrders(phone, pin)
      .then((list: OrderRecord[]) => setHistoryOrders(list))
      .catch(() => {
        historyLoadedFor.current = '';
      });
  }, [signedInCustomer, phone, pin]);

  // "Order again": their most-bought items on this side, from delivered orders
  const featured = useMemo(() => sideProducts.filter((p) => p.featured).slice(0, 10), [sideProducts]);
  const pairSource = pairFor ? products.find((p) => p.id === pairFor.id) : undefined;
  const pairItems = useMemo(() => {
    if (!pairSource) return [] as Product[];
    const byId = new Map(sideProducts.map((p) => [p.id, p])); // in stock and on this side only
    return (pairSource.pairsWith || []).map((id) => byId.get(id)).filter((p): p is Product => Boolean(p)).slice(0, 4);
  }, [pairSource, sideProducts]);
  const orderAgain = useMemo(() => {
    if (!signedInCustomer) return [] as Product[];
    const counts: Record<string, number> = {};
    screenOrders
      .filter((o) => o.status === 'Delivered')
      .forEach((o) => (o.items || []).forEach((i) => {
        if (!i.isFood && i.productId) counts[i.productId] = (counts[i.productId] || 0) + (i.quantity || 1);
      }));
    const byId = new Map(sideProducts.map((p) => [p.id, p]));
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => byId.get(id))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 6);
  }, [signedInCustomer, screenOrders, sideProducts]);

  // ---------- Reorder: the last delivered order, back in the cart at today's prices ----------
  const lastDelivered = useMemo(
    () => (signedInCustomer ? screenOrders.find((o) => o.status === 'Delivered' && (o.items || []).length > 0) || null : null),
    [signedInCustomer, screenOrders]
  );
  const [reorderNote, setReorderNote] = useState('');
  const handleReorderLast = () => {
    if (!lastDelivered) return;
    const byId = new Map(products.map((p) => [p.id, p]));
    const lines: CartItem[] = [];
    const dropped: string[] = [];
    (lastDelivered.items || []).forEach((it) => {
      const p = byId.get(it.productId);
      if (!p || p.isAvailable === false) {
        dropped.push(it.name);
        return;
      }
      if (!it.isFood) {
        // A plain item: today's price. If it is already in the cart, add to that line.
        lines.push({ ...it, id: `${p.id}-simple`, unitPrice: p.price, totalPrice: p.price * (it.quantity || 1) });
        return;
      }
      // A cooked dish: plates, the pick-one choice and each extra, all at today's prices. A choice or extra that is gone drops the dish.
      const plates = Number(it.plates ?? 1);
      let unit = plates * p.price;
      const extras: NonNullable<CartItem['extras']> = [];
      let ok = true;
      for (const e of it.extras || []) {
        if (String(e.id).startsWith('choice-')) {
          const c = (p.choices || []).find((x) => `choice-${x.id}` === e.id && !x.off);
          if (!c) {
            ok = false;
            break;
          }
          unit += c.price * plates;
          extras.push({ ...e, price: c.price, quantity: plates });
        } else {
          const x = (p.extras || []).find((y) => y.id === e.id && !y.off);
          if (!x) {
            ok = false;
            break;
          }
          const q = e.quantity || 1;
          unit += x.price * q;
          extras.push({ ...e, price: x.price, quantity: q });
        }
      }
      if (!ok) {
        dropped.push(it.name);
        return;
      }
      lines.push({ ...it, id: `${p.id}-p${plates}-re${Date.now()}-${lines.length}`, unitPrice: unit, totalPrice: unit * (it.quantity || 1), extras });
    });
    if (!lines.length) {
      setReorderNote('Nothing from your last order is available right now.');
      return;
    }
    setCartItems((prev) => {
      const next = [...prev];
      lines.forEach((l) => {
        const same = !l.isFood ? next.findIndex((x) => x.productId === l.productId && !x.isFood) : -1;
        if (same >= 0) {
          const q = next[same].quantity + l.quantity;
          next[same] = { ...next[same], quantity: q, totalPrice: q * next[same].unitPrice };
        } else {
          next.push(l);
        }
      });
      return next;
    });
    setReorderNote(dropped.length ? `Not added, no longer available: ${dropped.join(', ')}.` : '');
    // Open the cart the order belongs to (no checkout: they check the items and pick the batch)
    setCartKind(cartOf(lines[0]));
    setIsCartOpen(true);
  };
  const reorderSummary = useMemo(() => {
    const names = (lastDelivered?.items || []).map((i) => i.name);
    return names.length > 2 ? `${names.slice(0, 2).join(' + ')} + ${names.length - 2} more` : names.join(' + ');
  }, [lastDelivered]);

  // Drink add-on: when the cart has bread, pastries, biscuits, Indomie/noodles or cooked food but no drink,
  // the cart suggests up to 3 soft drinks from the same store (inside store, or the outside food vendor's menu).
  // Water doesn't count as a drink here.
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const catText = (p?: Product) => (p ? `${p.category || ''} ${p.subcategory || ''}` : '');
  const isSoftDrink = (p?: Product) => Boolean(p) && /soft drink|juice|malt|energy|drink/i.test(catText(p)) && !/water/i.test(`${p!.name} ${p!.subcategory || ''}`);
  const wantsDrink = (p?: Product, isFoodItem?: boolean) =>
    Boolean(isFoodItem) || /bread|pastr|bun|biscuit|snack|noodle|indomie/i.test(`${catText(p)} ${p?.name || ''}`);
  const suggestedDrinks = useMemo(() => {
    if (cartKind === 'store') return [];
    const inCart = cartItems.filter((i) => cartOf(i) === cartKind);
    const prods = inCart.map((i) => productById.get(i.productId));
    const hasDrink = inCart.some((i, k) => isSoftDrink(prods[k]) || /coke|pepsi|fanta|sprite|malt|juice|7up|mirinda/i.test(i.name));
    const wants = inCart.some((i, k) => !isSoftDrink(prods[k]) && wantsDrink(prods[k], i.isFood));
    if (hasDrink || !wants) return [];
    const src = cartKind === 'food' ? 'food' : 'school';
    const soft = (p: Product) => /soft drink/i.test(catText(p));
    const pool = products.filter((p) => p.isAvailable !== false && (p.source || 'school') === src && isSoftDrink(p));
    // Soft drinks first, then featured, then cheapest
    return pool
      .sort((a, b) => Number(soft(b)) - Number(soft(a)) || Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || a.price - b.price)
      .slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, cartItems, cartKind, productById]);

  // Tap a product: details and similar items
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);

  const handleToggleStoreHoursOverride = () => {
    const current = storeStatus.isOpen;
    const nextStatus = setStoreOverride(!current);
    setStoreStatus(nextStatus);
  };

  // RENDER PORTAL 1: DELIVERY RUNNER PORTAL
  if (currentPortal === 'runner') {
    return (
      <StaffGate role="runner" onBack={() => handleSelectPortal('customer')}>
      <AdminSwitcher current="runner" onSelect={handleSelectPortal} />
      <RunnerPortal
        onBackToCustomer={() => handleSelectPortal('customer')}
        onOrderUpdated={async () => {
          if (activeOrder) {
            const refreshed = await getOrderById(activeOrder.id);
            if (refreshed) setActiveOrder(refreshed);
          }
        }}
      />
      </StaffGate>
    );
  }

  // RENDER OPERATOR PORTAL (store and food operators)
  if (currentPortal === 'operator') {
    return (
      <StaffGate role="operator" onBack={() => handleSelectPortal('customer')}>
        <AdminSwitcher current="operator" onSelect={handleSelectPortal} />
        <OperatorPortal onBack={() => handleSelectPortal('customer')} />
      </StaffGate>
    );
  }

  // RENDER PORTAL 2: ADMIN PORTAL
  if (currentPortal === 'admin') {
    return (
      <StaffGate role="admin" onBack={() => handleSelectPortal('customer')}>
      <AdminSwitcher current="admin" onSelect={handleSelectPortal} />
      <AdminView
        onBackToStore={() => {
          handleSelectPortal('customer');
          refreshCatalog();
        }}
        onOrderUpdated={async () => {
          if (activeOrder) {
            const refreshed = await getOrderById(activeOrder.id);
            if (refreshed) setActiveOrder(refreshed);
          }
          refreshCatalog();
        }}
      />
      </StaffGate>
    );
  }

  // RUNNER SIGN-UP PAGE (yourlink/#join)
  if (joinOpen) {
    return (
      <BecomeRunner
        onBack={() => {
          window.location.hash = '';
          setJoinOpen(false);
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  // RENDER PORTAL 3: CUSTOMER STOREFRONT
  return (
    <div className="min-h-screen bg-[#e8efeb] dark:bg-slate-950 flex justify-center selection:bg-[#0e9f55]/20">
      <div className={`app-shell w-full max-w-[480px] bg-[#f4f8f6] dark:bg-slate-900 min-h-screen flex flex-col relative shadow-2xl border-x border-slate-200/60 dark:border-slate-800/60 ${totalItemsCount > 0 || customRequest || pairSource ? 'pb-36' : 'pb-6'}`}>
        <AdminSwitcher current="customer" onSelect={handleSelectPortal} />
        {DEMO && (
          <div className="sticky top-0 z-[60] flex justify-center pointer-events-none">
            <span className="mt-1 px-3 py-1 rounded-full bg-slate-900/85 dark:bg-white/90 text-white dark:text-slate-900 text-[11px] font-bold">
              Demo: nothing is really ordered
            </span>
          </div>
        )}
        {/* Header */}
        <Header
          currentPortal={currentPortal}
          onSelectPortal={handleSelectPortal}
          customer={customer}
          storeStatus={storeStatus}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((prev) => !prev)}
          onOpenTracker={handleOpenHistory}
          onToggleStoreHoursOverride={handleToggleStoreHoursOverride}
          activeOrderCount={activeOrderCount}
          signedIn={signedInCustomer}
          onSignOut={handleSignOut}
          onSignIn={() => setSignInOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        {settingsOpen && signedInCustomer && (
          <ProfileSettings
            phone={phone}
            callName={(customer as any)?.callName || ''}
            fullName={customer?.name || localName || ''}
            onClose={() => setSettingsOpen(false)}
            onSaved={(next) => {
              setPhone(next.phone);
              setPin(next.pin);
              // Reload the profile so the greeting and history follow the change
              getCustomerByPhone(next.phone, next.pin).then((c: any) => c && setCustomer(c));
            }}
          />
        )}

        {/* A requested price just came back */}
        {priceReady && (
          <div className="mx-4 mt-3 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-100 flex items-start justify-between gap-2">
            <span>
              <strong className="block">Your price is ready</strong>
              {priceReady}
            </span>
            <span className="shrink-0 flex flex-col items-end gap-1">
              <button type="button" onClick={() => { setPriceReady(''); openCart(); }} className="font-bold text-[#0e9f55] cursor-pointer">
                Open cart
              </button>
              <button type="button" onClick={() => setPriceReady('')} className="text-[11px] text-slate-500 cursor-pointer">
                Dismiss
              </button>
            </span>
          </div>
        )}

        {/* An order has just arrived: red bar, ring, and a WhatsApp line for any issue */}
        {signedInCustomer && <ArrivalBar orders={screenOrders} />}
        {signedInCustomer && <RankUpBar onOpenGames={(game?: string) => setGamesOpen({ game })} />}

        {/* Main Storefront Body */}
        <main className="px-3 py-4 space-y-4 flex-1">

          {/* Phone Number Input & Customer Recognition */}
          <div className="-mx-4 -mt-4 px-4 pt-5 pb-3 bg-gradient-to-b from-emerald-100/70 to-transparent dark:from-emerald-950/40">
            {!signedInCustomer ? (
              <GuestHero
                onSignIn={() => setSignInOpen(true)}
                dayPart={dayPart}
                nowMs={clockMs}
                storeOpensMs={storeOpensMs}
                onStart={() => window.setTimeout(() => document.getElementById(sectionOpen ? 'shop-sections' : 'home-choices')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)}
                onOpenSection={(side, tab) => {
                  setSourceMode(side);
                  setSelectedTab(tab);
                  setSelectedFilter('All');
                  openSection();
                }}
              />
            ) : (
              <HomeBanner
                caritasLine={sourceMode === 'inside' && clockMs >= INSIDE_LAUNCH_MS ? caritasLineFor(new Date(clockMs)) : ''}
                live={foodLive}
                onStart={() => window.setTimeout(() => document.getElementById(sectionOpen ? 'shop-sections' : 'home-choices')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)}
                dayPart={dayPart as 'Good morning' | 'Good afternoon' | 'Good evening'}
                name={firstName}
                isNew={!hasCompletedOrder}
                hasUsuals={orderAgain.length > 0}
                orders={screenOrders}
                announcement={liveAnnouncement}
                onOpenOrder={(o) => {
                  setActiveOrder(o);
                  setIsTrackerOpen(true);
                }}
                onOpenOrders={handleOpenHistory}
                phone={signedInCustomer ? phone : ''}
                onOpenGames={() => setGamesOpen({})}
                onAnnouncementAction={handleAnnouncementAction}
                onDismissAnnouncement={handleDismissAnnouncement}
              />
            )}
          </div>

          {/* Reorder: one tap puts the last delivered order back in the cart */}
          {signedInCustomer && !sectionOpen && lastDelivered && (
            <ReorderRow summary={reorderSummary} total={lastDelivered.subtotal || lastDelivered.totalAmount} note={reorderNote} onReorder={handleReorderLast} />
          )}

          {/* Trust strip: only for visitors who have not signed up */}

          {/* Choice screen: the first thing under the hero. A card opens that section below. */}
          {!sectionOpen && (
          <div id="home-choices" className="scroll-mt-16">
          {holiday.active && (
            <div className="mb-3">
              <HolidayCard text={holiday.text} />
            </div>
          )}
          <HomeQuickCards
            onBreak={holiday.active}
            beforeRows={
              restockOnHome() && basketItems(products).length > 0 ? (
                <RestockCard onOpen={() => setBasketOpen(true)} />
              ) : null
            }
            session={{ phone, pin }}
            onOpenGames={(game?: string) => setGamesOpen({ game })}
            onOpenContacts={() => setContactsOpen(true)}
            onOpenGuide={() => setGuideOpen(true)}
            storeOpensAtMs={storeLocked ? storeOpensMs : 0}
            products={products}
            showBehind={false}
            between={showHowItWorks ? <HowRoomlyWorks /> : null}
            afterGames={!signedInCustomer ? <InstallBanner variant="home" /> : null}
            onOpen={(t: QuickTarget, hubSection?: string) => {
              setSearchQuery('');
              setSelectedFilter('All');
              if (t === 'room') {
                setSourceMode('inside');
                setSelectedTab('store');
              } else if (t === 'hub') {
                // A hostel tile asks the Hub to open on its own tab (a new key re-reads it if the Hub is already open)
                setHubSection(hubSection || '');
                setHubKey((k) => k + 1);
                setSourceMode('inside');
                setSelectedTab('hub');
              } else {
                setSourceMode('outside');
                setSelectedTab(t === 'store' && storeLocked ? 'food' : t);
              }
              openSection();
            }}
          />
          </div>
          )}

          {/* No sign-in box on the home screen: new students give their details once, at checkout.
              Returning students on a new phone use "Sign in" in the header, which opens this popup. */}
          {signInOpen && !signedInCustomer && (
            <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-3 pt-20" onClick={() => setSignInOpen(false)}>
              <div className="w-full max-w-[460px] space-y-2" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between px-1">
                  <p className="text-sm font-bold text-white">Sign in</p>
                  <button type="button" onClick={() => setSignInOpen(false)} className="text-xs font-bold text-white/80 cursor-pointer">
                    Close
                  </button>
                </div>
                <PhoneLookupBar
                  phone={phone}
                  onPhoneChange={setPhone}
                  pin={pin}
                  onPinChange={setPin}
                  customer={customer}
                  onOpenHistory={handleOpenHistory}
                  onSignOut={handleSignOut}
                  isNewNumber={customerLoaded && !customer}
                  signInOnly
                  onCreateAccount={async (newName: string) => {
                    await ensureCustomerProfile(phone, pin, newName, '');
                    const created = await getCustomerByPhone(phone, pin);
                    if (!created || created.wrongPin || !created.name) throw new Error('Could not create your account. Check your connection and try again.');
                    setLocalName(newName);
                    setCustomer(created);
                    setCustomerLoaded(true);
                  }}
                />
              </div>
            </div>
          )}

          {sectionOpen && (
          <>
          {/* Section view: back to the choices, plus chips to jump to another section */}
          <div id="section-top" className="scroll-mt-16 flex items-center gap-2">
            <button
              type="button"
              onClick={closeSection}
              aria-label="Back to all sections"
              className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'food', label: 'Food', side: 'outside', tab: 'food' },
                  { id: 'store', label: 'Store items', side: 'outside', tab: 'store' },
                  { id: 'room', label: 'Canteen', side: 'inside', tab: 'store' },
                  { id: 'hub', label: 'Hostel Hub', side: 'inside', tab: 'hub' },
                ] as const
              ).map((c) => {
                const on =
                  c.id === 'room'
                    ? sourceMode === 'inside' && selectedTab !== 'hub'
                    : c.id === 'hub'
                    ? sourceMode === 'inside' && selectedTab === 'hub'
                    : sourceMode === 'outside' && (selectedTab === c.tab || (c.tab === 'store' && selectedTab === 'Request'));
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedFilter('All');
                      setSourceMode(c.side);
                      setSelectedTab(c.tab === 'store' && c.side === 'outside' && storeLocked ? 'food' : c.tab);
                    }}
                    className={`shrink-0 whitespace-nowrap h-10 px-4 rounded-full text-xs font-bold border cursor-pointer transition-colors ${
                      on
                        ? 'bg-[#0e9f55] border-[#0e9f55] text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Batch card first: it tells the student if they can still order */}
          {selectedTab !== 'hub' &&
            (holiday.active ? <HolidayCard text={holiday.text} /> : <DeliveryPromiseBanner mode={sourceMode} tab={lastGroup} storeOpensAtMs={storeLocked ? storeOpensMs : 0} />)}

          {/* Before inside delivery launches: say when it starts (Hostel Hub works already) */}
          {sourceMode === 'inside' && selectedTab !== 'hub' && clockMs < INSIDE_LAUNCH_MS && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
              <strong className="block">Delivery to your room starts {openDateText(INSIDE_LAUNCH_MS)}.</strong>
              You can add items to your cart now and check out from that day. Prices are still being updated and may change before then. Outside food is open today, delivered to the school gate.
            </div>
          )}
          {sourceMode === 'outside' && selectedTab === 'store' && storeLocked && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
              <strong className="block">Outside store delivery starts {openDateText(storeOpensMs)}.</strong>
              You can add items to your cart now and check out from that day. Prices are still being updated and may change before then.
            </div>
          )}

          {/* "My usuals" row removed: the last order strip above covers it */}

          {/* Store Items / Food toggle, then search, then category chips and request */}
          <div id="shop-sections" className="scroll-mt-20" />
          <CategoryNav
            hideTabs
            afterSearch={
              <>
                {!searchQuery && (
                  <FeaturedRow
                    items={featured}
                    qtyOf={(id) => productQuantityMap[id] || 0}
                    onAdd={(p) => (p.isFood ? setCustomizingFood(p) : handleAddSimpleProduct(p))}
                    onOpen={(p) => (p.isFood ? setCustomizingFood(p) : setDetailProduct(p))}
                  />
                )}
              </>
            }
            side={sourceMode}
            selected={selectedTab}
            onSelect={(t) => {
              setSelectedTab(t);
              setSearchQuery('');
            }}
            filters={groupFilters}
            selectedFilter={selectedFilter}
            onSelectFilter={setSelectedFilter}
            requestCount={customRequest ? 1 : 0}
            searching={Boolean(searchQuery)}
            searchSlot={<SearchBar query={searchQuery} onChange={setSearchQuery} />}
          >
          {/* Request Tab vs Product Grid */}
          {!searchQuery && selectedTab === 'hub' ? (
            <HostelHub
              key={hubKey}
              productNames={sideProducts.map((p) => p.name)}
              session={{ name: customer?.name || localName, phone, pin }}
              startHostel={customer?.building || ''}
              onOpenShop={(id: string) => setShopOpen({ id })}
              onListBusiness={(k: 'vendor' | 'service') => setListOpen(k)}
              onManageShop={editToken ? () => setEditOpen(true) : undefined}
              onVendorLink={(t: string) => {
                try {
                  localStorage.setItem('roomly_vendor_edit', t);
                } catch {
                  /* ignore */
                }
                setEditToken(t);
                setEditOpen(true);
              }}
              onGoStore={() => {
                setSelectedTab('store');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : !searchQuery && selectedTab === 'Request' ? (
            <RequestTab
              key={requestPrefill}
              defaultSide={sourceMode === 'inside' ? 'inside' : lastGroup}
              outside={sourceMode === 'outside'}
              initialName={requestPrefill}
              myRequests={requestIds.map((id) => requests[id]).filter(Boolean)}
              cartRequestIds={new Set(cartItems.map((i) => i.requestId || '').filter(Boolean))}
              onSubmit={handleSubmitRequest}
              knownPhone={phone}
              onAddQuoteToCart={handleAddQuoteToCart}
              storeOpensMs={storeLocked ? storeOpensMs : 0}
            />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {searchQuery
                      ? `Search: "${searchQuery}"`
                      : selectedTab === 'Request'
                      ? ''
                      : selectedFilter !== 'All'
                      ? `${sectionTitle(sourceMode, selectedTab)} › ${selectedFilter}`
                      : sectionTitle(sourceMode, selectedTab)}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'} available
                    {filteredProducts.length > visibleCount ? `, showing ${visibleCount}. Search to find any item fast.` : ''}
                  </p>
                  {selectedTab === 'food' && !searchQuery && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-[#0e9f55]">
                      <Info className="w-3.5 h-3.5 shrink-0" /> Optional: You can order proteins without the food.
                    </p>
                  )}
                </div>


              </div>

              {sourceMode === 'outside' && selectedTab === 'store' && !storeLocked && !searchQuery && basketItems(products).length > 0 && (
                <RestockCard onOpen={() => setBasketOpen(true)} />
              )}

              {filteredProducts.length === 0 ? (
                <div className="text-center py-10 px-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-400 text-xs space-y-3">
                  <p>{searchQuery ? `We don't have "${searchQuery}" yet.` : 'Nothing here yet. Tell us what you want and we will add it.'}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setRequestPrefill(searchQuery.trim());
                      setSearchQuery('');
                      setSelectedTab('Request');
                    }}
                    className="px-4 py-2 rounded-xl bg-[#0e9f55] text-white font-bold cursor-pointer"
                  >
                    Request a product
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {visibleProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        quantity={productQuantityMap[product.id] || 0}
                        onAdd={handleAddSimpleProduct}
                        onRemove={handleRemoveSimpleProduct}
                        onOpenFoodCustomizer={(prod) => setCustomizingFood(prod)}
                        onOpenDetails={setDetailProduct}
                        lockedLabel={undefined}
                      />
                    ))}
                  </div>
                  {filteredProducts.length > visibleCount && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount((n) => n + ITEMS_PER_PAGE)}
                      className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Show more ({filteredProducts.length - visibleCount} more)
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          </CategoryNav>
          </>
          )}


          {/* Bottom block: install bar, runner link and feedback, kept close together */}
          <div className="space-y-2">
          {/* Signed-in students: the install bar stays here on every visit until Roomly is installed */}
          {signedInCustomer && <InstallBanner variant="home" persistent />}
          {/* Earn from Roomly: referrals first, then the runner sign-up */}
          <p className="pt-1 text-xs font-bold text-slate-500 dark:text-slate-400">Earn from Roomly</p>
          <button
            type="button"
            onClick={() => (signedInCustomer ? window.dispatchEvent(new Event('roomly-open-credits')) : window.alert('Place your first order, then your referral link appears under Credits.'))}
            className="cursor-pointer w-full flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-left text-xs font-bold text-[#0b8044] dark:text-[#0e9f55]"
          >
            <span>Refer and earn ₦500 for every friend who orders</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
          <a
            href="#join"
            className="cursor-pointer w-full flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs font-bold text-[#0b8044] dark:text-[#0e9f55]"
          >
            <span>Earn ₦600 per delivery. Become a Roomly runner</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </a>
          {/* Feedback: a short form that lands in Admin > Feedback */}
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            className="cursor-pointer w-full flex items-center justify-center gap-2 py-3 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs font-bold text-[#0e9f55]"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Suggest a feature or send a complaint</span>
          </button>
          </div>
          {feedbackOpen && (
            <FeedbackBox
              onClose={() => setFeedbackOpen(false)}
              phone={signedInCustomer ? phone : ''}
              info={
                signedInCustomer && customer
                  ? {
                      name: customer.name,
                      hostel: [customer.building, customer.room].filter(Boolean).join(' '),
                      ordersCount: customer.ordersCount,
                      lastOrderId: screenOrders[0]?.id || '',
                    }
                  : {}
              }
              whatsAppNumber={STORE_CONFIG.feedbackWhatsApp}
            />
          )}
        </main>

        {/* Floating Cart Bar */}
        <FloatingCartBar
          totalItems={totalItemsCount}
          totalPrice={totalItemsPrice}
          hasCustomRequest={Boolean(customRequest)}
          onOpenCart={openCart}
        />

        {pairSource && !detailProduct && (
          <PairingsBar
            forName={pairSource.name}
            items={pairItems}
            qtyOf={(id) => productQuantityMap[id] || 0}
            onAdd={(p) => (p.isFood ? setCustomizingFood(p) : addSimpleToCart(p))}
            onClose={() => setPairFor(null)}
          />
        )}

        <ProductSheet
          product={detailProduct}
          pool={sideProducts}
          qtyOf={(id) => productQuantityMap[id] || 0}
          onAdd={handleAddSimpleProduct}
          onRemove={handleRemoveSimpleProduct}
          onOpen={setDetailProduct}
          onClose={() => setDetailProduct(null)}
        />

        {/* Food Customizer Bottom Sheet (with 0-plate support!) */}
        {basketOpen && <BasketSheet products={products} onClose={() => setBasketOpen(false)} onOrder={orderBasket} closedLabel={
          holiday.active || storeLocked
            ? (() => {
                const opens = holiday.active ? Number(holiday.h.returnAtMs) : storeOpensMs;
                return opens > clockMs
                  ? `Ordering opens ${new Date(opens).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' })}`
                  : 'Ordering is closed for now';
              })()
            : undefined
        } />}

        <FoodCustomizerSheet
          product={customizingFood}
          onClose={() => setCustomizingFood(null)}
          onAddToCart={handleAddCustomizedFood}
        />

        {/* Cart & Checkout Sheet (delivery fee, basket nudge, water add-on, no-cancellation check) */}
        <CartSheet
          holiday={holiday.active ? { text: holiday.text } : null}
          startsAtMs={startsAtFor(cartKind)}
          isOpen={isCartOpen}
          onClose={() => setIsCartOpen(false)}
          cart={cartKind}
          cartCounts={cartCounts}
          onSwitchCart={setCartKind}
          allItems={cartItems}
          suggestDrinks={suggestedDrinks}
          onSeeAllDrinks={() => {
            // Close the cart (it stays saved) and open the drinks list for this cart's store
            const food = cartKind === 'food';
            const drinksCat = categoriesForStore(categories, food ? 'food' : 'inside').find((c) => /drink/i.test(c.name))?.name || 'All';
            setIsCartOpen(false);
            setSearchQuery('');
            setSourceMode(food ? 'outside' : 'inside');
            setSelectedTab(food ? 'food' : 'store');
            setSelectedFilter(drinksCat);
            setSectionOpen(true);
            window.setTimeout(() => document.getElementById('shop-sections')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
          }}
          onAddDrink={(p) => (p.isFood ? setCustomizingFood(p) : handleAddSimpleProduct(p))}
          items={cartItems.filter((i) => cartOf(i) === cartKind)}
          customRequest={cartKind === 'inside' ? customRequest : ''}
          onUpdateQuantity={handleUpdateCartQuantity}
          onRemoveItem={handleRemoveCartItem}
          onRemoveCustomRequest={() => setCustomRequest('')}
          customer={customer}
          guestName={localName}
          phone={phone}
          onPhoneChange={setPhone}
          pin={pin}
          onPinChange={setPin}
          signedIn={signedInCustomer}
          onPlaceOrder={handlePlaceOrder}
          offMenuIds={offMenuFoodIds}
          foodBatchName={FOOD_BATCH_LABEL[foodBatchNow as 'midday' | 'evening'] || ''}
        />

        {/* Order Status & Live Runner Tracker Modal */}
        <OrderHistoryModal
          isOpen={historyOpen}
          onClose={() => setHistoryOpen(false)}
          orders={screenOrders}
          loading={historyLoading}
          signedIn={isValidNigerianPhone(phone) && isValidPin(pin) && !customer?.wrongPin}
          onSelect={(o) => {
            setActiveOrder(o);
            setHistoryOpen(false);
            setIsTrackerOpen(true);
          }}
          onOpenShop={(id, prefill) => {
            setHistoryOpen(false);
            setShopOpen({ id, prefill });
          }}
        />

        {/* Games: its own page */}
        {gamesOpen && (
          <GamesPage session={{ name: customer?.name || localName, phone, pin }} initialGame={gamesOpen.game} onClose={() => setGamesOpen(null)} />
        )}

        {/* Campus contacts: its own page */}
        {contactsOpen && <ContactsPage onClose={() => setContactsOpen(false)} onOpenGuide={() => setGuideOpen(true)} />}

        {/* Campus guide: its own page (drawn after contacts so it opens on top when started from there) */}
        {guideOpen && <GuidePage onClose={() => setGuideOpen(false)} />}

        {/* A Hostel Hub vendor or service: page, order or request, then WhatsApp */}
        {listOpen && <ListBusiness startKind={listOpen} startHostel={customer?.building || ''} onClose={() => setListOpen(null)} />}

        {/* A vendor's private edit page */}
        {editOpen && editToken && (
          <VendorEditor
            token={editToken}
            onClose={() => setEditOpen(false)}
            onForget={() => {
              try {
                localStorage.removeItem('roomly_vendor_edit');
              } catch {
                /* ignore */
              }
              setEditToken('');
              setEditOpen(false);
            }}
          />
        )}

        {shopOpen && <ShopFlow key={shopOpen.id} shopId={shopOpen.id} prefill={shopOpen.prefill} customer={customer} onClose={() => setShopOpen(null)} />}

        <OrderTrackerModal
          isOpen={isTrackerOpen}
          onClose={() => setIsTrackerOpen(false)}
          onOpenAll={handleOpenHistory}
          order={activeOrder}
          onSearchOrderId={async (orderId) => {
            const found = await getOrderById(orderId);
            return found as OrderRecord | null;
          }}
          onAdvanceStatus={handleAdvanceStatus}
          userOrders={recentOrders}
          onSelectOrder={(ord) => setActiveOrder(ord)}
          onPaymentSent={(updated) => {
            setActiveOrder(updated);
            setRecentOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
          }}
        />
      </div>
    </div>
  );
}

/* Replies to product requests the student has already been shown (kept on this phone) */
const SEEN_KEY = 'roomly_request_replies_seen';
function seenReplies(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
  } catch {
    return [];
  }
}
function markReplySeen(id: string) {
  try {
    const list = seenReplies().filter((x) => x !== id);
    localStorage.setItem(SEEN_KEY, JSON.stringify([id, ...list].slice(0, 40)));
  } catch {
    /* storage can be unavailable */
  }
}
/** Answered in the last 3 days and not shown yet */
function replyUnseen(id: string, r: any): boolean {
  if (!r || r.status === 'open') return false;
  const at = Date.parse(r.quotedAt || r.closedAt || '');
  if (!at || Date.now() - at > 3 * 86400000) return false;
  return !seenReplies().includes(id);
}
