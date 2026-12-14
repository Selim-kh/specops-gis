// The light part of the import code: format detection and geometry clean-up.
// Kept apart from geo-formats.ts so the startup bundle doesn't carry the KML /
// GPX parsers, which load only when a file is imported or exported.

export type ImportFormat = 'geojson' | 'kml' | 'kmz' | 'gpx' | 'csv';

export interface FeatureCollection {
  type: 'FeatureCollection';
  features: any[];
  [key: string]: unknown;
}

export const IMPORT_EXTENSIONS = ['geojson', 'json', 'kml', 'kmz', 'gpx', 'csv', 'txt'];

export function formatFromName(name: string): ImportFormat {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'kml') return 'kml';
  if (ext === 'kmz') return 'kmz';
  if (ext === 'gpx') return 'gpx';
  if (ext === 'csv' || ext === 'txt') return 'csv';
  return 'geojson';
}

/** Splits Multi* geometries and collections into single features and drops altitude. */
export function flattenFeatures(features: any[]): any[] {
  const out: any[] = [];
  for (const f of features) {
    const g = f?.geometry;
    if (!g) continue;
    const parts: any[] = [];
    const collect = (geom: any) => {
      if (!geom) return;
      switch (geom.type) {
        case 'GeometryCollection':
          geom.geometries?.forEach(collect);
          break;
        case 'MultiPoint':
          geom.coordinates.forEach((c: number[]) => parts.push({ type: 'Point', coordinates: c }));
          break;
        case 'MultiLineString':
          geom.coordinates.forEach((c: number[][]) => parts.push({ type: 'LineString', coordinates: c }));
          break;
        case 'MultiPolygon':
          geom.coordinates.forEach((c: number[][][]) => parts.push({ type: 'Polygon', coordinates: c }));
          break;
        default:
          parts.push(geom);
      }
    };
    collect(g);
    parts.forEach((geom, i) => {
      const name = f.properties?.name;
      out.push({
        ...f,
        id: parts.length > 1 && f.id != null ? `${f.id}-${i + 1}` : f.id,
        geometry: drop3d(geom),
        properties: parts.length > 1 && name ? { ...f.properties, name: `${name} (${i + 1})` } : f.properties,
      });
    });
  }
  return out;
}

function drop3d(g: any): any {
  if (g.type === 'Circle') return g;
  const strip = (c: any): any => (typeof c[0] === 'number' ? [c[0], c[1]] : c.map(strip));
  return { ...g, coordinates: strip(g.coordinates) };
}
