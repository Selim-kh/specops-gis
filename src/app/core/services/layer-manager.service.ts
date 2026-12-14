import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { GisLayer, LayerGroup } from '../models/gis-layer.model';

@Injectable({ providedIn: 'root' })
export class LayerManagerService {
  private groups$ = new BehaviorSubject<LayerGroup[]>([]);

  readonly groups: Observable<LayerGroup[]> = this.groups$.asObservable();

  readonly allLayers$: Observable<GisLayer[]> = this.groups$.pipe(
    map((groups) => groups.flatMap((g) => g.layers))
  );

  readonly visibleLayers$: Observable<GisLayer[]> = this.allLayers$.pipe(
    map((layers) => layers.filter((l) => l.visible))
  );

  get snapshot(): LayerGroup[] {
    return this.groups$.getValue();
  }

  // ── Group operations ──────────────────────────────────────────────────────

  addGroup(group: LayerGroup): void {
    this.groups$.next([...this.snapshot, group]);
  }

  removeGroup(groupId: string): void {
    this.groups$.next(this.snapshot.filter((g) => g.id !== groupId));
  }

  toggleGroupExpanded(groupId: string): void {
    this.groups$.next(
      this.snapshot.map((g) =>
        g.id === groupId ? { ...g, expanded: !g.expanded } : g
      )
    );
  }

  // ── Layer operations ──────────────────────────────────────────────────────

  addLayer(groupId: string, layer: GisLayer): void {
    this.groups$.next(
      this.snapshot.map((g) =>
        g.id === groupId ? { ...g, layers: [...g.layers, layer] } : g
      )
    );
  }

  removeLayer(layerId: string): void {
    this.groups$.next(
      this.snapshot.map((g) => ({
        ...g,
        layers: g.layers.filter((l) => l.id !== layerId),
      }))
    );
  }

  setLayerVisibility(layerId: string, visible: boolean): void {
    this.updateLayer(layerId, { visible });
  }

  setLayerOpacity(layerId: string, opacity: number): void {
    this.updateLayer(layerId, { opacity: Math.max(0, Math.min(1, opacity)) });
  }

  reorderLayer(layerId: string, direction: 'up' | 'down'): void {
    this.groups$.next(
      this.snapshot.map((g) => {
        const idx = g.layers.findIndex((l) => l.id === layerId);
        if (idx === -1) return g;
        const layers = [...g.layers];
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= layers.length) return g;
        [layers[idx], layers[targetIdx]] = [layers[targetIdx], layers[idx]];
        return { ...g, layers };
      })
    );
  }

  getLayerById(id: string): GisLayer | undefined {
    return this.snapshot.flatMap((g) => g.layers).find((l) => l.id === id);
  }

  private updateLayer(layerId: string, patch: Partial<GisLayer>): void {
    this.groups$.next(
      this.snapshot.map((g) => ({
        ...g,
        layers: g.layers.map((l) =>
          l.id === layerId ? { ...l, ...patch } : l
        ),
      }))
    );
  }

  // ── Default base layers ───────────────────────────────────────────────────

  loadDefaultLayers(): void {
    const baseGroup: LayerGroup = {
      id: 'base',
      name: 'Base Maps',
      expanded: true,
      layers: [
        {
          id: 'osm-standard',
          name: 'OpenStreetMap',
          type: 'tile',
          engine: '2d',
          visible: true,
          opacity: 1,
          zIndex: 0,
          source: {
            type: 'online',
            url: 'https://{a-c}.tile.openstreetmap.org/{z}/{x}/{y}.png',
            attribution: '© OpenStreetMap contributors',
          },
        },
        {
          id: 'cesium-world-terrain',
          name: 'Cesium World Terrain',
          type: 'terrain',
          engine: '3d',
          visible: true,
          opacity: 1,
          zIndex: 0,
          source: {
            type: 'cesium-ion',
            ionAssetId: 1,
            attribution: '© Cesium Ion',
          },
        },
      ],
    };

    const overlayGroup: LayerGroup = {
      id: 'overlays',
      name: 'Overlays',
      expanded: true,
      layers: [],
    };

    this.groups$.next([baseGroup, overlayGroup]);
  }
}
