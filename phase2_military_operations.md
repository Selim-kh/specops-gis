# SPECOPS GIS — Direct Action Mission Planner: Feature Guide

A Windows desktop mission-planning GIS with a synchronized 2D map (OpenLayers) and
3D globe (CesiumJS), packaged with Tauri. This guide describes what the app does
today. For setup and build commands, see [README.md](README.md).

---

## 1. Marker catalog (7 categories)

Every object on the map is a `TacticalMarker` (`src/app/core/models/military.model.ts`)
from one of seven categories. Each has its own sidebar section with a catalog of
types; click a type, then click the map to place it.

| Category | Examples |
|---|---|
| Units & Personnel | Squad, Team, Individual Unit, Patrol, Specialist Team, Reinforcement Group |
| Vehicles & Transport | Transport, Utility, Armored, Civilian, Logistics, Emergency, Disabled |
| Positions & Infrastructure | Checkpoint, Roadblock, Compound, Observation Point, Comms Facility |
| Hazards & Incidents | Suspected / Confirmed Explosive, UXO, CBRN, Road Obstruction, Fire |
| Objectives & Areas | Primary / Secondary Objective, AOI, Zone Boundary, Rendezvous, Evacuation |
| Medical, Civilian & Safety | Aid Point, Medical Facility, Civilian Group, Shelter, Safety Perimeter |
| Logistics & Support | Supply Point, Repair, Fuel, Power, Comms Equipment, Storage |

The catalog holds 164 types. **Find a marker type** (top of the sidebar) searches
all of them, and the inspector's icon picker can give any marker one of 161 icons in
8 groups (units, weapons, vehicles, aircraft, maritime, structures, hazards,
logistics).

Each marker also has a **faction** (Friendly, Hostile, Unknown, Neutral, Hazard,
Objective, Medical), a **verification state** (`?` unverified, `!` reported,
`✓` confirmed, `✕` resolved), an editable description and source, and an
activity timeline that records every change.

## 2. Symbology

Two modes, switched under **Drawing Tools → Display Options → Symbology** or the
**View** menu:

- **Tactical** (default): custom SVG icons. Faction is shown by outer shape *and*
  colour (shield, diamond, square, circle, triangle, star, cross), so status is
  never colour-only; the verification state is a corner badge.
- **MIL-STD-2525C**: units and equipment are drawn as NATO symbols with
  [milsymbol](https://github.com/spatialillusions/milsymbol). The SIDC is built from
  the marker type (`STANDARD_SIDC_BY_TYPE`), its faction (affiliation), its unit
  composition (echelon), and its verification (unverified/reported markers get the
  dashed "anticipated" frame). Hazards, objectives and areas have no 2525C unit
  symbol, so they keep their tactical icons.

## 3. Units, movement roadmaps and simulation

- **Quick deploy** (subbar): Friendly Squad, Lone Operator, Enemy Squad, Enemy
  Sentry. Each puts the map in placement mode.
- **Custom Builder** (subbar): a form for faction, unit type (squad / solo /
  sniper / sentry), name, callsign, leader, headcount, weapons, movement mode and
  speed. The unit appears at the centre of the current view.
- **Roadmaps**: select a unit, click **Plot Roadmap on Map** in the inspector,
  then click waypoints on the 2D map; double-click or **Done** to finish. Movement
  mode (Stalk 1.5, Patrol 4, Rush 10, Convoy 30 km/h) sets the route speed.
  Distances and durations are always recomputed from the coordinates.
- **Simulation**: **Play** runs every roadmap on one shared mission clock
  (`T+MM:SS / total`). Units move at their planned speeds, so faster routes
  finish first; a solid trail shows the distance covered. Use the scrubber to
  jump, and the speed menu (30×–600× real time) to change pace. Units can only be
  dragged at T+0.

## 4. 2D map and 3D globe

- **2D**: zoom / north / fit controls, hover cards, drag-and-drop import, and a
  dock of drawing tools (Select, Point, Line, Freehand, Circle, Polygon, Text,
  Measure, LOS, Viewshed).
- **3D**: the same markers, as **3D models** (54 low-poly kinds: tanks, APCs,
  trucks, helicopters, jets, UAVs, boats, buildings, towers, tents, crates…)
  painted in the faction colour, or as flat icons (**Display Options → 3D
  Objects**). Aircraft fly at altitude with a tether to the ground. Routes,
  extruded threat polygons, blast-zone ellipsoids and LZ rings follow the ground.
- **3D terrain**: **Display Options → 3D Terrain → Relief** uses real elevation
  (AWS Terrain Tiles, no key needed) with shaded relief draped on top; **Flat**
  is a smooth globe.
- **Camera sync**: switching 2D ↔ 3D keeps the same centre and scale (and the
  3D tilt and heading). The inspector's **Center** button flies whichever view is
  open to the selected marker.
- **Clustering**: at zoom 11 and below, nearby point markers merge into numbered
  circles in the faction colour (dashed when factions mix). Click one to zoom in.
  Toggle under **Display Options → Clustering**.

### Layers and basemaps

The **Layers** sidebar section and the basemap button on the 2D map drive both
views:

- **Basemaps**: Tactical Dark, Satellite, Topographic, Street (OSM), Light, plus
  any offline maps, with an opacity slider.
- **Overlays**: MGRS or lat/lon grid, hillshade relief (blended into the map),
  range rings, terrain-analysis results, each with its own opacity.
- **Offline maps** (desktop app): **+ MBTiles** or **+ Tile folder** adds a raster
  MBTiles file or a `<z>/<x>/<y>.png|jpg|webp` folder, for example from QGIS's
  *Generate XYZ tiles* tool. They are served locally, work without internet, and
  are remembered between sessions. Vector MBTiles are not supported.

### Settings window

Selecting a marker opens a small window in the top-right corner of the map (2D and
3D): name, faction, status, description, visibility, and Center / Duplicate /
Delete. **More…** opens every setting under Object Details in the sidebar.

### Selecting several markers

Hold **Shift** and drag a box on the 2D map, or Shift-click markers on either map
or in the sidebar lists. More Shift-drags and Shift-clicks add to the selection;
Shift-clicking a selected marker takes it out. The corner window then changes
faction, status and visibility for all of them, or duplicates and deletes them.
Dragging one selected marker moves the whole group. Each action is one undo step.

### Photos and files

Drop a photo or file onto a marker on the 2D map, or onto the settings window, or
use **Add…** there. Click a thumbnail to see it full size, download or remove it.
Attachments are saved inside the scenario file: photos are scaled to 1600 px, other
files can be up to 5 MB. The briefing shows the photos and lists the documents.

### Intel reports

Place one with **+ Intel** in the toolbar, **Intel** in the right-click menu, or
*Intel Report* in the sidebar. Clicking it on either map opens its report: status,
source, location, text, photos and files. **Edit** changes the text; a new report
opens ready to write. The briefing prints every visible report in full.

### Right-click menu

Right-click either map for a circular menu at that point:

- **Measure**: Distance (legs with bearings), Area (with perimeter), Radius, and
  Height (ground elevation, needs internet). Drawing starts at the clicked point,
  on the 2D map. Measurements are not saved; **Clear** removes them.
- **Open ground**: Copy coordinates, Center, Marker (the type picked in the
  sidebar), Note.
- **On a marker**: Copy, Center, Settings, Duplicate, Delete.

Arrow keys move around the menu, Enter picks, Esc closes.

## 5. Coordinates, measuring and terrain

- **Coordinate readout** (top right): the position under the mouse in MGRS (default),
  UTM, decimal degrees or DMS. Click the format to cycle; the inspector shows the
  selected marker in the same format, with a Copy button.
- **Saved views** (bookmark button, top right): name the current position, zoom and
  angle, and jump back with a click or Alt+1 to Alt+9. Saved with the scenario.
- **Go to** (Ctrl+G): type a town, street or landmark (looked up online at
  OpenStreetMap; only the search text is sent), or MGRS (`35V LD 23625 15562`), decimal (`56.95, 24.1`),
  hemisphere (`56.95N 24.1E`) or DMS, and the map centres there.
- **MGRS grid** (Ctrl+Shift+G): grid zone lines and labels, then 100 km squares,
  10 km, 1 km and 100 m lines as you zoom in. **View → Grid** switches to a lat/lon
  graticule.
- **Measure**: click points; every leg shows its distance and grid bearing in
  degrees and NATO mils, with the route total.
- **Range rings**: in the inspector, pick presets (rifle, MG, ATGM, mortar,
  sensor) or type radii (`300, 800, 1.5km`). Drawn in 2D and 3D.
- **Line of sight** (LOS tool): click observer, then target. The ground line turns
  green where visible and red where masked, with the masking point marked. The
  elevation profile panel opens with the sight line, heights and ground-seen %.
  Earth curvature and refraction are included.
- **Viewshed**: click an observer; the visible area within the set radius is
  shaded, with the % visible.
- **Elevation profile**: the inspector's **Profile** button charts any line,
  route or polygon edge: length, min/max, climb and descent.
- Observer height, target height and viewshed radius are set in the tool's panel.
  Elevation comes from AWS Terrain Tiles, so these tools need internet.

## 6. Mission planning

- **H-hour and phases** (Scenario → Mission Plan, Ctrl+M): set H-hour in Zulu,
  then phases with start times (minutes after H), colours and notes. Each phase
  runs until the next starts; the table shows T+ and the DTG of each.
- **Mission clock**: phase colours run under the simulation scrubber, the current
  phase shows beside the clock, and the DTG (H-hour + elapsed) updates as it plays.
- **Courses of action**: each COA has its own markers, routes and phases.
  Create one from the current plan or blank, switch with the COA box in the subbar
  or the Scenario menu, rename and compare them (markers, forces, routes, longest
  route) in **Scenario → Courses of Action**. All COAs are saved in the file.
- **Undo / redo** (arrow buttons at the left of the toolbar, Ctrl+Z, Ctrl+Y): every change to markers, phases and COAs, up
  to 200 steps. The Edit menu names the step; quick repeats like slider drags
  count as one.

## 7. Scenario files, library and exports

Scenarios are saved as GeoJSON FeatureCollections (`specopsFormat: 1`), so other
GIS tools can read them. Roadmaps, unit composition, display settings and the
timeline are stored in each feature's properties; H-hour, phases and the other
COAs in a `specopsMission` member.

| Command | Shortcut | What it does |
|---|---|---|
| Open Scenario… | Ctrl+O | Replaces the current scenario with a file |
| Save / Save As… | Ctrl+S / Ctrl+Shift+S | Writes the current file (or library entry) |
| Scenario Library… | Ctrl+L | Saves, lists, opens and deletes scenarios kept inside the app |
| Import… | Ctrl+I | Adds GeoJSON, KML, KMZ, GPX or CSV features to the scenario |
| Export Copy as GeoJSON… | Ctrl+E | Writes a timestamped copy without changing the current file |
| Export as KML… | | For Google Earth and other GIS tools; keeps faction, type and SIDC |
| Export Mission Briefing… | Ctrl+B | One HTML file: map image, situation, forces, phases, routes with arrival times, support |

- **Import details**: KML/KMZ placemarks keep names and descriptions; multi-part
  shapes are split; GPX waypoints, routes and tracks come in as points and lines;
  CSV needs `lat`/`lon` columns (any common spelling) or an `mgrs` column, and
  `name` / `description` / `faction` columns are used when present.
- **Library**: the desktop app keeps it in a SQLite database in its data folder;
  under `ng serve` it uses browser storage.
- **Autosave and recovery**: unsaved changes are written every 30 seconds. After a
  crash or a closed tab, the next start offers **Restore** or **Discard**.

The menu bar shows the file name with a `●` when there are unsaved changes. The
desktop app asks before closing or opening another file with unsaved changes.
Under `ng serve`, Save downloads the file instead.

## 8. Keyboard shortcuts

| Keys | Action |
|---|---|
| Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) | Undo / redo |
| Ctrl+D | Duplicate the selected marker |
| Ctrl+G | Go to coordinate |
| Ctrl+Shift+G | Grid on / off |
| Ctrl+M | Mission plan |
| Ctrl+L | Scenario library |
| Ctrl+B | Export briefing |
| Ctrl+2 / Ctrl+3 | 2D map / 3D globe |
| Esc | Close dialogs, back to Select |

## 9. Pre-loaded scenario: Operation Northern Sentinel

| Marker | Category | Faction / status | Roadmap |
|---|---|---|---|
| Alpha Recon Patrol (Squad) | Units | Friendly, confirmed | 3 waypoints |
| Sniper "Ghost 1-1" (Solo) | Units | Friendly, confirmed | 2 waypoints |
| Hostile Assault Squad (Red Cell) | Units | Hostile, reported | 2 waypoints |
| Enemy Lone Sentry (Outpost) | Units | Hostile, reported | 2 waypoints |
| Ironclad 1 (M1A2 Abrams) | Vehicles | Friendly, confirmed | |
| Field Ambulance 4 | Vehicles | Medical, confirmed | |
| Traffic Control Point 3 | Positions | Friendly, confirmed | |
| Satellite Comms Array | Positions | Friendly, confirmed | |
| Suspected Culvert IED | Hazards | Unknown, unverified | |
| Confirmed Road Crater | Hazards | Hazard, confirmed | |
| Objective Titan (Bridgehead) | Objectives | Objective, confirmed | |
| Rally Point Falcon | Objectives | Friendly, confirmed | |
| Forward Aid Station (Charlie) | Medical | Medical, confirmed | |
| Civilian Evacuee Gathering | Medical | Neutral, reported | |
| FARP Fuel Bladder (Oasis) | Logistics | Friendly, confirmed | |
| Ammo Supply Point Delta | Logistics | Friendly, confirmed | |

`public/sample-tactical-operation.geojson` is a smaller sample ("Exercise Shadow
Dagger") that you can open with **File → Open Scenario**.
