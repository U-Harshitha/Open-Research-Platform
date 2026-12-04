import React, { useEffect, useRef, useState } from 'react';
import { Flame, Focus, Timer, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { loadWriting, readWriting, setGoal, streaks, today } from '../../lib/writing.js';

function chime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [660, 880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.18);
      o.stop(ctx.currentTime + i * 0.18 + 0.55);
    });
  } catch {
    /* no audio */
  }
}

// Ring + popover: today's words vs goal, streak, calendar, sprints, focus mode.
export default function WritingGoals({ user, focus, onFocus }) {
  const [data, setData] = useState(() => readWriting(user?.uid));
  const [open, setOpen] = useState(false);
  const [sprint, setSprint] = useState(null); // { endsAt, startWords, minutes }
  const [, tick] = useState(0);
  const ref = useRef(null);

  useEffect(() => {
    loadWriting(user).then(setData);
    const on = () => setData(readWriting(user?.uid));
    window.addEventListener('orn:writing', on);
    return () => window.removeEventListener('orn:writing', on);
  }, [user]);
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const words = data.days[today()] || 0;
  useEffect(() => {
    if (!sprint) return undefined;
    const id = setInterval(() => {
      tick((n) => n + 1);
      if (Date.now() >= sprint.endsAt) {
        clearInterval(id);
        chime();
        const n = (readWriting(user?.uid).days[today()] || 0) - sprint.startWords;
        toast.success(`Sprint done — ${n.toLocaleString()} words in ${sprint.minutes} minutes`, { duration: 6000 });
        setSprint(null);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [sprint, user]);

  const pct = Math.min(1, words / (data.goal || 1));
  const { current, best } = streaks(data);
  const R = 9;
  const C = 2 * Math.PI * R;
  const left = sprint ? Math.max(0, Math.round((sprint.endsAt - Date.now()) / 1000)) : 0;

  const days = Array.from({ length: 35 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (34 - i));
    return { d, n: data.days[today(d)] || 0 };
  });

  return (
    <div className="relative" ref={ref}>
      <span className="flex items-center gap-1.5">
        <button onClick={() => setOpen(!open)} className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface py-0.5 pl-1 pr-2.5 text-xs text-ink-2 hover:border-ink-3" aria-expanded={open} title="Daily writing goal">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r={R} fill="none" stroke="rgb(var(--rule))" strokeWidth="3" />
            <circle cx="12" cy="12" r={R} fill="none" stroke={pct >= 1 ? '#2F7D5B' : 'rgb(var(--accent))'} strokeWidth="3" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 12 12)" style={{ transition: 'stroke-dashoffset .6s ease' }} />
          </svg>
          <span><b className="font-medium text-ink">{words.toLocaleString()}</b>/{data.goal.toLocaleString()}</span>
          {current > 0 && <span className="inline-flex items-center gap-0.5 text-signal"><Flame className="h-3 w-3" />{current}</span>}
        </button>
        {sprint && (
          <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 font-mono text-2xs text-paper" title="Sprint">
            <Timer className="h-3 w-3" /> {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
            <button onClick={() => setSprint(null)} aria-label="Stop sprint"><X className="h-3 w-3" /></button>
          </span>
        )}
        <button onClick={() => onFocus(!focus)} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs ${focus ? 'border-ink bg-ink text-paper' : 'border-rule bg-surface text-ink-2 hover:border-ink-3'}`} aria-pressed={focus} title="Focus mode (Esc to leave)">
          <Focus className="h-3 w-3" /> Focus
        </button>
      </span>

      {open && (
        <div className="absolute left-0 top-full z-40 mt-2 w-72 rounded-xl border border-rule bg-surface p-4 shadow-lift animate-fade-in">
          <p className="eyebrow">Today</p>
          <p className="display mt-1 text-3xl">{words.toLocaleString()} <span className="text-base text-ink-3">/ {data.goal.toLocaleString()} words</span></p>
          <div className="mt-3 flex items-center gap-4 text-sm">
            <span className="inline-flex items-center gap-1"><Flame className="h-4 w-4 text-signal" /> {current} day streak</span>
            <span className="text-ink-3">best {best}</span>
          </div>
          <div className="mt-4 grid grid-cols-7 gap-1" aria-label="Last five weeks">
            {days.map(({ d, n }) => (
              <span
                key={d.toDateString()}
                title={`${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${n} words`}
                className="aspect-square rounded-[3px]"
                style={{ background: n === 0 ? 'rgb(var(--sunken))' : n >= data.goal ? 'rgb(var(--chart))' : `rgb(var(--chart) / ${0.25 + 0.5 * Math.min(1, n / data.goal)})` }}
              />
            ))}
          </div>
          <label className="mt-4 flex items-center justify-between gap-2 text-sm">
            Daily goal
            <input type="number" min="50" max="20000" step="50" value={data.goal} onChange={(e) => setGoal(user, Number(e.target.value))} className="input-field w-24 py-1 text-right" />
          </label>
          <p className="mt-4 text-xs text-ink-2">Sprint</p>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {[10, 15, 25, 45].map((m) => (
              <button key={m} onClick={() => { setSprint({ endsAt: Date.now() + m * 60000, startWords: words, minutes: m }); setOpen(false); }} className="btn-secondary btn-sm px-0">{m} min</button>
            ))}
          </div>
          <p className="mt-3 text-2xs text-ink-3">Words you type or dictate count; pasted blocks don’t. A streak needs the goal met each day.</p>
        </div>
      )}
    </div>
  );
}
