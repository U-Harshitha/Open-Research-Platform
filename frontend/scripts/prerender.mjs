// After `vite build`: write a small HTML page per public route with its own
// <title>, description, Open Graph tags and canonical URL — so link previews
// and crawlers see the right card even before JavaScript runs — plus
// sitemap.xml and robots.txt. The app itself is unchanged: every page still
// boots the same single-page app.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECTS, RESEARCHERS } from '../src/data/samples.js';
import { STORIES, WRITERS, STORY_GUIDES } from '../src/data/stories.js';
import { GUIDES } from '../src/data/guides.js';

const here = dirname(fileURLToPath(import.meta.url));
const base = `/${(process.env.VITE_BASE_PATH || '/research/').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const dist = join(here, '..', 'dist', base);
const site = (process.env.VITE_PUBLIC_SITE_URL || 'https://harshitha-upadhyayula.vercel.app').replace(/\/$/, '');
const root = `${site}${base}`;

if (!existsSync(join(dist, 'index.html'))) {
  console.error(`prerender: ${dist}index.html not found — run vite build first`);
  process.exit(1);
}
const template = readFileSync(join(dist, 'index.html'), 'utf8');
const esc = (s = '') => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ogImage = (name) => (existsSync(join(here, '..', 'public', 'og', `${name}.jpg`)) ? `${root}og/${name}.jpg` : `${root}og/research.jpg`);

// Public URLs carry no trailing slash: the portfolio proxy only serves
// /research/explore, not /research/explore/.
const urlFor = (path) => `${root}${path}`.replace(/\/$/, '');

function page({ path, title, description, image, type = 'website' }) {
  const url = urlFor(path);
  // The home page file is also what the server sends for every other route
  // (before the app takes over), so it must not claim one canonical address;
  // the app sets canonical and og:url for each route itself.
  const fallback = !path;
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    ...(fallback ? [] : [`<link rel="canonical" href="${esc(url)}" />`]),
    `<meta property="og:type" content="${type}" />`,
    `<meta property="og:site_name" content="Open Research Nexus" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    ...(fallback ? [] : [`<meta property="og:url" content="${esc(url)}" />`]),
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join('\n    ');
  const html = template
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/\s*<meta name="description"[\s\S]*?\/>/, '')
    .replace('</head>', `    ${tags}\n  </head>`);
  const out = path ? join(dist, path, 'index.html') : join(dist, 'index.html');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  return url;
}

const routes = [
  { path: '', title: 'Open Research Nexus · Research, written in the open', description: 'Draft papers with collaborators, publish your data and methods alongside them, take open peer review, and let others build on your work — across every discipline.', image: ogImage('research') },
  { path: 'explore/', title: 'Explore research and stories · Open Research Nexus', description: 'Projects at every stage, from first questions to published, versioned work.', image: ogImage('research') },
  { path: 'library/', title: 'Library · 250 million papers, books and words', description: 'Search OpenAlex for papers and citations, find comparable books on Open Library, read Gutenberg classics, and find the right word.', image: ogImage('research') },
  { path: 'collaborate/', title: 'Open calls for collaborators · Open Research Nexus', description: 'Projects say what expertise they’re missing. If you have it, say hello.', image: ogImage('research') },
  { path: 'guides/', title: 'Guides for research and fiction writers · Open Research Nexus', description: 'Short, practical guides on papers, abstracts, peer review, structure and co-writing.', image: ogImage('research') },
  ...[...PROJECTS, ...STORIES].map((p) => ({
    path: `p/${p.slug}/`,
    title: `${p.title} · ${p.mode === 'stories' ? 'Story Nexus' : 'Research Nexus'}`,
    description: p.question,
    image: ogImage(p.slug),
    type: 'article',
  })),
  ...[...GUIDES, ...STORY_GUIDES].map((g) => ({ path: `guides/${g.slug}/`, title: `${g.title} · Guides`, description: g.summary, image: ogImage(STORY_GUIDES.includes(g) ? 'stories' : 'research'), type: 'article' })),
  ...[...RESEARCHERS, ...WRITERS].map((r) => ({ path: `u/${r.handle}/`, title: `${r.name} · ${r.role}`, description: r.bio, image: ogImage('research'), type: 'profile' })),
];

const urls = routes.map(page);
writeFileSync(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}\n</urlset>\n`
);
writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: ${base}workspace\nDisallow: ${base}join/\nDisallow: ${base}og-card/\nSitemap: ${root}sitemap.xml\n`);
console.log(`prerender: ${urls.length} pages, sitemap.xml, robots.txt → ${dist}`);
