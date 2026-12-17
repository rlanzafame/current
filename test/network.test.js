import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as n from '../src/network.js';
import {STATIONS} from '../src/model.js';

const raw = JSON.parse(readFileSync(new URL('../data/network.draft.json', import.meta.url), 'utf8'));
const lib = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url), 'utf8'));
const {net, warn} = n.attachPlaces(raw, lib);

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
  assert.deepEqual(ch.reaches.sort(), ['carquinez', 'pinole', 'portchicago']);
  assert.deepEqual(ch.line[0], sb.line[0]); assert.deepEqual(ch.line.at(-1), sb.line.at(-1));
  assert.notEqual(ch.length.toFixed(3), sb.length.toFixed(3));
  assert.equal(n.reachChoice(net, {pinole: 'nonsense'}).pinole, 'channel');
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

test('via points lengthen an edge and are followed in order', () => {
  const tiny = {format: 'bay-delta-network', places: {a: {node: 'A'}, b: {node: 'B'}},
    nodes: {A: {lat: 38, lon: -122, corridor_nm: 0.1, confidence: 'h'}, B: {lat: 38, lon: -121.9, corridor_nm: 0.1, confidence: 'h'}},
    edges: [{from: 'A', to: 'B', via: [[38.05, -121.95]]}]};
  const direct = n.haversineNm([38, -122], [38, -121.9]), r = n.routeFromNetwork(tiny, 'a', 'b');
  assert.ok(r[1].d > direct);
});
