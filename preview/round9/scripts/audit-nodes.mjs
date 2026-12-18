// Audits every network node and place against NOAA ENC data (fetch it first with scripts/fetch-enc.mjs):
// is it in water, how far from shore, the nearest named aid to navigation, the named water area it lies in,
// and for places the distance to their landmark. Writes research/NODE_AUDIT.md.
//   node scripts/audit-nodes.mjs <enc-cache-dir> [--apply]
// --apply marks a node checked (checked: true, check_note) when the evidence is clear (see `verdict` below).
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {buildLand, clearance, NX, NY, cx, cy} from './lib/land.mjs';
import {shoreIndex, closestShore} from '../src/shorecheck.js';
import {haversineNm} from '../src/network.js';

const dir = process.argv[2], apply = process.argv.includes('--apply');
if (!dir) { console.error('usage: node scripts/audit-nodes.mjs <enc-cache-dir> [--apply]'); process.exit(1); }
const root = new URL('..', import.meta.url);
const NETF = new URL('data/network.draft.json', root), net = JSON.parse(readFileSync(NETF, 'utf8'));
const lib = JSON.parse(readFileSync(new URL('data/places.json', root), 'utf8'));
const idx = shoreIndex(JSON.parse(readFileSync(new URL('data/shoreline.json', root), 'utf8')));
const {land} = buildLand(dir), clr = clearance(land);
const feats = name => existsSync(`${dir}/${name}.geojson`) ? JSON.parse(readFileSync(`${dir}/${name}.geojson`, 'utf8')).features : [];

// named aids (buoys, beacons, lights) as [lat, lon, name]
const aids = [];
for (const n of ['harbour_1', 'harbour_6', 'harbour_11', 'approach_3', 'approach_8', 'approach_13'])
  for (const f of feats(n)) if (f.geometry?.type === 'Point' && f.properties.OBJNAM) aids.push([f.geometry.coordinates[1], f.geometry.coordinates[0], f.properties.OBJNAM]);
// named water areas (polygons)
const polys = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
const inRing = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [x1, y1] = r[j], [x2, y2] = r[i]; if ((y1 > p[1]) !== (y2 > p[1]) && p[0] < x1 + (p[1] - y1) * (x2 - x1) / (y2 - y1)) c = !c; } return c; };
const areas = [];
for (const n of ['harbour_237', 'approach_242']) for (const f of feats(n)) if (f.properties.OBJNAM) for (const pg of polys(f.geometry)) areas.push([f.properties.OBJNAM, pg]);
const areaAt = (lat, lon) => [...new Set(areas.filter(([, pg]) => { let c = false; for (const r of pg) if (inRing([lon, lat], r)) c = !c; return c; }).map(a => a[0]))];

const words = s => (s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !['the', 'and', 'channel', 'light', 'buoy', 'lighted', 'end', 'east', 'west', 'north', 'south', 'reach', 'mid',
  'bay', 'san', 'francisco', 'yacht', 'club', 'harbor', 'marina'].includes(w));
const placeOf = Object.fromEntries(Object.entries(lib.places).map(([id, p]) => [p.node, {id, ...p}]));
const rows = [];
for (const [id, n] of Object.entries(net.nodes)) {
  const x = cx(n.lon), y = cy(n.lat), inBox = x >= 0 && y >= 0 && x < NX && y < NY;
  const wet = inBox && !land[y * NX + x], clrM = inBox ? clr[y * NX + x] * 25 : null;
  const shore = closestShore(idx, [[n.lat, n.lon], [n.lat + 1e-7, n.lon]]);
  const near = aids.map(a => ({name: a[2], d: haversineNm([n.lat, n.lon], [a[0], a[1]]) * 1852})).sort((a, b) => a.d - b.d).slice(0, 2);
  const inAreas = areaAt(n.lat, n.lon), P = placeOf[id];
  const lm = P?.landmark ? haversineNm([n.lat, n.lon], P.landmark) : null;
  // evidence for the position
  const nameWords = words(n.name + ' ' + (P?.name || ''));
  const aidMatch = near.find(a => a.d < 250 && /["“]?\b\d+\b/.test(n.name) && (n.name.match(/\d+/g) || []).some(num => new RegExp('\\b' + num + '\\b').test(a.name)));
  const areaMatch = inAreas.find(a => words(a).some(w => nameWords.includes(w)));
  let verdict, why;
  if (!wet) { verdict = 'check'; why = 'on land or a structure in the ENC grid'; }
  else if (shore.m < 15) { verdict = 'check'; why = `only ${Math.round(shore.m)} m from the shoreline`; }
  else if (P && lm != null && lm > 0.6) { verdict = 'check'; why = `${lm.toFixed(2)} nm from its landmark`; }
  else if (aidMatch) { verdict = 'confirmed'; why = `${Math.round(aidMatch.d)} m from ${aidMatch.name}`; }
  else if (areaMatch) { verdict = 'confirmed'; why = `in the charted area "${areaMatch}"`; }
  else if (P && lm != null && lm <= 0.3) { verdict = 'confirmed'; why = `in water ${Math.round(shore.m)} m off the shore, ${Math.round(lm * 1852)} m from its landmark`; }
  else { verdict = 'look'; why = 'in water; no aid or charted name to confirm it by'; }
  rows.push({id, n, wet, clrM, shore, near, inAreas, P, lm, verdict, why});
  if (apply && verdict === 'confirmed' && n.checked !== true) {
    const note = `confirmed by scripts/audit-nodes.mjs (NOAA ENC): ${why}`;
    n.checked = true; n.check_note = note;
    if (P && !lib.places[P.id].checked) { lib.places[P.id].checked = true; lib.places[P.id].check_note = note; }
  }
}
if (apply) {
  writeFileSync(NETF, JSON.stringify(net, null, 2) + '\n');
  writeFileSync(new URL('data/places.json', root), JSON.stringify(lib, null, 2) + '\n');
}

const fm = m => m === Infinity ? '>2 km' : m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km';
const order = {check: 0, look: 1, confirmed: 2};
rows.sort((a, b) => order[a.verdict] - order[b.verdict] || a.id.localeCompare(b.id));
const count = v => rows.filter(r => r.verdict === v).length;
let md = `# Waypoint and place audit\n\nGenerated by \`scripts/audit-nodes.mjs\` on ${new Date().toISOString().slice(0, 10)} from NOAA ENC data (aids to navigation, named water areas, land) and \`data/shoreline.json\`. Re-run it after moving nodes.\n\n`;
md += `**${count('check')} to check · ${count('look')} to look at · ${count('confirmed')} confirmed** out of ${rows.length} network nodes.\n\n`;
md += `- **check**: something is wrong or doubtful: on land, within 15 m of the shore, or far from its landmark.\n- **look**: in water, but nothing on the chart names the spot. Check it on the map, or accept it.\n- **confirmed**: a numbered aid in its name is within 250 m, or it lies inside a charted area of the same name, or (places) it is in water within 0.3 nm of its landmark. \`--apply\` marks these \`checked: true\` with a \`check_note\`.\n\n`;
md += `| Verdict | Node | Name | Why | To shore | Nearest named aid | Charted area |\n|---|---|---|---|---|---|---|\n`;
for (const r of rows) md += `| ${r.verdict} | \`${r.id}\` | ${r.n.name}${r.P ? ` (place: ${r.P.name})` : ''} | ${r.why} | ${fm(r.shore.m)} | ${r.near[0] ? `${r.near[0].name}, ${fm(r.near[0].d)}` : '—'} | ${r.inAreas.join(', ') || '—'} |\n`;
writeFileSync(new URL('research/NODE_AUDIT.md', root), md);
console.log(`check ${count('check')}, look ${count('look')}, confirmed ${count('confirmed')}${apply ? ' (confirmed ones marked checked)' : ''}`);
