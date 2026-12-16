import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { FACTION_CONFIG, FactionStatus, TacticalMarker, VERIFICATION_CONFIG, VerificationStatus } from '../../core/models/military.model';
import { MilitaryOperationsService } from '../../core/services/military-operations.service';

/** Corner window while several markers are selected: each change applies to all of them, as one undo step. */
@Component({
  selector: 'app-group-popup',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="popup" id="group-popup" [attr.aria-label]="markers().length + ' markers selected'">
      <header>
        <strong>{{ markers().length }} selected</strong>
        <button class="close" (click)="ops.selectMarker(null)" title="Close and deselect (Esc)" aria-label="Close" id="group-close">✕</button>
      </header>
      <ul>
        @for (m of markers(); track m.id) {
          <li>
            <i [style.background]="factionConfig[m.faction].color"></i>
            <span>{{ m.name }}</span>
            <button (click)="ops.toggleInSelection(m.id)" [attr.aria-label]="'Remove ' + m.name + ' from the selection'" title="Remove from the selection">✕</button>
          </li>
        }
      </ul>
      <div class="pair">
        <label>Faction
          <select id="group-faction" (change)="setFaction($any($event.target).value)">
            <option value="" disabled [selected]="!faction()">Mixed</option>
            @for (f of factions; track f) { <option [value]="f" [selected]="f === faction()">{{ factionConfig[f].label }}</option> }
          </select>
        </label>
        <label>Status
          <select id="group-status" (change)="setStatus($any($event.target).value)">
            <option value="" disabled [selected]="!status()">Mixed</option>
            @for (v of statuses; track v) { <option [value]="v" [selected]="v === status()">{{ statusConfig[v].label }}</option> }
          </select>
        </label>
      </div>
      <footer>
        <button (click)="toggleVisible()" id="group-visible">{{ anyVisible() ? 'Hide' : 'Show' }}</button>
        <button (click)="duplicate.emit()" id="group-duplicate">Duplicate</button>
        <button class="danger" (click)="remove.emit()" id="group-delete">Delete</button>
      </footer>
    </section>
  `,
  styles: [`
    :host { position: absolute; top: 14px; right: 16px; z-index: 120; width: 272px; max-width: calc(100% - 32px); }
    .popup { background: rgba(13, 17, 23, 0.96); border: 1px solid rgba(48, 54, 61, 0.9); border-top: 2px solid #00d4ff; border-radius: 8px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6); color: #e6edf3; font-size: 12px; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 10px 10px 6px 12px; font-size: 13px; }
    ul { list-style: none; margin: 0; padding: 0 12px 8px; max-height: 168px; overflow-y: auto; }
    li { display: flex; align-items: center; gap: 8px; padding: 3px 0; }
    li i { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
    li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #c9d1d9; }
    li button, .close { border: 0; background: none; color: #8b949e; padding: 2px 6px; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 2px 12px 11px; }
    label { display: flex; flex-direction: column; gap: 4px; min-width: 0; font-size: 11px; color: #8b949e; }
    select { width: 100%; padding: 6px 8px; border-radius: 5px; border: 1px solid #30363d; background: #0d1117; color: #e6edf3; font: inherit; font-size: 12px; }
    footer { display: flex; gap: 5px; padding: 9px 12px; border-top: 1px solid rgba(48, 54, 61, 0.7); }
    button { font: inherit; cursor: pointer; border-radius: 5px; border: 1px solid #30363d; background: #161b22; color: #c9d1d9; }
    footer button { flex: 1; padding: 5px 6px; font-size: 11px; }
    button:hover { border-color: #00d4ff; color: #e6edf3; }
    .danger { color: #f87171; }
    .danger:hover { border-color: #ef4444; color: #fca5a5; }
    :is(button, select):focus-visible { outline: 2px solid #00d4ff; outline-offset: 1px; }
  `],
})
export class GroupPopupComponent {
  readonly markers = input.required<TacticalMarker[]>();
  readonly duplicate = output<void>();
  readonly remove = output<void>();
  readonly ops = inject(MilitaryOperationsService);

  readonly factionConfig = FACTION_CONFIG;
  readonly statusConfig = VERIFICATION_CONFIG;
  readonly factions = Object.keys(FACTION_CONFIG) as FactionStatus[];
  readonly statuses = Object.keys(VERIFICATION_CONFIG) as VerificationStatus[];

  /** The value all selected markers share, or null when they differ. */
  readonly faction = computed(() => same(this.markers().map((m) => m.faction)));
  readonly status = computed(() => same(this.markers().map((m) => m.verification)));
  readonly anyVisible = computed(() => this.markers().some((m) => m.visible));

  setFaction(faction: FactionStatus): void {
    this.ops.updateMarkers(this.ids(), () => ({ faction }), `Faction changed to ${FACTION_CONFIG[faction].label}`);
  }

  setStatus(verification: VerificationStatus): void {
    this.ops.updateMarkers(this.ids(), () => ({ verification }), `Status changed to ${VERIFICATION_CONFIG[verification].label}`);
  }

  toggleVisible(): void {
    const visible = !this.anyVisible();
    this.ops.updateMarkers(this.ids(), () => ({ visible }), visible ? 'Shown on map' : 'Hidden from map');
  }

  private ids(): string[] {
    return this.markers().map((m) => m.id);
  }
}

function same<T>(values: T[]): T | null {
  return values.every((v) => v === values[0]) ? values[0] ?? null : null;
}
