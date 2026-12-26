// Trip files: a whole trip as one JSON file (format: research/FILES.md). Pure functions, no DOM.
//   choices  route, access, vessel, wind, when, depth, odds, candidates: what the user chose. Opening the file puts
//            these back into the planner.
//   plan     a snapshot of what the planner predicted when the file was saved, with everything needed to rebuild the
//            model (planModel) without the route network or NOAA. Never changed afterwards.
// Files can come from anywhere: readTrip() checks every value, so nothing it returns can break the page.
import {EPOCH, buildModel, eventsToGrid, stationLag, dayInfo, fmtT} from './model.js';

export const KIND = 'trip', FORMAT = 'bay-delta-trip', VERSION = 1, MAX_CANDIDATES = 8;
export const SECTIONS = ['route', 'access', 'vessel', 'wind', 'when', 'depth', 'odds', 'candidates'];

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const isNum = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;
const round = (v, n) => { const k = 10 ** n; return Math.round(v * k) / k + 0; };
const show = v => String(v).slice(0, 40);

// model time (hours since EPOCH) <-> ISO time in UTC, to the second
export const isoOf = tu => new Date(Math.round(EPOCH / 1000 + tu * 3600) * 1000).toISOString().replace('.000Z', 'Z');
export const tuOf = iso => (Date.parse(iso) - EPOCH) / 3.6e6;

// ---------- parts used both ways ----------
// wind by segment: null (follows the general wind) or {dir, spd} with either one blank; null when nothing is set
export function cleanSegments(a) {
  if (!Array.isArray(a)) return null;
  const out = Array.from(a.slice(0, 500), s => {
    const dir = isObj(s) && isNum(s.dir, 0, 360) ? s.dir : null, spd = isObj(s) && isNum(s.spd, 0, 80) ? s.spd : null;
    return dir == null && spd == null ? null : {dir, spd};
  });
  while (out.length && !out[out.length - 1]) out.pop();
  return out.length ? out : null;
}
// a boat's polar: {name, base, tws, twa, v, vs}, or null when the tables do not hold together
export function cleanPolar(p) {
  const axis = (a, hi) => Array.isArray(a) && a.length > 1 && a.length <= 60 && a.every((x, i) => isNum(x, 0, hi) && (!i || x > a[i - 1]));
  if (!isObj(p) || !axis(p.tws, 100) || !axis(p.twa, 180)) return null;
  const table = t => Array.isArray(t) && t.length === p.twa.length && t.every(r => Array.isArray(r) && r.length === p.tws.length && r.every(x => isNum(x, 0, 60)));
  if (!table(p.v) || !table(p.vs)) return null;
  const out = {name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 80) : 'Boat from a trip file'};
  if (typeof p.base === 'string' && /^\w{1,20}$/.test(p.base)) out.base = p.base;
  return Object.assign(out, clone({tws: p.tws, twa: p.twa, v: p.v, vs: p.vs}));
}
export const samePolar = (a, b) => { const x = cleanPolar(a), y = cleanPolar(b), k = p => JSON.stringify([p.name, p.tws, p.twa, p.v, p.vs]); return !!x && !!y && k(x) === k(y); };

// ---------- page state -> file ----------
// S: the planner's state. The page works out the rest: lines = the line used in each reach on this route,
// segments = the wind by segment of this route, polar = the boat's table when the user made it.
export function tripChoices(S, {lines = {}, segments = null, polar = null} = {}) {
  return {
    route: {from: S.a, to: S.b, lines: {...lines}},
    access: clone(S.access),
    vessel: {mode: S.rmode, motor: !!S.motor, src: S.src, avg: S.avg, spr: S.spr, boat: S.boat, polar: polar ? cleanPolar(polar) : null,
      effUp: S.effUp, effDn: S.effDn, tack: S.tack, gybe: S.gybe, spin: !!S.spin},
    wind: {dir: S.wdir, spd: S.wspd, segments: cleanSegments(segments)},
    when: {from: S.from, days: S.days, hours: S.hours.slice(0, 2), plan_by: S.pmode, timing_error_min: S.terr},
    depth: clone(S.depth),
    odds: S.odds === undefined ? null : clone(S.odds),
    candidates: (S.cands || []).map(c => ({day: c.k, hour: c.t, shown: !!c.on, ref: S.ref != null && c.id === S.ref, slot: c.slot}))
  };
}

// The choices as one string, equal whenever they mean the same: the order of keys, blanks, rounding and the id of a
// user-made boat do not count. Used to tell a real change from none.
export function choicesKey(c) {
  const x = {}; for (const k of SECTIONS) x[k] = clone(isObj(c) ? c[k] : null) ?? null;
  if (isObj(x.vessel) && x.vessel.polar) { x.vessel.polar = cleanPolar(x.vessel.polar); if (x.vessel.polar) { x.vessel.boat = null; delete x.vessel.polar.base; } }
  if (isObj(x.wind)) x.wind.segments = cleanSegments(x.wind.segments);
  if (isObj(x.depth) && isObj(x.depth.pref)) for (const k in x.depth.pref) if (x.depth.pref[k] === 'none') delete x.depth.pref[k];
  if (Array.isArray(x.candidates)) { const k = q => isObj(q) ? show(q.day) + String(1000 + (+q.hour || 0)) + '/' + q.slot : ''; x.candidates.sort((a, b) => k(a) < k(b) ? -1 : 1); }
  const tidy = v => Array.isArray(v) ? v.map(tidy) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] != null).map(k => [k, tidy(v[k])])) : typeof v === 'number' ? round(v, 6) : v;
  return JSON.stringify(tidy(x));
}

// The snapshot. cfg: the options given to buildModel(), pts and noaa among them. events: {station: {flood, ebb,
// ev: [[model time, kt, 0 slack | 1 max]]}}, names: {station: name}, lags: the hours the planner shifted each pair of
// neighbouring stations by ('A>B', or 'A>B-' for opposite directions). trips, in model time: [{candidate, leave,
// arrive, of: 'arrive' | 'leave' (which one the spread is about), lo, hi, track: [[h, nm, kt]]}].
const POINT = ['name', 'd', 'lat', 'lon', 'sta', 'conf', 'w', 'line', 'access', 'amp', 'lag', 'riv'];
// Events reach 24 h either side of the trips, plus the largest station lag (3 h) and timing error (1.5 h), so the
// current can be worked out at any time in those 24 h.
const PAD = 24 + 4.5;
export function tripPlan({cfg, currents, events = {}, names = {}, lags = {}, trips = [], saved = new Date().toISOString()}) {
  const {pts, noaa, ...opts} = cfg, stations = {};
  const t0 = Math.min(...trips.map(t => Math.min(t.leave, t.of === 'leave' ? t.lo : t.leave))) - PAD, t1 = Math.max(...trips.map(t => Math.max(t.arrive, t.of === 'arrive' ? t.hi : t.arrive))) + PAD;
  if (currents === 'noaa' && trips.length) for (const [key, s] of Object.entries(events)) {
    const ev = s.ev.slice().sort((a, b) => a[0] - b[0]).filter((e, i, a) => !i || e[0] - a[i - 1][0] > 1e-6);
    // the events in the window and the one on either side of it
    const i0 = Math.max(0, ev.findIndex(e => e[0] > t0) - 1), after = ev.findIndex(e => e[0] >= t1), i1 = after < 0 ? ev.length : after + 1;
    stations[key] = {name: names[key] || key, flood: s.flood, ebb: s.ebb, events: ev.slice(i0, i1).map(e => [isoOf(e[0]), e[1], e[2] === 0 ? 'slack' : 'max'])};
  }
  return {
    saved: saved.replace(/\.\d+Z$/, 'Z'), currents, cfg: clone(opts),
    points: pts.map(p => Object.fromEntries(POINT.filter(k => p[k] != null).map(k => [k, clone(p[k])]))),
    stations,
    lags: Object.fromEntries(Object.entries(lags).filter(([k]) => { const [a, b] = k.replace(/-$/, '').split('>'); return stations[a] && stations[b]; })),
    trips: trips.map(t => ({candidate: t.candidate, leave: isoOf(t.leave), arrive: isoOf(t.arrive), spread: {of: t.of, from: isoOf(t.lo), to: isoOf(t.hi)},
      track: t.track.map(p => [round(p[0], 4), round(p[1], 3), round(p[2], 3)])}))
  };
}
export const makeTrip = (meta, choices, plan) => ({format: FORMAT, version: VERSION, meta, ...choices, plan});

// ---------- the model back from a snapshot ----------
// The currents buildModel() wants as cfg.noaa. The lags are the ones the planner used: worked out again from these
// few days they can come out a little different.
export function planStore(plan) {
  const st = {}, lags = {...plan.lags};
  for (const [key, s] of Object.entries(plan.stations || {})) {
    const ev = s.events.map(e => [tuOf(e[0]), e[1], e[2] === 'slack' ? 0 : 1]); if (ev.length < 2) continue;
    const a = Math.floor(ev[0][0]), step = 1 / 60, n = Math.ceil((ev[ev.length - 1][0] - a) / step) + 1;
    st[key] = {a, step, n, g: eventsToGrid(ev, a, n, step), flood: s.flood, ebb: s.ebb};
  }
  return {st, lag(a, b, sgn) { const k = a + '>' + b + (sgn < 0 ? '-' : ''); if (!(k in lags)) lags[k] = stationLag(st[a], st[b], sgn); return lags[k]; }};
}
// the planner's model as it was when the trip was saved; sail it with transit(M, tuOf(trip.leave), 1, 0, true)
export const planModel = plan => buildModel({...plan.cfg, pts: plan.points, noaa: plan.currents === 'noaa' ? planStore(plan) : null});

// ---------- file -> page state ----------
const dayNo = s => { const m = typeof s === 'string' && /^(20\d\d)-(\d\d)-(\d\d)$/.exec(s); if (!m) return NaN; const t = Date.UTC(+m[1], +m[2] - 1, +m[3]); return new Date(t).toISOString().slice(0, 10) === s ? t / 864e5 : NaN; };
const bool = v => typeof v === 'boolean';
// v with every value the default b also has checked for its type (the default where it does not fit); used for sections
// whose make-up belongs to the page (odds)
function like(v, b) {
  if (b == null) return v === undefined ? null : clone(v);
  if (Array.isArray(b)) return Array.isArray(v) && v.every(x => !b.length || (typeof x === typeof b[0] && (typeof x !== 'number' || isFinite(x)))) ? clone(v) : clone(b);
  if (isObj(b)) { if (!isObj(v)) return clone(b); const out = clone(v); for (const k in b) out[k] = like(v[k], b[k]); return out; }
  return typeof v === typeof b && (typeof v !== 'number' || isFinite(v)) ? v : b;
}
const OTHER = {'bay-delta-route': 'This is a route file: open it on the route map.', 'bay-delta-wind': 'This is a wind file: open it on the wind page.'};

// Read a file. known: {places: {id: name}, reaches: {id: {name, lines: [ids]}}, boats: [ids], base: the choices of a
// fresh planner, used where the file has nothing usable}. Never throws. Returns {ok, meta, choices, plan, warnings}:
// ok false = not a trip (warnings says why, nothing to open); otherwise choices are complete and safe to use.
export function readTrip(file, known) {
  const warnings = [], warn = t => warnings.push(t), stop = t => ({ok: false, meta: null, choices: null, plan: null, warnings: [t]});
  if (!isObj(file) || file.format !== FORMAT) return stop(isObj(file) && typeof file.format === 'string' && Object.hasOwn(OTHER, file.format) ? OTHER[file.format] : 'This is not a trip file.');
  if (!isNum(file.version, 1, VERSION)) warn('This trip was saved by a newer version of the planner: some of it may be missing here.');
  const base = known.base, c = clone(base);
  // one section: every field that passes its check, the default for the others
  const take = (key, title, spec) => {
    const src = file[key], bad = [];
    if (!isObj(src)) { warn(`The file has no ${title}: the usual settings are used.`); return c[key]; }
    for (const [k, [name, ok]] of Object.entries(spec)) if (ok(src[k])) c[key][k] = clone(src[k]); else bad.push(name);
    if (bad.length) warn(`Part of the ${title} could not be read (${bad.join(', ')}): the usual settings are used there.`);
    return c[key];
  };

  // route: places and lines this planner knows
  const R = isObj(file.route) ? file.route : {}, has = id => typeof id === 'string' && Object.hasOwn(known.places, id);
  const lost = [R.from, R.to].filter(id => !has(id)), routeOk = !lost.length && R.from !== R.to;
  if (routeOk) { c.route.from = R.from; c.route.to = R.to; }
  else warn((!isObj(file.route) ? 'The file has no route' : lost.length ? `This planner does not know the place ${lost.map(id => '“' + show(id) + '”').join(' or ')}` : 'The trip starts and ends at the same place') +
    `: the route is set to ${known.places[c.route.from]} → ${known.places[c.route.to]}. Choose the right one with the route button.`);
  c.route.lines = {};
  for (const [r, l] of Object.entries(isObj(R.lines) ? R.lines : {})) {
    const k = Object.hasOwn(known.reaches, r) ? known.reaches[r] : null;
    if (k && k.lines.includes(l)) c.route.lines[r] = l;
    else warn(k ? `This planner does not know the line “${show(l)}” through ${k.name}: the ship channel is used.` : `This planner does not know the reach “${show(r)}”: its line is left out.`);
  }

  const side = v => isObj(v) && bool(v.cur) && bool(v.user) && bool(v.ignore) && isNum(v.extra, 0, 1440);
  take('access', 'route access', {spd: ['speed', v => isNum(v, 0.5, 30)], start: ['start', side], finish: ['finish', side]});

  const V = take('vessel', 'boat settings', {mode: ['planning mode', v => v === 'qtd' || v === 'drd'], motor: ['motor boat', bool], src: ['speed from', v => v === 'avg' || v === 'polar'],
    avg: ['average speed', v => isNum(v, 0.5, 40)], spr: ['speed spread', v => isNum(v, 0, 20)], effUp: ['upwind efficiency', v => isNum(v, 5, 200)], effDn: ['downwind efficiency', v => isNum(v, 5, 200)],
    tack: ['tacking angle', v => isNum(v, 40, 175)], gybe: ['gybing angle', v => isNum(v, 0, 175)], spin: ['spinnaker', bool]});
  const fv = isObj(file.vessel) ? file.vessel : {}, polar = cleanPolar(fv.polar), id = typeof fv.boat === 'string' ? fv.boat : '';
  if (polar) { V.polar = polar; V.boat = /^v[a-z0-9]{1,24}$/.test(id) ? id : 'v0'; }   // the id is only a hint: the page gives the boat one that is free
  else if (known.boats.includes(id)) { V.boat = id; V.polar = null; }
  else if (isObj(file.vessel)) warn(`The boat “${show(id || 'without a name')}” is not in this planner, and the file does not have its speeds: the usual boat is used.`);

  const W = take('wind', 'wind', {dir: ['direction', v => isNum(v, 0, 360)], spd: ['speed', v => isNum(v, 0, 80)]});
  W.segments = routeOk && isObj(file.wind) ? cleanSegments(file.wind.segments) : null;

  const T = take('when', 'days and times', {from: ['first day', v => isFinite(dayNo(v))], days: ['number of days', v => Number.isInteger(v) && v >= 1 && v <= 60],
    hours: ['hours shown', v => Array.isArray(v) && v.length === 2 && v.every(h => isNum(h, 0, 24) && h % 3 === 0) && v[0] < v[1]],
    plan_by: ['plan by', v => v === 'dep' || v === 'arr'], timing_error_min: ['timing error', v => isNum(v, 0, 180)]});

  const ft = v => v === null || isNum(v, 0, 200);
  const D = take('depth', 'depth settings', {draft: ['draft', ft], plan: ['planning depth', ft], unit: ['units', v => v === 'ft' || v === 'm'], pref: ['preferences', isObj]});
  for (const k of Object.keys(D.pref)) if (!/^\w{1,12}$/.test(k) || !['none', 'prefer', 'avoid'].includes(D.pref[k])) delete D.pref[k];

  c.odds = file.odds == null ? c.odds : like(file.odds, base.odds);

  // candidates: on the days shown, at most 8, each with its own colour
  const all = Array.isArray(file.candidates) ? file.candidates : [], d0 = dayNo(T.from), used = new Set();
  if (!Array.isArray(file.candidates)) warn('The file has no candidates.');
  const good = all.filter(x => isObj(x) && dayNo(x.day) >= d0 && dayNo(x.day) < d0 + T.days && isNum(x.hour, -48, 72)).slice(0, MAX_CANDIDATES);
  if (good.length < all.length) warn(`${all.length - good.length} of ${all.length} candidates could not be used (outside the days shown, or damaged).`);
  c.candidates = good.map(x => {
    let slot = Number.isInteger(x.slot) && x.slot >= 0 && x.slot < MAX_CANDIDATES && !used.has(x.slot) ? x.slot : 0; while (used.has(slot)) slot++;
    used.add(slot); return {day: x.day, hour: x.hour, shown: x.shown !== false, ref: false, slot};
  });
  const ref = good.findIndex(x => x.ref === true); if (ref >= 0) c.candidates[ref].ref = true;

  const m = isObj(file.meta) ? file.meta : {}, text = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', time = v => typeof v === 'string' && isFinite(Date.parse(v)) ? v : new Date().toISOString();
  const meta = {...clone(m), name: text(m.name, 200).trim() || 'Opened trip', description: text(m.description, 1000), notes: text(m.notes, 20000), created: time(m.created), modified: time(m.modified)};
  const P = file.plan, planOk = isObj(P) && Array.isArray(P.points) && P.points.length > 1 && P.points.every(isObj) && Array.isArray(P.trips) && P.trips.every(isObj) && isObj(P.cfg) && isObj(P.stations);
  if (!planOk) warn('The file has no saved plan, so today’s result cannot be compared with it.');
  return {ok: true, meta, choices: c, plan: planOk ? P : null, warnings};
}

// clean choices as the fields of the page's state; the wind by segment is apart (it is kept per route): choices.wind.segments
export function toState(c) {
  const cands = c.candidates.map((x, i) => ({id: 'c' + Date.now().toString(36) + i, k: x.day, t: x.hour, slot: x.slot, on: x.shown})), ref = c.candidates.findIndex(x => x.ref), v = c.vessel;
  const out = {a: c.route.from, b: c.route.to, prefs: {...c.route.lines}, access: clone(c.access), rmode: v.mode, motor: v.motor, src: v.src, avg: v.avg, spr: v.spr, boat: v.boat,
    effUp: v.effUp, effDn: v.effDn, tack: v.tack, gybe: v.gybe, spin: v.spin, wdir: c.wind.dir, wspd: c.wind.spd, from: c.when.from, days: c.when.days, hours: c.when.hours.slice(),
    pmode: c.when.plan_by, terr: c.when.timing_error_min, depth: clone(c.depth), cands, ref: ref < 0 ? null : cands[ref].id};
  if (c.odds != null) out.odds = clone(c.odds);
  return out;
}

// Wind by segment belongs to the segments of the route as it was saved. Where the waypoints have changed since, a
// setting goes to the segment between the same two waypoints; the others are lost. was, now: route points.
export function fitSegments(segments, was, now) {
  if (!segments) return {segments: null, lost: 0};
  const legs = p => p.slice(1).map((q, i) => p[i].name + ' → ' + q.name), N = legs(now), W = was ? legs(was) : null, n = segments.filter(Boolean).length;
  if (W ? W.join('|') === N.join('|') : segments.length <= N.length) return {segments, lost: 0};
  const out = cleanSegments(N.map(k => W && W.includes(k) ? segments[W.indexOf(k)] : null));
  return {segments: out, lost: n - (out || []).filter(Boolean).length};
}

// What differs between a saved trip and today's result for the same choices, in plain words; '' when nothing does.
// Both are {candidates, plan}. A trip counts as moved when its predicted time moved by 5 minutes or more.
export function planDiff(saved, now) {
  const A = saved.plan, B = now.plan, out = []; if (!A || !B) return '';
  const CUR = {noaa: 'NOAA predictions', synthetic: 'made-up test currents', none: 'no currents (still water)'};
  if (A.currents !== B.currents) out.push(`it was saved with ${CUR[A.currents] || 'other currents'} and now has ${CUR[B.currents]}`);
  const end = p => +p[p.length - 1].d || 0, dL = end(B.points) - end(A.points), via = p => p.map(q => q.name).join('|');
  if (Math.abs(dL) >= 0.05) out.push(`the route is ${Math.abs(dL).toFixed(1)} nm ${dL > 0 ? 'longer' : 'shorter'}`);
  else if (via(A.points) !== via(B.points)) out.push('the route has other waypoints');
  const at = (f, i) => { const c = (f.candidates || [])[i]; return isObj(c) ? c.day + ' ' + c.hour : null; }, moved = [];
  for (const t of A.trips) {
    const k = at(saved, t.candidate), n = k && B.trips.find(x => at(now, x.candidate) === k); if (!n) continue;
    const f = isObj(t.spread) && t.spread.of === 'leave' ? 'leave' : 'arrive', min = Math.round((Date.parse(n[f]) - Date.parse(t[f])) / 6e4);
    if (Math.abs(min) >= 5) moved.push({min, f, c: saved.candidates[t.candidate]});
  }
  if (moved.length) {
    const big = moved.reduce((a, b) => Math.abs(b.min) > Math.abs(a.min) ? b : a), a = Math.abs(big.min), len = a < 60 ? a + ' min' : Math.floor(a / 60) + ' h ' + a % 60 + ' min';
    const mixed = moved.some(x => x.min > 0) && moved.some(x => x.min < 0), way = mixed ? 'earlier or later' : big.min > 0 ? 'later' : 'earlier', verb = big.f === 'leave' ? 'leave' : 'arrive';
    const day = () => { const [y, m, d] = big.c.day.split('-').map(Number); return dayInfo(y, m, d).long + ' ' + fmtT(big.c.hour); };
    out.push(moved.length === 1 ? `the ${day()} trip ${verb}s ${len} ${way}` : `${moved.length} trips ${verb} up to ${len} ${way}`);
  }
  return out.length ? 'Today’s result differs from the saved plan: ' + out.join('; ') + '.' : '';
}
