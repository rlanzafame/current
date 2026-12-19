// Route network: nodes (waypoints with a NOAA station, confidence and corridor width), edges (lines between
// nodes) and reaches (stretches with alternative lines: ship channel, small-boat line, near shore).
// Places (marinas, clubs, anchorages, gates) live in a separate library, data/places.json, and point at a node.
// Distances come from the geometry, never from typed-in numbers.
// Formats: see research/ROUTE_FILES.md and research/PLACES.md.

const R_NM = 3440.065, RAD = Math.PI / 180;
export const LINES = {channel: 'Ship channel (deepest water)', smallboat: 'Small-boat line (outside the ship channel)', shore: 'Near shore'};

export function haversineNm(a, b) {
  const p1 = a[0] * RAD, p2 = b[0] * RAD, dp = p2 - p1, dl = (b[1] - a[1]) * RAD;
  return 2 * R_NM * Math.asin(Math.sqrt(Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2));
}
// polyline of one edge, [lat, lon] points, oriented from -> to
export function edgeLine(net, e) {
  const A = net.nodes[e.from], B = net.nodes[e.to];
  return [[A.lat, A.lon], ...(e.via || []), [B.lat, B.lon]];
}
export const lineLength = pts => pts.reduce((s, p, i) => i ? s + haversineNm(pts[i - 1], p) : 0, 0);

// Stops are nodes a trip starts or ends at (marinas, clubs, anchorages, towns, places added on the map): a route
// never passes through one. Every other node (waypoints, gates) lies on the shared lines.
export const STOP_KINDS = ['marina', 'club', 'anchorage', 'town', 'place'];
export const isStop = n => !!n && STOP_KINDS.includes(n.kind);
// An access line leads from a stop to the shared network (marina entrance to the channel); drawn apart from
// the shared lines on the maps.
export const isAccess = (net, e) => isStop(net.nodes[e.from]) || isStop(net.nodes[e.to]);

// Point types (research/TERMS.md). A stop is a marina, club, anchorage, town or place; a route end is a route
// waypoint where a stop's route access segment joins the route (routes are named by their route ends); every
// other node is a route waypoint. Derived from the lines, so it stays right as they change.
// Returns {role: {id: 'stop' | 'route end' | 'route waypoint'}, endOf: {stopId: [route end ids]}}.
export function classify(net) {
  const role = {}, endOf = {};
  for (const [id, n] of Object.entries(net.nodes)) role[id] = isStop(n) ? 'stop' : 'route waypoint';
  for (const e of net.edges) {
    if (!isAccess(net, e)) continue;
    const [s, r] = isStop(net.nodes[e.from]) ? [e.from, e.to] : [e.to, e.from];
    if (isStop(net.nodes[r])) continue;
    role[r] = 'route end'; (endOf[s] = endOf[s] || []).includes(r) || endOf[s].push(r);
  }
  return {role, endOf};
}

// Copy the place library into the network (net.places = {id: {...place, node}}). Places without a node of their
// own are skipped with a warning in the returned list.
export function attachPlaces(net, lib) {
  const places = {}, warn = [];
  for (const [id, p] of Object.entries(lib.places || {})) { if (net.nodes[p.node]) places[id] = p; else warn.push(`place ${id}: unknown node ${p.node}`); }
  return {net: {...net, places}, warn};
}

// Which line each reach uses: prefs[reach] if that option exists, else the reach default, else 'channel'.
export function reachChoice(net, prefs = {}) {
  const out = {};
  for (const [id, r] of Object.entries(net.reaches || {})) {
    const have = new Set(net.edges.filter(e => e.reach === id).map(e => e.line));
    out[id] = [prefs[id], r.default, 'channel'].find(x => x && have.has(x));
  }
  return out;
}
const usable = (net, prefs) => { const ch = reachChoice(net, prefs); return net.edges.filter(e => !e.reach || e.line === ch[e.reach]); };

// Returns a list of problems (empty when the network is usable).
export function validate(net, stationIds) {
  const out = [], ids = new Set(Object.keys(net.nodes || {}));
  if (net.format !== 'bay-delta-network') out.push('format must be "bay-delta-network"');
  for (const [id, n] of Object.entries(net.nodes || {})) {
    if (!(n.lat > 37 && n.lat < 39 && n.lon > -123 && n.lon < -121)) out.push(`node ${id}: position outside the Bay–Delta`);
    if (n.station && stationIds && !stationIds.includes(n.station)) out.push(`node ${id}: unknown station ${n.station}`);
    if (!(n.corridor_nm > 0)) out.push(`node ${id}: corridor_nm must be > 0`);
    if (!['h', 's', 'i', 'n'].includes(n.confidence)) out.push(`node ${id}: confidence must be h, s, i or n`);
  }
  for (const e of net.edges || []) {
    if (!ids.has(e.from) || !ids.has(e.to)) out.push(`edge ${e.from}–${e.to}: unknown node`);
    for (const p of e.via || []) if (!Array.isArray(p) || p.length !== 2) out.push(`edge ${e.from}–${e.to}: via points must be [lat, lon]`);
    if (e.reach && !(net.reaches || {})[e.reach]) out.push(`edge ${e.from}–${e.to}: unknown reach ${e.reach}`);
    if (e.reach && !LINES[e.line]) out.push(`edge ${e.from}–${e.to}: line must be one of ${Object.keys(LINES).join(', ')}`);
  }
  for (const [id, r] of Object.entries(net.reaches || {})) {
    if (!ids.has(r.from) || !ids.has(r.to)) out.push(`reach ${id}: unknown end node`);
    if (!net.edges.some(e => e.reach === id && e.line === 'channel')) out.push(`reach ${id}: needs a channel line`);
  }
  for (const [id, p] of Object.entries(net.places || {})) if (!ids.has(p.node)) out.push(`place ${id}: unknown node ${p.node}`);
  for (const [id, a] of Object.entries(net.areas || {})) {
    for (const s of a.stops || []) if (!isStop(net.nodes[s])) out.push(`area ${id}: ${s} is not a stop`);
    for (const r of a.ends || []) if (!ids.has(r) || isStop(net.nodes[r])) out.push(`area ${id}: ${r} is not a route waypoint`);
    // each stop joins the route at one or more of the area's route ends (not necessarily all of them)
    const joins = (s, r) => net.edges.some(e => (e.from === s && e.to === r) || (e.from === r && e.to === s));
    for (const s of a.stops || []) if (!(a.ends || []).some(r => joins(s, r))) out.push(`area ${id}: no access line from ${s} to any of its route ends`);
    for (const r of a.ends || []) if (!(a.stops || []).some(s => joins(s, r))) out.push(`area ${id}: no stop joins at ${r}`);
  }
  for (const [id, r] of Object.entries(net.reaches || {})) for (const end of Object.keys(r.ends || {})) {
    if (!['from', 'to'].includes(end)) out.push(`reach ${id}: ends.${end} must be from or to`);
    for (const [line, p] of Object.entries(r.ends[end] || {})) if (!Array.isArray(p) || p.length !== 2) out.push(`reach ${id}: ends.${end}.${line} must be [lat, lon]`);
  }
  // every place reachable from every other, with every reach option
  const places = Object.values(net.places || {});
  if (places.length && !out.length) {
    const optionSets = [{}];
    for (const [id] of Object.entries(net.reaches || {})) for (const l of new Set(net.edges.filter(e => e.reach === id).map(e => e.line))) optionSets.push({[id]: l});
    for (const prefs of optionSets) for (const p of places.slice(1)) if (!shortestPath(net, places[0].node, p.node, prefs)) out.push(`place ${p.node} is not connected to ${places[0].node} (${JSON.stringify(prefs)})`);
  }
  return out;
}

// Dijkstra over the (undirected) edges allowed by the reach choices. Returns {nodes: [ids], edges: [edge], length} or null.
export function shortestPath(net, from, to, prefs) {
  const adj = {};
  for (const e of usable(net, prefs)) { const L = lineLength(edgeLine(net, e)); (adj[e.from] = adj[e.from] || []).push([e.to, L, e]); (adj[e.to] = adj[e.to] || []).push([e.from, L, e]); }
  const dist = {[from]: 0}, prev = {}, done = new Set();
  while (true) {
    let u = null; for (const k in dist) if (!done.has(k) && (u === null || dist[k] < dist[u])) u = k;
    if (u === null) return null;
    if (u === to) break;
    done.add(u);
    if (u !== from && isStop(net.nodes[u])) continue;   // no passing through a marina, club or anchorage
    for (const [v, L, e] of adj[u] || []) if (!(v in dist) || dist[u] + L < dist[v]) { dist[v] = dist[u] + L; prev[v] = [u, e]; }
  }
  const nodes = [to], edges = []; while (nodes[0] !== from) { const [u, e] = prev[nodes[0]]; edges.unshift(e); nodes.unshift(u); }
  return {nodes, edges, length: dist[to]};
}

// Shortest path through a list of nodes in order (start, via…, end), joined into one path. Lets a route be a
// round trip (start = end) or follow a chosen way, e.g. through Montezuma Slough. Returns null if a leg fails.
export function pathVia(net, nodes, prefs) {
  const out = {nodes: [nodes[0]], edges: [], length: 0};
  for (let i = 1; i < nodes.length; i++) {
    if (nodes[i] === nodes[i - 1]) continue;
    const sp = shortestPath(net, nodes[i - 1], nodes[i], prefs); if (!sp) return null;
    out.nodes.push(...sp.nodes.slice(1)); out.edges.push(...sp.edges); out.length += sp.length;
  }
  return out;
}
const legNodes = (net, placeA, placeB, via = []) => [net.places[placeA].node, ...via, net.places[placeB].node];

// Route points in the shape the model's routePath() gives: {name, d, lat, lon, sta, conf, w}, d measured
// along the lines. (Synthetic-tide fields are left out: they belong to the mockup only.) via: node ids to pass.
export function routeFromNetwork(net, placeA, placeB, prefs, via) {
  const sp = pathVia(net, legNodes(net, placeA, placeB, via), prefs);
  if (!sp) return null;
  const out = []; let d = 0;
  sp.nodes.forEach((id, i) => {
    if (i) d += lineLength(edgeLine(net, sp.edges[i - 1]));
    const n = net.nodes[id]; out.push({id, name: n.name, d, lat: n.lat, lon: n.lon, sta: n.station, conf: n.confidence, w: n.corridor_nm});
  });
  return out;
}

// Full polyline of a route ([lat, lon] points, oriented from A to B) and the reaches it passes through.
export function routeLine(net, placeA, placeB, prefs, via) {
  const sp = pathVia(net, legNodes(net, placeA, placeB, via), prefs);
  if (!sp) return null;
  let line = [];
  const parts = sp.edges.map((e, i) => ({e, reversed: e.from !== sp.nodes[i]}));   // each line used, in route order
  parts.forEach(({e, reversed}, i) => { let seg = edgeLine(net, e); if (reversed) seg = seg.slice().reverse(); line = line.concat(i ? seg.slice(1) : seg); });
  return {line, length: sp.length, parts, reaches: [...new Set(sp.edges.filter(e => e.reach).map(e => e.reach))]};
}

// ---------- Reach ends and joins (draft, branch round10-reach-ends; research/DECISIONS.md, research/TERMS.md) ----------
// A reach end is a set of waypoints, one per alternative, instead of one node every alternative runs into. A route
// leaves a reach on its alternative and enters the next on its own, joined by a curve. The same join is used where
// a route access segment meets the route. A waypoint comes from reaches[id].ends[from|to][line] ([lat, lon], put
// onto the line) when the data gives one, else it is the point JOIN_NM along that alternative's line from the node.
// The lines themselves are not changed: a join cuts them back from the node and bridges the gap.
export const JOIN_NM = 0.3;
const r5 = x => Math.round(x * 1e5) / 1e5;
const flatOf = lat0 => { const kx = Math.cos(lat0 * RAD) * 60; return {f: p => [p[1] * kx, p[0] * 60], b: q => [r5(q[1] / 60), r5(q[0] / kx)]}; };
const flatLen = pts => { const {f} = flatOf(pts[0][0]), P = pts.map(f); return P.reduce((s, p, i) => i ? s + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0, 0); };

// distance (nm) along a polyline to the point on it closest to q
export function projectOnLine(pts, q) {
  const {f} = flatOf(pts[0][0]), P = pts.map(f), Q = f(q);
  let best = {d2: Infinity, s: 0}, s = 0;
  for (let i = 1; i < P.length; i++) {
    const A = P[i - 1], dx = P[i][0] - A[0], dy = P[i][1] - A[1], L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
    const t = L2 ? Math.max(0, Math.min(1, ((Q[0] - A[0]) * dx + (Q[1] - A[1]) * dy) / L2)) : 0;
    const d2 = (A[0] + t * dx - Q[0]) ** 2 + (A[1] + t * dy - Q[1]) ** 2;
    if (d2 < best.d2) best = {d2, s: s + t * L};
    s += L;
  }
  return best.s;
}
// the part of a polyline between s0 and s1 nm along it
export function cutLine(pts, s0, s1) {
  const {f, b} = flatOf(pts[0][0]), P = pts.map(f), out = [];
  const at = (i, t) => b([P[i - 1][0] + t * (P[i][0] - P[i - 1][0]), P[i - 1][1] + t * (P[i][1] - P[i - 1][1])]);
  let s = 0;
  for (let i = 1; i < P.length; i++) {
    const L = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (!L) continue;
    if (s + L >= s0 && s <= s1) {
      if (!out.length) out.push(s0 <= s ? pts[i - 1] : at(i, (s0 - s) / L));
      if (s1 >= s + L) out.push(pts[i]); else { out.push(at(i, (s1 - s) / L)); break; }
    }
    s += L;
  }
  return out.length ? out : [pts[0]];
}

// {reachId: {from: {node, pts: {line: {at: [lat, lon], nm, given}}}, to: {…}}}: nm is how far along the
// alternative's line (from the node) its reach end waypoint lies.
export function reachEnds(net, joinNm = JOIN_NM) {
  const out = {};
  for (const [id, r] of Object.entries(net.reaches || {})) {
    out[id] = {};
    for (const end of ['from', 'to']) {
      const node = r[end], pts = {};
      for (const e of net.edges.filter(x => x.reach === id && (x.from === node || x.to === node))) {
        const l = e.from === node ? edgeLine(net, e) : edgeLine(net, e).slice().reverse();
        const given = r.ends && r.ends[end] && r.ends[end][e.line];
        const nm = given ? projectOnLine(l, given) : Math.min(joinNm, 0.4 * flatLen(l));
        pts[e.line] = {at: cutLine(l, nm, nm)[0], nm, given: !!given};
      }
      out[id][end] = {node, pts};
    }
  }
  return out;
}

// The route polyline with joins: at each reach end, and where an access segment meets the route, the two lines are
// cut back to their waypoints and joined by a curve that leaves along the first line and arrives along the second.
// parts: as routeLine() returns them. Returns {line, length, joins: [{i, node, kind: 'reach end' | 'access',
// cut: [nm cut from the line before, nm cut from the line after], at: [[lat, lon], [lat, lon]]}]}.
export function joinedLine(net, parts, {joinNm = JOIN_NM, ends = reachEnds(net, joinNm), steps = 10} = {}) {
  const segs = parts.map(({e, reversed}) => reversed ? edgeLine(net, e).slice().reverse() : edgeLine(net, e));
  const L = segs.map(flatLen), head = parts.map(() => 0), tail = parts.map(() => 0), joins = [];
  const endsOf = e => e.reach ? [net.reaches[e.reach].from, net.reaches[e.reach].to] : [];
  const cutAt = (i, node) => {
    const {e} = parts[i], R = e.reach && net.reaches[e.reach];
    const end = R ? (R.from === node ? 'from' : R.to === node ? 'to' : null) : null;
    const w = end && ends[e.reach] && ends[e.reach][end].pts[e.line];
    return w ? w.nm : Math.min(joinNm, 0.4 * L[i]);
  };
  for (let i = 1; i < parts.length; i++) {
    const a = parts[i - 1].e, b = parts[i].e, node = parts[i].reversed ? b.to : b.from;
    const sameReach = a.reach && a.reach === b.reach;
    const kind = isAccess(net, a) || isAccess(net, b) ? 'access' : !sameReach && (endsOf(a).includes(node) || endsOf(b).includes(node)) ? 'reach end' : null;
    if (!kind) continue;
    tail[i - 1] = cutAt(i - 1, node); head[i] = cutAt(i, node);
    joins.push({i, node, kind});
  }
  // a line never loses more than 80% of its length to its two joins
  parts.forEach((_, i) => { const k = head[i] + tail[i] > 0.8 * L[i] ? 0.8 * L[i] / (head[i] + tail[i]) : 1; head[i] *= k; tail[i] *= k; });
  const pieces = segs.map((s, i) => head[i] || tail[i] ? cutLine(s, head[i], L[i] - tail[i]) : s);
  let line = pieces[0].slice();
  // per part: its own line, starting with the curve that leads into it, and how much was cut from each end
  const per = [{line: pieces[0].slice(), head: head[0], tail: tail[0], curve: 0}];
  for (let i = 1; i < pieces.length; i++) {
    const j = joins.find(x => x.i === i), nxt = pieces[i], n0 = line.length;
    per.push({line: null, head: head[i], tail: tail[i], curve: 0});
    if (!j) { line = line.concat(nxt.slice(1)); per[i].line = line.slice(n0 - 1); continue; }
    j.cut = [tail[i - 1], head[i]]; j.at = [line.at(-1), nxt[0]];
    const {f, b} = flatOf(line.at(-1)[0]), P0 = f(line.at(-1)), Pm = f(line.at(-2) || line.at(-1)), P3 = f(nxt[0]), Pn = f(nxt[1] || nxt[0]);
    const unit = (p, q) => { const dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1; return [dx / n, dy / n]; };
    const d0 = unit(Pm, P0), d3 = unit(P3, Pn), k = 0.45 * Math.hypot(P3[0] - P0[0], P3[1] - P0[1]);
    const C1 = [P0[0] + d0[0] * k, P0[1] + d0[1] * k], C2 = [P3[0] - d3[0] * k, P3[1] - d3[1] * k];
    for (let s = 1; s < steps; s++) {
      const t = s / steps, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      line.push(b([0, 1].map(c => w[0] * P0[c] + w[1] * C1[c] + w[2] * C2[c] + w[3] * P3[c])));
    }
    const curve = line.slice(n0 - 1).concat([nxt[0]]), cl = lineLength(curve);
    line = line.concat(nxt);
    // the curve belongs to the line after it, except that a curve out of a start access segment stays with it
    // (an access segment always includes its join to the route, at either end of the trip)
    if (j.kind === 'access' && isAccess(net, parts[i - 1].e)) { per[i - 1].line = per[i - 1].line.concat(curve.slice(1)); per[i - 1].curveAfter = cl; per[i].line = nxt.slice(); }
    else { per[i].curve = cl; per[i].line = line.slice(n0 - 1); }
  }
  return {line, length: lineLength(line), joins, parts: per};
}

// Route access areas (draft): a planning area with its stops and the route ends where they join the route, e.g.
// "Carquinez": Benicia Marina joins at Off Benicia and Martinez Marina at Off Martinez, both on the strait route.
// net.areas = {id: {name, stops: [node ids], ends: [route end node ids]}}. Returns the area of a stop or null.
export const areaOf = (net, stop) => { const hit = Object.entries(net.areas || {}).find(([, a]) => a.stops.includes(stop)); return hit ? {id: hit[0], ...hit[1]} : null; };

// Sideways offset of a polyline by nm to the left or right of its direction (local flat projection,
// mitred joins limited to twice the offset). Used to draft small-boat and near-shore lines from a channel line.
export function offsetLine(pts, nm, side) {
  const kx = Math.cos(pts[0][0] * RAD) * 60, sgn = side === 'left' ? 1 : -1, r5 = x => Math.round(x * 1e5) / 1e5;
  const xy = pts.map(p => [p[1] * kx, p[0] * 60]);
  const nrm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; return [-dy / L * sgn, dx / L * sgn]; };
  return xy.map((p, i) => {
    const n1 = i > 0 ? nrm(xy[i - 1], p) : null, n2 = i < xy.length - 1 ? nrm(p, xy[i + 1]) : null;
    let n = n1 && n2 ? [n1[0] + n2[0], n1[1] + n2[1]] : (n1 || n2);
    const L = Math.hypot(n[0], n[1]) || 1, half = n1 && n2 ? Math.max(0.25, (n1[0] * n2[0] + n1[1] * n2[1] + 1) / 2) : 1;
    n = [n[0] / L / Math.sqrt(half), n[1] / L / Math.sqrt(half)];
    return [r5((p[1] + n[1] * nm) / 60), r5((p[0] + n[0] * nm) / kx)];
  });
}
