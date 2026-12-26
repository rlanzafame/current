// Moves chosen route lines into charted water of at least a given depth (NOAA ENC depth areas, MLLW), where
// such water connects their ends: each line is redrawn through cells charted at least that deep, away from the
// edges, then simplified so no shortcut leaves that water. Lines with no such path are left as they are.
//   node scripts/fetch-enc.mjs <cache> harbour/227 approach/232      (depth areas, once)
//   node scripts/deepen.mjs <cache> --min-ft 6 --only a>b,c>d [--dry]
// Changed lines get via_source "routed" and a note; check them on the map and in mockups/review-lines.html.
import {readFileSync, writeFileSync} from 'node:fs';
import {buildLand, buildDeep, clearance, waterPath, simplifyWater, segClear} from './lib/land.mjs';
import {edgeLine, lineLength} from '../src/network.js';

const args = process.argv.slice(2), dir = args[0];
const minFt = +(args[args.indexOf('--min-ft') + 1] || 6), dry = args.includes('--dry');
const only = args.includes('--only') ? new Set(args[args.indexOf('--only') + 1].split(',')) : null;
if (!dir || !only) { console.error('usage: node scripts/deepen.mjs <enc-cache-dir> --min-ft 6 --only from>to[,...] [--dry]'); process.exit(1); }
const NET = new URL('../data/network.draft.json', import.meta.url), net = JSON.parse(readFileSync(NET, 'utf8'));
const {land, cover} = buildLand(dir), deep = buildDeep(dir, minFt / 3.2808, cover);
// "land" for this purpose: real land, or water charted shallower than the minimum
const block = new Uint8Array(land.length); for (let i = 0; i < land.length; i++) block[i] = land[i] || !deep[i] ? 1 : 0;
const clr = clearance(block);
const r6 = x => Math.round(x * 1e6) / 1e6;
const note = `kept in water charted ${minFt} ft or deeper with scripts/deepen.mjs (NOAA ENC depth areas)`;

for (const e of net.edges) {
  const key = e.from + '>' + e.to;
  if (!only.has(key) && !only.has(key + '/' + (e.line || 'channel'))) continue;
  const line = edgeLine(net, e), before = lineLength(line);
  const shallowSegs = line.slice(1).filter((p, i) => segClear(clr, line[i], p) === 0).length;
  if (!shallowSegs) { console.log(`${key}: already in ${minFt} ft or deeper`); continue; }
  const path = waterPath(block, clr, line[0], line.at(-1), {w: 4, margin: 0.03, minClear: 1});
  if (!path) { console.log(`${key}: no connected water charted ${minFt} ft or deeper between its ends; left as it is`); continue; }
  const simp = simplifyWater(clr, path, 2);
  const via = simp.slice(1, -1).map(p => [r6(p[0]), r6(p[1])]);
  const after = lineLength([line[0], ...via, line.at(-1)]);
  console.log(`${key}: ${shallowSegs} of ${line.length - 1} segments were shallower than ${minFt} ft; redrawn with ${via.length} points, ${before.toFixed(2)} → ${after.toFixed(2)} nm`);
  if (dry) continue;
  e.via = via; e.via_source = 'routed';
  const parts = (e.via_note || '').split('; ').filter(s => s && !s.startsWith('kept in water charted'));
  e.via_note = [...parts, note].join('; ');
}
if (!dry) writeFileSync(NET, JSON.stringify(net, null, 2) + '\n');
