// Fills the "via" lines of data/network.draft.json from USACE National Channel Framework centerlines.
// For each network edge, it follows the federal channel centerline between the two waypoints where one
// connects them, and keeps the straight segment otherwise (open water, side channels without a centerline).
//   node scripts/snap-network.mjs [centerlines.geojson]   (downloads from USACE when no file is given)
// Prints a report table (markdown) and rewrites data/network.draft.json.
// Note: a ship-channel centerline is a stand-in for where a small boat goes. It gives realistic distances and
// current-sampling points, but routes should be reviewed by a sailor.
import {readFileSync, writeFileSync} from 'node:fs';
import {haversineNm, edgeLine, lineLength} from '../src/network.js';

const NCF = 'https://services7.arcgis.com/n1YM8pTrFmm7L4hs/ArcGIS/rest/services/National_Channel_Framework/FeatureServer/0/query' +
  "?where=usacedistrictcode%20IN%20('CESPN','CESPK')&geometry=-122.55,37.7,-121.25,38.2&geometryType=esriGeometryEnvelope&inSR=4326" +
  '&spatialRel=esriSpatialRelIntersects&outFields=channellinetype,mediaidfk&geometryPrecision=5&outSR=4326&f=geojson';
const NET = new URL('../data/network.draft.json', import.meta.url);
const JOIN_NM = 0.3, ATTACH_NM = 1.2, MAX_DETOUR = 1.6, SIMPLIFY_NM = 0.03;

const fc = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : await (await fetch(NCF)).json();
const lines = fc.features.filter(f => /^center ?line$/i.test(f.properties.channellinetype))
  .flatMap(f => f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates)
  .map(c => c.map(([lon, lat]) => [lat, lon]));

// graph of centerline vertices; vertices of different lines within JOIN_NM are joined
const V = [], adj = [];
const addV = p => { V.push(p); adj.push([]); return V.length - 1; };
const link = (a, b) => { const d = haversineNm(V[a], V[b]); adj[a].push([b, d]); adj[b].push([a, d]); };
const lineOf = [];
lines.forEach((c, li) => { let prev = -1; for (const p of c) { const v = addV(p); lineOf.push(li); if (prev >= 0) link(prev, v); prev = v; } });
for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) if (lineOf[i] !== lineOf[j] && haversineNm(V[i], V[j]) < JOIN_NM) link(i, j);
// densify long straight pieces so a waypoint can attach mid-segment
function nearestV(p) { let best = -1, bd = 1e9; for (let i = 0; i < V.length; i++) { const d = haversineNm(p, V[i]); if (d < bd) { bd = d; best = i; } } return [best, bd]; }
function dijkstra(s, t) {
  const dist = new Map([[s, 0]]), prev = new Map(), done = new Set();
  const q = [[0, s]];
  while (q.length) {
    q.sort((a, b) => a[0] - b[0]); const [du, u] = q.shift(); if (done.has(u)) continue; done.add(u);
    if (u === t) break;
    for (const [v, w] of adj[u]) { const nd = du + w; if (!dist.has(v) || nd < dist.get(v)) { dist.set(v, nd); prev.set(v, u); q.push([nd, v]); } }
  }
  if (!dist.has(t)) return null;
  const path = [t]; while (path[0] !== s) path.unshift(prev.get(path[0]));
  return path.map(i => V[i]);
}
// Douglas-Peucker in a local flat projection
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const kx = Math.cos(pts[0][0] * Math.PI / 180) * 60, xy = pts.map(p => [p[1] * kx, p[0] * 60]);
  const keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
  const rec = (a, b) => { let md = 0, mi = -1; const [x1, y1] = xy[a], [x2, y2] = xy[b], L = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((x2 - x1) * (y1 - xy[i][1]) - (x1 - xy[i][0]) * (y2 - y1)) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = true; rec(a, mi); rec(mi, b); } };
  rec(0, pts.length - 1); return pts.filter((_, i) => keep[i]);
}

const net = JSON.parse(readFileSync(NET, 'utf8'));
const r5 = x => Math.round(x * 1e5) / 1e5, rows = [];
for (const e of net.edges) {
  const A = net.nodes[e.from], B = net.nodes[e.to], pa = [A.lat, A.lon], pb = [B.lat, B.lon], straight = haversineNm(pa, pb);
  // hand-drawn and generated option lines are never replaced
  if (e.via_source === 'drawn' || e.via_source === 'offset') { rows.push({e: A.name + ' → ' + B.name, straight, L: lineLength(edgeLine(net, e)), src: e.via_source, why: ''}); continue; }
  const [va, da] = nearestV(pa), [vb, db] = nearestV(pb);
  let via = [], src = 'straight', why = '';
  if (da > ATTACH_NM || db > ATTACH_NM) why = `no centerline within ${ATTACH_NM} nm of ${da > ATTACH_NM ? A.name : B.name}`;
  else if (va === vb) why = 'both ends attach to the same centerline point';
  else {
    const path = dijkstra(va, vb), L = path && (da + lineLength(path) + db);
    if (!path) why = 'centerlines do not connect';
    else if (L > MAX_DETOUR * straight + 0.5) why = `channel path ${L.toFixed(1)} nm is a long detour`;
    else { via = simplify(path, SIMPLIFY_NM).map(p => [r5(p[0]), r5(p[1])]); src = 'USACE NCF centerline'; }
  }
  e.via = via; e.via_source = src; if (why) e.via_note = why; else delete e.via_note;
  rows.push({e: A.name + ' → ' + B.name, straight, L: lineLength(edgeLine(net, e)), src, why});
}
net.status = 'draft for review: waypoint coordinates are approximate; via lines follow USACE channel centerlines where they connect, otherwise straight';
writeFileSync(NET, JSON.stringify(net, null, 2) + '\n');
console.log('| Edge | Straight (nm) | Along via line (nm) | Via line |\n|---|---|---|---|');
for (const r of rows) console.log(`| ${r.e} | ${r.straight.toFixed(1)} | ${r.L.toFixed(1)} | ${r.src}${r.why ? ' (' + r.why + ')' : ''} |`);
