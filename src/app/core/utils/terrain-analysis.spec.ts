import { curvatureDrop, lineOfSight, viewshed, visibleFraction } from './terrain-analysis';

/** Profile every 100 m from 0 to `length`, with ground height from `h(distance)`. */
function profile(length: number, h: (d: number) => number) {
  const out: { distance: number; elevation: number }[] = [];
  for (let d = 0; d <= length; d += 100) out.push({ distance: d, elevation: h(d) });
  return out;
}

describe('line of sight', () => {
  it('accounts for earth curvature and refraction', () => {
    // d²(1−k)/2R at 10 km with k = 0.13
    expect(curvatureDrop(10_000)).toBeCloseTo(6.83, 1);
    expect(curvatureDrop(0)).toBe(0);
  });

  it('sees across flat ground', () => {
    const res = lineOfSight(profile(2000, () => 100), 2, 2);
    expect(res.targetVisible).toBe(true);
    expect(res.maskIndex).toBeNull();
  });

  it('is masked by a ridge and reports where', () => {
    const res = lineOfSight(profile(3000, (d) => (d === 1500 ? 140 : 100)), 2, 2);
    expect(res.targetVisible).toBe(false);
    expect(res.maskIndex).toBe(15);
    // Ground just behind the ridge is in dead ground.
    expect(res.groundVisible[16]).toBe(false);
    expect(res.sightLine[15]).toBeLessThan(0);
  });

  it('sees over the ridge from a mast', () => {
    const res = lineOfSight(profile(3000, (d) => (d === 1500 ? 140 : 100)), 120, 2);
    expect(res.targetVisible).toBe(true);
  });
});

describe('viewshed', () => {
  it('sees everything on flat ground within a short radius', () => {
    const res = viewshed(() => 50, { lat: 56.95, lon: 24.1 }, 1000, 2, 0, 36, 20)!;
    expect(visibleFraction(res)).toBeGreaterThan(0.99);
  });

  it('is blocked behind a wall to the east', () => {
    // A 30 m wall 300 m east of the observer, north–south.
    const wallLon = 24.1 + 300 / (111320 * Math.cos((56.95 * Math.PI) / 180));
    const sample = (_lat: number, lon: number) => (Math.abs(lon - wallLon) < 0.0008 ? 80 : 50);
    const res = viewshed(sample, { lat: 56.95, lon: 24.1 }, 1000, 2, 0, 72, 40)!;
    const f = visibleFraction(res);
    expect(f).toBeLessThan(0.9);
    expect(f).toBeGreaterThan(0.4);
  });

  it('returns null without elevation at the observer', () => {
    expect(viewshed(() => null, { lat: 0, lon: 0 }, 1000, 2)).toBeNull();
  });
});
