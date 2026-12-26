// Reading GPX tracks without DOMParser, so the same code runs in the browser and in Node (tests, scripts).
// GPX files differ a lot between phone apps, chart plotters and watches: namespace prefixes (<gpx:trkpt>), single or
// double quotes, several tracks and segments, points without a time, times without a zone, repeated points, wrong
// first fixes. readGpx() takes the points as they are in the file; cleanTrack() makes one usable track of them.

const entity = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};
// plain text of an element: CDATA unwrapped, entities decoded. The result is plain text, not HTML: escape it before showing it.
export function xmlText(s) {
  return String(s ?? '').split(/(<!\[CDATA\[[\s\S]*?\]\]>)/).map(p => p.startsWith('<![CDATA[') ? p.slice(9, -3)
    : p.replace(/<[^>]*>/g, '').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
      if (e[0] !== '#') return entity[e.toLowerCase()] ?? m;
      const c = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : '';
    })).join('').trim();
}
const LATLON = {lat: /[\s"']lat\s*=\s*(?:"([^"]*)"|'([^']*)')/i, lon: /[\s"']lon\s*=\s*(?:"([^"]*)"|'([^']*)')/i};
const attr = (tag, name) => { const m = tag.match(LATLON[name]); return m ? (m[1] ?? m[2]) : null; };
// some apps write a decimal comma
const num = s => s == null || !s.trim() ? NaN : +(/^[^,.]*,[^,.]*$/.test(s) ? s.replace(',', '.') : s);

// Time in ms since 1970, or null. GPX times are UTC; a time without a zone is read as UTC and reported (zone: false).
export function gpxTime(s) {
  const m = String(s ?? '').trim().match(/^(\d{4})-(\d\d?)-(\d\d?)[T\s]+(\d\d?):(\d\d)(?::(\d\d)(?:[.,](\d+))?)?\s*(Z|[+-]\d\d(?::?\d\d)?)?$/i);
  if (!m) return null;
  const [, y, mo, d, h, mi, sec, frac, z] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +h > 24 || +mi > 59 || +(sec || 0) > 60) return null;
  let t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +(sec || 0), frac ? Math.round(+('0.' + frac) * 1000) : 0);
  if (z && !/^z$/i.test(z)) { const q = z.replace(':', ''), off = +q.slice(1, 3) * 60 + +(q.slice(3, 5) || 0); t -= (q[0] === '-' ? -1 : 1) * off * 6e4; }
  return Number.isFinite(t) ? {t, zone: !!z} : null;
}

// Every track point of a GPX file, in file order: {name, points: [{lat, lon, t (ms) | null, seg}], segments, noZone, route}.
// Throws an Error with a plain message when the text is not a GPX file or has no track.
export function readGpx(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '');
  if (!/<(?:[\w.-]+:)?gpx[\s>]/i.test(src)) throw new Error(/<(?:[\w.-]+:)?(kml|TrainingCenterDatabase)[\s>]/i.test(src) ? 'This is another kind of track file (KML or TCX). Export the track as GPX.' : 'This is not a GPX file.');
  const points = [], names = [];
  let seg = -1, noZone = 0, route = 0, m;
  // one pass over the tags that matter; a point's own tags are read from the text up to its closing tag
  const tags = /<(\/?)((?:[\w.-]+:)?)(trk|trkseg|trkpt|rtept)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
  while ((m = tags.exec(src))) {
    const [whole, close, prefix, tag, attrs] = m, kind = tag.toLowerCase();
    if (close) continue;
    if (kind === 'rtept') { route++; continue; }
    if (kind === 'trk') { const n = src.slice(tags.lastIndex, tags.lastIndex + 2000).match(/^\s*<(?:[\w.-]+:)?name\s*>([\s\S]*?)<\/(?:[\w.-]+:)?name\s*>/i); if (n && xmlText(n[1])) names.push(xmlText(n[1])); continue; }
    if (kind === 'trkseg') { seg++; continue; }
    let body = '';
    if (!whole.endsWith('/>')) {
      const end = src.indexOf('</' + prefix + tag, tags.lastIndex), next = src.slice(tags.lastIndex, end < 0 ? undefined : end).search(/<(?:[\w.-]+:)?trkpt[\s/>]/i);
      const stop = next >= 0 ? tags.lastIndex + next : end < 0 ? src.length : end;   // a missing closing tag ends at the next point
      body = src.slice(tags.lastIndex, stop); tags.lastIndex = stop;
    }
    // extensions (heart rate, water temperature…) may hold tags of their own
    const own = body.replace(/<((?:[\w.-]+:)?)extensions[\s>][\s\S]*?<\/\1extensions\s*>/gi, '');
    const tm = own.match(/<(?:[\w.-]+:)?time\s*>([\s\S]*?)<\/(?:[\w.-]+:)?time\s*>/i), t = tm ? gpxTime(xmlText(tm[1])) : null;
    if (t && !t.zone) noZone++;
    points.push({lat: num(attr(attrs, 'lat')), lon: num(attr(attrs, 'lon')), t: t ? t.t : null, seg: Math.max(0, seg)});
  }
  if (!points.length) throw new Error(route ? 'This GPX file has a planned route in it, not a track. Export the track that was recorded.' : 'There is no track in this GPX file.');
  return {name: names[0] || '', tracks: names.length, points, segments: Math.max(1, seg + 1), noZone, route};
}

const R_NM = 3440.065, RAD = Math.PI / 180;
export function distNm(a, b) {
  const p1 = a.lat * RAD, p2 = b.lat * RAD, s1 = Math.sin((p2 - p1) / 2), s2 = Math.sin((b.lon - a.lon) * RAD / 2);
  return 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(s1 * s1 + Math.cos(p1) * Math.cos(p2) * s2 * s2)));
}

// One track in time order: points without a time or with an impossible position dropped, repeats merged, single wild
// fixes removed (faster than maxKt to get there and back). Returns {fixes: [{t, lat, lon}], dropped: {noTime, bad, repeated, jumps}}.
export function cleanTrack(points, {maxKt = 25} = {}) {
  const dropped = {noTime: 0, bad: 0, repeated: 0, jumps: 0};
  const ok = points.filter(p => {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180 || (Math.abs(p.lat) < 0.01 && Math.abs(p.lon) < 0.01)) { dropped.bad++; return false; }
    if (!Number.isFinite(p.t)) { dropped.noTime++; return false; }
    return true;
  }).map(p => ({t: p.t, lat: p.lat, lon: p.lon})).sort((a, b) => a.t - b.t);
  const uniq = [];
  for (const p of ok) { if (uniq.length && p.t - uniq[uniq.length - 1].t < 500) { dropped.repeated++; continue; } uniq.push(p); }
  // a fix further away than maxKt allows (plus 60 m of noise): when one of the next few fixes fits the last good one
  // again, the ones between were wild; when none does, the boat really is there (a gap), unless the start was wild
  const reach = (a, b) => distNm(a, b) <= maxKt * (b.t - a.t) / 3.6e6 + 0.03;
  const fixes = [], near = (i, j) => j <= i + 8 || uniq[j].t - uniq[i].t < 12e4;   // the next few: 8 fixes or 2 minutes
  for (let i = 0; i < uniq.length; i++) {
    const p = uniq[i], last = fixes[fixes.length - 1];
    if (!last || reach(last, p)) { fixes.push(p); continue; }
    let j = i + 1; while (j < uniq.length && near(i, j) && !reach(last, uniq[j])) j++;
    if (j < uniq.length && near(i, j)) { dropped.jumps += j - i; i = j - 1; continue; }
    if (fixes.length <= 3 && uniq.length - i > fixes.length) { dropped.jumps += fixes.length; fixes.length = 0; }   // the first fixes were wild
    else if (i === uniq.length - 1) { dropped.jumps++; continue; }                                               // the last one is
    fixes.push(p);
  }
  return {fixes, dropped};
}
