import React, { useEffect, useState } from 'react';
import { Minus, Plus, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'react-hot-toast';

function Shell({ title, onClose, children, onSave, onDelete }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-rule bg-surface shadow-lift animate-rise">
        <div className="flex items-center justify-between border-b border-rule px-5 py-3">
          <p className="display text-xl">{title}</p>
          <button onClick={onClose} className="icon-btn" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
        <div className="flex items-center justify-between border-t border-rule px-5 py-3">
          {onDelete ? <button onClick={onDelete} className="btn-ghost btn-sm text-signal"><Trash2 className="h-3.5 w-3.5" /> Remove</button> : <span />}
          <span className="flex gap-2">
            <button onClick={onClose} className="btn-ghost btn-sm">Cancel</button>
            <button onClick={onSave} className="btn-primary btn-sm">Save</button>
          </span>
        </div>
      </div>
    </div>
  );
}

export function TableDialog({ value, onSave, onDelete, onClose }) {
  const [rows, setRows] = useState(value?.rows?.length ? value.rows : [['Variable', 'Value'], ['', '']]);
  const [header, setHeader] = useState(value?.header !== false);
  const [caption, setCaption] = useState(value?.caption || '');
  const cols = rows[0]?.length || 1;
  const set = (r, c, v) => setRows(rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)));
  // Paste a block of cells from a spreadsheet (tab-separated).
  const onPaste = (e) => {
    const text = e.clipboardData.getData('text');
    if (!text.includes('\t')) return;
    e.preventDefault();
    const grid = text.trim().split(/\r?\n/).map((l) => l.split('\t'));
    const width = Math.max(...grid.map((r) => r.length));
    setRows(grid.map((r) => [...r, ...Array(width - r.length).fill('')]).slice(0, 40));
  };
  return (
    <Shell title={value ? 'Edit table' : 'Insert table'} onClose={onClose} onDelete={onDelete} onSave={() => onSave({ rows, header, caption })}>
      <label className="label" htmlFor="tcap">Caption</label>
      <input id="tcap" value={caption} onChange={(e) => setCaption(e.target.value)} className="input-field mb-4" placeholder="e.g. Participant characteristics by site" />
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-ink-3">Rows</span>
        <button onClick={() => rows.length > 1 && setRows(rows.slice(0, -1))} className="icon-btn h-7 w-7 border border-rule" aria-label="Remove row"><Minus className="h-3 w-3" /></button>
        <button onClick={() => rows.length < 40 && setRows([...rows, Array(cols).fill('')])} className="icon-btn h-7 w-7 border border-rule" aria-label="Add row"><Plus className="h-3 w-3" /></button>
        <span className="ml-3 text-ink-3">Columns</span>
        <button onClick={() => cols > 1 && setRows(rows.map((r) => r.slice(0, -1)))} className="icon-btn h-7 w-7 border border-rule" aria-label="Remove column"><Minus className="h-3 w-3" /></button>
        <button onClick={() => cols < 10 && setRows(rows.map((r) => [...r, '']))} className="icon-btn h-7 w-7 border border-rule" aria-label="Add column"><Plus className="h-3 w-3" /></button>
        <label className="ml-auto flex items-center gap-1.5 text-ink-2"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> First row is a header</label>
      </div>
      <div className="overflow-x-auto" onPaste={onPaste}>
        <table className="w-full border-collapse text-sm">
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j} className="border border-rule p-0">
                    <input value={c} onChange={(e) => set(i, j, e.target.value)} className={`w-full min-w-[6rem] bg-transparent px-2 py-1.5 focus:bg-accent-soft/40 focus:outline-none ${i === 0 && header ? 'font-semibold' : ''}`} aria-label={`Row ${i + 1}, column ${j + 1}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-2xs text-ink-3">Tip: paste cells copied from a spreadsheet.</p>
    </Shell>
  );
}

// Downscale an image file so it fits comfortably inside the document.
function shrink(file, max = 1400) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      let q = 0.85;
      let url = c.toDataURL('image/jpeg', q);
      while (url.length > 450000 && q > 0.4) url = c.toDataURL('image/jpeg', (q -= 0.1));
      URL.revokeObjectURL(img.src);
      resolve(url);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export function FigureDialog({ value, onSave, onDelete, onClose }) {
  const [src, setSrc] = useState(value?.src || '');
  const [caption, setCaption] = useState(value?.caption || '');
  const [alt, setAlt] = useState(value?.alt || '');
  const upload = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Choose an image file');
    try {
      setSrc(await shrink(f));
    } catch {
      toast.error('Could not read that image');
    }
  };
  return (
    <Shell title={value ? 'Edit figure' : 'Insert figure'} onClose={onClose} onDelete={onDelete} onSave={() => (src ? onSave({ src, caption, alt }) : toast.error('Add an image first'))}>
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="fsrc">Image link</label>
            <input id="fsrc" value={src.startsWith('data:') ? '' : src} onChange={(e) => setSrc(e.target.value)} className="input-field" placeholder="https://…" />
          </div>
          <label className="btn-secondary btn-sm cursor-pointer"><Upload className="h-3.5 w-3.5" /> Upload an image<input type="file" accept="image/*" onChange={upload} className="sr-only" /></label>
          <div>
            <label className="label" htmlFor="fcap">Caption</label>
            <textarea id="fcap" value={caption} onChange={(e) => setCaption(e.target.value)} rows={2} className="input-field resize-none" placeholder="What the reader should notice" />
          </div>
          <div>
            <label className="label" htmlFor="falt">Alt text <span className="text-ink-3">(for screen readers)</span></label>
            <input id="falt" value={alt} onChange={(e) => setAlt(e.target.value)} className="input-field" />
          </div>
        </div>
        <div className="flex items-center justify-center rounded-lg border border-dashed border-rule bg-sunken/40 p-2">
          {src ? <img src={src} alt="" className="max-h-48 rounded" /> : <span className="text-xs text-ink-3">Preview</span>}
        </div>
      </div>
    </Shell>
  );
}
