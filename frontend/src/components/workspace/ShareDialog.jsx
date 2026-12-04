import React, { useEffect, useState } from 'react';
import { Check, Copy, Globe2, Link2, Lock, Trash2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { ROLES, canEdit, canSync, createInvite, ensureRoleFields, inviteUrl, removeMember, revokeInvite, roleOf, setMemberRole, subscribeInvites } from '../../lib/collab.js';
import { updateProject } from '../../lib/projects.js';
import Avatar from '../ui/Avatar.jsx';

export default function ShareDialog({ project, user, onClose }) {
  const myRole = roleOf(project, user.uid);
  const owner = myRole === 'owner';
  const synced = canSync(user, project);
  const [invites, setInvites] = useState([]);
  const [role, setRole] = useState('editor');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(null);

  useEffect(() => {
    if (synced && owner) ensureRoleFields(user, project).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (synced && owner ? subscribeInvites(project.id, setInvites) : undefined), [synced, owner, project.id]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const members = Object.entries(project.members || {}).map(([uid, m]) => ({ uid, ...m, role: roleOf(project, uid) }));
  const copy = async (token) => {
    await navigator.clipboard.writeText(inviteUrl(token)).catch(() => {});
    setCopied(token);
    setTimeout(() => setCopied(null), 1500);
  };
  const makeLink = async () => {
    setBusy(true);
    try {
      const token = await createInvite(user, project, role);
      await copy(token);
      toast.success('Invite link created and copied');
    } catch (e) {
      console.error(e);
      toast.error('Could not create the link. Have the latest Firestore rules been deployed?');
    } finally {
      setBusy(false);
    }
  };
  const visibility = async (isPublic) => {
    try {
      await updateProject(user, project.id, { isPublic });
    } catch {
      toast.error('Could not change visibility');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 animate-fade-in sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Share" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-rule bg-surface shadow-lift animate-rise sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-rule px-6 py-4">
          <p className="display text-xl">Share “{project.title}”</p>
          <button onClick={onClose} className="icon-btn" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>

        {!synced ? (
          <p className="p-6 text-sm text-ink-2">
            This project is saved only in this browser. Sign in with an email or Google account and create a project there to invite people.
          </p>
        ) : (
          <div className="space-y-7 p-6">
            {canEdit(project, user.uid) && (
              <section>
                <p className="eyebrow mb-2">Visibility</p>
                <div className="grid grid-cols-2 gap-2">
                  {[[true, Globe2, 'Public', 'Listed on Explore; anyone can read'], [false, Lock, 'Private', 'Only people below can open it']].map(([val, Icon, label, hint]) => (
                    <button key={label} onClick={() => visibility(val)} aria-pressed={!!project.isPublic === val} className={`rounded-xl border p-3 text-left ${!!project.isPublic === val ? 'border-ink bg-paper' : 'border-rule'}`}>
                      <span className="flex items-center gap-1.5 text-sm font-medium"><Icon className="h-3.5 w-3.5" /> {label}</span>
                      <span className="mt-0.5 block text-xs text-ink-3">{hint}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section>
              <p className="eyebrow mb-2">People · {members.length}</p>
              <ul className="divide-y divide-rule rounded-xl border border-rule">
                {members.map((m) => (
                  <li key={m.uid} className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar name={m.name} photo={m.photo} size="h-8 w-8 text-xs" />
                    <span className="min-w-0 flex-1 truncate text-sm">{m.name}{m.uid === user.uid && <span className="text-ink-3"> (you)</span>}</span>
                    {owner && m.role !== 'owner' ? (
                      <span className="flex items-center gap-1">
                        <select value={m.role} onChange={(e) => setMemberRole(user, project, m.uid, e.target.value).catch(() => toast.error('Could not change role'))} className="rounded-full border border-rule bg-surface py-0.5 pl-2 pr-6 text-xs" aria-label={`Role for ${m.name}`}>
                          {['editor', 'commenter', 'viewer'].map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
                        </select>
                        <button onClick={() => removeMember(user, project, m.uid).then(() => toast('Removed')).catch(() => toast.error('Could not remove'))} className="icon-btn h-7 w-7 hover:text-signal" aria-label={`Remove ${m.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                      </span>
                    ) : (
                      <span className="text-xs text-ink-3">{ROLES[m.role]?.label}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {canEdit(project, user.uid) && (
              <section>
                <p className="eyebrow mb-2">Invite with a link</p>
                <div className="flex flex-wrap gap-2">
                  <select value={role} onChange={(e) => setRole(e.target.value)} className="input-field w-auto flex-1" aria-label="Role for the link">
                    {['editor', 'commenter', 'viewer'].map((r) => <option key={r} value={r}>{ROLES[r].label} — {ROLES[r].blurb.toLowerCase()}</option>)}
                  </select>
                  <button onClick={makeLink} disabled={busy} className="btn-primary"><Link2 className="h-4 w-4" /> Create link</button>
                </div>
                <p className="mt-2 text-xs text-ink-3">Anyone with the link can join with that role after signing in. Revoke it any time.</p>
                {owner && invites.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {invites.map((i) => (
                      <li key={i.id} className="flex items-center gap-2 rounded-lg bg-sunken/60 px-3 py-2 text-xs">
                        <span className="font-medium">{ROLES[i.role]?.label}</span>
                        <span className="min-w-0 flex-1 truncate font-mono text-ink-3">{inviteUrl(i.id)}</span>
                        <button onClick={() => copy(i.id)} className="icon-btn h-7 w-7" aria-label="Copy link">{copied === i.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</button>
                        <button onClick={() => revokeInvite(i.id).then(() => toast('Link revoked'))} className="text-ink-3 hover:text-signal">Revoke</button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
