import type { UnitMovementPlan } from '../models/military.model';
import { testMarker } from '../../../testing/marker-factory';
import {
  buildLegs,
  calculateDistanceMeters,
  formatMissionClock,
  hasPlayableRoadmap,
  planDurationMinutes,
  recalculateMovementPlan,
  simulatePosition,
} from './movement-sim';

const origin: [number, number] = [24.1, 56.95];
// ~1 km north, then ~1 km further north
const wp1: [number, number] = [24.1, 56.95 + 1000 / 111195];
const wp2: [number, number] = [24.1, 56.95 + 2000 / 111195];

function plan(overrides: Partial<UnitMovementPlan> = {}): UnitMovementPlan {
  return {
    enabled: true,
    movementMode: 'FOOT_PATROL',
    speedKmh: 6,
    totalDistanceMeters: 0,
    totalDurationMinutes: 0,
    waypoints: [
      { id: 'w1', order: 1, coordinates: wp1, name: 'WP 1', dwellMinutes: 5 },
      { id: 'w2', order: 2, coordinates: wp2, name: 'WP 2', speedKmh: 3 },
    ],
    ...overrides,
  };
}

describe('movement simulation', () => {
  it('measures distance with the haversine formula', () => {
    expect(calculateDistanceMeters(origin, wp1)).toBeCloseTo(1000, 0);
  });

  it('splits a roadmap into legs with per-leg speed and holds', () => {
    const legs = buildLegs(origin, plan());
    expect(legs).toHaveLength(2);
    expect(legs[0].travelMinutes).toBeCloseTo(10, 1); // 1 km at 6 km/h
    expect(legs[0].dwellMinutes).toBe(5);
    expect(legs[1].speedKmh).toBe(3);
    expect(legs[1].travelMinutes).toBeCloseTo(20, 1); // 1 km at 3 km/h
    expect(planDurationMinutes(origin, plan())).toBeCloseTo(35, 1);
  });

  it('recalculates totals from the real coordinates', () => {
    const p = recalculateMovementPlan(origin, plan());
    expect(p.totalDistanceMeters).toBeCloseTo(2000, -1);
    expect(p.totalDurationMinutes).toBe(35);
    expect(p.waypoints.map((w) => w.order)).toEqual([1, 2]);
  });

  it('places the unit along the route over time', () => {
    expect(simulatePosition(origin, plan(), 0).state).toBe('idle');
    const half = simulatePosition(origin, plan(), 5);
    expect(half.state).toBe('moving');
    expect(half.coordinates[1]).toBeCloseTo((origin[1] + wp1[1]) / 2, 5);
    expect(simulatePosition(origin, plan(), 12).state).toBe('holding');
    expect(simulatePosition(origin, plan(), 25).legIndex).toBe(1);
    const end = simulatePosition(origin, plan(), 60);
    expect(end.state).toBe('arrived');
    expect(end.coordinates).toEqual(wp2);
    expect(end.traveledPath).toHaveLength(3);
  });

  it('only plays markers with an enabled roadmap and a start point', () => {
    expect(hasPlayableRoadmap(testMarker({ movementPlan: plan() }))).toBe(true);
    expect(hasPlayableRoadmap(testMarker({ movementPlan: plan({ enabled: false }) }))).toBe(false);
    expect(hasPlayableRoadmap(testMarker())).toBe(false);
  });

  it('formats the mission clock', () => {
    expect(formatMissionClock(0)).toBe('T+00:00');
    expect(formatMissionClock(5.5)).toBe('T+05:30');
    expect(formatMissionClock(66.8333)).toBe('T+1:06:50');
  });
});
