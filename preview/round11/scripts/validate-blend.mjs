// Hold-out check of the along-route current blend.
// For each NOAA station inside a route, leave it out, predict its current from the neighbours with the
// planner's blend (distance weights, time shift, projection on the route), and compare with that station's
// own NOAA prediction, projected the same way. Baselines: the same blend with no time shift, and the
// nearest remaining station alone.
//   node scripts/validate-blend.mjs [YYYYMM] [from] [to]     e.g. 202701 alameda stockton
// Prints a markdown table. Needs network access to api.tidesandcurrents.noaa.gov (one request per station).
import * as m from '../src/model.js';

const [ym = '202701', A = 'alameda', B = 'stockton'] = process.argv.slice(2);
const API = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=currents_predictions&units=english&time_zone=gmt&format=json&interval=MAX_SLACK&application=bay_delta_trip_planner';
const y = +ym.slice(0, 4), mo = +ym.slice(4), last = new Date(Date.UTC(y, mo, 0)).getUTCDate();

async function load(key) {
  const [id, bin] = key.split('/'), url = API + '&station=' + id + '&bin=' + bin + '&begin_date=' + ym + '01&end_date=' + ym + String(last).padStart(2, '0');
  // NOAA sometimes answers "no predictions" for data it has: retry with a growing pause
  for (let i = 0; i < 6; i++) {
    try { const p = m.parseNoaa(await (await fetch(url)).json()); const ev = p.ev, a = Math.floor(ev[0][0]), step = 1 / 60, n = Math.ceil((ev[ev.length - 1][0] - a) / step) + 1; return {a, step, n, g: m.eventsToGrid(ev, a, n, step), flood: p.flood, ebb: p.ebb}; }
    catch (e) { if (i === 5) throw new Error(key + ': ' + e.message); console.error('  retry ' + key + ' (' + e.message + ')'); await new Promise(r => setTimeout(r, 2000 * 2 ** i)); }
  }
}
function storeOf(st, noLag) {
  const lagC = {};
  return {st, lag(a, b, sgn) { if (noLag) return 0; const k = a + '>' + b + sgn; return k in lagC ? lagC[k] : (lagC[k] = m.stationLag(st[a], st[b], sgn)); }};
}
const stats = (pred, truth) => {
  let se = 0, ss = 0, sp = 0, spp = 0, stt = 0, spt = 0, n = 0;
  for (let i = 0; i < pred.length; i++) { const p = pred[i], t = truth[i]; if (!isFinite(p) || !isFinite(t)) continue; se += (p - t) ** 2; ss += t * t; sp += p; spp += p * p; stt += t * t; spt += p * t; n++; }
  return {rms: Math.sqrt(se / n), sig: Math.sqrt(ss / n), r: spt / Math.sqrt(spp * stt), n};
};
const peaks = s => { const v = s.filter(isFinite); return [Math.max(...v), Math.min(...v)]; };
// timing: shift of pred that best matches truth (±2 h, 5-min steps)
function bestShift(pred, truth, dt) {
  let best = 0, bc = -2;
  for (let k = -24; k <= 24; k++) { let s = 0, a = 0, b = 0; for (let i = 30; i < pred.length - 30; i++) { const p = pred[i + k], t = truth[i]; if (!isFinite(p) || !isFinite(t)) continue; s += p * t; a += p * p; b += t * t; } const c = s / Math.sqrt(a * b); if (c > bc) { bc = c; best = k; } }
  return best * dt * 60;
}

const pts = m.routePath(A, B), keys = [...new Set(pts.map(p => p.sta).filter(Boolean))];
console.error('loading ' + keys.length + ' stations for ' + ym + '…');
const all = {}; for (const k of keys) all[k] = await load(k);
const t0 = Math.max(...keys.map(k => all[k].a)) + 24, t1 = Math.min(...keys.map(k => all[k].a + all[k].n / 60)) - 24, dt = 5 / 60;
const times = []; for (let t = t0; t < t1; t += dt) times.push(t);

const rows = [];
for (const key of keys) {
  const idx = pts.map((p, i) => p.sta === key ? i : -1).filter(i => i >= 0);
  const others = pts.filter(p => p.sta && p.sta !== key);
  if (!others.some(p => p.d < pts[idx[0]].d) || !others.some(p => p.d > pts[idx[idx.length - 1]].d)) continue; // end stations: nothing on one side
  const i = idx[0], p = pts[i], st = Object.fromEntries(keys.filter(k => k !== key).map(k => [k, all[k]]));
  const cfg = {pts, quick: true, avg: 5};
  const full = m.buildModel(Object.assign({}, cfg, {noaa: storeOf(all)}));
  const k = Math.round(p.d / full.ds), cTrue = full.ca[k], G = all[key];
  const truth = times.map(t => cTrue * m.gridV(G, t));
  const Mb = m.buildModel(Object.assign({}, cfg, {noaa: storeOf(st)})), M0 = m.buildModel(Object.assign({}, cfg, {noaa: storeOf(st, true)}));
  const pred = times.map(t => m.uAt(Mb, k, t, 0)), pred0 = times.map(t => m.uAt(M0, k, t, 0));
  // nearest remaining station alone, projected with its own direction
  const nearest = others.reduce((a, b) => Math.abs(b.d - p.d) < Math.abs(a.d - p.d) ? b : a), an = Mb.anchors.find(x => x.key === nearest.sta);
  const predN = times.map(t => an.c * m.gridV(all[nearest.sta], t));
  const sB = stats(pred, truth), s0 = stats(pred0, truth), sN = stats(predN, truth), [tf, te] = peaks(truth), [pf, pe] = peaks(pred);
  rows.push({name: p.name, key, d: p.d, f: Mb.f[k], sig: sB.sig, rms: sB.rms, r: sB.r, rms0: s0.rms, rmsN: sN.rms, near: nearest.name, ampF: pf / tf, ampE: pe / te, shift: bestShift(pred, truth, dt), lag: Mb.lg[k]});
}
const f2 = x => x.toFixed(2), pct = x => Math.round(x * 100) + '%';
console.log(`Route ${A} → ${B}, NOAA predictions for ${y}-${String(mo).padStart(2, '0')} (${((t1 - t0) / 24).toFixed(0)} days, every 5 min). Current is the along-route component (kt, + toward ${B}).\n`);
console.log('| Station left out | nm | RMS of true current | Blend RMS error | r | No-lag RMS error | Nearest-only RMS error (station) | Peak ratio flood / ebb | Timing offset (min) |');
console.log('|---|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.name} (${r.key}) | ${r.d.toFixed(1)} | ${f2(r.sig)} | **${f2(r.rms)}** | ${f2(r.r)} | ${f2(r.rms0)} | ${f2(r.rmsN)} (${r.near}) | ${pct(r.ampF)} / ${pct(r.ampE)} | ${Math.round(r.shift)} |`);
const mean = f => rows.reduce((a, r) => a + f(r), 0) / rows.length;
console.log(`\nMean over ${rows.length} stations: blend RMS error ${f2(mean(r => r.rms))} kt (true RMS ${f2(mean(r => r.sig))} kt), no-lag ${f2(mean(r => r.rms0))}, nearest-only ${f2(mean(r => r.rmsN))}.`);
