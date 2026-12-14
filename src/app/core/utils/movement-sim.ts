// Pure movement-roadmap math shared by the service, the 2D map and the 3D globe.
// No Angular or map-engine imports, so it can be unit-tested on its own.

import { TacticalMarker, UnitMovementPlan } from '../models/military.model';

export type LonLat = [number, number];

const DEFAULT_SPEED_KMH = 4;

/** Great-circle distance in whole meters (haversine). */
export function calculateDistanceMeters(coord1: LonLat, coord2: LonLat): number {
  const R = 6371e3;
  const lat1 = (coord1[1] * Math.PI) / 180;
  const lat2 = (coord2[1] * Math.PI) / 180;
  const dLat = ((coord2[1] - coord1[1]) * Math.PI) / 180;
  const dLon = ((coord2[0] - coord1[0]) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/** Initial compass bearing from one point to another, degrees clockwise from north (0..360). */
export function bearingDegrees(from: LonLat, to: LonLat): number {
  const φ1 = (from[1] * Math.PI) / 180;
  const φ2 = (to[1] * Math.PI) / 180;
  const Δλ = ((to[0] - from[0]) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Start position of a unit: its Point / Circle centre, or null for lines and areas. */
export function getMarkerOrigin(marker: TacticalMarker): LonLat | null {
  if (marker.geometry.type === 'Point' || marker.geometry.type === 'Circle') {
    return marker.geometry.coordinates as LonLat;
  }
  return null;
}

export interface MovementLeg {
  from: LonLat;
  to: LonLat;
  distanceMeters: number;
  speedKmh: number;
  travelMinutes: number;
  dwellMinutes: number;
}

/** Splits a roadmap into legs: origin → WP1 → WP2 … with per-leg speed and hold time. */
export function buildLegs(origin: LonLat, plan: UnitMovementPlan): MovementLeg[] {
  const legs: MovementLeg[] = [];
  let prev = origin;
  for (const wp of plan.waypoints ?? []) {
    const distanceMeters = calculateDistanceMeters(prev, wp.coordinates);
    const speedKmh = positive(wp.speedKmh) ?? positive(plan.speedKmh) ?? DEFAULT_SPEED_KMH;
    legs.push({
      from: prev,
      to: wp.coordinates,
      distanceMeters,
      speedKmh,
      travelMinutes: (distanceMeters / 1000 / speedKmh) * 60,
      dwellMinutes: Math.max(0, wp.dwellMinutes ?? 0),
    });
    prev = wp.coordinates;
  }
  return legs;
}

/** Total time to run the whole roadmap, including hold times, in minutes. */
export function planDurationMinutes(origin: LonLat, plan: UnitMovementPlan): number {
  return buildLegs(origin, plan).reduce((sum, l) => sum + l.travelMinutes + l.dwellMinutes, 0);
}

/**
 * Recomputes waypoint order, leg distances and the plan totals from the actual
 * coordinates, so the numbers shown in the inspector match what the simulation does.
 */
export function recalculateMovementPlan(origin: LonLat, plan: UnitMovementPlan): UnitMovementPlan {
  const legs = buildLegs(origin, plan);
  const waypoints = (plan.waypoints ?? []).map((wp, i) => ({
    ...wp,
    order: i + 1,
    distanceFromPrevMeters: legs[i].distanceMeters,
  }));
  return {
    ...plan,
    waypoints,
    totalDistanceMeters: legs.reduce((s, l) => s + l.distanceMeters, 0),
    totalDurationMinutes: Math.round(legs.reduce((s, l) => s + l.travelMinutes + l.dwellMinutes, 0)),
  };
}

export type SimulatedState = 'idle' | 'moving' | 'holding' | 'arrived';

export interface SimulatedPosition {
  coordinates: LonLat;
  /** Path already covered: origin, every waypoint passed, then the current position. */
  traveledPath: LonLat[];
  /** Index of the leg in progress (0-based), or legs.length when arrived. */
  legIndex: number;
  state: SimulatedState;
}

/** Where a unit is `elapsedMinutes` after it starts its roadmap. */
export function simulatePosition(
  origin: LonLat,
  plan: UnitMovementPlan,
  elapsedMinutes: number
): SimulatedPosition {
  const legs = buildLegs(origin, plan);
  const path: LonLat[] = [origin];

  if (legs.length === 0 || elapsedMinutes <= 0) {
    return { coordinates: origin, traveledPath: path, legIndex: 0, state: 'idle' };
  }

  let remaining = elapsedMinutes;
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    if (remaining < leg.travelMinutes) {
      const t = leg.travelMinutes > 0 ? remaining / leg.travelMinutes : 1;
      const pos = lerp(leg.from, leg.to, t);
      path.push(pos);
      return { coordinates: pos, traveledPath: path, legIndex: i, state: 'moving' };
    }
    remaining -= leg.travelMinutes;
    path.push(leg.to);
    if (remaining < leg.dwellMinutes) {
      return { coordinates: leg.to, traveledPath: path, legIndex: i, state: 'holding' };
    }
    remaining -= leg.dwellMinutes;
  }

  const end = legs[legs.length - 1].to;
  return { coordinates: end, traveledPath: path, legIndex: legs.length, state: 'arrived' };
}

/** True when the marker has a roadmap the simulation can play. */
export function hasPlayableRoadmap(marker: TacticalMarker): boolean {
  return (
    !!marker.movementPlan?.enabled &&
    (marker.movementPlan.waypoints?.length ?? 0) > 0 &&
    getMarkerOrigin(marker) !== null
  );
}

/** Formats minutes as T+H:MM:SS (or T+MM:SS under an hour). */
export function formatMissionClock(minutes: number): string {
  const totalSec = Math.max(0, Math.round(minutes * 60));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `T+${h}:${mm}:${ss}` : `T+${mm}:${ss}`;
}

function lerp(a: LonLat, b: LonLat, t: number): LonLat {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function positive(n: number | undefined): number | undefined {
  return n !== undefined && n > 0 ? n : undefined;
}
