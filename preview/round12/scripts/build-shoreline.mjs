// Builds the shoreline line files from NOAA ENC data (fetch it first with scripts/fetch-enc.mjs):
//   data/shoreline.json         coastline + piers/breakwaters, ~5 m detail: the "Shoreline (NOAA ENC)" map layer
//                               and the land check in the tests
//   data/shoreline-coarse.json  outline of the land grid at ~40 m detail: line drawings and route thumbnails
// Harbour-scale data is used where a harbour chart cell covers the area, approach scale elsewhere.
// The files are ours to edit by hand during development (GeoJSON, [lon, lat]); re-running this script
// overwrites them, so record hand edits in research/GEODATA.md.
//   node scripts/build-shoreline.mjs <enc-cache-dir>
import {readFileSync, writeFileSync} from 'node:fs';
import {buildLand, buildCharted, submerged, NX, NY, cx, cy, lonOf, latOf} from './lib/land.mjs';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/build-shoreline.mjs <enc-cache-dir>'); process.exit(1); }
const {cover} = buildLand(dir);
const inHarbour = (lon, lat) => { const x = cx(lon), y = cy(lat); return x >= 0 && y >= 0 && x < NX && cover[y * NX + x] === 1; };
// lines, and the outlines of structure areas (piers drawn as areas, e.g. the Berkeley Pier ruins)
const lines = g => !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : [];
const read = name => JSON.parse(readFileSync(`${dir}/${name}.geojson`, 'utf8')).features;

// keep the parts of each line whose segment midpoints fall inside (harbour) or outside (approach) harbour cover
function clip(features, wantHarbour) {
  const out = [];
  for (const f of features) for (const l of lines(f.geometry)) {
    let cur = [];
    for (let i = 1; i < l.length; i++) {
      const m = [(l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2];
      if (inHarbour(m[0], m[1]) === wantHarbour) { if (!cur.length) cur.push(l[i - 1]); cur.push(l[i]); }
      else if (cur.length) { out.push(cur); cur = []; }
    }
    if (cur.length) out.push(cur);
  }
  return out;
}
// join lines that end where another starts (ENC splits coastline at cell and feature edges)
// Ends within about 10 m (4 decimals) count as the same point, and lines may be joined either way round,
// because harbour- and approach-scale pieces and neighbouring chart cells do not meet exactly.
function join(ls) {
  const key = p => p[0].toFixed(4) + ',' + p[1].toFixed(4), ends = new Map(), used = new Set(), out = [];
  const add = (k, v) => { if (!ends.has(k)) ends.set(k, []); ends.get(k).push(v); };
  ls.forEach((l, i) => { add(key(l[0]), [i, false]); add(key(l.at(-1)), [i, true]); });   // [line, joins at its end]
  const next = p => (ends.get(key(p)) || []).find(([j]) => !used.has(j));
  ls.forEach((l, i) => {
    if (used.has(i)) return; used.add(i); let cur = l.slice();
    for (;;) { const nx = next(cur.at(-1)); if (!nx) break; used.add(nx[0]); const s = nx[1] ? ls[nx[0]].slice().reverse() : ls[nx[0]]; cur = cur.concat(s.slice(1)); }
    for (;;) { const nx = next(cur[0]); if (!nx) break; used.add(nx[0]); const s = nx[1] ? ls[nx[0]] : ls[nx[0]].slice().reverse(); cur = s.slice(0, -1).concat(cur); }
    out.push(cur);
  });
  return out;
}
// Douglas–Peucker in metres (local flat projection)
function simplify(l, tolM) {
  if (l.length < 3) return l;
  const kx = Math.cos(l[0][1] * Math.PI / 180) * 111320, ky = 110574, keep = new Uint8Array(l.length); keep[0] = keep[l.length - 1] = 1;
  const st = [[0, l.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const ax = l[a][0] * kx, ay = l[a][1] * ky, bx = l[b][0] * kx, by = l[b][1] * ky, L = Math.hypot(bx - ax, by - ay);
    // closed rings (pier areas) have a zero-length chord: use the distance from the shared end point instead
    for (let i = a + 1; i < b; i++) {
      const px = l[i][0] * kx, py = l[i][1] * ky;
      const d = L < 1e-6 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tolM) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return l.filter((_, i) => keep[i]);
}
const lenM = l => l.reduce((s, p, i) => i ? s + Math.hypot((p[0] - l[i - 1][0]) * 87900, (p[1] - l[i - 1][1]) * 111000) : 0, 0);
const r5 = l => l.map(p => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]);

const parts = {
  coast: [...clip(read('harbour_84'), true), ...clip(read('approach_88'), false)],
  structure: [...clip(read('harbour_85').filter(f => !submerged(f)), true), ...clip(read('harbour_138').filter(f => !submerged(f)), true),
    ...clip(read('approach_89').filter(f => !submerged(f)), false), ...clip(read('approach_143').filter(f => !submerged(f)), false)],
  // always under water (ruins, submerged pilings): drawn dashed, still avoided by route lines
  submerged: [...clip(read('harbour_85').filter(submerged), true), ...clip(read('harbour_138').filter(submerged), true),
    ...clip(read('approach_89').filter(submerged), false), ...clip(read('approach_143').filter(submerged), false)]
};
function make(tol, minCoast, minStruct, about) {
  const features = Object.entries(parts).map(([kind, ls]) => {
    const keep = join(ls).map(l => simplify(l, tol)).filter(l => lenM(l) >= (kind === 'coast' ? minCoast : minStruct)).map(r5).filter(l => l.length > 1);
    return {type: 'Feature', properties: {kind}, geometry: {type: 'MultiLineString', coordinates: keep}};
  });
  return {type: 'FeatureCollection', name: 'shoreline',
    meta: {about, source: 'NOAA ENC via ENC Direct to GIS (encdirect.noaa.gov): Coastline and Shoreline Construction, harbour scale where covered, approach scale elsewhere', built: new Date().toISOString().slice(0, 10), detail_m: tol},
    features};
}
const full = make(5, 0, 0, 'Shoreline and piers/breakwaters for the route map and the land check. Not for navigation.');

// Coarse drawing: the outline of the ~25 m land grid (land areas, coastline, seawalls, docks and piers together),
// so every shore is one closed line even where the chart splits it into coastline and constructions.
// An edge facing a cell that no chart covers is the edge of the data, not a shore, and is left out. So is an
// edge exactly on the border between harbour- and approach-scale charts: there the two disagree about land.
function outline(land, charted, cover, tol, minM) {
  const DLO = lonOf(1) - lonOf(0), DLA = latOf(0) - latOf(1), lon0 = lonOf(0) - DLO / 2, lat0 = latOf(0) + DLA / 2;
  const L = (x, y) => x < 0 || y < 0 || x >= NX || y >= NY || !charted[y * NX + x] ? null : land[y * NX + x] ? 1 : 0;
  const adj = new Map(), id = (i, j) => j * (NX + 1) + i;
  const link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { if (!adj.has(p)) adj.set(p, []); adj.get(p).push(q); } };
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    const a = L(x, y), r = L(x + 1, y), d = L(x, y + 1);
    if (a == null) continue;
    const i = y * NX + x;
    if (r != null && a !== r && cover[i] === cover[i + 1]) link(id(x + 1, y), id(x + 1, y + 1));
    if (d != null && a !== d && cover[i] === cover[i + NX]) link(id(x, y + 1), id(x + 1, y + 1));
  }
  const used = new Set(), ek = (a, b) => a < b ? a + ':' + b : b + ':' + a, out = [];
  const pt = k => [lon0 + (k % (NX + 1)) * DLO, lat0 - Math.floor(k / (NX + 1)) * DLA];
  for (const [s, ns] of adj) for (const n0 of ns) {
    if (used.has(ek(s, n0))) continue;
    const chain = [s]; let prev = s, cur = n0; used.add(ek(s, n0));
    for (;;) {
      chain.push(cur);
      const nx = (adj.get(cur) || []).find(n => !used.has(ek(cur, n)));
      if (nx == null) break; used.add(ek(cur, nx)); prev = cur; cur = nx;
    }
    const l = simplify(chain.map(pt), tol);
    if (lenM(l) >= minM) out.push(r5(l));
  }
  return out;
}
const {land} = buildLand(dir);
const coarseLines = outline(land, buildCharted(dir), cover, 40, 600);
const coarse = {type: 'FeatureCollection', name: 'shoreline',
  meta: {about: 'Simplified shoreline for line drawings and route thumbnails: the outline of the land grid used by the land check (about 25 m cells), simplified to about 40 m. Not for navigation.',
    source: full.meta.source, built: full.meta.built, detail_m: 40},
  features: [{type: 'Feature', properties: {kind: 'coast'}, geometry: {type: 'MultiLineString', coordinates: coarseLines}}]};
for (const [f, j] of [['data/shoreline.json', full], ['data/shoreline-coarse.json', coarse]]) {
  const s = JSON.stringify(j); writeFileSync(new URL('../' + f, import.meta.url), s + '\n');
  console.log(f, (s.length / 1024).toFixed(0) + ' KB', j.features.map(x => `${x.properties.kind}: ${x.geometry.coordinates.length} lines, ${x.geometry.coordinates.reduce((a, l) => a + l.length, 0)} points`).join('; '));
}
