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
  MIL_PRESETS,
  MovementWaypoint,
  UnitMovementPlan,
  UnitComposition,
} from '../models/military.model';
import { TacticalIconService } from './tactical-icon.service';

export function calculateDistanceMeters(coord1: [number, number], coord2: [number, number]): number {
  const R = 6371e3;
  const lat1 = (coord1[1] * Math.PI) / 180;
  const lat2 = (coord2[1] * Math.PI) / 180;
  const dLat = ((coord2[1] - coord1[1]) * Math.PI) / 180;
  const dLon = ((coord2[0] - coord1[0]) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export interface GlobalDisplayOptions {
  iconSize: 'sm' | 'md' | 'lg';
  showLabels: boolean;
  opacity: number;
  showGrid: boolean;
  minZoomThreshold: number;
  elevationOffset3D: number;
  remainVisibleZoomOut3D: boolean;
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
  private selectedMarkerIdSubject = new BehaviorSubject<string | null>('marker-unit-1');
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
  private displayOptionsSubject = new BehaviorSubject<GlobalDisplayOptions>({
    iconSize: 'md',
    showLabels: true,
    opacity: 1.0,
    showGrid: false,
    minZoomThreshold: 3,
    elevationOffset3D: 0,
    remainVisibleZoomOut3D: true,
  });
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

  constructor(private iconService: TacticalIconService) {}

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
    this.selectedMarkerIdSubject.next(id);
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
    const updated = [...this.markersSubject.value, marker];
    this.markersSubject.next(updated);
    this.selectedMarkerIdSubject.next(marker.id);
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

    const next = current.map((m) => (m.id === updated.id ? updated : m));
    this.markersSubject.next(next);
  }

  deleteMarker(id: string): void {
    const next = this.markersSubject.value.filter((m) => m.id !== id);
    this.markersSubject.next(next);
    if (this.selectedMarkerIdSubject.value === id) {
      this.selectedMarkerIdSubject.next(null);
    }
  }

  duplicateMarker(id: string): TacticalMarker | null {
    const original = this.markersSubject.value.find((m) => m.id === id);
    if (!original) return null;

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

    this.addMarker(copy);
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

  addAttachment(markerId: string, attachment: { name: string; type: 'image' | 'document'; url?: string }): void {
    const current = this.markersSubject.value;
    const target = current.find((m) => m.id === markerId);
    if (!target) return;

    const newAtt = {
      id: `att-${Date.now()}`,
      name: attachment.name,
      url: attachment.url || '',
      type: attachment.type,
      uploadedAt: new Date().toISOString(),
    };

    this.updateMarker(
      { ...target, attachments: [...(target.attachments || []), newAtt] },
      `Added attachment: ${attachment.name}`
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
      description: item.defaultDescription,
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
  exportMarkersGeoJSON(): string {
    const markers = this.markersSubject.value;
    const geojson = {
      type: 'FeatureCollection',
      scenarioId: this.activeScenarioIdSubject.value,
      scenarioName: this.scenariosSubject.value.find((s) => s.id === this.activeScenarioIdSubject.value)?.name,
      exportedAt: new Date().toISOString(),
      features: markers.map((m) => ({
        type: 'Feature',
        id: m.id,
        geometry: m.geometry,
        properties: {
          name: m.name,
          category: m.category,
          typeId: m.typeId,
          typeName: m.typeName,
          faction: m.faction,
          verification: m.verification,
          symbolIcon: m.symbolIcon,
          description: m.description,
          source: m.source,
          lastUpdated: m.lastUpdated,
          createdAt: m.createdAt,
          timeline: m.timeline,
          attachments: m.attachments,
          display: m.display,
          ...m.properties,
        },
      })),
    };
    return JSON.stringify(geojson, null, 2);
  }

  importMarkersGeoJSON(content: string | Record<string, unknown>): { success: boolean; count: number; error?: string } {
    try {
      const data = typeof content === 'string' ? JSON.parse(content) : content;
      if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
        return { success: false, count: 0, error: 'FeatureCollection expected' };
      }

      const newMarkers: TacticalMarker[] = [];
      for (const f of data.features) {
        if (!f.geometry) continue;
        const p = f.properties || {};
        const id = f.id ? String(f.id) : `marker-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;

        const m: TacticalMarker = {
          id,
          name: p.name || 'Imported Annotation',
          category: p.category || 'OBJECTIVES_AREAS',
          typeId: p.typeId || 'point_of_interest',
          typeName: p.typeName || 'Point of interest',
          faction: p.faction || 'NEUTRAL',
          verification: p.verification || 'reported',
          geometry: f.geometry,
          symbolIcon: p.symbolIcon || 'poi',
          description: p.description || '',
          source: p.source || 'Imported File',
          visible: true,
          createdAt: p.createdAt || new Date().toISOString(),
          lastUpdated: new Date().toISOString(),
          scenarioId: this.activeScenarioIdSubject.value,
          timeline: p.timeline || [],
          attachments: p.attachments || [],
          display: p.display || { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
          properties: p,
        };
        newMarkers.push(m);
      }

      if (newMarkers.length > 0) {
        this.markersSubject.next([...this.markersSubject.value, ...newMarkers]);
      }
      return { success: true, count: newMarkers.length };
    } catch (err: any) {
      return { success: false, count: 0, error: err?.message || 'Parse error' };
    }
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
    return this.importMarkersGeoJSON(content);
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
    if (!marker) return;

    let originCoord: [number, number] = [0, 0];
    if (marker.geometry.type === 'Point' || marker.geometry.type === 'Circle') {
      originCoord = marker.geometry.coordinates as [number, number];
    }

    const currentPlan: UnitMovementPlan = marker.movementPlan || {
      enabled: true,
      movementMode: 'FOOT_PATROL',
      speedKmh: speedKmh || 4,
      totalDistanceMeters: 0,
      totalDurationMinutes: 0,
      waypoints: [],
    };

    const currentWaypoints = [...(currentPlan.waypoints || [])];
    const prevCoord = currentWaypoints.length > 0
      ? currentWaypoints[currentWaypoints.length - 1].coordinates
      : originCoord;

    const legDistance = calculateDistanceMeters(prevCoord, coordinates);
    const order = currentWaypoints.length + 1;
    const defaultName = name || `WP ${order}: Waypoint ${order}`;

    const newWaypoint: MovementWaypoint = {
      id: `wp-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      order,
      coordinates,
      name: defaultName,
      speedKmh: speedKmh || currentPlan.speedKmh,
      distanceFromPrevMeters: legDistance,
    };

    const updatedWaypoints = [...currentWaypoints, newWaypoint];
    const totalDistance = updatedWaypoints.reduce((sum, wp) => sum + (wp.distanceFromPrevMeters || 0), 0);
    const speed = currentPlan.speedKmh || 4;
    const totalHours = (totalDistance / 1000) / (speed || 1);
    const totalMinutes = Math.round(totalHours * 60);

    const updatedMarker: TacticalMarker = {
      ...marker,
      movementPlan: {
        ...currentPlan,
        enabled: true,
        totalDistanceMeters: totalDistance,
        totalDurationMinutes: totalMinutes,
        waypoints: updatedWaypoints,
      },
    };

    this.updateMarker(updatedMarker, `Added Waypoint: ${defaultName}`);
  }

  removeWaypoint(markerId: string, waypointId: string): void {
    const marker = this.markersSubject.value.find((m) => m.id === markerId);
    if (!marker || !marker.movementPlan) return;

    const originCoord = (marker.geometry.type === 'Point' || marker.geometry.type === 'Circle')
      ? (marker.geometry.coordinates as [number, number])
      : [0, 0];

    let filtered = marker.movementPlan.waypoints.filter((w) => w.id !== waypointId);
    let prev = originCoord;
    filtered = filtered.map((w, idx) => {
      const dist = calculateDistanceMeters(prev, w.coordinates);
      prev = w.coordinates;
      return {
        ...w,
        order: idx + 1,
        distanceFromPrevMeters: dist,
      };
    });

    const totalDistance = filtered.reduce((sum, w) => sum + (w.distanceFromPrevMeters || 0), 0);
    const speed = marker.movementPlan.speedKmh || 4;
    const totalMinutes = Math.round(((totalDistance / 1000) / speed) * 60);

    this.updateMarker(
      {
        ...marker,
        movementPlan: {
          ...marker.movementPlan,
          waypoints: filtered,
          totalDistanceMeters: totalDistance,
          totalDurationMinutes: totalMinutes,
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

    const totalMinutes = Math.round(((plan.totalDistanceMeters / 1000) / (speedKmh || 1)) * 60);

    this.updateMarker(
      {
        ...marker,
        movementPlan: {
          ...plan,
          movementMode: mode,
          speedKmh,
          totalDurationMinutes: totalMinutes,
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
  playSimulation(): void {
    if (this.isSimulatingSubject.value) return;
    this.isSimulatingSubject.next(true);

    if (this.simulationTimer) clearInterval(this.simulationTimer);
    this.simulationTimer = setInterval(() => {
      let next = this.simulationProgressSubject.value + 0.01;
      if (next >= 1.0) {
        next = 1.0;
        this.pauseSimulation();
      }
      this.simulationProgressSubject.next(next);
    }, 100);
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

