import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, signal } from '@angular/core';
import { TerrainAnalysisService } from '../../core/services/terrain-analysis.service';
import { formatDistance } from '../../core/utils/mgrs';

const H = 150;
const PAD = { left: 46, right: 12, top: 12, bottom: 22 };

/**
 * Elevation profile panel (bottom of the map). Shows the terrain along a
 * route or line, and for a line-of-sight check the sight line and which
 * stretches of ground the observer can see.
 */
@Component({
  selector: 'app-elevation-profile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (terrain.profileView(); as view) {
      <section class="profile-panel" id="elevation-profile-panel">
        <header>
          <span class="title" [class.ok]="view.los?.targetVisible" [class.bad]="view.los && !view.los.targetVisible">{{ view.title }}</span>
          @if (stats(); as s) {
            <span class="stat">Length <b>{{ s.length }}</b></span>
            <span class="stat">Min <b>{{ s.min }} m</b></span>
            <span class="stat">Max <b>{{ s.max }} m</b></span>
            <span class="stat">Climb <b>+{{ s.ascent }} m</b></span>
            <span class="stat">Descent <b>−{{ s.descent }} m</b></span>
            @if (view.los) {
              <span class="stat">Eye <b>{{ view.los.observerHeight }} m</b> · Target <b>{{ view.los.targetHeight }} m</b></span>
              <span class="stat">Ground seen <b>{{ s.seen }}%</b></span>
            }
          }
          <span class="spacer"></span>
          @if (hoverText(); as h) {
            <span class="hover">{{ h }}</span>
          }
          <button class="close" (click)="terrain.closeProfile()" title="Close">✕</button>
        </header>

        @if (view.loading) {
          <div class="message">Loading elevation…</div>
        } @else if (view.error) {
          <div class="message error">{{ view.error }}</div>
        } @else if (chart(); as c) {
          <svg [attr.viewBox]="'0 0 ' + w() + ' ' + H" class="chart"
               (mousemove)="onMove($event)" (mouseleave)="onLeave()">
            @for (t of c.yTicks; track t.v) {
              <line [attr.x1]="PAD.left" [attr.x2]="w() - PAD.right" [attr.y1]="t.y" [attr.y2]="t.y" class="grid" />
              <text [attr.x]="PAD.left - 6" [attr.y]="t.y + 3" class="axis" text-anchor="end">{{ t.v }}</text>
            }
            @for (t of c.xTicks; track t.v) {
              <text [attr.x]="t.x" [attr.y]="H - 6" class="axis" text-anchor="middle">{{ t.label }}</text>
            }
            <path [attr.d]="c.area" class="area" />
            @for (seg of c.segments; track $index) {
              <path [attr.d]="seg.d" [class]="seg.visible ? 'ground seen' : 'ground unseen'" />
            }
            @if (c.sight) {
              <path [attr.d]="c.sight" class="sight" [class.masked]="!view.los?.targetVisible" />
              @if (c.mask) {
                <circle [attr.cx]="c.mask.x" [attr.cy]="c.mask.y" r="4" class="mask" />
              }
            }
            @if (cursor(); as k) {
              <line [attr.x1]="k.x" [attr.x2]="k.x" [attr.y1]="PAD.top" [attr.y2]="H - PAD.bottom" class="cursor" />
              <circle [attr.cx]="k.x" [attr.cy]="k.y" r="3.5" class="cursor-dot" />
            }
          </svg>
        }
      </section>
    }
  `,
  styles: [
    `
      :host {
        position: absolute;
        left: 16px;
        right: 16px;
        bottom: 84px;
        z-index: 120;
        pointer-events: none;
      }
      .profile-panel {
        pointer-events: auto;
        position: relative;
        background: rgba(13, 17, 23, 0.96);
        border: 1px solid rgba(0, 212, 255, 0.3);
        border-radius: 8px;
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.7);
        padding: 8px 10px 6px;
        font-family: 'Inter', sans-serif;
        color: #c9d1d9;
      }
      header { display: flex; align-items: center; gap: 12px; font-size: 11px; margin-bottom: 4px; flex-wrap: wrap; }
      .title { font-weight: 700; color: #e6edf3; }
      .title.ok { color: #22c55e; }
      .title.bad { color: #ef4444; }
      .stat { color: #8b949e; }
      .stat b { color: #e6edf3; font-family: 'Roboto Mono', monospace; font-weight: 600; }
      .spacer { flex: 1; }
      .hover { font-family: 'Roboto Mono', monospace; color: #00d4ff; }
      .close { background: none; border: 0; color: #8b949e; cursor: pointer; font-size: 13px; }
      .close:hover { color: #e6edf3; }
      .message { padding: 30px; text-align: center; font-size: 12px; color: #8b949e; }
      .message.error { color: #f87171; }
      .chart { width: 100%; height: 150px; display: block; cursor: crosshair; }
      .grid { stroke: rgba(48, 54, 61, 0.7); stroke-width: 1; }
      .axis { fill: #6e7681; font: 10px 'Roboto Mono', monospace; }
      .area { fill: rgba(0, 212, 255, 0.12); }
      .ground { fill: none; stroke-width: 2.2; vector-effect: non-scaling-stroke; }
      .ground.seen { stroke: #22c55e; }
      .ground.unseen { stroke: #ef4444; }
      .sight { fill: none; stroke: #facc15; stroke-width: 1.5; stroke-dasharray: 6 4; vector-effect: non-scaling-stroke; }
      .sight.masked { stroke: #f97316; }
      .mask { fill: #ef4444; stroke: #fff; stroke-width: 1.5; }
      .cursor { stroke: rgba(230, 237, 243, 0.5); stroke-width: 1; }
      .cursor-dot { fill: #00d4ff; stroke: #080c12; stroke-width: 1.5; }
    `,
  ],
})
export class ElevationProfileComponent implements OnDestroy {
  readonly H = H;
  readonly PAD = PAD;
  /** Chart width in CSS pixels, so the SVG is drawn 1:1 and text is not stretched. */
  readonly w = signal(760);
  private hoverIndex = signal<number | null>(null);
  private resize = new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width) - 20;
    if (width > 100 && width !== this.w()) this.w.set(width);
  });

  constructor(readonly terrain: TerrainAnalysisService, host: ElementRef<HTMLElement>) {
    this.resize.observe(host.nativeElement);
  }

  ngOnDestroy(): void {
    this.resize.disconnect();
    this.terrain.hover.set(null);
  }

  private scales = computed(() => {
    const pts = this.terrain.profileView()?.points;
    if (!pts?.length) return null;
    const los = this.terrain.profileView()?.los;
    const elevs = pts.map((p) => p.elevation);
    const tops = los ? pts.map((p, i) => p.elevation + los.sightLine[i]) : [];
    let lo = Math.min(...elevs);
    let hi = Math.max(...elevs, ...tops);
    const pad = Math.max(5, (hi - lo) * 0.12);
    lo = Math.floor((lo - pad) / 5) * 5;
    hi = Math.ceil((hi + pad) / 5) * 5;
    const total = pts[pts.length - 1].distance || 1;
    const x = (d: number) => PAD.left + (d / total) * (this.w() - PAD.left - PAD.right);
    const y = (e: number) => H - PAD.bottom - ((e - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
    return { pts, los, lo, hi, total, x, y };
  });

  chart = computed(() => {
    const s = this.scales();
    if (!s) return null;
    const { pts, los, lo, hi, total, x, y } = s;
    const line = (from: number, to: number) =>
      pts.slice(from, to + 1).map((p, i) => `${i ? 'L' : 'M'}${x(p.distance).toFixed(1)},${y(p.elevation).toFixed(1)}`).join('');
    const area = `${line(0, pts.length - 1)}L${x(total).toFixed(1)},${H - PAD.bottom}L${PAD.left},${H - PAD.bottom}Z`;

    // Ground coloured by visibility from the observer (LOS), else one stroke.
    const segments: { d: string; visible: boolean }[] = [];
    if (los) {
      let start = 0;
      for (let i = 1; i <= pts.length; i++) {
        if (i === pts.length || los.groundVisible[i] !== los.groundVisible[start]) {
          segments.push({ d: line(Math.max(0, start - 1), i - 1), visible: los.groundVisible[start] });
          start = i;
        }
      }
    } else {
      segments.push({ d: line(0, pts.length - 1), visible: true });
    }

    const sight = los
      ? `M${x(0)},${y(pts[0].elevation + los.sightLine[0])}L${x(total)},${y(pts[pts.length - 1].elevation + los.sightLine[pts.length - 1])}`
      : null;
    const mask = los?.maskIndex != null ? { x: x(pts[los.maskIndex].distance), y: y(pts[los.maskIndex].elevation) } : null;

    const yStep = niceStep((hi - lo) / 4);
    const yTicks = [];
    for (let v = Math.ceil(lo / yStep) * yStep; v <= hi; v += yStep) yTicks.push({ v, y: y(v) });
    const xStep = niceStep(total / 6);
    const xTicks = [];
    for (let v = 0; v <= total + 1e-6; v += xStep) xTicks.push({ v, x: x(v), label: formatDistance(v) });

    return { area, segments, sight, mask, yTicks, xTicks };
  });

  stats = computed(() => {
    const view = this.terrain.profileView();
    const pts = view?.points;
    if (!pts?.length) return null;
    let ascent = 0;
    let descent = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = pts[i].elevation - pts[i - 1].elevation;
      if (d > 0) ascent += d;
      else descent -= d;
    }
    const elevs = pts.map((p) => p.elevation);
    const seen = view?.los ? Math.round((view.los.groundVisible.filter(Boolean).length / pts.length) * 100) : 0;
    return {
      length: formatDistance(pts[pts.length - 1].distance),
      min: Math.round(Math.min(...elevs)),
      max: Math.round(Math.max(...elevs)),
      ascent: Math.round(ascent),
      descent: Math.round(descent),
      seen,
    };
  });

  cursor = computed(() => {
    const i = this.hoverIndex();
    const s = this.scales();
    if (i === null || !s) return null;
    const p = s.pts[i];
    return { x: s.x(p.distance), y: s.y(p.elevation) };
  });

  hoverText = computed(() => {
    const p = this.terrain.hover();
    return p ? `${formatDistance(p.distance)} · ${Math.round(p.elevation)} m` : null;
  });

  onMove(evt: MouseEvent): void {
    const s = this.scales();
    if (!s) return;
    const rect = (evt.currentTarget as SVGElement).getBoundingClientRect();
    const vx = ((evt.clientX - rect.left) / rect.width) * this.w();
    const d = ((vx - PAD.left) / (this.w() - PAD.left - PAD.right)) * s.total;
    let best = 0;
    for (let i = 1; i < s.pts.length; i++) {
      if (Math.abs(s.pts[i].distance - d) < Math.abs(s.pts[best].distance - d)) best = i;
    }
    this.hoverIndex.set(best);
    this.terrain.hover.set(s.pts[best]);
  }

  onLeave(): void {
    this.hoverIndex.set(null);
    this.terrain.hover.set(null);
  }
}

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * pow;
}
