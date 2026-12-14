import {
  Component,
  OnInit,
  OnDestroy,
  signal,
  computed,
  ViewChild,
  ElementRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterOutlet, Router } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';

import { ViewportSyncService } from '../../core/services/viewport-sync.service';
import { LayerManagerService } from '../../core/services/layer-manager.service';
import {
  MilitaryOperationsService,
  GlobalDisplayOptions,
} from '../../core/services/military-operations.service';
import { ActiveEngine, ViewportState } from '../../core/models/viewport-state.model';
import { LayerGroup } from '../../core/models/gis-layer.model';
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
} from '../../core/models/military.model';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet],
  templateUrl: './shell.component.html',
  styleUrls: ['./shell.component.scss'],
})
export class ShellComponent implements OnInit, OnDestroy {
  @ViewChild('fileInput') fileInputRef!: ElementRef<HTMLInputElement>;

  private destroy$ = new Subject<void>();

  // ── Viewport & Engine ─────────────────────────────────────────
  viewport = signal<ViewportState | null>(null);
  layerGroups = signal<LayerGroup[]>([]);
  activeMenu = signal<string | null>(null);
  selectedLayerId = signal<string | null>(null);

  // ── Marker State ─────────────────────────────────────────────
  markers = signal<TacticalMarker[]>([]);
  selectedMarker = signal<TacticalMarker | null>(null);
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
  displayOptions = signal<GlobalDisplayOptions>({
    iconSize: 'md',
    showLabels: true,
    opacity: 1,
    showGrid: false,
    minZoomThreshold: 3,
    elevationOffset3D: 0,
    remainVisibleZoomOut3D: true,
  });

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

  // ── Movement Simulation State ─────────────────────────────────
  isSimulating = signal<boolean>(false);
  simulationProgress = signal<number>(0);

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
    { id: 'MEASURE', label: 'Measure Range', desc: 'Draw line to measure distance', color: '#9ca3af' },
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

  readonly menus = ['File', 'View', 'Scenario', 'Tools', 'Help'];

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
    private router: Router
  ) {}

  ngOnInit(): void {
    // Viewport
    this.viewportSync.viewport$
      .pipe(takeUntil(this.destroy$))
      .subscribe((state) => this.viewport.set(state));

    // Layer groups
    this.layerManager.groups
      .pipe(takeUntil(this.destroy$))
      .subscribe((groups) => this.layerGroups.set(groups));
    this.layerManager.loadDefaultLayers();

    // Tactical markers stream
    this.militaryService.filteredMarkers$
      .pipe(takeUntil(this.destroy$))
      .subscribe((markers) => this.markers.set(markers));

    // Selected marker
    this.militaryService.selectedMarker$
      .pipe(takeUntil(this.destroy$))
      .subscribe((marker) => {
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

  // ── Object Details Panel ──────────────────────────────────────
  selectMarker(id: string | null): void {
    this.militaryService.selectMarker(id);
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
    this.viewportSync.setCenter(lat, lon);
    this.viewportSync.setZoom(14.5);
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
    }
    return `${lat.toFixed(5)}°N, ${lon.toFixed(5)}°E`;
  }

  // ── Import / Export ───────────────────────────────────────────
  triggerImportDialog(): void {
    this.fileInputRef?.nativeElement?.click();
  }

  onFileSelected(event: Event): void {
    const target = event.target as HTMLInputElement;
    const file = target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      const res = this.militaryService.importMarkersGeoJSON(content);
      if (res.success) {
        this.triggerBanner(`Imported ${res.count} markers from ${file.name}`);
      } else {
        this.triggerBanner(`Import failed: ${res.error}`);
      }
      target.value = '';
    };
    reader.readAsText(file);
  }

  exportMarkersGeoJSON(): void {
    const geojsonStr = this.militaryService.exportMarkersGeoJSON();
    const filename = `specops_scenario_${Date.now()}.geojson`;
    const blob = new Blob([geojsonStr], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    this.triggerBanner(`Exported ${filename}`);
  }

  // ── Layer Management ──────────────────────────────────────────
  toggleGroupExpanded(groupId: string): void {
    this.layerManager.toggleGroupExpanded(groupId);
  }

  toggleLayerVisibility(layerId: string, event: Event): void {
    event.stopPropagation();
    const layer = this.layerManager.getLayerById(layerId);
    if (layer) {
      this.layerManager.setLayerVisibility(layerId, !layer.visible);
    }
  }

  selectLayer(layerId: string): void {
    this.selectedLayerId.set(layerId);
  }

  selectedLayer = computed(() => {
    const id = this.selectedLayerId();
    return id ? this.layerManager.getLayerById(id) : null;
  });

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
    if (e.key === 'Escape') {
      this.closeMenus();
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
    if (e.ctrlKey && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      this.exportMarkersGeoJSON();
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      this.triggerImportDialog();
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedMarker()) {
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      if (activeTag !== 'input' && activeTag !== 'textarea') {
        this.deleteSelectedMarker();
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
    this.showUnitBuilderModal.set(true);
  }

  closeUnitBuilder(): void {
    this.showUnitBuilderModal.set(false);
  }

  confirmUnitBuilder(): void {
    const center = this.viewport()?.camera.center || { lon: 24.2, lat: 56.95 };
    const coords: [number, number] = [
      center.lon + (Math.random() - 0.5) * 0.015,
      center.lat + (Math.random() - 0.5) * 0.015,
    ];

    let created: TacticalMarker;
    if (this.builderType() === 'SQUAD') {
      created = this.militaryService.createCustomSquad({
        name: this.builderName(),
        faction: this.builderFaction(),
        headcount: this.builderHeadcount(),
        primaryWeapon: this.builderPrimaryWeapon(),
        secondaryWeapon: this.builderSecondaryWeapon(),
        callsign: this.builderCallsign(),
        leaderName: this.builderLeaderName(),
        coordinates: coords,
        speedKmh: this.builderSpeedKmh(),
        movementMode: this.builderMovementMode(),
      });
    } else {
      created = this.militaryService.createLoneInfantry({
        name: this.builderName(),
        faction: this.builderFaction(),
        unitType: this.builderType() as any,
        primaryWeapon: this.builderPrimaryWeapon(),
        secondaryWeapon: this.builderSecondaryWeapon(),
        callsign: this.builderCallsign(),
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
    this.militaryService.playSimulation();
    this.triggerBanner('▶ Simulating tactical squad movements...');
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
