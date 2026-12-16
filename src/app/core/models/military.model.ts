// Unified Tactical & Operations GIS Data Model
import { EXTENDED_CATALOG } from './catalog-extended';
// Shared between OpenLayers (2D) and CesiumJS (3D)

export type FactionStatus =
  | 'FRIENDLY'            // Blue (#00d4ff / #006994)
  | 'HOSTILE'             // Red (#ef4444 / #c0392b)
  | 'UNKNOWN_UNVERIFIED'  // Yellow (#facc15 / #eab308)
  | 'NEUTRAL'             // Gray (#9ca3af / #6b7280)
  | 'HAZARD_WARNING'      // Orange (#f97316 / #f59e0b)
  | 'OBJECTIVE'           // Purple (#a855f7 / #8b5cf6)
  | 'MEDICAL_SAFETY';     // Green (#22c55e / #16a34a)

export type VerificationStatus =
  | 'unverified'
  | 'reported'
  | 'confirmed'
  | 'resolved';

export type MarkerCategory =
  | 'UNITS_PERSONNEL'
  | 'VEHICLES_TRANSPORT'
  | 'POSITIONS_INFRASTRUCTURE'
  | 'HAZARDS_INCIDENTS'
  | 'OBJECTIVES_AREAS'
  | 'MEDICAL_CIVILIAN'
  | 'LOGISTICS_SUPPORT';

export type DrawingToolType =
  | 'SELECT'
  | 'POINT'
  | 'LINE'
  | 'FREEHAND'
  | 'CIRCLE'
  | 'POLYGON'
  | 'TEXT_LABEL'
  | 'MEASURE'
  | 'MEASURE_AREA'
  | 'MEASURE_RADIUS'
  | 'LOS'
  | 'VIEWSHED';

export type MilAffiliation =
  | 'FRIENDLY'
  | 'HOSTILE'
  | 'NEUTRAL'
  | 'UNKNOWN'
  | 'ASSUMED_FRIEND'
  | 'SUSPECT';

export type MilEchelon =
  | 'TEAM'
  | 'SQUAD'
  | 'SECTION'
  | 'PLATOON'
  | 'COMPANY'
  | 'BATTALION'
  | 'REGIMENT'
  | 'BRIGADE'
  | 'DIVISION';

export type GeoJSONGeometry =
  | { type: 'Point'; coordinates: [number, number] }
  | { type: 'LineString'; coordinates: [number, number][] }
  | { type: 'Polygon'; coordinates: [number, number][][] }
  | { type: 'Circle'; coordinates: [number, number]; radiusMeters: number }
  | { type: 'MultiPoint'; coordinates: [number, number][] }
  | { type: 'MultiLineString'; coordinates: [number, number][][] }
  | { type: 'MultiPolygon'; coordinates: [number, number][][][] };

export interface TimelineEntry {
  id: string;
  timestamp: string;
  action: 'CREATED' | 'EDITED' | 'VERIFIED' | 'RESOLVED' | 'MOVED' | 'STATUS_CHANGED';
  author: string;
  summary: string;
}

export interface MarkerAttachment {
  id: string;
  name: string;
  url?: string;
  type: 'image' | 'document';
  size?: string;
  uploadedAt: string;
}

export interface MarkerDisplayPreferences {
  iconSize: 'sm' | 'md' | 'lg'; // 24, 32, 44px
  showLabel: boolean;
  opacity: number;             // 0.2 to 1.0
  height3D: number;            // Elevation offset in meters for 3D
  remainVisibleZoomOut3D: boolean;
  /** Range rings drawn around the marker, radii in metres (weapon / sensor ranges). */
  rangeRings?: number[];
}

export interface MovementWaypoint {
  id: string;
  order: number;
  coordinates: [number, number]; // [lon, lat]
  name: string;                  // e.g. "WP 1: Checkpoint Bravo"
  instruction?: string;          // e.g. "Halt and observe 5 min"
  speedKmh?: number;             // override speed for this leg
  dwellMinutes?: number;         // hold duration in minutes
  distanceFromPrevMeters?: number;
}

export interface UnitMovementPlan {
  enabled: boolean;
  color?: string;                // route color, or inherits faction color
  movementMode: 'COVERT_STALK' | 'FOOT_PATROL' | 'TACTICAL_RUSH' | 'VEHICLE_CONVOY';
  speedKmh: number;              // default speed in km/h
  totalDistanceMeters: number;
  totalDurationMinutes: number;
  waypoints: MovementWaypoint[];
  currentProgress?: number;      // 0.0 to 1.0 (simulation playback)
}

export interface UnitComposition {
  headcount: number;             // 1 for lone infantry, 4 for fireteam, 8-12 for squad
  unitType: 'SOLO_INFANTRY' | 'SNIPER' | 'FIRETEAM' | 'SQUAD' | 'HEAVY_WEAPONS' | 'SENTRY';
  primaryWeapon: string;         // e.g. "M4A1 SOPMOD", "Barrett .50", "AK-12", "PKM"
  secondaryWeapon?: string;
  callsign: string;              // e.g. "Spearhead 1-1", "Shadow Sentry"
  leaderName?: string;
}

export interface TacticalMarker {
  id: string;
  name: string;
  category: MarkerCategory;
  typeId: string;              // e.g. 'squad', 'individual_unit', 'checkpoint', 'ied_hazard'
  typeName: string;            // e.g. 'Squad', 'Individual Unit', 'Checkpoint'
  faction: FactionStatus;
  verification: VerificationStatus;
  geometry: GeoJSONGeometry;
  symbolIcon: string;          // Icon shape / key (e.g. 'squad', 'operator', 'patrol', etc.)
  description: string;
  source: string;              // e.g. 'UAV Feed Alpha', 'Patrol Scribe', 'Eyewitness', 'Satellite'
  visible: boolean;
  lastUpdated: string;
  createdAt: string;
  scenarioId: string;
  timeline: TimelineEntry[];
  attachments: MarkerAttachment[];
  display: MarkerDisplayPreferences;
  properties: Record<string, unknown>;
  // NATO compatibility
  sidc?: string;
  echelon?: MilEchelon;
  // Movement Roadmap & Custom Unit Composition
  movementPlan?: UnitMovementPlan;
  unitComposition?: UnitComposition;
}

// ── Color and Status System (Multi-dimensional: Color + Shape + Label) ─────
export const FACTION_CONFIG: Record<
  FactionStatus,
  {
    color: string;
    bgColor: string;
    borderColor: string;
    label: string;
    shape: 'shield' | 'diamond' | 'circle' | 'square' | 'triangle' | 'star' | 'cross';
  }
> = {
  FRIENDLY: {
    color: '#00d4ff',
    bgColor: 'rgba(0, 212, 255, 0.16)',
    borderColor: '#00d4ff',
    label: 'Friendly',
    shape: 'shield',
  },
  HOSTILE: {
    color: '#ef4444',
    bgColor: 'rgba(239, 68, 68, 0.18)',
    borderColor: '#ef4444',
    label: 'Hostile',
    shape: 'diamond',
  },
  UNKNOWN_UNVERIFIED: {
    color: '#facc15',
    bgColor: 'rgba(250, 204, 21, 0.18)',
    borderColor: '#facc15',
    label: 'Unknown / Unverified',
    shape: 'square',
  },
  NEUTRAL: {
    color: '#9ca3af',
    bgColor: 'rgba(156, 163, 175, 0.16)',
    borderColor: '#9ca3af',
    label: 'Neutral',
    shape: 'circle',
  },
  HAZARD_WARNING: {
    color: '#f97316',
    bgColor: 'rgba(249, 115, 22, 0.20)',
    borderColor: '#f97316',
    label: 'Hazard / Warning',
    shape: 'triangle',
  },
  OBJECTIVE: {
    color: '#a855f7',
    bgColor: 'rgba(168, 85, 247, 0.18)',
    borderColor: '#a855f7',
    label: 'Objective',
    shape: 'star',
  },
  MEDICAL_SAFETY: {
    color: '#22c55e',
    bgColor: 'rgba(34, 197, 94, 0.18)',
    borderColor: '#22c55e',
    label: 'Medical / Safety',
    shape: 'cross',
  },
};

export const VERIFICATION_CONFIG: Record<
  VerificationStatus,
  { label: string; badgeColor: string; textColor: string; icon: string }
> = {
  unverified: {
    label: 'Unverified',
    badgeColor: 'rgba(250, 204, 21, 0.2)',
    textColor: '#facc15',
    icon: '?',
  },
  reported: {
    label: 'Reported',
    badgeColor: 'rgba(249, 115, 22, 0.2)',
    textColor: '#f97316',
    icon: '!',
  },
  confirmed: {
    label: 'Confirmed',
    badgeColor: 'rgba(34, 197, 94, 0.2)',
    textColor: '#22c55e',
    icon: '✓',
  },
  resolved: {
    label: 'Resolved',
    badgeColor: 'rgba(156, 163, 175, 0.2)',
    textColor: '#9ca3af',
    icon: '✕',
  },
};

export interface CatalogItem {
  typeId: string;
  name: string;
  category: MarkerCategory;
  defaultFaction: FactionStatus;
  symbolIcon: string;
  defaultDescription: string;
  sidc?: string;
}

/** Markers of this type open a report window; the report is their description. */
export const INTEL_REPORT = 'intel_report';

// ── Complete Catalog of All 7 User-Specified Categories ─────────────────────
export const TACTICAL_CATALOG: Record<MarkerCategory, { title: string; icon: string; items: CatalogItem[] }> = {
  UNITS_PERSONNEL: {
    title: 'Units & Personnel',
    icon: 'users',
    items: [
      { typeId: 'squad', name: 'Squad', category: 'UNITS_PERSONNEL', defaultFaction: 'FRIENDLY', symbolIcon: 'squad', defaultDescription: 'Tactical squad element (8-12 personnel)' },
      { typeId: 'team', name: 'Team', category: 'UNITS_PERSONNEL', defaultFaction: 'FRIENDLY', symbolIcon: 'team', defaultDescription: 'Small tactical team / fireteam (4-6 personnel)' },
      { typeId: 'individual_unit', name: 'Individual Unit', category: 'UNITS_PERSONNEL', defaultFaction: 'FRIENDLY', symbolIcon: 'operator', defaultDescription: 'Individual operator, sniper or point observer' },
      { typeId: 'patrol_group', name: 'Patrol or Group', category: 'UNITS_PERSONNEL', defaultFaction: 'HOSTILE', symbolIcon: 'patrol', defaultDescription: 'Mobile security or reconnaissance patrol group' },
      { typeId: 'specialist_team', name: 'Specialist Team', category: 'UNITS_PERSONNEL', defaultFaction: 'FRIENDLY', symbolIcon: 'specialist', defaultDescription: 'EOD, JTAC, combat medics, or breach specialist team' },
      { typeId: 'reinforcement_group', name: 'Reinforcement Group', category: 'UNITS_PERSONNEL', defaultFaction: 'FRIENDLY', symbolIcon: 'reinforcement', defaultDescription: 'Quick Reaction Force (QRF) or reserve element' },
      { typeId: 'unknown_group', name: 'Unknown Group', category: 'UNITS_PERSONNEL', defaultFaction: 'UNKNOWN_UNVERIFIED', symbolIcon: 'unknown_person', defaultDescription: 'Unidentified armed or unarmed group in sector' },
      { typeId: 'custom_unit', name: 'Custom Unit Type', category: 'UNITS_PERSONNEL', defaultFaction: 'FRIENDLY', symbolIcon: 'custom', defaultDescription: 'User-specified tactical unit entry' },
      ...EXTENDED_CATALOG.UNITS_PERSONNEL,
    ],
  },
  VEHICLES_TRANSPORT: {
    title: 'Vehicles & Transport',
    icon: 'truck',
    items: [
      { typeId: 'transport_vehicle', name: 'Transport Vehicle', category: 'VEHICLES_TRANSPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'transport', defaultDescription: 'Troop or personnel transport vehicle' },
      { typeId: 'utility_vehicle', name: 'Utility Vehicle', category: 'VEHICLES_TRANSPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'utility_veh', defaultDescription: 'Light utility vehicle / 4x4 / scout rig' },
      { typeId: 'armored_vehicle', name: 'Armored Vehicle', category: 'VEHICLES_TRANSPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'apc_tank', defaultDescription: 'Armored personnel carrier, IFV, or tank' },
      { typeId: 'civilian_vehicle', name: 'Civilian Vehicle', category: 'VEHICLES_TRANSPORT', defaultFaction: 'NEUTRAL', symbolIcon: 'civilian_car', defaultDescription: 'Civilian car, bus, or non-tactical transport' },
      { typeId: 'logistics_vehicle', name: 'Logistics Vehicle', category: 'VEHICLES_TRANSPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'logistics_truck', defaultDescription: 'Supply truck, fuel tanker, or flatbed' },
      { typeId: 'emergency_vehicle', name: 'Emergency Vehicle', category: 'VEHICLES_TRANSPORT', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'ambulance', defaultDescription: 'Ambulance, fire engine, or search & rescue' },
      { typeId: 'disabled_vehicle', name: 'Disabled or Abandoned Vehicle', category: 'VEHICLES_TRANSPORT', defaultFaction: 'NEUTRAL', symbolIcon: 'wreck_veh', defaultDescription: 'Immobilized, destroyed, or abandoned vehicle' },
      { typeId: 'custom_vehicle', name: 'Custom Vehicle Marker', category: 'VEHICLES_TRANSPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'custom_veh', defaultDescription: 'Custom transport or maritime asset' },
      ...EXTENDED_CATALOG.VEHICLES_TRANSPORT,
    ],
  },
  POSITIONS_INFRASTRUCTURE: {
    title: 'Positions & Infrastructure',
    icon: 'building',
    items: [
      { typeId: 'checkpoint', name: 'Checkpoint', category: 'POSITIONS_INFRASTRUCTURE', defaultFaction: 'FRIENDLY', symbolIcon: 'checkpoint', defaultDescription: 'Access control point or vehicle inspection station' },
      { typeId: 'roadblock', name: 'Roadblock or Barrier', category: 'POSITIONS_INFRASTRUCTURE', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'roadblock', defaultDescription: 'Physical roadblock, jersey barrier, or barricade' },
      { typeId: 'building_compound', name: 'Building or Compound', category: 'POSITIONS_INFRASTRUCTURE', defaultFaction: 'OBJECTIVE', symbolIcon: 'compound', defaultDescription: 'Fortified structure, target building, or compound' },
      { typeId: 'observation_point', name: 'Observation Point', category: 'POSITIONS_INFRASTRUCTURE', defaultFaction: 'FRIENDLY', symbolIcon: 'obs_point', defaultDescription: 'Elevated observation post or sniper hide' },
      { typeId: 'protected_facility', name: 'Protected Facility', category: 'POSITIONS_INFRASTRUCTURE', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'protected_fac', defaultDescription: 'Critical infrastructure, hospital, or embassy' },
      { typeId: 'comms_facility', name: 'Communications Facility', category: 'POSITIONS_INFRASTRUCTURE', defaultFaction: 'FRIENDLY', symbolIcon: 'antenna_tower', defaultDescription: 'Radio relay tower, radar station, or satellite uplink' },
      { typeId: 'temporary_structure', name: 'Temporary Structure', category: 'POSITIONS_INFRASTRUCTURE', defaultFaction: 'NEUTRAL', symbolIcon: 'tent_structure', defaultDescription: 'Bivouac tent, guard shack, or field shelter' },
      { typeId: 'damaged_infrastructure', name: 'Damaged Infrastructure', category: 'POSITIONS_INFRASTRUCTURE', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'damaged_bldg', defaultDescription: 'Structural collapse, breached wall, or blast damage' },
      { typeId: 'restricted_area', name: 'Restricted-Access Area', category: 'POSITIONS_INFRASTRUCTURE', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'restricted_zone', defaultDescription: 'No-go zone, restricted military boundary' },
      ...EXTENDED_CATALOG.POSITIONS_INFRASTRUCTURE,
    ],
  },
  HAZARDS_INCIDENTS: {
    title: 'Hazards & Incidents',
    icon: 'alert-triangle',
    items: [
      { typeId: 'suspected_explosive', name: 'Suspected Explosive Hazard', category: 'HAZARDS_INCIDENTS', defaultFaction: 'UNKNOWN_UNVERIFIED', symbolIcon: 'bomb_suspected', defaultDescription: 'Unconfirmed IED or suspicious package reported' },
      { typeId: 'confirmed_explosive', name: 'Confirmed Explosive Hazard', category: 'HAZARDS_INCIDENTS', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'bomb_confirmed', defaultDescription: 'Verified IED, minefield, or demolition charge' },
      { typeId: 'uxo', name: 'Unexploded Ordnance (UXO)', category: 'HAZARDS_INCIDENTS', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'uxo', defaultDescription: 'Unexploded aerial bomb, mortar, or submunition' },
      { typeId: 'contaminated_area', name: 'Suspected Contaminated Area', category: 'HAZARDS_INCIDENTS', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'cbrn', defaultDescription: 'CBRN, toxic chemical, or biohazard zone' },
      { typeId: 'road_obstruction', name: 'Road Obstruction', category: 'HAZARDS_INCIDENTS', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'road_blocked', defaultDescription: 'Fallen trees, debris, or intentional blockage' },
      { typeId: 'damaged_bridge_road', name: 'Damaged Bridge or Road', category: 'HAZARDS_INCIDENTS', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'broken_bridge', defaultDescription: 'Impassable bridge, cratered roadway, or wash-out' },
      { typeId: 'fire_smoke', name: 'Fire or Smoke', category: 'HAZARDS_INCIDENTS', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'fire', defaultDescription: 'Active fire, smoke plume, or obscured vision' },
      { typeId: 'environmental_hazard', name: 'Environmental Hazard', category: 'HAZARDS_INCIDENTS', defaultFaction: 'HAZARD_WARNING', symbolIcon: 'flood', defaultDescription: 'Flooding, landslide, or dangerous terrain' },
      { typeId: 'unverified_report', name: 'Unverified Report', category: 'HAZARDS_INCIDENTS', defaultFaction: 'UNKNOWN_UNVERIFIED', symbolIcon: 'unverified_rpt', defaultDescription: 'Initial spot report requiring reconnaissance verification' },
      { typeId: 'cleared_hazard', name: 'Cleared or Resolved Hazard', category: 'HAZARDS_INCIDENTS', defaultFaction: 'NEUTRAL', symbolIcon: 'cleared_hazard', defaultDescription: 'Previously dangerous hazard neutralized or safe' },
      ...EXTENDED_CATALOG.HAZARDS_INCIDENTS,
    ],
  },
  OBJECTIVES_AREAS: {
    title: 'Objectives & Areas',
    icon: 'target',
    items: [
      { typeId: 'primary_objective', name: 'Primary Objective', category: 'OBJECTIVES_AREAS', defaultFaction: 'OBJECTIVE', symbolIcon: 'primary_obj', defaultDescription: 'Main mission objective or key raid target' },
      { typeId: 'secondary_objective', name: 'Secondary Objective', category: 'OBJECTIVES_AREAS', defaultFaction: 'OBJECTIVE', symbolIcon: 'secondary_obj', defaultDescription: 'Follow-on or alternate task objective' },
      { typeId: 'point_of_interest', name: 'Point of Interest', category: 'OBJECTIVES_AREAS', defaultFaction: 'OBJECTIVE', symbolIcon: 'poi', defaultDescription: 'Critical landmark or notable tactical reference' },
      { typeId: INTEL_REPORT, name: 'Intel Report', category: 'OBJECTIVES_AREAS', defaultFaction: 'UNKNOWN_UNVERIFIED', symbolIcon: 'intel', defaultDescription: 'Opens a written report with photos and files when clicked' },
      { typeId: 'area_of_interest', name: 'Area of Interest', category: 'OBJECTIVES_AREAS', defaultFaction: 'OBJECTIVE', symbolIcon: 'aoi', defaultDescription: 'Key geographical sector under active observation' },
      { typeId: 'zone_boundary', name: 'Zone Boundary', category: 'OBJECTIVES_AREAS', defaultFaction: 'OBJECTIVE', symbolIcon: 'boundary_line', defaultDescription: 'Operational boundary or fire support coordination line' },
      { typeId: 'entry_exit_point', name: 'Entry or Exit Point', category: 'OBJECTIVES_AREAS', defaultFaction: 'OBJECTIVE', symbolIcon: 'entry_exit', defaultDescription: 'Breach point, infiltration gate, or egress gap' },
      { typeId: 'rendezvous_point', name: 'Rendezvous Point', category: 'OBJECTIVES_AREAS', defaultFaction: 'FRIENDLY', symbolIcon: 'rv_point', defaultDescription: 'Tactical link-up or unit rendezvous point' },
      { typeId: 'evacuation_area', name: 'Evacuation Area', category: 'OBJECTIVES_AREAS', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'evac_area', defaultDescription: 'Designated casualty, civilian or tactical evac zone' },
      { typeId: 'observation_area', name: 'Observation or Review Area', category: 'OBJECTIVES_AREAS', defaultFaction: 'OBJECTIVE', symbolIcon: 'review_area', defaultDescription: 'Sector designated for reconnaissance review' },
      { typeId: 'custom_objective', name: 'Custom Objective', category: 'OBJECTIVES_AREAS', defaultFaction: 'OBJECTIVE', symbolIcon: 'custom_obj', defaultDescription: 'User-specified mission objective' },
      ...EXTENDED_CATALOG.OBJECTIVES_AREAS,
    ],
  },
  MEDICAL_CIVILIAN: {
    title: 'Medical, Civilian & Safety',
    icon: 'activity',
    items: [
      { typeId: 'medical_aid_point', name: 'Medical Aid Point', category: 'MEDICAL_CIVILIAN', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'aid_station', defaultDescription: 'First-line tactical field care & triage station' },
      { typeId: 'medical_facility', name: 'Medical Facility', category: 'MEDICAL_CIVILIAN', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'hospital', defaultDescription: 'Trauma hospital or forward surgical facility' },
      { typeId: 'civilian_group', name: 'Civilian Group', category: 'MEDICAL_CIVILIAN', defaultFaction: 'NEUTRAL', symbolIcon: 'civilian_group', defaultDescription: 'Displaced civilians or local population group' },
      { typeId: 'civilian_gathering_area', name: 'Civilian Gathering Area', category: 'MEDICAL_CIVILIAN', defaultFaction: 'NEUTRAL', symbolIcon: 'marketplace', defaultDescription: 'Marketplace, school, or religious center' },
      { typeId: 'shelter', name: 'Shelter', category: 'MEDICAL_CIVILIAN', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'shelter', defaultDescription: 'Bunker, bomb shelter, or safe refuge building' },
      { typeId: 'evacuation_site', name: 'Evacuation Site', category: 'MEDICAL_CIVILIAN', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'civilian_evac', defaultDescription: 'Designated non-combatant evacuation operation (NEO) site' },
      { typeId: 'protected_location', name: 'Protected Location', category: 'MEDICAL_CIVILIAN', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'protected_loc', defaultDescription: 'Red Cross, NGO or culturally protected asset' },
      { typeId: 'emergency_assembly_area', name: 'Emergency Assembly Area', category: 'MEDICAL_CIVILIAN', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'assembly_pt', defaultDescription: 'Muster point for displaced persons' },
      { typeId: 'safety_perimeter', name: 'Safety Perimeter', category: 'MEDICAL_CIVILIAN', defaultFaction: 'MEDICAL_SAFETY', symbolIcon: 'safety_perim', defaultDescription: 'Secured cordon perimeter around non-combatants' },
      ...EXTENDED_CATALOG.MEDICAL_CIVILIAN,
    ],
  },
  LOGISTICS_SUPPORT: {
    title: 'Logistics & Support',
    icon: 'package',
    items: [
      { typeId: 'supply_point', name: 'Supply Point', category: 'LOGISTICS_SUPPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'ammo_box', defaultDescription: 'Forward supply dump: rations, water, munitions' },
      { typeId: 'repair_facility', name: 'Repair Facility', category: 'LOGISTICS_SUPPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'wrench', defaultDescription: 'Field maintenance & vehicle recovery point' },
      { typeId: 'fuel_resource', name: 'Fuel Resource', category: 'LOGISTICS_SUPPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'fuel_can', defaultDescription: 'FARP / POL fuel bladder or civilian gas station' },
      { typeId: 'power_generator', name: 'Power Generator', category: 'LOGISTICS_SUPPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'lightning', defaultDescription: 'Diesel generator, substation, or power grid link' },
      { typeId: 'communications_equipment', name: 'Communications Equipment', category: 'LOGISTICS_SUPPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'radio_set', defaultDescription: 'Satellite terminal, repeaters, or secure crypto cache' },
      { typeId: 'storage_facility', name: 'Storage Facility', category: 'LOGISTICS_SUPPORT', defaultFaction: 'NEUTRAL', symbolIcon: 'warehouse', defaultDescription: 'Warehouse, bunker, or logistical cache' },
      { typeId: 'maintenance_location', name: 'Maintenance Location', category: 'LOGISTICS_SUPPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'gears', defaultDescription: 'Technical workshop and weapons repair station' },
      { typeId: 'resource_marker', name: 'Resource Marker', category: 'LOGISTICS_SUPPORT', defaultFaction: 'FRIENDLY', symbolIcon: 'crate', defaultDescription: 'Tactical supply cache or airdrop container' },
      ...EXTENDED_CATALOG.LOGISTICS_SUPPORT,
    ],
  },
};

// Flattened presets array for backwards compatibility and easy searching
export const MIL_PRESETS: CatalogItem[] = Object.values(TACTICAL_CATALOG).flatMap(c => c.items);

export interface Scenario {
  id: string;
  name: string;
  description: string;
  color: string;
  active: boolean;
  visible: boolean;
  featureIds: string[];
  createdAt: string;
}

export const SCENARIO_COLORS = [
  '#00d4ff', '#f59e0b', '#22c55e', '#ef4444',
  '#a855f7', '#ec4899', '#14b8a6', '#f97316',
];

export const ECHELON_CODES: Record<MilEchelon, string> = {
  TEAM: 'A',
  SQUAD: 'B',
  SECTION: 'C',
  PLATOON: 'D',
  COMPANY: 'E',
  BATTALION: 'F',
  REGIMENT: 'G',
  BRIGADE: 'H',
  DIVISION: 'I',
};

export const AFFILIATION_CODES: Record<MilAffiliation, string> = {
  FRIENDLY: 'F',
  HOSTILE: 'H',
  NEUTRAL: 'N',
  UNKNOWN: 'U',
  ASSUMED_FRIEND: 'J',
  SUSPECT: 'S',
};

export function buildSidc(
  baseSidc: string,
  affiliation: MilAffiliation = 'FRIENDLY',
  echelon?: MilEchelon
): string {
  const chars = baseSidc.padEnd(15, '-').split('');
  if (AFFILIATION_CODES[affiliation]) {
    chars[1] = AFFILIATION_CODES[affiliation];
  }
  if (echelon && ECHELON_CODES[echelon]) {
    chars[11] = ECHELON_CODES[echelon];
  }
  return chars.join('').substring(0, 15);
}

// ── MIL-STD-2525C standard symbology (rendered with milsymbol) ─────────────
// Base 15-char SIDCs per catalog type. Positions 2 (affiliation), 4 (status)
// and 12 (echelon) are filled in per marker. Types with no frame-based 2525
// unit/equipment symbol (hazards, objectives, areas, civilian sites) are left
// out on purpose and keep the custom tactical icon in standard mode.
// Every code here was checked with milsymbol's isValid().
export const STANDARD_SIDC_BY_TYPE: Record<string, string> = {
  // Units & personnel
  squad: 'SFGPUCI--------',              // infantry
  team: 'SFGPUCI--------',
  individual_unit: 'SFGPUCI--------',
  patrol_group: 'SFGPUCR--------',       // reconnaissance
  specialist_team: 'SFGPUCE--------',    // engineer (EOD / breach)
  reinforcement_group: 'SFGPUCI--------',
  unknown_group: 'SFGPU----------',      // unit, function unknown
  custom_unit: 'SFGPU----------',
  // Vehicles & transport
  transport_vehicle: 'SFGPUST--------',  // transportation unit
  utility_vehicle: 'SFGPEVU--------',    // utility vehicle
  armored_vehicle: 'SFGPEVAT-------',    // tank
  civilian_vehicle: 'SFGPEVC--------',   // civilian vehicle
  logistics_vehicle: 'SFGPUSS--------',  // supply
  emergency_vehicle: 'SFGPEVUA-------',  // ambulance
  custom_vehicle: 'SFGPEV---------',     // ground vehicle
  // Positions & infrastructure
  comms_facility: 'SFGPUUS--------',     // signal
  // Medical
  medical_aid_point: 'SFGPUSM--------',  // medical
  medical_facility: 'SFGPUSMT-------',   // medical treatment facility
  // Logistics & support
  supply_point: 'SFGPUSS--------',
  repair_facility: 'SFGPUSX--------',    // maintenance
  fuel_resource: 'SFGPUSS3-------',      // class III (POL)
  communications_equipment: 'SFGPUUS--------',
  storage_facility: 'SFGPUSS--------',
  maintenance_location: 'SFGPUSX--------',
  resource_marker: 'SFGPUSS--------',
  // Extended catalog
  sniper_team: 'SFGPUCI--------',
  machine_gun_team: 'SFGPUCI--------',
  mortar_team: 'SFGPUCFM-------',        // mortar
  anti_tank_team: 'SFGPUCAA-------',     // anti-armor
  air_defense_team: 'SFGPUCD--------',   // air defense
  command_post: 'SFGPU-----A----',       // unit with headquarters staff
  eod_team: 'SFGPUCE--------',
  medic_team: 'SFGPUSM--------',
  forward_observer: 'SFGPUCFO-------',   // field artillery observer
  k9_unit: 'SFGPUCI--------',
  combat_divers: 'SFFP-----------',      // special operations forces
  paratroopers: 'SFGPUCIA-------',       // airborne infantry
  drone_operator: 'SFGPUCVU-------',     // unmanned aerial vehicle unit
  insurgent_cell: 'SFGPUCI--------',
  wheeled_apc: 'SFGPEVAA-------',        // armored personnel carrier
  fuel_tanker: 'SFGPUSS3-------',
  towed_artillery: 'SFGPUCF--------',    // field artillery
  rocket_launcher: 'SFGPUCFR-------',    // rocket artillery
  engineer_vehicle: 'SFGPEVE--------',   // engineer vehicle
  bus: 'SFGPEVC--------',
  train: 'SFGPEVT--------',
  helicopter: 'SFAPMH---------',         // military rotary wing
  attack_helicopter: 'SFAPMHA--------',  // attack helicopter
  fighter_aircraft: 'SFAPMFF--------',   // fighter
  cargo_aircraft: 'SFAPMFC--------',     // cargo airlift
  uav_fixed_wing: 'SFAPMFQ--------',     // fixed-wing UAV
  quadcopter: 'SFAPMHQ--------',         // rotary-wing UAV
  patrol_boat: 'SFSPCP---------',        // patrol craft
  radar_site: 'SFGPUUMR-------',         // radar unit
  sam_site: 'SFGPUCDM-------',           // air defense missile
  airfield: 'SFGPIBA--------',           // airport / air base
  port: 'SFGPIBN--------',               // seaport
  industrial_site: 'SFGPIUE--------',    // electric power installation
  field_hospital: 'SFGPUSMT-------',
  ammunition_point: 'SFGPUSS5-------',   // class V supply
  rations_point: 'SFGPUSS1-------',      // class I supply
  water_supply: 'SFGPUSSW-------',       // water supply
  satellite_terminal: 'SFGPUUS--------',
};

/** 2525 affiliation for a faction, or null when the faction has no 2525 frame. */
export function factionToAffiliation(faction: FactionStatus): MilAffiliation | null {
  switch (faction) {
    case 'FRIENDLY':
    case 'MEDICAL_SAFETY':
      return 'FRIENDLY';
    case 'HOSTILE':
      return 'HOSTILE';
    case 'NEUTRAL':
      return 'NEUTRAL';
    case 'UNKNOWN_UNVERIFIED':
      return 'UNKNOWN';
    default:
      return null; // HAZARD_WARNING, OBJECTIVE
  }
}

/** Echelon implied by a unit's composition, for the amplifier above the frame. */
export function echelonForUnit(unitType: UnitComposition['unitType'] | undefined): MilEchelon | undefined {
  switch (unitType) {
    case 'SQUAD':
      return 'SQUAD';
    case 'FIRETEAM':
    case 'HEAVY_WEAPONS':
      return 'TEAM';
    default:
      return undefined;
  }
}
