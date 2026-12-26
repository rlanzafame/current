// Distance from a route line to the shoreline file (data/shoreline.json: coast, piers, breakwaters, submerged ruins).
// Pure functions, no DOM: used by the line review page and the tests.
// Lines are [lat, lon] arrays (like the network); the shoreline is GeoJSON ([lon, lat]).

const BIN = 0.01;   // degrees, about 1 km
const KX = Math.cos(38 * Math.PI / 180) * 111320, KY = 110574;   // metres per degree near 38°N
const key = (i, j) => i + ',' + j;

// spatial index of shoreline segments: bins of ~1 km, each holding [x1, y1, x2, y2, kind] in metres
export function shoreIndex(geojson) {
  const bins = new Map();
  for (const f of geojson.features) for (const l of f.geometry.coordinates) for (let k = 1; k < l.length; k++) {
    const [a, b] = [l[k - 1], l[k]], s = [a[0] * KX, a[1] * KY, b[0] * KX, b[1] * KY, f.properties.kind];
    const i0 = Math.floor(Math.min(a[0], b[0]) / BIN), i1 = Math.floor(Math.max(a[0], b[0]) / BIN);
    const j0 = Math.floor(Math.min(a[1], b[1]) / BIN), j1 = Math.floor(Math.max(a[1], b[1]) / BIN);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k_ = key(i, j); if (!bins.has(k_)) bins.set(k_, []); bins.get(k_).push(s); }
  }
  return bins;
}

function ptSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / L)) : 0;
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
}
function cross(a, b, c, d) {   // do segments ab and cd cross
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
// shortest distance between two segments, 0 if they cross
export function segSeg(a, b, c, d) {
  if (cross(a, b, c, d)) return 0;
  return Math.min(ptSeg(a[0], a[1], c[0], c[1], d[0], d[1]), ptSeg(b[0], b[1], c[0], c[1], d[0], d[1]),
    ptSeg(c[0], c[1], a[0], a[1], b[0], b[1]), ptSeg(d[0], d[1], a[0], a[1], b[0], b[1]));
}

// closest approach of a [lat, lon] line to the shoreline: {m: metres, at: [lat, lon] on the line, kind}
// Only shoreline within `reachM` (default 2 km) is searched; farther returns {m: Infinity}.
export function closestShore(index, line, reachM = 2000) {
  let best = {m: Infinity, at: null, kind: null};
  const pad = reachM / KY;
  for (let k = 1; k < line.length; k++) {
    const p = line[k - 1], q = line[k], a = [p[1] * KX, p[0] * KY], b = [q[1] * KX, q[0] * KY];
    const i0 = Math.floor((Math.min(p[1], q[1]) - pad) / BIN), i1 = Math.floor((Math.max(p[1], q[1]) + pad) / BIN);
    const j0 = Math.floor((Math.min(p[0], q[0]) - pad) / BIN), j1 = Math.floor((Math.max(p[0], q[0]) + pad) / BIN);
    const seen = new Set();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const s of index.get(key(i, j)) || []) {
      if (seen.has(s)) continue; seen.add(s);
      const d = segSeg(a, b, [s[0], s[1]], [s[2], s[3]]);
      if (d < best.m) {
        // the point on the route segment nearest the shoreline segment's midpoint, for showing where
        const mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
        const t = L ? Math.max(0, Math.min(1, ((mx - a[0]) * dx + (my - a[1]) * dy) / L)) : 0;
        best = {m: d, at: [(a[1] + t * dy) / KY, (a[0] + t * dx) / KX], kind: s[4]};
      }
    }
  }
  return best;
}
