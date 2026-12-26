// Bay–Delta trip planner model: pure functions, no DOM. ES module, tested with node --test.
// The mockup gets a copy inlined by scripts/build-mockup.mjs (exports removed), so keep it free of imports.
export var EPOCH = Date.UTC(2026, 0, 1);
export var LAT = 37.95, LNG = -122.2, RAD = Math.PI / 180;
export var CONST = [
  {w: 2*Math.PI/12.4206012, a: 1.00, p: 0.0},
  {w: 2*Math.PI/12.0,       a: 0.30, p: 1.1},
  {w: 2*Math.PI/12.6583475, a: 0.20, p: 2.3},
  {w: 2*Math.PI/23.9344721, a: 0.40, p: 0.7},
  {w: 2*Math.PI/25.8193387, a: 0.25, p: 3.9}
];
export function tide(tu) { var s = 0; for (var i = 0; i < CONST.length; i++) { var c = CONST[i]; s += c.a * Math.cos(c.w * tu - c.p); } return s / 1.3; }

// Main channel chain, upstream from Alameda.
// [name, chain distance nm, synthetic flood amplitude kt, synthetic lag h, synthetic river ebb kt,
//  NOAA station 'id/bin' (null = none), confidence, lat, lon, corridor width nm]
// confidence: h = harmonic station nearby, s = subordinate station nearby,
//             i = no station: interpolated between neighbours (time-shifted), n = nearest station only (low confidence)
export var WP = {
  fortman:    ['Fortman Marina', 0, -0.5, 0.7, 0.0, 'SFB1215/8', 'h', 37.7790, -122.2470, 0.08],
  brooklyn:   ['Brooklyn Basin', 2.0, -0.7, 0.6, 0.0, 'SFB1215/8', 'h', 37.7880, -122.2600, 0.10],
  estuary:    ['Estuary entrance', 4.5, -0.9, 0.45, 0.02, 'SFB1213/12', 'h', 37.7960, -122.3250, 0.15],
  treasure:   ['Treasure Is. (east)', 7.0, -0.4, 0.35, 0.05, 'PCT0336/1', 'h', 37.8170, -122.3500, 0.8],
  berkeley:   ['Berkeley flats', 10.5, 0.3, 0.4, 0.06, 'SFB1218/1', 'h', 37.8620, -122.3450, 1.2],
  southampton:['Southampton Shoal', 14.0, 1.0, 0.5, 0.08, 'SFB1309/11', 'h', 37.8900, -122.4000, 1.0],
  sanpablo:   ['Pt San Pablo', 18.0, 2.0, 0.6, 0.12, 'SFB1312/16', 'h', 37.9650, -122.4450, 0.6],
  pinole:     ['Pinole Shoal', 22.5, 1.5, 0.9, 0.15, 'SFB1315/6', 'h', 38.0200, -122.3400, 1.4],
  davis:      ['Davis Point', 27.0, 1.8, 1.2, 0.2, 'SFB1316/9', 'h', 38.0550, -122.2650, 0.6],
  carquinez:  ['Carquinez Bridge', 29.0, 2.6, 1.4, 0.28, 'SFB1318/9', 'h', 38.0610, -122.2270, 0.4],
  benicia:    ['Benicia Bridge', 34.0, 2.2, 1.7, 0.3, 's06010/16', 'h', 38.0420, -122.1250, 0.5],
  roe:        ['Roe Island', 39.0, 1.6, 2.1, 0.33, 'SFB1323/8', 'h', 38.0640, -122.0300, 0.9],
  middle:     ['Middle Point', 43.0, 1.5, 2.4, 0.35, 'SFB1324/8', 'h', 38.0520, -121.9600, 0.8],
  simmons:    ['Simmons Point', 46.0, 1.4, 2.6, 0.37, 'SFB1325/9', 'h', 38.0500, -121.9300, 0.6],
  pittsburg:  ['Pittsburg', 48.5, 1.1, 2.9, 0.4, 'SFB1326/9', 'h', 38.0440, -121.8850, 0.4],
  antioch:    ['Antioch Point', 52.0, 1.1, 3.1, 0.35, 'SFB1327/13', 'h', 38.0280, -121.8200, 0.4],
  sherman:    ['Sherman Is. east', 55.5, 1.0, 3.3, 0.33, 'SFB1329/8', 'h', 38.0420, -121.7500, 0.4],
  jersey:     ['Jersey Point', 59.0, 0.9, 3.7, 0.3, null, 'i', 38.0450, -121.6950, 0.2],
  prisoners:  ['Prisoners Point', 66.0, 0.8, 4.3, 0.26, null, 'i', 38.0600, -121.5600, 0.15],
  vulcan:     ['Vulcan Island', 76.0, 0.6, 5.1, 0.22, 'PCT0936/1', 's', 37.9900, -121.4000, 0.15],
  ssc:        ['Stockton Sailing Club', 79.0, 0.5, 5.3, 0.2, 'PCT0936/1', 'n', 37.9700, -121.3350, 0.08]
};
// NOAA CO-OPS current stations used (shallowest bin): [name, lat, lon, type H/S, bin depth ft]
export var STATIONS = {
  'SFB1215/8': ['Brooklyn Basin', 37.7852, -122.2605, 'H', 5.0],
  'SFB1213/12': ['Oakland Inner Harbor Channel', 37.7950, -122.3183, 'H', 4.0],
  'PCT0336/1': ['Oakland, Yerba Buena Island', 37.8098, -122.3507, 'H', 13.0],
  'SFB1218/1': ['Emeryville Marina', 37.8433, -122.3254, 'H', 5.0],
  'PCT0596/1': ['Fleming Point, 1.72 nmi. SW of', 37.8770, -122.3588, 'S', 3.0],
  'SFB1309/11': ['Point Chauncey, 1.3 miles east of', 37.8908, -122.4188, 'H', 7.0],
  'PCT0661/1': ['Point Richmond, 0.8 nmi. NNW of', 37.9208, -122.3967, 'S', 4.0],
  'SFB1312/16': ['Point San Pablo, midchannel', 37.9689, -122.4391, 'H', 11.0],
  'SFB1315/6': ['Pinole Shoal', 38.0476, -122.3341, 'H', 6.0],
  'SFB1316/9': ['Davis Point, 1.0 nmi. NW of', 38.0619, -122.2767, 'H', 7.0],
  'SFB1318/9': ['Carquinez Bridge, I-80', 38.0624, -122.2275, 'H', 20.0],
  's06010/16': ['Benicia Bridge', 38.0346, -122.1252, 'H', 15.0],
  'SFB1323/8': ['Roe Island Channel', 38.0651, -122.0345, 'H', 6.0],
  'SFB1324/8': ['Middle Point Lt., 0.18 nmi. NNW of', 38.0575, -121.9930, 'H', 7.0],
  'SFB1325/9': ['Simmons Point, 0.6nm ESE of', 38.0481, -121.9225, 'H', 6.0],
  'SFB1326/9': ['New York Slough, 0.6miles E of Pt. Emmet', 38.0325, -121.8691, 'H', 5.0],
  'SFB1327/13': ['Antioch Point', 38.0239, -121.8226, 'H', 9.0],
  'SFB1329/8': ['Antioch, Route 160 bridge', 38.0270, -121.7531, 'H', 7.0],
  'PCT0936/1': ['Vulcan Island, 0.5 mile east of', 37.9853, -121.3908, 'S', 17.0]
};

// ---- NOAA predictions: max/slack events -> continuous curves ----
// Events: [[tu (hours since EPOCH, UTC), v (kt, + flood), type 0 slack / 1 max]] sorted by time.
// Slack -> max follows a quarter sine, max -> slack a quarter cosine, max -> max a half cosine.
export function eventValue(e0, e1, tu) {
  var f = (tu - e0[0]) / (e1[0] - e0[0] || 1);
  if (e0[2] === 0 && e1[2] === 1) return e1[1] * Math.sin(Math.PI / 2 * f);
  if (e0[2] === 1 && e1[2] === 0) return e0[1] * Math.cos(Math.PI / 2 * f);
  return e0[1] + (e1[1] - e0[1]) * (1 - Math.cos(Math.PI * f)) / 2;
}
// Sample events onto a regular grid (step h) from tuA; NaN outside the events.
export function eventsToGrid(ev, tuA, n, step) {
  var g = new Float32Array(n), j = 0;
  for (var i = 0; i < n; i++) {
    var t = tuA + i * step;
    while (j < ev.length - 2 && ev[j + 1][0] <= t) j++;
    g[i] = (t < ev[0][0] || t > ev[ev.length - 1][0]) ? NaN : eventValue(ev[j], ev[j + 1], t);
  }
  return g;
}
// Parse a datagetter JSON (time_zone=gmt) into {flood, ebb, ev}
export function parseNoaa(js) {
  var cp = js && js.current_predictions && js.current_predictions.cp;
  if (!cp || !cp.length) throw new Error(js && js.error ? js.error.message : 'no predictions');
  var f = +cp[0].meanFloodDir, e = cp[0].meanEbbDir == null ? (f + 180) % 360 : +cp[0].meanEbbDir;
  var ev = cp.map(function (c) { var p = c.Time.split(/[- :]/); return [(Date.UTC(+p[0], +p[1] - 1, +p[2], +p[3], +p[4]) - EPOCH) / 3.6e6, +c.Velocity_Major, c.Type === 'slack' ? 0 : 1]; });
  return {flood: f, ebb: e, ev: ev};
}
export var CHAIN = ['fortman','brooklyn','estuary','treasure','berkeley','southampton','sanpablo','pinole','davis','carquinez','benicia','roe','middle','simmons','pittsburg','antioch','sherman','jersey','prisoners','vulcan','ssc'];
// Places a trip can start or end. "row" = an off-chain marina joined to the chain at distance d.
export var PORTS = {
  alameda:  {name: 'Fortman Marina, Alameda', short: 'Alameda', wp: 'fortman'},
  berkeley: {name: 'Berkeley Marina', short: 'Berkeley', row: ['Berkeley Marina', 9.0, 0.2, 0.4, 0.05, 'SFB1218/1', 'h', 37.8660, -122.3180, 0.3]},
  richmond: {name: 'Richmond (Marina Bay)', short: 'Richmond', row: ['Richmond (Marina Bay)', 12.5, 0.6, 0.5, 0.06, 'PCT0661/1', 's', 37.9120, -122.3520, 0.3]},
  benicia:  {name: 'Benicia', short: 'Benicia', wp: 'benicia'},
  pittsburg:{name: 'Pittsburg', short: 'Pittsburg', wp: 'pittsburg'},
  antioch:  {name: 'Antioch', short: 'Antioch', wp: 'antioch'},
  stockton: {name: 'Stockton Sailing Club', short: 'Stockton', wp: 'ssc'}
};
export function portRow(id) { var p = PORTS[id]; return p.row || WP[p.wp]; }

// Route files for detailed mode. Every pair gets a channel centreline; some pairs get alternatives.
// mod: segments (chain distance range) where amplitude is scaled and distance stretched, with a lateral shift for drawing.
export var ALT = [{id: 'shoal', name: 'San Pablo Bay shoal edge', ver: 'v1', by: 'developer', d0: 14, d1: 27, amp: 0.8, stretch: 1.04, dlat: 0.018, note: 'Stays north of the ship channel to cut the flood; about 0.5 nm longer.'}];

export function routePath(a, b, alt) {
  var ra = portRow(a), rb = portRow(b), da = ra[1], db = rb[1], dir = db >= da ? 1 : -1;
  var mid = CHAIN.map(function (k) { return WP[k]; }).filter(function (p) { return (p[1] - da) * dir > 0.05 && (db - p[1]) * dir > 0.05; });
  if (dir < 0) mid.reverse();
  var rows = [ra].concat(mid, [rb]), out = [], acc = 0;
  for (var i = 0; i < rows.length; i++) {
    var p = rows[i], inAlt = alt && p[1] >= alt.d0 && p[1] <= alt.d1;
    if (i > 0) { var q = rows[i - 1], seg = Math.abs(p[1] - q[1]), m = alt && Math.min(p[1], q[1]) >= alt.d0 - 0.01 && Math.max(p[1], q[1]) <= alt.d1 + 0.01; acc += seg * (m ? alt.stretch : 1); }
    out.push({name: p[0], d: acc, amp: dir * p[2] * (inAlt ? alt.amp : 1), lag: p[3], riv: dir * p[4], sta: p[5], conf: p[6],
      lat: p[7] + (inAlt && p[1] > alt.d0 && p[1] < alt.d1 ? alt.dlat : 0), lon: p[8], w: p[9]});
  }
  return out;
}
// ---- Routes from the route network (round 8) ----
// Network routes come as points {name, d, lat, lon, sta, conf, w, line} (src/network.js routeFromNetwork, with
// line = the leg's polyline to the next point). The synthetic tide needs amp, lag and riv at each point: they
// are taken from the old chain at the nearest chain position, and signed by the direction of travel along it.
export function chainPos(lat, lon) {
  var kx = Math.cos(lat * RAD), best = null;
  for (var i = 0; i < CHAIN.length - 1; i++) {
    var A = WP[CHAIN[i]], B = WP[CHAIN[i + 1]], ax = A[8] * kx, ay = A[7], dx = B[8] * kx - ax, dy = B[7] - ay;
    var L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((lon * kx - ax) * dx + (lat - ay) * dy) / L2)) : 0;
    var ex = ax + t * dx - lon * kx, ey = ay + t * dy - lat, e2 = ex * ex + ey * ey;
    if (!best || e2 < best.e2) best = {e2: e2, i: i, t: t, d: A[1] + t * (B[1] - A[1])};
  }
  return best;
}
export function withSynth(pts) {
  var pos = pts.map(function (p) { return chainPos(p.lat, p.lon); }), n = pts.length;
  var whole = pos[n - 1].d - pos[0].d;
  return pts.map(function (p, k) {
    var b = pos[k], A = WP[CHAIN[b.i]], B = WP[CHAIN[b.i + 1]], f = b.t;
    var step = k < n - 1 ? pos[k + 1].d - pos[k].d : pos[k].d - pos[k - 1].d;
    var dir = Math.abs(step) > 0.05 ? Math.sign(step) : (whole < 0 ? -1 : 1);
    return Object.assign({}, p, {amp: dir * (A[2] + f * (B[2] - A[2])), lag: A[3] + f * (B[3] - A[3]), riv: dir * (A[4] + f * (B[4] - A[4]))});
  });
}
// flat-earth distance in nm between {lat, lon} points (short pieces of a line)
export function flatNm(p, q) { var k = Math.cos((p.lat + q.lat) / 2 * RAD); return 60 * Math.hypot(q.lat - p.lat, (q.lon - p.lon) * k); }
// Point of sail over a leg with bends ([lat, lon] polyline), all in the leg's one wind: each straight piece is
// sailed on its own course; the result has the longest piece's description and angles, the distance-weighted
// extra-distance factor, and a speed such that v / fac is the leg's average speed made good.
export function legState(cfg, dir, spd, line) {
  var P = line.map(function (x) { return {lat: x[0], lon: x[1]}; }), L = 0, T = 0, F = 0, longest = null, lmax = -1;
  for (var i = 1; i < P.length; i++) {
    var l = flatNm(P[i - 1], P[i]); if (!(l > 0)) continue;
    var st = sailState(cfg, dir, spd, bearing(P[i - 1], P[i]));
    L += l; T += l * st.fac / Math.max(0.05, st.v); F += l * st.fac;
    if (l > lmax) { lmax = l; longest = st; }
  }
  var hd = bearing(P[0], P[P.length - 1]);
  if (!longest) return sailState(cfg, dir, spd, hd);
  var fac = F / L;
  return Object.assign({}, longest, {fac: fac, v: fac * L / T, legHd: hd});
}
export function bearing(p, q) {
  var y = Math.sin((q.lon - p.lon) * RAD) * Math.cos(q.lat * RAD);
  var x = Math.cos(p.lat * RAD) * Math.sin(q.lat * RAD) - Math.sin(p.lat * RAD) * Math.cos(q.lat * RAD) * Math.cos((q.lon - p.lon) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
export function angDiff(a, b) { var d = Math.abs(((a - b) % 360 + 360) % 360); return d > 180 ? 360 - d : d; }

// ---- Polars ----
export var PTWS = [6, 8, 10, 12, 14, 16, 20], PTWA = [40, 52, 60, 75, 90, 110, 120, 135, 150, 165, 180];
export var GW = [0.70, 0.86, 0.92, 0.98, 1.00, 1.01, 0.99, 0.93, 0.82, 0.72, 0.66];   // white sails
export var GS = [0.70, 0.86, 0.92, 0.98, 1.02, 1.06, 1.07, 1.04, 0.92, 0.78, 0.70];   // spinnaker
export var BOATS = {
  disp30: {name: '30 ft displacement keelboat', vh: 6.7, plane: 0},
  disp36: {name: '36 ft cruising keelboat', vh: 7.4, plane: 0},
  perf40: {name: '40 ft performance keelboat', vh: 8.2, plane: 0.25},
  sport25:{name: '25 ft sport boat (planing)', vh: 6.2, plane: 1}
};
export function genTable(b, spin) {
  return PTWA.map(function (a, i) {
    return PTWS.map(function (w) {
      var f = 1 - Math.exp(-w / 6.5), v = b.vh * f * (spin ? GS : GW)[i] * (a < 60 ? 0.9 + 0.1 * Math.min(1, w / 12) : 1);
      if (spin && b.plane && a >= 100) v *= 1 + b.plane * 0.7 * Math.max(0, Math.min(1, (w - 9) / 10)) * Math.sin(Math.PI * (a - 95) / 90);
      if (!b.plane) v = Math.min(v, b.vh * 1.1);
      return Math.round(v * 10) / 10;
    });
  });
}
export function genPolar(id) { var b = BOATS[id]; return {name: b.name, base: id, tws: PTWS.slice(), twa: PTWA.slice(), v: genTable(b, false), vs: genTable(b, true)}; }
export function interp1(xs, x) { if (x <= xs[0]) return [0, 0]; if (x >= xs[xs.length - 1]) return [xs.length - 2, 1]; var i = 0; while (x > xs[i + 1]) i++; return [i, (x - xs[i]) / (xs[i + 1] - xs[i])]; }
export function polarAt(P, spin, tws, twa) {
  var T = spin ? P.vs : P.v, a = interp1(P.twa, twa), w = interp1(P.tws, tws);
  var r0 = T[a[0]], r1 = T[Math.min(a[0] + 1, T.length - 1)], j = w[0], f = w[1];
  var v0 = r0[j] + f * (r0[j + 1] - r0[j]), v1 = r1[j] + f * (r1[j + 1] - r1[j]), v = v0 + a[1] * (v1 - v0);
  if (twa < P.twa[0]) v *= Math.max(0, (twa - 25) / (P.twa[0] - 25));
  if (tws < P.tws[0]) v *= tws / P.tws[0];
  return v;
}
export function vmgAngles(P, spin, tws) {
  var bu = 45, vu = -1, bd = 150, vd = -1;
  for (var a = 30; a <= 80; a++) { var x = polarAt(P, spin, tws, a) * Math.cos(a * RAD); if (x > vu) { vu = x; bu = a; } }
  for (a = 100; a <= 180; a++) { x = -polarAt(P, spin, tws, a) * Math.cos(a * RAD); if (x > vd + 1e-9) { vd = x; bd = a; } }
  return {tack: 2 * bu, gybe: 2 * (180 - bd)};
}
export function windFactor(alpha, tack, gybe) {
  var a = angDiff(alpha, 0), b = tack / 2, g = 180 - a, dl = gybe / 2;
  if (a < b) return Math.cos(a * RAD) / Math.cos(b * RAD);
  if (dl > 0 && g < dl) return Math.cos(g * RAD) / Math.cos(dl * RAD);
  return 1;
}

// Point of sail on one segment. Returns course-relative wind angle (alpha), the angle actually sailed (twa),
// distance factor, boat speed through the water (v), apparent wind angle (awa, polar mode only) and a description.
export function sailState(cfg, dir, spd, hd) {
  var alpha = angDiff(dir, hd), st = {hd: hd, dir: dir, spd: spd, alpha: alpha, twa: alpha, fac: 1, v: cfg.avg, awa: null};
  if (cfg.quick || cfg.motor) { st.desc = cfg.motor ? 'motoring' : '—'; return st; }
  // cfg.angAt: an optional lookup of the polar's angles by wind speed, for callers that ask many times (arrival odds)
  var polar = cfg.src === 'polar', ang = polar ? (cfg.angAt ? cfg.angAt(spd) : vmgAngles(cfg.P, cfg.spin, spd)) : {tack: cfg.tack, gybe: cfg.gybe};
  var b = ang.tack / 2, dl = ang.gybe / 2;
  st.tack = ang.tack; st.gybe = ang.gybe;
  st.twa = alpha < b ? b : (dl > 0 && 180 - alpha < dl ? 180 - dl : alpha);
  st.fac = windFactor(alpha, ang.tack, ang.gybe);
  st.desc = alpha < b ? 'beating (tacking)' : dl > 0 && 180 - alpha < dl ? 'running (gybing)' : st.twa < 60 ? 'close-hauled / close reach' : st.twa < 80 ? 'close reach' : st.twa < 110 ? 'beam reach' : st.twa < 150 ? 'broad reach' : 'run';
  if (polar) {
    var e = Math.max(0, Math.min(1, (st.twa - b) / Math.max(1, (180 - dl) - b)));
    st.v = polarAt(cfg.P, cfg.spin, spd, st.twa) * (cfg.effUp + e * (cfg.effDn - cfg.effUp)) / 100;
    var ax = spd * Math.cos(st.twa * RAD) + st.v, ay = spd * Math.sin(st.twa * RAD);
    st.awa = Math.atan2(ay, ax) / RAD; st.aws = Math.hypot(ax, ay);
  }
  return st;
}
// Point of sail on segment j of cfg's route, in its own wind or the general one. turn (degrees) and scale change that
// wind (arrival odds); left out, the wind is as set.
export function segState(cfg, j, turn, scale) {
  var p = cfg.pts[j], sw = cfg.segWind && cfg.segWind[j] || {}, wd = sw.dir != null ? sw.dir : cfg.wdir, ws = sw.spd != null ? sw.spd : cfg.wspd;
  if (turn) wd += turn;
  if (scale != null) ws *= scale;
  return p.line && p.line.length > 2 ? legState(cfg, wd, ws, p.line) : sailState(cfg, wd, ws, bearing(p, cfg.pts[j + 1]));
}
// speed made good along a segment (kt), never quite stopped
export function madeGood(st) { return Math.max(0.3, st.v / st.fac); }
// cfg: {pts, quick, motor, src:'avg'|'polar', avg, P, spin, effUp, effDn, tack, gybe, wdir, wspd, segWind:[{dir,spd}]}
// A point with a line (network routes) is sailed along every bend of that line to the next point (legState).
export function buildModel(cfg) {
  var pts = cfg.pts, L = pts[pts.length - 1].d, ds = 0.25, n = Math.ceil(L / ds) + 1;
  // knots: the places along the route whose current can be varied on its own (arrival odds). ka, kb: each cell's knots
  // behind and ahead; kf: how far the cell is between them. Here the route points; with NOAA the stations (attachNoaa).
  var M = {pts: pts, L: L, ds: ds, n: n, amp: [], lag: [], riv: [], conf: [], vk: [], seg: [], segInfo: [], cfg: cfg,
    knots: pts.map(function (p) { return {key: p.name, d: p.d}; }), ka: [], kb: [], kf: []};
  for (var j = 0; j < pts.length - 1; j++) M.segInfo.push(segState(cfg, j));
  for (var k = 0, js = 0; k < n; k++) {
    var s = Math.min(k * ds, L);
    while (js < pts.length - 2 && s > pts[js + 1].d) js++;
    var p = pts[js], q = pts[js + 1], f = (s - p.d) / (q.d - p.d || 1), I = M.segInfo[js];
    M.amp.push(p.amp + f * (q.amp - p.amp)); M.lag.push(p.lag + f * (q.lag - p.lag)); M.riv.push(p.riv + f * (q.riv - p.riv));
    var good = function (c) { return c === 'h' || c === 's'; };
    M.conf.push(good(p.conf) && good(q.conf) ? 'h' : 'i'); M.seg.push(js); M.vk.push(madeGood(I));
    M.ka.push(js); M.kb.push(js + 1); M.kf.push(f);
  }
  if (cfg.noaa) attachNoaa(M, cfg.noaa);
  // Route access (round 9): the segments from the start stop to the route and from the route to the finish stop
  // (points marked access) are motored at access.spd, with or without current, or skipped ("ignore the default");
  // user-defined minutes are added at the start and the end. access: {spd, start: {cur, user, extra, ignore}, finish}
  var A = cfg.access;
  M.accA = A || null; M.a0 = 0; M.a1 = 0; M.dw0 = 0; M.dw1 = 0;
  if (A) {
    if (pts.length > 2 && pts[0].access) M.a0 = pts[1].d;
    if (pts.length > 2 && pts[pts.length - 2].access) M.a1 = L - pts[pts.length - 2].d;
    var dw = function (o) { return o && o.user ? Math.max(0, +o.extra || 0) / 60 : 0; };
    M.dw0 = dw(A.start); M.dw1 = dw(A.finish);
  }
  // no current at all (NOAA could not be loaded, or none of this route's stations is): times in still water,
  // never the synthetic tide
  M.still = !!cfg.still || (!!cfg.noaa && !M.noaa);
  return M;
}

// NOAA mode: each 0.25 nm cell blends the two nearest stations along the route (A behind, B ahead),
// weighted by distance and time-shifted by the A->B lag, each projected onto the route direction at its waypoint.
export function attachNoaa(M, store) {
  var pts = M.pts, anchors = [];
  pts.forEach(function (p, i) {
    if (!p.sta || !store.st[p.sta]) return;
    var hs = [];
    if (i > 0) hs.push(bearing(pts[i - 1], p));
    if (i < pts.length - 1) hs.push(bearing(p, pts[i + 1]));
    var x = 0, y = 0; hs.forEach(function (h) { x += Math.cos(h * RAD); y += Math.sin(h * RAD); });
    var hd = Math.atan2(y, x) / RAD, st = store.st[p.sta];
    anchors.push({d: p.d, key: p.sta, G: st, c: Math.cos((st.flood - hd) * RAD)});
  });
  if (!anchors.length) return;
  // waypoints whose station could not be loaded: the stretch around them becomes interpolated (low confidence)
  var gaps = pts.filter(function (p) { return p.sta && !store.st[p.sta]; }).map(function (p) { return p.d; });
  M.noaa = true; M.anchors = anchors; M.ga = []; M.gb = []; M.ca = []; M.cb = []; M.f = []; M.lg = [];
  // one knot per station, also where two waypoints share a station
  M.knots = []; M.ka = []; M.kb = []; M.kf = M.f;
  anchors.forEach(function (a) { a.kn = M.knots.findIndex(function (x) { return x.key === a.key; }); if (a.kn < 0) { a.kn = M.knots.length; M.knots.push({key: a.key, d: a.d}); } });
  for (var k = 0, ai = 0; k < M.n; k++) {
    var s = Math.min(k * M.ds, M.L);
    while (ai < anchors.length - 2 && s >= anchors[ai + 1].d) ai++;
    var A = anchors[ai], B = anchors[Math.min(ai + 1, anchors.length - 1)], f;
    var lo = Math.min(A.d, s), hi = Math.max(B.d, s);
    if (gaps.some(function (d) { return d >= lo - 0.01 && d <= hi + 0.01; })) M.conf[k] = 'i';
    if (s <= A.d || A === B) { f = 0; B = A; } else if (s >= B.d) f = 1; else f = (s - A.d) / (B.d - A.d);
    M.ga.push(A.G); M.gb.push(B.G); M.ca.push(A.c); M.cb.push(B.c); M.f.push(f); M.ka.push(A.kn); M.kb.push(B.kn);
    M.lg.push(A === B ? 0 : store.lag(A.key, B.key, A.c * B.c < 0 ? -1 : 1));
  }
}
export function gridV(G, t) {
  var x = (t - G.a) / G.step, i = Math.floor(x);
  if (i < 0) return G.g[0]; if (i >= G.n - 1) return G.g[G.n - 1];
  return G.g[i] + (x - i) * (G.g[i + 1] - G.g[i]);
}
// lag (h) of B behind A: maximises the correlation of A(t) and sgn·B(t + lag) over three days, within ±3 h.
// sgn = -1 when the two stations' flood directions point opposite ways along the route.
export function stationLag(GA, GB, sgn) {
  var t0 = Math.max(GA.a, GB.a) + 24, best = 0, bc = -2;
  for (var L = -3; L <= 3.001; L += 0.1) {
    var sab = 0, saa = 0, sbb = 0;
    for (var t = t0; t < t0 + 72; t += 0.1) { var a = gridV(GA, t), b = gridV(GB, t + L); sab += a * b; saa += a * a; sbb += b * b; }
    var c = (sgn || 1) * sab / Math.sqrt(saa * sbb || 1);
    if (c > bc) { bc = c; best = L; }
  }
  if (Math.abs(best) > 2.9 || bc < 0.5) return 0; // no clear match: blend without a time shift
  return Math.round(best * 10) / 10;
}

// Precomputed tide table (1-min steps)
export var TT = {a: 0, n: 0, tab: null};
export function prepTide(tuA, tuB) {
  if (TT.tab && tuA >= TT.a && tuB <= TT.a + (TT.n - 2) / 60) return;
  TT.a = Math.floor(tuA); TT.n = Math.ceil((tuB - TT.a) * 60) + 2; TT.tab = new Float64Array(TT.n);
  for (var i = 0; i < TT.n; i++) TT.tab[i] = tide(TT.a + i / 60);
}
export function tideF(tu) {
  var x = (tu - TT.a) * 60, i = Math.floor(x);
  if (!TT.tab || i < 0 || i >= TT.n - 1) return tide(tu);
  var f = x - i; return TT.tab[i] + f * (TT.tab[i + 1] - TT.tab[i]);
}
// pt (optional, one run of the arrival odds): pt.a[i] = strength factor and pt.s[i] = time shift (h, + later) at knot i.
// All factors 1 and shifts 0 give exactly the same current as no pt.
export function uAt(M, k, tu, shift, pt) {
  if (M.still) return 0;
  var i = M.ka[k], j = M.kb[k], f = M.kf[k];
  if (!M.noaa) {
    if (!pt) return M.amp[k] * tideF(tu - M.lag[k] - shift) - M.riv[k];
    return (pt.a[i] + f * (pt.a[j] - pt.a[i])) * (M.amp[k] * tideF(tu - M.lag[k] - shift - (pt.s[i] + f * (pt.s[j] - pt.s[i]))) - M.riv[k]);
  }
  var t = tu - shift, L = M.lg[k];
  if (!pt) return (1 - f) * M.ca[k] * gridV(M.ga[k], t - f * L) + (f ? f * M.cb[k] * gridV(M.gb[k], t + (1 - f) * L) : 0);
  return (1 - f) * M.ca[k] * pt.a[i] * gridV(M.ga[k], t - f * L - pt.s[i]) + (f ? f * M.cb[k] * pt.a[j] * gridV(M.gb[k], t + (1 - f) * L - pt.s[j]) : 0);
}
// Boat speed factor of one run, dt hours after leaving, on segment j: the whole trip's (pt.v), the slow change along the
// way (pt.w, one value per pt.dt hours) and the changed wind (pt.g per segment; null without a polar).
export function speedFactor(pt, dt, j) {
  var i = Math.floor(dt / pt.dt), w = pt.w[i < pt.w.length ? i : pt.w.length - 1];
  return pt.v * w * (pt.g ? pt.g[j] : 1);
}

// One trip. vm = speed multiplier (spread). pt = one run of the arrival odds (src/odds.js), or nothing.
// Returns T, ben (trip-average current), minU / maxU (most adverse / most favourable current met, with where (s nm)
// and when (hours after departure) each happens), stall, tr = [[tRel, s, u]]
export function transit(M, tu0, vm, shift, rec, pt) {
  var s = 0, t = tu0, h = 0.05, sumU = 0, minU = 1e9, maxU = -1e9, minS = 0, minT = 0, maxS = 0, maxT = 0, stall = 0, tr = rec ? [] : null;
  shift = shift || 0; vm = vm || 1;
  t += M.dw0 || 0;   // user-defined minutes before reaching the start of the route access
  while (true) {
    var k = Math.min(M.n - 1, Math.round(s / M.ds));
    var acc = !M.accA ? null : s < M.a0 ? M.accA.start : M.a1 && s > M.L - M.a1 ? M.accA.finish : null;
    if (acc && acc.ignore) { if (s < M.a0) { s = M.a0; continue; } break; }   // no time for this access segment
    var u = uAt(M, k, t, shift, pt); if (acc && !acc.cur) u = 0;
    var sog = (acc ? M.accA.spd || 5 : pt ? M.vk[k] * vm * speedFactor(pt, t - tu0, M.seg[k]) : M.vk[k] * vm) + u;
    if (sog < 0.2) { sog = 0.2; stall += h; }
    if (rec) tr.push([t - tu0, s, u]);
    var step = sog * h;
    if (u < minU) { minU = u; minS = s; minT = t - tu0; }
    if (u > maxU) { maxU = u; maxS = s; maxT = t - tu0; }
    if (s + step >= M.L) { var f = (M.L - s) / step; t += h * f; sumU += u * h * f; break; }
    s += step; t += h; sumU += u * h;
    if (t - tu0 > 48) break;
  }
  t += M.dw1 || 0;   // user-defined minutes after the finish access
  var T = t - tu0;
  if (rec) tr.push([T, M.L, tr.length ? tr[tr.length - 1][2] : 0]);
  return {T: T, ben: sumU / T, minU: minU, maxU: maxU, minS: minS, minT: minT, maxS: maxS, maxT: maxT, stall: stall, tr: tr};
}
export function solveDep(M, tuA, vm, shift) {
  var lo = tuA - 48, hi = tuA;
  for (var i = 0; i < 24; i++) { var mid = (lo + hi) / 2, r = transit(M, mid, vm, shift); if (mid + r.T > tuA) hi = mid; else lo = mid; if (hi - lo < 1 / 60) break; }
  return lo;
}
// elapsed time at distance s along a recorded track
export function timeAt(tr, s) {
  var lo = 0, hi = tr.length - 1;
  if (s <= tr[0][1]) return tr[0][0];
  if (s >= tr[hi][1]) return tr[hi][0];
  while (hi - lo > 1) { var m = (lo + hi) >> 1; if (tr[m][1] < s) lo = m; else hi = m; }
  var a = tr[lo], b = tr[hi]; return a[0] + (s - a[1]) / ((b[1] - a[1]) || 1) * (b[0] - a[0]);
}

// ---- Time and sun (Pacific time, US DST rules) ----
export function isDST(y, m, d) {
  if (m < 3 || m > 11) return false; if (m > 3 && m < 11) return true;
  var first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), firstSun = 1 + ((7 - first) % 7);
  return m === 3 ? d >= firstSun + 7 : d < firstSun;
}
export function sun(y, m, d, off) {
  var N = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5) + 1, g = 2 * Math.PI / 365 * (N - 1);
  var eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  var dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  var HA = function (zen) { return Math.acos(Math.cos(zen * RAD) / (Math.cos(LAT * RAD) * Math.cos(dec)) - Math.tan(LAT * RAD) * Math.tan(dec)) / RAD; };
  var ha = HA(90.833), hn = HA(102); // sunrise/sunset; nautical twilight (sun 12° below the horizon)
  var loc = function (min) { return min / 60 - off; };
  return {rise: loc(720 - 4 * (LNG + ha) - eq), noon: loc(720 - 4 * LNG - eq), set: loc(720 - 4 * (LNG - ha) - eq),
    ndawn: loc(720 - 4 * (LNG + hn) - eq), ndusk: loc(720 - 4 * (LNG - hn) - eq)};
}
export var DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'], MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function dayInfo(y, m, d) {
  var dt = new Date(Date.UTC(y, m - 1, d)); y = dt.getUTCFullYear(); m = dt.getUTCMonth() + 1; d = dt.getUTCDate();
  var off = isDST(y, m, d) ? 7 : 8, s = sun(y, m, d, off);
  return {y: y, m: m, d: d, off: off, t0: (Date.UTC(y, m - 1, d) - EPOCH) / 3.6e6 + off, rise: s.rise, noon: s.noon, set: s.set, ndawn: s.ndawn, ndusk: s.ndusk,
    key: y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'),
    short: DOW[dt.getUTCDay()] + ' ' + d, long: DOW[dt.getUTCDay()] + ' ' + MON[m - 1] + ' ' + d};
}
// ---- Moon phase (Meeus, ch. 49: mean lunation + main periodic terms; about ±1 h) ----
export var JD0 = 2461041.5; // JD of EPOCH (2026-01-01 00:00 UTC)
export function moonEvent(k, full) { // k = lunation number from 2000-01-06; returns tu (hours since EPOCH, UTC)
  var kk = k + (full ? 0.5 : 0), T = kk / 1236.85, jd = 2451550.09766 + 29.530588861 * kk + 0.00015437 * T * T;
  var Ms = (2.5534 + 29.10535670 * kk) * RAD, Mm = (201.5643 + 385.81693528 * kk) * RAD;
  jd += full ? -0.40614 * Math.sin(Mm) + 0.17302 * Math.sin(Ms) + 0.01614 * Math.sin(2 * Mm) : -0.40720 * Math.sin(Mm) + 0.17241 * Math.sin(Ms) + 0.01608 * Math.sin(2 * Mm);
  return (jd - JD0) * 24;
}
export function moonAt(tu) { // p: 0 new, 0.5 full
  var k = Math.floor((tu / 24 + JD0 - 2451550.09766) / 29.530588861), a = moonEvent(k, false);
  if (a > tu) { k--; a = moonEvent(k, false); }
  var b = moonEvent(k + 1, false); if (b <= tu) { k++; a = b; b = moonEvent(k + 1, false); }
  var f = moonEvent(k, true), p = tu < f ? 0.5 * (tu - a) / (f - a) : 0.5 + 0.5 * (tu - f) / (b - f);
  return {p: p, illum: (1 - Math.cos(2 * Math.PI * p)) / 2, k: k};
}
export function moonName(p) { return p < 0.03 || p > 0.97 ? 'New moon' : p < 0.22 ? 'Waxing crescent' : p < 0.28 ? 'First quarter' : p < 0.47 ? 'Waxing gibbous' : p < 0.53 ? 'Full moon' : p < 0.72 ? 'Waning gibbous' : p < 0.78 ? 'Last quarter' : 'Waning crescent'; }
// new and full moons between tuA and tuB, plus the nearest of each type outside the range
export function moonEvents(tuA, tuB) {
  var k0 = moonAt(tuA).k - 1, out = [];
  for (var k = k0; k < k0 + 6; k++) for (var full = 0; full < 2; full++) out.push({tu: moonEvent(k, !!full), full: !!full});
  return out.sort(function (a, b) { return a.tu - b.tu; });
}
export function fmtT(h) {
  var dd = Math.floor(h / 24), x = Math.round((h - dd * 24) * 60); if (x === 1440) { x = 0; dd++; }
  var s = String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
  return dd > 0 ? s + ' +' + dd + 'd' : dd < 0 ? s + ' −' + (-dd) + 'd' : s;
}
export function fmtDur(h) { var m = Math.round(h * 60); return Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); }
export function fmtKt(u) { return (u > 0.005 ? '+' : u < -0.005 ? '−' : '') + Math.abs(u).toFixed(1) + ' kt'; }
export function fmtMin(h) { var m = Math.round(h * 60); return m === 0 ? '0' : (m > 0 ? '+' : '−') + Math.abs(m) + ' min'; }
// signed H:MM from minutes; zero -> '0:00' (or dash when asked)
export function fmtHMm(m, dash) { m = Math.round(m); if (m === 0) return dash ? '—' : '0:00'; var a = Math.abs(m); return (m > 0 ? '+' : '−') + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0'); }
// light at a local hour h of a day (h may run past 24): 'rise' / 'set' within one nautical-twilight length of
// sunrise or sunset, 'night' otherwise in the dark, '' in daylight
export function lightAt(day, h) {
  var sh = Math.floor(h / 24) * 24, x = h - sh, tr = day.rise - day.ndawn, ts = day.ndusk - day.set;
  if (Math.abs(x - day.rise) <= tr) return 'rise';
  if (Math.abs(x - day.set) <= ts) return 'set';
  return x < day.rise || x > day.set ? 'night' : '';
}

