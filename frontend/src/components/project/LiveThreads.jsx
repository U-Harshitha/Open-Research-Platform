import React, { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, Circle, Loader2, MessageSquare, Plus } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { addReply, canEdit, createThread, setThreadStatus, subscribeReplies, subscribeThreads } from '../../lib/collab.js';
import { relativeDate } from '../../lib/format.js';

export default function LiveThreads({ project, user, onNeedAuth, L }) {
  const [threads, setThreads] = useState(null);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useState('open');

  useEffect(() => subscribeThreads(project.id, setThreads), [project.id]);

  const start = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await createThread(user, project.id, title, body);
      setTitle('');
      setBody('');
      setComposing(false);
      toast.success(`${L.question === 'thread' ? 'Thread' : 'Question'} posted`);
    } catch (err) {
      console.error(err);
      toast.error('Could not post it');
    }
  };

  const list = (threads || []).filter((t) => filter === 'all' || t.status === filter);
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex rounded-full border border-rule bg-surface p-0.5 text-xs">
          {[['open', 'Open'], ['resolved', 'Resolved'], ['all', 'All']].map(([id, label]) => (
            <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id} className={`rounded-full px-3 py-1 ${filter === id ? 'bg-ink text-paper' : 'text-ink-2'}`}>{label}</button>
          ))}
        </span>
        <button onClick={() => (user && !user.isDemo ? setComposing(!composing) : onNeedAuth())} className="btn-secondary btn-sm"><Plus className="h-3.5 w-3.5" /> New {L.question}</button>
      </div>

      {composing && (
        <form onSubmit={start} className="mb-5 space-y-2 rounded-xl border border-rule bg-surface p-4 animate-rise">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="input-field font-serif text-lg" placeholder={L.question === 'thread' ? 'e.g. Does the light pull ships from every wreck?' : 'e.g. Is land-surface temperature a fair proxy here?'} maxLength={200} autoFocus aria-label="Title" />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} className="input-field resize-none" placeholder="Context, links, what you’ve tried (optional)" maxLength={5000} aria-label="Details" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setComposing(false)} className="btn-ghost btn-sm">Cancel</button>
            <button type="submit" disabled={!title.trim()} className="btn-primary btn-sm">Post</button>
          </div>
        </form>
      )}

      {threads === null ? (
        <p className="flex items-center gap-2 text-sm text-ink-3"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
      ) : list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-rule px-6 py-14 text-center text-sm text-ink-2">Nothing here yet. Start the first {L.question}.</div>
      ) : (
        <ul className="divide-y divide-rule rounded-xl border border-rule bg-surface">
          {list.map((t) => (
            <li key={t.id}>
              <button onClick={() => setOpen(open === t.id ? null : t.id)} className="flex w-full gap-3 p-4 text-left" aria-expanded={open === t.id}>
                {t.status === 'open' ? <Circle className="mt-1 h-4 w-4 shrink-0 text-[#2F7D5B]" /> : <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-ink-3" />}
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-lg leading-snug">{t.title}</span>
                  <span className="mt-1 block text-xs text-ink-3">{t.status === 'open' ? 'Open' : 'Resolved'} · {t.authorName} · {relativeDate(t.createdAt)}</span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 self-start text-xs text-ink-3"><MessageSquare className="h-3.5 w-3.5" /> {t.replyCount}</span>
                <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-ink-3 transition-transform ${open === t.id ? 'rotate-180' : ''}`} />
              </button>
              {open === t.id && <ThreadBody thread={t} project={project} user={user} onNeedAuth={onNeedAuth} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ThreadBody({ thread, project, user, onNeedAuth }) {
  const [replies, setReplies] = useState(null);
  const [text, setText] = useState('');
  useEffect(() => subscribeReplies(thread.id, setReplies), [thread.id]);
  const mayResolve = user && (thread.authorId === user.uid || canEdit(project, user.uid));
  const reply = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await addReply(user, thread.id, text);
      setText('');
    } catch {
      toast.error('Reply not sent');
    }
  };
  return (
    <div className="space-y-3 border-t border-rule bg-paper/50 px-4 py-4 pl-11 animate-fade-in">
      {thread.body && <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{thread.body}</p>}
      {replies?.map((r) => (
        <div key={r.id} className="rounded-lg bg-surface px-3 py-2">
          <p className="text-xs"><b className="font-medium">{r.authorName}</b> <span className="text-ink-3">· {relativeDate(r.createdAt)}</span></p>
          <p className="mt-1 whitespace-pre-wrap text-sm">{r.body}</p>
        </div>
      ))}
      {user && !user.isDemo ? (
        <form onSubmit={reply} className="flex gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} className="input-field flex-1" placeholder="Reply…" aria-label="Reply" maxLength={5000} />
          <button type="submit" disabled={!text.trim()} className="btn-primary btn-sm">Reply</button>
        </form>
      ) : (
        <button onClick={onNeedAuth} className="text-xs text-accent hover:underline">Sign in to reply</button>
      )}
      {mayResolve && (
        <button onClick={() => setThreadStatus(thread.id, thread.status === 'open' ? 'resolved' : 'open')} className="text-xs text-ink-2 hover:text-ink hover:underline">
          {thread.status === 'open' ? 'Mark resolved' : 'Reopen'}
        </button>
      )}
    </div>
  );
}
