// After the trip: a trip as sailed (a GPX track, or only the leaving and arrival times) against the saved plan.
// Pure functions, no DOM. Times are hours since EPOCH (UTC, "tu" as in model.js), distances nm, currents kt along the route.
//
// The difference in arrival is split into four parts that add up exactly:
//   leave     the difference in leaving time;
//   current   the planned boat speed on the route line, in the predicted current at the times the boat really was at
//             each point, against the same in the current at the planned times;
//   distance  the planned boat speed along the track as sailed, against the same along the route line;
//   speed     whatever is left: speed through the water, stops, and a current that differed from the prediction.
import {EPOCH, buildModel, transit, uAt, eventsToGrid, gridV, timeAt} from './model.js';
import {distNm} from './gpx.js';

export const toTu = t => ((typeof t === 'number' ? t : Date.parse(t)) - EPOCH) / 3.6e6;
export const toMs = tu => EPOCH + tu * 3.6e6;
const RAD = Math.PI / 180;
export const AREA = 0.5;     // nm round the start and the finish that count as being there
export const OFF = 0.25;     // nm from the route line that counts as having left the route
export const FAR = 1;        // nm from the route line beyond which the track is on another route
export const GAP = 5 / 60;   // h without a point that counts as a gap in the track
export const STOP = {win: 5 / 60, kt: 0.5, min: 10 / 60};   // a stop: 10 minutes or more under half a knot over the ground

// ---------- the plan ----------
// what is wrong with a trip file, in plain words, or null
export function planProblem(file) {
  if (!file || typeof file !== 'object' || file.format !== 'bay-delta-trip') return 'This is not a trip file from the planner.';
  const p = file.plan;
  if (!p || !Array.isArray(p.points) || p.points.length < 2 || !Array.isArray(p.trips) || !trips(p).length) return 'This trip has no saved plan in it. Open it in the planner, pick a candidate and save it again.';
  if (!p.points.every((q, i) => [q.lat, q.lon, q.d].every(Number.isFinite) && (!i || q.d >= p.points[i - 1].d))) return 'The route in this trip file is damaged.';
  return null;
}
export const trips = plan => (plan.trips || []).filter(t => t && Number.isFinite(Date.parse(t.leave)) && Date.parse(t.arrive) > Date.parse(t.leave));

// NOAA events saved with the plan -> the store buildModel() reads (as the planner builds it from its downloads)
export function planStore(plan) {
  const st = {}, lags = {};
  for (const [key, s] of Object.entries(plan.stations || {})) {
    const ev = (s.events || []).map(([t, v, k]) => [toTu(t), +v, k === 'slack' ? 0 : 1]).filter(e => Number.isFinite(e[0]) && Number.isFinite(e[1])).sort((a, b) => a[0] - b[0]).filter((e, i, a) => !i || e[0] - a[i - 1][0] > 1e-6);
    if (ev.length < 2) continue;
    const a = Math.floor(ev[0][0]), step = 1 / 60, t1 = ev[ev.length - 1][0], n = Math.ceil((t1 - a) / step) + 1;
    st[key] = {a, step, n, g: eventsToGrid(ev, a, n, step), flood: +s.flood, ebb: +s.ebb, t0: ev[0][0], t1};
  }
  return {st, lag(a, b, sgn) { const k = a + '>' + b + (sgn < 0 ? '-' : ''); if (!(k in lags)) lags[k] = savedLag(st[a], st[b], sgn); return lags[k]; }};
}
// How far station B runs behind A (h). stationLag() in model.js needs four days of predictions and a saved plan has
// about two, so this compares them over all the time that both have; otherwise the same.
export function savedLag(GA, GB, sgn) {
  const t0 = Math.max(GA.t0, GB.t0) + 3, t1 = Math.min(GA.t1, GB.t1) - 3;
  if (!(t1 - t0 >= 12)) return 0;
  let best = 0, bc = -2;
  for (let i = -30; i <= 30; i++) {
    let sab = 0, saa = 0, sbb = 0;
    for (let t = t0; t < t1; t += 0.1) { const a = gridV(GA, t), b = gridV(GB, t + i / 10); sab += a * b; saa += a * a; sbb += b * b; }
    const c = (sgn || 1) * sab / Math.sqrt(saa * sbb || 1);
    if (c > bc) { bc = c; best = i / 10; }
  }
  return Math.abs(best) > 2.9 || bc < 0.5 ? 0 : best;
}
// The model as it was when the plan was made. M.known: from when to when the saved predictions run (null: no current).
export function planModel(plan) {
  const noaa = plan.currents === 'noaa' ? planStore(plan) : null;
  const M = buildModel({...plan.cfg, pts: plan.points, noaa: noaa || undefined, still: plan.currents === 'none' || !!(plan.cfg || {}).still});
  if (noaa && !M.noaa) M.still = true;   // no station could be read: don't fall back on the made-up tide
  const used = M.noaa ? [...new Set(M.anchors.map(a => a.G))] : [];
  M.known = M.still ? null : used.length ? [Math.max(...used.map(g => g.t0)), Math.min(...used.map(g => g.t1))] : [-Infinity, Infinity];
  return M;
}
// one planned trip: when it is where. at(s): time at s nm along the route
export function plannedTrip(M, trip) {
  const leave = toTu(trip.leave), arrive = toTu(trip.arrive);
  const tr = Array.isArray(trip.track) && trip.track.length > 1 ? trip.track : transit(M, leave, 1, 0, true).tr;
  return {leave, arrive, tr, at: s => s >= M.L - 1e-9 ? arrive : leave + timeAt(tr, s)};
}
// the trip whose leaving time is nearest to the real one
export const nearestTrip = (plan, tu) => trips(plan).reduce((b, t) => !b || Math.abs(toTu(t.leave) - tu) < Math.abs(toTu(b.leave) - tu) ? t : b, null);

// ---------- the planned boat at one place and time ----------
const cell = (M, s) => Math.max(0, Math.min(M.n - 1, Math.round(s / M.ds)));
// planned speed through the water at s: v along its own heading, vmg along the route (slower where tacking is planned)
function water(M, s) {
  const acc = !M.accA ? null : s < M.a0 ? M.accA.start : M.a1 && s > M.L - M.a1 ? M.accA.finish : null;
  if (acc) { const v = M.accA.spd || 5; return {v, vmg: v, cur: !!acc.cur, skip: !!acc.ignore}; }
  const k = cell(M, s), vmg = M.vk[k]; return {v: Math.max(vmg, M.segInfo[M.seg[k]].v || vmg), vmg, cur: true, skip: false};
}
export function currentAt(M, s, t) { return water(M, s).cur ? uAt(M, cell(M, s), t, 0) : 0; }
const pace = (M, s, t) => { const w = water(M, s); return w.skip ? 0 : 1 / Math.max(0.2, w.vmg + (w.cur ? uAt(M, cell(M, s), t, 0) : 0)); };   // h per nm
// hours the planned boat needs from s0 to s1 along the route when it is at s at the time at(s)
function hours(M, s0, s1, at) {
  const n = Math.max(1, Math.ceil((s1 - s0) / 0.05)), h = (s1 - s0) / n; let sum = 0;
  for (let i = 0; i < n; i++) { const s = s0 + (i + 0.5) * h; sum += h * pace(M, s, at(s)); }
  return sum;
}
// speed over the ground of a boat with speed v through the water, on a track at an angle (cosine c) to a current u
const overGround = (v, u, c) => Math.max(0.2, u * c + Math.sqrt(Math.max(0, v * v - u * u * (1 - c * c))));

// ---------- the route line ----------
// every bend of the route with its distance s along it, in the plan's own distances
export function routeShape(points) {
  const out = [];
  points.forEach((p, i) => {
    const q = points[i + 1]; if (!q) { out.push({lat: p.lat, lon: p.lon, s: p.d}); return; }
    const line = (Array.isArray(p.line) && p.line.length > 1 ? p.line : [[p.lat, p.lon], [q.lat, q.lon]]).map(([lat, lon]) => ({lat, lon}));
    const len = [0]; for (let k = 1; k < line.length; k++) len.push(len[k - 1] + distNm(line[k - 1], line[k]));
    const tot = len[len.length - 1] || 1;
    line.slice(0, -1).forEach((a, k) => out.push({...a, s: p.d + (q.d - p.d) * len[k] / tot}));
  });
  return out;
}
export function pointAt(shape, s) {
  let i = 1; while (i < shape.length - 1 && shape[i].s < s) i++;
  const a = shape[i - 1], b = shape[i], f = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s || 1)));
  return {lat: a.lat + f * (b.lat - a.lat), lon: a.lon + f * (b.lon - a.lon)};
}
const flat = lat0 => { const k = 60.04, kx = k * Math.cos(lat0 * RAD); return p => [p.lon * kx, p.lat * k]; };
// the places on the route line that are nearest to a position, one per bend that comes near: [{s, off}], nearest first
export function projector(shape) {
  const f = flat(shape.reduce((a, p) => a + p.lat, 0) / shape.length), P = shape.map(f), D = [], S = [];
  return (pos, max = 8) => {
    const q = f(pos), n = P.length - 1, out = [];
    for (let i = 0; i < n; i++) {
      const a = P[i], dx = P[i + 1][0] - a[0], dy = P[i + 1][1] - a[1], L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2)) : 0;
      D[i] = Math.hypot(a[0] + t * dx - q[0], a[1] + t * dy - q[1]); S[i] = shape[i].s + t * (shape[i + 1].s - shape[i].s);
    }
    for (let i = 0; i < n; i++) if ((i === 0 || D[i] <= D[i - 1]) && (i === n - 1 || D[i] < D[i + 1])) out.push({s: S[i], off: D[i]});
    return out.sort((a, b) => a.off - b.off).slice(0, max);
  };
}

// Where along the route the boat was at each point of the track. Each point has a few candidate places on the line; the
// cheapest chain of them wins. Costs: being far from the line (per nm sailed), moving further along the route than the
// boat sailed (a jump to a stretch that only passes nearby), and going back. So a route that passes near itself, tacks
// and gaps don't confuse it. Returns [{t, lat, lon, s, off}], thinned to about one point per 0.02 nm or per minute.
export function matchTrack(fixes, shape) {
  const near = projector(shape), keep = [];
  let total = 0; for (let i = 1; i < fixes.length; i++) total += distNm(fixes[i - 1], fixes[i]);
  const step = Math.max(0.02, total / 4000);
  fixes.forEach((p, i) => { const q = keep[keep.length - 1]; if (!q || i === fixes.length - 1 || p.t - q.t > 1 / 60 || distNm(p, q) > step) keep.push(p); });
  const cand = [], back = []; let cost = [];
  keep.forEach((p, k) => {
    const c = near(p), g = k ? distNm(keep[k - 1], p) : 0, w = Math.max(g, 0.002);
    const next = [], from = [];
    c.forEach((x, j) => {
      let b = 0, bi = -1;
      if (k) { b = Infinity; cand[k - 1].forEach((y, i) => { const ds = x.s - y.s, v = cost[i] + 3 * Math.max(0, Math.abs(ds) - 1.05 * g - 0.005) + Math.max(0, -ds); if (v < b) { b = v; bi = i; } }); }
      next[j] = b + 2 * w * x.off; from[j] = bi;
    });
    cand.push(c); back.push(from); cost = next;
  });
  const out = []; let j = cost.indexOf(Math.min(...cost));
  for (let k = keep.length - 1; k >= 0; k--) { const c = cand[k][j]; out[k] = {t: keep[k].t, lat: keep[k].lat, lon: keep[k].lon, s: c.s, off: c.off}; j = back[k][j]; }
  return out;
}

// ---------- stops ----------
// Stretches of the track that hardly move: less than kt over the ground in every window of win hours, at least min
// hours long. A gap in the track counts too when the boat is still there after it.
export function slowRuns(fixes, {win, kt, min} = STOP) {
  const n = fixes.length, runs = []; let j = 0;
  const speed = (a, b) => distNm(fixes[a], fixes[b]) / Math.max(1e-6, fixes[b].t - fixes[a].t);
  for (let i = 0; i < n - 1; i++) {
    if (j <= i) j = i + 1;
    while (j < n - 1 && fixes[j].t - fixes[i].t < win) j++;
    if (fixes[j].t - fixes[i].t < win * 0.99) break;
    if (speed(i, j) >= kt) continue;
    const r = runs[runs.length - 1];
    if (r && (i <= r[1] || (fixes[i].t - fixes[r[1]].t < 2 / 60 && distNm(fixes[i], fixes[r[1]]) < 0.1))) r[1] = Math.max(r[1], j); else runs.push([i, j]);
  }
  return runs.map(([a, b]) => {   // the windows reach a little over the ends: cut the parts where the boat was still moving
    const on = i => { let k = i + 1; while (k < b && fixes[k].t - fixes[i].t < 0.01) k++; return k; }, before = i => { let k = i - 1; while (k > a && fixes[i].t - fixes[k].t < 0.01) k--; return k; };
    while (a < b - 1 && speed(a, on(a)) > 1.5) a++;
    while (b > a + 1 && speed(before(b), b) > 1.5) b--;
    const mid = k => { const v = fixes.slice(a, b + 1).map(p => p[k]).sort((x, y) => x - y); return v[v.length >> 1]; };
    return {i0: a, i1: b, t0: fixes[a].t, t1: fixes[b].t, lat: mid('lat'), lon: mid('lon')};
  }).filter(r => r.t1 - r.t0 >= min);
}

// ---------- reading a track against the route ----------
// A file can hold several trips (plotters export everything): pieces more than 6 h apart, the one nearest to the plan
export function pickOuting(fixes, plan) {
  const parts = []; fixes.forEach((p, i) => { if (!i || p.t - fixes[i - 1].t > 6) parts.push([]); parts[parts.length - 1].push(p); });
  if (parts.length < 2) return {fixes, of: parts.length};
  const T = trips(plan).map(t => [toTu(t.leave), toTu(t.arrive)]);
  const away = p => Math.min(...T.map(([a, b]) => Math.max(0, p[0].t - b, a - p[p.length - 1].t) - Math.min(1, Math.max(0, Math.min(b, p[p.length - 1].t) - Math.max(a, p[0].t))) - Math.min(p.length, 50) * 1e-4));
  return {fixes: parts.reduce((b, p) => away(p) < away(b) ? p : b), of: parts.length};
}
const REST = {win: 2 / 60, kt: 0.6, min: 2 / 60};
// When the boat left the start and reached the finish: the track may start at the dock long before leaving, go on in the
// marina afterwards, or start and end somewhere along the route (then leave or arrive is null).
// Returns {m, leave, arrive, s0, s1, t0, t1}: the part of the route s0–s1 that the track covers, and when.
export function readTrack(fixes, shape) {
  const m = matchTrack(fixes, shape), L = shape[shape.length - 1].s, A = shape[0], B = shape[shape.length - 1], n = fixes.length;
  const sAt = t => { let lo = 0, hi = m.length - 1; if (t <= m[0].t) return m[0].s; while (hi - lo > 1) { const k = (lo + hi) >> 1; if (m[k].t <= t) lo = k; else hi = k; } const a = m[lo], b = m[hi]; return a.s + Math.min(1, (t - a.t) / (b.t - a.t || 1)) * (b.s - a.s); };
  // the first stay (from, to) within AREA of a place, short absences ignored
  const visit = (P, from, ok) => {
    let i0 = from; while (i0 < n && !(distNm(fixes[i0], P) <= AREA && ok(i0))) i0++;
    if (i0 >= n) return null;
    let i1 = i0; for (let i = i0; i < n && fixes[i].t - fixes[i1].t <= 0.25; i++) if (distNm(fixes[i], P) <= AREA) i1 = i;
    return [i0, i1];
  };
  const closest = ([a, b], P) => { let k = a; for (let i = a; i <= b; i++) if (distNm(fixes[i], P) < distNm(fixes[k], P)) k = i; return k; };
  const rests = ([a, b]) => slowRuns(fixes.slice(a, b + 1), REST).map(r => ({...r, i0: r.i0 + a, i1: r.i1 + a}));
  const longest = R => R.reduce((x, r) => !x || r.t1 - r.t0 > x.t1 - x.t0 ? r : x, null);
  const reach = Math.min(1.5, L / 3);

  // leaving: the end of the longest rest at the start, if the track begins with one; else where the track begins
  const first = m.findIndex(p => p.off <= FAR), on = first < 0 ? null : m[first];
  let vA = visit(A, 0, i => sAt(fixes[i].t) <= reach), leave = null;
  if (!vA && on && on.s <= AREA && !first) vA = visit(fixes[0], 0, () => true);   // a berth just outside the area
  if (vA) {
    const r = longest(rests(vA).filter(r => r.t0 - fixes[0].t <= 5 / 60 || r.t1 - r.t0 >= 10 / 60));
    let i = vA[0]; while (i < vA[1] && distNm(fixes[i + 1], fixes[vA[0]]) < 0.015) i++;
    leave = r ? Math.max(r.t1, vA[0] ? -Infinity : fixes[i].t) : fixes[vA[0] ? closest(vA, A) : i].t;
  }
  // arriving: the start of the longest rest at the finish that lasts, else where the track ends, else the nearest point
  const after = leave == null ? 0 : Math.max(0, fixes.findIndex(p => p.t >= leave));
  let vB = visit(B, after, i => sAt(fixes[i].t) >= L - reach && fixes[i].t > (leave ?? -Infinity)), arrive = null;
  const end = m[m.length - 1];
  if (!vB && end.off <= FAR && end.s >= L - AREA && end.t > (leave ?? -Infinity)) { let i = n - 1; while (i > after && distNm(fixes[i - 1], fixes[n - 1]) <= AREA) i--; vB = [i, n - 1]; }
  if (vB) {
    const last = vB[1] === n - 1, r = longest(rests(vB).filter(r => r.t1 - r.t0 >= 10 / 60 || (last && r.i1 >= n - 2)));
    let i = n - 1; while (last && i > vB[0] && distNm(fixes[i - 1], fixes[n - 1]) < 0.015) i--;
    arrive = r ? (last && r.i1 >= n - 2 ? Math.min(r.t0, fixes[i].t) : r.t0) : fixes[last ? i : closest(vB, B)].t;
  }
  return {...span(m, leave, arrive, L), sAt};
}
// the part of the route that the matched track covers between leaving and arriving (either may be null: not in the track)
export function span(m, leave, arrive, L) {
  const inside = m.filter(p => p.off <= FAR && (leave == null || p.t >= leave) && (arrive == null || p.t <= arrive));
  const a = inside[0], top = inside.reduce((x, p) => !x || p.s > x.s + 1e-6 ? p : x, null);
  return {m, leave, arrive, s0: leave != null ? 0 : a ? a.s : 0, s1: arrive != null ? L : top ? top.s : 0, t0: leave ?? (a ? a.t : null), t1: arrive ?? (top ? top.t : null)};
}

// Does the track belong to this plan? Returns null, or {id, text}: other-route, reverse, no-overlap
export function misfit(r, L) {
  const m = r.m; let sailed = 0, on = 0, fwd = 0, bwd = 0;
  for (let i = 1; i < m.length; i++) {
    if ((r.leave != null && m[i].t <= r.leave) || (r.arrive != null && m[i].t > r.arrive)) continue;
    const g = distNm(m[i - 1], m[i]), ds = m[i].s - m[i - 1].s; sailed += g;
    if (m[i].off <= FAR && m[i - 1].off <= FAR) { on += g; if (ds > 0) fwd += ds; else bwd -= ds; }
  }
  if (r.leave == null || r.arrive == null) {   // look at the whole track for the direction
    let f = 0, b = 0; for (let i = 1; i < m.length; i++) if (m[i].off <= FAR && m[i - 1].off <= FAR) { const ds = m[i].s - m[i - 1].s; if (ds > 0) f += ds; else b -= ds; }
    if (b > 2 * f && b > 0.15 * L) return {id: 'reverse', text: 'This track was sailed the other way: from the finish of the plan to its start.'};
  }
  const cover = (r.s1 - r.s0) / L;
  if (!(sailed > 0) || on < 0.5 * sailed || cover < 0.1) return {id: 'other-route', text: `This track is on another route: ${sailed > 0 ? Math.round(100 * on / sailed) : 0}% of it lies within ${FAR} nm of the planned route, and it covers ${Math.max(0, Math.round(100 * cover))}% of that route.`};
  return null;
}

// ---------- the track in numbers ----------
// the points that matter of a track, noise under tol nm left out (Douglas–Peucker): indices
export function simplify(fixes, tol = 0.015) {
  if (fixes.length < 3) return fixes.map((_, i) => i);
  const P = fixes.map(flat(fixes[0].lat)), keep = new Uint8Array(P.length), todo = [[0, P.length - 1]]; keep[0] = keep[P.length - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], L2 = dx * dx + dy * dy; let far = -1, d2 = tol * tol;
    for (let i = a + 1; i < b; i++) {
      const t = L2 ? Math.max(0, Math.min(1, ((P[i][0] - P[a][0]) * dx + (P[i][1] - P[a][1]) * dy) / L2)) : 0;
      const e = (P[a][0] + t * dx - P[i][0]) ** 2 + (P[a][1] + t * dy - P[i][1]) ** 2; if (e > d2) { d2 = e; far = i; }
    }
    if (far > 0) { keep[far] = 1; todo.push([a, far], [far, b]); }
  }
  const out = []; keep.forEach((k, i) => { if (k) out.push(i); }); return out;
}
// The track as sailed between t0 and t1 in small steps: [{nm, t, s, c, gap}], c = cosine of the angle between the
// boat's track and the route there. Stops are taken out, noise is smoothed, and over a gap the boat is assumed to have
// kept to the route when the straight line is shorter.
export function sailedSteps(fixes, r, shape, stops) {
  const all = fixes.filter(p => p.t >= r.t0 && p.t <= r.t1 && !stops.some(x => p.t > x.t0 && p.t < x.t1)), F = [];
  all.forEach((p, i) => { const q = F[F.length - 1]; if (!q || i === all.length - 1 || p.t - q.t >= 4 / 3600 || stops.some(x => p.t === x.t0 || p.t === x.t1)) F.push(p); });
  const loss = smoothingLoss(F, r, shape), cuts = [0]; for (let i = 1; i < F.length; i++) if (F[i].t - F[i - 1].t > GAP) cuts.push(i - 1, i); cuts.push(F.length - 1);
  const steps = [];
  for (let c = 1; c < cuts.length; c++) {
    const a0 = cuts[c - 1], b0 = cuts[c]; if (b0 <= a0) continue;
    const idx = simplify(F.slice(a0, b0 + 1)).map(i => i + a0);
    for (let k = 1; k < idx.length; k++) {
      const a = idx[k - 1], b = idx[k], G = distNm(F[a], F[b]), sa = r.sAt(F[a].t), sb = r.sAt(F[b].t), f = flat(F[a].lat);
      const isGap = b === a + 1 && F[b].t - F[a].t > GAP && !stops.some(x => x.t0 <= F[a].t && x.t1 >= F[b].t);
      if (!G && !isGap) continue;
      const pa = f(F[a]), pb = f(F[b]), ux = (pb[0] - pa[0]) / (G || 1), uy = (pb[1] - pa[1]) / (G || 1);
      // the way the route runs here: from sa to sb along it, or its local direction where the boat makes no headway
      const lo = Math.min(sa, sb), hi = Math.max(sa, sb), w = hi - lo > 0.05 ? 0 : 0.05, ra = f(pointAt(shape, lo - w)), rb = f(pointAt(shape, hi + w)), rl = Math.hypot(rb[0] - ra[0], rb[1] - ra[1]) || 1;
      const cos = Math.max(-1, Math.min(1, ((rb[0] - ra[0]) * ux + (rb[1] - ra[1]) * uy) / rl));
      if (isGap) {
        const nm = Math.max(G, Math.abs(sb - sa)), n = Math.max(1, Math.ceil(nm / 0.1));
        for (let i = 0; i < n; i++) { const x = (i + 0.5) / n; steps.push({nm: nm / n, t: F[a].t + x * (F[b].t - F[a].t), s: sa + x * (sb - sa), c: G >= Math.abs(sb - sa) ? cos : Math.sign(sb - sa) || 1, gap: true}); }
        continue;
      }
      let done = 0;
      for (let i = a + 1; i <= b; i++) {
        const q = f(F[i]), x = i === b ? G : Math.max(done, Math.min(G, (q[0] - pa[0]) * ux + (q[1] - pa[1]) * uy));
        if (x > done) { const t = (F[i - 1].t + F[i].t) / 2; steps.push({nm: (x - done) * loss, t, s: r.sAt(t), c: cos, gap: false}); done = x; }
      }
    }
  }
  return steps;
}
// Points some way apart, and the smoothing, cut a little off every bend. The route line is measured the same way, through
// the places where the boat was at the points of the track, and the track is scaled by what the line lost: a track along
// the line comes out exactly as long as the route.
export function smoothingLoss(F, r, shape) {
  let s = r.s0, nm = 0, along = 0, line = [], from = s, last = null;
  const close = () => { if (line.length > 2) { const idx = simplify(line); for (let k = 1; k < idx.length; k++) nm += distNm(line[idx[k - 1]], line[idx[k]]); along += s - from; } line = []; };
  for (const p of F) {
    if (last && p.t - last.t > GAP) close();
    const x = Math.min(r.s1, r.sAt(p.t)); if (!line.length || x > s + 1e-4) { s = Math.max(s, x); if (!line.length) from = s; line.push(pointAt(shape, s)); }
    last = p;
  }
  close(); return nm > 0 ? Math.max(1, Math.min(1.05, along / nm)) : 1;
}
// hours the planned boat needs along those steps, at k times its planned speed through the water
const stepHours = (M, steps, k = 1) => steps.reduce((a, x) => { const w = water(M, x.s); return a + (w.skip ? 0 : x.nm / overGround(k * w.v, w.cur ? uAt(M, cell(M, x.s), x.t, 0) : 0, x.c)); }, 0);

// when the boat first got to each point of the route: [[t, s]] with both increasing
export function progress(r) {
  const P = [[r.t0, r.s0]]; let top = r.s0;
  for (const p of r.m) if (p.t > r.t0 && p.t < r.t1 && p.off <= 2 * FAR && p.s > top + 1e-4 && p.s < r.s1 - 1e-4) { P.push([p.t, p.s]); top = p.s; }
  P.push([r.t1, r.s1]); return P;
}
const when = P => s => {
  let lo = 0, hi = P.length - 1; if (s <= P[0][1]) return P[0][0]; if (s >= P[hi][1]) return P[hi][0];
  while (hi - lo > 1) { const k = (lo + hi) >> 1; if (P[k][1] < s) lo = k; else hi = k; }
  return P[lo][0] + (s - P[lo][1]) / (P[hi][1] - P[lo][1] || 1) * (P[hi][0] - P[lo][0]);
};
// "near X" within half a mile of a waypoint, else "between X and Y"
export function placeOf(points, s) {
  let i = 0; points.forEach((p, k) => { if (Math.abs(p.d - s) < Math.abs(points[i].d - s)) i = k; });
  if (Math.abs(points[i].d - s) <= 0.5) return 'near ' + points[i].name;
  const k = Math.max(1, points.findIndex(p => p.d > s)); return `between ${points[k - 1].name} and ${points[k].name}`;
}

// ---------- the comparison ----------
// whole minutes that still add up: the leaving part and the total are differences of clock times rounded to the minute,
// the last part takes the rounding
export function wholeMinutes(diff, parts) {
  const out = parts.map(p => ({...p, whole: p.min == null ? null : Math.round(p.min) + 0})), rest = out[out.length - 1];
  rest.whole = diff - out.slice(0, -1).reduce((a, p) => a + (p.whole || 0), 0);
  return out;
}
const minuteOf = tu => Math.round(toMs(tu) / 6e4);

// Compare one planned trip with what happened. actual: {fixes, read} from a track (readTrack), or {leave, arrive} (tu).
// All minutes: later or slower than planned is positive.
export function compare(plan, M, trip, actual) {
  const pts = plan.points, L = M.L, P = plannedTrip(M, trip), track = !!actual.fixes, shape = routeShape(pts);
  let r = track ? actual.read : {s0: 0, s1: L, t0: actual.leave, t1: actual.arrive, leave: actual.leave, arrive: actual.arrive, m: []};
  // the plan leaves out a route access segment ("ignore the default"): it starts or ends at the route
  const cut0 = M.accA && M.accA.start && M.accA.start.ignore && !M.dw0 ? M.a0 : 0, cut1 = M.accA && M.accA.finish && M.accA.finish.ignore && !M.dw1 ? L - M.a1 : L;
  let at, steps = null, stops = [], off = [];
  if (track) {
    at = when(progress(r));
    if ((cut0 > r.s0 || cut1 < r.s1) && cut1 > cut0) { const t0 = cut0 > r.s0 ? at(cut0) : r.t0, t1 = cut1 < r.s1 ? at(cut1) : r.t1; r = {...r, s0: Math.max(r.s0, cut0), s1: Math.min(r.s1, cut1), t0, t1}; at = when(progress(r)); }
    stops = slowRuns(actual.fixes.filter(p => p.t >= r.t0 && p.t <= r.t1));
    steps = sailedSteps(actual.fixes, r, shape, stops);
  }
  const dur = r.t1 - r.t0, s0 = r.s0, s1 = r.s1;
  if (!track) {   // only the times: as if the whole route was sailed at one speed that fits them
    let lo = 0.1, hi = 8; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (transit(M, r.t0, mid).T > dur) lo = mid; else hi = mid; }
    const tr = transit(M, r.t0, hi, 0, true).tr, k = dur / (tr[tr.length - 1][0] || 1); at = s => r.t0 + k * timeAt(tr, s);
  }
  const p0 = s0 > cut0 + 1e-6 ? P.at(s0) : P.leave, p1 = s1 < cut1 - 1e-6 ? P.at(s1) : P.arrive;
  const known = !!M.known && r.t0 >= M.known[0] && r.t1 <= M.known[1] && P.leave >= M.known[0] && P.arrive <= M.known[1];
  const H = known || M.still ? M : {...M, still: true};   // outside the saved predictions: no current rather than a wrong one
  const planned = hours(H, s0, s1, P.at), met = hours(H, s0, s1, at), sailed = track ? stepHours(H, steps) : null;
  const leaveMin = (r.t0 - p0) * 60, total = (r.t1 - p1) * 60;
  const current = known ? (met - planned) * 60 : null, distance = track ? (sailed - met) * 60 : null;
  const speed = total - leaveMin - (current || 0) - (distance || 0);
  const diff = minuteOf(r.t1) - minuteOf(p1), leaveWhole = minuteOf(r.t0) - minuteOf(p0);
  const parts = wholeMinutes(diff, [{id: 'leave', min: leaveMin}, {id: 'current', min: current}, {id: 'distance', min: distance}, {id: 'speed', min: speed}]);
  parts[0].whole = leaveWhole; parts[3].whole = diff - leaveWhole - (parts[1].whole || 0) - (parts[2].whole || 0);

  // speed through the water while moving: the planned speed times the factor that explains the time under way
  let boat = null; const stopped = stops.reduce((a, x) => a + x.t1 - x.t0, 0);
  if (track && steps.length) {
    const fixed = (s0 <= cut0 + 1e-6 ? M.dw0 : 0) + (s1 >= cut1 - 1e-6 ? M.dw1 : 0), moving = Math.max(0.01, dur - stopped - (fixed || 0));
    let lo = 0.1, hi = 8; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (stepHours(H, steps, mid) > moving) lo = mid; else hi = mid; }
    const nm = steps.reduce((a, x) => a + x.nm, 0), v = steps.reduce((a, x) => a + x.nm * water(M, x.s).v, 0) / nm;
    boat = {ratio: hi, plan: v, act: v * hi, ground: nm / moving};
  }
  // along the way
  const inGap = t => track && gaps(actual.fixes, r).some(([a, b]) => t > a && t < b);
  const waypoints = pts.filter((p, i) => p.d >= cut0 - 1e-6 && p.d <= cut1 + 1e-6 && (!i || p.d > pts[i - 1].d + 1e-6)).map(p => {
    const has = track ? p.d >= s0 - 0.02 && p.d <= s1 + 0.02 : p.d <= 1e-6 || p.d >= L - 1e-6;
    const pl = p.d >= cut1 - 1e-6 ? P.arrive : p.d <= cut0 + 1e-6 ? P.leave : P.at(p.d), t = has ? at(p.d) : null;
    return {name: p.name, d: p.d, plan: pl, act: t, diff: t == null ? null : minuteOf(t) - minuteOf(pl), gap: t != null && inGap(t)};
  });
  const n = Math.max(20, Math.min(600, Math.ceil((s1 - s0) / 0.05))), series = [];
  for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n, a = at(s), p = i === n ? p1 : i ? P.at(s) : p0; series.push({s, late: (a - p) * 60, t: a, planT: p, met: known ? currentAt(M, Math.min(s, L - 1e-6), a) : null, plan: M.known ? currentAt(M, Math.min(s, L - 1e-6), p) : null}); }
  const mean = k => known ? series.reduce((a, x) => a + x[k], 0) / series.length : null;
  if (track) {
    off = offRoute(r, pts);
    stops = stops.map(x => { const s = r.sAt((x.t0 + x.t1) / 2), q = r.m.reduce((b, p) => Math.abs(p.t - x.t0) < Math.abs(b.t - x.t0) ? p : b); return {t0: x.t0, t1: x.t1, min: minuteOf(x.t1) - minuteOf(x.t0), lat: x.lat, lon: x.lon, s, off: q.off, place: placeOf(pts, s)}; });
  }
  return {kind: track ? 'track' : 'times', trip, whole: s0 <= cut0 + 1e-6 && s1 >= cut1 - 1e-6, cut: [cut0, cut1], from: {s: s0, place: placeOf(pts, s0)}, to: {s: s1, place: placeOf(pts, s1)},
    leave: {plan: p0, act: r.t0, known: r.leave != null}, arrive: {plan: p1, act: r.t1, known: r.arrive != null}, total, diff, parts, known, still: !M.known,
    nm: {route: s1 - s0, sailed: track ? steps.reduce((a, x) => a + x.nm, 0) : null}, boat, mean: {plan: mean('plan'), met: mean('met')}, waypoints, series, stops, stopped: stopped * 60, off,
    gaps: track ? gaps(actual.fixes, r).filter(([a, b]) => !stops.some(x => x.t0 <= a && x.t1 >= b)).map(([a, b]) => ({t0: a, t1: b, min: Math.round((b - a) * 60), from: placeOf(pts, r.sAt(a)), to: placeOf(pts, r.sAt(b))})) : []};
}
const gaps = (fixes, r) => { const out = []; for (let i = 1; i < fixes.length; i++) if (fixes[i].t - fixes[i - 1].t > GAP && fixes[i].t > r.t0 && fixes[i - 1].t < r.t1) out.push([fixes[i - 1].t, fixes[i].t]); return out; };
// where the boat left the route: stretches more than OFF from the line, of 3 minutes or more
export function offRoute(r, points) {
  const runs = []; let run = null;
  for (const p of r.m) {
    if (p.t < r.t0 || p.t > r.t1) continue;
    if (p.off > OFF) { if (!run) runs.push(run = {t0: p.t, t1: p.t, s0: p.s, s1: p.s, max: p}); run.t1 = p.t; run.s1 = p.s; if (p.off > run.max.off) run.max = p; } else run = null;
  }
  return runs.filter(x => x.t1 - x.t0 >= 0.05).map(x => ({t0: x.t0, t1: x.t1, s0: x.s0, s1: x.s1, off: x.max.off, lat: x.max.lat, lon: x.max.lon, place: placeOf(points, x.max.s)}));
}

// Everything for a page: the plan's file and what happened in, a comparison and messages out.
// what: {points} (readGpx) or {leave, arrive} (tu); over: {leave, arrive} (tu) set by the user on top of a track; pick: index in trips(plan)
export function analyse(plan, what, {over = {}, pick = null, clean = null} = {}) {
  const M = planModel(plan), all = trips(plan), notes = [], L = M.L;
  const say = (level, id, text) => notes.push({level, id, text});
  const out = {M, notes, comparison: null, read: null, fixes: null, trip: null, trips: all};
  let actual;
  if (what.points) {
    const c = clean(what.points); let {fixes} = c; out.dropped = c.dropped;
    fixes = fixes.map(p => ({t: toTu(p.t), lat: p.lat, lon: p.lon}));
    if (fixes.length < 2) { say('stop', 'no-times', c.dropped.noTime ? 'The points in this track have no times, so it can only be drawn on the map. Type the leaving and arrival times instead.' : 'This track has too few points to compare.'); return out; }
    const o = pickOuting(fixes, plan); fixes = o.fixes; out.fixes = fixes;
    if (o.of > 1) say('info', 'several', `The file holds ${o.of} trips. The one nearest to the plan is used.`);
    if (fixes.length < 2) { say('stop', 'no-times', 'This track has too few points to compare.'); return out; }
    const shape = routeShape(plan.points); let r = readTrack(fixes, shape);
    if (over.leave != null || over.arrive != null) r = {...span(r.m, over.leave ?? r.leave, over.arrive ?? r.arrive, L), sAt: r.sAt};
    out.read = r;
    const bad = misfit(r, L); if (bad) { say('stop', bad.id, bad.text); return out; }
    actual = {fixes, read: r};
    if (!(r.t1 > r.t0)) { say('stop', 'order', 'The arrival is not after the leaving time.'); return out; }
  } else {
    if (!(what.arrive > what.leave)) { say('stop', 'order', 'The arrival has to be after the leaving time.'); return out; }
    if (what.arrive - what.leave > 48) { say('stop', 'order', 'These times are more than two days apart. Check the dates.'); return out; }
    actual = {leave: what.leave, arrive: what.arrive};
  }
  const t0 = what.points ? actual.read.t0 : actual.leave, s0 = what.points ? actual.read.s0 : 0;
  // the nearest candidate in time, measured where the track starts
  const lateBy = t => t0 - (s0 > 0 ? plannedTrip(M, t).at(s0) : toTu(t.leave));
  const trip = all[pick] || all.reduce((b, t) => !b || Math.abs(lateBy(t)) < Math.abs(lateBy(b)) ? t : b, null);
  out.trip = trip;
  const away = lateBy(trip), days = Math.abs(away) / 24;
  if (Math.abs(away) > 12) {
    const far = Math.abs(away) > 36, text = `This is from another day: it starts ${days < 1.5 ? Math.round(Math.abs(away)) + ' hours' : Math.round(days) + ' days'} ${away > 0 ? 'after' : 'before'} the ${all.length > 1 ? 'nearest planned trip' : 'planned trip'}.`;
    say(far ? 'stop' : 'warn', 'other-day', text); if (far) return out;
  }
  const c = compare(plan, M, trip, actual); out.comparison = c;
  if (!c.whole) say('warn', 'part', `The track covers only part of the trip: from ${c.from.place.replace(/^near /, '')} to ${c.to.place.replace(/^near /, '')} (${c.nm.route.toFixed(1)} of ${(c.cut[1] - c.cut[0]).toFixed(1)} nm). Only that part is compared.`);
  if (!c.known && !c.still) say('warn', 'no-prediction', 'Part of the trip is outside the predictions saved with the plan, so the effect of the current can\'t be told apart. It is in the last part.');
  if (c.still) say('info', 'no-current', 'The plan was made without current, so the effect of the current can\'t be told apart. It is in the last part.');
  return out;
}
