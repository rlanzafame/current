import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readGpx, gpxTime, xmlText, cleanTrack, distNm} from '../src/gpx.js';

const wrap = body => `<?xml version="1.0"?><gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`;
const T0 = Date.UTC(2026, 11, 27, 16, 15);

test('a plain GPX track: positions, times, name', () => {
  const g = readGpx(wrap('<trk><name>Sunday sail</name><trkseg><trkpt lat="37.7790" lon="-122.2470"><ele>1.2</ele><time>2026-12-27T16:15:00Z</time></trkpt>\n<trkpt lon="-122.2475" lat="37.7795"><time>2026-12-27T16:15:30Z</time></trkpt></trkseg></trk>'));
  assert.equal(g.name, 'Sunday sail'); assert.equal(g.points.length, 2); assert.equal(g.segments, 1);
  assert.deepEqual(g.points[0], {lat: 37.779, lon: -122.247, t: T0, seg: 0});
  assert.equal(g.points[1].lat, 37.7795); assert.equal(g.points[1].t, T0 + 30000);
});
test('namespace prefixes, single quotes, line breaks in tags, comments, CDATA and entities', () => {
  const g = readGpx(`\uFEFF<?xml version='1.0'?>\n<!-- <trkpt lat="1" lon="1"/> --><ns0:gpx xmlns:ns0='http://www.topografix.com/GPX/1/1'><ns0:trk><ns0:name><![CDATA[Bay & <Delta>]]></ns0:name><ns0:trkseg>
    <ns0:trkpt\n  lat='37.8'\n  lon='-122.3' ><ns0:time> 2026-12-27T16:15:00.250Z </ns0:time></ns0:trkpt></ns0:trkseg></ns0:trk></ns0:gpx>`);
  assert.equal(g.name, 'Bay & <Delta>'); assert.equal(g.points.length, 1); assert.equal(g.points[0].t, T0 + 250);
  assert.equal(xmlText('Tom &amp; Ann&#39;s &#x26; &lt;b&gt;'), "Tom & Ann's & <b>");
});
test('several tracks and segments, points without a time, self-closing points, a time only in the extensions', () => {
  const g = readGpx(wrap(`<metadata><time>2020-01-01T00:00:00Z</time></metadata><wpt lat="37.1" lon="-122.1"><time>2026-12-27T10:00:00Z</time></wpt>
    <trk><trkseg><trkpt lat="37.8" lon="-122.3"/><trkpt lat="37.81" lon="-122.3"><time>2026-12-27T16:15:00Z</time></trkpt></trkseg><trkseg></trkseg>
    <trkseg><trkpt lat="37.82" lon="-122.3"><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>90</gpxtpx:hr><time>1999-01-01T00:00:00Z</time></gpxtpx:TrackPointExtension></extensions></trkpt></trkseg></trk>
    <trk><name>second</name><trkseg><trkpt lat="37.83" lon="-122.3"><time>2026-12-27T17:15:00Z</time></trkpt></trkseg></trk>`));
  assert.equal(g.points.length, 4); assert.deepEqual(g.points.map(p => p.t), [null, T0, null, T0 + 3.6e6]);
  assert.deepEqual(g.points.map(p => p.seg), [0, 0, 2, 3]);
});
test('times: zones, no zone, a space for the T, seconds left out, nonsense', () => {
  assert.equal(gpxTime('2026-12-27T08:15:00-08:00').t, T0); assert.equal(gpxTime('2026-12-27T17:15:00+0100').t, T0);
  assert.deepEqual(gpxTime('2026-12-27 16:15:00'), {t: T0, zone: false}); assert.equal(gpxTime('2026-12-27T16:15Z').t, T0);
  for (const bad of ['', 'yesterday', '2026-13-27T16:15:00Z', null]) assert.equal(gpxTime(bad), null);
  const g = readGpx(wrap('<trk><trkseg><trkpt lat="37,8" lon="-122,3"><time>2026-12-27T16:15:00</time></trkpt></trkseg></trk>'));
  assert.equal(g.noZone, 1); assert.equal(g.points[0].lat, 37.8); assert.equal(g.points[0].lon, -122.3);
});
test('files that are not a track say so in plain words', () => {
  assert.throws(() => readGpx('{"format": "bay-delta-trip"}'), /not a GPX file/);
  assert.throws(() => readGpx('<kml xmlns="x"><Placemark/></kml>'), /KML or TCX/);
  assert.throws(() => readGpx(wrap('<rte><rtept lat="37.8" lon="-122.3"/></rte>')), /planned route/);
  assert.throws(() => readGpx(wrap('<wpt lat="37.8" lon="-122.3"/>')), /no track/);
});
test('cleaning: order, repeats, missing times and positions, single wild fixes, a wild start and end', () => {
  const at = (i, lat = 37.8 + i * 0.0005) => ({t: T0 + i * 30000, lat, lon: -122.3, seg: 0}), good = Array.from({length: 40}, (_, i) => at(i));
  const messy = [...good.slice(20), ...good.slice(0, 20), at(5), {...at(7), t: null}, {lat: NaN, lon: 1, t: T0}, {lat: 0, lon: 0, t: T0 + 1000}];
  let c = cleanTrack(messy);
  assert.equal(c.fixes.length, 40); assert.ok(c.fixes.every((p, i) => p.t === T0 + i * 30000)); assert.deepEqual(c.dropped, {noTime: 1, bad: 2, repeated: 1, jumps: 0});
  const wild = good.map(p => ({...p})); wild[0].lat = 36; wild[12].lat = 38.4; wild[13].lat = 38.4; wild[39].lon = -120;
  c = cleanTrack(wild); assert.equal(c.fixes.length, 36); assert.equal(c.dropped.jumps, 4); assert.ok(c.fixes.every(p => p.lat < 37.83 && p.lat >= 37.8));
});
test('cleaning: a long wild stretch in a one-second track is dropped, a real gap is kept', () => {
  const at = i => ({t: T0 + i * 1000, lat: 37.8 + i * 0.000025, lon: -122.3}), P = Array.from({length: 600}, (_, i) => at(i));
  for (let i = 200; i < 240; i++) P[i] = {...P[i], lat: 38.1};
  assert.equal(cleanTrack(P).fixes.length, 560);
  const gap = [...Array.from({length: 50}, (_, i) => at(i)), ...Array.from({length: 50}, (_, i) => at(4000 + i))];
  assert.equal(cleanTrack(gap).fixes.length, 100);
});
test('fifty thousand points are read and cleaned quickly', () => {
  const N = 50000, src = wrap('<trk><trkseg>' + Array.from({length: N}, (_, i) => `<trkpt lat="${(37.8 + i * 5e-6).toFixed(6)}" lon="-122.300000"><ele>0</ele><time>${new Date(T0 + i * 1000).toISOString()}</time></trkpt>`).join('') + '</trkseg></trk>');
  const t = Date.now(), c = cleanTrack(readGpx(src).points); assert.equal(c.fixes.length, N); assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms`);
  assert.ok(Math.abs(distNm({lat: 37, lon: -122}, {lat: 38, lon: -122}) - 60.04) < 0.01);
});
