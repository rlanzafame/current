// Checks the route network against the NOAA ENC land raster (scripts/lib/land.mjs): waypoints on land and
// lines that cross land, piers or breakwaters. With --fix, each stretch of a line that touches land is replaced
// by a path through water (A*, keeping clear of shore), the rest of the line is kept, and the result is
// simplified while staying in water.
//   node scripts/check-land.mjs <enc-cache-dir> [--fix] [--only from>to,...] [--hazards]
// --hazards also treats charted rocks, snags and obstruction areas as land (see addHazards in lib/land.mjs).
// Lines changed by --fix get via_source "routed" (if they were straight) and a note; check them on the map.
import {readFileSync, writeFileSync} from 'node:fs';
import {buildLand, addHazards, clearance, segClear, waterPath, simplifyWater, NX, cx, cy, CELL_NM} from './lib/land.mjs';
import {edgeLine, haversineNm} from '../src/network.js';

const args = process.argv.slice(2), dir = args[0], fix = args.includes('--fix');
const only = args.includes('--only') ? new Set(args[args.indexOf('--only') + 1].split(',')) : null;
const NET = new URL('../data/network.draft.json', import.meta.url), net = JSON.parse(readFileSync(NET, 'utf8'));
const {land} = buildLand(dir);
// --hazards: rocks, snags and obstruction areas count as land too (harbour/34 harbour/33 harbour/156)
if (args.includes('--hazards')) console.log(`hazards drawn: ${addHazards(dir, land)}`);
const clr = clearance(land);
const at = p => { const x = cx(p[1]), y = cy(p[0]); return clr[y * NX + x]; };
const r5 = x => Math.round(x * 1e6) / 1e6;   // 0.1 m: coarser rounding can nudge a point onto land in narrow water
// add this script's note once; drop its old warnings (the latest run decides whether one still applies)
function noteWith(old, add, warn) {
  const parts = (old || '').split('; ').map(s => s.trim()).filter(s => s && !/still touch land at the ends/.test(s));
  if (!parts.includes(add)) parts.push(add);
  if (warn) parts.push(warn);
  return [...new Set(parts)].join('; ');
}

for (const [id, n] of Object.entries(net.nodes)) if (!at([n.lat, n.lon])) console.log(`node ${id} (${n.name}) is on land or a structure in the raster (may be a marina basin edge)`);

// densify to points no more than ~2 cells apart
const dens = pts => pts.flatMap((p, i) => { if (!i) return [p]; const q = pts[i - 1], n = Math.max(1, Math.ceil(haversineNm(q, p) / (2 * CELL_NM))); return Array.from({length: n}, (_, k) => [q[0] + (p[0] - q[0]) * (k + 1) / n, q[1] + (p[1] - q[1]) * (k + 1) / n]); });

let bad = 0, fixed = 0;
for (const e of net.edges) {
  const key = e.from + '>' + e.to, line = edgeLine(net, e);
  if (only && !only.has(key) && !only.has(key + '/' + (e.line || 'channel'))) continue;
  const hits = line.slice(1).map((p, i) => segClear(clr, line[i], p)).filter(c => c === 0).length;
  if (!hits) continue;
  // lines through water narrower than the grid (a marina entrance channel) are checked by the exact shoreline test only
  if (e.narrow) { console.log(`skipped (narrow water, exact shoreline test only): ${key}`); continue; }
  bad++;
  console.log(`crosses land: ${key}${e.line ? ' (' + e.reach + '/' + e.line + ')' : ''}  ${hits} of ${line.length - 1} segments  [${e.via_source}]`);
  if (!fix) continue;
  const d = dens(line), wet = d.map(p => at(p) >= 1);
  wet[0] = wet[d.length - 1] = true;   // end points are the nodes, kept as they are
  let out = [d[0]], i = 0;
  while (i < d.length - 1) {
    // next point: either the following one (if the step is clear) or, across a wet->dry->wet run, an A* detour
    if (wet[i + 1] && segClear(clr, d[i], d[i + 1]) > 0) { out.push(d[i + 1]); i++; continue; }
    let j = i + 1; while (j < d.length - 1 && !(wet[j] && segClear(clr, d[j], d[Math.min(j + 1, d.length - 1)]) > 0)) j++;
    const path = waterPath(land, clr, d[i], d[j], {w: 3, minClear: 1});
    if (!path) { console.log(`   no water path for ${key} near ${d[i].map(r5)}`); out.push(...d.slice(i + 1, j + 1)); i = j; continue; }
    out.push(...path, d[j]); i = j;
  }
  // simplify between the line's own points (kept where they are in water), so drawn bends survive
  const own = new Set(line.filter(p => at(p) >= 1).map(p => p.join(','))), cut = [0];
  out.forEach((p, k) => { if (k && k < out.length - 1 && own.has(p.join(','))) cut.push(k); }); cut.push(out.length - 1);
  const simp = [out[0]];
  for (let k = 1; k < cut.length; k++) simp.push(...simplifyWater(clr, out.slice(cut[k - 1], cut[k] + 1), 2).slice(1));
  const via = simp.slice(1, -1).map(p => [r5(p[0]), r5(p[1])]);
  const left = simp.slice(1).map((p, k) => segClear(clr, simp[k], p)).filter(c => c === 0).length;
  e.via = via;
  if (e.via_source === 'straight') e.via_source = 'routed';
  e.via_note = noteWith(e.via_note, 'kept off land with scripts/check-land.mjs (NOAA ENC land areas)', left ? `${left} segment(s) still touch land at the ends: check` : '');
  fixed++;
  console.log(`   fixed: ${via.length} line points${left ? `, ${left} segment(s) still touching land (end points in a basin?)` : ''}`);
}
console.log(`${bad} line(s) cross land${fix ? `, ${fixed} rerouted` : ''}`);
if (fix && fixed) writeFileSync(NET, JSON.stringify(net, null, 2) + '\n');
