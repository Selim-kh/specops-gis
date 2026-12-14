import { buildMgrsGrid, mgrsStepFor } from './mgrs-grid';

describe('MGRS grid', () => {
  it('picks the grid spacing for the view width', () => {
    expect(mgrsStepFor(3_000_000)).toBe(0);
    expect(mgrsStepFor(500_000)).toBe(100_000);
    expect(mgrsStepFor(40_000)).toBe(10_000);
    expect(mgrsStepFor(5_000)).toBe(1_000);
    expect(mgrsStepFor(900)).toBe(100);
  });

  it('draws 1 km lines with square labels over Riga', () => {
    const features = buildMgrsGrid(24.05, 56.93, 24.15, 56.97, 6000);
    expect(features.length).toBeGreaterThan(10);
    const labels = features.map((f) => f.get('text')).filter(Boolean) as string[];
    expect(labels.some((l) => l.includes('LD'))).toBe(true);
  });

  it('returns nothing for an empty or polar view', () => {
    expect(buildMgrsGrid(10, 85, 20, 89, 1000)).toEqual([]);
    expect(buildMgrsGrid(20, 50, 10, 51, 1000)).toEqual([]);
  });
});
