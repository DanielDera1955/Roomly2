// Invite friends, get a credit.
//
//   GET  /api/referral?code=ABC123
//        -> { signed, paid, target, reward, due, earned }   what the progress bar on the Credits screen shows
//           paid = all friends ever counted; due = credits owed (paid / target, rounded down); earned = credits already made
//   POST /api/referral  { action: 'check', friendKey }
//        Staff mark a friend's first delivered order (refJoins/{friendKey} becomes 'paid') and the app then calls this.
//        It counts the inviter's paid friends and, when the target is reached, gives them the credit.
//
// Safe to call by anyone: it never trusts the caller, it only reads what is already in the database. The count never resets:
// every 7th friend (7, 14, 21...) earns a credit, each with a fixed id (the person plus the number), so a double call can never pay twice.
//
//   refOwners/{hash of phone}  { code }   the inviter's own code
//   refJoins/{hash of friend}  { code, status: 'signed' | 'paid' | 'void', joinedMs, orderId, paidMs }
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './_paystack.js';
import { sendItems, dataFor, tokenDocsForPks } from './_push.js';
import { REFERRAL_TARGET, REFERRAL_REWARD, creditExpiryMs } from '../src/boardCore.js';

const CODE_RE = /^[A-Z2-9]{6,8}$/;
const KEY_RE = /^[a-f0-9]{64}$/;
const DAY = 86400000;
const already = (e) => e && (e.code === 6 || /already exists/i.test(String(e.message)));

async function ownerOf(db, code) {
  const q = await db.collection('refOwners').where('code', '==', code).limit(1).get();
  return q.empty ? '' : q.docs[0].id;
}

/** The semester that is running now ('' = none) */
async function runningSeason(db, now) {
  const snap = await db.collection('seasons').get();
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => Number(s.startMs) <= now && now < Number(s.endMs));
  list.sort((a, b) => Number(b.startMs) - Number(a.startMs));
  return list[0] || null;
}

/** Friends signed up, and friends whose first order was delivered, all time (the count never resets). Nobody counts for their own number. */
async function tally(db, code, ownerPk) {
  const snap = await db.collection('refJoins').where('code', '==', code).get();
  let signed = 0;
  let paid = 0;
  snap.docs.forEach((d) => {
    if (d.id === ownerPk) return;
    const j = d.data();
    if (j.status === 'void') return;
    signed += 1;
    if (j.status === 'paid') paid += 1;
  });
  return { signed, paid };
}

const rewardIdFor = (ownerPk, n) => `ref_${ownerPk.slice(0, 24)}_${n}`;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const db = adminDb();
    const now = Date.now();

    if (req.method === 'GET') {
      const code = String(req.query.code || '').toUpperCase();
      const base = { signed: 0, paid: 0, target: REFERRAL_TARGET, reward: REFERRAL_REWARD, due: 0, earned: 0 };
      if (!CODE_RE.test(code)) return res.status(200).json(base);
      const ownerPk = await ownerOf(db, code);
      if (!ownerPk) return res.status(200).json(base);
      const t = await tally(db, code, ownerPk);
      const due = t.paid >= REFERRAL_TARGET ? t.paid - REFERRAL_TARGET + 1 : 0;
      let earned = 0;
      for (let n = REFERRAL_TARGET; n < REFERRAL_TARGET + due; n += 1) {
        if ((await db.doc(`credits/${rewardIdFor(ownerPk, n)}`).get()).exists) earned += 1;
      }
      return res.status(200).json({ ...base, ...t, due, earned });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    if (b.action !== 'check') return res.status(400).json({ error: 'Unknown action' });
    const friendKey = String(b.friendKey || '');
    if (!KEY_RE.test(friendKey)) return res.status(400).json({ error: 'Bad key' });

    const join = await db.doc(`refJoins/${friendKey}`).get();
    if (!join.exists || join.data().status !== 'paid') return res.status(200).json({ released: false });
    const code = String(join.data().code || '');
    const ownerPk = CODE_RE.test(code) ? await ownerOf(db, code) : '';
    if (!ownerPk || ownerPk === friendKey) return res.status(200).json({ released: false });

    const season = await runningSeason(db, now);
    const t = await tally(db, code, ownerPk);
    const due = t.paid >= REFERRAL_TARGET ? t.paid - REFERRAL_TARGET + 1 : 0;
    if (due < 1) return res.status(200).json({ released: false, ...t });

    // Friend 5 releases all five together, every friend after that adds one more. Each has a fixed id, so one that already exists is skipped.
    const madeNow = [];
    let madeValue = 0;
    for (let n = REFERRAL_TARGET; n < REFERRAL_TARGET + due; n += 1) {
      const value = n === REFERRAL_TARGET ? REFERRAL_REWARD * REFERRAL_TARGET : REFERRAL_REWARD;
      const creditId = rewardIdFor(ownerPk, n);
      try {
        await db.doc(`credits/${creditId}`).create({
          pk: ownerPk,
          gid: '',
          name: '',
          game: '',
          weekKey: '',
          seasonId: season ? season.id : '',
          kind: 'referral',
          reason: n === REFERRAL_TARGET ? `Invited ${REFERRAL_TARGET} friends who ordered` : 'Invited a friend who ordered',
          rank: 0,
          value,
          issuedAtMs: now,
          validFromMs: now,
          // Lasts to the end of the semester (14 days if no semester is running)
          expiresAtMs: creditExpiryMs(now, season ? Number(season.endMs) : now + 14 * DAY),
          status: 'active',
          usedOrderId: '',
          usedAtMs: 0,
        });
        madeNow.push(creditId);
        madeValue += value;
        // A record the admin sees in the Referrals list
        await db.doc(`referralRewards/${creditId}`).set({ ownerPk, code, creditId, n, paid: t.paid, atMs: now, seasonId: season ? season.id : '' });
      } catch (e) {
        if (!already(e)) throw e;
      }
      // Always make sure the customer's list has it (harmless if it is already there)
      await db.doc(`creditIndex/${ownerPk}`).set({ ids: FieldValue.arrayUnion(creditId) }, { merge: true });
    }
    if (madeNow.length) {
      try {
        const docs = await tokenDocsForPks(db, [ownerPk]);
        await sendItems(
          docs.map((d) => ({
            ref: d.ref,
            token: d.data().token,
            data: dataFor('Your referral credit is ready', `A friend ordered with your link. ₦${madeValue.toLocaleString()} is in your credits.`, 'roomly-credit'),
          }))
        );
      } catch (e) {
        /* the credits are made; the alert is a bonus */
      }
    }
    return res.status(200).json({ released: madeNow.length > 0, ...t });
  } catch (e) {
    console.error('referral', e);
    return res.status(500).json({ error: 'Something went wrong' });
  }
}
