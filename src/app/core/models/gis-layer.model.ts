// GIS Layer model — shared between OpenLayers and CesiumJS engines

export type LayerType = 'tile' | 'vector' | 'vector-tile' | 'wms' | 'terrain' | 'tileset-3d' | 'imagery';
export type LayerEngine = '2d' | '3d' | 'both';
export type LayerSourceType = 'online' | 'local' | 'mbtiles' | 'pmtiles' | 'cesium-ion';

export interface LayerStyle {
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  pointRadius?: number;
  opacity?: number;
  labelField?: string;
  iconUrl?: string;
}

export interface LayerSource {
  type: LayerSourceType;
  url?: string;
  filePath?: string;       // local file path (via Tauri)
  ionAssetId?: number;     // Cesium Ion asset ID
  attribution?: string;
}

export interface GisLayer {
  id: string;
  name: string;
  type: LayerType;
  engine: LayerEngine;
  visible: boolean;
  opacity: number;         // 0–1
  zIndex: number;
  source: LayerSource;
  style?: LayerStyle;
  minZoom?: number;
  maxZoom?: number;
  crs?: string;            // e.g. 'EPSG:4326'
  bounds?: [number, number, number, number]; // [minLon, minLat, maxLon, maxLat]
  metadata?: Record<string, unknown>;
}

export interface LayerGroup {
  id: string;
  name: string;
  expanded: boolean;
  layers: GisLayer[];
}
