// POST /api/gamer-phone  { idToken, gid, newPhone, pin }
//
// Moves an existing player to a new WhatsApp number. The player keeps their id, so their matches, points,
// challenges and history stay exactly where they are. Without this, a new number would create a second player.
//
// How it stays safe:
//  - idToken is the player's own Firebase sign-in. The profile must belong to that sign-in (ownerUid).
//  - The Roomly PIN must be right. The PIN record is checked here, on the server, and is never sent anywhere.
//  - A number that already belongs to another player is refused. The old number stays reserved for this player.
//  - A number can change once every COOLDOWN_DAYS, so nobody can hop between numbers to dodge the farming checks.
//  - Everything is written in one transaction, so two people cannot grab the same number at the same moment.
import crypto from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { adminDb } from './_paystack.js';

const COOLDOWN_DAYS = 7;
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
// These must stay identical to gamerIdOf and pinHashOf in src/hub.js
const gamerKeyOf = (phone) => sha('roomly-gamer:' + phone);
const pinHashOf = (phone, pin) => sha('roomly-gamer-pin:' + phone + ':' + pin);
// Same rule as isValidNigerianPhone in src/api.js
const PHONE_RE = /^(070|080|081|090|091)\d{8}$/;

// Same as normalizePhone in src/api.js
const normalizePhone = (v) => String(v || '').replace(/[\s-]/g, '');

class Refuse extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Use POST' });
    return;
  }
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const gid = String(b.gid || '');
    const newPhone = normalizePhone(b.newPhone);
    const pin = String(b.pin || '');
    if (!/^[a-f0-9]{64}$/.test(gid)) throw new Refuse('Player not found.');
    if (!PHONE_RE.test(newPhone)) throw new Refuse('Enter your WhatsApp number (11 digits).');
    if (!/^\d{4}$/.test(pin)) throw new Refuse('Enter your Roomly PIN (4 digits).');

    const db = adminDb();
    let uid = '';
    try {
      uid = (await getAuth().verifyIdToken(String(b.idToken || ''))).uid;
    } catch {
      throw new Refuse('Please reload the page and try again.', 401);
    }

    const out = await db.runTransaction(async (tx) => {
      const gRef = db.doc(`gamers/${gid}`);
      const cRef = db.doc(`gamerContact/${gid}`);
      const sRef = db.doc(`gamerSecret/${gid}`);
      const newKey = gamerKeyOf(newPhone);
      const newMapRef = db.doc(`gamerPhones/${newKey}`);
      const legacyRef = db.doc(`gamers/${newKey}`);
      const [g, c, s, newMap, legacy] = await Promise.all([tx.get(gRef), tx.get(cRef), tx.get(sRef), tx.get(newMapRef), tx.get(legacyRef)]);

      if (!g.exists || g.data().ownerUid !== uid) throw new Refuse('This profile is not on this phone. Log in with your number and PIN first.', 403);
      if (g.data().banned) throw new Refuse('This player cannot change details.', 403);
      if (!c.exists || !c.data().phone) throw new Refuse('Your profile has no number saved. Ask Roomly for help.');
      const oldPhone = String(c.data().phone);
      if (oldPhone === newPhone) return { changed: false };

      if (!s.exists || s.data().pinHash !== pinHashOf(oldPhone, pin)) throw new Refuse('Wrong PIN. Use the Roomly PIN you registered with.', 403);

      const last = Number(c.data().phoneChangedAtMs || 0);
      const nextOk = last + COOLDOWN_DAYS * 86400000;
      if (last && Date.now() < nextOk) {
        const days = Math.ceil((nextOk - Date.now()) / 86400000);
        throw new Refuse(`You changed your number recently. You can change it again in ${days} ${days === 1 ? 'day' : 'days'}.`);
      }

      // The number is taken if a mapping points to another player, or a player profile has that number as its original id
      const takenBy = newMap.exists ? String(newMap.data().gid) : legacy.exists ? newKey : '';
      if (takenBy && takenBy !== gid) {
        throw new Refuse('This number already belongs to another player. If that is your other account, message Roomly so it can be removed.');
      }

      const now = Date.now();
      const oldKey = gamerKeyOf(oldPhone);
      // The new number and the old one both stay with this player, so nobody else can register either
      tx.set(newMapRef, { gid, atMs: now });
      tx.set(db.doc(`gamerPhones/${oldKey}`), { gid, atMs: now }, { merge: true });
      tx.update(cRef, { phone: newPhone, phoneChangedAtMs: now });
      // The PIN record is tied to the number it was made with, so it is rewritten for the new number
      tx.update(sRef, { pinHash: pinHashOf(newPhone, pin) });
      tx.update(gRef, { updatedAtMs: now });
      tx.set(db.collection('gamerPhoneChanges').doc(), { gid, name: String(g.data().name || ''), oldPhone, newPhone, atMs: now });
      return { changed: true };
    });

    res.json({ ok: true, ...out });
  } catch (e) {
    const status = e instanceof Refuse ? e.status : 500;
    res.status(status).json({ error: status === 500 ? 'Could not change the number. Try again.' : e.message });
  }
}
