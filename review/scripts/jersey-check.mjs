// The planner's blended current at a waypoint with no NOAA station, against a USGS velocity gauge there.
// Default: Jersey Point (interpolated between Antioch Route 160 and Vulcan Island) against USGS 11337190.
// Uses the same model code as the app (src/model.js) and the USGS download cached by scripts/usgs-check.mjs.
//   node scripts/jersey-check.mjs [YYYYMM=202612] [waypoint name=Jersey Point] [usgsId=11337190]
import * as m from '../src/model.js';
import {readdirSync, readFileSync} from 'node:fs';
const [ym = '202612', NAME = 'Jersey Point', USGS = '11337190'] = process.argv.slice(2);
const API = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=currents_predictions&units=english&time_zone=gmt&format=json&interval=MAX_SLACK&application=bay_delta_trip_planner';
const y = +ym.slice(0, 4), mo = +ym.slice(4), last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
async function load(key) {
  const [id, bin] = key.split('/'), url = API + '&station=' + id + '&bin=' + bin + '&begin_date=' + ym + '01&end_date=' + ym + String(last).padStart(2, '0');
  for (let i = 0; i < 6; i++) {
    try { const p = m.parseNoaa(await (await fetch(url)).json()); const ev = p.ev, a = Math.floor(ev[0][0]), step = 1 / 60, n = Math.ceil((ev[ev.length - 1][0] - a) / step) + 1; return {a, step, n, g: m.eventsToGrid(ev, a, n, step), flood: p.flood, ebb: p.ebb}; }
    catch (e) { if (i === 5) throw new Error(key + ': ' + e.message); await new Promise(r => setTimeout(r, 2000 * 2 ** i)); }
  }
}
const pts = m.routePath('alameda', 'stockton'), keys = [...new Set(pts.map(p => p.sta).filter(Boolean))];
const all = {}; for (const k of keys) all[k] = await load(k);
const lagC = {}, noaa = {st: all, lag(a, b, s) { const k = a + '>' + b + s; return k in lagC ? lagC[k] : (lagC[k] = m.stationLag(all[a], all[b], s)); }};
const M = m.buildModel({pts, quick: true, avg: 5, noaa});
const p = pts.find(q => q.name === NAME); if (!p) throw new Error('no waypoint ' + NAME);
const k = Math.round(p.d / M.ds);
// USGS measured (kt, + downstream) from the usgs-check cache
const obs = new Map();
for (const f of readdirSync('.cache/usgs').filter(f => f.startsWith(USGS + '_'))) for (const x of JSON.parse(readFileSync('.cache/usgs/' + f, 'utf8')).features) obs.set(Date.parse(x.properties.time), +x.properties.value * 0.592484);
const pairs = [];
for (const [ms, v] of obs) { const t = (ms - m.EPOCH) / 3.6e6, u = m.uAt(M, k, t, 0); if (isFinite(u) && isFinite(v)) pairs.push([t, u, v]); }
if (pairs.length < 200) throw new Error('too little overlap: ' + pairs.length + ' (run scripts/usgs-check.mjs for this period first)');
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
// sign and lag: measured(t) against blend(t - L)
let best = {r: 0};
for (let L = -120; L <= 120; L += 5) {
  const pr = pairs.map(([t, , v]) => [m.uAt(M, k, t - L / 60, 0), v]).filter(([u]) => isFinite(u));
  const mx = mean(pr.map(q => q[0])), my = mean(pr.map(q => q[1])); let a = 0, b = 0, c = 0;
  for (const [x, yv] of pr) { a += (x - mx) * (yv - my); b += (x - mx) ** 2; c += (yv - my) ** 2; }
  const r = a / Math.sqrt(b * c); if (Math.abs(r) > Math.abs(best.r)) best = {L, r};
}
const s = Math.sign(best.r), P = pairs.map(q => q[1]), O = pairs.map(q => s * q[2]);
const rms = Math.sqrt(mean(P.map((x, i) => (x - O[i]) ** 2)));
const pct = (a, q) => { const z = a.slice().sort((x, y) => x - y); return z[Math.floor(q * (z.length - 1))]; };
console.log(JSON.stringify({waypoint: NAME, usgs: USGS, month: ym, points: pairs.length,
  bestLag_min: best.L, r: +Math.abs(best.r).toFixed(3), rms_kt: +rms.toFixed(2),
  peaks: {blend: [+pct(P, 0.98).toFixed(2), +pct(P, 0.02).toFixed(2)], measured: [+pct(O, 0.98).toFixed(2), +pct(O, 0.02).toFixed(2)]},
  note: '+ = toward Stockton; best lag + means the measured tide is later than the blend; measured is a cross-section mean'}, null, 1));
