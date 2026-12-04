import React, { useEffect, useState } from 'react';
import { Loader2, PenLine } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { saveReview, subscribeReviews } from '../../lib/collab.js';
import { relativeDate } from '../../lib/format.js';

const VERDICTS = {
  research: ['Accept', 'Minor revisions', 'Major revisions', 'Not yet'],
  stories: ['Loved it', 'Mostly there', 'Needs another pass', 'Not for me'],
};

export default function LiveReviews({ project, user, onNeedAuth, L }) {
  const [reviews, setReviews] = useState(null);
  const [editing, setEditing] = useState(false);
  const verdicts = VERDICTS[project.mode] || VERDICTS.research;
  const mine = reviews?.find((r) => r.authorId === user?.uid);
  const [form, setForm] = useState({ signed: true, verdict: verdicts[0], summary: '', body: '' });

  useEffect(() => subscribeReviews(project.id, setReviews), [project.id]);
  useEffect(() => {
    if (mine) setForm({ signed: mine.signed, verdict: mine.verdict, summary: mine.summary, body: mine.body || '' });
  }, [mine?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    if (!form.summary.trim()) return toast.error('Add a one-paragraph summary');
    try {
      await saveReview(user, project.id, form);
      setEditing(false);
      toast.success(`Your ${L.review} is published`);
    } catch (err) {
      console.error(err);
      toast.error('Could not publish it');
    }
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-lg text-sm text-ink-2">
          {project.mode === 'stories' ? 'Notes from first readers: what landed, what dragged, where they got lost.' : 'Open peer review: reports are public; reviewers choose whether to sign.'} One per person — you can edit yours.
        </p>
        <button onClick={() => (user && !user.isDemo ? setEditing(!editing) : onNeedAuth())} className="btn-secondary btn-sm">
          <PenLine className="h-3.5 w-3.5" /> {mine ? `Edit your ${L.review}` : `Write a ${L.review}`}
        </button>
      </div>

      {editing && (
        <form onSubmit={submit} className="mb-6 space-y-3 rounded-xl border border-rule bg-surface p-5 animate-rise">
          <div className="flex flex-wrap gap-1.5">
            {verdicts.map((v) => (
              <button type="button" key={v} onClick={() => setForm({ ...form, verdict: v })} aria-pressed={form.verdict === v} className={`rounded-full border px-3 py-1 text-xs ${form.verdict === v ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2'}`}>{v}</button>
            ))}
          </div>
          <textarea value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} rows={3} maxLength={600} className="input-field resize-none font-serif" placeholder="Summary — the main thing the authors should know" aria-label="Summary" />
          <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={6} maxLength={10000} className="input-field resize-y" placeholder={project.mode === 'stories' ? 'Details: where you were hooked, where you drifted, what confused you' : 'Major concerns, minor points, and what would fix each'} aria-label="Details" />
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={form.signed} onChange={(e) => setForm({ ...form, signed: e.target.checked })} className="h-4 w-4 accent-[rgb(var(--accent))]" />
            Sign with my name (otherwise it’s shown as anonymous and your name isn’t stored)
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="btn-ghost btn-sm">Cancel</button>
            <button type="submit" className="btn-primary btn-sm">Publish</button>
          </div>
        </form>
      )}

      {reviews === null ? (
        <p className="flex items-center gap-2 text-sm text-ink-3"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
      ) : reviews.length === 0 ? (
        <div className="rounded-xl border border-dashed border-rule px-6 py-14 text-center text-sm text-ink-2">No {L.reviews.toLowerCase()} yet.</div>
      ) : (
        <div className="space-y-4">
          {reviews.map((r) => (
            <article key={r.id} className="rounded-xl border border-rule bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{r.signed ? r.authorName : project.mode === 'stories' ? 'Anonymous reader' : 'Anonymous reviewer'} <span className="font-normal text-ink-3">· {relativeDate(r.createdAt)}</span></p>
                <span className="rounded-full bg-sunken px-2.5 py-0.5 text-xs text-ink-2">{r.verdict}</span>
              </div>
              <p className="mt-3 font-serif text-lg leading-relaxed">{r.summary}</p>
              {r.body && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{r.body}</p>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
