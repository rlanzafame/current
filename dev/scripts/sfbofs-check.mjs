// SFBOFS check: how far do NOAA's tidal current predictions drift from the SFBOFS model nowcast?
// For each NOAA current station the planner uses that is also an SFBOFS model station, this compares the model's
// current (the sigma layer nearest the NOAA bin depth, projected on the station's flood direction) with NOAA's
// 6-minute predictions over a period. Model data come from NOAA CO-OPS OPeNDAP (a rolling ~month is kept online).
// Raw responses are cached in .cache/sfbofs (git-ignored). Writes data/sfbofs-check.json and prints a summary table.
//   node scripts/sfbofs-check.mjs [days=28] [endYYYYMMDD=yesterday UTC]
import {mkdirSync, readFileSync, writeFileSync, existsSync} from 'node:fs';

const DAYS = +(process.argv[2] || 28);
const END = process.argv[3] || new Date(Date.now() - 864e5).toISOString().slice(0, 10).replace(/-/g, '');
const CACHE = '.cache/sfbofs', APP = 'bay_delta_trip_planner', KT = 1.943844;
const DAP = 'https://opendap.co-ops.nos.noaa.gov/thredds/dodsC/NOAA/SFBOFS/MODELS/';
const T0 = Date.UTC(2013, 0, 1); // model time: seconds since 2013-01-01 UTC
// planner stations (NOAA id, bin): see STATIONS in mockups/planner-v2.html
const STATIONS = [['SFB1215', 8], ['SFB1213', 12], ['SFB1218', 1], ['SFB1309', 11], ['SFB1312', 16], ['SFB1315', 6],
  ['SFB1316', 9], ['SFB1318', 9], ['s06010', 16], ['SFB1323', 8], ['SFB1324', 8], ['SFB1325', 9], ['SFB1326', 9],
  ['SFB1327', 13], ['SFB1329', 8], ['s08010', 2], ['s09010', 2]];
// current meters (NOAA PORTS) with measured currents: prediction and model are both scored against them
const OBS = new Set(['s06010', 's08010', 's09010']);
mkdirSync(CACHE, {recursive: true});

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, file) {
  if (file && existsSync(file)) return readFileSync(file, 'utf8');
  for (let n = 0; n < 4; n++) {
    try {
      const r = await fetch(url, {signal: AbortSignal.timeout(60000)});
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const t = await r.text(); if (file) writeFileSync(file, t); return t;
    } catch (e) { if (n === 3) { console.error('failed', url, e.message); return null; } await sleep(2000 * (n + 1)); }
  }
}
const enc = s => s.replace(/\[/g, '%5B').replace(/\]/g, '%5D');
// values of one variable in an OPeNDAP .ascii response, in order
function values(txt, name) {
  const i = txt.indexOf('\n' + name + '['); if (i < 0) return [];
  const body = txt.slice(txt.indexOf('\n', i + 1) + 1).split(/\n\s*\n/)[0];
  return body.split(/[\n,]/).map(s => s.trim()).filter(s => s && !s.startsWith('[')).map(Number);
}
function ymdList(end, n) {
  const e = Date.UTC(+end.slice(0, 4), +end.slice(4, 6) - 1, +end.slice(6, 8)), out = [];
  for (let k = n - 1; k >= 0; k--) out.push(new Date(e - k * 864e5).toISOString().slice(0, 10).replace(/-/g, ''));
  return out;
}
async function pool(items, n, fn) { const q = items.slice(); await Promise.all(Array.from({length: n}, async () => { while (q.length) await fn(q.shift()); })); }

const days = ymdList(END, DAYS);
const file = (d, c) => `${d.slice(0, 4)}/${d.slice(4, 6)}/${d.slice(6, 8)}/sfbofs.t${c}z.${d}.stations.nowcast.nc`;

// 1. model station list (names, positions, depths) from the last day
const meta = await get(DAP + file(days[days.length - 1], '03') + '.ascii?name_station,lon,lat,h', `${CACHE}/meta.txt`);
if (!meta) throw new Error('no SFBOFS station list');
const names = [...meta.matchAll(/"x?([^"]*?)\s*"/g)].map(m => m[1]);
const lon = values(meta, 'lon').map(x => x - 360), lat = values(meta, 'lat'), h = values(meta, 'h');

// 2. NOAA predictions (6-min, one request per station for the period, ≤ 31 days)
const results = [];
for (const [id, bin] of STATIONS) {
  const i = names.indexOf(id); if (i < 0) { console.error('not an SFBOFS station:', id); continue; }
  const pj = await get(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=currents_predictions&station=${id}&bin=${bin}&interval=6&begin_date=${days[0]}&end_date=${days[days.length - 1]}&time_zone=gmt&units=english&format=json&application=${APP}`, `${CACHE}/pred_${id}_${bin}_${days[0]}_${END}.json`);
  const cp = pj && JSON.parse(pj).current_predictions?.cp; if (!cp) { console.error('no predictions', id); continue; }
  const fd = cp[0].meanFloodDir * Math.PI / 180, depthM = +cp[0].Depth * 0.3048;
  const k = Math.max(0, Math.min(19, Math.round(depthM / h[i] * 20 - 0.5)));
  const pred = new Map(cp.map(p => [Date.parse(p.Time.replace(' ', 'T') + 'Z') / 6e4, p.Velocity_Major]));

  // 3. model nowcast: layer k at station i, 4 cycles a day (each covers the 6 h before its cycle time)
  const model = new Map(), surf = new Map();
  const jobs = days.flatMap(d => ['03', '09', '15', '21'].map(c => [d, c]));
  await pool(jobs, 6, async ([d, c]) => {
    const sl = k > 0 ? `0:${k}:${k}` : '0:1:0';
    const t = await get(DAP + enc(file(d, c) + `.ascii?time,u[0:1:60][${sl}][${i}],v[0:1:60][${sl}][${i}]`), `${CACHE}/${d}_${c}_${i}_${k}.txt`);
    if (!t) return;
    const tm = values(t, 'time'), u = values(t, 'u'), v = values(t, 'v'), L = k > 0 ? 2 : 1;
    tm.forEach((s, j) => {
      const m = Math.round((T0 + s * 1000) / 6e4), at = (a, l) => a[j * L + l];
      model.set(m, [at(u, L - 1) * KT, at(v, L - 1) * KT]);
      surf.set(m, [at(u, 0) * KT, at(v, 0) * KT]);
    });
  });
  // project on the model's own main flow axis (principal axis), pointed toward NOAA's flood direction; NOAA's
  // Velocity_Major is along its own axis too, so this compares speed along the channel, not a fixed compass line
  const axis = mp => {
    const a = [...mp.values()].filter(([x, y]) => isFinite(x) && isFinite(y)); if (a.length < 50) return null;
    const mx = a.reduce((s, p) => s + p[0], 0) / a.length, my = a.reduce((s, p) => s + p[1], 0) / a.length;
    let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of a) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
    if (sxx + syy < 1e-6) return null; // a station with no flow (dry or switched off in the model)
    let th = 0.5 * Math.atan2(2 * sxy, sxx - syy); // math angle of the axis, from east
    let dir = (90 - th * 180 / Math.PI + 360) % 360; // as a compass bearing
    const diff = d => Math.abs(((d - cp[0].meanFloodDir + 540) % 360) - 180);
    if (diff(dir) > 90) dir = (dir + 180) % 360;
    return {dir, off: diff(dir)};
  };
  const project = (mp, ax) => new Map([...mp].map(([t, [x, y]]) => [t, x * Math.sin(ax.dir * Math.PI / 180) + y * Math.cos(ax.dir * Math.PI / 180)]));
  const axM = axis(model), axS = axis(surf);
  // measured current (6-min, at :03, :09, ...), along NOAA's flood direction, put on the prediction's 6-min times
  let obs = null;
  if (OBS.has(id)) {
    const oj = await get(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=currents&station=${id}&bin=${bin}&begin_date=${days[0]}&end_date=${days[days.length - 1]}&time_zone=gmt&units=english&format=json&application=${APP}`, `${CACHE}/obs_${id}_${bin}_${days[0]}_${END}.json`);
    const raw = new Map(((oj && JSON.parse(oj).data) || []).filter(o => o.s !== '' && o.d !== '').map(o => [Date.parse(o.t.replace(' ', 'T') + 'Z') / 6e4, +o.s * Math.cos((+o.d - cp[0].meanFloodDir) * Math.PI / 180)]));
    obs = new Map(); for (const t of pred.keys()) { const a = raw.get(t - 3), b = raw.get(t + 3); if (a != null && b != null) obs.set(t, (a + b) / 2); }
  }
  if (!axM) { console.error('\nno flow at model station', id, '(dry or switched off)'); results.push({id, dead: true}); continue; }
  const sm = (await get(`https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/${id}.json`, `${CACHE}/meta_${id}.json`)) || '{}';
  const ns = (JSON.parse(sm).stations || [])[0];
  results.push({id, bin, i, k, depthM, h: h[i], fd: cp[0].meanFloodDir, ebbDir: cp[0].meanEbbDir, axis: axM, pred,
    model: project(model, axM), surf: axS ? project(surf, axS) : new Map(), obs, mlat: lat[i], mlon: lon[i],
    noaa: ns ? [ns.lat, ns.lng] : null, name: ns ? ns.name : id});
  process.stdout.write('.');
}
console.log();

// 4. statistics
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
function stats(pred, model) {
  const ts = [...pred.keys()].filter(t => model.has(t)).sort((a, b) => a - b);
  const P = ts.map(t => pred.get(t)), M = ts.map(t => model.get(t));
  if (ts.length < 240) return null;
  const d = M.map((m, j) => m - P[j]);
  const rms = Math.sqrt(mean(d.map(x => x * x))), bias = mean(d);
  // lag (min): model shifted by L best matches the prediction; + means the model's tide comes later
  let best = {L: 0, r: -2};
  for (let L = -120; L <= 120; L += 6) {
    const pairs = ts.filter(t => model.has(t + L)).map(t => [pred.get(t), model.get(t + L)]);
    const mp = mean(pairs.map(p => p[0])), mm = mean(pairs.map(p => p[1]));
    let sxy = 0, sxx = 0, syy = 0; for (const [x, y] of pairs) { sxy += (x - mp) * (y - mm); sxx += (x - mp) ** 2; syy += (y - mm) ** 2; }
    const r = sxy / Math.sqrt(sxx * syy); if (r > best.r) best = {L, r, gain: sxy / sxx};
  }
  if (best.gain == null) return null;
  // peaks: flood and ebb strength, 95th percentile of each sign
  const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(q * (s.length - 1))]; };
  const flood = pct(M, 0.98) / pct(P, 0.98), ebb = pct(M, 0.02) / pct(P, 0.02);
  // slack times: zero crossings of each, matched within 3 h
  const zc = (S) => { const z = []; for (let j = 1; j < ts.length; j++) if (ts[j] - ts[j - 1] === 6 && Math.sign(S[j]) !== Math.sign(S[j - 1]) && S[j] !== 0) z.push({t: ts[j - 1] + 6 * S[j - 1] / (S[j - 1] - S[j]), up: S[j] > 0}); return z; };
  const zp = zc(P), zm = zc(M), off = [];
  for (const a of zp) { const b = zm.filter(x => x.up === a.up).reduce((m, x) => Math.abs(x.t - a.t) < Math.abs(m.t - a.t) ? x : m, {t: Infinity}); if (Math.abs(b.t - a.t) <= 180) off.push({dt: b.t - a.t, up: a.up}); }
  const med = a => a.length ? pct(a, 0.5) : null;
  const toFlood = off.filter(o => o.up).map(o => o.dt), toEbb = off.filter(o => !o.up).map(o => o.dt);
  // daily bias (residual), to see how it varies
  const daily = {}; ts.forEach((t, j) => { const k = new Date(t * 6e4).toISOString().slice(0, 10); (daily[k] = daily[k] || []).push(d[j]); });
  return {n: ts.length, hours: ts.length / 10, rms, bias, lag: best.L, r: best.r, gain: best.gain, flood, ebb,
    slackToFlood: med(toFlood), slackToEbb: med(toEbb), slackN: off.length, unmatchedSlacks: zp.length - off.length,
    dailyBias: Object.fromEntries(Object.entries(daily).filter(([, a]) => a.length >= 120).map(([k, a]) => [k, +mean(a).toFixed(3)]))};
}
const hav = (a, b, c, d) => { const R = 3440.065, r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const out = {made: new Date().toISOString(), period: [days[0], END], source: DAP, note: 'model minus NOAA prediction; + = toward flood; kt and minutes', stations: []};
const f = (x, n = 2) => x == null ? '—' : x.toFixed(n);
console.log('station   bin layer apart_nm axis° hours   RMS  bias   lag    r  gain flood   ebb  slack→fl slack→eb');
for (const R of results) {
  if (R.dead) { out.stations.push({id: R.id, dead: true, note: 'model station has no flow (dry or switched off)'}); console.log(R.id.padEnd(9), 'no flow in the model'); continue; }
  const s = stats(R.pred, R.model), ss = stats(R.pred, R.surf); if (!s) { console.log(R.id, 'too little overlap'); continue; }
  const apart = R.noaa ? hav(R.noaa[0], R.noaa[1], R.mlat, R.mlon) : null;
  out.stations.push({id: R.id, name: R.name, bin: R.bin, binDepth_m: +R.depthM.toFixed(1), modelDepth_m: +R.h.toFixed(1), layer: R.k, floodDir: R.fd, ebbDir: R.ebbDir, modelAxis: Math.round(R.axis.dir), axisOff: Math.round(R.axis.off),
    modelStation: [+R.mlat.toFixed(5), +R.mlon.toFixed(5)], noaaStation: R.noaa, apart_nm: apart == null ? null : +apart.toFixed(2), ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v])),
    surface: ss && {rms: +ss.rms.toFixed(3), bias: +ss.bias.toFixed(3), lag: ss.lag, gain: +ss.gain.toFixed(3)}});
  console.log(R.id.padEnd(9), String(R.bin).padStart(3), String(R.k).padStart(5), f(apart).padStart(8), String(Math.round(R.axis.off)).padStart(5), f(s.hours, 0).padStart(6), f(s.rms).padStart(5), f(s.bias).padStart(5), String(s.lag).padStart(5), f(s.r).padStart(4), f(s.gain).padStart(5), f(s.flood).padStart(5), f(s.ebb).padStart(5), f(s.slackToFlood, 0).padStart(9), f(s.slackToEbb, 0).padStart(8));
}
// against measurements: prediction vs measured, model vs measured (bias = it minus measured)
console.log('\nagainst measured current   hours   RMS  bias   lag    r  gain flood   ebb  slack→fl slack→eb');
for (const R of results.filter(R => R.obs && R.obs.size)) {
  const row = (label, s) => console.log(`${R.id.padEnd(8)} ${label.padEnd(17)}`, f(s.hours, 0).padStart(5), f(s.rms).padStart(5), f(s.bias).padStart(5), String(s.lag).padStart(5), f(s.r).padStart(4), f(s.gain).padStart(5), f(s.flood).padStart(5), f(s.ebb).padStart(5), f(s.slackToFlood, 0).padStart(9), f(s.slackToEbb, 0).padStart(8));
  const sp = stats(R.obs, R.pred), sm = stats(R.obs, R.model), st = out.stations.find(x => x.id === R.id);
  const slim = s => s && Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'dailyBias').map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v]));
  if (sp) row('NOAA prediction', sp); if (sm) row('SFBOFS model', sm);
  if (st) st.measured = {prediction: slim(sp), model: slim(sm)};
}
writeFileSync('data/sfbofs-check.json', JSON.stringify(out, null, 1) + '\n');
console.log('wrote data/sfbofs-check.json');
