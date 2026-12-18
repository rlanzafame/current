// The mockup must carry an up-to-date copy of src/model.js.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inline} from '../scripts/build-mockup.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('mockups/planner-v2.html is in sync with src/model.js (run: npm run build)', () => {
  const page = read('mockups/planner-v2.html');
  assert.equal(inline(page, read('src/model.js')), page);
});

test('inline() strips exports and replaces only the model block', () => {
  const page = '<p>a</p><script id="model">\nold\n</script><script>ui()</script>';
  const out = inline(page, 'export var A = 1;\nexport function f() {}\n');
  assert.match(out, /<script id="model">\n\/\/ =+ Generated[^\n]*\nvar A = 1;\nfunction f\(\) \{\}\n<\/script><script>ui\(\)<\/script>$/);
  assert.throws(() => inline(page, "import x from './x.js';\n"), /must not import/);
});
