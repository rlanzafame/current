// Charted depth at a point from NOAA ENC depth areas and dredged areas (fetched by scripts/fetch-enc.mjs:
// harbour/227 harbour/228 approach/232 approach/233, coverage_4). Each depth area gives a band, DRVAL1–DRVAL2 metres below chart datum (MLLW).
// Harbour scale where a harbour chart covers the spot and has a depth area there, approach scale otherwise
// (the cached harbour layer has gaps, e.g. the San Joaquin). Used by route-facts.mjs and depth-profiles.mjs.
import {readFileSync, existsSync} from 'node:fs';
import {haversineNm} from '../../src/network.js';

const polys = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
const inRing = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [x1, y1] = r[j], [x2, y2] = r[i]; if ((y1 > p[1]) !== (y2 > p[1]) && p[0] < x1 + (p[1] - y1) * (x2 - x1) / (y2 - y1)) c = !c; } return c; };
const inPoly = (p, pg) => { let c = false; for (const r of pg) if (inRing(p, r)) c = !c; return c; };
const bbox = pg => { const b = [1e9, 1e9, -1e9, -1e9]; for (const r of pg) for (const [x, y] of r) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return b; };

// spatial grid of polygons (0.02° cells) so a lookup tests only nearby areas
function index(features) {
  const cells = new Map(), K = 50;
  for (const f of features) for (const pg of polys(f.geometry)) {
    const a = {p: f.properties, pg, b: bbox(pg)};
    for (let i = Math.floor(a.b[0] * K); i <= Math.floor(a.b[2] * K); i++) for (let j = Math.floor(a.b[1] * K); j <= Math.floor(a.b[3] * K); j++) {
      const k = i + ',' + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(a);
    }
  }
  return q => (cells.get(Math.floor(q[0] * K) + ',' + Math.floor(q[1] * K)) || []).find(a => q[0] >= a.b[0] && q[0] <= a.b[2] && q[1] >= a.b[1] && q[1] <= a.b[3] && inPoly(q, a.pg));
}

export function depthSampler(dir) {
  const load = n => { const f = `${dir}/${n}.geojson`; if (!existsSync(f)) throw new Error(`missing ${f}: run scripts/fetch-enc.mjs <cache> harbour/227 approach/232 first`); return JSON.parse(readFileSync(f, 'utf8')).features; };
  const opt = n => existsSync(`${dir}/${n}.geojson`) ? load(n) : (console.error(`note: ${n} not fetched; dredged channels will show as not charted`), []);
  const cover = index(load('coverage_4')), H = index(load('harbour_227')), A = index(load('approach_232'));
  // dredged channels are charted as dredged areas (DRVAL1 = maintained depth), not depth areas
  const DH = index(opt('harbour_228')), DA = index(opt('approach_233'));
  // q = [lon, lat]; returns {min, max, ch} in metres (max may be null; ch = 1 inside a dredged channel) or null
  // where no depth area is charted
  return q => {
    const h = cover(q), d = h ? DH(q) || DA(q) : DA(q) || DH(q), a = h ? DH(q) || H(q) || DA(q) || A(q) : DA(q) || A(q) || DH(q) || H(q);
    return a ? {min: a.p.DRVAL1, max: a.p.DRVAL2 ?? null, ch: d ? 1 : 0} : null;
  };
}

// Depth along a [lat, lon] line, sampled every stepM metres and merged into runs of the same band:
// [[from_nm, to_nm, min_m, max_m, ch], ...] (min/max null where nothing is charted; ch 1 in a dredged channel).
export function profile(sample, line, stepM = 50) {
  const runs = []; let d = 0;
  const push = (d0, d1, z) => { const r = runs.at(-1), mn = z ? z.min : null, mx = z ? z.max : null, ch = z ? z.ch || 0 : 0;
    if (r && r[2] === mn && r[3] === mx && r[4] === ch) r[1] = d1; else runs.push([d0, d1, mn, mx, ch]); };
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1], b = line[k], seg = haversineNm(a, b), n = Math.max(1, Math.ceil(seg * 1852 / stepM));
    for (let s = 0; s < n; s++) {
      const t = (s + 0.5) / n, q = [a[1] + (b[1] - a[1]) * t, a[0] + (b[0] - a[0]) * t];
      push(d + seg * s / n, d + seg * (s + 1) / n, sample(q));
    }
    d += seg;
  }
  const r3 = x => Math.round(x * 1000) / 1000;
  return runs.map(([a, b, mn, mx, ch]) => [r3(a), r3(b), mn, mx, ch]);
}
