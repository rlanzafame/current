# Deferred ideas, to return to

Recorded 2026-12-15 during planning. Priority notes in brackets come from the user.

## 1. Layers as a general concept
The geography is a **stack of layers**, not one route or geography file. Each layer is its own GeoJSON (or raster) file with versioned metadata, and can be edited in the base-map editor.

| Layer | Content | Used for |
|---|---|---|
| **Channel limits** (base) | Liberal polygon of navigable water | Bounding routes and corridors; snapping |
| Shallow areas | Polygons or contours from chart depth areas or bathymetry | Warnings, and the depth-based current factor (§2) |
| Bathymetry | Gridded depth (DEM) or depth-area polygons | Current scaling with depth (§2) |
| Local knowledge: eddies | Hand-drawn zones with notes and, optionally, an effect (for example "current reverses near shore on ebb") | Display, then later the current correction |
| Current correction | Grid or polygons holding an amplitude ratio and phase lag relative to the reference station | Correcting blended predictions in space (§3) |
| Other info | Hazards, anchorages, bridges, fuel and so on | Display and summary |

**Design implications:**
- Every layer needs an id, a version, a source and provenance, and a description.
- The app loads a **layer set** (a manifest listing the layers to use). Different situations can use different sets, for example "main channels only" or "small-boat shortcuts".
- Route files point to the layer set they were built against.
- Layers can come from the repo library (read-only, contributed by pull request) or from local files (desktop).

## 2. Depth-based scaling of current speed [defer, but not for long]
**Physics.** In a channel cross-section with a roughly uniform water-surface slope, Manning's equation gives a local depth-averaged velocity of roughly `u(y) ≈ u_ref · (h(y)/h_ref)^(2/3)`, where `h_ref` is the depth at the NOAA station, usually mid-channel. Water half as deep runs at about 0.63× the speed.

**Inputs.** This needs depth along the route and corridor, plus the depth at each reference station. Candidate sources are the NOAA ENC depth areas and soundings and the Bay–Delta bathymetric DEM. See [GEODATA.md](GEODATA.md) for availability, checked 2026-12-15. **Best candidate:** the California DWR "SF Bay and Sacramento–San Joaquin Delta DEM for Modeling" v4.3 (2025). It is a 10 m GeoTIFF referenced to NAVD88 and covers the Golden Gate to Sacramento and Stockton. Its licence still needs to be confirmed.

**Secondary effect.** Near shore and in shallows, the current also turns earlier, often by 30–60 minutes. A simple phase lead scaled by relative depth could approximate this. It needs calibration.

**Scope.** This mainly changes **absolute travel time and Stage 2 accuracy**. It barely changes which days rank best in Stage 1, because it scales all days roughly equally. It matters most if routes hug the shallows, or once current-seeking routing within the corridor is added (deferred).

## 3. SFBOFS: prediction deviations and a current-correction overlay [high interest]
**First check, 2026-12-20 ([SFBOFS_CHECK.md](SFBOFS_CHECK.md)):** over four low-flow weeks, measured currents at Martinez-Amorco matched NOAA's predictions (0.25 kt RMS), while SFBOFS ran at about half strength there. Antioch Point and Route 160 are broken in the model. The overlay is on hold until the model has been checked against PORTS meters region by region. The model can now be read without NetCDF tools, through OPeNDAP text (`scripts/sfbofs-check.mjs`).

NOAA's San Francisco Bay Operational Forecast System (SFBOFS) is a hydrodynamic model (unstructured grid). It produces a 48-h forecast 4×/day and includes river flow, wind and the real geometry. Its domain reaches Rio Vista and Antioch. Files are NetCDF on the CORS-open bucket `s3://noaa-nos-ofs-pds/sfbofs/netcdf/YYYY/MM/DD/`:
- `fields.fNNN.nc` is about 57 MB per hour.
- `stations.forecast.nc` is about 50 MB.
- `stations.nowcast.nc` is about 6 MB.

The archive is also on the NCEI THREDDS server.

**Two uses:**
1. **Deviation analysis** (Python, developer mode).
   - Compare the SFBOFS nowcast with the NOAA harmonic predictions at the station locations, over months and seasons.
   - The result is a statistical model of prediction error: amplitude ratio and timing offset as a function of Delta outflow, season and spring/neap.
   - This calibrates the Stage 2 uncertainty, together with NOAA PORTS and USGS observations.
2. **Current-correction overlay layer.**
   - For each grid point in the corridor, fit the model current against the nearest NOAA station. That gives a transfer function: amplitude ratio, phase lag and a direction offset.
   - Ship it as a small static layer (§1).
   - The page then corrects the blended predictions in space without running a model. This captures cross-channel variation, shallows and persistent eddies from real physics.
   - Limits: the overlay is only as good as the model, and it stops at Rio Vista and Antioch. The reach to Stockton still relies on station interpolation.

**Pipeline sketch:**
- A scheduled or manual Python job (conda env `current-dev`, using xarray and netCDF4) pulls a period of `fields` files.
- It extracts velocity at corridor points or subsamples the grid, fits ratios and lags, and writes GeoJSON or JSON plus a provenance record.
- Raw NetCDF is never committed.

## 4. Eddies
These can't be predicted reliably from first principles at planning scale. Two practical routes:
- **Hand-drawn local-knowledge zones** (§1 layer) with notes, for example behind Point Blunt, south of Alcatraz, and the points in Carquinez Strait. Effects can be added optionally.
- **Persistent eddies found in the SFBOFS output** (§3), which would show up automatically in the correction overlay.

## 5. Routing with the wind, tacks and jibes
- **Wind is set relative to the route,** as an angle to the direction of travel for each segment, user-customizable per segment. There is also an optional route-wide default.
  - This lets users describe the expected conditions without any weather data.
  - A constant true-wind direction for the whole route remains an alternative input that is converted to per-segment angles.
- **Extra distance** for segments inside the no-go zone (or dead downwind) is `cos α / cos β`, where α is the angle off the wind (or off dead downwind) and β is half the tacking (or jibing) angle.
- **No time penalty per tack or jibe** (user decision).
- Since total zig-zag length doesn't depend on the number of tacks, the corridor width doesn't change the distance in this model. Width remains the bound on where the boat may be, for current sampling.
- **Stage 2 uncertainty:** vary the wind angle by ± a spread.
- **Wind-by-segment sets and tools** (2026-12-15): multiple saved wind-by-segment settings per route; populating one route's wind from another route's by interpolation along position; and a graphical tool that starts from one general wind and adjusts direction and speed per segment. Details are in [DECISIONS.md](DECISIONS.md) under "Wind by segment, planned features".

## 6. Other deferred items
- Current-seeking routing within the corridor (choosing a path through favorable current).
- Real-time and forecast data: USGS velocities via `api.waterdata.usgs.gov/ogcapi/v1` (legacy WaterServices retires around Feb 2027), SFBOFS forecast, CNRFC river forecasts.
- Weather data for post-trip analysis.
- Multi-leg trips (chains of single legs), and vessel/captain files.

## 7. Central Bay currents (saved for later, 2026-12-17)
The hold-out check in [BLEND_VALIDATION.md](BLEND_VALIDATION.md) found that currents around Treasure Island, Emeryville and the Oakland Estuary entrance don't interpolate well between stations. Decision for now: leave it.
- Later, add more stations to the network where NOAA has them; each Central Bay waypoint keeps its own station rather than a blend.
- Eddies and other odd local motions may need to be drawn by hand together (see §4), for example as zones on the route map with a note and an optional effect.

## 8. Route creator with a smoothing and refining stage (2026-12-18)
Two stages in the developer's line editor: sketch the general route, then refine it. The refining tool smooths the line, with the developer steering it while depth areas, shallows and obstructions are shown. It also compares the new line with the routes already defined and with existing reaches and segments: overlaps, near-duplicates, and where it should share a line or a reach end. Details and building blocks: DECISIONS.md, "Line editing tool".
