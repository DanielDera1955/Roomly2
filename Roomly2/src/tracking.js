/**
 * Where students come from.
 * - ref: the tag on the link they first opened, e.g. roomlycaritas.vercel.app/?ref=hallgroup
 *   (first one wins, so a student who later opens a plain link still counts for the group that brought them)
 * - heardFrom: what they tapped for "How did you hear about Roomly?" at their first checkout
 * Both live in this browser and are added to their orders and their Games registration.
 */
const REF_KEY = 'roomly_ref';
const HEARD_KEY = 'roomly_heard';
const HEARD_NAME_KEY = 'roomly_heard_name';

export const HEARD_OPTIONS = [
  { id: 'whatsapp', label: 'WhatsApp group' },
  { id: 'friend', label: 'A friend' },
  { id: 'students', label: 'Saw other students talking about it' },
  { id: 'runner', label: 'A Roomly runner' },
  { id: 'other', label: 'Other source' },
];
/** Options where we ask who it was (so friends and runners can be credited later) */
export const HEARD_ASK_NAME = ['friend', 'runner'];
/** Options that were offered before and may still be saved on older orders */
const HEARD_OLD_LABELS = { courserep: 'Course rep', games: 'Roomly Games', hallrep: 'Hall rep', poster: 'Poster' };
/** The label for a saved answer, including answers from options that are no longer offered */
export const heardLabel = (id) => {
  const hit = HEARD_OPTIONS.find((h) => h.id === id);
  return hit ? hit.label : HEARD_OLD_LABELS[id] || String(id || '');
};

const clean = (v) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 40);

(() => {
  try {
    const tag = clean(new URLSearchParams(window.location.search).get('ref'));
    if (tag && !localStorage.getItem(REF_KEY)) localStorage.setItem(REF_KEY, tag);
  } catch (e) {
    /* private mode: nothing saved */
  }
})();

/**
 * Invite links: roomlycaritas.vercel.app/?invite=ABC123 (a student's own referral code).
 * Separate from ref above, which tags groups. The first invite code opened on this phone wins.
 */
const INVITE_KEY = 'roomly_invite';
const cleanInvite = (v) => {
  const c = String(v || '').trim().toUpperCase();
  return /^[A-Z2-9]{6,8}$/.test(c) ? c : '';
};
(() => {
  try {
    const code = cleanInvite(new URLSearchParams(window.location.search).get('invite'));
    if (code && !localStorage.getItem(INVITE_KEY)) localStorage.setItem(INVITE_KEY, code);
  } catch (e) {
    /* private mode: nothing saved */
  }
})();
/** The invite code this phone came in through ('' if none) */
export function getInvite() {
  try {
    return cleanInvite(localStorage.getItem(INVITE_KEY));
  } catch (e) {
    return '';
  }
}
export function clearInvite() {
  try {
    localStorage.removeItem(INVITE_KEY);
  } catch (e) {
    /* ignore */
  }
}

/** The link tag this student first came from ('' if none) */
export function getRef() {
  try {
    return clean(localStorage.getItem(REF_KEY));
  } catch (e) {
    return '';
  }
}

/** What the student answered for "How did you hear about Roomly?" ('' if they skipped) */
export function getHeardFrom() {
  try {
    const v = clean(localStorage.getItem(HEARD_KEY));
    return HEARD_OPTIONS.some((o) => o.id === v) ? v : '';
  } catch (e) {
    return '';
  }
}

export function setHeardFrom(id) {
  try {
    if (HEARD_OPTIONS.some((o) => o.id === id)) localStorage.setItem(HEARD_KEY, id);
    else localStorage.removeItem(HEARD_KEY);
  } catch (e) {
    /* ignore */
  }
}

/** Who told them (friend, course rep or runner name), '' if not given */
export function getHeardName() {
  try {
    return String(localStorage.getItem(HEARD_NAME_KEY) || '').trim().slice(0, 40);
  } catch (e) {
    return '';
  }
}
export function setHeardName(name) {
  try {
    const v = String(name || '').trim().slice(0, 40);
    if (v) localStorage.setItem(HEARD_NAME_KEY, v);
    else localStorage.removeItem(HEARD_NAME_KEY);
  } catch (e) {
    /* ignore */
  }
}

/** A readable name for a channel: the link tag, else the answer, else "No tag" */
export function channelOf(rec) {
  const r = clean(rec && rec.ref);
  if (r) return `Link: ${r}`;
  const h = HEARD_OPTIONS.find((o) => o.id === (rec && rec.heardFrom));
  const who = rec && rec.heardName ? ` (${String(rec.heardName).slice(0, 40)})` : '';
  return h ? `Said: ${h.label}${who}` : 'No tag';
}
