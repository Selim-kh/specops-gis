import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, inject, output, signal } from '@angular/core';
import { MilitaryOperationsService } from '../../core/services/military-operations.service';
import { FileActionResult, ScenarioFileService } from '../../core/services/scenario-file.service';
import { LibraryEntry, ScenarioLibraryService } from '../../core/services/scenario-library.service';

/** Scenario library: save the open scenario into the app, and list / open / delete saved ones. */
@Component({
  selector: 'app-scenario-library',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lib-backdrop" (click)="closed.emit()">
      <div class="lib" role="dialog" aria-modal="true" aria-labelledby="lib-title" (click)="$event.stopPropagation()">
        <div class="lib-head">
          <h2 id="lib-title">Scenario Library</h2>
          <span class="muted">{{ library.storageLabel }}</span>
          <button class="close" (click)="closed.emit()" title="Close (Esc)">✕</button>
        </div>

        <div class="save-row">
          <input #nameInput id="lib-name" [value]="name()" (input)="name.set($any($event.target).value)" (keydown.enter)="save(false)" placeholder="Scenario name" aria-label="Scenario name" />
          <button class="btn" (click)="save(false)" [disabled]="busy()" id="lib-save">{{ file.libraryId() ? 'Update in library' : 'Save to library' }}</button>
          @if (file.libraryId()) {
            <button class="btn ghost" (click)="save(true)" [disabled]="busy()" id="lib-save-new">Save as new</button>
          }
        </div>

        <div class="list-head">
          <input class="search" placeholder="Filter…" [value]="query()" (input)="query.set($any($event.target).value)" aria-label="Filter saved scenarios" />
          <span class="muted">{{ filtered().length }} of {{ entries().length }} saved</span>
        </div>

        <div class="list" role="list">
          @for (e of filtered(); track e.id) {
            <div class="item" role="listitem" [class.current]="e.id === file.libraryId()">
              <div class="info">
                <div class="name">{{ e.name }} @if (e.id === file.libraryId()) { <span class="tag">OPEN</span> }</div>
                <div class="meta">{{ when(e.updatedAt) }} · {{ e.markerCount }} markers · {{ size(e.sizeBytes) }}</div>
              </div>
              <button class="btn small" (click)="open(e)" [disabled]="busy()">Open</button>
              <button class="icon-btn" (click)="remove(e)" [disabled]="busy()" title="Delete from the library">✕</button>
            </div>
          } @empty {
            <div class="empty">{{ entries().length ? 'No scenario matches the filter.' : 'Nothing saved yet. Name the open scenario above and save it.' }}</div>
          }
        </div>
        @if (error()) {
          <div class="error" role="alert">{{ error() }}</div>
        }
      </div>
    </div>
  `,
  styles: `
    .lib-backdrop { position: fixed; inset: 0; z-index: 3000; background: rgba(1, 4, 9, 0.6); display: flex; align-items: center; justify-content: center; }
    .lib { width: min(600px, calc(100vw - 40px)); max-height: calc(100vh - 80px); display: flex; flex-direction: column; background: #0d1117; border: 1px solid rgba(0, 212, 255, 0.35); border-radius: 10px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6); color: #c9d1d9; font-size: 12px; }
    .lib-head { display: flex; align-items: baseline; gap: 12px; padding: 12px 14px; border-bottom: 1px solid rgba(48, 54, 61, 0.9); }
    h2 { margin: 0; font-size: 13px; letter-spacing: 1px; text-transform: uppercase; color: #00d4ff; }
    .muted { color: #6e7681; font-size: 11px; }
    .close { margin-left: auto; background: none; border: none; color: #8b949e; cursor: pointer; font-size: 14px; }
    .save-row, .list-head { display: flex; gap: 6px; align-items: center; padding: 12px 14px 0; }
    .list-head { justify-content: space-between; padding-bottom: 6px; }
    input { background: #161b22; border: 1px solid rgba(48, 54, 61, 0.9); color: #e6edf3; border-radius: 5px; height: 28px; padding: 0 8px; font-size: 12px; }
    input:focus { outline: none; border-color: #00d4ff; }
    #lib-name { flex: 1; }
    .search { width: 200px; height: 24px; }
    .btn { height: 28px; padding: 0 12px; border-radius: 5px; border: 1px solid rgba(0, 212, 255, 0.5); background: rgba(0, 212, 255, 0.12); color: #00d4ff; cursor: pointer; font-size: 11.5px; white-space: nowrap; }
    .btn:hover:not(:disabled) { background: rgba(0, 212, 255, 0.22); }
    .btn:disabled { opacity: 0.5; cursor: default; }
    .btn.ghost { border-color: rgba(48, 54, 61, 0.9); background: none; color: #8b949e; }
    .btn.small { height: 24px; padding: 0 10px; }
    .list { overflow: auto; padding: 0 14px 14px; display: flex; flex-direction: column; gap: 4px; min-height: 120px; }
    .item { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid rgba(48, 54, 61, 0.7); border-radius: 6px; background: #161b22; }
    .item.current { border-color: rgba(0, 212, 255, 0.45); }
    .info { flex: 1; min-width: 0; }
    .name { font-weight: 600; color: #e6edf3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tag { font-size: 9px; font-weight: 800; color: #22c55e; letter-spacing: 0.6px; margin-left: 4px; }
    .meta { font-size: 10.5px; color: #6e7681; margin-top: 2px; }
    .icon-btn { background: none; border: none; color: #6e7681; cursor: pointer; padding: 2px 6px; }
    .icon-btn:hover { color: #ef4444; }
    .empty { color: #6e7681; padding: 24px 4px; text-align: center; }
    .error { color: #fca5a5; padding: 0 14px 12px; font-size: 11.5px; }
  `,
})
export class ScenarioLibraryComponent implements OnInit {
  readonly library = inject(ScenarioLibraryService);
  readonly file = inject(ScenarioFileService);
  private readonly military = inject(MilitaryOperationsService);

  readonly closed = output<void>();
  /** Status line for the app banner. */
  readonly notify = output<string>();

  readonly entries = signal<LibraryEntry[]>([]);
  readonly query = signal('');
  readonly name = signal(this.military.activeScenarioName);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.entries().filter((e) => e.name.toLowerCase().includes(q)) : this.entries();
  });

  ngOnInit(): void {
    void this.refresh();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closed.emit();
  }

  async refresh(): Promise<void> {
    try {
      this.entries.set(await this.library.list());
    } catch (err) {
      this.error.set(`Could not read the library: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async save(asNew: boolean): Promise<void> {
    await this.run(() => this.file.saveToLibrary(this.name(), asNew));
    await this.refresh();
  }

  async open(entry: LibraryEntry): Promise<void> {
    const res = await this.run(() => this.file.openFromLibrary(entry));
    if (res?.ok) this.closed.emit();
  }

  async remove(entry: LibraryEntry): Promise<void> {
    if (!window.confirm(`Delete "${entry.name}" from the library? This cannot be undone.`)) return;
    await this.run(() => this.file.deleteFromLibrary(entry));
    await this.refresh();
  }

  when(ms: number): string {
    const d = new Date(ms);
    const mins = Math.round((Date.now() - ms) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }

  size(bytes: number): string {
    return bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
  }

  private async run(action: () => Promise<FileActionResult>): Promise<FileActionResult | null> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await action();
      if (res.message) (res.ok ? this.notify.emit(res.message) : this.error.set(res.message));
      return res;
    } finally {
      this.busy.set(false);
    }
  }
}
