// Redraws chosen route lines down the middle of the channel: through the water between the shores, or with
// --deep-ft N through the middle of the water charted at least N ft deep (the white part of the chart is
// usually 12 ft or deeper; use it where the chart has a marked channel). The path is found on the land raster
// (scripts/lib/land.mjs) with a cost that strongly favours distance from the edges, then reduced to the fewest
// points that keep it near that middle: in a narrow channel it bends with the channel, in open water it runs straight.
//   node scripts/center.mjs <enc-cache-dir> --only a>b,c>d/line [--deep-ft 12] [--nodes id,id] [--through lat,lon] [--dry]
// --hazards keeps clear of charted rocks, snags and obstruction areas too.
// --through makes the line pass a point (use it with one line, e.g. to keep to one side of an island).
// --nodes first moves those nodes to the middle of the water within 250 m (e.g. a marina's start point just
// outside its entrance). Lines with no connected deep water between their ends fall back to the shores.
import {readFileSync, writeFileSync} from 'node:fs';
import {buildLand, addHazards, buildDeep, clearance, waterPath, segClear, NX, NY, cx, cy, latOf, lonOf} from './lib/land.mjs';
import {edgeLine, lineLength} from '../src/network.js';

const args = process.argv.slice(2), dir = args[0], dry = args.includes('--dry');
const opt = k => args.includes(k) ? args[args.indexOf(k) + 1] : null;
const only = opt('--only') ? new Set(opt('--only').split(',')) : new Set(), deepFt = opt('--deep-ft') ? +opt('--deep-ft') : null;
const nodes = opt('--nodes') ? opt('--nodes').split(',') : [];
const through = opt('--through') ? opt('--through').split(',').map(Number) : null;
if (!dir || (!only.size && !nodes.length)) { console.error('usage: node scripts/center.mjs <enc-cache-dir> --only from>to[,...] [--deep-ft N] [--nodes id,...] [--dry]'); process.exit(1); }
const NET = new URL('../data/network.draft.json', import.meta.url), net = JSON.parse(readFileSync(NET, 'utf8'));
const {land, cover} = buildLand(dir);
if (args.includes('--hazards')) console.log(`hazards drawn: ${addHazards(dir, land)}`);   // rocks, snags, obstruction areas
const clrLand = clearance(land);
let block = land, clr = clrLand;
if (deepFt != null) {
  const deep = buildDeep(dir, deepFt / 3.2808, cover);
  block = new Uint8Array(land.length); for (let i = 0; i < land.length; i++) block[i] = land[i] || !deep[i] ? 1 : 0;
  clr = clearance(block);
}
const r6 = x => Math.round(x * 1e6) / 1e6;
const at = (c, p) => c[cy(p[0]) * NX + cx(p[1])];

// move a node to the cell farthest from the edges within ~250 m
for (const id of nodes) {
  const n = net.nodes[id], x0 = cx(n.lon), y0 = cy(n.lat); let best = [at(clr, [n.lat, n.lon]), x0, y0];
  for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
    if (dx * dx + dy * dy > 100) continue; const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= NX || y >= NY) continue;
    if (clr[y * NX + x] > best[0]) best = [clr[y * NX + x], x, y];
  }
  console.log(`node ${id}: moved ${Math.round(Math.hypot(best[1] - x0, best[2] - y0) * 25)} m to the middle of the water`);
  if (!dry) { n.lat = r6(latOf(best[2])); n.lon = r6(lonOf(best[1])); n.note = [n.note, 'moved to the middle of the channel by scripts/center.mjs'].filter(Boolean).join('; '); }
}

// greedy reduction: from each kept point jump as far as possible while every path point in between stays
// within a quarter of its distance to the edge (at least 1.5 cells) of the chord, and the chord stays in water
function reduce(pts) {
  const k = Math.cos(pts[0][0] * Math.PI / 180);
  const cellOff = (p, a, b) => { // distance of p from segment a-b, in cells
    const P = [p[1] * k, p[0]], A = [a[1] * k, a[0]], B = [b[1] * k, b[0]], dx = B[0] - A[0], dy = B[1] - A[1];
    const t = Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(P[0] - A[0] - t * dx, P[1] - A[1] - t * dy) / 0.000225;
  };
  const out = [pts[0]]; let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    for (; j > i + 1; j--) {
      if (segClear(clrLand, pts[i], pts[j]) < 1) continue;
      let ok = true; for (let m = i + 1; m < j && ok; m++) ok = cellOff(pts[m], pts[i], pts[j]) <= Math.max(1.5, 0.25 * at(clr, pts[m]));
      if (ok) break;
    }
    out.push(pts[j]); i = j;
  }
  return out;
}

for (const e of net.edges) {
  const key = e.from + '>' + e.to;
  if (!only.has(key) && !only.has(key + '/' + (e.line || 'channel'))) continue;
  const line = edgeLine(net, e), before = lineLength(line);
  // --through lat,lon: the line must pass that point (e.g. one side of an island)
  const find = (b, c) => { if (!through) return waterPath(b, c, line[0], line.at(-1), {w: 40, margin: 0.03, minClear: 1});
    const p1 = waterPath(b, c, line[0], through, {w: 40, margin: 0.03, minClear: 1}), p2 = p1 && waterPath(b, c, through, line.at(-1), {w: 40, margin: 0.03, minClear: 1});
    return p2 ? [...p1, ...p2.slice(1)] : null; };
  let path = find(block, clr), how = deepFt != null ? `water charted ${deepFt} ft or deeper` : 'the water between the shores';
  if (!path && deepFt != null) { path = find(land, clrLand); how = `the water between the shores (no connected water ${deepFt} ft or deeper)`; }
  if (!path) { console.log(`${key}: no water path between its ends; left as it is`); continue; }
  const simp = reduce([line[0], ...path, line.at(-1)]);
  const via = simp.slice(1, -1).map(p => [r6(p[0]), r6(p[1])]);
  const touch = simp.slice(1).filter((p, i) => segClear(clrLand, simp[i], p) === 0).length;
  console.log(`${key}${e.line ? '/' + e.line : ''}: centred in ${how}; ${(line.length - 2)} → ${via.length} points, ${before.toFixed(2)} → ${lineLength(simp).toFixed(2)} nm${touch ? `, ${touch} end segment(s) touch land` : ''}`);
  if (dry) continue;
  e.via = via; e.via_source = 'routed';
  const parts = (e.via_note || '').split('; ').filter(s => s && !s.startsWith('centred in') && !s.startsWith('kept in water charted'));
  e.via_note = [...parts, `centred in ${how} with scripts/center.mjs`].join('; ');
}
if (!dry) writeFileSync(NET, JSON.stringify(net, null, 2) + '\n');
