import React from 'react';
import { Plus } from 'lucide-react';

export const KIND_LABEL = { character: 'Character', place: 'Place', object: 'Object', faction: 'Group', lore: 'Lore' };

// Floating list under the caret while typing @name.
export function MentionMenu({ state, onPick, onCreate }) {
  if (!state) return null;
  const { items, active, query, x, y } = state;
  return (
    <div className="fixed z-50 w-64 overflow-hidden rounded-xl border border-rule bg-surface py-1 text-sm shadow-lift animate-fade-in" style={{ left: x, top: y }} role="listbox" aria-label="Mention">
      {items.map((it, i) => (
        <button
          key={it.id}
          role="option"
          aria-selected={i === active}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(it);
          }}
          className={`flex w-full items-center gap-2 px-3 py-1.5 text-left ${i === active ? 'bg-accent-soft' : 'hover:bg-sunken'}`}
        >
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: it.color || 'rgb(var(--accent))' }} />
          <span className="min-w-0 flex-1 truncate">{it.name}</span>
          <span className="text-2xs text-ink-3">{KIND_LABEL[it.kind] || ''}</span>
        </button>
      ))}
      {query && (
        <button
          onMouseDown={(e) => {
            e.preventDefault();
            onCreate(query);
          }}
          className={`flex w-full items-center gap-2 border-t border-rule px-3 py-1.5 text-left text-ink-2 hover:bg-sunken ${items.length === active ? 'bg-accent-soft' : ''}`}
        >
          <Plus className="h-3.5 w-3.5" /> New entry “{query}”
        </button>
      )}
      {!items.length && !query && <p className="px-3 py-2 text-xs text-ink-3">Type a name from your wiki…</p>}
    </div>
  );
}

// Small card shown when hovering a mention in the manuscript.
export function MentionCard({ card }) {
  if (!card) return null;
  const { entry, x, y } = card;
  return (
    <div className="pointer-events-none fixed z-50 w-64 rounded-xl border border-rule bg-surface p-3 shadow-lift animate-fade-in" style={{ left: x, top: y }}>
      <p className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full" style={{ background: entry.color || 'rgb(var(--accent))' }} />
        <b className="font-serif text-base font-medium">{entry.name}</b>
        <span className="ml-auto text-2xs text-ink-3">{KIND_LABEL[entry.kind]}</span>
      </p>
      {entry.summary ? <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{entry.summary}</p> : <p className="mt-1.5 text-xs text-ink-3">No summary yet.</p>}
      <p className="mt-2 text-2xs text-ink-3">Click to open in the wiki</p>
    </div>
  );
}
