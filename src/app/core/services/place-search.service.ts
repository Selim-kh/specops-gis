import { Injectable } from '@angular/core';

export interface Place {
  name: string;
  /** The rest of the address. */
  detail: string;
  lat: number;
  lon: number;
  zoom: number;
}

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
/** Nominatim's usage policy: at most one request a second, and no search-as-you-type. */
const MIN_INTERVAL_MS = 1000;

/** Finds towns, streets and landmarks by name with OpenStreetMap's Nominatim. Sends only the search text. */
@Injectable({ providedIn: 'root' })
export class PlaceSearchService {
  private cache = new Map<string, Place[]>();
  private nextAt = 0;

  async search(text: string): Promise<Place[]> {
    const query = text.trim();
    const key = query.toLowerCase();
    const known = this.cache.get(key);
    if (known) return known;

    const wait = this.nextAt - Date.now();
    this.nextAt = Math.max(Date.now(), this.nextAt) + MIN_INTERVAL_MS;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));

    const params = new URLSearchParams({ format: 'jsonv2', limit: '6', q: query });
    const res = await fetch(`${ENDPOINT}?${params}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Place search answered ${res.status}`);
    const places = parsePlaces(await res.json());
    this.cache.set(key, places);
    return places;
  }
}

export function parsePlaces(raw: unknown): Place[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) => {
    const lat = parseFloat(r?.lat);
    const lon = parseFloat(r?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    const full = String(r.display_name ?? '');
    const name = String(r.name || full.split(',')[0] || 'Unnamed place');
    const detail = full.startsWith(`${name},`) ? full.slice(name.length + 1).trim() : full;
    return [{ name, detail, lat, lon, zoom: zoomForBox(r.boundingbox) }];
  });
}

/** Zoom at which a [south, north, west, east] box about fills the map. */
function zoomForBox(box: unknown): number {
  if (!Array.isArray(box) || box.length !== 4) return 15;
  const [south, north, west, east] = box.map(Number);
  const span = Math.max(east - west, (north - south) * 2);
  if (!Number.isFinite(span) || span <= 0) return 17;
  return Math.round(Math.max(3, Math.min(17, Math.log2((360 * 3.5) / span))) * 10) / 10;
}
