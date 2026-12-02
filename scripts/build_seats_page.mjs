/**
 * PlainRecord — /seats and /escanos: who won each Texas House seat, 2022 to 2026
 *
 *   node scripts/build_seats_page.mjs
 *
 * Three maps of the 150 districts, coloured by the party that won each seat in
 * the 2022, 2024 and 2026 general elections, with the seats that changed party
 * outlined and listed. All three elections used the same district lines
 * (PLANH2316, first used in 2022), so a change of colour is a change of party,
 * not of boundaries; the page says so, because that is the first question a
 * careful reader asks of a before-and-after map.
 *
 * Data: data/house_seats_history.json (2022, 2024; scripts/fetch_house_history.mjs)
 * and data/results_2026_house.json (2026; scripts/fetch_results.mjs).
 *
 * NOT BUILT UNTIL 2026 IS OFFICIAL. Like the district pages' "who won" block,
 * the page is written only once the 2026 file names the state canvass;
 * RESULTS_DRAFT=1 writes it from the pre-canvass count for a local look and
 * must never be set on Vercel. Before then any old copy is removed, so a draft
 * cannot linger in public/.
 *
 * Spanish is inline, as on /charts, and shipped under Marco's standing approval
 * of 17 Nov 2026; the strings are listed in the PR that added them.
 */

import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { SITE, esc, loadFaces, document_ } from './_page_shell.mjs';
import { loadTopo, partyMapSvg } from './_charts.mjs';
import { cardsFresh, seatsCard, MANIFEST } from './_share_cards.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));
const history = read('data/house_seats_history.json');
const results = read('data/results_2026_house.json');
const SLUG = { en: 'seats', es: 'escanos' };

const draft = !results._meta.canvassed && process.env.RESULTS_DRAFT === '1';
if (!results._meta.canvassed && !draft) {
  for (const s of Object.values(SLUG)) rmSync(resolve(ROOT, 'public', s), { recursive: true, force: true });
  rmSync(resolve(ROOT, 'public/data/house_seats.json'), { force: true });
  console.log('  /seats not written: the 2026 results are not canvassed yet');
  process.exit(0);
}

const faces = loadFaces(ROOT);
const topo = loadTopo(resolve(ROOT, 'public/data/boundaries_tx.topo.json'));

// The state publishes names in capitals; the same casing rule as the district pages.
const nice = (s) => s.toLowerCase()
  .replace(/(^|[\s\-'".(])([a-z])/g, (_, a, b) => a + b.toUpperCase())
  .replace(/\bMc([a-z])/g, (_, b) => `Mc${b.toUpperCase()}`)
  .replace(/\b(Ii|Iii|Iv)\b/g, (x) => x.toUpperCase());
const pc = (share) => `${share.toFixed(1)}%`;

/** { year: Map(d -> { party, name, share }) } for 2022, 2024 and 2026. */
const YEARS = [2022, 2024, 2026];
const byYear = {};
for (const y of [2022, 2024]) {
  byYear[y] = new Map(Object.entries(history.years[y].seats).map(([d, s]) => [Number(d), { party: s.party, name: s.name, share: s.share }]));
}
{
  const total = (seat) => seat.reduce((t, c) => t + c.votes, 0);
  byYear[2026] = new Map(Object.entries(results.seats).map(([d, seat]) => [Number(d), {
    party: seat[0].party, name: seat[0].name,
    share: seat.length > 1 ? Math.round((1000 * seat[0].votes) / total(seat)) / 10 : null,
  }]));
}
for (const y of YEARS) {
  if (byYear[y].size !== 150) throw new Error(`${y}: ${byYear[y].size} seats, expected 150`);
  for (const [d, s] of byYear[y]) if (s.party !== 'D' && s.party !== 'R') throw new Error(`${y} HD-${d}: party ${s.party}`);
}
const totals = (y) => { const t = { D: 0, R: 0 }; for (const s of byYear[y].values()) t[s.party]++; return t; };
const flips = (y) => {
  const prev = byYear[y - 2];
  if (!prev) return [];
  return [...byYear[y]].filter(([d, s]) => prev.get(d).party !== s.party).map(([d, s]) => ({ d, from: prev.get(d), to: s }));
};
// The LRL's first-day counts, already checked by the fetcher for 2022 and 2024.
for (const y of [2022, 2024]) {
  const t = totals(y), want = history.years[y].totals;
  if (t.D !== want.D || t.R !== want.R) throw new Error(`${y} totals ${t.D}/${t.R} disagree with the history file's ${want.D}/${want.R}`);
}

const INSETS = ['Houston', 'Dallas-Fort Worth', 'Austin', 'San Antonio'];
const BOXES = [[-95.9, 29.45, -95.0, 30.2], [-97.6, 32.5, -96.45, 33.25], [-98.05, 30.1, -97.45, 30.65], [-98.85, 29.2, -98.2, 29.75]];
const n = (x) => x.toLocaleString('en-US');

const COPY = {
  en: {
    other: 'es', kicker: 'Texas House · elections', langSwitch: 'En español', siteName: 'rightnleft',
    h1: 'Who won each Texas House seat, 2022 to 2026',
    docTitle: 'Texas House map: which districts changed party, 2022 to 2026',
    desc: 'All 150 Texas House districts colored by the party that won them in 2022, 2024 and 2026, with every seat that changed party. Official results.',
    lede: 'All three elections were held on the same district lines, drawn in 2021, so a district that changes color changed party, not boundaries. Outlined districts changed party since the election before.',
    h2before: 'Before and after the 2026 election',
    mapHead: (y, t) => `${y}: ${t.D} Democrats, ${t.R} Republicans`,
    flipLine: (y, f) => {
      if (!f.length) return `No seat changed party in ${y}.`;
      const toD = f.filter((x) => x.to.party === 'D').length, toR = f.length - toD;
      const how = toR === 0 ? 'all from Republican to Democrat' : toD === 0 ? 'all from Democrat to Republican'
        : `${toD} from Republican to Democrat and ${toR} from Democrat to Republican`;
      return `${f.length} ${f.length === 1 ? 'seat' : 'seats'} changed party in ${y}, ${how}.`;
    },
    legend: { D: 'Democrat', R: 'Republican', flip: 'changed party since the election before' },
    tip: (y, d, s, flipped) => `District ${d}, ${y}: ${nice(s.name)} (${s.party})${s.share === null ? ', unopposed' : `, ${pc(s.share)}`}${flipped ? ', changed party' : ''}`,
    alt: (y, t) => `A map of the 150 Texas House districts colored by the party that won each in ${y}: ${t.D} Democratic, ${t.R} Republican.`,
    insetAlt: (y) => (name) => `${name} area districts in ${y}, colored the same way`,
    h2flips: (y) => `Every seat that changed party in ${y}`,
    flipCols: ['District', 'Before', 'After', 'Winner’s share'],
    unopposed: 'unopposed',
    h2history: 'Two years earlier',
    history2022: 'The 2022 election was the first on these lines, so there is no earlier map to compare it with on the same boundaries.',
    method: (canv) => `Sources: the Texas Secretary of State (2026 results after the state canvass of ${canv}; 2022 and 2024 from its results archive), and for the 58 uncontested seats of 2022, which that archive leaves out, the Legislative Reference Library's list of the 88th Legislature. Each year's party totals match the Library's count of the House on the first day of the session that election produced.`,
    methodDraft: 'DRAFT: 2026 from the count published before the state canvass. Not official.',
    seeDistrict: 'Every district has its own page with its member’s votes.',
    districtsLink: 'Find your representative by ZIP code',
    dist: (d) => `District ${d}`,
    discloseLabel: 'Who made this.',
    disclose: 'Marco Arras, a Texas resident. I donate to the Democratic Party, and I say so before anything else rather than in a footnote. Every seat on these maps comes from the state’s own records, listed above, and the data file is linked below.',
    dataLink: 'The data behind these maps (JSON)',
    download: 'Download the before-and-after image',
  },
  es: {
    other: 'en', kicker: 'Cámara de Texas · elecciones', langSwitch: 'In English', siteName: 'rightnleft',
    h1: 'Quién ganó cada escaño de la Cámara de Texas, de 2022 a 2026',
    docTitle: 'Mapa de la Cámara de Texas: los distritos que cambiaron de partido',
    desc: 'Los 150 distritos de la Cámara de Texas según el partido que los ganó en 2022, 2024 y 2026, con cada escaño que cambió de partido. Resultados oficiales.',
    lede: 'Las tres elecciones se hicieron con los mismos límites de distrito, trazados en 2021, así que un distrito que cambia de color cambió de partido, no de límites. Los distritos con contorno cambiaron de partido desde la elección anterior.',
    h2before: 'Antes y después de la elección de 2026',
    mapHead: (y, t) => `${y}: ${t.D} demócratas, ${t.R} republicanos`,
    flipLine: (y, f) => {
      if (!f.length) return `Ningún escaño cambió de partido en ${y}.`;
      const toD = f.filter((x) => x.to.party === 'D').length, toR = f.length - toD;
      const how = toR === 0 ? 'todos de republicano a demócrata' : toD === 0 ? 'todos de demócrata a republicano'
        : `${toD} de republicano a demócrata y ${toR} de demócrata a republicano`;
      return `${f.length} ${f.length === 1 ? 'escaño cambió' : 'escaños cambiaron'} de partido en ${y}, ${how}.`;
    },
    legend: { D: 'Partido Demócrata', R: 'Partido Republicano', flip: 'cambió de partido desde la elección anterior' },
    tip: (y, d, s, flipped) => `Distrito ${d}, ${y}: ${nice(s.name)} (${s.party})${s.share === null ? ', sin oposición' : `, ${pc(s.share)}`}${flipped ? ', cambió de partido' : ''}`,
    alt: (y, t) => `Un mapa de los 150 distritos de la Cámara de Texas según el partido que ganó cada uno en ${y}: ${t.D} demócratas y ${t.R} republicanos.`,
    insetAlt: (y) => (name) => `Distritos de la zona de ${name} en ${y}, con los mismos colores`,
    h2flips: (y) => `Cada escaño que cambió de partido en ${y}`,
    flipCols: ['Distrito', 'Antes', 'Después', 'Porcentaje de quien ganó'],
    unopposed: 'sin oposición',
    h2history: 'Dos años antes',
    history2022: 'La elección de 2022 fue la primera con estos límites, así que no hay un mapa anterior con los mismos distritos para compararla.',
    method: (canv) => `Fuentes: la Secretaría de Estado de Texas (2026, resultados después del escrutinio estatal del ${canv}; 2022 y 2024, de su archivo de resultados) y, para los 58 escaños sin oposición de 2022, que ese archivo no incluye, la lista de la 88.ª Legislatura de la Biblioteca de Referencia Legislativa. Los totales por partido de cada año coinciden con el conteo de la Biblioteca para la Cámara el primer día de la sesión que surgió de esa elección.`,
    methodDraft: 'BORRADOR: 2026 según el conteo publicado antes del escrutinio estatal. No es oficial.',
    seeDistrict: 'Cada distrito tiene su propia página con los votos de su representante.',
    districtsLink: 'Encuentre a su representante por código postal',
    dist: (d) => `Distrito ${d}`,
    discloseLabel: 'Quién lo hizo.',
    disclose: 'Marco Arras, residente de Texas. Yo dono al Partido Demócrata, y lo digo antes que cualquier otra cosa, no en una nota al pie. Cada escaño de estos mapas viene de los registros del propio estado, citados arriba, y el archivo de datos está enlazado abajo.',
    dataLink: 'Los datos detrás de estos mapas (JSON, en inglés)',
    download: 'Descargar la imagen de antes y después',
  },
};

function canvassDate(lang) {
  if (!results._meta.canvassed) return null;
  const [y, mo, d] = results._meta.canvassed.split('-').map(Number);
  const month = new Date(Date.UTC(y, mo - 1, d)).toLocaleString(lang, { month: 'long', timeZone: 'UTC' });
  return lang === 'es' ? `${d} de ${month} de ${y}` : `${d} ${month} ${y}`;
}

// The 1200x630 before-and-after card, from build_share_cards.mjs: used as the
// link preview and offered as a download, but only when it was rendered from
// exactly these inputs and the manifest lists it.
const cardReady = (lang) => {
  if (draft || !cardsFresh()) return false;
  const m = JSON.parse(readFileSync(resolve(ROOT, MANIFEST), 'utf8'));
  return m.files.includes(`/share/seats-${lang}.png`);
};

function render(lang) {
  const c = COPY[lang];
  const canonical = `${SITE}/${SLUG[lang]}`;
  const altHref = `${SITE}/${SLUG[c.other]}`;
  const distHref = (d) => `${SITE}/${lang === 'es' ? 'distrito' : 'district'}/${d}`;

  const legend = `<ul class="legend"><li><span class="sw D"></span>${esc(c.legend.D)}</li><li><span class="sw R"></span>${esc(c.legend.R)}</li>`
    + `<li><span class="sw flipsw"></span>${esc(c.legend.flip)}</li></ul>`;

  const mapFor = (y, withInsets) => {
    const f = new Set(flips(y).map((x) => x.d));
    const seats = new Map([...byYear[y]].map(([d, s]) => [d, { party: s.party, flipped: f.has(d), tip: c.tip(y, d, s, f.has(d)), href: distHref(d) }]));
    const t = totals(y);
    const { mainSvg, insetSvgs } = partyMapSvg(topo, seats, { alt: c.alt(y, t), insetAlt: c.insetAlt(y) },
      withInsets ? BOXES.map((box, i) => ({ box, name: INSETS[i] })) : [], `m${y}${lang}`);
    return `<h3 id="m${y}">${esc(c.mapHead(y, t))}</h3>
  <figure class="chart">${mainSvg}</figure>
  ${withInsets ? `<div class="chart insets">${insetSvgs.join('')}</div>` : ''}
  ${byYear[y - 2] ? `<p>${esc(c.flipLine(y, flips(y)))}</p>` : ''}`;
  };

  const f26 = flips(2026).sort((a, b) => a.d - b.d);
  const share = (s) => (s.share === null ? c.unopposed : pc(s.share));
  const flipTable = `<table class="chart-table"><thead><tr>${c.flipCols.map((h, i) => `<th${i === 3 ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>`
    + f26.map((x) => `<tr><td><a href="${distHref(x.d)}">${esc(c.dist(x.d))}</a></td>`
      + `<td>${esc(nice(x.from.name))} (${x.from.party})</td><td>${esc(nice(x.to.name))} (${x.to.party})</td><td class="num">${esc(share(x.to))}</td></tr>`).join('')
    + '</tbody></table>';

  const when = canvassDate(lang);
  const body = `
  <h1>${esc(c.h1)}</h1>
  <p class="lede">${esc(c.lede)}</p>
  ${draft ? `<p><b>${esc(c.methodDraft)}</b></p>` : ''}
  ${legend}

  <h2 id="before-after">${esc(c.h2before)}</h2>
  ${mapFor(2024, false)}
  ${mapFor(2026, true)}
  <p class="small" id="m2026-end">${esc(when ? c.method(when) : c.methodDraft)}</p>
  ${cardReady(lang) ? `<p class="small"><a href="/share/seats-${lang}.png" download>${esc(c.download)}</a></p>` : ''}

  <h2 id="flips">${esc(c.h2flips(2026))}</h2>
  ${flipTable}

  <h2 id="history">${esc(c.h2history)}</h2>
  ${mapFor(2022, false)}
  <p class="small">${esc(c.history2022)}</p>

  <hr>
  <p>${esc(c.seeDistrict)} <a href="${SITE}/${lang === 'es' ? 'distritos' : 'districts'}">${esc(c.districtsLink)}</a></p>
  <p class="small"><span class="label">${esc(c.discloseLabel)}</span> ${esc(c.disclose)}</p>
  <p class="small"><a href="${SITE}/data/house_seats.json">${esc(c.dataLink)}</a></p>`;

  // The outline for changed seats, and its legend swatch. The page shell has
  // the D and R fills already (.chart .D, .legend .D).
  const head = '<style>.chart .flipline{fill:none;stroke:var(--ink);stroke-width:1.8;stroke-linejoin:round;pointer-events:none}'
    + '.legend .flipsw{background:transparent;border:2px solid var(--ink);box-sizing:border-box}</style>';

  return document_({
    lang, otherLang: c.other, title: c.h1, docTitle: c.docTitle, siteName: c.siteName,
    desc: c.desc, canonical, altHref, altLabel: c.langSwitch, head,
    ogImage: cardReady(lang) ? seatsCard(lang) : `${SITE}/${lang === 'es' ? 'og.es.png' : 'og.png'}`, faces, kicker: c.kicker, body,
    jsonld: {
      '@context': 'https://schema.org', '@type': 'WebPage', name: c.h1, description: c.desc,
      inLanguage: lang === 'es' ? 'es-US' : 'en-US', url: canonical,
      isPartOf: { '@type': 'WebSite', name: 'rightnleft', url: SITE },
      license: 'https://creativecommons.org/publicdomain/zero/1.0/',
    },
  });
}

// The data file the page links to: one compact record per seat per year.
const compact = {
  _meta: {
    what: 'Winner of each Texas House seat in the 2022, 2024 and 2026 general elections, on the same district lines (PLANH2316).',
    sources: { ...history._meta.sources, sos2026: results._meta.source },
    canvassed2026: results._meta.canvassed,
    license: 'CC0',
  },
  seats: Object.fromEntries(Array.from({ length: 150 }, (_, i) => i + 1).map((d) => [d,
    Object.fromEntries(YEARS.map((y) => { const s = byYear[y].get(d); return [y, { party: s.party, winner: nice(s.name), share: s.share }]; }))])),
};
if (!draft) writeFileSync(resolve(ROOT, 'public/data/house_seats.json'), `${JSON.stringify(compact)}\n`, 'utf8');

for (const lang of ['en', 'es']) {
  const dir = resolve(ROOT, 'public', SLUG[lang]);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), render(lang), 'utf8');
}
const t = totals(2026);
console.log(`  /seats and /escanos written${draft ? ' [DRAFT, pre-canvass 2026]' : ''}: 2026 ${t.D} D / ${t.R} R, ${flips(2026).length} changed party; 2024 ${flips(2024).length} changed`);
