// SEO gate for the public pages.
//
// Checks both halves of how these pages are seen:
//   * the raw HTML a crawler gets without running JS (the prerendered file)
//   * the DOM after React has rendered and the SPA has navigated
//
// The second matters because the head is now managed imperatively: a page that
// re-added a tag instead of updating it would reintroduce the duplicate
// canonical this gate exists to prevent.
//
//   node scripts/verify-seo.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

import { resolveSiteOrigin } from '../client/scripts/site-origin.mjs';

const require = createRequire(import.meta.url);
const REPO = path.resolve(new URL('..', import.meta.url).pathname);
const BUILD = path.join(REPO, 'client/build');
const PORT = Number(process.env.SEO_PORT || 4190);
// Same resolver the build itself uses (vite.config.js + prerender.mjs), so the
// gate checks against whatever origin the build was made for. Run this with
// the same environment as the build: a VITE_SITE_URL that differs between the
// two will fail here, which is exactly the drift this gate exists to catch.
const SITE = resolveSiteOrigin();

const { listTemplates } = require(`${REPO}/server/src/templateRegistry`);
const { chromium } = require(`${REPO}/client/node_modules/playwright`);

const templates = listTemplates();
const checks = [];
const check = (name, pass, detail = '') => checks.push({ name, pass, detail });

// ---- 1. static HTML (what a crawler without JS receives) --------------------
const readBuilt = (rel) => {
  const p = path.join(BUILD, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
};

const staticRoutes = [
  ['index.html', '/'],
  ['login/index.html', '/login'],
  ['register/index.html', '/register'],
  ['free-ats-resume-checker/index.html', '/free-ats-resume-checker'],
  ['templates/index.html', '/templates'],
  ['pricing/index.html', '/pricing'],
  ['privacy/index.html', '/privacy'],
  ['terms/index.html', '/terms'],
  ['refund/index.html', '/refund'],
  ...templates.map((t) => [`templates/${t.id}/index.html`, `/templates/${t.id}`]),
];

let staticBad = [];
for (const [file, route] of staticRoutes) {
  const html = readBuilt(file);
  if (!html) { staticBad.push(`${route}: missing ${file}`); continue; }
  const canon = [...html.matchAll(/<link[^>]*rel="canonical"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  const titles = [...html.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/g)].map((m) => m[1]);
  const want = `${SITE}${route}`;
  if (canon.length !== 1 || canon[0] !== want) staticBad.push(`${route}: canonical ${JSON.stringify(canon)}`);
  if (titles.length !== 1 || !titles[0].trim()) staticBad.push(`${route}: title ${JSON.stringify(titles)}`);
  // The whole point of prerendering: real copy, not an empty #root.
  if (html.includes('<div id="root"></div>')) staticBad.push(`${route}: #root is empty`);
}
check(`static HTML: ${staticRoutes.length} routes have exactly one correct canonical, a title and real content`,
  staticBad.length === 0, staticBad.slice(0, 4).join(' | '));

// Without JS the homepage once linked to /register only, so Google found the
// rest through the sitemap alone and left them "Discovered – not indexed".
{
  const home = readBuilt('index.html') || '';
  const want = ['/templates', '/free-ats-resume-checker', '/pricing', '/privacy', '/terms', '/refund'];
  const missing = want.filter((p) => !home.includes(`href="${p}"`));
  check('static HTML: homepage links to every public section without JS', missing.length === 0, missing.join(', '));
}

const isNoindex = (html) => /<meta[^>]*name="robots"[^>]*content="noindex"/.test(html || '');
{
  const bad = [
    ...['login/index.html', 'register/index.html', '404.html'].filter((f) => !isNoindex(readBuilt(f))),
    ...staticRoutes.filter(([f, r]) => r !== '/login' && r !== '/register' && isNoindex(readBuilt(f))).map(([f]) => `${f} is noindex`),
  ];
  check('static HTML: login, register and 404 are noindex; content pages are not', bad.length === 0, bad.join(', '));
}

// ---- 2. structured data ----------------------------------------------------
const ldBad = [];
for (const t of templates) {
  const html = readBuilt(`templates/${t.id}/index.html`);
  if (!html) continue;
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => { try { return JSON.parse(m[1].replace(/\\u003c/g, '<')); } catch (e) { return { __bad: String(e) }; } });
  const types = blocks.map((b) => b['@type']);
  if (blocks.some((b) => b.__bad)) ldBad.push(`${t.id}: invalid JSON`);
  if (!types.includes('SoftwareApplication')) ldBad.push(`${t.id}: no SoftwareApplication`);
  if (!types.includes('FAQPage')) ldBad.push(`${t.id}: no FAQPage`);
  const faq = blocks.find((b) => b['@type'] === 'FAQPage');
  if (faq && !(faq.mainEntity?.length >= 3)) ldBad.push(`${t.id}: only ${faq.mainEntity?.length} FAQs`);
  const app = blocks.find((b) => b['@type'] === 'SoftwareApplication');
  // Ratings we do not have must never appear: fabricated review markup is a
  // manual action, and the whole library rule is no invented data.
  if (app && (app.aggregateRating || app.review)) ldBad.push(`${t.id}: fabricated rating/review markup`);
  if (app && !app.offers) ldBad.push(`${t.id}: SoftwareApplication has no offers`);
}
check(`structured data: all ${templates.length} template pages carry valid SoftwareApplication + FAQPage, no invented ratings`,
  ldBad.length === 0, ldBad.slice(0, 4).join(' | '));

// The homepage carries WebSite + SoftwareApplication, under the same no
// invented data rule as the template pages.
{
  const html = readBuilt('index.html') || '';
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => { try { return JSON.parse(m[1].replace(/\\u003c/g, '<')); } catch { return {}; } });
  const types = blocks.map((b) => b['@type']);
  const app = blocks.find((b) => b['@type'] === 'SoftwareApplication');
  const bad = [];
  if (!types.includes('WebSite')) bad.push('no WebSite');
  if (!app) bad.push('no SoftwareApplication');
  if (app && (app.aggregateRating || app.review)) bad.push('fabricated rating/review markup');
  if (app && !(app.offers?.length >= 2)) bad.push('SoftwareApplication missing free/pro offers');
  // FAQ markup only counts when the questions are on the page, so both halves
  // are checked: the FAQPage block and the visible questions in the HTML.
  const faq = blocks.find((b) => b['@type'] === 'FAQPage');
  if (!(faq?.mainEntity?.length >= 3)) bad.push('no FAQPage with 3+ questions');
  else if (faq.mainEntity.some((q) => !html.includes(q.name.replace(/&/g, '&amp;')))) bad.push('FAQPage question not visible in HTML');
  check('structured data: homepage carries WebSite + SoftwareApplication with offers, no invented ratings',
    bad.length === 0, bad.join(' | '));
}

// AI crawlers do not run JavaScript, so the homepage copy beyond the hero has
// to be in the static HTML, and llms.txt has to exist and name this origin.
{
  const home = readBuilt('index.html') || '';
  const bad = [];
  if ((home.match(/class="lp-tool-title"/g) || []).length < 11) bad.push('tools missing from static HTML');
  if (!home.includes('class="lp-step-title"')) bad.push('steps missing from static HTML');
  const llms = readBuilt('llms.txt') || '';
  if (!llms.startsWith('# CV Optimizer')) bad.push('llms.txt missing');
  else if (!llms.includes(`${SITE}/free-ats-resume-checker`)) bad.push('llms.txt does not link this origin');
  check('static HTML: homepage carries tools, steps and FAQ; llms.txt is built', bad.length === 0, bad.join(' | '));
}

// ---- 3. assets -------------------------------------------------------------
const missingImg = templates.flatMap((t) => [
  fs.existsSync(path.join(BUILD, `template-previews/${t.id}.png`)) ? null : `${t.id}.png`,
  fs.existsSync(path.join(BUILD, `template-previews/${t.id}-og.png`)) ? null : `${t.id}-og.png`,
].filter(Boolean));
check(`preview images: ${templates.length * 2} files present in the build`, missingImg.length === 0, missingImg.slice(0, 5).join(', '));

const robots = readBuilt('robots.txt') || '';
check('robots.txt no longer disallows /templates', !/^\s*Disallow:\s*\/templates\s*$/m.test(robots));
// The Sitemap line is an absolute URL, so it must name THIS site — it once
// pointed at cv-optimizer.vercel.app, which serves someone else's project.
check('robots.txt Sitemap line points at this deployment',
  robots.includes(`Sitemap: ${SITE}/sitemap.xml`),
  robots.match(/^Sitemap: .*$/m)?.[0] || 'no Sitemap line');
const sitemap = readBuilt('sitemap.xml') || '';
const missingFromSitemap = templates.filter((t) => !sitemap.includes(`${SITE}/templates/${t.id}<`));
check(`sitemap lists /templates and all ${templates.length} template pages`,
  sitemap.includes(`${SITE}/templates<`) && missingFromSitemap.length === 0,
  missingFromSitemap.map((t) => t.id).join(', '));
{
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const noindexListed = listed.filter((u) => {
    const rel = u.slice(SITE.length).replace(/^\//, '');
    return isNoindex(readBuilt(rel ? `${rel}/index.html` : 'index.html'));
  });
  check('sitemap lists no noindex URLs', noindexListed.length === 0, noindexListed.join(', '));

  // Bing Webmaster Tools flags descriptions under ~120 characters as too short
  // to be a useful search snippet; Google cuts them off past ~160.
  const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"');
  const badLength = listed.map((u) => {
    const rel = u.slice(SITE.length).replace(/^\//, '');
    const html = readBuilt(rel ? `${rel}/index.html` : 'index.html') || '';
    const m = html.match(/name="description" content="([^"]*)"/);
    const len = m ? decode(m[1]).length : 0;
    return { u, len };
  }).filter(({ len }) => len < 110 || len > 165);
  check('every sitemap page has a 110-165 character meta description', badLength.length === 0,
    badLength.map(({ u, len }) => `${u} (${len})`).join(', '));
}

// IndexNow proves domain ownership by fetching /<key>.txt from the site root.
{
  const src = fs.readFileSync(path.join(REPO, 'client/scripts/indexnow.mjs'), 'utf8');
  const key = (src.match(/INDEXNOW_KEY = '([0-9a-f]{32})'/) || [])[1];
  check('IndexNow key file is built and matches the key',
    Boolean(key) && (readBuilt(`${key}.txt`) || '').trim() === key, key ? '' : 'no key in indexnow.mjs');
}

// ---- 4. rendered DOM + SPA navigation --------------------------------------
const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: `${REPO}/client`, stdio: ['ignore', 'pipe', 'pipe'],
});
try {
  const start = Date.now();
  while (Date.now() - start < 60000) {
    try { if ((await fetch(`http://localhost:${PORT}/`)).ok) break; } catch { /* not up */ }
    await new Promise((r) => setTimeout(r, 300));
  }

  const browser = await chromium.launch({ channel: 'chrome' });
  const head = (p) => p.evaluate(() => ({
    title: [...document.querySelectorAll('title')].map((e) => e.textContent),
    canonical: [...document.querySelectorAll('link[rel="canonical"]')].map((e) => e.getAttribute('href')),
    desc: document.querySelectorAll('meta[name="description"]').length,
    ogUrl: [...document.querySelectorAll('meta[property="og:url"]')].map((e) => e.content),
    ld: document.querySelectorAll('script[type="application/ld+json"]').length,
    h1: [...document.querySelectorAll('h1')].map((e) => e.textContent.trim()),
  }));

  const domBad = [];
  const sample = ['/', '/free-ats-resume-checker', '/templates', '/templates/modern', '/templates/ats-max', '/templates/europass'];
  for (const route of sample) {
    const page = await browser.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(`http://localhost:${PORT}${route}`, { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(700);
    const h = await head(page);
    if (errs.length) domBad.push(`${route}: page error ${errs[0].slice(0, 60)}`);
    if (h.canonical.length !== 1 || h.canonical[0] !== `${SITE}${route}`) domBad.push(`${route}: canonical ${JSON.stringify(h.canonical)}`);
    if (h.title.length !== 1) domBad.push(`${route}: ${h.title.length} titles`);
    if (h.desc !== 1) domBad.push(`${route}: ${h.desc} descriptions`);
    if (h.h1.length !== 1) domBad.push(`${route}: ${h.h1.length} h1`);
    await page.close();
  }
  check(`rendered DOM: ${sample.length} routes have one canonical, title, description and h1`,
    domBad.length === 0, domBad.slice(0, 4).join(' | '));

  // SPA navigation must update the head in place, not append to it.
  const page = await browser.newPage();
  await page.goto(`http://localhost:${PORT}/templates`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.click('a[href="/templates/tech-grid"]').catch(() => {});
  await page.waitForTimeout(900);
  const after = await head(page);
  check('SPA navigation updates the head in place (no duplicate tags after client-side nav)',
    after.canonical.length === 1 && after.canonical[0] === `${SITE}/templates/tech-grid`
      && after.title.length === 1 && after.desc === 1 && after.ld === 3,
    `canonical=${JSON.stringify(after.canonical)} titles=${after.title.length} desc=${after.desc} ld=${after.ld}`);

  // The signup CTA has to carry the template through.
  await page.click('a[href="/register?template=tech-grid"], button:has-text("Use this template")').catch(() => {});
  await page.waitForTimeout(900);
  const url = page.url();
  check('"Use this template" sends a signed-out visitor to signup with the template preselected',
    url.includes('/register') && url.includes('template=tech-grid'), url);

  await page.close();
  await browser.close();
} finally {
  preview.kill('SIGTERM');
}

console.log('');
let failed = 0;
for (const c of checks) {
  if (!c.pass) failed += 1;
  console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? `\n        ${c.detail}` : ''}`);
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
