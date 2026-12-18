# Geospatial datasets for the SF Bay / Delta boat trip planner

Research date: 2026-12-15. Area of interest (AOI): about 37.2–38.8 N, 122.8–121.2 W (Golden Gate to Sacramento and Stockton).
Primary routes: Alameda/Berkeley/Richmond to Pittsburg (Pinole Shoal, Carquinez Strait, Suisun Bay, New York Slough) and to Stockton Sailing Club (San Joaquin River / Stockton Deep Water Ship Channel).

Ways of checking:
- **Verified** means I fetched the service or page during this research, for example a live REST `query` call that returned features in the AOI.
- **Unverified** means it comes from search snippets or general knowledge only.

**CORS was verified on 2026-12-15 after the research run** with `curl` and `Origin: https://rlanzafame.github.io`. All of these returned HTTP 200 with an `Access-Control-Allow-Origin` header, so the browser can call them directly:

| Service | Header returned |
|---|---|
| ENC Direct (`encdirect.noaa.gov`) | echoes the origin |
| USACE NCF (`services7.arcgis.com`) | `*` |
| NHD (`hydro.nationalmap.gov`) | `*` |
| NOAA chart tiles (`gis.charttools.noaa.gov`) | echoes the origin, so tiles can also be used in canvas |
| NCEI DEM ImageServer (`gis.ngdc.noaa.gov`) | `*` |
| DWR ImageServer (`gis.water.ca.gov`) | echoes the origin |

The "CORS unverified" notes below and the first six "Pending requests" rows are now resolved.

**The remaining checks were run on 2026-12-16** with `curl` and a small S-57 reader. These results override the "unverified" notes further down:

| Question | Answer (verified) |
|---|---|
| ENC Direct pagination (open Q2) | `enc_harbour` layer 227: `supportsPagination: true`, `supportsAdvancedQueries: true`, maxRecordCount 1000. Use `resultOffset` to page DEPARE. |
| Delta sounding datum (open Q3) | Read from the DSPM record of 7 harbour cells, including **US5OAKHV (Stockton)**, US5OAKIS (Prisoners Pt), US5OAKIO (Antioch), US5OAKHU and US5SACAB/US5SACID (Sacramento R.). All seven: sounding datum **MLLW**, vertical datum (heights) **MHW**, depths in metres. Scale 1:12,000 in the Delta, 1:22,000 on the Sacramento. The `Sounding_Datum_area` / `Vertical_Datum_of_Data_area` layers are **empty** in the AOI: the datum lives only in each cell's header, so read it from the raw cells. |
| NCF depth units and datum (open Q4) | **Feet.** Stockton Channel reach `CESPK_SA_01_STO_10` has depthAuthorized 35 and width 400, the published 35 ft × 400 ft Stockton Deep Water Ship Channel; `areasizeuom` is "Square Foot". That matches the ENC DRVAL range 7.1–14.5 m (35 ft = 10.7 m). The datum is still assumed MLLW (consistent with the ENC). |
| DWR DEM v4.3 licence and sizes (open Q5) | CKAN API (`data.cnra.ca.gov/api/3/action/package_show?id=…`): licence **"not specified"**. Files: **`dem_bay_delta_10m_20250312.zip` 565 MB** (Bay + Delta in one), `dem_delta_10m_20250312.zip` 70 MB, south Delta 10 m 9 MB, plus 2 m tiles (Woodward Cut 0.9 MB … Yolo 550 MB). Ask DWR before redistributing derived products, or use it only at build time and publish nothing but low-resolution derived depth classes, with credit. |
| USGS 2016 10 m DEM | ScienceBase JSON (`?format=json`, no 403): one **1.38 GB ESRI ASCII grid** (`sfbaydeltadem10m2016.asc`) plus .prj/.xml; bbox −123.05…−121.02, 37.23…38.82, so it spans the whole AOI. The abstract describes a Delta DEM, so data over the Bay may be no-data: **open until a download is checked**. Superseded by DWR v4.3 anyway. |
| CUDEM 1/9″ coverage east of 122.0 W (open Q7) | `urllist8483.txt` (942 tiles): AOI tiles run as far east as the **n38x25_w122x00** tile, i.e. to **121.75 W**. That covers Suisun Bay, Pittsburg and Antioch Point. **No tiles east of 121.75 W**: Sherman Is. → Stockton is not covered, so use the DWR DEM for the Delta. |
| NHD Area near Stockton (Pending row) | The retry worked (no 504). Area polygons are returned in the −121.45…−121.25 bbox (FTYPE 460 StreamRiver, 336 CanalDitch, 364), most with no GNIS name. |
| Raw ENC download URL (open Q10) | `https://charts.noaa.gov/ENCs/<CELL>.zip` **verified** (HTTP 206 on a range request; US5OAKHV is a 40–130 kB zip containing `ENC_ROOT/<CELL>/<CELL>.000`). Bundles are listed on `ENCs.shtml`: `All_ENCs.zip`, by Coast Guard district (`11CGD_ENCs.zip` for California), and by recent updates. |
| NOAA data licence | `nauticalcharts.noaa.gov/data/data-licensing.html` (the URL exists): data acquired by Coast Survey is dedicated to the public domain under **CC0 1.0**. Data contributed by external sources may carry a licence that requires credit (CC BY). Credit "NOAA Office of Coast Survey" anyway, and keep "not for navigation". |

Still open: the BlueTopo tile-scheme GPKG (a build-time download, not run), the OSM coastline extent (Q6), ENC coverage of minor sloughs (Q8) and eHydro (Q9).

---

## Summary table

| Dataset | Use in app | Format | Coverage (Delta?) | Access / CORS | License |
|---|---|---|---|---|---|
| NOAA ENC via ENC Direct to GIS (`enc_harbour` etc.) | Depth areas (DEPARE), dredged areas (DRGARE), fairways, soundings, land area, coastline. The best single source for the **base navigable-water layer** and **shallow areas** | ArcGIS REST MapServer (query supports `f=geojson`); also GP extract to shp/gdb | **Yes**: SF Bay plus Stockton DWSC and Sacramento DWSC (verified: dredged-area names for Stockton and Sacramento channels returned) | bbox `query` verified; maxRecordCount 1000, so paginate. CORS unverified | US Gov public data; "not for navigation" disclaimer |
| NOAA ENC S-57 cells (raw) | Same content as above, offline/authoritative | S-57 `.000` in zip | Yes: cells US5OAKxx, US5SACxx, US5CA4xx etc. (verified list) | Static zip download. CORS not needed (build-time) | US Gov public data, not for navigation |
| USACE National Channel Framework (NCF) | Federal channel polygons (area/reach/quarter), centerlines, authorized/maintained depth per reach | ArcGIS Online FeatureServer (`f=geojson`, PBF) | **Yes**: 28 channel areas in AOI including Pinole Shoal, Suisun Bay Channel, New York Slough, **Stockton Channel**, **Sacramento Channel** (verified) | bbox query verified; maxRecordCount 2000. ArcGIS Online normally sends CORS headers (unverified) | No license field. USACE public data (US Gov) |
| DWR "SF Bay and Sacramento-San Joaquin Delta DEM for Modeling" v4.3 (2025) | **Bathymetry overlay** (depth for Manning scaling) | GeoTIFF in zip; 10 m Bay-Delta and Delta; 2 m local tiles | **Yes**: Golden Gate and whole Bay, plus Delta to Sacramento/American River and Stockton (verified from the extent map) | Static download (data.cnra.ca.gov to S3). Build-time | CA public data. License not shown on page (unverified, likely open) |
| USGS 2016 Bay-Delta 10 m DEM (Fregoso et al. 2017), DOI 10.5066/F7GH9G27 | Bathymetry (older predecessor of DWR v4.x) | GeoTIFF (format unverified) | Delta and Suisun Bay (Carquinez east to I-5, Knights Landing, Tracy). SF Bay itself appears not included | ScienceBase download (403 to the bot) | Public domain / CC0 |
| NOAA NCEI SF Bay 1/3 arc-sec NAVD88 Coastal DEM (2010) | Bathymetry fallback / cross-check | NetCDF; THREDDS (OPeNDAP, NCSS subset, WCS, WMS) | **No Delta**: bbox 37.32–38.48 N, 123.30–121.85 W (ends around Pittsburg/Antioch) | THREDDS subset by bbox (build-time) | Not copyrighted (NCEI), not for navigation |
| NOAA NCEI CUDEM 1/9 arc-sec topobathy tiles | Bathymetry alternative | GeoTIFF/NetCDF, 0.25 deg tiles | Bay likely yes. Delta **unverified** | coast.noaa.gov bulk directory / THREDDS | US Gov, not for navigation |
| NOAA BlueTopo (National Bathymetric Source) | Bathymetry alternative (survey-based, with uncertainty) | 3-band GeoTIFF tiles, S3 bucket, tile-scheme GPKG | Bay likely yes. Delta **unverified** | `s3://noaa-ocs-nationalbathymetry-pds/BlueTopo/` (no-sign). WMTS via nowCOAST | Public; per-survey license in RAT; acknowledge OCS |
| DWR NCRO bathymetry ImageServers | Detailed local depth (e.g., SJR at Stockton Port, Sacramento R at Rio Vista) | ArcGIS ImageServer (26 services) | Delta only, patchy | REST (exportImage/identify); CORS unverified | CA DWR public (unverified) |
| USGS NHD High Resolution (map service) | Delta slough water polygons (Area/Waterbody) | ArcGIS MapServer (`f=geojson`) | Yes, nationwide | maxRecordCount 2000. Bbox query timed out (504) in test. CORS unverified | Public domain. NHD retired (Oct 2023), now 3DHP |
| OSM water polygons / Overpass | Liberal "navigable water" union (coastline ocean plus river/water polygons) | Shapefile (osmdata) / Overpass JSON | Yes (OSM global) | Build-time download. Overpass API supports CORS (unverified) | **ODbL** (attribution plus share-alike on derived DB) |
| NOAA Chart Display Service (paper-chart style) | Basemap tiles in Leaflet | ArcGIS cached MapServer tiles / WMTS / WMS | Yes (all ENC coverage) | Tile fetch verified (PNG). CORS not needed for `<img>` tiles | US Gov; not for navigation |
| NOAA ECDIS Display Service (S-52 symbology) | Alternative chart basemap (WMS) | WMS / Esri REST export | Yes | WMS via `L.tileLayer.wms` | US Gov; not for navigation |

---

## 1. NOAA Electronic Navigational Charts (ENC)

### 1a. ENC Direct to GIS (ArcGIS REST), recommended access path

- **What:** NOAA Office of Coast Survey converts all NOAA ENC (S-57) cells into GIS layers grouped by usage band (Overview, General, Coastal, Approach, Harbor, Berthing). It is updated every Saturday night. CRS is WGS84 (EPSG:4326).
- **Provider:** NOAA Office of Coast Survey.
- **Info page:** https://www.nauticalcharts.noaa.gov/learn/encdirect/ and https://nauticalcharts.noaa.gov/data/gis-data-and-services.html
- **Services (one per usage band):**
  - Harbor: `https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_harbour/MapServer`
  - Approach: `https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_approach/MapServer`
  - Coastal: `https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_coastal/MapServer`
  - Berthing: `https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_berthing/MapServer`
  - General and Overview follow the same pattern (`enc_general`, `enc_overview`).
  - Each band also has WMS (`https://encdirect.noaa.gov/arcgis/services/encdirect/enc_harbour/MapServer/WMSServer?request=GetCapabilities&service=WMS`), KML (`.../MapServer/generateKml`) and a geoprocessing extract service (`.../encdirect/enc_gp_harbour/GPServer`) that exports shp, gdb or CAD for a drawn polygon.
  - A mirror exists at `https://gis.charttools.noaa.gov/arcgis/rest/services/encdirect/enc_harbour/MapServer` (seen in search results; unverified whether it is identical).
- **Coverage service:** `https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_coverage/MapServer` with layers 0 Overview, 1 General, 2 Coastal, 3 Approach, **4 Harbor**, 5 Berthing (Coverage_area).
- **Harbor-band layer IDs relevant to the app (verified from `enc_harbour/MapServer?f=pjson`):**

  | ID | Layer | S-57 object |
  |---|---|---|
  | 227 | Harbor.Depth_Area | DEPARE (polygon) |
  | 228 | Harbor.Dredged_Area | DRGARE (polygon) |
  | 208 | Harbor.Fairway_area | FAIRWY |
  | 233 | Harbor.Land_Area | LNDARE (polygon) |
  | 137 / 84 | CoastlineA group / Harbor.Coastline_line | COALNE |
  | 138 | Harbor.Shoreline_Construction_area | SLCONS |
  | 104 | Harbor.Depth_Contour_line | DEPCNT |
  | 103 | Harbor.Depth_Area_line | DEPARE (line) |
  | 76 | Harbor.Sounding_point | SOUNDG |
  | 156 / 33 / 99 | Obstruction area / point / line | OBSTRN |
  | 158 / 36 | Wreck area / point | WRECKS |
  | 197 | Harbor.Restricted_Area_area | RESARE |
  | 132, 133, 134, 213 | Navigation line, Recommended route centerline, Recommended track line/area | NAVLNE, RCRTCL, RECTRC |
  | 212 | Recommended_Traffic_Lane_Part_area | RCTLPT |
  | 224 | Sounding_Datum_area | SNDDAT |
  | 1–16 | Aids to navigation (buoys, beacons, lights, daymarks) | BOYLAT, BCNLAT, LIGHTS, ... |

  Layer IDs are service-specific and may change between NOAA updates. A build script should look up IDs by name from `?f=pjson`, not hard-code them. Other bands (approach, coastal) have different IDs.
- **Format / query:** `supportedQueryFormats: JSON, geoJSON`. `maxRecordCount: 1000`. Capabilities `Map,Query,Data`. Spatial reference 4326.
- **Fields on Depth_Area (227), verified:** OBJECTID, OBJL, **DRVAL1, DRVAL2** (depth range, metres, relative to the chart datum), QUASOU, SOUACC, VERDAT, INFORM, SCAMIN, SORDAT, SORIND, **DSNM** (source cell), SHAPE.AREA, SHAPE.LEN. Dredged_Area (228) adds OBJNAM (channel or reach name).
- **Verified bbox queries:**
  - `.../enc_harbour/MapServer/227/query?geometry=-122.8,37.2,-121.2,38.8&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&returnCountOnly=true&f=pjson` returned **3740 Depth_Area features** in the AOI.
  - A test near Stockton (`-121.40,37.92,-121.30,38.00`) returned DEPARE polygons from cell US5OAKHU with DRVAL1/DRVAL2 bands 0–5.4 m and 5.4–9.1 m.
  - Dredged_Area (228) in the AOI returned about 480–500 features with names including **Pinole Shoal Channel** (DRVAL1 7.7–10.6 m, SORDAT 2025-07), **Suisun Point Reach**, **Bulls Head Channel**, **New York Slough Reach** (10.1–10.4 m), **Stockton Channel** reaches (7.1–14.5 m, SORDAT 2025-02), **Sacramento Channel** reaches (8.5–10.9 m, INFORM "33 CFR 162.205"), Richmond Inner/Outer Harbor, and Oakland Inner/Outer Harbor. The count is the fetch tool's estimate; the exact number is unverified.
- **Vertical datum:** ENC soundings and depth areas are on the chart datum, **MLLW** in SF Bay. In the Delta and rivers the chart sounding datum may differ: NOAA river charts in the Delta historically use MLLW or a low-water datum. Layer 224 Sounding_Datum_area defines it per area; check it per cell (**unverified**). Depth units are metres in ENC (DRVAL fields).
- **ENC cells covering the AOI (verified via `enc_coverage/MapServer/4/query` with the AOI bbox, 94 harbor-band features):**
  - **Rescheme grid cells:** about 0.075 deg squares named `US5OAK??` for the Bay, Carquinez, Suisun and San Joaquin/Stockton (e.g., US5OAKHU, HO–HV, IO–IT, JR near the Stockton DWSC), and `US5SAC??` for the Sacramento River / Sacramento DWSC (US5SACAB, AC, BC, DC, EC, ED, FD, GD, GE, HD, HE, HF, ID, IE).
  - **Legacy-named cells also present:** US5CA16M, US5CA42M, US5CA44M, US5CA46M, US5CA47M, US5CA48M, US5CA97M, US5CA4HD, US5CA4ID, US5CA4QS, US5CA4QT, US5CA4RR, US5CA4RS, US5CA4RT.
  - Paper-chart equivalents (for reference): 18649, 18650, 18653, 18654, 18656, 18657, 18659, **18660** (SJR / Stockton DWSC, Antioch to Medford Is.), **18661** (Sacramento and San Joaquin Rivers), **18662** (Sacramento River, unverified number), **18663** (Stockton DWSC, Medford Is. to Stockton).
- **License/terms:** US Government data. "Not certified for navigation". No explicit license on the service; NOAA has a separate Data Licensing page (not read). Treat as public domain with attribution "NOAA Office of Coast Survey" (**unverified**). Some U.S. chart data is noted as currently unavailable via the REST service.
- **CORS:** unverified (see Pending requests). For browser-live use, prefer pre-built GeoJSON in the repo anyway.

### 1b. Raw ENC S-57 downloads

- **What:** The authoritative S-57 cells, distributed as one zip per cell.
- **URL pattern (unverified):** `https://charts.noaa.gov/ENCs/<CELL>.zip`, e.g. `https://charts.noaa.gov/ENCs/US5OAKHU.zip`. There are also regional or state bundles at `https://charts.noaa.gov/ENCs/ENCs.shtml` (unverified).
- **Format:** ISO 8211 S-57 `.000` plus updates. GDAL's S57 driver reads them (`ogr2ogr -f GeoJSON out.geojson US5OAKHU.000 DEPARE`). Set `OGR_S57_OPTIONS="SPLIT_MULTIPOINT=ON,ADD_SOUNDG_DEPTH=ON"` for soundings.
- **Why use it:** It avoids the 1000-record paging and service availability issues, and is reproducible. The drawback is about 94+ cells to fetch and merge, with cell-boundary seams to dissolve.

---

## 2. USACE National Channel Framework (NCF)

- **What:** Congressionally authorized federal navigation channels maintained by USACE, in three nested feature classes: Channel Area (project), Channel Reach, Channel Quarter. There is also a Channel Line layer. It is part of the USACE eHydro / eGIS enterprise database.
- **Provider:** US Army Corps of Engineers (copyrightText: "USACE Mobile District Operations Division Spatial Data Branch"). Data comes from districts CESPN (San Francisco) and CESPK (Sacramento).
- **Service (verified):** `https://services7.arcgis.com/n1YM8pTrFmm7L4hs/ArcGIS/rest/services/National_Channel_Framework/FeatureServer`

  | ID | Layer |
  |---|---|
  | 0 | ChannelLine |
  | 1 | ChannelArea (polygon) |
  | 2 | ChannelReach (polygon) |
  | 3 | ChannelQuarter (polygon) |

  - SR 4326. maxRecordCount 2000. Layer formats `JSON, geoJSON, PBF`. Operations Query, ConvertFormat, Create Replica.
- **Mirrors:** `https://geo.dot.gov/server/rest/services/Hosted/NCF_Channel_Reach/FeatureServer/0` (USDOT, reach only). Also NOAA/MarineCadastre `https://coast.noaa.gov/arcgis/rest/services/Hosted/NavigationChannels/FeatureServer` and a CA CNRA mirror `https://gis.cnra.ca.gov/arcgis/rest/services/Ocean/CSMW_USACE_Navigation_Channels/MapServer/0`. The mirrors are unverified for currency.
- **Coverage, verified:** A ChannelArea bbox query of the AOI returned **28 areas**:
  - San Francisco Mainship (Bar channel), Pinole Shoal Channel, Suisun Bay Channel, New York Slough, **Stockton Channel (CESPK)**, **Sacramento Channel (CESPK)**
  - Richmond Inner and Outer Harbor, West Richmond Channel, Oakland Inner and Outer Harbor, Berkeley Marina, Alameda Naval Air, Brooklyn Basin, San Leandro Marina, Islais Creek, Northship Channel
  - Richardson Bay/Marinship, San Rafael River, San Rafael ATF, Larkspur, Petaluma River and Petaluma River ATF, Napa River, Mare Island Strait, Suisun Slough Channel, Redwood City Harbor, San Bruno Shoal

  ChannelReach count in the AOI is **119**. There is no feature named "Baldwin": the John F. Baldwin Ship Channel reaches appear under their component names (Pinole Shoal, Suisun Bay, New York Slough, Stockton Channel). Note that the Bay "Stockton Channel" search also matched an unrelated "Stockton Harbor" in Maine (CENAE), so filter by district or bbox.
- **Attributes (ChannelReach, verified):**
  - `channelreachidpk` (e.g. `CESPK_SA_01_STO_10`), `sdsfeaturename`, `sdsfeaturedescription` ("REACH 10")
  - **`depthauthorized`, `depthmaintained`** (feet, e.g. 35 for the Stockton Channel). The unit is inferred from the USACE convention and the feet-based source projection, so **unverified**.
  - `widthfrom`/`widthto` (ft), `mileagestart`/`mileageend`, `usacedistrictcode`, `dateuploaded`
  - ChannelArea has **no** depth fields.
- **GeoJSON verified:** `.../FeatureServer/1/query?where=sdsfeaturename='Pinole Shoal Channel'&outFields=sdsfeaturename&geometryPrecision=5&f=geojson` returned a valid FeatureCollection (one Polygon, 25 vertices; ring is clockwise).
- **Vertical datum:** Authorized depths are relative to MLLW (USACE Pacific convention, **unverified** for the Delta reaches).
- **License:** No license or terms field on the service. US Government work, generally public domain (**unverified**).
- **CORS:** ArcGIS Online hosted feature services (`servicesN.arcgis.com`) normally return `Access-Control-Allow-Origin: *`. **Unverified** here.
- **Related:** USACE eHydro hydrographic surveys (channel condition surveys with depth soundings/TINs) are distributed per survey via eHydro. Service URL not researched (see Open questions).

---

## 3. Bathymetry / DEMs

### 3a. DWR "San Francisco Bay and Sacramento-San Joaquin Delta DEM for Modeling", Version 4.3 (March 2025), recommended

- **Provider:** California Department of Water Resources (Bay-Delta Office / modeling support). Contact listed: sophie.munger@water.ca.gov.
- **Catalog:** https://catalog.data.gov/dataset/san-francisco-bay-and-sacramento-san-joaquin-delta-dem-for-modeling-version-4-3 . The source portal is data.cnra.ca.gov (dataset id `f902e012-7d8d-429c-8a1a-2bf5b4312532`), which returned 403 to the bot.
- **CRS / datum:** NAD83 UTM Zone 10N (m). **Vertical NAVD88, metres.** Values are elevation (negative is below datum), topo and bathy merged.
- **Resolution:** 10 m (Bay-Delta, Delta and South Delta tiles); 2 m for local Delta tiles.
- **Coverage (verified from the "Extent of the available 10m DEMs" map):**
  - The **Bay-Delta 10 m** extent is a rectangle covering the open coast, Golden Gate, all of SF, San Pablo and Suisun Bays, and Carquinez.
  - The **Delta 10 m** extent covers the legal Delta, from Suisun/Montezuma to **Sacramento and the American River**, the Yolo Bypass, and south past **Stockton** to Tracy/Vernalis.
  - Together they cover all of our routes.
- **Key downloads** (base `https://data.cnra.ca.gov/dataset/f902e012-7d8d-429c-8a1a-2bf5b4312532/resource/`, which redirects to a signed S3 URL):
  - `9f931e1a-b009-4e91-bde1-795e36536922/download/dem_bay_delta_10m_20250312.zip`: **Bay-Delta 10 m** (GeoTIFF)
  - `d10040a8-4880-4f0e-90e7-86f57556bd9d/download/dem_delta_10m_20250312.zip`: **Delta 10 m**
  - `87c8e7a6-ef25-451b-b2e7-7693f559d008/download/dem_south_delta_10m_20231115.zip`: South Delta 10 m
  - `31dde18e-a8a3-4a1c-adc3-708ed20c0697/download/data_source_20250311.zip`: source-polygon shapefiles (survey source and date per area)
  - 2 m tiles (selected): `dem_sac_rvr_decker_isl_2m_20150914`, `dem_omr_sjr_2m_20200625`, `dem_san_joaquin_bradford_2m_20151204_clip`, `dem_turner_cut_2m_20120907`, `dem_north_delta_2m_20201130`, `dem_montezuma_sl_2m_20210831`, `dem_false_rvr_piper_sl_fisherman_cut_2m_20171109`, `dem_south_delta_2m_*`, `dem_calaveras_rvr_2m_20120902`, `dem_columbia_cut_2m_20120911`, `dem_railroad_cut_2m_20250311`, `dem_woodward_cut_2m_20250311`, `dem_yolo_2m_20200505`
  - The extent image is `7bb5136a-7e79-49c0-9c52-b43d3f903e73/download/dem_extent_10m.jpg`.
- **Sizes:** not shown. Likely hundreds of MB per 10 m zip (**unverified**).
- **License:** not stated on the catalog page (**unverified**). CA open-data portal datasets are typically public; confirm before redistributing derived products.
- **Lineage:** Bay portion based on the USGS EROS 2 m Bay DEM (2013); Delta from DWR/USGS multibeam and single-beam surveys. A technical report (2024 draft) is "available upon request". Older versions 4.1 and 4.2 are marked superseded.

### 3b. USGS 2016 San Francisco Bay-Delta bathymetric/topographic DEM (10 m)

- **Citation:** Fregoso, T.A., Wang, R-F., Ateljevich, E., Jaffe, B.E., 2017, DOI **10.5066/F7GH9G27**; methods in USGS OFR 2017-1067 (https://pubs.usgs.gov/publication/ofr20171067, PDF https://pubs.usgs.gov/of/2017/1067/ofr20171067.pdf).
- **Pages:** https://www.usgs.gov/data/san-francisco-bay-delta-bathymetrictopographic-digital-elevation-model-dem-2016-sf-bay-delta ; ScienceBase https://www.sciencebase.gov/catalog/item/58599681e4b01224f329b484 (403 to the bot) ; metadata https://cmgds.marine.usgs.gov/catalog/pcmsc/DataReleases/ScienceBase/DR_F7GH9G27/SFBayDeltaDEM10m2016.html (403 to the bot).
- **Coverage:** "Suisun Bay in its entirety, from the Carquinez Strait on the west to I-5 on the east; north along the Yolo Bypass and Sacramento River to Knights Landing, northeast along the American River to Nimbus Dam, south to Tracy". This covers the Delta, Stockton and Sacramento, but **not central SF Bay** (the companion Bay DEM is separate).
- **Datum:** NAVD88 (keywords). The page text also mentions NGVD29 conversion history.
- **License:** CC0 1.0 / public domain.
- **Status:** Superseded in practice by the DWR v4.x series (3a), which incorporates it.

### 3c. NOAA NCEI San Francisco Bay 1/3 arc-second Coastal DEM (2010)

- **NAVD88 version metadata:** https://www.ncei.noaa.gov/metadata/geoportal/rest/metadata/item/gov.noaa.ngdc.mgg.dem:741/html . MHW version: `gov.noaa.ngdc.mgg.dem:417` (DOI 10.25923/9s30-ww02).
- **Bbox:** N 38.48, S 37.32, E **-121.85**, W -123.30. It **does not reach the Delta** (stops around Antioch/Pittsburg).
- **Resolution / format:** 1/3 arc-sec (~10 m) in the Bay, 1 arc-sec offshore. NetCDF4 Classic, WGS84.
- **Downloads and services:**
  - File: https://www.ngdc.noaa.gov/thredds/fileServer/regional/san_francisco_13_navd88_2010.nc
  - NCSS subset (bbox): https://www.ngdc.noaa.gov/thredds/ncss/regional/san_francisco_13_navd88_2010.nc/dataset.html
  - OPeNDAP: https://www.ngdc.noaa.gov/thredds/dodsC/regional/san_francisco_13_navd88_2010.nc.html
  - WCS / WMS: `https://www.ngdc.noaa.gov/thredds/wcs/regional/san_francisco_13_navd88_2010.nc?service=WCS&version=1.0.0&request=GetCapabilities`, `.../thredds/wms/...`
- **Data dates:** 1922–2009 sources; published 2010-07-20.
- **License:** not subject to US copyright. Not for navigation.

### 3d. NOAA NCEI CUDEM (Continuously Updated DEM), 1/9 arc-second topobathy tiles

- **Metadata:** https://www.ncei.noaa.gov/metadata/geoportal/rest/metadata/item/gov.noaa.ngdc.mgg.dem:199919/html (DOI 10.25921/ds9v-ky35).
- **Specs:** NAVD88 metres; NAD83 geographic; 0.25 deg tiles; GeoTIFF and NetCDF.
- **Access:**
  - Bulk: https://coast.noaa.gov/htdata/raster2/elevation/NCEI_ninth_Topobathy_2014_8483/
  - THREDDS: https://www.ngdc.noaa.gov/thredds/catalog/tiles/catalog.html
  - Data Viewer: https://coast.noaa.gov/dataviewer/#/lidar/search/where:id=8483
- **Coverage of AOI:** A Bay-area tile name (`ncei19_n38x25_w122x25_2022v1`) appeared in search snippets. **Delta coverage (east of ~122.0 W) is unverified**; the STAC listing URL returned 404.
- **Global mosaic ImageServer:** `https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic/ImageServer` (F32 elevations; supports `exportImage`/`identify`; mosaic of NCEI DEMs). Useful for live point queries if CORS allows (**unverified**).

### 3e. NOAA BlueTopo (National Bathymetric Source)

- **Pages:** https://nauticalcharts.noaa.gov/data/bluetopo.html, specs at https://nauticalcharts.noaa.gov/data/bluetopo_specs.html
- **Format:** 3-layer GeoTIFF (elevation, uncertainty, contributor plus raster attribute table), NaN nodata. **NAVD88** (explicitly "not on a navigational vertical datum").
- **Access:**
  - S3 `s3://noaa-ocs-nationalbathymetry-pds/BlueTopo/` (no-sign-request), browse at https://noaa-ocs-nationalbathymetry-pds.s3.amazonaws.com/index.html#BlueTopo/
  - Tile scheme GeoPackage in the same bucket
  - Python client `noaabathymetry` (https://pypi.org/project/noaabathymetry/, https://github.com/noaa-ocs-hydrography/BlueTopo)
  - WMTS view via nowCOAST `nowcoast.noaa.gov/geoserver/gwc/service/wmts`
- **Updates:** weekly to monthly.
- **Coverage of SF Bay / Delta:** **unverified**. Check the tile-scheme GPKG.
- **Terms:** as-is; acknowledge "NOAA Office of Coast Survey BlueTopo"; per-survey licences recorded in the attribute table.

### 3f. NOAA BAG surveys

- Individual NOS hydrographic surveys (BAG) are available from NCEI's Bathymetric Data Viewer (https://www.ncei.noaa.gov/maps/bathymetry/, **unverified URL**). BlueTopo (3e) is effectively the curated mosaic of these, so BlueTopo is preferred over raw BAGs.

### 3g. DWR North Central Region Office (NCRO) bathymetry ImageServers

- **Folder:** `https://gis.water.ca.gov/arcgisimg/rest/services/Bathymetry` (verified 26 ImageServer services). Examples:
  - `Bathy_NCRO_20240605_SanJoaquinRvr_at_StocktonPort`
  - `Bathy_NCRO_20250318_SanJoaquinRiver`
  - `Bathy_NCRO_20240201_SacramentoRvr_at_RioVista`
  - `Bathy_NCRO_20240311_GrizzlyBay`
  - `Bathy_NCRO_20230208_SacramentoRiver`
  - `Bathy_NCRO_20241203_OldRiver`
  - `Bathy_NCRO_20240213_CacheSlough`
- **Datum:** metadata snippets show NAVD88 (Geoid18), US survey feet, at least for some services (**verify per service**).
- **Related:**
  - `https://gis.water.ca.gov/arcgisimg/rest/services/elevation/SFBay_Delta_Zone2_Hydroflattened_2025_LIDAR/ImageServer` is lidar and hydro-flattened, so it is **not** bathymetry, but useful for land/levee masks.
  - `.../elevation/SacDelta_LiDAR_DEM_2007/ImageServer`
- **Use:** Optional high-resolution refinement near Stockton and Rio Vista. It is patchy, so not a base layer.

### 3h. DWR CSDP bathymetry (Cross-Section Development Program)

- Point and cross-section bathymetry used for DSM2: "CSDP Bathymetry Files version 2025-05-28" on catalog.data.gov / data.cnra.ca.gov. Also "Bay-Delta SCHISM Processed Bathymetry" (catalog.data.gov). Not investigated in detail; the DEM in 3a already integrates these surveys (**unverified**).

---

## 4. Water polygons

### 4a. OpenStreetMap

- **Water polygons (ocean, from `natural=coastline`):** https://osmdata.openstreetmap.de/data/water-polygons.html
  - Shapefile, split, in EPSG:4326 (`water-polygons-split-4326.zip`) or 3857 (`water-polygons-split-3857.zip`); also a simplified 3857 version for z0–9. Large global download (size not stated; roughly 0.5–1 GB unzipped, **unverified**).
  - Contains only ocean/sea, **not** inland water. In OSM the coastline is drawn around SF Bay. How far up into Carquinez, Suisun and the Delta the coastline extends is **unverified**: rivers above some point are mapped as `natural=water` + `water=river` polygons instead.
- **Inland water via Overpass API:** e.g. `https://overpass-api.de/api/interpreter` with a query for `natural=water`, `waterway=riverbank` (legacy), and `water=river|canal|lake` in the AOI bbox `(37.2,-122.8,38.8,-121.2)`. Delta sloughs are generally well mapped as polygons (**unverified** for completeness).
- **License:** ODbL 1.0. Requires attribution ("© OpenStreetMap contributors"). Derived databases distributed publicly must be ODbL (share-alike), which affects committed GeoJSON derived from OSM.

### 4b. USGS National Hydrography Dataset (NHD High Resolution) / 3DHP

- **Map service (verified layer list):** `https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer`
  - Large-scale layers: **6 Flowline – Large Scale**, **9 Area – Large Scale** (StreamRiver polygons for wide rivers and sloughs), **12 Waterbody – Large Scale** (lakes, ponds, estuary).
  - Formats `JSON, geoJSON, PBF`; maxRecordCount 2000; Map, Query, Data.
  - A bbox query near Stockton returned **HTTP 504** in testing (service may be slow; retry or use downloads).
- **Successor:** 3DHP `https://hydro.nationalmap.gov/arcgis/rest/services/3DHP_all/MapServer` (refreshed 2025-09). NHD itself was retired from maintenance on 2023-10-01 but remains available. NHDPlus HR National Release 2 came out in Feb 2025.
- **Downloads:** per-HUC4 FileGDB/Shapefile via The National Map Downloader (https://apps.nationalmap.gov/downloader/). HUC4 **1804** (San Joaquin) and **1802** (Sacramento), and **1805** (SF Bay) cover the AOI (HUC codes **unverified**).
- **License:** public domain (USGS).
- **Use:** A good, liberal "where water is" mask for Delta sloughs. NHD Area/Waterbody polygons include non-navigable water, so intersect them with ENC or apply a minimum-width filter.

---

## 5. Chart basemap tile services (Leaflet)

### 5a. NOAA Chart Display Service (NCDS, traditional paper-chart symbology), recommended basemap

- **Cached ArcGIS tile service (verified):** `https://gis.charttools.noaa.gov/arcgis/rest/services/MarineChart_Services/NOAACharts/MapServer`
  - 256 px PNG, Web Mercator (102100/3857), standard origin, **LOD 0–16 where LOD 0 = standard zoom 2**.
  - So in Leaflet use `zoomOffset: -2`, `minZoom: 2`, `maxNativeZoom: 18`. Verified: `.../MapServer/tile/8/395/163` returned the Golden Gate tile, which is standard z10 x163 y395.

  ```js
  L.tileLayer('https://gis.charttools.noaa.gov/arcgis/rest/services/MarineChart_Services/NOAACharts/MapServer/tile/{z}/{y}/{x}',
    { zoomOffset: -2, minZoom: 2, maxNativeZoom: 18, maxZoom: 19,
      attribution: 'NOAA Office of Coast Survey — not for navigation' });
  ```

- **WMTS (verified):** capabilities at `https://gis.charttools.noaa.gov/arcgis/rest/services/MarineChart_Services/NOAACharts/MapServer/WMTS`.
  - Layer `MarineChart_Services_NOAACharts`, style `default`, TileMatrixSets `default028mm` (0–16) and `GoogleMapsCompatible` (0–18).
  - Template: `.../WMTS/tile/1.0.0/MarineChart_Services_NOAACharts/{Style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.png`.
  - Verified that `default028mm/8/395/163.png` works. **The `GoogleMapsCompatible/10/395/163.png` request returned HTTP 400**, so use `default028mm` with zoomOffset -2, or the MapServer `/tile/` path.
- **Dynamic / WMS variants:**
  - `https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/MapServer`
  - `.../MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/WMSServer`
- **Offline:** MBTiles per region at https://distribution.charts.noaa.gov/ncds/index.html.
- **Terms:** Updated weekly. `exportTilesAllowed: false` (no bulk export via the API; use MBTiles for offline). No copyright text or AccessConstraints in capabilities. Not for navigation.
- **CORS:** not needed for `<img>` tile loading. Needed only if drawing tiles to canvas (**unverified**).

### 5b. NOAA ECDIS Display Service (IHO S-52 symbology)

- REST: `https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/ENCOnline/MapServer/exts/MaritimeChartService/MapServer`
- WMS: `https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/ENCOnline/MapServer/exts/MaritimeChartService/WMSServer` (use with `L.tileLayer.wms`; layer names from GetCapabilities, not checked).

### 5c. Other basemap or overlay options (unverified)

- **ENC Direct WMS** per band (section 1a) gives raw ENC layers styled by NOAA.
- **OpenSeaMap seamark overlay:** `https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png` (CC BY-SA, OSM-based). URL and terms are unverified.
- **NOAA RNC (raster chart) tile service:** NOAA ended raster chart production (2024–2025 sunset). The old `tileservice.charts.noaa.gov` RNC tiles should be assumed **retired** (**unverified**). Use NCDS (5a) instead.

---

## Recommended approach

### Base layer: "navigable water / channel limits" (liberal)

1. **Primary:** NOAA ENC **Depth_Area (DEPARE)** plus **Dredged_Area (DRGARE)** polygons from ENC Direct `enc_harbour`. Fall back to `enc_approach` and then `enc_coastal` where harbor coverage is missing. Union all DEPARE polygons, regardless of DRVAL1, into the navigable-water mask. DEPARE polygons with DRVAL1 < 0 are drying areas: keep them as a separate "drying" class. This gives a chart-consistent water boundary from the Golden Gate to the Stockton and Sacramento turning basins.
2. **Augment** with NHD HR Area (9) / Waterbody (12), or OSM water polygons, for Delta sloughs not charted in ENC (many minor sloughs have no ENC DEPARE). Tag these features `source=nhd|osm, charted=false` so the UI can show them as "uncharted water".
3. **Overlay:** USACE NCF ChannelArea/ChannelReach as the "federal channel" layer, with `depthauthorized`/`depthmaintained` per reach. ENC Fairway (208) is also useful.

### Bathymetry overlay (for Manning u ∝ h^(2/3))

- Use **DWR DEM v4.3**: `dem_bay_delta_10m_20250312` for the Bay and `dem_delta_10m_20250312` for the Delta, with the Delta tile taking precedence where they overlap. This is the only single source found that covers the whole AOI at ~10 m.
- Elevations are **NAVD88 metres** (bed elevation, negative below datum).
- Water depth h = water-surface elevation (NAVD88) − bed elevation. Tide predictions and gauges (NOAA CO-OPS, CDEC) can be expressed in NAVD88 using station datum sheets. For a static "depth at MLLW" shading, convert using NOAA VDatum or per-station MLLW–NAVD88 offsets: roughly 0 to +0.3 m in the Bay and larger in the Delta (**unverified; compute per station**).
- Cross-check against ENC DEPARE/soundings (MLLW) in the main channels.
- For shallow-area warnings, ENC DEPARE bands (e.g. DRVAL2 ≤ 1.8 m / 6 ft) are simpler and chart-consistent. The DEM gives continuous h for current scaling.

### Python build script outline (developer mode, conda env per CLAUDE.md)

- **Environment:** conda-forge `python geopandas shapely pyproj rasterio requests gdal`.
- **`fetch_arcgis(layer_url, bbox, where='1=1')`:**
  - Loop `query` with `geometry=<bbox>&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=...&outSR=4326&f=geojson&resultOffset=N&resultRecordCount=1000` until `exceededTransferLimit` is false.
  - Check `supportsPagination` in the layer JSON. If it is absent, page by OBJECTID ranges (`returnIdsOnly=true`, then `objectIds=` batches).
  - Resolve layer IDs by **name** from `MapServer?f=pjson`.
- **ENC:** fetch 227, 228, 208, 233 (and optionally 76 soundings, 156/158 obstructions/wrecks) from `enc_harbour`, then approach/coastal for gaps.
  - Dissolve across cell seams (`unary_union` per DRVAL class).
  - Clip to AOI.
  - Simplify with `simplify(tolerance≈5e-5 deg ≈ 5 m, preserve_topology=True)`.
  - Round coordinates to 5–6 decimals.
  - Write `layers/navigable_water.geojson`, `layers/depth_areas.geojson` (properties `drval1`, `drval2`), and `layers/dredged_channels.geojson` (properties `name`, `drval1`, `sordat`).
- **NCF:** fetch layers 1 and 2 by bbox, filtered to `usacedistrictcode IN ('CESPN','CESPK')`. Keep `sdsfeaturename`, `depthauthorized`, `depthmaintained`, `widthfrom` and `widthto`. Write `layers/federal_channels.geojson`.
- **DEM:**
  - Download the DWR zips (cache them outside the repo) and open them with rasterio.
  - Mask the DEM to the navigable-water polygon (`rasterio.mask`).
  - Then either (a) resample to ~50–100 m and polygonize depth classes with `rasterio.features.shapes` into `layers/depth_bands.geojson`, or (b) sample to a coarse point grid or route-corridor points with `h` (m, NAVD88) for the current-scaling model.
  - Keep the GeoJSON size reasonable (target < 2–5 MB per layer). Consider TopoJSON or quantization if it is too large.
- **Provenance:** record source URL, retrieval date, ENC cell edition (DSNM/SORDAT), and licence in each GeoJSON's top-level `metadata` and in a `layers/SOURCES.md`.
- **Browser-live fetches:** limit these to small, CORS-safe queries (e.g. NCF reach info on click). Load everything else from repo GeoJSON.

---

## In use: ENC shoreline and land check (round 5, 2026-12-17)

`scripts/fetch-enc.mjs` downloads these ENC Direct layers into a cache outside the repo:

| Content | Harbour (`enc_harbour`) | Approach (`enc_approach`) |
|---|---|---|
| Land_Area | 233 | 238 |
| Coastline | 84 | 88 |
| Shoreline_Construction, line | 85 | 89 |
| Shoreline_Construction, area | 138 | 143 |
| Coverage | `enc_coverage` 4 | `enc_coverage` 3 |

It also fetches aids and lights (harbour 1, 6, 11) and land regions (234), used to place nodes. Harbour scale is used where harbour coverage exists, approach scale elsewhere.

`scripts/build-shoreline.mjs` writes two files:
- `data/shoreline.json`: coast, structures, and submerged structures (WATLEV 3), at 5 m detail;
- `data/shoreline-coarse.json`: the outline of the ~25 m land grid, at 40 m detail.

`scripts/check-land.mjs` uses the same grid.

Notes:
- **harbour/85 (shoreline construction lines) returns empty GeoJSON pages.** The fetch falls back to `returnIdsOnly`, then `f=json` in batches of 200 object ids.
- **Submerged ruins count as barriers.** That includes the outer Berkeley Pier, which is drawn as an area with WATLEV 3.
- **Closed rings (pier areas, small islands) collapsed to points** before a simplifier fix on 2026-12-17. Rebuild if an older file is around.
- **Straight lines in the coarse outline are mostly real.** Delta canals, levees and tract edges are straight; for example, Grant Line Canal runs between Union Island and El Pescadero. Edges facing uncharted cells, and edges lying exactly on the harbour/approach chart border, are left out.

## Open questions

1. CORS headers for `encdirect.noaa.gov`, `services7.arcgis.com`, `hydro.nationalmap.gov`, `gis.water.ca.gov`, `gis.ngdc.noaa.gov`, `gis.charttools.noaa.gov` (all unverified).
2. Does `enc_harbour` support `resultOffset` pagination (`supportsPagination`)? DEPARE has 3740 features in the AOI against a maxRecordCount of 1000.
3. Sounding datum for Delta ENC cells (US5OAK east of Antioch, US5SAC): MLLW or another low-water datum? Check layer 224 Sounding_Datum_area / S-57 DSID records.
4. Confirm NCF depth units (feet assumed) and datum (MLLW assumed).
5. DWR DEM v4.3 licence statement and file sizes. Also whether the Bay-Delta 10 m tile already includes the Delta (the map suggests the "Bay Delta 10m" outline includes the Delta polygon as well).
6. How far up the Bay and Delta the OSM `natural=coastline` extends, which affects whether the osmdata water polygons alone cover Suisun Bay and the rivers.
7. CUDEM 1/9 arc-sec and BlueTopo coverage east of 122.0 W (Delta).
8. Whether ENC DEPARE covers minor Delta sloughs (e.g., around Stockton Sailing Club / Fourteen Mile Slough area). If not, NHD/OSM must fill them.
9. USACE eHydro survey service URL (channel condition surveys) for recent channel depths. Not researched.
10. Exact raw ENC download URL pattern (`https://charts.noaa.gov/ENCs/<CELL>.zip`) is unverified.

## Pending requests

These were not executed because the task's tool rules disallowed them (curl/HEAD with headers) or because the fetch failed. **All rows except the BlueTopo download were run on 2026-12-16; see the results table at the top.**

| Tool | URL / command | Purpose |
|---|---|---|
| Bash curl | `curl -sI -H "Origin: https://example.github.io" "https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_harbour/MapServer/227/query?where=1=1&resultRecordCount=1&f=geojson"` | Check `Access-Control-Allow-Origin` for ENC Direct |
| Bash curl | `curl -sI -H "Origin: https://example.github.io" "https://services7.arcgis.com/n1YM8pTrFmm7L4hs/ArcGIS/rest/services/National_Channel_Framework/FeatureServer/1/query?where=1=1&resultRecordCount=1&f=geojson"` | CORS for USACE NCF |
| Bash curl | `curl -sI -H "Origin: https://example.github.io" "https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/9/query?where=1=1&resultRecordCount=1&f=geojson"` | CORS for NHD |
| Bash curl | `curl -sI -H "Origin: https://example.github.io" "https://gis.charttools.noaa.gov/arcgis/rest/services/MarineChart_Services/NOAACharts/MapServer/tile/8/395/163"` | CORS for chart tiles (canvas use) |
| Bash curl | `curl -sI -H "Origin: https://example.github.io" "https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic/ImageServer?f=json"` | CORS for NCEI DEM mosaic |
| Bash curl | `curl -sI -H "Origin: https://example.github.io" "https://gis.water.ca.gov/arcgisimg/rest/services/Bathymetry/Bathy_NCRO_20240605_SanJoaquinRvr_at_StocktonPort/ImageServer?f=json"` | CORS for DWR ImageServer |
| WebFetch | `https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_harbour/MapServer/227?f=pjson` | Check `supportsPagination`, `advancedQueryCapabilities` |
| WebFetch | `https://encdirect.noaa.gov/arcgis/rest/services/encdirect/enc_harbour/MapServer/224/query?geometry=-122.8,37.2,-121.2,38.8&geometryType=esriGeometryEnvelope&inSR=4326&outFields=*&returnGeometry=false&f=pjson` | Sounding datum per area (VERDAT) |
| WebFetch (failed 504) | `https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/9/query?geometry=-121.45,37.9,-121.25,38.05&geometryType=esriGeometryEnvelope&inSR=4326&outFields=*&returnGeometry=false&resultRecordCount=5&f=pjson` | Confirm NHD Area polygons for Delta near Stockton; retry |
| WebFetch (403) | `https://www.sciencebase.gov/catalog/item/58599681e4b01224f329b484` and `https://cmgds.marine.usgs.gov/catalog/pcmsc/DataReleases/ScienceBase/DR_F7GH9G27/SFBayDeltaDEM10m2016.html` | USGS 2016 DEM file list, sizes, exact bbox |
| WebFetch (403) | `https://data.cnra.ca.gov/dataset/san-francisco-bay-and-sacramento-san-joaquin-delta-dem-for-modeling-version-4-3` | DWR DEM licence and file sizes |
| WebFetch (404) | `https://coast.noaa.gov/htdata/raster2/elevation/NCEI_ninth_Topobathy_2014_8483/` (directory listing) | CUDEM tiles east of 122 W |
| Download (later, build time) | `s3://noaa-ocs-nationalbathymetry-pds/BlueTopo/` tile scheme GPKG | BlueTopo coverage of SF Bay / Delta |
| WebFetch | `https://charts.noaa.gov/ENCs/ENCs.shtml` | Confirm raw ENC download URL pattern and licence text |
| WebFetch | `https://nauticalcharts.noaa.gov/data/data-licensing.html` (URL unverified) | NOAA ENC data licensing statement |
