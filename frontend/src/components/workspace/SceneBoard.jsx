import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, FileText, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { updateProject } from '../../lib/projects.js';

const STATUS = {
  idea: { label: 'Idea', dot: 'bg-ink-3' },
  drafting: { label: 'Drafting', dot: 'bg-[#C77D2E]' },
  done: { label: 'Done', dot: 'bg-[#2F7D5B]' },
};
const COLORS = ['#F6DE78', '#F7B7A3', '#B9E3C6', '#BFD7F5', '#D9C6F2', '#F2F2EE'];
const uid = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// A corkboard: chapters are columns, scenes are index cards.
export default function SceneBoard({ project, user, editable, characters, onOpenScene }) {
  const [chapters, setChapters] = useState(project.chapters?.length ? project.chapters : [{ id: 'ch1', title: 'Chapter 1' }]);
  const [scenes, setScenes] = useState(project.scenes || []);
  const [editing, setEditing] = useState(null);
  const [drag, setDrag] = useState(null);
  const [filter, setFilter] = useState({ pov: '', status: '' });
  const saveTimer = useRef(null);
  const dirty = useRef(false);

  // Follow collaborators' changes unless we have unsaved edits.
  useEffect(() => {
    if (dirty.current) return;
    if (project.chapters?.length) setChapters(project.chapters);
    setScenes(project.scenes || []);
  }, [project.chapters, project.scenes]);

  const commit = (nextChapters, nextScenes) => {
    setChapters(nextChapters);
    setScenes(nextScenes);
    if (!editable) return;
    dirty.current = true;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await updateProject(user, project.id, { chapters: nextChapters, scenes: nextScenes });
      } catch {
        toast.error('Could not save the board');
      }
      dirty.current = false;
    }, 600);
  };
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const inChapter = (cid) => scenes.filter((s) => s.chapterId === cid);
  const visible = (s) => (!filter.pov || s.pov === filter.pov) && (!filter.status || s.status === filter.status);
  const povs = useMemo(() => [...new Set(scenes.map((s) => s.pov).filter(Boolean))], [scenes]);

  const addScene = (chapterId) => {
    const s = { id: uid('s'), chapterId, title: 'New scene', summary: '', pov: '', status: 'idea', color: COLORS[scenes.length % COLORS.length] };
    commit(chapters, [...scenes, s]);
    setEditing(s);
  };
  const addChapter = () => commit([...chapters, { id: uid('c'), title: `Chapter ${chapters.length + 1}` }], scenes);
  const renameChapter = (id, title) => commit(chapters.map((c) => (c.id === id ? { ...c, title } : c)), scenes);
  const removeChapter = (id) => {
    if (inChapter(id).length && !window.confirm('Delete this chapter and its scene cards? (The draft itself is untouched.)')) return;
    commit(chapters.filter((c) => c.id !== id), scenes.filter((s) => s.chapterId !== id));
  };

  // Move a scene to a chapter, before a given scene (or to the end).
  const move = (sceneId, chapterId, beforeId) => {
    const s = scenes.find((x) => x.id === sceneId);
    if (!s || sceneId === beforeId) return;
    const rest = scenes.filter((x) => x.id !== sceneId);
    const moved = { ...s, chapterId };
    let idx = beforeId ? rest.findIndex((x) => x.id === beforeId) : -1;
    if (idx === -1) {
      const lastInCh = rest.map((x, i) => (x.chapterId === chapterId ? i : -1)).filter((i) => i >= 0).pop();
      idx = lastInCh === undefined ? rest.length : lastInCh + 1;
    }
    commit(chapters, [...rest.slice(0, idx), moved, ...rest.slice(idx)]);
  };
  const nudge = (s, dir) => {
    const list = inChapter(s.chapterId);
    const i = list.findIndex((x) => x.id === s.id);
    const ci = chapters.findIndex((c) => c.id === s.chapterId);
    if (dir === 'up' && i > 0) move(s.id, s.chapterId, list[i - 1].id);
    if (dir === 'down' && i < list.length - 1) move(s.id, s.chapterId, list[i + 2]?.id || null);
    if (dir === 'left' && ci > 0) move(s.id, chapters[ci - 1].id, null);
    if (dir === 'right' && ci < chapters.length - 1) move(s.id, chapters[ci + 1].id, null);
  };

  const totals = { all: scenes.length, done: scenes.filter((s) => s.status === 'done').length };

  return (
    <div className="flex h-full min-h-0 flex-col bg-paper">
      <div className="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2.5 sm:px-8">
        <p className="text-sm"><b className="font-medium">{totals.all}</b> scenes · <span className="text-[#2F7D5B]">{totals.done} done</span></p>
        <span className="ml-auto flex flex-wrap gap-1.5 text-xs">
          <select value={filter.pov} onChange={(e) => setFilter({ ...filter, pov: e.target.value })} className="rounded-full border border-rule bg-surface py-0.5 pl-2 pr-6" aria-label="Filter by point of view">
            <option value="">Any POV</option>
            {povs.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })} className="rounded-full border border-rule bg-surface py-0.5 pl-2 pr-6" aria-label="Filter by status">
            <option value="">Any status</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </span>
      </div>

      <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto p-4 sm:px-8 sm:py-6">
        {chapters.map((c) => (
          <section
            key={c.id}
            className={`flex w-64 shrink-0 flex-col rounded-2xl border bg-sunken/50 transition-colors ${drag?.over === c.id ? 'border-accent bg-accent-soft/40' : 'border-rule'}`}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              if (drag.over !== c.id) setDrag({ ...drag, over: c.id });
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (drag) move(drag.id, c.id, drag.before || null);
              setDrag(null);
            }}
            aria-label={c.title}
          >
            <header className="flex items-center gap-1 px-3 pb-1 pt-3">
              <input value={c.title} onChange={(e) => renameChapter(c.id, e.target.value)} readOnly={!editable} className="min-w-0 flex-1 rounded bg-transparent font-serif text-lg focus:bg-surface focus:outline-none" aria-label="Chapter title" />
              <span className="font-mono text-2xs text-ink-3">{inChapter(c.id).length}</span>
              {editable && chapters.length > 1 && <button onClick={() => removeChapter(c.id)} className="icon-btn h-6 w-6" aria-label={`Delete ${c.title}`}><Trash2 className="h-3 w-3" /></button>}
            </header>
            <ol className="flex min-h-[4rem] flex-1 flex-col gap-2 overflow-y-auto px-3 pb-3">
              {inChapter(c.id).filter(visible).map((s) => (
                <li
                  key={s.id}
                  draggable={editable}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', s.id);
                    setDrag({ id: s.id, over: c.id });
                  }}
                  onDragEnd={() => setDrag(null)}
                  onDragOver={(e) => {
                    if (!drag || drag.id === s.id) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (drag.before !== s.id || drag.over !== c.id) setDrag({ ...drag, over: c.id, before: s.id });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (drag) move(drag.id, c.id, s.id);
                    setDrag(null);
                  }}
                  className={`group relative rounded-lg border border-rule bg-surface shadow-sm transition-all ${editable ? 'cursor-grab active:cursor-grabbing' : ''} ${drag?.id === s.id ? 'opacity-40' : ''} ${drag?.before === s.id ? 'mt-3 before:absolute before:-top-2 before:left-2 before:right-2 before:h-0.5 before:rounded before:bg-accent' : ''}`}
                >
                  <span className="absolute inset-x-0 top-0 h-1.5 rounded-t-lg" style={{ background: s.color }} />
                  <button onClick={() => setEditing(s)} className="block w-full px-3 pb-2.5 pt-3.5 text-left">
                    <span className="flex items-center gap-1.5 text-2xs text-ink-3">
                      <span className={`h-1.5 w-1.5 rounded-full ${STATUS[s.status]?.dot}`} /> {STATUS[s.status]?.label}
                      {s.pov && <span className="ml-auto truncate rounded-full bg-sunken px-1.5">{s.pov}</span>}
                    </span>
                    <span className="mt-1 block font-serif text-[0.98rem] leading-snug">{s.title}</span>
                    {s.summary && <span className="mt-1 line-clamp-3 block text-xs leading-relaxed text-ink-2">{s.summary}</span>}
                  </button>
                  {editable && (
                    <span className="flex justify-end gap-0.5 px-1.5 pb-1.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                      {[['left', ArrowLeft], ['up', ArrowUp], ['down', ArrowDown], ['right', ArrowRight]].map(([d, I]) => (
                        <button key={d} onClick={() => nudge(s, d)} className="icon-btn h-6 w-6" aria-label={`Move ${s.title} ${d}`}><I className="h-3 w-3" /></button>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ol>
            {editable && (
              <button onClick={() => addScene(c.id)} className="mx-3 mb-3 inline-flex items-center justify-center gap-1 rounded-lg border border-dashed border-rule py-1.5 text-xs text-ink-2 hover:border-ink-3 hover:text-ink">
                <Plus className="h-3.5 w-3.5" /> Scene
              </button>
            )}
          </section>
        ))}
        {editable && (
          <button onClick={addChapter} className="flex w-48 shrink-0 items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-rule text-sm text-ink-2 hover:border-ink-3 hover:text-ink">
            <Plus className="h-4 w-4" /> Chapter
          </button>
        )}
      </div>

      {editing && (
        <SceneDialog
          scene={scenes.find((s) => s.id === editing.id) || editing}
          chapters={chapters}
          characters={characters}
          editable={editable}
          onClose={() => setEditing(null)}
          onChange={(next) => commit(chapters, scenes.map((s) => (s.id === next.id ? next : s)))}
          onDelete={() => {
            commit(chapters, scenes.filter((s) => s.id !== editing.id));
            setEditing(null);
          }}
          onOpen={() => {
            setEditing(null);
            onOpenScene(editing.title);
          }}
        />
      )}
    </div>
  );
}

function SceneDialog({ scene, chapters, characters, editable, onChange, onDelete, onClose, onOpen }) {
  const set = (k, v) => onChange({ ...scene, [k]: v });
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Scene" className="w-full max-w-lg overflow-hidden rounded-2xl border border-rule bg-surface shadow-lift animate-rise">
        <div className="h-2" style={{ background: scene.color }} />
        <div className="space-y-3 p-5">
          <div className="flex items-start gap-2">
            <input value={scene.title} onChange={(e) => set('title', e.target.value)} readOnly={!editable} className="min-w-0 flex-1 bg-transparent font-serif text-2xl focus:outline-none" aria-label="Scene title" autoFocus={editable} />
            <button onClick={onClose} className="icon-btn" aria-label="Close"><X className="h-4 w-4" /></button>
          </div>
          <textarea value={scene.summary} onChange={(e) => set('summary', e.target.value)} readOnly={!editable} rows={4} className="input-field resize-none" placeholder="What happens? Goal · conflict · outcome." aria-label="Summary" />
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-ink-2">Point of view
              <input list="pov-list" value={scene.pov} onChange={(e) => set('pov', e.target.value)} readOnly={!editable} className="input-field mt-1" placeholder="Whose eyes?" />
              <datalist id="pov-list">{characters.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <label className="text-xs text-ink-2">Chapter
              <select value={scene.chapterId} onChange={(e) => set('chapterId', e.target.value)} disabled={!editable} className="input-field mt-1">
                {chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {Object.entries(STATUS).map(([k, v]) => (
              <button key={k} disabled={!editable} onClick={() => set('status', k)} aria-pressed={scene.status === k} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs ${scene.status === k ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2'}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${v.dot}`} /> {v.label}
              </button>
            ))}
            <span className="ml-auto flex gap-1">
              {COLORS.map((c) => (
                <button key={c} disabled={!editable} onClick={() => set('color', c)} className={`h-5 w-5 rounded-full border ${scene.color === c ? 'border-ink ring-2 ring-ink/20' : 'border-rule'}`} style={{ background: c }} aria-label="Card colour" />
              ))}
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-rule px-5 py-3">
          {editable ? <button onClick={onDelete} className="btn-ghost btn-sm text-signal"><Trash2 className="h-3.5 w-3.5" /> Delete card</button> : <span />}
          <button onClick={onOpen} className="btn-secondary btn-sm"><FileText className="h-3.5 w-3.5" /> Open in draft</button>
        </div>
      </div>
    </div>
  );
}
