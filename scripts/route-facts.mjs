// Chart facts along each library route (data/routes.json) from NOAA ENC data: bridges crossed, with their
// vertical clearance, and charted depths along the line (shallowest stretches). Harbour-scale data where a
// harbour chart covers the spot, approach scale elsewhere. Depths and clearances are as charted
// (depths below chart datum, MLLW; clearances above high water as charted). Not for navigation.
//   node scripts/fetch-enc.mjs <cache> harbour/87 harbour/141 approach/91 approach/146 harbour/227 approach/232
//   node scripts/route-facts.mjs <cache> [route-id ...]
import {readFileSync, existsSync} from 'node:fs';
import {attachPlaces, routeLine, haversineNm} from '../src/network.js';

const [dir, ...want] = process.argv.slice(2);
if (!dir) { console.error('usage: node scripts/route-facts.mjs <enc-cache-dir> [route-id ...]'); process.exit(1); }
const root = new URL('..', import.meta.url), J = f => JSON.parse(readFileSync(new URL(f, root), 'utf8'));
const net = attachPlaces(J('data/network.draft.json'), J('data/places.json')).net, routes = J('data/routes.json').routes;
const feats = n => existsSync(`${dir}/${n}.geojson`) ? JSON.parse(readFileSync(`${dir}/${n}.geojson`, 'utf8')).features : (console.error(`missing ${n}: fetch it first`), []);
const polys = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
const lines = g => !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : [];
const inRing = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [x1, y1] = r[j], [x2, y2] = r[i]; if ((y1 > p[1]) !== (y2 > p[1]) && p[0] < x1 + (p[1] - y1) * (x2 - x1) / (y2 - y1)) c = !c; } return c; };
const inPoly = (p, pg) => { let c = false; for (const r of pg) if (inRing(p, r)) c = !c; return c; };
const bbox = pg => { const b = [1e9, 1e9, -1e9, -1e9]; for (const r of pg) for (const [x, y] of r) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return b; };
const prep = fs => fs.flatMap(f => polys(f.geometry).map(pg => ({p: f.properties, pg, b: bbox(pg)})));
const harbourCover = prep(feats('coverage_4')), depthH = prep(feats('harbour_227')), depthA = prep(feats('approach_232'));
const at = (list, q) => list.find(a => q[0] >= a.b[0] && q[0] <= a.b[2] && q[1] >= a.b[1] && q[1] <= a.b[3] && inPoly(q, a.pg));
const cross = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
const bridges = ['harbour_87', 'harbour_141', 'approach_91', 'approach_146'].flatMap(n => feats(n).map(f => ({p: f.properties, ls: lines(f.geometry)})));
const ft = m => m == null ? '?' : `${(m * 3.2808).toFixed(0)} ft (${(+m).toFixed(1)} m)`;

for (const [id, R] of Object.entries(routes)) {
  if (want.length && !want.includes(id)) continue;
  const r = routeLine(net, R.from, R.to, R.reaches || {}, R.via); if (!r) { console.log(id, 'no route'); continue; }
  const L = r.line.map(([la, lo]) => [lo, la]);   // [lon, lat]
  console.log(`\n## ${R.name} (${id}), ${r.length.toFixed(1)} nm`);
  // bridges: any bridge line or outline the route crosses (one entry per named bridge)
  const hit = new Map();
  for (const B of bridges) for (const l of B.ls) for (let i = 1; i < l.length; i++) for (let k = 1; k < L.length; k++) if (cross(L[k - 1], L[k], l[i - 1], l[i])) {
    const name = B.p.OBJNAM || 'unnamed bridge', prev = hit.get(name);
    const clr = B.p.VERCLR ?? B.p.VERCCL ?? null;
    if (!prev || (clr != null && (prev.clr == null || clr < prev.clr))) hit.set(name, {clr, open: B.p.VERCOP ?? null, cat: B.p.CATBRG, at: [l[i][1], l[i][0]]});
  }
  if (!hit.size) console.log('Bridges: none crossed.');
  for (const [name, b] of hit) console.log(`Bridge: ${name}${b.cat ? ' (' + b.cat + ')' : ''}: vertical clearance ${ft(b.clr)}${b.open ? `, open ${ft(b.open)}` : ''} near ${b.at.map(v => v.toFixed(4)).join(', ')}`);
  // depths: sample every ~50 m
  const samples = []; let d = 0;
  for (let k = 1; k < L.length; k++) {
    const a = L[k - 1], b = L[k], seg = haversineNm([a[1], a[0]], [b[1], b[0]]), n = Math.max(1, Math.ceil(seg * 1852 / 50));
    for (let s = 0; s < n; s++) {
      const q = [a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n];
      const area = at(harbourCover, q) ? at(depthH, q) || at(depthA, q) : at(depthA, q) || at(depthH, q);
      samples.push({d: d + seg * s / n, q, min: area ? area.p.DRVAL1 : null, max: area ? area.p.DRVAL2 : null});
    }
    d += seg;
  }
  const known = samples.filter(s => s.min != null);
  console.log(`Depth: charted for ${known.length} of ${samples.length} points every ~50 m.`);
  // how much of the route lies in each charted depth band (an ENC depth area gives a range, DRVAL1–DRVAL2)
  const band = s => s.min == null ? 'no depth area' : `${(s.min * 3.2808).toFixed(0)}–${s.max == null ? '?' : (s.max * 3.2808).toFixed(0)} ft`;
  const bands = new Map();
  for (const s of samples) { const k = band(s); const b = bands.get(k) || {nm: 0, min: s.min}; b.nm += 50 / 1852; bands.set(k, b); }
  console.log('  route length by charted depth band (MLLW):');
  for (const [k, b] of [...bands].sort((a, b) => (a[1].min ?? 99) - (b[1].min ?? 99))) console.log(`    ${k.padEnd(14)} ${b.nm.toFixed(1)} nm`);
  // stretches whose whole charted range is shallow: deepest possible depth (DRVAL2) 2 m / 6.5 ft or less
  let run = null; const shallow = [];
  for (const s of samples) {
    if (s.max != null && s.max <= 2) { if (!run) run = {d0: s.d, d1: s.d, band: band(s), q: s.q}; run.d1 = s.d; }
    else if (run) { shallow.push(run); run = null; }
  }
  if (run) shallow.push(run);
  for (const s of shallow.filter(s => s.d1 - s.d0 >= 0.1)) console.log(`  shallow (whole range ≤ 6.5 ft): ${s.d0.toFixed(1)}–${s.d1.toFixed(1)} nm along (${s.band}), from ${s.q[1].toFixed(4)}, ${s.q[0].toFixed(4)}`);
  if (!shallow.length) console.log('  no stretch where the whole charted range is 2 m (6.5 ft) or less');
  const none = samples.filter(s => s.min == null);
  if (none.length) console.log(`  no charted depth for ${(none.length * 50 / 1852).toFixed(1)} nm (land, structure or uncharted), first near ${none[0].q[1].toFixed(4)}, ${none[0].q[0].toFixed(4)}`);
}
