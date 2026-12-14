// Import and export of the common exchange formats. Everything is turned into
// a GeoJSON FeatureCollection of single geometries (Point / LineString /
// Polygon, 2D), which MilitaryOperationsService.importMarkersGeoJSON reads.
//
//   KML / KMZ  Google Earth, ATAK, most GIS tools (KMZ = zipped KML)
//   GPX        GPS units and phone apps: waypoints, routes, tracks
//   CSV        spreadsheets: lat/lon (or MGRS) columns plus name, description…

import KML from 'ol/format/KML';
import GPX from 'ol/format/GPX';
import GeoJSON from 'ol/format/GeoJSON';
import type { TacticalMarker } from '../models/military.model';
import { FACTION_CONFIG } from '../models/military.model';
import { fromMgrs } from './mgrs';
import { FeatureCollection, flattenFeatures, formatFromName } from './import-formats';

export { IMPORT_EXTENSIONS, flattenFeatures, formatFromName } from './import-formats';
export type { FeatureCollection, ImportFormat } from './import-formats';

/** Reads any supported file into a FeatureCollection. GeoJSON passes through unchanged. */
export async function readFeatureCollection(name: string, data: string | Uint8Array): Promise<FeatureCollection> {
  const format = formatFromName(name);
  if (format === 'kmz') {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    return kmlToCollection(await kmzToKml(bytes), name);
  }
  const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
  switch (format) {
    case 'kml':
      return kmlToCollection(text, name);
    case 'gpx':
      return gpxToCollection(text);
    case 'csv':
      return csvToCollection(text);
    default: {
      const parsed = JSON.parse(text);
      if (parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
        return { ...parsed, features: flattenFeatures(parsed.features) };
      }
      if (parsed?.type === 'Feature') return { type: 'FeatureCollection', features: flattenFeatures([parsed]) };
      return parsed;
    }
  }
}

// ── KML / KMZ ─────────────────────────────────────────────────────────────

function kmlToCollection(text: string, name: string): FeatureCollection {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Not valid KML (XML parse error)');
  const kml = new KML({ extractStyles: false, showPointNames: false });
  const features = kml.readFeatures(doc, { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:4326' });
  const geojson = new GeoJSON().writeFeaturesObject(features) as FeatureCollection;
  const docName = doc.querySelector('Document > name')?.textContent?.trim();
  return {
    type: 'FeatureCollection',
    ...(docName ? { scenarioName: docName } : { scenarioName: name.replace(/\.(kml|kmz)$/i, '') }),
    features: flattenFeatures(geojson.features).map((f) => {
      const p = { ...(f.properties ?? {}) };
      delete p['styleUrl'];
      if (typeof p['description'] === 'string') p['description'] = htmlToText(p['description']);
      return withDefaults({ ...f, properties: p });
    }),
  };
}

/** Pulls the first .kml file out of a KMZ (zip) archive. */
export async function kmzToKml(bytes: Uint8Array): Promise<string> {
  const entries = readZipDirectory(bytes);
  const entry = entries.find((e) => /(^|\/)doc\.kml$/i.test(e.name)) ?? entries.find((e) => /\.kml$/i.test(e.name));
  if (!entry) throw new Error('No .kml file inside the KMZ');
  const data = await zipEntryData(bytes, entry);
  return new TextDecoder().decode(data);
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function readZipDirectory(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End-of-central-directory record: signature 0x06054b50 within the last 64 KB.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a valid KMZ (zip) file');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localHeaderOffset = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    entries.push({ name, method, compressedSize, localHeaderOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function zipEntryData(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const o = entry.localHeaderOffset;
  const start = o + 30 + view.getUint16(o + 26, true) + view.getUint16(o + 28, true);
  const raw = bytes.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return raw;
  if (entry.method !== 8) throw new Error(`Unsupported zip compression (method ${entry.method})`);
  return inflateRaw(raw);
}

/** Raw-deflate decompression with the platform's DecompressionStream. */
async function inflateRaw(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const input = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    },
  });
  const reader = input.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

// ── GPX ───────────────────────────────────────────────────────────────────

function gpxToCollection(text: string): FeatureCollection {
  const features = new GPX().readFeatures(text, { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:4326' });
  const geojson = new GeoJSON().writeFeaturesObject(features) as FeatureCollection;
  return {
    type: 'FeatureCollection',
    features: flattenFeatures(geojson.features).map((f) => {
      const { name, desc, cmt, ele, time, sym, type, ...rest } = f.properties ?? {};
      const description = [desc, cmt].filter(Boolean).join('\n');
      return withDefaults({
        ...f,
        properties: {
          ...(name ? { name } : {}),
          ...(description ? { description } : {}),
          ...(ele !== undefined ? { elevation: ele } : {}),
          ...(time !== undefined ? { gpxTime: time } : {}),
          ...(sym ? { gpxSymbol: sym } : {}),
          ...(type ? { gpxType: type } : {}),
          ...rest,
          source: 'GPX import',
        },
      });
    }),
  };
}

// ── CSV ───────────────────────────────────────────────────────────────────

/**
 * One point per row. Position from lat/lon columns (lat, latitude, y / lon,
 * lng, long, longitude, x) or an MGRS column; other columns become
 * properties (name, description, faction, typeId… are understood).
 */
export function csvToCollection(text: string): FeatureCollection {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('CSV needs a header row and at least one data row');
  const header = rows[0].map((h) => h.trim());
  const lower = header.map((h) => h.toLowerCase());
  const find = (...names: string[]) => lower.findIndex((h) => names.includes(h));
  const iLat = find('lat', 'latitude', 'y');
  const iLon = find('lon', 'lng', 'long', 'longitude', 'x');
  const iMgrs = find('mgrs', 'grid', 'mgrs grid', 'grid ref', 'gridref');
  if ((iLat < 0 || iLon < 0) && iMgrs < 0) throw new Error('CSV needs lat/lon columns or an MGRS column');

  const features: any[] = [];
  rows.slice(1).forEach((row, n) => {
    if (row.every((c) => !c.trim())) return;
    let lat: number | null = null;
    let lon: number | null = null;
    if (iLat >= 0 && iLon >= 0) {
      lat = parseFloat(row[iLat]);
      lon = parseFloat(row[iLon]);
    }
    if ((lat === null || !Number.isFinite(lat) || !Number.isFinite(lon!)) && iMgrs >= 0) {
      const p = fromMgrs(row[iMgrs] ?? '', true);
      if (p) ({ lat, lon } = p);
    }
    if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    const properties: Record<string, unknown> = {};
    header.forEach((h, i) => {
      if (i === iLat || i === iLon || !h) return;
      const v = (row[i] ?? '').trim();
      if (v) properties[h] = v;
    });
    // Common spreadsheet headings for the name and the notes.
    const pick = (...keys: string[]) => {
      const k = Object.keys(properties).find((p) => keys.includes(p.toLowerCase()));
      return k ? properties[k] : undefined;
    };
    properties['name'] = pick('name', 'title', 'label', 'callsign') ?? `CSV point ${n + 1}`;
    const notes = pick('description', 'desc', 'notes', 'note', 'comment', 'comments', 'remarks');
    if (notes !== undefined) properties['description'] = notes;
    properties['source'] = properties['source'] ?? 'CSV import';
    features.push(withDefaults({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties }));
  });
  return { type: 'FeatureCollection', features };
}

/** RFC 4180-ish: quoted fields, doubled quotes, delimiter , ; or tab (detected from the header). */
export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = [',', ';', '\t'].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delim) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Lines and areas without a type become the app's own line / area types. */
function withDefaults(f: any): any {
  const p = f.properties ?? {};
  if (p.typeId) return f;
  const byGeom: Record<string, Record<string, string>> = {
    Point: { typeId: 'point_of_interest', typeName: 'Point of interest', symbolIcon: 'poi', faction: 'NEUTRAL' },
    LineString: { typeId: 'tactical_line', typeName: 'Line', symbolIcon: 'boundary_line', faction: 'OBJECTIVE' },
    Polygon: { typeId: 'polygon_boundary', typeName: 'Polygon / area boundary', symbolIcon: 'aoi', faction: 'OBJECTIVE' },
  };
  const d = byGeom[f.geometry?.type];
  return d ? { ...f, properties: { category: 'OBJECTIVES_AREAS', ...d, ...p } } : f;
}

function htmlToText(html: string): string {
  if (!/[<&]/.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return (doc.body.textContent ?? '').trim();
}

// ── KML export ────────────────────────────────────────────────────────────

const KML_EXTENDED_KEYS = ['category', 'typeId', 'typeName', 'faction', 'verification', 'symbolIcon', 'source', 'sidc', 'echelon'] as const;

/**
 * Markers as KML with one style per faction colour. App fields go into
 * ExtendedData, so a KML exported here imports back with types intact.
 * Circles become 72-sided polygons.
 */
export function markersToKml(markers: TacticalMarker[], documentName: string): string {
  const factions = [...new Set(markers.map((m) => m.faction))];
  const styles = factions
    .map((f) => {
      const color = kmlColor(FACTION_CONFIG[f]?.color ?? '#9ca3af', 'ff');
      const fill = kmlColor(FACTION_CONFIG[f]?.color ?? '#9ca3af', '40');
      return `    <Style id="f-${f}">
      <IconStyle><color>${color}</color><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle>
      <LineStyle><color>${color}</color><width>3</width></LineStyle>
      <PolyStyle><color>${fill}</color></PolyStyle>
    </Style>`;
    })
    .join('\n');

  const placemarks = markers
    .map((m) => {
      const geometry = kmlGeometry(m);
      if (!geometry) return '';
      const data = KML_EXTENDED_KEYS.filter((k) => m[k as keyof TacticalMarker] !== undefined && m[k as keyof TacticalMarker] !== '')
        .map((k) => `        <Data name="${k}"><value>${xml(String(m[k as keyof TacticalMarker]))}</value></Data>`)
        .join('\n');
      return `    <Placemark id="${xml(m.id)}">
      <name>${xml(m.name)}</name>
      <description><![CDATA[${(m.description ?? '').replace(/]]>/g, ']]]]><![CDATA[>')}]]></description>
      <styleUrl>#f-${m.faction}</styleUrl>
      <ExtendedData>
${data}
      </ExtendedData>
      ${geometry}
    </Placemark>`;
    })
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${xml(documentName)}</name>
${styles}
${placemarks}
  </Document>
</kml>
`;
}

function kmlGeometry(m: TacticalMarker): string | null {
  const c = (p: number[]) => `${p[0]},${p[1]},0`;
  const g = m.geometry;
  switch (g.type) {
    case 'Point':
      return `<Point><coordinates>${c(g.coordinates)}</coordinates></Point>`;
    case 'LineString':
      return `<LineString><tessellate>1</tessellate><coordinates>${g.coordinates.map(c).join(' ')}</coordinates></LineString>`;
    case 'Polygon':
      return `<Polygon><outerBoundaryIs><LinearRing><coordinates>${g.coordinates[0].map(c).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
    case 'Circle': {
      const [lon, lat] = g.coordinates;
      const r = g.radiusMeters || 500;
      const ring: number[][] = [];
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * 2 * Math.PI;
        ring.push([lon + (r * Math.sin(a)) / (111320 * Math.cos((lat * Math.PI) / 180)), lat + (r * Math.cos(a)) / 111320]);
      }
      return `<Polygon><outerBoundaryIs><LinearRing><coordinates>${ring.map(c).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
    }
    default:
      return null;
  }
}

/** KML colours are aabbggrr. */
function kmlColor(hex: string, alpha: string): string {
  const h = hex.replace('#', '');
  return `${alpha}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`;
}

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
