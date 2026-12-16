import type { TacticalMarker } from '../models/military.model';

const km = (meters: number) => `${(meters / 1000).toFixed(2)} km`;

/**
 * Up to 0.1.0 the Radius tool saved Web Mercator units as metres, so a circle's
 * radius was 1 / cos(latitude) too long. Those circles also kept a copy of the
 * radius in their properties, which newer ones don't: that tells them apart.
 * The corrected circle covers the same ground as the one that was drawn.
 */
export function fixOldCircle(m: TacticalMarker): TacticalMarker {
  const g = m.geometry;
  if (m.typeId !== 'circle_radius' || g.type !== 'Circle' || m.properties['radiusMeters'] !== g.radiusMeters) return m;
  const radiusMeters = Math.round(g.radiusMeters * Math.cos((g.coordinates[1] * Math.PI) / 180));
  const { radiusMeters: _old, ...properties } = m.properties;
  const relabel = (s: string) => s.replace(km(g.radiusMeters), km(radiusMeters));
  return { ...m, name: relabel(m.name), description: relabel(m.description), geometry: { ...g, radiusMeters }, properties };
}
