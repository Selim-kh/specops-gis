import { Injectable } from '@angular/core';
import { calculateDistanceMeters } from '../utils/movement-sim';

/**
 * Ground elevation from the AWS Terrain Tiles "Terrarium" set: free, keyless
 * PNG tiles in web-mercator z/x/y where each pixel encodes metres above sea
 * level as R*256 + G + B/256 - 32768. About 10 m per pixel at z14 here.
 *
 * Decoded tiles are cached (least recently used first out), so repeated
 * samples in the same area are synchronous lookups.
 */
const TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const TERRARIUM_MAX_ZOOM = 14;
const TILE = 256;
const CACHE_TILES = 96;
const MAX_TILES_PER_REQUEST = 36;

export interface ProfilePoint {
  /** Metres from the start of the path. */
  distance: number;
  /** Metres above sea level. */
  elevation: number;
  lon: number;
  lat: number;
}

export type LonLat = [number, number];

@Injectable({ providedIn: 'root' })
export class ElevationService {
  private cache = new Map<string, Float32Array>();
  private pending = new Map<string, Promise<Float32Array | null>>();
  private missing = new Set<string>();

  /** Heights for one tile (256×256, row 0 = north), or null when it cannot be loaded. */
  tile(z: number, x: number, y: number, keep = true): Promise<Float32Array | null> {
    const key = `${z}/${x}/${y}`;
    const hit = this.cache.get(key);
    if (hit) {
      // Refresh its place in the LRU order.
      this.cache.delete(key);
      this.cache.set(key, hit);
      return Promise.resolve(hit);
    }
    if (this.missing.has(key)) return Promise.resolve(null);
    const inflight = this.pending.get(key);
    if (inflight) return inflight;

    const job = this.load(z, x, y)
      .then((heights) => {
        if (!heights) this.missing.add(key);
        else if (keep) this.remember(key, heights);
        return heights;
      })
      .catch(() => null) // offline: try again next time
      .finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }

  private remember(key: string, heights: Float32Array): void {
    this.cache.set(key, heights);
    while (this.cache.size > CACHE_TILES) {
      this.cache.delete(this.cache.keys().next().value!);
    }
  }

  private async load(z: number, x: number, y: number): Promise<Float32Array | null> {
    const url = TILE_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
    const res = await fetch(url);
    if (res.status === 404 || res.status === 403) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bitmap = await createImageBitmap(await res.blob());
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(TILE, TILE)
        : Object.assign(document.createElement('canvas'), { width: TILE, height: TILE });
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    const rgba = ctx.getImageData(0, 0, TILE, TILE).data;
    const heights = new Float32Array(TILE * TILE);
    for (let i = 0, p = 0; i < heights.length; i++, p += 4) {
      heights[i] = rgba[p] * 256 + rgba[p + 1] + rgba[p + 2] / 256 - 32768;
    }
    return heights;
  }

  // ── Sampling ─────────────────────────────────────────────────────────────

  /** Loads every tile covering the area at zoom z. False if the area needs too many tiles. */
  async ensureArea(west: number, south: number, east: number, north: number, z: number): Promise<boolean> {
    const [x0, y0] = tileOf(north, west, z);
    const [x1, y1] = tileOf(south, east, z);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_TILES_PER_REQUEST) return false;
    const jobs: Promise<unknown>[] = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push(this.tile(z, x, y));
    await Promise.all(jobs);
    return true;
  }

  /** The most detailed zoom at which the area fits in one request. */
  zoomForArea(west: number, south: number, east: number, north: number, maxZoom = TERRARIUM_MAX_ZOOM): number {
    for (let z = maxZoom; z > 4; z--) {
      const [x0, y0] = tileOf(north, west, z);
      const [x1, y1] = tileOf(south, east, z);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) <= MAX_TILES_PER_REQUEST) return z;
    }
    return 4;
  }

  /** Bilinear elevation from already-loaded tiles; null if a tile is not loaded. */
  sampleSync(lat: number, lon: number, z: number): number | null {
    const [px, py] = pixelOf(lat, lon, z);
    const fx = px - 0.5;
    const fy = py - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const h00 = this.pixel(z, x0, y0);
    const h10 = this.pixel(z, x0 + 1, y0);
    const h01 = this.pixel(z, x0, y0 + 1);
    const h11 = this.pixel(z, x0 + 1, y0 + 1);
    if (h00 === null || h10 === null || h01 === null || h11 === null) return null;
    return (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty;
  }

  /** One pixel by global pixel index, looked up in whichever tile holds it. */
  private pixel(z: number, gx: number, gy: number): number | null {
    const n = TILE * 2 ** z;
    gx = ((gx % n) + n) % n;
    gy = Math.max(0, Math.min(n - 1, gy));
    const tile = this.cache.get(`${z}/${Math.floor(gx / TILE)}/${Math.floor(gy / TILE)}`);
    if (!tile) return null;
    return tile[(gy % TILE) * TILE + (gx % TILE)];
  }

  async elevationAt(lat: number, lon: number, z = 13): Promise<number | null> {
    const [x, y] = tileOf(lat, lon, z);
    await this.tile(z, x, y);
    return this.sampleSync(lat, lon, z);
  }

  /**
   * Elevation along a path, at `samples` evenly spaced points. Picks the most
   * detailed zoom the path's extent allows. Null when offline.
   */
  async profile(path: LonLat[], samples = 256): Promise<ProfilePoint[] | null> {
    if (path.length < 2) return null;
    const points = densify(path, samples);
    const lons = points.map((p) => p.lon);
    const lats = points.map((p) => p.lat);
    const bbox = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] as const;
    const z = this.zoomForArea(...bbox);
    await this.ensureArea(...bbox, z);
    const out: ProfilePoint[] = [];
    for (const p of points) {
      const e = this.sampleSync(p.lat, p.lon, z);
      if (e === null) return null;
      out.push({ ...p, elevation: e });
    }
    return out;
  }
}

// ── Web-mercator helpers ───────────────────────────────────────────────────

export function pixelOf(lat: number, lon: number, z: number): [number, number] {
  const n = TILE * 2 ** z;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const phi = (clampedLat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * n;
  const y = ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * n;
  return [x, y];
}

export function tileOf(lat: number, lon: number, z: number): [number, number] {
  const [px, py] = pixelOf(lat, lon, z);
  const max = 2 ** z - 1;
  return [Math.max(0, Math.min(max, Math.floor(px / TILE))), Math.max(0, Math.min(max, Math.floor(py / TILE)))];
}

/** Evenly spaced points along a path (straight lines between vertices; fine for tactical distances). */
export function densify(path: LonLat[], samples: number): Omit<ProfilePoint, 'elevation'>[] {
  const legs: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = calculateDistanceMeters(path[i - 1], path[i]);
    legs.push(d);
    total += d;
  }
  const out: Omit<ProfilePoint, 'elevation'>[] = [];
  let leg = 0;
  let legStart = 0;
  for (let s = 0; s < samples; s++) {
    const distance = samples === 1 ? 0 : (total * s) / (samples - 1);
    while (leg < legs.length - 1 && distance > legStart + legs[leg]) {
      legStart += legs[leg];
      leg++;
    }
    const t = legs[leg] > 0 ? Math.min(1, (distance - legStart) / legs[leg]) : 0;
    const [aLon, aLat] = path[leg];
    const [bLon, bLat] = path[leg + 1];
    out.push({ distance, lon: aLon + (bLon - aLon) * t, lat: aLat + (bLat - aLat) * t });
  }
  return out;
}
