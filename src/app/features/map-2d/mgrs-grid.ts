// MGRS grid overlay for the 2D map: grid-zone boundaries, then 100 km, 10 km,
// 1 km or 100 m lines depending on how much ground the view covers. Lines are
// computed in UTM and projected to the map, so they bend correctly near zone
// edges. (The Norway/Svalbard zone exceptions are drawn as standard zones.)

import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import { fromLonLat } from 'ol/proj';
import { Fill, Stroke, Style, Text } from 'ol/style';
import { fromUtm, squareId, toUtm, zoneCentralMeridian } from '../../core/utils/mgrs';

type Kind = 'zone' | 'major' | 'minor' | 'label-square' | 'label-gzd' | 'label-line';

const SAMPLES = 24;
const MAX_LINES = 90;

/** Grid spacing (m) for a view this many metres wide; 0 = grid zones only. */
export function mgrsStepFor(viewWidthMeters: number): number {
  if (viewWidthMeters > 1_500_000) return 0;
  if (viewWidthMeters > 150_000) return 100_000;
  if (viewWidthMeters > 15_000) return 10_000;
  if (viewWidthMeters > 1_800) return 1_000;
  return 100;
}

/** Grid features for the visible extent (degrees). */
export function buildMgrsGrid(
  west: number,
  south: number,
  east: number,
  north: number,
  viewWidthMeters: number
): Feature[] {
  const features: Feature[] = [];
  const s = Math.max(-80, south);
  const n = Math.min(84, north);
  if (s >= n || east <= west) return features;
  const step = mgrsStepFor(viewWidthMeters);

  // Grid-zone boundaries: meridians every 6°, parallels every 8°.
  const zoneLines = step === 0 || step === 100_000;
  if (zoneLines) {
    for (let lon = Math.ceil((west + 180) / 6) * 6 - 180; lon <= east; lon += 6) {
      features.push(line([[lon, s], [lon, n]], 'zone'));
    }
    for (let lat = Math.ceil((s + 80) / 8) * 8 - 80; lat <= n; lat += 8) {
      features.push(line(sampleParallel(lat, west, east), 'zone'));
    }
  }
  // Grid-zone designator labels (e.g. "35V") at the centre of each visible cell.
  if (step === 0) {
    for (let lon = Math.floor((west + 180) / 6) * 6 - 180; lon < east; lon += 6) {
      for (let lat = Math.floor((s + 80) / 8) * 8 - 80; lat < n; lat += 8) {
        const cx = (Math.max(lon, west) + Math.min(lon + 6, east)) / 2;
        const cy = (Math.max(lat, s) + Math.min(lat + 8, n)) / 2;
        const u = toUtm(cy, cx);
        features.push(label([cx, cy], `${u.zone}${u.band}`, 'label-gzd'));
      }
    }
    return features;
  }

  const firstZone = Math.floor((west + 180) / 6) + 1;
  const lastZone = Math.floor((Math.min(east, 179.999) + 180) / 6) + 1;
  for (let zone = Math.max(1, firstZone); zone <= Math.min(60, lastZone); zone++) {
    const cm = zoneCentralMeridian(zone);
    const zw = Math.max(west, cm - 3);
    const ze = Math.min(east, cm + 3);
    if (ze <= zw) continue;
    // Each hemisphere separately: the false northing jumps at the equator.
    if (n > 0) gridForPart(features, zone, 'N', zw, Math.max(s, 0), ze, n, step);
    if (s < 0) gridForPart(features, zone, 'S', zw, s, ze, Math.min(n, 0), step);
  }
  return features;
}

function gridForPart(
  out: Feature[],
  zone: number,
  hemi: 'N' | 'S',
  west: number,
  south: number,
  east: number,
  north: number,
  step: number
): void {
  const cm = zoneCentralMeridian(zone);
  // UTM bounds of this part: corners, edge midpoints and the central meridian.
  const probes: [number, number][] = [];
  for (const lat of [south, (south + north) / 2, north]) {
    for (const lon of [west, (west + east) / 2, east, Math.min(Math.max(cm, west), east)]) {
      probes.push([lon, lat]);
    }
  }
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
  for (const [lon, lat] of probes) {
    const u = toUtm(hemi === 'S' ? Math.min(lat, -1e-9) : lat, lon, zone);
    minE = Math.min(minE, u.easting);
    maxE = Math.max(maxE, u.easting);
    minN = Math.min(minN, u.northing);
    maxN = Math.max(maxN, u.northing);
  }
  if ((maxE - minE) / step > MAX_LINES || (maxN - minN) / step > MAX_LINES) return;

  const inside = (p: { lat: number; lon: number }) =>
    p.lon >= west - 1e-9 && p.lon <= east + 1e-9 && p.lat >= south - 1e-9 && p.lat <= north + 1e-9;
  const kindOf = (v: number): Kind => (v % (step * 10) === 0 || step === 100_000 ? 'major' : 'minor');
  const lineLabel = (v: number): string | null => {
    if (step === 100_000) return null;
    if (step === 100 && v % 1000 !== 0) return null;
    return String(Math.round(v / 1000) % 100).padStart(2, '0');
  };

  // Easting lines (run north–south), labelled at their southern end.
  for (let e = Math.ceil(minE / step) * step; e <= maxE; e += step) {
    const runs = runsOf(SAMPLES, (i) => fromUtm(zone, hemi, e, minN + ((maxN - minN) * i) / SAMPLES), inside);
    for (const run of runs) {
      out.push(line(run, kindOf(e)));
      const text = lineLabel(e);
      if (text) out.push(label(run[0], text, 'label-line', 'bottom'));
    }
  }
  // Northing lines (run west–east), labelled at their western end.
  for (let nn = Math.ceil(minN / step) * step; nn <= maxN; nn += step) {
    const runs = runsOf(SAMPLES, (i) => fromUtm(zone, hemi, minE + ((maxE - minE) * i) / SAMPLES, nn), inside);
    for (const run of runs) {
      out.push(line(run, kindOf(nn)));
      const text = lineLabel(nn);
      if (text) out.push(label(run[0], text, 'label-line', 'left'));
    }
  }

  // 100 km square IDs at the centre of the visible part of each square.
  for (let e = Math.floor(minE / 100_000) * 100_000; e < maxE; e += 100_000) {
    for (let nn = Math.floor(minN / 100_000) * 100_000; nn < maxN; nn += 100_000) {
      const ce = (Math.max(e, minE) + Math.min(e + 100_000, maxE)) / 2;
      const cn = (Math.max(nn, minN) + Math.min(nn + 100_000, maxN)) / 2;
      const p = fromUtm(zone, hemi, ce, cn);
      if (!inside(p)) continue;
      const band = toUtm(p.lat, p.lon, zone).band;
      const text = step === 100_000 ? squareId(zone, e + 1, nn + 1) : `${zone}${band} ${squareId(zone, e + 1, nn + 1)}`;
      out.push(label([p.lon, p.lat], text, 'label-square'));
    }
  }
}

/** Splits a sampled line into the runs that fall inside the zone part. */
function runsOf(
  samples: number,
  at: (i: number) => { lat: number; lon: number },
  inside: (p: { lat: number; lon: number }) => boolean
): [number, number][][] {
  const runs: [number, number][][] = [];
  let current: [number, number][] = [];
  for (let i = 0; i <= samples; i++) {
    const p = at(i);
    if (inside(p)) current.push([p.lon, p.lat]);
    else if (current.length) {
      if (current.length > 1) runs.push(current);
      current = [];
    }
  }
  if (current.length > 1) runs.push(current);
  return runs;
}

function sampleParallel(lat: number, west: number, east: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= SAMPLES; i++) pts.push([west + ((east - west) * i) / SAMPLES, lat]);
  return pts;
}

function line(coords: [number, number][], kind: Kind): Feature {
  const f = new Feature({ geometry: new LineString(coords.map((c) => fromLonLat(c))) });
  f.set('kind', kind);
  return f;
}

function label(coord: [number, number], text: string, kind: Kind, edge?: 'bottom' | 'left'): Feature {
  const f = new Feature({ geometry: new Point(fromLonLat(coord)) });
  f.set('kind', kind);
  f.set('text', text);
  if (edge) f.set('edge', edge);
  return f;
}

// ── Styles ────────────────────────────────────────────────────────────────
const STROKES: Record<string, Style> = {
  zone: new Style({ stroke: new Stroke({ color: 'rgba(250, 204, 21, 0.65)', width: 1.6 }) }),
  major: new Style({ stroke: new Stroke({ color: 'rgba(0, 212, 255, 0.5)', width: 1.2 }) }),
  minor: new Style({ stroke: new Stroke({ color: 'rgba(0, 212, 255, 0.22)', width: 1 }) }),
};
const HALO = new Stroke({ color: 'rgba(8, 12, 18, 0.9)', width: 3 });
const labelCache = new globalThis.Map<string, Style>();

export function mgrsGridStyle(feature: Feature): Style | undefined {
  const kind = feature.get('kind') as Kind;
  if (STROKES[kind]) return STROKES[kind];
  const text = feature.get('text') as string;
  const edge = feature.get('edge') as string | undefined;
  const key = `${kind}|${edge}|${text}`;
  let style = labelCache.get(key);
  if (!style) {
    const big = kind === 'label-square' || kind === 'label-gzd';
    style = new Style({
      text: new Text({
        text,
        font: big ? '700 13px "Roboto Mono", monospace' : '600 10px "Roboto Mono", monospace',
        fill: new Fill({ color: kind === 'label-gzd' ? 'rgba(250, 204, 21, 0.9)' : big ? 'rgba(0, 212, 255, 0.55)' : 'rgba(0, 212, 255, 0.9)' }),
        stroke: HALO,
        offsetY: edge === 'bottom' ? -8 : 0,
        offsetX: edge === 'left' ? 12 : 0,
      }),
    });
    if (labelCache.size > 2000) labelCache.clear();
    labelCache.set(key, style);
  }
  return style;
}
