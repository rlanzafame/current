// Downloads NOAA ENC features (ENC Direct to GIS, encdirect.noaa.gov) for the Bay–Delta into a cache folder,
// as GeoJSON, one file per layer. Used to build data/shoreline.json (scripts/build-shoreline.mjs) and to look
// up aids to navigation. The cache is not committed.
//   node scripts/fetch-enc.mjs <cache-dir> [layer ...]
// Layers are named <band>/<id>, e.g. harbour/233 (Harbor.Land_Area). Default: land areas and coastlines at
// harbour and approach scale, lateral buoys and beacons, lights, land regions.
import {mkdirSync, writeFileSync, existsSync} from 'node:fs';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/fetch-enc.mjs <cache-dir> [band/id ...]'); process.exit(1); }
const layers = process.argv.slice(3).length ? process.argv.slice(3) : [
  'harbour/233', 'approach/238',            // Land_Area (polygons)
  'harbour/84', 'approach/88',              // Coastline_line
  'harbour/6', 'harbour/1', 'approach/8', 'approach/3',   // lateral buoys and beacons
  'harbour/11', 'approach/13',              // lights
  'harbour/234', 'approach/239'             // land regions (named islands, marshes)
];
const BBOX = '-122.62,37.68,-121.25,38.25';
mkdirSync(dir, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, tries = 4) {
  for (let k = 0; ; k++) {
    try { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    catch (e) { if (k >= tries) throw e; await sleep(2000 * 2 ** k); }
  }
}
async function pages(base) {
  const feats = [];
  for (let off = 0; ; ) {
    const j = await get(`${base}&resultOffset=${off}&resultRecordCount=500`);
    if (j.error) throw new Error(JSON.stringify(j.error));
    feats.push(...(j.features || []));
    if (!j.features?.length || !(j.exceededTransferLimit || j.properties?.exceededTransferLimit) && j.features.length < 500) break;
    off += j.features.length;
  }
  return feats;
}
// Esri JSON feature -> GeoJSON (polygon rings are kept together; use even-odd filling)
function esriToGeojson(f) {
  const g = f.geometry || {};
  const geometry = g.paths ? {type: 'MultiLineString', coordinates: g.paths} : g.rings ? {type: 'Polygon', coordinates: g.rings}
    : g.x != null ? {type: 'Point', coordinates: [g.x, g.y]} : null;
  return {type: 'Feature', properties: f.attributes || {}, geometry};
}
for (const L of layers) {
  const [band, id] = L.split('/'), out = `${dir}/${band}_${id}.geojson`;
  if (existsSync(out)) { console.log(L, 'cached'); continue; }
  const base = `https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_${band}/MapServer/${id}/query?where=1%3D1`
    + `&geometry=${BBOX}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects`
    + `&outFields=*&outSR=4326&geometryPrecision=6&f=geojson`;
  let feats = await pages(base);
  // Some layers (e.g. harbour/85, shoreline constructions) come back empty as GeoJSON but not as Esri JSON.
  // Paging by offset also fails there, so fetch the ids and then the features in batches of ids.
  if (!feats.length) {
    const ids = (await get(base.replace('f=geojson', 'f=json').replace('outFields=*', 'returnIdsOnly=true'))).objectIds || [];
    for (let i = 0; i < ids.length; i += 200) {
      const j = await get(base.replace('f=geojson', 'f=json') + '&objectIds=' + ids.slice(i, i + 200).join(','));
      if (j.error) throw new Error(JSON.stringify(j.error));
      feats.push(...(j.features || []).map(esriToGeojson));
    }
  }
  writeFileSync(out, JSON.stringify({type: 'FeatureCollection', features: feats}));
  console.log(L, feats.length, 'features');
}
