// Holiday mode: shared plain helpers (the site, the admin screen and api.js all use these).
// The switch lives in one Firestore document, adminControl/holiday:
//   { on: boolean, message: string, returnAtMs: number (0 = stays on until the admin switches it off),
//     startedAt: ISO string (when it was switched on), updatedAt: number }
// It counts as ON only while on === true and the return time (if any) has not passed, so an
// automatic return date needs no scheduler: everything simply works again once that time passes.

export const HOLIDAY_OFF = { on: false, message: '', returnAtMs: 0, startedAt: '', updatedAt: 0 };

export function holidayActive(h, nowMs = Date.now()) {
  return Boolean(h && h.on === true && (!h.returnAtMs || nowMs < Number(h.returnAtMs)));
}

/** "Monday 12 January" for the return day (Lagos time) */
export function returnDayText(returnAtMs) {
  if (!returnAtMs) return '';
  return new Date(returnAtMs).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' });
}

/** What students read. The admin's own message wins when there is one. */
export function holidayText(h) {
  const custom = String((h && h.message) || '').trim();
  if (custom) return custom;
  const back = returnDayText(h && h.returnAtMs);
  return back
    ? `Roomly is on break and is back on ${back}. You can still look around and fill your cart. It stays saved.`
    : 'Roomly is on break. You can still look around and fill your cart. It stays saved, and ordering opens again when we are back.';
}

/** Midnight (start) of a yyyy-mm-dd day in Lagos (UTC+1, no daylight saving) as milliseconds, or 0 */
export function lagosDayStartMs(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) return 0;
  const t = Date.parse(`${ymd}T00:00:00+01:00`);
  return Number.isFinite(t) ? t : 0;
}

/** The yyyy-mm-dd of a Lagos day start, for the date box */
export function lagosYmd(ms) {
  if (!ms) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date(ms));
}
