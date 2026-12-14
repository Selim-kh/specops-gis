// Line of sight and viewshed over sampled terrain. Pure functions: elevation
// comes in as numbers or a sampler, so these run in tests without tiles.
//
// Earth curvature and standard atmospheric refraction are included: a point
// d metres away sits lower by d²(1 − k) / 2R, with k = 0.13.

export const EARTH_RADIUS = 6371008.8;
export const REFRACTION_K = 0.13;

/** How far terrain at distance d drops below the observer's horizontal plane (m). */
export function curvatureDrop(d: number, k = REFRACTION_K): number {
  return (d * d * (1 - k)) / (2 * EARTH_RADIUS);
}

export interface LosResult {
  /** The target (at its height above ground) can be seen from the observer's eye. */
  targetVisible: boolean;
  /** For every profile sample: is the ground there visible? */
  groundVisible: boolean[];
  /** Sample that blocks the view to the target, when it is masked. */
  maskIndex: number | null;
  /**
   * Height of the sight line above the ground at each sample (m); negative
   * where terrain cuts it. Drawn on the profile chart.
   */
  sightLine: number[];
}

/**
 * Line of sight along a profile from sample 0 (observer) to the last sample
 * (target). Heights are metres above the ground at each end.
 */
export function lineOfSight(
  profile: { distance: number; elevation: number }[],
  observerHeight: number,
  targetHeight: number
): LosResult {
  const n = profile.length;
  const eye = profile[0].elevation + observerHeight;
  const groundVisible: boolean[] = new Array(n).fill(false);
  groundVisible[0] = true;
  let maxSlope = -Infinity;
  let maxIndex: number | null = null;

  for (let i = 1; i < n; i++) {
    const d = Math.max(profile[i].distance, 1e-6);
    const slope = (profile[i].elevation - curvatureDrop(d) - eye) / d;
    groundVisible[i] = slope >= maxSlope;
    // The target sample itself must not count as an obstacle to the target.
    if (i < n - 1 && slope > maxSlope) {
      maxSlope = slope;
      maxIndex = i;
    }
  }

  const last = profile[n - 1];
  const dT = Math.max(last.distance, 1e-6);
  const targetSlope = (last.elevation + targetHeight - curvatureDrop(dT) - eye) / dT;
  const targetVisible = targetSlope >= maxSlope;

  // Straight sight line from eye to target, in the curved-earth frame.
  const sightLine = profile.map((p) => {
    const lineHeight = eye + targetSlope * p.distance + curvatureDrop(p.distance);
    return lineHeight - p.elevation;
  });

  return { targetVisible, groundVisible, maskIndex: targetVisible ? null : maxIndex, sightLine };
}

export interface ViewshedResult {
  /** visible[ray][step]: ground at that ray/step can be seen. */
  visible: boolean[][];
  rays: number;
  steps: number;
  radius: number;
  /** Rays where elevation was missing (offline) are all false and listed here. */
  missingRays: number[];
}

/**
 * Radial-sweep viewshed: `rays` lines out from the observer, `steps` samples
 * each, every sample tested against the highest slope seen so far on its ray.
 * `targetHeight` is the height above ground that must be visible (0 = ground).
 */
export function viewshed(
  sample: (lat: number, lon: number) => number | null,
  observer: { lat: number; lon: number },
  radius: number,
  observerHeight: number,
  targetHeight = 0,
  rays = 240,
  steps = 120
): ViewshedResult | null {
  const ground = sample(observer.lat, observer.lon);
  if (ground === null) return null;
  const eye = ground + observerHeight;
  const visible: boolean[][] = [];
  const missingRays: number[] = [];

  for (let r = 0; r < rays; r++) {
    const bearing = (r / rays) * 2 * Math.PI;
    const row: boolean[] = new Array(steps).fill(false);
    let maxSlope = -Infinity;
    let missing = false;
    for (let s = 0; s < steps; s++) {
      const d = ((s + 1) / steps) * radius;
      const [lat, lon] = offset(observer.lat, observer.lon, d, bearing);
      const e = sample(lat, lon);
      if (e === null) {
        missing = true;
        break;
      }
      const drop = curvatureDrop(d);
      const slope = (e - drop - eye) / d;
      const targetSlope = (e + targetHeight - drop - eye) / d;
      row[s] = targetSlope >= maxSlope;
      if (slope > maxSlope) maxSlope = slope;
    }
    if (missing) missingRays.push(r);
    visible.push(row);
  }
  return { visible, rays, steps, radius, missingRays };
}

/**
 * The visible area as polygons in [lon, lat]: runs of visible samples on
 * each ray become a band between that ray and the next.
 */
export function viewshedPolygons(result: ViewshedResult, observer: { lat: number; lon: number }): [number, number][][][] {
  const { visible, rays, steps, radius } = result;
  const polys: [number, number][][][] = [];
  const at = (ray: number, step: number): [number, number] => {
    const d = (step / steps) * radius;
    const [lat, lon] = offset(observer.lat, observer.lon, d, (ray / rays) * 2 * Math.PI);
    return [lon, lat];
  };
  for (let r = 0; r < rays; r++) {
    const row = visible[r];
    let s = 0;
    while (s < steps) {
      if (!row[s]) {
        s++;
        continue;
      }
      const start = s;
      while (s < steps && row[s]) s++;
      // Sample i covers the band from step i to i+1 (sample 0 starts at the observer).
      const a0 = at(r - 0.5, start);
      const a1 = at(r - 0.5, s);
      const b1 = at(r + 0.5, s);
      const b0 = at(r + 0.5, start);
      polys.push([[a0, a1, b1, b0, a0]]);
    }
  }
  return polys;
}

/** Share of the circle that is visible (0..1). */
export function visibleFraction(result: ViewshedResult): number {
  let seen = 0;
  let total = 0;
  result.visible.forEach((row) =>
    row.forEach((v, s) => {
      // Weight by ring area: outer samples cover more ground.
      const w = 2 * s + 1;
      total += w;
      if (v) seen += w;
    })
  );
  return total ? seen / total : 0;
}

/** Point `d` metres from (lat, lon) on a bearing (radians from north). */
export function offset(lat: number, lon: number, d: number, bearing: number): [number, number] {
  const dLat = (d * Math.cos(bearing)) / 111320;
  const dLon = (d * Math.sin(bearing)) / (111320 * Math.cos((lat * Math.PI) / 180));
  return [lat + dLat, lon + dLon];
}
