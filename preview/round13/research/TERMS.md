# Terms: points, lines and routes

The names the app, the data files and the docs use for the parts of a route. Agreed 2026-12-18 (see [DECISIONS.md](DECISIONS.md), round 9). In the code, `classify()` in `src/network.js` works out each point's type from the lines.

## Points

| Term | What it is | In the data today |
|---|---|---|
| **Stop** | A marina, club, anchorage or town where a trip starts or ends. No route passes through one. Explained to users as a "marina / anchorage waypoint". | Nodes with `kind` marina, club, anchorage, town or place (17). |
| **Route waypoint** | Any point on the shared lines. It ends one segment and starts the next. | Every other node (42, route ends included). |
| **Route end** | A named route waypoint that routes go between. A route is named by its two route ends ("Berkeley → Pittsburg"), whichever stop the user picks under each. | The 17 route waypoints where a stop's access segment joins the lines (`classify()`). Area names still to be agreed: see the table below. |
| **Route access waypoint** *(later)* | One of the extra points in a route access area, where an access segment curves into the route. Belongs to a route end. | Not yet. |
| **Reach end** | The end of a reach, as a small set of route waypoints (one per alternative, or shared), so alternatives don't all funnel into one point. | `reachEnds()`: 0.3 nm along each alternative from the reach's node, unless the data places it (`reaches.<id>.ends`). Used by the reach-ends page and the planner with `?joins=1`. |
| **Current station** | A NOAA current prediction station attached to a route waypoint. A reference for the current there, not a place the boat sails to. | `station` on a node. |

## Lines

| Term | What it is | In the data today |
|---|---|---|
| **Segment** | The piece of a route between two consecutive route waypoints. The wind page and the planner's wind table set wind per segment. | A network edge (the planner used to call these "legs"). |
| **Route access segment** | The line from a stop to its route end. Fixed by the stop: the user doesn't choose it. Drawn dotted. | Edges with a stop at one end (`isAccess()`). |
| **Reach** | A stretch of the route with more than one way through it. | `reaches` in the network: Red Rock, Pinole Shoal, Carquinez Strait, Port Chicago. |
| **Alternative** | One way through a reach: the ship channel (the default), a small-boat line or a near-shore line. | Edges with `reach` and `line`. |
| **Route** | Route end to route end, through its segments and one alternative per reach. The trip adds the access segments at each end. | Built by `routeLine()` and `routeFromNetwork()`. |
| **Route access area** | A planning area with its stops and the route ends where they join the route, showing how access segments join the route from either direction. | `areas` in the network: **Carquinez** (Benicia Marina at Off Benicia, Martinez Marina at Off Martinez, both on the strait route); and, as drafts since round 13, **Raccoon Strait**, **Sausalito** and **City front**. |

## Depth bands

The charted depth at low water (MLLW), in the bands of the NOAA charts. Dredged channels count at their maintained depth.

| Band | Usually |
|---|---|
| Dries | The bottom shows at low water: mud flats and marsh edges. |
| 0–6 ft | Flats, shoals and most marina entrances. |
| 6–12 ft | Shoal edges and small-boat lines outside the channels. |
| 12–18 ft | Open bay away from the channels. |
| 18–30 ft | Deep open water and channel edges. |
| 30 ft and deeper | Ship channels and the deep straits. |

Each band is set by the least charted depth of a stretch (`BINS` and `depthStats()` in `src/depths.js`). Route summaries also give the share of distance in **dredged ship channel** (ENC dredged areas) and the **least depth**. Depth for a route covers the route only; each access segment is listed apart.

User settings, in **Depth information** in the planner:
- **Boat draft**: stretches charted shallower than the draft are flagged.
- **Planning depth**: the least depth you would sail into without watching the depth sounder. Shallower stretches are flagged.
- **Avoid / Prefer / No preference** per band: routes are flagged, and the route explorer marks the **Best match**.

## Route access time

For each end of the trip there is a list of effects on its access segment:
- **Default travel time**: the access segment's length (from the stop's point, roughly the middle of the marina) at the access speed (motoring, 5 kt unless changed).
- **Current**: whether the current along the access segment counts. Greyed out where the segment is too short to meet any; for now, under 0.3 nm.
- **User-defined**: extra minutes (not negative), added on top.
- **Ignore the default for this access segment**: its travel time is left out.

## Proposed route end names (to agree)

Routes would be named by these. Today each route end is named after its waypoint.

| Route end (waypoint) | Stops that join there | Proposed area name |
|---|---|---|
| Brooklyn Basin | Fortman Marina | Alameda |
| Bay Bridge west span | South Beach Harbor | South Beach |
| Alcatraz, south (from the east); Inside the Golden Gate (from the west) | St. Francis Yacht Club | North Beach |
| Yellow Bluff (from the Golden Gate); Raccoon Strait, west (from the east) | Sausalito | Sausalito |
| Off Fort Baker | Fort Baker | Fort Baker |
| Raccoon Strait, west | San Francisco Yacht Club (Belvedere) | Belvedere |
| Off Ayala Cove | Ayala Cove (Angel Island) | Angel Island |
| Berkeley Marina channel, outer end | Berkeley Marina | Berkeley |
| Southampton Shoal | Richmond Yacht Club (Brickyard Cove) | Richmond |
| Mare Island Strait entrance | Vallejo Yacht Club | Vallejo |
| Off Benicia | Benicia Marina | Benicia |
| Off Martinez | Martinez Marina | Martinez |
| Off Pittsburg | Pittsburg | Pittsburg |
| Off Antioch Point | Antioch Point | Antioch |
| Threemile Slough | Rio Vista | Rio Vista |
| Seven Mile Slough mouth | Owl Harbor | Owl Harbor |
| Vulcan Island | Stockton Sailing Club | Stockton |

Since 2026-12-19 Benicia and Martinez join the strait route at their own waypoints (Off Benicia, Off Martinez) instead of at the two bridges, so a trip from either marina sails the strait between the bridges. The Carquinez Bridge and the Benicia Bridge stay route waypoints (the ends of the Carquinez Strait and Port Chicago reaches); the area is called **Carquinez**.
