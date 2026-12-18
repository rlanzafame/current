// Charted depth along routes, from data/depths.json (written by scripts/depth-profiles.mjs from NOAA ENC
// depth areas). A run is [from_nm, to_nm, min_m, max_m]: the charted band, metres below MLLW (chart datum),
// along a line from its first node; min null where nothing is charted. Depths are bands, not soundings.
export const FT = 3.2808;
export const edgeKey = e => `${e.from}>${e.to}${e.line ? '/' + e.line : ''}`;

// runs of a whole route, in route order: parts from routeLine() ({e, reversed}), depths file
export function routeProfile(parts, depths) {
  const out = []; let d = 0;
  for (const {e, reversed} of parts) {
    const p = depths.lines[edgeKey(e)]; if (!p) return null;   // a line without a profile: rerun the script
    const runs = reversed ? p.runs.map(([a, b, mn, mx]) => [p.nm - b, p.nm - a, mn, mx]).reverse() : p.runs;
    for (const [a, b, mn, mx] of runs) {
      const last = out.at(-1);
      if (last && last[2] === mn && last[3] === mx && Math.abs(last[1] - (d + a)) < 1e-6) last[1] = d + b;
      else out.push([d + a, d + b, mn, mx]);
    }
    d += p.nm;
  }
  return out;
}

// negative depths are drying heights: the bottom shows at low water
const bandKey = (mn, mx) => mn == null ? 'not charted' : mn < 0 ? `dries at low water (${Math.round(mn * FT)} to ${mx == null ? '?' : Math.round(mx * FT)} ft)` : `${Math.round(mn * FT)}–${mx == null ? '?' : Math.round(mx * FT)} ft`;
// {shallowest: {min_ft, max_ft, nm, at_nm}, bands: [{label, min_ft, nm}] shallow first, uncharted_nm}
export function summarize(runs) {
  const bands = new Map(); let shallow = null, uncharted = 0;
  for (const [a, b, mn, mx] of runs) {
    const nm = b - a; if (mn == null) { uncharted += nm; continue; }
    const k = bandKey(mn, mx), v = bands.get(k) || {label: k, min_ft: mn * FT, nm: 0}; v.nm += nm; bands.set(k, v);
    if (!shallow || mn < shallow.min) shallow = {min: mn, max: mx, nm: 0, at: a};
    if (mn === shallow.min) shallow.nm += nm;
  }
  return {shallowest: shallow && {min_ft: shallow.min * FT, max_ft: shallow.max == null ? null : shallow.max * FT, nm: shallow.nm, at_nm: shallow.at},
    bands: [...bands.values()].sort((x, y) => x.min_ft - y.min_ft), uncharted_nm: uncharted};
}
export const shallowText = s => !s.shallowest ? 'no charted depth' :
  `${bandKey(s.shallowest.min_ft / FT, s.shallowest.max_ft == null ? null : s.shallowest.max_ft / FT)} for ${s.shallowest.nm.toFixed(1)} nm`;

// Depth profile as an SVG string: distance along (nm) across, depth (ft below MLLW) down. The pale band is the
// charted range (deepest possible), the solid area the least charted depth. Dashed guides at 6 and 12 ft.
// Each run carries a <title> for hover. Colours: sequential blue steps of the dataviz reference palette.
export function profileSVG(runs, {width = 300, height = 110, maxFt = 40, guides = [6, 12]} = {}) {
  if (!runs?.length) return '';
  const L = runs.at(-1)[1] || 1, pad = {l: 30, r: 6, t: 6, b: 18}, W = width - pad.l - pad.r, H = height - pad.t - pad.b;
  const x = d => pad.l + d / L * W, y = ft => pad.t + Math.max(0, Math.min(ft, maxFt)) / maxFt * H;
  let s = `<svg class="depth-profile" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Charted depth along the route">`;
  s += `<rect x="${pad.l}" y="${pad.t}" width="${W}" height="${H}" fill="#f4f7fa"/>`;
  for (const [a, b, mn, mx] of runs) {
    const x0 = x(a), w = Math.max(0.5, x(b) - x0), tip = `<title>${a.toFixed(1)}–${b.toFixed(1)} nm: ${bandKey(mn, mx)}${mn == null ? '' : ' (MLLW)'}</title>`;
    if (mn == null) { s += `<g><rect x="${x0}" y="${pad.t}" width="${w}" height="${H}" fill="#e2e5e9"/>${tip}</g>`; continue; }
    const deep = mx == null ? maxFt : mx * FT;
    s += `<g><rect x="${x0}" y="${pad.t}" width="${w}" height="${y(deep) - pad.t}" fill="#cce3fd"/>` +
      `<rect x="${x0}" y="${pad.t}" width="${w}" height="${y(mn * FT) - pad.t}" fill="#519ced"/>` +
      `<rect x="${x0}" y="${pad.t}" width="${w}" height="${H}" fill="transparent"/>${tip}</g>`;
  }
  for (const g of guides) s += `<line x1="${pad.l}" x2="${pad.l + W}" y1="${y(g)}" y2="${y(g)}" stroke="#5b6775" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<text x="${pad.l - 4}" y="${y(g) + 3.5}" text-anchor="end" font-size="10" fill="#5b6775">${g} ft</text>`;
  s += `<text x="${pad.l - 4}" y="${pad.t + 8}" text-anchor="end" font-size="10" fill="#5b6775">0</text>` +
    `<text x="${pad.l - 4}" y="${pad.t + H}" text-anchor="end" font-size="10" fill="#5b6775">${maxFt}+</text>` +
    `<text x="${pad.l}" y="${height - 4}" font-size="10" fill="#5b6775">0 nm</text>` +
    `<text x="${pad.l + W}" y="${height - 4}" text-anchor="end" font-size="10" fill="#5b6775">${L.toFixed(1)} nm</text>`;
  return s + '</svg>';
}
