// IndexNow: tells Bing (and the other engines that share IndexNow - Yandex,
// Seznam, Naver) which pages exist or changed, instead of waiting for a crawl.
//
// The key below is public by design. IndexNow proves we own the domain by
// fetching https://<site>/<key>.txt and checking it holds the same key, so the
// file in public/ and this constant must always match.
//
// Runs after prerender on every Vercel production build, submitting every URL
// in the freshly built sitemap. It never fails a build: a ping that doesn't go
// through just means the engines find the change on their next crawl.
//
//   node scripts/indexnow.mjs          # production builds only (VERCEL_ENV)
//   node scripts/indexnow.mjs --live   # submit the live sitemap by hand
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSiteOrigin } from './site-origin.mjs';

export const INDEXNOW_KEY = 'c8f7701edbf013e890ae4778beebbb61';
const ENDPOINT = 'https://api.indexnow.org/indexnow';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE_URL = resolveSiteOrigin();
const live = process.argv.includes('--live');

const done = (msg) => { console.log(`indexnow: ${msg}`); process.exit(0); };

if (!live && process.env.VERCEL_ENV !== 'production') {
  done('skipped (not a production build)');
}
if (!/^https:\/\//.test(SITE_URL)) done(`skipped (${SITE_URL} is not a public https origin)`);

const keyFile = join(ROOT, 'public', `${INDEXNOW_KEY}.txt`);
if (!existsSync(keyFile) || readFileSync(keyFile, 'utf8').trim() !== INDEXNOW_KEY) {
  console.error(`indexnow: public/${INDEXNOW_KEY}.txt is missing or does not hold the key`);
  done('skipped (key file mismatch)');
}

let sitemap;
try {
  sitemap = live
    ? await (await fetch(`${SITE_URL}/sitemap.xml`, { signal: AbortSignal.timeout(10000) })).text()
    : readFileSync(join(ROOT, 'build', 'sitemap.xml'), 'utf8');
} catch (err) {
  done(`skipped (could not read sitemap: ${err.message})`);
}

const host = new URL(SITE_URL).host;
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((m) => m[1].trim())
  .filter((u) => { try { return new URL(u).host === host; } catch { return false; } });
if (!urlList.length) done('skipped (sitemap lists no URLs for this host)');

try {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host,
      key: INDEXNOW_KEY,
      keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
      urlList,
    }),
    signal: AbortSignal.timeout(15000),
  });
  // 200 = accepted, 202 = accepted while the key is still being verified
  // (normal on the very first deploy, before the key file is live).
  done(`submitted ${urlList.length} URL(s) for ${host}: HTTP ${res.status}`);
} catch (err) {
  done(`ping failed, not fatal (${err.message})`);
}
