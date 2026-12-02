/**
 * Who won each House seat: the data file, and that no unofficial count ships.
 *
 *   npx tsx results.smoke.ts
 *
 * build_district_pages.mjs prints winners only once data/results_2026_house.json
 * names the state canvass, and RESULTS_DRAFT=1 prints the pre-canvass count for a
 * local look. These checks fail if a draft render is ever committed, or if the
 * pages and the file disagree about which block they show.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (ok: boolean, name: string, detail = '') => {
  if (ok) { pass++; console.log(`[PASS] ${name}${detail ? `  — ${detail}` : ''}`); }
  else { fail++; console.log(`[FAIL] ${name}${detail ? `  — ${detail}` : ''}`); }
};

type Row = { name: string; party: string; incumbent: boolean; votes: number };
const results = JSON.parse(readFileSync('data/results_2026_house.json', 'utf8')) as {
  _meta: { canvassed: string | null; electionId: number };
  seats: Record<string, Row[]>;
};
const ballot = JSON.parse(readFileSync('data/ballot_2026_house.json', 'utf8'));

const seats = Object.keys(results.seats).map(Number).sort((a, b) => a - b);
check(seats.length === 150 && seats[0] === 1 && seats[149] === 150, 'results cover seats 1 to 150', `${seats.length} seats`);
check(results._meta.electionId === ballot._meta.electionId, 'results are for the same election as the ballot file', String(results._meta.electionId));

const unsorted = seats.filter((d) => results.seats[d].some((r, i, a) => i > 0 && a[i - 1].votes <= r.votes));
check(unsorted.length === 0, 'each seat lists candidates by votes, winner first, no ties', unsorted.length ? `HD-${unsorted.join(', HD-')}` : '');

const canvassed = results._meta.canvassed;
check(canvassed === null || /^2026-1[12]-\d\d$/.test(canvassed), 'canvassed is null or a date after the election', String(canvassed));

const pages: { path: string; html: string }[] = [];
for (const dir of ['public/district', 'public/distrito']) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n, 'index.html');
    if (/^\d+$/.test(n) && existsSync(p)) pages.push({ path: p, html: readFileSync(p, 'utf8') });
  }
}
const showsWinner = pages.filter((p) => /<h2 id="ballot">(Who won|Quién ganó)/.test(p.html));
const draft = pages.filter((p) => /Not official\.|No es oficial\./.test(p.html));
check(draft.length === 0, 'no committed page carries the pre-canvass draft count', draft.length ? draft[0].path : `${pages.length} pages`);
if (canvassed) {
  check(showsWinner.length === pages.length, 'after the canvass, every district page shows who won', `${showsWinner.length} of ${pages.length}`);
} else {
  check(showsWinner.length === 0, 'before the canvass, no district page shows a winner', showsWinner.length ? showsWinner[0].path : `${pages.length} pages keep the ballot`);
}

// The seat maps (build_seats_page.mjs) follow the same rule: no page, data file
// or share card before the canvass, all of them after it.
const seatFiles = ['public/seats/index.html', 'public/escanos/index.html', 'public/data/house_seats.json'];
const present = seatFiles.filter((p) => existsSync(p));
if (canvassed) {
  check(present.length === seatFiles.length, 'after the canvass, the seat maps and their data file exist', `${present.length} of ${seatFiles.length}`);
} else {
  check(present.length === 0, 'before the canvass, no seat-map page or data file exists', present.join(', ') || 'none');
  const cards = ['public/share/seats-en.png', 'public/share/seats-es.png'].filter((p) => existsSync(p));
  check(cards.length === 0, 'before the canvass, no seat-map share card exists', cards.join(', ') || 'none');
}

const history = JSON.parse(readFileSync('data/house_seats_history.json', 'utf8'));
for (const [y, want] of [['2022', { D: 64, R: 86 }], ['2024', { D: 62, R: 88 }]] as const) {
  const t = { D: 0, R: 0 } as Record<string, number>;
  for (const s of Object.values(history.years[y].seats) as { party: string }[]) t[s.party] = (t[s.party] ?? 0) + 1;
  check(t.D === want.D && t.R === want.R && Object.keys(history.years[y].seats).length === 150,
    `${y} seats match the Legislative Reference Library's first-day count`, `${t.D} D / ${t.R} R`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
