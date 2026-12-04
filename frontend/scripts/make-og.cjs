// Renders 1200×630 share images into public/og/ from the app's own
// /og-card/:slug page. Run after `npm run build` with the preview server up:
//   npx vite preview --port 4173 &  node scripts/make-og.cjs
// Needs Playwright (dev tool only; the images are committed).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const base = process.env.OG_BASE || 'http://localhost:4173/research';
const out = path.join(__dirname, '..', 'public', 'og');
const slugs = process.argv.slice(2);

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { PROJECTS } = await import('../src/data/samples.js');
  const { STORIES } = await import('../src/data/stories.js');
  const all = slugs.length ? slugs : ['research', 'stories', ...PROJECTS.map((p) => p.slug), ...STORIES.map((p) => p.slug)];
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  for (const slug of all) {
    await page.goto(`${base}/og-card/${slug}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.locator('#og').screenshot({ path: path.join(out, `${slug}.jpg`), type: 'jpeg', quality: 86 });
    console.log('og', slug);
  }
  await browser.close();
})();
