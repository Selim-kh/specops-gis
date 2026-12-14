import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  OnDestroy,
  OnInit,
  ChangeDetectorRef,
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
  defined,
  DistanceDisplayCondition,
  NearFarScalar,
  VerticalOrigin,
  HorizontalOrigin,
} from 'cesium';

import { ViewportSyncService } from '../../core/services/viewport-sync.service';
import {
  MilitaryOperationsService,
  GlobalDisplayOptions,
} from '../../core/services/military-operations.service';
import { TacticalIconService } from '../../core/services/tactical-icon.service';
import { TacticalMarker } from '../../core/models/military.model';
import { CARTO_CONFIG } from '../../core/constants/map.constants';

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

      <!-- Live Selection Badge -->
      @if (selectedMarker) {
        <div class="selected-3d-card animate-slide-in">
          <div class="card-tag">{{ selectedMarker.typeName }}</div>
          <div class="card-title">{{ selectedMarker.name }}</div>
          <div class="card-meta">
            <span>Alt: {{ selectedMarker.display.height3D || 0 }}m</span>
            <span>Status: {{ selectedMarker.verification }}</span>
          </div>
        </div>
      }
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

      .selected-3d-card {
        position: absolute;
        bottom: 24px;
        left: 20px;
        background: rgba(13, 17, 23, 0.95);
        border: 1px solid rgba(0, 212, 255, 0.4);
        border-radius: 8px;
        padding: 10px 14px;
        min-width: 180px;
        z-index: 100;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.7), 0 0 15px rgba(0, 212, 255, 0.2);
        backdrop-filter: blur(12px);
      }

      .card-tag {
        font-size: 9px;
        font-weight: 700;
        color: #8b949e;
        text-transform: uppercase;
        margin-bottom: 3px;
      }

      .card-title {
        font-size: 13px;
        font-weight: 700;
        color: #f0f6fc;
        margin-bottom: 4px;
      }

      .card-meta {
        font-size: 10px;
        color: #00d4ff;
        display: flex;
        gap: 12px;
      }
    `,
  ],
})
export class Map3dComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('cesiumContainer') cesiumContainer!: ElementRef<HTMLDivElement>;

  private destroy$ = new Subject<void>();
  private viewer: Viewer | null = null;
  private handler: ScreenSpaceEventHandler | null = null;

  wireframe = false;
  selectedMarkerId: string | null = null;
  selectedMarker: TacticalMarker | null = null;
  displayOptions: GlobalDisplayOptions = {
    iconSize: 'md',
    showLabels: true,
    opacity: 1,
    showGrid: false,
    minZoomThreshold: 3,
    elevationOffset3D: 0,
    remainVisibleZoomOut3D: true,
  };

  constructor(
    private viewportSync: ViewportSyncService,
    private militaryService: MilitaryOperationsService,
    private iconService: TacticalIconService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    // Listen to selected marker
    this.militaryService.selectedMarker$
      .pipe(takeUntil(this.destroy$))
      .subscribe((marker) => {
        this.selectedMarker = marker;
        this.selectedMarkerId = marker?.id || null;
        this.cdr.markForCheck();
      });

    // Listen to display options
    this.militaryService.displayOptions$
      .pipe(takeUntil(this.destroy$))
      .subscribe((opts) => {
        this.displayOptions = opts;
        this.updateAllEntities();
      });

    // Listen to filtered markers stream (shared with 2D)
    this.militaryService.filteredMarkers$
      .pipe(takeUntil(this.destroy$))
      .subscribe((markers) => {
        this.renderMarkers3D(markers);
      });
  }

  ngAfterViewInit(): void {
    this.initCesium();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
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
      const darkProvider = new UrlTemplateImageryProvider({
        url: CARTO_CONFIG.rasterDark3DUrl,
        maximumLevel: 19,
      });
      const darkLayer = new ImageryLayer(darkProvider);

      this.viewer = new Viewer(this.cesiumContainer.nativeElement, {
        baseLayer: darkLayer,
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

      // Fly to initial tactical zone
      this.resetView();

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

      // Render initial markers
      this.renderMarkers3D(this.militaryService.currentMarkers);
    } catch (err) {
      console.warn('[Cesium 3D] WebGL or container init fallback:', err);
    }
  }

  private renderMarkers3D(markers: TacticalMarker[]): void {
    if (!this.viewer || this.viewer.isDestroyed()) return;

    this.viewer.entities.removeAll();

    const sizeMap = { sm: 28, md: 38, lg: 48 };
    const baseSize = sizeMap[this.displayOptions.iconSize] || 38;

    for (const m of markers) {
      if (!m.visible) continue;

      const isSelected = m.id === this.selectedMarkerId;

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
          },
        });

        if (positions.length > 0 && this.displayOptions.showLabels) {
          this.viewer.entities.add({
            id: `${m.id}_label`,
            name: `${m.name} Label`,
            position: positions[0],
            label: {
              text: `⚠️ ${m.name}`,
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

      const heightOffset = (m.display?.height3D ?? 0) + this.displayOptions.elevationOffset3D;
      const position = Cartesian3.fromDegrees(lon, lat, heightOffset);

      const iconUrl = this.iconService.generateMarkerDataUrl({
        symbolIcon: m.symbolIcon,
        faction: m.faction,
        verification: m.verification,
        size: baseSize,
        isSelected,
      });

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
            material: Color.fromCssColorString('rgba(16, 185, 129, 0.2)'),
            outline: true,
            outlineColor: Color.fromCssColorString('#10b981'),
            outlineWidth: 3,
          },
        });
      }

      this.viewer.entities.add({
        id: m.id,
        name: m.name,
        position,
        billboard: {
          image: iconUrl,
          verticalOrigin: VerticalOrigin.BOTTOM,
          horizontalOrigin: HorizontalOrigin.CENTER,
          width: baseSize,
          height: baseSize,
          distanceDisplayCondition: distanceCondition,
          scaleByDistance: new NearFarScalar(1.5e2, 1.0, 8.0e6, 0.4),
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
              distanceDisplayCondition: distanceCondition,
              scaleByDistance: new NearFarScalar(1.5e2, 1.0, 8.0e6, 0.4),
            }
          : undefined,
      });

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

        // 3D Waypoint beacons
        for (const wp of m.movementPlan.waypoints) {
          const wpPos = Cartesian3.fromDegrees(wp.coordinates[0], wp.coordinates[1], 12);
          this.viewer.entities.add({
            id: `${m.id}_wp_${wp.id}`,
            name: wp.name,
            position: wpPos,
            point: {
              pixelSize: isSelected ? 12 : 9,
              color: routeColor,
              outlineColor: Color.BLACK,
              outlineWidth: 2,
            },
            label: {
              text: `WP ${wp.order}: ${wp.name}`,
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
  }

  private updateAllEntities(): void {
    this.renderMarkers3D(this.militaryService.currentMarkers);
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
