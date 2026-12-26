// A made-up boat for the after-trip tests and the example: makes a plan file from the route network, then sails it
// with known differences (left late, slower, a detour, a stop) and writes down the track.
import {buildModel, transit, withSynth, uAt} from '../../src/model.js';
import {attachPlaces, routeLine, routeFromNetwork, edgeLine, isAccess} from '../../src/network.js';
import {distNm} from '../../src/gpx.js';
import {routeShape, pointAt, projector, toMs, toTu} from '../../src/aftertrip.js';

const iso = tu => new Date(Math.round(toMs(tu) / 1000) * 1000).toISOString().replace('.000Z', 'Z');
const r = (x, n) => +x.toFixed(n);

// route points as the planner gives them to buildModel() (pathFor in mockups/planner-v2.html)
export function networkPoints(rawNet, places, from, to, prefs = {}) {
  const net = attachPlaces(rawNet, places).net, rl = routeLine(net, from, to, prefs), rp = routeFromNetwork(net, from, to, prefs);
  rp.forEach((p, i) => { const part = rl.parts[i]; if (!part) return; let l = edgeLine(net, part.e); if (part.reversed) l = l.slice().reverse(); p.line = l; p.access = isAccess(net, part.e); });
  return withSynth(rp);
}
// a trip file with a plan in it, in the format of the planner. leaves: ISO times, one per candidate
export function makePlan(points, leaves, {cfg = {}, currents = 'synthetic', stations, meta = {}, route = {}, step = 0.05} = {}, model = null) {
  const c = {quick: true, motor: false, src: 'avg', avg: 5.5, tack: 90, gybe: 40, wdir: 270, wspd: 15, access: {spd: 5, start: {cur: true, user: false, extra: 0, ignore: false}, finish: {cur: true, user: false, extra: 0, ignore: false}}, ...cfg};
  const M = model || buildModel({...c, pts: points, still: currents === 'none'});
  const trips = leaves.map((leave, i) => {
    const t0 = toTu(leave), tr = transit(M, t0, 1, 0, true), fast = transit(M, t0, 1.1).T, slow = transit(M, t0, 0.9).T;
    const track = tr.tr.filter((x, k, a) => k === a.length - 1 || k % Math.max(1, Math.round(step / 0.05)) === 0).map(x => [r(x[0], 4), r(x[1], 3), r(x[2], 2)]);
    return {candidate: i, leave: iso(t0), arrive: iso(t0 + tr.T), spread: {of: 'arrive', from: iso(t0 + fast), to: iso(t0 + slow)}, track};
  });
  return {format: 'bay-delta-trip', version: 1, meta: {name: '', description: '', notes: '', created: leaves[0], modified: leaves[0], ...meta}, route,
    candidates: leaves.map((l, i) => ({day: l.slice(0, 10), hour: 0, shown: true, ref: i === 0, slot: i})),
    plan: {saved: leaves[0], currents, cfg: c, points, stations: stations || {}, trips}};
}

// a repeatable random number between -1 and 1
export function random(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; }; }

// Sail the plan's route from `leave` (tu). slower: 0.08 = 8% less speed through the water; detours: [{s0, s1, extra, side}]
// leave the route at s0 and come back at s1, sailing `extra` nm more; stops: [{s, min}]; dock: minutes recorded before
// leaving and after arriving; every: seconds between points; noise: metres. Returns {points: [{t (ms), lat, lon}], arrive (tu), nm}.
export function sail(M, points, {leave, slower = 0, detours = [], stops = [], dock = [0, 0], every = 30, noise = 0, seed = 1} = {}) {
  const shape = routeShape(points), near = projector(shape), L = M.L;
  // the line sailed: the route, with the detours in it
  let path = shape.map(p => ({...p}));
  for (const d of detours) {
    const a = pointAt(shape, d.s0), b = pointAt(shape, d.s1), c = distNm(a, b), h = Math.sqrt(Math.max(0, ((d.s1 - d.s0 + d.extra) / 2) ** 2 - (c / 2) ** 2)), kx = Math.cos(a.lat * Math.PI / 180);
    const dx = (b.lon - a.lon) * kx, dy = b.lat - a.lat, n = Math.hypot(dx, dy), side = d.side || 1;
    const top = {lat: (a.lat + b.lat) / 2 + side * dx / n * h / 60.04, lon: (a.lon + b.lon) / 2 - side * dy / n * h / 60.04 / kx};
    path = [...path.filter(p => p.s < d.s0), {...a, s: d.s0}, {...top, s: null}, {...b, s: d.s1}, ...path.filter(p => p.s > d.s1)];
  }
  const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + distNm(path[i - 1], path[i]));
  const total = cum[cum.length - 1], at = g => { let i = 1; while (i < path.length - 1 && cum[i] < g) i++; const a = path[i - 1], b = path[i], f = (g - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return {i, lat: a.lat + f * (b.lat - a.lat), lon: a.lon + f * (b.lon - a.lon), s: a.s != null && b.s != null ? a.s + f * (b.s - a.s) : null}; };
  const rnd = random(seed), dt = Math.min(5, every) / 3600, out = [];
  // GPS noise wanders: a slow part and a quick part
  let wx = 0, wy = 0; const put = (t, p) => { wx = 0.9 * wx + 0.4 * rnd(); wy = 0.9 * wy + 0.4 * rnd(); const k = noise / 1852 / 60, q = [wx + 0.4 * rnd(), wy + 0.4 * rnd()]; out.push({t: Math.round(toMs(t) / 1000) * 1000, lat: p.lat + q[0] * k, lon: p.lon + q[1] * k / 0.79}); };
  const tick = every / 3600; let next = leave - dock[0] / 60, t = leave + (M.dw0 || 0), g = 0, last = 0;
  const wait = (until, p) => { while (next < until - 1e-9) { put(next, p); next += tick; } };
  wait(t, path[0]);
  const todo = stops.slice().sort((a, b) => a.s - b.s);
  while (g < total - 1e-9) {
    const p = at(g); let s = p.s;
    if (s == null) { const c = near(p).filter(x => x.s >= last - 0.3 && x.s <= last + 1.5); s = c.length ? c[0].s : last; }
    last = Math.max(last, s);
    if (todo.length && s >= todo[0].s) { const x = todo.shift(); wait(t + x.min / 60, p); t += x.min / 60; continue; }
    const acc = !M.accA ? null : s < M.a0 ? M.accA.start : M.a1 && s > L - M.a1 ? M.accA.finish : null;
    const k = Math.min(M.n - 1, Math.round(s / M.ds)), v = (acc ? M.accA.spd || 5 : M.segInfo[M.seg[k]].v) * (1 - slower), u = acc && !acc.cur ? 0 : uAt(M, k, t, 0);
    const A = path[p.i - 1], B = path[p.i], ra = pointAt(shape, Math.max(0, s - 0.03)), rb = pointAt(shape, Math.min(L, s + 0.03)), kx = Math.cos(p.lat * Math.PI / 180);
    const ax = (B.lon - A.lon) * kx, ay = B.lat - A.lat, bx = (rb.lon - ra.lon) * kx, by = rb.lat - ra.lat, c = A.s != null && B.s != null ? 1 : (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
    const sog = Math.max(0.2, u * c + Math.sqrt(Math.max(0, v * v - u * u * (1 - c * c)))), d = Math.min(total - g, sog * dt), h = d / sog;
    while (next <= t + h) { put(next, at(g + sog * (next - t))); next += tick; }
    g += d; t += h;
  }
  const arrive = t + (M.dw1 || 0);
  wait(arrive, path[path.length - 1]); put(arrive, path[path.length - 1]); next = Math.max(next, arrive + tick); wait(arrive + dock[1] / 60, path[path.length - 1]);
  return {points: out, arrive, nm: total};
}
export const toGpx = (points, name = 'Track', creator = 'made up') => `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="${creator}" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${name}</name><trkseg>\n` +
  points.map(p => `<trkpt lat="${p.lat.toFixed(5)}" lon="${p.lon.toFixed(5)}"><time>${new Date(p.t).toISOString().replace('.000Z', 'Z')}</time></trkpt>`).join('\n') + '\n</trkseg></trk>\n</gpx>\n';
