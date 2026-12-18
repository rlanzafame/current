import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as n from '../src/network.js';
import {STATIONS} from '../src/model.js';

const raw = JSON.parse(readFileSync(new URL('../data/network.draft.json', import.meta.url), 'utf8'));
const lib = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url), 'utf8'));
const {net, warn} = n.attachPlaces(raw, lib);

test('no route line crosses the NOAA shoreline, a pier or a breakwater (data/shoreline.json)', () => {
  const shore = JSON.parse(readFileSync(new URL('../data/shoreline.json', import.meta.url), 'utf8'));
  // index shoreline segments ([lon, lat]) in 0.01° bins
  const bins = new Map(), key = (i, j) => i + ',' + j;
  for (const f of shore.features) for (const l of f.geometry.coordinates) for (let k = 1; k < l.length; k++) {
    const a = l[k - 1], b = l[k];
    for (let i = Math.floor(Math.min(a[0], b[0]) * 100); i <= Math.floor(Math.max(a[0], b[0]) * 100); i++)
      for (let j = Math.floor(Math.min(a[1], b[1]) * 100); j <= Math.floor(Math.max(a[1], b[1]) * 100); j++) {
        if (!bins.has(key(i, j))) bins.set(key(i, j), []); bins.get(key(i, j)).push([a, b]);
      }
  }
  const cross = (p, q, r, s) => { const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); return o(p, q, r) * o(p, q, s) < 0 && o(r, s, p) * o(r, s, q) < 0; };
  const bad = [];
  for (const e of raw.edges) {
    const L = n.edgeLine(raw, e).map(([la, lo]) => [lo, la]);
    for (let k = 1; k < L.length; k++) {
      const a = L[k - 1], b = L[k], seen = new Set();
      for (let i = Math.floor(Math.min(a[0], b[0]) * 100); i <= Math.floor(Math.max(a[0], b[0]) * 100); i++)
        for (let j = Math.floor(Math.min(a[1], b[1]) * 100); j <= Math.floor(Math.max(a[1], b[1]) * 100); j++)
          for (const sg of bins.get(key(i, j)) || []) if (!seen.has(sg) && (seen.add(sg), cross(a, b, sg[0], sg[1]))) bad.push(`${e.from}>${e.to}${e.line ? '/' + e.line : ''} near ${a[1].toFixed(4)}, ${a[0].toFixed(4)}`);
    }
  }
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
