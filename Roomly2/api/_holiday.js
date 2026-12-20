// Holiday mode (adminControl/holiday), read by the server jobs. See src/holidayCore.js for the shape.
// ON only while on === true and the optional return time (returnAtMs) has not passed.
export async function holidayInfo(db) {
  try {
    const s = await db.doc('adminControl/holiday').get();
    if (!s.exists) return { active: false, startedAt: '', message: '', returnAtMs: 0 };
    const h = s.data() || {};
    const active = h.on === true && (!h.returnAtMs || Date.now() < Number(h.returnAtMs));
    return { active, startedAt: String(h.startedAt || ''), message: String(h.message || ''), returnAtMs: Number(h.returnAtMs || 0) };
  } catch {
    return { active: false, startedAt: '', message: '', returnAtMs: 0 };
  }
}

export async function holidayOn(db) {
  return (await holidayInfo(db)).active;
}
