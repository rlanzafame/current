// USGS check: measured current at a USGS velocity gauge against NOAA predictions at a nearby NOAA station.
// Used for the stretch with no NOAA station (Jersey Point, where the planner interpolates between Antioch Route 160
// SFB1329 and Vulcan Island PCT0936). USGS 72255 is the cross-section mean velocity (ft/s, 15 min), positive
// downstream; it is turned to kt and signed so flood is positive by matching it with the NOAA curve.
//   node scripts/usgs-check.mjs [days=28] [usgsId=11337190] [noaa=SFB1329] [bin=8]
import {mkdirSync, readFileSync, writeFileSync, existsSync} from 'node:fs';
const [DAYS = 28, USGS = '11337190', NOAA = 'SFB1329', BIN = '8'] = process.argv.slice(2);
const CACHE = '.cache/usgs', APP = 'bay_delta_trip_planner', FTS_KT = 0.592484;
mkdirSync(CACHE, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, file) {
  if (existsSync(file)) return readFileSync(file, 'utf8');
  for (let n = 0; n < 4; n++) {
    try { const r = await fetch(url, {signal: AbortSignal.timeout(90000)}); if (!r.ok) throw new Error('HTTP ' + r.status); const t = await r.text(); writeFileSync(file, t); return t; }
    catch (e) { if (n === 3) throw e; await sleep(3000 * (n + 1)); }
  }
}
const end = new Date(Date.now() - 864e5), start = new Date(end - (DAYS - 1) * 864e5);
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, ''), iso = d => d.toISOString().slice(0, 10);
const tag = `${ymd(start)}_${ymd(end)}`;
// USGS measured, paged with the cursor links
const obs = new Map(); let url = `https://api.waterdata.usgs.gov/ogcapi/v0/collections/continuous/items?f=json&monitoring_location_id=USGS-${USGS}&parameter_code=72255&time=${iso(start)}T00:00:00Z/${iso(end)}T23:59:59Z&limit=10000&properties=time,value`, page = 0;
while (url) {
  const j = JSON.parse(await get(url, `${CACHE}/${USGS}_${tag}_${page++}.json`));
  for (const f of j.features) { const v = +f.properties.value; if (isFinite(v)) obs.set(Date.parse(f.properties.time) / 6e4, v * FTS_KT); }
  url = (j.links || []).find(l => l.rel === 'next')?.href || null;
}
const pj = JSON.parse(await get(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=currents_predictions&station=${NOAA}&bin=${BIN}&interval=6&begin_date=${ymd(start)}&end_date=${ymd(end)}&time_zone=gmt&units=english&format=json&application=${APP}`, `${CACHE}/pred_${NOAA}_${BIN}_${tag}.json`));
const pred = new Map(pj.current_predictions.cp.map(p => [Date.parse(p.Time.replace(' ', 'T') + 'Z') / 6e4, p.Velocity_Major]));
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
// best lag (min) and sign: measured(t + L) against predicted(t), on the 15-min measured times
let best = {r: 0};
for (let L = -180; L <= 180; L += 6) {
  const pr = [...obs.keys()].filter(t => pred.has(t - L)).map(t => [pred.get(t - L), obs.get(t)]); if (pr.length < 200) continue;
  const mx = mean(pr.map(p => p[0])), my = mean(pr.map(p => p[1])); let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pr) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  const r = sxy / Math.sqrt(sxx * syy); if (Math.abs(r) > Math.abs(best.r)) best = {L, r, n: pr.length};
}
const sign = Math.sign(best.r);
const pr = [...obs.keys()].filter(t => pred.has(t - best.L)).map(t => [pred.get(t - best.L), sign * obs.get(t)]);
const mx = mean(pr.map(p => p[0])), my = mean(pr.map(p => p[1])); let sxy = 0, sxx = 0;
for (const [x, y] of pr) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(q * (s.length - 1))]; };
const P = pr.map(p => p[0]), M = pr.map(p => p[1]);
const res = {made: new Date().toISOString(), usgs: USGS, noaa: NOAA + '/' + BIN, period: [iso(start), iso(end)], measuredPoints: obs.size,
  lag_min: best.L, r: +Math.abs(best.r).toFixed(3), usgsSign: sign, gain: +(sxy / sxx).toFixed(3), bias_kt: +(my - mx).toFixed(3),
  floodPeak: {pred: +pct(P, 0.98).toFixed(2), measured: +pct(M, 0.98).toFixed(2)}, ebbPeak: {pred: +pct(P, 0.02).toFixed(2), measured: +pct(M, 0.02).toFixed(2)},
  note: 'measured is the cross-section mean (lower than mid-channel surface current); + lag = measured tide later than the NOAA station'};
console.log(JSON.stringify(res, null, 1));
writeFileSync(`data/usgs-check-${USGS}.json`, JSON.stringify(res, null, 1) + '\n');
