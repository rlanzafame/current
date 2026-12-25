import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as A from '../src/aftertrip.js';
import {buildModel, transit, bearing, tide, stationLag, eventsToGrid} from '../src/model.js';
import {cleanTrack, readGpx, distNm} from '../src/gpx.js';
import {networkPoints, makePlan, sail, toGpx} from '../scripts/lib/sail.mjs';

const json = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const net = json('data/network.draft.json'), places = json('data/places.json');
const PTS = networkPoints(net, places, 'alameda', 'benicia'), LEAVE = '2026-12-27T16:15:00Z', t0 = A.toTu(LEAVE);
const TIDE = makePlan(PTS, [LEAVE]).plan, STILL = makePlan(PTS, [LEAVE], {currents: 'none'}).plan;
const sailed = (plan, o) => sail(A.planModel(plan), plan.points, {leave: t0, ...o});
const run = (plan, o, more = {}) => { const x = sailed(plan, o); return {...A.analyse(plan, {points: x.points}, {clean: cleanTrack, ...more}), sim: x}; };
const part = (x, id) => x.comparison.parts.find(p => p.id === id);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(2)}, expected ${b.toFixed(2)} ± ${tol}`);
const addsUp = x => {
  const c = x.comparison; near(c.parts.reduce((a, p) => a + (p.min || 0), 0), c.total, 1e-6, 'parts');
  assert.equal(c.parts.reduce((a, p) => a + (p.whole || 0), 0), c.diff); near(c.diff, c.total, 1, 'whole minutes');
};
const all = {leave: t0 + 20 / 60, slower: 0.08, detours: [{s0: 18, s1: 22, extra: 1}], stops: [{s: 14, min: 25}]};

test('sailed exactly to plan: about zero everywhere, with and without current', () => {
  for (const plan of [TIDE, STILL]) {
    const x = run(plan, {}), c = x.comparison; addsUp(x);
    for (const p of c.parts) near(p.min || 0, 0, 1, p.id);
    for (const w of c.waypoints) near((w.act - w.plan) * 60, 0, 1, w.name);
    near(c.boat.ratio, 1, 0.005, 'speed'); near(c.nm.sailed, c.nm.route, 0.05, 'distance'); assert.deepEqual([c.stops, c.off, c.gaps], [[], [], []]);
  }
});
test('one known difference at a time in still water comes back in its own part', () => {
  const T = transit(A.planModel(STILL), t0).T * 60;
  const cases = [['leave', {leave: t0 + 20 / 60}, 20, 0.5], ['leave', {leave: t0 - 35 / 60}, -35, 0.5], ['speed', {slower: 0.08}, T / 0.92 - T, 1.5], ['speed', {slower: -0.1}, T / 1.1 - T, 1.5],
    ['distance', {detours: [{s0: 18, s1: 22, extra: 1}]}, 60 / 5.5, 1], ['speed', {stops: [{s: 14, min: 25}]}, 25, 1]];
  for (const [id, o, want, tol] of cases) { const x = run(STILL, o); addsUp(x); for (const p of x.comparison.parts) if (p.min != null) near(p.min, p.id === id ? want : 0, tol, `${JSON.stringify(o)} ${p.id}`); }
});
test('with current: each part is what putting in that difference alone changes', () => {
  const M = A.planModel(TIDE), T0 = transit(M, t0).T * 60;
  let x = run(TIDE, {leave: t0 + 20 / 60}); addsUp(x);
  near(part(x, 'leave').min, 20, 0.5, 'left late'); near(part(x, 'current').min, transit(M, t0 + 20 / 60).T * 60 - T0, 1, 'current'); near(part(x, 'distance').min, 0, 1, 'distance'); near(part(x, 'speed').min, 0, 1, 'speed');
  x = run(TIDE, {detours: [{s0: 18, s1: 22, extra: 1}]}); addsUp(x); near(part(x, 'distance').min, 60 / 5.5, 1.5, 'detour'); near(x.comparison.nm.sailed - x.comparison.nm.route, 1, 0.08, 'extra nm');
  x = run(TIDE, {slower: 0.08}); addsUp(x); near(x.comparison.boat.ratio, 0.92, 0.005, 'boat speed'); near(part(x, 'distance').min, 0, 1, 'distance');
  x = run(TIDE, {stops: [{s: 14, min: 25}]}); addsUp(x); near(part(x, 'speed').min, 25, 1.5, 'stop');
});
test('all differences at once, with GPS noise and time at the dock before and after', () => {
  const x = run(TIDE, {...all, noise: 8, dock: [15, 25]}), c = x.comparison; addsUp(x);
  near(x.read.leave, all.leave, 1 / 60, 'left'); near(x.read.arrive, x.sim.arrive, 1 / 60, 'arrived');
  near(part(x, 'leave').min, 20, 1, 'late'); near(part(x, 'distance').min, 60 / 5.5, 1.5, 'detour'); near(c.boat.ratio, 0.92, 0.01, 'boat speed');
  assert.equal(c.stops.length, 1); near(c.stops[0].min, 25, 1, 'stop'); near(c.stops[0].s, 14, 0.1, 'stop place'); assert.match(c.stops[0].place, /Red Rock.*Pt San Pablo/);
  assert.equal(c.off.length, 1); near(c.off[0].off, 1.25, 0.15, 'off the route'); assert.match(c.off[0].place, /Pt San Pablo and Pinole Shoal/);
  assert.equal(c.whole, true); assert.deepEqual(x.notes, []);
});
test('waypoint times follow the boat, late by the stop only after the stop', () => {
  const x = run(STILL, {stops: [{s: 14, min: 25}]});
  for (const w of x.comparison.waypoints) near(w.diff, w.d > 14 ? 25 : 0, 1, w.name);
});
test('tacking back and forth: the extra distance is found, the waypoints stay in order', () => {
  const M = A.planModel(STILL), shape = A.routeShape(PTS), kx = Math.cos(37.95 * Math.PI / 180);
  const zig = []; for (let s = 0; s <= M.L; s += 0.05) { const a = A.pointAt(shape, s), b = A.pointAt(shape, Math.min(M.L, s + 0.02)), c = A.pointAt(shape, Math.max(0, s - 0.02)), on = s > 12 && s < 27, f = (s - 12) % 1, w = on ? 0.5 * (f < 0.25 ? f * 4 : f < 0.75 ? 2 - f * 4 : f * 4 - 4) * 0.5 : 0; const dx = (b.lon - c.lon) * kx, dy = b.lat - c.lat, n = Math.hypot(dx, dy) || 1; zig.push({lat: a.lat + dx / n * w / 60, lon: a.lon - dy / n * w / 60 / kx}); }
  let t = t0, nm = 0; const P = zig.map((p, i) => { if (i) { const d = distNm(zig[i - 1], p); nm += d; t += d / 5.5; } return {t: A.toMs(t), ...p}; });
  const x = A.analyse(STILL, {points: P}, {clean: cleanTrack}), c = x.comparison; addsUp(x); assert.ok(nm - M.L > 4);
  near(c.nm.sailed, nm, 0.03 * nm, 'nm'); near(part(x, 'distance').min, (nm - M.L) / 5.5 * 60, 4, 'distance'); near(part(x, 'speed').min, 0, 4, 'speed');
  c.waypoints.reduce((a, w) => { assert.ok(w.act >= a - 1e-9); return w.act; }, 0);
});
test('a gap in the track: the boat is taken to have kept to the route, and the gap is reported', () => {
  const s = sailed(TIDE, {}), hole = s.points.filter(p => p.t < A.toMs(t0 + 2) || p.t > A.toMs(t0 + 3));
  const x = A.analyse(TIDE, {points: hole}, {clean: cleanTrack}), c = x.comparison; addsUp(x);
  for (const p of c.parts) near(p.min, 0, 2, p.id); assert.equal(c.gaps.length, 1); near(c.gaps[0].min, 60, 1, 'gap'); assert.ok(c.waypoints.some(w => w.gap)); assert.deepEqual(c.stops, []);
});
test('a route that passes near itself: the track stays on the right stretch', () => {
  // out along one line and back 0.15 nm beside it
  const line = [{lat: 37.8, lon: -122.4, s: 0}, {lat: 37.9, lon: -122.4, s: 6}, {lat: 37.9, lon: -122.3968, s: 6.15}, {lat: 37.8, lon: -122.3968, s: 12.15}];
  const F = []; for (let s = 0; s <= 12.15; s += 0.03) { const p = A.pointAt(line, s); F.push({t: s / 5, lat: p.lat, lon: p.lon + 0.0016 * Math.sin(s * 9)}); }
  const m = A.matchTrack(F, line); for (const p of m) near(p.s, p.t * 5, 0.2, 'place at ' + p.t.toFixed(2));
});
test('only times: the current is worked out for an even speed, and the rest stays together', () => {
  const x = A.analyse(TIDE, {leave: t0 + 20 / 60, arrive: t0 + 20 / 60 + transit(A.planModel(TIDE), t0 + 20 / 60).T}), c = x.comparison; addsUp(x);
  assert.equal(c.kind, 'times'); assert.equal(part(x, 'distance').min, null); near(part(x, 'leave').min, 20, 0.01, 'late'); near(part(x, 'speed').min, 0, 0.5, 'rest'); assert.ok(part(x, 'current').min > 3);
  assert.deepEqual(c.waypoints.map(w => w.act != null), PTS.map((_, i) => i === 0 || i === PTS.length - 1));
  assert.equal(A.analyse(TIDE, {leave: t0 + 5, arrive: t0}).notes[0].id, 'order');
});
test('a track that does not fit says why: the other way, another route, another day', () => {
  const s = sailed(TIDE, {}).points, ids = x => x.notes.map(n => n.id);
  const back = s.map((p, i) => ({...s[s.length - 1 - i], t: p.t})); let x = A.analyse(TIDE, {points: back}, {clean: cleanTrack}); assert.deepEqual(ids(x), ['reverse']); assert.equal(x.comparison, null);
  const other = sail(A.planModel(makePlan(networkPoints(net, places, 'southbeach', 'sausalito'), [LEAVE]).plan), networkPoints(net, places, 'southbeach', 'sausalito'), {leave: t0}).points;
  x = A.analyse(TIDE, {points: other}, {clean: cleanTrack}); assert.deepEqual(ids(x), ['other-route']);
  x = A.analyse(TIDE, {points: s.map(p => ({...p, t: p.t - 8 * 864e5}))}, {clean: cleanTrack}); assert.deepEqual(ids(x), ['other-day']); assert.match(x.notes[0].text, /8 days before/);
});
test('part of the trip: only that part is compared, from where the track starts to where it ends', () => {
  const s = sailed(TIDE, {leave: t0 + 0.5}).points, mid = s.filter(p => p.t > A.toMs(t0 + 2) && p.t < A.toMs(t0 + 4.5));
  const x = A.analyse(TIDE, {points: mid}, {clean: cleanTrack}), c = x.comparison; addsUp(x);
  assert.deepEqual(x.notes.map(n => n.id), ['part']); assert.equal(c.whole, false); assert.ok(c.from.s > 5 && c.to.s < 25); near(part(x, 'leave').min + part(x, 'current').min, c.total, 2, 'late from the start');
  assert.ok(c.waypoints[0].act == null && c.waypoints.at(-1).act == null && c.waypoints.some(w => w.act != null));
});
test('a file with several trips: the one of the plan is used; the nearest candidate is compared, or the one picked', () => {
  const plan = makePlan(PTS, [LEAVE, '2026-12-27T18:30:00Z', '2026-12-28T16:15:00Z']).plan, s = sailed(plan, {leave: t0 + 2}).points, week = s.map(p => ({...p, t: p.t - 7 * 864e5}));
  let x = A.analyse(plan, {points: [...week, ...s]}, {clean: cleanTrack}); assert.equal(x.trip.candidate, 1); near(part(x, 'leave').min, -15, 1, 'early'); assert.deepEqual(x.notes.map(n => n.id), ['several']);
  x = A.analyse(plan, {points: s}, {clean: cleanTrack, pick: 0}); assert.equal(x.trip.candidate, 0); near(part(x, 'leave').min, 120, 1, 'late');
});
test('times set by the user win over the ones read from the track', () => {
  const s = sailed(TIDE, {dock: [30, 0]}).points, x = A.analyse(TIDE, {points: s}, {clean: cleanTrack, over: {leave: t0 - 0.25}});
  near(part(x, 'leave').min, -15, 0.01, 'left'); addsUp(x); near(part(x, 'speed').min + part(x, 'distance').min + part(x, 'current').min, 15, 1, 'the wait counts as slower');
});
test('route access that the plan leaves out is left out of the comparison too', () => {
  const acc = {spd: 5, start: {cur: true, user: false, extra: 0, ignore: true}, finish: {cur: true, user: true, extra: 15, ignore: false}};
  const plan = makePlan(PTS, [LEAVE], {cfg: {access: acc}}).plan, M = A.planModel(plan), s = sail(M, PTS, {leave: t0 - M.a0 / 5}).points;
  const x = A.analyse(plan, {points: s}, {clean: cleanTrack}), c = x.comparison; addsUp(x); assert.equal(c.waypoints[0].name, 'Brooklyn Basin'); assert.equal(c.whole, true); near(c.cut[0], M.a0, 1e-6, 'start');
  near(part(x, 'leave').min, 0, 2, 'left'); near(part(x, 'distance').min, 0, 1, 'distance');
});

// ---------- NOAA plans: the model is rebuilt from the events saved with the plan ----------
const EV = {hours: (amp, lag, riv, a, b) => { const v = t => amp * tide(t - lag) - riv, out = []; let p = v(a), q = v(a + 0.02); for (let t = a + 0.04; t < b; t += 0.02) { const w = v(t); if (Math.sign(w) !== Math.sign(q)) out.push([t - 0.02 * Math.abs(w) / (Math.abs(w) + Math.abs(q) || 1), 0, 0]); if ((q - p) * (w - q) < 0) out.push([t - 0.02, q, 1]); p = q; q = w; } return out; }};
const monthStart = A.toTu('2026-12-01T00:00:00Z');
function noaaPlan() {
  const st = {}; PTS.forEach((p, i) => { if (!p.sta || st[p.sta]) return; const hd = bearing(PTS[Math.max(0, i - 1)], PTS[Math.min(PTS.length - 1, i + 1)]); st[p.sta] = {name: 'made up', flood: Math.round(hd), ebb: Math.round(hd + 180) % 360, ev: EV.hours(p.amp, p.lag, p.riv, monthStart, monthStart + 24 * 40)}; });
  const G = {}; for (const [k, s] of Object.entries(st)) { const a = Math.floor(s.ev[0][0]), n = Math.ceil((s.ev.at(-1)[0] - a) * 60) + 1; G[k] = {a, step: 1 / 60, n, g: eventsToGrid(s.ev, a, n, 1 / 60), flood: s.flood, ebb: s.ebb}; }
  const lags = {}, store = {st: G, lag(a, b, sgn) { const k = a + b + sgn; return k in lags ? lags[k] : (lags[k] = stationLag(G[a], G[b], sgn)); }};
  const cfg = makePlan(PTS, [LEAVE]).plan.cfg, planner = buildModel({...cfg, pts: PTS, noaa: store}), T = transit(planner, t0).T;
  // what the planner saves: events from 24 h before leaving to 24 h after arriving, times to the minute
  const stations = Object.fromEntries(Object.entries(st).map(([k, s]) => [k, {name: s.name, flood: s.flood, ebb: s.ebb, events: s.ev.filter(e => e[0] >= t0 - 24 && e[0] <= t0 + T + 24).map(e => [new Date(Math.round(A.toMs(e[0]) / 6e4) * 6e4).toISOString().replace('.000Z', 'Z'), +e[1].toFixed(2), e[2] ? 'max' : 'slack'])}]));
  return {file: makePlan(PTS, [LEAVE], {currents: 'noaa', stations}, planner), planner};
}
test('NOAA plan: the model rebuilt from two days of saved events matches the planner\'s', () => {
  const {file, planner} = noaaPlan(), M = A.planModel(file.plan); assert.ok(M.noaa && !M.still);
  for (const dt of [0, 0.5, 2]) near(transit(M, t0 + dt).T * 60, transit(planner, t0 + dt).T * 60, 1.5, `travel time leaving ${dt} h later`);
  const x = A.analyse(file.plan, {points: sail(planner, PTS, {leave: t0}).points}, {clean: cleanTrack}); addsUp(x); for (const p of x.comparison.parts) near(p.min, 0, 1.5, p.id);
  const y = A.analyse(file.plan, {points: sail(planner, PTS, {...all, noise: 8, dock: [10, 10]}).points}, {clean: cleanTrack}); addsUp(y); near(y.comparison.boat.ratio, 0.92, 0.015, 'boat speed'); near(part(y, 'distance').min, 60 / 5.5, 1.5, 'detour');
});
test('NOAA plan: a trip outside the saved predictions is compared without the current, and says so', () => {
  const {file, planner} = noaaPlan(), x = A.analyse(file.plan, {points: sail(planner, PTS, {leave: t0 + 26}).points}, {clean: cleanTrack});
  assert.deepEqual(x.notes.map(n => n.id), ['other-day', 'no-prediction']); assert.equal(part(x, 'current').min, null); assert.equal(part(x, 'current').whole, null); addsUp(x);
  const none = {...file.plan, stations: {}}, M = A.planModel(none); assert.equal(M.still, true); assert.equal(M.known, null);
});
test('files that are not a usable trip say so', () => {
  assert.match(A.planProblem({}), /not a trip file/); assert.match(A.planProblem(null), /not a trip file/); assert.match(A.planProblem({format: 'bay-delta-trip'}), /no saved plan/);
  assert.match(A.planProblem({format: 'bay-delta-trip', plan: {...TIDE, trips: [{leave: 'x', arrive: 'y'}]}}), /no saved plan/); assert.equal(A.planProblem({format: 'bay-delta-trip', plan: TIDE}), null);
  const x = A.analyse(TIDE, {points: sailed(TIDE, {}).points.map(p => ({...p, t: null}))}, {clean: cleanTrack}); assert.equal(x.notes[0].id, 'no-times');
});
test('a GPX file written and read again gives the same comparison', () => {
  const s = sailed(TIDE, {...all, every: 25}), g = readGpx(toGpx(s.points, 'Test')), a = A.analyse(TIDE, {points: s.points}, {clean: cleanTrack}).comparison, b = A.analyse(TIDE, {points: g.points}, {clean: cleanTrack}).comparison;
  assert.equal(g.points.length, s.points.length); assert.deepEqual(a.parts.map(p => p.whole), b.parts.map(p => p.whole));
});
test('whole minutes add up to the difference between the clock times shown', () => {
  const P = A.wholeMinutes(42, [{id: 'a', min: 10.4}, {id: 'b', min: 10.4}, {id: 'c', min: null}, {id: 'd', min: 20.6}]); assert.deepEqual(P.map(p => p.whole), [10, 10, null, 22]);
});
