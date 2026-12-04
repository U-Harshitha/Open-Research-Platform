import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, AtSign, Maximize2, Network, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { updateProject } from '../../lib/projects.js';
import { KIND_LABEL } from '../editor/MentionMenu.jsx';

export const KIND_COLOR = { character: '#D2492A', place: '#2F7A9A', object: '#C77D2E', faction: '#6B4FA8', lore: '#3E8E6A' };
const newId = () => `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function newEntry(name, kind = 'character') {
  return { id: newId(), name: name.trim(), kind, summary: '', details: '', color: KIND_COLOR[kind] };
}

export default function WikiPanel({ project, user, editable, content, focusId, onInsertMention }) {
  const wiki = project.wiki || [];
  const relations = project.relations || [];
  const [tab, setTab] = useState('entries');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [openId, setOpenId] = useState(focusId || null);
  const [bigMap, setBigMap] = useState(false);

  useEffect(() => {
    if (focusId) {
      setOpenId(focusId);
      setTab('entries');
    }
  }, [focusId]);

  const save = (patch) => updateProject(user, project.id, patch).catch(() => toast.error('Could not save the wiki'));
  const mentions = useMemo(() => {
    const m = {};
    for (const match of (content || '').matchAll(/class="ql-mention"[^>]*data-id="([^"]+)"|data-id="([^"]+)"[^>]*class="ql-mention"/g)) {
      const id = match[1] || match[2];
      m[id] = (m[id] || 0) + 1;
    }
    return m;
  }, [content]);

  const add = () => {
    const e = newEntry(q || 'New entry', kind || 'character');
    save({ wiki: [...wiki, e] });
    setQ('');
    setOpenId(e.id);
  };
  const shown = wiki.filter((e) => (!kind || e.kind === kind) && (!q || e.name.toLowerCase().includes(q.toLowerCase())));
  const open = wiki.find((e) => e.id === openId);

  if (open) {
    return (
      <EntryView
        entry={open}
        editable={editable}
        mentions={mentions[open.id] || 0}
        relations={relations.filter((r) => r.from === open.id || r.to === open.id)}
        wiki={wiki}
        onBack={() => setOpenId(null)}
        onChange={(next) => save({ wiki: wiki.map((e) => (e.id === next.id ? next : e)) })}
        onDelete={() => {
          if (!window.confirm(`Delete “${open.name}”? Mentions in the draft stay as plain names.`)) return;
          save({ wiki: wiki.filter((e) => e.id !== open.id), relations: relations.filter((r) => r.from !== open.id && r.to !== open.id) });
          setOpenId(null);
        }}
        onInsert={() => onInsertMention(open)}
        onOpen={setOpenId}
      />
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="grid grid-cols-2 gap-1 border-b border-rule p-2">
        {[['entries', 'Entries'], ['map', 'Relationships']].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id} className={`rounded-lg py-1.5 text-xs font-medium ${tab === id ? 'bg-sunken text-ink' : 'text-ink-3 hover:text-ink'}`}>{label}</button>
        ))}
      </div>

      {tab === 'entries' ? (
        <>
          <div className="space-y-2 border-b border-rule p-3">
            <div className="flex items-center gap-2">
              <span className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
                <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && editable && q.trim() && !shown.length && add()} className="input-field py-1.5 pl-8" placeholder="Find or add…" aria-label="Find or add an entry" />
              </span>
              {editable && <button onClick={add} className="btn-primary btn-sm" title="New entry"><Plus className="h-3.5 w-3.5" /></button>}
            </div>
            <div className="flex flex-wrap gap-1">
              {['', ...Object.keys(KIND_LABEL)].map((k) => (
                <button key={k || 'all'} onClick={() => setKind(k)} aria-pressed={kind === k} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs ${kind === k ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2'}`}>
                  {k && <span className="h-1.5 w-1.5 rounded-full" style={{ background: KIND_COLOR[k] }} />}
                  {k ? KIND_LABEL[k] : 'All'}
                </button>
              ))}
            </div>
            <p className="text-2xs text-ink-3">Type <b>@</b> in the draft to mention an entry.</p>
          </div>
          <ul className="flex-1 divide-y divide-rule overflow-y-auto">
            {shown.length === 0 && <li className="px-5 py-10 text-center text-sm text-ink-3">{wiki.length ? 'Nothing matches.' : 'Your characters, places and lore live here.'}</li>}
            {shown.map((e) => (
              <li key={e.id}>
                <button onClick={() => setOpenId(e.id)} className="flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-sunken/50">
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: e.color || KIND_COLOR[e.kind] }} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-serif text-[0.98rem]">{e.name}</span>
                      <span className="shrink-0 font-mono text-[0.6rem] text-ink-3">{mentions[e.id] || 0}×</span>
                    </span>
                    <span className="block truncate text-xs text-ink-3">{KIND_LABEL[e.kind]}{e.summary ? ` · ${e.summary}` : ''}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <RelationMap wiki={wiki} relations={relations} onOpen={setOpenId} height={340} />
            <button onClick={() => setBigMap(true)} className="icon-btn absolute right-2 top-2 border border-rule bg-surface" aria-label="Enlarge map"><Maximize2 className="h-3.5 w-3.5" /></button>
          </div>
          {editable && <RelationForm wiki={wiki} onAdd={(r) => save({ relations: [...relations, r] })} />}
          {relations.length > 0 && (
            <ul className="max-h-40 overflow-y-auto border-t border-rule text-xs">
              {relations.map((r) => {
                const a = wiki.find((e) => e.id === r.from);
                const b = wiki.find((e) => e.id === r.to);
                return (
                  <li key={r.id} className="group flex items-center gap-1 px-4 py-1.5">
                    <span className="truncate">{a?.name}</span> <span className="text-ink-3">— {r.label} →</span> <span className="truncate">{b?.name}</span>
                    {editable && <button onClick={() => save({ relations: relations.filter((x) => x.id !== r.id) })} className="ml-auto opacity-0 hover:text-signal group-hover:opacity-100" aria-label="Remove relationship"><Trash2 className="h-3 w-3" /></button>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {bigMap && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && setBigMap(false)}>
          <div role="dialog" aria-modal="true" aria-label="Relationship map" className="relative h-[80vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-rule bg-surface shadow-lift animate-rise">
            <p className="absolute left-5 top-4 z-10 flex items-center gap-2 font-serif text-xl"><Network className="h-5 w-5" /> Who’s who</p>
            <button onClick={() => setBigMap(false)} className="icon-btn absolute right-3 top-3 z-10" aria-label="Close"><X className="h-4 w-4" /></button>
            <RelationMap wiki={wiki} relations={relations} onOpen={(id) => { setBigMap(false); setOpenId(id); }} height="100%" big />
          </div>
        </div>
      )}
    </div>
  );
}

function EntryView({ entry, editable, mentions, relations, wiki, onBack, onChange, onDelete, onInsert, onOpen }) {
  const [draft, setDraft] = useState(entry);
  const timer = useRef(null);
  useEffect(() => setDraft(entry), [entry.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => {
    const next = { ...draft, [k]: v, ...(k === 'kind' ? { color: KIND_COLOR[v] } : {}) };
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(next), 500);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-rule px-3 py-2">
        <button onClick={onBack} className="btn-ghost btn-sm"><ArrowLeft className="h-3.5 w-3.5" /> Wiki</button>
        {editable && <button onClick={onDelete} className="icon-btn h-7 w-7 hover:text-signal" aria-label="Delete entry"><Trash2 className="h-3.5 w-3.5" /></button>}
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        <input value={draft.name} onChange={(e) => set('name', e.target.value)} readOnly={!editable} className="w-full bg-transparent font-serif text-2xl focus:outline-none" aria-label="Name" />
        <div className="flex flex-wrap gap-1">
          {Object.entries(KIND_LABEL).map(([k, label]) => (
            <button key={k} disabled={!editable} onClick={() => set('kind', k)} aria-pressed={draft.kind === k} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs ${draft.kind === k ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2'}`}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: KIND_COLOR[k] }} /> {label}
            </button>
          ))}
        </div>
        <textarea value={draft.summary} onChange={(e) => set('summary', e.target.value)} readOnly={!editable} rows={2} maxLength={240} className="input-field resize-none" placeholder="One line — shown when you hover a mention" aria-label="Summary" />
        <textarea value={draft.details} onChange={(e) => set('details', e.target.value)} readOnly={!editable} rows={8} className="input-field resize-y font-reading text-[0.95rem]" placeholder={draft.kind === 'character' ? 'Want, need, wound, voice, appearance, secrets…' : 'History, rules, what it looks and sounds like…'} aria-label="Details" />
        <p className="text-xs text-ink-3">Mentioned {mentions}× in the draft</p>
        {editable && <button onClick={onInsert} className="btn-secondary btn-sm"><AtSign className="h-3.5 w-3.5" /> Mention at cursor</button>}
        {relations.length > 0 && (
          <div>
            <p className="eyebrow mb-1.5">Relationships</p>
            <ul className="space-y-1 text-sm">
              {relations.map((r) => {
                const otherId = r.from === entry.id ? r.to : r.from;
                const other = wiki.find((e) => e.id === otherId);
                return (
                  <li key={r.id}>
                    <span className="text-ink-3">{r.from === entry.id ? `${r.label} →` : `← ${r.label}`}</span>{' '}
                    <button onClick={() => onOpen(otherId)} className="hover:text-accent hover:underline">{other?.name}</button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function RelationForm({ wiki, onAdd }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [label, setLabel] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (!from || !to || from === to || !label.trim()) return toast.error('Pick two different entries and a label');
    onAdd({ id: newId(), from, to, label: label.trim().slice(0, 40) });
    setLabel('');
  };
  return (
    <form onSubmit={submit} className="grid grid-cols-[1fr_auto] gap-1.5 border-t border-rule p-3">
      <select value={from} onChange={(e) => setFrom(e.target.value)} className="input-field py-1 text-xs" aria-label="From">
        <option value="">From…</option>
        {wiki.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </select>
      <span />
      <input value={label} onChange={(e) => setLabel(e.target.value)} className="input-field py-1 text-xs" placeholder="is the sister of, rules, haunts…" aria-label="Relationship" />
      <span />
      <select value={to} onChange={(e) => setTo(e.target.value)} className="input-field py-1 text-xs" aria-label="To">
        <option value="">To…</option>
        {wiki.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </select>
      <button type="submit" className="btn-primary btn-sm">Link</button>
    </form>
  );
}

// Tiny force-directed layout; drag nodes to arrange.
export function RelationMap({ wiki, relations, onOpen, height = 320, big = false }) {
  const wrap = useRef(null);
  const [size, setSize] = useState({ w: 320, h: 320 });
  const [pos, setPos] = useState({});
  const dragging = useRef(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const key = wiki.map((w) => w.id).join(',') + '|' + relations.map((r) => `${r.from}>${r.to}`).join(',');
  useEffect(() => {
    const { w, h } = size;
    const nodes = wiki.map((n, i) => {
      const a = (i / Math.max(1, wiki.length)) * Math.PI * 2;
      return { id: n.id, x: w / 2 + Math.cos(a) * w * 0.3, y: h / 2 + Math.sin(a) * h * 0.3, vx: 0, vy: 0 };
    });
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    for (let step = 0; step < 220; step++) {
      for (const a of nodes)
        for (const b of nodes) {
          if (a === b) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = Math.max(dx * dx + dy * dy, 30);
          const f = (big ? 5200 : 2400) / d2;
          a.vx += (dx / Math.sqrt(d2)) * f;
          a.vy += (dy / Math.sqrt(d2)) * f;
        }
      for (const r of relations) {
        const a = byId[r.from];
        const b = byId[r.to];
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const f = (d - (big ? 210 : 140)) * 0.02;
        a.vx += (dx / d) * f;
        a.vy += (dy / d) * f;
        b.vx -= (dx / d) * f;
        b.vy -= (dy / d) * f;
      }
      for (const n of nodes) {
        n.vx += (w / 2 - n.x) * 0.004;
        n.vy += (h / 2 - n.y) * 0.004;
        n.x = Math.max(40, Math.min(w - 40, n.x + n.vx * 0.5));
        n.y = Math.max(24, Math.min(h - 24, n.y + n.vy * 0.5));
        n.vx *= 0.6;
        n.vy *= 0.6;
      }
    }
    setPos(Object.fromEntries(nodes.map((n) => [n.id, { x: n.x, y: n.y }])));
  }, [key, size.w, size.h, big]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMove = (e) => {
    if (!dragging.current) return;
    const r = wrap.current.getBoundingClientRect();
    const id = dragging.current;
    setPos((p) => ({ ...p, [id]: { x: e.clientX - r.left, y: e.clientY - r.top } }));
  };

  if (!wiki.length) return <div ref={wrap} className="flex items-center justify-center text-sm text-ink-3" style={{ height }}>Add wiki entries to see the map.</div>;

  return (
    <div ref={wrap} style={{ height }} className="relative touch-none select-none" onPointerMove={onMove} onPointerUp={() => (dragging.current = null)} onPointerLeave={() => (dragging.current = null)}>
      <svg width={size.w} height={size.h} className="absolute inset-0" role="img" aria-label="Relationship map">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill="rgb(var(--ink-3))" />
          </marker>
        </defs>
        {relations.map((r) => {
          const a = pos[r.from];
          const b = pos[r.to];
          if (!a || !b) return null;
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          return (
            <g key={r.id}>
              <line x1={a.x} y1={a.y} x2={b.x - (b.x - a.x) * 0.12} y2={b.y - (b.y - a.y) * 0.12} stroke="rgb(var(--ink-3))" strokeWidth="1.2" markerEnd="url(#arrow)" />
              <text x={mx} y={my - 4} textAnchor="middle" className="fill-ink-2" style={{ fontSize: big ? 12 : 10, fontFamily: 'IBM Plex Sans' }}>{r.label}</text>
            </g>
          );
        })}
      </svg>
      {wiki.map((n) => {
        const p = pos[n.id];
        if (!p) return null;
        return (
          <button
            key={n.id}
            onPointerDown={(e) => {
              dragging.current = n.id;
              e.currentTarget.setPointerCapture?.(e.pointerId);
            }}
            onDoubleClick={() => onOpen(n.id)}
            onKeyDown={(e) => e.key === 'Enter' && onOpen(n.id)}
            title="Drag to move · double-click to open"
            className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-grab whitespace-nowrap rounded-full border-2 bg-surface px-2.5 py-0.5 font-serif shadow-sm active:cursor-grabbing ${big ? 'text-base' : 'text-xs'}`}
            style={{ left: p.x, top: p.y, borderColor: n.color || KIND_COLOR[n.kind] }}
          >
            {n.name}
          </button>
        );
      })}
    </div>
  );
}
