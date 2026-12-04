import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  BookOpen, Check, CheckCircle2, Circle, Code2, Copy, Database, FileText, GitFork, Image as ImageIcon, Loader2, Lock,
  Map as MapIcon, MessageSquare, Mic, Palette, PenLine, Plus, User, Users,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  FIELD_BY_ID as disciplineById, LICENSES, MATERIALS_ALL as MATERIAL_TYPES, MODES, PEOPLE_BY_HANDLE as researcherByHandle,
  PROJECT_BY_SLUG as projectBySlug, modeOfProject, stageInfo,
} from '../data/modes.js';
import { useMode } from '../context/ModeContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ROLES, roleOf, subscribeProject, subscribePublicVersions } from '../lib/collab.js';
import { safeHtml, toViewModel } from '../lib/viewModel.js';
import useFollows from '../lib/useFollows.js';
import { bibtexFor, compact, relativeDate } from '../lib/format.js';
import { db } from '../services/firebase.js';
import Cover from '../components/ui/Cover.jsx';
import DisciplineTag from '../components/ui/DisciplineTag.jsx';
import StageMeter from '../components/ui/StageMeter.jsx';
import Avatar from '../components/ui/Avatar.jsx';
import SampleNotice from '../components/ui/SampleNotice.jsx';
import LiveThreads from '../components/project/LiveThreads.jsx';
import LiveReviews from '../components/project/LiveReviews.jsx';
import RequestDialog from '../components/project/RequestDialog.jsx';
import NotFound from './NotFound.jsx';
import usePageMeta from '../lib/usePageMeta.js';
import 'katex/dist/katex.min.css';

const MATERIAL_ICON = {
  dataset: Database, code: Code2, protocol: FileText, paper: BookOpen, figure: ImageIcon, preregistration: Lock,
  character: User, map: MapIcon, outline: FileText, moodboard: Palette, research: BookOpen, audio: Mic,
};

export default function Project() {
  const { slug } = useParams();
  const sample = projectBySlug[slug];
  const [remote, setRemote] = useState(sample ? null : undefined);

  useEffect(() => {
    if (sample || !db) return undefined;
    setRemote(undefined);
    return subscribeProject(slug, (d) => setRemote(d && !d.archived ? toViewModel(d) : null));
  }, [slug, sample]);

  if (sample) return <ProjectView project={sample} />;
  if (remote === undefined)
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-ink-3">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  if (!remote) return <NotFound />;
  return <ProjectView project={remote} />;
}

function ProjectView({ project }) {
  const real = !!project.real;
  const [tab, setTab] = useState('overview');
  const [asking, setAsking] = useState(null); // role for request-to-join
  const [versions, setVersions] = useState(real ? null : project.versions);
  const { user, openAuth } = useAuth();
  const navigate = useNavigate();
  const { mode, setMode } = useMode();
  const follows = useFollows(user);
  const pmode = modeOfProject(project);
  const M = MODES[pmode];
  const L = M.labels;

  usePageMeta({ title: `${project.title} · ${M.brand}`, description: project.question });

  useEffect(() => {
    if (pmode !== mode) setMode(pmode);
  }, [project.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setTab('overview');
    if (real) return subscribePublicVersions(project.id, setVersions);
    setVersions(project.versions);
    return undefined;
  }, [project.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const people = real
    ? project.people.map((p) => ({ person: p, roles: [ROLES[p.role]?.label || 'Member'] }))
    : project.contributors.map((c) => ({ ...c, person: researcherByHandle[c.handle] })).filter((c) => c.person);
  const license = LICENSES.find((l) => l.id === project.license);
  // Local demo sessions can follow and build on projects (both work offline);
  // anything that writes to someone else's project needs a real account.
  const needAuth = (reason, fn, { account = false } = {}) => (user && !(account && user.isDemo) ? fn() : openAuth({ reason }));
  const following = follows.isFollowing(project.slug);
  const isMember = real && user && roleOf(project, user.uid);
  const sampleOnly = () => toast('This is a sample project — open or start a real one to use this.');

  const tabs = [
    ['overview', 'Overview'],
    ...(real ? [['manuscript', pmode === 'stories' ? 'Read' : 'Manuscript']] : []),
    ['questions', L.questions, real ? undefined : project.questions.filter((q) => q.status === 'open').length],
    ['materials', L.materials, project.materials.length],
    ['reviews', L.reviews, real ? undefined : project.reviews.length],
    ['versions', L.versions, versions?.length],
  ];

  const offer = (role) =>
    needAuth('Sign in to offer your help.', () => {
      if (!real) return sampleOnly();
      if (isMember) return toast('You’re already on this project.');
      setAsking(role || '');
    }, { account: real });

  return (
    <>
      <div className="border-b border-rule bg-surface">
        <div className="mx-auto max-w-page px-4 pt-10 sm:px-6 lg:pt-14">
          {!real && <SampleNotice className="mb-8 max-w-xl" />}
          {real && project.isPublic === false && <p className="mb-6 inline-flex items-center gap-1.5 rounded-full bg-sunken px-3 py-1 text-xs text-ink-2"><Lock className="h-3 w-3" /> Private — only members can see this page</p>}
          <div className="grid items-end gap-8 md:grid-cols-[auto_1fr]">
            <div className="hidden animate-rise md:block"><Cover project={project} size="md" /></div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {project.disciplines.map((d) => (
                  <DisciplineTag key={d} id={d} as={Link} to={`/explore?field=${d}`} />
                ))}
              </div>
              <h1 className="display mt-5 max-w-4xl text-[2.2rem] leading-[1.08] sm:text-5xl">{project.title}</h1>
              <p className="mt-4 max-w-3xl font-serif text-xl italic leading-relaxed text-ink-2">{project.question}</p>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
              <span className="flex -space-x-2">
                {people.map(({ person }) => <Avatar key={person.handle} name={person.name} photo={person.photo} field={person.fields?.[0]} ring />)}
              </span>
              <span className="text-ink-2">
                {people.map(({ person }, i) => (
                  <React.Fragment key={person.handle}>
                    {i > 0 && ', '}
                    {real ? <span className="text-ink">{person.name}</span> : <Link to={`/u/${person.handle}`} className="text-ink hover:text-accent">{person.name}</Link>}
                  </React.Fragment>
                ))}
              </span>
              <StageMeter stage={project.stage} size="lg" />
            </div>
            <div className="flex flex-wrap gap-2">
              {isMember && (
                <Link to={`/workspace/${project.id}`} className="btn-primary"><PenLine className="h-4 w-4" /> Open in workspace</Link>
              )}
              <button
                onClick={() =>
                  needAuth('Sign in to follow this project.', async () => {
                    await follows.toggle(project.slug);
                    toast(following ? 'Unfollowed' : real ? 'Following — new versions will show up in Updates.' : 'Following (sample project — no updates will arrive).');
                  })
                }
                className={following ? 'btn-primary' : 'btn-secondary'}
                aria-pressed={following}
              >
                {following ? <Check className="h-4 w-4" /> : <Users className="h-4 w-4" />}
                {following ? 'Following' : 'Follow'}
                {project.followers != null && <span className="font-mono text-2xs opacity-70">{compact(project.followers + (following ? 1 : 0))}</span>}
              </button>
              <button onClick={() => needAuth(`Sign in to ${L.buildOn.toLowerCase()} this ${M.noun}.`, () => navigate(`/new?from=${project.slug}`))} className="btn-secondary">
                <GitFork className="h-4 w-4" /> {L.buildOn}
                {project.builtOn != null && <span className="font-mono text-2xs opacity-70">{project.builtOn}</span>}
              </button>
            </div>
          </div>

          <nav className="mt-8 flex gap-6 overflow-x-auto" aria-label="Project sections">
            {tabs.map(([id, label, count]) => (
              <button key={id} onClick={() => setTab(id)} className={`tab whitespace-nowrap ${tab === id ? 'tab-active' : ''}`}>
                {label}
                {count !== undefined && <span className="rounded-full bg-sunken px-1.5 font-mono text-2xs text-ink-2">{count}</span>}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="mx-auto grid max-w-page gap-12 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_19rem]">
        <div className="min-w-0">
          {tab === 'overview' && <Overview project={project} people={people} onTab={setTab} onOffer={offer} L={L} real={real} />}
          {tab === 'manuscript' && (
            <article className="manuscript-read prose-paper max-w-measure" dangerouslySetInnerHTML={{ __html: safeHtml(project.content) }} />
          )}
          {tab === 'questions' &&
            (real ? (
              <LiveThreads project={project} user={user} L={L} onNeedAuth={() => openAuth({ reason: `Sign in to start a ${L.question}.` })} />
            ) : (
              <Questions project={project} L={L} onAsk={() => needAuth(`Sign in to start a ${L.question}.`, sampleOnly)} />
            ))}
          {tab === 'materials' && <Materials project={project} />}
          {tab === 'reviews' &&
            (real ? (
              <LiveReviews project={project} user={user} L={L} onNeedAuth={() => openAuth({ reason: `Sign in to write a ${L.review}.` })} />
            ) : (
              <Reviews project={project} L={L} onReview={() => needAuth(`Sign in to write a ${L.review}.`, sampleOnly)} />
            ))}
          {tab === 'versions' && <Versions versions={versions} real={real} />}
        </div>
        <Sidebar project={project} people={people} license={license} L={L} versions={versions} />
      </div>
      {asking !== null && <RequestDialog project={project} user={user} role={asking} onClose={() => setAsking(null)} />}
    </>
  );
}

function Overview({ project, people, onTab, onOffer, L, real }) {
  return (
    <div className="space-y-12">
      <section>
        <p className="eyebrow mb-4">{L.abstract}</p>
        <div className="prose-paper max-w-measure">
          {project.abstract.map((p, i) => <p key={i}>{p}</p>)}
        </div>
        {real && (
          <button onClick={() => onTab('manuscript')} className="mt-2 text-sm font-medium text-accent hover:underline">
            {project.mode === 'stories' ? 'Read the story →' : 'Read the manuscript →'}
          </button>
        )}
      </section>

      {project.seeking.length > 0 && (
        <section className="rounded-xl border border-signal/25 bg-signal-soft/60 p-5">
          <p className="flex items-center gap-2 text-sm font-medium text-signal">
            <span className="h-1.5 w-1.5 rounded-full bg-signal" /> This {real ? MODES[project.mode].noun : 'project'} is looking for
          </p>
          <ul className="mt-3 space-y-2">
            {project.seeking.map((s) => (
              <li key={s} className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-serif text-lg">{s}</span>
                <button onClick={() => onOffer(s)} className="btn-secondary btn-sm">Offer to help</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {people.length > 0 && (
        <section>
          <p className="eyebrow mb-4">{real ? 'People' : L.contributors}</p>
          <div className="divide-y divide-rule rounded-xl border border-rule bg-surface">
            {people.map(({ person, roles }) => (
              <div key={person.handle} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <span className="flex min-w-[13rem] items-center gap-3">
                  <Avatar name={person.name} photo={person.photo} field={person.fields?.[0]} />
                  <span>
                    {real ? <span className="block text-sm font-medium">{person.name}</span> : <Link to={`/u/${person.handle}`} className="block text-sm font-medium hover:text-accent">{person.name}</Link>}
                    {!real && <span className="block text-xs text-ink-3">{person.role}</span>}
                  </span>
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {roles.map((r) => <span key={r} className="rounded-full border border-rule px-2 py-0.5 text-xs text-ink-2">{r}</span>)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {!real && project.questions.length > 0 && (
        <section>
          <div className="mb-4 flex items-baseline justify-between">
            <p className="eyebrow">{L.questions}</p>
            <button onClick={() => onTab('questions')} className="text-xs text-accent hover:underline">View all</button>
          </div>
          <QuestionList items={project.questions.slice(0, 2)} />
        </section>
      )}
    </div>
  );
}

function QuestionList({ items }) {
  return (
    <ul className="divide-y divide-rule rounded-xl border border-rule bg-surface">
      {items.map((q) => {
        const by = researcherByHandle[q.by];
        return (
          <li key={q.title} className="flex gap-3 p-4">
            {q.status === 'open' ? <Circle className="mt-1 h-4 w-4 shrink-0 text-[#2F7D5B]" /> : <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-ink-3" />}
            <div className="min-w-0 flex-1">
              <p className="font-serif text-lg leading-snug">{q.title}</p>
              <p className="mt-1 text-xs text-ink-3">{q.status === 'open' ? 'Open' : 'Resolved'} · asked by {by?.name || 'a contributor'}</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 self-start text-xs text-ink-3"><MessageSquare className="h-3.5 w-3.5" /> {q.replies}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Questions({ project, onAsk, L }) {
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-lg text-sm text-ink-2">{L.question === 'thread' ? 'Plot holes, open questions and “what if…” ideas. Anyone can start one; the writers resolve them.' : 'Doubts, gaps and next experiments — the research equivalent of issues. Anyone can ask; contributors resolve.'}</p>
        <button onClick={onAsk} className="btn-secondary btn-sm"><Plus className="h-3.5 w-3.5" /> New {L.question}</button>
      </div>
      {project.questions.length ? <QuestionList items={project.questions} /> : <Empty text="No questions yet." />}
    </div>
  );
}

function Materials({ project }) {
  if (!project.materials.length) return <Empty text="Nothing shared yet." />;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {project.materials.map((m) => {
        const Icon = MATERIAL_ICON[m.type] || FileText;
        const inner = (
          <>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sunken text-ink-2"><Icon className="h-5 w-5" /></span>
            <span className="min-w-0">
              <span className="font-mono text-2xs uppercase tracking-[0.12em] text-ink-3">{MATERIAL_TYPES[m.type]?.label || m.type}</span>
              <span className="mt-0.5 block font-medium leading-snug">{m.title}</span>
              {m.meta && <span className="mt-1 block text-xs text-ink-3">{m.meta}</span>}
            </span>
          </>
        );
        return (
          <li key={m.title}>
            {m.url && /^https?:/.test(m.url) ? (
              <a href={m.url} target="_blank" rel="noopener noreferrer" className="flex gap-4 rounded-xl border border-rule bg-surface p-4 hover:border-ink-3">{inner}</a>
            ) : (
              <div className="flex gap-4 rounded-xl border border-rule bg-surface p-4">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Reviews({ project, onReview, L }) {
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-lg text-sm text-ink-2">{L.review === 'beta note' ? 'Notes from first readers: what landed, what dragged, where they got lost.' : 'Open peer review: reports are public; reviewers choose whether to sign.'}</p>
        <button onClick={onReview} className="btn-secondary btn-sm"><Plus className="h-3.5 w-3.5" /> Write a {L.review}</button>
      </div>
      {project.reviews.length ? (
        <div className="space-y-4">
          {project.reviews.map((r, i) => (
            <article key={i} className="rounded-xl border border-rule bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{r.by}</p>
                <span className={`rounded-full px-2.5 py-0.5 text-xs ${['Accept', 'Loved it'].includes(r.verdict) ? 'bg-accent-soft text-accent' : 'bg-sunken text-ink-2'}`}>{r.verdict}</span>
              </div>
              <p className="mt-3 font-serif text-lg leading-relaxed text-ink-2">{r.summary}</p>
            </article>
          ))}
        </div>
      ) : (
        <Empty text={stageInfo(project.stage).index < 3 ? 'Reviews open once a preprint is posted.' : 'No reviews yet.'} />
      )}
    </div>
  );
}

function Versions({ versions, real }) {
  if (versions === null) return <p className="flex items-center gap-2 text-sm text-ink-3"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>;
  if (!versions?.length) return <Empty text={real ? 'No versions saved yet. Editors save them from the workspace.' : 'No versions.'} />;
  return (
    <ol className="relative ml-2 border-l border-rule">
      {versions.map((v, i) => (
        <li key={v.id || v.v} className="relative pb-8 pl-7 last:pb-0">
          <span className={`absolute -left-[5px] top-1.5 h-[9px] w-[9px] rounded-full ${i === 0 ? 'bg-ink' : 'border border-ink-3 bg-paper'}`} />
          <p className="flex flex-wrap items-baseline gap-3">
            <span className="font-mono text-sm font-medium">{v.label || v.v}</span>
            <span className="font-mono text-2xs text-ink-3">{v.date || relativeDate(v.createdAt)}</span>
            {i === 0 && <span className="rounded-full bg-sunken px-2 py-0.5 text-2xs text-ink-2">Latest</span>}
          </p>
          {v.note && <p className="mt-1 font-serif text-lg">{v.note}</p>}
          {v.createdByName && <p className="text-xs text-ink-3">{v.createdByName} · {(v.words || 0).toLocaleString()} words</p>}
        </li>
      ))}
    </ol>
  );
}

function Sidebar({ project, people, license, L, versions }) {
  const [copied, setCopied] = useState(false);
  const bib = bibtexFor({ ...project, version: versions?.[0]?.label || versions?.[0]?.v || project.version }, people.map((p) => p.person.name));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(bib);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy');
    }
  };
  const M = MODES[modeOfProject(project)];
  const rows = [
    ['Version', `${versions?.[0]?.label || project.version} · ${relativeDate(project.updated)}`],
    ['Licence', license?.label],
    ['Stage', stageInfo(project.stage).label],
    ...(project.builtOn != null ? [[L.builtOn, `${project.builtOn} ${project.builtOn === 1 ? M.noun : M.nouns}`]] : []),
  ];
  return (
    <aside className="min-w-0 space-y-8 lg:sticky lg:top-24 lg:self-start">
      <dl className="divide-y divide-rule rounded-xl border border-rule bg-surface text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 px-4 py-3">
            <dt className="text-ink-3">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
      {project.keywords.length > 0 && (
        <div>
          <p className="eyebrow mb-3">Keywords</p>
          <div className="flex flex-wrap gap-1.5">
            {project.keywords.map((k) => (
              <Link key={k} to={`/explore?q=${encodeURIComponent(k)}`} className="rounded-full bg-sunken px-2.5 py-0.5 text-xs text-ink-2 hover:text-ink">{k}</Link>
            ))}
          </div>
        </div>
      )}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <p className="eyebrow">Cite this version</p>
          <button onClick={copy} className="inline-flex items-center gap-1 text-xs text-ink-2 hover:text-ink">
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'BibTeX'}
          </button>
        </div>
        <pre className="whitespace-pre-wrap break-all rounded-lg border border-rule bg-sunken/60 p-3 font-mono text-[0.68rem] leading-relaxed text-ink-2">{bib}</pre>
      </div>
      {project.disciplines.length > 0 && (
        <p className="text-xs leading-relaxed text-ink-3">{M.fieldsLabel}: {project.disciplines.map((d) => disciplineById[d]?.label).filter(Boolean).join(', ')}.</p>
      )}
    </aside>
  );
}

const Empty = ({ text }) => <div className="rounded-xl border border-dashed border-rule px-6 py-14 text-center text-sm text-ink-2">{text}</div>;
