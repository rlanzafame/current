// Charted depth along routes, from data/depths.json (written by scripts/depth-profiles.mjs from NOAA ENC
// depth areas). A run is [from_nm, to_nm, min_m, max_m]: the charted band, metres below MLLW (chart datum),
// along a line from its first node; min null where nothing is charted. Depths are bands, not soundings. A fifth
// value, ch, is 1 inside a charted dredged channel (maintained depth).
export const FT = 3.2808;
export const edgeKey = e => `${e.from}>${e.to}${e.line ? '/' + e.line : ''}`;

// runs of a whole route, in route order: parts from routeLine() ({e, reversed}), depths file
export function routeProfile(parts, depths) {
  const out = []; let d = 0;
  for (const {e, reversed} of parts) {
    const p = depths.lines[edgeKey(e)]; if (!p) return null;   // a line without a profile: rerun the script
    const runs = reversed ? p.runs.map(([a, b, mn, mx, ch]) => [p.nm - b, p.nm - a, mn, mx, ch]).reverse() : p.runs;
    for (const [a, b, mn, mx, ch = 0] of runs) {
      const last = out.at(-1);
      if (last && last[2] === mn && last[3] === mx && last[4] === ch && Math.abs(last[1] - (d + a)) < 1e-6) last[1] = d + b;
      else out.push([d + a, d + b, mn, mx, ch]);
    }
    d += p.nm;
  }
  return out;
}

// Depth runs for a route with joins (draft, network.js joinedLine): jparts[i] = {head, tail, curve} for parts[i].
// Each line is cut by head and tail; the curve leading into a line gets the shallower least depth and the deeper
// greatest depth of the two lines beside it, and counts as dredged channel only if both do. Returns one run list
// per part, measured from that part's start (its curve first), so callers can join the parts they want.
export function joinedRuns(parts, jparts, depths) {
  const own = parts.map(p => routeProfile([p], depths));
  if (own.some(r => !r)) return null;
  const kept = own.map((runs, i) => {
    const nm = runs.length ? runs.at(-1)[1] : 0, a0 = jparts[i].head, a1 = nm - jparts[i].tail;
    return runs.filter(r => r[1] > a0 && r[0] < a1).map(([a, b, mn, mx, ch]) => [Math.max(a, a0) - a0, Math.min(b, a1) - a0, mn, mx, ch]);
  });
  const lo = (x, y) => x == null || y == null ? (x ?? y) : Math.min(x, y), hi = (x, y) => x == null || y == null ? (x ?? y) : Math.max(x, y);
  const blend = (p, q, a, b) => [a, b, lo(p[2], q[2]), hi(p[3], q[3]), p[4] && q[4] ? 1 : 0];
  return kept.map((runs, i) => {
    if (!runs.length) return runs;
    let out = runs;
    const c = jparts[i].curve, ca = jparts[i].curveAfter;   // a curve into this line, or (start access) out of it
    if (c) { const prev = (kept[i - 1] || []).at(-1) || runs[0]; out = [blend(prev, runs[0], 0, c), ...runs.map(([a, b, ...r]) => [a + c, b + c, ...r])]; }
    if (ca) { const next = (kept[i + 1] || [])[0] || runs.at(-1), end = out.at(-1)[1]; out = [...out, blend(runs.at(-1), next, end, end + ca)]; }
    return out;
  });
}
// one run list from several, laid end to end
export const chainRuns = lists => { const out = []; let d = 0; for (const runs of lists) { for (const [a, b, ...r] of runs) out.push([d + a, d + b, ...r]); d += runs.length ? runs.at(-1)[1] : 0; } return out; };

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
// The depth bands used everywhere in the app, by the least charted depth (ft below MLLW). They follow the NOAA
// chart's depth-area bands in the Bay (0, 6, 12, 18, 30 ft contours); dredged channels count at their maintained
// depth. Colours: one blue hue, light (shallow) to dark (deep); drying ground in sand; not charted in grey.
export const BINS = [
  {k: 'dry', label: 'Dries', short: 'dries', hi: 0, fill: '#c9b48a'},
  {k: 'b0', label: '0–6 ft', short: '0–6', hi: 6, fill: '#cce3fd'},
  {k: 'b6', label: '6–12 ft', short: '6–12', hi: 12, fill: '#9cc7f6'},
  {k: 'b12', label: '12–18 ft', short: '12–18', hi: 18, fill: '#6aa7ea'},
  {k: 'b18', label: '18–30 ft', short: '18–30', hi: 30, fill: '#3a7fcf'},
  {k: 'b30', label: '30 ft and deeper', short: '30+', hi: Infinity, fill: '#1d4f91'}];
export const UNCHARTED = {k: 'nc', label: 'Not charted', short: 'n/c', fill: '#e2e5e9'};
// the bin a least depth (ft) falls in; half a foot of slack so the metric contours count as their foot values
// (1.8 m = 5.9 ft is 6 ft, 5.4 m = 17.7 ft is 18 ft)
export const binOf = ft => ft == null ? UNCHARTED : BINS.find(b => ft < b.hi - 0.5) || BINS.at(-1);
// Distance by bin, the share in dredged channels, the least depth and a depth score (distance-weighted mean of the
// least depth, capped at 60 ft) for ranking routes from shallowest to deepest.
// {nm, by: {k: nm}, uncharted_nm, channel_nm, least_ft, score_ft, shallowest}
export function depthStats(runs) {
  const by = Object.fromEntries(BINS.map(b => [b.k, 0])); let nm = 0, unc = 0, chn = 0, least = null, sc = 0, scn = 0;
  for (const [a, b, mn, , ch] of runs || []) {
    const n = b - a; nm += n; if (ch) chn += n;
    if (mn == null) { unc += n; continue; }
    const ft = mn * FT; by[binOf(ft).k] += n; least = least == null ? ft : Math.min(least, ft); sc += Math.min(60, Math.max(0, ft)) * n; scn += n;
  }
  return {nm, by, uncharted_nm: unc, channel_nm: chn, least_ft: least, score_ft: scn ? sc / scn : null, shallowest: summarize(runs || []).shallowest};
}
// Share of distance as a stacked bar (shallow left), with a <title> per piece for hover and the percentages
// in the title text. Width in px; gaps of 1 px between pieces.
export function binBarSVG(st, {width = 220, height = 14} = {}) {
  if (!st || !st.nm) return '';
  const parts = BINS.map(b => [b, st.by[b.k]]).concat([[UNCHARTED, st.uncharted_nm]]).filter(([, n]) => n > 0.005);
  let x = 0, s = `<svg class="binbar" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${parts.map(([b, n]) => b.label + ' ' + Math.round(n / st.nm * 100) + '%').join(', ')}">`;
  for (const [b, n] of parts) {
    const w = n / st.nm * width;
    s += `<rect x="${x.toFixed(1)}" y="0" width="${Math.max(0.8, w - 1).toFixed(1)}" height="${height}" rx="2" fill="${b.fill}"><title>${b.label}: ${n.toFixed(2)} nm (${Math.round(n / st.nm * 100)}%)</title></rect>`;
    x += w;
  }
  return s + '</svg>';
}
export const pct = (n, of) => of ? Math.round(n / of * 100) + '%' : '—';
export const shallowText = s => !s.shallowest ? 'no charted depth' :
  `${bandKey(s.shallowest.min_ft / FT, s.shallowest.max_ft == null ? null : s.shallowest.max_ft / FT)} for ${s.shallowest.nm.toFixed(1)} nm`;

// Depth profile as an SVG string: distance along (nm) across, depth (ft below MLLW) down. The pale band is the
// charted range (deepest possible), the solid area the least charted depth. Dashed guides at 6 and 12 ft. A dark
// tick above the chart marks dredged channel.
// Each run carries a <title> for hover. Colours: sequential blue steps of the dataviz reference palette.
export function profileSVG(runs, {width = 300, height = 110, maxFt = 40, guides = [6, 12]} = {}) {
  if (!runs?.length) return '';
  const L = runs.at(-1)[1] || 1, pad = {l: 30, r: 6, t: 6, b: 18}, W = width - pad.l - pad.r, H = height - pad.t - pad.b;
  const x = d => pad.l + d / L * W, y = ft => pad.t + Math.max(0, Math.min(ft, maxFt)) / maxFt * H;
  let s = `<svg class="depth-profile" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Charted depth along the route">`;
  // background, uncharted and text colours come from CSS variables (--dp-bg, --dp-nc, --dp-ink) so a page can set
  // dark-mode values; the fallbacks are the light ones
  s += `<rect x="${pad.l}" y="${pad.t}" width="${W}" height="${H}" style="fill:var(--dp-bg,#f4f7fa)"/>`;
  for (const [a, b, mn, mx, ch] of runs) {
    const x0 = x(a), w = Math.max(0.5, x(b) - x0), tip = `<title>${a.toFixed(1)}–${b.toFixed(1)} nm: ${bandKey(mn, mx)}${mn == null ? '' : ' (MLLW)'}${ch ? ', dredged channel' : ''}</title>`;
    if (ch) s += `<rect x="${x0}" y="1" width="${w}" height="3" style="fill:var(--dp-ink,#5b6775)"/>`;   // dredged channel: a tick above the chart
    if (mn == null) { s += `<g><rect x="${x0}" y="${pad.t}" width="${w}" height="${H}" style="fill:var(--dp-nc,#e2e5e9)"/>${tip}</g>`; continue; }
    const deep = mx == null ? maxFt : mx * FT;
    s += `<g><rect x="${x0}" y="${pad.t}" width="${w}" height="${y(deep) - pad.t}" fill="#cce3fd"/>` +
      `<rect x="${x0}" y="${pad.t}" width="${w}" height="${y(mn * FT) - pad.t}" fill="#519ced"/>` +
      `<rect x="${x0}" y="${pad.t}" width="${w}" height="${H}" fill="transparent"/>${tip}</g>`;
  }
  for (const g of guides) s += `<line x1="${pad.l}" x2="${pad.l + W}" y1="${y(g)}" y2="${y(g)}" style="stroke:var(--dp-ink,#5b6775)" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<text x="${pad.l - 4}" y="${y(g) + 3.5}" text-anchor="end" font-size="10" style="fill:var(--dp-ink,#5b6775)">${g} ft</text>`;
  s += `<text x="${pad.l - 4}" y="${pad.t + 8}" text-anchor="end" font-size="10" style="fill:var(--dp-ink,#5b6775)">0</text>` +
    `<text x="${pad.l - 4}" y="${pad.t + H}" text-anchor="end" font-size="10" style="fill:var(--dp-ink,#5b6775)">${maxFt}+</text>` +
    `<text x="${pad.l}" y="${height - 4}" font-size="10" style="fill:var(--dp-ink,#5b6775)">0 nm</text>` +
    `<text x="${pad.l + W}" y="${height - 4}" text-anchor="end" font-size="10" style="fill:var(--dp-ink,#5b6775)">${L.toFixed(1)} nm</text>`;
  return s + '</svg>';
}
