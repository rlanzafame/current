// Browser smoke tests: loads each page in headless Edge (or Chrome) through the DevTools protocol and checks
// that it runs without script errors and that the main interactions work: route map (library route, save a
// route file), wind page (range select, fine turn, typed values, save a wind file, phone table), line review
// page, planner with the NOAA map. Local only (CI has no browser): npm run smoke
// One page only (run the pages side by side to save time): node scripts/smoke.mjs --only map|wind|review|planner
// Set BROWSER to the browser's path if it is not in the usual place.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {extname, join, normalize} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['map', 'wind', 'review', 'planner'], only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
if (only && !PARTS.includes(only)) { console.error('--only must be one of ' + PARTS.join(', ')); process.exit(2); }
const run = part => !only || only === part;
const BROWSER = process.env.BROWSER || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!BROWSER) { console.log('smoke: no Edge or Chrome found; set BROWSER. Skipped.'); process.exit(0); }

// ---------- static server for the repo ----------
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml'};
const server = createServer(async (q, r) => {
  try { const p = normalize(join(root, decodeURIComponent(q.url.split('?')[0]))); if (!p.startsWith(normalize(root))) throw 0; const b = await readFile(p); r.writeHead(200, {'content-type': TYPES[extname(p)] || 'application/octet-stream'}); r.end(b); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

// ---------- browser and DevTools protocol ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const prof = await mkdtemp(join(tmpdir(), 'smoke-'));
const port = 9400 + 80 * (PARTS.indexOf(only) + 1) + Math.floor(Math.random() * 80);   // apart, for runs side by side
const proc = spawn(BROWSER, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--window-size=1400,1000', 'about:blank'], {stdio: 'ignore'});
let targets; for (let k = 0; k < 60 && !targets; k++) { await sleep(250); try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch {} }
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(), errors = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.value ?? a.description).join(' '));
};
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({id: i, method, params})); });
const ev = async expr => { const r = await send('Runtime.evaluate', {expression: expr, returnByValue: true, awaitPromise: true}); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'evaluate failed'); return r.result.result.value; };
await send('Runtime.enable'); await send('Page.enable');
async function open(path, {width = 1400, height = 1000, wait = 'true'} = {}) {
  await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: width < 700});
  errors.length = 0; await send('Page.navigate', {url: base + path});
  for (let k = 0; k < 80; k++) { await sleep(150); try { if (await ev(`document.readyState === 'complete' && !!(${wait})`)) break; } catch {} }
  await sleep(300);
}
const key = async (k, {code, vk, shift} = {}) => {
  const mods = shift ? 8 : 0;
  await send('Input.dispatchKeyEvent', {type: 'keyDown', key: k, code: code || k, windowsVirtualKeyCode: vk, modifiers: mods, text: k.length === 1 ? k : undefined});
  await send('Input.dispatchKeyEvent', {type: 'keyUp', key: k, code: code || k, windowsVirtualKeyCode: vk, modifiers: mods}); await sleep(60);
};
// answer the metadata dialog (src/appfile.js) with a name
const fillDialog = async name => { for (let k = 0; k < 20 && !(await ev(`!!document.querySelector('dialog.meta-dialog[open]')`)); k++) await sleep(50);
  await ev(`(() => { const d = document.querySelector('dialog.meta-dialog'); d.querySelector('[name=name]').value = ${JSON.stringify(name)}; d.querySelector('[name=notes]').value = 'smoke test'; d.querySelector('button[value=ok]').click(); })()`); await sleep(150); };

// ---------- checks ----------
let pass = 0, fail = 0;
async function check(name, fn) {
  try { const r = await fn(); if (r !== true && r !== undefined) throw new Error(String(r)); pass++; console.log('ok  ', name); }
  catch (e) { fail++; console.log('FAIL', name, '\n     ', e.message); }
}
const noErrors = () => errors.length ? 'script errors: ' + errors.slice(0, 3).join(' | ') : true;
const tilesOnly = () => { errors.splice(0, errors.length, ...errors.filter(e => !/Failed to load resource|net::ERR/.test(e))); return noErrors(); };

// route map
if (run('map')) {
await open('mockups/map.html?libroute=pittsburg_montezuma&base=Shoreline%20(NOAA%20ENC)', {wait: `document.getElementById('len').textContent.includes('nm')`});
await check('map: loads without script errors', tilesOnly);
await check('map: Montezuma library route has a length and its limits', async () => {
  const t = await ev(`document.getElementById('len').textContent + ' | ' + document.getElementById('route-notes').innerText`);
  return /\d+\.\d nm/.test(t) && /21 ft/.test(t) || t; });
await check('map: the route shows its shallowest charted depth and a depth profile', async () =>
  (await ev(`/Shallowest charted/.test(document.getElementById('depth').innerText) && !!document.querySelector('#depth svg.depth-profile')`)) || 'no depth block');
await check('map: shoreline base map is drawn', async () => (await ev(`document.querySelector('#map').classList.contains('shoreline-base') && document.querySelectorAll('#map canvas').length > 0`)) || 'no shoreline canvas');
await check('map: saving a route file stores it with metadata', async () => {
  await ev(`document.getElementById('save').click()`); await fillDialog('Smoke route');
  const f = await ev(`JSON.stringify(Object.values(JSON.parse(localStorage.getItem('bay-delta-files-route') || '{}')))`);
  const st = await ev(`document.getElementById('save-status').textContent`);
  return /Smoke route/.test(f) && /pittsburg/.test(f) && /"via":\["chain_w"/.test(f) && /Saved/.test(st) || f + ' / ' + st; });

}

// wind page
if (run('wind')) {
await open('mockups/wind-segments.html', {wait: `window.__wind && document.querySelector('#summary b')`});
await check('wind: loads without script errors, with a summary', async () => noErrors() === true && /nm/.test(await ev(`document.getElementById('summary').innerText`)) || noErrors());
await check('wind: Shift-click selects the run of segments between', async () => {
  await ev(`document.querySelector('tr[data-i="2"]').dispatchEvent(new MouseEvent('click', {bubbles: true}))`); await sleep(100);
  await ev(`document.querySelector('tr[data-i="6"]').dispatchEvent(new MouseEvent('click', {bubbles: true, shiftKey: true}))`); await sleep(100);
  const s = await ev(`[...window.__wind.sel].sort((a,b)=>a-b).join()`); return s === '2,3,4,5,6' || 'selected ' + s; });
await check('wind: Shift+→ extends the run by one', async () => {
  await ev(`document.getElementById('map').focus()`); await key('ArrowRight', {code: 'ArrowRight', vk: 39, shift: true});
  const s = await ev(`[...window.__wind.sel].sort((a,b)=>a-b).join()`); return s === '2,3,4,5,6,7' || 'selected ' + s; });
await check('wind: Shift+] turns 1°, ] turns 5°', async () => {
  const dir = () => ev(`(() => { const s = window.__wind; return Math.round(((window.__wind.g.dir + (s.store[s.a+'>'+s.b][s.focus]?.dd ?? 0)) % 360 + 360) % 360); })()`);
  const d0 = await dir(); await key('}', {code: 'BracketRight', vk: 221, shift: true}); const d1 = await dir(); await key(']', {code: 'BracketRight', vk: 221}); const d2 = await dir();
  return (d1 - d0 + 360) % 360 === 1 && (d2 - d1 + 360) % 360 === 5 || `${d0} → ${d1} → ${d2}`; });
await check('wind: typed offset and speed apply to the focused segment', async () => {
  await ev(`(() => { const a = document.getElementById('ddIn'); a.value = 12; a.dispatchEvent(new Event('input')); const b = document.getElementById('spIn'); b.value = 20; b.dispatchEvent(new Event('input')); })()`); await sleep(100);
  const r = await ev(`(() => { const s = window.__wind, w = s.store[s.a+'>'+s.b][s.focus]; return JSON.stringify(w) + ' g ' + JSON.stringify(s.g); })()`);
  const w = JSON.parse(r.split(' g ')[0]), g = JSON.parse(r.split(' g ')[1]);
  return Math.round(w.dd) === 12 && Math.abs(w.k * g.spd - 20) < 0.01 || r; });
await check('wind: buttons are named Align and Reset', async () => (await ev(`document.getElementById('bAlign').textContent + '/' + document.getElementById('bReset').textContent`)) === 'Align/Reset');
await check('wind: saving a wind file stores it with metadata and clears the unsaved mark', async () => {
  const before = await ev(`document.getElementById('save-status').className`);
  await ev(`document.getElementById('wsave').click()`); await fillDialog('Smoke wind');
  const f = await ev(`JSON.stringify(Object.values(JSON.parse(localStorage.getItem('bay-delta-files-wind') || '{}')))`);
  const after = await ev(`document.getElementById('save-status').className`);
  return /dirty/.test(before) && /Smoke wind/.test(f) && /bay-delta-wind/.test(f) && /saved/.test(after) || `${before} → ${after}: ${f.slice(0, 120)}`; });
await check('wind: a change shows the small Unsaved tag; saving hides it', async () => {
  await ev(`document.getElementById('bRev').click()`); await sleep(100);
  const shown = await ev(`!document.getElementById('unsaved-pin').hidden`);
  await ev(`document.getElementById('wsave').click()`); await sleep(150);
  const hidden = await ev(`document.getElementById('unsaved-pin').hidden`);
  return shown && hidden || `shown ${shown}, hidden after save ${hidden}`; });
await check('wind: zoom to a segment, step with the side arrows, zoom out', async () => {
  await ev(`document.querySelector('tr[data-i="3"]').dispatchEvent(new MouseEvent('click', {bubbles: true}))`); await sleep(100);
  await ev(`document.getElementById('bZoom').click()`); await sleep(100);
  const z1 = await ev(`window.__wind.zoom + (document.getElementById('cardMap').classList.contains('zoomed') ? 'z' : '')`);
  await ev(`document.getElementById('zNext').click()`); await sleep(100);
  const z2 = await ev(`window.__wind.zoom + ',' + [...window.__wind.sel].join()`);
  await ev(`document.getElementById('zSp').click()`); await sleep(100);
  const info = await ev(`document.getElementById('zinfo').textContent`);
  await ev(`document.getElementById('bZoom').click(); document.getElementById('wsave').click()`); await sleep(100);   // saved, so leaving the page does not ask
  const z3 = await ev(`String(window.__wind.zoom)`);
  return z1 === '3z' && z2 === '4,4' && /#5 of/.test(info) && z3 === 'null' || `${z1} | ${z2} | ${info} | ${z3}`; });
await check('wind: boxes fold to their title and the map insets into the side panel', async () => {
  await ev(`document.querySelector('[data-fold=boat] .fold').click()`); await sleep(50);
  const folded = await ev(`getComputedStyle(document.getElementById('boat').closest('.row')).display === 'none'`);
  await ev(`document.getElementById('bInset').click()`); await sleep(50);
  const inR = await ev(`document.getElementById('colR').firstElementChild.id`);
  await ev(`document.getElementById('bInset').click(); document.querySelector('[data-fold=boat] .fold').click()`);
  return folded && inR === 'cardMap' || `folded ${folded}, first in side panel ${inR}`; });
await open('mockups/wind-segments.html', {width: 390, height: 844, wait: `window.__wind && document.querySelector('#summary b')`});
await check('wind (phone): simple table by default, full table on toggle', async () => {
  const simple = await ev(`!document.getElementById('tbl').classList.contains('full') && getComputedStyle(document.querySelector('#tbl th.x')).display === 'none'`);
  await ev(`document.getElementById('full').click()`); await sleep(100);
  const full = await ev(`document.getElementById('tbl').classList.contains('full')`);
  return simple && full || `simple ${simple}, full ${full}`; });
await check('wind (phone): narrower map, and boxes fold', async () => {
  const w = await ev(`Math.round(document.querySelector('.mapwrap').getBoundingClientRect().width / document.getElementById('cardMap').clientWidth * 100)`);
  const n = await ev(`document.querySelectorAll('.card[data-fold] .fold').length`);
  const sw = await ev(`document.documentElement.scrollWidth - innerWidth`);
  return w < 95 && n >= 7 && sw <= 1 || `map ${w}% of the box, ${n} fold buttons, page ${sw}px wider than the screen`; });

await check('wind (phone): the short table fits its box and the map help starts folded', async () => {
  await ev(`document.getElementById('full').click()`); await sleep(100);   // back to the short table
  const r = await ev(`JSON.stringify({over: document.getElementById('tbl').parentElement.scrollWidth - document.getElementById('tbl').parentElement.clientWidth, open: document.getElementById('mapHelp').open, full: document.getElementById('tbl').classList.contains('full')})`), o = JSON.parse(r);
  return o.over <= 1 && !o.open && !o.full || r; });
}

// line review page
if (run('review')) {
await open('mockups/review-lines.html', {wait: `window.__review && document.querySelector('.it')`});
await check('review: loads without script errors and lists every line', async () => {
  tilesOnly(); const n = await ev(`window.__review.items.length`), edges = (await (await fetch(base + 'data/network.draft.json')).json()).edges.length;
  return noErrors() === true && n >= edges || `${noErrors()} items ${n} edges ${edges}`; });
await check('review: key 1 marks OK and moves on; the mark is kept', async () => {
  await key('1', {code: 'Digit1', vk: 49});
  const r = await ev(`JSON.stringify(JSON.parse(localStorage.getItem('bay-delta-review-lines-v1')).items)`); return /"status":"ok"/.test(r) || r; });
await check('review: open questions come first, then every stop-to-stop route', async () => {
  const k = await ev(`JSON.stringify(window.__review.items.map(x => x.kind))`), kinds = JSON.parse(k), q = kinds.indexOf('trip'), t = kinds.filter(x => x === 'trip').length;
  return kinds[0] === 'question' && q > 0 && kinds.slice(0, q).every(x => x === 'question') && t >= 150 || k.slice(0, 200) + ' trips ' + t; });
await check('review: P then a map click places a point, kept with the item', async () => {
  await key('p', {code: 'KeyP', vk: 80});
  await ev(`window.__review.map.fire('click', {latlng: L.latLng(37.85, -122.42)}), 1`);
  const r = await ev(`JSON.stringify(JSON.parse(localStorage.getItem('bay-delta-review-lines-v1')).items)`); return /"kind":"point","pts":\[\[37\.85,-122\.42\]\]/.test(r) || r; });
await check('review: drawing a line, right-click takes back the last point; a half-way dot adds one', async () => {
  await ev(`document.activeElement.blur(), 1`);   // placing the point put the cursor in its label box
  await key('l', {code: 'KeyL', vk: 76});
  await ev(`(m => { [[37.80, -122.40], [37.81, -122.41], [37.82, -122.42]].forEach(p => m.fire('click', {latlng: L.latLng(p)})); m.fire('contextmenu', {latlng: L.latLng(37.8, -122.4), originalEvent: new MouseEvent('contextmenu')}); })(window.__review.map), 1`);
  await key('l', {code: 'KeyL', vk: 76});
  const get = async () => JSON.parse(await ev(`localStorage.getItem('bay-delta-review-lines-v1')`)), it = o => Object.values(o.items).find(v => v.marks?.some(m => m.kind === 'line'));
  const a = it(await get())?.marks.find(m => m.kind === 'line');
  if (!a || a.pts.length !== 2) return 'line points ' + JSON.stringify(a);
  await ev(`document.querySelector('.vm').dispatchEvent(new MouseEvent('click', {bubbles: true})), 1`);
  const b = it(await get()).marks.find(m => m.kind === 'line'); return b.pts.length === 3 || 'after insert ' + JSON.stringify(b); });
await check('review: "Most roundabout first" puts the biggest detour on top', async () => {
  await ev(`(s => { s.value = 'detour'; s.onchange(); })(document.getElementById('order'))`);
  const o = JSON.parse(await ev(`JSON.stringify(window.__review.order().slice(0, 3).map(x => x.extra ?? -1))`)); return o[0] >= o[1] && o[1] >= o[2] && o[0] > 0.2 || JSON.stringify(o); });

}

// planner: routes from the route network, NOAA outline map
if (run('planner')) {
// ?src=synth: the made-up tide, so the checks don't depend on reaching NOAA
await open('mockups/planner-v2.html?src=synth', {wait: `window.__planner && window.__planner.started && window.__planner.M && document.querySelector('#map svg')`});
await sleep(500);
await check('planner: loads without script errors and draws the NOAA outline', async () => {
  tilesOnly(); const n = await ev(`document.querySelectorAll('#map svg polyline').length`); return noErrors() === true && n > 20 || `${noErrors()} polylines ${n}`; });
await check('planner: half-typed years in From are ignored; a whole date is taken after a pause', async () => {
  const f0 = await ev(`__planner.S.from`);
  for (const v of ['0002-01-10', '0020-01-10', '0202-01-10']) await ev(`(() => { const i = document.getElementById('from'); i.value = '${v}'; i.dispatchEvent(new Event('change')); })()`);
  await sleep(700); const mid = await ev(`__planner.S.from`);
  await ev(`(() => { const i = document.getElementById('from'); i.value = '2027-01-10'; i.dispatchEvent(new Event('change')); })()`); await sleep(900);
  const end = await ev(`__planner.S.from`), days = await ev(`__planner.R.days[0].key`);
  await ev(`(() => { const i = document.getElementById('from'); i.value = '${f0}'; i.dispatchEvent(new Event('change')); })()`); await sleep(900);
  return mid === f0 && end === '2027-01-10' && days === '2027-01-10' && noErrors() === true || [f0, mid, end, days, noErrors()].join(' | '); });
await check('planner: a model given NOAA data with none of its stations is in still water, never the made-up tide', async () => {
  const r = await ev(`(() => { const M = __planner.M, pts = __planner.routePts(); const m = buildModel({pts, quick: true, avg: 5, noaa: {st: {}, lag: () => 0}}); return JSON.stringify({still: m.still, u: uAt(m, 3, M.pts[0] ? 100 : 0, 0)}); })()`);
  const o = JSON.parse(r); return o.still === true && o.u === 0 || r; });
await check('planner: draft warnings count a 6 ft contour as 6 ft', async () => {
  const r = await ev(`(() => { const runs = [[0, 1, 1.8, 3.6, 0], [1, 1.5, 1.2, 1.8, 0]]; return JSON.stringify([6, 6.5, 5.9].map(ft => +runs.reduce((s, x) => s + (x[2] * 3.28084 < ft - 0.1 ? x[1] - x[0] : 0), 0).toFixed(2))); })()`);
  const src = await ev(`document.documentElement.innerHTML.includes('r[2] * NET.dp.FT < ft - 0.1')`);
  return src && r === '[0.5,1.5,0.5]' || r + ' ' + src; });
await check('planner: the route comes from the route network, with each leg\'s line and a depth profile', async () => {
  const r = await ev(`(() => { const p = __planner.routePts(); return JSON.stringify({net: !!__planner.NET, line: !!p[0].line, prof: !!(p.profile && p.profile.length), L: +__planner.M.L.toFixed(1), d: +p[p.length - 1].d.toFixed(1)}); })()`);
  const o = JSON.parse(r); return o.net && o.line && o.prof && o.L === o.d || r; });
await check('planner: a line choice in the route picker changes the route', async () => {
  const L0 = await ev(`__planner.M.L`);
  await ev(`document.getElementById('routeBtn').click()`); await sleep(300);
  await ev(`(() => { const s = document.querySelector('select[data-reach=pinole]'); s.value = 'shore'; s.dispatchEvent(new Event('change', {bubbles: true})); })()`); await sleep(200);
  await ev(`[...document.querySelectorAll('button')].find(b => b.textContent === 'Use this route').click()`); await sleep(800);
  const r = await ev(`JSON.stringify({p: __planner.S.prefs, L: __planner.M.L, btn: document.getElementById('routeBtn').textContent})`), o = JSON.parse(r);
  return o.p.pinole === 'shore' && Math.abs(o.L - L0) > 0.05 && /Pinole/.test(o.btn) || r; });
await check('planner: the route explorer lists every combination, steps with the arrows, and Use applies it', async () => {
  await ev(`__planner.S.prefs = {}; __planner.recompute({resetScale: true})`); await sleep(500);
  await ev(`document.querySelector('#xq [data-x=longest]').click()`); await sleep(500);
  const r = await ev(`JSON.stringify({rows: document.querySelectorAll('table.cmpt tr[data-j]').length, on: document.querySelector('table.cmpt tr.on td:last-child').textContent, cur: [...document.querySelectorAll('table.cmpt th')].some(t => t.textContent === 'With current'), info: document.querySelector('.xinfo b').textContent})`), o = JSON.parse(r);
  await ev(`document.querySelector('.xinfo [data-step="1"]').click()`); await sleep(400);
  const info2 = await ev(`document.querySelector('.xinfo b').textContent`);
  await ev(`[...document.querySelectorAll('.pop-f button')].find(b => b.textContent === 'Use this route').click()`); await sleep(800);
  const applied = await ev(`JSON.stringify(__planner.S.prefs)`);
  return o.rows >= 2 && /Longest/.test(o.on) && o.cur && info2 !== o.info && applied !== '{}' && noErrors() === true || `${r} | ${info2} | ${applied} | ${noErrors()}`; });
await check('planner: Compare alternatives shows one reach, with depth for that reach', async () => {
  await ev(`document.getElementById('routeBtn').click()`); await sleep(400);
  await ev(`document.querySelector('[data-cmp]').click()`); await sleep(400);
  const r = await ev(`JSON.stringify({rows: document.querySelectorAll('table.cmpt tr[data-j]').length, head: document.querySelector('.xhead b').textContent, th: [...document.querySelectorAll('table.cmpt th')].map(t => t.textContent).join('|')})`), o = JSON.parse(r);
  await ev(`document.getElementById('xBack').click()`); await sleep(300);
  const back = await ev(`!!document.querySelector('select[data-reach]')`);
  await ev(`[...document.querySelectorAll('.pop-f button')].find(b => b.textContent === 'Cancel').click()`);
  return o.rows >= 2 && /Compare alternatives/.test(o.head) && /this reach/.test(o.th) && back || r; });
await check('planner: Depth information saves draft and preferences, and the route shows depth notes', async () => {
  await ev(`__planner.S.prefs = {}; __planner.recompute({resetScale: true})`); await sleep(400);
  await ev(`document.getElementById('depthBtn').click()`); await sleep(300);
  await ev(`(() => { const f = document.getElementById('dDf'); f.value = 30; f.dispatchEvent(new Event('change')); const s = document.querySelector('select[data-band=b0]'); s.value = 'avoid'; s.dispatchEvent(new Event('change')); })()`);
  await ev(`[...document.querySelectorAll('.pop-f button')].find(b => b.textContent === 'Save').click()`); await sleep(400);
  const r = await ev(`JSON.stringify({d: __planner.S.depth, note: document.getElementById('depthNote').textContent, flag: (document.querySelector('#routeBtn .flagl') || {}).textContent || '', best: !!document.querySelector('#xq [data-x="best match"]')})`), o = JSON.parse(r);
  await ev(`__planner.S.depth = {draft: null, plan: null, unit: 'ft', pref: {}}; __planner.recompute({}); document.querySelector('#rmode button[data-v=qtd]').click()`); await sleep(300);
  return o.d.draft === 30 && o.d.pref.b0 === 'avoid' && /draft 30 ft/.test(o.note) && /draft/.test(o.flag) && o.best || r; });
await check('planner: route access effects change the access time and reach the model', async () => {
  await ev(`document.getElementById('accBox').open = true`);
  const before = await ev(`JSON.stringify({a0: __planner.M.a0, note: document.getElementById('accNote').textContent})`);
  await ev(`(() => { const c = document.querySelector('[data-end=start] input[data-f=ignore]'); c.checked = true; c.dispatchEvent(new Event('change', {bubbles: true})); })()`); await sleep(500);
  await ev(`(() => { const c = document.querySelector('[data-end=finish] input[data-f=user]'); c.checked = true; c.dispatchEvent(new Event('change', {bubbles: true})); })()`); await sleep(300);
  await ev(`(() => { const n = document.querySelector('[data-end=finish] input[data-f=extra]'); n.value = 25; n.dispatchEvent(new Event('change', {bubbles: true})); })()`); await sleep(500);
  const r = await ev(`JSON.stringify({ign: __planner.M.accA.start.ignore, dw1: __planner.M.dw1, note: document.getElementById('accNote').textContent})`), o = JSON.parse(r), b = JSON.parse(before);
  await ev(`__planner.S.access = undefined; __planner.S.access = JSON.parse(JSON.stringify({spd: 5, start: {cur: true, user: false, extra: 0, ignore: false}, finish: {cur: true, user: false, extra: 0, ignore: false}})); __planner.recompute({})`); await sleep(300);
  return b.a0 > 0 && o.ign === true && Math.abs(o.dw1 - 25 / 60) < 1e-9 && o.note !== b.note && noErrors() === true || before + ' ' + r; });
await check('planner: detailed mode with a polar sails every bend and gives finite speeds', async () => {
  await ev(`(() => { const S = __planner.S; S.rmode = 'drd'; S.src = 'polar'; S.prefs = {}; __planner.recompute({resetScale: true}); })()`); await sleep(800);
  const r = await ev(`JSON.stringify({ok: __planner.M.vk.every(v => isFinite(v) && v > 0), n: __planner.M.segInfo.length, err: ${JSON.stringify('')}})`), o = JSON.parse(r);
  await ev(`(() => { const S = __planner.S; S.rmode = 'qtd'; S.src = 'avg'; __planner.recompute({resetScale: true}); })()`);
  return o.ok && o.n > 5 && noErrors() === true || r + ' ' + noErrors(); });
await check('planner: the Detailed wind tab edits this route\'s wind, and Apply keeps it', async () => {
  await ev(`document.querySelector('#rmode button[data-v=drd]').click()`); await sleep(500);
  await ev(`document.getElementById('segBtn').click()`); await sleep(300);
  await ev(`document.querySelector('.pop .tabs button[data-t=detail]').click()`);
  const frame = `document.querySelector('iframe.windframe').contentWindow`;
  for (let k = 0; k < 60 && !(await ev(`!!(${frame}.__wind && ${frame}.document.querySelector('tr[data-i="2"]'))`)); k++) await sleep(150);
  await ev(`${frame}.document.querySelector('tr[data-i="2"]').dispatchEvent(new MouseEvent('click', {bubbles: true}))`); await sleep(200);
  await ev(`${frame}.document.getElementById('bRev').click()`); await sleep(200);
  await ev(`document.querySelector('.pop .tabs button[data-t=table]').click()`); await sleep(200);   // the table now shows it
  const typed = await ev(`document.querySelector('.segtab input[data-i="2"][data-f=dir]').value`);
  await ev(`[...document.querySelectorAll('.pop-f button')].find(b => b.textContent === 'Apply').click()`); await sleep(500);
  const r = await ev(`JSON.stringify(Object.entries(__planner.S.segWind).filter(([k]) => k.startsWith('net:')).map(([k, v]) => v[2]))`);
  await ev(`document.querySelector('#rmode button[data-v=qtd]').click()`);
  return typed === '90' && /"dir":90/.test(r) && noErrors() === true || `table ${typed}, stored ${r}, ${noErrors()}`; });
await check('planner: the wind table\'s "All columns" switch shows distance, speed and time per segment', async () => {
  await ev(`document.querySelector('#rmode button[data-v=drd]').click()`); await sleep(500);
  await ev(`document.getElementById('segBtn').click()`); await sleep(300);
  const vis = () => ev(`(() => { const th = [...document.querySelectorAll('.segtab th')].find(t => t.textContent === 'Dist nm'); return !!th && !th.hidden; })()`);
  const a = await vis(); await ev(`document.getElementById('segFull').click()`); await sleep(200); const b = await vis();
  const tot = await ev(`[...document.querySelectorAll('.segtab td')].some(t => t.textContent === 'Total')`);
  await ev(`[...document.querySelectorAll('.pop-f button')].find(b => b.textContent === 'Cancel').click()`); await ev(`document.querySelector('#rmode button[data-v=qtd]').click()`); await sleep(300);
  return a !== b && tot || `before ${a}, after ${b}, total row ${tot}`; });
await open('mockups/planner-v2.html?src=synth', {wait: `window.__planner && window.__planner.started && document.querySelector('#map svg')`});
await check('planner: no synthetic-currents button; ?src=synth is a test switch only', async () => {
  tilesOnly(); const r = await ev(`JSON.stringify({btn: !!document.getElementById('dsrc'), data: __planner.S.data, note: document.getElementById('dataNote').textContent})`), o = JSON.parse(r);
  return !o.btn && o.data === 'synth' && /Test mode/.test(o.note) && noErrors() === true || r; });

// arrival odds: three candidates on three days; the third leaves after sunset
const oddsCands = `(() => { const p = __planner, d = p.R.days; Object.assign(p.S, {pmode: 'dep', rmode: 'qtd', ref: null, tab: 'table', odds: {early: 10, late: 30, by: '16:00', p: 90}});
  p.S.cands = [[0, 8], [1, 10.5], [2, 18.5]].map(([i, t], slot) => ({id: 't' + slot, k: d[i].key, t, slot, on: true})); p.recompute({}); document.querySelector('#tabs [data-t=table]').click(); })()`;
await check('planner: the candidate table gives the chance before sunset and by the chosen time', async () => {
  await ev(oddsCands); await sleep(400);
  const r = await ev(`JSON.stringify({head: [...document.querySelectorAll('#tray th')].map(t => t.textContent).join('|'), set: [...document.querySelectorAll('#tray [data-odds=set]')].map(t => t.textContent), by: [...document.querySelectorAll('#tray [data-odds=by]')].map(t => t.textContent), p: __planner.S.cands.map(c => __planner.oddsFor(c).set.p)})`), o = JSON.parse(r);
  const pct = t => /^(\d+%|<1%|>99%)$/.test(t);
  return /Arrival odds/.test(o.head) && /Before sunset\|By 16:00/.test(o.head) && o.set.length === 3 && pct(o.set[0]) && pct(o.set[1]) && pct(o.by[0]) && o.set[2] === 'leaves after' && o.by[2] === 'leaves after' && o.p[2] === null && noErrors() === true || r + ' ' + noErrors(); });
await check('planner: the Arrival odds tab has a sentence, a curve and drivers per shown candidate, with sunset and the chosen time marked', async () => {
  await ev(`document.querySelector('#tabs [data-t=odds]').click()`); await sleep(300);
  const get = () => ev(`JSON.stringify({next: document.querySelectorAll('#tabs button')[1].dataset.t, li: [...document.querySelectorAll('.oddsl li')].map(l => l.textContent), curves: document.querySelectorAll('#lc path[data-id]').length, marks: [...document.querySelectorAll('#lc [data-mark]')].map(l => l.dataset.mark).join(), drv: document.querySelectorAll('.drv tbody tr').length, svg: document.getElementById('lc').textContent})`).then(JSON.parse);
  const a = await get(); await ev(`document.querySelector('#chips button').click()`); await sleep(200); const b = await get(); await ev(`document.querySelector('#chips button').click()`); await sleep(200);
  return a.next === 'odds' && a.li.length === 3 && /leave 08:00: 8 trips in 10 arrive between \d\d:\d\d and \d\d:\d\d\. .+ before sunset \(\d\d:\d\d\), .+ by 16:00\.$/.test(a.li[0]) && /It leaves after sunset \(\d\d:\d\d\) and after 16:00\.$/.test(a.li[2]) &&
    a.curves === 3 && a.drv === 3 && /sunset \d\d:\d\d/.test(a.svg) && /by 16:00/.test(a.svg) && b.li.length === 2 && b.curves === 2 && noErrors() === true || JSON.stringify([a, b]) + ' ' + noErrors(); });
await check('planner: a wider slip lowers no sunset odds below 0 and widens the range; the settings are kept', async () => {
  const w = () => ev(`(() => { const x = __planner.oddsFor(__planner.S.cands[0]); return x.hi - x.lo; })()`), set = (id, v) => ev(`(() => { const i = document.getElementById('${id}'); i.value = '${v}'; i.dispatchEvent(new Event('change', {bubbles: true})); })()`);
  const a = await w(); await set('oLate', 180); await sleep(200); const b = await w(); await set('oBy', '15:30'); await sleep(200);
  const r = await ev(`JSON.stringify({s: JSON.parse(localStorage.getItem('current-mockup-v2b')).odds, li: document.querySelector('.oddsl li').textContent})`), o = JSON.parse(r);
  await set('oLate', 30); await set('oBy', '16:00'); await sleep(200);
  return b > a * 1.2 && o.s.late === 180 && o.s.by === '15:30' && /by 15:30\.$/.test(o.li) && Math.abs(await w() - a) < 1e-9 || `${a} → ${b} ${r}`; });
await check('planner: planned by arrival, the leave-by time gives the wanted chance, and a higher chance means leaving earlier', async () => {
  await ev(`document.querySelector('#pmode [data-v=arr]').click()`); await sleep(500);
  const get = () => ev(`JSON.stringify((() => { const p = __planner, c = p.S.cands[0], x = p.oddsFor(c); return {dep: x.dep, p: p.ODDS.chanceBy(x.arr, c.t), single: p.evals[c.id].c.dep, li: document.querySelector('.oddsl li').textContent, dots: document.querySelectorAll('#lc circle').length}; })())`).then(JSON.parse);
  const a = await get(); await ev(`(() => { const i = document.getElementById('oP'); i.value = 97; i.dispatchEvent(new Event('change', {bubbles: true})); })()`); await sleep(300); const b = await get();
  await ev(`document.querySelector('#tabs [data-t=table]').click()`); await sleep(200);
  const head = await ev(`document.querySelector('#tray thead').textContent + document.querySelectorAll('#tray [data-odds=leave]').length`);
  await ev(`__planner.S.odds.p = 90; document.querySelector('#pmode [data-v=dep]').click()`); await sleep(400);
  return Math.abs(a.p - 0.9) < 0.01 && Math.abs(b.p - 0.97) < 0.01 && b.dep < a.dep && a.dep < a.single && a.dots === 3 && /leave by \d\d:\d\d for a 90% chance/.test(a.li) && /Leave by, for 97%/.test(head) && /3$/.test(head) && noErrors() === true || JSON.stringify([a, b, head]) + ' ' + noErrors(); });
await check('planner: with a polar the wind counts too; the Legend has an Arrival odds tab', async () => {
  await ev(`(() => { const S = __planner.S; S.rmode = 'drd'; S.src = 'polar'; S.tab = 'odds'; __planner.recompute({}); })()`); await sleep(700);
  const r = await ev(`JSON.stringify({th: [...document.querySelectorAll('.drv th')].map(t => t.textContent).join('|'), li: document.querySelectorAll('.oddsl li').length})`), o = JSON.parse(r);
  await ev(`document.querySelector('[data-legend=tab]').click()`); await sleep(200);
  const lg = await ev(`document.querySelector('.pop .tabs [aria-selected=true]').textContent + ': ' + document.querySelector('.pop-b').textContent`);
  await ev(`document.querySelector('.pop [data-p=close]').click(); (() => { const S = __planner.S; S.rmode = 'qtd'; S.src = 'avg'; __planner.recompute({}); })()`); await sleep(400);
  return /Wind/.test(o.th) && o.li === 3 && /^Arrival odds: /.test(lg) && !/Monte Carlo|percentile|P90/.test(lg) && noErrors() === true || r + lg.slice(0, 80) + noErrors(); });
await ev(`(() => { const k = 'current-mockup-v2b', o = JSON.parse(localStorage.getItem(k)); delete o.odds; o.tab = 'odds'; localStorage.setItem(k, JSON.stringify(o)); })()`);
await open('mockups/planner-v2.html?src=synth', {wait: `window.__planner && window.__planner.started && document.querySelector('.oddsl li')`});
await check('planner: a page saved before the arrival odds existed still opens, with the default settings', async () => {
  const r = await ev(`JSON.stringify({n: document.querySelectorAll('.oddsl li').length, by: document.getElementById('oBy').value, early: document.getElementById('oEarly').value, late: document.getElementById('oLate').value, p: document.getElementById('oP').value})`);
  return r === '{"n":3,"by":"16:00","early":"10","late":"30","p":"90"}' && noErrors() === true || r + ' ' + noErrors(); });

await open('mockups/planner-v2.html?src=synth', {width: 390, height: 844, wait: `window.__planner && window.__planner.started && document.querySelector('.oddsl li')`});
await check('planner (phone): the Arrival odds tab fits the screen', async () => {
  const r = await ev(`JSON.stringify({page: document.documentElement.scrollWidth - innerWidth, svg: Math.round(document.getElementById('lc').getBoundingClientRect().right - innerWidth), out: [...document.querySelectorAll('#lc text')].filter(t => { const b = t.getBoundingClientRect(); return b.left < 0 || b.right > innerWidth; }).length, drv: (e => e.scrollWidth - e.clientWidth)(document.querySelector('.drv').parentElement)})`), o = JSON.parse(r);
  await ev(`document.querySelector('#tabs [data-t=table]').click()`);
  return o.page <= 0 && o.svg <= 0 && o.out === 0 && o.drv <= 1 && noErrors() === true || r + ' ' + noErrors(); });
await open('mockups/planner-v2.html?src=synth', {width: 390, height: 844, wait: `window.__planner && window.__planner.started && window.__planner.M && document.querySelector('#map svg')`});
await check('planner (phone): Compare alternatives fits the screen, with time with current and depth in view', async () => {
  await ev(`document.getElementById('routeBtn').click()`); await sleep(400);
  await ev(`document.querySelector('[data-cmp]').click()`); await sleep(400);
  const r = await ev(`JSON.stringify({over: Math.max(...[document.querySelector('.pop-b'), document.querySelector('table.xt').parentElement].map(e => e.scrollWidth - e.clientWidth)), out: [...document.querySelectorAll('table.xt tr[data-j] td')].filter(t => t.getBoundingClientRect().right > innerWidth + 1).length, cur: !!document.querySelector('td[data-l="With current"]')})`), o = JSON.parse(r);
  await ev(`[...document.querySelectorAll('.pop-f button')].find(b => b.textContent === 'Cancel').click()`);
  return o.over <= 1 && o.out === 0 && o.cur && noErrors() === true || r + ' ' + noErrors(); });

// trip files: save, change, reload, open (src/tripfile.js)
const tripReady = `window.__planner && window.__planner.started && window.__planner.M && !document.getElementById('tripBar').hidden`, TRIP = 'mockups/planner-v2.html?src=synth';
const badge = () => ev(`document.getElementById('tripStatus').className.replace('save-status ', '') + ' | ' + document.getElementById('tripStatus').textContent`);
const saved = async () => JSON.parse(await ev(`localStorage.getItem('bay-delta-files-trip') || '{}'`));
const click = async (sel, ms = 300) => { await ev(`document.querySelector(${JSON.stringify(sel)}).click()`); await sleep(ms); };
const popBtn = async (text, ms = 400) => { await ev(`[...document.querySelectorAll('.pop button')].find(b => b.textContent === ${JSON.stringify(text)}).click()`); await sleep(ms); };
// everything the user chose, and the times that come out of it, whatever the order of keys and the ids
const all = () => ev(`(() => { const p = __planner, S = p.S, sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v;
  return JSON.stringify(sort({S: Object.fromEntries(['a', 'b', 'access', 'rmode', 'motor', 'src', 'avg', 'spr', 'effUp', 'effDn', 'tack', 'gybe', 'spin', 'wdir', 'wspd', 'from', 'days', 'hours', 'pmode', 'terr', 'depth'].map(k => [k, S[k]])),
    L: p.M.L.toFixed(3), wind: p.M.segInfo.map(x => [x.dir, x.spd]), boat: document.getElementById('boat').selectedOptions[0].textContent, cands: S.cands.map(c => [c.k, c.t, c.slot, c.on, c.id === S.ref, p.evals[c.id].c.dep.toFixed(3), p.evals[c.id].c.arr.toFixed(3)])})); })()`);
// answer the page's file picker with this text
const fromDisk = async text => { await click('#tripOpen'); await ev(`(() => { HTMLInputElement.prototype.click = function () { const d = new DataTransfer(); d.items.add(new File([${JSON.stringify(text)}], 'x.trip.json')); this.files = d.files; this.onchange(); }; })()`); await click('.pop [data-a=disk]', 600); };
let before = '', fileText = '';
await open(TRIP, {wait: tripReady});
await check('planner: saving a trip keeps the choices and the plan; another tab is no change, another wind is', async () => {
  await click('#rmode button[data-v=drd]'); await click('#src button[data-v=polar]'); await click('#polarBtn');   // a boat of the user's own
  await ev(`(() => { const c = document.querySelector('.ptab input[data-i="3"][data-j="3"]'); c.value = 6.6; c.dispatchEvent(new Event('change', {bubbles: true})); document.getElementById('pvName').value = 'Smoke <b>boat</b>'; })()`);
  await popBtn('Save as new vessel'); await popBtn('Use this vessel');
  // line choices first: wind by segment is kept per route and line choices
  await ev(`(() => { const S = __planner.S; S.prefs = {pinole: 'shore'}; S.depth = {draft: 5.5, plan: 8, unit: 'ft', pref: {b0: 'avoid'}}; S.access.finish.user = true; S.access.finish.extra = 25; S.cands = null; __planner.recompute({resetScale: true}); })()`); await sleep(400);
  await click('#segBtn');
  await ev(`(() => { const c = document.querySelector('.segtab input[data-i="2"][data-f=dir]'); c.value = 200; c.dispatchEvent(new Event('change', {bubbles: true})); })()`); await popBtn('Apply'); await sleep(400);
  await click('#chips button:nth-child(2)'); await click('#tray tr:last-child [data-a="15"]'); await click('#tray tbody tr:first-child [data-a=ref]');
  const b0 = await badge(); await ev(`document.getElementById('tripSave').click()`); await fillDialog('Smoke <i>trip</i>'); await sleep(200);
  const b1 = await badge(), [f] = Object.values(await saved()); before = await all(); fileText = JSON.stringify(f);
  await click('#tabs [data-t=gain]'); await click('#metric [data-m="T"]'); const b2 = await badge();
  await ev(`(() => { const w = document.getElementById('wdir'); w.value = 300; w.dispatchEvent(new Event('change')); })()`); await sleep(400); const b3 = await badge();
  return /^new-dirty/.test(b0) && b1 === 'saved | ✓ Saved: Smoke <i>trip</i>' && b2 === b1 && /^dirty \| ● Unsaved changes: Smoke/.test(b3) && f.format === 'bay-delta-trip' && f.route.lines.pinole === 'shore' && f.wind.segments[2].dir === 200 && f.vessel.polar.v.length === 11 &&
    f.candidates.length === 3 && f.plan.trips.length === 3 && f.plan.currents === 'synthetic' && f.meta.notes === 'smoke test' && noErrors() === true || [b0, b1, b2, b3, noErrors(), fileText.slice(0, 900)].join('\n'); });
await check('planner: after a reload the change is still unsaved; opening the trip asks first, then everything is back', async () => {
  const changed = await all(); await open(TRIP, {wait: tripReady}); const b0 = await badge(), kept = (await all()) === changed;
  await click('#tripOpen'); await click('.triprow [data-a=open]'); const q = await ev(`(document.querySelector('.tripask') || {}).textContent || ''`);
  await popBtn('Cancel'); const still = (await all()) === changed; await click('.triprow [data-a=open]'); await popBtn('Open anyway', 700);
  const b1 = await badge(), now = await all(), note = await ev(`document.getElementById('tripNote').textContent`);
  return /^dirty/.test(b0) && kept && /are not saved/.test(q) && still && /^saved/.test(b1) && now === before && note === '' && !(await ev(`!!document.querySelector('.pop-back')`)) && noErrors() === true || [b0, kept, q, still, b1, note, noErrors(), now, before].join('\n'); });
await check('planner: Details changes the notes only; Save with nothing changed keeps the plan', async () => {
  const [f0] = Object.values(await saved()); await ev(`(() => { const w = document.getElementById('wdir'); w.value = 310; w.dispatchEvent(new Event('change')); })()`); await sleep(300);
  await ev(`document.getElementById('tripDetails').click()`); await fillDialog('Renamed'); const [f1, more] = Object.values(await saved()), b = await badge();
  await ev(`(() => { const w = document.getElementById('wdir'); w.value = 270; w.dispatchEvent(new Event('change')); })()`); await sleep(300); await click('#tripSave', 500);
  const [f2] = Object.values(await saved()), b2 = await badge(), n = await ev(`document.getElementById('tripNote').textContent`), body = f => JSON.stringify({...f, meta: 0});
  return !more && f1.meta.name === 'Renamed' && body(f0) === body(f1) && /^dirty.*Renamed/.test(b) && body(f2) === body(f0) && /^saved/.test(b2) && /Nothing to save/.test(n) && noErrors() === true || [f1.meta.name, body(f0) === body(f1), b, body(f2) === body(f0), b2, n, noErrors()].join(' | '); });
await check('planner: a trip file opens in a browser that has nothing of it, boat included; names show as text; it says when a result moved', async () => {
  const f = JSON.parse(fileText); f.plan.trips[0].arrive = new Date(Date.parse(f.plan.trips[0].arrive) - 12 * 6e4).toISOString();
  await ev(`localStorage.clear()`); await open('index.html'); await ev(`localStorage.clear()`); await open(TRIP, {wait: tripReady}); const b0 = await badge();
  await fromDisk(JSON.stringify(f)); const b1 = await badge(), now = await all(), note = await ev(`document.getElementById('tripNote').textContent`), html = await ev(`document.querySelectorAll('#tripBar i, #tripBar small, #boat b, .routebtn i').length`);
  await open(TRIP, {wait: tripReady}); const b2 = await badge(), now2 = await all();
  await ev(`document.getElementById('tripSave').click()`); await fillDialog('Kept <i>here</i>'); const [k] = Object.values(await saved());
  return /^new \|/.test(b0) && /^saved.*Smoke/.test(b1) && now === before && /arrives 12 min later/.test(note) && html === 0 && b2 === b1 && now2 === before && k.plan.trips[0].arrive === f.plan.trips[0].arrive && noErrors() === true || [b0, b1, note, html, b2, noErrors(), now, before].join('\n'); });
await check('planner: damaged and other files leave the planner working', async () => {
  const good = JSON.parse(fileText), out = [], bad = [{}, [], 5, {format: 'bay-delta-wind'}, {format: 'bay-delta-trip', version: 1}, {...good, route: {from: '<img src=x onerror=boom()>', to: 7, lines: {redrock: 'x'}}}, {...good, vessel: {...good.vessel, polar: {tws: [1], v: 'x'}, avg: -3}},
    {...good, access: {spd: '"><img src=x>', start: null}, wind: {dir: 'N', segments: [5, {dir: 'x'}]}}, {...good, when: {from: '2026-13-45', days: 1e9, hours: [18, 6]}}, {...good, candidates: [{day: good.when.from, hour: 'noon'}, {day: good.when.from, hour: 9, slot: 99}], depth: 'deep'}, {...good, plan: {points: [], trips: 'x'}, meta: 'm'}];
  for (const f of bad) { await fromDisk(JSON.stringify(f)); if (await ev(`!!document.querySelector('.tripask')`)) await popBtn('Open anyway', 600);
    out.push(await ev(`(() => { const p = __planner, m = document.querySelector('.pop .flagl.bad'), r = (m ? 'refused: ' + m.textContent : 'opened: ' + document.getElementById('tripNote').textContent) + (Number.isFinite(p.M.L) && p.R.days.length && p.R.days[0].cells.every(c => Number.isFinite(c.T)) && document.querySelector('#map svg') && !document.querySelector('#ov.loading') ? '' : ' BROKEN'); if (m) document.querySelector('.pop [data-p=close]').click(); return r; })()`)); }
  await fromDisk('not json'); out.push(await ev(`document.querySelector('.pop .flagl.bad').textContent`)); await popBtn('Close');
  const img = await ev(`document.querySelectorAll('img').length`);
  return out.slice(0, 4).every(x => /^refused/.test(x)) && out.slice(4, 11).every(x => /^opened: \S/.test(x)) && !out.some(x => /BROKEN/.test(x)) && /not a trip file/.test(out[11]) && img === 0 && noErrors() === true || out.join('\n') + '\n' + img + ' ' + noErrors(); });
await open(TRIP, {width: 390, height: 844, wait: tripReady});
await check('planner (phone): trips can be opened, not saved, and the Open window fits', async () => {
  const vis = await ev(`['tripSave', 'tripSaveAs', 'tripOpen'].map(i => document.getElementById(i).offsetWidth > 0).join()`); await click('#tripOpen');
  const over = await ev(`Math.max(document.documentElement.scrollWidth - innerWidth, document.querySelector('.pop-b').scrollWidth - document.querySelector('.pop-b').clientWidth)`), rows = await ev(`document.querySelectorAll('.triprow').length`);
  await click('.triprow [data-a=rm]'); await popBtn('Delete'); const left = Object.keys(await saved()).length, none = await ev(`/No trips saved/.test(document.querySelector('.pop-b').textContent)`);
  return vis === 'false,false,true' && over <= 1 && rows === 1 && left === 0 && none && noErrors() === true || [vis, over, rows, left, none, noErrors()].join(' | '); });
}

ws.close(); proc.kill(); server.close();
await sleep(300); await rm(prof, {recursive: true, force: true}).catch(() => {});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
