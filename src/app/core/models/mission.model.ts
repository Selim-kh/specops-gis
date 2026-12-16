// Mission-level planning data that sits beside the markers: the H-hour, the
// phases of the operation on the mission clock, and alternative courses of
// action (COAs). Saved in the scenario file and covered by undo / redo.

import type { TacticalMarker } from './military.model';

export interface MissionPhase {
  id: string;
  name: string;
  /** Start on the mission clock, minutes after H-hour. A phase runs until the next one starts. */
  startMinutes: number;
  color: string;
  notes?: string;
}

/**
 * A course of action. The active COA's markers and phases are the live ones
 * (MilitaryOperationsService.markers$ / mission.phases); every other COA keeps
 * its own copy here until it is switched to.
 */
export interface CourseOfAction {
  id: string;
  name: string;
  notes?: string;
  markers?: TacticalMarker[];
  phases?: MissionPhase[];
}

export interface MissionState {
  /** H-hour (mission clock T+0) as an ISO date-time, or null when not set. */
  hHour: string | null;
  phases: MissionPhase[];
  coas: CourseOfAction[];
  activeCoaId: string;
  /** Named map positions, shared by all COAs. */
  views?: SavedView[];
}

export interface SavedView {
  id: string;
  name: string;
  engine: '2d' | '3d';
  lat: number;
  lon: number;
  zoom: number;
  heading: number;
  pitch: number;
}

/** Saved views from a scenario file; broken entries are left out. */
export function readViews(raw: unknown): SavedView[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v) => v && typeof v.name === 'string' && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180 && Number.isFinite(v.zoom))
    .map((v, i) => ({
      id: String(v.id ?? `view-${i + 1}`),
      name: v.name,
      engine: v.engine === '3d' ? '3d' : '2d',
      lat: Number(v.lat),
      lon: Number(v.lon),
      zoom: Number(v.zoom),
      heading: Number(v.heading) || 0,
      pitch: Number(v.pitch) || 0,
    }));
}

export const PHASE_COLORS = ['#00d4ff', '#a855f7', '#f59e0b', '#22c55e', '#ef4444', '#ec4899', '#14b8a6', '#facc15'];

export function defaultMissionState(): MissionState {
  return {
    hHour: null,
    phases: [
      { id: 'phase-1', name: 'Infiltration', startMinutes: 0, color: PHASE_COLORS[0] },
      { id: 'phase-2', name: 'Actions on objective', startMinutes: 30, color: PHASE_COLORS[1] },
      { id: 'phase-3', name: 'Exfiltration', startMinutes: 55, color: PHASE_COLORS[2] },
    ],
    coas: [{ id: 'coa-a', name: 'COA A' }],
    activeCoaId: 'coa-a',
  };
}

/** The phase running at `minutes` on the mission clock (phases sorted by start). */
export function phaseAt(phases: MissionPhase[], minutes: number): MissionPhase | null {
  let current: MissionPhase | null = null;
  for (const p of [...phases].sort((a, b) => a.startMinutes - b.startMinutes)) {
    if (p.startMinutes <= minutes) current = p;
  }
  return current;
}

/**
 * Military date-time group for a moment, e.g. "141530ZDEC26"
 * (day, hour, minute, Zulu, month, two-digit year).
 */
export function formatDtg(date: Date): string {
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    `${p(date.getUTCDate())}${p(date.getUTCHours())}${p(date.getUTCMinutes())}Z` +
    `${months[date.getUTCMonth()]}${String(date.getUTCFullYear()).slice(-2)}`
  );
}
