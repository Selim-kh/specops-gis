import type { MarkerAttachment } from '../models/military.model';
import { SavedView, readViews } from '../models/mission.model';
import { fixOldCircle } from '../utils/circles';
import { Injectable } from '@angular/core';
import { BehaviorSubject, combineLatest, map, Observable } from 'rxjs';
import {
  TacticalMarker,
  MarkerCategory,
  FactionStatus,
  VerificationStatus,
  DrawingToolType,
  CatalogItem,
  TimelineEntry,
  Scenario,
  TACTICAL_CATALOG,
  INTEL_REPORT,
  FACTION_CONFIG,
  VERIFICATION_CONFIG,
  MIL_PRESETS,
  MovementWaypoint,
  UnitMovementPlan,
  UnitComposition,
} from '../models/military.model';
import { SymbologyMode, TacticalIconService } from './tactical-icon.service';
import { flattenFeatures } from '../utils/import-formats';
import {
  CourseOfAction,
  MissionPhase,
  MissionState,
  PHASE_COLORS,
  defaultMissionState,
} from '../models/mission.model';
import {
  getMarkerOrigin,
  hasPlayableRoadmap,
  planDurationMinutes,
  recalculateMovementPlan,
} from '../utils/movement-sim';

// Kept as a re-export so existing imports from this service keep working.
export { calculateDistanceMeters } from '../utils/movement-sim';

/** Playback rates for the simulation: simulated minutes per real minute. */
export const SIMULATION_SPEEDS = [30, 60, 120, 300, 600] as const;

const KNOWN_FACTIONS = new Set<string>(Object.keys(FACTION_CONFIG));
const KNOWN_VERIFICATIONS = new Set<string>(Object.keys(VERIFICATION_CONFIG));
const DEFAULT_DISPLAY = { iconSize: 'md' as const, showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true };

function newMarkerId(): string {
  return `marker-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
}

/** Geometry types the 2D/3D renderers can draw, with coordinates present. */
/** Geometry the maps can draw. Multi-part geometry is split up on import (flattenFeatures). */
function isSupportedGeometry(g: any): boolean {
  if (!g || !Array.isArray(g.coordinates)) return false;
  if (g.type === 'Circle') return typeof g.radiusMeters === 'number';
  return ['Point', 'LineString', 'Polygon'].includes(g.type);
}

/** Recomputes roadmap distances/durations from coordinates (no-op without a plan). */
function withRecalculatedPlan(marker: TacticalMarker): TacticalMarker {
  const origin = getMarkerOrigin(marker);
  if (!marker.movementPlan || !origin) return marker;
  return { ...marker, movementPlan: recalculateMovementPlan(origin, marker.movementPlan) };
}

export interface GlobalDisplayOptions {
  iconSize: 'sm' | 'md' | 'lg';
  showLabels: boolean;
  opacity: number;
  showGrid: boolean;
  minZoomThreshold: number;
  elevationOffset3D: number;
  remainVisibleZoomOut3D: boolean;
  /** 'tactical' = custom icons, 'standard' = MIL-STD-2525C via milsymbol. */
  symbology: SymbologyMode;
  /** 3D view draws procedural 3D models instead of flat icons where one exists. */
  models3D: boolean;
  /** 3D view uses real elevation (AWS Terrain Tiles) instead of a smooth globe. */
  terrain3D: boolean;
  /** How coordinates are shown in the status bar and inspector. */
  coordFormat: CoordFormat;
  /** Which grid the 2D map draws when showGrid is on. */
  gridStyle: 'MGRS' | 'LATLON';
  /** 2D map groups nearby point markers into numbered clusters when zoomed out. */
  clusterMarkers: boolean;
}

export type CoordFormat = 'MGRS' | 'DD' | 'DMS' | 'UTM';

/** What the Edit menu shows for the next undo / redo. */
export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}

interface HistoryEntry {
  markers: TacticalMarker[];
  mission: MissionState;
  label: string;
}

const HISTORY_LIMIT = 200;
/** Repeats of the same action closer together than this become one undo step (sliders, nudges). */
const HISTORY_COALESCE_MS = 600;

export const DEFAULT_DISPLAY_OPTIONS: GlobalDisplayOptions = {
  iconSize: 'md',
  showLabels: true,
  opacity: 1,
  showGrid: false,
  minZoomThreshold: 3,
  elevationOffset3D: 0,
  remainVisibleZoomOut3D: true,
  symbology: 'tactical',
  models3D: true,
  terrain3D: false,
  coordFormat: 'MGRS',
  gridStyle: 'MGRS',
  clusterMarkers: true,
};

function sortPhases(phases: MissionPhase[]): MissionPhase[] {
  return [...phases].sort((a, b) => a.startMinutes - b.startMinutes);
}

/** A marker as a GeoJSON feature; app data lives in the properties. */
export function markerToFeature(m: TacticalMarker): Record<string, unknown> {
  return {
    type: 'Feature',
    id: m.id,
    geometry: m.geometry,
    properties: {
      ...m.properties,
      name: m.name,
      category: m.category,
      typeId: m.typeId,
      typeName: m.typeName,
      faction: m.faction,
      verification: m.verification,
      symbolIcon: m.symbolIcon,
      description: m.description,
      source: m.source,
      visible: m.visible,
      lastUpdated: m.lastUpdated,
      createdAt: m.createdAt,
      timeline: m.timeline,
      attachments: m.attachments,
      display: m.display,
      ...(m.sidc ? { sidc: m.sidc } : {}),
      ...(m.echelon ? { echelon: m.echelon } : {}),
      ...(m.movementPlan ? { movementPlan: m.movementPlan } : {}),
      ...(m.unitComposition ? { unitComposition: m.unitComposition } : {}),
    },
  };
}

/**
 * A GeoJSON feature as a marker, or null for unsupported geometry. Ids found
 * in `existingIds` are replaced so nothing is overwritten; the new id is added.
 */
export function featureToMarker(f: any, existingIds: Set<string>, scenarioId: string): TacticalMarker | null {
  if (!isSupportedGeometry(f?.geometry)) return null;
  const {
    name, category, typeId, typeName, faction, verification, symbolIcon, description,
    source, visible, lastUpdated, createdAt, timeline, attachments, display,
    sidc, echelon, movementPlan, unitComposition, ...userProps
  } = (f.properties || {}) as Record<string, any>;

  let id = f.id !== undefined && f.id !== null ? String(f.id) : newMarkerId();
  if (existingIds.has(id)) id = newMarkerId();
  existingIds.add(id);

  return withRecalculatedPlan(fixOldCircle({
    id,
    name: typeof name === 'string' && name ? name : 'Imported Annotation',
    category: category in TACTICAL_CATALOG ? category : 'OBJECTIVES_AREAS',
    typeId: typeId || 'point_of_interest',
    typeName: typeName || 'Point of interest',
    faction: KNOWN_FACTIONS.has(faction) ? faction : 'NEUTRAL',
    verification: KNOWN_VERIFICATIONS.has(verification) ? verification : 'reported',
    geometry: f.geometry,
    symbolIcon: symbolIcon || 'poi',
    description: description || '',
    source: source || 'Imported File',
    visible: visible !== false,
    createdAt: createdAt || new Date().toISOString(),
    lastUpdated: lastUpdated || new Date().toISOString(),
    scenarioId,
    timeline: Array.isArray(timeline) ? timeline : [],
    attachments: Array.isArray(attachments)
      ? attachments
          .filter((a: any) => a && typeof a.name === 'string')
          .map((a: any, i: number) => ({ ...a, id: String(a.id ?? `att-${i + 1}`) }))
      : [],
    display: { ...DEFAULT_DISPLAY, ...(display || {}) },
    properties: userProps,
    ...(sidc ? { sidc } : {}),
    ...(echelon ? { echelon } : {}),
    ...(movementPlan?.waypoints ? { movementPlan } : {}),
    ...(unitComposition ? { unitComposition } : {}),
  }));
}

@Injectable({
  providedIn: 'root',
})
export class MilitaryOperationsService {
  // ── Scenarios ────────────────────────────────────────────────────────────
  private scenariosSubject = new BehaviorSubject<Scenario[]>([
    {
      id: 'scenario-op-sentinel',
      name: 'Operation Northern Sentinel',
      description: 'Multi-domain operational scenario with ground forces, checkpoints, hazards, and evac routes',
      color: '#00d4ff',
      active: true,
      visible: true,
      featureIds: [],
      createdAt: new Date().toISOString(),
    },
  ]);
  public scenarios$: Observable<Scenario[]> = this.scenariosSubject.asObservable();
  private activeScenarioIdSubject = new BehaviorSubject<string>('scenario-op-sentinel');
  public activeScenarioId$: Observable<string> = this.activeScenarioIdSubject.asObservable();

  // ── Markers (Shared 2D/3D Data Model) ───────────────────────────────────
  private markersSubject = new BehaviorSubject<TacticalMarker[]>([
    // 1. UNITS & PERSONNEL
    {
      id: 'marker-unit-1',
      name: 'Alpha Recon Patrol (Squad)',
      category: 'UNITS_PERSONNEL',
      typeId: 'squad',
      typeName: 'Squad',
      faction: 'FRIENDLY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.16, 56.93] },
      symbolIcon: 'squad',
      description: '4-operator reconnaissance patrol screening northern woodline.',
      source: 'Patrol Leader Radio Check',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 3600000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [
        {
          id: 't-1',
          timestamp: new Date(Date.now() - 3600000).toISOString(),
          action: 'CREATED',
          author: 'TOC Operations',
          summary: 'Alpha Recon Patrol inserted and plotted on grid.',
        },
      ],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { callsign: 'VIPER 1-1', strength: '4 Operators', speedKmh: 4 },
      unitComposition: {
        headcount: 4,
        unitType: 'FIRETEAM',
        primaryWeapon: 'M4A1 SOPMOD Block II',
        secondaryWeapon: 'SIG P320 M18',
        callsign: 'VIPER 1-1',
        leaderName: 'SSG Miller',
      },
      movementPlan: {
        enabled: true,
        movementMode: 'COVERT_STALK',
        speedKmh: 4,
        totalDistanceMeters: 1850,
        totalDurationMinutes: 28,
        waypoints: [
          {
            id: 'wp-1-1',
            order: 1,
            coordinates: [24.175, 56.936],
            name: 'WP 1: Woodline Form-Up',
            instruction: 'Establish local 360 security and confirm radio check',
            speedKmh: 4,
            distanceFromPrevMeters: 550,
          },
          {
            id: 'wp-1-2',
            order: 2,
            coordinates: [24.195, 56.942],
            name: 'WP 2: Ridge Overwatch',
            instruction: 'Scan valley with thermal optics for enemy activity',
            speedKmh: 3,
            distanceFromPrevMeters: 750,
          },
          {
            id: 'wp-1-3',
            order: 3,
            coordinates: [24.215, 56.948],
            name: 'WP 3: Assault Staging Line',
            instruction: 'Hold until support-by-fire initiated',
            speedKmh: 4,
            distanceFromPrevMeters: 550,
          },
        ],
      },
    },
    {
      id: 'marker-unit-solo-sniper',
      name: 'Sniper "Ghost 1-1" (Solo)',
      category: 'UNITS_PERSONNEL',
      typeId: 'individual_unit',
      typeName: 'Individual Unit',
      faction: 'FRIENDLY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.19, 56.95] },
      symbolIcon: 'operator',
      description: 'Solo designated marksman deployed on elevated hill overlooking target approach.',
      source: 'Direct Radio Comms',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 3600000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 10, remainVisibleZoomOut3D: true },
      properties: { callsign: 'GHOST 1-1', weapon: '.338 Lapua Magnum' },
      unitComposition: {
        headcount: 1,
        unitType: 'SNIPER',
        primaryWeapon: 'Accuracy International AWM .338',
        secondaryWeapon: 'Suppressed MP7A1',
        callsign: 'GHOST 1-1',
        leaderName: 'SGT Vance',
      },
      movementPlan: {
        enabled: true,
        movementMode: 'COVERT_STALK',
        speedKmh: 2,
        totalDistanceMeters: 920,
        totalDurationMinutes: 28,
        waypoints: [
          {
            id: 'wp-sn-1',
            order: 1,
            coordinates: [24.205, 56.953],
            name: 'WP 1: Low Saddle Concealment',
            instruction: 'Crawl through drainage ditch to evade thermals',
            speedKmh: 1.5,
            distanceFromPrevMeters: 480,
          },
          {
            id: 'wp-sn-2',
            order: 2,
            coordinates: [24.22, 56.955],
            name: 'WP 2: Final Hide Site Alpha',
            instruction: 'Construct sniper hide overlooking target compound',
            speedKmh: 2,
            distanceFromPrevMeters: 440,
          },
        ],
      },
    },
    {
      id: 'marker-unit-2',
      name: 'Hostile Assault Squad (Red Cell)',
      category: 'UNITS_PERSONNEL',
      typeId: 'squad',
      typeName: 'Squad',
      faction: 'HOSTILE',
      verification: 'reported',
      geometry: { type: 'Point', coordinates: [24.25, 56.97] },
      symbolIcon: 'squad',
      description: 'Hostile 8-man infantry squad armed with automatic rifles and RPGs.',
      source: 'UAV Raven-2 Video Stream',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 2400000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [
        {
          id: 't-3',
          timestamp: new Date(Date.now() - 2400000).toISOString(),
          action: 'CREATED',
          author: 'UAV Analyst',
          summary: 'Hostile squad formation spotted moving westward.',
        },
      ],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { weapons: 'AK-12, PKM, RPG-7', alertStatus: 'High' },
      unitComposition: {
        headcount: 8,
        unitType: 'SQUAD',
        primaryWeapon: 'AK-12 Assault Rifle',
        secondaryWeapon: 'PKM General Purpose MG',
        callsign: 'RED CELL 1',
      },
      movementPlan: {
        enabled: true,
        movementMode: 'TACTICAL_RUSH',
        speedKmh: 6,
        totalDistanceMeters: 1400,
        totalDurationMinutes: 14,
        waypoints: [
          {
            id: 'wp-red-1',
            order: 1,
            coordinates: [24.238, 56.965],
            name: 'WP 1: Checkpoint Intersection',
            instruction: 'Patrol along paved road to secure intersection',
            speedKmh: 6,
            distanceFromPrevMeters: 700,
          },
          {
            id: 'wp-red-2',
            order: 2,
            coordinates: [24.225, 56.96],
            name: 'WP 2: Perimeter Trench Line',
            instruction: 'Reinforce western compound trenches',
            speedKmh: 6,
            distanceFromPrevMeters: 700,
          },
        ],
      },
    },
    {
      id: 'marker-unit-solo-sentry',
      name: 'Enemy Lone Sentry (Outpost)',
      category: 'UNITS_PERSONNEL',
      typeId: 'individual_unit',
      typeName: 'Individual Unit',
      faction: 'HOSTILE',
      verification: 'reported',
      geometry: { type: 'Point', coordinates: [24.23, 56.968] },
      symbolIcon: 'operator',
      description: 'Single hostile sentry standing guard on fortified rooftop bunker.',
      source: 'Sniper Spot Report',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 1800000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'sm', showLabel: true, opacity: 1, height3D: 4, remainVisibleZoomOut3D: true },
      properties: { weapons: 'Dragunov SVD', armor: 'Body Armor Level III' },
      unitComposition: {
        headcount: 1,
        unitType: 'SENTRY',
        primaryWeapon: 'Dragunov SVD Marksman Rifle',
        secondaryWeapon: 'Makarov PM',
        callsign: 'SENTRY-NORTH',
      },
      movementPlan: {
        enabled: true,
        movementMode: 'FOOT_PATROL',
        speedKmh: 3,
        totalDistanceMeters: 450,
        totalDurationMinutes: 9,
        waypoints: [
          {
            id: 'wp-sentry-1',
            order: 1,
            coordinates: [24.234, 56.969],
            name: 'WP 1: East Watchtower',
            instruction: '10-minute patrol sweep between towers',
            speedKmh: 3,
            distanceFromPrevMeters: 230,
          },
          {
            id: 'wp-sentry-2',
            order: 2,
            coordinates: [24.23, 56.968],
            name: 'WP 2: Return to Main Gate',
            instruction: 'Relieve bunker guard',
            speedKmh: 3,
            distanceFromPrevMeters: 220,
          },
        ],
      },
    },

    // 2. VEHICLES & TRANSPORT
    {
      id: 'marker-veh-1',
      name: 'Ironclad 1 (M1A2 Abrams)',
      category: 'VEHICLES_TRANSPORT',
      typeId: 'armored_vehicle',
      typeName: 'Armored vehicle',
      faction: 'FRIENDLY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.18, 56.92] },
      symbolIcon: 'apc_tank',
      description: 'Lead main battle tank overwatching avenue of approach.',
      source: 'Blue Force Tracker (BFT)',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 7200000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { fuel: '85%', ammo: '100%' },
    },
    {
      id: 'marker-veh-2',
      name: 'Field Ambulance 4',
      category: 'VEHICLES_TRANSPORT',
      typeId: 'emergency_vehicle',
      typeName: 'Emergency vehicle',
      faction: 'MEDICAL_SAFETY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.15, 56.91] },
      symbolIcon: 'ambulance',
      description: 'M997 Armored Ambulance on standby at battalion aid station.',
      source: 'Medical Dispatch',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 7200000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { capacity: '4 Litters', status: 'Available' },
    },

    // 3. POSITIONS & INFRASTRUCTURE
    {
      id: 'marker-pos-1',
      name: 'Traffic Control Point 3',
      category: 'POSITIONS_INFRASTRUCTURE',
      typeId: 'checkpoint',
      typeName: 'Checkpoint',
      faction: 'FRIENDLY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.19, 56.94] },
      symbolIcon: 'checkpoint',
      description: 'Reinforced concrete checkpoint screening northern highway traffic.',
      source: 'Military Police detachment',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { barrierType: 'Hesco bastions and drop arm' },
    },
    {
      id: 'marker-pos-2',
      name: 'Satellite Comms Array',
      category: 'POSITIONS_INFRASTRUCTURE',
      typeId: 'comms_facility',
      typeName: 'Communications facility',
      faction: 'FRIENDLY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.13, 56.92] },
      symbolIcon: 'antenna_tower',
      description: 'High-bandwidth tropospheric satellite uplink terminal.',
      source: 'Signal Battalion',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 15, remainVisibleZoomOut3D: true },
      properties: { frequencyBand: 'Ku/Ka-Band encrypted' },
    },

    // 4. HAZARDS & INCIDENTS
    {
      id: 'marker-haz-1',
      name: 'Suspected Culvert IED',
      category: 'HAZARDS_INCIDENTS',
      typeId: 'suspected_explosive',
      typeName: 'Suspected explosive hazard',
      faction: 'UNKNOWN_UNVERIFIED',
      verification: 'unverified',
      geometry: { type: 'Point', coordinates: [24.21, 56.955] },
      symbolIcon: 'bomb_suspected',
      description: 'Visible command wires and disturbed earth reported beneath culvert.',
      source: 'Local civilian informant report',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 1200000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [
        {
          id: 't-4',
          timestamp: new Date(Date.now() - 1200000).toISOString(),
          action: 'CREATED',
          author: 'Civil Affairs Officer',
          summary: 'Received unverified tip from local resident.',
        },
      ],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { warning: 'DO NOT APPROACH — Awaiting EOD robot clearance', blastRadiusM: 40 },
    },
    {
      id: 'marker-haz-2',
      name: 'Confirmed Road Crater',
      category: 'HAZARDS_INCIDENTS',
      typeId: 'damaged_bridge_road',
      typeName: 'Damaged bridge or road',
      faction: 'HAZARD_WARNING',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.23, 56.97] },
      symbolIcon: 'broken_bridge',
      description: 'Road surface cratered by previous artillery strike. Impassable for heavy armor.',
      source: 'Combat Engineer Route Recon',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 5400000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { detourRequired: true, bypassRoute: 'Trail Bravo to south' },
    },

    // 5. OBJECTIVES & AREAS
    {
      id: 'marker-obj-1',
      name: 'Objective Titan (Bridgehead)',
      category: 'OBJECTIVES_AREAS',
      typeId: 'primary_objective',
      typeName: 'Primary objective',
      faction: 'OBJECTIVE',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.26, 56.98] },
      symbolIcon: 'primary_obj',
      description: 'Secure railway bridge crossing and establish forward defensive perimeter.',
      source: 'OPLAN Operations Order Annex C',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'lg', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { priority: 'Priority 1', timeOnTarget: '06:00Z' },
    },
    {
      id: 'marker-obj-2',
      name: 'Rally Point Falcon',
      category: 'OBJECTIVES_AREAS',
      typeId: 'rendezvous_point',
      typeName: 'Rendezvous point',
      faction: 'FRIENDLY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.20, 56.93] },
      symbolIcon: 'rv_point',
      description: 'Designated link-up point for assault elements prior to H-hour.',
      source: 'Task Force S3',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { holdTime: '15 minutes max' },
    },

    // 6. MEDICAL, CIVILIAN & SAFETY
    {
      id: 'marker-med-1',
      name: 'Forward Aid Station (Charlie)',
      category: 'MEDICAL_CIVILIAN',
      typeId: 'medical_aid_point',
      typeName: 'Medical aid point',
      faction: 'MEDICAL_SAFETY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.14, 56.915] },
      symbolIcon: 'aid_station',
      description: 'Role 1 medical facility staffed by 2 physicians and 8 combat medics.',
      source: 'Brigade Surgeon',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { surgicalCapability: 'Damage Control Resuscitation', littersAvailable: 12 },
    },
    {
      id: 'marker-civ-1',
      name: 'Civilian Evacuee Gathering',
      category: 'MEDICAL_CIVILIAN',
      typeId: 'civilian_gathering_area',
      typeName: 'Civilian gathering area',
      faction: 'NEUTRAL',
      verification: 'reported',
      geometry: { type: 'Point', coordinates: [24.17, 56.90] },
      symbolIcon: 'civilian_group',
      description: 'Approximately 60 local residents assembled awaiting humanitarian evacuation.',
      source: 'UN OCHA Liaison',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 7200000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { populationCount: 65, specialNeeds: 'Elderly and children present' },
    },

    // 7. LOGISTICS & SUPPORT
    {
      id: 'marker-log-1',
      name: 'FARP Fuel Bladder (Oasis)',
      category: 'LOGISTICS_SUPPORT',
      typeId: 'fuel_resource',
      typeName: 'Fuel resource',
      faction: 'FRIENDLY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.11, 56.905] },
      symbolIcon: 'fuel_can',
      description: '10,000-gallon aviation and diesel fuel bladder point with high-flow pumps.',
      source: 'Logistics Battalion Support Platoon',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { currentLevelGallons: 8400, fuelType: 'JP-8 / F-34' },
    },
    {
      id: 'marker-log-2',
      name: 'Ammo Supply Point Delta',
      category: 'LOGISTICS_SUPPORT',
      typeId: 'supply_point',
      typeName: 'Supply point',
      faction: 'FRIENDLY',
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: [24.12, 56.90] },
      symbolIcon: 'ammo_box',
      description: 'Munitions cache holding 5.56mm, 7.62mm, and 120mm tank rounds.',
      source: 'Ammunition Supply Officer',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      scenarioId: 'scenario-op-sentinel',
      timeline: [],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: { capacityTons: 25 },
    },
  ]);
  public markers$: Observable<TacticalMarker[]> = this.markersSubject.asObservable();

  // ── Selected Marker ─────────────────────────────────────────────────────
  private selectedMarkerIdSubject = new BehaviorSubject<string | null>(null);
  public selectedMarkerId$: Observable<string | null> = this.selectedMarkerIdSubject.asObservable();

  public selectedMarker$: Observable<TacticalMarker | null> = combineLatest([
    this.markers$,
    this.selectedMarkerId$,
  ]).pipe(
    map(([markers, id]) => (id ? markers.find((m) => m.id === id) ?? null : null))
  );

  // ── Active Drawing / Tooling State ──────────────────────────────────────
  private activeToolSubject = new BehaviorSubject<DrawingToolType>('SELECT');
  public activeTool$: Observable<DrawingToolType> = this.activeToolSubject.asObservable();

  private activeCatalogItemSubject = new BehaviorSubject<CatalogItem>(
    TACTICAL_CATALOG.UNITS_PERSONNEL.items[0]
  );
  public activeCatalogItem$: Observable<CatalogItem> = this.activeCatalogItemSubject.asObservable();

  // ── Search & Filter State ────────────────────────────────────────────────
  private searchQuerySubject = new BehaviorSubject<string>('');
  public searchQuery$: Observable<string> = this.searchQuerySubject.asObservable();

  private factionFilterSubject = new BehaviorSubject<FactionStatus | 'ALL'>('ALL');
  public factionFilter$: Observable<FactionStatus | 'ALL'> = this.factionFilterSubject.asObservable();

  private categoryFilterSubject = new BehaviorSubject<MarkerCategory | 'ALL'>('ALL');
  public categoryFilter$: Observable<MarkerCategory | 'ALL'> = this.categoryFilterSubject.asObservable();

  private verificationFilterSubject = new BehaviorSubject<VerificationStatus | 'ALL'>('ALL');
  public verificationFilter$: Observable<VerificationStatus | 'ALL'> = this.verificationFilterSubject.asObservable();

  // ── Category Layer Visibility Toggles ────────────────────────────────────
  private categoryVisibilitySubject = new BehaviorSubject<Record<MarkerCategory, boolean>>({
    UNITS_PERSONNEL: true,
    VEHICLES_TRANSPORT: true,
    POSITIONS_INFRASTRUCTURE: true,
    HAZARDS_INCIDENTS: true,
    OBJECTIVES_AREAS: true,
    MEDICAL_CIVILIAN: true,
    LOGISTICS_SUPPORT: true,
  });
  public categoryVisibility$: Observable<Record<MarkerCategory, boolean>> =
    this.categoryVisibilitySubject.asObservable();

  // ── Global Display Options ───────────────────────────────────────────────
  private displayOptionsSubject = new BehaviorSubject<GlobalDisplayOptions>({ ...DEFAULT_DISPLAY_OPTIONS });
  public displayOptions$: Observable<GlobalDisplayOptions> = this.displayOptionsSubject.asObservable();

  // ── Filtered Markers Stream ──────────────────────────────────────────────
  public filteredMarkers$: Observable<TacticalMarker[]> = combineLatest([
    this.markers$,
    this.searchQuery$,
    this.factionFilter$,
    this.categoryFilter$,
    this.verificationFilter$,
    this.categoryVisibility$,
  ]).pipe(
    map(([markers, query, faction, category, verification, catVis]) => {
      const q = query.trim().toLowerCase();
      return markers.filter((m) => {
        // Category visibility layer check
        if (!catVis[m.category]) return false;

        // Individual marker visibility
        if (!m.visible) return false;

        // Faction filter
        if (faction !== 'ALL' && m.faction !== faction) return false;

        // Category filter
        if (category !== 'ALL' && m.category !== category) return false;

        // Verification filter
        if (verification !== 'ALL' && m.verification !== verification) return false;

        // Text search
        if (q) {
          const matchName = m.name.toLowerCase().includes(q);
          const matchDesc = m.description.toLowerCase().includes(q);
          const matchSource = m.source.toLowerCase().includes(q);
          const matchType = m.typeName.toLowerCase().includes(q);
          return matchName || matchDesc || matchSource || matchType;
        }

        return true;
      });
    })
  );

  constructor(private iconService: TacticalIconService) {
    // The seeded roadmaps carry hand-typed distances/durations that don't match
    // their coordinates; recompute them so the inspector and simulation agree.
    this.markersSubject.next(this.markersSubject.value.map(withRecalculatedPlan));
  }

  // ── Accessors ────────────────────────────────────────────────────────────
  get activeTool(): DrawingToolType {
    return this.activeToolSubject.value;
  }

  get activeCatalogItem(): CatalogItem {
    return this.activeCatalogItemSubject.value;
  }

  get currentMarkers(): TacticalMarker[] {
    return this.markersSubject.value;
  }

  get currentDisplayOptions(): GlobalDisplayOptions {
    return this.displayOptionsSubject.value;
  }

  get selectedMarkerId(): string | null {
    return this.selectedMarkerIdSubject.value;
  }

  // ── Tool & Selection Setters ─────────────────────────────────────────────
  setTool(tool: DrawingToolType): void {
    this.activeToolSubject.next(tool);
  }

  setCatalogItem(item: CatalogItem): void {
    this.activeCatalogItemSubject.next(item);
  }

  selectMarker(id: string | null): void {
    if (this.groupSubject.value.size) this.groupSubject.next(new Set());
    this.selectedMarkerIdSubject.next(id);
  }

  // Several markers at once. A group always holds two or more; while there is
  // one, the single selection is empty, so nothing acts on the wrong marker.
  private groupSubject = new BehaviorSubject<ReadonlySet<string>>(new Set());
  public selectedGroup$: Observable<ReadonlySet<string>> = this.groupSubject.asObservable();

  get selectedGroup(): ReadonlySet<string> {
    return this.groupSubject.value;
  }

  /** Every selected id, whether one or many. */
  get selectedIds(): string[] {
    if (this.groupSubject.value.size) return [...this.groupSubject.value];
    return this.selectedMarkerIdSubject.value ? [this.selectedMarkerIdSubject.value] : [];
  }

  /** Selects exactly these markers (unknown ids are dropped). */
  selectMarkers(ids: Iterable<string>): void {
    const known = new Set(this.markersSubject.value.map((m) => m.id));
    const next = new Set([...ids].filter((id) => known.has(id)));
    if (next.size < 2) return this.selectMarker([...next][0] ?? null);
    this.selectedMarkerIdSubject.next(null);
    this.groupSubject.next(next);
  }

  /** Shift-click: adds the marker to the selection, or takes it out. */
  toggleInSelection(id: string): void {
    const ids = this.selectedIds;
    this.selectMarkers(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  }

  // ── Filter Setters ───────────────────────────────────────────────────────
  setSearchQuery(query: string): void {
    this.searchQuerySubject.next(query);
  }

  setFactionFilter(faction: FactionStatus | 'ALL'): void {
    this.factionFilterSubject.next(faction);
  }

  setCategoryFilter(category: MarkerCategory | 'ALL'): void {
    this.categoryFilterSubject.next(category);
  }

  setVerificationFilter(ver: VerificationStatus | 'ALL'): void {
    this.verificationFilterSubject.next(ver);
  }

  toggleCategoryVisibility(category: MarkerCategory): void {
    const current = this.categoryVisibilitySubject.value;
    this.categoryVisibilitySubject.next({
      ...current,
      [category]: !current[category],
    });
  }

  updateDisplayOptions(options: Partial<GlobalDisplayOptions>): void {
    this.displayOptionsSubject.next({
      ...this.displayOptionsSubject.value,
      ...options,
    });
  }

  // ── Marker CRUD Operations ───────────────────────────────────────────────
  addMarker(marker: TacticalMarker): void {
    marker = withRecalculatedPlan(marker);
    this.commit([...this.markersSubject.value, marker], `Add ${marker.name}`);
    this.selectMarker(marker.id);
  }

  /** Adds several markers as one undo step (imports). */
  addMarkers(markers: TacticalMarker[], label: string): void {
    if (!markers.length) return;
    this.commit([...this.markersSubject.value, ...markers.map(withRecalculatedPlan)], label);
  }

  updateMarker(updated: TacticalMarker, actionSummary?: string): void {
    const current = this.markersSubject.value;
    const existing = current.find((m) => m.id === updated.id);

    if (existing && actionSummary) {
      const newEntry: TimelineEntry = {
        id: `t-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'EDITED',
        author: 'User',
        summary: actionSummary,
      };
      updated.timeline = [...(updated.timeline || []), newEntry];
      updated.lastUpdated = new Date().toISOString();
    }

    // Moving a unit changes its first leg, so roadmap totals are always recomputed.
    updated = withRecalculatedPlan(updated);
    const next = current.map((m) => (m.id === updated.id ? updated : m));
    this.commit(
      next,
      actionSummary ? `${actionSummary} (${updated.name})` : `Edit ${updated.name}`,
      this.missionSubject.value,
      // Same kind of edit to the same marker, numbers ignored: "Set 3D height to 40m" ≈ "… 45m".
      `edit:${updated.id}:${(actionSummary ?? '').replace(/[-\d.]+/g, '#')}`
    );
  }

  deleteMarker(id: string): void {
    const target = this.markersSubject.value.find((m) => m.id === id);
    if (!target) return;
    this.commit(this.markersSubject.value.filter((m) => m.id !== id), `Delete ${target.name}`);
    this.dropMissingFromSelection();
  }

  /** The same change to several markers, as one undo step. */
  updateMarkers(ids: string[], change: (m: TacticalMarker) => Partial<TacticalMarker>, summary: string): void {
    const wanted = new Set(ids);
    const now = new Date().toISOString();
    let n = 0;
    const next = this.markersSubject.value.map((m) => {
      if (!wanted.has(m.id)) return m;
      n++;
      const entry: TimelineEntry = { id: `t-${Date.now()}-${n}`, timestamp: now, action: 'EDITED', author: 'User', summary };
      return withRecalculatedPlan({ ...m, ...change(m), timeline: [...(m.timeline || []), entry], lastUpdated: now });
    });
    if (n) this.commitGroup(next, `${summary} (${n} markers)`);
  }

  deleteMarkers(ids: string[]): void {
    const wanted = new Set(ids);
    const next = this.markersSubject.value.filter((m) => !wanted.has(m.id));
    const n = this.markersSubject.value.length - next.length;
    if (!n) return;
    this.commitGroup(next, `Delete ${n} markers`);
    this.dropMissingFromSelection();
  }

  /** Adds photos and files to a marker as one undo step. */
  addAttachments(markerId: string, attachments: MarkerAttachment[]): void {
    const target = this.markersSubject.value.find((m) => m.id === markerId);
    if (!target || !attachments.length) return;
    const what = attachments.length === 1 ? attachments[0].name : `${attachments.length} files`;
    this.updateMarker({ ...target, attachments: [...(target.attachments || []), ...attachments] }, `Added ${what}`);
  }

  removeAttachment(markerId: string, attachmentId: string): void {
    const target = this.markersSubject.value.find((m) => m.id === markerId);
    const gone = target?.attachments.find((a) => a.id === attachmentId);
    if (!target || !gone) return;
    this.updateMarker({ ...target, attachments: target.attachments.filter((a) => a !== gone) }, `Removed ${gone.name}`);
  }

  // ── Saved views ──────────────────────────────────────────────────────────
  addView(view: SavedView): void {
    this.commitMission({ ...this.mission, views: [...(this.mission.views ?? []), view] }, `Save view ${view.name}`);
  }

  removeView(id: string): void {
    const gone = this.mission.views?.find((v) => v.id === id);
    if (gone) this.commitMission({ ...this.mission, views: this.mission.views!.filter((v) => v !== gone) }, `Delete view ${gone.name}`);
  }

  /** Copies the markers as one undo step and selects the copies. */
  duplicateMarkers(ids: string[]): void {
    const wanted = new Set(ids);
    const copies = this.markersSubject.value.filter((m) => wanted.has(m.id)).map((m) => withRecalculatedPlan(this.copyOf(m)));
    if (!copies.length) return;
    this.commitGroup([...this.markersSubject.value, ...copies], `Duplicate ${copies.length} markers`);
    this.selectMarkers(copies.map((m) => m.id));
  }

  /** Group edits never merge with the previous undo step. */
  private groupEdits = 0;
  private commitGroup(markers: TacticalMarker[], label: string): void {
    this.commit(markers, label, this.missionSubject.value, `group:${++this.groupEdits}`);
  }

  private dropMissingFromSelection(): void {
    const ids = this.selectedIds;
    const known = new Set(this.markersSubject.value.map((m) => m.id));
    if (ids.some((id) => !known.has(id))) this.selectMarkers(ids);
  }

  duplicateMarker(id: string): TacticalMarker | null {
    const original = this.markersSubject.value.find((m) => m.id === id);
    if (!original) return null;
    const copy = this.copyOf(original);
    this.addMarker(copy);
    return copy;
  }

  private copyOf(original: TacticalMarker): TacticalMarker {
    const copyId = `marker-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const copy: TacticalMarker = {
      ...original,
      id: copyId,
      name: `${original.name} (Copy)`,
      createdAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      timeline: [
        {
          id: `t-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'CREATED',
          author: 'User',
          summary: `Duplicated from ${original.name}`,
        },
      ],
    };

    if (copy.geometry.type === 'Point') {
      copy.geometry = {
        type: 'Point',
        coordinates: [copy.geometry.coordinates[0] + 0.005, copy.geometry.coordinates[1] + 0.005],
      };
    }

    return copy;
  }

  toggleMarkerVisibility(id: string): void {
    const current = this.markersSubject.value;
    const target = current.find((m) => m.id === id);
    if (!target) return;

    this.updateMarker(
      { ...target, visible: !target.visible },
      `Toggled visibility to ${!target.visible ? 'visible' : 'hidden'}`
    );
  }

  updateMarkerVerification(id: string, ver: VerificationStatus): void {
    const current = this.markersSubject.value;
    const target = current.find((m) => m.id === id);
    if (!target) return;

    this.updateMarker(
      { ...target, verification: ver },
      `Verification status changed to ${ver}`
    );
  }

  updateMarkerFaction(id: string, faction: FactionStatus): void {
    const current = this.markersSubject.value;
    const target = current.find((m) => m.id === id);
    if (!target) return;

    this.updateMarker(
      { ...target, faction },
      `Faction / status changed to ${faction}`
    );
  }

  // ── Rapid Marker Deployment Helpers ───────────────────────────────────────
  createMarkerFromCatalog(
    item: CatalogItem,
    coords: [number, number],
    overrides?: Partial<TacticalMarker>
  ): TacticalMarker {
    const count = this.markersSubject.value.filter((m) => m.typeId === item.typeId).length + 1;
    const id = `marker-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;

    const newMarker: TacticalMarker = {
      id,
      name: `${item.name} #${count}`,
      category: item.category,
      typeId: item.typeId,
      typeName: item.name,
      faction: item.defaultFaction,
      verification: item.defaultFaction === 'UNKNOWN_UNVERIFIED' ? 'unverified' : 'confirmed',
      geometry: { type: 'Point', coordinates: coords },
      symbolIcon: item.symbolIcon,
      description: item.typeId === INTEL_REPORT ? '' : item.defaultDescription, // a report starts empty
      source: 'Field Entry / Operator GIS',
      visible: true,
      createdAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      scenarioId: this.activeScenarioIdSubject.value,
      timeline: [
        {
          id: `t-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'CREATED',
          author: 'Operator',
          summary: `Deployed ${item.name} at coordinates [${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}]`,
        },
      ],
      attachments: [],
      display: {
        iconSize: 'md',
        showLabel: true,
        opacity: 1,
        height3D: 0,
        remainVisibleZoomOut3D: true,
      },
      properties: {},
      ...overrides,
    };

    this.addMarker(newMarker);
    return newMarker;
  }

  // ── Symbol Data URL Generator (Cached) ───────────────────────────────────
  getMarkerDataUrl(marker: TacticalMarker, isSelected: boolean = false): string {
    const sizeMap = { sm: 26, md: 36, lg: 48 };
    const size = sizeMap[marker.display?.iconSize || 'md'] || 36;
    return this.iconService.generateMarkerDataUrl({
      symbolIcon: marker.symbolIcon,
      faction: marker.faction,
      verification: marker.verification,
      size,
      isSelected,
    });
  }

  // ── Import / Export ───────────────────────────────────────────────────────
  // Scenario files are GeoJSON FeatureCollections, so other GIS tools can read
  // them. App-specific data (roadmaps, unit composition, display settings) is
  // stored in each feature's properties next to the user's own properties.

  /** Bump when the file layout changes, and handle older versions on import. */
  static readonly SCENARIO_FORMAT_VERSION = 1;

  exportMarkersGeoJSON(): string {
    const mission = this.missionSubject.value;
    const geojson = {
      type: 'FeatureCollection',
      specopsFormat: MilitaryOperationsService.SCENARIO_FORMAT_VERSION,
      scenarioId: this.activeScenarioIdSubject.value,
      scenarioName: this.scenariosSubject.value.find((s) => s.id === this.activeScenarioIdSubject.value)?.name,
      exportedAt: new Date().toISOString(),
      // Phases, H-hour and the other courses of action. GIS tools ignore this
      // "foreign member"; the features below are always the active COA.
      specopsMission: {
        hHour: mission.hHour,
        phases: mission.phases,
        activeCoaId: mission.activeCoaId,
        ...(mission.views?.length ? { views: mission.views } : {}),
        coas: mission.coas.map((c) => ({
          id: c.id,
          name: c.name,
          ...(c.notes ? { notes: c.notes } : {}),
          ...(c.phases ? { phases: c.phases } : {}),
          ...(c.markers ? { features: c.markers.map(markerToFeature) } : {}),
        })),
      },
      features: this.markersSubject.value.map(markerToFeature),
    };
    return JSON.stringify(geojson, null, 2);
  }

  /** Turns GeoJSON features into markers; unsupported geometry is skipped and counted. */
  private featuresToMarkers(features: any[], existingIds: Set<string>): { markers: TacticalMarker[]; skipped: number } {
    const markers: TacticalMarker[] = [];
    let skipped = 0;
    for (const f of features) {
      const m = featureToMarker(f, existingIds, this.activeScenarioIdSubject.value);
      if (m) markers.push(m);
      else skipped++;
    }
    return { markers, skipped };
  }

  /**
   * Reads a GeoJSON FeatureCollection.
   * - `merge` (Import): adds the features to the current scenario; ids that
   *   already exist get a new id so nothing is overwritten.
   * - `replace` (Open): the file becomes the whole scenario, including its
   *   phases and courses of action, and the undo history starts over.
   * Features with missing or unknown geometry are skipped and counted.
   */
  importMarkersGeoJSON(
    content: string | Record<string, unknown>,
    mode: 'merge' | 'replace' = 'merge'
  ): { success: boolean; count: number; skipped?: number; scenarioName?: string; error?: string } {
    let data: any;
    try {
      data = typeof content === 'string' ? JSON.parse(content) : content;
    } catch (err: any) {
      return { success: false, count: 0, error: `Not valid JSON (${err?.message || 'parse error'})` };
    }
    if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
      return { success: false, count: 0, error: 'Expected a GeoJSON FeatureCollection' };
    }
    if (typeof data.specopsFormat === 'number' && data.specopsFormat > MilitaryOperationsService.SCENARIO_FORMAT_VERSION) {
      return { success: false, count: 0, error: `File was saved by a newer version (format ${data.specopsFormat})` };
    }

    const existingIds = new Set(mode === 'merge' ? this.markersSubject.value.map((m) => m.id) : []);
    const { markers: newMarkers, skipped } = this.featuresToMarkers(flattenFeatures(data.features), existingIds);

    if (mode === 'replace') {
      this.resetSimulation();
      this.stopPlottingRoadmap();
      this.selectMarker(null);
      this.missionSubject.next(this.readMission(data.specopsMission));
      this.markersSubject.next(newMarkers);
      this.clearHistory();
      if (typeof data.scenarioName === 'string' && data.scenarioName) {
        this.renameActiveScenario(data.scenarioName);
      }
    } else if (newMarkers.length > 0) {
      this.addMarkers(newMarkers, `Import ${newMarkers.length} marker${newMarkers.length === 1 ? '' : 's'}`);
    }
    return { success: true, count: newMarkers.length, skipped, scenarioName: data.scenarioName };
  }

  /** Mission block of a scenario file, or the defaults for files without one. */
  private readMission(raw: any): MissionState {
    const fallback = defaultMissionState();
    if (!raw || typeof raw !== 'object') return fallback;
    const phases = (list: any): MissionPhase[] | undefined =>
      Array.isArray(list)
        ? list
            .filter((p) => p && typeof p.name === 'string' && Number.isFinite(p.startMinutes))
            .map((p, i) => ({
              id: String(p.id ?? `phase-${i + 1}`),
              name: p.name,
              startMinutes: Math.max(0, Number(p.startMinutes)),
              color: typeof p.color === 'string' ? p.color : PHASE_COLORS[i % PHASE_COLORS.length],
              ...(p.notes ? { notes: String(p.notes) } : {}),
            }))
        : undefined;
    const coas: CourseOfAction[] = Array.isArray(raw.coas)
      ? raw.coas.map((c: any, i: number) => ({
          id: String(c.id ?? `coa-${i + 1}`),
          name: typeof c.name === 'string' ? c.name : `COA ${String.fromCharCode(65 + i)}`,
          ...(c.notes ? { notes: String(c.notes) } : {}),
          ...(phases(c.phases) ? { phases: phases(c.phases) } : {}),
          ...(Array.isArray(c.features) ? { markers: this.featuresToMarkers(c.features, new Set()).markers } : {}),
        }))
      : fallback.coas;
    const views = readViews(raw.views);
    const activeCoaId = coas.some((c) => c.id === raw.activeCoaId) ? raw.activeCoaId : coas[0]?.id ?? fallback.activeCoaId;
    return {
      hHour: typeof raw.hHour === 'string' && !isNaN(Date.parse(raw.hHour)) ? raw.hHour : null,
      phases: phases(raw.phases) ?? fallback.phases,
      coas: coas.length ? coas : fallback.coas,
      activeCoaId,
      ...(views.length ? { views } : {}),
    };
  }

  get activeScenarioName(): string {
    return this.scenariosSubject.value.find((s) => s.id === this.activeScenarioIdSubject.value)?.name ?? 'Scenario';
  }

  renameActiveScenario(name: string): void {
    const id = this.activeScenarioIdSubject.value;
    this.scenariosSubject.next(this.scenariosSubject.value.map((s) => (s.id === id ? { ...s, name } : s)));
  }

  // ── Backward Compatibility Aliases ────────────────────────────────────────
  get features$(): Observable<any[]> {
    return this.filteredMarkers$;
  }

  get selectedFeatureId$(): Observable<string | null> {
    return this.selectedMarkerId$;
  }

  get currentFeatures(): any[] {
    return this.markersSubject.value;
  }

  get currentScenarios(): Scenario[] {
    return this.scenariosSubject.value;
  }

  get activeScenarioId(): string {
    return this.activeScenarioIdSubject.value;
  }

  selectFeature(id: string | null): void {
    this.selectMarker(id);
  }

  exportScenarioGeoJSON(): string {
    return this.exportMarkersGeoJSON();
  }

  importGeoJSON(content: string | Record<string, unknown>): { success: boolean; count: number; error?: string } {
    return this.importMarkersGeoJSON(content, 'merge');
  }

  generateSymbolDataUrl(sidc: string, opts?: any): string {
    return this.iconService.generateMarkerDataUrl({
      symbolIcon: opts?.customType || 'operator',
      faction: opts?.affiliation || 'FRIENDLY',
      verification: 'confirmed',
      size: opts?.size || 34,
      isSelected: false,
    });
  }

  // ── Undo / redo ──────────────────────────────────────────────────────────
  // Every change to the markers or mission goes through commit(), which keeps
  // the previous state. States are immutable arrays/objects, so a history entry
  // is just two references.
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private lastCommit = { key: '', at: 0 };
  private historySubject = new BehaviorSubject<HistoryState>({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });
  public history$: Observable<HistoryState> = this.historySubject.asObservable();

  /**
   * Applies a change and records the previous state for undo. Changes with the
   * same `coalesceKey` in quick succession (a slider drag, typing) share one step.
   */
  private commit(
    markers: TacticalMarker[],
    label: string,
    mission: MissionState = this.missionSubject.value,
    coalesceKey: string = label
  ): void {
    const now = Date.now();
    const coalesce =
      coalesceKey === this.lastCommit.key && now - this.lastCommit.at < HISTORY_COALESCE_MS && this.undoStack.length > 0;
    if (coalesce) {
      this.undoStack[this.undoStack.length - 1].label = label;
    } else {
      this.undoStack.push({ markers: this.markersSubject.value, mission: this.missionSubject.value, label });
      if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    }
    this.lastCommit = { key: coalesceKey, at: now };
    this.redoStack = [];
    if (mission !== this.missionSubject.value) this.missionSubject.next(mission);
    if (markers !== this.markersSubject.value) this.markersSubject.next(markers);
    this.emitHistory();
  }

  /** Reverts the last change; returns its label, or null when there is nothing to undo. */
  undo(): string | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    this.redoStack.push({ markers: this.markersSubject.value, mission: this.missionSubject.value, label: entry.label });
    this.restore(entry);
    return entry.label;
  }

  redo(): string | null {
    const entry = this.redoStack.pop();
    if (!entry) return null;
    this.undoStack.push({ markers: this.markersSubject.value, mission: this.missionSubject.value, label: entry.label });
    this.restore(entry);
    return entry.label;
  }

  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.lastCommit = { key: '', at: 0 };
    this.emitHistory();
  }

  private restore(entry: HistoryEntry): void {
    this.lastCommit = { key: '', at: 0 };
    this.stopPlottingRoadmap();
    if (entry.mission !== this.missionSubject.value) this.missionSubject.next(entry.mission);
    this.markersSubject.next(entry.markers);
    this.dropMissingFromSelection();
    this.emitHistory();
  }

  private emitHistory(): void {
    this.historySubject.next({
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoLabel: this.undoStack[this.undoStack.length - 1]?.label ?? null,
      redoLabel: this.redoStack[this.redoStack.length - 1]?.label ?? null,
    });
  }

  // ── Mission: H-hour, phases, courses of action ───────────────────────────
  private missionSubject = new BehaviorSubject<MissionState>(defaultMissionState());
  public mission$: Observable<MissionState> = this.missionSubject.asObservable();

  get mission(): MissionState {
    return this.missionSubject.value;
  }

  private commitMission(mission: MissionState, label: string): void {
    this.commit(this.markersSubject.value, label, mission);
  }

  setHHour(iso: string | null): void {
    this.commitMission({ ...this.mission, hHour: iso }, iso ? 'Set H-hour' : 'Clear H-hour');
  }

  addPhase(name: string, startMinutes: number): MissionPhase {
    const phases = this.mission.phases;
    const phase: MissionPhase = {
      id: `phase-${Date.now().toString(36)}`,
      name,
      startMinutes: Math.max(0, Math.round(startMinutes)),
      color: PHASE_COLORS[phases.length % PHASE_COLORS.length],
    };
    this.commitMission({ ...this.mission, phases: sortPhases([...phases, phase]) }, `Add phase ${name}`);
    return phase;
  }

  updatePhase(id: string, changes: Partial<Omit<MissionPhase, 'id'>>): void {
    const phases = this.mission.phases.map((p) =>
      p.id === id ? { ...p, ...changes, startMinutes: Math.max(0, Math.round(changes.startMinutes ?? p.startMinutes)) } : p
    );
    const name = phases.find((p) => p.id === id)?.name ?? 'phase';
    this.commitMission({ ...this.mission, phases: sortPhases(phases) }, `Edit phase ${name}`);
  }

  setPhases(phases: MissionPhase[], label: string): void {
    this.commitMission({ ...this.mission, phases: sortPhases(phases) }, label);
  }

  removePhase(id: string): void {
    const phase = this.mission.phases.find((p) => p.id === id);
    if (!phase) return;
    this.commitMission({ ...this.mission, phases: this.mission.phases.filter((p) => p.id !== id) }, `Delete phase ${phase.name}`);
  }

  /** New COA. `copyCurrent` starts it from the active COA's markers and phases. */
  addCoa(name: string, copyCurrent: boolean): CourseOfAction {
    const coa: CourseOfAction = { id: `coa-${Date.now().toString(36)}`, name };
    const markers = copyCurrent ? this.markersSubject.value.map((m) => ({ ...m })) : [];
    const phases = copyCurrent ? this.mission.phases : defaultMissionState().phases;
    // Park the active COA, then make the new one live.
    const parked = this.mission.coas.map((c) =>
      c.id === this.mission.activeCoaId ? { ...c, markers: this.markersSubject.value, phases: this.mission.phases } : c
    );
    this.resetSimulation();
    this.commit(markers, `Add ${name}`, { ...this.mission, coas: [...parked, coa], activeCoaId: coa.id, phases });
    this.selectMarker(null);
    return coa;
  }

  switchCoa(id: string): void {
    const { coas, activeCoaId } = this.mission;
    const target = coas.find((c) => c.id === id);
    if (!target || id === activeCoaId) return;
    const nextCoas = coas.map((c) => {
      if (c.id === activeCoaId) return { ...c, markers: this.markersSubject.value, phases: this.mission.phases };
      if (c.id === id) return { id: c.id, name: c.name, ...(c.notes ? { notes: c.notes } : {}) };
      return c;
    });
    this.resetSimulation();
    this.stopPlottingRoadmap();
    this.selectMarker(null);
    this.commit(target.markers ?? [], `Switch to ${target.name}`, {
      ...this.mission,
      coas: nextCoas,
      activeCoaId: id,
      phases: target.phases ?? this.mission.phases,
    });
  }

  renameCoa(id: string, name: string): void {
    this.commitMission(
      { ...this.mission, coas: this.mission.coas.map((c) => (c.id === id ? { ...c, name } : c)) },
      `Rename COA to ${name}`
    );
  }

  removeCoa(id: string): void {
    const { coas, activeCoaId } = this.mission;
    if (coas.length <= 1 || id === activeCoaId) return;
    const name = coas.find((c) => c.id === id)?.name ?? 'COA';
    this.commitMission({ ...this.mission, coas: coas.filter((c) => c.id !== id) }, `Delete ${name}`);
  }

  /** Markers of any COA: the live list for the active one, the parked copy otherwise. */
  coaMarkers(id: string): TacticalMarker[] {
    if (id === this.mission.activeCoaId) return this.markersSubject.value;
    return this.mission.coas.find((c) => c.id === id)?.markers ?? [];
  }

  // ── Tactical Movement Roadmap & Plotting State ───────────────────────────
  private isPlottingRoadmapSubject = new BehaviorSubject<string | null>(null);
  public isPlottingRoadmap$: Observable<string | null> = this.isPlottingRoadmapSubject.asObservable();

  // ── Movement Simulation State ─────────────────────────────────────────────
  private isSimulatingSubject = new BehaviorSubject<boolean>(false);
  public isSimulating$: Observable<boolean> = this.isSimulatingSubject.asObservable();

  private simulationProgressSubject = new BehaviorSubject<number>(0);
  public simulationProgress$: Observable<number> = this.simulationProgressSubject.asObservable();

  private simulationTimer: any = null;

  startPlottingRoadmap(unitId: string): void {
    this.isPlottingRoadmapSubject.next(unitId);
    this.selectMarker(unitId);
  }

  stopPlottingRoadmap(): void {
    this.isPlottingRoadmapSubject.next(null);
  }

  get currentlyPlottedUnitId(): string | null {
    return this.isPlottingRoadmapSubject.value;
  }

  addWaypointToUnit(markerId: string, coordinates: [number, number], name?: string, speedKmh?: number): void {
    const marker = this.markersSubject.value.find((m) => m.id === markerId);
    if (!marker || !getMarkerOrigin(marker)) return;

    const currentPlan: UnitMovementPlan = marker.movementPlan || {
      enabled: true,
      movementMode: 'FOOT_PATROL',
      speedKmh: speedKmh || 4,
      totalDistanceMeters: 0,
      totalDurationMinutes: 0,
      waypoints: [],
    };

    const order = (currentPlan.waypoints?.length ?? 0) + 1;
    const defaultName = name || `WP ${order}: Waypoint ${order}`;

    // Only store a per-leg speed when one was asked for; otherwise the leg
    // follows the plan's speed, so changing movement mode later affects it.
    const newWaypoint: MovementWaypoint = {
      id: `wp-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      order,
      coordinates,
      name: defaultName,
      ...(speedKmh ? { speedKmh } : {}),
    };

    // updateMarker recomputes distances and totals.
    this.updateMarker(
      {
        ...marker,
        movementPlan: {
          ...currentPlan,
          enabled: true,
          waypoints: [...(currentPlan.waypoints || []), newWaypoint],
        },
      },
      `Added Waypoint: ${defaultName}`
    );
  }

  removeWaypoint(markerId: string, waypointId: string): void {
    const marker = this.markersSubject.value.find((m) => m.id === markerId);
    if (!marker || !marker.movementPlan) return;

    this.updateMarker(
      {
        ...marker,
        movementPlan: {
          ...marker.movementPlan,
          waypoints: marker.movementPlan.waypoints.filter((w) => w.id !== waypointId),
        },
      },
      'Removed movement waypoint'
    );
  }

  clearUnitRoadmap(markerId: string): void {
    const marker = this.markersSubject.value.find((m) => m.id === markerId);
    if (!marker || !marker.movementPlan) return;

    this.updateMarker(
      {
        ...marker,
        movementPlan: {
          ...marker.movementPlan,
          waypoints: [],
          totalDistanceMeters: 0,
          totalDurationMinutes: 0,
        },
      },
      'Cleared movement roadmap'
    );
  }

  updateUnitMovementMode(
    markerId: string,
    mode: 'COVERT_STALK' | 'FOOT_PATROL' | 'TACTICAL_RUSH' | 'VEHICLE_CONVOY',
    speedKmh: number
  ): void {
    const marker = this.markersSubject.value.find((m) => m.id === markerId);
    if (!marker) return;

    const plan = marker.movementPlan || {
      enabled: true,
      movementMode: mode,
      speedKmh,
      totalDistanceMeters: 0,
      totalDurationMinutes: 0,
      waypoints: [],
    };

    // A new movement mode applies to the whole route, so per-leg speed
    // overrides are dropped. updateMarker recomputes the totals.
    this.updateMarker(
      {
        ...marker,
        movementPlan: {
          ...plan,
          movementMode: mode,
          speedKmh,
          waypoints: plan.waypoints.map(({ speedKmh: _legSpeed, ...wp }) => wp),
        },
      },
      `Changed movement mode to ${mode} (${speedKmh} km/h)`
    );
  }

  // ── Custom Squad & Lone Infantry Creators ──────────────────────────────
  createCustomSquad(options: {
    name: string;
    faction: FactionStatus;
    headcount: number;
    primaryWeapon: string;
    secondaryWeapon?: string;
    callsign: string;
    leaderName?: string;
    coordinates: [number, number];
    speedKmh?: number;
    movementMode?: 'COVERT_STALK' | 'FOOT_PATROL' | 'TACTICAL_RUSH' | 'VEHICLE_CONVOY';
  }): TacticalMarker {
    const id = `squad-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const speed = options.speedKmh || (options.movementMode === 'TACTICAL_RUSH' ? 10 : 4);

    const marker: TacticalMarker = {
      id,
      name: options.name || `${options.faction === 'HOSTILE' ? 'OpFor' : 'Friendly'} Squad`,
      category: 'UNITS_PERSONNEL',
      typeId: 'squad',
      typeName: 'Squad',
      faction: options.faction,
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: options.coordinates },
      symbolIcon: 'squad',
      description: `${options.headcount}-personnel ${options.faction.toLowerCase()} squad. Callsign: ${options.callsign}`,
      source: 'Direct User Deployment',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      scenarioId: this.activeScenarioIdSubject.value,
      timeline: [
        {
          id: `t-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'CREATED',
          author: 'Mission Planner',
          summary: `Deployed ${options.name} (${options.headcount} pax, ${options.primaryWeapon})`,
        },
      ],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: {
        headcount: options.headcount,
        primaryWeapon: options.primaryWeapon,
        callsign: options.callsign,
      },
      unitComposition: {
        headcount: options.headcount,
        unitType: 'SQUAD',
        primaryWeapon: options.primaryWeapon,
        secondaryWeapon: options.secondaryWeapon,
        callsign: options.callsign,
        leaderName: options.leaderName,
      },
      movementPlan: {
        enabled: true,
        movementMode: options.movementMode || 'FOOT_PATROL',
        speedKmh: speed,
        totalDistanceMeters: 0,
        totalDurationMinutes: 0,
        waypoints: [],
      },
    };

    this.addMarker(marker);
    return marker;
  }

  createLoneInfantry(options: {
    name: string;
    faction: FactionStatus;
    unitType: 'SOLO_INFANTRY' | 'SNIPER' | 'SENTRY';
    primaryWeapon: string;
    secondaryWeapon?: string;
    callsign: string;
    leaderName?: string;
    coordinates: [number, number];
    speedKmh?: number;
    movementMode?: 'COVERT_STALK' | 'FOOT_PATROL' | 'TACTICAL_RUSH' | 'VEHICLE_CONVOY';
  }): TacticalMarker {
    const id = `infantry-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const speed = options.speedKmh || (options.unitType === 'SNIPER' ? 2 : 4);

    const marker: TacticalMarker = {
      id,
      name: options.name || `${options.faction === 'HOSTILE' ? 'Hostile Sentry' : 'Solo Operator'}`,
      category: 'UNITS_PERSONNEL',
      typeId: 'individual_unit',
      typeName: options.unitType === 'SNIPER' ? 'Sniper (Solo)' : options.unitType === 'SENTRY' ? 'Sentry' : 'Individual Unit',
      faction: options.faction,
      verification: 'confirmed',
      geometry: { type: 'Point', coordinates: options.coordinates },
      symbolIcon: 'operator',
      description: `Solo ${options.unitType.toLowerCase().replace('_', ' ')}. Callsign: ${options.callsign}`,
      source: 'Direct User Deployment',
      visible: true,
      lastUpdated: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      scenarioId: this.activeScenarioIdSubject.value,
      timeline: [
        {
          id: `t-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'CREATED',
          author: 'Mission Planner',
          summary: `Deployed lone infantry ${options.name} (${options.primaryWeapon})`,
        },
      ],
      attachments: [],
      display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
      properties: {
        headcount: 1,
        primaryWeapon: options.primaryWeapon,
        callsign: options.callsign,
      },
      unitComposition: {
        headcount: 1,
        unitType: options.unitType,
        primaryWeapon: options.primaryWeapon,
        secondaryWeapon: options.secondaryWeapon,
        callsign: options.callsign,
        leaderName: options.leaderName,
      },
      movementPlan: {
        enabled: true,
        movementMode: options.movementMode || 'COVERT_STALK',
        speedKmh: speed,
        totalDistanceMeters: 0,
        totalDurationMinutes: 0,
        waypoints: [],
      },
    };

    this.addMarker(marker);
    return marker;
  }

  // ── Movement Simulation Playback ──────────────────────────────────────────
  // Progress 0→1 spans the longest roadmap. Every unit moves on the same mission
  // clock at its own planned speed, so a 10-minute route finishes before a
  // 40-minute one instead of all units arriving together.

  /** Length of the mission clock: the longest playable roadmap, in minutes. */
  public simulationTotalMinutes$: Observable<number> = this.markers$.pipe(
    map((markers) => this.computeSimulationTotalMinutes(markers))
  );

  get simulationTotalMinutes(): number {
    return this.computeSimulationTotalMinutes(this.markersSubject.value);
  }

  get simulationProgress(): number {
    return this.simulationProgressSubject.value;
  }

  private simulationSpeedSubject = new BehaviorSubject<number>(60);
  /** Simulated minutes per real minute (60 = one mission minute per second). */
  public simulationSpeed$: Observable<number> = this.simulationSpeedSubject.asObservable();

  setSimulationSpeed(speed: number): void {
    this.simulationSpeedSubject.next(Math.max(1, speed));
  }

  private computeSimulationTotalMinutes(markers: TacticalMarker[]): number {
    let max = 0;
    for (const m of markers) {
      if (!m.visible || !hasPlayableRoadmap(m)) continue;
      max = Math.max(max, planDurationMinutes(getMarkerOrigin(m)!, m.movementPlan!));
    }
    return max;
  }

  /** Starts playback. Returns false when no unit has a roadmap to play. */
  playSimulation(): boolean {
    if (this.isSimulatingSubject.value) return true;
    if (this.simulationTotalMinutes <= 0) return false;

    if (this.simulationProgressSubject.value >= 1) {
      this.simulationProgressSubject.next(0);
    }
    this.stopPlottingRoadmap();
    this.isSimulatingSubject.next(true);

    if (this.simulationTimer) clearInterval(this.simulationTimer);
    let last = performance.now();
    this.simulationTimer = setInterval(() => {
      const now = performance.now();
      const realSeconds = (now - last) / 1000;
      last = now;

      const total = this.simulationTotalMinutes;
      if (total <= 0) {
        this.pauseSimulation();
        return;
      }
      const simMinutes = (realSeconds * this.simulationSpeedSubject.value) / 60;
      let next = this.simulationProgressSubject.value + simMinutes / total;
      if (next >= 1.0) {
        next = 1.0;
        this.pauseSimulation();
      }
      this.simulationProgressSubject.next(next);
    }, 50);
    return true;
  }

  pauseSimulation(): void {
    this.isSimulatingSubject.next(false);
    if (this.simulationTimer) {
      clearInterval(this.simulationTimer);
      this.simulationTimer = null;
    }
  }

  resetSimulation(): void {
    this.pauseSimulation();
    this.simulationProgressSubject.next(0);
  }

  setSimulationProgress(p: number): void {
    this.simulationProgressSubject.next(Math.max(0, Math.min(1, p)));
  }
}

