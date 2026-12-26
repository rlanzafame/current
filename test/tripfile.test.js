// Unit tests for src/tripfile.js (trip files). Run with: node --test
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import * as m from '../src/model.js';
import * as N from '../src/network.js';
import {newMeta} from '../src/appfile.js';
import * as T from '../src/tripfile.js';

const read = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const net = N.attachPlaces(read('data/network.draft.json'), read('data/places.json')).net;
const clone = v => JSON.parse(JSON.stringify(v));

// route points as the planner's pathFor() makes them
function route(a, b, prefs) {
  const rl = N.routeLine(net, a, b, prefs), pts = N.routeFromNetwork(net, a, b, prefs);
  pts.forEach((p, i) => { const pt = rl.parts[i]; if (!pt) return; let l = N.edgeLine(net, pt.e); if (pt.reversed) l = l.slice().reverse(); p.line = l; p.access = N.isAccess(net, pt.e); });
  const out = m.withSynth(pts); out.reaches = rl.reaches; return out;
}
// made-up events for a station: a mixed tide with its own size and delay, from day0 for some days, in whole minutes
function events(size, late, day0, days) {
  const v = t => { const x = t - late; return size * (Math.cos(2 * Math.PI * x / 12.42) + 0.35 * Math.cos(2 * Math.PI * x / 23.93 + 1) + 0.2 * Math.cos(2 * Math.PI * x / 12 + 2)); };
  const out = [], step = 1 / 60, t0 = (Date.UTC(...day0) - m.EPOCH) / 3.6e6;
  for (let i = 1; i < days * 1440; i++) {
    const t = t0 + i * step, a = v(t - step), b = v(t), c = v(t + step);
    if (a < 0 !== b < 0) out.push([Math.round(t * 60) / 60, 0, 0]); else if ((b >= a && b > c) || (b <= a && b < c)) out.push([Math.round(t * 60) / 60, Math.round(b * 100) / 100, 1]);
  }
  return out;
}
// the planner's own store: curves over everything loaded, lags worked out from its first days
function plannerStore(raw) {
  const st = {}, store = {st, lagC: {}, lag(a, b, s) { const k = a + '>' + b + (s < 0 ? '-' : ''); if (!(k in this.lagC)) this.lagC[k] = m.stationLag(st[a], st[b], s); return this.lagC[k]; }};
  for (const k in raw) { const ev = raw[k].ev, a = Math.floor(ev[0][0]), step = 1 / 60, n = Math.ceil((ev.at(-1)[0] - a) / step) + 1; st[k] = {a, step, n, g: m.eventsToGrid(ev, a, n, step), flood: raw[k].flood, ebb: raw[k].ebb}; }
  return store;
}
const DEF = {rmode: 'qtd', a: 'alameda', b: 'pittsburg', pmode: 'dep', from: '2026-12-26', days: 14, hours: [6, 18], motor: false, src: 'avg', boat: 'disp30', avg: 5.5, spr: 0.5, effUp: 80, effDn: 90,
  tack: 90, gybe: 60, spin: true, wdir: 270, wspd: 15, terr: 20, cands: null, ref: null, depth: {draft: null, plan: null, unit: 'ft', pref: {}},
  access: {spd: 5, start: {cur: true, user: false, extra: 0, ignore: false}, finish: {cur: true, user: false, extra: 0, ignore: false}}};
const known = (base = {}) => ({places: Object.fromEntries(Object.entries(net.places).map(([id, p]) => [id, p.short])), boats: Object.keys(m.BOATS), base: T.tripChoices({...DEF, ...base}),
  reaches: Object.fromEntries(Object.entries(net.reaches).map(([id, r]) => [id, {name: r.name, lines: [...new Set(net.edges.filter(e => e.reach === id).map(e => e.line))]}]))});
const mine = {...m.genPolar('disp30'), name: 'Salt & <Light>'}; mine.v[3][3] = 6.6; mine.depth = {draft: 5};
const state = () => ({...clone(DEF), rmode: 'drd', src: 'polar', boat: 'vabc123', wdir: 250, pmode: 'arr', depth: {draft: 5.5, plan: 8, unit: 'm', pref: {b0: 'avoid', b6: 'none'}},
  access: {spd: 4, start: {cur: true, user: true, extra: 15, ignore: false}, finish: {cur: false, user: false, extra: 0, ignore: true}},
  cands: [{id: 'x1', k: '2026-12-27', t: 8.125, slot: 0, on: true}, {id: 'x2', k: '2026-12-29', t: 26.5, slot: 3, on: false}], ref: 'x2'});
const extra = {lines: {redrock: 'smallboat'}, segments: [null, {dir: 200}, {dir: null, spd: 12}, {}, null], polar: mine};

// a snapshot of trips on a route, and the trips themselves
function snapshot({from = 'alameda', to = 'pittsburg', cfg = {}, currents = 'noaa', leaves = [[2026, 11, 27, 16, 7.5], [2027, 0, 2, 15, 0]]} = {}) {
  const pts = route(from, to, {}), keys = [...new Set(pts.map(p => p.sta).filter(Boolean))], raw = {};
  keys.forEach((k, i) => { raw[k] = {flood: 40 + 17 * i % 90, ebb: 220 + 17 * i % 90, ev: events(0.8 + 0.12 * i, 0.31 * i, [2026, 11, 1], 62)}; });
  const noaa = currents === 'noaa' ? plannerStore(raw) : null, still = currents === 'none';
  const opts = {quick: true, motor: false, src: 'avg', avg: 5.5, P: m.genPolar('disp30'), spin: true, effUp: 80, effDn: 90, tack: 90, gybe: 60, wdir: 270, wspd: 15, segWind: undefined, still,
    access: {spd: 5, start: {cur: false, user: true, extra: 10, ignore: false}, finish: {cur: false, user: false, extra: 0, ignore: false}}, ...cfg};
  const M = m.buildModel({...opts, pts, noaa});
  const trips = leaves.map(([y, mo, d, h, mi], i) => { const tu = (Date.UTC(y, mo, d, h, 0, mi * 60) - m.EPOCH) / 3.6e6, r = m.transit(M, tu, 1, 0, true); return {candidate: i, leave: tu, arrive: tu + r.T, of: 'arrive', lo: tu + r.T - 0.5, hi: tu + r.T + 0.6, track: r.tr}; });
  return {plan: T.tripPlan({cfg: {...opts, pts, noaa}, currents, events: raw, names: {[keys[0]]: 'First'}, lags: noaa ? noaa.lagC : {}, trips, saved: '2026-12-25T16:20:00.123Z'}), trips, M, noaa};
}
const PLAN = snapshot().plan, plan1 = () => clone(PLAN);   // one plan for the tests that only need some plan
// sail every trip of a plan again, on the model rebuilt from the plan alone
const again = plan => { const M = T.planModel(plan); return plan.trips.map(t => ({t, r: m.transit(M, T.tuOf(t.leave), 1, 0, true)})); };

test('a plan on its own rebuilds the model and gives the same trips', () => {
  for (const o of [{}, {from: 'pittsburg', to: 'berkeley'}, {cfg: {quick: false, src: 'polar', segWind: [null, {dir: 200, spd: null}, null, {dir: null, spd: 22}]}}, {currents: 'synthetic'}, {currents: 'none'}]) {
    const {plan, trips, noaa} = snapshot(o), file = clone(plan), name = JSON.stringify(o);   // through JSON, as in a file
    // exactly as the format says: the options, the points, and a store made from the stations
    const M = m.buildModel({...file.cfg, pts: file.points, noaa: file.currents === 'noaa' ? T.planStore(file) : null});
    assert.equal(!!M.noaa, !!noaa, name);
    file.trips.forEach((t, i) => {
      const r = m.transit(M, T.tuOf(t.leave), 1, 0, true), was = trips[i];
      assert.ok(Math.abs(r.T - (was.arrive - was.leave)) * 3600 < 2, `${name}: trip ${i} takes ${r.T} h, was ${was.arrive - was.leave} h`);
      assert.ok(Math.abs(Date.parse(t.arrive) - Date.parse(t.leave) - r.T * 3.6e6) < 2000, name + ': arrive');
      assert.equal(r.tr.length, t.track.length, name);
      r.tr.forEach((p, k) => { for (const [x, tol] of [[0, 1e-3], [1, 3e-3], [2, 3e-3]]) assert.ok(Math.abs(p[x] - t.track[k][x]) < tol, `${name}: track ${i}, point ${k}: ${p} / ${t.track[k]}`); });
    });
  }
});

test('the plan keeps the station lags the planner used, and its events cover 24 h either side of the trips', () => {
  const {plan, noaa} = snapshot(), used = Object.keys(plan.lags);
  assert.ok(used.length > 3); for (const k of used) assert.equal(plan.lags[k], noaa.lagC[k]);
  assert.ok(used.some(k => plan.lags[k] !== 0));
  const keys = Object.keys(plan.stations); assert.ok(keys.length > 3); assert.equal(plan.stations[keys[0]].name, 'First');
  const t0 = Date.parse(plan.trips[0].leave) - 864e5, t1 = Date.parse(plan.trips[1].arrive) + 864e5, G = T.planStore(plan);
  for (const k of keys) {
    const ev = plan.stations[k].events;
    assert.ok(Date.parse(ev[0][0]) < t0 && Date.parse(ev.at(-1)[0]) > t1, k); assert.ok(ev.length < 100, 'trimmed: ' + ev.length);
    assert.match(ev[0][0], /^\d{4}-\d\d-\d\dT\d\d:\d\d:00Z$/); assert.ok(ev.every(e => e[2] === 'slack' || e[2] === 'max'));
    // the curve is the planner's own at every minute of the window
    for (let tu = T.tuOf(new Date(t0).toISOString()); tu < T.tuOf(new Date(t1).toISOString()); tu += 0.37) assert.ok(Math.abs(m.gridV(G.st[k], tu) - m.gridV(noaa.st[k], tu)) < 1e-4, k);
  }
  assert.equal(plan.saved, '2026-12-25T16:20:00Z');
  assert.deepEqual(Object.keys(plan.points[1]), ['name', 'd', 'lat', 'lon', 'sta', 'conf', 'w', 'line', 'access', 'amp', 'lag', 'riv']);
  assert.ok(!('pts' in plan.cfg) && !('noaa' in plan.cfg));
});

test('no candidates: a plan without trips or stations', () => {
  const {plan} = snapshot({leaves: []}); assert.deepEqual(plan.trips, []); assert.deepEqual(plan.stations, {}); assert.ok(plan.points.length > 5);
});

test('state -> file -> state: everything the user chose comes back', () => {
  const S = state(), c = T.tripChoices(S, extra), file = clone(T.makeTrip(newMeta('Trip'), c, PLAN));
  assert.deepEqual(Object.keys(file), ['format', 'version', 'meta', 'route', 'access', 'vessel', 'wind', 'when', 'depth', 'odds', 'candidates', 'plan']);
  assert.deepEqual(file.wind.segments, [null, {dir: 200, spd: null}, {dir: null, spd: 12}]);
  assert.deepEqual(file.candidates[1], {day: '2026-12-29', hour: 26.5, shown: false, ref: true, slot: 3});
  assert.equal(file.vessel.polar.name, 'Salt & <Light>'); assert.equal(file.vessel.polar.v[3][3], 6.6); assert.equal(file.vessel.polar.depth, undefined); assert.equal(file.odds, null);
  const r = T.readTrip(file, known()); assert.equal(r.ok, true); assert.deepEqual(r.warnings, []); assert.deepEqual(r.plan, file.plan);
  const b = T.toState(r.choices);
  for (const k of ['a', 'b', 'access', 'rmode', 'motor', 'src', 'avg', 'spr', 'boat', 'effUp', 'effDn', 'tack', 'gybe', 'spin', 'wdir', 'wspd', 'from', 'days', 'hours', 'pmode', 'terr']) assert.deepEqual(b[k], S[k], k);
  assert.deepEqual(b.prefs, {redrock: 'smallboat'}); assert.deepEqual(b.cands.map(x => [x.k, x.t, x.slot, x.on]), S.cands.map(x => [x.k, x.t, x.slot, x.on])); assert.equal(b.ref, b.cands[1].id);
  assert.ok(!('odds' in b), 'no odds setting on a page without one');
  // and it counts as unchanged
  assert.equal(T.choicesKey(T.tripChoices({...S, ...b}, {...extra, lines: b.prefs})), T.choicesKey(file));
});

test('odds settings are kept as they are; values of the wrong type fall back to the page\'s own', () => {
  const odds = {runs: 500, slip: 15, on: true, by: null, list: [1, 2], more: {seed: 7}}, k = known({odds: {runs: 200, slip: 10, on: false, by: null, list: [], more: {}}});
  const file = T.makeTrip(newMeta('x'), T.tripChoices({...DEF, cands: [], odds}), plan1());
  assert.deepEqual(T.toState(T.readTrip(clone(file), k).choices).odds, odds);
  file.odds = {runs: '<b>', slip: NaN, on: 1, list: 'no'}; const r = T.readTrip(clone(file), k);
  assert.deepEqual(r.choices.odds, {runs: 200, slip: 10, on: false, by: null, list: [], more: {}});
  file.odds = null; assert.equal(T.readTrip(clone(file), k).choices.odds.runs, 200);
});

test('choicesKey: only a real change changes it', () => {
  const S = state(), key = (s, x = extra) => T.choicesKey(T.tripChoices(s, x)), k0 = key(S);
  const same = [{...S, boat: 'vother9'}, {...S, tab: 'gain', metric: 'T'}, {...S, depth: {pref: {b0: 'avoid'}, unit: 'm', plan: 8, draft: 5.5}}, {...S, cands: S.cands.slice().reverse()}, {...S, wspd: 15 + 1e-9}];
  same.forEach((s, i) => assert.equal(key(s), k0, 'same ' + i));
  assert.equal(key(S, {...extra, segments: [null, {dir: 200, spd: null}, {spd: 12}]}), k0);
  const other = [{...S, avg: 5.6}, {...S, b: 'antioch'}, {...S, ref: 'x1'}, {...S, days: 15}, {...S, cands: S.cands.slice(1)}, {...S, cands: [{...S.cands[0], t: 8.375}, S.cands[1]]}, {...S, depth: {...S.depth, draft: null}}, {...S, access: {...S.access, spd: 5}}, {...S, odds: {runs: 1}}];
  other.forEach((s, i) => assert.notEqual(key(s), k0, 'other ' + i));
  assert.notEqual(key(S, {...extra, segments: null}), k0); assert.notEqual(key(S, {...extra, lines: {redrock: 'channel'}}), k0); assert.notEqual(key(S, {...extra, polar: {...mine, name: 'Other'}}), k0);
  for (const bad of [null, 5, {}, {candidates: [null, 3]}, {vessel: {polar: 'x'}, depth: {pref: null}}]) assert.equal(typeof T.choicesKey(bad), 'string');
});

test('other files are refused with a plain message', () => {
  for (const [f, re] of [[null, /not a trip file/], ['x', /not a trip/], [[], /not a trip/], [{}, /not a trip/], [{format: 'bay-delta-wind'}, /wind file/], [{format: 'bay-delta-route'}, /route file/], [{format: 'constructor'}, /not a trip/]]) {
    const r = T.readTrip(f, known()); assert.equal(r.ok, false); assert.equal(r.choices, null); assert.equal(r.warnings.length, 1); assert.match(r.warnings[0], re);
  }
});

test('unknown places and lines, missing sections, a newer version: plain warnings and usable choices', () => {
  const good = () => clone(T.makeTrip(newMeta('Trip'), T.tripChoices(state(), extra), PLAN)), w = f => T.readTrip(f, known());
  let f = good(); f.version = 2; f.extra = 1; assert.match(w(f).warnings.join(), /newer version/);
  f = good(); f.route.to = 'atlantis<img src=x>'; let r = w(f); assert.match(r.warnings.join(), /does not know the place “atlantis/); assert.equal(r.choices.route.to, 'pittsburg'); assert.equal(r.choices.wind.segments, null);
  f = good(); f.route.to = f.route.from; assert.match(w(f).warnings.join(), /same place/);
  f = good(); f.route.lines = {redrock: 'submarine', nowhere: 'channel'}; r = w(f); assert.match(r.warnings.join('|'), /line “submarine” through Red Rock.*\|.*reach “nowhere”/); assert.deepEqual(r.choices.route.lines, {});
  f = good(); f.vessel.polar = null; assert.match(w(f).warnings.join(), /boat “vabc123” is not in this planner/); assert.equal(w(f).choices.vessel.boat, 'disp30');
  f = good(); f.vessel.avg = 'fast'; f.vessel.tack = 1e9; r = w(f); assert.match(r.warnings.join(), /average speed, tacking angle/); assert.equal(r.choices.vessel.avg, 5.5); assert.equal(r.choices.vessel.effUp, 80);
  f = good(); f.candidates.push({day: '2027-06-01', hour: 8}, {day: 'soon'}, null); r = w(f); assert.match(r.warnings.join(), /3 of 5 candidates/); assert.equal(r.choices.candidates.length, 2);
  for (const s of ['route', 'access', 'vessel', 'wind', 'when', 'depth', 'candidates', 'plan']) { f = good(); delete f[s]; r = w(f); assert.equal(r.ok, true, s); assert.ok(r.warnings.length > 0, 'warns about ' + s); assert.deepEqual(Object.keys(r.choices), T.SECTIONS); }
  f = good(); delete f.odds; assert.deepEqual(w(f).warnings, []);
  // times that are not on the calendar, colours used twice, more than 8 candidates
  f = good(); f.when.from = '2026-02-31'; assert.match(w(f).warnings.join(), /first day/);
  f = good(); f.candidates = Array.from({length: 11}, (_, i) => ({day: '2026-12-27', hour: i, slot: 2, shown: true, ref: true})); r = w(f);
  assert.equal(new Set(r.choices.candidates.map(c => c.slot)).size, 8); assert.ok(r.choices.candidates.every(c => c.slot >= 0 && c.slot < 8)); assert.equal(r.choices.candidates.filter(c => c.ref).length, 1);
});

test('a damaged file never throws, and only checked values come out', () => {
  const junk = [null, undefined, 0, -1, NaN, 1e99, '', '<img src=x onerror=alert(1)>', true, [], {}, [[]], {a: 1}, '__proto__'], base = clone(T.makeTrip(newMeta('Trip'), T.tripChoices(state(), extra), PLAN)), K = known();
  let n = 0;
  const visit = (o, path) => { for (const k of Object.keys(o)) { for (const j of junk) {
    const f = clone(base); let at = f; for (const p of path) at = at[p]; at[k] = j;
    const r = T.readTrip(f, K); n++; if (!r.ok) continue;
    const s = T.toState(r.choices), where = [...path, k].join('.') + ' = ' + JSON.stringify(j);
    for (const x of ['avg', 'spr', 'effUp', 'effDn', 'tack', 'gybe', 'wdir', 'wspd', 'days', 'terr']) assert.ok(Number.isFinite(s[x]), where + ': ' + x);
    for (const x of [s.access.spd, s.access.start.extra, s.access.finish.extra, ...s.hours]) assert.ok(Number.isFinite(x), where);
    assert.match(s.from, /^\d{4}-\d\d-\d\d$/); assert.ok(net.places[s.a] && net.places[s.b] && s.a !== s.b, where); assert.ok(s.cands.every(c => Number.isFinite(c.t) && Number.isInteger(c.slot)), where);
    assert.ok(m.BOATS[s.boat] || (r.choices.vessel.polar && /^v[a-z0-9]+$/.test(s.boat)), where);
    for (const x of ['name', 'description', 'notes', 'created', 'modified']) assert.equal(typeof r.meta[x], 'string', where);
    assert.equal(typeof T.choicesKey(f), 'string');
  } if (o[k] && typeof o[k] === 'object' && path.length < 4 && k !== 'plan') visit(o[k], [...path, k]); } };
  visit(base, []); assert.ok(n > 2000, n + ' damaged files'); assert.equal({}.a, undefined);
});

test('fitSegments: wind stays with its segment when waypoints are added or gone', () => {
  const P = s => [...s].map(name => ({name})), w = (...a) => a.map(d => d == null ? null : {dir: d, spd: null});
  assert.deepEqual(T.fitSegments(w(1, null, 3), P('abcd'), P('abcd')), {segments: w(1, null, 3), lost: 0});
  assert.deepEqual(T.fitSegments(w(1, null, 3), P('abcd'), P('abxcd')), {segments: w(1, null, null, 3), lost: 0});
  assert.deepEqual(T.fitSegments(w(1, 2, 3), P('abcd'), P('abd')), {segments: w(1), lost: 2});
  assert.deepEqual(T.fitSegments(w(1, 2), null, P('abcd')), {segments: w(1, 2), lost: 0}); assert.deepEqual(T.fitSegments(null, P('ab'), P('ab')), {segments: null, lost: 0});
});

test('planDiff: nothing to say about the same result; a changed route or a trip moved by 5 minutes is said in one line', () => {
  const cands = [{day: '2026-12-27', hour: 8.125}, {day: '2027-01-02', hour: 7}], A = {candidates: cands, plan: PLAN}, B =() => clone(A), later = (t, f, min) => { t[f] = new Date(Date.parse(t[f]) + min * 6e4).toISOString(); };
  assert.equal(T.planDiff(A, B()), ''); assert.equal(T.planDiff({candidates: cands, plan: null}, B()), '');
  let b = B(); later(b.plan.trips[0], 'arrive', 4); assert.equal(T.planDiff(A, b), '');
  b = B(); later(b.plan.trips[0], 'arrive', 12); assert.equal(T.planDiff(A, b), 'Today’s result differs from the saved plan: the Sun Dec 27 08:08 trip arrives 12 min later.');
  later(b.plan.trips[1], 'arrive', -75); assert.match(T.planDiff(A, b), /: 2 trips arrive up to 1 h 15 min earlier or later\.$/);
  b = B(); b.plan.points.at(-1).d += 0.4; b.plan.currents = 'none'; assert.match(T.planDiff(A, b), /saved with NOAA predictions and now has no currents \(still water\); the route is 0\.4 nm longer\.$/);
  b = B(); b.plan.points[2].name = 'Elsewhere'; assert.match(T.planDiff(A, b), /other waypoints/);
  // a candidate that could not be used does not shift the others
  b = B(); b.candidates.shift(); b.plan.trips = [{...b.plan.trips[1], candidate: 0}]; assert.equal(T.planDiff(A, b), '');
  // planned by arrival: the leaving time is the prediction
  const C = B(); C.plan.trips.forEach(t => { t.spread.of = 'leave'; }); b = clone(C); later(b.plan.trips[0], 'leave', -9); assert.match(T.planDiff(C, b), /trip leaves 9 min earlier/);
});

// trips saved by the planner itself in the browser: one with NOAA predictions, one with the made-up tide
for (const name of ['trip-noaa.json', 'trip-synth.json']) {
  const url = new URL('./fixtures/' + name, import.meta.url);
  test(`a trip saved by the planner (${name}) opens without warnings and its plan gives the same trips`, {skip: existsSync(url) ? false : 'not made yet'}, () => {
    const file = JSON.parse(readFileSync(url, 'utf8')), r = T.readTrip(file, known());
    assert.deepEqual(r.warnings, []); assert.ok(file.plan.trips.length > 0);
    for (const {t, r} of again(file.plan)) { const min = (r.T * 3.6e6 - (Date.parse(t.arrive) - Date.parse(t.leave))) / 6e4; assert.ok(Math.abs(min) < 0.1, `off by ${min} min`); assert.equal(r.tr.length, t.track.length); }
  });
}
