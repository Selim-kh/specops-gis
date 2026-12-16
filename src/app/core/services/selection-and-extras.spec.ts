import { TestBed } from '@angular/core/testing';
import { testMarker } from '../../../testing/marker-factory';
import { INTEL_REPORT, MIL_PRESETS } from '../models/military.model';
import { defaultMissionState, readViews } from '../models/mission.model';
import { isSafeImage, readAttachment } from '../utils/attachments';
import { buildBriefingHtml } from '../utils/briefing';
import { MilitaryOperationsService } from './military-operations.service';
import { parsePlaces } from './place-search.service';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const photo = { id: 'p1', name: 'bridge.png', type: 'image' as const, url: PNG, uploadedAt: '2026-12-16T10:00:00Z' };

describe('group selection', () => {
  let svc: MilitaryOperationsService;
  let ids: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({});
    svc = TestBed.inject(MilitaryOperationsService);
    svc.clearHistory();
    ids = svc.currentMarkers.slice(0, 3).map((m) => m.id);
  });

  it('grows and shrinks between one marker and a group', () => {
    svc.selectMarker(ids[0]);
    svc.toggleInSelection(ids[1]);
    expect(svc.selectedIds).toEqual([ids[0], ids[1]]);
    expect(svc.selectedMarkerId).toBeNull();
    svc.toggleInSelection(ids[0]);
    expect(svc.selectedMarkerId).toBe(ids[1]);
    expect(svc.selectedGroup.size).toBe(0);
  });

  it('changes all markers in one undo step', () => {
    const before = svc.currentMarkers;
    svc.updateMarkers(ids, () => ({ faction: 'NEUTRAL' }), 'Faction changed');
    expect(svc.currentMarkers.filter((m) => ids.includes(m.id)).every((m) => m.faction === 'NEUTRAL')).toBe(true);
    svc.undo();
    expect(svc.currentMarkers).toBe(before);
  });

  it('keeps two quick deletes as separate steps and drops them from the selection', () => {
    const n = svc.currentMarkers.length;
    const more = svc.currentMarkers.slice(3, 6).map((m) => m.id);
    svc.selectMarkers([...ids, ...more]);
    svc.deleteMarkers(ids);
    expect(svc.selectedIds).toEqual(more);
    svc.deleteMarkers(more);
    svc.undo();
    expect(svc.currentMarkers.length).toBe(n - 3);
  });

  it('selects the copies after duplicating', () => {
    const n = svc.currentMarkers.length;
    svc.duplicateMarkers(ids);
    expect(svc.currentMarkers.length).toBe(n + 3);
    expect(svc.selectedIds.length).toBe(3);
    expect(svc.selectedIds.some((id) => ids.includes(id))).toBe(false);
  });

  it('saves attachments and views in the scenario file', () => {
    svc.addAttachments(ids[0], [photo]);
    svc.addView({ id: 'v', name: 'Bridge', engine: '3d', lat: 56.9, lon: 24.1, zoom: 15, heading: 30, pitch: -40 });
    const file = svc.exportMarkersGeoJSON();
    svc.importMarkersGeoJSON(file, 'replace');
    expect(svc.currentMarkers.find((m) => m.id === ids[0])?.attachments[0].url).toBe(PNG);
    expect(svc.mission.views).toEqual([{ id: 'v', name: 'Bridge', engine: '3d', lat: 56.9, lon: 24.1, zoom: 15, heading: 30, pitch: -40 }]);
  });
});

describe('attachments', () => {
  it('shows only embedded bitmap images', () => {
    expect(isSafeImage(PNG)).toBe(true);
    expect(isSafeImage('https://example.com/a.png')).toBe(false);
    expect(isSafeImage('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeImage('data:image/png;base64,AA" onerror="x')).toBe(false);
  });

  it('keeps documents and refuses very large ones', async () => {
    const doc = await readAttachment(new File(['hello'], 'orders.txt', { type: 'text/plain' }));
    expect(doc.type).toBe('document');
    expect(doc.url).toContain('base64,');
    await expect(readAttachment(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.pdf'))).rejects.toThrow('up to 5.0 MB');
  });

  it('puts photos in the briefing and lists everything else', () => {
    const remote = { ...photo, id: 'p2', name: 'remote.png', url: 'https://example.com/a.png' };
    const html = buildBriefingHtml({
      scenarioName: 'Op', markers: [testMarker({ attachments: [photo, remote] })], mission: defaultMissionState(),
      coordFormat: 'MGRS', mapImage: null, mapCaption: '', iconFor: () => 'data:,',
    });
    expect(html).toContain(`<img src="${PNG}"`);
    expect(html).toContain('remote.png');
    expect(html).not.toContain('https://example.com');
  });
});

describe('intel reports', () => {
  it('start empty and are printed in full in the briefing', () => {
    TestBed.configureTestingModule({});
    const svc = TestBed.inject(MilitaryOperationsService);
    const item = MIL_PRESETS.find((i) => i.typeId === INTEL_REPORT)!;
    const m = svc.createMarkerFromCatalog(item, [24.1, 56.95]);
    expect(m.description).toBe('');
    expect(svc.selectedMarkerId).toBe(m.id);
    const text = `<b>Two trucks</b> ${'x'.repeat(400)} end`;
    const html = buildBriefingHtml({
      scenarioName: 'Op', markers: [{ ...m, description: text }], mission: defaultMissionState(),
      coordFormat: 'MGRS', mapImage: null, mapCaption: '', iconFor: () => 'data:,',
    });
    expect(html).toContain(`&lt;b&gt;Two trucks&lt;/b&gt; ${'x'.repeat(400)} end`);
    expect(html.split(m.name).length - 1).toBe(1); // not repeated as an objective
  });
});

describe('places and views', () => {
  it('reads search results and zooms to their size', () => {
    const [town, bad] = parsePlaces([
      { lat: '56.95', lon: '24.1', name: 'Riga', display_name: 'Riga, Latvia', boundingbox: ['56.85', '57.08', '23.93', '24.32'] },
      { lat: 'x', lon: null },
    ]);
    expect(town).toMatchObject({ name: 'Riga', detail: 'Latvia', lat: 56.95, lon: 24.1 });
    expect(town.zoom).toBeGreaterThan(10);
    expect(town.zoom).toBeLessThan(13);
    expect(bad).toBeUndefined();
  });

  it('drops broken saved views', () => {
    expect(readViews([{ name: 'ok', lat: 1, lon: 2, zoom: 3 }, { name: 'bad', lat: 200, lon: 2, zoom: 3 }, null]).length).toBe(1);
  });
});
