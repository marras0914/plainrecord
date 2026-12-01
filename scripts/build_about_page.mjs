/**
 * PlainRecord — the "why this site" page, in English and Spanish
 *
 *   node scripts/build_about_page.mjs
 *
 * Writes public/about/index.html and public/acerca/index.html. The words are in
 * i18n/about.json.
 *
 * WHY THIS EXISTS. The 30 Nov 2026 search check found 246 pages indexed and
 * almost nobody searching: once the election passed, people stopped looking up
 * their representative. Indexing is not the problem; a reason to come is. This
 * page says that reason in plain words to a Texas voter first, and is the one
 * link to send in outreach. Teachers, reporters and libraries come lower down.
 *
 * It states nothing the rest of the site does not already show: the vote count
 * is read from the bulk file, and the disclosure says what the quiz's
 * authorship card says. The "Why now" section names the day the 90th
 * Legislature meets and drops out by itself once that day has passed, rather
 * than failing the build the way the election date gate does.
 */

import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { SITE, loadFaces, document_ } from './_page_shell.mjs';
import { SESSION } from './session.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const faces = loadFaces(ROOT);
const COPY = JSON.parse(readFileSync(resolve(ROOT, 'i18n/about.json'), 'utf8'));
const bulk = JSON.parse(readFileSync(resolve(ROOT, `public/data/votes_${SESSION}.json`), 'utf8'));

const pending = Object.entries(COPY).filter(([k, e]) => k !== '_meta' && e.status !== 'ok').map(([k]) => k);
if (pending.length && process.env.ABOUT_DRAFT !== '1') {
  throw new Error(`i18n/about.json: ${pending.length} Spanish strings not approved (${pending.slice(0, 4).join(', ')}...)`);
}

/** A string in one language, with {name} filled in. Throws on a missing key or an unfilled name. */
function t(lang, key, vars = {}) {
  const e = COPY[key];
  if (!e || typeof e[lang] !== 'string') throw new Error(`about.json: no ${lang} for ${key}`);
  return e[lang].replace(/\{(\w+)\}/g, (m, name) => {
    if (!(name in vars)) throw new Error(`about.json ${key}: {${name}} not supplied`);
    return vars[name];
  });
}

// Texas Constitution art. III §5: the regular session convenes at noon on the
// second Tuesday in January of each odd-numbered year.
const SESSION_OPENS = '2027-01-12';
const sessionAhead = new Date().toISOString().slice(0, 10) < SESSION_OPENS;
const sessionDay = (lang) => new Date(`${SESSION_OPENS}T12:00:00Z`)
  .toLocaleDateString(lang === 'es' ? 'es-MX' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

if (bulk.counts.items !== bulk.items.length) throw new Error(`votes_${SESSION}.json counts.items disagrees with its items`);
const votes = (lang) => bulk.items.length.toLocaleString(lang === 'es' ? 'es-MX' : 'en-US');

export const ABOUT_PAGES = {
  en: { slug: 'about', other: 'es', inLanguage: 'en-US', quiz: '/quiz', districts: '/districts', bills: '/bills', faith: '/faith', economy: '/economy', classroom: '/classroom', sheet: '/fact-sheet' },
  es: { slug: 'acerca', other: 'en', inLanguage: 'es-US', quiz: '/es/cuestionario', districts: '/distritos', bills: '/proyectos', faith: '/fe', economy: '/economia', classroom: '/maestros', sheet: '/hoja' },
};

for (const lang of ['en', 'es']) {
  const P = ABOUT_PAGES[lang];
  const s = (key, vars) => t(lang, key, vars);
  const u = (p) => `${SITE}${p}`;
  const canonical = u(`/${P.slug}`);
  const altHref = u(`/${ABOUT_PAGES[P.other].slug}`);
  const title = s('ab.title');
  const desc = s('ab.desc');
  const openData = u('/open-data');

  const body = `
  <h1>${title}</h1>
  <p class="lede">${s('ab.lede')}</p>
  <p><a class="cta" href="${u(P.districts)}">${s('ab.ctaRep')}</a> ${s('ab.orQuiz', { quiz: u(P.quiz) })}</p>

  <h2>${s('ab.doHead')}</h2>
  <ul>
    <li>${s('ab.do1', { districts: u(P.districts) })}</li>
    <li>${s('ab.do2', { quiz: u(P.quiz) })}</li>
    <li>${s('ab.do3', { bills: u(P.bills) })}</li>
    <li>${s('ab.do4', { faith: u(P.faith) })}</li>
    <li>${s('ab.do5', { economy: u(P.economy) })}</li>
  </ul>

  <h2>${s('ab.whyHead')}</h2>
  <ul>
    <li>${s('ab.why1')}</li>
    <li>${s('ab.why2')}</li>
    <li>${s('ab.why3', { votes: votes(lang), openData })}</li>
    <li>${s('ab.why4')}</li>
  </ul>

  <h2>${s('ab.whoHead')}</h2>
  <p>${s('ab.who')}</p>
${sessionAhead ? `
  <h2>${s('ab.whenHead')}</h2>
  <p>${s('ab.when', { session: sessionDay(lang) })}</p>
` : ''}
  <h2>${s('ab.alsoHead')}</h2>
  <ul>
    <li>${s('ab.also1', { classroom: u(P.classroom) })}</li>
    <li>${s('ab.also2', { openData })}</li>
    <li>${s('ab.also3', { sheet: u(P.sheet) })}</li>
  </ul>
  <hr>`;

  const html = document_({
    lang, otherLang: P.other, title, siteName: 'rightnleft',
    docTitle: s('ab.docTitle'),
    desc, canonical, altHref, altLabel: lang === 'es' ? 'In English' : 'En español',
    ogImage: `${SITE}/${lang === 'es' ? 'og.es.png' : 'og.png'}`, faces, kicker: s('ab.kicker'), body,
    jsonld: {
      '@context': 'https://schema.org',
      '@type': 'AboutPage',
      '@id': canonical, url: canonical, name: title, description: desc, inLanguage: P.inLanguage,
      isPartOf: { '@type': 'WebSite', name: 'rightnleft', url: SITE },
      author: { '@type': 'Person', name: 'Marco Arras', url: `${SITE}/` },
    },
  });

  const dir = resolve(ROOT, `public/${P.slug}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html, 'utf8');
  console.log(`  /${P.slug} written${sessionAhead ? '' : ' (session has opened: "Why now" left out)'}${pending.length ? ' [DRAFT Spanish]' : ''}`);
}
