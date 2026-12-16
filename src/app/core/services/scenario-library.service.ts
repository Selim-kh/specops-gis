import { Injectable, inject } from '@angular/core';
import { TauriBridgeService } from './tauri-bridge.service';

export interface LibraryEntry {
  id: string;
  name: string;
  /** Milliseconds since the epoch. */
  updatedAt: number;
  markerCount: number;
  sizeBytes: number;
}

export interface AutosaveEntry {
  name: string;
  savedAt: number;
  markerCount: number;
  content: string;
}

const INDEX_KEY = 'specops.library.index';
const ITEM_KEY = 'specops.library.item.';
const AUTOSAVE_KEY = 'specops.autosave';

/**
 * Scenarios kept inside the app, so they can be listed and reopened without
 * hunting for files, plus a single autosave slot for crash recovery.
 *
 * The desktop app stores them in SQLite in its data folder (src-tauri/src/library.rs).
 * Under `ng serve` the same API uses localStorage, which holds a few MB.
 */
@Injectable({ providedIn: 'root' })
export class ScenarioLibraryService {
  private readonly tauri = inject(TauriBridgeService);

  get storageLabel(): string {
    return this.tauri.runningInTauri ? 'Stored in the app’s local database' : 'Stored in this browser (desktop app: local database)';
  }

  async list(): Promise<LibraryEntry[]> {
    if (this.tauri.runningInTauri) return this.tauri.invoke<LibraryEntry[]>('library_list');
    return this.readIndex().sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** Saves a scenario: replaces entry `id`, or adds a new entry when id is null. */
  async save(id: string | null, name: string, content: string, markerCount: number): Promise<LibraryEntry> {
    if (this.tauri.runningInTauri) {
      return this.tauri.invoke<LibraryEntry>('library_save', { id, name, content, markerCount });
    }
    const entry: LibraryEntry = {
      id: id ?? `sc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name,
      updatedAt: Date.now(),
      markerCount,
      sizeBytes: content.length,
    };
    try {
      localStorage.setItem(ITEM_KEY + entry.id, content);
    } catch {
      throw new Error('browser storage is full: delete older scenarios or export this one to a file');
    }
    this.writeIndex([entry, ...this.readIndex().filter((e) => e.id !== entry.id)]);
    return entry;
  }

  async load(id: string): Promise<string> {
    if (this.tauri.runningInTauri) return this.tauri.invoke<string>('library_load', { id });
    const content = localStorage.getItem(ITEM_KEY + id);
    if (content === null) throw new Error('this scenario is no longer in the library');
    return content;
  }

  async remove(id: string): Promise<void> {
    if (this.tauri.runningInTauri) return this.tauri.invoke<void>('library_delete', { id });
    localStorage.removeItem(ITEM_KEY + id);
    this.writeIndex(this.readIndex().filter((e) => e.id !== id));
  }

  // ── Autosave (one slot) ───────────────────────────────────────────────────
  async writeAutosave(name: string, content: string, markerCount: number): Promise<void> {
    if (this.tauri.runningInTauri) {
      await this.tauri.invoke('autosave_write', { name, content, markerCount });
      return;
    }
    if (!this.writeAutosaveSync(name, content, markerCount)) throw new Error('browser storage is full');
  }

  /** Browser only: synchronous, so it can run while the page unloads. False when storage is full. */
  writeAutosaveSync(name: string, content: string, markerCount: number): boolean {
    const entry: AutosaveEntry = { name, savedAt: Date.now(), markerCount, content };
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(entry));
      return true;
    } catch {
      return false;
    }
  }

  async readAutosave(): Promise<AutosaveEntry | null> {
    if (this.tauri.runningInTauri) return this.tauri.invoke<AutosaveEntry | null>('autosave_read');
    try {
      const entry = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) ?? 'null') as AutosaveEntry | null;
      return entry && typeof entry.content === 'string' ? entry : null;
    } catch {
      return null;
    }
  }

  async clearAutosave(): Promise<void> {
    if (this.tauri.runningInTauri) {
      await this.tauri.invoke('autosave_clear');
      return;
    }
    localStorage.removeItem(AUTOSAVE_KEY);
  }

  private readIndex(): LibraryEntry[] {
    try {
      const list = JSON.parse(localStorage.getItem(INDEX_KEY) ?? '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  private writeIndex(list: LibraryEntry[]): void {
    localStorage.setItem(INDEX_KEY, JSON.stringify(list));
  }
}
