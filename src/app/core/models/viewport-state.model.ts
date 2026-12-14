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
