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

// OpenLayers imports
import Map from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import Graticule from 'ol/layer/Graticule';
import OSM from 'ol/source/OSM';
import XYZ from 'ol/source/XYZ';
import VectorSource from 'ol/source/Vector';
import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import Polygon from 'ol/geom/Polygon';
import CircleGeom from 'ol/geom/Circle';
import { fromLonLat, toLonLat } from 'ol/proj';
import { Style, Icon, Stroke, Fill, Text, Circle as CircleStyle } from 'ol/style';
import Draw from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import { getLength } from 'ol/sphere';

// Core GIS and Military services
import { ViewportSyncService } from '../../core/services/viewport-sync.service';
import {
  MilitaryOperationsService,
  GlobalDisplayOptions,
} from '../../core/services/military-operations.service';
import { TacticalIconService } from '../../core/services/tactical-icon.service';
import {
  TacticalMarker,
  DrawingToolType,
  FactionStatus,
  VerificationStatus,
  FACTION_CONFIG,
  VERIFICATION_CONFIG,
  CatalogItem,
} from '../../core/models/military.model';
import { CARTO_CONFIG } from '../../core/constants/map.constants';

@Component({
  selector: 'app-map-2d',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="map-viewport-container">
      <!-- OpenLayers Map Canvas -->
      <div
        class="map-canvas"
        #mapContainer
        id="map-2d-canvas"
        (dragover)="onDragOver($event)"
        (drop)="onFileDrop($event)"
      ></div>

      <!-- Tactical Map Overlay Controls -->
      <div class="tactical-hud-controls">
        <!-- Base Layer Switcher -->
        <div class="hud-pill-group">
          <button
            class="hud-pill-btn"
            [class.active]="activeBaseLayer === 'dark'"
            (click)="setBaseLayer('dark')"
            title="Tactical Dark Base Map"
          >
            Tactical Dark
          </button>
          <button
            class="hud-pill-btn"
            [class.active]="activeBaseLayer === 'satellite'"
            (click)="setBaseLayer('satellite')"
            title="Satellite Imagery"
          >
            Satellite
          </button>
          <button
            class="hud-pill-btn"
            [class.active]="activeBaseLayer === 'osm'"
            (click)="setBaseLayer('osm')"
            title="OpenStreetMap Topo"
          >
            Street / Topo
          </button>
        </div>

        <!-- Quick View Actions -->
        <div class="hud-action-group">
          <button class="hud-icon-btn" (click)="zoomIn()" title="Zoom In (+)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
          </button>
          <button class="hud-icon-btn" (click)="zoomOut()" title="Zoom Out (-)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
          </button>
          <button class="hud-icon-btn" (click)="resetNorth()" title="Reset North">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polygon points="12 2 19 21 12 17 5 21 12 2"></polygon>
            </svg>
          </button>
          <button class="hud-icon-btn" (click)="fitAllFeatures()" title="Fit Operational Area">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
            </svg>
          </button>
          <button
            class="hud-icon-btn"
            [class.active]="displayOptions.showGrid"
            (click)="toggleGrid()"
            title="Toggle MGRS / Coordinate Grid"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="18" height="18" rx="2"/>
              <path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>
            </svg>
          </button>
        </div>
      </div>

      <!-- Quick Tactical Mode Bar (Floating Bottom-Center) -->
      <div class="tactical-mode-dock">
        <div class="dock-title">TACTICAL SUITE</div>
        <div class="dock-divider"></div>

        <!-- Select -->
        <button
          class="dock-btn"
          [class.active]="activeTool === 'SELECT'"
          (click)="selectTool('SELECT')"
          title="Select & Reposition Elements"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M5 3l14 9-7 1-4 6z" />
          </svg>
          <span>Select</span>
        </button>

        <!-- Place Current Catalog Object -->
        <button
          class="dock-btn unit-btn"
          [class.active]="activeTool === 'POINT'"
          (click)="selectTool('POINT')"
          [title]="'Place ' + activeCatalogItem.name + ' on Map'"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="8"/>
            <line x1="12" y1="8" x2="12" y2="16"/>
            <line x1="8" y1="12" x2="16" y2="12"/>
          </svg>
          <span>Deploy: {{ activeCatalogItem.name }}</span>
        </button>

        <!-- Line -->
        <button
          class="dock-btn"
          [class.active]="activeTool === 'LINE'"
          (click)="selectTool('LINE')"
          title="Draw Tactical Line / Corridor"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="#00d4ff" stroke-width="2">
            <path d="M4 19L20 5"/>
            <circle cx="4" cy="19" r="2"/>
            <circle cx="20" cy="5" r="2"/>
          </svg>
          <span>Line</span>
        </button>

        <!-- Freehand -->
        <button
          class="dock-btn"
          [class.active]="activeTool === 'FREEHAND'"
          (click)="selectTool('FREEHAND')"
          title="Freehand Tactical Drawing"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2">
            <path d="M12 19l7-7 3 3-7 7-3-3z"/>
            <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/>
          </svg>
          <span>Freehand</span>
        </button>

        <!-- Circle / Radius -->
        <button
          class="dock-btn"
          [class.active]="activeTool === 'CIRCLE'"
          (click)="selectTool('CIRCLE')"
          title="Draw Circle or Security Perimeter"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="#a855f7" stroke-width="2">
            <circle cx="12" cy="12" r="9"/>
            <line x1="12" y1="12" x2="21" y2="12"/>
          </svg>
          <span>Radius</span>
        </button>

        <!-- Polygon / Area -->
        <button
          class="dock-btn"
          [class.active]="activeTool === 'POLYGON'"
          (click)="selectTool('POLYGON')"
          title="Draw Tactical Area / Boundary"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2">
            <polygon points="12 3 21 8 18 19 6 19 3 8"/>
          </svg>
          <span>Polygon</span>
        </button>

        <!-- Text Label -->
        <button
          class="dock-btn"
          [class.active]="activeTool === 'TEXT_LABEL'"
          (click)="selectTool('TEXT_LABEL')"
          title="Place Text Label Annotation"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2">
            <polyline points="4 7 4 4 20 4 20 7"/>
            <line x1="9" y1="20" x2="15" y2="20"/>
            <line x1="12" y1="4" x2="12" y2="20"/>
          </svg>
          <span>Text</span>
        </button>

        <!-- Measure Range -->
        <button
          class="dock-btn"
          [class.active]="activeTool === 'MEASURE'"
          (click)="selectTool('MEASURE')"
          title="Measure Tactical Range"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 7l18 0M3 12h4m10 0h4M3 17l18 0"/>
          </svg>
          <span>Measure</span>
        </button>
      </div>

      <!-- Live Hover Unit Tooltip -->
      @if (hoveredMarker) {
        <div
          class="tactical-unit-tooltip"
          [style.left.px]="tooltipX"
          [style.top.px]="tooltipY"
        >
          <div class="tooltip-header">
            <span
              class="faction-tag"
              [style.background]="getFactionBg(hoveredMarker.faction)"
              [style.color]="getFactionColor(hoveredMarker.faction)"
              [style.borderColor]="getFactionColor(hoveredMarker.faction)"
            >
              {{ getFactionLabel(hoveredMarker.faction) }}
            </span>
            <span
              class="verif-tag"
              [style.background]="getVerifBadgeColor(hoveredMarker.verification)"
              [style.color]="getVerifTextColor(hoveredMarker.verification)"
            >
              {{ getVerifIcon(hoveredMarker.verification) }} {{ hoveredMarker.verification }}
            </span>
          </div>

          <div class="unit-title">{{ hoveredMarker.name }}</div>

          <div class="tooltip-detail">
            <span class="label">Type:</span>
            <span class="val">{{ hoveredMarker.typeName }}</span>
          </div>

          @if (hoveredMarker.category === 'HAZARDS_INCIDENTS') {
            <div class="hazard-alert-pill">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#f97316" stroke-width="2">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                <line x1="12" y1="9" x2="12" y2="13"/>
                <line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
              <span>VISIBLE HAZARD REPORT</span>
            </div>
          }

          <div class="tooltip-detail">
            <span class="label">Source:</span>
            <span class="val">{{ hoveredMarker.source }}</span>
          </div>

          @if (hoveredMarker.lastUpdated) {
            <div class="tooltip-detail">
              <span class="label">Reported:</span>
              <span class="val">{{ hoveredMarker.lastUpdated | date:'HH:mm:ss' }}</span>
            </div>
          }

          @if (hoveredMarker.description) {
            <div class="tooltip-notes">{{ hoveredMarker.description }}</div>
          }
        </div>
      }

      <!-- Notification Toast -->
      @if (notificationMessage) {
        <div class="notification-toast animate-slide-in">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#00d4ff" stroke-width="2">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          <span>{{ notificationMessage }}</span>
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
        overflow: hidden;
      }

      .map-viewport-container {
        width: 100%;
        height: 100%;
        position: relative;
        background: #0d1117;
      }

      .map-canvas {
        width: 100%;
        height: 100%;
      }

      /* Tactical HUD Overlay */
      .tactical-hud-controls {
        position: absolute;
        top: 14px;
        left: 16px;
        display: flex;
        gap: 12px;
        z-index: 100;
        pointer-events: none;
      }

      .hud-pill-group,
      .hud-action-group {
        display: flex;
        background: rgba(13, 17, 23, 0.88);
        border: 1px solid rgba(48, 54, 61, 0.9);
        border-radius: 8px;
        padding: 3px;
        backdrop-filter: blur(12px);
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
        pointer-events: auto;
      }

      .hud-pill-btn {
        background: transparent;
        border: none;
        color: #8b949e;
        padding: 6px 13px;
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        border-radius: 5px;
        cursor: pointer;
        transition: all 0.15s ease;

        &:hover {
          color: #e6edf3;
          background: rgba(255, 255, 255, 0.06);
        }

        &.active {
          color: #00d4ff;
          background: rgba(0, 212, 255, 0.14);
          box-shadow: 0 0 10px rgba(0, 212, 255, 0.2);
        }
      }

      .hud-icon-btn {
        background: transparent;
        border: none;
        color: #8b949e;
        width: 32px;
        height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 5px;
        cursor: pointer;
        transition: all 0.15s ease;

        svg {
          width: 16px;
          height: 16px;
        }

        &:hover {
          color: #e6edf3;
          background: rgba(255, 255, 255, 0.08);
        }

        &.active {
          color: #00d4ff;
          background: rgba(0, 212, 255, 0.15);
        }
      }

      /* Bottom-Center Floating Tactical Dock */
      .tactical-mode-dock {
        position: absolute;
        bottom: 22px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(13, 17, 23, 0.92);
        border: 1px solid rgba(0, 212, 255, 0.35);
        border-radius: 12px;
        padding: 5px 12px;
        display: flex;
        align-items: center;
        gap: 6px;
        backdrop-filter: blur(16px);
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.65), 0 0 20px rgba(0, 212, 255, 0.15);
        z-index: 100;
        max-width: 95vw;
        overflow-x: auto;
      }

      .dock-title {
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 1px;
        color: #00d4ff;
        padding: 0 6px;
        white-space: nowrap;
      }

      .dock-divider {
        width: 1px;
        height: 22px;
        background: rgba(48, 54, 61, 0.8);
        margin: 0 4px;
      }

      .dock-btn {
        background: rgba(22, 27, 34, 0.6);
        border: 1px solid rgba(48, 54, 61, 0.8);
        color: #8b949e;
        border-radius: 7px;
        padding: 6px 10px;
        font-size: 11px;
        font-weight: 600;
        display: flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: nowrap;

        svg {
          width: 15px;
          height: 15px;
          flex-shrink: 0;
        }

        &:hover {
          color: #e6edf3;
          background: rgba(255, 255, 255, 0.08);
          border-color: rgba(255, 255, 255, 0.2);
        }

        &.active {
          color: #ffffff;
          background: rgba(0, 212, 255, 0.2);
          border-color: #00d4ff;
          box-shadow: 0 0 12px rgba(0, 212, 255, 0.35);
        }
      }

      /* Tooltip */
      .tactical-unit-tooltip {
        position: absolute;
        pointer-events: none;
        background: rgba(13, 17, 23, 0.96);
        border: 1px solid rgba(0, 212, 255, 0.4);
        border-radius: 8px;
        padding: 10px 14px;
        min-width: 200px;
        max-width: 280px;
        z-index: 300;
        transform: translate(14px, 14px);
        backdrop-filter: blur(14px);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.75), 0 0 15px rgba(0, 212, 255, 0.2);
      }

      .tooltip-header {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 6px;
      }

      .faction-tag {
        font-size: 9px;
        font-weight: 700;
        padding: 2px 6px;
        border-radius: 4px;
        border: 1px solid;
        text-transform: uppercase;
        letter-spacing: 0.5px;
      }

      .verif-tag {
        font-size: 9px;
        font-weight: 700;
        padding: 2px 6px;
        border-radius: 4px;
        text-transform: capitalize;
      }

      .unit-title {
        font-size: 13px;
        font-weight: 700;
        color: #f0f6fc;
        margin-bottom: 5px;
      }

      .hazard-alert-pill {
        display: flex;
        align-items: center;
        gap: 5px;
        background: rgba(249, 115, 22, 0.16);
        border: 1px solid #f97316;
        border-radius: 4px;
        padding: 2px 6px;
        font-size: 9px;
        font-weight: 800;
        color: #f97316;
        margin-bottom: 6px;
        letter-spacing: 0.5px;
      }

      .tooltip-detail {
        font-size: 11px;
        display: flex;
        gap: 6px;
        margin-bottom: 3px;
        color: #8b949e;

        .label {
          color: #8b949e;
        }

        .val {
          color: #e6edf3;
          font-weight: 500;
        }
      }

      .tooltip-notes {
        font-size: 10px;
        color: #8b949e;
        line-height: 1.4;
        border-top: 1px solid rgba(48, 54, 61, 0.6);
        padding-top: 5px;
        margin-top: 5px;
      }

      /* Notification Toast */
      .notification-toast {
        position: absolute;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(13, 17, 23, 0.95);
        border: 1px solid #00d4ff;
        border-radius: 6px;
        padding: 10px 18px;
        display: flex;
        align-items: center;
        gap: 10px;
        color: #e6edf3;
        font-size: 13px;
        font-weight: 500;
        box-shadow: 0 8px 30px rgba(0, 0, 0, 0.7), 0 0 15px rgba(0, 212, 255, 0.3);
        z-index: 200;
      }
    `,
  ],
})
export class Map2dComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('mapContainer') mapContainer!: ElementRef<HTMLDivElement>;

  private destroy$ = new Subject<void>();
  private map!: Map;

  // Base Layers
  private osmLayer!: TileLayer<OSM>;
  private satelliteLayer!: TileLayer<XYZ>;
  private darkLayer!: TileLayer<XYZ>;

  // Vector Layers
  private tacticalGraphicsSource = new VectorSource();
  private tacticalGraphicsLayer!: VectorLayer<VectorSource>;

  private markersSource = new VectorSource();
  private markersLayer!: VectorLayer<VectorSource>;

  private measureSource = new VectorSource();
  private measureLayer!: VectorLayer<VectorSource>;

  private graticuleLayer!: Graticule;

  // Interactions
  private activeDrawInteraction: Draw | null = null;
  private modifyInteraction: Modify | null = null;

  // State
  activeBaseLayer: 'dark' | 'satellite' | 'osm' = 'dark';
  activeTool: DrawingToolType = 'SELECT';
  activeCatalogItem!: CatalogItem;
  selectedMarkerId: string | null = null;
  displayOptions: GlobalDisplayOptions = {
    iconSize: 'md',
    showLabels: true,
    opacity: 1,
    showGrid: false,
    minZoomThreshold: 3,
    elevationOffset3D: 0,
    remainVisibleZoomOut3D: true,
  };

  // Hover Tooltip
  hoveredMarker: TacticalMarker | null = null;
  tooltipX = 0;
  tooltipY = 0;

  // Notification
  notificationMessage: string | null = null;
  private notificationTimer: any = null;

  constructor(
    private viewportSync: ViewportSyncService,
    private militaryService: MilitaryOperationsService,
    private iconService: TacticalIconService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    // Listen to active tool changes
    this.militaryService.activeTool$
      .pipe(takeUntil(this.destroy$))
      .subscribe((tool) => {
        this.activeTool = tool;
        this.setupToolInteractions(tool);
        this.cdr.markForCheck();
      });

    // Listen to active catalog item
    this.militaryService.activeCatalogItem$
      .pipe(takeUntil(this.destroy$))
      .subscribe((item) => {
        this.activeCatalogItem = item;
        this.cdr.markForCheck();
      });

    // Listen to selected marker
    this.militaryService.selectedMarkerId$
      .pipe(takeUntil(this.destroy$))
      .subscribe((id) => {
        this.selectedMarkerId = id;
        this.tacticalGraphicsSource.changed();
        this.markersSource.changed();
        this.cdr.markForCheck();
      });

    // Listen to display options
    this.militaryService.displayOptions$
      .pipe(takeUntil(this.destroy$))
      .subscribe((opts) => {
        this.displayOptions = opts;
        if (this.graticuleLayer) {
          this.graticuleLayer.setVisible(opts.showGrid);
        }
        if (this.markersLayer) {
          this.markersLayer.setOpacity(opts.opacity);
        }
        this.markersSource.changed();
        this.tacticalGraphicsSource.changed();
        this.cdr.markForCheck();
      });

    // Listen to filtered markers stream (shared 2D/3D model)
    this.militaryService.filteredMarkers$
      .pipe(takeUntil(this.destroy$))
      .subscribe((markers) => {
        this.renderMarkers(markers);
      });
  }

  ngAfterViewInit(): void {
    this.initMap();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.notificationTimer) clearTimeout(this.notificationTimer);
    if (this.map) {
      this.map.setTarget(undefined);
    }
  }

  // ── OpenLayers Map Initialization ─────────────────────────────────────────
  private initMap(): void {
    // 1. Base Tile Layers
    this.darkLayer = new TileLayer({
      source: new XYZ({
        url: CARTO_CONFIG.rasterDarkUrl,
        attributions: '© OpenStreetMap, © CARTO',
        maxZoom: 19,
      }),
      visible: true,
    });

    this.satelliteLayer = new TileLayer({
      source: new XYZ({
        url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attributions: '© Esri World Imagery',
        maxZoom: 19,
      }),
      visible: false,
    });

    this.osmLayer = new TileLayer({
      source: new OSM(),
      visible: false,
    });

    // 2. Graticule Grid Layer
    this.graticuleLayer = new Graticule({
      strokeStyle: new Stroke({
        color: 'rgba(0, 212, 255, 0.35)',
        width: 1,
        lineDash: [4, 4],
      }),
      showLabels: true,
      wrapX: false,
      visible: this.displayOptions.showGrid,
    });

    // 3. Tactical Graphics Layer (Lines, Polygons, Circles)
    this.tacticalGraphicsLayer = new VectorLayer({
      source: this.tacticalGraphicsSource,
      style: (feature) => this.tacticalGraphicStyleFunction(feature as Feature),
      zIndex: 15,
    });

    // 4. Tactical Point Markers Layer (SVGs with Faction Shapes, Icons, Badges)
    this.markersLayer = new VectorLayer({
      source: this.markersSource,
      style: (feature) => this.markerStyleFunction(feature as Feature),
      zIndex: 25,
      opacity: this.displayOptions.opacity,
    });

    // 5. Measure Layer
    this.measureLayer = new VectorLayer({
      source: this.measureSource,
      style: new Style({
        fill: new Fill({ color: 'rgba(0, 212, 255, 0.2)' }),
        stroke: new Stroke({ color: '#00d4ff', width: 2, lineDash: [8, 4] }),
      }),
      zIndex: 35,
    });

    // Default center near tactical operations area
    const initialCenter = fromLonLat([24.21, 56.95]);

    this.map = new Map({
      target: this.mapContainer.nativeElement,
      layers: [
        this.darkLayer,
        this.satelliteLayer,
        this.osmLayer,
        this.graticuleLayer,
        this.tacticalGraphicsLayer,
        this.markersLayer,
        this.measureLayer,
      ],
      view: new View({
        center: initialCenter,
        zoom: 13,
        maxZoom: 19,
        minZoom: 3,
      }),
      controls: [],
    });

    // Modify interaction for dragging / repositioning
    this.modifyInteraction = new Modify({
      source: this.markersSource,
    });
    this.modifyInteraction.on('modifyend', (evt) => {
      evt.features.forEach((feat) => {
        const id = feat.getId() as string;
        const geom = feat.getGeometry();
        if (geom instanceof Point) {
          const coords = toLonLat(geom.getCoordinates()) as [number, number];
          const existing = this.militaryService.currentMarkers.find((m) => m.id === id);
          if (existing) {
            this.militaryService.updateMarker(
              {
                ...existing,
                geometry: { type: 'Point', coordinates: coords },
                lastUpdated: new Date().toISOString(),
              },
              `Moved to coordinates [${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}]`
            );
          }
        }
      });
    });
    this.map.addInteraction(this.modifyInteraction);

    // Sync Viewport state to ViewportSyncService
    this.map.on('moveend', () => {
      const view = this.map.getView();
      const centerCoord = view.getCenter();
      if (centerCoord) {
        const lonLat = toLonLat(centerCoord);
        this.viewportSync.updateFrom2D({
          center: { lon: lonLat[0], lat: lonLat[1] },
          zoom: view.getZoom() ?? 10,
          heading: view.getRotation() ?? 0,
        });
      }
    });

    // Pointer move listener for hover tooltip
    this.map.on('pointermove', (evt) => {
      if (evt.dragging) {
        this.hoveredMarker = null;
        this.cdr.markForCheck();
        return;
      }

      const pixel = this.map.getEventPixel(evt.originalEvent);
      const feature = this.map.forEachFeatureAtPixel(pixel, (f) => f);

      if (feature) {
        const featId = feature.getId() as string;
        const marker = this.militaryService.currentMarkers.find((m) => m.id === featId);
        if (marker) {
          this.hoveredMarker = marker;
          this.tooltipX = pixel[0];
          this.tooltipY = pixel[1];
          if (this.mapContainer?.nativeElement) {
            this.mapContainer.nativeElement.style.cursor = 'pointer';
          }
          this.cdr.markForCheck();
          return;
        }
      }

      this.hoveredMarker = null;
      if (this.mapContainer?.nativeElement) {
        this.mapContainer.nativeElement.style.cursor =
          this.activeTool === 'SELECT' ? 'default' : 'crosshair';
      }
      this.cdr.markForCheck();
    });

    // Click handler for selection, unit placement, and roadmap plotting
    this.map.on('click', (evt) => {
      // 1. If actively plotting a unit's movement roadmap, each click drops a new waypoint!
      if (this.militaryService.currentlyPlottedUnitId) {
        const coords = toLonLat(evt.coordinate) as [number, number];
        this.militaryService.addWaypointToUnit(this.militaryService.currentlyPlottedUnitId, coords);
        return;
      }

      if (this.activeTool === 'POINT') {
        const coords = toLonLat(evt.coordinate) as [number, number];
        this.dropActiveCatalogItem(coords);
        return;
      }

      if (this.activeTool === 'TEXT_LABEL') {
        const coords = toLonLat(evt.coordinate) as [number, number];
        this.dropTextAnnotation(coords);
        return;
      }

      if (this.activeTool === 'SELECT') {
        const pixel = this.map.getEventPixel(evt.originalEvent);
        const feature = this.map.forEachFeatureAtPixel(pixel, (f) => f);

        if (feature) {
          const featId = feature.getId() as string;
          const parentId = feature.get('parentMarkerId');
          this.militaryService.selectMarker(parentId || featId);
        } else {
          this.militaryService.selectMarker(null);
        }
      }
    });

    // Double-click stops roadmap plotting
    this.map.on('dblclick', (evt) => {
      if (this.militaryService.currentlyPlottedUnitId) {
        evt.preventDefault();
        this.militaryService.stopPlottingRoadmap();
      }
    });

    // Initial render
    this.renderMarkers(this.militaryService.currentMarkers);
  }

  // ── Render Tactical Markers to Vector Sources ──────────────────────────────
  private renderMarkers(markers: TacticalMarker[]): void {
    if (!this.tacticalGraphicsSource || !this.markersSource) return;

    this.tacticalGraphicsSource.clear();
    this.markersSource.clear();

    for (const m of markers) {
      if (!m.visible) continue;

      if (m.geometry.type === 'Point') {
        const olGeom = new Point(fromLonLat(m.geometry.coordinates));
        const olFeature = new Feature({ geometry: olGeom });
        olFeature.setId(m.id);
        olFeature.set('markerData', m);
        this.markersSource.addFeature(olFeature);

        // ── Render Unit Movement Roadmap (if unit has planned waypoints) ──
        if (m.movementPlan?.enabled && m.movementPlan.waypoints && m.movementPlan.waypoints.length > 0) {
          const startCoord = fromLonLat(m.geometry.coordinates);
          const wpCoords = m.movementPlan.waypoints.map((wp) => fromLonLat(wp.coordinates));
          const routeLine = new LineString([startCoord, ...wpCoords]);

          const routeFeat = new Feature({ geometry: routeLine });
          routeFeat.setId(`${m.id}_roadmap`);
          routeFeat.set('isRoadmap', true);
          routeFeat.set('markerData', m);
          routeFeat.set('parentMarkerId', m.id);
          this.tacticalGraphicsSource.addFeature(routeFeat);

          // Add individual waypoint nodes
          for (const wp of m.movementPlan.waypoints) {
            const wpPoint = new Point(fromLonLat(wp.coordinates));
            const wpFeat = new Feature({ geometry: wpPoint });
            wpFeat.setId(`${m.id}_wp_${wp.id}`);
            wpFeat.set('isWaypointNode', true);
            wpFeat.set('order', wp.order);
            wpFeat.set('wpName', wp.name);
            wpFeat.set('faction', m.faction);
            wpFeat.set('parentMarkerId', m.id);
            this.tacticalGraphicsSource.addFeature(wpFeat);
          }
        }
      } else if (m.geometry.type === 'LineString') {
        const coords = m.geometry.coordinates.map((c) => fromLonLat(c));
        const olGeom = new LineString(coords);
        const olFeature = new Feature({ geometry: olGeom });
        olFeature.setId(m.id);
        olFeature.set('markerData', m);
        this.tacticalGraphicsSource.addFeature(olFeature);
      } else if (m.geometry.type === 'Polygon') {
        const coords = m.geometry.coordinates.map((ring) => ring.map((c) => fromLonLat(c)));
        const olGeom = new Polygon(coords);
        const olFeature = new Feature({ geometry: olGeom });
        olFeature.setId(m.id);
        olFeature.set('markerData', m);
        this.tacticalGraphicsSource.addFeature(olFeature);
      } else if (m.geometry.type === 'Circle') {
        const center = fromLonLat(m.geometry.coordinates);
        const radiusMeters = m.geometry.radiusMeters || 500;
        const olGeom = new CircleGeom(center, radiusMeters);
        const olFeature = new Feature({ geometry: olGeom });
        olFeature.setId(m.id);
        olFeature.set('markerData', m);
        this.tacticalGraphicsSource.addFeature(olFeature);
      }
    }
  }

  // ── Tactical Graphic (Line, Polygon, Circle, Movement Roadmap) Styling ─────
  private tacticalGraphicStyleFunction(feature: Feature): Style | Style[] {
    // 1. Movement Roadmap Polyline Styling
    if (feature.get('isRoadmap')) {
      const parentMarker = feature.get('markerData') as TacticalMarker;
      const isParentSelected = parentMarker?.id === this.selectedMarkerId;
      const isFriendly = parentMarker?.faction === 'FRIENDLY';
      const isHostile = parentMarker?.faction === 'HOSTILE';
      const color = isFriendly ? '#00d4ff' : isHostile ? '#ef4444' : '#f59e0b';
      const glowColor = isFriendly ? 'rgba(0, 212, 255, 0.28)' : 'rgba(239, 68, 68, 0.28)';

      const totalKm = ((parentMarker?.movementPlan?.totalDistanceMeters || 0) / 1000).toFixed(2);
      const estMin = parentMarker?.movementPlan?.totalDurationMinutes || 0;

      return [
        new Style({
          stroke: new Stroke({
            color: glowColor,
            width: isParentSelected ? 10 : 6,
          }),
        }),
        new Style({
          stroke: new Stroke({
            color,
            width: isParentSelected ? 4 : 2.5,
            lineDash: [8, 5],
          }),
          text: new Text({
            text: `▶ ${parentMarker?.name} ROADMAP (${totalKm} km • ~${estMin}m)`,
            font: 'bold 10px "Inter", monospace',
            fill: new Fill({ color: '#ffffff' }),
            stroke: new Stroke({ color: '#0d1117', width: 3 }),
            placement: 'line',
            repeat: 350,
            overflow: true,
          }),
        }),
      ];
    }

    // 2. Movement Waypoint Node Badge Styling
    if (feature.get('isWaypointNode')) {
      const order = feature.get('order') || 1;
      const wpName = feature.get('wpName') || `WP ${order}`;
      const faction = feature.get('faction') || 'FRIENDLY';
      const color = faction === 'FRIENDLY' ? '#00d4ff' : faction === 'HOSTILE' ? '#ef4444' : '#f59e0b';
      const isParentSelected = feature.get('parentMarkerId') === this.selectedMarkerId;

      return [
        new Style({
          image: new CircleStyle({
            radius: isParentSelected ? 12 : 9,
            fill: new Fill({ color: '#0d1117' }),
            stroke: new Stroke({
              color,
              width: isParentSelected ? 3 : 2,
            }),
          }),
          text: new Text({
            text: `${order}`,
            font: 'bold 10px "Inter", sans-serif',
            fill: new Fill({ color }),
            offsetY: 0,
          }),
        }),
        new Style({
          text: new Text({
            text: `${wpName}`,
            font: 'bold 9px "Inter", sans-serif',
            fill: new Fill({ color: '#e6edf3' }),
            stroke: new Stroke({ color: '#0d1117', width: 3 }),
            offsetY: isParentSelected ? 18 : 14,
          }),
        }),
      ];
    }

    const data = feature.get('markerData') as TacticalMarker | undefined;
    const isSelected = feature.getId() === this.selectedMarkerId;

    const factionCfg = FACTION_CONFIG[data?.faction || 'NEUTRAL'];
    let strokeColor = factionCfg.color;
    let strokeWidth = 3;
    let lineDash: number[] | undefined = undefined;
    let fillColor = factionCfg.bgColor;

    if (data?.category === 'HAZARDS_INCIDENTS') {
      strokeColor = '#f97316';
      lineDash = [6, 4];
      fillColor = 'rgba(249, 115, 22, 0.22)';
    } else if (data?.category === 'OBJECTIVES_AREAS') {
      strokeColor = '#a855f7';
      fillColor = 'rgba(168, 85, 247, 0.18)';
    } else if (data?.category === 'MEDICAL_CIVILIAN') {
      strokeColor = '#22c55e';
      fillColor = 'rgba(34, 197, 94, 0.18)';
    }

    if (isSelected) {
      strokeColor = '#ffffff';
      strokeWidth += 2;
    }

    const styles: Style[] = [];

    // Outer glow if selected
    if (isSelected) {
      styles.push(
        new Style({
          stroke: new Stroke({
            color: 'rgba(255, 255, 255, 0.5)',
            width: strokeWidth + 6,
          }),
        })
      );
    }

    styles.push(
      new Style({
        fill: new Fill({ color: fillColor }),
        stroke: new Stroke({
          color: strokeColor,
          width: strokeWidth,
          lineDash,
        }),
        text: this.displayOptions.showLabels && data?.name
          ? new Text({
              text: data.name,
              font: 'bold 11px "Inter", monospace',
              fill: new Fill({ color: '#ffffff' }),
              stroke: new Stroke({ color: '#0d1117', width: 3 }),
              placement: data.geometry.type === 'LineString' ? 'line' : 'point',
              overflow: true,
            })
          : undefined,
      })
    );

    return styles;
  }

  // ── Tactical Point Marker Styling (SVGs with Faction Shapes & Glyphs) ────
  private markerStyleFunction(feature: Feature): Style | Style[] {
    const data = feature.get('markerData') as TacticalMarker | undefined;
    const isSelected = feature.getId() === this.selectedMarkerId;

    if (!data) return [];

    const sizeMap = { sm: 28, md: 38, lg: 48 };
    const effectiveSize = sizeMap[this.displayOptions.iconSize] || 38;

    const iconDataUrl = this.iconService.generateMarkerDataUrl({
      symbolIcon: data.symbolIcon,
      faction: data.faction,
      verification: data.verification,
      size: effectiveSize,
      isSelected,
    });

    const styles: Style[] = [];

    // Reticle selection highlight
    if (isSelected) {
      styles.push(
        new Style({
          image: new CircleStyle({
            radius: effectiveSize / 2 + 7,
            stroke: new Stroke({
              color: '#ffffff',
              width: 2.5,
              lineDash: [4, 4],
            }),
          }),
        })
      );
    }

    styles.push(
      new Style({
        image: new Icon({
          src: iconDataUrl,
          anchor: [0.5, 0.5],
          anchorXUnits: 'fraction',
          anchorYUnits: 'fraction',
        }),
        text: this.displayOptions.showLabels && (data.display?.showLabel !== false)
          ? new Text({
              text: data.name,
              offsetY: effectiveSize / 2 + 10,
              font: 'bold 11px "Inter", sans-serif',
              fill: new Fill({ color: '#ffffff' }),
              stroke: new Stroke({ color: '#080c12', width: 3.5 }),
            })
          : undefined,
      })
    );

    return styles;
  }

  // ── Tool Interactivity Switching ──────────────────────────────────────────
  selectTool(tool: DrawingToolType): void {
    this.militaryService.setTool(tool);
  }

  toggleGrid(): void {
    this.militaryService.updateDisplayOptions({
      showGrid: !this.displayOptions.showGrid,
    });
  }

  private setupToolInteractions(tool: DrawingToolType): void {
    if (!this.map) return;

    if (this.activeDrawInteraction) {
      this.map.removeInteraction(this.activeDrawInteraction);
      this.activeDrawInteraction = null;
    }

    if (this.modifyInteraction) {
      this.modifyInteraction.setActive(tool === 'SELECT');
    }

    if (tool === 'LINE') {
      this.activeDrawInteraction = new Draw({
        source: this.tacticalGraphicsSource,
        type: 'LineString',
      });
      this.activeDrawInteraction.on('drawend', (evt) => {
        const geom = evt.feature.getGeometry() as LineString;
        const coords = geom.getCoordinates().map((c) => toLonLat(c) as [number, number]);
        this.addDrawnLine(coords);
      });
      this.map.addInteraction(this.activeDrawInteraction);
    } else if (tool === 'FREEHAND') {
      this.activeDrawInteraction = new Draw({
        source: this.tacticalGraphicsSource,
        type: 'LineString',
        freehand: true,
      });
      this.activeDrawInteraction.on('drawend', (evt) => {
        const geom = evt.feature.getGeometry() as LineString;
        const coords = geom.getCoordinates().map((c) => toLonLat(c) as [number, number]);
        this.addDrawnFreehand(coords);
      });
      this.map.addInteraction(this.activeDrawInteraction);
    } else if (tool === 'CIRCLE') {
      this.activeDrawInteraction = new Draw({
        source: this.tacticalGraphicsSource,
        type: 'Circle',
      });
      this.activeDrawInteraction.on('drawend', (evt) => {
        const geom = evt.feature.getGeometry() as CircleGeom;
        const center = toLonLat(geom.getCenter()) as [number, number];
        const radiusMeters = geom.getRadius();
        this.addDrawnCircle(center, radiusMeters);
      });
      this.map.addInteraction(this.activeDrawInteraction);
    } else if (tool === 'POLYGON') {
      this.activeDrawInteraction = new Draw({
        source: this.tacticalGraphicsSource,
        type: 'Polygon',
      });
      this.activeDrawInteraction.on('drawend', (evt) => {
        const geom = evt.feature.getGeometry() as Polygon;
        const coords = geom.getCoordinates().map((ring) => ring.map((c) => toLonLat(c) as [number, number]));
        this.addDrawnPolygon(coords);
      });
      this.map.addInteraction(this.activeDrawInteraction);
    } else if (tool === 'MEASURE') {
      this.measureSource.clear();
      this.activeDrawInteraction = new Draw({
        source: this.measureSource,
        type: 'LineString',
      });
      this.activeDrawInteraction.on('drawend', (evt) => {
        const geom = evt.feature.getGeometry() as LineString;
        const lengthKm = (getLength(geom) / 1000).toFixed(2);
        this.showNotification(`Measured Tactical Range: ${lengthKm} km`);
      });
      this.map.addInteraction(this.activeDrawInteraction);
    }
  }

  // ── Placement & Feature Creators ──────────────────────────────────────────
  private dropActiveCatalogItem(coords: [number, number]): void {
    const item = this.activeCatalogItem;
    const newMarker = this.militaryService.createMarkerFromCatalog(item, coords);
    this.militaryService.setTool('SELECT');
    this.showNotification(`Deployed ${newMarker.name}`);
  }

  private dropTextAnnotation(coords: [number, number]): void {
    const text = prompt('Enter tactical text label:', 'PHASE LINE / OP POINT');
    if (!text) return;

    const count = this.militaryService.currentMarkers.filter((m) => m.typeId === 'text_label').length + 1;
    const newMarker: TacticalMarker = {
      id: `marker-text-${Date.now()}`,
      name: text,
      category: 'OBJECTIVES_AREAS',
      typeId: 'text_label',
      typeName: 'Text label',
      faction: 'NEUTRAL',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: coords },
      symbolIcon: 'poi',
      description: `Text annotation: ${text}`,
      source: 'Operator Text Annotation',
      visible: true,
      createdAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      scenarioId: this.militaryService.activeScenarioId,
      timeline: [],
      attachments: [],
      display: { iconSize: 'sm', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { labelText: text },
    };

    this.militaryService.addMarker(newMarker);
    this.militaryService.setTool('SELECT');
    this.showNotification(`Placed text label: "${text}"`);
  }

  private addDrawnLine(coords: [number, number][]): void {
    const count = this.militaryService.currentMarkers.filter((m) => m.typeId === 'tactical_line').length + 1;
    const name = `Tactical Corridor #${count}`;

    const newMarker: TacticalMarker = {
      id: `marker-line-${Date.now()}`,
      name,
      category: 'OBJECTIVES_AREAS',
      typeId: 'tactical_line',
      typeName: 'Line',
      faction: 'OBJECTIVE',
      verification: 'confirmed',
      geometry: { type: 'LineString', coordinates: coords },
      symbolIcon: 'boundary_line',
      description: 'Tactical movement axis or operational corridor.',
      source: 'Drawn Line Corridor',
      visible: true,
      createdAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      scenarioId: this.militaryService.activeScenarioId,
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { lengthPoints: coords.length },
    };

    this.militaryService.addMarker(newMarker);
    this.militaryService.setTool('SELECT');
    this.showNotification(`Created Line: ${name}`);
  }

  private addDrawnFreehand(coords: [number, number][]): void {
    const count = this.militaryService.currentMarkers.filter((m) => m.typeId === 'freehand_drawing').length + 1;
    const name = `Freehand Path #${count}`;

    const newMarker: TacticalMarker = {
      id: `marker-freehand-${Date.now()}`,
      name,
      category: 'OBJECTIVES_AREAS',
      typeId: 'freehand_drawing',
      typeName: 'Freehand drawing',
      faction: 'OBJECTIVE',
      verification: 'confirmed',
      geometry: { type: 'LineString', coordinates: coords },
      symbolIcon: 'boundary_line',
      description: 'Freehand tactical sketch / route boundary.',
      source: 'Freehand Tool',
      visible: true,
      createdAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      scenarioId: this.militaryService.activeScenarioId,
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: {},
    };

    this.militaryService.addMarker(newMarker);
    this.militaryService.setTool('SELECT');
    this.showNotification(`Created Freehand Drawing #${count}`);
  }

  private addDrawnCircle(center: [number, number], radiusMeters: number): void {
    const count = this.militaryService.currentMarkers.filter((m) => m.typeId === 'circle_radius').length + 1;
    const name = `Security Radius #${count} (${(radiusMeters / 1000).toFixed(2)} km)`;

    const newMarker: TacticalMarker = {
      id: `marker-circle-${Date.now()}`,
      name,
      category: 'OBJECTIVES_AREAS',
      typeId: 'circle_radius',
      typeName: 'Circle or radius',
      faction: 'OBJECTIVE',
      verification: 'confirmed',
      geometry: { type: 'Circle', coordinates: center, radiusMeters },
      symbolIcon: 'safety_perim',
      description: `Tactical radius zone of ${(radiusMeters / 1000).toFixed(2)} km radius.`,
      source: 'Circle Tool',
      visible: true,
      createdAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      scenarioId: this.militaryService.activeScenarioId,
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { radiusMeters },
    };

    this.militaryService.addMarker(newMarker);
    this.militaryService.setTool('SELECT');
    this.showNotification(`Created Circle / Radius Zone #${count}`);
  }

  private addDrawnPolygon(coords: [number, number][][]): void {
    const count = this.militaryService.currentMarkers.filter((m) => m.typeId === 'polygon_boundary').length + 1;
    const name = `Tactical Sector / AOI #${count}`;

    const newMarker: TacticalMarker = {
      id: `marker-poly-${Date.now()}`,
      name,
      category: 'OBJECTIVES_AREAS',
      typeId: 'polygon_boundary',
      typeName: 'Polygon / area boundary',
      faction: 'OBJECTIVE',
      verification: 'confirmed',
      geometry: { type: 'Polygon', coordinates: coords },
      symbolIcon: 'aoi',
      description: 'Demarcated tactical area or zone boundary.',
      source: 'Polygon Tool',
      visible: true,
      createdAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      scenarioId: this.militaryService.activeScenarioId,
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { vertices: coords[0]?.length || 0 },
    };

    this.militaryService.addMarker(newMarker);
    this.militaryService.setTool('SELECT');
    this.showNotification(`Created Tactical Area: ${name}`);
  }

  // ── Drag & Drop File Import ───────────────────────────────────────────────
  onDragOver(evt: DragEvent): void {
    evt.preventDefault();
    evt.stopPropagation();
    if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'copy';
  }

  onFileDrop(evt: DragEvent): void {
    evt.preventDefault();
    evt.stopPropagation();
    const files = evt.dataTransfer?.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      const res = this.militaryService.importMarkersGeoJSON(content);
      if (res.success) {
        this.showNotification(`Imported ${res.count} features from ${file.name}`);
        this.fitAllFeatures();
      } else {
        this.showNotification(`Failed to import: ${res.error}`);
      }
    };
    reader.readAsText(file);
  }

  // ── Map Navigation Helpers ────────────────────────────────────────────────
  zoomIn(): void {
    const view = this.map.getView();
    view.animate({ zoom: (view.getZoom() ?? 10) + 1, duration: 250 });
  }

  zoomOut(): void {
    const view = this.map.getView();
    view.animate({ zoom: (view.getZoom() ?? 10) - 1, duration: 250 });
  }

  resetNorth(): void {
    this.map.getView().animate({ rotation: 0, duration: 350 });
  }

  fitAllFeatures(): void {
    const extent = this.markersSource.getExtent();
    if (!extent || extent[0] === Infinity) return;
    this.map.getView().fit(extent, { padding: [60, 60, 60, 60], duration: 500, maxZoom: 16 });
  }

  setBaseLayer(type: 'dark' | 'satellite' | 'osm'): void {
    this.activeBaseLayer = type;
    this.darkLayer.setVisible(type === 'dark');
    this.satelliteLayer.setVisible(type === 'satellite');
    this.osmLayer.setVisible(type === 'osm');
  }

  showNotification(msg: string): void {
    this.notificationMessage = msg;
    if (this.notificationTimer) clearTimeout(this.notificationTimer);
    this.notificationTimer = setTimeout(() => {
      this.notificationMessage = null;
      this.cdr.markForCheck();
    }, 3500);
    this.cdr.markForCheck();
  }

  // ── Helper Getters for HTML Template ──────────────────────────────────────
  getFactionColor(faction: FactionStatus): string {
    return FACTION_CONFIG[faction]?.color || '#9ca3af';
  }

  getFactionBg(faction: FactionStatus): string {
    return FACTION_CONFIG[faction]?.bgColor || 'rgba(156, 163, 175, 0.2)';
  }

  getFactionLabel(faction: FactionStatus): string {
    return FACTION_CONFIG[faction]?.label || faction;
  }

  getVerifBadgeColor(ver: VerificationStatus): string {
    return VERIFICATION_CONFIG[ver]?.badgeColor || 'rgba(156, 163, 175, 0.2)';
  }

  getVerifTextColor(ver: VerificationStatus): string {
    return VERIFICATION_CONFIG[ver]?.textColor || '#9ca3af';
  }

  getVerifIcon(ver: VerificationStatus): string {
    return VERIFICATION_CONFIG[ver]?.icon || '';
  }
}
