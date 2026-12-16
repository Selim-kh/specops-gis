import {
  Component,
  effect,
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
import XYZ from 'ol/source/XYZ';
import Cluster from 'ol/source/Cluster';
import { boundingExtent } from 'ol/extent';
import VectorSource from 'ol/source/Vector';
import Feature, { type FeatureLike } from 'ol/Feature';
import type Geometry from 'ol/geom/Geometry';
import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import Polygon, { circular } from 'ol/geom/Polygon';
import type CircleGeom from 'ol/geom/Circle';
import MultiPolygon from 'ol/geom/MultiPolygon';
import { fromLonLat, toLonLat, transformExtent } from 'ol/proj';
import { Style, Icon, Stroke, Fill, Text, Circle as CircleStyle } from 'ol/style';
import Draw from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import DragBox from 'ol/interaction/DragBox';
import { defaults as defaultInteractions } from 'ol/interaction/defaults';
import type MapBrowserEvent from 'ol/MapBrowserEvent';
import { noModifierKeys, shiftKeyOnly } from 'ol/events/condition';
import { getArea, getDistance } from 'ol/sphere';
import { buildMgrsGrid, mgrsGridStyle } from './mgrs-grid';
import { formatArea, formatBearing, formatDistance, toMgrs } from '../../core/utils/mgrs';

// Core GIS and Military services
import { ViewportSyncService } from '../../core/services/viewport-sync.service';
import {
  MilitaryOperationsService,
  GlobalDisplayOptions,
  DEFAULT_DISPLAY_OPTIONS,
} from '../../core/services/military-operations.service';
import { TacticalIconService } from '../../core/services/tactical-icon.service';
import { readAttachment } from '../../core/utils/attachments';
import { IMPORT_EXTENSIONS } from '../../core/utils/import-formats';
import { MapMenuService } from '../../core/services/map-menu.service';
import { TerrainAnalysisService } from '../../core/services/terrain-analysis.service';
import { MapSnapshot, MapSnapshotService } from '../../core/services/map-snapshot.service';
import { BasemapDef, HILLSHADE_LIGHT_URL, HILLSHADE_URL, LayerManagerService, OverlayId, OverlayState } from '../../core/services/layer-manager.service';
import {
  TacticalMarker,
  DrawingToolType,
  FactionStatus,
  VerificationStatus,
  FACTION_CONFIG,
  VERIFICATION_CONFIG,
  CatalogItem,
} from '../../core/models/military.model';
import {
  bearingDegrees,
  calculateDistanceMeters,
  getMarkerOrigin,
  hasPlayableRoadmap,
  simulatePosition,
} from '../../core/utils/movement-sim';

/** At this zoom and below, point markers are drawn as clusters (when the option is on). */
const CLUSTER_MAX_ZOOM = 11;
/** Route and waypoint names show below this resolution (m/px, about zoom 13). */
const ROUTE_LABEL_MAX_RESOLUTION = 20;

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
        <!-- Basemap picker (shared with the 3D globe and the Layers panel) -->
        <div class="hud-pill-group basemap-picker">
          <button class="hud-pill-btn active" (click)="basemapMenuOpen = !basemapMenuOpen" [title]="layers.basemap().hint" id="basemap-btn">
            {{ layers.basemap().name }} ▾
          </button>
          @if (basemapMenuOpen) {
            <div class="basemap-menu" role="menu">
              @for (b of layers.basemaps(); track b.id) {
                @if (b.kind === 'offline' && $first === false && layers.basemaps()[$index - 1].kind === 'online') {
                  <div class="bm-sep">Offline</div>
                }
                <button class="bm-opt" role="menuitemradio" [attr.aria-checked]="b.id === layers.basemap().id" [class.on]="b.id === layers.basemap().id" (click)="setBaseLayer(b.id)">
                  <span class="bm-name">{{ b.name }}</span>
                  <span class="bm-hint">{{ b.hint }}</span>
                </button>
              }
              <div class="bm-sep">Offline maps</div>
              @if (layers.offlineSupported) {
                <button class="bm-opt add" (click)="addOfflineMap('mbtiles')"><span class="bm-name">+ Add MBTiles file…</span></button>
                <button class="bm-opt add" (click)="addOfflineMap('folder')"><span class="bm-name">+ Add tile folder…</span><span class="bm-hint">&lt;z&gt;/&lt;x&gt;/&lt;y&gt;.png, e.g. from QGIS "Generate XYZ tiles"</span></button>
              } @else {
                <div class="bm-note">Offline MBTiles and tile folders work in the desktop app.</div>
              }
            </div>
          }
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

        <div class="dock-divider"></div>

        <!-- Line of sight -->
        <button
          class="dock-btn"
          [class.active]="activeTool === 'LOS'"
          (click)="selectTool('LOS')"
          title="Line of sight: click the observer, then the target"
          id="tool-los"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2">
            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>
          </svg>
          <span>LOS</span>
        </button>

        <!-- Viewshed -->
        <button
          class="dock-btn"
          [class.active]="activeTool === 'VIEWSHED'"
          (click)="selectTool('VIEWSHED')"
          title="Viewshed: click an observation point to see what ground it covers"
          id="tool-viewshed"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2">
            <path d="M12 12L4 5a11 11 0 0 1 16 0z" fill="rgba(34,197,94,0.25)"/><circle cx="12" cy="12" r="2"/><path d="M3 19h18"/>
          </svg>
          <span>Viewshed</span>
        </button>
      </div>

      <!-- Terrain tool options -->
      @if (activeTool === 'LOS' || activeTool === 'VIEWSHED') {
        <div class="terrain-options" id="terrain-options">
          <span class="to-title">{{ activeTool === 'LOS' ? 'LINE OF SIGHT' : 'VIEWSHED' }}</span>
          <label>Observer
            <input type="number" min="0" max="500" step="1" [value]="terrain.observerHeight()"
              (change)="terrain.observerHeight.set(+$any($event.target).value || 0)" /> m</label>
          <label>Target
            <input type="number" min="0" max="500" step="1" [value]="terrain.targetHeight()"
              (change)="terrain.targetHeight.set(+$any($event.target).value || 0)" /> m</label>
          @if (activeTool === 'VIEWSHED') {
            <label>Radius
              <input type="number" min="200" max="20000" step="100" [value]="terrain.viewshedRadius()"
                (change)="terrain.viewshedRadius.set(clampRadius(+$any($event.target).value))" /> m</label>
          }
          <span class="to-hint">{{ activeTool === 'LOS' ? 'Click observer, then target' : 'Click an observation point' }}</span>
          <button class="to-clear" (click)="clearAnalysis()">Clear</button>
        </div>
      }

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

      :host ::ng-deep .select-box { border: 1.5px dashed #00d4ff; background: rgba(0, 212, 255, 0.12); }
      :host ::ng-deep .ol-hillshade { mix-blend-mode: var(--hillshade-blend, multiply); }
      .basemap-picker { position: relative; }
      .basemap-menu {
        position: absolute;
        top: calc(100% + 6px);
        left: 0;
        width: 260px;
        max-height: 60vh;
        overflow: auto;
        display: flex;
        flex-direction: column;
        padding: 4px;
        background: rgba(13, 17, 23, 0.97);
        border: 1px solid rgba(0, 212, 255, 0.35);
        border-radius: 8px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6);
        pointer-events: auto;
      }
      .bm-opt {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 1px;
        padding: 6px 9px;
        background: none;
        border: none;
        border-radius: 5px;
        cursor: pointer;
        text-align: left;
        color: #c9d1d9;
        &:hover { background: rgba(255, 255, 255, 0.06); }
        &.on { background: rgba(0, 212, 255, 0.12); .bm-name { color: #00d4ff; } }
        &.add .bm-name { color: #8b949e; }
      }
      .bm-name { font-size: 12px; font-weight: 600; }
      .bm-hint { font-size: 10.5px; color: #6e7681; }
      .bm-sep { font-size: 9.5px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase; color: #484f58; padding: 8px 9px 3px; }
      .bm-note { font-size: 11px; color: #6e7681; padding: 4px 9px 6px; }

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

      /* Terrain tool options (above the dock) */
      .terrain-options {
        position: absolute;
        bottom: 74px;
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 6px 12px;
        background: rgba(13, 17, 23, 0.94);
        border: 1px solid rgba(34, 197, 94, 0.45);
        border-radius: 8px;
        font: 11px 'Inter', sans-serif;
        color: #8b949e;
        z-index: 110;
        white-space: nowrap;
        .to-title { color: #22c55e; font-weight: 700; letter-spacing: 0.6px; font-size: 10px; }
        label { display: flex; align-items: center; gap: 5px; }
        input {
          width: 58px;
          background: #0d1117;
          border: 1px solid rgba(48, 54, 61, 0.9);
          border-radius: 4px;
          color: #e6edf3;
          font: 11px 'Roboto Mono', monospace;
          padding: 3px 5px;
        }
        .to-hint { color: #6e7681; font-style: italic; }
        .to-clear {
          background: transparent;
          border: 1px solid rgba(48, 54, 61, 0.9);
          color: #c9d1d9;
          border-radius: 4px;
          padding: 3px 9px;
          cursor: pointer;
          font-size: 11px;
          &:hover { border-color: #ef4444; color: #ef4444; }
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
  /** One tile layer per basemap used so far; only the active one is visible. */
  private baseLayers = new globalThis.Map<string, TileLayer<XYZ>>();
  private hillshadeLayer!: TileLayer<XYZ>;
  basemapMenuOpen = false;
  // Zoomed out (zoom ≤ CLUSTER_MAX_ZOOM), point markers merge into numbered clusters.
  private clusterSource!: Cluster;
  private clusterLayer!: VectorLayer<Cluster>;
  private clusterStyles = new globalThis.Map<string, Style>();

  // Vector Layers
  private tacticalGraphicsSource = new VectorSource();
  private tacticalGraphicsLayer!: VectorLayer<VectorSource>;

  private markersSource = new VectorSource();
  private markersLayer!: VectorLayer<VectorSource>;

  private measureSource = new VectorSource();
  private measureLayer!: VectorLayer<VectorSource>;

  private graticuleLayer!: Graticule;

  // MGRS grid (rebuilt for the visible area after every move) and range rings.
  private mgrsSource = new VectorSource();
  private mgrsLayer!: VectorLayer<VectorSource>;
  private ringsSource = new VectorSource();
  private ringsLayer!: VectorLayer<VectorSource>;

  // Terrain analysis results (line of sight, viewshed) and the profile hover dot.
  private analysisSource = new VectorSource();
  private analysisLayer!: VectorLayer<VectorSource>;
  private hoverFeature = new Feature();

  // Simulation playback: unit point features (moved in place, no re-render)
  // and the solid "distance covered" trail drawn over each dashed roadmap.
  private unitFeatures = new globalThis.Map<string, Feature>();
  private trailFeatures = new globalThis.Map<string, Feature>();
  private simProgress = 0;

  // Interactions
  private activeDrawInteraction: Draw | null = null;
  private modifyInteraction: Modify | null = null;

  // State
  activeTool: DrawingToolType = 'SELECT';
  activeCatalogItem!: CatalogItem;
  selectedMarkerId: string | null = null;
  private selectedGroup: ReadonlySet<string> = new Set();
  displayOptions: GlobalDisplayOptions = { ...DEFAULT_DISPLAY_OPTIONS };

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
    private cdr: ChangeDetectorRef,
    readonly terrain: TerrainAnalysisService,
    private snapshots: MapSnapshotService,
    readonly layers: LayerManagerService,
    private mapMenu: MapMenuService
  ) {
    // Mark the spot under the mouse on the elevation profile chart.
    effect(() => {
      const p = this.terrain.hover();
      this.hoverFeature.setGeometry(p ? new Point(fromLonLat([p.lon, p.lat])) : undefined);
    });
    // Basemap and overlays follow the shared layer state.
    effect(() => {
      const basemap = this.layers.basemap();
      const opacity = this.layers.basemapOpacity();
      const overlays = this.layers.overlays();
      if (this.map) this.applyLayers(basemap, opacity, overlays);
    });
  }

  /** Shows the chosen basemap (creating its layer on first use) and applies the overlays. */
  private applyLayers(basemap: BasemapDef, opacity: number, overlays: Record<OverlayId, OverlayState>): void {
    let layer = this.baseLayers.get(basemap.id);
    if (!layer || layer.get('url') !== basemap.url2d) {
      if (layer) this.map.removeLayer(layer);
      layer = new TileLayer({
        source: new XYZ({
          url: basemap.url2d,
          attributions: basemap.attribution,
          minZoom: basemap.minZoom,
          maxZoom: basemap.maxZoom,
          // CORS-enabled tiles keep the canvas exportable (briefing map image).
          crossOrigin: 'anonymous',
        }),
        extent: basemap.bounds ? transformExtent(basemap.bounds, 'EPSG:4326', 'EPSG:3857') : undefined,
        zIndex: 0,
      });
      layer.set('url', basemap.url2d);
      this.baseLayers.set(basemap.id, layer);
      this.map.getLayers().insertAt(0, layer);
    }
    // Drop layers of offline maps that were removed.
    const known = new Set(this.layers.basemaps().map((b) => b.id));
    for (const [id, l] of this.baseLayers) {
      if (!known.has(id)) {
        this.map.removeLayer(l);
        this.baseLayers.delete(id);
      }
    }
    for (const [id, l] of this.baseLayers) {
      l.setVisible(id === basemap.id);
      l.setOpacity(opacity);
    }
    // Hillshade blends with the map below instead of covering it: the dark
    // relief is screened over dark maps, the light one multiplied over the rest.
    const shadeUrl = basemap.dark ? HILLSHADE_URL : HILLSHADE_LIGHT_URL;
    const shade = this.hillshadeLayer.getSource()!;
    if (shade.getUrls()?.[0] !== shadeUrl) shade.setUrl(shadeUrl);
    this.mapContainer.nativeElement.style.setProperty('--hillshade-blend', basemap.dark ? 'screen' : 'multiply');
    this.hillshadeLayer.setVisible(overlays.hillshade.visible);
    this.hillshadeLayer.setOpacity(overlays.hillshade.opacity);
    this.ringsLayer.setVisible(overlays.rangeRings.visible);
    this.ringsLayer.setOpacity(overlays.rangeRings.opacity);
    this.analysisLayer.setVisible(overlays.analysis.visible);
    this.analysisLayer.setOpacity(overlays.analysis.opacity);
  }

  async addOfflineMap(kind: 'mbtiles' | 'folder'): Promise<void> {
    this.basemapMenuOpen = false;
    try {
      const source = await this.layers.addOffline(kind);
      if (!source) return;
      this.showNotification(`Offline map "${source.name}" added (zoom ${source.minZoom}–${source.maxZoom})`);
      if (source.bounds) {
        const [w, s, e, n] = source.bounds;
        this.map.getView().fit(transformExtent([w, s, e, n], 'EPSG:4326', 'EPSG:3857'), { duration: 600, maxZoom: source.maxZoom });
      }
    } catch (err) {
      this.showNotification(`Could not add offline map: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  ngOnInit(): void {
    // The route can open this view directly (reload, link), not only the 2D/3D switch.
    if (this.viewportSync.snapshot.activeEngine !== '2d') this.viewportSync.switchEngine('2d');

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

    // Listen to the group selection (Shift-drag, Shift-click)
    this.militaryService.selectedGroup$
      .pipe(takeUntil(this.destroy$))
      .subscribe((group) => {
        this.selectedGroup = group;
        this.markersSource?.changed();
        this.tacticalGraphicsSource?.changed();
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
        this.refreshGrid();
        if (this.markersLayer) {
          this.markersLayer.setOpacity(opts.opacity);
          this.applyClustering();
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

    // Fly requests from the shell (Center button, etc.)
    this.viewportSync.flyTo$
      .pipe(takeUntil(this.destroy$))
      .subscribe(({ lat, lon, zoom, heading }) => {
        if (!this.map) return;
        this.map.getView().animate({
          center: fromLonLat([lon, lat]),
          ...(zoom !== undefined ? { zoom } : {}),
          ...(heading !== undefined ? { rotation: (-heading * Math.PI) / 180 } : {}),
          duration: 600,
        });
      });

    // Move units along their roadmaps as the mission clock advances
    this.militaryService.simulationProgress$
      .pipe(takeUntil(this.destroy$))
      .subscribe((progress) => {
        this.simProgress = progress;
        this.updateModifyActive();
        this.applySimulation();
      });
  }

  ngAfterViewInit(): void {
    this.initMap();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.unregisterSnapshot?.();
    if (this.notificationTimer) clearTimeout(this.notificationTimer);
    if (this.map) {
      this.map.setTarget(undefined);
    }
  }

  // ── OpenLayers Map Initialization ─────────────────────────────────────────
  private initMap(): void {
    // 1. Basemaps are added by applyLayers(); hillshade sits just above them.
    this.hillshadeLayer = new TileLayer({
      source: new XYZ({
        url: HILLSHADE_URL,
        attributions: 'Hillshade © Esri',
        maxZoom: 16,
        crossOrigin: 'anonymous',
      }),
      // Own canvas, so CSS can blend it with the basemap (see --hillshade-blend).
      className: 'ol-layer ol-hillshade',
      zIndex: 1,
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
      zIndex: 4,
    });

    this.mgrsLayer = new VectorLayer({
      source: this.mgrsSource,
      style: (feature) => mgrsGridStyle(feature as Feature),
      zIndex: 5,
      visible: false,
      updateWhileInteracting: false,
    });

    this.analysisLayer = new VectorLayer({
      source: this.analysisSource,
      style: (feature) => analysisStyle(feature as Feature),
      zIndex: 30,
    });
    this.analysisSource.addFeature(this.hoverFeature);
    this.hoverFeature.set('kind', 'hover');

    this.ringsLayer = new VectorLayer({
      source: this.ringsSource,
      style: (feature, resolution) => this.rangeRingStyle(feature as Feature, resolution),
      zIndex: 12,
    });

    // 3. Tactical Graphics Layer (Lines, Polygons, Circles)
    this.tacticalGraphicsLayer = new VectorLayer({
      source: this.tacticalGraphicsSource,
      style: (feature, resolution) => this.tacticalGraphicStyleFunction(feature as Feature, resolution),
      zIndex: 15,
    });

    // 4. Tactical Point Markers Layer (SVGs with Faction Shapes, Icons, Badges)
    this.markersLayer = new VectorLayer({
      source: this.markersSource,
      style: (feature) => this.markerStyleFunction(feature as Feature),
      zIndex: 25,
      opacity: this.displayOptions.opacity,
    });

    this.clusterSource = new Cluster({ source: this.markersSource, distance: 48, minDistance: 18 });
    this.clusterLayer = new VectorLayer({
      source: this.clusterSource,
      style: (feature) => this.clusterStyle(feature as Feature),
      zIndex: 25,
      maxZoom: CLUSTER_MAX_ZOOM,
    });

    // 5. Measure Layer: each leg labelled with its range and grid bearing
    this.measureLayer = new VectorLayer({
      source: this.measureSource,
      style: (feature) => this.measureStyle(feature as Feature),
      zIndex: 35,
    });

    // Open where the last view (2D or 3D) left off
    const cam = this.viewportSync.snapshot.camera;
    const initialCenter = fromLonLat([cam.center.lon, cam.center.lat]);

    this.map = new Map({
      target: this.mapContainer.nativeElement,
      // Shift-drag selects markers here, instead of OpenLayers' zoom box.
      interactions: defaultInteractions({ shiftDragZoom: false }),
      layers: [
        this.hillshadeLayer,
        this.graticuleLayer,
        this.mgrsLayer,
        this.ringsLayer,
        this.analysisLayer,
        this.tacticalGraphicsLayer,
        this.markersLayer,
        this.clusterLayer,
        this.measureLayer,
      ],
      view: new View({
        center: initialCenter,
        zoom: cam.zoom ?? 13,
        // OL rotation is the inverse of a compass heading
        rotation: (-(cam.heading ?? 0) * Math.PI) / 180,
        maxZoom: 19,
        minZoom: 3,
      }),
      controls: [],
    });

    // Modify interaction for dragging / repositioning
    this.modifyInteraction = new Modify({
      source: this.markersSource,
      condition: primaryButton,
    });
    this.modifyInteraction.on('modifystart', (evt) => this.startGroupDrag(evt.features.getArray() as Feature[]));
    this.modifyInteraction.on('modifyend', (evt) => {
      if (this.endGroupDrag()) return;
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
              `Moved to ${toMgrs(coords[1], coords[0], 5, true) ?? `${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}`}`
            );
          }
        }
      });
    });
    this.map.addInteraction(this.modifyInteraction);
    this.updateModifyActive();

    // Shift-drag: a box that adds the markers inside it to the selection
    const box = new DragBox({
      className: 'select-box',
      condition: (evt) =>
        this.activeTool === 'SELECT' && !this.militaryService.currentlyPlottedUnitId && shiftKeyOnly(evt) && (evt.originalEvent as PointerEvent).button === 0,
    });
    box.on('boxend', () => {
      const area = box.getGeometry();
      const known = new Set(this.militaryService.currentMarkers.map((m) => m.id));
      const inside = [...this.markersSource.getFeatures(), ...this.tacticalGraphicsSource.getFeatures()]
        .filter((f) => {
          const g = f.getGeometry();
          if (!g || !known.has(f.getId() as string)) return false;
          return g instanceof Point ? area.intersectsCoordinate(g.getCoordinates()) : g.intersectsExtent(area.getExtent());
        })
        .map((f) => f.getId() as string);
      if (inside.length) this.militaryService.selectMarkers(new Set([...this.militaryService.selectedIds, ...inside]));
      else this.showNotification('No markers in that box');
    });
    this.map.addInteraction(box);

    // Cursor position for the status bar readout
    this.mapContainer.nativeElement.addEventListener('mouseleave', () => this.viewportSync.setCursor(null));

    // Sync Viewport state to ViewportSyncService
    this.map.on('moveend', () => {
      this.refreshGrid();
      const view = this.map.getView();
      const centerCoord = view.getCenter();
      if (centerCoord) {
        const lonLat = toLonLat(centerCoord);
        this.viewportSync.updateFrom2D({
          center: { lon: lonLat[0], lat: lonLat[1] },
          zoom: view.getZoom() ?? 10,
          heading: (-(view.getRotation() ?? 0) * 180) / Math.PI,
        });
      }
    });

    // Pointer move listener for hover tooltip
    this.map.on('pointermove', (evt) => {
      const [lon, lat] = toLonLat(evt.coordinate);
      this.viewportSync.setCursor({ lat, lon });
      if (evt.dragging) {
        this.hoveredMarker = null;
        this.cdr.markForCheck();
        return;
      }

      const pixel = this.map.getEventPixel(evt.originalEvent);
      let feature = this.hitAt(pixel);
      const members = feature?.get('features') as Feature[] | undefined;
      if (members && members.length > 1) {
        // A cluster: no tooltip, but show it can be clicked to zoom in.
        this.hoveredMarker = null;
        this.mapContainer.nativeElement.style.cursor = 'zoom-in';
        this.cdr.markForCheck();
        return;
      }
      if (members) feature = members[0];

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

    // Right-click: the circular menu
    this.map.getViewport()?.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.militaryService.currentlyPlottedUnitId) return;
      const pixel = this.map.getEventPixel(e);
      let feature = this.hitAt(pixel);
      const members = feature?.get('features') as Feature[] | undefined;
      if (members) feature = members.length === 1 ? members[0] : undefined;
      const id = (feature?.get('parentMarkerId') ?? feature?.getId()) as string | undefined;
      const marker = this.militaryService.currentMarkers.find((m) => m.id === id);
      const [lon, lat] = toLonLat(this.map.getCoordinateFromPixel(pixel));
      this.hoveredMarker = null;
      this.cdr.markForCheck();
      this.mapMenu.open({ x: e.clientX, y: e.clientY, lat, lon, markerId: marker?.id ?? null });
    });
    this.mapMenu.clearMeasurements$.pipe(takeUntil(this.destroy$)).subscribe(() => this.measureSource.clear());
    this.measureSource.on('change', () => this.mapMenu.hasMeasurement.set(this.measureSource.getFeatures().length > 0));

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
        let feature = this.hitAt(pixel);
        const members = feature?.get('features') as Feature[] | undefined;
        if ((evt.originalEvent as MouseEvent).shiftKey) {
          if (members && members.length > 1) {
            this.militaryService.selectMarkers(new Set([...this.militaryService.selectedIds, ...members.map((f) => f.getId() as string)]));
            return;
          }
          const hit = members?.[0] ?? feature;
          const id = (hit?.get('parentMarkerId') ?? hit?.getId()) as string | undefined;
          // A near miss must not throw the selection away.
          if (id && this.militaryService.currentMarkers.some((m) => m.id === id)) this.militaryService.toggleInSelection(id);
          return;
        }
        if (members && members.length > 1) {
          this.zoomToCluster(members);
          return;
        }
        if (members) feature = members[0];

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
    this.applyLayers(this.layers.basemap(), this.layers.basemapOpacity(), this.layers.overlays());
    this.applyClustering();
    // A tool picked in 3D starts as soon as this view opens.
    if (this.activeTool !== 'SELECT') this.setupToolInteractions(this.activeTool);
    this.unregisterSnapshot = this.snapshots.register(() => this.captureSnapshot());
  }

  private unregisterSnapshot?: () => void;

  /** The map as a PNG: every layer canvas composited, as OpenLayers' export example does. */
  private captureSnapshot(): Promise<MapSnapshot | null> {
    return new Promise((resolve) => {
      this.map.once('rendercomplete', () => {
        const size = this.map.getSize();
        if (!size) return resolve(null);
        const ratio = window.devicePixelRatio || 1;
        const out = document.createElement('canvas');
        out.width = Math.round(size[0] * ratio);
        out.height = Math.round(size[1] * ratio);
        const ctx = out.getContext('2d')!;
        ctx.fillStyle = '#0d1117';
        ctx.fillRect(0, 0, out.width, out.height);
        this.map.getViewport()?.querySelectorAll<HTMLCanvasElement>('.ol-layer canvas, canvas.ol-layer').forEach((canvas) => {
          if (!canvas.width) return;
          const parent = canvas.parentElement as HTMLElement | null;
          const blend = parent ? getComputedStyle(parent).mixBlendMode : 'normal';
          ctx.globalCompositeOperation = blend && blend !== 'normal' ? (blend as GlobalCompositeOperation) : 'source-over';
          const opacity = parent?.style.opacity || canvas.style.opacity;
          ctx.globalAlpha = opacity === '' || opacity === undefined ? 1 : Number(opacity);
          const m = canvas.style.transform.match(/^matrix\(([^(]*)\)$/);
          const matrix = m
            ? m[1].split(',').map(Number)
            : [parseFloat(canvas.style.width) / canvas.width, 0, 0, parseFloat(canvas.style.height) / canvas.height, 0, 0];
          ctx.setTransform(matrix[0] * ratio, matrix[1], matrix[2], matrix[3] * ratio, matrix[4] * ratio, matrix[5] * ratio);
          ctx.drawImage(canvas, 0, 0);
        });
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        try {
          resolve({ image: out.toDataURL('image/png'), engine: '2d' });
        } catch {
          resolve(null);
        }
      });
      this.map.renderSync();
    });
  }

  // ── Moving a group: drag one selected marker and the rest follow ──────────
  private groupDrag: { lead: Feature; from: number[]; others: { feature: Feature; start: Geometry }[]; stop: () => void } | null = null;

  private startGroupDrag(dragged: Feature[]): void {
    this.groupDrag = null;
    const lead = dragged.find((f) => this.selectedGroup.has(f.getId() as string));
    const point = lead?.getGeometry();
    if (!lead || !(point instanceof Point)) return;
    const others = [...this.markersSource.getFeatures(), ...this.tacticalGraphicsSource.getFeatures()]
      .filter((f) => f !== lead && this.selectedGroup.has(f.getId() as string) && f.getGeometry())
      .map((feature) => ({ feature, start: feature.getGeometry()!.clone() }));
    const original = this.militaryService.currentMarkers.find((m) => m.id === lead.getId())!.geometry;
    const from = fromLonLat(original.coordinates as [number, number]);
    const follow = () => {
      const [dx, dy] = groupOffset(lead, from);
      for (const o of others) {
        const g = o.start.clone();
        g.translate(dx, dy);
        o.feature.setGeometry(g);
      }
    };
    point.on('change', follow);
    this.groupDrag = { lead, from, others, stop: () => point.un('change', follow) };
  }

  /** Saves a finished group move as one undo step; false when no group was dragged. */
  private endGroupDrag(): boolean {
    const drag = this.groupDrag;
    if (!drag) return false;
    this.groupDrag = null;
    drag.stop();
    const [dx, dy] = groupOffset(drag.lead, drag.from);
    if (!dx && !dy) return true;
    const move = (c: any): any => {
      if (typeof c[0] !== 'number') return c.map(move);
      const [x, y] = fromLonLat(c);
      return toLonLat([x + dx, y + dy]);
    };
    this.militaryService.updateMarkers(
      [...this.selectedGroup],
      (m) => ({ geometry: { ...m.geometry, coordinates: move(m.geometry.coordinates) } as TacticalMarker['geometry'] }),
      'Moved with the group'
    );
    return true;
  }

  // ── Clustering ─────────────────────────────────────────────────────────────
  /** Clusters replace the point markers at low zoom when the option is on. */
  private applyClustering(): void {
    if (!this.clusterLayer) return;
    const on = this.displayOptions.clusterMarkers;
    this.clusterLayer.setVisible(on);
    this.clusterLayer.setOpacity(this.displayOptions.opacity);
    // minZoom is exclusive and maxZoom inclusive, so exactly one of the two shows.
    this.markersLayer.setMinZoom(on ? CLUSTER_MAX_ZOOM : -Infinity);
  }

  private zoomToCluster(members: Feature[]): void {
    const extent = boundingExtent(members.map((f) => (f.getGeometry() as Point).getCoordinates()));
    this.map.getView().fit(extent, {
      padding: [90, 90, 90, 90],
      duration: 450,
      // Far enough in to split the cluster into markers.
      minResolution: this.map.getView().getResolutionForZoom(CLUSTER_MAX_ZOOM + 3),
    });
  }

  private clusterStyle(feature: Feature): Style | Style[] {
    const members = (feature.get('features') as Feature[]) ?? [];
    if (members.length === 1) return this.markerStyleFunction(members[0]);
    const counts = new globalThis.Map<string, number>();
    for (const f of members) {
      const faction = (f.get('markerData') as TacticalMarker | undefined)?.faction ?? 'NEUTRAL';
      counts.set(faction, (counts.get(faction) ?? 0) + 1);
    }
    const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const color = FACTION_CONFIG[top as keyof typeof FACTION_CONFIG]?.color ?? '#9ca3af';
    const mixed = counts.size > 1;
    const key = `${color}|${members.length}|${mixed}`;
    let style = this.clusterStyles.get(key);
    if (!style) {
      const radius = 13 + Math.min(12, Math.log2(members.length) * 3);
      style = new Style({
        image: new CircleStyle({
          radius,
          fill: new Fill({ color: hexToRgba(color, 0.28) }),
          // A dashed ring says the cluster mixes factions (the colour is the largest one).
          stroke: new Stroke({ color, width: 2, lineDash: mixed ? [5, 3] : undefined }),
        }),
        text: new Text({
          text: String(members.length),
          font: '700 12px Inter, "Segoe UI", sans-serif',
          fill: new Fill({ color: '#e6edf3' }),
          stroke: new Stroke({ color: '#0d1117', width: 3 }),
        }),
      });
      this.clusterStyles.set(key, style);
    }
    return style;
  }

  // ── Render Tactical Markers to Vector Sources ──────────────────────────────
  private renderMarkers(markers: TacticalMarker[]): void {
    if (!this.tacticalGraphicsSource || !this.markersSource) return;

    this.tacticalGraphicsSource.clear();
    this.markersSource.clear();
    this.ringsSource.clear();
    this.unitFeatures.clear();
    this.trailFeatures.clear();

    for (const m of markers) {
      if (!m.visible) continue;

      if (m.display?.rangeRings?.length && (m.geometry.type === 'Point' || m.geometry.type === 'Circle')) {
        this.addRangeRings(m, m.geometry.coordinates);
      }

      if (m.geometry.type === 'Point') {
        const olGeom = new Point(fromLonLat(m.geometry.coordinates));
        const olFeature = new Feature({ geometry: olGeom });
        olFeature.setId(m.id);
        olFeature.set('markerData', m);
        this.markersSource.addFeature(olFeature);
        if (hasPlayableRoadmap(m)) {
          this.unitFeatures.set(m.id, olFeature);
        }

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
        // A ring of true metres; the map projection stretches distances away from the equator.
        const olGeom = circular(m.geometry.coordinates, m.geometry.radiusMeters || 500, 96);
        olGeom.transform('EPSG:4326', 'EPSG:3857');
        const olFeature = new Feature({ geometry: olGeom });
        olFeature.setId(m.id);
        olFeature.set('markerData', m);
        this.tacticalGraphicsSource.addFeature(olFeature);
      }
    }

    // Re-rendering resets geometries to start positions; restore sim state.
    this.applySimulation();
  }

  // ── Simulation Playback ────────────────────────────────────────────────────
  /** Puts every unit with a roadmap where it is at the current mission time. */
  private applySimulation(): void {
    if (!this.markersSource) return;
    const elapsed = this.simProgress * this.militaryService.simulationTotalMinutes;

    for (const [id, feature] of this.unitFeatures) {
      const m = feature.get('markerData') as TacticalMarker;
      const origin = getMarkerOrigin(m);
      if (!origin || !m.movementPlan) continue;

      const sim = simulatePosition(origin, m.movementPlan, elapsed);
      (feature.getGeometry() as Point).setCoordinates(fromLonLat(sim.coordinates));

      let trail = this.trailFeatures.get(id);
      if (sim.traveledPath.length < 2) {
        if (trail) {
          this.tacticalGraphicsSource.removeFeature(trail);
          this.trailFeatures.delete(id);
        }
        continue;
      }
      const coords = sim.traveledPath.map((c) => fromLonLat(c));
      if (trail) {
        (trail.getGeometry() as LineString).setCoordinates(coords);
      } else {
        trail = new Feature({ geometry: new LineString(coords) });
        trail.setId(`${id}_trail`);
        trail.set('isTrail', true);
        trail.set('markerData', m);
        trail.set('parentMarkerId', id);
        this.tacticalGraphicsSource.addFeature(trail);
        this.trailFeatures.set(id, trail);
      }
    }
  }

  /** Dragging is only allowed at T+0, so a drag never stores a mid-route position. */
  private updateModifyActive(): void {
    this.modifyInteraction?.setActive(this.activeTool === 'SELECT' && this.simProgress === 0);
  }

  // ── Tactical Graphic (Line, Polygon, Circle, Movement Roadmap) Styling ─────
  private tacticalGraphicStyleFunction(feature: Feature, resolution = 0): Style | Style[] {
    // Zoomed out, route and waypoint names would pile up: keep them for the selected unit only.
    const routeLabels = resolution < ROUTE_LABEL_MAX_RESOLUTION;
    // 0. Simulation trail: solid line over the part of the roadmap already covered
    if (feature.get('isTrail')) {
      const parent = feature.get('markerData') as TacticalMarker;
      const color = FACTION_CONFIG[parent?.faction || 'NEUTRAL'].color;
      return new Style({
        stroke: new Stroke({ color, width: parent?.id === this.selectedMarkerId ? 5 : 4 }),
      });
    }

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
          text: !routeLabels && !isParentSelected ? undefined : new Text({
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
        ...(!routeLabels && !isParentSelected ? [] : [new Style({
          text: new Text({
            text: `${wpName}`,
            font: 'bold 9px "Inter", sans-serif',
            fill: new Fill({ color: '#e6edf3' }),
            stroke: new Stroke({ color: '#0d1117', width: 3 }),
            offsetY: isParentSelected ? 18 : 14,
          }),
        })]),
      ];
    }

    const data = feature.get('markerData') as TacticalMarker | undefined;
    const isSelected = feature.getId() === this.selectedMarkerId || this.selectedGroup.has(feature.getId() as string);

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
    const isSelected = feature.getId() === this.selectedMarkerId || this.selectedGroup.has(feature.getId() as string);

    if (!data) return [];

    const sizeMap = { sm: 28, md: 38, lg: 48 };
    const effectiveSize = sizeMap[this.displayOptions.iconSize] || 38;

    const symbol = this.iconService.getMarkerSymbol(
      data,
      effectiveSize,
      isSelected,
      this.displayOptions.symbology
    );

    const styles: Style[] = [];

    // Reticle selection highlight
    if (isSelected) {
      styles.push(
        new Style({
          image: new CircleStyle({
            radius: Math.max(symbol.width, symbol.height) / 2 + 7,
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
          src: symbol.url,
          anchor: [symbol.anchorX, symbol.anchorY],
          anchorXUnits: 'pixels',
          anchorYUnits: 'pixels',
        }),
        text: this.displayOptions.showLabels && (data.display?.showLabel !== false)
          ? new Text({
              text: data.name,
              offsetY: symbol.height - symbol.anchorY + 10,
              font: 'bold 11px "Inter", sans-serif',
              fill: new Fill({ color: '#ffffff' }),
              stroke: new Stroke({ color: '#080c12', width: 3.5 }),
            })
          : undefined,
      })
    );

    return styles;
  }

  // ── MGRS grid ─────────────────────────────────────────────────────────────
  /** Shows the lat/lon graticule or the MGRS grid, rebuilding MGRS lines for the view. */
  private refreshGrid(): void {
    if (!this.map || !this.graticuleLayer) return;
    const { showGrid, gridStyle } = this.displayOptions;
    this.graticuleLayer.setVisible(showGrid && gridStyle === 'LATLON');
    const mgrs = showGrid && gridStyle === 'MGRS';
    this.mgrsLayer.setVisible(mgrs);
    if (!mgrs) {
      this.mgrsSource.clear();
      return;
    }
    const size = this.map.getSize();
    if (!size) return;
    const [w, s, e, n] = transformExtent(this.map.getView().calculateExtent(size), 'EPSG:3857', 'EPSG:4326');
    const midLat = (Math.max(s, -85) + Math.min(n, 85)) / 2;
    const width = calculateDistanceMeters([w, midLat], [Math.min(e, w + 180), midLat]);
    this.mgrsSource.clear();
    this.mgrsSource.addFeatures(buildMgrsGrid(Math.max(w, -180), s, Math.min(e, 180), n, width));
  }

  // ── Range rings ───────────────────────────────────────────────────────────
  private addRangeRings(m: TacticalMarker, center: [number, number]): void {
    const color = FACTION_CONFIG[m.faction]?.color ?? '#00d4ff';
    for (const radius of m.display.rangeRings ?? []) {
      if (!(radius > 0)) continue;
      const ring = circular(center, radius, 96);
      ring.transform('EPSG:4326', 'EPSG:3857');
      const f = new Feature({ geometry: ring });
      f.set('ringColor', color);
      f.set('ringLabel', formatDistance(radius));
      f.set('radius', radius);
      f.set('parentMarkerId', m.id);
      this.ringsSource.addFeature(f);
    }
  }

  private rangeRingStyle(feature: Feature, resolution: number): Style[] {
    // Rings smaller than a few pixels only clutter a zoomed-out map.
    if (feature.get('radius') / resolution < 10) return [];
    const color = feature.get('ringColor') as string;
    const selected = feature.get('parentMarkerId') === this.selectedMarkerId;
    const ring = feature.getGeometry() as Polygon;
    const top = ring.getCoordinates()[0].reduce((best, c) => (c[1] > best[1] ? c : best));
    return [
      new Style({
        stroke: new Stroke({ color: hexToRgba(color, selected ? 0.9 : 0.55), width: selected ? 2 : 1.4, lineDash: [10, 6] }),
        fill: new Fill({ color: hexToRgba(color, selected ? 0.06 : 0.025) }),
      }),
      new Style({
        geometry: new Point(top),
        text: new Text({
          text: feature.get('ringLabel'),
          font: '600 10px "Roboto Mono", monospace',
          fill: new Fill({ color: hexToRgba(color, 0.95) }),
          stroke: new Stroke({ color: 'rgba(8,12,18,0.9)', width: 3 }),
          offsetY: -8,
        }),
      }),
    ];
  }

  // ── Measure (range & bearing) ─────────────────────────────────────────────
  private measureStyle(feature: Feature, sketch = false): Style[] {
    const geom = feature.getGeometry();
    if (geom instanceof Point) {
      return sketch
        ? [new Style({ image: new CircleStyle({ radius: 4, fill: new Fill({ color: '#00d4ff' }), stroke: new Stroke({ color: '#080c12', width: 1.5 }) }) })]
        : [];
    }
    if (geom instanceof Polygon) return this.areaStyle(geom);
    if (!(geom instanceof LineString)) return [];
    if (feature.get('measure') === 'radius' || (sketch && this.activeTool === 'MEASURE_RADIUS')) return this.radiusStyle(geom);
    const pts = geom.getCoordinates().map((c) => toLonLat(c) as [number, number]);
    const styles: Style[] = [
      new Style({ stroke: new Stroke({ color: 'rgba(8,12,18,0.85)', width: 5 }) }),
      new Style({ stroke: new Stroke({ color: '#00d4ff', width: 2, lineDash: [8, 4] }) }),
    ];
    const labelText = measureLabel;
    const coords = geom.getCoordinates();
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = calculateDistanceMeters(pts[i - 1], pts[i]);
      if (d < 0.5) continue;
      total += d;
      const mid = [(coords[i - 1][0] + coords[i][0]) / 2, (coords[i - 1][1] + coords[i][1]) / 2];
      styles.push(labelText(`${formatDistance(d)} · ${formatBearing(bearingDegrees(pts[i - 1], pts[i]))}`, mid));
    }
    if (pts.length > 2 && total > 0) {
      styles.push(labelText(`Σ ${formatDistance(total)}`, coords[coords.length - 1], 16));
    }
    return styles;
  }

  /** Measured area: true ground area and perimeter (the map projection stretches both). */
  private areaStyle(geom: Polygon): Style[] {
    const ring = geom.getCoordinates()[0].map((c) => toLonLat(c) as [number, number]);
    const styles = measureOutline(true);
    if (ring.length > 3) {
      styles.push(measureLabel(`${formatArea(getArea(geom))} · perimeter ${formatDistance(measuredLength(ring))}`, geom.getInteriorPoint().getCoordinates(), 0));
    }
    return styles;
  }

  /** Measured circle: the line runs from the centre to the edge. */
  private radiusStyle(line: LineString): Style[] {
    const coords = line.getCoordinates();
    const [center, edge] = [coords[0], coords[coords.length - 1]].map((c) => toLonLat(c) as [number, number]);
    const r = calculateDistanceMeters(center, edge);
    const styles = measureOutline(false);
    if (r < 0.5) return styles;
    const circle = circular(center, r, 96).transform('EPSG:4326', 'EPSG:3857');
    for (const s of measureOutline(true)) {
      s.setGeometry(circle);
      styles.push(s);
    }
    styles.push(measureLabel(`r ${formatDistance(r)} · ${formatArea(Math.PI * r * r)}`, coords[0], 18));
    return styles;
  }

  // ── Terrain analysis ──────────────────────────────────────────────────────
  clampRadius(v: number): number {
    return Math.max(200, Math.min(20000, Number.isFinite(v) ? v : 3000));
  }

  clearAnalysis(): void {
    this.analysisSource.clear();
    this.analysisSource.addFeature(this.hoverFeature);
    this.terrain.closeProfile();
  }

  private analysisPoint(at: [number, number], kind: string, label?: string): Feature {
    const f = new Feature({ geometry: new Point(fromLonLat(at)) });
    f.set('kind', kind);
    if (label) f.set('label', label);
    return f;
  }

  private async runLineOfSight(observer: [number, number], target: [number, number]): Promise<void> {
    this.clearAnalysis();
    this.analysisSource.addFeatures([
      this.analysisPoint(observer, 'observer', `Eye ${this.terrain.observerHeight()} m`),
      this.analysisPoint(target, 'target', `Target ${this.terrain.targetHeight()} m`),
    ]);
    this.showNotification('Checking line of sight…');
    const los = await this.terrain.lineOfSight(observer, target);
    if (!los) {
      this.showNotification('Line of sight needs elevation data: could not load terrain tiles');
      return;
    }
    // Ground along the line: green where the observer can see it, red where hidden.
    const pts = los.points;
    let start = 0;
    for (let i = 1; i <= pts.length; i++) {
      if (i === pts.length || los.groundVisible[i] !== los.groundVisible[start]) {
        const run = pts.slice(Math.max(0, start - 1), i).map((p) => fromLonLat([p.lon, p.lat]));
        if (run.length > 1) {
          const f = new Feature({ geometry: new LineString(run) });
          f.set('kind', los.groundVisible[start] ? 'los-seen' : 'los-hidden');
          this.analysisSource.addFeature(f);
        }
        start = i;
      }
    }
    const range = formatDistance(pts[pts.length - 1].distance);
    if (los.maskIndex !== null) {
      const m = pts[los.maskIndex];
      this.analysisSource.addFeature(this.analysisPoint([m.lon, m.lat], 'mask', `Masked at ${formatDistance(m.distance)}`));
      this.showNotification(`Target MASKED: terrain blocks the view at ${formatDistance(m.distance)} (range ${range})`);
    } else {
      this.showNotification(`Target VISIBLE at ${range}`);
    }
  }

  private async runViewshed(observer: [number, number]): Promise<void> {
    this.clearAnalysis();
    const radius = this.terrain.viewshedRadius();
    const ring = circular(observer, radius, 128);
    ring.transform('EPSG:4326', 'EPSG:3857');
    const ringFeature = new Feature({ geometry: ring });
    ringFeature.set('kind', 'viewshed-ring');
    this.analysisSource.addFeatures([ringFeature, this.analysisPoint(observer, 'observer', `Eye ${this.terrain.observerHeight()} m`)]);
    this.showNotification(`Computing viewshed (${formatDistance(radius)})…`);
    const outcome = await this.terrain.viewshed(observer);
    if ('error' in outcome) {
      this.showNotification('Viewshed needs elevation data: could not load terrain tiles');
      return;
    }
    const geom = new MultiPolygon(outcome.polygons);
    geom.transform('EPSG:4326', 'EPSG:3857');
    const f = new Feature({ geometry: geom });
    f.set('kind', 'viewshed');
    this.analysisSource.addFeature(f);
    this.showNotification(`Viewshed ${formatDistance(radius)}: ${Math.round(outcome.visibleFraction * 100)}% of the area is visible`);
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

    this.updateModifyActive();

    if (tool === 'LINE') {
      this.activeDrawInteraction = new Draw({
        condition: primaryButton,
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
        condition: primaryButton,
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
        condition: primaryButton,
        source: this.tacticalGraphicsSource,
        type: 'Circle',
      });
      this.activeDrawInteraction.on('drawend', (evt) => {
        const geom = evt.feature.getGeometry() as CircleGeom;
        const center = toLonLat(geom.getCenter()) as [number, number];
        const radiusMeters = Math.round(getDistance(center, toLonLat(geom.getLastCoordinate())));
        this.addDrawnCircle(center, radiusMeters);
      });
      this.map.addInteraction(this.activeDrawInteraction);
    } else if (tool === 'POLYGON') {
      this.activeDrawInteraction = new Draw({
        condition: primaryButton,
        source: this.tacticalGraphicsSource,
        type: 'Polygon',
      });
      this.activeDrawInteraction.on('drawend', (evt) => {
        const geom = evt.feature.getGeometry() as Polygon;
        const coords = geom.getCoordinates().map((ring) => ring.map((c) => toLonLat(c) as [number, number]));
        this.addDrawnPolygon(coords);
      });
      this.map.addInteraction(this.activeDrawInteraction);
    } else if (tool === 'LOS') {
      this.activeDrawInteraction = new Draw({ condition: primaryButton, type: 'LineString', maxPoints: 2, style: (f) => this.measureStyle(f as Feature, true) });
      this.activeDrawInteraction.on('drawend', (evt) => {
        const pts = (evt.feature.getGeometry() as LineString).getCoordinates().map((c) => toLonLat(c) as [number, number]);
        if (pts.length === 2) void this.runLineOfSight(pts[0], pts[1]);
      });
      this.map.addInteraction(this.activeDrawInteraction);
    } else if (tool === 'VIEWSHED') {
      this.activeDrawInteraction = new Draw({ condition: primaryButton, type: 'Point' });
      this.activeDrawInteraction.on('drawend', (evt) => {
        const at = toLonLat((evt.feature.getGeometry() as Point).getCoordinates()) as [number, number];
        void this.runViewshed(at);
      });
      this.map.addInteraction(this.activeDrawInteraction);
    } else if (tool === 'MEASURE') {
      this.measureSource.clear();
      this.activeDrawInteraction = new Draw({
        condition: primaryButton,
        source: this.measureSource,
        type: 'LineString',
        style: (feature) => this.measureStyle(feature as Feature, true),
      });
      this.activeDrawInteraction.on('drawstart', () => this.measureSource.clear());
      this.activeDrawInteraction.on('drawend', (evt) => {
        const geom = evt.feature.getGeometry() as LineString;
        const pts = geom.getCoordinates().map((c) => toLonLat(c) as [number, number]);
        const total = measuredLength(pts);
        const first = pts.length > 1 ? bearingDegrees(pts[0], pts[pts.length - 1]) : 0;
        this.showNotification(
          pts.length > 2
            ? `Route ${formatDistance(total)} · start→end ${formatBearing(first)}`
            : `Range ${formatDistance(total)} · Bearing ${formatBearing(first)}`
        );
      });
      this.map.addInteraction(this.activeDrawInteraction);
    } else if (tool === 'MEASURE_AREA' || tool === 'MEASURE_RADIUS') {
      const radius = tool === 'MEASURE_RADIUS';
      this.measureSource.clear();
      this.activeDrawInteraction = new Draw({
        condition: primaryButton,
        source: this.measureSource,
        type: radius ? 'LineString' : 'Polygon',
        maxPoints: radius ? 2 : undefined,
        style: (feature) => this.measureStyle(feature as Feature, true),
      });
      this.activeDrawInteraction.on('drawstart', () => this.measureSource.clear());
      this.activeDrawInteraction.on('drawend', (evt) => {
        if (radius) evt.feature.set('measure', 'radius');
      });
      this.map.addInteraction(this.activeDrawInteraction);
    }

    // Picked from the right-click menu: begin at the clicked point, then go back to Select.
    const start = this.mapMenu.takeStart(tool);
    if (!start) return;
    const draw = this.activeDrawInteraction;
    if (draw) {
      draw.appendCoordinates([fromLonLat(start)]);
      // Later than the closing double-click, which would otherwise zoom the map.
      draw.on('drawend', () => setTimeout(() => {
        if (this.activeDrawInteraction === draw) this.militaryService.setTool('SELECT');
      }, 350));
    } else if (tool === 'TEXT_LABEL') {
      setTimeout(() => this.dropTextAnnotation(start));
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
      properties: {},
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

    // Photos and files land on the marker under the pointer; map files are imported.
    const isMapFile = IMPORT_EXTENSIONS.includes(files[0].name.toLowerCase().split('.').pop() ?? '');
    if (!isMapFile) {
      void this.attachDropped([...files], this.map.getEventPixel(evt));
      return;
    }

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

  /** The topmost marker, cluster or drawing at a pixel, looking through the drag handle that Modify puts on top. */
  private hitAt(pixel: number[], hitTolerance = 0): FeatureLike | undefined {
    return this.map.forEachFeatureAtPixel(
      pixel,
      (f) => (f.get('features')?.length && !f.get('geometries')) || f.get('parentMarkerId') || f.getId() ? f : undefined,
      { hitTolerance }
    );
  }

  private async attachDropped(files: File[], pixel: number[]): Promise<void> {
    const feature = this.hitAt(pixel, 12);
    const members = feature?.get('features') as Feature[] | undefined;
    const hit = members ? (members.length === 1 ? members[0] : undefined) : feature;
    const id = hit?.get('parentMarkerId') ?? hit?.getId();
    const marker = this.militaryService.currentMarkers.find((m) => m.id === id);
    if (!marker) {
      this.showNotification('Drop photos and files onto a marker to attach them');
      return;
    }
    const results = await Promise.allSettled(files.map(readAttachment));
    this.militaryService.addAttachments(marker.id, results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])));
    this.militaryService.selectMarker(marker.id);
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
    this.showNotification(failed ? String(failed.reason?.message ?? 'Could not add the file') : `Attached to ${marker.name}`);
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

  setBaseLayer(id: string): void {
    this.basemapMenuOpen = false;
    this.layers.setBasemap(id);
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

function groupOffset(lead: Feature, from: number[]): [number, number] {
  const to = (lead.getGeometry() as Point).getCoordinates();
  return [to[0] - from[0], to[1] - from[1]];
}

/** Drawing reacts to the left button only; the right one opens the circular menu. */
function primaryButton(evt: MapBrowserEvent): boolean {
  return noModifierKeys(evt) && ((evt.originalEvent as PointerEvent).button ?? 0) <= 0;
}

function measureOutline(fill: boolean): Style[] {
  return [
    new Style({ stroke: new Stroke({ color: 'rgba(8,12,18,0.85)', width: 5 }) }),
    new Style({ stroke: new Stroke({ color: '#00d4ff', width: 2, lineDash: [8, 4] }), fill: fill ? new Fill({ color: 'rgba(0,212,255,0.12)' }) : undefined }),
  ];
}

function measureLabel(text: string, at: number[], offsetY = -12): Style {
  return new Style({
    geometry: new Point([at[0], at[1]]),
    zIndex: 1,
    text: new Text({
      text,
      font: '600 11px "Roboto Mono", monospace',
      fill: new Fill({ color: '#e6edf3' }),
      backgroundFill: new Fill({ color: 'rgba(8,12,18,0.85)' }),
      backgroundStroke: new Stroke({ color: 'rgba(0,212,255,0.6)', width: 1 }),
      padding: [2, 5, 2, 5],
      offsetY,
      overflow: true,
    }),
  });
}

function measuredLength(pts: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += calculateDistanceMeters(pts[i - 1], pts[i]);
  return total;
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  const v = parseInt(full, 16);
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
}

const HALO = new Stroke({ color: 'rgba(8, 12, 18, 0.9)', width: 3 });
const ANALYSIS_STYLES: Record<string, Style[]> = {
  'los-seen': [
    new Style({ stroke: new Stroke({ color: 'rgba(8,12,18,0.85)', width: 6 }) }),
    new Style({ stroke: new Stroke({ color: '#22c55e', width: 3.5 }) }),
  ],
  'los-hidden': [
    new Style({ stroke: new Stroke({ color: 'rgba(8,12,18,0.85)', width: 6 }) }),
    new Style({ stroke: new Stroke({ color: '#ef4444', width: 3.5 }) }),
  ],
  viewshed: [new Style({ fill: new Fill({ color: 'rgba(34, 197, 94, 0.32)' }) })],
  'viewshed-ring': [
    new Style({
      stroke: new Stroke({ color: 'rgba(34, 197, 94, 0.9)', width: 1.6, lineDash: [8, 5] }),
      fill: new Fill({ color: 'rgba(239, 68, 68, 0.08)' }),
    }),
  ],
  hover: [
    new Style({
      image: new CircleStyle({ radius: 6, fill: new Fill({ color: '#00d4ff' }), stroke: new Stroke({ color: '#ffffff', width: 2 }) }),
    }),
  ],
};
const POINT_COLORS: Record<string, string> = { observer: '#22c55e', target: '#facc15', mask: '#ef4444' };

function analysisStyle(feature: Feature): Style[] {
  const kind = feature.get('kind') as string;
  const fixed = ANALYSIS_STYLES[kind];
  if (fixed) return fixed;
  const color = POINT_COLORS[kind];
  if (!color) return [];
  return [
    new Style({
      image: new CircleStyle({ radius: kind === 'mask' ? 6 : 7, fill: new Fill({ color }), stroke: new Stroke({ color: '#080c12', width: 2 }) }),
      text: feature.get('label')
        ? new Text({
            text: feature.get('label'),
            font: '600 11px "Inter", sans-serif',
            fill: new Fill({ color }),
            stroke: HALO,
            offsetY: -16,
          })
        : undefined,
    }),
  ];
}
