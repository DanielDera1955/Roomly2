/**
 * Hostel Hub and Gaming: data layer.
 *
 * Students have no accounts, so Hub and Gaming use a separate, private Firebase app instance that signs
 * each phone in anonymously. That gives every phone its own id, so only the phone that posted a listing
 * (or joined the leaderboard) can change it. Staff logins on the main app are never touched by this.
 *
 * Needs: Firebase console > Authentication > Sign-in method > Anonymous switched ON.
 */
import { getRef, getHeardFrom } from './tracking.js';
import { matchCounts as coreMatchCounts, canDispute as coreCanDispute, computeRows, setSpecialEvents, AUTO_CONFIRM_HOURS, DISPUTE_HOURS } from './boardCore.js';
import { uploadProof } from './proof.js';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  increment,
} from 'firebase/firestore';
import { app, db, auth as staffAuth } from './firebase.ts';
import { uploadProductImage, getCustomerByPhone, normalizePhone, isValidNigerianPhone, isValidPin, ensureCustomerProfile, isBannedFromRoomly, BANNED_MESSAGE, phoneKey } from './api.js';
import { attachInvite } from './referralCore.js';
import { DEFAULT_GAMES_OPEN_MS, DEFAULT_OUTSIDE_STORE_OPEN_MS, BOYS_HOSTELS, GIRLS_HOSTELS } from './config.ts';

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export const HUB_TYPES = [
  { id: 'service', label: 'Service', hint: 'Barbing, hair braiding, laundry, typing and more' },
  { id: 'charging', label: 'Phone charging', hint: 'Charge phones when there is no light' },
  { id: 'water', label: 'Water fetching', hint: 'Fetch water for students during scarcity' },
  { id: 'item', label: 'For sale', hint: 'Your own used items: stove, bucket, power bank, phone, books' },
  { id: 'rent', label: 'For rent', hint: 'Lend your stove or other items per day' },
  { id: 'wanted', label: 'Wanted', hint: 'Tell everyone what you need' },
  { id: 'lost', label: 'Lost', hint: 'You lost something: phone, power bank, ID card, bag' },
  { id: 'found', label: 'Found', hint: 'You found something: say where to collect it' },
];
/** Hostel Hub has four sections. Each listing type lives in one of them. Games has its own page (opened from Home). */
export const HUB_SECTIONS = [
  { id: 'vendors', label: 'Vendors', types: [] },
  { id: 'services', label: 'Services', types: ['service', 'charging', 'water'] },
  { id: 'buysell', label: 'Buy & Sell', types: ['item', 'rent', 'wanted'] },
  { id: 'lostfound', label: 'Lost & Found', types: ['lost', 'found'] },
];
/** These never expire; the poster confirms every 30 days that they are still available */
export const LONG_LIVED = ['service', 'charging', 'water'];
export const EXPIRY_DAYS = [1, 3, 7, 14];
export const CONFIRM_DAYS = 30;
export const MAX_ITEMS = 3;
export const REPORT_HIDE_AT = 3;
export const REPORT_REASONS = [
  { id: 'stolen', label: 'Stolen item' },
  { id: 'scam', label: 'Scam' },
  { id: 'fake', label: 'Fake photo or details' },
  { id: 'other', label: 'Other' },
];
/** Things Roomly already delivers: they can't be listed in the Hub (plus every product name in the store) */
const CORE_WORDS = [
  'bread', 'egg', 'eggs', 'gala', 'pure water', 'sachet water', 'bag of water', 'indomie', 'noodles',
  'provision', 'provisions', 'jollof', 'fried rice', 'spaghetti', 'garri', 'egg roll', 'buns',
];

export const GAMES = [
  { id: 'efootball', label: 'eFootball' },
  { id: 'fifa', label: 'FIFA' },
  { id: 'dls', label: 'DLS' },
  { id: 'freefire', label: 'Free Fire' },
  { id: 'codm', label: 'CODM' },
];
/** Football games are scored (draws possible); the others are win or lose */
export const SCORED_GAMES = ['efootball', 'fifa', 'dls'];
export const READY_CHOICES = [
  { id: 'today', label: 'Today', days: 0 },
  { id: '3d', label: '3 days', days: 3 },
  { id: '1w', label: '1 week', days: 7 },
];
/** League points, like a football table. Tournament places add a bonus. */
export const POINTS = { win: 3, draw: 1, loss: 0, podium: [10, 6, 3] };
/** A result counts at once; after 24 hours with no answer it shows as recorded; reports are allowed for 24 hours */
export { AUTO_CONFIRM_HOURS, DISPUTE_HOURS } from './boardCore.js';
/** You can log a result only against someone you contacted (or who contacted you) through Roomly in this time */
export const CONTACT_VALID_DAYS = 3;

const DAY = 86400000;
/** School break: the 30-day "Still available" clock only starts when students are back */
const BREAK_ENDS_MS = Date.parse('2027-01-09T00:00:00+01:00');

/* ------------------------------------------------------------------ */
/* Anonymous identity (a separate app instance)                        */
/* ------------------------------------------------------------------ */

const hubApp = getApps().find((a) => a.name === 'roomly-hub') || initializeApp(app.options, 'roomly-hub');
const hubAuth = getAuth(hubApp);
const hubDb = getFirestore(hubApp);
/** Shared with shops.js so vendor orders are written by the same anonymous phone id */
export { hubDb };

let signingIn = null;
/** This phone's Hub id (signs in anonymously the first time) */
export async function hubUid() {
  await hubAuth.authStateReady();
  if (hubAuth.currentUser) return hubAuth.currentUser.uid;
  if (!signingIn) {
    signingIn = signInAnonymously(hubAuth)
      .then((c) => c.user.uid)
      .catch((e) => {
        console.error(e);
        throw new Error('Could not connect. Check your network and try again.');
      })
      .finally(() => {
        signingIn = null;
      });
  }
  return signingIn;
}
/** The id if this phone already has one (never signs in) */
export async function knownHubUid() {
  await hubAuth.authStateReady();
  return hubAuth.currentUser?.uid || '';
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const naira = (n) => `₦${Math.round(Number(n) || 0).toLocaleString()}`;
const norm = (s) => ` ${String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;

export function priceLabel(l) {
  const p = Number(l.price) || 0;
  const p2 = Number(l.price2) || 0;
  switch (l.type) {
    case 'service':
      return p2 > p ? `${naira(p)} to ${naira(p2)}` : p ? naira(p) : 'Ask for price';
    case 'wanted':
      return p ? `Budget ${naira(p)}` : 'Open budget';
    case 'rent':
      return p ? `${naira(p)} per day` : 'Ask for price';
    case 'charging':
      return [p ? `to 50%: ${naira(p)}` : '', p2 ? `to 100%: ${naira(p2)}` : ''].filter(Boolean).join(' · ') || 'Ask for price';
    case 'water':
      return p ? `${naira(p)} per bucket` : 'Ask for price';
    case 'lost':
      return p ? `Reward ${naira(p)}` : 'Lost';
    case 'found':
      return p ? `Collection fee ${naira(p)}` : 'Found: free to collect';
    default:
      return p ? naira(p) : 'Ask for price';
  }
}

export function timeAgo(ms) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

/** Still showing to students? (not sold, not hidden, not expired, not left unconfirmed for 30 days) */
export function isLive(l, nowMs = Date.now(), waterOn = true) {
  if (!l || l.status !== 'active' || l.hidden) return false;
  if (l.type === 'water' && !waterOn) return false;
  if (LONG_LIVED.includes(l.type)) return nowMs - Math.max(Number(l.confirmedAtMs || l.createdAtMs || 0), BREAK_ENDS_MS) < CONFIRM_DAYS * DAY;
  return nowMs < Number(l.expiresAtMs || 0);
}
/** Long-lived listing that needs a "Still available?" tap soon (last 5 days) or already went quiet */
export function needsConfirm(l, nowMs = Date.now()) {
  if (!LONG_LIVED.includes(l.type) || l.status !== 'active') return false;
  return nowMs - Number(l.confirmedAtMs || l.createdAtMs || 0) > (CONFIRM_DAYS - 5) * DAY;
}

/** Why a listing can't be posted because Roomly already delivers it ('' when fine) */
export function blockedReason(type, title, productNames = []) {
  if (type === 'charging' || type === 'water' || type === 'rent' || type === 'lost' || type === 'found') return '';
  const t = norm(title);
  const word = CORE_WORDS.find((w) => t.includes(` ${w} `));
  const prod = productNames.find((n) => {
    const p = norm(n).trim();
    return p.length >= 4 && t.includes(` ${p} `);
  });
  const hit = word || prod;
  return hit
    ? `The school doesn't allow selling "${hit.trim()}" in the hostel. Roomly delivers it to your room: order it from Store Items or Food.`
    : '';
}

/* ------------------------------------------------------------------ */
/* Settings doc (water switch, tournament account)                     */
/* ------------------------------------------------------------------ */

export function subscribeHubSettings(cb) {
  return onSnapshot(
    doc(hubDb, 'settings', 'hub'),
    (s) => cb(s.exists() ? s.data() : {}),
    () => cb({})
  );
}
/**
 * Schools players can pick under "Other school". The admin adds names players typed
 * (Admin > Hub & Games > Schools); until then this default list is used.
 */
export const DEFAULT_SCHOOLS = ['ESUT', 'UNN', 'IMT', 'Godfrey Okoye University', 'Coal City University', 'Renaissance University', 'ESCET'];
export const schoolsList = (st) => (Array.isArray(st?.schools) && st.schools.length ? st.schools : DEFAULT_SCHOOLS);
/** Matching ignores capitals, spaces and dots: "Esut", "E.S.U.T" and "ESUT " are the same school */
export const schoolKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** A typed name in the official spelling when it matches a listed school */
export const canonicalSchool = (name, list) => list.find((x) => schoolKey(x) === schoolKey(name)) || String(name || '').trim();
/** Admin: make a typed school name official */
export async function addSchool(name, current) {
  const clean = String(name || '').trim().slice(0, 30);
  if (!clean) return;
  const list = current.some((x) => schoolKey(x) === schoolKey(clean)) ? current : [...current, clean];
  await saveHubSettings({ schools: list });
}
/** When challenges open (registration week runs until then) */
export const gamesOpensAt = (st) => (typeof st?.gamesOpenAtMs === 'number' ? st.gamesOpenAtMs : DEFAULT_GAMES_OPEN_MS);
/** When outside store items can be ordered */
export const outsideStoreOpensAt = (st) => (typeof st?.outsideStoreOpenAtMs === 'number' ? st.outsideStoreOpenAtMs : DEFAULT_OUTSIDE_STORE_OPEN_MS);
/** Admin (signed in on the main app) */
export async function saveHubSettings(patch) {
  await setDoc(doc(db, 'settings', 'hub'), patch, { merge: true });
}

/* ------------------------------------------------------------------ */
/* Listings                                                            */
/* ------------------------------------------------------------------ */

export function subscribeListings(cb) {
  return onSnapshot(
    query(collection(hubDb, 'hubListings'), where('status', '==', 'active')),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))),
    (e) => {
      console.error(e);
      cb([]);
    }
  );
}

export async function getMyListings() {
  const uid = await knownHubUid();
  if (!uid) return [];
  const snap = await getDocs(query(collection(hubDb, 'hubListings'), where('ownerUid', '==', uid)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((l) => l.status !== 'removed')
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

/** Checks the poster: banned phone, wrong PIN for a known number */
async function checkPoster(phone, pin) {
  const p = normalizePhone(phone);
  if (!isValidNigerianPhone(p)) throw new Error('Enter a valid 11-digit phone number.');
  if (!isValidPin(pin)) throw new Error('Enter your Roomly PIN (the one you use at checkout).');
  if (await isBannedFromRoomly(p)) throw new Error(BANNED_MESSAGE);
  const cust = await getCustomerByPhone(p, pin);
  if (cust && cust.wrongPin) throw new Error('Wrong PIN for this phone number. Use the PIN you set at checkout.');
  return p;
}

const cleanRoom = (v) => String(v || '').replace(/^\s*room\s*/i, '').trim().slice(0, 20);
/** Hostels a post can move to: the same side as now, plus "Lodge" (a hostel we don't recognise can move anywhere) */
const postHostelChoices = (current) => {
  const side = GIRLS_HOSTELS.includes(current) ? GIRLS_HOSTELS : BOYS_HOSTELS.includes(current) ? BOYS_HOSTELS : null;
  return side ? [...side, 'Lodge'] : [...BOYS_HOSTELS, ...GIRLS_HOSTELS, 'Lodge'];
};

/**
 * input: { type, title, price, price2, note, days, photoFile, name, phone, pin, hostel, room, showRoom, productNames }
 */
export async function createListing(input) {
  const type = input.type;
  if (!HUB_TYPES.some((t) => t.id === type)) throw new Error('Choose a section.');
  const title = String(input.title || '').trim().slice(0, 60);
  if (title.length < 2) throw new Error('Add a short title.');
  const blocked = blockedReason(type, title, input.productNames || []);
  if (blocked) throw new Error(blocked);
  const name = String(input.name || '').trim().slice(0, 40);
  if (!name) throw new Error('Add your name.');
  if (!input.hostel) throw new Error('Choose your hostel.');
  // Lost & Found: a photo is optional (never photograph the details on an ID card or document)
  if (type !== 'wanted' && type !== 'lost' && type !== 'found' && !input.photoFile) throw new Error('Add a real photo.');
  const phone = await checkPoster(input.phone, input.pin);
  const uid = await hubUid();

  if (type === 'item') {
    const mine = await getDocs(query(collection(hubDb, 'hubListings'), where('ownerUid', '==', uid)));
    const live = mine.docs.map((d) => d.data()).filter((l) => l.type === 'item' && isLive(l));
    if (live.length >= MAX_ITEMS) throw new Error(`You can have ${MAX_ITEMS} pre-owned items up at a time. Mark one as sold first.`);
  }

  const photo = input.photoFile ? await uploadProductImage(input.photoFile) : '';
  const now = Date.now();
  const days = EXPIRY_DAYS.includes(Number(input.days)) ? Number(input.days) : 7;
  const ref = doc(collection(hubDb, 'hubListings'));
  const listing = {
    type,
    title,
    price: Math.max(0, Math.round(Number(input.price) || 0)),
    price2: Math.max(0, Math.round(Number(input.price2) || 0)),
    note: String(input.note || '').trim().slice(0, 300),
    photo,
    isPhone: false,
    ownerUid: uid,
    name,
    phone,
    hostel: String(input.hostel).slice(0, 30),
    room: cleanRoom(input.room),
    showRoom: Boolean(cleanRoom(input.room)) && Boolean(input.showRoom),
    createdAtMs: now,
    updatedAtMs: now,
    confirmedAtMs: now,
    expiresAtMs: LONG_LIVED.includes(type) ? 0 : now + days * DAY,
    status: 'active',
    chargingNow: false,
    reportCount: 0,
    contacts: 0,
    hidden: false,
    stolenFlag: false,
  };
  const batch = writeBatch(hubDb);
  batch.set(ref, listing);
  await batch.commit();
  // A new student's first post also creates their Roomly account (same number and PIN), so Sign in works next time
  ensureCustomerProfile(phone, input.pin, name, String(input.hostel || '')).catch(() => {});
  return { id: ref.id, ...listing };
}

/** Owner: Sold / Remove / Renew / Still available / Charging now */
export async function updateMyListing(id, action, days = 7) {
  await hubUid();
  const now = Date.now();
  const patch = { updatedAtMs: now };
  if (action === 'sold') patch.status = 'sold';
  else if (action === 'remove') patch.status = 'removed';
  else if (action === 'confirm') {
    patch.status = 'active';
    patch.confirmedAtMs = now;
  } else if (action === 'renew') {
    patch.status = 'active';
    patch.expiresAtMs = now + (EXPIRY_DAYS.includes(Number(days)) ? Number(days) : 7) * DAY;
  } else if (action === 'chargingOn') patch.chargingNow = true;
  else if (action === 'chargingOff') patch.chargingNow = false;
  else return;
  await updateDoc(doc(hubDb, 'hubListings', id), patch);
}

/**
 * Owner: edit a listing's title, price, note and photo (from the phone that posted it).
 * input: { title, price, price2, note, photoFile, productNames }
 */
export async function editMyListing(listing, input) {
  await hubUid();
  const title = String(input.title || '').trim().slice(0, 60);
  if (title.length < 2) throw new Error('Add a short title.');
  const blocked = blockedReason(listing.type, title, input.productNames || []);
  if (blocked) throw new Error(blocked);
  const patch = {
    title,
    price: Math.max(0, Math.round(Number(input.price) || 0)),
    price2: Math.max(0, Math.round(Number(input.price2) || 0)),
    note: String(input.note || '').trim().slice(0, 300),
    updatedAtMs: Date.now(),
  };
  // Room and hostel can change any time (students move every semester). Same side only; the rules check it too.
  if ('room' in input) {
    patch.room = cleanRoom(input.room);
    patch.showRoom = Boolean(patch.room) && Boolean(input.showRoom);
  }
  if (input.hostel && input.hostel !== listing.hostel) {
    if (!postHostelChoices(listing.hostel).includes(input.hostel)) throw new Error('You can only move to another hostel on the same side.');
    patch.hostel = String(input.hostel).slice(0, 30);
  }
  if (input.photoFile) patch.photo = await uploadProductImage(input.photoFile);
  await updateDoc(doc(hubDb, 'hubListings', listing.id), patch);
}

/** Anyone: counts a tap on Call / WhatsApp (for the admin's weekly numbers) */
export function countContact(id) {
  hubUid()
    .then(() => updateDoc(doc(hubDb, 'hubListings', id), { contacts: increment(1) }))
    .catch(() => {});
}

/** One report per phone per listing. 3 reports or any "Stolen item" report hides it until the admin checks. */
export async function reportListing(listing, reason, note = '') {
  const uid = await hubUid();
  const rid = `${listing.id}_${uid}`;
  const existing = await getDoc(doc(hubDb, 'hubReports', rid));
  if (existing.exists()) throw new Error('You have already reported this listing. Thank you.');
  const batch = writeBatch(hubDb);
  batch.set(doc(hubDb, 'hubReports', rid), {
    listingId: listing.id,
    uid,
    reason,
    note: String(note || '').slice(0, 300),
    title: String(listing.title || '').slice(0, 60),
    atMs: Date.now(),
  });
  const patch = { reportCount: increment(1) };
  if (reason === 'stolen' || Number(listing.reportCount || 0) + 1 >= REPORT_HIDE_AT) patch.hidden = true;
  if (reason === 'stolen') patch.stolenFlag = true;
  batch.update(doc(hubDb, 'hubListings', listing.id), patch);
  await batch.commit();
}

/* ---------------------------- admin ---------------------------- */

export function adminSubscribeAllListings(cb) {
  return onSnapshot(
    collection(db, 'hubListings'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))),
    (e) => {
      console.error(e);
      cb([]);
    }
  );
}
export function adminSubscribeReports(cb) {
  return onSnapshot(
    collection(db, 'hubReports'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.atMs || 0) - (a.atMs || 0))),
    () => cb([])
  );
}
export async function adminRestoreListing(id) {
  await updateDoc(doc(db, 'hubListings', id), { hidden: false, stolenFlag: false, reportCount: 0, status: 'active', updatedAtMs: Date.now() });
}
export async function adminRemoveListing(id) {
  await updateDoc(doc(db, 'hubListings', id), { hidden: true, status: 'removed', updatedAtMs: Date.now() });
}
export async function adminBanPhone(phone, reason = '') {
  const p = normalizePhone(phone);
  await setDoc(doc(db, 'hubBans', p), { phone: p, reason: String(reason).slice(0, 200), atMs: Date.now() });
  // Take down everything this number has up, and their player profile
  const snap = await getDocs(query(collection(db, 'hubListings'), where('phone', '==', p)));
  await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { hidden: true, status: 'removed', updatedAtMs: Date.now() })));
  try {
    const g = doc(db, 'gamers', await resolveGid(p, db));
    if ((await getDoc(g)).exists()) await updateDoc(g, { banned: true });
  } catch {}
}
/** Admin: ban any number from Roomly (orders, Hub and Games) */
export async function adminBanAnyPhone(phone, reason = '') {
  const p = normalizePhone(phone);
  if (!isValidNigerianPhone(p)) throw new Error('Enter an 11-digit phone number.');
  await adminBanPhone(p, reason);
}
export async function adminUnbanPhone(phone) {
  await deleteDoc(doc(db, 'hubBans', normalizePhone(phone)));
}
export function adminSubscribeBans(cb) {
  return onSnapshot(collection(db, 'hubBans'), (snap) => cb(snap.docs.map((d) => d.data())), () => cb([]));
}

/** A random private token (256 bits) and its SHA-256 hash. Only the hash is used to look a link up. */
async function newEditKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const keyHash = Array.from(new Uint8Array(hashBuf), (b) => b.toString(16).padStart(2, '0')).join('');
  return { token, keyHash };
}

/** Admin: make (or replace) the private edit link of a listing posted for someone. The old link stops working. */
export async function adminListingLink(id, oldToken = '') {
  const { token, keyHash } = await newEditKey();
  const batch = writeBatch(db);
  if (oldToken) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(oldToken));
    batch.delete(doc(db, 'shopEditKeys', Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')));
  }
  batch.set(doc(db, 'shopEditKeys', keyHash), { listingId: id, active: true, createdAtMs: Date.now() });
  batch.set(doc(db, 'shopAdmin', id), { token, keyHash, createdAtMs: Date.now() });
  await batch.commit();
  return `${window.location.origin}/?edit=${token}`;
}

/** Admin: manage a listing posted for someone: done (sold, found, back with owner), still available, or renew */
export async function adminUpdateListing(id, action, days = 7) {
  const now = Date.now();
  const patch = { updatedAtMs: now };
  if (action === 'sold') patch.status = 'sold';
  else if (action === 'confirm') {
    patch.status = 'active';
    patch.confirmedAtMs = now;
  } else if (action === 'renew') {
    patch.status = 'active';
    patch.expiresAtMs = now + (EXPIRY_DAYS.includes(Number(days)) ? Number(days) : 7) * DAY;
  } else return;
  await updateDoc(doc(db, 'hubListings', id), patch);
}

/**
 * Admin: post a Hub listing for someone who agreed to be listed (no PIN needed).
 * The listing belongs to the admin login. It also gets a private edit link the person can use to update or close it themselves.
 * input: { type, title, price, price2, note, days, photoFile, name, phone, hostel, consent }
 */
export async function adminCreateListing(input) {
  const type = input.type;
  if (!HUB_TYPES.some((t) => t.id === type)) throw new Error('Choose a section.');
  const title = String(input.title || '').trim().slice(0, 60);
  if (title.length < 2) throw new Error('Add a short title.');
  const blocked = blockedReason(type, title, []);
  if (blocked) throw new Error(blocked);
  const name = String(input.name || '').trim().slice(0, 40);
  if (!name) throw new Error('Add their name.');
  if (!input.hostel) throw new Error('Choose the hostel.');
  if (!input.consent) throw new Error('Tick that this person agreed to be listed.');
  // A photo is optional when the admin posts for someone; students posting for themselves still need one
  const phone = normalizePhone(input.phone);
  if (!isValidNigerianPhone(phone)) throw new Error('Enter a valid 11-digit phone number.');
  // Checked directly (not isBannedFromRoomly) so the admin's own browser is never flagged as banned
  if ((await getDoc(doc(db, 'hubBans', phone))).exists()) throw new Error('This number is banned from Roomly.');
  const uid = staffAuth.currentUser?.uid;
  if (!uid) throw new Error('Sign in as admin first.');

  const photo = input.photoFile ? await uploadProductImage(input.photoFile) : '';
  const now = Date.now();
  const days = EXPIRY_DAYS.includes(Number(input.days)) ? Number(input.days) : 7;
  const ref = doc(collection(db, 'hubListings'));
  const listing = {
    type,
    title,
    price: Math.max(0, Math.round(Number(input.price) || 0)),
    price2: Math.max(0, Math.round(Number(input.price2) || 0)),
    note: String(input.note || '').trim().slice(0, 300),
    photo,
    isPhone: false,
    ownerUid: uid,
    name,
    phone,
    hostel: String(input.hostel).slice(0, 30),
    createdAtMs: now,
    updatedAtMs: now,
    confirmedAtMs: now,
    expiresAtMs: LONG_LIVED.includes(type) ? 0 : now + days * DAY,
    status: 'active',
    chargingNow: false,
    reportCount: 0,
    contacts: 0,
    hidden: false,
    stolenFlag: false,
    postedByAdmin: true,
    consentAtMs: now,
  };
  // A private edit link for the person (same system as vendor shops): only a hash of the token is stored for lookups
  const { token, keyHash } = await newEditKey();
  const batch = writeBatch(db);
  batch.set(ref, listing);
  batch.set(doc(db, 'shopEditKeys', keyHash), { listingId: ref.id, active: true, createdAtMs: now });
  batch.set(doc(db, 'shopAdmin', ref.id), { token, keyHash, createdAtMs: now });
  await batch.commit();
  return { id: ref.id, link: `${window.location.origin}/?edit=${token}`, ...listing };
}

/* ------------------------------------------------------------------ */
/* Gaming                                                              */
/*                                                                     */
/* A player is tied to their phone number + Roomly PIN (one profile    */
/* per number). The profile id is a hash of the number; the PIN hash   */
/* sits in a private record only the security rules can check, so a    */
/* new phone can take the profile over only with the right PIN.        */
/* ------------------------------------------------------------------ */

const HOUR = 3600000;
export const isScored = (game) => SCORED_GAMES.includes(game);
export const gameLabel = (id) => GAMES.find((g) => g.id === id)?.label || id;
export const playsGame = (g, game) => Boolean(g && !g.banned && g.ownerUid && (g.games || []).includes(game));
export const readyFor = (g, game, nowMs = Date.now()) => playsGame(g, game) && Number(g.ready?.[game] || 0) > nowMs;
export const appLink = (params) => `${window.location.origin}/?${new URLSearchParams(params).toString()}`;
export const waShare = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export const waTo = (phone, text) => `https://wa.me/234${String(phone).replace(/\D/g, '').replace(/^0/, '')}?text=${encodeURIComponent(text)}`;
async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const gamerIdOf = (phone) => sha('roomly-gamer:' + phone);
const pinHashOf = (phone, pin) => sha('roomly-gamer-pin:' + phone + ':' + pin);

/**
 * The player a number belongs to. A player who never changed number is found by the hash of that number (their id).
 * A player who changed number is found through gamerPhones, which the server writes for both the new and the old number.
 * The player id itself never changes, so matches and points stay with the player.
 */
export async function resolveGid(phone, database = hubDb) {
  const key = await gamerIdOf(phone);
  try {
    const m = await getDoc(doc(database, 'gamerPhones', key));
    if (m.exists() && m.data().gid) return String(m.data().gid);
  } catch {}
  return key;
}

/** The WhatsApp number saved on a player's profile (only the owner can read it) */
export async function myGamerPhone(gid) {
  await hubUid();
  const c = await getDoc(doc(hubDb, 'gamerContact', gid));
  return c.exists() ? String(c.data().phone || '') : '';
}

/** Move a player to a new WhatsApp number on the server. Keeps the same player, matches and points. */
export async function changeGamerPhone(gid, newPhone, pin) {
  await hubUid();
  const idToken = await hubAuth.currentUser.getIdToken();
  let res;
  try {
    res = await fetch('/api/gamer-phone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, gid, newPhone, pin }),
    });
  } catch {
    throw new Error('Could not reach Roomly. Check your connection and try again.');
  }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'Could not change your number.');
  return out;
}

/** Players (only real registrations, newest first) */
export function subscribeGamers(cb) {
  return onSnapshot(
    collection(hubDb, 'gamers'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((g) => g.ownerUid)),
    () => cb([])
  );
}
/** This phone's player (the one it owns) */
export function myGamer(gamers, uid) {
  return gamers.filter((g) => uid && g.ownerUid === uid).sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))[0] || null;
}

/**
 * Register or update: name, hostel, phone, pin, games, ids, freeNote.
 * Same number on a new phone: the right PIN moves the profile to this phone.
 */
export async function registerGamer(input) {
  const name = String(input.name || '').trim().slice(0, 40);
  if (!name) throw new Error('Add the gamer name other players will see.');
  // School: Caritas (with a hostel), another school (with its name), or a guest. One table for everyone for now.
  const school = ['caritas', 'other', 'guest'].includes(input.school) ? input.school : 'caritas';
  const schoolName = school === 'other' ? String(input.schoolName || '').trim().slice(0, 30) : '';
  if (school === 'other' && !schoolName) throw new Error('Type the name of your school.');
  if (school === 'caritas' && !input.hostel) throw new Error('Choose your hostel.');
  const phone = normalizePhone(input.phone);
  if (!isValidNigerianPhone(phone)) throw new Error('Enter your WhatsApp number (11 digits).');
  const pin = String(input.pin || '');
  if (!isValidPin(pin)) throw new Error('Enter your Roomly PIN (4 digits). New to Roomly? Choose one now and use it at checkout too.');
  const games = GAMES.map((g) => g.id).filter((id) => (input.games || []).includes(id));
  if (!games.length) throw new Error('Tap at least one game you play.');
  if (await isBannedFromRoomly(phone)) throw new Error(BANNED_MESSAGE);
  const cust = await getCustomerByPhone(phone, pin);
  if (cust && cust.wrongPin) throw new Error('Wrong PIN for this number. Use the PIN you use at Roomly checkout.');

  const uid = await hubUid();
  let gid;
  if (input.meId) {
    // A player editing their own profile. A different number moves this same player, it never makes a new one.
    const current = await myGamerPhone(input.meId);
    if (!current) throw new Error('Could not load your profile. Close this and try again.');
    if (current !== phone) await changeGamerPhone(input.meId, phone, pin);
    gid = input.meId;
  } else {
    gid = await resolveGid(phone);
  }
  const ids = {};
  games.forEach((g) => {
    const v = String(input.ids?.[g] || '').trim().slice(0, 40);
    if (v) ids[g] = v;
  });
  const profile = {
    name,
    school,
    schoolName,
    hostel: school === 'caritas' ? String(input.hostel).slice(0, 30) : '',
    games,
    ids,
    freeNote: String(input.freeNote || '').trim().slice(0, 60),
    updatedAtMs: Date.now(),
  };
  const ref = doc(hubDb, 'gamers', gid);
  const snap = await getDoc(ref);
  const batch = writeBatch(hubDb);
  if (!snap.exists()) {
    batch.set(ref, { ...profile, ownerUid: uid, ready: {}, banned: false, createdAtMs: Date.now(), ref: getRef(), heardFrom: getHeardFrom() });
    batch.set(doc(hubDb, 'gamerSecret', gid), { pinHash: await pinHashOf(phone, pin) });
    batch.set(doc(hubDb, 'gamerContact', gid), { phone, readyUntil: 0, atMs: Date.now() });
  } else if (snap.data().ownerUid === uid) {
    batch.update(ref, profile);
  } else {
    // Taking the profile over on this phone: the rules check the PIN
    // A fresh one-time claim id each time, so a phone can take its profile back as often as it needs to
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    batch.set(doc(hubDb, 'gamerClaims', `${gid}_${nonce}`), { gid, uid, nonce, pinHash: await pinHashOf(phone, pin), atMs: Date.now() });
    batch.update(ref, { ...profile, ownerUid: uid, claimNonce: nonce });
  }
  try {
    await batch.commit();
  } catch (e) {
    if (snap.exists() && snap.data().ownerUid !== uid) throw new Error('This number is already registered. Use the exact PIN you first registered the player profile with.');
    throw new Error('Could not save. Check your connection and try again.');
  }
  ensureCustomerProfile(phone, pin, name, school === 'caritas' ? input.hostel : '');
  // A brand-new account (no Roomly history, no Games profile yet) that came through someone's invite link
  if (!snap.exists() && !cust) phoneKey(phone).then((pk) => attachInvite(db, pk)).catch(() => {});
  try {
    localStorage.setItem('roomly_gamer_phone', phone);
  } catch {}
  return { id: gid, ...profile };
}

const maxReady = (ready) => Math.max(0, ...Object.values(ready || {}).map((v) => Number(v) || 0));

/** Go ready for a game (days 0 = until midnight), or switch it off */
export async function setReady(me, game, choice) {
  await hubUid();
  const ready = { ...(me.ready || {}) };
  if (!choice) delete ready[game];
  else {
    const c = READY_CHOICES.find((x) => x.id === choice) || READY_CHOICES[2];
    const end = new Date();
    if (c.days === 0) end.setHours(23, 59, 0, 0);
    else end.setTime(end.getTime() + c.days * 86400000);
    ready[game] = end.getTime();
  }
  const batch = writeBatch(hubDb);
  batch.update(doc(hubDb, 'gamers', me.id), { ready, updatedAtMs: Date.now() });
  batch.update(doc(hubDb, 'gamerContact', me.id), { readyUntil: maxReady(ready), atMs: Date.now() });
  await batch.commit();
}

/** Challenge a ready player: records the contact (needed to log a result) and returns the WhatsApp link */
export async function challengeOnWhatsApp(game, me, opp, myRank) {
  await hubUid();
  if (me.id === opp.id) throw new Error("That's you.");
  const c = await getDoc(doc(hubDb, 'gamerContact', opp.id));
  if (!c.exists() || !c.data().phone) throw new Error(`${opp.name} is no longer ready to play.`);
  await setDoc(doc(hubDb, 'gameContacts', `${me.id}_${opp.id}_${game}`), { from: me.id, to: opp.id, game, atMs: Date.now() });
  const text =
    `Hi ${opp.name}, I saw you're ready for ${gameLabel(game)} on Roomly Caritas. ` +
    `I'm ${me.name}${myRank ? ` (#${myRank} on the table)` : ''}. Let's play? ` +
    `After the match, one of us logs the score here: ${appLink({ game })}`;
  return waTo(c.data().phone, text);
}

/** Players I can log a result against for this game: contacted through Roomly in the last 3 days, either way */
export async function getRecentOpponents(me, game) {
  if (!me) return [];
  const since = Date.now() - CONTACT_VALID_DAYS * 86400000;
  const [a, b] = await Promise.all([
    getDocs(query(collection(hubDb, 'gameContacts'), where('from', '==', me.id))),
    getDocs(query(collection(hubDb, 'gameContacts'), where('to', '==', me.id))),
  ]);
  const ids = new Set();
  [...a.docs, ...b.docs].forEach((d) => {
    const c = d.data();
    if (c.game === game && Number(c.atMs) >= since) ids.add(c.from === me.id ? c.to : c.from);
  });
  return [...ids];
}

/* ---------------------------- results ---------------------------- */

export function subscribeMatches(game, cb) {
  return onSnapshot(
    query(collection(hubDb, 'matches'), where('game', '==', game)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => m.v === 2)),
    () => cb([])
  );
}
export function subscribeAllMatches(cb) {
  return onSnapshot(
    collection(hubDb, 'matches'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => m.v === 2)),
    () => cb([])
  );
}

/**
 * Log a result. Only the winner enters it (either player for a draw).
 * myScore / theirScore: goals for football games, or 1 and 0 for the others.
 * extra: { seasonId, kills, damage, homeUid }. A screenshot is required.
 * Returns the WhatsApp link asking the opponent to confirm.
 * @param {string} game @param {any} me @param {any} opp @param {number} myScore @param {number} theirScore @param {File | null} proofFile @param {{seasonId: string, kills?: number, damage?: number, homeUid?: string, contest?: string, weekKey?: string}} extra
 */
export async function logResult(game, me, opp, myScore, theirScore, proofFile, extra) {
  await hubUid();
  const a = Math.max(0, Math.min(99, Math.round(Number(myScore) || 0)));
  const b = Math.max(0, Math.min(99, Math.round(Number(theirScore) || 0)));
  if (a < b) throw new Error(`Only the winner logs a result. Ask ${opp.name} to log it.`);
  if (!isScored(game) && a === b) throw new Error('Pick who won.');
  if (!extra || !extra.seasonId) throw new Error('No season is running.');
  if (!proofFile) throw new Error('Add a screenshot of the final score.');
  const proof = await uploadProof(proofFile, extra.seasonId);
  const ref = doc(collection(hubDb, 'matches'));
  const data = {
    v: 2,
    seasonId: extra.seasonId,
    game,
    aUid: me.id,
    bUid: opp.id,
    aName: me.name,
    bName: opp.name,
    scoreA: a,
    scoreB: b,
    status: 'pending',
    loggedAtMs: Date.now(),
    confirmedAtMs: 0,
    proofA: proof,
    proofB: '',
    disputeNote: '',
    homeUid: extra.homeUid || '',
    contest: extra.contest === 'reward' ? 'reward' : 'league',
  };
  if (data.contest === 'reward') {
    if (!extra.weekKey) throw new Error('No reward week is running for this game.');
    data.weekKey = extra.weekKey;
  }
  if (!isScored(game)) {
    data.kills = Math.max(0, Math.min(999, Math.round(Number(extra.kills) || 0)));
    data.damage = Math.max(0, Math.min(99999, Math.round(Number(extra.damage) || 0)));
  }
  try {
    await setDoc(ref, data);
  } catch (e) {
    if (e && (e.code === 'permission-denied' || /permission/i.test(String(e.message)))) {
      throw new Error(await explainMatchDenied(game, me, opp, extra.seasonId, data));
    }
    throw e;
  }
  updateDoc(doc(hubDb, 'gamers', me.id), { lastActiveMs: Date.now() }).catch(() => {});
  const result = isScored(game) ? `${me.name} ${a}-${b} ${opp.name}` : a > b ? `${me.name} won` : `${me.name} and ${opp.name} drew`;
  return waShare(
    `${opp.name}, I logged our ${gameLabel(game)} match on Roomly Caritas: ${result}. ` +
      `Confirm it here: ${appLink({ match: ref.id })} (it already counts, and is confirmed automatically after ${AUTO_CONFIRM_HOURS} hours).`
  );
}

/** The database refused a result: find out which rule it was and say it in plain words (reads only, writes nothing) */
async function explainMatchDenied(game, me, opp, seasonId, data) {
  const fallback = 'Could not save this result. Tell Roomly, so they can check it.';
  try {
    const uid = await hubUid();
    const [mine, theirs, season, jA, jB, cAB, cBA] = await Promise.all([
      getDoc(doc(hubDb, 'gamers', me.id)),
      getDoc(doc(hubDb, 'gamers', opp.id)),
      getDoc(doc(hubDb, 'seasons', seasonId)),
      getDoc(doc(hubDb, 'seasonJoins', `${seasonId}_${me.id}`)),
      getDoc(doc(hubDb, 'seasonJoins', `${seasonId}_${opp.id}`)),
      getDoc(doc(hubDb, 'gameContacts', `${me.id}_${opp.id}_${game}`)),
      getDoc(doc(hubDb, 'gameContacts', `${opp.id}_${me.id}_${game}`)),
    ]);
    const now = Date.now();
    if (!mine.exists() || mine.data().ownerUid !== uid) return 'This profile belongs to another sign-in. Tap Edit profile, use your number and PIN, save, then try again.';
    if (mine.data().banned) return 'Your player profile is switched off. Tell Roomly.';
    if (!theirs.exists() || theirs.data().banned) return `${opp.name} cannot take part right now.`;
    if (!season.exists()) return 'This league no longer exists. Refresh the page.';
    if (Number(season.data().startMs) > now) return 'The league has not started yet.';
    if (now >= Number(season.data().endMs)) return 'The league has ended. Roomly may have moved the end date. Refresh and try again.';
    if (!jA.exists()) return 'You have not joined this league. Tap Join and accept the rules.';
    if (!jB.exists()) return `${opp.name} has not joined this league yet.`;
    const fresh = [cAB, cBA].some((c) => c.exists() && Number(c.data().atMs) >= now - CONTACT_VALID_DAYS * 86400000);
    if (!fresh) return `Your contact with ${opp.name} is older than ${CONTACT_VALID_DAYS} days. Tap Schedule 1v1 on them again, then log.`;
    if (!/^https:\/\/res\.cloudinary\.com\//.test(String(data.proofA || ''))) return 'The screenshot did not upload properly. Choose it again and retry.';
    if (Math.abs(now - Number(data.loggedAtMs)) > 540000) return "Your phone's clock looks wrong. Set it to automatic time and try again.";
    return fallback;
  } catch {
    return fallback;
  }
}
export async function confirmMatch(m) {
  await hubUid();
  await updateDoc(doc(hubDb, 'matches', m.id), { status: 'confirmed', confirmedAtMs: Date.now() });
  updateDoc(doc(hubDb, 'gamers', m.bUid), { lastActiveMs: Date.now() }).catch(() => {});
}
/** @param {any} m @param {string} note @param {File | null} [proofFile] */
export async function disputeMatch(m, note, proofFile = null) {
  await hubUid();
  const proof = proofFile ? await uploadProof(proofFile, m.seasonId || 'season') : '';
  await updateDoc(doc(hubDb, 'matches', m.id), { status: 'disputed', disputeNote: String(note || '').slice(0, 200), proofB: proof });
}
export async function cancelMatch(m) {
  await hubUid();
  await updateDoc(doc(hubDb, 'matches', m.id), { status: 'cancelled' });
}
export async function addMatchProof(m, meId, file) {
  await hubUid();
  const url = await uploadProof(file, m.seasonId || 'season');
  await updateDoc(doc(hubDb, 'matches', m.id), { [meId === m.aUid ? 'proofA' : 'proofB']: url });
}
/** Points count at once (a reported match is out until Roomly decides) */
export function matchCounts(m) {
  return coreMatchCounts(m);
}
export const canDispute = (m, nowMs = Date.now()) => coreCanDispute(m, nowMs);
/** "Tobi 3-1 Kene" or "Tobi beat Kene" */
export const resultText = (m) =>
  isScored(m.game)
    ? `${m.aName} ${m.scoreA}-${m.scoreB} ${m.bName}`
    : `${m.scoreA > m.scoreB ? m.aName : m.bName} beat ${m.scoreA > m.scoreB ? m.bName : m.aName}`;
/** Winner id of a counted match ('' for a draw) */
export const winnerOf = (m) => (m.scoreA > m.scoreB ? m.aUid : m.scoreB > m.scoreA ? m.bUid : '');

/** WhatsApp: share a win */
export function shareWinLink(m, meId, myRank) {
  const iA = m.aUid === meId;
  const opp = iA ? m.bName : m.aName;
  const score = isScored(m.game) ? ` ${iA ? m.scoreA : m.scoreB}-${iA ? m.scoreB : m.scoreA}` : '';
  return waShare(
    `I just beat ${opp}${score} on Roomly Caritas. ${myRank ? `I'm #${myRank} in ${gameLabel(m.game)}. ` : ''}` +
      `Think you can beat me? ${appLink({ game: m.game })}`
  );
}
/** WhatsApp: invite friends during registration week */
export function inviteLink(me, opensAtMs) {
  const soon = opensAtMs > Date.now();
  const when = new Date(opensAtMs).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
  return waShare(
    `See who's the best in Caritas at eFootball, Free Fire, DLS, CODM, FIFA and more, then challenge them. ` +
      `${soon ? `Challenges start ${when}. ` : ''}Register free on Roomly Caritas: ${appLink({ game: me?.games?.[0] || 'efootball' })}`
  );
}

/** WhatsApp: invite a friend to one game; the link opens straight on that game's table */
export function gameInviteLink(game, myRank) {
  return waShare(
    `${myRank ? `I'm #${myRank} in ${gameLabel(game)} on Roomly Caritas.` : `Who's the best in Caritas at ${gameLabel(game)}?`} ` +
      `Register free, get on the table and challenge me: ${appLink({ game })}`
  );
}

/* admin */
export function adminSubscribeDisputes(cb) {
  return onSnapshot(
    query(collection(db, 'matches'), where('status', '==', 'disputed')),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => m.v === 2)),
    () => cb([])
  );
}
export async function adminResolveMatch(m, action, scoreA = 0, scoreB = 0) {
  const patch =
    action === 'void'
      ? { status: 'void' }
      : action === 'score'
      ? { status: 'confirmed', scoreA: Number(scoreA) || 0, scoreB: Number(scoreB) || 0, confirmedAtMs: Date.now() }
      : { status: 'confirmed', confirmedAtMs: Date.now() };
  await updateDoc(doc(db, 'matches', m.id), patch);
}
export async function adminGamerPhone(gid) {
  const s = await getDoc(doc(db, 'gamerContact', gid));
  return s.exists() ? String(s.data().phone || '') : '';
}
/** Admin: clear a player's profile and PIN so they can register again (history stays: the id comes from their number) */
export async function adminResetGamer(gid) {
  await deleteDoc(doc(db, 'gamerSecret', gid));
  await deleteDoc(doc(db, 'gamerContact', gid));
  await deleteDoc(doc(db, 'gamers', gid));
}

export async function adminSetGamerBan(gid, banned) {
  await updateDoc(doc(db, 'gamers', gid), { banned: Boolean(banned) });
}

/* ---------------------------- tournaments ---------------------------- */

export function subscribeTournaments(cb) {
  return onSnapshot(
    collection(hubDb, 'tournaments'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.startAtMs || 0) - (a.startAtMs || 0))),
    () => cb([])
  );
}
export function subscribeEntries(tid, cb) {
  return onSnapshot(
    collection(hubDb, 'tournaments', tid, 'entries'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.atMs || 0) - (b.atMs || 0))),
    () => cb([])
  );
}
export async function joinTournament(t, me) {
  await hubUid();
  if (!playsGame(me, t.game)) throw new Error(`Add ${gameLabel(t.game)} to your games first.`);
  await setDoc(doc(hubDb, 'tournaments', t.id, 'entries', me.id), {
    uid: me.id,
    name: me.name,
    hostel: me.hostel || '',
    gameId: me.ids?.[t.game] || '',
    paid: false,
    paidAtMs: 0,
    confirmed: Number(t.fee) === 0,
    atMs: Date.now(),
  });
}
export async function markEntryPaid(tid, meId) {
  await hubUid();
  await updateDoc(doc(hubDb, 'tournaments', tid, 'entries', meId), { paid: true, paidAtMs: Date.now() });
}
export async function leaveTournament(tid, meId) {
  await hubUid();
  await deleteDoc(doc(hubDb, 'tournaments', tid, 'entries', meId));
}
export async function adminSaveTournament(t) {
  const ref = t.id ? doc(db, 'tournaments', t.id) : doc(collection(db, 'tournaments'));
  const data = {
    game: t.game,
    title: String(t.title || '').trim().slice(0, 80),
    format: String(t.format || '').trim().slice(0, 80),
    startAtMs: Number(t.startAtMs) || Date.now(),
    slots: Math.max(2, Math.round(Number(t.slots) || 16)),
    fee: Math.max(0, Math.round(Number(t.fee) || 0)),
    prizeText: String(t.prizeText || '').slice(0, 400),
    whatsapp: String(t.whatsapp || '').trim().slice(0, 200),
    bracketText: String(t.bracketText || '').slice(0, 2000),
    status: t.status || 'open',
    results: t.results || null,
    updatedAtMs: Date.now(),
  };
  if (!t.id) data.createdAtMs = Date.now();
  await setDoc(ref, data, { merge: true });
  return ref.id;
}
export async function adminSetTournament(tid, patch) {
  await updateDoc(doc(db, 'tournaments', tid), { ...patch, updatedAtMs: Date.now() });
}
export async function adminConfirmEntry(tid, uid, confirmed = true) {
  await updateDoc(doc(db, 'tournaments', tid, 'entries', uid), { confirmed });
}
export async function adminRemoveEntry(tid, uid) {
  await deleteDoc(doc(db, 'tournaments', tid, 'entries', uid));
}

/* ---------------------------- league table ---------------------------- */

/**
 * League table per game, worked out from results that count and tournament places (nothing stored):
 * win 3, draw 1, loss 0; tournament 1st +10, 2nd +6, 3rd +3. Every registered player is on it.
 * Order: points, then goal difference (football games), then wins, then fewer matches, then name.
 * Everyone plays on one table, the Caritas table (Caritas, other schools and guests). Players
 * registered before schools were recorded count as Caritas. The #1 player wears the Best in Caritas
 * crown whatever their school, shown with where they're from ("ESUT: Best in Caritas").
 */
export function computeBoard(game, gamers, matches, tournaments, nowMs = Date.now()) {
  const scored = isScored(game);
  const rows = {};
  gamers
    .filter((g) => playsGame(g, game))
    .forEach((g) => {
      rows[g.id] = {
        id: g.id,
        name: g.name,
        hostel: g.hostel,
        school: g.school || 'caritas',
        // Tag shown next to non-Caritas players: their school's name, or "Guest"
        tag: (g.school || 'caritas') === 'caritas' ? '' : g.school === 'guest' ? 'Guest' : g.schoolName || 'Other school',
        // Where they're from, for the crown: "Caritas", "ESUT" or "Guest"
        origin: (g.school || 'caritas') === 'caritas' ? 'Caritas' : g.school === 'guest' ? 'Guest' : g.schoolName || 'Other school',
        gameId: g.ids?.[game] || '',
        freeNote: g.freeNote || '',
        p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, titles: 0,
        ready: readyFor(g, game, nowMs),
        readyUntil: Number(g.ready?.[game] || 0),
      };
    });
  matches
    .filter((m) => m.game === game && matchCounts(m, nowMs))
    .forEach((m) => {
      const a = rows[m.aUid];
      const b = rows[m.bUid];
      if (!a || !b || a === b) return;
      a.p++;
      b.p++;
      a.gf += m.scoreA;
      a.ga += m.scoreB;
      b.gf += m.scoreB;
      b.ga += m.scoreA;
      if (m.scoreA > m.scoreB) {
        a.w++; b.l++; a.pts += POINTS.win;
      } else if (m.scoreB > m.scoreA) {
        b.w++; a.l++; b.pts += POINTS.win;
      } else {
        a.d++; b.d++; a.pts += POINTS.draw; b.pts += POINTS.draw;
      }
    });
  tournaments
    .filter((t) => t.game === game && t.status === 'done' && t.results)
    .forEach((t) =>
      ['first', 'second', 'third'].forEach((k, i) => {
        const r = rows[t.results?.[k]?.uid];
        if (!r) return;
        r.pts += POINTS.podium[i];
        if (i === 0) r.titles++;
      })
    );
  const list = Object.values(rows).map((r) => ({ ...r, gd: r.gf - r.ga }));
  list.sort(
    (x, y) =>
      y.pts - x.pts || (scored ? y.gd - x.gd : 0) || y.w - x.w || x.p - y.p || String(x.name).localeCompare(String(y.name))
  );
  return list.map((r, i) => ({ ...r, rank: i + 1, crown: i === 0 && r.pts > 0 }));
}


/* ------------------------------------------------------------------ */
/* Home: who holds each crown (one read per 5 minutes per phone)       */
/* ------------------------------------------------------------------ */

const LEADERS_KEY = 'roomly_league_leaders';
// The table is the same for everyone, so it is kept on the phone for a while. Reading every gamer and match on each
// home visit was costing hundreds of database reads a visit (the free daily limit ran out).
const LEADERS_TTL_MS = 30 * 60000; // a table with a crown holder
const LEADERS_EMPTY_TTL_MS = 10 * 60000; // nobody has a crown yet, or no season is running
const LEADERS_SERVER_MAX_AGE_MS = 6 * 60 * 60000; // the server rebuilds it when something changes and at least every 3 hours
let leadersInflight = null;

function saveLeadersCache(leaders) {
  const payload = JSON.stringify({ at: Date.now(), leaders });
  try {
    localStorage.setItem(LEADERS_KEY, payload);
  } catch {
    try {
      sessionStorage.setItem(LEADERS_KEY, payload);
    } catch {}
  }
}
const once = (subscribe) =>
  new Promise((resolve) => {
    let unsub = () => {};
    let done = false;
    unsub = subscribe((rows) => {
      if (done) return;
      done = true;
      resolve(rows);
      window.setTimeout(() => unsub(), 0);
    });
  });

/** { efootball: { name, pts } | null, ... } for every game. Throws when the read fails, so a failure is never shown as an empty table */
export function fetchLeaders() {
  // Two cards asking at once share one read
  if (!leadersInflight) {
    leadersInflight = loadLeaders().finally(() => {
      leadersInflight = null;
    });
  }
  return leadersInflight;
}

async function loadLeaders() {
  try {
    const raw = localStorage.getItem(LEADERS_KEY) || sessionStorage.getItem(LEADERS_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      const ttl = v && v.leaders && Object.values(v.leaders).some(Boolean) ? LEADERS_TTL_MS : LEADERS_EMPTY_TTL_MS;
      if (v && Date.now() - v.at < ttl) return v.leaders;
    }
  } catch {}
  await hubUid();
  const now = Date.now();
  // First choice: the one small document the server keeps up to date (1 read, instead of every gamer and match)
  try {
    const sd = await getDoc(doc(hubDb, 'settings', 'leaders'));
    const d = sd.exists() ? sd.data() : null;
    if (d && d.leaders && now - Number(d.computedAtMs || 0) < LEADERS_SERVER_MAX_AGE_MS && (!d.seasonEndMs || now < Number(d.seasonEndMs))) {
      const fromServer = {};
      GAMES.forEach((g) => (fromServer[g.id] = d.leaders[g.id] || null));
      saveLeadersCache(fromServer);
      return fromServer;
    }
  } catch {}
  // Otherwise (no server copy yet, or it is old) work it out here, as before
  const leaders = {};
  GAMES.forEach((g) => (leaders[g.id] = null));
  try {
    const seasons = (await getDocs(collection(hubDb, 'seasons'))).docs.map((d) => ({ id: d.id, ...d.data() }));
    const season = seasons.find((x) => Number(x.startMs) <= now && now < Number(x.endMs));
    if (season) {
      // getDocs asks the server first; the first onSnapshot answer can be an empty copy saved on the phone
      const [gamers, matchesSnap, joinsSnap, adjSnap] = await Promise.all([
        getDocs(collection(hubDb, 'gamers')).then((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((g) => g.ownerUid)),
        getDocs(query(collection(hubDb, 'matches'), where('seasonId', '==', season.id))),
        getDocs(query(collection(hubDb, 'seasonJoins'), where('seasonId', '==', season.id))),
        getDocs(query(collection(hubDb, 'pointAdjust'), where('seasonId', '==', season.id))).catch(() => null),
        // Special 1v1 days lift the match limit against the special player, so the crown must know them
        getDocs(collection(hubDb, 'specialEvents')).then((snap) => setSpecialEvents(snap.docs.map((d) => ({ id: d.id, ...d.data() })))).catch(() => null),
      ]);
      const adjusts = adjSnap ? adjSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [];
      const matches = matchesSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => m.v === 2);
      const joined = new Set(joinsSnap.docs.map((d) => d.data().gid));
      GAMES.forEach((g) => {
        const top = computeRows(g.id, gamers, matches, { seasonId: season.id, joined, adjusts }).find((r) => r.crown);
        leaders[g.id] = top ? { name: top.name, pts: top.pts } : null;
      });
    }
  } catch (e) {
    // A failed read is never remembered and never passed off as "no crown yet": the caller retries
    throw e;
  }
  // Remember the answer: 30 minutes when it names a crown holder, 10 when it is empty (so a slow first read is tried again soon)
  saveLeadersCache(leaders);
  return leaders;
}

/**
 * A student logged in to Roomly (number and PIN) whose profile belongs to another phone or browser: take it back quietly.
 * It only works with the right PIN, so nobody can take someone else's profile.
 * One run per phone number: a second caller (the Games page opened while the home card is still working) waits for the same run instead of being turned away */
const restoreRuns = new Map();
export function restoreGamerFromLogin(phone, pin) {
  const p = normalizePhone(phone);
  if (!isValidNigerianPhone(p) || !isValidPin(pin)) return Promise.resolve(false);
  if (restoreRuns.has(p)) return restoreRuns.get(p);
  const run = (async () => {
    try {
      const uid = await hubUid();
      const gid = await resolveGid(p);
      const ref = doc(hubDb, 'gamers', gid);
      const snap = await getDoc(ref);
      if (!snap.exists() || snap.data().banned) return false;
      if (snap.data().ownerUid === uid) return true;
      const nonce = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
      const batch = writeBatch(hubDb);
      batch.set(doc(hubDb, 'gamerClaims', `${gid}_${nonce}`), { gid, uid, nonce, pinHash: await pinHashOf(p, pin), atMs: Date.now() });
      batch.update(ref, { ownerUid: uid, claimNonce: nonce });
      await batch.commit();
      return true;
    } catch {
      return false;
    }
  })().then((ok) => {
    // A miss can be tried again after a minute (a slow network, or a profile made meanwhile); a success stays
    if (!ok) setTimeout(() => restoreRuns.delete(p), 60000);
    return ok;
  });
  restoreRuns.set(p, run);
  return run;
}

/** Is this phone already registered as a player? (Home card: "Play" instead of "Join") */
export async function isRegisteredGamer() {
  try {
    const uid = await knownHubUid();
    if (!uid) return false;
    const snap = await getDocs(query(collection(hubDb, 'gamers'), where('ownerUid', '==', uid)));
    return snap.docs.some((d) => !d.data().banned);
  } catch {
    return false;
  }
}
