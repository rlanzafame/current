import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as n from '../src/network.js';
import {STATIONS} from '../src/model.js';

const raw = JSON.parse(readFileSync(new URL('../data/network.draft.json', import.meta.url), 'utf8'));
const lib = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url), 'utf8'));
const {net, warn} = n.attachPlaces(raw, lib);

// Where a [lat, lon] polyline crosses the NOAA shoreline, a pier or a breakwater (data/shoreline.json): a list of
// "label near lat, lon". The shoreline segments ([lon, lat]) are indexed in 0.01° bins once.
let bins = null;
const key = (i, j) => i + ',' + j;
function shoreCrossings(line, label) {
  if (!bins) {
    const shore = JSON.parse(readFileSync(new URL('../data/shoreline.json', import.meta.url), 'utf8'));
    bins = new Map();
    for (const f of shore.features) for (const l of f.geometry.coordinates) for (let k = 1; k < l.length; k++) {
      const a = l[k - 1], b = l[k];
      for (let i = Math.floor(Math.min(a[0], b[0]) * 100); i <= Math.floor(Math.max(a[0], b[0]) * 100); i++)
        for (let j = Math.floor(Math.min(a[1], b[1]) * 100); j <= Math.floor(Math.max(a[1], b[1]) * 100); j++) {
          if (!bins.has(key(i, j))) bins.set(key(i, j), []); bins.get(key(i, j)).push([a, b]);
        }
    }
  }
  const cross = (p, q, r, s) => { const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); return o(p, q, r) * o(p, q, s) < 0 && o(r, s, p) * o(r, s, q) < 0; };
  const bad = [], L = line.map(([la, lo]) => [lo, la]);
  for (let k = 1; k < L.length; k++) {
    const a = L[k - 1], b = L[k], seen = new Set();
    for (let i = Math.floor(Math.min(a[0], b[0]) * 100); i <= Math.floor(Math.max(a[0], b[0]) * 100); i++)
      for (let j = Math.floor(Math.min(a[1], b[1]) * 100); j <= Math.floor(Math.max(a[1], b[1]) * 100); j++)
        for (const sg of bins.get(key(i, j)) || []) if (!seen.has(sg) && (seen.add(sg), cross(a, b, sg[0], sg[1]))) bad.push(`${label} near ${a[1].toFixed(4)}, ${a[0].toFixed(4)}`);
  }
  return bad;
}

test('no route line crosses the NOAA shoreline, a pier or a breakwater (data/shoreline.json)', () => {
  const bad = raw.edges.flatMap(e => shoreCrossings(n.edgeLine(raw, e), `${e.from}>${e.to}${e.line ? '/' + e.line : ''}`));
  assert.deepEqual([...new Set(bad)], []);
});

test('haversine: one minute of latitude is one nautical mile', () => {
  assert.ok(Math.abs(n.haversineNm([37.5, -122], [37.5 + 1 / 60, -122]) - 1) < 0.002);
});

test('every place in the library points at a network node near its landmark', () => {
  assert.deepEqual(warn, []);
  assert.equal(lib.format, 'bay-delta-places');
  for (const [id, p] of Object.entries(lib.places)) {
    assert.ok(p.name && p.short && p.kind && typeof p.default === 'boolean', id);
    if (p.landmark) assert.ok(n.haversineNm(p.landmark, [raw.nodes[p.node].lat, raw.nodes[p.node].lon]) < 1.5, id + ' node is far from its landmark');
  }
});

test('draft network is valid and connected for every reach option', () => {
  assert.deepEqual(n.validate(net, Object.keys(STATIONS)), []);
});

test('validate reports broken references', () => {
  const bad = JSON.parse(JSON.stringify(net));
  bad.edges.push({from: 'fortman', to: 'nowhere'}); bad.places.x = {node: 'nope'}; bad.nodes.fortman.station = 'XX/1';
  bad.edges.push({from: 'fortman', to: 'brooklyn', reach: 'nope', line: 'channel'});
  const errs = n.validate(bad, Object.keys(STATIONS)).join('\n');
  assert.match(errs, /unknown node/); assert.match(errs, /place x/); assert.match(errs, /unknown station XX/); assert.match(errs, /unknown reach/);
});

test('routes between every pair of places, the same length both ways, with increasing distance', () => {
  const ids = Object.keys(net.places);
  for (const a of ids) for (const b of ids) {
    if (a >= b) continue;
    const r = n.routeFromNetwork(net, a, b), back = n.routeFromNetwork(net, b, a);
    assert.ok(r && r.length >= 2, a + '→' + b);
    assert.ok(Math.abs(r[r.length - 1].d - back[back.length - 1].d) < 1e-9);
    assert.ok(r.every((p, i) => !i || p.d > r[i - 1].d));
    assert.equal(r[0].id, net.places[a].node);
  }
});

test('reach options change the line but not the end points', () => {
  const ch = n.routeLine(net, 'alameda', 'pittsburg'), sb = n.routeLine(net, 'alameda', 'pittsburg', {pinole: 'smallboat', portchicago: 'shore'});
  assert.deepEqual(ch.reaches.sort(), ['carquinez', 'pinole', 'portchicago', 'redrock']);
  assert.deepEqual(ch.line[0], sb.line[0]); assert.deepEqual(ch.line.at(-1), sb.line.at(-1));
  assert.notEqual(ch.length.toFixed(3), sb.length.toFixed(3));
  assert.equal(n.reachChoice(net, {pinole: 'nonsense'}).pinole, 'channel');
});

test('library routes: every via node exists and the round trip through Montezuma Slough closes', () => {
  const routes = JSON.parse(readFileSync(new URL('../data/routes.json', import.meta.url), 'utf8'));
  assert.equal(routes.format, 'bay-delta-routes');
  for (const [id, r] of Object.entries(routes.routes)) {
    for (const v of r.via) assert.ok(raw.nodes[v], `${id}: unknown via node ${v}`);
    const L = n.routeLine(net, r.from, r.to, r.reaches, r.via);
    assert.ok(L && L.length > 0, id);
    assert.ok(Math.abs(n.lineLength(L.line) - L.length) < 1e-6);
  }
  const m = n.routeLine(net, 'pittsburg', 'pittsburg', {}, routes.routes.pittsburg_montezuma.via);
  assert.deepEqual(m.line[0], m.line.at(-1));
  assert.ok(m.length > 25 && m.length < 45, `loop length ${m.length.toFixed(1)} nm`);
  const pts = n.routeFromNetwork(net, 'pittsburg', 'pittsburg', {}, routes.routes.pittsburg_montezuma.via);
  assert.ok(pts.every((p, i) => !i || p.d > pts[i - 1].d));
});

test('the Port Chicago cut-off passes north of the Seal Islands shallows', () => {
  const e = raw.edges.find(x => x.reach === 'portchicago' && x.line === 'smallboat');
  const L = n.edgeLine(raw, e);
  // at 122.05 W the cut-off line must be north of 38.059 N (the 0–1 m shallows reach about 38.058 N there)
  for (let i = 1; i < L.length; i++) {
    const [a, b] = [L[i - 1], L[i]];
    if ((a[1] - -122.05) * (b[1] - -122.05) <= 0) { const lat = a[0] + (b[0] - a[0]) * (-122.05 - a[1]) / (b[1] - a[1]); assert.ok(lat > 38.059, `crosses 122.05 W at ${lat}`); }
  }
});

test('routes into the Berkeley Marina from the south go round the end of the Berkeley Pier', () => {
  // ENC: the pier (outer part in ruins) runs south-west from shore to about 37.8484 N 122.3587 W, by
  // Berkeley Marina Channel Light 2 (Fl R 4s). Coming from Alameda, the route must cross 37.8484 N west of that.
  for (const from of ['alameda', 'southbeach']) {
    const r = n.routeLine(net, from, 'berkeley');
    let crossed = false;
    for (let i = 1; i < r.line.length; i++) {
      const [a, b] = [r.line[i - 1], r.line[i]];
      if ((a[0] - 37.8484) * (b[0] - 37.8484) <= 0 && a[0] !== b[0]) { const lon = a[1] + (b[1] - a[1]) * (37.8484 - a[0]) / (b[0] - a[0]); assert.ok(lon < -122.3587, `${from}: crosses 37.8484 N at ${lon}`); crossed = true; }
    }
    assert.ok(crossed, from);
  }
});

test('route line length equals the sum of its segments', () => {
  const r = n.routeLine(net, 'berkeley', 'stockton');
  assert.ok(Math.abs(n.lineLength(r.line) - r.length) < 1e-6);
});

test('offsetLine moves a straight line sideways by the given distance', () => {
  const pts = [[38, -122], [38, -121.9]], left = n.offsetLine(pts, 0.5, 'left'), right = n.offsetLine(pts, 0.5, 'right');
  assert.ok(left[0][0] > 38 && right[0][0] < 38);   // heading east, left is north
  assert.ok(Math.abs(n.haversineNm(pts[0], left[0]) - 0.5) < 0.01);
});

test('a route never passes through a marina, club, anchorage or town', () => {
  const ids = Object.keys(net.places);
  for (const a of ids) for (const b of ids) {
    if (a === b) continue;
    const sp = n.shortestPath(net, net.places[a].node, net.places[b].node);
    assert.ok(sp, `${a} → ${b} has a route`);
    const through = sp.nodes.slice(1, -1).filter(id => n.isStop(net.nodes[id]));
    assert.deepEqual(through, [], `${a} → ${b} passes through ${through}`);
  }
  // and the rule itself: a stop in the middle is not used even when it is the short way
  const tiny = {nodes: {A: {lat: 38, lon: -122}, M: {lat: 38, lon: -121.95, kind: 'marina'}, W: {lat: 38.05, lon: -121.95}, B: {lat: 38, lon: -121.9}},
    edges: [{from: 'A', to: 'M'}, {from: 'M', to: 'B'}, {from: 'A', to: 'W'}, {from: 'W', to: 'B'}]};
  assert.deepEqual(n.shortestPath(tiny, 'A', 'B').nodes, ['A', 'W', 'B']);
  assert.deepEqual(n.shortestPath(tiny, 'A', 'M').nodes, ['A', 'M']);
});

test('no spurs: a node is never reached by two lines through the same point off the node', () => {
  const key = p => p.map(x => x.toFixed(6)).join(','), pos = id => [raw.nodes[id].lat, raw.nodes[id].lon];
  for (const id of Object.keys(raw.nodes)) {
    const seen = new Map();
    for (const e of raw.edges.filter(e => e.from === id || e.to === id)) {
      const p = e.from === id ? (e.via?.length ? e.via[0] : pos(e.to)) : (e.via?.length ? e.via.at(-1) : pos(e.from));
      if (n.haversineNm(pos(id), p) < 0.02 || n.isAccess(raw, e)) continue;   // access lines to two stops may share a first stretch
      assert.ok(!seen.has(key(p)), `${id}: ${seen.get(key(p))} and ${e.from}>${e.to} run out to it and back (scripts/fix-spurs.mjs)`);
      seen.set(key(p), `${e.from}>${e.to}`);
    }
  }
});

test('via points lengthen an edge and are followed in order', () => {
  const tiny = {format: 'bay-delta-network', places: {a: {node: 'A'}, b: {node: 'B'}},
    nodes: {A: {lat: 38, lon: -122, corridor_nm: 0.1, confidence: 'h'}, B: {lat: 38, lon: -121.9, corridor_nm: 0.1, confidence: 'h'}},
    edges: [{from: 'A', to: 'B', via: [[38.05, -121.95]]}]};
  const direct = n.haversineNm([38, -122], [38, -121.9]), r = n.routeFromNetwork(tiny, 'a', 'b');
  assert.ok(r[1].d > direct);
});

test('classify: every stop has a route end on the shared lines; route ends are never stops', () => {
  const {role, endOf} = n.classify(net);
  for (const [id, r] of Object.entries(role)) if (r === 'stop') assert.ok(endOf[id] && endOf[id].length, `stop ${id} has no route end`);
  for (const ends of Object.values(endOf)) for (const e of ends) assert.equal(role[e], 'route end');
  assert.ok(Object.values(role).includes('route waypoint'));
});

// ---------- reach ends and joins (draft, round10-reach-ends) ----------
test('reach ends: one waypoint per alternative at each end, JOIN_NM along its own line, or where the data puts it', () => {
  const E = n.reachEnds(net);
  for (const [id, R] of Object.entries(net.reaches)) for (const end of ['from', 'to']) {
    const lines = new Set(net.edges.filter(e => e.reach === id).map(e => e.line));
    assert.deepEqual(new Set(Object.keys(E[id][end].pts)), lines, `${id}.${end}`);
    for (const w of Object.values(E[id][end].pts)) { assert.ok(w.nm > 0 && w.nm <= n.JOIN_NM + 1e-9); assert.ok(n.haversineNm(w.at, [net.nodes[R[end]].lat, net.nodes[R[end]].lon]) <= n.JOIN_NM + 0.01); }
  }
  // a waypoint given in the data is put onto the line
  const tiny = {nodes: {A: {lat: 38, lon: -122}, B: {lat: 38, lon: -121.9}}, reaches: {r: {from: 'A', to: 'B', ends: {to: {channel: [38.001, -121.92]}}}},
    edges: [{from: 'A', to: 'B', reach: 'r', line: 'channel'}]};
  const w = n.reachEnds(tiny).r.to.pts.channel;
  assert.ok(w.given && Math.abs(w.at[0] - 38) < 1e-4 && Math.abs(w.at[1] + 121.92) < 1e-4);
});

test('joined line: joins at reach ends and access junctions, starts and ends at the stops, never longer than the lines', () => {
  const opts = Object.fromEntries(Object.keys(net.reaches).map(id => [id, [...new Set(net.edges.filter(e => e.reach === id).map(e => e.line))]]));
  const combos = Object.entries(opts).reduce((acc, [id, ls]) => acc.flatMap(c => ls.map(l => ({...c, [id]: l}))), [{}]);
  const bad = [];
  for (const prefs of combos) {
    const r = n.routeLine(net, 'alameda', 'pittsburg', prefs), j = n.joinedLine(net, r.parts);
    assert.deepEqual(j.line[0], r.line[0]); assert.deepEqual(j.line.at(-1), r.line.at(-1));
    assert.ok(j.length <= r.length + 1e-6, JSON.stringify(prefs));
    assert.ok(j.joins.some(x => x.kind === 'access') && j.joins.some(x => x.kind === 'reach end'));
    // no join passes through the shared node any more
    for (const x of j.joins.filter(x => x.kind === 'reach end')) assert.ok(!j.line.some(p => p[0] === net.nodes[x.node].lat && p[1] === net.nodes[x.node].lon), x.node);
    bad.push(...shoreCrossings(j.line, 'alameda>pittsburg ' + JSON.stringify(prefs)));
  }
  assert.equal(combos.length, 54);
  assert.deepEqual([...new Set(bad)], []);
  // a junction that is neither a reach end nor an access junction keeps its node (inside one reach: Pinole channel)
  const r = n.routeLine(net, 'alameda', 'pittsburg', {}), j = n.joinedLine(net, r.parts);
  assert.ok(!j.joins.some(x => x.node === 'pinole') && j.line.some(p => p[0] === net.nodes.pinole.lat));
});

test('route access area: the Carquinez area is valid and found from either stop', () => {
  assert.equal(n.areaOf(net, 'martinez').id, 'carquinez');
  assert.equal(n.areaOf(net, 'benicia_marina').id, 'carquinez');
  assert.equal(n.areaOf(net, 'fortman'), null);
  assert.deepEqual(n.validate(net), []);
  const bad = {...net, areas: {x: {stops: ['carquinez'], ends: ['fortman']}}};
  const errs = n.validate(bad).join('\n');
  assert.match(errs, /carquinez is not a stop/); assert.match(errs, /fortman is not a route waypoint/);
  const noJoin = {...net, areas: {x: {stops: ['benicia_marina'], ends: ['benicia_j', 'pittsburg_j']}}};
  assert.match(n.validate(noJoin).join('\n'), /no stop joins at pittsburg_j/);
});

test('Carquinez: Benicia and Martinez join the strait route at their own waypoints, so trips from the west sail the strait', () => {
  const {endOf, role} = n.classify(net);
  assert.deepEqual(endOf.benicia_marina, ['benicia_j']); assert.deepEqual(endOf.martinez, ['martinez_j']);
  assert.equal(role.carquinez, 'route waypoint'); assert.equal(role.benicia_bridge, 'route waypoint');
  for (const stop of ['benicia', 'martinez']) for (const prefs of [{}, {carquinez: 'smallboat'}, {carquinez: 'shore'}]) {
    const r = n.routeLine(net, 'berkeley', stop, prefs);
    assert.ok(r.reaches.includes('carquinez'), `${stop} ${JSON.stringify(prefs)}`);
    assert.equal(r.parts.find(p => p.e.reach === 'carquinez').e.line, prefs.carquinez || 'channel');
  }
  // from the east, Martinez is reached without the strait; Benicia to Martinez stays inside the area
  assert.ok(!n.routeLine(net, 'pittsburg', 'martinez').reaches.includes('carquinez'));
  assert.deepEqual(n.routeFromNetwork(net, 'benicia', 'martinez').map(p => p.id), ['benicia_marina', 'benicia_j', 'martinez_j', 'martinez']);
});

test('Carquinez Bridge: every alternative passes under the south span, south of the main pier', () => {
  // main pier of the bridge (NOAA ENC, shoreline structure): 38.06061-38.06125 N, 122.22644-122.22456 W
  for (const prefs of [{}, {carquinez: 'smallboat'}, {carquinez: 'shore'}]) {
    const r = n.routeLine(net, 'berkeley', 'benicia', prefs), j = n.joinedLine(net, r.parts);
    for (const line of [r.line, j.line]) {
      const near = line.filter(p => p[1] > -122.2275 && p[1] < -122.2235);
      assert.ok(near.length === 0 || near.every(p => p[0] < 38.0603), JSON.stringify(prefs));
      // where the line crosses the bridge, it is south of the pier
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]]; if ((a[1] + 122.2256) * (b[1] + 122.2256) > 0) continue;
        const t = (-122.2256 - a[1]) / (b[1] - a[1]); assert.ok(a[0] + t * (b[0] - a[0]) < 38.0603, `crosses at ${a[0] + t * (b[0] - a[0])}`);
      }
    }
  }
});

test('access join curves stay short: they are timed as motoring (decided 2026-12-19), so tell the user if one gets long', () => {
  // the curve replaces up to JOIN_NM of the access segment and JOIN_NM of the route, so about 0.6 nm at most
  const ids = Object.keys(net.places).filter(p => net.places[p].default !== false), long = [];
  for (const a of ids) for (const b of ids) {
    if (a === b) continue;
    const r = n.routeLine(net, a, b, {}); if (!r) continue;
    const j = n.joinedLine(net, r.parts);
    for (const [p, c] of [[a, j.parts[0].curveAfter || 0], [b, j.parts.at(-1).curve || 0]]) if (c > 0.65) long.push(`${p} (${a}>${b}): ${c.toFixed(2)} nm`);
  }
  assert.deepEqual([...new Set(long)], []);
});

test('Off Pittsburg: the route turns into the marina without doubling back', () => {
  const r = n.routeLine(net, 'alameda', 'pittsburg', {}), j = n.joinedLine(net, r.parts);
  // heading change between consecutive steps of the joined line in the last 0.6 nm never exceeds 60 degrees
  const tail = j.line.slice(-40), brg = (a, b) => Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI;
  for (let i = 2; i < tail.length; i++) {
    let d = Math.abs(brg(tail[i - 1], tail[i]) - brg(tail[i - 2], tail[i - 1])); if (d > 180) d = 360 - d;
    if (n.haversineNm(tail[i - 1], tail[i]) > 0.005) assert.ok(d < 60, `turn of ${d.toFixed(0)} degrees at ${tail[i - 1]}`);
  }
});

test('joined line per part: the parts meet end to end, add up to the joined line, and their depth runs cover them', async () => {
  const dp = await import('../src/depths.js');
  const depths = JSON.parse(readFileSync(new URL('../data/depths.json', import.meta.url), 'utf8'));
  for (const prefs of [{}, {redrock: 'shore', pinole: 'shore', carquinez: 'smallboat', portchicago: 'smallboat'}]) {
    const r = n.routeLine(net, 'alameda', 'pittsburg', prefs), j = n.joinedLine(net, r.parts), jr = dp.joinedRuns(r.parts, j.parts, depths);
    const L = j.parts.map(p => n.lineLength(p.line));
    assert.ok(Math.abs(L.reduce((a, b) => a + b) - j.length) < 1e-6);
    for (let i = 1; i < j.parts.length; i++) assert.deepEqual(j.parts[i - 1].line.at(-1), j.parts[i].line[0]);
    // depth runs within 2% of each part's length (charted lengths and the flat measure differ slightly)
    jr.forEach((runs, i) => assert.ok(Math.abs(runs.at(-1)[1] - L[i]) <= 0.02 * L[i] + 0.01, `part ${i}: ${runs.at(-1)[1]} vs ${L[i]}`));
    // both access segments carry their join curve
    assert.ok(j.parts[0].curveAfter > 0 && j.parts.at(-1).curve > 0);
  }
});

test('route access areas round the central Bay: trips join from either direction without sailing past and back', () => {
  const ids = (a, b) => n.routeFromNetwork(net, a, b).map(p => p.id);
  assert.equal(n.areaOf(net, 'ayala').id, 'raccoon'); assert.equal(n.areaOf(net, 'sausalito').id, 'sausalito'); assert.equal(n.areaOf(net, 'stfyc').id, 'cityfront');
  // Ayala Cove joins in the middle of Raccoon Strait: no detour to its east end from the Golden Gate
  assert.deepEqual(ids('ggcenter', 'ayala').slice(-3), ['raccoon_w', 'ayala_j', 'ayala']);
  assert.deepEqual(ids('richmond', 'ayala').slice(-3), ['raccoon_e', 'ayala_j', 'ayala']);
  // Sausalito and St. Francis join at a different waypoint from each side
  assert.equal(ids('ggcenter', 'sausalito').at(-2), 'yellow_bluff'); assert.equal(ids('richmond', 'sausalito').at(-2), 'sausalito_j');
  assert.equal(ids('ggcenter', 'stfyc').at(-2), 'gg_inner'); assert.equal(ids('alameda', 'stfyc').at(-2), 'alcatraz_s');
});

test('central Bay: trips go straight to the Red Rock lines from Richmond and Raccoon Strait, and west from Berkeley between Alcatraz and Angel Island', () => {
  const ids = (a, b, p) => n.routeFromNetwork(net, a, b, p).map(x => x.id);
  for (const line of ['channel', 'smallboat', 'shore']) for (const from of ['richmond', 'ggcenter', 'sausalito', 'ayala']) {
    const r = ids(from, 'benicia', {redrock: line});
    assert.ok(r.includes('rr_' + line) && !r.includes('southampton'), `${from} ${line}: ${r}`);
  }
  assert.ok(ids('alameda', 'benicia').includes('southampton'));   // through trips keep the shoal and its current station
  for (const to of ['ggcenter', 'sausalito']) assert.ok(ids('berkeley', to).includes('alcatraz_n'), to);
  // trips into Berkeley Marina from the south use the pier end; trips passing by do not
  assert.ok(!ids('alameda', 'berkeley').includes('berkeley_j')); assert.ok(!ids('alameda', 'richmond').includes('berkeley'));
  // access segments are timed as motoring, so a long one must not swallow open-water sailing
  for (const e of net.edges.filter(e => n.isAccess(net, e) && ['richmond_marina', 'sausalito'].some(s => e.from === s || e.to === s))) assert.ok(n.lineLength(n.edgeLine(net, e)) < 1.6, `${e.from}>${e.to}`);
});

test('Raccoon Strait: the shared line stays in water charted 30 ft or deeper', () => {
  const depths = JSON.parse(readFileSync(new URL('../data/depths.json', import.meta.url), 'utf8'));
  for (const k of ['raccoon_w>ayala_j', 'ayala_j>raccoon_e']) for (const r of depths.lines[k].runs) assert.ok(r[2] >= 9.1, `${k} ${r}`);   // the charts' 30 ft contour is 9.1 m
});
