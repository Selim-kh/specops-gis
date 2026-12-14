import { testMarker } from '../../../testing/marker-factory';
import { defaultMissionState } from '../models/mission.model';
import { buildBriefingHtml } from './briefing';

describe('mission briefing', () => {
  const markers = [
    testMarker({ id: 'f', name: 'Alpha <script>', faction: 'FRIENDLY' }),
    testMarker({ id: 'h', name: 'Red Cell', faction: 'HOSTILE' }),
    testMarker({ id: 'o', name: 'OBJ Titan', faction: 'OBJECTIVE', category: 'OBJECTIVES_AREAS', typeName: 'Primary objective' }),
  ];
  const html = buildBriefingHtml({
    scenarioName: 'Op Test',
    markers,
    mission: { ...defaultMissionState(), hHour: '2026-12-14T20:00:00.000Z' },
    coordFormat: 'MGRS',
    mapImage: null,
    mapCaption: '',
    iconFor: () => 'data:image/svg+xml,x',
    generatedAt: new Date(Date.UTC(2026, 11, 14, 18, 0)),
  });

  it('is a standalone HTML document with the headline facts', () => {
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<title>Briefing · Op Test</title>');
    expect(html).toContain('141800ZDEC26'); // prepared
    expect(html).toContain('142000ZDEC26'); // H-hour
    expect(html).toContain('OBJ Titan');
    expect(html).toContain('35V LD 23625 15562');
  });

  it('escapes text from the scenario', () => {
    expect(html).not.toContain('<script>');
    expect(html).toContain('Alpha &lt;script&gt;');
  });

  it('lists phases with their DTG', () => {
    expect(html).toContain('Actions on objective');
    expect(html).toContain('T+30:00 · 142030ZDEC26');
  });
});
