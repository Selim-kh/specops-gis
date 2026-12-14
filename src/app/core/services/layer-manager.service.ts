import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { CARTO_CONFIG } from '../constants/map.constants';
import { TauriBridgeService } from './tauri-bridge.service';

/** An offline tile source the desktop app serves (see src-tauri/src/tiles.rs). */
export interface OfflineTileSource {
  id: string;
  name: string;
  path: string;
  kind: 'mbtiles' | 'folder';
  format: string;
  minZoom: number;
  maxZoom: number;
  bounds: [number, number, number, number] | null;
  attribution: string | null;
}

/** One basemap both map engines can draw. */
export interface BasemapDef {
  id: string;
  name: string;
  kind: 'online' | 'offline';
  /** XYZ template for OpenLayers ({z}/{x}/{y}, optional {r} and {a-c}). */
  url2d: string;
  /** XYZ template for Cesium ({z}/{x}/{y}, optional {s}). */
  url3d: string;
  attribution: string;
  minZoom: number;
  maxZoom: number;
  /** [west, south, east, north] in degrees, for offline sources that cover one area. */
  bounds?: [number, number, number, number];
  /** Shown in the picker. */
  hint: string;
  /** Dark-themed map: overlays like the hillshade switch to their dark variant. */
  dark?: boolean;
}

export type OverlayId = 'hillshade' | 'rangeRings' | 'analysis';

export interface OverlayState {
  visible: boolean;
  opacity: number;
}

export const OVERLAY_INFO: Record<OverlayId, { name: string; hint: string }> = {
  hillshade: { name: 'Hillshade relief', hint: 'Esri shaded relief blended into the basemap. The 3D globe always shades its relief.' },
  rangeRings: { name: 'Range rings', hint: 'Weapon / sensor range rings of markers' },
  analysis: { name: 'Terrain analysis', hint: 'Line-of-sight and viewshed results' },
};

/** Dark relief: lit slopes are light. Screened over dark maps, or draped in 3D. */
export const HILLSHADE_URL =
  'https://services.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade_Dark/MapServer/tile/{z}/{y}/{x}';
/** Light relief: shadows are dark. Multiplied over light maps and imagery. */
export const HILLSHADE_LIGHT_URL =
  'https://services.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}';

function onlineBasemaps(): BasemapDef[] {
  return [
    {
      id: 'dark',
      name: 'Tactical Dark',
      kind: 'online',
      url2d: CARTO_CONFIG.rasterDarkUrl,
      url3d: CARTO_CONFIG.rasterDark3DUrl,
      attribution: '© OpenStreetMap, © CARTO',
      minZoom: 0,
      maxZoom: 19,
      hint: 'Dark street map for night ops',
      dark: true,
    },
    {
      id: 'satellite',
      name: 'Satellite',
      kind: 'online',
      url2d: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      url3d: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: '© Esri World Imagery',
      minZoom: 0,
      maxZoom: 19,
      hint: 'Esri World Imagery',
    },
    {
      id: 'topo',
      name: 'Topographic',
      kind: 'online',
      url2d: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      url3d: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      attribution: '© Esri World Topo Map',
      minZoom: 0,
      maxZoom: 19,
      hint: 'Contours, terrain and land cover',
    },
    {
      id: 'osm',
      name: 'Street (OSM)',
      kind: 'online',
      url2d: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      url3d: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '© OpenStreetMap contributors',
      minZoom: 0,
      maxZoom: 19,
      hint: 'OpenStreetMap standard',
    },
    {
      id: 'voyager',
      name: 'Light',
      kind: 'online',
      url2d: CARTO_CONFIG.rasterVoyagerUrl,
      url3d: CARTO_CONFIG.rasterVoyagerUrl,
      attribution: '© OpenStreetMap, © CARTO',
      minZoom: 0,
      maxZoom: 19,
      hint: 'Light street map for daylight and print',
    },
  ];
}

const STORAGE_KEY = 'specops.layers';

interface StoredLayers {
  basemapId?: string;
  basemapOpacity?: number;
  overlays?: Partial<Record<OverlayId, OverlayState>>;
}

/**
 * The map layers both engines draw: the basemap (online or an offline file)
 * and the overlays. The 2D and 3D maps read these signals and apply them, so
 * the layer panel, the map HUD and both views always agree. The choice is
 * remembered between sessions.
 */
@Injectable({ providedIn: 'root' })
export class LayerManagerService {
  private readonly tauri = inject(TauriBridgeService);

  readonly offlineSupported = this.tauri.runningInTauri;
  readonly offlineSources = signal<OfflineTileSource[]>([]);

  readonly basemaps = computed<BasemapDef[]>(() => [
    ...onlineBasemaps(),
    ...this.offlineSources().map((s) => this.offlineBasemap(s)),
  ]);

  readonly basemapId = signal<string>('dark');
  readonly basemap = computed<BasemapDef>(
    () => this.basemaps().find((b) => b.id === this.basemapId()) ?? this.basemaps()[0]
  );
  readonly basemapOpacity = signal(1);

  readonly overlays = signal<Record<OverlayId, OverlayState>>({
    hillshade: { visible: false, opacity: 0.5 },
    rangeRings: { visible: true, opacity: 1 },
    analysis: { visible: true, opacity: 1 },
  });

  constructor() {
    this.restore();
    effect(() => {
      const stored: StoredLayers = {
        basemapId: this.basemapId(),
        basemapOpacity: this.basemapOpacity(),
        overlays: this.overlays(),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
      } catch {
        /* storage full or blocked: the choice just isn't remembered */
      }
    });
    if (this.offlineSupported) void this.refreshOffline();
  }

  setBasemap(id: string): void {
    if (this.basemaps().some((b) => b.id === id)) this.basemapId.set(id);
  }

  setBasemapOpacity(opacity: number): void {
    this.basemapOpacity.set(Math.max(0.1, Math.min(1, opacity)));
  }

  setOverlay(id: OverlayId, patch: Partial<OverlayState>): void {
    this.overlays.update((o) => ({ ...o, [id]: { ...o[id], ...patch } }));
  }

  // ── Offline maps (desktop) ────────────────────────────────────────────────
  async refreshOffline(): Promise<void> {
    if (!this.offlineSupported) return;
    try {
      this.offlineSources.set(await this.tauri.invoke<OfflineTileSource[]>('tiles_list'));
    } catch {
      this.offlineSources.set([]);
    }
  }

  /**
   * Adds an MBTiles file or an XYZ tile folder and switches to it.
   * Resolves to the new source, or null if the user cancelled.
   */
  async addOffline(kind: 'mbtiles' | 'folder'): Promise<OfflineTileSource | null> {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const picked =
      kind === 'folder'
        ? await open({ directory: true, multiple: false, title: 'Folder with <z>/<x>/<y> tiles' })
        : await open({ multiple: false, filters: [{ name: 'MBTiles', extensions: ['mbtiles'] }] });
    if (typeof picked !== 'string') return null;
    const source = await this.tauri.invoke<OfflineTileSource>('tiles_add', { path: picked });
    await this.refreshOffline();
    this.basemapId.set(`offline:${source.id}`);
    return source;
  }

  async removeOffline(id: string): Promise<void> {
    await this.tauri.invoke('tiles_remove', { id });
    if (this.basemapId() === `offline:${id}`) this.basemapId.set('dark');
    await this.refreshOffline();
  }

  private offlineBasemap(s: OfflineTileSource): BasemapDef {
    const url = `${tilesBaseUrl()}${encodeURIComponent(s.id)}/{z}/{x}/{y}`;
    return {
      id: `offline:${s.id}`,
      name: s.name,
      kind: 'offline',
      url2d: url,
      url3d: url,
      attribution: s.attribution ?? `Offline: ${s.name}`,
      minZoom: s.minZoom,
      maxZoom: s.maxZoom,
      bounds: s.bounds ?? undefined,
      hint: `${s.kind === 'mbtiles' ? 'MBTiles' : 'Tile folder'} · z${s.minZoom}–${s.maxZoom} · ${s.format.toUpperCase()}`,
    };
  }

  private restore(): void {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as StoredLayers;
      // An offline basemap may not be registered yet; basemap() falls back until it is.
      if (typeof stored.basemapId === 'string') this.basemapId.set(stored.basemapId);
      if (typeof stored.basemapOpacity === 'number') this.setBasemapOpacity(stored.basemapOpacity);
      if (stored.overlays) {
        this.overlays.update((o) => {
          const next = { ...o };
          for (const id of Object.keys(o) as OverlayId[]) {
            const s = stored.overlays?.[id];
            if (s && typeof s.visible === 'boolean' && typeof s.opacity === 'number') next[id] = s;
          }
          return next;
        });
      }
    } catch {
      /* ignore a damaged entry */
    }
  }
}

/** Base URL of the desktop app's `tiles` scheme (differs between Windows and macOS / Linux). */
function tilesBaseUrl(): string {
  const windowsLike = /windows|android/i.test(navigator.userAgent);
  return windowsLike ? 'http://tiles.localhost/' : 'tiles://localhost/';
}
