// Project model — stored in SQLite via Tauri backend

export interface ProjectViewport {
  centerLon: number;
  centerLat: number;
  zoom: number;
  crs: string;           // e.g. 'EPSG:3857'
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;     // ISO 8601
  updatedAt: string;     // ISO 8601
  viewport: ProjectViewport;
  layerGroupIds: string[];
  annotationIds: string[];
  settings: ProjectSettings;
}

export interface ProjectSettings {
  defaultEngine: '2d' | '3d';
  offlineTileDir?: string;
  cesiumIonToken?: string;
  displayCrs: string;
  units: 'metric' | 'imperial';
  gridVisible: boolean;
  legendVisible: boolean;
}

export interface RecentProject {
  id: string;
  name: string;
  path: string;
  lastOpened: string;
}
