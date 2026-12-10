/**
 * Referral records, the part that api.js and hub.js call (no import from api.js, so there is no loop).
 *
 *  refOwners/{hash of phone}  { code }   a student's own invite code, made the first time they open Credits
 *  refJoins/{hash of friend}  { code, status, joinedMs, orderId, paidMs }
 *      status 'signed' = a new account made through the link. 'paid' = their first order was delivered.
 *
 * Counting is done on the server (api/referral.js), which also releases the credit when the 7th friend is counted.
 * Only staff can move a record from 'signed' to 'paid', so a student cannot make their own count.
 */
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { getInvite, clearInvite } from './tracking.js';

/** A brand-new account (first order, or first Games profile) that came through someone's invite link */
export async function attachInvite(db, pk) {
  try {
    const code = getInvite();
    if (!code || !pk) return false;
    const ref = doc(db, 'refJoins', pk);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      clearInvite();
      return false;
    }
    await setDoc(ref, { code, status: 'signed', joinedMs: Date.now(), orderId: '', paidMs: 0 });
    clearInvite();
    return true;
  } catch (e) {
    return false;
  }
}

/** Staff: the friend's first order was delivered. Counts it, then asks the server to check the invite target. */
export async function markReferralPaid(db, pk, orderId) {
  try {
    const ref = doc(db, 'refJoins', pk);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().status !== 'signed') return false;
    await updateDoc(ref, { status: 'paid', orderId: String(orderId || ''), paidMs: Date.now() });
    fetch('/api/referral', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'check', friendKey: pk }),
    }).catch(() => {});
    return true;
  } catch (e) {
    return false;
  }
}

/** Admin: the order that counted was refunded or cancelled. The friend goes back to signed up; the next delivered order can count. */
export async function unmarkReferralPaid(db, pk, orderId) {
  try {
    const ref = doc(db, 'refJoins', pk);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().status !== 'paid' || snap.data().orderId !== String(orderId || '')) return false;
    await updateDoc(ref, { status: 'signed', orderId: '', paidMs: 0 });
    return true;
  } catch (e) {
    return false;
  }
}
