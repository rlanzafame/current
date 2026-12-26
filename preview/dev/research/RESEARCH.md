# Bay–Delta boat trip planner: up-front research

Researched 2026-12-15. Region box: 37.2–38.8°N, 122.8–121.2°W (Golden Gate approach to Sacramento and Stockton, South Bay to Alviso).

## 1. NOAA CO-OPS current predictions (the main data source)

Full list: [noaa_current_prediction_stations.csv](noaa_current_prediction_stations.csv). It has 297 station/depth-bin rows covering 172 stations.

| Type | Count | What you get |
|---|---|---|
| **H** (harmonic) | 57 | A full time series at any interval (6-min, 30-min, 60-min) plus max/slack events. Most stations have 2–3 depth bins. |
| **S** (subordinate) | 114 | **Max flood, max ebb and slack events only.** These come from time and speed offsets on a reference harmonic station. The app has to interpolate between events itself (NOAA uses a cosine-shaped curve). |
| **W** | 4 | Weak and variable, so no usable predictions. |

**Coverage by area:**
- **Golden Gate / Central Bay:** dense. Harmonic stations SFB1201–1212, plus many subordinate stations.
- **Oakland / Alameda Estuary:** SFB1213–1216, s09010, s10010.
- **South Bay:** SFB1301–1308 down to the Dumbarton Bridge, plus subordinate stations. **There are none south of Dumbarton** (Alviso, Coyote Creek and Redwood City channels have tide predictions only).
- **San Pablo Bay / Carquinez / Suisun Bay:** good coverage (SFB1312–1325, s06010 Benicia).
- **Western Delta:** SFB1326–1332 (New York Slough, Antioch, West Island, Pt Sacramento, Sacramento River Light 14 at 38.08°N).
- **Gaps:**
  - **Nothing on the Sacramento River upstream of about Sherman Island**: no stations at Rio Vista, Walnut Grove or Sacramento.
  - **The San Joaquin has a single station between Antioch and Stockton**, Vulcan Island (PCT0936). It is a subordinate station off Benicia Bridge s06010 with a +3.4 h offset.
  - **No interior Delta sloughs.**

**API.** Current predictions come from `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=currents_predictions&station=SFB1203&bin=18&begin_date=YYYYMMDD&end_date=YYYYMMDD&interval=30|6|60|MAX_SLACK&units=english&time_zone=lst_ldt&format=json`
- Returns `Velocity_Major` in knots. Sign convention: + is flood, − is ebb. The response also carries `meanFloodDir` and `meanEbbDir`.
- Subordinate stations always return events only.
- **CORS is open** (`Access-Control-Allow-Origin: *`), so a static page can call it directly. No key is needed.
- Station metadata comes from `mdapi/prod/webapi/stations.json?type=currentpredictions`. Offsets come from `stations/{id}_{bin}/currentpredictionoffsets.json`.

**Caveat:** predictions are astronomical only. They ignore river outflow, wind and atmospheric pressure. The error grows upstream, and high Delta outflow (winter and spring storms) can cancel floods entirely in the Delta.

## 2. Supporting sources (all CORS-open unless noted)

| Source | What it adds | Notes |
|---|---|---|
| NOAA tide predictions | 121 stations, including Rio Vista, Clarksburg, Sacramento, Stockton and many Delta sloughs ([csv](noaa_tide_prediction_stations.csv)) | Water depth and bridge clearance. A tide-phase proxy could estimate current timing where no current station exists. |
| NOAA water level and current observations | 7 water-level and 4 PORTS current-meter stations (Oakland ×2, Southampton Shoal, Martinez-Amorco) | Live prediction-vs-observed error, which can calibrate the uncertainty model. |
| **USGS real-time velocity** | 19 index-velocity sites, including Freeport, Walnut Grove, Rio Vista, Jersey Point, Threemile Slough, and Old and Middle River ([csv](usgs_realtime_velocity_sites.csv)) | **Fills the Delta gap** with real measurements, but observations only (no forecast). The legacy `waterservices.usgs.gov` is being **retired around Feb 2027**, so use `api.waterdata.usgs.gov/ogcapi/v1`. |
| NOAA SFBOFS model | 48-h forecast of currents and water level, 4×/day. Includes river flow and wind. Domain reaches Rio Vista and Antioch. | NetCDF on CORS-open S3 (`noaa-nos-ofs-pds`). Files are about 50 MB each, too big for a browser. **Update 2026-12-20:** small slices can be read as text from CO-OPS OPeNDAP (`opendap.co-ops.nos.noaa.gov/thredds/dodsC/NOAA/SFBOFS/MODELS/...`), about a month back. The first check against measured currents favoured the predictions: see [SFBOFS_CHECK.md](SFBOFS_CHECK.md). |
| NWS API (api.weather.gov) | Marine zone forecasts PZZ530 (north bay, Suisun, West Delta) and PZZ531 (south bay). Gridded hourly wind. | Needs a User-Agent header, which browsers send automatically. |
| CNRFC / CDEC | Delta outflow and river stage forecasts | Probably no CORS, and may need a proxy. **Update 2026-12-20:** the same CNRFC forecasts come CORS-open through NWPS, `api.water.noaa.gov/nwps/v1/gauges/<id>/stageflow`, with 30 days observed and 5 days of forecast. Gauges: Freeport `FPOC1`, Mallard Island `MLIC1`, Rio Vista Bridge `RVBC1`. |

## 3. Implications for the design

1. **The route needs a geometry.** The app needs a waypoint graph along navigable channels. Each segment is assigned to its nearest or most representative current station and depth bin.
2. **The transit model is a time-stepped integration.** Speed over ground = boat speed through water + the along-track current component (`Velocity_Major` × cos of the angle between flood/ebb direction and heading). Integrating that along the route gives arrival time for any departure.
3. **Probabilistic arrival via Monte Carlo.** Things to perturb:
   - boat speed (wind, sea state, engine/sail),
   - current error (amplitude scale and timing shift, larger upstream and with high outflow),
   - departure slip,
   - stops, locks and drawbridge waits.

   The calibration priors can come from NOAA's observed-vs-predicted data and USGS velocities.
4. **A departure-time sweep is the key view.** It shows arrival P10/P50/P90 against departure time, so the user can pick the window that rides the tide.
5. **Delta upstream of Sherman Island** has two options:
   - a tide-phase proxy (lag from the Rio Vista, Clarksburg and Sacramento tide predictions, with an amplitude guess), or
   - a river-flow-adjusted model using USGS discharge.

   Both are lower confidence and should be shown as such.

## Sources
- NOAA CO-OPS Metadata API and Data API (tested directly, 2026-12-15)
- [SFBOFS info](https://tidesandcurrents.noaa.gov/ofs/sfbofs/sfbofs_info.html), [SFBOFS THREDDS catalog](https://www.ncei.noaa.gov/thredds/model/sfbofs_catalog.html), [SFBOFS model development report](https://repository.library.noaa.gov/view/noaa/2693)
- [USGS WaterServices decommission](https://waterdata.usgs.gov/blog/api-waterservices-decom), [USGS Water Data APIs](https://www.usgs.gov/tools/usgs-water-data-apis)
- [USGS Bay-Delta flow monitoring](https://www.usgs.gov/centers/california-water-science-center/science/state-network-long-term-high-frequency-flow-and), [USBR Bay-Delta monitoring network](https://www.usbr.gov/mp/bdo/flow-wq-monitoring.html)
