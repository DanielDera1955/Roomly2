/**
 * Invite friends: the student's side. Their own code and link, and the progress bar numbers.
 * The records themselves are in referralCore.js; counting and the reward are on the server (api/referral.js).
 */
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase.ts';
import { phoneKey, normalizePhone, isValidNigerianPhone } from './api.js';
import { FREE_FIRST_DELIVERY_ON } from './config.ts';

export type ReferralStats = { signed: number; paid: number; target: number; reward: number; due: number; earned: number };

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(7)), (b) => ALPHABET[b % ALPHABET.length]).join('');

/** This phone's own invite code. Made the first time it is asked for, then always the same. */
export async function myInviteCode(phone: string): Promise<string> {
  const p = normalizePhone(phone || '');
  if (!isValidNigerianPhone(p)) return '';
  const pk = await phoneKey(p);
  const ref = doc(db, 'refOwners', pk);
  const snap = await getDoc(ref);
  if (snap.exists()) return String((snap.data() as any).code || '');
  const code = makeCode();
  await setDoc(ref, { code, createdMs: Date.now() });
  return code;
}

export const inviteLink = (code: string) => `${window.location.origin}/?invite=${code}`;

/** The message that goes to WhatsApp (no emoji) */
export const inviteMessage = (link: string) =>
  `Order food and everyday items on Roomly Caritas without leaving school.${FREE_FIRST_DELIVERY_ON ? ' Your first delivery is free with my link.' : ''} ${link}`;

/** How many friends signed up and how many have had their first order delivered. null = could not load. */
export async function getReferralStats(code: string): Promise<ReferralStats | null> {
  try {
    const r = await fetch(`/api/referral?code=${encodeURIComponent(code)}`, { cache: 'no-store' });
    if (!r.ok) return null;
    return (await r.json()) as ReferralStats;
  } catch {
    return null;
  }
}
