# SPECOPS GIS — Direct Action Mission Planner

Windows desktop GIS for planning tactical scenarios on a synchronized 2D map and
3D globe.

| Layer | Technology |
|---|---|
| UI | Angular 21 (standalone components, signals, SCSS) |
| 2D map | OpenLayers 10 |
| 3D globe | CesiumJS 1.128 |
| Desktop shell | Tauri 2 (Rust), with the dialog and log plugins; SQLite (rusqlite) |
| Symbology | Custom SVG icons, or MIL-STD-2525C via milsymbol |
| Elevation | AWS Terrain Tiles (Terrarium), no key needed |
| Tests | Vitest via `ng test`; Rust unit tests in `src-tauri` |

See [phase2_military_operations.md](phase2_military_operations.md) for the feature guide.

## Setup

```bash
npm install
```

Basemap API key: copy `public/app-config.example.json` to `public/app-config.json`
and fill in `cartoApiKey`. That file is git-ignored. Without it the app still runs,
but CARTO tiles load without a key.

## Run

| Command | What it starts |
|---|---|
| `npm start` | Browser dev server at http://localhost:4200 (Save becomes a download) |
| `npm run tauri:dev` | Desktop app with native file dialogs |
| `npm run tauri:build` | Windows installers (NSIS `.exe` and `.msi`) in `src-tauri/target/release/bundle/` |

The Rust side needs a Rust toolchain. Tauri recommends the MSVC toolchain on
Windows (`rustup default stable-x86_64-pc-windows-msvc` plus the Visual Studio
C++ Build Tools). With the `x86_64-pc-windows-gnu` toolchain,
`src-tauri/Cargo.toml` uses `crate-type = ["lib"]` to avoid a MinGW
export-ordinal linker error, and linking proc-macro crates can still fail
depending on the MinGW setup.

The installer identifier is `com.specopsgis.desktop`. The content security
policy is still `null` in `tauri.conf.json`; a policy has to allow the tile hosts
(CARTO, Esri, OpenStreetMap, AWS elevation), `http://tiles.localhost` /
`tiles://localhost` for offline maps, and `blob:` / `data:` images.

## Project layout

```
src/app/
  core/
    config/       runtime config loader (public/app-config.json)
    icons/        glyphs.ts: the 161 icon drawings
    models/       TacticalMarker, catalog, SIDC mapping, mission (phases, COAs, DTG)
    services/     marker state, undo/redo & simulation, layers, elevation,
                  terrain analysis, file IO, library & autosave, Tauri bridge, camera sync
    three-d/      procedural 3D models (GLB writer), Terrarium terrain provider
    utils/        mgrs, terrain-analysis (LOS / viewshed), movement-sim,
                  geo-formats (KML/KMZ/GPX/CSV), briefing
  features/
    map-2d/       OpenLayers view, MGRS grid
    map-3d/       Cesium view
    terrain/      elevation profile panel
    mission/      mission planner (H-hour, phases, COAs)
    library/      scenario library window
  layout/shell/   menu bar, subbar, sidebar, inspector, unit builder
src/testing/      test helpers
src-tauri/src/
  lib.rs          file commands, app setup
  library.rs      SQLite: scenario library, autosave slot, offline map list
  tiles.rs        `tiles` URI scheme serving MBTiles / XYZ folders
```

## Build check and tests

```bash
npx ng build
npm test -- --watch=false
cd src-tauri && cargo test --lib
```
