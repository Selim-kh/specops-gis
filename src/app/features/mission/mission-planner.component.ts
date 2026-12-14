import { ChangeDetectionStrategy, Component, HostListener, computed, inject, input, linkedSignal, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MilitaryOperationsService } from '../../core/services/military-operations.service';
import { CourseOfAction, MissionPhase, defaultMissionState, formatDtg } from '../../core/models/mission.model';
import { formatMissionClock, getMarkerOrigin, hasPlayableRoadmap, planDurationMinutes } from '../../core/utils/movement-sim';

export type PlannerTab = 'phases' | 'coas';

interface CoaStats {
  coa: CourseOfAction;
  active: boolean;
  total: number;
  friendly: number;
  enemy: number;
  routes: number;
  duration: number;
  phases: number;
}

/**
 * Mission planner: H-hour, the phases of the operation on the mission clock,
 * and the courses of action (each COA keeps its own markers and phases).
 * Every change goes through MilitaryOperationsService, so it is undoable and
 * saved with the scenario.
 */
@Component({
  selector: 'app-mission-planner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mp-backdrop" (click)="closed.emit()">
      <div class="mp" role="dialog" aria-modal="true" aria-labelledby="mp-title" (click)="$event.stopPropagation()">
        <div class="mp-head">
          <h2 id="mp-title">Mission Plan</h2>
          <div class="mp-tabs" role="tablist">
            <button role="tab" [class.on]="activeTab() === 'phases'" (click)="activeTab.set('phases')" id="mp-tab-phases">H-hour &amp; Phases</button>
            <button role="tab" [class.on]="activeTab() === 'coas'" (click)="activeTab.set('coas')" id="mp-tab-coas">Courses of Action</button>
          </div>
          <button class="mp-close" (click)="closed.emit()" title="Close (Esc)">✕</button>
        </div>

        @if (activeTab() === 'phases') {
          <div class="mp-body">
            <section class="mp-hhour">
              <label for="mp-hhour-input">H-hour <span class="muted">(UTC / Zulu)</span></label>
              <div class="row">
                <input id="mp-hhour-input" type="datetime-local" [value]="hHourInput()" (change)="setHHour($any($event.target).value)" />
                <button class="btn" (click)="setHHourNow()" title="H-hour = now, rounded up to the next 5 minutes">Now</button>
                @if (mission().hHour) {
                  <button class="btn ghost" (click)="setHHour('')">Clear</button>
                }
              </div>
              <div class="hint">
                @if (hHourDate(); as h) {
                  <b class="mono">{{ dtg(h) }}</b> · {{ h.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) }} local
                } @else {
                  Not set: times show as T+ on the mission clock only.
                }
              </div>
            </section>

            <section>
              <div class="sec-head">
                <span>Phases</span>
                <span class="muted">Each phase runs until the next one starts.</span>
              </div>
              <div class="timeline" aria-hidden="true">
                @for (b of bands(); track b.id) {
                  <div class="band" [style.left.%]="b.left" [style.width.%]="b.width" [style.background]="b.color" [title]="b.name"></div>
                }
                @for (t of ticks(); track t.min) {
                  <span class="tick" [style.left.%]="t.left">{{ t.label }}</span>
                }
              </div>
              <table class="phases">
                <thead><tr><th></th><th>Name</th><th>Starts (min after H)</th><th>Clock</th><th>Notes</th><th></th></tr></thead>
                <tbody>
                  @for (p of phases(); track p.id; let i = $index) {
                    <tr>
                      <td><input class="swatch" type="color" [value]="p.color" (change)="update(p, { color: $any($event.target).value })" [attr.aria-label]="'Colour of ' + p.name" /></td>
                      <td><input class="name" [value]="p.name" (change)="rename(p, $any($event.target).value)" [attr.aria-label]="'Name of phase ' + (i + 1)" /></td>
                      <td><input class="num" type="number" min="0" step="5" [value]="p.startMinutes" (change)="setStart(p, $any($event.target).value)" [attr.aria-label]="'Start of ' + p.name" /></td>
                      <td class="mono clock">{{ clock(p.startMinutes) }}</td>
                      <td><input class="notes" [value]="p.notes ?? ''" placeholder="Tasks, triggers…" (change)="update(p, { notes: $any($event.target).value })" [attr.aria-label]="'Notes for ' + p.name" /></td>
                      <td><button class="icon-btn" (click)="remove(p)" title="Delete phase">✕</button></td>
                    </tr>
                  }
                </tbody>
              </table>
              <div class="row">
                <button class="btn" (click)="addPhase()" id="mp-add-phase">+ Add phase</button>
                <button class="btn ghost" (click)="resetPhases()">Standard phases</button>
              </div>
            </section>
          </div>
        } @else {
          <div class="mp-body">
            <section>
              <div class="sec-head">
                <span>Courses of action</span>
                <span class="muted">Each COA has its own markers, routes and phases. Switching parks the current one.</span>
              </div>
              <table class="coas">
                <thead><tr><th>COA</th><th>Markers</th><th>Friendly</th><th>Enemy</th><th>Routes</th><th>Longest route</th><th>Phases</th><th></th></tr></thead>
                <tbody>
                  @for (s of coaStats(); track s.coa.id) {
                    <tr [class.active]="s.active">
                      <td>
                        <input class="name" [value]="s.coa.name" (change)="renameCoa(s.coa, $any($event.target).value)" [attr.aria-label]="'Name of ' + s.coa.name" />
                        @if (s.active) { <span class="live">ACTIVE</span> }
                      </td>
                      <td class="mono">{{ s.total }}</td>
                      <td class="mono friendly">{{ s.friendly }}</td>
                      <td class="mono enemy">{{ s.enemy }}</td>
                      <td class="mono">{{ s.routes }}</td>
                      <td class="mono">{{ s.duration ? clockOnly(s.duration) : '—' }}</td>
                      <td class="mono">{{ s.phases }}</td>
                      <td class="actions">
                        @if (!s.active) {
                          <button class="btn small" (click)="switchCoa(s.coa)">Switch to</button>
                          <button class="icon-btn" (click)="removeCoa(s.coa)" title="Delete this COA">✕</button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
              <div class="row">
                <button class="btn" (click)="addCoa(true)" id="mp-add-coa-copy">+ New COA from current</button>
                <button class="btn ghost" (click)="addCoa(false)" id="mp-add-coa-blank">+ New blank COA</button>
              </div>
            </section>
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .mp-backdrop { position: fixed; inset: 0; z-index: 3000; background: rgba(1, 4, 9, 0.6); display: flex; align-items: center; justify-content: center; }
    .mp { width: min(760px, calc(100vw - 40px)); max-height: calc(100vh - 60px); display: flex; flex-direction: column; background: #0d1117; border: 1px solid rgba(0, 212, 255, 0.35); border-radius: 10px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6); color: #c9d1d9; font-size: 12px; }
    .mp-head { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid rgba(48, 54, 61, 0.9); }
    h2 { margin: 0; font-size: 13px; letter-spacing: 1px; text-transform: uppercase; color: #00d4ff; }
    .mp-tabs { display: flex; gap: 4px; }
    .mp-tabs button { background: none; border: 1px solid transparent; color: #8b949e; padding: 4px 10px; border-radius: 5px; cursor: pointer; font-size: 11.5px; }
    .mp-tabs button.on { color: #e6edf3; border-color: rgba(0, 212, 255, 0.5); background: rgba(0, 212, 255, 0.08); }
    .mp-close { margin-left: auto; background: none; border: none; color: #8b949e; cursor: pointer; font-size: 14px; }
    .mp-body { padding: 12px 14px 14px; overflow: auto; display: flex; flex-direction: column; gap: 16px; }
    section { display: flex; flex-direction: column; gap: 8px; }
    label, .sec-head span:first-child { font-size: 10px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase; color: #8b949e; }
    .sec-head { display: flex; align-items: baseline; gap: 10px; }
    .muted { color: #6e7681; font-weight: 400; letter-spacing: 0; text-transform: none; font-size: 11px; }
    .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .hint { color: #8b949e; font-size: 11px; }
    .mono { font-family: 'JetBrains Mono', 'Cascadia Code', Consolas, monospace; font-size: 11px; }
    input { background: #161b22; border: 1px solid rgba(48, 54, 61, 0.9); color: #e6edf3; border-radius: 5px; height: 26px; padding: 0 7px; font-size: 12px; }
    input:focus { outline: none; border-color: #00d4ff; }
    input[type='datetime-local'] { color-scheme: dark; }
    input.name { width: 100%; min-width: 120px; }
    input.num { width: 76px; }
    input.notes { width: 100%; }
    input.swatch { width: 26px; padding: 1px; cursor: pointer; }
    .btn { height: 26px; padding: 0 10px; border-radius: 5px; border: 1px solid rgba(0, 212, 255, 0.5); background: rgba(0, 212, 255, 0.1); color: #00d4ff; cursor: pointer; font-size: 11.5px; }
    .btn:hover { background: rgba(0, 212, 255, 0.2); }
    .btn.ghost { border-color: rgba(48, 54, 61, 0.9); background: none; color: #8b949e; }
    .btn.small { height: 22px; padding: 0 8px; font-size: 11px; }
    .icon-btn { background: none; border: none; color: #6e7681; cursor: pointer; padding: 2px 6px; }
    .icon-btn:hover { color: #ef4444; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 9.5px; letter-spacing: 0.6px; text-transform: uppercase; color: #6e7681; padding: 4px 4px; border-bottom: 1px solid rgba(48, 54, 61, 0.9); font-weight: 700; }
    td { padding: 4px; border-bottom: 1px solid rgba(48, 54, 61, 0.45); vertical-align: middle; }
    td.clock { color: #00d4ff; white-space: nowrap; }
    tr.active td { background: rgba(0, 212, 255, 0.05); }
    .live { font-size: 9px; font-weight: 800; color: #22c55e; letter-spacing: 0.8px; margin-left: 4px; }
    td:has(.live) { display: flex; align-items: center; gap: 4px; }
    .friendly { color: #00d4ff; } .enemy { color: #ef4444; }
    .actions { white-space: nowrap; text-align: right; }
    .timeline { position: relative; height: 26px; background: #161b22; border-radius: 4px; border: 1px solid rgba(48, 54, 61, 0.9); overflow: hidden; }
    .band { position: absolute; top: 0; height: 12px; opacity: 0.85; border-right: 1px solid #0d1117; }
    .tick { position: absolute; bottom: 1px; transform: translateX(-50%); font-family: 'JetBrains Mono', Consolas, monospace; font-size: 9px; color: #6e7681; white-space: nowrap; }
    .tick:first-of-type { transform: none; }
  `,
})
export class MissionPlannerComponent {
  private readonly military = inject(MilitaryOperationsService);
  readonly tab = input<PlannerTab>('phases');
  readonly closed = output<void>();
  readonly activeTab = linkedSignal(() => this.tab());

  readonly mission = toSignal(this.military.mission$, { initialValue: this.military.mission });
  private readonly markers = toSignal(this.military.markers$, { initialValue: this.military.currentMarkers });

  readonly phases = computed(() => [...this.mission().phases].sort((a, b) => a.startMinutes - b.startMinutes));
  readonly hHourDate = computed(() => (this.mission().hHour ? new Date(this.mission().hHour!) : null));
  readonly hHourInput = computed(() => {
    const d = this.hHourDate();
    return d ? d.toISOString().slice(0, 16) : '';
  });

  /** The phase timeline spans the last phase start plus a margin, or the longest route if later. */
  private readonly span = computed(() => {
    const lastStart = Math.max(0, ...this.phases().map((p) => p.startMinutes));
    const routes = this.routeMinutes(this.markers());
    return Math.max(60, Math.ceil((Math.max(lastStart + 15, routes) / 15)) * 15);
  });

  readonly bands = computed(() => {
    const span = this.span();
    const list = this.phases();
    return list.map((p, i) => {
      const end = i + 1 < list.length ? list[i + 1].startMinutes : span;
      return { id: p.id, name: p.name, color: p.color, left: (p.startMinutes / span) * 100, width: (Math.max(0, end - p.startMinutes) / span) * 100 };
    });
  });

  readonly ticks = computed(() => {
    const span = this.span();
    const step = span <= 90 ? 15 : span <= 240 ? 30 : 60;
    const out: { min: number; left: number; label: string }[] = [];
    for (let m = 0; m < span; m += step) out.push({ min: m, left: (m / span) * 100, label: `T+${m}` });
    return out;
  });

  readonly coaStats = computed<CoaStats[]>(() => {
    const mission = this.mission();
    this.markers();
    return mission.coas.map((coa) => {
      const active = coa.id === mission.activeCoaId;
      const list = this.military.coaMarkers(coa.id);
      return {
        coa,
        active,
        total: list.length,
        friendly: list.filter((m) => m.faction === 'FRIENDLY').length,
        enemy: list.filter((m) => m.faction === 'HOSTILE' || m.faction === 'UNKNOWN_UNVERIFIED').length,
        routes: list.filter(hasPlayableRoadmap).length,
        duration: this.routeMinutes(list),
        phases: (active ? mission.phases : coa.phases ?? mission.phases).length,
      };
    });
  });

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closed.emit();
  }

  dtg(d: Date): string {
    return formatDtg(d);
  }

  clockOnly(minutes: number): string {
    return formatMissionClock(minutes);
  }

  /** T+ time, plus the DTG when H-hour is set. */
  clock(minutes: number): string {
    const h = this.hHourDate();
    const t = formatMissionClock(minutes);
    return h ? `${t} · ${formatDtg(new Date(h.getTime() + minutes * 60000))}` : t;
  }

  setHHour(value: string): void {
    if (!value) return this.military.setHHour(null);
    const d = new Date(`${value}:00Z`);
    if (!Number.isNaN(d.getTime())) this.military.setHHour(d.toISOString());
  }

  setHHourNow(): void {
    const step = 5 * 60000;
    this.military.setHHour(new Date(Math.ceil(Date.now() / step) * step).toISOString());
  }

  addPhase(): void {
    const list = this.phases();
    const start = list.length ? list[list.length - 1].startMinutes + 15 : 0;
    this.military.addPhase(`Phase ${list.length + 1}`, start);
  }

  rename(p: MissionPhase, name: string): void {
    const clean = name.trim();
    if (clean && clean !== p.name) this.military.updatePhase(p.id, { name: clean });
  }

  setStart(p: MissionPhase, value: string): void {
    const n = Math.max(0, Math.round(Number(value)));
    if (Number.isFinite(n) && n !== p.startMinutes) this.military.updatePhase(p.id, { startMinutes: n });
  }

  update(p: MissionPhase, changes: Partial<Omit<MissionPhase, 'id'>>): void {
    this.military.updatePhase(p.id, changes);
  }

  remove(p: MissionPhase): void {
    this.military.removePhase(p.id);
  }

  resetPhases(): void {
    this.military.setPhases(defaultMissionState().phases, 'Standard phases');
  }

  addCoa(copy: boolean): void {
    const used = new Set(this.mission().coas.map((c) => c.name));
    let letter = 0;
    while (used.has(`COA ${String.fromCharCode(65 + letter)}`) && letter < 25) letter++;
    this.military.addCoa(`COA ${String.fromCharCode(65 + letter)}`, copy);
  }

  renameCoa(coa: CourseOfAction, name: string): void {
    const clean = name.trim();
    if (clean && clean !== coa.name) this.military.renameCoa(coa.id, clean);
  }

  switchCoa(coa: CourseOfAction): void {
    this.military.switchCoa(coa.id);
  }

  removeCoa(coa: CourseOfAction): void {
    if (window.confirm(`Delete ${coa.name} and its ${this.military.coaMarkers(coa.id).length} markers? (Ctrl+Z undoes this.)`)) {
      this.military.removeCoa(coa.id);
    }
  }

  private routeMinutes(list: ReturnType<MilitaryOperationsService['coaMarkers']>): number {
    let max = 0;
    for (const m of list) {
      if (m.visible === false || !hasPlayableRoadmap(m)) continue;
      max = Math.max(max, planDurationMinutes(getMarkerOrigin(m)!, m.movementPlan!));
    }
    return max;
  }
}
