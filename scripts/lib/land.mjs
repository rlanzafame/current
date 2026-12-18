// Land/water raster for the Bay–Delta, built from NOAA ENC data fetched by scripts/fetch-enc.mjs:
//   land areas at harbour scale where a harbour cell covers the area, approach scale elsewhere,
//   plus piers, breakwaters and wharves (shoreline constructions) drawn as land.
// Used by scripts that check and fix route lines (never by the pages). Cell size about 25 m.
import {readFileSync, existsSync} from 'node:fs';

export const BOX = {lo0: -122.62, lo1: -121.25, la0: 37.68, la1: 38.25};
const DLA = 0.000225, DLO = 0.000285;   // ~25 m in both directions at 38°N
export const NX = Math.ceil((BOX.lo1 - BOX.lo0) / DLO), NY = Math.ceil((BOX.la1 - BOX.la0) / DLA);
export const cx = lon => Math.floor((lon - BOX.lo0) / DLO), cy = lat => Math.floor((BOX.la1 - lat) / DLA);
export const lonOf = x => BOX.lo0 + (x + 0.5) * DLO, latOf = y => BOX.la1 - (y + 0.5) * DLA;
export const CELL_NM = 25 / 1852;

const load = (dir, name) => { const f = `${dir}/${name}.geojson`; if (!existsSync(f)) throw new Error(`missing ${f}: run scripts/fetch-enc.mjs first`); return JSON.parse(readFileSync(f, 'utf8')).features; };
const polys = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
const lines = g => !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : [];

// even-odd scanline fill of one polygon (all its rings) into mask
function fill(mask, rings) {
  let y0 = Infinity, y1 = -Infinity;
  for (const r of rings) for (const p of r) { const y = cy(p[1]); if (y < y0) y0 = y; if (y > y1) y1 = y; }
  y0 = Math.max(0, y0); y1 = Math.min(NY - 1, y1);
  for (let y = y0; y <= y1; y++) {
    const la = latOf(y), xs = [];
    for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
      const [x1, y1_] = r[k], [x2, y2] = r[i];
      if ((y1_ > la) !== (y2 > la)) xs.push(x1 + (la - y1_) * (x2 - x1) / (y2 - y1_));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = Math.max(0, Math.ceil((xs[i] - BOX.lo0) / DLO - 0.5)), b = Math.min(NX - 1, Math.floor((xs[i + 1] - BOX.lo0) / DLO - 0.5));
      for (let x = a; x <= b; x++) mask[y * NX + x] = 1;
    }
  }
}
// Every cell a straight [lon, lat] segment passes through (grid walk, Amanatides & Woo), so that a thin
// structure drawn this way forms an unbroken barrier and a line checked this way cannot slip through one.
function walk(lo0, la0, lo1, la1, cb) {
  const fx0 = (lo0 - BOX.lo0) / DLO, fy0 = (BOX.la1 - la0) / DLA, fx1 = (lo1 - BOX.lo0) / DLO, fy1 = (BOX.la1 - la1) / DLA;
  let x = Math.floor(fx0), y = Math.floor(fy0); const X = Math.floor(fx1), Y = Math.floor(fy1);
  const dx = fx1 - fx0, dy = fy1 - fy0, sx = Math.sign(dx), sy = Math.sign(dy);
  const tdx = dx ? Math.abs(1 / dx) : Infinity, tdy = dy ? Math.abs(1 / dy) : Infinity;
  let tx = dx ? (sx > 0 ? x + 1 - fx0 : fx0 - x) * tdx : Infinity, ty = dy ? (sy > 0 ? y + 1 - fy0 : fy0 - y) * tdy : Infinity;
  for (let k = 0; k < 1e6; k++) {
    if (cb(x, y) === false) return;
    if (x === X && y === Y) return;
    if (tx < ty) { x += sx; tx += tdx; } else { y += sy; ty += tdy; }
  }
}
function stroke(mask, pts, cover, wantCover) {
  for (let i = 1; i < pts.length; i++) walk(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], (x, y) => {
    if (x < 0 || y < 0 || x >= NX || y >= NY) return;
    if (cover && cover[y * NX + x] !== wantCover) return;
    mask[y * NX + x] = 1;
  });
}

// every shoreline construction is a barrier, including always-submerged ones (WATLEV 3: ruins such as the
// outer Berkeley Pier, submerged pilings), which keels must avoid too
export const barrier = () => true;
export const submerged = f => String(f.properties.WATLEV) === '3';

// Rocks, obstructions (snags, piles, foul ground) and obstruction areas from the harbour charts (fetched:
// harbour/34 harbour/33 harbour/156), drawn into mask as hazards: points with a ~50 m margin, areas filled.
// Obstructions charted deeper than 3 m (VALSOU) are left out. Returns how many were drawn.
export function addHazards(dir, mask) {
  let n = 0;
  for (const name of ['harbour_34', 'harbour_33', 'harbour_156']) {
    if (!existsSync(`${dir}/${name}.geojson`)) continue;
    for (const f of load(dir, name)) {
      const g = f.geometry; if (!g || (f.properties.VALSOU != null && f.properties.VALSOU > 3)) continue;
      const pts = g.type === 'Point' ? [g.coordinates] : g.type === 'MultiPoint' ? g.coordinates : [];
      for (const [lo, la] of pts) {
        const x0 = cx(lo), y0 = cy(la);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = x0 + dx, y = y0 + dy; if (dx * dx + dy * dy <= 4 && x >= 0 && y >= 0 && x < NX && y < NY) mask[y * NX + x] = 1; }
        n++;
      }
      for (const p of polys(g)) { fill(mask, p); for (const r of p) stroke(mask, r); n++; }
    }
  }
  return n;
}

export function buildLand(dir) {
  const H = new Uint8Array(NX * NY), LH = new Uint8Array(NX * NY), LA = new Uint8Array(NX * NY), land = new Uint8Array(NX * NY);
  for (const f of load(dir, 'coverage_4')) for (const p of polys(f.geometry)) fill(H, p);
  for (const f of load(dir, 'harbour_233')) for (const p of polys(f.geometry)) fill(LH, p);
  for (const f of load(dir, 'approach_238')) for (const p of polys(f.geometry)) fill(LA, p);
  for (let i = 0; i < land.length; i++) land[i] = H[i] ? LH[i] : LA[i];
  // shoreline constructions: piers, breakwaters, wharves (harbour inside harbour cover, approach outside)
  // structures are drawn as land whatever their water level (see barrier above)
  for (const f of load(dir, 'harbour_85').filter(barrier)) for (const l of lines(f.geometry)) stroke(land, l, H, 1);
  for (const f of load(dir, 'approach_89').filter(barrier)) for (const l of lines(f.geometry)) stroke(land, l, H, 0);
  // structure areas, and their outlines so narrow ones are unbroken
  const A = new Uint8Array(NX * NY);
  for (const f of load(dir, 'harbour_138').filter(barrier)) for (const p of polys(f.geometry)) { fill(A, p); for (const r of p) stroke(A, r); }
  for (let i = 0; i < A.length; i++) if (A[i] && H[i]) land[i] = 1;
  A.fill(0);
  for (const f of load(dir, 'approach_143').filter(barrier)) for (const p of polys(f.geometry)) { fill(A, p); for (const r of p) stroke(A, r); }
  for (let i = 0; i < A.length; i++) if (A[i] && !H[i]) land[i] = 1;
  return {land, cover: H};
}

// cells whose charted depth area has a least depth (DRVAL1) of at least minM metres below chart datum:
// harbour-scale depth areas (layer 227) inside harbour cover, approach (232) elsewhere
export function buildDeep(dir, minM, cover) {
  const DH = new Uint8Array(NX * NY), HH = new Uint8Array(NX * NY), DA = new Uint8Array(NX * NY), out = new Uint8Array(NX * NY);
  // 5 cm slack: charted bands are in metres (1.8, 3.6, ...), so "6 ft" (1.83 m) must include the 1.8 m band
  for (const f of load(dir, 'harbour_227')) for (const p of polys(f.geometry)) { fill(HH, p); if (f.properties.DRVAL1 >= minM - 0.05) fill(DH, p); }
  for (const f of load(dir, 'approach_232')) if (f.properties.DRVAL1 >= minM - 0.05) for (const p of polys(f.geometry)) fill(DA, p);
  // dredged channels (harbour/228, approach/233; DRVAL1 = maintained depth) are not in the depth-area layers
  for (const [name, mask, any] of [['harbour_228', DH, HH], ['approach_233', DA, null]]) {
    if (!existsSync(`${dir}/${name}.geojson`)) continue;
    for (const f of load(dir, name)) for (const p of polys(f.geometry)) { if (any) fill(any, p); if (f.properties.DRVAL1 >= minM - 0.05) fill(mask, p); }
  }
  // harbour depths where the harbour layer has any (the cached harbour layer has gaps, e.g. the San Joaquin), else approach
  for (let i = 0; i < out.length; i++) out[i] = cover[i] && HH[i] ? DH[i] : DA[i];
  return out;
}

// cells covered by any chart (harbour or approach scale); outside them the land grid has no data, not water
export function buildCharted(dir) {
  const C = new Uint8Array(NX * NY);
  for (const name of ['coverage_4', 'coverage_3']) for (const f of load(dir, name)) for (const p of polys(f.geometry)) fill(C, p);
  return C;
}

// distance to land in cells (two-pass chamfer 3-4, divided by 3)
export function clearance(land) {
  const d = new Float32Array(NX * NY);
  for (let i = 0; i < d.length; i++) d[i] = land[i] ? 0 : 1e9;
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    const i = y * NX + x; let v = d[i]; if (!v) continue;
    if (x > 0) v = Math.min(v, d[i - 1] + 3);
    if (y > 0) { v = Math.min(v, d[i - NX] + 3); if (x > 0) v = Math.min(v, d[i - NX - 1] + 4); if (x < NX - 1) v = Math.min(v, d[i - NX + 1] + 4); }
    d[i] = v;
  }
  for (let y = NY - 1; y >= 0; y--) for (let x = NX - 1; x >= 0; x--) {
    const i = y * NX + x; let v = d[i]; if (!v) continue;
    if (x < NX - 1) v = Math.min(v, d[i + 1] + 3);
    if (y < NY - 1) { v = Math.min(v, d[i + NX] + 3); if (x < NX - 1) v = Math.min(v, d[i + NX + 1] + 4); if (x > 0) v = Math.min(v, d[i + NX - 1] + 4); }
    d[i] = v;
  }
  for (let i = 0; i < d.length; i++) d[i] /= 3;
  return d;
}

// cells along a [lat, lon] segment
export function cellsOn(a, b) {
  const out = []; walk(a[1], a[0], b[1], b[0], (x, y) => { out.push([x, y]); }); return out;
}
// smallest clearance (cells) along a [lat, lon] segment; 0 = touches land
export function segClear(clr, a, b) {
  let m = Infinity;
  for (const [x, y] of cellsOn(a, b)) { if (x < 0 || y < 0 || x >= NX || y >= NY) continue; m = Math.min(m, clr[y * NX + x]); if (!m) return 0; }
  return m;
}

// A* through water from a to b ([lat, lon]), inside a box around them. Cost favours water away from land:
// step * (1 + w / (clearance + 0.5)). Returns [lat, lon] points (cell centres) or null.
export function waterPath(land, clr, a, b, {w = 6, margin = 0.06, minClear = 1} = {}) {
  const ax = cx(a[1]), ay = cy(a[0]), bx = cx(b[1]), by = cy(b[0]);
  const m = Math.ceil(margin / DLO);
  const X0 = Math.max(0, Math.min(ax, bx) - m), X1 = Math.min(NX - 1, Math.max(ax, bx) + m);
  const Y0 = Math.max(0, Math.min(ay, by) - m), Y1 = Math.min(NY - 1, Math.max(ay, by) + m);
  const W = X1 - X0 + 1, Hh = Y1 - Y0 + 1, g = new Float64Array(W * Hh).fill(Infinity), from = new Int32Array(W * Hh).fill(-1);
  const ok = (x, y) => !land[y * NX + x] && clr[y * NX + x] >= minClear;
  const near = (x0, y0) => { // closest acceptable cell to an end point (end points may sit in a basin or on a line)
    for (let r = 0; r < 40; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = x0 + dx, y = y0 + dy; if (x >= X0 && x <= X1 && y >= Y0 && y <= Y1 && ok(x, y)) return [x, y];
    } return null;
  };
  const s = near(ax, ay), t = near(bx, by); if (!s || !t) return null;
  // binary heap
  const heap = [], push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m_ = k; if (l < heap.length && heap[l][0] < heap[m_][0]) m_ = l; if (r < heap.length && heap[r][0] < heap[m_][0]) m_ = r; if (m_ === k) break; [heap[m_], heap[k]] = [heap[k], heap[m_]]; k = m_; } } return top; };
  const id = (x, y) => (y - Y0) * W + (x - X0), si = id(...s), ti = id(...t);
  g[si] = 0; push(0, si);
  const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
  const done = new Uint8Array(W * Hh);
  while (heap.length) {
    const [, i] = pop(); if (done[i]) continue; done[i] = 1; if (i === ti) break;
    const x = i % W + X0, y = Math.floor(i / W) + Y0;
    for (const [dx, dy, L] of D) {
      const nx = x + dx, ny = y + dy; if (nx < X0 || nx > X1 || ny < Y0 || ny > Y1 || !ok(nx, ny)) continue;
      if (dx && dy && !(ok(x + dx, y) && ok(x, y + dy))) continue;   // no cutting a land corner diagonally
      const j = id(nx, ny), c = g[i] + L * (1 + w / (clr[ny * NX + nx] + 0.5));
      if (c < g[j]) { g[j] = c; from[j] = i; push(c + Math.hypot(nx - t[0], ny - t[1]), j); }
    }
  }
  if (!done[ti]) return null;
  const path = []; for (let i = ti; i !== -1; i = from[i]) path.push([latOf(Math.floor(i / W) + Y0), lonOf(i % W + X0)]);
  return path.reverse();
}

// Fewest points that keep every segment in water with at least `need` cells of clearance where the original
// path had it (greedy: from each kept point, jump to the farthest point still reachable in a straight line).
export function simplifyWater(clr, pts, need = 2) {
  const out = [pts[0]]; let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    // a shortcut must never touch land, and must keep `need` cells clear where the detailed path did
    for (; j > i + 1; j--) { const c = segClear(clr, pts[i], pts[j]); if (c >= Math.max(1, Math.min(need, pathMin(clr, pts, i, j)))) break; }
    out.push(pts[j]); i = j;
  }
  return out;
}
function pathMin(clr, pts, i, j) { let m = Infinity; for (let k = i; k < j; k++) m = Math.min(m, segClear(clr, pts[k], pts[k + 1])); return m; }
