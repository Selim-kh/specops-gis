import { Injectable, computed, signal } from '@angular/core';
import { MilitaryOperationsService } from './military-operations.service';
import { FileFilter, TauriBridgeService } from './tauri-bridge.service';
import { AutosaveEntry, LibraryEntry, ScenarioLibraryService } from './scenario-library.service';
import { IMPORT_EXTENSIONS, formatFromName } from '../utils/import-formats';

/** KML / GPX parsers and writers, loaded on first use. */
const geoFormats = () => import('../utils/geo-formats');

const SCENARIO_FILTERS: FileFilter[] = [
  { name: 'SPECOPS Scenario (GeoJSON)', extensions: ['geojson', 'json'] },
];
const IMPORT_FILTERS: FileFilter[] = [
  { name: 'Map data (GeoJSON, KML, KMZ, GPX, CSV)', extensions: IMPORT_EXTENSIONS },
  { name: 'GeoJSON', extensions: ['geojson', 'json'] },
  { name: 'Google Earth (KML, KMZ)', extensions: ['kml', 'kmz'] },
  { name: 'GPS (GPX)', extensions: ['gpx'] },
  { name: 'Spreadsheet (CSV)', extensions: ['csv', 'txt'] },
];
const KML_FILTERS: FileFilter[] = [{ name: 'KML', extensions: ['kml'] }];
const HTML_FILTERS: FileFilter[] = [{ name: 'HTML document', extensions: ['html'] }];

/** Accept list for the browser file picker in import mode. */
export const IMPORT_ACCEPT = IMPORT_EXTENSIONS.map((e) => `.${e}`).join(',');

/** How often unsaved work is written to the recovery slot. */
const AUTOSAVE_INTERVAL_MS = 30_000;

export interface FileActionResult {
  ok: boolean;
  /** Short status line for the shell's banner; absent when the user cancelled. */
  message?: string;
}

/**
 * Owns the "current scenario file": Open, Save, Save As, Import and Export,
 * plus the unsaved-changes state.
 *
 * In the desktop app it uses native dialogs and the Rust file commands. Under
 * `ng serve` it falls back to browser downloads, and file picking is left to
 * the caller's <input type="file"> (see `openFromBrowserFile`).
 */
@Injectable({ providedIn: 'root' })
export class ScenarioFileService {
  /** Full path of the open file (desktop) or its file name (browser). */
  readonly currentPath = signal<string | null>(null);
  readonly fileName = computed(() => {
    const path = this.currentPath();
    return path ? path.split(/[\\/]/).pop()! : null;
  });

  // Markers and mission state are immutable: every edit makes new arrays. The
  // scenario is dirty when either differs from what was last opened or saved,
  // so undoing back to the saved state makes it clean again.
  private readonly markers = signal<readonly unknown[] | null>(null);
  private readonly mission = signal<unknown>(null);
  private readonly saved = signal<{ markers: unknown; mission: unknown }>({ markers: null, mission: null });
  readonly dirty = computed(() => {
    const saved = this.saved();
    return this.markers() !== saved.markers || this.mission() !== saved.mission;
  });

  /** Library entry the open scenario came from or was last saved to. */
  readonly libraryId = signal<string | null>(null);
  readonly libraryName = signal<string | null>(null);
  /** Unsaved work found at startup, offered for restore. */
  readonly recovery = signal<AutosaveEntry | null>(null);
  readonly lastAutosave = signal<number | null>(null);
  /** True while unsaved work can't be kept for recovery (storage full). */
  readonly autosaveFailed = signal(false);
  private autosaved: { markers: unknown; mission: unknown } = { markers: null, mission: null };

  constructor(
    private military: MilitaryOperationsService,
    private tauri: TauriBridgeService,
    private library: ScenarioLibraryService
  ) {
    this.military.markers$.subscribe((m) => this.markers.set(m));
    this.military.mission$.subscribe((m) => this.mission.set(m));
    // The starting scenario counts as saved (without touching the recovery slot).
    this.saved.set({ markers: this.markers(), mission: this.mission() });
    void this.checkRecovery();
    setInterval(() => void this.autosave(), AUTOSAVE_INTERVAL_MS);

    void this.tauri.onCloseRequested(async () => {
      if (!this.dirty()) return true;
      if (!this.tauri.runningInTauri) {
        // The browser shows its own prompt; keep the work in case the page goes anyway.
        this.library.writeAutosaveSync(this.military.activeScenarioName, this.military.exportMarkersGeoJSON(), this.military.currentMarkers.length);
        return false;
      }
      const close = await this.tauri.confirm('This scenario has unsaved changes. Close without saving?', 'Unsaved changes');
      if (close) await this.library.clearAutosave().catch(() => undefined);
      return close;
    });
  }

  // ── Autosave and recovery ───────────────────────────────────────────────
  /** Writes unsaved changes to the recovery slot when they changed since the last write. */
  async autosave(): Promise<void> {
    if (!this.dirty()) return;
    const state = { markers: this.markers(), mission: this.mission() };
    if (state.markers === this.autosaved.markers && state.mission === this.autosaved.mission) return;
    try {
      await this.library.writeAutosave(this.military.activeScenarioName, this.military.exportMarkersGeoJSON(), this.military.currentMarkers.length);
      this.autosaved = state;
      this.lastAutosave.set(Date.now());
      this.autosaveFailed.set(false);
    } catch {
      this.autosaveFailed.set(true); // the next tick tries again
    }
  }

  private async checkRecovery(): Promise<void> {
    try {
      const entry = await this.library.readAutosave();
      if (entry?.content) this.recovery.set(entry);
    } catch {
      /* no recovery available */
    }
  }

  /** Loads the recovered work. It stays unsaved until the user saves it. */
  restoreRecovery(): FileActionResult {
    const entry = this.recovery();
    if (!entry) return { ok: false };
    const res = this.military.importMarkersGeoJSON(entry.content, 'replace');
    this.recovery.set(null);
    if (!res.success) return { ok: false, message: `Could not restore: ${res.error}` };
    this.currentPath.set(null);
    this.libraryId.set(null);
    this.libraryName.set(null);
    return { ok: true, message: `Restored unsaved work: ${res.count} markers. Save it to keep it.` };
  }

  async discardRecovery(): Promise<void> {
    this.recovery.set(null);
    await this.library.clearAutosave().catch(() => undefined);
  }

  // ── Scenario library ────────────────────────────────────────────────────
  /** Saves to the library: updates the current entry, or adds a new one. */
  async saveToLibrary(name: string, asNew = false): Promise<FileActionResult> {
    const clean = name.trim() || this.military.activeScenarioName;
    try {
      if (clean !== this.military.activeScenarioName) this.military.renameActiveScenario(clean);
      const entry = await this.library.save(
        asNew ? null : this.libraryId(),
        clean,
        this.military.exportMarkersGeoJSON(),
        this.military.currentMarkers.length
      );
      this.libraryId.set(entry.id);
      this.libraryName.set(entry.name);
      this.markSaved();
      return { ok: true, message: `Saved "${entry.name}" to the library` };
    } catch (err) {
      return { ok: false, message: `Could not save to the library: ${errorText(err)}` };
    }
  }

  async openFromLibrary(entry: LibraryEntry): Promise<FileActionResult> {
    if (!(await this.confirmDiscard('Open another scenario'))) return { ok: false };
    try {
      const res = this.military.importMarkersGeoJSON(await this.library.load(entry.id), 'replace');
      if (!res.success) return { ok: false, message: `Could not open "${entry.name}": ${res.error}` };
      this.currentPath.set(null);
      this.libraryId.set(entry.id);
      this.libraryName.set(entry.name);
      this.markSaved();
      return { ok: true, message: `Opened "${entry.name}" from the library: ${res.count} markers` };
    } catch (err) {
      return { ok: false, message: `Could not open "${entry.name}": ${errorText(err)}` };
    }
  }

  async deleteFromLibrary(entry: LibraryEntry): Promise<FileActionResult> {
    try {
      await this.library.remove(entry.id);
      if (this.libraryId() === entry.id) {
        this.libraryId.set(null);
        this.libraryName.set(null);
      }
      return { ok: true, message: `Deleted "${entry.name}" from the library` };
    } catch (err) {
      return { ok: false, message: `Could not delete "${entry.name}": ${errorText(err)}` };
    }
  }

  get isDesktop(): boolean {
    return this.tauri.runningInTauri;
  }

  /** Asks before discarding unsaved changes. True means "go ahead". */
  async confirmDiscard(action: string): Promise<boolean> {
    if (!this.dirty()) return true;
    return this.tauri.confirm(
      `This scenario has unsaved changes. ${action} anyway and lose them?`,
      'Unsaved changes'
    );
  }

  // ── Open (replace the scenario) ─────────────────────────────────────────
  /** Desktop only: native Open dialog. In a browser, use openFromBrowserFile. */
  async open(): Promise<FileActionResult> {
    if (!(await this.confirmDiscard('Open another file'))) return { ok: false };
    const path = await this.tauri.openFileDialog(SCENARIO_FILTERS);
    if (!path) return { ok: false };
    try {
      return this.loadContent(await this.tauri.readTextFile(path), path);
    } catch (err) {
      return { ok: false, message: `Could not open ${basename(path)}: ${errorText(err)}` };
    }
  }

  /** Browser fallback for Open, fed by an <input type="file">. */
  async openFromBrowserFile(file: File): Promise<FileActionResult> {
    return this.loadContent(await file.text(), file.name);
  }

  private loadContent(content: string, path: string): FileActionResult {
    const res = this.military.importMarkersGeoJSON(content, 'replace');
    if (!res.success) {
      return { ok: false, message: `Could not open ${basename(path)}: ${res.error}` };
    }
    this.currentPath.set(path);
    this.libraryId.set(null);
    this.libraryName.set(null);
    this.markSaved();
    const skipped = res.skipped ? ` (${res.skipped} unsupported features skipped)` : '';
    return { ok: true, message: `Opened ${basename(path)}: ${res.count} markers${skipped}` };
  }

  // ── Save / Save As ──────────────────────────────────────────────────────
  async save(): Promise<FileActionResult> {
    const path = this.currentPath();
    // Opened from (or last saved to) the library: save back there.
    if (!path && this.libraryId()) return this.saveToLibrary(this.military.activeScenarioName);
    if (!this.isDesktop || !path) return this.saveAs();
    return this.writeTo(path);
  }

  async saveAs(): Promise<FileActionResult> {
    const suggested = this.fileName() ?? `${slugify(this.military.activeScenarioName)}.geojson`;
    if (!this.isDesktop) {
      downloadText(suggested, this.military.exportMarkersGeoJSON());
      this.currentPath.set(suggested);
      this.markSaved();
      return { ok: true, message: `Downloaded ${suggested}` };
    }
    const path = await this.tauri.saveFileDialog(this.currentPath() ?? suggested, SCENARIO_FILTERS);
    if (!path) return { ok: false };
    return this.writeTo(path);
  }

  private async writeTo(path: string): Promise<FileActionResult> {
    try {
      await this.tauri.writeTextFile(path, this.military.exportMarkersGeoJSON());
      this.currentPath.set(path);
      this.markSaved();
      return { ok: true, message: `Saved ${basename(path)}` };
    } catch (err) {
      return { ok: false, message: `Could not save ${basename(path)}: ${errorText(err)}` };
    }
  }

  // ── Import (merge) / Export (copy) ──────────────────────────────────────
  /** Desktop only: adds a file's features (GeoJSON, KML, KMZ, GPX, CSV) to the current scenario. */
  async importMerge(): Promise<FileActionResult> {
    const path = await this.tauri.openFileDialog(IMPORT_FILTERS);
    if (!path) return { ok: false };
    const name = basename(path);
    try {
      const data = formatFromName(name) === 'kmz' ? await this.tauri.readBinaryFile(path) : await this.tauri.readTextFile(path);
      return this.mergeContent(data, name);
    } catch (err) {
      return { ok: false, message: `Could not import ${name}: ${errorText(err)}` };
    }
  }

  async importFromBrowserFile(file: File): Promise<FileActionResult> {
    const data = formatFromName(file.name) === 'kmz' ? new Uint8Array(await file.arrayBuffer()) : await file.text();
    return this.mergeContent(data, file.name);
  }

  private async mergeContent(content: string | Uint8Array, name: string): Promise<FileActionResult> {
    let collection;
    try {
      collection = await (await geoFormats()).readFeatureCollection(name, content);
    } catch (err) {
      return { ok: false, message: `Import failed: ${errorText(err)}` };
    }
    const res = this.military.importMarkersGeoJSON(collection as unknown as Record<string, unknown>, 'merge');
    if (!res.success) return { ok: false, message: `Import failed: ${res.error}` };
    const skipped = res.skipped ? `, ${res.skipped} unsupported skipped` : '';
    return { ok: true, message: `Imported ${res.count} marker${res.count === 1 ? '' : 's'} from ${name}${skipped}` };
  }

  /** The scenario as KML (Google Earth, ATAK and most GIS tools). */
  async exportKml(): Promise<FileActionResult> {
    const name = this.military.activeScenarioName;
    const { markersToKml } = await geoFormats();
    return this.writeExport(`${slugify(name)}_${timestamp()}.kml`, markersToKml(this.military.currentMarkers, name), KML_FILTERS, 'application/vnd.google-earth.kml+xml');
  }

  /** Saves a finished briefing document (see utils/briefing). */
  async exportBriefing(html: string): Promise<FileActionResult> {
    return this.writeExport(`briefing_${slugify(this.military.activeScenarioName)}_${timestamp()}.html`, html, HTML_FILTERS, 'text/html');
  }

  private async writeExport(suggested: string, content: string, filters: FileFilter[], mime: string): Promise<FileActionResult> {
    if (!this.isDesktop) {
      downloadText(suggested, content, mime);
      return { ok: true, message: `Downloaded ${suggested}` };
    }
    const path = await this.tauri.saveFileDialog(suggested, filters);
    if (!path) return { ok: false };
    try {
      await this.tauri.writeTextFile(path, content);
      return { ok: true, message: `Exported ${basename(path)}` };
    } catch (err) {
      return { ok: false, message: `Export failed: ${errorText(err)}` };
    }
  }

  /** Writes a copy without changing the current file or the saved state. */
  async exportCopy(): Promise<FileActionResult> {
    const suggested = `${slugify(this.military.activeScenarioName)}_${timestamp()}.geojson`;
    const content = this.military.exportMarkersGeoJSON();
    if (!this.isDesktop) {
      downloadText(suggested, content);
      return { ok: true, message: `Exported ${suggested}` };
    }
    const path = await this.tauri.saveFileDialog(suggested, SCENARIO_FILTERS);
    if (!path) return { ok: false };
    try {
      await this.tauri.writeTextFile(path, content);
      return { ok: true, message: `Exported ${basename(path)}` };
    } catch (err) {
      return { ok: false, message: `Export failed: ${errorText(err)}` };
    }
  }

  /** The current state is saved: it is no longer dirty and the recovery slot is not needed. */
  private markSaved(): void {
    this.saved.set({ markers: this.markers(), mission: this.mission() });
    this.autosaved = { markers: null, mission: null };
    void this.library.clearAutosave().catch(() => undefined);
  }
}

function basename(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'scenario';
}

function timestamp(): string {
  return new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function downloadText(filename: string, content: string, mime = 'application/geo+json'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
