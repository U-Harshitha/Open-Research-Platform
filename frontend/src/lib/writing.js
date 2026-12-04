import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../services/firebase.js';

// Daily word goals and streaks. Counted in this browser; synced to your
// account (users/{uid}.writing) when you're signed in with one.
const key = (uid) => `orn:writing:${uid || 'anon'}`;
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function readWriting(uid) {
  try {
    return { goal: 500, days: {}, ...JSON.parse(localStorage.getItem(key(uid)) || '{}') };
  } catch {
    return { goal: 500, days: {} };
  }
}

let syncTimer = null;
function persist(user, data) {
  try {
    localStorage.setItem(key(user?.uid), JSON.stringify(data));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('orn:writing'));
  if (db && user && !user.isDemo) {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => setDoc(doc(db, 'users', user.uid), { writing: data }, { merge: true }).catch(() => {}), 4000);
  }
}

export async function loadWriting(user) {
  const local = readWriting(user?.uid);
  if (!db || !user || user.isDemo) return local;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    const remote = snap.exists() ? snap.data().writing : null;
    if (!remote) return local;
    const days = { ...remote.days };
    Object.entries(local.days).forEach(([d, n]) => (days[d] = Math.max(n, days[d] || 0)));
    const merged = { goal: local.goal || remote.goal || 500, days };
    persist(user, merged);
    return merged;
  } catch {
    return local;
  }
}

export function addWords(user, n) {
  if (!n || n <= 0) return;
  const data = readWriting(user?.uid);
  const d = today();
  data.days[d] = (data.days[d] || 0) + n;
  persist(user, data);
}

export function setGoal(user, goal) {
  const data = readWriting(user?.uid);
  data.goal = Math.max(50, Math.min(20000, Math.round(goal) || 500));
  persist(user, data);
}

export function streaks(data) {
  const hit = (d) => (data.days[today(d)] || 0) >= data.goal;
  let current = 0;
  const d = new Date();
  if (!hit(d)) d.setDate(d.getDate() - 1); // today still counts as "in progress"
  while (hit(d)) {
    current++;
    d.setDate(d.getDate() - 1);
  }
  let best = 0;
  let run = 0;
  const dates = Object.keys(data.days).sort();
  if (dates.length) {
    const cur = new Date(dates[0]);
    const end = new Date();
    while (cur <= end) {
      run = hit(cur) ? run + 1 : 0;
      best = Math.max(best, run);
      cur.setDate(cur.getDate() + 1);
    }
  }
  return { current, best };
}
