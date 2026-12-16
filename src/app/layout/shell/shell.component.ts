import {
  Component,
  OnInit,
  OnDestroy,
  signal,
  untracked,
  computed,
  effect,
  ViewChild,
  ElementRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterOutlet, Router } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';

import { ViewportSyncService } from '../../core/services/viewport-sync.service';
import { LayerManagerService, OVERLAY_INFO, OverlayId } from '../../core/services/layer-manager.service';
import {
  MilitaryOperationsService,
  GlobalDisplayOptions,
  HistoryState,
  CoordFormat,
  DEFAULT_DISPLAY_OPTIONS,
  SIMULATION_SPEEDS,
} from '../../core/services/military-operations.service';
import { formatMissionClock } from '../../core/utils/movement-sim';
import { FileActionResult, IMPORT_ACCEPT, ScenarioFileService } from '../../core/services/scenario-file.service';
import { MapSnapshotService } from '../../core/services/map-snapshot.service';
import { buildBriefingHtml } from '../../core/utils/briefing';
import { MissionPlannerComponent, PlannerTab } from '../../features/mission/mission-planner.component';
import { RadialAction, RadialMenuComponent } from '../../features/map-menu/radial-menu.component';
import { MapMenuService } from '../../core/services/map-menu.service';
import { ElevationService } from '../../core/services/elevation.service';
import { Place, PlaceSearchService } from '../../core/services/place-search.service';
import { GroupPopupComponent } from '../../features/group-popup/group-popup.component';
import { IntelWindowComponent } from '../../features/intel-window/intel-window.component';
import { MarkerPopupComponent } from '../../features/marker-popup/marker-popup.component';
import { ScenarioLibraryComponent } from '../../features/library/scenario-library.component';
import { INTEL_REPORT } from '../../core/models/military.model';
import { MissionState, SavedView, defaultMissionState, formatDtg, phaseAt } from '../../core/models/mission.model';
import { ActiveEngine, ViewportState } from '../../core/models/viewport-state.model';
import {
  TacticalMarker,
  MarkerCategory,
  FactionStatus,
  VerificationStatus,
  DrawingToolType,
  CatalogItem,
  TACTICAL_CATALOG,
  FACTION_CONFIG,
  VERIFICATION_CONFIG,
  MIL_PRESETS,
} from '../../core/models/military.model';
import { TacticalIconService } from '../../core/services/tactical-icon.service';
import { GLYPH_GROUPS, glyphLabel } from '../../core/icons/glyphs';
import { formatCoordinate, formatDistance, parseCoordinate } from '../../core/utils/mgrs';
import { TerrainAnalysisService } from '../../core/services/terrain-analysis.service';
import { ElevationProfileComponent } from '../../features/terrain/elevation-profile.component';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, ElevationProfileComponent, MissionPlannerComponent, ScenarioLibraryComponent, MarkerPopupComponent, IntelWindowComponent, GroupPopupComponent, RadialMenuComponent],
  templateUrl: './shell.component.html',
  styleUrls: ['./shell.component.scss'],
})
export class ShellComponent implements OnInit, OnDestroy {
  @ViewChild('fileInput') fileInputRef!: ElementRef<HTMLInputElement>;

  private destroy$ = new Subject<void>();

  // ── Viewport & Engine ─────────────────────────────────────────
  viewport = signal<ViewportState | null>(null);
  activeMenu = signal<string | null>(null);

  // ── Marker State ─────────────────────────────────────────────
  markers = signal<TacticalMarker[]>([]);
  selectedMarker = signal<TacticalMarker | null>(null);
  selectedGroup = signal<ReadonlySet<string>>(new Set());
  private allMarkers = signal<TacticalMarker[]>([]);
  groupMarkers = computed(() => this.allMarkers().filter((m) => this.selectedGroup().has(m.id)));
  /** The activity log in Object Details; closed until clicked, and again for each newly selected marker. */
  logOpen = signal(false);
  activeTool = signal<DrawingToolType>('SELECT');
  activeCatalogItem = signal<CatalogItem>(TACTICAL_CATALOG.UNITS_PERSONNEL.items[0]);

  // ── Sidebar Sections collapsed/expanded state ────────────────
  // 10 sections total:
  // 0: Units & Personnel, 1: Vehicles & Transport, 2: Positions & Infrastructure,
  // 3: Hazards & Incidents, 4: Objectives & Areas, 5: Medical & Civilian,
  // 6: Logistics & Support, 7: Drawing Tools, 8: Layers, 9: Object Details
  sectionOpen = signal<boolean[]>([true, false, false, false, false, false, false, false, true, true]);

  // ── Search & Filter State ─────────────────────────────────────
  searchQuery = signal<string>('');
  factionFilter = signal<FactionStatus | 'ALL'>('ALL');
  verificationFilter = signal<VerificationStatus | 'ALL'>('ALL');

  // ── Display Options ───────────────────────────────────────────
  displayOptions = signal<GlobalDisplayOptions>({ ...DEFAULT_DISPLAY_OPTIONS });

  // ── Object Details – Editing State ────────────────────────────
  editingName = signal<string>('');
  editingDescription = signal<string>('');
  editingSource = signal<string>('');

  // ── Notification State ────────────────────────────────────────
  bannerMessage = signal<string | null>(null);
  private bannerTimer: any = null;

  // ── Roadmap & Unit Builder State ──────────────────────────────
  isPlottingRoadmap = signal<string | null>(null);
  showUnitBuilderModal = signal<boolean>(false);
  builderFaction = signal<FactionStatus>('FRIENDLY');
  builderType = signal<'SQUAD' | 'SOLO_INFANTRY' | 'SNIPER' | 'SENTRY'>('SQUAD');
  builderName = signal<string>('Assault Squad Alpha');
  builderCallsign = signal<string>('SPEARHEAD 1-1');
  builderHeadcount = signal<number>(8);
  builderPrimaryWeapon = signal<string>('M4A1 SOPMOD Block II');
  builderSecondaryWeapon = signal<string>('SIG M18 9mm');
  builderLeaderName = signal<string>('SSG Miller');
  builderMovementMode = signal<'COVERT_STALK' | 'FOOT_PATROL' | 'TACTICAL_RUSH' | 'VEHICLE_CONVOY'>('FOOT_PATROL');
  builderSpeedKmh = signal<number>(4);

  readonly builderTypeOptions: Array<{ value: 'SQUAD' | 'SOLO_INFANTRY' | 'SNIPER' | 'SENTRY'; label: string }> = [
    { value: 'SQUAD', label: '👥 Squad' },
    { value: 'SOLO_INFANTRY', label: '👤 Solo Infantry' },
    { value: 'SNIPER', label: '🎯 Sniper' },
    { value: 'SENTRY', label: '🛡️ Sentry' },
  ];

  readonly movementModeOptions: Array<{
    value: 'COVERT_STALK' | 'FOOT_PATROL' | 'TACTICAL_RUSH' | 'VEHICLE_CONVOY';
    label: string;
    speed: number;
  }> = [
    { value: 'COVERT_STALK', label: '🥷 Stalk (1.5 km/h)', speed: 1.5 },
    { value: 'FOOT_PATROL', label: '🚶 Patrol (4 km/h)', speed: 4 },
    { value: 'TACTICAL_RUSH', label: '🏃 Rush (10 km/h)', speed: 10 },
    { value: 'VEHICLE_CONVOY', label: '🚚 Convoy (30 km/h)', speed: 30 },
  ];

  /** First problem with the builder form, or null when it can be deployed. */
  builderError = computed<string | null>(() => {
    if (!this.builderName().trim()) return 'Unit name is required.';
    if (!this.builderCallsign().trim()) return 'Callsign is required.';
    if (this.builderType() === 'SQUAD' && !(this.builderHeadcount() >= 2)) return 'A squad needs at least 2 people.';
    if (!(this.builderSpeedKmh() > 0)) return 'Speed must be above 0 km/h.';
    return null;
  });

  // ── Movement Simulation State ─────────────────────────────────
  isSimulating = signal<boolean>(false);
  simulationProgress = signal<number>(0);
  simulationTotalMinutes = signal<number>(0);
  simulationSpeed = signal<number>(60);
  readonly simulationSpeeds = SIMULATION_SPEEDS;
  /** "T+12:30 / T+45:00" mission clock shown next to the scrubber. */
  mission = signal<MissionState>(defaultMissionState());
  plannerTab = signal<PlannerTab | null>(null);
  showLibrary = signal(false);

  /** Phase bands under the scrubber, on the same scale (0 … longest route). */
  phaseBands = computed(() => {
    const total = this.simulationTotalMinutes();
    if (total <= 0) return [];
    const list = [...this.mission().phases].sort((a, b) => a.startMinutes - b.startMinutes);
    return list
      .map((p, i) => {
        const start = Math.min(p.startMinutes, total);
        const end = Math.min(i + 1 < list.length ? list[i + 1].startMinutes : total, total);
        return { id: p.id, name: p.name, color: p.color, left: (start / total) * 100, width: ((end - start) / total) * 100 };
      })
      .filter((b) => b.width > 0);
  });

  private elapsedMinutes = computed(() => this.simulationProgress() * this.simulationTotalMinutes());
  currentPhase = computed(() => phaseAt(this.mission().phases, this.elapsedMinutes()));
  missionDtg = computed(() => {
    const h = this.mission().hHour;
    return h ? formatDtg(new Date(new Date(h).getTime() + this.elapsedMinutes() * 60000)) : null;
  });

  simulationClock = computed(() => {
    const total = this.simulationTotalMinutes();
    return `${formatMissionClock(this.simulationProgress() * total)} / ${formatMissionClock(total)}`;
  });

  // ── Catalog type finder & icon picker ─────────────────────────
  readonly catalogTypeCount = MIL_PRESETS.length;
  catalogQuery = signal('');
  catalogResults = computed(() => {
    const words = this.catalogQuery().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return MIL_PRESETS.filter((item) => {
      const hay = `${item.name} ${item.defaultDescription} ${item.typeId} ${item.symbolIcon}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    }).slice(0, 30);
  });
  showIconPicker = signal(false);
  readonly glyphGroups = GLYPH_GROUPS;
  readonly glyphLabel = glyphLabel;

  catalogIcon(item: CatalogItem): string {
    return this.iconService.generateMarkerDataUrl({ symbolIcon: item.symbolIcon, faction: item.defaultFaction, size: 22 });
  }

  markerIcon(m: TacticalMarker, size = 16): string {
    return this.iconService.generateMarkerDataUrl({
      symbolIcon: m.symbolIcon,
      faction: m.faction,
      verification: m.verification,
      size,
    });
  }

  glyphIcon(key: string, faction: FactionStatus): string {
    return this.iconService.generateMarkerDataUrl({ symbolIcon: key, faction, size: 30 });
  }

  defaultIconFor(m: TacticalMarker): string {
    return MIL_PRESETS.find((p) => p.typeId === m.typeId)?.symbolIcon ?? m.symbolIcon;
  }

  setMarkerIcon(key: string): void {
    const m = this.selectedMarker();
    if (!m || m.symbolIcon === key) return;
    this.militaryService.updateMarker({ ...m, symbolIcon: key }, `Changed icon to ${glyphLabel(key)}`);
  }

  resetMarkerIcon(): void {
    const m = this.selectedMarker();
    if (m) this.setMarkerIcon(this.defaultIconFor(m));
  }

  // ── Catalog reference for templates ──────────────────────────
  readonly catalog = TACTICAL_CATALOG;
  readonly catalogKeys = Object.keys(TACTICAL_CATALOG) as MarkerCategory[];
  readonly factionConfig = FACTION_CONFIG;
  readonly verifConfig = VERIFICATION_CONFIG;

  readonly factionOptions: Array<{ value: FactionStatus | 'ALL'; label: string }> = [
    { value: 'ALL', label: 'All Factions' },
    { value: 'FRIENDLY', label: 'Friendly' },
    { value: 'HOSTILE', label: 'Hostile' },
    { value: 'UNKNOWN_UNVERIFIED', label: 'Unknown' },
    { value: 'NEUTRAL', label: 'Neutral' },
    { value: 'HAZARD_WARNING', label: 'Hazard' },
    { value: 'OBJECTIVE', label: 'Objective' },
    { value: 'MEDICAL_SAFETY', label: 'Medical' },
  ];

  readonly verifOptions: Array<{ value: VerificationStatus | 'ALL'; label: string }> = [
    { value: 'ALL', label: 'All' },
    { value: 'unverified', label: '? Unverified' },
    { value: 'reported', label: '! Reported' },
    { value: 'confirmed', label: '✓ Confirmed' },
    { value: 'resolved', label: '✕ Resolved' },
  ];

  readonly drawingTools: Array<{ id: DrawingToolType; label: string; desc: string; color: string }> = [
    { id: 'SELECT', label: 'Select', desc: 'Click to select, drag to reposition', color: '#8b949e' },
    { id: 'POINT', label: 'Place Marker', desc: 'Drop active catalog item', color: '#00d4ff' },
    { id: 'LINE', label: 'Line / Route', desc: 'Tactical line or movement axis', color: '#00d4ff' },
    { id: 'FREEHAND', label: 'Freehand', desc: 'Freehand operational sketch', color: '#f59e0b' },
    { id: 'CIRCLE', label: 'Circle / Radius', desc: 'Security perimeter or standoff radius', color: '#a855f7' },
    { id: 'POLYGON', label: 'Polygon / Area', desc: 'Tactical sector or AOI boundary', color: '#22c55e' },
    { id: 'TEXT_LABEL', label: 'Text Label', desc: 'Click map to place annotation text', color: '#facc15' },
    { id: 'MEASURE', label: 'Measure Range', desc: 'Range and bearing (degrees / mils) per leg', color: '#9ca3af' },
    { id: 'MEASURE_AREA', label: 'Measure Area', desc: 'Ground area and perimeter; not saved', color: '#9ca3af' },
    { id: 'MEASURE_RADIUS', label: 'Measure Radius', desc: 'Click a centre, then the edge; not saved', color: '#9ca3af' },
    { id: 'LOS', label: 'Line of Sight', desc: 'Click observer, then target: terrain masking check', color: '#22c55e' },
    { id: 'VIEWSHED', label: 'Viewshed', desc: 'Ground visible from an observation point', color: '#22c55e' },
  ];

  readonly layerCategories: Array<{ key: MarkerCategory; label: string; icon: string }> = [
    { key: 'UNITS_PERSONNEL', label: 'Units & Personnel', icon: '👥' },
    { key: 'VEHICLES_TRANSPORT', label: 'Vehicles & Transport', icon: '🚗' },
    { key: 'POSITIONS_INFRASTRUCTURE', label: 'Positions & Infrastructure', icon: '🏢' },
    { key: 'HAZARDS_INCIDENTS', label: 'Hazards & Incidents', icon: '⚠️' },
    { key: 'OBJECTIVES_AREAS', label: 'Objectives & Areas', icon: '🎯' },
    { key: 'MEDICAL_CIVILIAN', label: 'Medical & Civilian', icon: '🏥' },
    { key: 'LOGISTICS_SUPPORT', label: 'Logistics & Support', icon: '📦' },
  ];

  readonly menus = ['File', 'Edit', 'View', 'Scenario', 'Tools', 'Help'];

  // ── Coordinates ───────────────────────────────────────────────
  readonly coordFormats: Array<{ id: CoordFormat; label: string }> = [
    { id: 'MGRS', label: 'MGRS' },
    { id: 'DD', label: 'Decimal degrees' },
    { id: 'DMS', label: 'Deg-min-sec' },
    { id: 'UTM', label: 'UTM' },
  ];
  readonly ringPresets: Array<{ label: string; title: string; rings: number[] }> = [
    { label: 'Rifle', title: 'Small arms: 300 m / 600 m', rings: [300, 600] },
    { label: 'MG', title: 'Machine gun: 800 m / 1.8 km', rings: [800, 1800] },
    { label: 'ATGM', title: 'Anti-tank guided missile: 2 km / 4 km', rings: [2000, 4000] },
    { label: 'Mortar', title: 'Mortar: 3.5 km / 7 km', rings: [3500, 7000] },
    { label: 'Sensor', title: 'Observation / sensor: 1 km / 3 km / 5 km', rings: [1000, 3000, 5000] },
  ];
  showGoTo = signal(false);
  goToText = signal('');
  places = signal<Place[]>([]);
  searching = signal(false);
  showViews = signal(false);
  goToError = signal<string | null>(null);
  cursorOnMap = computed(() => this.viewportSync.cursor() !== null);
  cursorText = computed(() => {
    const pos = this.viewportSync.cursor() ?? this.viewport()?.camera.center;
    return pos ? formatCoordinate(pos.lat, pos.lon, this.displayOptions().coordFormat) : '—';
  });
  history = signal<HistoryState>({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });

  // ── Computed ──────────────────────────────────────────────────
  activeEngine = computed(() => this.viewport()?.activeEngine ?? '2d');
  cameraZoom = computed(() => this.viewport()?.camera.zoom?.toFixed(1) ?? '—');
  cameraLat = computed(() => this.viewport()?.camera.center.lat.toFixed(5) ?? '—');
  cameraLon = computed(() => this.viewport()?.camera.center.lon.toFixed(5) ?? '—');

  categoryVisibility = signal<Record<MarkerCategory, boolean>>({
    UNITS_PERSONNEL: true,
    VEHICLES_TRANSPORT: true,
    POSITIONS_INFRASTRUCTURE: true,
    HAZARDS_INCIDENTS: true,
    OBJECTIVES_AREAS: true,
    MEDICAL_CIVILIAN: true,
    LOGISTICS_SUPPORT: true,
  });

  constructor(
    private viewportSync: ViewportSyncService,
    private layerManager: LayerManagerService,
    private militaryService: MilitaryOperationsService,
    private router: Router,
    readonly scenarioFile: ScenarioFileService,
    private iconService: TacticalIconService,
    private terrain: TerrainAnalysisService,
    private snapshots: MapSnapshotService,
    readonly mapMenu: MapMenuService,
    private elevation: ElevationService,
    private placeSearch: PlaceSearchService
  ) {
    effect(() => {
      if (this.scenarioFile.autosaveFailed()) untracked(() => this.triggerBanner('Autosave failed: storage may be full. Save the scenario to a file.'));
    });
  }

  ngOnInit(): void {
    // Viewport
    this.viewportSync.viewport$
      .pipe(takeUntil(this.destroy$))
      .subscribe((state) => this.viewport.set(state));


    // Tactical markers stream
    this.militaryService.filteredMarkers$
      .pipe(takeUntil(this.destroy$))
      .subscribe((markers) => this.markers.set(markers));

    // Group selection (from all markers, so filtered or hidden ones stay in the group window)
    this.militaryService.markers$.pipe(takeUntil(this.destroy$)).subscribe((m) => this.allMarkers.set(m));
    this.militaryService.selectedGroup$.pipe(takeUntil(this.destroy$)).subscribe((g) => this.selectedGroup.set(g));

    // Selected marker
    this.militaryService.selectedMarker$
      .pipe(takeUntil(this.destroy$))
      .subscribe((marker) => {
        if (marker?.id !== this.selectedMarker()?.id) this.logOpen.set(false);
        this.selectedMarker.set(marker);
        if (marker) {
          this.editingName.set(marker.name);
          this.editingDescription.set(marker.description);
          this.editingSource.set(marker.source);
          // Auto-open object details panel
          this.setSectionOpen(9, true);
        }
      });

    // Active tool
    this.militaryService.activeTool$
      .pipe(takeUntil(this.destroy$))
      .subscribe((tool) => this.activeTool.set(tool));

    // Active catalog item
    this.militaryService.activeCatalogItem$
      .pipe(takeUntil(this.destroy$))
      .subscribe((item) => this.activeCatalogItem.set(item));

    // Display options
    this.militaryService.displayOptions$
      .pipe(takeUntil(this.destroy$))
      .subscribe((opts) => this.displayOptions.set(opts));

    // Category visibility
    this.militaryService.categoryVisibility$
      .pipe(takeUntil(this.destroy$))
      .subscribe((vis) => this.categoryVisibility.set(vis));

    // Roadmap plotting stream
    this.militaryService.isPlottingRoadmap$
      .pipe(takeUntil(this.destroy$))
      .subscribe((unitId) => this.isPlottingRoadmap.set(unitId));

    // Simulation streams
    this.militaryService.isSimulating$
      .pipe(takeUntil(this.destroy$))
      .subscribe((sim) => this.isSimulating.set(sim));

    this.militaryService.simulationProgress$
      .pipe(takeUntil(this.destroy$))
      .subscribe((prog) => this.simulationProgress.set(prog));

    this.militaryService.mission$.pipe(takeUntil(this.destroy$)).subscribe((m) => this.mission.set(m));

    this.militaryService.simulationTotalMinutes$
      .pipe(takeUntil(this.destroy$))
      .subscribe((min) => this.simulationTotalMinutes.set(min));

    this.militaryService.simulationSpeed$
      .pipe(takeUntil(this.destroy$))
      .subscribe((speed) => this.simulationSpeed.set(speed));

    this.militaryService.history$
      .pipe(takeUntil(this.destroy$))
      .subscribe((h) => this.history.set(h));

    // Keyboard shortcuts
    document.addEventListener('keydown', this.onKeyDown);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    document.removeEventListener('keydown', this.onKeyDown);
  }

  // ── Sidebar Section Control ───────────────────────────────────
  toggleSection(idx: number): void {
    const arr = [...this.sectionOpen()];
    arr[idx] = !arr[idx];
    this.sectionOpen.set(arr);
  }

  setSectionOpen(idx: number, open: boolean): void {
    const arr = [...this.sectionOpen()];
    arr[idx] = open;
    this.sectionOpen.set(arr);
  }

  isSectionOpen(idx: number): boolean {
    return this.sectionOpen()[idx];
  }

  // ── Engine Switching ──────────────────────────────────────────
  switchEngine(engine: ActiveEngine): void {
    this.viewportSync.switchEngine(engine);
    this.router.navigate(['/map', engine]);
  }

  // ── Menu ──────────────────────────────────────────────────────
  toggleMenu(menu: string): void {
    this.activeMenu.set(this.activeMenu() === menu ? null : menu);
  }

  closeMenus(): void {
    this.activeMenu.set(null);
  }

  // ── Coordinates & go-to ───────────────────────────────────────
  cycleCoordFormat(): void {
    const ids = this.coordFormats.map((f) => f.id);
    const next = ids[(ids.indexOf(this.displayOptions().coordFormat) + 1) % ids.length];
    this.militaryService.updateDisplayOptions({ coordFormat: next });
  }

  toggleGoTo(): void {
    this.closeMenus();
    this.goToError.set(null);
    this.showViews.set(false);
    this.places.set([]);
    this.showGoTo.set(!this.showGoTo());
    if (this.showGoTo()) setTimeout(() => (document.getElementById('goto-input') as HTMLInputElement | null)?.select());
  }

  goToCoordinate(): void {
    const pos = parseCoordinate(this.goToText());
    if (!pos) {
      void this.searchPlaces();
      return;
    }
    this.viewportSync.requestFlyTo(pos.lat, pos.lon, Math.max(Number(this.cameraZoom()) || 0, 15));
    this.showGoTo.set(false);
    this.triggerBanner(`Centred on ${formatCoordinate(pos.lat, pos.lon, this.displayOptions().coordFormat)}`);
  }

  private async searchPlaces(): Promise<void> {
    const text = this.goToText().trim();
    if (!text || this.searching()) return;
    this.searching.set(true);
    this.goToError.set(null);
    try {
      const found = await this.placeSearch.search(text);
      if (this.goToText().trim() !== text) return; // the text changed meanwhile
      this.places.set(found);
      if (!found.length) this.goToError.set(`Nothing found for "${text}". Coordinates look like 35VLD2362515562 or 56.95, 24.1.`);
    } catch {
      this.goToError.set('Place search is not answering; it needs internet. Coordinates still work.');
    } finally {
      this.searching.set(false);
    }
  }

  goToPlace(p: Place): void {
    this.viewportSync.requestFlyTo(p.lat, p.lon, p.zoom);
    this.showGoTo.set(false);
    this.places.set([]);
    this.triggerBanner(`Centred on ${p.name}`);
  }

  // ── Saved views ───────────────────────────────────────────────
  toggleViews(): void {
    this.closeMenus();
    this.showGoTo.set(false);
    this.showViews.set(!this.showViews());
    if (this.showViews()) setTimeout(() => document.getElementById('view-name')?.focus());
  }

  saveView(field: HTMLInputElement): void {
    const cam = this.viewport()?.camera;
    if (!cam) return;
    this.militaryService.addView({
      id: `view-${Date.now()}`,
      name: field.value.trim() || `View ${(this.mission().views?.length ?? 0) + 1}`,
      engine: this.activeEngine(),
      lat: cam.center.lat,
      lon: cam.center.lon,
      zoom: cam.zoom ?? 13,
      heading: cam.heading ?? 0,
      pitch: cam.pitch ?? 0,
    });
    field.value = '';
  }

  goToView(v: SavedView): void {
    this.showViews.set(false);
    if (v.engine === this.activeEngine()) {
      this.viewportSync.requestFlyTo(v.lat, v.lon, v.zoom, v.heading, v.pitch);
    } else {
      // The other map opens at whatever camera is stored.
      this.viewportSync.updateFrom2D({ center: { lat: v.lat, lon: v.lon }, zoom: v.zoom, heading: v.heading, pitch: v.pitch });
      this.switchEngine(v.engine);
    }
    this.triggerBanner(v.name);
  }

  removeView(v: SavedView): void {
    this.militaryService.removeView(v.id);
  }

  copyMarkerCoords(m: TacticalMarker): void {
    this.copyText(this.getMarkerCoordsDisplay(m));
  }

  // ── Circular right-click menu ─────────────────────────────────
  menuMarkerName = computed(() => {
    const id = this.mapMenu.request()?.markerId;
    return (id && this.militaryService.currentMarkers.find((m) => m.id === id)?.name) || null;
  });
  menuCoordinates = computed(() => {
    const r = this.mapMenu.request();
    return r ? formatCoordinate(r.lat, r.lon, this.displayOptions().coordFormat) : '';
  });

  async onMenuAction(action: RadialAction): Promise<void> {
    const r = this.mapMenu.request();
    const where = this.menuCoordinates();
    this.mapMenu.close();
    if (!r) return;
    const at: [number, number] = [r.lon, r.lat];
    switch (action) {
      case 'distance': return this.startToolAt('MEASURE', at);
      case 'area': return this.startToolAt('MEASURE_AREA', at);
      case 'radius': return this.startToolAt('MEASURE_RADIUS', at);
      case 'note': return this.startToolAt('TEXT_LABEL', at);
      case 'clear': return this.mapMenu.clearMeasurements$.next();
      case 'copy': return this.copyText(where);
      case 'center': return this.viewportSync.requestFlyTo(r.lat, r.lon);
      case 'marker': {
        const created = this.militaryService.createMarkerFromCatalog(this.militaryService.activeCatalogItem, at);
        this.militaryService.selectMarker(created.id);
        return this.triggerBanner(`Placed ${created.name}`);
      }
      case 'intel': {
        this.militaryService.createMarkerFromCatalog(this.intelItem, at);
        return;
      }
      case 'elevation': {
        const h = await this.elevation.elevationAt(r.lat, r.lon);
        return this.triggerBanner(h === null ? 'Could not load elevation data for this point' : `Elevation ${Math.round(h)} m at ${where}`);
      }
      case 'settings': return this.militaryService.selectMarker(r.markerId);
      case 'duplicate':
        this.militaryService.selectMarker(r.markerId);
        return this.duplicateSelectedMarker();
      case 'delete':
        this.militaryService.selectMarker(r.markerId);
        return this.deleteSelectedMarker();
    }
  }

  /** Drawing happens on the 2D map, so a tool picked in 3D switches over first. */
  private startToolAt(tool: DrawingToolType, at: [number, number]): void {
    this.mapMenu.startAt(tool, at);
    this.militaryService.setTool(tool);
    if (this.activeEngine() !== '2d') this.switchEngine('2d');
    if (tool === 'MEASURE') this.triggerBanner('Click to add points, double-click to finish');
    if (tool === 'MEASURE_AREA') this.triggerBanner('Click the corners, double-click to finish');
    if (tool === 'MEASURE_RADIUS') this.triggerBanner('Click the edge of the circle');
  }

  private copyText(text: string): void {
    void navigator.clipboard?.writeText(text).then(
      () => this.triggerBanner(`Copied ${text}`),
      () => this.triggerBanner('Could not copy to the clipboard')
    );
  }

  // ── Elevation profile ─────────────────────────────────────────
  /** The path a profile can be drawn along: a line, or a unit's start plus its roadmap. */
  profilePath(m: TacticalMarker): [number, number][] | null {
    if (m.geometry.type === 'LineString' && m.geometry.coordinates.length > 1) return m.geometry.coordinates as [number, number][];
    if (m.geometry.type === 'Point' && m.movementPlan?.waypoints?.length) {
      return [m.geometry.coordinates as [number, number], ...m.movementPlan.waypoints.map((w) => w.coordinates)];
    }
    if (m.geometry.type === 'Polygon' && m.geometry.coordinates[0]?.length > 2) return m.geometry.coordinates[0] as [number, number][];
    return null;
  }

  showElevationProfile(m: TacticalMarker): void {
    const path = this.profilePath(m);
    if (path) void this.terrain.showProfile(`Elevation · ${m.name}`, path);
  }

  // ── Range rings ───────────────────────────────────────────────
  ringsText(m: TacticalMarker): string {
    return (m.display.rangeRings ?? []).map((r) => (r >= 1000 ? `${+(r / 1000).toFixed(2)}km` : `${r}`)).join(', ');
  }

  setRangeRingsText(text: string): void {
    const rings = text
      .split(/[,;\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .map((t) => (t.endsWith('km') ? parseFloat(t) * 1000 : parseFloat(t)))
      .filter((r) => Number.isFinite(r) && r > 0 && r <= 500_000);
    this.setRangeRings(rings);
  }

  setRangeRings(rings: number[]): void {
    const m = this.selectedMarker();
    if (!m) return;
    const sorted = [...new Set(rings.map((r) => Math.round(r)))].sort((a, b) => a - b);
    this.militaryService.updateMarker(
      { ...m, display: { ...m.display, rangeRings: sorted } },
      sorted.length ? `Range rings ${sorted.map((r) => formatDistance(r)).join(' / ')}` : 'Cleared range rings'
    );
  }

  // ── Undo / redo ───────────────────────────────────────────────
  undo(): void {
    const label = this.militaryService.undo();
    this.closeMenus();
    if (label) this.triggerBanner(`Undone: ${label}`);
  }

  redo(): void {
    const label = this.militaryService.redo();
    this.closeMenus();
    if (label) this.triggerBanner(`Redone: ${label}`);
  }

  // ── Drawing Tools ─────────────────────────────────────────────
  setTool(tool: DrawingToolType): void {
    this.militaryService.setTool(tool);
  }

  // ── Catalog Selection ─────────────────────────────────────────
  selectCatalogItem(item: CatalogItem): void {
    this.militaryService.setCatalogItem(item);
    this.militaryService.setTool('POINT');
    this.triggerBanner(`Click map to deploy: ${item.name}`);
  }

  // ── Search & Filter ───────────────────────────────────────────
  onSearchChange(q: string): void {
    this.searchQuery.set(q);
    this.militaryService.setSearchQuery(q);
  }

  onFactionFilterChange(f: FactionStatus | 'ALL'): void {
    this.factionFilter.set(f);
    this.militaryService.setFactionFilter(f);
  }

  onVerifFilterChange(v: VerificationStatus | 'ALL'): void {
    this.verificationFilter.set(v);
    this.militaryService.setVerificationFilter(v);
  }

  // ── Layer (Category) Visibility ──────────────────────────────
  toggleCategoryLayer(key: MarkerCategory): void {
    this.militaryService.toggleCategoryVisibility(key);
  }

  isCategoryVisible(key: MarkerCategory): boolean {
    return this.categoryVisibility()[key];
  }

  // ── Display Options ───────────────────────────────────────────
  setIconSize(sz: 'sm' | 'md' | 'lg'): void {
    this.militaryService.updateDisplayOptions({ iconSize: sz });
  }

  setOpacity(opacity: number): void {
    this.militaryService.updateDisplayOptions({ opacity });
  }

  toggleLabels(): void {
    this.militaryService.updateDisplayOptions({ showLabels: !this.displayOptions().showLabels });
  }

  toggleGrid(): void {
    this.militaryService.updateDisplayOptions({ showGrid: !this.displayOptions().showGrid });
  }

  setDisplay(options: Partial<GlobalDisplayOptions>): void {
    this.militaryService.updateDisplayOptions(options);
  }

  setSymbology(symbology: 'tactical' | 'standard'): void {
    this.militaryService.updateDisplayOptions({ symbology });
    this.closeMenus();
  }

  // ── Object Details Panel ──────────────────────────────────────
  selectMarker(id: string | null): void {
    this.militaryService.selectMarker(id);
  }

  /** Sidebar rows: Shift-click adds to the selection, as on the map. */
  selectRow(id: string, e: MouseEvent): void {
    if (e.shiftKey) this.militaryService.toggleInSelection(id);
    else this.selectMarker(id);
  }

  duplicateGroup(): void {
    const n = this.groupMarkers().length;
    this.militaryService.duplicateMarkers(this.militaryService.selectedIds);
    this.triggerBanner(`Duplicated ${n} markers`);
  }

  deleteGroup(): void {
    const n = this.groupMarkers().length;
    this.militaryService.deleteMarkers(this.militaryService.selectedIds);
    this.triggerBanner(`Deleted ${n} markers. Ctrl+Z brings them back.`);
  }

  /** Opens the full Object Details section for the selected marker and scrolls to it. */
  showMarkerDetails(): void {
    this.setSectionOpen(9, true);
    setTimeout(() => document.getElementById('section-object-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  saveSelectedMarkerEdits(): void {
    const m = this.selectedMarker();
    if (!m) return;
    this.militaryService.updateMarker(
      {
        ...m,
        name: this.editingName(),
        description: this.editingDescription(),
        source: this.editingSource(),
      },
      'Edited marker properties'
    );
    this.triggerBanner(`Saved: ${this.editingName()}`);
  }

  setVerification(ver: VerificationStatus): void {
    const m = this.selectedMarker();
    if (!m) return;
    this.militaryService.updateMarkerVerification(m.id, ver);
  }

  setFaction(faction: FactionStatus): void {
    const m = this.selectedMarker();
    if (!m) return;
    this.militaryService.updateMarkerFaction(m.id, faction);
  }

  toggleMarkerVisibility(): void {
    const m = this.selectedMarker();
    if (!m) return;
    this.militaryService.toggleMarkerVisibility(m.id);
  }

  deleteSelectedMarker(): void {
    const m = this.selectedMarker();
    if (!m) return;
    this.militaryService.deleteMarker(m.id);
    this.triggerBanner(`Deleted: ${m.name}`);
  }

  duplicateSelectedMarker(): void {
    const m = this.selectedMarker();
    if (!m) return;
    const copy = this.militaryService.duplicateMarker(m.id);
    if (copy) this.triggerBanner(`Duplicated: ${copy.name}`);
  }

  centerOnMarker(m: TacticalMarker): void {
    let lon = 0, lat = 0;
    if (m.geometry.type === 'Point' || m.geometry.type === 'Circle') {
      lon = m.geometry.coordinates[0];
      lat = m.geometry.coordinates[1];
    } else if (m.geometry.type === 'LineString') {
      const mid = m.geometry.coordinates[Math.floor(m.geometry.coordinates.length / 2)];
      lon = mid[0]; lat = mid[1];
    } else if (m.geometry.type === 'Polygon') {
      lon = m.geometry.coordinates[0][0][0];
      lat = m.geometry.coordinates[0][0][1];
    }
    this.viewportSync.requestFlyTo(lat, lon, 14.5);
  }

  updateHeight3D(height: number): void {
    const m = this.selectedMarker();
    if (!m) return;
    this.militaryService.updateMarker(
      { ...m, display: { ...m.display, height3D: height } },
      `Set 3D height to ${height}m`
    );
  }

  // ── Coords Display ────────────────────────────────────────────
  getMarkerCoordsDisplay(m: TacticalMarker): string {
    let lon = 0, lat = 0;
    if (m.geometry.type === 'Point' || m.geometry.type === 'Circle') {
      lon = m.geometry.coordinates[0]; lat = m.geometry.coordinates[1];
    } else if (m.geometry.type === 'LineString') {
      [lon, lat] = m.geometry.coordinates[0];
    } else if (m.geometry.type === 'Polygon') {
      [lon, lat] = m.geometry.coordinates[0][0];
    }
    return formatCoordinate(lat, lon, this.displayOptions().coordFormat);
  }

  // ── File: Open / Save / Save As / Import / Export ─────────────
  // Desktop builds use native dialogs (ScenarioFileService). Under ng serve the
  // hidden <input type="file"> picks files, and saves become downloads.
  private browserFileMode: 'open' | 'import' = 'import';
  fileAccept = signal(IMPORT_ACCEPT);

  async openScenario(): Promise<void> {
    this.closeMenus();
    if (this.scenarioFile.isDesktop) {
      this.report(await this.scenarioFile.open());
      return;
    }
    if (!(await this.scenarioFile.confirmDiscard('Open another file'))) return;
    this.browserFileMode = 'open';
    this.fileAccept.set('.geojson,.json');
    setTimeout(() => this.fileInputRef?.nativeElement?.click());
  }

  async saveScenario(): Promise<void> {
    this.closeMenus();
    this.report(await this.scenarioFile.save());
  }

  async saveScenarioAs(): Promise<void> {
    this.closeMenus();
    this.report(await this.scenarioFile.saveAs());
  }

  /** Adds another file's markers to the current scenario. */
  async triggerImportDialog(): Promise<void> {
    this.closeMenus();
    if (this.scenarioFile.isDesktop) {
      this.report(await this.scenarioFile.importMerge());
      return;
    }
    this.browserFileMode = 'import';
    this.fileAccept.set(IMPORT_ACCEPT);
    setTimeout(() => this.fileInputRef?.nativeElement?.click());
  }

  async onFileSelected(event: Event): Promise<void> {
    const target = event.target as HTMLInputElement;
    const file = target.files?.[0];
    target.value = '';
    if (!file) return;
    this.report(
      this.browserFileMode === 'open'
        ? await this.scenarioFile.openFromBrowserFile(file)
        : await this.scenarioFile.importFromBrowserFile(file)
    );
  }

  /** Writes a copy of the scenario without changing the current file. */
  async exportMarkersGeoJSON(): Promise<void> {
    this.closeMenus();
    this.report(await this.scenarioFile.exportCopy());
  }

  openLibrary(): void {
    this.closeMenus();
    this.showLibrary.set(true);
  }

  restoreRecovery(): void {
    this.report(this.scenarioFile.restoreRecovery());
  }

  async discardRecovery(): Promise<void> {
    await this.scenarioFile.discardRecovery();
    this.triggerBanner('Discarded the autosaved work');
  }

  recoveryTime(ms: number): string {
    return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }

  openPlanner(tab: PlannerTab): void {
    this.closeMenus();
    this.plannerTab.set(tab);
  }

  switchCoa(id: string): void {
    this.closeMenus();
    const coa = this.mission().coas.find((c) => c.id === id);
    if (!coa || id === this.mission().activeCoaId) return;
    this.militaryService.switchCoa(id);
    this.triggerBanner(`Switched to ${coa.name}`);
  }

  newCoa(): void {
    this.closeMenus();
    const used = new Set(this.mission().coas.map((c) => c.name));
    let i = 0;
    while (used.has(`COA ${String.fromCharCode(65 + i)}`) && i < 25) i++;
    const coa = this.militaryService.addCoa(`COA ${String.fromCharCode(65 + i)}`, true);
    this.triggerBanner(`${coa.name} created from the current plan`);
  }

  async exportKml(): Promise<void> {
    this.closeMenus();
    this.report(await this.scenarioFile.exportKml());
  }

  /** Standalone HTML briefing with the current map view, tables, phases and routes. */
  async exportBriefing(): Promise<void> {
    this.closeMenus();
    this.triggerBanner('Preparing briefing…');
    const snap = await this.snapshots.capture();
    const engine = snap?.engine === '3d' ? '3D globe' : '2D map';
    const centre = this.viewport()?.camera.center;
    const centreText = centre ? formatCoordinate(centre.lat, centre.lon, this.displayOptions().coordFormat) : '—';
    const html = buildBriefingHtml({
      scenarioName: this.militaryService.activeScenarioName,
      markers: this.militaryService.currentMarkers,
      mission: this.militaryService.mission,
      coordFormat: this.displayOptions().coordFormat,
      mapImage: snap?.image ?? null,
      mapCaption: `Operational picture (${engine}) as shown at export, centred on ${centreText}.`,
      iconFor: (m) => this.markerIcon(m, 28),
    });
    this.report(await this.scenarioFile.exportBriefing(html));
  }

  private report(result: FileActionResult): void {
    if (result.message) this.triggerBanner(result.message);
  }

  // ── Map layers (basemap, overlays, offline maps) ──────────────
  readonly overlayIds: OverlayId[] = ['hillshade', 'rangeRings', 'analysis'];
  readonly overlayInfo = OVERLAY_INFO;

  get layers(): LayerManagerService {
    return this.layerManager;
  }

  async addOfflineMap(kind: 'mbtiles' | 'folder'): Promise<void> {
    try {
      const source = await this.layerManager.addOffline(kind);
      if (source) this.triggerBanner(`Offline map "${source.name}" added (zoom ${source.minZoom}–${source.maxZoom})`);
    } catch (err) {
      this.triggerBanner(`Could not add offline map: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async removeOfflineMap(id: string, name: string): Promise<void> {
    await this.layerManager.removeOffline(id);
    this.triggerBanner(`Removed offline map "${name}" (the file is untouched)`);
  }

  markersInCategory(cat: MarkerCategory): TacticalMarker[] {
    return this.markers().filter((m) => m.category === cat);
  }

  // ── Helpers for template ──────────────────────────────────────
  getFactionColor(faction: FactionStatus): string {
    return FACTION_CONFIG[faction]?.color || '#9ca3af';
  }

  getFactionBg(faction: FactionStatus): string {
    return FACTION_CONFIG[faction]?.bgColor || 'rgba(156,163,175,0.2)';
  }

  getFactionLabel(faction: FactionStatus): string {
    return FACTION_CONFIG[faction]?.label || faction;
  }

  getVerifLabel(ver: VerificationStatus): string {
    return VERIFICATION_CONFIG[ver]?.label || ver;
  }

  getVerifIcon(ver: VerificationStatus): string {
    return VERIFICATION_CONFIG[ver]?.icon || '';
  }

  getVerifColor(ver: VerificationStatus): string {
    return VERIFICATION_CONFIG[ver]?.textColor || '#9ca3af';
  }

  getVerifBadgeBg(ver: VerificationStatus): string {
    return VERIFICATION_CONFIG[ver]?.badgeColor || 'rgba(156,163,175,0.2)';
  }

  // ── Banner / Toast ─────────────────────────────────────────────
  triggerBanner(msg: string): void {
    this.bannerMessage.set(msg);
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => {
      this.bannerMessage.set(null);
    }, 4000);
  }

  // ── Keyboard Shortcuts ─────────────────────────────────────────
  private onKeyDown = (e: KeyboardEvent): void => {
    // While a photo is open, keys belong to its viewer, not to the marker behind it.
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (this.showUnitBuilderModal()) {
        this.closeUnitBuilder();
        return;
      }
      this.closeMenus();
      this.showGoTo.set(false);
      this.showViews.set(false);
      this.militaryService.setTool('SELECT');
      this.militaryService.selectMarker(null);
    }
    if (e.ctrlKey && e.key === '2') {
      e.preventDefault();
      this.switchEngine('2d');
    }
    if (e.ctrlKey && e.key === '3') {
      e.preventDefault();
      this.switchEngine('3d');
    }
    if (e.altKey && !e.ctrlKey && !e.shiftKey && /^[1-9]$/.test(e.key)) {
      const view = this.mission().views?.[Number(e.key) - 1];
      if (view) {
        e.preventDefault();
        this.goToView(view);
      }
    }
    const key = e.key.toLowerCase();
    const tag = document.activeElement?.tagName?.toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
    // In a text field, Ctrl+Z / Ctrl+Y stay the field's own text undo.
    if (e.ctrlKey && !typing && !this.showUnitBuilderModal()) {
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        this.undo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        this.redo();
      } else if (key === 'd' && (this.selectedMarker() || this.selectedGroup().size)) {
        e.preventDefault();
        if (this.selectedGroup().size) this.duplicateGroup();
        else this.duplicateSelectedMarker();
      } else if (key === 'g') {
        e.preventDefault();
        if (e.shiftKey) this.toggleGrid();
        else this.toggleGoTo();
      }
    }
    if (e.ctrlKey && key === 's') {
      e.preventDefault();
      void (e.shiftKey ? this.saveScenarioAs() : this.saveScenario());
    }
    if (e.ctrlKey && key === 'o') {
      e.preventDefault();
      void this.openScenario();
    }
    if (e.ctrlKey && key === 'i') {
      e.preventDefault();
      void this.triggerImportDialog();
    }
    if (e.ctrlKey && key === 'l' && !typing) {
      e.preventDefault();
      this.showLibrary.set(!this.showLibrary());
    }
    if (e.ctrlKey && key === 'm' && !typing) {
      e.preventDefault();
      this.plannerTab.set(this.plannerTab() ? null : 'phases');
    }
    if (e.ctrlKey && key === 'b' && !typing) {
      e.preventDefault();
      void this.exportBriefing();
    }
    if (e.ctrlKey && key === 'e') {
      e.preventDefault();
      void this.exportMarkersGeoJSON();
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && (this.selectedMarker() || this.selectedGroup().size)) {
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      if (activeTag !== 'input' && activeTag !== 'textarea' && activeTag !== 'select' && !this.showUnitBuilderModal()) {
        if (this.selectedGroup().size) this.deleteGroup();
        else this.deleteSelectedMarker();
      }
    }
  };

  // ── Quick Unit Deployment ─────────────────────────────────────
  quickDeployFriendlySquad(): void {
    const item: CatalogItem = {
      typeId: 'squad',
      name: 'Friendly Assault Squad (8 Pax)',
      category: 'UNITS_PERSONNEL',
      defaultFaction: 'FRIENDLY',
      symbolIcon: 'squad',
      defaultDescription: '8-operator direct action infantry squad with M4A1 SOPMOD and SAW.',
    };
    this.militaryService.setCatalogItem(item);
    this.militaryService.setTool('POINT');
    this.triggerBanner('Click anywhere on map to deploy: Friendly Assault Squad');
  }

  readonly intelType = INTEL_REPORT;
  private readonly intelItem = MIL_PRESETS.find((i) => i.typeId === INTEL_REPORT)!;

  quickDeployIntel(): void {
    this.militaryService.setCatalogItem(this.intelItem);
    this.militaryService.setTool('POINT');
    this.triggerBanner('Click the map where the report belongs');
  }

  quickDeployFriendlySolo(): void {
    const item: CatalogItem = {
      typeId: 'individual_unit',
      name: 'Solo Operator / Sniper (Friendly)',
      category: 'UNITS_PERSONNEL',
      defaultFaction: 'FRIENDLY',
      symbolIcon: 'operator',
      defaultDescription: 'Individual recon operator or marksman with suppressed weapon.',
    };
    this.militaryService.setCatalogItem(item);
    this.militaryService.setTool('POINT');
    this.triggerBanner('Click anywhere on map to deploy: Solo Operator (Friendly)');
  }

  quickDeployEnemySquad(): void {
    const item: CatalogItem = {
      typeId: 'squad',
      name: 'Hostile Infantry Squad (OpFor)',
      category: 'UNITS_PERSONNEL',
      defaultFaction: 'HOSTILE',
      symbolIcon: 'squad',
      defaultDescription: '8-fighter hostile squad armed with AK-12 and RPG-7.',
    };
    this.militaryService.setCatalogItem(item);
    this.militaryService.setTool('POINT');
    this.triggerBanner('Click anywhere on map to deploy: Hostile Infantry Squad (OpFor)');
  }

  quickDeployEnemySolo(): void {
    const item: CatalogItem = {
      typeId: 'individual_unit',
      name: 'Enemy Lone Sentry (Outpost Guard)',
      category: 'UNITS_PERSONNEL',
      defaultFaction: 'HOSTILE',
      symbolIcon: 'operator',
      defaultDescription: 'Individual enemy sentry or rooftop marksman.',
    };
    this.militaryService.setCatalogItem(item);
    this.militaryService.setTool('POINT');
    this.triggerBanner('Click anywhere on map to deploy: Enemy Lone Sentry');
  }

  // ── Custom Unit Builder Modal ─────────────────────────────────
  openUnitBuilder(
    faction: FactionStatus = 'FRIENDLY',
    type: 'SQUAD' | 'SOLO_INFANTRY' | 'SNIPER' | 'SENTRY' = 'SQUAD'
  ): void {
    this.builderFaction.set(faction);
    this.builderType.set(type);
    if (faction === 'FRIENDLY') {
      this.builderName.set(type === 'SQUAD' ? 'Assault Squad Viper' : 'Operator Ghost');
      this.builderCallsign.set(type === 'SQUAD' ? 'VIPER 1-1' : 'GHOST 1-1');
      this.builderHeadcount.set(type === 'SQUAD' ? 8 : 1);
      this.builderPrimaryWeapon.set(type === 'SNIPER' ? '.338 Lapua Marksman' : 'M4A1 SOPMOD');
    } else {
      this.builderName.set(type === 'SQUAD' ? 'OpFor Patrol Cell' : 'Hostile Sniper Sentry');
      this.builderCallsign.set(type === 'SQUAD' ? 'RED PATROL 1' : 'RED SENTRY');
      this.builderHeadcount.set(type === 'SQUAD' ? 8 : 1);
      this.builderPrimaryWeapon.set(type === 'SNIPER' ? 'Dragunov SVD' : 'AK-12 Rifle');
    }
    this.setBuilderMovementMode(type === 'SNIPER' ? 'COVERT_STALK' : 'FOOT_PATROL');
    this.showUnitBuilderModal.set(true);
  }

  closeUnitBuilder(): void {
    this.showUnitBuilderModal.set(false);
  }

  setBuilderType(type: 'SQUAD' | 'SOLO_INFANTRY' | 'SNIPER' | 'SENTRY'): void {
    this.builderType.set(type);
    this.builderHeadcount.set(type === 'SQUAD' ? Math.max(this.builderHeadcount(), 8) : 1);
  }

  setBuilderMovementMode(mode: 'COVERT_STALK' | 'FOOT_PATROL' | 'TACTICAL_RUSH' | 'VEHICLE_CONVOY'): void {
    this.builderMovementMode.set(mode);
    const preset = this.movementModeOptions.find((o) => o.value === mode);
    if (preset) this.builderSpeedKmh.set(preset.speed);
  }

  confirmUnitBuilder(): void {
    if (this.builderError()) return;
    const center = this.viewport()?.camera.center || { lon: 24.2, lat: 56.95 };
    const coords: [number, number] = [
      center.lon + (Math.random() - 0.5) * 0.015,
      center.lat + (Math.random() - 0.5) * 0.015,
    ];

    let created: TacticalMarker;
    if (this.builderType() === 'SQUAD') {
      created = this.militaryService.createCustomSquad({
        name: this.builderName().trim(),
        faction: this.builderFaction(),
        headcount: this.builderHeadcount(),
        primaryWeapon: this.builderPrimaryWeapon(),
        secondaryWeapon: this.builderSecondaryWeapon(),
        callsign: this.builderCallsign().trim(),
        leaderName: this.builderLeaderName(),
        coordinates: coords,
        speedKmh: this.builderSpeedKmh(),
        movementMode: this.builderMovementMode(),
      });
    } else {
      created = this.militaryService.createLoneInfantry({
        name: this.builderName().trim(),
        faction: this.builderFaction(),
        unitType: this.builderType() as 'SOLO_INFANTRY' | 'SNIPER' | 'SENTRY',
        primaryWeapon: this.builderPrimaryWeapon(),
        secondaryWeapon: this.builderSecondaryWeapon(),
        callsign: this.builderCallsign().trim(),
        leaderName: this.builderLeaderName(),
        coordinates: coords,
        speedKmh: this.builderSpeedKmh(),
        movementMode: this.builderMovementMode(),
      });
    }

    this.closeUnitBuilder();
    this.militaryService.selectMarker(created.id);
    this.triggerBanner(`Deployed ${created.name}! Click 'Plot Movement Roadmap' in Inspector to draw path.`);
  }

  // ── Tactical Movement Roadmap Controls ────────────────────────
  toggleRoadmapPlotting(markerId: string): void {
    if (this.isPlottingRoadmap() === markerId) {
      this.militaryService.stopPlottingRoadmap();
      this.triggerBanner('Finished plotting movement roadmap.');
    } else {
      this.militaryService.startPlottingRoadmap(markerId);
      this.triggerBanner('Plotting Roadmap: Click anywhere on map to add waypoints. Double-click to complete.');
    }
  }

  stopRoadmapPlotting(): void {
    this.militaryService.stopPlottingRoadmap();
    this.triggerBanner('Roadmap plotting completed.');
  }

  removeWaypoint(markerId: string, wpId: string): void {
    this.militaryService.removeWaypoint(markerId, wpId);
  }

  clearRoadmap(markerId: string): void {
    this.militaryService.clearUnitRoadmap(markerId);
    this.triggerBanner('Unit movement roadmap cleared.');
  }

  setMovementMode(
    markerId: string,
    mode: 'COVERT_STALK' | 'FOOT_PATROL' | 'TACTICAL_RUSH' | 'VEHICLE_CONVOY',
    speed: number
  ): void {
    this.militaryService.updateUnitMovementMode(markerId, mode, speed);
  }

  // ── Movement Simulation Playback ──────────────────────────────
  playSimulation(): void {
    if (this.militaryService.playSimulation()) {
      this.triggerBanner('▶ Simulating tactical squad movements...');
    } else {
      this.triggerBanner('No unit has a movement roadmap yet. Plot one from the inspector first.');
    }
  }

  setSimulationSpeed(speed: number): void {
    this.militaryService.setSimulationSpeed(speed);
  }

  pauseSimulation(): void {
    this.militaryService.pauseSimulation();
  }

  resetSimulation(): void {
    this.militaryService.resetSimulation();
  }

  onScrubSimulation(val: number): void {
    this.militaryService.setSimulationProgress(val);
  }
}
