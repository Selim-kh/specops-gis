import {
  formatArea,
  bandLetter,
  degreesToMils,
  formatBearing,
  formatCoordinate,
  formatDistance,
  fromMgrs,
  fromUtm,
  parseCoordinate,
  toMgrs,
  toUtm,
  utmZone,
} from './mgrs';

/** Ground distance in metres between two nearby points. */
function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  return Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180));
}

describe('MGRS / UTM', () => {
  it('matches reference grid references', () => {
    expect(toMgrs(0, 0)).toBe('31NAA6602100000');
    expect(toMgrs(0, 3)).toBe('31NEA0000000000');
    expect(toMgrs(40.7128, -74.006)).toBe('18TWL8395907350');
    expect(toMgrs(56.95, 24.1)).toBe('35VLD2362515562');
  });

  it('formats with spaces and fewer digits', () => {
    expect(toMgrs(56.95, 24.1, 5, true)).toBe('35V LD 23625 15562');
    expect(toMgrs(56.95, 24.1, 3, true)).toBe('35V LD 236 155');
  });

  it('round-trips to within a metre around the world', () => {
    const cases: [number, number][] = [
      [0, 0], [56.95, 24.1], [-33.8688, 151.2093], [40.7128, -74.006], [60, 5],
      [78.2, 15.6], [-79.9, -170], [83.9, 10], [-0.0001, 0.0001], [51.5074, -0.1278],
    ];
    for (const [lat, lon] of cases) {
      const ref = toMgrs(lat, lon)!;
      const back = fromMgrs(ref, true)!;
      expect(metres({ lat, lon }, back), `${lat},${lon} → ${ref}`).toBeLessThan(1);
    }
  });

  it('applies the Norway and Svalbard zone exceptions', () => {
    expect(utmZone(60, 5)).toBe(32); // south-west Norway widens zone 32
    expect(utmZone(78, 10)).toBe(33); // Svalbard: zone 32 does not exist
    expect(utmZone(78, 22)).toBe(35);
    expect(bandLetter(56.95)).toBe('V');
    expect(bandLetter(-33.9)).toBe('H');
  });

  it('is outside MGRS (UPS) near the poles', () => {
    expect(toMgrs(85, 0)).toBeNull();
    expect(toMgrs(-81, 0)).toBeNull();
  });

  it('converts UTM both ways', () => {
    const u = toUtm(0, 0);
    expect(u.zone).toBe(31);
    expect(u.easting).toBeCloseTo(166021.44, 1);
    expect(u.northing).toBeCloseTo(0, 3);
    const back = fromUtm(u.zone, u.hemisphere, u.easting, u.northing);
    expect(back.lat).toBeCloseTo(0, 7);
    expect(back.lon).toBeCloseTo(0, 7);
  });
});

describe('parseCoordinate', () => {
  const riga = { lat: 56.95, lon: 24.1 };
  it.each([
    '56.95, 24.1',
    '56.95 24.1',
    '56.95N 24.1E',
    '24.1E 56.95N',
    `56°57'00"N 24°06'00"E`,
    '35VLD2362515562',
    '35V LD 23625 15562',
  ])('reads %s', (text) => {
    const p = parseCoordinate(text);
    expect(p).not.toBeNull();
    expect(metres(riga, p!)).toBeLessThan(2);
  });

  it('rejects garbage and out-of-range values', () => {
    expect(parseCoordinate('garbage')).toBeNull();
    expect(parseCoordinate('')).toBeNull();
    expect(parseCoordinate('95, 24')).toBeNull();
  });

  it('formats every coordinate style', () => {
    expect(formatCoordinate(56.95, 24.1, 'MGRS')).toBe('35V LD 23625 15562');
    expect(formatCoordinate(56.95, 24.1, 'DD')).toContain('56.95');
    expect(formatCoordinate(56.95, 24.1, 'DMS')).toContain('56°57');
    expect(formatCoordinate(56.95, 24.1, 'UTM')).toMatch(/^35V /);
  });
});

describe('bearing and distance text', () => {
  it('converts degrees to NATO mils', () => {
    expect(degreesToMils(360)).toBe(0); // a full circle is bearing 0000
    expect(degreesToMils(180)).toBe(3200);
    expect(degreesToMils(-90)).toBe(4800);
    expect(degreesToMils(45)).toBe(800);
    expect(formatBearing(45)).toBe('045.0° / 0800 mils');
  });

  it('drops trailing zeros on distances', () => {
    expect(formatDistance(250)).toBe('250 m');
    expect(formatDistance(1000)).toBe('1 km');
    expect(formatDistance(1500)).toBe('1.5 km');
    expect(formatDistance(2345)).toBe('2.35 km');
    expect(formatDistance(12345)).toBe('12.3 km');
  });
});

describe('formatArea', () => {
  it('picks m², hectares or km²', () => {
    expect(formatArea(850.4)).toBe('850 m²');
    expect(formatArea(124_000)).toBe('12.4 ha');
    expect(formatArea(3_250_000)).toBe('3.25 km²');
  });
});
