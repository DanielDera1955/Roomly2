/**
 * Campus guide (tips to do well in Caritas). The admin edits it in Admin > Contacts, under the contacts list; everyone reads it.
 * Stored in one document, adminControl/campusGuide, which only the admin can write and everyone can read
 * (the existing adminControl rule), so no change to the Firebase rules is needed.
 * Shape: { entries: [ { id, title, body } ], updatedAtMs }
 */
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase.ts';

const REF = () => doc(db, 'adminControl', 'campusGuide');
const uid = () => Math.random().toString(36).slice(2, 10);
const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

/** callback(data, failed): data is the saved guide, or null when nothing is saved yet. failed is true when it could not be read. */
export function subscribeCampusGuide(cb) {
  try {
    return onSnapshot(
      REF(),
      (s) => cb(s.exists() ? s.data() : null, false),
      () => cb(null, true)
    );
  } catch (e) {
    cb(null, true);
    return () => {};
  }
}

/** What students see: only entries that have a title and some text */
export function visibleEntries(data) {
  const list = data && Array.isArray(data.entries) ? data.entries : [];
  return list.filter((e) => e && e.title && String(e.body || '').trim());
}

export function cleanEntries(entries) {
  return (Array.isArray(entries) ? entries : [])
    .slice(0, 30)
    .map((e) => ({ id: text(e.id, 20) || uid(), title: text(e.title, 70), body: String(e.body == null ? '' : e.body).trim().slice(0, 1500) }))
    .filter((e) => e.title);
}

export async function saveCampusGuide(entries) {
  await setDoc(REF(), { entries: cleanEntries(entries), updatedAtMs: Date.now() });
}

/** A first draft to start the editor from. The admin should check each line against the school's real rules. */
export function seedEntries() {
  const e = (title, body) => ({ id: uid(), title, body });
  return [
    e('Finish your assignments', 'Do your assignments as they are given and submit them on time. Do not leave them for the last day.'),
    e('Go to class and keep your attendance', 'Attend your classes and sign the attendance sheet. Ask your lecturer or course rep what the attendance rule is for each course.'),
    e('Start reading for exams early', 'Begin reading at least one week before your exams start, and that is the very latest. Make a simple timetable for each course.'),
    e('Leaving school', 'Students can only leave school on Thursdays. Exit stops being given after 12pm, and nobody can leave after 3pm until the next Thursday. Plan what you need before then, or order it on Roomly and collect at the gate.'),
  ];
}
