// Wind per route segment. A segment's own setting is either relative to the general wind
// ({dd: degrees added to the general direction, k: speed factor}) or absolute ({dir, spd}).
// Directions are "from" bearings in degrees true, as in forecasts. Pure functions, tested in test/wind.test.js.

export const norm = a => ((a % 360) + 360) % 360;
export const signed = a => norm(a + 180) - 180;   // -180 … 180

// effective wind of a segment, given the general wind g = {dir, spd}
export function resolve(s, g) {
  if (!s) return {dir: norm(g.dir), spd: g.spd, set: false};
  if (s.dd != null) return {dir: norm(g.dir + s.dd), spd: Math.max(0, g.spd * s.k), set: true};
  return {dir: norm(s.dir), spd: Math.max(0, s.spd), set: true};
}

// store a wanted wind (dir, spd) for a segment; relative when asked and the general wind has speed
export function encode(dir, spd, g, relative) {
  dir = norm(dir); spd = Math.max(0, spd);
  return relative && g.spd > 0 ? {dd: signed(dir - g.dir), k: spd / g.spd} : {dir, spd};
}

// wind along a segment's axis: on the nose (from the course direction) or from behind,
// whichever is nearer the current wind
export function alignWith(windFrom, course) {
  const head = norm(course), tail = norm(course + 180);
  return Math.abs(signed(windFrom - head)) <= Math.abs(signed(windFrom - tail)) ? head : tail;
}

// true wind angle: 0 = on the nose, 180 = dead downwind
export const twa = (windFrom, course) => Math.abs(signed(windFrom - course));

// barb drag: (dx, dy) is the vector from the station to the shaft tip on screen, dy positive UP (north).
// The shaft points to where the wind comes from. Below `dead` pixels the direction is kept (prev) and only
// the speed changes, so a pointer near the station cannot flip the barb.
export function fromDrag(dx, dy, pxPerKt, prevDir, dead = 12) {
  const len = Math.hypot(dx, dy);
  const dir = len < dead ? prevDir : norm(Math.atan2(dx, dy) * 180 / Math.PI);
  return {dir, spd: len / pxPerKt};
}

export function pointOfSail(a) {
  if (a < 45) return 'beating';
  if (a < 70) return 'close reach';
  if (a < 110) return 'beam reach';
  if (a < 150) return 'broad reach';
  return 'running';
}
