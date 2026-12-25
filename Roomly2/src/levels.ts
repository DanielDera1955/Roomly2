/** Level, final level and gender, asked once at checkout. The current level is always calculated, never overwritten. */
const KEY = 'roomly_study';
export type Study = { joinLevel: number; finalLevel: number; gender: string; levelAtMs: number };

export const getStudy = (): Partial<Study> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    return {};
  }
};
export const saveStudy = (patch: Partial<Study>): Partial<Study> => {
  const next = { ...getStudy(), ...patch };
  if (patch.joinLevel) next.levelAtMs = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
};
export const studyDone = (s: Partial<Study>) => Boolean(s.joinLevel && s.finalLevel && s.gender && s.joinLevel <= s.finalLevel);

/** A new school session is a 1st Semester League whose previous league was a 2nd Semester League */
export const sessionStarts = (seasons: any[]) => {
  const list = [...seasons].sort((a, b) => a.startMs - b.startMs);
  return list.filter((s, i) => i > 0 && /^1st/.test(s.name) && /^2nd/.test(list[i - 1].name)).map((s) => Number(s.startMs));
};
export const levelText = (s: any, starts: number[], now = Date.now()) => {
  if (!s?.joinLevel) return '';
  const level = s.joinLevel + 100 * starts.filter((t) => t > s.levelAtMs && t <= now).length;
  const current = level > s.finalLevel ? 'Past final level' : `${level}L of ${s.finalLevel}L`;
  const since = new Date(s.levelAtMs).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${current}, ${s.gender}. Joined at ${s.joinLevel}L on ${since}`;
};
