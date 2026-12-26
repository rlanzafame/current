// Arrival odds ("Stage 2" in the design notes): how likely a trip is to arrive by a given time. Pure functions, no DOM.
//
// A trip is sailed many times (RUNS). Each run changes a few things a little: the boat's speed, when it really leaves,
// the timing and strength of the current and, when boat speed comes from a polar, the wind. The arrival times of all
// the runs then give the chances. Design: research/STAGE2_MONTE_CARLO.md.
//
// - The trip model is an argument (`model`: the exports of src/model.js, or the planner's inlined copy), so the odds
//   and the single prediction always use the same code and the same tide table.
// - draws() makes the random numbers once per route, from a fixed seed. Every candidate uses the same ones, so
//   differences between candidates come from the tide, and the numbers don't change from one look to the next.
// - vary() scales those draws to the spreads asked for (a "spec"). With every spread at zero, each run is exactly
//   today's single predicted trip.
// Times are hours; sorted arrival times ("arr") are on the same clock as the departure given.

export const RUNS = 1000, SEED = 20261225;
// Spreads the user doesn't set (one standard deviation): strength of the current; and with a polar, boat speed
// compared with the polar, wind direction (degrees) and wind speed.
export const STRENGTH = 0.12, POLAR_SPEED = 0.10, WIND_DIR = 20, WIND_SPD = 0.25;
// How much of each spread (as variance) is shared by the whole trip. The rest varies along the way: boat speed over about
// WANDER_H hours, current timing from station to station, wind from segment to segment.
export const SHARED = {speed: 0.8, timing: 0.7, wind: 0.8};
export const WANDER_H = 1, NEIGHBOUR_NM = 10;   // current strength: stations NEIGHBOUR_NM apart still vary partly together
const STEP = 0.25, HOURS = 48;                  // the slow change of boat speed: one value per STEP h; trips stop at 48 h

export const NONE = {speed: 0, early: 0, late: 0, timing: 0, strength: 0, windDir: 0, windSpd: 0};
export const SOURCES = {speed: ['speed'], slip: ['early', 'late'], timing: ['timing'], strength: ['strength'], wind: ['windDir', 'windSpd']};
const isZero = spec => Object.keys(NONE).every(k => !(spec[k] > 0));

// ---------- random numbers ----------
// small seeded generator (mulberry32); numbers strictly between 0 and 1
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
}
// standard normal value with a share u of the distribution below it (Acklam's approximation, good to 1e-9)
export function normal(u) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
    b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
    c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
    d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = q => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (u < 0.02425) return tail(Math.sqrt(-2 * Math.log(u)));
  if (u > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - u)));
  const q = u - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
// n numbers spread evenly over 0 to 1, one in each n-th, in random order: steadier odds than plain random numbers
export function evenly(n, rand) {
  const u = new Float64Array(n);
  for (let i = 0; i < n; i++) u[i] = (i + rand()) / n;
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), t = u[i]; u[i] = u[j]; u[j] = t; }
  return u;
}
// The random numbers of all runs for one route (M: its knots and segments). Each kind has its own stream, so a longer
// route doesn't change the others.
export function draws(M, runs = RUNS, seed = SEED) {
  let stream = 0;
  const next = () => rng(Math.imul(seed, 31) + 7919 * ++stream), norm = () => evenly(runs, next()).map(normal);
  const D = {runs, seed, speed: norm(), slip: evenly(runs, next()), timing: norm(), windDir: norm(), windSpd: norm()};
  // boat speed along the way: each value keeps part of the one before (memory about WANDER_H)
  const W = Math.ceil(HOURS / STEP), keep = Math.exp(-STEP / WANDER_H), fresh = Math.sqrt(1 - keep * keep), r = next();
  D.wander = new Float64Array(runs * W); D.W = W;
  for (let i = 0; i < runs; i++) for (let w = 0, x = 0; w < W; w++) { x = w ? keep * x + fresh * normal(r()) : normal(r()); D.wander[i * W + w] = x; }
  // per knot (station): its own part of the timing, and the strength, which neighbours share
  stream = 100; D.knotTiming = M.knots.map(norm);
  stream = 1100; D.knotStrength = M.knots.map(norm);
  for (let k = 1; k < M.knots.length; k++) {
    const tie = Math.exp(-Math.abs(M.knots[k].d - M.knots[k - 1].d) / NEIGHBOUR_NM), own = Math.sqrt(1 - tie * tie), a = D.knotStrength[k - 1], b = D.knotStrength[k];
    for (let i = 0; i < runs; i++) b[i] = tie * a[i] + own * b[i];
  }
  // per segment: its own part of the wind
  stream = 2100; D.segDir = M.segInfo.map(norm);
  stream = 3100; D.segSpd = M.segInfo.map(norm);
  return D;
}

// ---------- one run's changes ----------
// Departure slip in hours for a share u: triangular from `early` before the plan to `late` after it, most often on time.
export function slip(u, early, late) {
  const w = early + late; if (!(w > 0)) return 0;
  return u < early / w ? -early + Math.sqrt(u * early * w) : late - Math.sqrt((1 - u) * late * w);
}
// How a changed wind changes the speed made good on each segment, as a factor (boat speed from a polar only). Sailing every
// bend again in every run would be slow, so each segment is sailed for a grid of wind changes, and runs read between them.
const TURN = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60], SCALE = [0.4, 0.55, 0.7, 0.85, 1, 1.15, 1.35, 1.6, 2];
export function windTable(model, M) {
  const memo = new Map(), cfg = M.cfg, at = s => { if (!memo.has(s)) memo.set(s, model.vmgAngles(cfg.P, cfg.spin, s)); return memo.get(s); };
  const c = Object.assign({}, cfg, {angAt: at});
  return M.segInfo.map((_, j) => { const base = model.madeGood(model.segState(c, j)); return TURN.map(t => SCALE.map(s => model.madeGood(model.segState(c, j, t, s)) / base)); });
}
const place = (xs, x) => { if (x <= xs[0]) return [0, 0]; const n = xs.length - 1; if (x >= xs[n]) return [n - 1, 1]; let i = 0; while (x >= xs[i + 1]) i++; return [i, (x - xs[i]) / (xs[i + 1] - xs[i])]; };
export function readWind(T, turn, scale) {
  const [i, f] = place(TURN, turn), [j, g] = place(SCALE, scale), a = T[i], b = T[i + 1];
  const lo = a[j] + g * (a[j + 1] - a[j]), hi = b[j] + g * (b[j + 1] - b[j]);
  return lo + f * (hi - lo);
}
// The changes of every run, for transit()'s last argument: {dep: hours later than planned, v, w, dt, g, a, s}.
// spec (standard deviations): speed, strength and windSpd as fractions, timing in hours, windDir in degrees; early and
// late: how many hours early or late the boat may leave. table: windTable(), needed when the wind varies.
export function vary(D, spec, M, table) {
  const n = D.runs, W = D.W, K = M.knots.length, J = M.segInfo.length, wind = table && (spec.windDir > 0 || spec.windSpd > 0);
  const trip = k => Math.sqrt(SHARED[k]), own = k => Math.sqrt(1 - SHARED[k]);
  const sv = spec.speed * trip('speed'), sw = spec.speed * own('speed'), ts = spec.timing * trip('timing'), tl = spec.timing * own('timing');
  // factors whose average is 1 and which never go below zero (lognormal), for current strength and wind speed
  const logSd = s => Math.sqrt(Math.log(1 + s * s)), la = logSd(spec.strength), lw = logSd(spec.windSpd), factor = (sd, z) => Math.exp(sd * z - sd * sd / 2);
  const w = new Float64Array(n * W), a = new Float64Array(n * K), s = new Float64Array(n * K), g = wind ? new Float64Array(n * J) : null, out = [];
  for (let i = 0; i < w.length; i++) w[i] = Math.max(0.1, 1 + sw * D.wander[i]);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < K; k++) { a[i * K + k] = factor(la, D.knotStrength[k][i]); s[i * K + k] = ts * D.timing[i] + tl * D.knotTiming[k][i]; }
    if (wind) for (let j = 0; j < J; j++) g[i * J + j] = readWind(table[j], spec.windDir * (trip('wind') * D.windDir[i] + own('wind') * D.segDir[j][i]), factor(lw, trip('wind') * D.windSpd[i] + own('wind') * D.segSpd[j][i]));
    out.push({dep: slip(D.slip[i], spec.early, spec.late), v: Math.max(0.1, 1 + sv * D.speed[i]), w: w.subarray(i * W, (i + 1) * W), dt: STEP,
      g: wind ? g.subarray(i * J, (i + 1) * J) : null, a: a.subarray(i * K, (i + 1) * K), s: s.subarray(i * K, (i + 1) * K)});
  }
  out.zero = isZero(spec);
  return out;
}

// ---------- arrival times and chances ----------
// Arrival times of all runs, sorted, when the plan is to leave at tu0
export function arrivals(model, M, tu0, runs) {
  const arr = new Float64Array(runs.length);
  for (let i = 0; i < runs.length; i++) { const p = runs[i], t = tu0 + p.dep; arr[i] = t + model.transit(M, t, 1, 0, false, p).T; }
  return arr.sort();
}
// share of the runs that has arrived by time t
export function chanceBy(arr, t) {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= t) lo = m + 1; else hi = m; }
  return lo / arr.length;
}
// the time by which a share p of the runs has arrived
export function timeFor(arr, p) {
  const n = arr.length, x = Math.max(0, Math.min(n - 1, p * n - 0.5)), i = Math.floor(x);
  return i >= n - 1 ? arr[n - 1] : arr[i] + (x - i) * (arr[i + 1] - arr[i]);
}
// The latest planned departure that still gives a chance p of arriving by tuA: {dep, arr}, arr = the sorted arrival times
// when leaving then. Leaving earlier always helps, so the time is closed in on: twice with some of the runs, then with
// all of them until it is within NEAR. Over those last few minutes every arrival moves by about the same amount, so they
// are shifted instead of sailed again (the chance stays right to within 1%; see the tests).
const NEAR = 2 / 60;
export function latestDeparture(model, M, tuA, p, runs) {
  const x0 = model.solveDep(M, tuA, 1, 0);   // the single prediction's departure
  if (runs.zero) return {dep: x0, arr: arrivals(model, M, x0, runs)};
  const some = runs.filter((_, i) => i % 6 === 0), late = arr => timeFor(arr, p) - tuA;   // hours too late
  const g0 = late(arrivals(model, M, x0, some)), x1 = x0 - g0, g1 = late(arrivals(model, M, x1, some));
  // slope: how much later the arrival gets per hour of leaving later (near 1; kept in bounds in case of noise)
  const bound = s => Math.max(0.4, Math.min(2.5, s));
  let slope = Math.abs(g0) > 0.1 ? bound((g0 - g1) / g0) : 1;
  let x = x1 - g1 / slope, arr = arrivals(model, M, x, runs), g = late(arr);
  for (let k = 0; k < 4 && Math.abs(g) > NEAR; k++) {
    const step = -g / slope, was = g;
    x += step; arr = arrivals(model, M, x, runs); g = late(arr); slope = bound((g - was) / step);
  }
  return {dep: x - g / slope, arr: arr.map(t => t - g)};
}
// What the spread comes from: each source varied alone, the rest as planned. Returns each source's share (0 to 1) of the
// sum of those variances. A few hundred runs are enough (D: its own draws(M, 200)).
export function drivers(model, M, tu0, D, spec, table) {
  const out = {}; let sum = 0;
  for (const src in SOURCES) {
    const only = Object.assign({}, NONE); for (const k of SOURCES[src]) only[k] = spec[k];
    if (isZero(only)) { out[src] = 0; continue; }
    const arr = arrivals(model, M, tu0, vary(D, only, M, table)), mean = arr.reduce((t, x) => t + x, 0) / arr.length;
    out[src] = arr.reduce((t, x) => t + (x - mean) * (x - mean), 0) / arr.length; sum += out[src];
  }
  for (const src in out) out[src] = sum > 0 ? out[src] / sum : 0;
  return out;
}
// Clock time h (hours after midnight: sunset, or the time to arrive by) on the day a trip leaves, in the same hours as
// `dep` (below 0 or past 24 on another day). after: the trip leaves at that time or later, so "arriving before it" means
// nothing. Without this, an overnight trip would count as almost sure to arrive before the next day's sunset.
export function onDayLeft(h, dep) { const t = h + 24 * Math.floor(dep / 24); return {t, after: dep >= t}; }
