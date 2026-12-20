import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shoreIndex, closestShore, segSeg} from '../src/shorecheck.js';
import {edgeLine} from '../src/network.js';

const read = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));

test('segment distance: crossing is 0, parallel segments their gap', () => {
  assert.equal(segSeg([0, 0], [10, 10], [0, 10], [10, 0]), 0);
  assert.equal(segSeg([0, 0], [10, 0], [0, 5], [10, 5]), 5);
});

test('closest approach to a synthetic shore line', () => {
  const shore = {features: [{properties: {kind: 'coast'}, geometry: {coordinates: [[[-122.0, 38.0], [-122.0, 38.01]]]}}]};
  const r = closestShore(shoreIndex(shore), [[38.005, -122.002], [38.005, -122.001]]);
  assert.ok(Math.abs(r.m - 0.001 * Math.cos(38 * Math.PI / 180) * 111320) < 1, 'about 88 m');
  assert.equal(r.kind, 'coast');
  assert.equal(closestShore(shoreIndex(shore), [[38.5, -121], [38.6, -121]]).m, Infinity);
});

test('every network line keeps clear of the shoreline, and reports what it passes nearest', () => {
  const net = read('data/network.draft.json'), idx = shoreIndex(read('data/shoreline.json'));
  for (const e of net.edges) {
    const r = closestShore(idx, edgeLine(net, e));
    assert.ok(r.m > 0, `${e.from}>${e.to}${e.line ? '/' + e.line : ''} touches the shoreline near ${r.at}`);
  }
});
