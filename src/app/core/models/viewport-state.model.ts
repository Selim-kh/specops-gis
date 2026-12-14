// Viewport state — synchronized between 2D and 3D map engines

export interface LatLon {
  lat: number;
  lon: number;
}

export interface CameraState {
  center: LatLon;
  altitude?: number;      // meters above ground (3D)
  zoom?: number;          // tile zoom level (2D)
  heading?: number;       // degrees clockwise from north
  pitch?: number;         // degrees from horizontal (3D tilt)
  roll?: number;          // degrees (3D)
}

export type ActiveEngine = '2d' | '3d';

export interface ViewportState {
  camera: CameraState;
  activeEngine: ActiveEngine;
  splitView: boolean;
}

// Convert OL zoom to approximate Cesium altitude
export function zoomToAltitude(zoom: number, lat: number = 0): number {
  const earthCircumference = 40_075_016.686; // meters
  const tileSize = 256;
  const metersPerPixel = earthCircumference * Math.cos((lat * Math.PI) / 180) / (tileSize * Math.pow(2, zoom));
  // Assume ~800px viewport height
  return metersPerPixel * 800;
}

// Convert Cesium altitude to approximate OL zoom
export function altitudeToZoom(altitude: number, lat: number = 0): number {
  const earthCircumference = 40_075_016.686;
  const tileSize = 256;
  const metersPerPixel = altitude / 800;
  const zoom = Math.log2(earthCircumference * Math.cos((lat * Math.PI) / 180) / (tileSize * metersPerPixel));
  return Math.max(0, Math.min(22, zoom));
}

// ── Exact 2D ↔ 3D scale matching ─────────────────────────────────────────────
// Both views agree on "ground meters per screen pixel"; each engine converts
// that to its own unit (OL zoom level / Cesium camera range) with its real size.

const EARTH_CIRCUMFERENCE_M = 40_075_016.686;

/** Ground meters per pixel at a Web Mercator zoom level and latitude. */
export function groundResolution(zoom: number, lat: number): number {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / (256 * Math.pow(2, zoom));
}

/** Web Mercator zoom level that shows `metersPerPixel` at `lat`. */
export function zoomFromGroundResolution(metersPerPixel: number, lat: number): number {
  const zoom = Math.log2(
    (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / (256 * Math.max(metersPerPixel, 1e-6))
  );
  return Math.max(0, Math.min(22, zoom));
}
