import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  OnDestroy,
  OnInit,
  ChangeDetectorRef,
  effect,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subject, takeUntil } from 'rxjs';
import {
  Viewer,
  ImageryLayer,
  Cartesian3,
  Cartesian2,
  Color,
  UrlTemplateImageryProvider,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  KeyboardEventModifier,
  defined,
  DistanceDisplayCondition,
  NearFarScalar,
  VerticalOrigin,
  HorizontalOrigin,
  CallbackProperty,
  ConstantPositionProperty,
  Entity,
  BoundingSphere,
  Cartographic,
  HeadingPitchRange,
  Math as CesiumMath,
  Matrix4,
  PerspectiveFrustum,
  ConstantProperty,
  Transforms,
  HeadingPitchRoll,
  HeightReference,
  PolylineDashMaterialProperty,
  JulianDate,
  DirectionalLight,
  EllipsoidTerrainProvider,
  Rectangle,
} from 'cesium';

import { MapMenuService } from '../../core/services/map-menu.service';
import { ViewportSyncService } from '../../core/services/viewport-sync.service';
import {
  MilitaryOperationsService,
  GlobalDisplayOptions,
  DEFAULT_DISPLAY_OPTIONS,
} from '../../core/services/military-operations.service';
import { TacticalIconService } from '../../core/services/tactical-icon.service';
import { FACTION_CONFIG, TacticalMarker } from '../../core/models/military.model';
import {
  AIRBORNE_ALTITUDE,
  ModelKind,
  modelFootprint,
  modelKindFor,
  modelMinimumPixelSize,
  modelUrl,
} from '../../core/three-d/procedural-models';
import { bearingDegrees } from '../../core/utils/movement-sim';
import { formatDistance } from '../../core/utils/mgrs';
import { ElevationService } from '../../core/services/elevation.service';
import { createTerrariumTerrain } from '../../core/three-d/terrarium-terrain';
import { MapSnapshotService } from '../../core/services/map-snapshot.service';
import { BasemapDef, HILLSHADE_URL, LayerManagerService } from '../../core/services/layer-manager.service';
import {
  CameraState,
  groundResolution,
  zoomFromGroundResolution,
} from '../../core/models/viewport-state.model';
import {
  getMarkerOrigin,
  hasPlayableRoadmap,
  simulatePosition,
} from '../../core/utils/movement-sim';

@Component({
  selector: 'app-map-3d',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="map-3d-viewport">
      <div class="map-canvas" #cesiumContainer id="map-3d-canvas"></div>

      <!-- 3D HUD Overlay Controls -->
      <div class="hud-3d-controls">
        <div class="hud-pill">3D TACTICAL GLOBE</div>
        <button class="hud-btn" (click)="resetView()" title="Reset Camera to Operational Area">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polygon points="12 2 19 21 12 17 5 21 12 2"></polygon>
          </svg>
          <span>Center AO</span>
        </button>
        <button class="hud-btn" (click)="toggleTerrain()" [class.active]="wireframe" title="Toggle Surface Wireframe">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
          </svg>
          <span>Wireframe</span>
        </button>
      </div>

    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
        position: relative;
        background: #080c12;
      }

      .map-3d-viewport {
        width: 100%;
        height: 100%;
        position: relative;
      }

      .map-canvas {
        width: 100%;
        height: 100%;
      }

      .hud-3d-controls {
        position: absolute;
        top: 14px;
        left: 16px;
        display: flex;
        align-items: center;
        gap: 10px;
        z-index: 100;
      }

      .hud-pill {
        background: rgba(13, 17, 23, 0.9);
        border: 1px solid rgba(0, 212, 255, 0.4);
        border-radius: 6px;
        padding: 6px 12px;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 1px;
        color: #00d4ff;
        backdrop-filter: blur(12px);
      }

      .hud-btn {
        background: rgba(13, 17, 23, 0.88);
        border: 1px solid rgba(48, 54, 61, 0.9);
        border-radius: 6px;
        padding: 6px 12px;
        font-size: 11px;
        font-weight: 600;
        color: #8b949e;
        display: flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        backdrop-filter: blur(12px);
        transition: all 0.15s ease;

        svg {
          width: 14px;
          height: 14px;
        }

        &:hover {
          color: #e6edf3;
          background: rgba(255, 255, 255, 0.08);
          border-color: rgba(0, 212, 255, 0.4);
        }

        &.active {
          color: #00d4ff;
          border-color: #00d4ff;
          background: rgba(0, 212, 255, 0.15);
        }
      }
    `,
  ],
})
export class Map3dComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('cesiumContainer') cesiumContainer!: ElementRef<HTMLDivElement>;

  private destroy$ = new Subject<void>();
  private viewer: Viewer | null = null;
  private handler: ScreenSpaceEventHandler | null = null;
  private hillshadeLayer: ImageryLayer | null = null;
  private removeMoveEndListener: (() => void) | null = null;

  wireframe = false;

  /** Last filtered marker list, so re-renders never show filtered-out markers. */
  private lastMarkers: TacticalMarker[] = [];

  // Simulation playback: unit billboards moved in place, trails drawn via callbacks
  private unitEntities = new Map<string, { entity: Entity; marker: TacticalMarker; height: number; modeled: boolean }>();
  private trailPositions = new Map<string, Cartesian3[]>();
  private simProgress = 0;
  selectedMarkerId: string | null = null;
  private selectedGroup: ReadonlySet<string> = new Set();
  displayOptions: GlobalDisplayOptions = { ...DEFAULT_DISPLAY_OPTIONS };

  constructor(
    private mapMenu: MapMenuService,
    private viewportSync: ViewportSyncService,
    private militaryService: MilitaryOperationsService,
    private iconService: TacticalIconService,
    private cdr: ChangeDetectorRef,
    private elevation: ElevationService,
    private snapshots: MapSnapshotService,
    private layers: LayerManagerService
  ) {
    // Basemap, hillshade and range rings follow the shared layer state (as in 2D).
    effect(() => {
      const basemap = this.layers.basemap();
      const opacity = this.layers.basemapOpacity();
      const overlays = this.layers.overlays();
      if (!this.viewer || this.viewer.isDestroyed()) return;
      this.applyBasemap(basemap, opacity);
      this.refreshHillshade();
      const rings = `${overlays.rangeRings.visible}:${overlays.rangeRings.opacity}`;
      if (rings !== this.ringsState) {
        this.ringsState = rings;
        this.updateAllEntities();
      }
    });
  }

  private baseImagery: ImageryLayer | null = null;
  private baseImageryUrl: string | null = null;
  private ringsState = '';

  private basemapProvider(b: BasemapDef): UrlTemplateImageryProvider {
    return new UrlTemplateImageryProvider({
      url: b.url3d,
      credit: b.attribution,
      minimumLevel: 0,
      maximumLevel: b.maxZoom,
      ...(b.bounds ? { rectangle: Rectangle.fromDegrees(...b.bounds) } : {}),
    });
  }

  /** Swaps the bottom imagery layer for the chosen basemap. */
  private applyBasemap(b: BasemapDef, opacity: number): void {
    const viewer = this.viewer!;
    if (this.baseImageryUrl !== b.url3d) {
      const next = new ImageryLayer(this.basemapProvider(b));
      viewer.imageryLayers.add(next, 0);
      if (this.baseImagery) viewer.imageryLayers.remove(this.baseImagery, true);
      this.baseImagery = next;
      this.baseImageryUrl = b.url3d;
    }
    if (this.baseImagery) this.baseImagery.alpha = opacity;
  }

  /**
   * Shaded relief draped over the basemap. Heightmap terrain has no vertex
   * normals, so the globe cannot shade its slopes: with 3D relief on, the
   * hillshade is always drawn (at the overlay's opacity once it is switched on).
   */
  private refreshHillshade(): void {
    const overlay = this.layers.overlays().hillshade;
    const visible = overlay.visible || this.displayOptions.terrain3D;
    const opacity = overlay.visible ? overlay.opacity : 0.6;
    const viewer = this.viewer!;
    if (visible && !this.hillshadeLayer) {
      this.hillshadeLayer = viewer.imageryLayers.addImageryProvider(
        new UrlTemplateImageryProvider({ url: HILLSHADE_URL, credit: 'Hillshade © Esri', maximumLevel: 16 })
      );
    } else if (!visible && this.hillshadeLayer) {
      viewer.imageryLayers.remove(this.hillshadeLayer, true);
      this.hillshadeLayer = null;
    }
    if (this.hillshadeLayer) {
      this.hillshadeLayer.alpha = opacity;
      viewer.imageryLayers.raiseToTop(this.hillshadeLayer);
    }
  }

  private unregisterSnapshot?: () => void;

  ngOnInit(): void {
    // The route can open this view directly (reload, link), not only the 2D/3D switch.
    if (this.viewportSync.snapshot.activeEngine !== '3d') this.viewportSync.switchEngine('3d');

    // Listen to the group selection (Shift-click)
    this.militaryService.selectedGroup$
      .pipe(takeUntil(this.destroy$))
      .subscribe((group) => {
        const changed = group.size > 0 || this.selectedGroup.size > 0;
        this.selectedGroup = group;
        if (changed) this.renderMarkers3D(this.lastMarkers);
      });

    // Listen to selected marker
    this.militaryService.selectedMarker$
      .pipe(takeUntil(this.destroy$))
      .subscribe((marker) => {
        const changed = (marker?.id || null) !== this.selectedMarkerId;
        this.selectedMarkerId = marker?.id || null;
        // Selection changes icon highlight and line widths, so redraw.
        if (changed) this.renderMarkers3D(this.lastMarkers);
        this.cdr.markForCheck();
      });

    // Listen to display options
    this.militaryService.displayOptions$
      .pipe(takeUntil(this.destroy$))
      .subscribe((opts) => {
        const terrainChanged = opts.terrain3D !== this.displayOptions.terrain3D;
        this.displayOptions = opts;
        if (terrainChanged) {
          this.applyTerrain();
          if (this.viewer && !this.viewer.isDestroyed()) this.refreshHillshade();
        }
        this.updateAllEntities();
      });

    // Listen to filtered markers stream (shared with 2D)
    this.militaryService.filteredMarkers$
      .pipe(takeUntil(this.destroy$))
      .subscribe((markers) => {
        this.lastMarkers = markers;
        this.renderMarkers3D(markers);
      });

    // Fly requests from the shell (Center button, etc.)
    this.viewportSync.flyTo$
      .pipe(takeUntil(this.destroy$))
      .subscribe(({ lat, lon, zoom, heading, pitch }) => {
        const current = this.viewportSync.snapshot.camera;
        this.applyCamera(
          { ...current, center: { lat, lon }, zoom: zoom ?? current.zoom, heading: heading ?? current.heading, pitch: pitch ?? current.pitch },
          1.2
        );
      });

    // Move units along their roadmaps as the mission clock advances
    this.militaryService.simulationProgress$
      .pipe(takeUntil(this.destroy$))
      .subscribe((progress) => {
        this.simProgress = progress;
        this.applySimulation3D();
      });
  }

  ngAfterViewInit(): void {
    this.initCesium();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.removeMoveEndListener?.();
    this.removeMoveEndListener = null;
    this.unregisterSnapshot?.();
    if (this.handler) {
      this.handler.destroy();
      this.handler = null;
    }
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.destroy();
      this.viewer = null;
    }
  }

  private initCesium(): void {
    try {
      const basemap = this.layers.basemap();
      this.baseImagery = new ImageryLayer(this.basemapProvider(basemap));
      this.baseImageryUrl = basemap.url3d;
      this.baseImagery.alpha = this.layers.basemapOpacity();

      this.viewer = new Viewer(this.cesiumContainer.nativeElement, {
        baseLayer: this.baseImagery,
        // The default picker lists Cesium Ion layers, which need an Ion token
        // (requests failed with 401) — LayerManagerService picks the basemap.
        baseLayerPicker: false,
        animation: false,
        timeline: false,
        fullscreenButton: false,
        geocoder: false,
        homeButton: false,
        infoBox: false,
        navigationHelpButton: false,
        sceneModePicker: false,
        selectionIndicator: false,
      });

      // Models get a fixed key light from the south-west, so they read the same
      // at night (the default sun light would leave them black after dusk).
      const up = Cartesian3.normalize(Cartesian3.fromDegrees(24.2, 56.95), new Cartesian3());
      const east = Cartesian3.normalize(Cartesian3.cross(Cartesian3.UNIT_Z, up, new Cartesian3()), new Cartesian3());
      const north = Cartesian3.cross(up, east, new Cartesian3());
      const dir = new Cartesian3();
      Cartesian3.add(Cartesian3.multiplyByScalar(up, -1, new Cartesian3()), Cartesian3.multiplyByScalar(east, 0.45, new Cartesian3()), dir);
      Cartesian3.add(dir, Cartesian3.multiplyByScalar(north, 0.55, new Cartesian3()), dir);
      this.viewer.scene.light = new DirectionalLight({ direction: Cartesian3.normalize(dir, dir), intensity: 2.2 });

      this.applyTerrain();
      const overlays = this.layers.overlays();
      this.refreshHillshade();
      this.ringsState = `${overlays.rangeRings.visible}:${overlays.rangeRings.opacity}`;

      // Briefing export: WebGL keeps the frame only until the next one, so render and read at once.
      this.unregisterSnapshot = this.snapshots.register(async () => {
        if (!this.viewer || this.viewer.isDestroyed()) return null;
        this.viewer.render();
        return { image: this.viewer.canvas.toDataURL('image/png'), engine: '3d' };
      });

      // Open where the last view (2D or 3D) left off, then report every move
      this.applyCamera(this.viewportSync.snapshot.camera, 0);
      this.removeMoveEndListener = this.viewer.camera.moveEnd.addEventListener(() =>
        this.publishCamera()
      );

      // Click handler for 3D selection
      this.handler = new ScreenSpaceEventHandler(this.viewer.scene.canvas);
      this.handler.setInputAction((click: any) => {
        if (!this.viewer) return;
        const picked = this.viewer.scene.pick(click.position);
        if (defined(picked) && picked.id && typeof picked.id.id === 'string') {
          this.militaryService.selectMarker(picked.id.id);
        } else {
          this.militaryService.selectMarker(null);
        }
      }, ScreenSpaceEventType.LEFT_CLICK);

      // Shift-click adds to or removes from the selection
      this.handler.setInputAction((click: any) => {
        const id = this.viewer?.scene.pick(click.position)?.id?.id;
        if (this.militaryService.currentMarkers.some((m) => m.id === id)) this.militaryService.toggleInSelection(id);
      }, ScreenSpaceEventType.LEFT_CLICK, KeyboardEventModifier.SHIFT);

      // Right-click (not a right-drag, which zooms): the circular menu
      this.handler.setInputAction((click: any) => {
        if (!this.viewer || this.militaryService.currentlyPlottedUnitId) return;
        const scene = this.viewer.scene;
        const ray = scene.camera.getPickRay(click.position);
        const hit = ray ? scene.globe.pick(ray, scene) ?? scene.camera.pickEllipsoid(click.position, scene.globe.ellipsoid) : undefined;
        if (!hit) return;
        const c = Cartographic.fromCartesian(hit);
        const id = scene.pick(click.position)?.id?.id;
        const marker = this.militaryService.currentMarkers.find((m) => m.id === id);
        const rect = scene.canvas.getBoundingClientRect();
        this.mapMenu.open({
          x: rect.left + click.position.x,
          y: rect.top + click.position.y,
          lat: CesiumMath.toDegrees(c.latitude),
          lon: CesiumMath.toDegrees(c.longitude),
          markerId: marker?.id ?? null,
        });
      }, ScreenSpaceEventType.RIGHT_CLICK);

      // Cursor position for the status bar readout (globe surface under the pointer)
      this.handler.setInputAction((move: any) => {
        if (!this.viewer) return;
        const scene = this.viewer.scene;
        const ray = scene.camera.getPickRay(move.endPosition);
        const hit = ray ? scene.globe.pick(ray, scene) ?? scene.camera.pickEllipsoid(move.endPosition, scene.globe.ellipsoid) : undefined;
        if (!hit) {
          this.viewportSync.setCursor(null);
          return;
        }
        const c = Cartographic.fromCartesian(hit);
        this.viewportSync.setCursor({ lat: CesiumMath.toDegrees(c.latitude), lon: CesiumMath.toDegrees(c.longitude) });
      }, ScreenSpaceEventType.MOUSE_MOVE);

      // Render initial markers
      this.renderMarkers3D(this.lastMarkers);
    } catch (err) {
      console.warn('[Cesium 3D] WebGL or container init fallback:', err);
    }
  }

  private renderMarkers3D(markers: TacticalMarker[]): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;

    this.viewer.entities.removeAll();
    this.unitEntities.clear();
    this.trailPositions.clear();

    const sizeMap = { sm: 28, md: 38, lg: 48 };
    const baseSize = sizeMap[this.displayOptions.iconSize] || 38;

    for (const m of markers) {
      if (!m.visible) continue;

      const isSelected = m.id === this.selectedMarkerId || this.selectedGroup.has(m.id);

      // Handle LineString: Escape Routes, Infiltration Paths, Patrol Corridors
      if (m.geometry.type === 'LineString' && Array.isArray(m.geometry.coordinates)) {
        const positions = (m.geometry.coordinates as number[][]).map((coord) =>
          Cartesian3.fromDegrees(coord[0], coord[1], 15)
        );

        const isEscapeRoute = m.typeId === 'escape_route' || m.typeId?.includes('escape') || m.name.toLowerCase().includes('escape');
        const lineColor = isEscapeRoute
          ? Color.fromCssColorString('#f59e0b')
          : Color.fromCssColorString('#06b6d4');

        this.viewer.entities.add({
          id: m.id,
          name: m.name,
          polyline: {
            positions,
            width: isSelected ? 6 : 4,
            material: lineColor,
            clampToGround: true,
          },
        });

        // Add label at midpoint
        if (positions.length > 1 && this.displayOptions.showLabels) {
          const midIdx = Math.floor(positions.length / 2);
          this.viewer.entities.add({
            id: `${m.id}_label`,
            name: `${m.name} Label`,
            position: positions[midIdx],
            label: {
              text: m.name,
              heightReference: this.heightReference(),
              font: 'bold 11px "Inter", sans-serif',
              fillColor: lineColor,
              outlineColor: Color.BLACK,
              outlineWidth: 3,
              style: 2 as any,
              verticalOrigin: VerticalOrigin.BOTTOM,
            },
          });
        }
        continue;
      }

      // Handle Polygon: Hot Enemy Danger Zones, Hazard Perimeters
      if (m.geometry.type === 'Polygon' && Array.isArray(m.geometry.coordinates)) {
        const coords = (m.geometry.coordinates as number[][][])[0] || [];
        const positions = coords.map((c) => Cartesian3.fromDegrees(c[0], c[1]));

        const isHotZone = m.typeId === 'hot_zone' || m.faction === 'HOSTILE' || m.name.toLowerCase().includes('hot');
        const polyColor = isHotZone
          ? Color.fromCssColorString('rgba(239, 68, 68, 0.35)')
          : Color.fromCssColorString('rgba(245, 158, 11, 0.3)');
        const outlineColor = isHotZone
          ? Color.fromCssColorString('#ef4444')
          : Color.fromCssColorString('#f59e0b');

        this.viewer.entities.add({
          id: m.id,
          name: m.name,
          polygon: {
            hierarchy: positions as any,
            material: polyColor,
            outline: true,
            outlineColor: outlineColor,
            outlineWidth: 3,
            extrudedHeight: 45, // 3D threat volume barrier
            height: 0,
            heightReference: this.clampReference(),
            extrudedHeightReference: this.heightReference(),
          },
        });

        if (positions.length > 0 && this.displayOptions.showLabels) {
          this.viewer.entities.add({
            id: `${m.id}_label`,
            name: `${m.name} Label`,
            position: positions[0],
            label: {
              text: `⚠️ ${m.name}`,
              heightReference: this.clampReference(),
              font: 'bold 12px "Inter", sans-serif',
              fillColor: outlineColor,
              outlineColor: Color.BLACK,
              outlineWidth: 4,
              style: 2 as any,
              verticalOrigin: VerticalOrigin.TOP,
            },
          });
        }
        continue;
      }

      // Handle Point & Circle: Tactical Units, LZ, Bombs/IEDs, HVT
      let lon = 0;
      let lat = 0;
      if (m.geometry.type === 'Point' || m.geometry.type === 'Circle') {
        lon = (m.geometry.coordinates as number[])[0];
        lat = (m.geometry.coordinates as number[])[1];
      }

      const kind = this.displayOptions.models3D ? modelKindFor(m.symbolIcon) : null;
      const heightOffset =
        (m.display?.height3D ?? 0) + this.displayOptions.elevationOffset3D + (kind ? AIRBORNE_ALTITUDE[kind] ?? 0 : 0);
      const position = Cartesian3.fromDegrees(lon, lat, heightOffset);

      const symbol = this.iconService.getMarkerSymbol(m, baseSize, isSelected, this.displayOptions.symbology);
      const iconScale = new NearFarScalar(1.5e2, 1.0, 8.0e6, 0.4);

      const remainVisible = m.display?.remainVisibleZoomOut3D ?? this.displayOptions.remainVisibleZoomOut3D;
      const distanceCondition = remainVisible ? undefined : new DistanceDisplayCondition(0, 75000);

      // Render 3D blast hemisphere for Bomb/IED
      if (m.typeId === 'bomb_ied' || m.symbolIcon === 'bomb' || m.typeId?.includes('explosive')) {
        const blastRadius = m.properties?.['blastRadius'] ? Number(m.properties['blastRadius']) : 50;
        const isDisarmed = m.properties?.['status'] === 'Disarmed';

        this.viewer.entities.add({
          id: `${m.id}_blast_zone`,
          name: `${m.name} Blast Zone`,
          position: Cartesian3.fromDegrees(lon, lat, 0),
          ellipsoid: {
            radii: new Cartesian3(blastRadius, blastRadius, blastRadius / 2),
            heightReference: this.clampReference(),
            material: isDisarmed
              ? Color.fromCssColorString('rgba(34, 197, 94, 0.25)')
              : Color.fromCssColorString('rgba(239, 68, 68, 0.35)'),
            outline: true,
            outlineColor: isDisarmed ? Color.fromCssColorString('#22c55e') : Color.fromCssColorString('#ef4444'),
            outlineWidth: 2,
          },
        });
      }

      // Render 3D LZ landing circle for Landing Zones
      if (m.typeId === 'extraction_lz' || m.typeId === 'infiltration_dz' || m.symbolIcon === 'helicopter') {
        this.viewer.entities.add({
          id: `${m.id}_lz_perimeter`,
          name: `${m.name} LZ Touchdown`,
          position: Cartesian3.fromDegrees(lon, lat, 2),
          ellipse: {
            semiMinorAxis: 40,
            semiMajorAxis: 40,
            heightReference: this.clampReference(),
            material: Color.fromCssColorString('rgba(16, 185, 129, 0.2)'),
            outline: true,
            outlineColor: Color.fromCssColorString('#10b981'),
            outlineWidth: 3,
          },
        });
      }

      const factionColor = FACTION_CONFIG[m.faction]?.color ?? '#9ca3af';

      // Range rings: dashed circles on the ground, labelled with their radius.
      const ringsOverlay = this.layers.overlays().rangeRings;
      (ringsOverlay.visible ? m.display?.rangeRings ?? [] : []).forEach((radius, i) => {
        if (!(radius > 0)) return;
        const ring: Cartesian3[] = [];
        const latR = (lat * Math.PI) / 180;
        for (let k = 0; k <= 96; k++) {
          const a = (k / 96) * 2 * Math.PI;
          const dLat = (radius * Math.cos(a)) / 111320;
          const dLon = (radius * Math.sin(a)) / (111320 * Math.cos(latR));
          ring.push(Cartesian3.fromDegrees(lon + dLon, lat + dLat));
        }
        const ringColor = Color.fromCssColorString(factionColor).withAlpha((isSelected ? 0.95 : 0.6) * ringsOverlay.opacity);
        this.viewer!.entities.add({
          id: `${m.id}_ring_${i}`,
          polyline: {
            positions: ring,
            width: isSelected ? 2.5 : 1.6,
            clampToGround: true,
            material: new PolylineDashMaterialProperty({ color: ringColor, dashLength: 18 }),
          },
        });
        this.viewer!.entities.add({
          id: `${m.id}_ring_${i}_label`,
          position: Cartesian3.fromDegrees(lon, lat + radius / 111320),
          label: {
            text: formatDistance(radius),
            font: '600 11px "Roboto Mono", monospace',
            fillColor: ringColor,
            outlineColor: Color.BLACK,
            outlineWidth: 3,
            style: 2 as any,
            verticalOrigin: VerticalOrigin.BOTTOM,
            heightReference: HeightReference.CLAMP_TO_GROUND,
            distanceDisplayCondition: new DistanceDisplayCondition(0, radius * 40),
          },
        });
      });

      // With a 3D model the icon and label float above / below it, pushed
      // further out when the camera is close enough for the model to grow.
      const modelPx = kind ? modelMinimumPixelSize(kind) : 0;
      const crossover = kind ? (modelFootprint(kind) * 1400) / (modelPx * 1.15) : 0;
      const modelOffsetScale = kind ? new NearFarScalar(crossover * 0.25, 4, crossover, 1) : undefined;
      const heading = this.headingFor(m, [lon, lat]);

      const unitEntity = this.viewer.entities.add({
        id: m.id,
        name: m.name,
        position,
        orientation: kind
          ? new ConstantProperty(Transforms.headingPitchRollQuaternion(position, new HeadingPitchRoll(heading, 0, 0)))
          : undefined,
        model: kind
          ? {
              uri: modelUrl(kind, factionColor),
              minimumPixelSize: modelPx,
              maximumScale: 4000,
              heightReference: this.heightReference(),
              // An opaque colour: translucent silhouettes wash over the whole model.
              silhouetteColor: isSelected ? Color.WHITE : Color.fromCssColorString(factionColor),
              silhouetteSize: isSelected ? 3 : 1,
              distanceDisplayCondition: distanceCondition,
            }
          : undefined,
        billboard: kind
          ? {
              image: symbol.url,
              width: symbol.width * 0.62,
              height: symbol.height * 0.62,
              verticalOrigin: VerticalOrigin.BOTTOM,
              pixelOffset: new Cartesian2(0, -(modelPx / 2 + 4)),
              pixelOffsetScaleByDistance: modelOffsetScale,
              heightReference: this.heightReference(),
              distanceDisplayCondition: distanceCondition,
            }
          : {
          heightReference: this.heightReference(),
          image: symbol.url,
          // Custom icons stand on the point; 2525 symbols are centred on
          // their frame (the echelon mark above it must not shift the frame).
          verticalOrigin: symbol.isStandard ? VerticalOrigin.CENTER : VerticalOrigin.BOTTOM,
          horizontalOrigin: HorizontalOrigin.CENTER,
          pixelOffset: symbol.isStandard
            ? new Cartesian2(symbol.width / 2 - symbol.anchorX, symbol.height / 2 - symbol.anchorY)
            : undefined,
          pixelOffsetScaleByDistance: symbol.isStandard ? iconScale : undefined,
          width: symbol.width,
          height: symbol.height,
          distanceDisplayCondition: distanceCondition,
          scaleByDistance: iconScale,
        },
        label: this.displayOptions.showLabels && m.display?.showLabel !== false
          ? {
              text: m.name,
              font: 'bold 12px "Inter", sans-serif',
              fillColor: Color.WHITE,
              outlineColor: Color.BLACK,
              outlineWidth: 3,
              style: 2 as any, // FILL_AND_OUTLINE
              verticalOrigin: VerticalOrigin.TOP,
              // 2525 symbols are centred on the point, so drop the label below
              // them; models get it below the model.
              pixelOffset: kind
                ? new Cartesian2(0, modelPx / 2 + 4)
                : symbol.isStandard
                  ? new Cartesian2(0, symbol.height - symbol.anchorY + 2)
                  : undefined,
              pixelOffsetScaleByDistance: kind ? modelOffsetScale : symbol.isStandard ? iconScale : undefined,
              heightReference: this.heightReference(),
              distanceDisplayCondition: distanceCondition,
              scaleByDistance: new NearFarScalar(1.5e2, 1.0, 8.0e6, 0.4),
            }
          : undefined,
      });

      // Aircraft: dashed drop line from the model to the ground below it.
      if (kind && (AIRBORNE_ALTITUDE[kind] ?? 0) > 0) {
        this.viewer.entities.add({
          id: `${m.id}_tether`,
          name: `${m.name} Altitude`,
          polyline: {
            positions: new CallbackProperty(() => {
              const p = unitEntity.position?.getValue(JulianDate.now());
              if (!p) return [];
              const c = Cartographic.fromCartesian(p);
              // With terrain the model flies at its height above the local ground.
              const ground = this.displayOptions.terrain3D ? this.viewer?.scene.globe.getHeight(c) ?? 0 : 0;
              return [
                Cartesian3.fromRadians(c.longitude, c.latitude, ground),
                Cartesian3.fromRadians(c.longitude, c.latitude, ground + c.height),
              ];
            }, false),
            width: 1.5,
            material: new PolylineDashMaterialProperty({ color: Color.fromCssColorString(factionColor).withAlpha(0.8) }),
          },
        });
      }

      // ── Render 3D Movement Roadmap Corridors & Waypoints ──
      if (m.movementPlan?.enabled && m.movementPlan.waypoints && m.movementPlan.waypoints.length > 0) {
        const routePoints = [
          Cartesian3.fromDegrees(lon, lat, 10),
          ...m.movementPlan.waypoints.map((wp) => Cartesian3.fromDegrees(wp.coordinates[0], wp.coordinates[1], 10)),
        ];

        const isFriendly = m.faction === 'FRIENDLY';
        const isHostile = m.faction === 'HOSTILE';
        const routeColor = isFriendly
          ? Color.fromCssColorString('#00d4ff')
          : isHostile
          ? Color.fromCssColorString('#ef4444')
          : Color.fromCssColorString('#f59e0b');

        this.viewer.entities.add({
          id: `${m.id}_3d_roadmap`,
          name: `${m.name} Roadmap`,
          polyline: {
            positions: routePoints,
            width: isSelected ? 5 : 3,
            material: routeColor,
            clampToGround: true,
          },
        });

        // Simulation trail: solid line over the distance already covered.
        // A CallbackProperty lets the line grow without rebuilding entities.
        if (hasPlayableRoadmap(m)) {
          this.unitEntities.set(m.id, { entity: unitEntity, marker: m, height: heightOffset, modeled: !!kind });
          this.viewer.entities.add({
            id: `${m.id}_3d_trail`,
            name: `${m.name} Distance Covered`,
            polyline: {
              positions: new CallbackProperty(() => this.trailPositions.get(m.id) ?? [], false),
              clampToGround: this.displayOptions.terrain3D,
              width: isSelected ? 7 : 5,
              material: routeColor.withAlpha(0.95),
            },
          });
        }

        // 3D Waypoint beacons
        for (const wp of m.movementPlan.waypoints) {
          const wpPos = Cartesian3.fromDegrees(wp.coordinates[0], wp.coordinates[1], 12);
          this.viewer.entities.add({
            id: `${m.id}_wp_${wp.id}`,
            name: wp.name,
            position: wpPos,
            point: {
              heightReference: this.heightReference(),
              pixelSize: isSelected ? 12 : 9,
              color: routeColor,
              outlineColor: Color.BLACK,
              outlineWidth: 2,
            },
            label: {
              text: `WP ${wp.order}: ${wp.name}`,
              heightReference: this.heightReference(),
              font: 'bold 11px "Inter", sans-serif',
              fillColor: routeColor,
              outlineColor: Color.BLACK,
              outlineWidth: 3,
              style: 2 as any,
              verticalOrigin: VerticalOrigin.BOTTOM,
              pixelOffset: new Cartesian2(0, -12),
              scaleByDistance: new NearFarScalar(1.5e2, 1.0, 5.0e4, 0.4),
            },
          });
        }
      }
    }

    // Re-rendering resets positions to the start; restore sim state.
    this.applySimulation3D();
  }

  /** Puts every unit with a roadmap where it is at the current mission time. */
  private applySimulation3D(): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;
    const elapsed = this.simProgress * this.militaryService.simulationTotalMinutes;

    for (const [id, { entity, marker, height, modeled }] of this.unitEntities) {
      const origin = getMarkerOrigin(marker);
      if (!origin || !marker.movementPlan) continue;
      const sim = simulatePosition(origin, marker.movementPlan, elapsed);

      const pos = Cartesian3.fromDegrees(sim.coordinates[0], sim.coordinates[1], height);
      if (entity.position instanceof ConstantPositionProperty) {
        entity.position.setValue(pos);
      } else {
        entity.position = new ConstantPositionProperty(pos);
      }

      // Models face along the leg they are on (or toward the first waypoint).
      if (modeled) {
        const path = sim.traveledPath;
        const heading =
          path.length >= 2
            ? this.toCesiumHeading(bearingDegrees(path[path.length - 2], path[path.length - 1]))
            : this.headingFor(marker, origin);
        const q = Transforms.headingPitchRollQuaternion(pos, new HeadingPitchRoll(heading, 0, 0));
        if (entity.orientation instanceof ConstantProperty) entity.orientation.setValue(q);
        else entity.orientation = new ConstantProperty(q);
      }

      this.trailPositions.set(
        id,
        sim.traveledPath.length < 2
          ? []
          : sim.traveledPath.map((c) => Cartesian3.fromDegrees(c[0], c[1], 12))
      );
    }
  }

  /**
   * Cesium model heading (radians) for a compass bearing. With Cesium's glTF
   * axis conversion our models' +X (their front) points north at heading 0,
   * and heading turns clockwise, so heading equals the bearing.
   */
  private toCesiumHeading(bearingDeg: number): number {
    return CesiumMath.toRadians(bearingDeg);
  }

  /** Resting heading: toward the first waypoint, else a stored `heading` property, else north. */
  private headingFor(m: TacticalMarker, at: [number, number]): number {
    const first = m.movementPlan?.enabled ? m.movementPlan.waypoints?.[0] : undefined;
    if (first) return this.toCesiumHeading(bearingDegrees(at, first.coordinates));
    const stored = Number(m.properties?.['heading']);
    return this.toCesiumHeading(Number.isFinite(stored) ? stored : 0);
  }

  /** With 3D terrain on, point symbols sit relative to the ground instead of the ellipsoid. */
  /** Real elevation (AWS Terrain Tiles) or the smooth ellipsoid. */
  private applyTerrain(): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;
    const on = this.displayOptions.terrain3D;
    this.viewer.terrainProvider = on ? createTerrariumTerrain(this.elevation) : new EllipsoidTerrainProvider();
    // With relief, things behind hills should be hidden by them.
    this.viewer.scene.globe.depthTestAgainstTerrain = on;
  }

  /** Ground-hugging reference for flat shapes (circles, polygons). */
  private clampReference(): HeightReference {
    return this.displayOptions.terrain3D ? HeightReference.CLAMP_TO_GROUND : HeightReference.NONE;
  }

  private heightReference(): HeightReference {
    return this.displayOptions.terrain3D ? HeightReference.RELATIVE_TO_GROUND : HeightReference.NONE;
  }

  private updateAllEntities(): void {
    this.renderMarkers3D(this.lastMarkers);
  }

  // ── Camera sync with the 2D map ─────────────────────────────────────────
  // Both views share "ground meters per pixel" through the zoom level. Here it
  // is converted to a camera distance using the real canvas width and FOV.

  /** Horizontal field of view in radians (Cesium's fov is the wider axis). */
  private horizontalFov(): number {
    const canvas = this.viewer!.scene.canvas;
    const fov = (this.viewer!.camera.frustum as PerspectiveFrustum).fov ?? Math.PI / 3;
    const aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1);
    return aspect >= 1 ? fov : 2 * Math.atan(aspect * Math.tan(fov / 2));
  }

  private zoomToRange(zoom: number, lat: number): number {
    const width = this.viewer!.scene.canvas.clientWidth || 1200;
    return (groundResolution(zoom, lat) * width) / (2 * Math.tan(this.horizontalFov() / 2));
  }

  private rangeToZoom(range: number, lat: number): number {
    const width = this.viewer!.scene.canvas.clientWidth || 1200;
    const visibleWidth = 2 * range * Math.tan(this.horizontalFov() / 2);
    return zoomFromGroundResolution(visibleWidth / width, lat);
  }

  /** Points the camera at `cam.center` from the matching distance. */
  private applyCamera(cam: CameraState, durationSec: number): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;
    const target = Cartesian3.fromDegrees(cam.center.lon, cam.center.lat, 0);
    const range = this.zoomToRange(cam.zoom ?? 13, cam.center.lat);
    // Keep a tilt the user set in 3D; coming from 2D, look straight down.
    const pitchDeg = cam.pitch !== undefined && cam.pitch < -5 ? cam.pitch : -89.5;
    const offset = new HeadingPitchRange(
      CesiumMath.toRadians(cam.heading ?? 0),
      CesiumMath.toRadians(pitchDeg),
      range
    );

    if (durationSec > 0) {
      this.viewer.camera.flyToBoundingSphere(new BoundingSphere(target, 1), {
        offset,
        duration: durationSec,
      });
    } else {
      this.viewer.camera.lookAt(target, offset);
      this.viewer.camera.lookAtTransform(Matrix4.IDENTITY); // release so the user can orbit
    }
  }

  /** Reports the point at the centre of the screen and the view scale. */
  private publishCamera(): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;
    const { camera, scene } = this.viewer;
    const canvas = scene.canvas;
    const centerPx = new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
    const picked = camera.pickEllipsoid(centerPx, scene.globe.ellipsoid);

    let lat: number;
    let lon: number;
    let range: number;
    if (picked) {
      const c = Cartographic.fromCartesian(picked);
      lat = CesiumMath.toDegrees(c.latitude);
      lon = CesiumMath.toDegrees(c.longitude);
      range = Cartesian3.distance(camera.positionWC, picked);
    } else {
      // Looking at the sky: fall back to the point under the camera.
      const c = camera.positionCartographic;
      lat = CesiumMath.toDegrees(c.latitude);
      lon = CesiumMath.toDegrees(c.longitude);
      range = c.height;
    }

    this.viewportSync.updateFrom3D({
      center: { lat, lon },
      zoom: this.rangeToZoom(range, lat),
      altitude: range,
      heading: CesiumMath.toDegrees(camera.heading),
      pitch: CesiumMath.toDegrees(camera.pitch),
    });
  }

  resetView(): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;
    this.viewer.camera.flyTo({
      destination: Cartesian3.fromDegrees(24.21, 56.95, 12000),
      duration: 1.5,
    });
  }

  toggleTerrain(): void {
    this.wireframe = !this.wireframe;
    if (this.viewer && !this.viewer.isDestroyed()) {
      this.viewer.scene.globe.showGroundAtmosphere = !this.wireframe;
    }
  }
}
