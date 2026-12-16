import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, linkedSignal, output, untracked, viewChild } from '@angular/core';
import { FACTION_CONFIG, TacticalMarker, VERIFICATION_CONFIG, VerificationStatus } from '../../core/models/military.model';
import { MilitaryOperationsService } from '../../core/services/military-operations.service';
import { formatCoordinate } from '../../core/utils/mgrs';
import { AttachmentsComponent } from '../attachments/attachments.component';

/**
 * What an intel marker opens: the report to read, with its photos and files.
 * The report text is the marker's description. An empty report opens ready to write.
 */
@Component({
  selector: 'app-intel-window',
  standalone: true,
  imports: [AttachmentsComponent, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(dragover)': '$event.preventDefault()', '(drop)': 'onDrop($event)' },
  template: `
    @for (m of [marker()]; track m.id) {
      <section class="window" id="intel-window" [attr.aria-label]="'Intel report: ' + m.name" [style.--accent]="factionConfig[m.faction].color">
        <header>
          <div class="heading">
            <span class="kicker">Intel report</span>
            @if (editing()) {
              <input type="text" id="intel-title" aria-label="Title" [value]="m.name" (change)="setTitle($any($event.target))" (keydown.escape)="stopEditing($event)" />
            } @else {
              <strong>{{ m.name }}</strong>
            }
          </div>
          <button class="close" (click)="closed.emit()" title="Close" aria-label="Close" id="intel-close">✕</button>
        </header>

        <div class="body">
          @if (editing()) {
            <label>Report
              <textarea #report rows="9" id="intel-report" placeholder="What was seen, when, and by whom" [value]="m.description"
                (change)="save({ description: $any($event.target).value }, 'Edited report')" (keydown.escape)="stopEditing($event)"></textarea>
            </label>
            <div class="pair">
              <label>Source
                <input type="text" id="intel-source" [value]="m.source" (change)="save({ source: $any($event.target).value.trim() }, 'Edited source')" (keydown.escape)="stopEditing($event)" />
              </label>
              <label>Status
                <select id="intel-status" (change)="setStatus($any($event.target).value)">
                  @for (v of statuses; track v) { <option [value]="v" [selected]="v === m.verification">{{ statusConfig[v].label }}</option> }
                </select>
              </label>
            </div>
          } @else {
            <dl>
              <dt>Status</dt><dd>{{ statusConfig[m.verification].label }}</dd>
              <dt>Source</dt><dd>{{ m.source || 'Not given' }}</dd>
              <dt>Location</dt><dd>{{ location() }}</dd>
              <dt>Added</dt><dd>{{ m.createdAt | date: 'd MMM yyyy, HH:mm' }}</dd>
            </dl>
            @if (m.description) { <p class="report" id="intel-text">{{ m.description }}</p> } @else { <p class="empty">No report written yet.</p> }
          }
          <app-attachments [marker]="m" [large]="true" />
        </div>

        <footer>
          <button class="primary" (click)="editing.set(!editing())" id="intel-edit">{{ editing() ? 'Done' : 'Edit' }}</button>
          <button (click)="center.emit()" id="intel-center">Center</button>
          <button (click)="details.emit()" title="Open every setting in the sidebar" id="intel-details">More…</button>
          <button class="danger" (click)="remove.emit()" id="intel-delete">Delete</button>
        </footer>
      </section>
    }
  `,
  styles: [`
    :host { position: absolute; top: 14px; right: 16px; z-index: 120; width: 380px; max-width: calc(100% - 32px); max-height: calc(100% - 28px); display: flex; }
    .window {
      display: flex; flex-direction: column; width: 100%; min-height: 0; background: rgba(13, 17, 23, 0.97); border: 1px solid rgba(48, 54, 61, 0.9);
      border-top: 2px solid var(--accent); border-radius: 8px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6); color: #e6edf3; font-size: 12px;
    }
    header { display: flex; align-items: flex-start; gap: 9px; padding: 11px 10px 9px 14px; }
    .heading { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .heading strong { font-size: 15px; line-height: 1.3; overflow-wrap: anywhere; }
    .kicker { font-size: 11px; color: var(--accent); }
    .body { display: flex; flex-direction: column; gap: 11px; padding: 0 14px 12px; overflow-y: auto; min-height: 0; }
    dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 0; }
    dt { color: #8b949e; }
    dd { margin: 0; overflow-wrap: anywhere; }
    .report { margin: 0; font-size: 13px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
    .empty { margin: 0; color: #8b949e; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    label { display: flex; flex-direction: column; gap: 4px; min-width: 0; font-size: 11px; color: #8b949e; }
    input, select, textarea {
      width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 5px; border: 1px solid #30363d;
      background: #0d1117; color: #e6edf3; font: inherit; font-size: 12px;
    }
    textarea { resize: vertical; min-height: 90px; font-size: 13px; line-height: 1.5; }
    footer { display: flex; gap: 5px; padding: 9px 14px; border-top: 1px solid rgba(48, 54, 61, 0.7); }
    button { font: inherit; cursor: pointer; border-radius: 5px; border: 1px solid #30363d; background: #161b22; color: #c9d1d9; }
    footer button { flex: 1; padding: 5px 6px; font-size: 11px; }
    button:hover { border-color: #00d4ff; color: #e6edf3; }
    .primary { border-color: rgba(0, 212, 255, 0.5); color: #00d4ff; }
    .danger { color: #f87171; }
    .danger:hover { border-color: #ef4444; color: #fca5a5; }
    .close { border: 0; background: none; padding: 4px 6px; color: #8b949e; }
    :is(button, input, select, textarea):focus-visible { outline: 2px solid #00d4ff; outline-offset: 1px; }
  `],
})
export class IntelWindowComponent {
  readonly marker = input.required<TacticalMarker>();
  readonly closed = output<void>();
  readonly center = output<void>();
  readonly details = output<void>();
  readonly remove = output<void>();

  private readonly ops = inject(MilitaryOperationsService);
  private readonly attachments = viewChild(AttachmentsComponent);
  private readonly report = viewChild<ElementRef<HTMLTextAreaElement>>('report');

  readonly factionConfig = FACTION_CONFIG;
  readonly statusConfig = VERIFICATION_CONFIG;
  readonly statuses = Object.keys(VERIFICATION_CONFIG) as VerificationStatus[];

  private readonly id = computed(() => this.marker().id);
  /** Decided once per marker, so adding a photo doesn't end the writing. */
  readonly editing = linkedSignal<string, boolean>({
    source: this.id,
    computation: () => untracked(() => !this.marker().description && !this.marker().attachments.length),
  });
  readonly location = computed(() => {
    const g = this.marker().geometry;
    if (g.type !== 'Point') return '—';
    return formatCoordinate(g.coordinates[1], g.coordinates[0], this.ops.currentDisplayOptions.coordFormat);
  });

  setTitle(field: HTMLInputElement): void {
    const name = field.value.trim();
    if (name) this.save({ name }, `Renamed to ${name}`);
    else field.value = this.marker().name;
  }

  setStatus(status: VerificationStatus): void {
    this.ops.updateMarkerVerification(this.marker().id, status);
  }

  save(change: Partial<TacticalMarker>, summary: string): void {
    const now = this.ops.currentMarkers.find((m) => m.id === this.marker().id);
    if (!now || Object.entries(change).every(([k, v]) => now[k as keyof TacticalMarker] === v)) return;
    this.ops.updateMarker({ ...now, ...change }, summary);
  }

  /** Esc keeps what was typed and returns to reading; a second Esc closes the window. */
  stopEditing(e: Event): void {
    e.stopPropagation();
    (e.target as HTMLElement).blur(); // saves through (change)
    this.editing.set(false);
  }

  onDrop(e: DragEvent): void {
    if (e.defaultPrevented) return; // the attachments box took it
    e.preventDefault();
    void this.attachments()?.add([...(e.dataTransfer?.files ?? [])]);
  }
}
