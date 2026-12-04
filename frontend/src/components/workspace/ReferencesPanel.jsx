import React, { useMemo, useRef, useState } from 'react';
import { BookMarked, Download, FileUp, Loader2, Plus, Quote, RefreshCw, Search, Trash2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { STYLES, formatEntry, fromOpenAlex, newRefId, parseAny, parseName, toBibTeX, toRIS } from '../../lib/citations.js';
import { updateProject } from '../../lib/projects.js';
import { getSource, sourceErrorText } from '../../lib/sources.js';

const dedupeKey = (r) => (r.doi ? `doi:${r.doi.toLowerCase()}` : `t:${(r.title || '').toLowerCase().replace(/\W+/g, '')}`);

export function mergeRefs(existing, incoming) {
  const seen = new Set(existing.map(dedupeKey));
  const fresh = incoming.filter((r) => !seen.has(dedupeKey(r)) && seen.add(dedupeKey(r)));
  return { list: [...existing, ...fresh], added: fresh.length, skipped: incoming.length - fresh.length };
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function ReferencesPanel({ project, user, editable, citedOrder, onCite, onUpdateBibliography }) {
  const refs = project.references || [];
  const style = project.citationStyle || 'apa';
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState([]);
  const [mode, setMode] = useState(null); // 'doi' | 'manual' | 'import'
  const [doi, setDoi] = useState('');
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState({ title: '', authors: '', year: '', venue: '', doi: '' });
  const [pasted, setPasted] = useState('');
  const fileRef = useRef(null);

  const counts = useMemo(() => {
    const c = {};
    (citedOrder || []).forEach((id) => (c[id] = (c[id] || 0) + 1));
    return c;
  }, [citedOrder]);
  const shown = refs.filter((r) => !q || `${r.title} ${r.authors.map((a) => a.family).join(' ')} ${r.year}`.toLowerCase().includes(q.toLowerCase()));

  const save = (next, extra = {}) => updateProject(user, project.id, { references: next, ...extra }).catch(() => toast.error('Could not save references'));
  const addMany = async (incoming) => {
    const { list, added, skipped } = mergeRefs(refs, incoming);
    await save(list);
    toast.success(`${added} added${skipped ? ` · ${skipped} already there` : ''}`);
    setMode(null);
  };

  const byDoi = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { work } = await getSource('/api/scholar/doi', { doi });
      await addMany([fromOpenAlex(work)]);
      setDoi('');
    } catch (err) {
      toast.error(sourceErrorText(err));
    } finally {
      setBusy(false);
    }
  };
  const byHand = async (e) => {
    e.preventDefault();
    if (!manual.title.trim()) return toast.error('A title is needed');
    await addMany([
      {
        id: newRefId(), type: 'article', title: manual.title.trim(),
        authors: manual.authors.split(';').map(parseName).filter(Boolean),
        year: manual.year.trim(), venue: manual.venue.trim(), volume: '', issue: '', pages: '', publisher: '',
        doi: manual.doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''), url: '',
      },
    ]);
    setManual({ title: '', authors: '', year: '', venue: '', doi: '' });
  };
  const importText = async (text) => {
    const parsed = parseAny(text);
    if (!parsed.length) return toast.error('No BibTeX or RIS entries found');
    await addMany(parsed);
    setPasted('');
  };
  const onFile = async (e) => {
    const f = e.target.files?.[0];
    if (f) await importText(await f.text());
    e.target.value = '';
  };
  const remove = (id) => {
    if (counts[id] && !window.confirm('This reference is cited in the draft. Remove it anyway? The citation will show as [?].')) return;
    save(refs.filter((r) => r.id !== id));
  };

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 border-b border-rule p-4">
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="cite-style">Citation style</label>
          <select id="cite-style" value={style} disabled={!editable} onChange={(e) => save(refs, { citationStyle: e.target.value })} className="input-field flex-1 py-1.5 text-xs">
            {Object.entries(STYLES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          {editable && (
            <button onClick={onUpdateBibliography} className="btn-secondary btn-sm" title="Write the bibliography under the References heading">
              <RefreshCw className="h-3.5 w-3.5" /> Bibliography
            </button>
          )}
        </div>
        {editable && (
          <div className="grid grid-cols-3 gap-1.5">
            {[['doi', 'By DOI'], ['import', 'Import'], ['manual', 'By hand']].map(([id, label]) => (
              <button key={id} onClick={() => setMode(mode === id ? null : id)} aria-pressed={mode === id} className={`btn-sm rounded-full border ${mode === id ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2 hover:border-ink-3'}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        {mode === 'doi' && (
          <form onSubmit={byDoi} className="flex gap-2 animate-fade-in">
            <input value={doi} onChange={(e) => setDoi(e.target.value)} className="input-field flex-1 font-mono text-xs" placeholder="10.1038/s41586-…" aria-label="DOI" autoFocus />
            <button type="submit" disabled={busy || !doi.trim()} className="btn-primary btn-sm">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Add</button>
          </form>
        )}
        {mode === 'import' && (
          <div className="space-y-2 animate-fade-in">
            <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} rows={4} className="input-field resize-none font-mono text-[0.7rem]" placeholder="Paste BibTeX (@article{…}) or RIS (TY  - JOUR…)" aria-label="BibTeX or RIS" />
            <div className="flex gap-2">
              <button onClick={() => importText(pasted)} disabled={!pasted.trim()} className="btn-primary btn-sm flex-1">Import pasted</button>
              <button onClick={() => fileRef.current?.click()} className="btn-secondary btn-sm flex-1"><FileUp className="h-3.5 w-3.5" /> .bib / .ris file</button>
              <input ref={fileRef} type="file" accept=".bib,.ris,.txt,.bibtex" onChange={onFile} className="sr-only" />
            </div>
            <p className="text-2xs text-ink-3">Zotero, Mendeley, EndNote and Google Scholar all export these.</p>
          </div>
        )}
        {mode === 'manual' && (
          <form onSubmit={byHand} className="space-y-2 animate-fade-in">
            <input value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} className="input-field" placeholder="Title" aria-label="Title" />
            <input value={manual.authors} onChange={(e) => setManual({ ...manual, authors: e.target.value })} className="input-field" placeholder="Authors: Okafor, Amara; Iyer, Ravi" aria-label="Authors" />
            <div className="grid grid-cols-[5rem_1fr] gap-2">
              <input value={manual.year} onChange={(e) => setManual({ ...manual, year: e.target.value })} className="input-field" placeholder="Year" aria-label="Year" />
              <input value={manual.venue} onChange={(e) => setManual({ ...manual, venue: e.target.value })} className="input-field" placeholder="Journal / publisher" aria-label="Venue" />
            </div>
            <input value={manual.doi} onChange={(e) => setManual({ ...manual, doi: e.target.value })} className="input-field font-mono text-xs" placeholder="DOI (optional)" aria-label="DOI" />
            <button type="submit" className="btn-primary btn-sm w-full">Add reference</button>
          </form>
        )}
      </div>

      <div className="flex items-center gap-2 border-b border-rule px-4 py-2">
        <Search className="h-3.5 w-3.5 text-ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none" placeholder={`Search ${refs.length} references`} aria-label="Search references" />
        {picked.length > 0 && editable && (
          <button onClick={() => { onCite(picked); setPicked([]); }} className="btn-primary btn-sm"><Quote className="h-3 w-3" /> Cite {picked.length}</button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {refs.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-ink-3">
            <BookMarked className="mx-auto mb-2 h-6 w-6" />
            No references yet. Add one by DOI, import from your reference manager, or use “Add to project” in the Library.
          </div>
        ) : (
          <ul className="divide-y divide-rule">
            {shown.map((r) => (
              <li key={r.id} className="group flex gap-2.5 px-4 py-3">
                {editable && (
                  <input type="checkbox" checked={picked.includes(r.id)} onChange={() => setPicked(picked.includes(r.id) ? picked.filter((x) => x !== r.id) : [...picked, r.id])} className="mt-1 h-3.5 w-3.5 shrink-0" aria-label={`Select ${r.title}`} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-relaxed text-ink-2" dangerouslySetInnerHTML={{ __html: formatEntry(r, 'apa', 0).replace(/<a [^>]+>[^<]*<\/a>/, '') }} />
                  <p className="mt-1 flex items-center gap-3 text-2xs text-ink-3">
                    {counts[r.id] ? <span className="text-accent">cited {counts[r.id]}×</span> : <span>not cited yet</span>}
                    {editable && <button onClick={() => onCite([r.id])} className="font-medium text-accent hover:underline">Cite</button>}
                    {editable && <button onClick={() => remove(r.id)} className="opacity-0 hover:text-signal group-hover:opacity-100 focus:opacity-100" aria-label="Remove reference"><Trash2 className="h-3 w-3" /></button>}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {refs.length > 0 && (
        <div className="flex gap-2 border-t border-rule p-3">
          <button onClick={() => download(`${(project.title || 'references').replace(/\W+/g, '-').toLowerCase()}.bib`, toBibTeX(refs))} className="btn-ghost btn-sm flex-1"><Download className="h-3.5 w-3.5" /> BibTeX</button>
          <button onClick={() => download(`${(project.title || 'references').replace(/\W+/g, '-').toLowerCase()}.ris`, toRIS(refs))} className="btn-ghost btn-sm flex-1"><Download className="h-3.5 w-3.5" /> RIS</button>
        </div>
      )}
    </div>
  );
}
