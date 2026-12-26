// Unit tests for src/odds.js (arrival odds) and for the changes src/model.js accepts from it. Run with: npm test
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as m from '../src/model.js';
import * as o from '../src/odds.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ` expected ${b} ± ${tol}, got ${a}`);
const base = {quick: true, motor: false, src: 'avg', avg: 5.5, wdir: 270, wspd: 15};
const SPEC = {speed: 0.5 / 5.5, early: 10 / 60, late: 0.5, timing: 20 / 60, strength: o.STRENGTH, windDir: 0, windSpd: 0};   // the page's defaults
const only = x => Object.assign({}, o.NONE, x);

// ---------- the cases the planner meets: test tide, NOAA stations, still water, route access, a polar ----------
const synth = (extra = {}) => m.buildModel({pts: m.routePath('alameda', 'pittsburg'), ...base, ...extra});
const noaaOf = () => {   // one station's predictions at every waypoint, its times moved a little along the route
  const p = m.parseNoaa(JSON.parse(readFileSync(new URL('./fixtures/SFB1318_ev.json', import.meta.url), 'utf8'))), st = {};
  m.routePath('alameda', 'pittsburg').forEach((w, i) => {
    if (!w.sta || st[w.sta]) return;
    const ev = p.ev.map(e => [e[0] + i * 0.15, e[1] * (0.6 + 0.05 * i), e[2]]), a = Math.floor(ev[0][0]), n = Math.ceil((ev[ev.length - 1][0] - a) * 60) + 1;
    st[w.sta] = {a, step: 1 / 60, n, g: m.eventsToGrid(ev, a, n, 1 / 60).map(v => Number.isNaN(v) ? 0 : v), flood: p.flood, ebb: p.ebb};
  });
  return {st, lag: () => 0.15, from: Math.ceil(p.ev[0][0]) + 3};
};
const access = {spd: 5, start: {cur: true, user: true, extra: 20, ignore: false}, finish: {cur: false, user: false, extra: 0, ignore: true}};
const withAccess = () => { const pts = m.routePath('alameda', 'pittsburg').map(p => ({...p})); pts[0].access = true; pts[pts.length - 2].access = true; return pts; };
const polar = {quick: false, src: 'polar', P: m.genPolar('disp30'), spin: true, effUp: 80, effDn: 90};
const noaa = noaaOf();
const CASES = {
  'test tide': [synth(), 300], 'NOAA stations': [synth({noaa}), noaa.from], 'still water': [synth({still: true}), 300],
  'route access': [synth({pts: withAccess(), access}), 300], 'NOAA with route access': [synth({pts: withAccess(), access, noaa}), noaa.from], 'polar': [synth(polar), 300]
};

for (const [name, [M, t0]] of Object.entries(CASES)) {
  test(`${name}: with no spread, every run is exactly today's single trip, planned by departure or by arrival`, () => {
    const table = name === 'polar' ? o.windTable(m, M) : null, runs = o.vary(o.draws(M, 20), o.NONE, M, table);
    assert.ok(runs.zero);
    const one = m.transit(M, t0, 1, 0, true);
    for (const p of runs.slice(0, 5)) {
      assert.deepEqual(m.transit(M, t0, 1, 0, true, p), one, 'the whole track, not only the arrival');
      for (const k of [0, 40, 100, M.n - 1]) for (const h of [0, 3.3, 7.7]) assert.equal(m.uAt(M, k, t0 + h, 0.1, p), m.uAt(M, k, t0 + h, 0.1));
    }
    const arr = o.arrivals(m, M, t0, runs); assert.ok(arr.every(x => x === t0 + one.T));
    const tuA = t0 + 10, d = m.solveDep(M, tuA, 1, 0), L = o.latestDeparture(m, M, tuA, 0.9, runs);
    assert.equal(L.dep, d); assert.ok(L.arr.every(x => x === d + m.transit(M, d, 1, 0).T));
  });
}

test('a polar\'s wind at zero change is exactly the wind as set, also run by run', () => {
  const M = CASES.polar[0], T = o.windTable(m, M);
  T.forEach(seg => assert.equal(o.readWind(seg, 0, 1), 1));
  const p = o.vary(o.draws(M, 3), only({speed: 0, windDir: 1e-12}), M, T)[0]; assert.ok(p.g.length === M.segInfo.length);
  // reading between grid values is close to sailing the segment in that wind
  for (const [turn, scale] of [[15, 1.1], [-25, 0.8], [40, 1.5]]) T.forEach((seg, j) => {
    const real = m.madeGood(m.segState(M.cfg, j, turn, scale)) / m.madeGood(m.segState(M.cfg, j)); near(o.readWind(seg, turn, scale), real, 0.12, `segment ${j}, ${turn}°, ×${scale}`); });
});

test('the same seed gives the same odds; another seed gives nearly the same', () => {
  const M = CASES['test tide'][0], at = seed => o.arrivals(m, M, 300, o.vary(o.draws(M, 1000, seed), SPEC, M));
  assert.deepEqual(at(1), at(1));
  const a = at(1), b = at(2); assert.notDeepEqual(a, b);
  for (const p of [0.1, 0.5, 0.9]) near(o.timeFor(a, p), o.timeFor(b, p), 6 / 60, 'time for ' + p);
});

test('every candidate gets the same draws: two equal trips have equal odds', () => {
  const M = CASES['still water'][0], runs = o.vary(o.draws(M), SPEC, M), a = o.arrivals(m, M, 300, runs), b = o.arrivals(m, M, 324, runs);
  a.forEach((x, i) => near(x + 24, b[i], 1e-9));
});

test('more spread widens the range, for each source', () => {
  const M = CASES['test tide'][0], D = o.draws(M, 500), range = s => { const a = o.arrivals(m, M, 300, o.vary(D, s, M)); return o.timeFor(a, 0.9) - o.timeFor(a, 0.1); };
  assert.equal(range(o.NONE), 0);
  for (const [k, lo, hi] of [['speed', 0.05, 0.15], ['late', 0.25, 1], ['timing', 1 / 6, 2 / 3], ['strength', 0.06, 0.24]]) {
    const a = range(only({[k]: lo})), b = range(only({[k]: hi})); assert.ok(a > 0 && b > 1.5 * a, `${k}: ${a} then ${b}`);
    assert.ok(range({...SPEC, [k]: hi * 2}) > range(SPEC), k + ' on top of the rest');
  }
});

test('the chance never falls as the time gets later, and runs from 0 to 1', () => {
  const M = CASES['NOAA stations'][0], arr = o.arrivals(m, M, noaa.from, o.vary(o.draws(M), SPEC, M));
  let last = 0; for (let t = arr[0] - 1; t <= arr[arr.length - 1] + 1; t += 1 / 60) { const c = o.chanceBy(arr, t); assert.ok(c >= last); last = c; }
  assert.equal(o.chanceBy(arr, arr[0] - 0.01), 0); assert.equal(last, 1);
  for (const p of [0.05, 0.1, 0.5, 0.9, 0.99]) near(o.chanceBy(arr, o.timeFor(arr, p)), p, 0.002);
});

test('planning by arrival: leaving at the time found gives about the wanted chance, also with other random numbers', () => {
  for (const [name, [M, t0]] of Object.entries(CASES)) {
    const table = name === 'polar' ? o.windTable(m, M) : null, spec = name === 'polar' ? {...SPEC, speed: o.POLAR_SPEED, windDir: o.WIND_DIR, windSpd: o.WIND_SPD} : SPEC;
    const runs = o.vary(o.draws(M), spec, M, table), other = o.vary(o.draws(M, 2000, 77), spec, M, table);
    let before = Infinity;
    for (const p of [0.5, 0.9, 0.97]) {
      const tuA = t0 + 13, L = o.latestDeparture(m, M, tuA, p, runs);
      near(o.chanceBy(L.arr, tuA), p, 0.01, `${name} ${p}`);
      near(o.chanceBy(o.arrivals(m, M, L.dep, runs), tuA), p, 0.01, `${name} ${p}, sailed again`);
      near(o.chanceBy(o.arrivals(m, M, L.dep, other), tuA), p, 0.03, `${name} ${p}, other draws`);
      assert.ok(L.dep < before, 'a higher chance means leaving earlier'); before = L.dep;
    }
  }
});

test('the middle of the odds is close to the single prediction plus the average slip', () => {
  for (const name of ['test tide', 'NOAA stations', 'still water', 'route access']) {
    const [M, t0] = CASES[name], arr = o.arrivals(m, M, t0, o.vary(o.draws(M), SPEC, M));
    near(o.timeFor(arr, 0.5), t0 + m.transit(M, t0, 1, 0).T + (30 - 10) / 3 / 60, 0.25, name);
  }
});

test('± spread of boat speed is one standard deviation, mostly for the whole trip', () => {
  const M = CASES['still water'][0], runs = o.vary(o.draws(M), only({speed: 0.1}), M), sd = a => { const mean = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - mean) ** 2, 0) / a.length); };
  near(sd(runs.map(p => m.speedFactor(p, 4, 0))), 0.1, 0.006, 'at one moment');
  near(sd(runs.map(p => p.v)), 0.1 * Math.sqrt(o.SHARED.speed), 0.002, 'whole trip');
  // in still water a trip of 48.5 nm at 5.5 kt is about 9 h, so one standard deviation is a little under 10% of that
  near(sd([...o.arrivals(m, M, 300, runs)]) / (48.5 / 5.5), 0.1, 0.012, 'travel time');
});

test('departure slip: within its limits, most often on time, average a third of late minus early', () => {
  const n = 20000, x = Array.from({length: n}, (_, i) => o.slip((i + 0.5) / n, 10, 30));
  assert.ok(x[0] >= -10 && x[n - 1] <= 30); near(x.reduce((s, v) => s + v, 0) / n, 20 / 3, 0.01);
  near(x.filter(v => v < 0).length / n, 0.25, 0.001);
  const bins = {}; x.forEach(v => { const b = Math.round(v / 4); bins[b] = (bins[b] || 0) + 1; }); assert.equal(+Object.keys(bins).reduce((a, b) => bins[a] > bins[b] ? a : b), 0);
  assert.equal(o.slip(0.3, 0, 0), 0); assert.ok(o.slip(0.999, 10, 0) <= 0); assert.ok(o.slip(0.001, 0, 30) >= 0);
});

test('stations near each other vary together in strength; one station has one value wherever it is used', () => {
  const M = CASES['NOAA stations'][0], D = o.draws(M, 2000), corr = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s / a.length; };
  assert.equal(new Set(M.knots.map(k => k.key)).size, M.knots.length); assert.ok(M.knots.length < M.anchors.length);
  for (let k = 1; k < M.knots.length; k++) near(corr(D.knotStrength[k - 1], D.knotStrength[k]), Math.exp(-(M.knots[k].d - M.knots[k - 1].d) / o.NEIGHBOUR_NM), 0.08);
  near(corr(D.knotTiming[0], D.knotTiming[5]), 0, 0.08);
});

test('what drives the spread: shares add up to 1; a source on its own gets all of it; still water has no current', () => {
  const [M, t0] = CASES['test tide'], D = o.draws(M, 200), sum = d => Object.values(d).reduce((a, b) => a + b, 0);
  const all = o.drivers(m, M, t0, D, SPEC); near(sum(all), 1, 1e-9); assert.equal(all.wind, 0); assert.ok(all.speed > 0.2);
  assert.equal(o.drivers(m, M, t0, D, only({timing: 0.3})).timing, 1);
  const still = o.drivers(m, CASES['still water'][0], 300, D, SPEC); assert.ok(still.timing < 1e-12 && still.strength < 1e-12); near(still.speed + still.slip, 1, 1e-9);
  assert.equal(sum(o.drivers(m, M, t0, D, o.NONE)), 0);
});

test('sunset and the chosen time are those of the day the trip leaves; a trip leaving later says so', () => {
  assert.deepEqual(o.onDayLeft(16, 8.25), {t: 16, after: false}); assert.deepEqual(o.onDayLeft(16, 17), {t: 16, after: true});
  assert.deepEqual(o.onDayLeft(16, 16), {t: 16, after: true}); assert.deepEqual(o.onDayLeft(16, 0), {t: 16, after: false});
  // planned by arrival, the trip can leave the day before
  assert.deepEqual(o.onDayLeft(16, -3), {t: -8, after: true}); assert.deepEqual(o.onDayLeft(16, -10), {t: -8, after: false});
});

test('speed: 1,000 runs for 8 candidates (limits are loose: other work may share the machine)', () => {
  const M = CASES['NOAA stations'][0], runs = o.vary(o.draws(M), SPEC, M);
  o.arrivals(m, M, noaa.from, runs);   // warm up
  const t = performance.now(); for (let c = 0; c < 8; c++) o.arrivals(m, M, noaa.from + c * 0.5, runs); const dep = performance.now() - t;
  const t2 = performance.now(); for (let c = 0; c < 8; c++) o.latestDeparture(m, M, noaa.from + 12 + c * 0.5, 0.9, runs); const arr = performance.now() - t2;
  console.log(`8 candidates x 1,000 runs: ${dep.toFixed(0)} ms by departure, ${arr.toFixed(0)} ms by arrival`);
  assert.ok(dep < 1000, dep + ' ms by departure'); assert.ok(arr < 3000, arr + ' ms by arrival');   // about 100 and 350 ms alone; the suite runs tests side by side
});
