// Generates the alternative lines for each reach in data/network.draft.json ("reaches"), by offsetting the
// reach's channel line sideways. Each reach lists its options:
//   "options": {"smallboat": {"label": "...", "side": "right", "offset_nm": 0.3}, "shore": {...}}
// side is relative to travelling from the reach's "from" node to its "to" node.
// Existing option edges with "via_source": "drawn" (hand-edited in the map editor) are kept as they are;
// generated ones ("via_source": "offset") are replaced each run.
//   node scripts/route-options.mjs
// These are first drafts: check them against the NOAA chart layer in mockups/map.html and redraw where they cross land.
import {readFileSync, writeFileSync} from 'node:fs';
import {shortestPath, edgeLine} from '../src/network.js';

const NET = new URL('../data/network.draft.json', import.meta.url);
const net = JSON.parse(readFileSync(NET, 'utf8'));

// Offset line that leaves the reach's start node and rejoins at its end node: the channel line is resampled
// every 0.25 nm, each point moves sideways along the direction of the channel over ±1 nm (so sharp bends do not
// make loops), and the offset tapers in and out over the first and last nm.
function smoothOffset(line, nm, side) {
  const kx = Math.cos(line[0][0] * Math.PI / 180) * 60, xy = line.map(p => [p[1] * kx, p[0] * 60]);
  const cum = [0]; for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
  const L = cum.at(-1), at = s => {
    s = Math.max(0, Math.min(L, s)); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
    const f = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * f, xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * f];
  };
  const sgn = side === 'left' ? 1 : -1, T = Math.min(1, L / 4), n = Math.max(4, Math.round(L / 0.25)), out = [];
  let last = null;
  for (let k = 1; k < n; k++) {
    const s = L * k / n, a = at(s - 1), b = at(s + 1), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
    const t = Math.min(1, s / T, (L - s) / T), w = t * t * (3 - 2 * t), p = at(s);
    const q = [p[0] - u[1] * sgn * nm * w, p[1] + u[0] * sgn * nm * w];
    if (last && (q[0] - last[0]) * u[0] + (q[1] - last[1]) * u[1] <= 0) continue;   // never step backwards
    last = q; out.push([Math.round(q[1] / 60 * 1e5) / 1e5, Math.round(q[0] / kx * 1e5) / 1e5]);
  }
  return out;
}

const keepDrawn = new Set(net.edges.filter(e => e.reach && e.line !== 'channel' && e.via_source === 'drawn').map(e => e.reach + '/' + e.line));
net.edges = net.edges.filter(e => !(e.reach && e.line !== 'channel' && e.via_source === 'offset'));
for (const [id, r] of Object.entries(net.reaches || {})) {
  // channel line of the reach = shortest path using only this reach's channel edges
  const sub = {...net, edges: net.edges.filter(e => e.reach === id && e.line === 'channel')};
  const sp = shortestPath(sub, r.from, r.to);
  if (!sp) { console.log(`reach ${id}: no channel path ${r.from}→${r.to}`); continue; }
  let line = [];
  sp.nodes.forEach((nid, i) => {
    if (!i) return;
    const e = sub.edges.find(x => (x.from === sp.nodes[i - 1] && x.to === nid) || (x.to === sp.nodes[i - 1] && x.from === nid));
    let seg = edgeLine(net, e); if (e.from !== sp.nodes[i - 1]) seg = seg.slice().reverse();
    line = line.concat(i > 1 ? seg.slice(1) : seg);
  });
  for (const [opt, o] of Object.entries(r.options || {})) {
    if (keepDrawn.has(id + '/' + opt) || !(o.offset_nm > 0)) continue;   // drawn lines and options without an offset are kept as they are
    const off = smoothOffset(line, o.offset_nm, o.side);
    net.edges.push({from: r.from, to: r.to, reach: id, line: opt, via: off, via_source: 'offset', via_note: `generated: channel line offset ${o.offset_nm} nm to the ${o.side}; check against the chart`});
    console.log(`reach ${id}: ${opt} (${off.length} points)`);
  }
}
writeFileSync(NET, JSON.stringify(net, null, 2) + '\n');
