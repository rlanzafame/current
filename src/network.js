// Route network for quick mode: places, nodes (waypoints with a NOAA station, confidence and corridor width)
// and edges (channel lines). Distances come from the geometry, never from typed-in numbers.
// Draft format: see research/ROUTE_FILES.md and data/network.draft.json.

const R_NM = 3440.065, RAD = Math.PI / 180;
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
  }
  for (const [id, p] of Object.entries(net.places || {})) if (!ids.has(p.node)) out.push(`place ${id}: unknown node ${p.node}`);
  // every place reachable from every other
  const places = Object.values(net.places || {});
  if (places.length && !out.length) for (const p of places.slice(1)) if (!shortestPath(net, places[0].node, p.node)) out.push(`place ${p.node} is not connected to ${places[0].node}`);
  return out;
}

// Dijkstra over the (undirected) edges. Returns {nodes: [ids], length} or null.
export function shortestPath(net, from, to) {
  const adj = {};
  for (const e of net.edges) { const L = lineLength(edgeLine(net, e)); (adj[e.from] = adj[e.from] || []).push([e.to, L, e]); (adj[e.to] = adj[e.to] || []).push([e.from, L, e]); }
  const dist = {[from]: 0}, prev = {}, done = new Set();
  while (true) {
    let u = null; for (const k in dist) if (!done.has(k) && (u === null || dist[k] < dist[u])) u = k;
    if (u === null) return null;
    if (u === to) break;
    done.add(u);
    for (const [v, L] of adj[u] || []) if (!(v in dist) || dist[u] + L < dist[v]) { dist[v] = dist[u] + L; prev[v] = u; }
  }
  const nodes = [to]; while (nodes[0] !== from) nodes.unshift(prev[nodes[0]]);
  return {nodes, length: dist[to]};
}

// Route points in the shape the model's routePath() gives: {name, d, lat, lon, sta, conf, w}, d measured
// along the channel lines. (Synthetic-tide fields are left out: they belong to the mockup only.)
export function routeFromNetwork(net, placeA, placeB) {
  const a = net.places[placeA].node, b = net.places[placeB].node, sp = shortestPath(net, a, b);
  if (!sp) return null;
  const out = []; let d = 0;
  sp.nodes.forEach((id, i) => {
    if (i) { const e = net.edges.find(x => (x.from === sp.nodes[i - 1] && x.to === id) || (x.to === sp.nodes[i - 1] && x.from === id)); const line = edgeLine(net, e); d += lineLength(line); }
    const n = net.nodes[id]; out.push({id, name: n.name, d, lat: n.lat, lon: n.lon, sta: n.station, conf: n.confidence, w: n.corridor_nm});
  });
  return out;
}
