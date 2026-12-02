/**
 * PlainRecord — who won each Texas House seat in 2022 and 2024
 *
 *   node scripts/fetch_house_history.mjs
 *
 * Writes data/house_seats_history.json, which build_seats_page.mjs reads with
 * data/results_2026_house.json to draw the seat maps. All three elections were
 * held on the same district lines (PLANH2316, first used in 2022), so a seat
 * that changes colour changed party, not boundaries.
 *
 * SOURCES, both official:
 *  - The Secretary of State's results archive for 2019 to 2024,
 *    results.texas-election.com, the JSON its own pages load. For 2024 it lists
 *    all 150 House races, uncontested ones included.
 *  - For 2022 that archive lists only the 92 contested races. The other 58 come
 *    from the Legislative Reference Library's list of the 88th Legislature (the
 *    House elected in 2022), lrl.texas.gov, read as the member who held each
 *    seat when the session opened. The file marks which source each seat came
 *    from.
 *
 * Checks before writing: 150 seats a year, a D or R winner in each, and each
 * year's party totals equal to the LRL's own count of the House on the first
 * day of the session that election produced (88th: 64 D, 86 R; 89th: 62 D,
 * 88 R). A mismatch means a seat was misread, so it stops.
 */

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36';
const ARCHIVE = 'https://results.texas-election.com/static/data/election';
const LRL = 'https://lrl.texas.gov/legeLeaders/members';

const get = async (url, as = 'json') => {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return as === 'json' ? r.json() : r.text();
};

const ELECTIONS = {
  2022: { id: 47009, name: '2022 NOVEMBER 8TH GENERAL ELECTION', leg: 88, firstDay: { D: 64, R: 86 } },
  2024: { id: 49664, name: '2024 NOVEMBER 5TH GENERAL ELECTION', leg: 89, firstDay: { D: 62, R: 88 } },
};
const PARTY = { REP: 'R', DEM: 'D', LIB: 'L', GRN: 'G', IND: 'I', 'W-I': 'W' };

/** The archive's House races for one election: { d: { name, party, share, votes, total } }. */
async function archive(year) {
  const e = ELECTIONS[year];
  const v = await get(`${ARCHIVE}/${e.id}/Version.json`);
  const data = await get(`${ARCHIVE}/${e.id}/${v.___versionNo}/Districted.json`);
  const seats = {};
  for (const r of data.Races) {
    const m = /^STATE REPRESENTATIVE DISTRICT (\d+)$/.exec(r.N.trim());
    if (!m) continue;
    const c = [...r.Candidates].sort((a, b) => b.V - a.V);
    if (c.length > 1 && c[0].V === c[1].V) throw new Error(`${year} HD-${m[1]} is tied`);
    const party = PARTY[c[0].P];
    if (!party) throw new Error(`${year} HD-${m[1]}: unknown party ${c[0].P}`);
    seats[Number(m[1])] = {
      name: c[0].N.replace(/\s*\(I\)$/, '').trim(), party,
      share: c.length > 1 ? Math.round((1000 * c[0].V) / r.T) / 10 : null,
      contested: c.length > 1, source: 'sos',
    };
  }
  return { seats, version: v.___versionNo };
}

/**
 * The LRL's members of one Legislature who sat in the HOUSE in it, by district.
 * Its table lists a member's whole career: when someone served in both chambers,
 * the chamber, sessions and party cells hold one line per stint, so the House
 * stint is found by pairing those lines. The district cell holds the latest
 * district only, which is why a former House member now in the Senate is
 * dropped unless the House stint covers this Legislature.
 */
async function lrlHouse(leg) {
  const html = await get(`${LRL}/membersearch.cfm?leg=${leg}`, 'text');
  const ord = (s) => Number(/(\d+)/.exec(s)?.[1]);
  const out = [];
  for (const tr of html.split('<tr>').slice(2)) {
    const name = /alt="Headshot of ([^"]+)"/.exec(tr)?.[1];
    if (!name) continue;
    const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<br\s*\/?>/g, '|').replace(/<[^>]+>/g, '').replace(/\s+/g, ' '));
    const split = (s) => s.split('|').map((x) => x.trim()).filter(Boolean);
    const [notes, district, chamber, , sessions, party] = cells;
    const ch = split(chamber), se = split(sessions), pa = split(party);
    const i = ch.findIndex((c, k) => c === 'H' && (() => {
      const [a, b] = (se[k] ?? '').split('-').map(ord);
      return a <= leg && leg <= (b || a);
    })());
    if (i < 0) continue;
    out.push({ name: name.trim(), d: Number(district.trim()), party: pa[i], notes: notes.trim() });
  }
  return out;
}

const result = {};
for (const year of Object.keys(ELECTIONS)) {
  const e = ELECTIONS[year];
  const { seats, version } = await archive(year);
  const house = await lrlHouse(e.leg);
  const filled = [];
  for (let d = 1; d <= 150; d++) {
    if (seats[d]) continue;
    // A seat that changed hands during the session (a resignation, a special
    // election) lists two members. Only the party is used, so two members of
    // one party are fine; two parties stop the script for a hand check.
    const hits = house.filter((h) => h.d === d);
    if (hits.length > 1) {
      const parties = new Set(hits.map((h) => h.party));
      if (parties.size > 1) throw new Error(`${year} HD-${d}: LRL lists ${hits.map((h) => `${h.name} (${h.party})`).join(', ')}; check by hand`);
    }
    if (!hits.length) throw new Error(`${year} HD-${d}: not in the archive and not in the LRL list`);
    seats[d] = { name: hits.map((h) => h.name).join(' / '), party: hits[0].party, share: null, contested: false, source: 'lrl' };
    filled.push(d);
  }
  const totals = { D: 0, R: 0 };
  for (let d = 1; d <= 150; d++) {
    const p = seats[d]?.party;
    if (p !== 'D' && p !== 'R') throw new Error(`${year} HD-${d}: winner party ${p}, the map has only D and R`);
    totals[p]++;
  }
  if (totals.D !== e.firstDay.D || totals.R !== e.firstDay.R) {
    throw new Error(`${year}: ${totals.D} D / ${totals.R} R, but the LRL counts ${e.firstDay.D} D / ${e.firstDay.R} R on the first day of the ${e.leg}th; a seat is misread`);
  }
  result[year] = { election: e.name, archiveVersion: version, legislature: e.leg, totals, filledFromLrl: filled, seats };
  console.log(`  ${year}: ${totals.D} D / ${totals.R} R; ${150 - filled.length} from the SOS archive, ${filled.length} uncontested from the LRL`);
}

writeFileSync(resolve(ROOT, 'data/house_seats_history.json'), `${JSON.stringify({
  _meta: {
    what: 'The winner of each Texas House seat in the 2022 and 2024 general elections, on the district lines still in use in 2026.',
    sources: {
      sos: 'Texas Secretary of State results archive, https://results.texas-election.com/races',
      lrl: `Legislative Reference Library of Texas, members by Legislature, ${LRL}/membersearch.cfm?leg=88 (2022 uncontested seats only)`,
    },
    share: 'Winner share of the vote in percent; null where the race was uncontested.',
    fetched: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }),
  },
  years: result,
}, null, 2)}\n`, 'utf8');
