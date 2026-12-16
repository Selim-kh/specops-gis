# Changelog

Versions are numbered `major.minor.patch`: patch for fixes, minor for new features.

## 0.1.1 - 2026-12-16

### Fixed

- The Radius tool saves and shows the true radius. It was too large by a factor that
  grows with latitude, about 1.8 times near Riga. Circles in existing scenarios are
  corrected when opened: they cover the same ground, with the right distance.

## 0.1.0 - 2026-12-16

First numbered version.

### Added

- **Intel function**: place an intel marker on the map and click it, in 2D or 3D, to
  open its report with source, status, text, photos and files. Reports are printed in
  full in the briefing.
- Select several markers with Shift (drag a box or click), then move, edit, duplicate
  or delete them together.
- Photos and files on any marker, included in the briefing.
- Place search in Go to: towns, streets and landmarks, looked up at OpenStreetMap.
- Saved views: name a map position and jump back to it.

### Changed

- Shift-drag on the 2D map selects markers instead of zooming.
- Autosave now warns when storage is full.

### Known issues

- Circles drawn with the toolbar's Radius tool are about twice as large as they should be
  (fixed in 0.1.1).
- The features above have been tested in the browser, not yet in the Windows app.
