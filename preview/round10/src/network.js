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
