// Unit tests for src/model.js. Run with: npm test (node --test)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as m from '../src/model.js';

const fixture = name => JSON.parse(readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8'));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ` expected ${b} ± ${tol}, got ${a}`);
const tuOf = (y, mo, d, h = 0, mi = 0) => (Date.UTC(y, mo - 1, d, h, mi) - m.EPOCH) / 3.6e6;
// grid object as the page builds it (1-min steps over the events)
function gridOf(ev) {
  const a = Math.floor(ev[0][0]), step = 1 / 60, n = Math.ceil((ev[ev.length - 1][0] - a) / step) + 1;
  return {a, step, n, g: m.eventsToGrid(ev, a, n, step)};
}

// ---------- NOAA events -> curves ----------
test('eventValue: quarter sine from slack to max, quarter cosine from max to slack, half cosine max to max', () => {
  near(m.eventValue([0, 0, 0], [2, 3, 1], 1), 3 * Math.sin(Math.PI / 4), 1e-12);
  near(m.eventValue([0, 3, 1], [2, 0, 0], 1), 3 * Math.cos(Math.PI / 4), 1e-12);
  near(m.eventValue([0, 2, 1], [2, -1, 1], 0), 2, 1e-12);
  near(m.eventValue([0, 2, 1], [2, -1, 1], 2), -1, 1e-12);
  near(m.eventValue([0, 2, 1], [2, -1, 1], 1), 0.5, 1e-12);
});

test('eventsToGrid: NaN outside the events, exact at events', () => {
  const ev = [[1, 0, 0], [3, 2, 1], [5, 0, 0]], g = m.eventsToGrid(ev, 0, 13, 0.5);
  assert.ok(Number.isNaN(g[0]) && Number.isNaN(g[12]));
  near(g[2], 0, 1e-6); near(g[6], 2, 1e-6); near(g[10], 0, 1e-6);
});

test('parseNoaa: reads directions, times (UTC hours since EPOCH), velocities and types', () => {
  const p = m.parseNoaa(fixture('SFB1318_ev.json'));
  assert.equal(p.flood, 92); assert.equal(p.ebb, 269);
  near(p.ev[0][0], tuOf(2026, 12, 16, 0, 18), 1e-9);
  assert.equal(p.ev[0][1], 0.9); assert.equal(p.ev[0][2], 1); assert.equal(p.ev[1][2], 0);
  for (let i = 1; i < p.ev.length; i++) assert.ok(p.ev[i][0] > p.ev[i - 1][0]);
});

test('parseNoaa: an error response throws with NOAA\'s message', () => {
  assert.throws(() => m.parseNoaa({error: {message: 'No Predictions data was found'}}), /No Predictions/);
});

test('parseNoaa: missing ebb direction defaults to flood + 180', () => {
  const p = m.parseNoaa({current_predictions: {cp: [{Type: 'slack', meanFloodDir: 300, meanEbbDir: null, Time: '2026-12-16 00:00', Velocity_Major: 0}]}});
  assert.equal(p.ebb, 120);
});

for (const [st, rmsMax, maxMax] of [['SFB1318', 0.1, 0.35], ['SFB1215', 0.03, 0.08]]) {
  test(`rebuilt curve matches NOAA 30-min predictions at ${st} (RMS < ${rmsMax} kt)`, () => {
    const ev = m.parseNoaa(fixture(st + '_ev.json')).ev, ref = m.parseNoaa(fixture(st + '_30.json')).ev;
    let s2 = 0, n = 0, mx = 0;
    for (const [t, v] of ref) { if (t < ev[0][0] || t > ev[ev.length - 1][0]) continue; let j = 0; while (ev[j + 1][0] < t) j++; const d = m.eventValue(ev[j], ev[j + 1], t) - v; s2 += d * d; n++; mx = Math.max(mx, Math.abs(d)); }
    assert.ok(n > 40, 'enough overlap');
    assert.ok(Math.sqrt(s2 / n) < rmsMax, 'rms ' + Math.sqrt(s2 / n));
    assert.ok(mx < maxMax, 'max ' + mx);
  });
}

test('gridV interpolates and clamps at the ends', () => {
  const G = {a: 10, step: 1, n: 3, g: [0, 2, 4]};
  near(m.gridV(G, 10.5), 1, 1e-12); near(m.gridV(G, 5), 0, 1e-12); near(m.gridV(G, 99), 4, 1e-12);
});

test('stationLag recovers a known time shift, flips with opposite flood directions, and gives 0 with no match', () => {
  const ev = m.parseNoaa(fixture('SFB1318_ev.json')).ev, A = gridOf(ev);
  const B = gridOf(ev.map(e => [e[0] + 1.2, e[1], e[2]]));
  near(m.stationLag(A, B, 1), 1.2, 0.1);
  const Bneg = gridOf(ev.map(e => [e[0] + 1.2, -e[1], e[2]]));
  near(m.stationLag(A, Bneg, -1), 1.2, 0.1);
  const Z = {a: A.a, step: A.step, n: A.n, g: new Float32Array(A.n)};
  assert.equal(m.stationLag(A, Z, 1), 0);
});

// ---------- routes and geometry ----------
test('routePath: lengths, reversal and off-chain ports', () => {
  const p = m.routePath('alameda', 'pittsburg'), r = m.routePath('pittsburg', 'alameda');
  near(p[p.length - 1].d, 48.5, 1e-9); near(r[r.length - 1].d, 48.5, 1e-9);
  assert.equal(p[0].name, 'Fortman Marina'); assert.equal(r[0].name, 'Pittsburg');
  assert.deepEqual(r.map(x => x.name), p.map(x => x.name).reverse());
  assert.ok(p.every((x, i) => !i || x.d > p[i - 1].d));
  const sp = p.find(x => x.name === 'Pt San Pablo'), sr = r.find(x => x.name === 'Pt San Pablo');
  assert.equal(sp.amp, -sr.amp, 'synthetic flood sign flips with direction');
  const b = m.routePath('berkeley', 'benicia'); assert.equal(b[0].name, 'Berkeley Marina'); near(b[b.length - 1].d, 34 - 9, 1e-9);
});

test('routePath: an alternative route file is slightly longer over its stretch', () => {
  const alt = m.ALT[0], base = m.routePath('alameda', 'pittsburg'), a = m.routePath('alameda', 'pittsburg', alt);
  const extra = a[a.length - 1].d - base[base.length - 1].d;
  near(extra, (alt.d1 - alt.d0) * (alt.stretch - 1), 0.6);
  assert.ok(extra > 0);
});

test('withSynth: network points get the chain synthetic tide, signed by direction of travel', () => {
  const W = m.WP, P = ks => ks.map((k, i) => ({name: W[k][0], d: i, lat: W[k][7], lon: W[k][8]}));
  const up = m.withSynth(P(['sanpablo', 'pinole', 'davis'])), down = m.withSynth(P(['davis', 'pinole', 'sanpablo']));
  near(up[1].amp, W.pinole[2], 1e-9); near(down[1].amp, -W.pinole[2], 1e-9); near(up[1].lag, W.pinole[3], 1e-9);
  // halfway between two chain points: values halfway between theirs
  const mid = m.withSynth([{d: 0, lat: (W.pinole[7] + W.davis[7]) / 2, lon: (W.pinole[8] + W.davis[8]) / 2}, {d: 1, lat: W.davis[7], lon: W.davis[8]}]);
  near(mid[0].amp, (W.pinole[2] + W.davis[2]) / 2, 0.02);
});

test('legState: a leg with bends sails each piece; average speed made good matches the pieces', () => {
  const cfg = {quick: false, motor: false, src: 'avg', avg: 5, tack: 90, gybe: 0};
  // north 1 nm then east 1 nm, wind from the north: a beat (×√2) then a beam reach (×1)
  const line = [[38, -122], [38 + 1 / 60, -122], [38 + 1 / 60, -122 + 1 / 60 / Math.cos((38 + 1 / 120) * Math.PI / 180)]];
  const st = m.legState(cfg, 0, 12, line);
  near(st.v / st.fac, 2 / (Math.SQRT2 / 5 + 1 / 5), 0.01);
  near(st.fac, (Math.SQRT2 + 1) / 2, 0.01);
  // a straight leg gives what sailState gives
  const one = m.legState(cfg, 0, 12, [line[0], line[1]]), ss = m.sailState(cfg, 0, 12, 0);
  near(one.v / one.fac, ss.v / ss.fac, 1e-6);
});

test('bearing and angDiff', () => {
  near(m.bearing({lat: 37, lon: -122}, {lat: 38, lon: -122}), 0, 1e-6);
  near(m.bearing({lat: 37, lon: -122}, {lat: 37, lon: -121}), 90, 0.5);
  near(m.bearing({lat: 38, lon: -122}, {lat: 37, lon: -122}), 180, 1e-6);
  assert.equal(m.angDiff(350, 10), 20); assert.equal(m.angDiff(10, 350), 20); assert.equal(m.angDiff(90, 270), 180);
});

// ---------- sailing ----------
test('windFactor: dead upwind with a 90° tacking angle is √2; reaching is 1; dead downwind with 60° gybing is 1/cos 30°', () => {
  near(m.windFactor(0, 90, 60), Math.SQRT2, 1e-9);
  near(m.windFactor(90, 90, 60), 1, 1e-12);
  near(m.windFactor(180, 90, 60), 1 / Math.cos(30 * m.RAD), 1e-9);
  near(m.windFactor(180, 90, 0), 1, 1e-12);
});

test('generic polars: shape, sensible VMG angles, faster in more wind', () => {
  for (const id of Object.keys(m.BOATS)) {
    const P = m.genPolar(id);
    assert.equal(P.v.length, m.PTWA.length); assert.equal(P.v[0].length, m.PTWS.length);
    for (const tws of [8, 12, 16]) {
      const a = m.vmgAngles(P, true, tws);
      assert.ok(a.tack >= 70 && a.tack <= 110, id + ' tack ' + a.tack);
      assert.ok(a.gybe >= 0 && a.gybe <= 100, id + ' gybe ' + a.gybe);
    }
    assert.ok(m.polarAt(P, false, 14, 90) > m.polarAt(P, false, 8, 90));
    assert.ok(m.polarAt(P, false, 10, 30) < m.polarAt(P, false, 10, 52), 'pinching is slow');
  }
});

test('sailState: quick mode uses the average speed; polar mode gives AWA forward of TWA', () => {
  const q = m.sailState({quick: true, avg: 5.5}, 270, 15, 0);
  assert.equal(q.v, 5.5); assert.equal(q.fac, 1); assert.equal(q.desc, '—');
  const cfg = {quick: false, motor: false, src: 'polar', P: m.genPolar('disp30'), spin: true, effUp: 80, effDn: 90};
  const s = m.sailState(cfg, 90, 12, 0); // wind abeam
  assert.ok(s.v > 2 && s.v < 9, 'speed ' + s.v);
  assert.ok(s.awa < s.twa, 'apparent wind is forward of true');
  const up = m.sailState(cfg, 0, 12, 0);
  assert.match(up.desc, /beating/); assert.ok(up.fac > 1.2);
  const avg = m.sailState({quick: false, motor: false, src: 'avg', avg: 5, tack: 90, gybe: 60}, 0, 12, 0);
  near(avg.fac, Math.SQRT2, 1e-9); assert.equal(avg.awa, null);
});

// ---------- transit ----------
const quickModel = (a = 'alameda', b = 'pittsburg', avg = 5) => m.buildModel({pts: m.routePath(a, b), quick: true, motor: false, src: 'avg', avg, wdir: 270, wspd: 15});
const still = (M, u = 0) => { M.amp = M.amp.map(() => 0); M.riv = M.riv.map(() => -u); return M; }; // synthetic current = amp·tide − riv

test('transit: slack water takes distance / speed; a steady current adds to the speed', () => {
  const M = still(quickModel()), r = m.transit(M, 100, 1, 0, true);
  near(r.T, 48.5 / 5, 0.02); near(r.ben, 0, 1e-9);
  const W = still(quickModel(), 1), rw = m.transit(W, 100);
  near(rw.T, 48.5 / 6, 0.02); near(rw.ben, 1, 1e-9); near(rw.minU, 1, 1e-9); near(rw.maxU, 1, 1e-9);
  const F = still(quickModel(), -1), rf = m.transit(F, 100); near(rf.T, 48.5 / 4, 0.02);
  const S = still(quickModel(), -0.5); near(m.transit(S, 100, 0.5).T, 48.5 / 2, 0.05, 'speed multiplier');
});

test('transit: route access is motored, can skip its time, and user minutes are added', () => {
  // mark the first and last legs of the chain as access segments (as the network marks stop-to-route lines)
  const pts = m.routePath('alameda', 'pittsburg').map(p => ({...p})); pts[0].access = true; pts[pts.length - 2].access = true;
  const a0 = pts[1].d, a1 = pts[pts.length - 1].d - pts[pts.length - 2].d, L = pts[pts.length - 1].d;
  const mk = access => still(m.buildModel({pts, quick: true, motor: false, src: 'avg', avg: 5, wdir: 270, wspd: 15, access}), 1);
  const off = {cur: false, user: false, extra: 0, ignore: false};
  const base = m.transit(mk(null), 100).T;
  near(base, L / 6, 0.03, 'no access settings: as before');
  const motored = m.transit(mk({spd: 4, start: off, finish: off}), 100).T;
  near(motored, (L - a0 - a1) / 6 + (a0 + a1) / 4, 0.05, 'access at 4 kt, no current');
  const skip = m.transit(mk({spd: 4, start: {...off, ignore: true}, finish: {...off, ignore: true}}), 100).T;
  near(skip, (L - a0 - a1) / 6, 0.05, 'access time ignored');
  const extra = m.transit(mk({spd: 4, start: {...off, user: true, extra: 30}, finish: {...off, user: true, extra: -10}}), 100).T;
  near(extra - motored, 0.5, 0.01, '30 min added at the start; negative minutes count as 0');
});

test('transit: worst and best current, and where they happen, match the recorded track', () => {
  const M = quickModel(), r = m.transit(M, 200, 1, 0, true);
  near(Math.min(...r.tr.map(p => p[2])), r.minU, 1e-12);
  near(Math.max(...r.tr.map(p => p[2])), r.maxU, 1e-12);
  const at = r.tr.find(p => p[2] === r.minU); near(at[1], r.minS, 1e-12); near(at[0], r.minT, 1e-12);
  assert.ok(r.minU <= r.ben && r.ben <= r.maxU);
});

test('solveDep finds the departure that arrives at the target time', () => {
  const M = quickModel(), target = 300, d = m.solveDep(M, target, 1, 0);
  near(d + m.transit(M, d).T, target, 2 / 60);
});

test('timeAt reads elapsed time at a distance off a track', () => {
  const tr = [[0, 0], [1, 5], [2, 10]];
  assert.equal(m.timeAt(tr, 0), 0); near(m.timeAt(tr, 7.5), 1.5, 1e-12); assert.equal(m.timeAt(tr, 99), 2);
});

test('NOAA blend: at a station waypoint the current is that station projected on the route', () => {
  const ev = m.parseNoaa(fixture('SFB1318_ev.json')), G = Object.assign(gridOf(ev.ev), {flood: ev.flood, ebb: ev.ebb});
  const pts = m.routePath('alameda', 'pittsburg'), st = {};
  for (const p of pts) if (p.sta) st[p.sta] = G;
  const M = m.buildModel({pts, quick: true, avg: 5, noaa: {st, lag: () => 0}});
  assert.ok(M.noaa);
  const k = Math.round(pts.find(p => p.name === 'Carquinez Bridge').d / M.ds), t = ev.ev[5][0] + 0.3;
  assert.equal(M.f[k], 0);
  near(m.uAt(M, k, t, 0), M.ca[k] * m.gridV(G, t), 1e-6);
  // between stations it is a blend of the two, bounded by them
  const k2 = k + 3, a = M.ca[k2] * m.gridV(G, t), b = M.cb[k2] * m.gridV(G, t), u = m.uAt(M, k2, t, 0);
  assert.ok(u >= Math.min(a, b) - 1e-6 && u <= Math.max(a, b) + 1e-6);
});

test('NOAA blend: a station with no data leaves its stretch marked interpolated', () => {
  const ev = m.parseNoaa(fixture('SFB1318_ev.json')), G = Object.assign(gridOf(ev.ev), {flood: ev.flood, ebb: ev.ebb});
  const pts = m.routePath('alameda', 'pittsburg'), st = {};
  for (const p of pts) if (p.sta && p.sta !== 'SFB1318/9') st[p.sta] = G;
  const M = m.buildModel({pts, quick: true, avg: 5, noaa: {st, lag: () => 0}});
  const k = Math.round(29 / M.ds);
  assert.equal(M.conf[k], 'i');
  assert.equal(M.conf[Math.round(10 / M.ds)], 'h');
});

// ---------- sun, time, moon ----------
test('isDST follows US rules (second Sunday of March to first Sunday of November)', () => {
  assert.equal(m.isDST(2026, 3, 7), false); assert.equal(m.isDST(2026, 3, 8), true);
  assert.equal(m.isDST(2026, 10, 31), true); assert.equal(m.isDST(2026, 11, 1), false);
  assert.equal(m.isDST(2026, 7, 1), true); assert.equal(m.isDST(2026, 1, 15), false);
});

test('sun: solstice sunrise and sunset near the Bay, with nautical twilight outside them', () => {
  const jun = m.dayInfo(2026, 6, 21), dec = m.dayInfo(2026, 12, 21);
  near(jun.rise, 5 + 48 / 60, 0.2, 'June sunrise'); near(jun.set, 20 + 35 / 60, 0.2, 'June sunset');
  near(dec.rise, 7 + 20 / 60, 0.2, 'Dec sunrise'); near(dec.set, 16 + 55 / 60, 0.2, 'Dec sunset');
  for (const d of [jun, dec]) {
    assert.ok(d.ndawn < d.rise && d.rise < d.noon && d.noon < d.set && d.set < d.ndusk);
    assert.ok(d.rise - d.ndawn > 0.8 && d.rise - d.ndawn < 1.4, 'twilight length ' + (d.rise - d.ndawn));
  }
  assert.equal(jun.off, 7); assert.equal(dec.off, 8);
});

test('dayInfo: keys, labels, t0 and month roll-over', () => {
  const d = m.dayInfo(2026, 12, 32);
  assert.equal(d.key, '2027-01-01'); assert.equal(d.long, 'Fri Jan 1');
  near(d.t0, tuOf(2027, 1, 1, 8), 1e-9, 'local midnight in UTC hours');
});

test('lightAt: sunrise and sunset windows are one twilight length wide; night otherwise in the dark', () => {
  const d = m.dayInfo(2026, 12, 16), tw = d.rise - d.ndawn;
  assert.equal(m.lightAt(d, d.rise - tw * 0.9), 'rise'); assert.equal(m.lightAt(d, d.rise + tw * 0.9), 'rise');
  assert.equal(m.lightAt(d, d.rise - tw * 1.2), 'night'); assert.equal(m.lightAt(d, 12), '');
  assert.equal(m.lightAt(d, d.set + 0.3), 'set'); assert.equal(m.lightAt(d, 23), 'night');
  assert.equal(m.lightAt(d, 24 + 12), '', 'next day noon'); assert.equal(m.lightAt(d, 24 + d.rise), 'rise');
});

test('moon: computed new and full moons agree with published 2026 times to within an hour', () => {
  const pub = [[true, tuOf(2026, 1, 3, 10, 3)], [false, tuOf(2026, 1, 18, 19, 52)]];
  for (const [full, tu] of pub) {
    const ev = m.moonEvents(tu - 24 * 10, tu + 24 * 10).filter(e => e.full === full).reduce((a, b) => Math.abs(a.tu - tu) < Math.abs(b.tu - tu) ? a : b);
    near(ev.tu, tu, 1, full ? 'full moon' : 'new moon');
  }
  near(m.moonAt(tuOf(2026, 1, 3, 10, 3)).p, 0.5, 0.01);
  assert.equal(m.moonName(m.moonAt(tuOf(2026, 1, 3, 10)).p), 'Full moon');
  near(m.moonAt(tuOf(2026, 1, 3, 10)).illum, 1, 0.01);
});

test('moonEvents are sorted and alternate between new and full', () => {
  const ev = m.moonEvents(0, 24 * 60);
  for (let i = 1; i < ev.length; i++) { assert.ok(ev[i].tu > ev[i - 1].tu); assert.notEqual(ev[i].full, ev[i - 1].full); }
});

// ---------- formatting ----------
test('formatters', () => {
  assert.equal(m.fmtT(25.5), '01:30 +1d'); assert.equal(m.fmtT(-1), '23:00 −1d'); assert.equal(m.fmtT(7.999), '08:00');
  assert.equal(m.fmtDur(7.5), '7h30'); assert.equal(m.fmtDur(0.99), '0h59');
  assert.equal(m.fmtKt(-1.23), '−1.2 kt'); assert.equal(m.fmtKt(0.001), '0.0 kt'); assert.equal(m.fmtKt(2), '+2.0 kt');
  assert.equal(m.fmtHMm(75), '+1:15'); assert.equal(m.fmtHMm(-5), '−0:05'); assert.equal(m.fmtHMm(0), '0:00'); assert.equal(m.fmtHMm(0.2, true), '—');
  assert.equal(m.fmtMin(0.5), '+30 min');
});
