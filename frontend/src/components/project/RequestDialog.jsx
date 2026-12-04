import React, { useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { requestToJoin } from '../../lib/collab.js';

export default function RequestDialog({ project, user, role, onClose }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await requestToJoin(user, project, role, message);
      toast.success('Sent — the owner sees it in their Updates.');
      onClose();
    } catch (err) {
      console.error(err);
      toast.error('Could not send the request');
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={send} role="dialog" aria-modal="true" aria-label="Offer to help" className="w-full max-w-md rounded-2xl border border-rule bg-surface p-6 shadow-lift animate-rise">
        <div className="flex items-start justify-between">
          <div>
            <p className="eyebrow">Offer to help</p>
            <p className="display mt-1 text-2xl">{project.title}</p>
            {role && <p className="mt-1 text-sm text-signal">as {role}</p>}
          </div>
          <button type="button" onClick={onClose} className="icon-btn -mr-2" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <label htmlFor="req-msg" className="label mt-5">A short note to the owner</label>
        <textarea id="req-msg" value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={2000} className="input-field resize-none" placeholder="What you’d bring, what you’ve done before, how much time you have." autoFocus />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">Cancel</button>
          <button type="submit" disabled={busy} className="btn-primary">Send request</button>
        </div>
      </form>
    </div>
  );
}
