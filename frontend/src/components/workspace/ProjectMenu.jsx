import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, ArchiveRestore, DoorOpen, ExternalLink, MoreHorizontal, Trash2, Users } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { canSync, deleteProject, leaveProject, roleOf, setArchived } from '../../lib/collab.js';

export default function ProjectMenu({ project, user, onShare }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [typed, setTyped] = useState('');
  const ref = useRef(null);
  const navigate = useNavigate();
  const role = roleOf(project, user.uid);
  const owner = role === 'owner';

  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const act = async (fn, ok) => {
    setOpen(false);
    try {
      await fn();
      if (ok) toast(ok);
    } catch (e) {
      console.error(e);
      toast.error('That didn’t work — please try again.');
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="icon-btn" aria-label="Project menu" aria-expanded={open}><MoreHorizontal className="h-4 w-4" /></button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-56 overflow-hidden rounded-xl border border-rule bg-surface py-1 text-sm shadow-lift animate-fade-in">
          <button onClick={() => { setOpen(false); onShare(); }} className="flex w-full items-center gap-2 px-4 py-2 hover:bg-sunken"><Users className="h-4 w-4" /> Share & people</button>
          {canSync(user, project) && (
            <button onClick={() => window.open(`${import.meta.env.BASE_URL}p/${project.id}`, '_blank')} className="flex w-full items-center gap-2 px-4 py-2 hover:bg-sunken"><ExternalLink className="h-4 w-4" /> View public page</button>
          )}
          {(owner || role === 'editor') && (
            project.archived ? (
              <button onClick={() => act(() => setArchived(user, project, false), 'Restored from the archive')} className="flex w-full items-center gap-2 px-4 py-2 hover:bg-sunken"><ArchiveRestore className="h-4 w-4" /> Unarchive</button>
            ) : (
              <button onClick={() => act(() => setArchived(user, project, true), 'Archived — find it under Archived in your list')} className="flex w-full items-center gap-2 px-4 py-2 hover:bg-sunken"><Archive className="h-4 w-4" /> Archive</button>
            )
          )}
          {!owner && canSync(user, project) && (
            <button onClick={() => act(async () => { await leaveProject(user, project); navigate('/workspace'); }, 'You left the project')} className="flex w-full items-center gap-2 px-4 py-2 hover:bg-sunken"><DoorOpen className="h-4 w-4" /> Leave project</button>
          )}
          {owner && (
            <button onClick={() => { setOpen(false); setConfirm(true); }} className="flex w-full items-center gap-2 border-t border-rule px-4 py-2 text-signal hover:bg-signal-soft"><Trash2 className="h-4 w-4" /> Delete…</button>
          )}
        </div>
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && setConfirm(false)}>
          <div role="alertdialog" aria-modal="true" aria-label="Delete project" className="w-full max-w-md rounded-2xl border border-rule bg-surface p-6 shadow-lift animate-rise">
            <p className="display text-2xl">Delete “{project.title}”?</p>
            <p className="mt-2 text-sm text-ink-2">This removes the draft for everyone it’s shared with. It can’t be undone. Archive it instead if you might want it back.</p>
            <label className="label mt-5" htmlFor="confirm-title">Type the title to confirm</label>
            <input id="confirm-title" value={typed} onChange={(e) => setTyped(e.target.value)} className="input-field" placeholder={project.title} autoFocus />
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setConfirm(false)} className="btn-ghost">Cancel</button>
              <button
                disabled={typed.trim() !== (project.title || '').trim()}
                onClick={() => act(async () => { await deleteProject(user, project); setConfirm(false); navigate('/workspace'); }, 'Deleted')}
                className="btn bg-signal text-white hover:bg-signal/90"
              >
                Delete forever
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
