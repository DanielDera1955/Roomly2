// Invite friends, get a credit.
//
//   GET  /api/referral?code=ABC123
//        -> { signed, paid, target, reward, rewarded }   what the progress bar on the Credits screen shows
//   POST /api/referral  { action: 'check', friendKey }
//        Staff mark a friend's first delivered order (refJoins/{friendKey} becomes 'paid') and the app then calls this.
//        It counts the inviter's paid friends and, when the target is reached, gives them the credit.
//
// Safe to call by anyone: it never trusts the caller, it only reads what is already in the database. A credit is made
// with a fixed id (one per person per semester), so a double call can never pay twice.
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

/** Friends signed up, and friends whose first order was delivered this semester. Nobody counts for their own number. */
async function tally(db, code, ownerPk, season) {
  const snap = await db.collection('refJoins').where('code', '==', code).get();
  const from = season ? Number(season.startMs) : 0;
  let signed = 0;
  let paid = 0;
  snap.docs.forEach((d) => {
    if (d.id === ownerPk) return;
    const j = d.data();
    if (j.status === 'void') return;
    signed += 1;
    if (j.status === 'paid' && Number(j.paidMs) >= from) paid += 1;
  });
  return { signed, paid };
}

const rewardIdFor = (ownerPk, season) => `ref_${ownerPk.slice(0, 24)}_${season ? season.id : 'any'}`;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const db = adminDb();
    const now = Date.now();

    if (req.method === 'GET') {
      const code = String(req.query.code || '').toUpperCase();
      const base = { signed: 0, paid: 0, target: REFERRAL_TARGET, reward: REFERRAL_REWARD, rewarded: false };
      if (!CODE_RE.test(code)) return res.status(200).json(base);
      const ownerPk = await ownerOf(db, code);
      if (!ownerPk) return res.status(200).json(base);
      const season = await runningSeason(db, now);
      const t = await tally(db, code, ownerPk, season);
      const done = await db.doc(`credits/${rewardIdFor(ownerPk, season)}`).get();
      return res.status(200).json({ ...base, ...t, rewarded: done.exists });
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
    const t = await tally(db, code, ownerPk, season);
    if (t.paid < REFERRAL_TARGET) return res.status(200).json({ released: false, ...t });

    // The target is reached: one credit per person per semester, with a fixed id
    const creditId = rewardIdFor(ownerPk, season);
    let made = false;
    try {
      await db.doc(`credits/${creditId}`).create({
        pk: ownerPk,
        gid: '',
        name: '',
        game: '',
        weekKey: '',
        seasonId: season ? season.id : '',
        kind: 'referral',
        reason: `Invited ${REFERRAL_TARGET} friends who ordered`,
        rank: 0,
        value: REFERRAL_REWARD,
        issuedAtMs: now,
        validFromMs: now,
        // Lasts to the end of the semester (14 days if no semester is running)
        expiresAtMs: creditExpiryMs(now, season ? Number(season.endMs) : now + 14 * DAY),
        status: 'active',
        usedOrderId: '',
        usedAtMs: 0,
      });
      made = true;
    } catch (e) {
      if (!already(e)) throw e;
    }
    await db.doc(`creditIndex/${ownerPk}`).set({ ids: FieldValue.arrayUnion(creditId) }, { merge: true });
    if (made) {
      // A record the admin sees in the Referrals list
      await db.doc(`referralRewards/${creditId}`).set({ ownerPk, code, creditId, paid: t.paid, atMs: now, seasonId: season ? season.id : '' });
      try {
        const docs = await tokenDocsForPks(db, [ownerPk]);
        await sendItems(
          docs.map((d) => ({
            ref: d.ref,
            token: d.data().token,
            data: dataFor('Your referral credit is ready', `${REFERRAL_TARGET} friends ordered with your link. ₦${REFERRAL_REWARD.toLocaleString()} is in your credits.`, 'roomly-credit'),
          }))
        );
      } catch (e) {
        /* the credit is made; the alert is a bonus */
      }
    }
    return res.status(200).json({ released: made, ...t });
  } catch (e) {
    console.error('referral', e);
    return res.status(500).json({ error: 'Something went wrong' });
  }
}
