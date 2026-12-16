// UTM and MGRS on the WGS84 ellipsoid, plus the other coordinate formats the
// app shows (decimal degrees, degrees-minutes-seconds). Pure functions, no
// dependencies. Polar areas (UPS: above 84°N, below 80°S) are not covered.

const A = 6378137; // semi-major axis (m)
const F = 1 / 298.257223563;
const E2 = F * (2 - F); // first eccentricity squared
const EP2 = E2 / (1 - E2); // second eccentricity squared
const K0 = 0.9996;
const DEG = Math.PI / 180;

const BAND_LETTERS = 'CDEFGHJKLMNPQRSTUVWX'; // 8° bands from 80°S; X spans 72–84°N
const COL_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // 100 km columns (no I, O)
const ROW_LETTERS = 'ABCDEFGHJKLMNPQRSTUV'; // 100 km rows, repeating every 2000 km

export interface Utm {
  zone: number;
  /** Latitude band letter (C–X). */
  band: string;
  easting: number;
  /** Includes the 10,000 km false northing in the southern hemisphere. */
  northing: number;
  hemisphere: 'N' | 'S';
}

export type LatLon = { lat: number; lon: number };

export function utmSupported(lat: number): boolean {
  return lat >= -80 && lat < 84;
}

/** UTM zone for a position, with the Norway and Svalbard exceptions. */
export function utmZone(lat: number, lon: number): number {
  const lonN = normalizeLon(lon);
  if (lat >= 56 && lat < 64 && lonN >= 3 && lonN < 12) return 32;
  if (lat >= 72 && lat < 84) {
    if (lonN >= 0 && lonN < 9) return 31;
    if (lonN >= 9 && lonN < 21) return 33;
    if (lonN >= 21 && lonN < 33) return 35;
    if (lonN >= 33 && lonN < 42) return 37;
  }
  return Math.min(60, Math.floor((lonN + 180) / 6) + 1);
}

export function bandLetter(lat: number): string {
  const i = Math.floor((lat + 80) / 8);
  return BAND_LETTERS[Math.max(0, Math.min(BAND_LETTERS.length - 1, i))];
}

/** Central meridian of a UTM zone, in degrees. */
export function zoneCentralMeridian(zone: number): number {
  return (zone - 1) * 6 - 180 + 3;
}

/** Meridian arc length from the equator to latitude φ (radians). */
function meridianArc(phi: number): number {
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  return (
    A *
    ((1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  );
}

/**
 * Latitude/longitude to UTM. `forceZone` projects into a neighbouring zone
 * (grid lines that cross a zone edge, MGRS decoding).
 */
export function toUtm(lat: number, lon: number, forceZone?: number): Utm {
  const zone = forceZone ?? utmZone(lat, lon);
  const phi = lat * DEG;
  let dLon = normalizeLon(lon) - zoneCentralMeridian(zone);
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  const lam = dLon * DEG;

  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const tan = Math.tan(phi);
  const n = A / Math.sqrt(1 - E2 * sin * sin);
  const t = tan * tan;
  const c = EP2 * cos * cos;
  const a = cos * lam;
  const m = meridianArc(phi);

  const easting =
    K0 *
      n *
      (a +
        ((1 - t + c) * a ** 3) / 6 +
        ((5 - 18 * t + t * t + 72 * c - 58 * EP2) * a ** 5) / 120) +
    500000;
  let northing =
    K0 *
    (m +
      n *
        tan *
        ((a * a) / 2 +
          ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * EP2) * a ** 6) / 720));
  if (lat < 0) northing += 10000000;

  return { zone, band: bandLetter(lat), easting, northing, hemisphere: lat < 0 ? 'S' : 'N' };
}

/** UTM to latitude/longitude. */
export function fromUtm(zone: number, hemisphere: 'N' | 'S', easting: number, northing: number): LatLon {
  const x = easting - 500000;
  const y = hemisphere === 'S' ? northing - 10000000 : northing;
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  const mu = y / K0 / (A * (1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256));
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);

  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const n1 = A / Math.sqrt(1 - E2 * sin1 * sin1);
  const t1 = tan1 * tan1;
  const c1 = EP2 * cos1 * cos1;
  const r1 = (A * (1 - E2)) / Math.pow(1 - E2 * sin1 * sin1, 1.5);
  const d = x / (n1 * K0);

  const lat =
    phi1 -
    ((n1 * tan1) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6) / 720);
  const lon =
    (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5) / 120) /
    cos1;

  return { lat: lat / DEG, lon: normalizeLon(zoneCentralMeridian(zone) + lon / DEG) };
}

/** The two-letter 100 km square ID for a UTM position. */
export function squareId(zone: number, easting: number, northing: number): string {
  const set = (zone - 1) % 3;
  const col = Math.floor(easting / 100000); // 1..8 inside a zone
  const colLetter = COL_LETTERS[(set * 8 + col - 1 + COL_LETTERS.length) % COL_LETTERS.length];
  const rowOffset = zone % 2 === 0 ? 5 : 0;
  const row = Math.floor(northing / 100000);
  const rowLetter = ROW_LETTERS[(((row + rowOffset) % 20) + 20) % 20];
  return colLetter + rowLetter;
}

/**
 * MGRS reference, e.g. "35VLC2345678901". `digits` per axis: 5 = 1 m,
 * 4 = 10 m, 3 = 100 m, 2 = 1 km, 1 = 10 km. Values are truncated, as MGRS
 * requires (a reference names the square the point is in).
 */
export function toMgrs(lat: number, lon: number, digits = 5, spaced = false): string | null {
  if (!utmSupported(lat) || !Number.isFinite(lon)) return null;
  const utm = toUtm(lat, lon);
  // Rounding can push a point a hair past the 100 km line; keep it in its square.
  const e = Math.floor(utm.easting);
  const n = Math.floor(utm.northing);
  const id = squareId(utm.zone, e, n);
  const div = 10 ** (5 - digits);
  const ee = String(Math.floor((e % 100000) / div)).padStart(digits, '0');
  const nn = String(Math.floor((n % 100000) / div)).padStart(digits, '0');
  const gzd = `${utm.zone}${utm.band}`;
  return spaced ? `${gzd} ${id} ${ee} ${nn}` : `${gzd}${id}${ee}${nn}`;
}

/** Decodes an MGRS reference to the south-west corner of its square (or its centre). */
export function fromMgrs(ref: string, centre = false): LatLon | null {
  const m = /^(\d{1,2})([C-HJ-NP-X])([A-HJ-NP-Z])([A-HJ-NP-V])(\d*)$/.exec(ref.replace(/\s+/g, '').toUpperCase());
  if (!m) return null;
  const zone = Number(m[1]);
  if (zone < 1 || zone > 60) return null;
  const band = m[2];
  const digits = m[5];
  if (digits.length % 2 !== 0 || digits.length > 10) return null;
  const half = digits.length / 2;
  const scale = 10 ** (5 - half);
  const e100 = half ? Number(digits.slice(0, half)) * scale : 0;
  const n100 = half ? Number(digits.slice(half)) * scale : 0;
  const offset = centre ? scale / 2 : 0;

  const set = (zone - 1) % 3;
  const colIndex = COL_LETTERS.indexOf(m[3]) - set * 8;
  if (colIndex < 0 || colIndex > 7) return null;
  const easting = (colIndex + 1) * 100000 + e100 + offset;

  const rowOffset = zone % 2 === 0 ? 5 : 0;
  const row = (ROW_LETTERS.indexOf(m[4]) - rowOffset + 20) % 20;
  let northing = row * 100000 + n100 + offset;

  // The row letters repeat every 2000 km: pick the cycle that lands in the band.
  const bandIndex = BAND_LETTERS.indexOf(band);
  const bandSouth = -80 + bandIndex * 8;
  const hemisphere: 'N' | 'S' = band >= 'N' ? 'N' : 'S';
  const minNorthing = toUtm(bandSouth, zoneCentralMeridian(zone), zone).northing - 100000;
  while (northing < minNorthing) northing += 2000000;

  return fromUtm(zone, hemisphere, easting, northing);
}

// ── Display formats ───────────────────────────────────────────────────────

export type CoordinateFormat = 'MGRS' | 'DD' | 'DMS' | 'UTM';

export function formatCoordinate(lat: number, lon: number, format: CoordinateFormat): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '—';
  switch (format) {
    case 'MGRS':
      return toMgrs(lat, lon, 5, true) ?? formatDd(lat, lon);
    case 'UTM': {
      if (!utmSupported(lat)) return formatDd(lat, lon);
      const u = toUtm(lat, lon);
      return `${u.zone}${u.band} ${Math.floor(u.easting)}E ${Math.floor(u.northing)}N`;
    }
    case 'DMS':
      return `${dms(lat, 'N', 'S')} ${dms(lon, 'E', 'W')}`;
    default:
      return formatDd(lat, lon);
  }
}

function formatDd(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

function dms(value: number, pos: string, neg: string): string {
  const abs = Math.abs(value);
  let d = Math.floor(abs);
  let m = Math.floor((abs - d) * 60);
  let s = Math.round(((abs - d) * 60 - m) * 600) / 10;
  if (s >= 60) { s = 0; m += 1; }
  if (m >= 60) { m = 0; d += 1; }
  return `${d}°${String(m).padStart(2, '0')}'${s.toFixed(1).padStart(4, '0')}"${value < 0 ? neg : pos}`;
}

/**
 * Reads a typed coordinate: MGRS ("35VLC 23456 78901"), decimal degrees
 * ("56.95, 24.1" or "56.95N 24.1E"), or DMS ("56°57'00"N 24°06'00"E").
 */
export function parseCoordinate(text: string): LatLon | null {
  const t = text.trim();
  if (!t) return null;

  const mgrs = fromMgrs(t, true);
  if (mgrs) return mgrs;

  const parts = splitPair(t);
  if (!parts) return null;
  let a = parseAngle(parts[0]);
  let b = parseAngle(parts[1]);
  if (!a || !b) return null;
  // Hemisphere letters decide which value is the latitude.
  if (a.axis === 'lon' || b.axis === 'lat') [a, b] = [b, a];
  const lat = a.value;
  const lon = b.value;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

function splitPair(t: string): [string, string] | null {
  if (t.includes(',')) {
    const [x, y, ...rest] = t.split(',');
    return rest.length ? null : [x.trim(), y.trim()];
  }
  // "56.95N 24.1E" or DMS pairs: split after the first hemisphere letter.
  const hemi = /^(.*?[NSEW])\s*(.+)$/i.exec(t);
  if (hemi) return [hemi[1].trim(), hemi[2].trim()];
  const ws = t.split(/\s+/);
  return ws.length === 2 ? [ws[0], ws[1]] : null;
}

function parseAngle(s: string): { value: number; axis: 'lat' | 'lon' | null } | null {
  const hemi = /([NSEW])\s*$/i.exec(s)?.[1]?.toUpperCase() ?? /^([NSEW])/i.exec(s)?.[1]?.toUpperCase();
  const nums = s.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length > 3) return null;
  const [d, m = '0', sec = '0'] = nums;
  let value = Math.abs(Number(d)) + Number(m) / 60 + Number(sec) / 3600;
  if (Number(d) < 0 || hemi === 'S' || hemi === 'W') value = -value;
  if (!Number.isFinite(value)) return null;
  const axis = hemi === 'N' || hemi === 'S' ? 'lat' : hemi === 'E' || hemi === 'W' ? 'lon' : null;
  return { value, axis };
}

function normalizeLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

// ── Range and bearing ─────────────────────────────────────────────────────

/** 6400 NATO mils in a circle. */
export function degreesToMils(deg: number): number {
  return (((deg % 360) + 360) % 360) * (6400 / 360);
}

export function formatBearing(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  return `${d.toFixed(1).padStart(5, '0')}° / ${Math.round(degreesToMils(d)).toString().padStart(4, '0')} mils`;
}

/** "850 m²", "12.4 ha", "3.25 km²". */
export function formatArea(m2: number): string {
  if (m2 < 10_000) return `${Math.round(m2)} m²`;
  if (m2 < 1_000_000) return `${Number((m2 / 10_000).toFixed(1))} ha`;
  return `${Number((m2 / 1_000_000).toFixed(2))} km²`;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  // "2 km", "2.5 km", "12.3 km": no trailing zeros.
  return `${Number((meters / 1000).toFixed(meters >= 10000 ? 1 : 2))} km`;
}
