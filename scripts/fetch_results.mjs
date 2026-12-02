/**
 * PlainRecord — who won each Texas House seat on 3 November 2026
 *
 *   node scripts/fetch_results.mjs                         (count as published, not yet official)
 *   node scripts/fetch_results.mjs --canvassed 2026-12-0N  (after the state canvass)
 *
 * Writes data/results_2026_house.json, which build_district_pages.mjs reads to
 * replace the "On the November 3, 2026 ballot" block with who won.
 *
 * THE SOURCE IS THE SECRETARY OF STATE, as for the ballot (fetch_ballot.mjs):
 * the state's results page, electionresults.sos.state.tx.us/results.html, which
 * lists every race with each candidate's votes. It is server-rendered HTML, so
 * this reads the page itself rather than an API.
 *
 * OFFICIAL ONLY WHEN SAID SO. The page carries election-night counts until the
 * state canvass, and nothing on it says which it is. So the file records
 * `canvassed: null` unless --canvassed names the day the state canvass was
 * completed, and build_district_pages.mjs will not print a winner from a file
 * without it (RESULTS_DRAFT=1 lifts that for a local look and must never be set
 * on Vercel). Six seats were won with under 51% on election night; a page that
 * names the wrong winner is the one error this site cannot afford.
 *
 * It refuses to write unless all 150 seats are present, every one reports 100%
 * of polling locations, and the election is the one the ballot file was built
 * from.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const URL_ = 'https://electionresults.sos.state.tx.us/results.html';
const ballot = JSON.parse(readFileSync(resolve(ROOT, 'data/ballot_2026_house.json'), 'utf8'));

const arg = process.argv.indexOf('--canvassed');
const canvassed = arg > 0 ? process.argv[arg + 1] : null;
if (arg > 0 && !/^2026-1[12]-\d\d$/.test(canvassed ?? '')) throw new Error('--canvassed needs the canvass date, e.g. 2026-12-03');

// A browser user agent: the state's server answers some non-browser agents with 403.
const res = await fetch(URL_, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' } });
if (!res.ok) throw new Error(`${URL_}: HTTP ${res.status}`);
const html = await res.text();

if (!html.includes('Election Results - Tuesday, November 3, 2026')) throw new Error('the results page is not for 3 November 2026');
if (!html.includes(`collapse${ballot._meta.electionId}`)) throw new Error(`the results page does not carry election ${ballot._meta.electionId}, the one the ballot file was built from`);
const updated = /\(Updated ([^)]+)\)/.exec(html)?.[1] ?? null;

const PARTY = { REPUBLICAN: 'R', DEMOCRATIC: 'D', LIBERTARIAN: 'L', GREEN: 'G', INDEPENDENT: 'I', 'WRITE-IN': 'W' };
const seats = {};
for (const block of html.split('<div class="election">').slice(1)) {
  const m = /^STATE REPRESENTATIVE DISTRICT (\d+)\s*<\/div>/.exec(block);
  if (!m) continue;
  const d = Number(m[1]);
  if (seats[d]) throw new Error(`HD-${d} appears twice on the results page`);
  const reporting = /Polling Locations Reporting: ([\d.]+)%/.exec(block)?.[1];
  if (reporting !== '100') throw new Error(`HD-${d}: ${reporting ?? '?'}% of polling locations reporting, not 100`);
  const rows = [...block.matchAll(/<td class="party">([^<]*)<\/td><td class="candidate">([^<]*)<\/td><td class="ballot">([\d,]+)<\/td>/g)];
  if (!rows.length) throw new Error(`HD-${d}: no candidates parsed`);
  seats[d] = rows.map(([, party, cand, votes]) => {
    const p = PARTY[party.trim()];
    if (!p) throw new Error(`HD-${d}: unknown party "${party}"`);
    const raw = cand.replace(/\s+/g, ' ').trim();
    return { name: raw.replace(/\s*\(I\)$/, ''), party: p, incumbent: /\(I\)$/.test(raw), votes: Number(votes.replace(/,/g, '')) };
  }).sort((a, b) => b.votes - a.votes);
}
for (let d = 1; d <= 150; d++) {
  const s = seats[d];
  if (!s) throw new Error(`HD-${d} is missing from the results page; refusing to write`);
  if (s.length > 1 && s[0].votes === s[1].votes) throw new Error(`HD-${d} is tied at ${s[0].votes}; check by hand`);
}
if (Object.keys(seats).length !== 150) throw new Error(`expected 150 seats, got ${Object.keys(seats).length}`);

const out = {
  _meta: {
    what: 'Votes for each candidate in each Texas House race, 3 November 2026 general election. Candidates in order of votes; the first won.',
    source: URL_,
    electionId: ballot._meta.electionId,
    pageUpdated: updated,
    // Texas time, as in fetch_ballot.mjs.
    fetched: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }),
    canvassed,
    note: canvassed
      ? `Official: fetched after the state canvass of ${canvassed}.`
      : 'NOT OFFICIAL: the count as published before the state canvass. build_district_pages.mjs refuses to print it.',
  },
  seats,
};
writeFileSync(resolve(ROOT, 'data/results_2026_house.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8');

const close = Object.entries(seats).filter(([, s]) => s.length > 1)
  .map(([d, s]) => ({ d, share: s[0].votes / s.reduce((t, c) => t + c.votes, 0) }))
  .filter((x) => x.share < 0.51).sort((a, b) => a.share - b.share);
console.log(`  150 seats, page updated ${updated}, ${canvassed ? `canvassed ${canvassed}` : 'NOT canvassed'}`);
console.log(`  won with under 51%: ${close.map((x) => `HD-${x.d} ${(100 * x.share).toFixed(1)}%`).join(', ') || 'none'}`);
