// Mission briefing: a standalone, print-ready HTML document built from the
// scenario. One file with the map image embedded, so it can be emailed,
// opened anywhere, or printed to PDF from the browser.

import type { TacticalMarker, FactionStatus } from '../models/military.model';
import { FACTION_CONFIG, INTEL_REPORT, VERIFICATION_CONFIG } from '../models/military.model';
import type { MissionState } from '../models/mission.model';
import { formatDtg } from '../models/mission.model';
import { isSafeImage } from './attachments';
import { buildLegs, formatMissionClock, getMarkerOrigin } from './movement-sim';
import { CoordinateFormat, formatCoordinate, formatDistance } from './mgrs';

export interface BriefingInput {
  scenarioName: string;
  markers: TacticalMarker[];
  mission: MissionState;
  coordFormat: CoordinateFormat;
  /** PNG data URL of the map at export time, if one could be captured. */
  mapImage: string | null;
  mapCaption: string;
  /** Marker icon (data URL) for the tables. */
  iconFor: (m: TacticalMarker) => string;
  generatedAt?: Date;
}

const MODE_LABEL: Record<string, string> = {
  COVERT_STALK: 'Covert stalk',
  FOOT_PATROL: 'Foot patrol',
  TACTICAL_RUSH: 'Tactical rush',
  VEHICLE_CONVOY: 'Vehicle convoy',
};

export function buildBriefingHtml(input: BriefingInput): string {
  const now = input.generatedAt ?? new Date();
  const { markers, mission } = input;
  const visible = markers.filter((m) => m.visible !== false);
  const hHour = mission.hHour ? new Date(mission.hHour) : null;
  const coa = mission.coas.find((c) => c.id === mission.activeCoaId);
  const pos = (m: TacticalMarker) => {
    const p = position(m);
    return p ? formatCoordinate(p[1], p[0], input.coordFormat) : '—';
  };
  const at = (minutes: number) =>
    hHour ? `${formatMissionClock(minutes)} · ${formatDtg(new Date(hHour.getTime() + minutes * 60000))}` : formatMissionClock(minutes);

  const byFaction = (...f: FactionStatus[]) => visible.filter((m) => f.includes(m.faction));
  const units = (list: TacticalMarker[]) =>
    list.filter((m) => m.geometry.type === 'Point' && ['UNITS_PERSONNEL', 'VEHICLES_TRANSPORT'].includes(m.category));

  const friendly = units(byFaction('FRIENDLY'));
  const enemy = units(byFaction('HOSTILE', 'UNKNOWN_UNVERIFIED'));
  const hazards = visible.filter((m) => m.category === 'HAZARDS_INCIDENTS' || m.faction === 'HAZARD_WARNING');
  const intel = visible.filter((m) => m.typeId === INTEL_REPORT);
  const objectives = visible.filter((m) => (m.category === 'OBJECTIVES_AREAS' || m.faction === 'OBJECTIVE') && !intel.includes(m));
  const support = visible.filter((m) => ['MEDICAL_CIVILIAN', 'LOGISTICS_SUPPORT', 'POSITIONS_INFRASTRUCTURE'].includes(m.category) && !hazards.includes(m) && !objectives.includes(m));
  const moving = visible.filter((m) => m.movementPlan?.enabled && m.movementPlan.waypoints?.length);

  const counts = (Object.keys(FACTION_CONFIG) as FactionStatus[])
    .map((f) => ({ f, n: visible.filter((m) => m.faction === f).length }))
    .filter((c) => c.n > 0);

  const unitTable = (list: TacticalMarker[]) =>
    list.length
      ? `<table><thead><tr><th></th><th>Unit</th><th>Type</th><th>Strength</th><th>Location (${input.coordFormat})</th><th>Status</th><th>Notes</th></tr></thead><tbody>
${list
  .map(
    (m) => `<tr><td class="ic"><img src="${input.iconFor(m)}" alt=""></td><td><b>${esc(m.name)}</b>${m.unitComposition?.callsign ? `<div class="sub">${esc(m.unitComposition.callsign)}</div>` : ''}</td>
<td>${esc(m.typeName)}</td><td>${strength(m)}</td><td class="mono">${esc(pos(m))}</td><td>${esc(VERIFICATION_CONFIG[m.verification]?.label ?? m.verification)}</td><td class="notes">${esc(trim(m.description))}${rings(m)}</td></tr>`
  )
  .join('\n')}</tbody></table>`
      : '<p class="none">None plotted.</p>';

  const simpleTable = (list: TacticalMarker[]) =>
    list.length
      ? `<table><thead><tr><th></th><th>Name</th><th>Type</th><th>Location (${input.coordFormat})</th><th>Status</th><th>Notes</th></tr></thead><tbody>
${list
  .map(
    (m) => `<tr><td class="ic"><img src="${input.iconFor(m)}" alt=""></td><td><b>${esc(m.name)}</b></td><td>${esc(m.typeName)}${extent(m)}</td><td class="mono">${esc(pos(m))}</td><td>${esc(VERIFICATION_CONFIG[m.verification]?.label ?? m.verification)}</td><td class="notes">${esc(trim(m.description))}</td></tr>`
  )
  .join('\n')}</tbody></table>`
      : '<p class="none">None plotted.</p>';

  const phases = [...mission.phases].sort((a, b) => a.startMinutes - b.startMinutes);
  const phaseTable = phases.length
    ? `<table><thead><tr><th>Phase</th><th>Starts</th><th>Ends</th><th>Notes</th></tr></thead><tbody>
${phases
  .map((p, i) => {
    const next = phases[i + 1];
    return `<tr><td><span class="swatch" style="background:${esc(p.color)}"></span><b>${esc(p.name)}</b></td><td class="mono">${esc(at(p.startMinutes))}</td><td class="mono">${next ? esc(at(next.startMinutes)) : 'End of mission'}</td><td>${esc(p.notes ?? '')}</td></tr>`;
  })
  .join('\n')}</tbody></table>`
    : '<p class="none">No phases defined.</p>';

  const movement = moving.length
    ? moving
        .map((m) => {
          const plan = m.movementPlan!;
          // The simulator's own legs, so times here match the mission-clock playback.
          const legs = buildLegs(getMarkerOrigin(m) ?? plan.waypoints[0].coordinates, plan);
          let t = 0;
          const rows = plan.waypoints
            .map((wp, i) => {
              const leg = legs[i];
              t += leg.travelMinutes;
              const arrive = t;
              t += leg.dwellMinutes;
              return `<tr><td>${i + 1}</td><td>${esc(wp.name)}</td><td class="mono">${esc(formatCoordinate(wp.coordinates[1], wp.coordinates[0], input.coordFormat))}</td><td class="mono">${formatDistance(leg.distanceMeters)} <span class="sub">@ ${leg.speedKmh} km/h</span></td><td class="mono">${esc(at(arrive))}</td><td>${esc([wp.instruction, leg.dwellMinutes ? `hold ${leg.dwellMinutes} min` : ''].filter(Boolean).join(' · '))}</td></tr>`;
            })
            .join('\n');
          const total = legs.reduce((sum, l) => sum + l.distanceMeters, 0);
          return `<h3><img class="h3ic" src="${input.iconFor(m)}" alt=""> ${esc(m.name)} <span class="sub">${esc(MODE_LABEL[plan.movementMode] ?? plan.movementMode)} · ${plan.speedKmh} km/h · ${formatDistance(total)} · ${formatMissionClock(t)}</span></h3>
<table><thead><tr><th>#</th><th>Waypoint</th><th>Location</th><th>Leg</th><th>Arrive</th><th>Instructions</th></tr></thead><tbody>
<tr class="start"><td>SP</td><td>Start point</td><td class="mono">${esc(pos(m))}</td><td></td><td class="mono">${esc(at(0))}</td><td></td></tr>
${rows}</tbody></table>`;
        })
        .join('\n')
    : '<p class="none">No unit has a planned route.</p>';

  const attached = visible.flatMap((m) => (m.attachments ?? []).map((a) => ({ m, a })));
  const photos = attached.filter(({ a }) => isSafeImage(a.url));
  const documents = attached.filter(({ a }) => !isSafeImage(a.url));
  const photoGrid = photos
    .map(({ m, a }) => `<figure><img src="${a.url}" alt=""><figcaption><b>${esc(m.name)}</b> · ${esc(pos(m))}<br>${esc(a.name)}</figcaption></figure>`)
    .join('\n');
  const documentRows = documents.map(({ m, a }) => `<tr><td>${esc(a.name)}</td><td>${esc(m.name)}</td><td>${esc(a.size)}</td></tr>`).join('\n');
  const annex = attached.length
    ? `<h2><span class="n">5</span>Photos and documents</h2>
${photos.length ? `<div class="photos">${photoGrid}</div>` : ''}
${documents.length ? `<table><thead><tr><th>Document (kept in the scenario file)</th><th>Marker</th><th>Size</th></tr></thead><tbody>${documentRows}</tbody></table>` : ''}`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Briefing · ${esc(input.scenarioName)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font: 12px/1.45 "Segoe UI", Inter, Arial, sans-serif; color: #1b1f24; margin: 0; padding: 28px 34px; max-width: 1100px; margin: 0 auto; }
  header { border-bottom: 3px solid #0b3d5c; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; }
  h1 { margin: 0; font-size: 22px; letter-spacing: 0.5px; color: #0b3d5c; }
  .kicker { font-size: 10px; letter-spacing: 2px; color: #57606a; font-weight: 700; }
  .meta { text-align: right; font-size: 11px; color: #57606a; }
  .meta b { color: #1b1f24; }
  h2 { font-size: 14px; color: #0b3d5c; border-bottom: 1px solid #d0d7de; padding-bottom: 3px; margin: 22px 0 8px; text-transform: uppercase; letter-spacing: 1px; }
  h2 .n { color: #8c959f; margin-right: 6px; }
  h3 { font-size: 12.5px; margin: 14px 0 6px; display: flex; align-items: center; gap: 6px; }
  h3 .sub { font-weight: 400; color: #57606a; }
  .h3ic { width: 20px; height: 20px; }
  figure { margin: 0; border: 1px solid #d0d7de; border-radius: 4px; overflow: hidden; page-break-inside: avoid; }
  figure img { width: 100%; display: block; }
  figcaption { font-size: 10.5px; color: #57606a; padding: 5px 8px; background: #f6f8fa; }
  .report { border-left: 3px solid #d0d7de; padding: 2px 0 2px 10px; margin: 0 0 10px; }
  .report .text { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 3px; }
  .photos { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 8px; }
  .photos img { height: 260px; object-fit: contain; background: #f6f8fa; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0 8px; page-break-inside: auto; }
  th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #57606a; background: #f6f8fa; border-bottom: 1px solid #d0d7de; padding: 5px 6px; }
  td { border-bottom: 1px solid #eaeef2; padding: 5px 6px; vertical-align: top; }
  tr { page-break-inside: avoid; }
  tr.start td { color: #57606a; }
  td.ic { width: 30px; } td.ic img { width: 24px; height: 24px; display: block; }
  .mono { font-family: Consolas, "Roboto Mono", monospace; font-size: 11px; white-space: nowrap; }
  .notes { color: #424a53; max-width: 320px; }
  .sub { font-size: 10.5px; color: #57606a; }
  .none { color: #8c959f; font-style: italic; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { border: 1px solid #d0d7de; border-radius: 12px; padding: 2px 10px 2px 6px; font-size: 11px; display: flex; align-items: center; gap: 5px; }
  .chip i { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
  .swatch { width: 10px; height: 10px; border-radius: 2px; display: inline-block; margin-right: 6px; vertical-align: -1px; }
  .rings { color: #8250df; font-size: 10.5px; }
  footer { margin-top: 26px; border-top: 1px solid #d0d7de; padding-top: 6px; font-size: 10px; color: #8c959f; display: flex; justify-content: space-between; }
  @media print { body { padding: 0; } h2 { page-break-after: avoid; } }
</style>
</head>
<body>
<header>
  <div>
    <div class="kicker">MISSION BRIEFING</div>
    <h1>${esc(input.scenarioName)}</h1>
  </div>
  <div class="meta">
    <div>Prepared <b>${formatDtg(now)}</b></div>
    <div>H-hour <b>${hHour ? formatDtg(hHour) : 'not set'}</b></div>
    ${coa ? `<div>Course of action <b>${esc(coa.name)}</b></div>` : ''}
  </div>
</header>

${input.mapImage ? `<figure><img src="${input.mapImage}" alt="Operational map"><figcaption>${esc(input.mapCaption)}</figcaption></figure>` : ''}

<h2><span class="n">1</span>Situation</h2>
<div class="chips">${counts.map((c) => `<span class="chip"><i style="background:${FACTION_CONFIG[c.f].color}"></i>${esc(FACTION_CONFIG[c.f].label)}: <b>${c.n}</b></span>`).join('')}</div>
<h3>Enemy and unconfirmed forces</h3>
${unitTable(enemy)}
<h3>Hazards and incidents</h3>
${simpleTable(hazards)}
${intel.length ? `<h3>Intel reports</h3>
${intel
  .map(
    (m) => `<div class="report"><b>${esc(m.name)}</b> <span class="sub">${esc(VERIFICATION_CONFIG[m.verification]?.label ?? m.verification)} · ${esc(m.source || 'source not given')} · ${esc(pos(m))}</span><div class="text">${esc(m.description || 'No report written.')}</div></div>`
  )
  .join('\n')}` : ''}

<h2><span class="n">2</span>Mission and objectives</h2>
${simpleTable(objectives)}

<h2><span class="n">3</span>Execution</h2>
<h3>Phases</h3>
${phaseTable}
<h3>Friendly forces</h3>
${unitTable(friendly)}
<h3>Movement plans</h3>
${movement}

<h2><span class="n">4</span>Service support</h2>
${simpleTable(support)}

${annex}

<footer><span>${visible.length} plotted items · coordinates in ${input.coordFormat} (WGS84)</span><span>Generated by SPECOPS GIS</span></footer>
</body>
</html>
`;
}

function position(m: TacticalMarker): [number, number] | null {
  const g = m.geometry;
  if (g.type === 'Point' || g.type === 'Circle') return g.coordinates as [number, number];
  if (g.type === 'LineString') return g.coordinates[0] as [number, number];
  if (g.type === 'Polygon') {
    const ring = g.coordinates[0];
    const n = ring.length - 1 || 1;
    return [ring.slice(0, n).reduce((s, c) => s + c[0], 0) / n, ring.slice(0, n).reduce((s, c) => s + c[1], 0) / n];
  }
  return null;
}

function strength(m: TacticalMarker): string {
  const c = m.unitComposition;
  if (!c) return m.echelon ? esc(m.echelon) : '—';
  const weapons = [c.primaryWeapon, c.secondaryWeapon].filter(Boolean).join(', ');
  return `${c.headcount} pax${weapons ? `<div class="sub">${esc(weapons)}</div>` : ''}`;
}

function extent(m: TacticalMarker): string {
  if (m.geometry.type === 'Circle') return `<div class="sub">radius ${formatDistance(m.geometry.radiusMeters || 0)}</div>`;
  if (m.geometry.type === 'LineString') {
    let d = 0;
    const c = m.geometry.coordinates;
    for (let i = 1; i < c.length; i++) d += haversine(c[i - 1], c[i]);
    return `<div class="sub">${formatDistance(d)} long</div>`;
  }
  return '';
}

function rings(m: TacticalMarker): string {
  const r = m.display?.rangeRings;
  return r?.length ? `<div class="rings">Range rings: ${r.map(formatDistance).join(' / ')}</div>` : '';
}

function haversine(a: number[], b: number[]): number {
  const R = 6371008.8;
  const toR = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toR;
  const dLon = (b[0] - a[0]) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toR) * Math.cos(b[1] * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function trim(s: string | undefined, n = 180): string {
  if (!s) return '';
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function esc(s: string | number | undefined | null): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
