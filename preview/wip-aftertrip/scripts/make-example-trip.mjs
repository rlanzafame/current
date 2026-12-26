// Makes the example of the after-trip page (mockups/after-trip.html): a made-up trip file and a made-up GPX track on a
// real route of the network, with known differences. Made-up currents too (the synthetic tide of src/model.js).
//   node scripts/make-example-trip.mjs           writes data/examples/after-trip-plan.json and after-trip-track.gpx
//   node scripts/make-example-trip.mjs --check   says whether the files are what this script makes
// Put in: left 20 minutes late, 8% slower through the water, a detour of 1 nm in San Pablo Bay, a stop of 25 minutes.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {networkPoints, makePlan, sail, toGpx} from './lib/sail.mjs';
import {planModel, toTu} from '../src/aftertrip.js';

const at = f => new URL('../' + f, import.meta.url), json = f => JSON.parse(readFileSync(at(f), 'utf8'));
export const PUT_IN = {late: 20, slower: 0.08, detour: {s0: 18, s1: 21.6, extra: 1, side: 1}, stop: {s: 10.95, min: 25}};
export const LEAVES = ['2026-12-27T16:15:00Z', '2026-12-27T19:00:00Z', '2026-12-28T16:45:00Z'];

export function example() {
  const net = json('data/network.draft.json'), places = json('data/places.json');
  const points = networkPoints(net, places, 'alameda', 'vallejo').map(p => ({...p, d: +p.d.toFixed(4), amp: +p.amp.toFixed(3), lag: +p.lag.toFixed(3), riv: +p.riv.toFixed(3)}));
  const file = makePlan(points, LEAVES, {step: 0.25, route: {from: 'alameda', to: 'vallejo', lines: {}},
    meta: {name: 'Example: Alameda to Vallejo', description: 'Made up, to show the after-trip page', notes: 'Made up by scripts/make-example-trip.mjs, with made-up currents. Nobody sailed this.'}});
  const M = planModel(file.plan);
  const s = sail(M, points, {leave: toTu(LEAVES[0]) + PUT_IN.late / 60, slower: PUT_IN.slower, detours: [PUT_IN.detour], stops: [PUT_IN.stop], dock: [12, 18], every: 40, noise: 6, seed: 7});
  return {file, gpx: toGpx(s.points, 'Example track (made up)', 'made up by scripts/make-example-trip.mjs'), arrive: s.arrive, nm: s.nm};
}
const FILES = {'data/examples/after-trip-plan.json': x => JSON.stringify(x.file) + '\n', 'data/examples/after-trip-track.gpx': x => x.gpx};
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const x = example(); let ok = true;
  for (const [f, make] of Object.entries(FILES)) {
    if (process.argv.includes('--check')) { const same = readFileSync(at(f), 'utf8').replace(/\r\n/g, '\n') === make(x); ok = ok && same; console.log(same ? 'in sync' : 'OUT OF DATE', f); }
    else { mkdirSync(new URL('.', at(f)), {recursive: true}); writeFileSync(at(f), make(x)); console.log(f, Math.round(make(x).length / 1024) + ' kB'); }
  }
  process.exit(ok ? 0 : 1);
}
