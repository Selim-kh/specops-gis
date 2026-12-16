import { ChangeDetectionStrategy, Component, ElementRef, HostListener, afterNextRender, computed, inject, input, output, signal } from '@angular/core';

export type RadialAction =
  | 'distance' | 'area' | 'radius' | 'elevation' | 'clear'
  | 'copy' | 'center' | 'marker' | 'intel' | 'note'
  | 'settings' | 'duplicate' | 'delete';

interface RadialItem {
  id: RadialAction;
  label: string;
  hint: string;
  /** Path data on a 24 × 24 grid. */
  icon: string;
}

const ITEMS: Record<RadialAction, RadialItem> = {
  distance: { id: 'distance', label: 'Distance', hint: 'Measure distance and bearing from here', icon: 'M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2' },
  area: { id: 'area', label: 'Area', hint: 'Measure an area, starting here', icon: 'M5 5l13 2 2 11-12 2zM5 5h0M18 7h0M20 18h0M8 20h0' },
  radius: { id: 'radius', label: 'Radius', hint: 'Measure a circle centred here', icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 12h9M12 12h0' },
  elevation: { id: 'elevation', label: 'Height', hint: 'Ground elevation at this point', icon: 'M2 20L9 7l4 7 3-5 6 11z' },
  clear: { id: 'clear', label: 'Clear', hint: 'Remove the measurement from the map', icon: 'M4 14l8-9 8 7-7 8H8zM8 9l8 7M5 20h14' },
  copy: { id: 'copy', label: 'Copy', hint: 'Copy these coordinates', icon: 'M9 9h11v11H9zM5 15H4V4h11v1' },
  center: { id: 'center', label: 'Center', hint: 'Center the map here', icon: 'M12 2v5M12 17v5M2 12h5M17 12h5M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z' },
  marker: { id: 'marker', label: 'Marker', hint: 'Place a marker here', icon: 'M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zM12 6v6M9 9h6' },
  intel: { id: 'intel', label: 'Intel', hint: 'Write an intel report here', icon: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5' },
  note: { id: 'note', label: 'Note', hint: 'Write a text label here', icon: 'M5 6V4h14v2M12 4v16M9 20h6' },
  settings: { id: 'settings', label: 'Settings', hint: 'Open the settings window', icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4' },
  duplicate: { id: 'duplicate', label: 'Duplicate', hint: 'Make a copy of this marker', icon: 'M8 8h12v12H8zM4 16V4h12M14 11v6M11 14h6' },
  delete: { id: 'delete', label: 'Delete', hint: 'Delete this marker (undo with Ctrl+Z)', icon: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5' },
};

const DIAL = 272;
const MARGIN = 8;

/** The circular right-click menu: measuring tools first, then quick map actions. */
@Component({
  selector: 'app-radial-menu',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="backdrop" (click)="closed.emit()" (contextmenu)="$event.preventDefault(); closed.emit()" (wheel)="closed.emit()"></div>
    <div class="dial" role="menu" aria-label="Map actions" id="radial-menu" [style.left.px]="position().x" [style.top.px]="position().y" (contextmenu)="$event.preventDefault()">
      @for (item of items(); track item.id) {
        <button role="menuitem" [id]="'radial-' + item.id" [class.danger]="item.id === 'delete'"
          [style.left.px]="item.x" [style.top.px]="item.y" [attr.aria-label]="item.hint"
          (click)="action.emit(item.id)" (mouseenter)="active.set(item.id)" (mouseleave)="active.set(null)" (focus)="active.set(item.id)" (blur)="active.set(null)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="item.icon" /></svg>
          <span>{{ item.label }}</span>
        </button>
      }
      <div class="hub">
        <strong>{{ hint() ?? title() }}</strong>
        @if (!hint()) { <span>{{ coordinates() }}</span> }
      </div>
    </div>
  `,
  styles: [`
    .backdrop { position: fixed; inset: 0; z-index: 900; }
    .dial {
      position: fixed; z-index: 901; width: 272px; height: 272px; margin: -136px 0 0 -136px; border-radius: 50%;
      background: radial-gradient(circle, rgba(8, 12, 18, 0.97) 0 56px, rgba(48, 54, 61, 0.95) 56px 57px, rgba(13, 17, 23, 0.94) 57px);
      border: 1px solid rgba(0, 212, 255, 0.4); box-shadow: 0 12px 36px rgba(0, 0, 0, 0.65);
      animation: open 110ms ease-out;
    }
    @keyframes open { from { transform: scale(0.8); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .dial { animation: none; } }
    button {
      position: absolute; width: 60px; height: 54px; margin: -27px 0 0 -30px; padding: 0; border: 1px solid transparent; border-radius: 12px;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
      background: none; color: #c9d1d9; font: inherit; font-size: 10.5px; cursor: pointer;
    }
    button:hover, button:focus-visible { background: rgba(0, 212, 255, 0.14); border-color: rgba(0, 212, 255, 0.55); color: #fff; outline: none; }
    svg { width: 20px; height: 20px; fill: none; stroke: #00d4ff; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .danger svg { stroke: #f87171; }
    .danger:hover, .danger:focus-visible { background: rgba(239, 68, 68, 0.16); border-color: rgba(239, 68, 68, 0.6); }
    .hub {
      position: absolute; left: 50%; top: 50%; width: 92px; transform: translate(-50%, -50%); pointer-events: none;
      display: flex; flex-direction: column; gap: 4px; text-align: center; color: #e6edf3; font-size: 11px; line-height: 1.3;
    }
    .hub strong { font-weight: 600; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
    .hub span { color: #8b949e; font-size: 10px; }
  `],
})
export class RadialMenuComponent {
  readonly x = input.required<number>();
  readonly y = input.required<number>();
  readonly coordinates = input('');
  /** Name of the marker that was right-clicked, or null for open ground. */
  readonly markerName = input<string | null>(null);
  readonly canClear = input(false);
  readonly action = output<RadialAction>();
  readonly closed = output<void>();

  readonly active = signal<RadialAction | null>(null);
  readonly hint = computed(() => (this.active() ? ITEMS[this.active()!].hint : null));
  readonly title = computed(() => this.markerName() ?? 'This point');

  /** Clockwise from the top, evenly spaced. */
  readonly items = computed(() => {
    const ids: RadialAction[] = ['distance', 'area', 'radius', 'elevation'];
    if (this.canClear()) ids.push('clear');
    ids.push('copy', 'center');
    ids.push(...((this.markerName() === null ? ['marker', 'intel', 'note'] : ['settings', 'duplicate', 'delete']) as RadialAction[]));
    return ids.map((id, i) => {
      const angle = (i / ids.length) * 2 * Math.PI - Math.PI / 2;
      return { ...ITEMS[id], x: DIAL / 2 + 97 * Math.cos(angle), y: DIAL / 2 + 97 * Math.sin(angle) };
    });
  });

  /** Centred on the pointer, but always fully on screen. */
  readonly position = computed(() => {
    const keep = (v: number, size: number) => Math.max(DIAL / 2 + MARGIN, Math.min(size - DIAL / 2 - MARGIN, v));
    return { x: keep(this.x(), window.innerWidth), y: keep(this.y(), window.innerHeight) };
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // Focus the dial, not an item, so arrow keys work without showing a choice as picked.
    afterNextRender(() => {
      const dial = this.host.nativeElement.querySelector<HTMLElement>('.dial');
      if (dial) {
        dial.tabIndex = -1;
        dial.style.outline = 'none';
        dial.focus({ preventScroll: true });
      }
    });
  }

  // Capture-like: handled here first, so Escape only closes the menu.
  @HostListener('keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.stopPropagation();
      this.closed.emit();
      return;
    }
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const buttons = [...this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.dial button')];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[at < 0 ? (step > 0 ? 0 : buttons.length - 1) : (at + step + buttons.length) % buttons.length].focus();
  }
}
