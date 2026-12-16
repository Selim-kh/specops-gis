import { testMarker } from '../../../testing/marker-factory';
import { featureToMarker, markerToFeature } from '../services/military-operations.service';

const old = testMarker({
  typeId: 'circle_radius',
  name: 'Security Radius #1 (2.00 km)',
  description: 'Tactical radius zone of 2.00 km radius.',
  geometry: { type: 'Circle', coordinates: [24.1, 60], radiusMeters: 2000 },
  properties: { radiusMeters: 2000, note: 'kept' },
});
const reopen = (m: typeof old) => featureToMarker(markerToFeature(m), new Set(), 's')!;

describe('circles saved before 0.1.1', () => {
  it('get their true radius, in the label too', () => {
    const m = reopen(old);
    expect(m.geometry).toEqual({ type: 'Circle', coordinates: [24.1, 60], radiusMeters: 1000 });
    expect(m.name).toBe('Security Radius #1 (1.00 km)');
    expect(m.description).toContain('1.00 km');
    expect(m.properties).toEqual({ note: 'kept' });
  });

  it('are corrected only once, and new circles never', () => {
    expect(reopen(reopen(old)).geometry).toEqual(reopen(old).geometry);
    const fresh = testMarker({ typeId: 'circle_radius', geometry: { type: 'Circle', coordinates: [24.1, 60], radiusMeters: 2000 } });
    expect(reopen(fresh).geometry).toEqual(fresh.geometry);
  });
});
