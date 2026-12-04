import React, { useEffect, useMemo, useState } from 'react';
import { diffWords } from 'diff';
import { GitCompare, History, RotateCcw, Save, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { saveVersion, subscribeVersions } from '../../lib/collab.js';
import { manuscriptStats } from '../../lib/format.js';

// Plain text with paragraph breaks, so a diff reads like the document.
export function htmlToText(html = '') {
  const withBreaks = html.replace(/<\/(p|h[1-6]|li|blockquote|pre|figure|table|tr)>/gi, '\n\n').replace(/<br\s*\/?>/gi, '\n');
  const doc = new DOMParser().parseFromString(withBreaks, 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

function nextLabel(versions, stories) {
  const last = versions[0]?.label || '';
  const m = last.match(/^v(\d+)\.(\d+)$/);
  if (m) return `v${m[1]}.${Number(m[2]) + 1}`;
  const d = last.match(/^Draft (\d+)$/);
  if (d) return `Draft ${Number(d[1]) + 1}`;
  return stories ? `Draft ${versions.length + 1}` : `v0.${versions.length + 1}`;
}

const when = (ms) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function VersionsPanel({ project, user, content, title, editable, stories, onRestore }) {
  const [versions, setVersions] = useState(null);
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [diff, setDiff] = useState(null); // { a: version|null(current), b: version|'current' }

  useEffect(() => subscribeVersions(user, project, setVersions), [user, project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (versions) setLabel(nextLabel(versions, stories));
  }, [versions?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (e) => {
    e.preventDefault();
    if (!label.trim()) return;
    setSaving(true);
    try {
      await saveVersion(user, project, { label, note, content, title, words: manuscriptStats(content).words });
      setNote('');
      toast.success(`Saved ${label.trim()}`);
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Could not save the version');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {editable && (
        <form onSubmit={save} className="space-y-2 border-b border-rule p-4">
          <p className="text-xs text-ink-3">A version is a named snapshot you can compare against or go back to. Autosave keeps the draft; versions mark the moments that matter.</p>
          <div className="flex gap-2">
            <input value={label} onChange={(e) => setLabel(e.target.value)} className="input-field w-28 font-mono" aria-label="Version label" maxLength={40} />
            <input value={note} onChange={(e) => setNote(e.target.value)} className="input-field flex-1" placeholder="What changed?" aria-label="What changed" maxLength={500} />
          </div>
          <button type="submit" disabled={saving || !label.trim()} className="btn-primary btn-sm w-full"><Save className="h-3.5 w-3.5" /> Save version</button>
        </form>
      )}
      <div className="flex-1 overflow-y-auto p-4">
        {versions === null && <p className="text-sm text-ink-3">Loading…</p>}
        {versions?.length === 0 && (
          <div className="py-10 text-center text-sm text-ink-3">
            <History className="mx-auto mb-2 h-6 w-6" /> No versions yet.
          </div>
        )}
        <ol className="relative ml-1 border-l border-rule">
          {versions?.map((v, i) => (
            <li key={v.id} className="relative pb-5 pl-5 last:pb-0">
              <span className={`absolute -left-[5px] top-1.5 h-[9px] w-[9px] rounded-full ${i === 0 ? 'bg-ink' : 'border border-ink-3 bg-surface'}`} />
              <p className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-sm font-medium">{v.label}</span>
                <span className="font-mono text-[0.6rem] text-ink-3">{when(v.createdAt)}</span>
              </p>
              {v.note && <p className="mt-0.5 text-sm text-ink-2">{v.note}</p>}
              <p className="mt-0.5 text-2xs text-ink-3">{v.createdByName} · {(v.words || 0).toLocaleString()} words</p>
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                <button onClick={() => setDiff({ a: v, b: 'current' })} className="inline-flex items-center gap-1 text-accent hover:underline"><GitCompare className="h-3 w-3" /> vs current</button>
                {versions[i + 1] && <button onClick={() => setDiff({ a: versions[i + 1], b: v })} className="text-ink-2 hover:underline">vs {versions[i + 1].label}</button>}
                {editable && (
                  <button
                    onClick={() => {
                      if (window.confirm(`Replace the current draft with ${v.label}? Save a version first if you want to keep what’s there now.`)) {
                        onRestore(v.content);
                        toast(`Restored ${v.label}`);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-ink-2 hover:text-ink hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" /> Restore
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
      {diff && <DiffView older={diff.a} newer={diff.b === 'current' ? { label: 'Current draft', content } : diff.b} onClose={() => setDiff(null)} />}
    </div>
  );
}

export function DiffView({ older, newer, onClose }) {
  const parts = useMemo(() => diffWords(htmlToText(older.content), htmlToText(newer.content)), [older, newer]);
  const added = parts.filter((p) => p.added).reduce((n, p) => n + p.value.split(/\s+/).filter(Boolean).length, 0);
  const removed = parts.filter((p) => p.removed).reduce((n, p) => n + p.value.split(/\s+/).filter(Boolean).length, 0);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-3 animate-fade-in sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Compare versions" className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-rule bg-surface shadow-lift animate-rise">
        <div className="flex items-center justify-between gap-4 border-b border-rule px-5 py-3">
          <p className="text-sm">
            <span className="font-mono font-medium">{older.label}</span> <span className="text-ink-3">→</span> <span className="font-mono font-medium">{newer.label}</span>
            <span className="ml-3 text-xs"><span className="text-[#2F7D5B]">+{added}</span> · <span className="text-signal">−{removed}</span> words</span>
          </p>
          <button onClick={onClose} className="icon-btn" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="overflow-y-auto whitespace-pre-wrap px-6 py-5 font-reading text-[1.02rem] leading-relaxed">
          {parts.map((p, i) =>
            p.added ? <ins key={i} className="rounded-sm bg-[#2F7D5B]/15 text-[#1f5c42] no-underline">{p.value}</ins>
            : p.removed ? <del key={i} className="rounded-sm bg-signal-soft text-signal">{p.value}</del>
            : <span key={i}>{p.value}</span>
          )}
          {added === 0 && removed === 0 && <p className="text-sm text-ink-3">No differences.</p>}
        </div>
      </div>
    </div>
  );
}
