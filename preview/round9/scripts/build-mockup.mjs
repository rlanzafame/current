// Inlines src/model.js into the single-file mockup (mockups/planner-v2.html), between
// <script id="model"> and </script>, with the ES module "export" keywords removed.
// The mockup stays one file so it works from file://, in jsdom tests and on GitHub Pages.
//   node scripts/build-mockup.mjs          write the mockup
//   node scripts/build-mockup.mjs --check  exit 1 if the mockup is out of date
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const SRC = root + 'src/model.js', PAGE = root + 'mockups/planner-v2.html';
const HEAD = '// ===== Generated from src/model.js by scripts/build-mockup.mjs. Edit src/model.js, not this block. =====\n';

export function inline(page, model) {
  if (/^\s*import\s/m.test(model)) throw new Error('src/model.js must not import: the mockup inlines it as a classic script');
  const body = HEAD + model.replace(/^export (?=(var|let|const|function|class) )/gm, '');
  const open = page.indexOf('<script id="model">'), close = page.indexOf('</script>', open);
  if (open < 0 || close < 0) throw new Error('model script block not found in the mockup');
  const start = open + '<script id="model">'.length;
  return page.slice(0, start) + '\n' + body + page.slice(close);
}

// run only when called directly (tests import inline())
if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === resolve(process.argv[1]).toLowerCase()) {
  const page = readFileSync(PAGE, 'utf8'), out = inline(page, readFileSync(SRC, 'utf8'));
  if (process.argv.includes('--check')) {
    if (out !== page) { console.error('mockups/planner-v2.html is out of date: run node scripts/build-mockup.mjs'); process.exit(1); }
    console.log('mockup is in sync with src/model.js');
  } else { writeFileSync(PAGE, out); console.log(out === page ? 'mockup unchanged' : 'mockup updated'); }
}
