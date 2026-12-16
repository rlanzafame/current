import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as n from '../src/network.js';
import {STATIONS} from '../src/model.js';

const net = JSON.parse(readFileSync(new URL('../data/network.draft.json', import.meta.url), 'utf8'));

test('haversine: one minute of latitude is one nautical mile', () => {
  assert.ok(Math.abs(n.haversineNm([37.5, -122], [37.5 + 1 / 60, -122]) - 1) < 0.002);
});

test('draft network is valid and connected', () => {
  assert.deepEqual(n.validate(net, Object.keys(STATIONS)), []);
});

test('validate reports broken references', () => {
  const bad = JSON.parse(JSON.stringify(net));
  bad.edges.push({from: 'fortman', to: 'nowhere'}); bad.places.x = {node: 'nope'}; bad.nodes.fortman.station = 'XX/1';
  const errs = n.validate(bad, Object.keys(STATIONS)).join('\n');
  assert.match(errs, /unknown node/); assert.match(errs, /place x/); assert.match(errs, /unknown station XX/);
});

test('routes between every pair of places, the same length both ways, with increasing distance', () => {
  const ids = Object.keys(net.places);
  for (const a of ids) for (const b of ids) {
    if (a === b) continue;
    const r = n.routeFromNetwork(net, a, b), back = n.routeFromNetwork(net, b, a);
    assert.ok(r && r.length >= 2, a + '→' + b);
    assert.ok(Math.abs(r[r.length - 1].d - back[back.length - 1].d) < 1e-9);
    assert.ok(r.every((p, i) => !i || p.d > r[i - 1].d));
    assert.equal(r[0].id, net.places[a].node);
  }
});

test('via points lengthen an edge and are followed in order', () => {
  const tiny = {format: 'bay-delta-network', places: {a: {node: 'A'}, b: {node: 'B'}},
    nodes: {A: {lat: 38, lon: -122, corridor_nm: 0.1, confidence: 'h'}, B: {lat: 38, lon: -121.9, corridor_nm: 0.1, confidence: 'h'}},
    edges: [{from: 'A', to: 'B', via: [[38.05, -121.95]]}]};
  const direct = n.haversineNm([38, -122], [38, -121.9]), r = n.routeFromNetwork(tiny, 'a', 'b');
  assert.ok(r[1].d > direct);
});
