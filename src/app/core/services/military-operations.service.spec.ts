import { TestBed } from '@angular/core/testing';
import { MilitaryOperationsService } from './military-operations.service';
import { testMarker } from '../../../testing/marker-factory';

describe('MilitaryOperationsService history and COAs', () => {
  let svc: MilitaryOperationsService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    svc = TestBed.inject(MilitaryOperationsService);
    svc.clearHistory();
  });

  it('undoes and redoes a delete', () => {
    const before = svc.currentMarkers;
    const victim = before[0];
    svc.deleteMarker(victim.id);
    expect(svc.currentMarkers.some((m) => m.id === victim.id)).toBe(false);
    expect(svc.undo()).toContain('Delete');
    expect(svc.currentMarkers).toBe(before); // the same array: dirty tracking sees "saved"
    expect(svc.redo()).toContain('Delete');
    expect(svc.currentMarkers.some((m) => m.id === victim.id)).toBe(false);
  });

  it('merges quick edits of the same marker into one step', () => {
    const before = svc.currentMarkers;
    const m = before[0];
    for (const pct of [90, 80, 70, 60]) {
      svc.updateMarker({ ...svc.currentMarkers.find((x) => x.id === m.id)!, display: { ...m.display, opacity: pct / 100 } }, `Opacity ${pct}%`);
    }
    svc.undo();
    expect(svc.currentMarkers).toBe(before);
  });

  it('clears redo after a new edit', () => {
    svc.addMarker(testMarker({ id: 'x1', name: 'X1' }));
    svc.undo();
    svc.addMarker(testMarker({ id: 'x2', name: 'X2' }));
    expect(svc.redo()).toBeNull();
  });

  it('keeps each course of action separate', () => {
    const coaA = svc.mission.activeCoaId;
    const countA = svc.currentMarkers.length;
    const coaB = svc.addCoa('COA B', false);
    expect(svc.mission.activeCoaId).toBe(coaB.id);
    expect(svc.currentMarkers.length).toBe(0);
    svc.addMarker(testMarker({ id: 'b1', name: 'Only in B' }));
    svc.switchCoa(coaA);
    expect(svc.currentMarkers.length).toBe(countA);
    expect(svc.coaMarkers(coaB.id).map((m) => m.name)).toEqual(['Only in B']);
    // Undo the switch: back in B with its marker.
    svc.undo();
    expect(svc.mission.activeCoaId).toBe(coaB.id);
    expect(svc.currentMarkers.map((m) => m.name)).toEqual(['Only in B']);
  });

  it('saves phases, H-hour and COAs in the scenario file', () => {
    svc.setHHour('2026-12-14T20:00:00.000Z');
    svc.addPhase('Consolidation', 70);
    svc.addCoa('COA B', true);
    const text = svc.exportMarkersGeoJSON();
    svc.importMarkersGeoJSON(text, 'replace');
    expect(svc.mission.hHour).toBe('2026-12-14T20:00:00.000Z');
    expect(svc.mission.phases.map((p) => p.name)).toContain('Consolidation');
    expect(svc.mission.coas.map((c) => c.name)).toEqual(['COA A', 'COA B']);
  });
});
