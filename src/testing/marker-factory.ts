import type { TacticalMarker } from '../app/core/models/military.model';

/** A complete marker for tests; override only what the test is about. */
export function testMarker(overrides: Partial<TacticalMarker> = {}): TacticalMarker {
  return {
    id: 'm-1',
    name: 'Test Squad',
    category: 'UNITS_PERSONNEL',
    typeId: 'squad',
    typeName: 'Squad',
    faction: 'FRIENDLY',
    verification: 'confirmed',
    geometry: { type: 'Point', coordinates: [24.1, 56.95] },
    symbolIcon: 'squad',
    description: '',
    source: 'Test',
    visible: true,
    lastUpdated: '2026-12-14T12:00:00Z',
    createdAt: '2026-12-14T12:00:00Z',
    scenarioId: 'test',
    timeline: [],
    attachments: [],
    display: { iconSize: 'md', showLabel: true, opacity: 1, height3D: 0, remainVisibleZoomOut3D: true },
    properties: {},
    ...overrides,
  };
}
