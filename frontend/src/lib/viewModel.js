import DOMPurify from 'dompurify';
import { MODES } from '../data/modes.js';
import { stripHtml, toMillisSafe } from './format.js';

// Real (Firestore) projects → the shape sample projects use, so cards and the
// project page render both the same way.
export function toViewModel(doc) {
  const mode = doc.mode || 'research';
  const members = Object.entries(doc.members || {}).map(([uid, m]) => ({ uid, ...m }));
  const text = stripHtml(doc.content || '');
  return {
    ...doc,
    real: true,
    slug: doc.id,
    mode,
    title: doc.title || 'Untitled',
    question: doc.question || text.slice(0, 180),
    disciplines: doc.disciplines || [],
    stage: doc.stage || MODES[mode].stages[0].id,
    license: doc.license || 'cc-by-4.0',
    updated: new Date(toMillisSafe(doc.updatedAt)).toISOString().slice(0, 10),
    version: doc.versionLabel || 'Draft',
    lead: doc.createdBy,
    keywords: doc.keywords || [],
    abstract: doc.question ? [doc.question] : [text.slice(0, 600)],
    people: members.map((m) => ({ handle: m.uid, name: m.name || 'Member', photo: m.photo, fields: doc.disciplines || [], role: m.role })),
    contributors: [],
    seeking: doc.seeking || [],
    materials: (doc.assets || []).map((a) => ({ type: a.type, title: a.title, meta: a.description || '', url: a.url })),
    questions: [],
    versions: [],
    reviews: [],
    followers: null,
    builtOn: null,
  };
}

// HTML from a project's content is written by its editors; sanitise before
// showing it to anyone else.
export const safeHtml = (html) =>
  DOMPurify.sanitize(html || '', { ADD_ATTR: ['data-ref', 'data-id', 'data-value', 'contenteditable'], FORBID_TAGS: ['style', 'form', 'input'] });

