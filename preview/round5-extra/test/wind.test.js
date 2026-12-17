import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as w from '../src/wind.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('norm and signed', () => {
  near(w.norm(-90), 270); near(w.norm(720), 0); near(w.signed(270), -90); near(w.signed(180), -180); near(w.signed(10), 10);
});

test('a segment with no setting follows the general wind', () => {
  assert.deepEqual(w.resolve(null, {dir: 250, spd: 14}), {dir: 250, spd: 14, set: false});
});

test('relative and absolute settings give back what was set', () => {
  for (const g of [{dir: 270, spd: 15}, {dir: 10, spd: 8}, {dir: 355, spd: 22}])
    for (const [dir, spd] of [[0, 5], [180, 15], [265, 18.4], [359, 30], [90, 0]])
      for (const rel of [true, false]) {
        const r = w.resolve(w.encode(dir, spd, g, rel), g);
        near(w.signed(r.dir - dir), 0, 1e-9); near(r.spd, spd, 1e-9);
      }
});

test('relative settings turn and scale with the general wind; absolute ones stay put', () => {
  const g = {dir: 270, spd: 15}, rel = w.encode(290, 18, g, true), abs = w.encode(290, 18, g, false);
  assert.deepEqual(rel, {dd: 20, k: 1.2});
  const g2 = {dir: 300, spd: 10};
  const r = w.resolve(rel, g2); near(r.dir, 320); near(r.spd, 12);
  const a = w.resolve(abs, g2); near(a.dir, 290); near(a.spd, 18);
});

test('relative needs general wind speed; at 0 kt the setting is stored as absolute', () => {
  assert.deepEqual(w.encode(100, 7, {dir: 0, spd: 0}, true), {dir: 100, spd: 7});
});

test('align with segment keeps the nearer sense', () => {
  near(w.alignWith(80, 60), 60);     // nearly on the nose → on the nose
  near(w.alignWith(250, 60), 240);   // nearly from behind → from behind
  near(w.alignWith(355, 10), 10);    // across north
});

test('barb drag: shaft toward the wind source, length is speed, dead zone keeps direction', () => {
  let r = w.fromDrag(0, 30, 3, 123); near(r.dir, 0); near(r.spd, 10);      // tip due north: wind from N
  r = w.fromDrag(-30, 0, 3, 123); near(r.dir, 270); near(r.spd, 10);       // tip due west: wind from W
  r = w.fromDrag(0, 0, 3, 123); near(r.dir, 123); near(r.spd, 0);          // at the station: no jump to 0°/180°
  r = w.fromDrag(5, -5, 3, 200); near(r.dir, 200);                          // inside the dead zone
});

test('true wind angle and point of sail', () => {
  near(w.twa(270, 90), 180); near(w.twa(10, 350), 20);
  assert.equal(w.pointOfSail(w.twa(270, 0)), 'beam reach');
});
