// Finds spurs in the route network and, with --apply, removes them.
// A spur is a waypoint that sits off the shared line: two or more of its lines reach it through the same last
// point, so a route through it runs out to the waypoint and back (seen on the line review as "jumps").
//   - a waypoint (or gate) with a spur is moved onto the shared point;
//   - a stop (marina, club, anchorage, town: routes start or end there but never pass through, see
//     src/network.js) on a shared line is split: a junction node on the line, named "Off <stop>", takes over its
//     lines, and a short access line joins the stop to it. --detach id,... does the same for a stop with no spur
//     (the junction goes on the straight line between its neighbours).
// Current stations stay attached to the nodes as they were; where a node is does not need to match its station.
//   node scripts/fix-spurs.mjs [--apply] [--detach id,...]
// Then run scripts/check-land.mjs to check the moved lines.
import {readFileSync, writeFileSync} from 'node:fs';
import {haversineNm, isStop, isAccess} from '../src/network.js';

const args = process.argv.slice(2), apply = args.includes('--apply');
const detach = new Set(args.includes('--detach') ? args[args.indexOf('--detach') + 1].split(',') : []);
const NET = new URL('../data/network.draft.json', import.meta.url), net = JSON.parse(readFileSync(NET, 'utf8'));
const MIN_NM = 0.02;   // shorter spurs are drawing noise, not worth a change
const pos = id => [net.nodes[id].lat, net.nodes[id].lon];
const key = p => p.map(x => x.toFixed(6)).join(',');
// the point after node id along edge e (its first line point, or the far node)
const nextPt = (e, id) => e.from === id ? (e.via?.length ? e.via[0] : pos(e.to)) : (e.via?.length ? e.via.at(-1) : pos(e.from));
const dropNext = (e, id) => { if (e.from === id) e.via = e.via.slice(1); else e.via = e.via.slice(0, -1); };
const name = e => `${e.from}>${e.to}${e.line ? '/' + e.line : ''}`;
const edgesAt = id => net.edges.filter(e => e.from === id || e.to === id);
// closest point to p on segment a-b (flat, fine at these sizes)
function closestOn(p, a, b) {
  const k = Math.cos(p[0] * Math.PI / 180), ax = a[1] * k, bx = b[1] * k, px = p[1] * k;
  const dx = bx - ax, dy = b[0] - a[0], t = Math.max(0, Math.min(1, ((px - ax) * dx + (p[0] - a[0]) * dy) / (dx * dx + dy * dy || 1)));
  return [a[0] + t * dy, (ax + t * dx) / k];
}
const r6 = x => Math.round(x * 1e6) / 1e6;
const changed = new Set();

function retarget(e, from, to) { if (e.from === from) e.from = to; if (e.to === from) e.to = to; }

for (const id of Object.keys(net.nodes)) {
  const n = net.nodes[id], E = edgesAt(id);
  // group this node's lines by the point they reach it through
  const groups = {};
  for (const e of E) { const p = nextPt(e, id); (groups[key(p)] ||= {p, edges: []}).edges.push(e); }
  // access lines to two stops may share their first stretch (e.g. Benicia and Martinez from the Carquinez Bridge)
  const spur = Object.values(groups).filter(g => g.edges.length >= 2 && !g.edges.every(e => isAccess(net, e)) && haversineNm(pos(id), g.p) >= MIN_NM).sort((a, b) => b.edges.length - a.edges.length)[0];
  const stopOnLine = isStop(n) && (spur || detach.has(id));
  if (!spur && !stopOnLine) continue;
  if (!stopOnLine) {
    console.log(`spur: ${id} (${n.name}) sits ${haversineNm(pos(id), spur.p).toFixed(2)} nm off the line shared by ${spur.edges.map(name).join(', ')}${apply ? ' → moved onto the line' : ''}`);
    if (!apply) continue;
    for (const e of spur.edges) { dropNext(e, id); changed.add(name(e)); }
    for (const e of E) changed.add(name(e));
    n.lat = r6(spur.p[0]); n.lon = r6(spur.p[1]);
    const msg = 'moved onto the shared line by scripts/fix-spurs.mjs (it sat off the line, so routes ran out to it and back)';
    if (!(n.note || '').includes(msg)) n.note = [n.note, msg].filter(Boolean).join('; ');
    continue;
  }
  // a stop on a shared line: junction + access line
  let J;
  if (spur) J = spur.p;
  else { const legs = E.map(e => nextPt(e, id)); if (legs.length !== 2) { console.log(`detach ${id}: needs exactly 2 lines, has ${legs.length}; skipped`); continue; } J = closestOn(pos(id), legs[0], legs[1]); }
  const jid = id + '_j';
  console.log(`stop on a shared line: ${id} (${n.name}), lines ${E.map(name).join(', ')} → junction ${jid}, access line ${haversineNm(pos(id), J).toFixed(2)} nm${apply ? '' : ' (dry run)'}`);
  if (!apply) continue;
  net.nodes[jid] = {name: 'Off ' + n.name.replace(/ \(.*\)$/, ''), lat: r6(J[0]), lon: r6(J[1]), kind: 'waypoint', station: n.station, confidence: n.confidence, corridor_nm: n.corridor_nm,
    note: `junction on the shared line for ${n.name}, made by scripts/fix-spurs.mjs`};
  for (const e of E) { if (spur && spur.edges.includes(e)) dropNext(e, id); retarget(e, id, jid); changed.add(name(e)); }
  for (const r of Object.values(net.reaches || {})) { if (r.from === id) r.from = jid; if (r.to === id) r.to = jid; }
  net.edges.push({from: id, to: jid, via: [], via_source: 'straight', via_note: `access line from ${n.name} to the shared line (scripts/fix-spurs.mjs)`});
  changed.add(`${id}>${jid}`);
}
if (apply && changed.size) {
  writeFileSync(NET, JSON.stringify(net, null, 2) + '\n');
  console.log(`\nchanged lines (check them): ${[...changed].join(',')}`);
}
