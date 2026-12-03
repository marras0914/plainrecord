/**
 * PlainRecord: every page's share image is tagged (3 Dec 2026)
 *
 *   npx tsx share_tags.smoke.ts
 *
 * Until 3 Dec 2026 /districts and /distritos, where the printed signs point,
 * shipped og:image="undefined", so a pasted link showed no picture, and no page
 * gave its share image alt text or put it in its JSON-LD. document_() in
 * _page_shell.mjs now refuses a missing image; this also covers the fact sheets,
 * which are built outside it, and the front pages and quiz in dist/.
 */

import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

let pass = 0, fail = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) pass++; else fail++;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? `  — ${detail}` : ''}`);
}

const root = new URL('.', import.meta.url);
const files = execFileSync('git', ['ls-files', 'public/**/index.html'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
const built = ['dist/index.html', 'dist/es/index.html', 'dist/quiz/index.html', 'dist/es/cuestionario/index.html'].filter((f) => existsSync(new URL(f, root)));
if (built.length < 4) console.log('[SKIP] the front pages and the quiz: no dist/ (run npm run build)');

const meta = (html: string, attr: string, key: string) => html.match(new RegExp(`<meta ${attr}="${key}"[^>]*content="([^"]*)"`))?.[1] ?? null;
const ldOf = (html: string) => {
  const m = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
  return m ? JSON.parse(m[1]) : null;
};

const bad: Record<string, string[]> = { image: [], size: [], alt: [], twitterAlt: [], card: [], ld: [], lang: [] };
let local = 0;
for (const f of [...files, ...built]) {
  const html = readFileSync(new URL(f, root), 'utf8');
  const img = meta(html, 'property', 'og:image');
  if (!img || !/^https:\/\/rightnleft\.com\/\S+\.png$/.test(img)) { bad.image.push(`${f} (${img})`); continue; }
  const path = new URL(img).pathname;
  if (existsSync(new URL(`public${path}`, root))) local++;
  else bad.image.push(`${f} (${path} not in public/)`);
  if (meta(html, 'property', 'og:image:width') !== '1200' || meta(html, 'property', 'og:image:height') !== '630') bad.size.push(f);
  if (!meta(html, 'property', 'og:image:alt')) bad.alt.push(f);
  if (!meta(html, 'name', 'twitter:image:alt')) bad.twitterAlt.push(f);
  if (meta(html, 'name', 'twitter:card') !== 'summary_large_image') bad.card.push(f);
  const es = /<html lang="es/.test(html);
  if (es && !/[.-]es\.png$/.test(img)) bad.lang.push(`${f} (${path})`);
  if (f.startsWith('public/')) {
    const ld = ldOf(html);
    if (ld && !ld['@graph'] && !ld.image && !/fact-sheet|hoja/.test(f)) bad.ld.push(f);
  }
}
const n = files.length + built.length;
check('every page has an absolute share image that exists in public/', bad.image.length === 0, bad.image.slice(0, 5).join(', ') || `${local} of ${n}`);
check('every share image is declared 1200 x 630', bad.size.length === 0, bad.size.slice(0, 5).join(', '));
check('every share image has og:image:alt', bad.alt.length === 0, bad.alt.slice(0, 5).join(', '));
check('every share image has twitter:image:alt', bad.twitterAlt.length === 0, bad.twitterAlt.slice(0, 5).join(', '));
check('every page asks for the large card', bad.card.length === 0, bad.card.slice(0, 5).join(', '));
check('every Spanish page shares a Spanish image', bad.lang.length === 0, bad.lang.slice(0, 5).join(', '));
check('single-node JSON-LD names the share image', bad.ld.length === 0, bad.ld.slice(0, 5).join(', '));
// The checks above can fail: the page /districts shipped before this test.
check('(the image check rejects "undefined")', !/^https:\/\/rightnleft\.com\/\S+\.png$/.test('undefined'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
