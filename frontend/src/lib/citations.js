// References: parse BibTeX / RIS, export them, and format citations and
// bibliographies in a few common styles. Small on purpose — no CSL engine.
//
// Reference shape:
// { id, type: 'article'|'book'|'chapter'|'conference'|'thesis'|'report'|'dataset'|'web'|'misc',
//   title, authors: [{ family, given }], year, venue, volume, issue, pages, publisher, doi, url, key }

export const STYLES = {
  ieee: { label: 'IEEE (numbered)', numeric: true },
  apa: { label: 'APA 7 (author–date)', numeric: false },
  mla: { label: 'MLA 9', numeric: false },
  chicago: { label: 'Chicago (author–date)', numeric: false },
};

export const newRefId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---------------------------------------------------------------- names

export function parseName(raw) {
  const s = cleanTex(raw).trim();
  if (!s) return null;
  if (s.includes(',')) {
    const [family, given] = s.split(',').map((x) => x.trim());
    return { family, given: given || '' };
  }
  const parts = s.split(/\s+/);
  if (parts.length === 1) return { family: parts[0], given: '' };
  return { family: parts.pop(), given: parts.join(' ') };
}

const initials = (given = '') =>
  given
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((g) => `${g[0].toUpperCase()}.`)
    .join(' ');

const ACCENTS = { '"': '\u0308', "'": '\u0301', '`': '\u0300', '^': '\u0302', '~': '\u0303', '=': '\u0304', '.': '\u0307', u: '\u0306', v: '\u030C', H: '\u030B', c: '\u0327', k: '\u0328' };

function cleanTex(s = '') {
  return s
    .replace(/\{?\\([`'^"~=.uvHck])\s*\{?([A-Za-z])\}?\}?/g, (_, a, ch) => (ACCENTS[a] ? (ch + ACCENTS[a]).normalize('NFC') : ch))
    .replace(/\\(ss|o|O|ae|AE|aa|AA|l|L)\b\s*/g, (_, x) => ({ ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł' })[x])
    .replace(/[{}]/g, '')
    .replace(/\\&/g, '&')
    .replace(/--/g, '–')
    .replace(/\s+/g, ' ')
    .trim();
}

// --------------------------------------------------------------- BibTeX

const BIB_TYPES = {
  article: 'article', book: 'book', inbook: 'chapter', incollection: 'chapter', inproceedings: 'conference',
  conference: 'conference', phdthesis: 'thesis', mastersthesis: 'thesis', techreport: 'report', misc: 'misc',
  online: 'web', electronic: 'web', dataset: 'dataset',
};

function readValue(src, i) {
  // returns [value, nextIndex]
  while (/\s/.test(src[i])) i++;
  if (src[i] === '{') {
    let depth = 0;
    let start = i + 1;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) return [src.slice(start, i), i + 1];
    }
    return [src.slice(start), src.length];
  }
  if (src[i] === '"') {
    let j = i + 1;
    let depth = 0;
    for (; j < src.length; j++) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') depth--;
      else if (src[j] === '"' && depth === 0) break;
    }
    return [src.slice(i + 1, j), j + 1];
  }
  const m = /^[^,}\s]+/.exec(src.slice(i));
  return [m ? m[0] : '', i + (m ? m[0].length : 0)];
}

export function parseBibTeX(text) {
  const out = [];
  const re = /@(\w+)\s*\{\s*([^,\s]*)\s*,/g;
  let m;
  while ((m = re.exec(text))) {
    const type = m[1].toLowerCase();
    if (['comment', 'preamble', 'string'].includes(type)) continue;
    let i = re.lastIndex;
    const fields = {};
    while (i < text.length) {
      while (/[\s,]/.test(text[i])) i++;
      if (text[i] === '}' || i >= text.length) break;
      const fm = /^([A-Za-z][\w-]*)\s*=\s*/.exec(text.slice(i));
      if (!fm) break;
      i += fm[0].length;
      const [value, next] = readValue(text, i);
      fields[fm[1].toLowerCase()] = value;
      i = next;
    }
    re.lastIndex = i;
    const authors = (fields.author || fields.editor || '').split(/\s+and\s+/i).map(parseName).filter(Boolean);
    const [pFrom, pTo] = (fields.pages || '').split(/-+|–/);
    out.push(
      normalise({
        type: BIB_TYPES[type] || 'misc',
        key: m[2],
        title: cleanTex(fields.title),
        authors,
        year: (fields.year || fields.date || '').slice(0, 4),
        venue: cleanTex(fields.journal || fields.journaltitle || fields.booktitle || fields.howpublished || fields.school || ''),
        volume: fields.volume || '',
        issue: fields.number || fields.issue || '',
        pages: pFrom ? (pTo ? `${pFrom}–${pTo}` : pFrom) : '',
        publisher: cleanTex(fields.publisher || fields.institution || fields.organization || ''),
        doi: (fields.doi || '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''),
        url: fields.url || '',
      })
    );
  }
  return out;
}

// ------------------------------------------------------------------ RIS

const RIS_TYPES = { JOUR: 'article', BOOK: 'book', CHAP: 'chapter', CONF: 'conference', CPAPER: 'conference', THES: 'thesis', RPRT: 'report', DATA: 'dataset', ELEC: 'web', WEB: 'web', GEN: 'misc' };

export function parseRIS(text) {
  const out = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9])\s{2}-\s?(.*)$/.exec(line);
    if (!m) continue;
    const [, tag, value] = m;
    if (tag === 'TY') cur = { type: RIS_TYPES[value.trim()] || 'misc', authors: [], title: '', year: '', venue: '', volume: '', issue: '', pages: '', publisher: '', doi: '', url: '' };
    else if (!cur) continue;
    else if (tag === 'ER') {
      out.push(normalise(cur));
      cur = null;
    } else if (['AU', 'A1', 'A2'].includes(tag)) cur.authors.push(parseName(value));
    else if (['TI', 'T1'].includes(tag)) cur.title = value.trim();
    else if (['PY', 'Y1', 'DA'].includes(tag)) cur.year = cur.year || value.slice(0, 4);
    else if (['JO', 'JF', 'T2', 'JA', 'BT'].includes(tag)) cur.venue = cur.venue || value.trim();
    else if (tag === 'VL') cur.volume = value.trim();
    else if (tag === 'IS') cur.issue = value.trim();
    else if (tag === 'SP') cur.pages = value.trim();
    else if (tag === 'EP') cur.pages = cur.pages ? `${cur.pages}–${value.trim()}` : value.trim();
    else if (tag === 'PB') cur.publisher = value.trim();
    else if (tag === 'DO') cur.doi = value.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    else if (tag === 'UR') cur.url = cur.url || value.trim();
  }
  return out.map((r) => ({ ...r, authors: r.authors.filter(Boolean) }));
}

export function parseAny(text) {
  if (/^\s*@\w+\s*\{/m.test(text)) return parseBibTeX(text);
  if (/^TY\s{2}-/m.test(text)) return parseRIS(text);
  return [];
}

function normalise(r) {
  return { id: newRefId(), ...r, authors: (r.authors || []).filter(Boolean) };
}

// From an OpenAlex work (Library / assistant) to a reference.
export function fromOpenAlex(w) {
  return normalise({
    type: w.type === 'book' ? 'book' : w.type === 'dataset' ? 'dataset' : 'article',
    title: w.title,
    authors: (w.authors || []).map((a) => parseName(a.name || a)).filter(Boolean),
    year: w.year ? String(w.year) : '',
    venue: w.venue || '',
    volume: '',
    issue: '',
    pages: '',
    publisher: '',
    doi: (w.doi || '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''),
    url: w.doi ? '' : w.url || '',
  });
}

// --------------------------------------------------------------- export

const bibKey = (r) =>
  r.key || `${(r.authors[0]?.family || 'anon').toLowerCase().replace(/[^a-z]/g, '')}${r.year || 'nd'}${(r.title || '').split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, '') || ''}`;

export function toBibTeX(refs) {
  const type = { article: 'article', book: 'book', chapter: 'incollection', conference: 'inproceedings', thesis: 'phdthesis', report: 'techreport', dataset: 'misc', web: 'misc', misc: 'misc' };
  return refs
    .map((r) => {
      const f = [
        ['title', `{${r.title}}`],
        ['author', r.authors.map((a) => (a.given ? `${a.family}, ${a.given}` : a.family)).join(' and ')],
        ['year', r.year],
        [r.type === 'article' ? 'journal' : r.type === 'book' ? '' : 'booktitle', r.venue],
        ['volume', r.volume],
        ['number', r.issue],
        ['pages', (r.pages || '').replace('–', '--')],
        ['publisher', r.publisher],
        ['doi', r.doi],
        ['url', r.url],
      ].filter(([k, v]) => k && v);
      return `@${type[r.type] || 'misc'}{${bibKey(r)},\n${f.map(([k, v]) => `  ${k} = {${v.replace(/^\{(.*)\}$/, '{$1}')}}`).join(',\n')}\n}`;
    })
    .join('\n\n');
}

export function toRIS(refs) {
  const ty = { article: 'JOUR', book: 'BOOK', chapter: 'CHAP', conference: 'CONF', thesis: 'THES', report: 'RPRT', dataset: 'DATA', web: 'ELEC', misc: 'GEN' };
  return refs
    .map((r) => {
      const [sp, ep] = (r.pages || '').split('–');
      return [
        `TY  - ${ty[r.type] || 'GEN'}`,
        ...r.authors.map((a) => `AU  - ${a.given ? `${a.family}, ${a.given}` : a.family}`),
        r.title && `TI  - ${r.title}`,
        r.year && `PY  - ${r.year}`,
        r.venue && `JO  - ${r.venue}`,
        r.volume && `VL  - ${r.volume}`,
        r.issue && `IS  - ${r.issue}`,
        sp && `SP  - ${sp}`,
        ep && `EP  - ${ep}`,
        r.publisher && `PB  - ${r.publisher}`,
        r.doi && `DO  - ${r.doi}`,
        r.url && `UR  - ${r.url}`,
        'ER  - ',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');
}

// ------------------------------------------------------------ formatting

const esc = (s = '') => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const doiLink = (r) => (r.doi ? `https://doi.org/${r.doi}` : r.url || '');
// End a phrase with a full stop unless it already ends in . ? or !
const stop = (s) => (!s ? '' : /[.?!]$/.test(s.replace(/<[^>]+>/g, '').replace(/[”"’]$/, '')) ? s : `${s}.`);
// “Title,” / “Title.” — punctuation inside the quotes, skipped after ? or !
const quoted = (t, punct) => (/[?!]$/.test(t) ? `“${t}”` : `“${t}${punct}”`);

function inTextNames(r, style) {
  const a = r.authors;
  const fam = (i) => a[i]?.family || '';
  if (!a.length) return (r.title || 'Anon.').split(/\s+/).slice(0, 3).join(' ');
  if (a.length === 1) return fam(0);
  if (a.length === 2) return style === 'apa' ? `${fam(0)} & ${fam(1)}` : `${fam(0)} and ${fam(1)}`;
  return `${fam(0)} et al.`;
}

// Label for one citation group, e.g. [2], [1, 3] or (Okafor & Iyer, 2024; Sato, 2025)
export function citationLabel(refIds, refsById, style, numbers) {
  const refs = refIds.map((id) => refsById[id]).filter(Boolean);
  if (!refs.length) return '[?]';
  if (STYLES[style]?.numeric) return `[${refs.map((r) => numbers[r.id]).sort((a, b) => a - b).join(', ')}]`;
  const one = (r) => {
    const names = inTextNames(r, style);
    if (style === 'mla') return names;
    if (style === 'chicago') return `${names} ${r.year || 'n.d.'}`;
    return `${names}, ${r.year || 'n.d.'}`;
  };
  return `(${refs.map(one).join('; ')})`;
}

function authorsList(r, style) {
  const a = r.authors;
  if (!a.length) return '';
  if (style === 'ieee') {
    const n = a.map((x) => `${initials(x.given)} ${x.family}`.trim());
    return n.length > 2 ? `${n.slice(0, -1).join(', ')}, and ${n[n.length - 1]}` : n.join(' and ');
  }
  if (style === 'apa') {
    const n = a.map((x) => `${x.family}${x.given ? `, ${initials(x.given)}` : ''}`);
    if (n.length === 1) return n[0];
    if (n.length <= 20) return `${n.slice(0, -1).join(', ')}, & ${n[n.length - 1]}`;
    return `${n.slice(0, 19).join(', ')}, … ${n[n.length - 1]}`;
  }
  // MLA / Chicago: first author inverted, others natural order
  const first = `${a[0].family}${a[0].given ? `, ${a[0].given}` : ''}`;
  if (a.length === 1) return first;
  if (style === 'mla' && a.length > 2) return `${first}, et al.`;
  const rest = a.slice(1).map((x) => `${x.given ? `${x.given} ` : ''}${x.family}`);
  return `${first}, ${rest.length > 1 ? `${rest.slice(0, -1).join(', ')}, and ${rest[rest.length - 1]}` : `and ${rest[0]}`}`;
}

export function formatEntry(r, style, n) {
  const A = esc(authorsList(r, style));
  const T = esc(r.title || 'Untitled');
  const V = esc(r.venue || '');
  const link = doiLink(r);
  const L = link ? ` <a href="${esc(link)}">${esc(link)}</a>` : '';
  const vol = r.volume ? esc(r.volume) : '';
  const iss = r.issue ? esc(r.issue) : '';
  const pg = r.pages ? esc(r.pages) : '';
  const pub = r.publisher ? esc(r.publisher) : '';
  const book = ['book', 'report', 'thesis'].includes(r.type);
  const year = esc(r.year || 'n.d.');
  switch (style) {
    case 'ieee': {
      const parts = [
        A,
        book ? `<em>${T}</em>` : quoted(T, ','),
      ].filter(Boolean).join(', ').replace(/”, /, '” ');
      const tail = [V && `<em>${V}</em>`, vol && `vol. ${vol}`, iss && `no. ${iss}`, pg && `pp. ${pg}`, book && pub, r.year && year].filter(Boolean).join(', ');
      return `[${n}] ${stop(`${parts}${tail ? (book ? ', ' : ' ') + tail : ''}`)}${r.doi ? ` doi: ${esc(r.doi)}.` : L}`;
    }
    case 'mla': {
      const container = [V && `<em>${V}</em>`, vol && `vol. ${vol}`, iss && `no. ${iss}`, book && pub, r.year && year, pg && `pp. ${pg}`].filter(Boolean).join(', ');
      return `${A ? `${stop(A)} ` : ''}${book ? stop(`<em>${T}</em>`) : quoted(T, '.')}${container ? ` ${stop(container)}` : ''}${L}`;
    }
    case 'chicago': {
      const where = V ? ` <em>${V}</em>${vol ? ` ${vol}` : ''}${iss ? ` (${iss})` : ''}${pg ? `: ${pg}` : ''}.` : '';
      return `${A ? `${stop(A)} ` : ''}${year}. ${book ? stop(`<em>${T}</em>`) : quoted(T, '.')}${where}${book && pub ? ` ${stop(pub)}` : ''}${L}`;
    }
    case 'apa':
    default: {
      const where = V ? ` <em>${V}</em>${vol ? `, <em>${vol}</em>` : ''}${iss ? `(${iss})` : ''}${pg ? `, ${pg}` : ''}.` : '';
      return `${A ? `${A} ` : ''}(${year}). ${stop(book ? `<em>${T}</em>` : T)}${where}${book && pub ? ` ${stop(pub)}` : ''}${L}`;
    }
  }
}

// Order of first appearance → numbers (numeric styles).
export function numberRefs(citedOrder) {
  const numbers = {};
  let n = 0;
  citedOrder.forEach((id) => {
    if (!(id in numbers)) numbers[id] = ++n;
  });
  return numbers;
}

export function bibliographyHtml(refs, citedOrder, style) {
  const byId = Object.fromEntries(refs.map((r) => [r.id, r]));
  const numbers = numberRefs(citedOrder);
  let list = Object.keys(numbers).map((id) => byId[id]).filter(Boolean);
  if (!STYLES[style]?.numeric) {
    list = list.sort((a, b) => (a.authors[0]?.family || a.title || '').localeCompare(b.authors[0]?.family || b.title || ''));
  }
  if (!list.length) return '<p><em>No citations yet.</em></p>';
  return list.map((r) => `<p class="ql-bib-entry">${formatEntry(r, style, numbers[r.id])}</p>`).join('');
}
