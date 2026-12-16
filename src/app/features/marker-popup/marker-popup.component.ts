import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import {
  FACTION_CONFIG,
  FactionStatus,
  TacticalMarker,
  VERIFICATION_CONFIG,
  VerificationStatus,
} from '../../core/models/military.model';
import { MilitaryOperationsService } from '../../core/services/military-operations.service';
import { AttachmentsComponent } from '../attachments/attachments.component';
import { TacticalIconService } from '../../core/services/tactical-icon.service';

/** Small window in the map corner with the main settings of the selected marker. */
@Component({
  selector: 'app-marker-popup',
  standalone: true,
  imports: [AttachmentsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Keyed by id, so a half-typed value never carries over to the next marker. -->
    @for (m of [marker()]; track m.id) {
      <section class="popup" id="marker-popup" [attr.aria-label]="'Settings for ' + m.name" [style.--accent]="accent()">
        <header>
          <img [src]="icon()" alt="" />
          <div class="heading">
            <strong>{{ m.name }}</strong>
            <span>{{ m.typeName }}</span>
          </div>
          <button class="close" (click)="closed.emit()" title="Close and deselect" aria-label="Close" id="popup-close">✕</button>
        </header>

        <div class="fields">
          <label>Name
            <input type="text" id="popup-name" [value]="m.name" (change)="setName(m.id, $any($event.target))" (keydown.enter)="$any($event.target).blur()" />
          </label>
          <div class="pair">
            <label>Faction
              <select id="popup-faction" (change)="ops.updateMarkerFaction(m.id, $any($event.target).value)">
                @for (f of factions; track f) {
                  <option [value]="f" [selected]="f === m.faction">{{ factionConfig[f].label }}</option>
                }
              </select>
            </label>
            <label>Status
              <select id="popup-status" (change)="ops.updateMarkerVerification(m.id, $any($event.target).value)">
                @for (v of statuses; track v) {
                  <option [value]="v" [selected]="v === m.verification">{{ statusConfig[v].label }}</option>
                }
              </select>
            </label>
          </div>
          <label>Description
            <textarea rows="2" id="popup-description" [value]="m.description" (change)="setDescription(m.id, $any($event.target).value)"></textarea>
          </label>
          <app-attachments [marker]="m" />
          <label class="check">
            <input type="checkbox" id="popup-visible" [checked]="m.visible" (change)="ops.toggleMarkerVisibility(m.id)" />
            Visible on map
          </label>
        </div>

        <footer>
          <button (click)="center.emit()" id="popup-center">Center</button>
          <button (click)="duplicate.emit()" id="popup-duplicate">Duplicate</button>
          <button (click)="details.emit()" id="popup-details" title="Open every setting in the sidebar">More…</button>
          <button class="danger" (click)="remove.emit()" id="popup-delete">Delete</button>
        </footer>
      </section>
    }
  `,
  styles: [`
    :host { position: absolute; top: 14px; right: 16px; z-index: 120; width: 272px; max-width: calc(100% - 32px); max-height: calc(100% - 28px); overflow-y: auto; }
    .popup {
      background: rgba(13, 17, 23, 0.96); border: 1px solid rgba(48, 54, 61, 0.9); border-top: 2px solid var(--accent);
      border-radius: 8px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6); color: #e6edf3; font-size: 12px;
    }
    header { display: flex; align-items: center; gap: 9px; padding: 10px 10px 8px 12px; }
    header img { width: 30px; height: 30px; flex-shrink: 0; }
    .heading { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .heading strong { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .heading span { font-size: 11px; color: #8b949e; }
    .fields { display: flex; flex-direction: column; gap: 9px; padding: 2px 12px 11px; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    label { display: flex; flex-direction: column; gap: 4px; min-width: 0; font-size: 11px; color: #8b949e; }
    .check { flex-direction: row; align-items: center; gap: 7px; color: #c9d1d9; font-size: 12px; cursor: pointer; }
    .check input { accent-color: #00d4ff; margin: 0; }
    input[type='text'], select, textarea {
      width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 5px; border: 1px solid #30363d;
      background: #0d1117; color: #e6edf3; font: inherit; font-size: 12px;
    }
    textarea { resize: vertical; min-height: 40px; }
    footer { display: flex; gap: 5px; padding: 9px 12px; border-top: 1px solid rgba(48, 54, 61, 0.7); }
    button { font: inherit; cursor: pointer; border-radius: 5px; border: 1px solid #30363d; background: #161b22; color: #c9d1d9; }
    footer button { flex: 1 1 auto; padding: 5px 6px; font-size: 11px; }
    button:hover { border-color: #00d4ff; color: #e6edf3; }
    .danger { color: #f87171; }
    .danger:hover { border-color: #ef4444; color: #fca5a5; }
    .close { border: 0; background: none; padding: 4px 6px; color: #8b949e; }
    :is(button, input, select, textarea):focus-visible { outline: 2px solid #00d4ff; outline-offset: 1px; }
  `],
})
export class MarkerPopupComponent {
  readonly marker = input.required<TacticalMarker>();
  readonly closed = output<void>();
  readonly center = output<void>();
  readonly duplicate = output<void>();
  readonly details = output<void>();
  readonly remove = output<void>();

  readonly ops = inject(MilitaryOperationsService);
  private readonly icons = inject(TacticalIconService);

  readonly factionConfig = FACTION_CONFIG;
  readonly statusConfig = VERIFICATION_CONFIG;
  readonly factions = Object.keys(FACTION_CONFIG) as FactionStatus[];
  readonly statuses = Object.keys(VERIFICATION_CONFIG) as VerificationStatus[];

  readonly accent = computed(() => FACTION_CONFIG[this.marker().faction].color);
  readonly icon = computed(() => {
    const { symbolIcon, faction, verification } = this.marker();
    return this.icons.generateMarkerDataUrl({ symbolIcon, faction, verification, size: 30 });
  });

  setName(id: string, field: HTMLInputElement): void {
    const name = field.value.trim();
    const m = this.find(id);
    if (!m || name === m.name) return;
    if (!name) {
      field.value = m.name; // a marker always keeps a name
      return;
    }
    this.ops.updateMarker({ ...m, name }, `Renamed to ${name}`);
  }

  setDescription(id: string, description: string): void {
    const m = this.find(id);
    if (m && description !== m.description) this.ops.updateMarker({ ...m, description }, 'Edited description');
  }

  private find(id: string): TacticalMarker | undefined {
    return this.ops.currentMarkers.find((m) => m.id === id);
  }
}
