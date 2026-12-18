import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newMeta, withMeta, touch, slug} from '../src/appfile.js';

test('new metadata has name, description, notes and times', () => {
  const m = newMeta('Sea breeze');
  assert.equal(m.name, 'Sea breeze'); assert.equal(m.description, ''); assert.equal(m.notes, '');
  assert.ok(m.created && m.created === m.modified);
});

test('older files without meta get one, keeping their saved time', () => {
  const f = withMeta({format: 'bay-delta-route', version: 1, saved: '2026-12-17T10:00:00.000Z', from: 'a'}, 'route a');
  assert.equal(f.meta.name, 'route a'); assert.equal(f.meta.created, '2026-12-17T10:00:00.000Z'); assert.equal(f.from, 'a');
  const g = withMeta({meta: {name: 'kept', notes: 'x'}});
  assert.equal(g.meta.name, 'kept'); assert.equal(g.meta.notes, 'x'); assert.equal(g.meta.description, '');
});

test('touch updates only the modified time', async () => {
  const m = newMeta('x'); await new Promise(r => setTimeout(r, 5));
  const t = touch(m); assert.equal(t.created, m.created); assert.ok(t.modified > m.modified);
});

test('wind library files are complete wind files for routes the wind page knows', async () => {
  const {readFileSync} = await import('node:fs');
  const {PORTS} = await import('../src/model.js');
  const lib = JSON.parse(readFileSync(new URL('../data/winds.json', import.meta.url), 'utf8'));
  assert.equal(lib.format, 'bay-delta-winds');
  assert.ok(Object.keys(lib.winds).length > 0);
  for (const [id, w] of Object.entries(lib.winds)) {
    assert.equal(w.format, 'bay-delta-wind', id);
    for (const k of ['name', 'description', 'notes', 'created', 'modified']) assert.equal(typeof w.meta[k], 'string', id + ' meta.' + k);
    assert.ok(PORTS[w.route.from] && PORTS[w.route.to], id + ': route places exist');
    assert.ok(w.general.dir >= 0 && w.general.dir < 360 && w.general.spd >= 0, id + ': general wind');
    for (const s of w.segments) if (s) assert.ok(('dd' in s && 'k' in s) || ('dir' in s && 'spd' in s), id + ': segment is an offset or a fixed wind');
  }
});

test('slug makes safe file names', () => {
  assert.equal(slug('Sea breeze: Golden Gate → Delta!'), 'sea-breeze-golden-gate-delta');
  assert.equal(slug(''), 'file');
});
