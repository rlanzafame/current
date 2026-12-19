import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {edgeKey, routeProfile, summarize, profileSVG, depthStats, binOf, binBarSVG} from '../src/depths.js';
import {attachPlaces, edgeLine, lineLength, routeLine} from '../src/network.js';

const J = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
const raw = J('network.draft.json'), depths = J('depths.json'), {net} = attachPlaces(raw, J('places.json'));

test('every network line has a depth profile matching the line (rerun scripts/depth-profiles.mjs)', () => {
  const keys = raw.edges.map(edgeKey);
  assert.equal(new Set(keys).size, keys.length, 'line keys are unique');
  for (const e of raw.edges) {
    const p = depths.lines[edgeKey(e)];
    assert.ok(p, `no profile for ${edgeKey(e)}`);
    assert.ok(Math.abs(p.nm - lineLength(edgeLine(raw, e))) < 0.01, `${edgeKey(e)}: profile is for an older version of the line`);
    assert.equal(p.runs[0][0], 0); assert.ok(Math.abs(p.runs.at(-1)[1] - p.nm) < 0.01);
    p.runs.forEach((r, i) => { if (i) assert.ok(Math.abs(r[0] - p.runs[i - 1][1]) < 1e-6, `${edgeKey(e)}: runs are contiguous`); });
  }
});

test('a route profile covers the route in order, in either direction', () => {
  const there = routeLine(net, 'alameda', 'benicia'), back = routeLine(net, 'benicia', 'alameda');
  const a = routeProfile(there.parts, depths), b = routeProfile(back.parts, depths);
  assert.ok(Math.abs(a.at(-1)[1] - there.length) < 0.02);
  // the same water both ways: the first run going is the last coming back
  assert.deepEqual(a[0].slice(2), b.at(-1).slice(2));
  const s = summarize(a);
  assert.ok(s.shallowest && s.bands.length > 0);
  assert.ok(s.bands.reduce((t, x) => t + x.nm, 0) + s.uncharted_nm - there.length < 0.02);
});

test('summarize finds the shallowest band and profileSVG draws one group per run', () => {
  const runs = [[0, 1, 5.4, 9.1], [1, 1.5, 1.8, 3.6], [1.5, 2, null, null], [2, 3, 1.8, 3.6]];
  const s = summarize(runs);
  assert.equal(Math.round(s.shallowest.min_ft), 6); assert.equal(s.shallowest.nm, 1.5); assert.equal(s.uncharted_nm, 0.5);
  assert.equal((profileSVG(runs).match(/<g>/g) || []).length, 4);
});

test('depthStats sorts distance into the chart bands and counts dredged channel', () => {
  // 1.8 m is the 6 ft contour (5.9 ft): it counts as 6–12 ft, not 0–6
  const runs = [[0, 1, 5.4, 9.1, 0], [1, 1.5, 1.8, 3.6, 0], [1.5, 2, null, null, 0], [2, 3, 10.7, null, 1], [3, 3.2, -0.3, 0, 0]];
  const st = depthStats(runs);
  assert.equal(st.nm, 3.2); assert.equal(st.by.b18, 1); assert.equal(st.by.b6, 0.5); assert.equal(st.by.b30, 1); assert.ok(Math.abs(st.by.dry - 0.2) < 1e-9);
  assert.equal(st.uncharted_nm, 0.5); assert.equal(st.channel_nm, 1); assert.ok(st.least_ft < 0);
  assert.equal(binOf(5.9).k, 'b6'); assert.equal(binOf(5).k, 'b0'); assert.equal(binOf(35).k, 'b30');
  assert.match(binBarSVG(st), /18–30 ft: 1\.00 nm \(31%\)/);
});

test('route profiles keep the dredged-channel flag (Carquinez Strait has dredged channel)', () => {
  const r = routeLine(net, 'benicia', 'vallejo'), st = depthStats(routeProfile(r.parts, depths));
  assert.ok(st.channel_nm >= 0 && st.channel_nm <= st.nm);
  const any = Object.values(depths.lines).some(l => l.runs.some(x => x[4] === 1));
  assert.ok(any, 'some line passes through a dredged channel');
});
