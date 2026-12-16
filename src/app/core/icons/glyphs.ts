// Inner glyphs for the tactical marker icons.
//
// Every glyph is drawn in a 40x40 viewBox, centred on (20, 20) inside the
// faction frame (shield, diamond, square, ...), and takes the faction accent
// colour. Keep them to roughly the 10..30 box so they fit every frame.

type Glyph = (c: string) => string;

/** Dark "cut-out" colour used for holes and details on filled shapes. */
const CUT = '#161b22';

const st = (c: string, w = 2) =>
  `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const text = (c: string, label: string, size = 10, y = 24) =>
  `<text x="20" y="${y}" font-family="Inter, Arial, sans-serif" font-weight="900" font-size="${size}" fill="${c}" text-anchor="middle">${label}</text>`;

const pt = (cx: number, cy: number, r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
};

/** n-pointed star / burst polygon points. */
const starPoints = (cx: number, cy: number, outer: number, inner: number, n: number, rot = -90) =>
  Array.from({ length: n * 2 }, (_, i) => pt(cx, cy, i % 2 ? inner : outer, rot + (i * 180) / n)).join(' ');

/** Ring sector between radii r1..r2 and angles a0..a1 (degrees). */
const sector = (cx: number, cy: number, r1: number, r2: number, a0: number, a1: number) =>
  `M ${pt(cx, cy, r1, a0)} L ${pt(cx, cy, r2, a0)} A ${r2} ${r2} 0 0 1 ${pt(cx, cy, r2, a1)} ` +
  `L ${pt(cx, cy, r1, a1)} A ${r1} ${r1} 0 0 0 ${pt(cx, cy, r1, a0)} Z`;

/** Gear outline with `teeth` teeth. */
const gear = (cx: number, cy: number, r: number, teeth: number) =>
  Array.from({ length: teeth * 4 }, (_, i) => {
    const deg = (i * 360) / (teeth * 4);
    return pt(cx, cy, i % 4 < 2 ? r : r * 0.72, deg);
  }).join(' ');

const wheels = (c: string, xs: number[], y: number, r = 2) =>
  xs.map((x) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" />`).join('');

const person = (c: string, x: number, y: number, scale = 1) =>
  `<circle cx="${x}" cy="${y}" r="${2.6 * scale}" fill="${c}" />` +
  `<path d="M ${x - 4.5 * scale} ${y + 9 * scale} C ${x - 4.5 * scale} ${y + 4 * scale} ${x + 4.5 * scale} ${y + 4 * scale} ${x + 4.5 * scale} ${y + 9 * scale}" ${st(c, 2)} />`;

const bomb = (c: string, filled: boolean) =>
  `<circle cx="19" cy="22" r="6" ${filled ? `fill="${c}"` : st(c, 2)} />` +
  `<path d="M 22 17 Q 25 14 27 10" ${st(c, 1.8)} />` +
  `<path d="M 26 8 L 29 11 M 29 8 L 26 11" stroke="#facc15" stroke-width="1.5" stroke-linecap="round" />`;

const tent = (c: string) =>
  `<path d="M 11 28 L 20 12 L 29 28 Z" ${st(c, 2)} /><path d="M 20 28 L 20 20 L 17 28" ${st(c, 1.5)} />`;

const rotor = (c: string, y = 12) =>
  `<line x1="10" y1="${y}" x2="30" y2="${y}" ${st(c, 1.8)} /><line x1="20" y1="${y}" x2="20" y2="${y + 3}" ${st(c, 1.5)} />`;

export const GLYPHS: Record<string, Glyph> = {
  // ── People & teams ───────────────────────────────────────────
  squad: (c) =>
    `<circle cx="16" cy="16" r="3" fill="${c}" /><circle cx="24" cy="16" r="3" fill="${c}" /><circle cx="20" cy="24" r="3.5" fill="${c}" />`,
  team: (c) =>
    `<circle cx="17" cy="18" r="3" fill="${c}" /><circle cx="23" cy="18" r="3" fill="${c}" /><path d="M 14 26 C 14 22 26 22 26 26" ${st(c, 1.5)} />`,
  operator: (c) =>
    `<circle cx="20" cy="16" r="3.5" fill="${c}" /><path d="M 15 26 C 15 22 25 22 25 26" ${st(c, 2)} />`,
  patrol: (c) =>
    `<path d="M 15 27 L 17 20 L 19 22 L 21 16 L 24 20" ${st(c, 2)} /><circle cx="21" cy="13" r="2.5" fill="${c}" />`,
  specialist: (c) =>
    `<circle cx="20" cy="16" r="3" fill="${c}" /><polygon points="20,21 22,25 25,25 23,28 24,31 20,29 16,31 17,28 15,25 18,25" fill="${c}" />`,
  reinforcement: (c) => `<path d="M 12 20 L 28 20 M 20 12 L 20 28" ${st(c, 2.5)} />`,
  unknown_person: (c) => text(c, '?', 18, 26),
  custom: (c) =>
    `<circle cx="20" cy="20" r="7.5" ${st(c, 1.8)} stroke-dasharray="3 2.2" /><circle cx="20" cy="20" r="2.5" fill="${c}" />`,
  sniper: (c) =>
    `<circle cx="20" cy="20" r="7" ${st(c, 1.8)} /><path d="M 20 10 L 20 15 M 20 25 L 20 30 M 10 20 L 15 20 M 25 20 L 30 20" ${st(c, 1.8)} /><circle cx="20" cy="20" r="1.3" fill="${c}" />`,
  machine_gun: (c) =>
    `<path d="M 10 18 L 29 18" ${st(c, 2.4)} /><path d="M 10 17 L 10 22 L 15 21 L 15 18" fill="${c}" stroke="${c}" stroke-width="1" stroke-linejoin="round" /><path d="M 23 18 L 20.5 26 M 23 18 L 25.5 26" ${st(c, 1.6)} /><circle cx="18" cy="21.5" r="1.6" fill="${c}" />`,
  mortar: (c) =>
    `<path d="M 16 27 L 25 12" ${st(c, 3.5)} /><path d="M 11 28 L 21 28" ${st(c, 2.2)} /><path d="M 22.5 17 L 27 28" ${st(c, 1.6)} />`,
  anti_tank: (c) =>
    `<path d="M 11 24 L 26 16" ${st(c, 3.2)} /><polygon points="26,13 31,14.5 27.5,19" fill="${c}" /><path d="M 15 22 L 15.5 27 M 19 20 L 19.5 25" ${st(c, 1.4)} />`,
  air_defense: (c) =>
    `<path d="M 12 29 A 8 8 0 0 1 28 29" ${st(c, 2)} /><rect x="18.6" y="12" width="2.8" height="12" rx="0.8" fill="${c}" /><polygon points="18.6,12 20,8.5 21.4,12" fill="${c}" /><path d="M 18.6 22 L 16.5 25 M 21.4 22 L 23.5 25" ${st(c, 1.4)} />`,
  command_post: (c) =>
    `<path d="M 15 10 L 15 30" ${st(c, 2)} /><polygon points="15,10.5 28,14.5 15,19" fill="${c}" /><path d="M 11 30 L 19 30" ${st(c, 2)} />`,
  eod: (c) => text(c, 'EOD', 8.5, 23.5),
  medic: (c) =>
    `<circle cx="20" cy="20" r="8" ${st(c, 1.6)} /><rect x="18.2" y="14" width="3.6" height="12" fill="${c}" /><rect x="14" y="18.2" width="12" height="3.6" fill="${c}" />`,
  forward_observer: (c) =>
    `<polygon points="20,11 29,27 11,27" ${st(c, 2)} /><circle cx="20" cy="21.5" r="2.2" fill="${c}" />`,
  k9: (c) =>
    `<ellipse cx="20" cy="24" rx="4.4" ry="3.6" fill="${c}" />${[
      [14, 18.5],
      [17.8, 14.6],
      [22.2, 14.6],
      [26, 18.5],
    ]
      .map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.9" ry="2.3" fill="${c}" />`)
      .join('')}`,
  diver: (c) =>
    `<rect x="12" y="14" width="13" height="8" rx="3" ${st(c, 2)} /><path d="M 18.5 14 L 18.5 22" ${st(c, 1.2)} /><path d="M 25 18 L 28 18 L 28 10" ${st(c, 1.8)} /><path d="M 10 27 q 2.5 -2.5 5 0 t 5 0 t 5 0 t 5 0" ${st(c, 1.6)} />`,
  parachute: (c) =>
    `<path d="M 11 19 Q 20 6 29 19 Z" ${st(c, 1.8)} /><path d="M 11 19 L 20 27 L 29 19 M 20 19 L 20 27" ${st(c, 1.2)} /><circle cx="20" cy="28.5" r="1.9" fill="${c}" />`,
  drone_operator: (c) =>
    `<rect x="11" y="19" width="18" height="9" rx="4" ${st(c, 2)} /><path d="M 15.5 21.5 L 15.5 25.5 M 13.5 23.5 L 17.5 23.5" ${st(c, 1.4)} /><circle cx="24.5" cy="23.5" r="1.3" fill="${c}" /><path d="M 17 15 A 4 4 0 0 1 23 15 M 14.5 12.5 A 7.5 7.5 0 0 1 25.5 12.5" ${st(c, 1.4)} />`,
  insurgent: (c) =>
    `<circle cx="18" cy="13.5" r="2.8" fill="${c}" /><path d="M 18 17 L 18 24.5 L 15 30 M 18 24.5 L 21 30" ${st(c, 2)} /><path d="M 13.5 22 L 28 15" ${st(c, 2)} />`,
  hvt: (c) =>
    `${person(c, 20, 16.5)}<path d="M 11 15 L 11 11 L 15 11 M 25 11 L 29 11 L 29 15 M 29 25 L 29 29 L 25 29 M 15 29 L 11 29 L 11 25" ${st(c, 1.6)} />`,
  civilian: (c) =>
    `<circle cx="20" cy="13.5" r="2.8" fill="${c}" /><polygon points="20,17.5 25.5,27 14.5,27" ${st(c, 1.8)} /><path d="M 17.5 27 L 17.5 30 M 22.5 27 L 22.5 30" ${st(c, 1.6)} />`,
  civilian_group: (c) =>
    `<circle cx="16" cy="16" r="2.5" fill="${c}" /><circle cx="24" cy="16" r="2.5" fill="${c}" /><circle cx="20" cy="22" r="2.5" fill="${c}" />`,
  hostage: (c) =>
    `${person(c, 20, 16)}<path d="M 12 11 L 12 29 M 16 11 L 16 29 M 24 11 L 24 29 M 28 11 L 28 29" ${st(c, 1.4)} />`,
  casualty: (c) =>
    `<circle cx="13.5" cy="19.5" r="2.6" fill="${c}" /><path d="M 17 20.5 L 28 20.5" ${st(c, 3)} /><path d="M 9 24 L 31 24" ${st(c, 1.8)} /><path d="M 12 24 L 12 27 M 28 24 L 28 27" ${st(c, 1.5)} />`,

  // ── Ground vehicles ──────────────────────────────────────────
  transport: (c) =>
    `<rect x="11" y="14" width="11" height="10" rx="1" ${st(c, 2)} /><path d="M 22 17 L 26 17 L 29 21 L 29 24 L 22 24" ${st(c, 2)} />${wheels(c, [15, 25], 26)}`,
  utility_veh: (c) =>
    `<path d="M 11 24 L 11 19 L 15 19 L 17 15 L 24 15 L 26 19 L 29 19 L 29 24 Z" ${st(c, 1.8)} />${wheels(c, [15, 25], 25, 2.2)}`,
  apc_tank: (c) =>
    `<rect x="12" y="18" width="16" height="6" rx="3" ${st(c, 2)} /><circle cx="20" cy="16" r="3" fill="${c}" /><line x1="20" y1="16" x2="28" y2="14" ${st(c, 2)} />`,
  apc: (c) =>
    `<polygon points="11,22 13.5,16 26.5,16 29,22" ${st(c, 2)} /><rect x="17" y="13" width="5" height="3" fill="${c}" />${wheels(c, [13.5, 18, 22.5, 27], 24.5, 1.8)}`,
  civilian_car: (c) =>
    `<path d="M 12 23 L 14 18 L 26 18 L 28 23 Z" ${st(c, 1.8)} />${wheels(c, [15, 25], 24, 1.8)}`,
  logistics_truck: (c) =>
    `<rect x="10" y="14" width="13" height="10" rx="1" ${st(c, 2)} /><path d="M 10 19 L 23 19 M 16.5 14 L 16.5 24" ${st(c, 1.2)} /><path d="M 23 17 L 27 17 L 30 21 L 30 24 L 23 24" ${st(c, 2)} />${wheels(c, [14, 26], 26)}`,
  fuel_truck: (c) =>
    `<rect x="10" y="15" width="14" height="8" rx="4" ${st(c, 2)} /><path d="M 17 16.8 C 17 16.8 15 19.2 15 20.3 A 2 2 0 0 0 19 20.3 C 19 19.2 17 16.8 17 16.8 Z" fill="${c}" /><path d="M 24 17 L 27 17 L 30 21 L 30 24 L 24 24" ${st(c, 2)} />${wheels(c, [14, 26], 26)}`,
  ambulance: (c) =>
    `<rect x="12" y="16" width="16" height="9" rx="1" ${st(c, 1.8)} /><path d="M 20 18 L 20 23 M 17.5 20.5 L 22.5 20.5" ${st(c, 2)} />`,
  wreck_veh: (c) =>
    `<path d="M 12 24 L 14 19 L 26 19 L 28 24 Z" ${st(c, 1.5)} /><path d="M 14 13 L 26 27 M 26 13 L 14 27" ${st(c, 2.4)} />`,
  custom_veh: (c) =>
    `<rect x="11" y="15" width="18" height="9" rx="2.5" ${st(c, 2)} stroke-dasharray="3 2" />${wheels(c, [15, 25], 26)}`,
  motorcycle: (c) =>
    `<circle cx="13" cy="25" r="3.5" ${st(c, 1.8)} /><circle cx="27" cy="25" r="3.5" ${st(c, 1.8)} /><path d="M 13 25 L 18 19 L 24 19 L 27 25 M 22 19 L 24 14 L 27 14" ${st(c, 1.8)} />`,
  technical: (c) =>
    `<path d="M 10 24 L 10 20 L 21 20 L 23 16 L 28 16 L 30 20 L 30 24 Z" ${st(c, 1.8)} /><path d="M 15 20 L 15 15 M 15 15 L 9 12.5" ${st(c, 2)} />${wheels(c, [14, 26], 25, 2.2)}`,
  artillery: (c) =>
    `<circle cx="18" cy="24" r="3.5" ${st(c, 2)} /><path d="M 18 21.5 L 30 12" ${st(c, 2.6)} /><path d="M 16 26 L 10 29" ${st(c, 2)} />`,
  mlrs: (c) =>
    `<polygon points="11,19 24,12 26,15.5 13,22.5" ${st(c, 1.8)} /><path d="M 13.5 18.2 L 25 12.6 M 12 20.8 L 25.5 14" ${st(c, 1)} /><path d="M 10 24 L 30 24" ${st(c, 2)} /><rect x="25" y="18" width="5" height="6" fill="${c}" />${wheels(c, [13, 19, 26], 26.5, 1.8)}`,
  bulldozer: (c) =>
    `<path d="M 10 15 L 10 27" ${st(c, 2.6)} /><rect x="13" y="16" width="12" height="7" rx="1" ${st(c, 1.8)} /><rect x="12.5" y="23.5" width="16" height="4.5" rx="2.2" ${st(c, 1.8)} /><path d="M 22 16 L 22 12" ${st(c, 1.8)} />`,
  train: (c) =>
    `<rect x="13" y="10" width="14" height="16" rx="3" ${st(c, 2)} /><rect x="15.5" y="12.5" width="9" height="5" rx="1" fill="${c}" /><circle cx="16.5" cy="22" r="1.3" fill="${c}" /><circle cx="23.5" cy="22" r="1.3" fill="${c}" /><path d="M 15 26 L 12 31 M 25 26 L 28 31 M 13 29.5 L 27 29.5" ${st(c, 1.4)} />`,
  bus: (c) =>
    `<rect x="11" y="12" width="18" height="14" rx="2" ${st(c, 2)} /><rect x="13" y="14.5" width="14" height="4.5" fill="${c}" />${wheels(c, [15, 25], 27)}`,

  // ── Air & sea ────────────────────────────────────────────────
  helicopter: (c) =>
    `${rotor(c, 14)}<ellipse cx="18.5" cy="21" rx="6.5" ry="3.8" fill="${c}" /><path d="M 24 20.5 L 30 19 M 30 16.5 L 30 21.5" ${st(c, 1.8)} /><path d="M 13 27 L 24 27 M 15 25 L 15 27 M 22 25 L 22 27" ${st(c, 1.4)} />`,
  attack_helo: (c) =>
    `${rotor(c, 14)}<ellipse cx="19" cy="21" rx="7.5" ry="2.6" fill="${c}" /><path d="M 26 20.5 L 31 19.5 M 31 17.5 L 31 22" ${st(c, 1.6)} /><path d="M 16 24.5 L 23 24.5" ${st(c, 2.2)} /><path d="M 11.5 22 L 9 25" ${st(c, 1.6)} />`,
  aircraft: (c) =>
    `<polygon points="20,9 22,16.5 30,22 30,24 22,22 21.5,27 24.5,29.5 15.5,29.5 18.5,27 18,22 10,24 10,22 18,16.5" fill="${c}" />`,
  cargo_plane: (c) =>
    `<rect x="18" y="9" width="4" height="21" rx="2" fill="${c}" /><rect x="9" y="16" width="22" height="3.2" rx="1.2" fill="${c}" /><rect x="14.5" y="26.5" width="11" height="2.4" rx="1" fill="${c}" />`,
  uav: (c) =>
    `<path d="M 9 18 L 31 18" ${st(c, 2.4)} /><path d="M 20 11 L 20 28" ${st(c, 2.6)} /><path d="M 20 28 L 16 31 M 20 28 L 24 31" ${st(c, 1.8)} />`,
  quadcopter: (c) =>
    `<rect x="17.5" y="17.5" width="5" height="5" rx="1" fill="${c}" /><path d="M 13 13 L 27 27 M 27 13 L 13 27" ${st(c, 1.6)} />${[
      [13, 13],
      [27, 13],
      [13, 27],
      [27, 27],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" ${st(c, 1.4)} />`)
      .join('')}`,
  boat: (c) =>
    `<path d="M 10 21 L 30 21 L 27 26 L 13 26 Z" fill="${c}" /><rect x="15" y="15.5" width="8" height="5.5" ${st(c, 1.6)} /><path d="M 10 29.5 q 2.5 -2 5 0 t 5 0 t 5 0 t 5 0" ${st(c, 1.4)} />`,

  // ── Positions & structures ───────────────────────────────────
  checkpoint: (c) =>
    `<line x1="12" y1="26" x2="12" y2="15" ${st(c, 2.5)} /><line x1="12" y1="17" x2="28" y2="17" ${st(c, 2.5)} stroke-dasharray="3 2" /><circle cx="20" cy="17" r="3" fill="${c}" />`,
  roadblock: (c) =>
    `<rect x="12" y="16" width="16" height="8" ${st(c, 2)} stroke-dasharray="4 2" /><line x1="12" y1="16" x2="28" y2="24" ${st(c, 1.5)} />`,
  compound: (c) =>
    `<rect x="13" y="13" width="14" height="14" ${st(c, 2)} /><rect x="17" y="17" width="6" height="6" fill="${c}" />`,
  obs_point: (c) =>
    `<circle cx="15.5" cy="22" r="3.6" ${st(c, 2)} /><circle cx="24.5" cy="22" r="3.6" ${st(c, 2)} /><path d="M 12 21 L 14 14 L 17.5 14 L 19 19 M 28 21 L 26 14 L 22.5 14 L 21 19 M 19 19 L 21 19" ${st(c, 1.6)} />`,
  protected_fac: (c) =>
    `<path d="M 20 10.5 C 25 10.5 27 11.5 27 16.5 C 27 22.5 23 26.5 20 29 C 17 26.5 13 22.5 13 16.5 C 13 11.5 15 10.5 20 10.5 Z" ${st(c, 1.8)} /><path d="M 16.5 19 L 19.2 21.8 L 23.8 16.2" ${st(c, 2)} />`,
  antenna_tower: (c) =>
    `<line x1="20" y1="14" x2="20" y2="28" ${st(c, 2)} /><line x1="16" y1="28" x2="24" y2="28" ${st(c, 2)} /><path d="M 16 16 A 5 5 0 0 1 24 16" ${st(c, 1.5)} /><path d="M 13 13 A 9 9 0 0 1 27 13" ${st(c, 1.5)} />`,
  tent_structure: tent,
  damaged_bldg: (c) =>
    `<path d="M 12 28 L 12 15 L 19 12 L 28 15 L 28 28 Z" ${st(c, 1.8)} /><path d="M 21 12.5 L 18 18 L 22 21 L 19 28" ${st(c, 1.6)} />`,
  restricted_zone: (c) =>
    `<circle cx="20" cy="20" r="8.5" ${st(c, 2.2)} /><path d="M 14 26 L 26 14" ${st(c, 2.2)} />`,
  bunker: (c) =>
    `<path d="M 11 27 L 11 22 Q 20 11 29 22 L 29 27 Z" ${st(c, 2)} /><rect x="15.5" y="20" width="9" height="2.4" rx="1" fill="${c}" />`,
  fighting_position: (c) => `<path d="M 13 13 L 13 26 L 27 26 L 27 13" ${st(c, 3.2)} stroke-dasharray="3.2 1.6" />`,
  watchtower: (c) =>
    `<rect x="15" y="11" width="10" height="5.5" ${st(c, 1.8)} /><path d="M 13.5 11 L 26.5 11" ${st(c, 2)} /><path d="M 16 16.5 L 14 29 M 24 16.5 L 26 29 M 15 24 L 25 20 M 25 24 L 15 20" ${st(c, 1.5)} />`,
  helipad: (c) => `<circle cx="20" cy="20" r="8.5" ${st(c, 1.8)} />${text(c, 'H', 11, 24)}`,
  airfield: (c) =>
    `<polygon points="15,29.5 11.5,27.5 25,10.5 28.5,12.5" ${st(c, 1.8)} /><path d="M 14 27.5 L 26 12.5" ${st(c, 1.2)} stroke-dasharray="2 2" />`,
  anchor: (c) =>
    `<circle cx="20" cy="11.5" r="2" ${st(c, 1.6)} /><path d="M 20 13.5 L 20 28.5 M 15.5 17 L 24.5 17 M 12 22 Q 13 28.5 20 28.5 Q 27 28.5 28 22" ${st(c, 2)} />`,
  bridge: (c) =>
    `<path d="M 10 18 L 30 18" ${st(c, 2.4)} /><path d="M 14 18 L 14 26 M 26 18 L 26 26 M 14 22 Q 20 17 26 22" ${st(c, 1.8)} /><path d="M 10 29 q 2.5 -2 5 0 t 5 0 t 5 0 t 5 0" ${st(c, 1.3)} />`,
  radar: (c) =>
    `<path d="M 11 14 A 13 13 0 0 0 26 29" ${st(c, 2.2)} /><path d="M 18.5 21.5 L 25 15" ${st(c, 1.6)} /><circle cx="25.5" cy="14.5" r="1.8" fill="${c}" /><path d="M 13 21 L 10 29 L 18 29" ${st(c, 1.6)} />`,
  sam: (c) =>
    `<path d="M 14 26 L 21 13 M 19.5 27 L 26.5 14" ${st(c, 2.4)} /><polygon points="20,11.5 23,11 22,14" fill="${c}" /><polygon points="25.5,12.5 28.5,12 27.5,15" fill="${c}" /><rect x="11" y="26.5" width="18" height="3" rx="1" fill="${c}" />`,
  factory: (c) => `<path d="M 11 29 L 11 17 L 16 20 L 16 17 L 21 20 L 21 17 L 26 20 L 26 11 L 29 11 L 29 29 Z" ${st(c, 1.8)} />`,
  government: (c) =>
    `<polygon points="11,16 20,11 29,16" ${st(c, 1.8)} /><path d="M 11 28.5 L 29 28.5" ${st(c, 2.2)} /><path d="M 14 18 L 14 26.5 M 18 18 L 18 26.5 M 22 18 L 22 26.5 M 26 18 L 26 26.5" ${st(c, 2)} />`,
  safe_house: (c) =>
    `<path d="M 12 28 L 12 19 L 20 12 L 28 19 L 28 28 Z" ${st(c, 1.8)} /><circle cx="20" cy="20.5" r="2" fill="${c}" /><path d="M 20 22 L 20 26 L 21.8 26" ${st(c, 1.6)} />`,
  base: (c) =>
    `<polygon points="14,11 26,11 29,14 29,26 26,29 14,29 11,26 11,14" ${st(c, 1.8)} /><path d="M 18 25 L 18 15" ${st(c, 1.6)} /><polygon points="18,15 24,17 18,19.5" fill="${c}" />`,
  tunnel: (c) =>
    `<path d="M 11 28 L 11 20 A 9 9 0 0 1 29 20 L 29 28" ${st(c, 2)} /><path d="M 15 28 L 15 21 A 5 5 0 0 1 25 21 L 25 28 Z" fill="${c}" />`,
  shelter: (c) => `<path d="M 13 19 L 20 13 L 27 19 L 27 27 L 13 27 Z" ${st(c, 2)} />`,

  // ── Hazards & incidents ──────────────────────────────────────
  bomb: (c) => bomb(c, true),
  bomb_confirmed: (c) => bomb(c, true),
  bomb_suspected: (c) => bomb(c, false),
  uxo: (c) =>
    `<rect x="17" y="12" width="6" height="12" rx="3" fill="${c}" /><polygon points="17,24 15,28.5 25,28.5 23,24" fill="${c}" /><path d="M 17.5 21 L 22.5 21" stroke="${CUT}" stroke-width="1.2" />`,
  cbrn: (c) =>
    `<circle cx="20" cy="20" r="2.5" fill="${c}" /><circle cx="20" cy="15" r="3.5" ${st(c, 1.5)} /><circle cx="16" cy="23" r="3.5" ${st(c, 1.5)} /><circle cx="24" cy="23" r="3.5" ${st(c, 1.5)} />`,
  fire: (c) =>
    `<path d="M 20 11 C 16 16.5 14 20 14 24 C 14 28 17 30 20 30 C 23 30 26 28 26 24 C 26 20 22 17 20 11 Z" fill="${c}" /><path d="M 20 21 C 18.5 23 18 24.5 18 26 C 18 27.5 19 28.3 20 28.3 C 21 28.3 22 27.5 22 26 C 22 24.5 21 23 20 21 Z" fill="${CUT}" />`,
  road_blocked: (c) =>
    `<line x1="10" y1="20" x2="30" y2="20" ${st(c, 2)} stroke-dasharray="2 2" />${text(c, '✕', 12, 24.5)}`,
  broken_bridge: (c) =>
    `<path d="M 10 18 L 18 18 L 19 21.5 M 30 18 L 22 18 L 21 14.5" ${st(c, 2.4)} /><path d="M 14 18 L 14 26 M 26 18 L 26 26" ${st(c, 1.8)} /><path d="M 10 29 q 2.5 -2 5 0 t 5 0 t 5 0 t 5 0" ${st(c, 1.3)} />`,
  flood: (c) =>
    `<polygon points="14,18 20,12 26,18" ${st(c, 1.8)} /><path d="M 10 22.5 q 2.5 -2.5 5 0 t 5 0 t 5 0 t 5 0 M 10 27.5 q 2.5 -2.5 5 0 t 5 0 t 5 0 t 5 0" ${st(c, 1.7)} />`,
  rockfall: (c) =>
    `<path d="M 10 28 L 18 14 L 22 20 L 25 16 L 30 28 Z" ${st(c, 1.8)} /><circle cx="27" cy="12" r="1.8" fill="${c}" /><circle cx="29.5" cy="17" r="1.3" fill="${c}" />`,
  unverified_rpt: (c) =>
    `<path d="M 11 12 L 29 12 L 29 24 L 19.5 24 L 15 28 L 15 24 L 11 24 Z" ${st(c, 1.8)} />${text(c, '?', 10, 21.8)}`,
  cleared_hazard: (c) =>
    `<circle cx="20" cy="20" r="8.5" ${st(c, 1.8)} /><path d="M 15.5 20 L 19 23.5 L 25 16.5" ${st(c, 2.6)} />`,
  minefield: (c) =>
    `<path d="M 9.5 25 L 30.5 25" ${st(c, 1.4)} />${[13, 20, 27]
      .map(
        (x) =>
          `<path d="M ${x - 3.4} 25 A 3.4 3.4 0 0 1 ${x + 3.4} 25 Z" fill="${c}" /><path d="M ${x} 21.6 L ${x} 19.5" ${st(c, 1.3)} />`
      )
      .join('')}<path d="M 16.5 14 L 23.5 14" ${st(c, 1.4)} stroke-dasharray="1.5 1.5" />`,
  ambush: (c) =>
    `<path d="M 11 12 L 18 20 L 11 28 M 29 12 L 22 20 L 29 28" ${st(c, 2.2)} /><circle cx="20" cy="20" r="1.8" fill="${c}" />`,
  tripwire: (c) =>
    `<path d="M 12 29 L 12 17 M 28 29 L 28 17" ${st(c, 2.2)} /><path d="M 12 19 L 28 19" ${st(c, 1)} stroke-dasharray="2 1.2" /><path d="M 20 19 L 20 22" ${st(c, 1.2)} /><circle cx="20" cy="25" r="3" fill="${c}" />`,
  wire: (c) =>
    `${[12.5, 17.5, 22.5, 27.5].map((x) => `<circle cx="${x}" cy="20" r="3.3" ${st(c, 1.4)} />`).join('')}<path d="M 9 20 L 31 20" ${st(c, 1)} />`,
  radiation: (c) =>
    `<circle cx="20" cy="20" r="2" fill="${c}" />${[-90, 30, 150]
      .map((a) => `<path d="${sector(20, 20, 3.6, 9, a - 30, a + 30)}" fill="${c}" />`)
      .join('')}`,
  chemical: (c) =>
    `<path d="M 17 11 L 17 18 L 12 27 Q 11 29 13 29 L 27 29 Q 29 29 28 27 L 23 18 L 23 11" ${st(c, 1.8)} /><path d="M 16 11 L 24 11" ${st(c, 1.8)} /><path d="M 14.7 24 L 25.3 24 L 27 27.6 L 13 27.6 Z" fill="${c}" />`,
  gas: (c) =>
    `<path d="M 14 22 a 4 4 0 0 1 1 -7.6 a 5 5 0 0 1 9.6 0 a 4 4 0 0 1 1 7.6 Z" ${st(c, 1.8)} /><path d="M 13 26 q 2 -2 4 0 t 4 0 t 4 0 t 4 0" ${st(c, 1.5)} /><path d="M 15 29.5 q 2 -2 4 0 t 4 0 t 4 0" ${st(c, 1.5)} />`,
  power_line: (c) =>
    `<path d="M 10 13 L 17 13 M 23 13 L 30 13" ${st(c, 1.5)} /><polygon points="21.5,14 16,22.5 20,22.5 18,30 25.5,20 21.5,20 23.5,14" fill="${c}" />`,
  megaphone: (c) =>
    `<path d="M 11 18 L 11 23 L 15 23 L 23 28 L 23 13 L 15 18 Z" ${st(c, 1.8)} /><path d="M 26 17 A 4 4 0 0 1 26 24 M 28.5 14.5 A 7.5 7.5 0 0 1 28.5 26.5" ${st(c, 1.4)} />`,
  crash: (c) =>
    `<path d="M 9 20 L 15.5 20 M 31 20 L 24.5 20" ${st(c, 2.4)} /><polyline points="13,16.5 16.5,20 13,23.5" ${st(c, 2)} /><polyline points="27,16.5 23.5,20 27,23.5" ${st(c, 2)} /><polygon points="${starPoints(20, 20, 4.5, 2, 6)}" fill="${c}" />`,
  gunfire: (c) =>
    `<path d="M 9.5 23 L 23 23" ${st(c, 2.6)} /><path d="M 9.5 23 L 9.5 27 L 13 25.5" fill="${c}" stroke="${c}" stroke-width="1" /><path d="M 26 23 L 30 23 M 25.5 19.5 L 29 17 M 25.5 26.5 L 29 29" ${st(c, 1.6)} />`,
  explosion: (c) =>
    `<polygon points="${starPoints(20, 20, 10, 4.6, 10)}" fill="${c}" /><circle cx="20" cy="20" r="2.2" fill="${CUT}" />`,
  impact: (c) =>
    `<path d="M 20 9 L 20 18" ${st(c, 2)} /><polyline points="16.5,15 20,18.5 23.5,15" ${st(c, 2)} /><ellipse cx="20" cy="25.5" rx="9" ry="3.2" ${st(c, 1.5)} /><circle cx="20" cy="25" r="2.6" fill="${c}" />`,

  // ── Control measures & objectives ────────────────────────────
  primary_obj: (c) =>
    `<circle cx="20" cy="20" r="7" ${st(c, 2)} /><circle cx="20" cy="20" r="2.5" fill="${c}" /><line x1="20" y1="10" x2="20" y2="30" ${st(c, 1.5)} /><line x1="10" y1="20" x2="30" y2="20" ${st(c, 1.5)} />`,
  secondary_obj: (c) =>
    `<circle cx="20" cy="20" r="6" ${st(c, 1.8)} stroke-dasharray="3 2" /><circle cx="20" cy="20" r="2" fill="${c}" />`,
  poi: (c) =>
    `<path d="M 20 12 C 16.5 12 14 14.5 14 18 C 14 23 20 29 20 29 C 20 29 26 23 26 18 C 26 14.5 23.5 12 20 12 Z" fill="${c}" /><circle cx="20" cy="18" r="2" fill="${CUT}" />`,
  intel: (c) =>
    `<path d="M 13 11 H 23 L 27 15 V 29 H 13 Z" fill="${c}" /><path d="M 23 11 V 15 H 27" fill="none" stroke="${CUT}" stroke-width="1.3" /><path d="M 16 18.5 H 24 M 16 22 H 24 M 16 25.5 H 21" stroke="${CUT}" stroke-width="1.7" stroke-linecap="round" />`,
  aoi: (c) =>
    `<rect x="11" y="11" width="18" height="18" rx="3" ${st(c, 1.8)} stroke-dasharray="3 2" /><circle cx="20" cy="20" r="2.6" fill="${c}" />`,
  boundary_line: (c) =>
    `<path d="M 10 20 L 30 20" ${st(c, 2.2)} /><path d="M 16 14 L 16 26 M 24 14 L 24 26" ${st(c, 1.6)} />`,
  entry_exit: (c) =>
    `<path d="M 13 20 L 27 20 M 23 15 L 28 20 L 23 25" ${st(c, 2)} />`,
  rv_point: (c) => `<polygon points="20,13 25,24 20,21 15,24" fill="${c}" />`,
  evac_area: (c) =>
    `<path d="M 12 22 L 12 28 L 28 28 L 28 22" ${st(c, 1.8)} /><path d="M 20 25 L 20 11 M 15 16 L 20 11 L 25 16" ${st(c, 2.2)} />`,
  review_area: (c) =>
    `<circle cx="18" cy="18" r="6" ${st(c, 2)} /><path d="M 22.5 22.5 L 28.5 28.5" ${st(c, 3)} />`,
  custom_obj: (c) =>
    `<path d="M 14 10 L 14 30" ${st(c, 2)} /><polygon points="14,10.5 27,15 14,19.5" ${st(c, 1.8)} /><circle cx="18.5" cy="15" r="1.5" fill="${c}" />`,
  lz: (c) => `<path d="M 20 10.5 L 20 20 M 20 20 L 12 28.5 M 20 20 L 28 28.5" ${st(c, 2.6)} />`,
  pz: (c) => text(c, 'PZ', 11, 24),
  breach: (c) =>
    `<path d="M 22 10.5 L 22 16.5 M 22 23.5 L 22 29.5" ${st(c, 3.4)} /><path d="M 10 20 L 28.5 20" ${st(c, 2)} /><polyline points="25,16.5 28.5,20 25,23.5" ${st(c, 2)} />`,
  assault: (c) =>
    `<polygon points="11,26.5 23,14.5 19.5,13 29,11 27,20.5 25.5,17 13.5,29" fill="${c}" />`,
  sbf: (c) =>
    `<path d="M 11 27 L 29 27" ${st(c, 2.2)} /><path d="M 13 27 L 17 15 M 27 27 L 23 15" ${st(c, 1.8)} /><polyline points="14.5,16.5 17,13.5 19,17" ${st(c, 1.6)} /><polyline points="21,17 23,13.5 25.5,16.5" ${st(c, 1.6)} />`,
  trp: (c) =>
    `<rect x="14" y="14" width="12" height="12" ${st(c, 1.8)} /><path d="M 20 9.5 L 20 30.5 M 9.5 20 L 30.5 20" ${st(c, 1.4)} />`,
  orp: (c) => `<circle cx="20" cy="20" r="9" ${st(c, 1.6)} />${text(c, 'ORP', 7, 22.5)}`,
  start_point: (c) => `<circle cx="20" cy="20" r="8.5" ${st(c, 1.6)} />${text(c, 'SP', 8.5, 23)}`,
  release_point: (c) => `<circle cx="20" cy="20" r="8.5" ${st(c, 1.6)} />${text(c, 'RP', 8.5, 23)}`,
  nav_point: (c) =>
    `<polygon points="20,11 29,20 20,29 11,20" ${st(c, 1.8)} /><circle cx="20" cy="20" r="2.2" fill="${c}" />`,
  exfil: (c) => `<path d="M 13 21 L 20 14 L 27 21 M 13 27.5 L 20 20.5 L 27 27.5" ${st(c, 2.4)} />`,
  infil: (c) => `<path d="M 13 12.5 L 20 19.5 L 27 12.5 M 13 19 L 20 26 L 27 19" ${st(c, 2.4)} />`,
  eye: (c) =>
    `<path d="M 10 20 Q 20 10 30 20 Q 20 30 10 20 Z" ${st(c, 1.8)} /><circle cx="20" cy="20" r="3.6" fill="${c}" /><circle cx="20" cy="20" r="1.3" fill="${CUT}" />`,
  phase_line: (c) =>
    `<path d="M 10 20 L 30 20" ${st(c, 2.4)} />${text(c, 'PL', 7.5, 16.5)}`,

  // ── Medical & civil ──────────────────────────────────────────
  aid_station: (c) =>
    `<rect x="17.5" y="13" width="5" height="14" fill="${c}" rx="1" /><rect x="13" y="17.5" width="14" height="5" fill="${c}" rx="1" />`,
  hospital: (c) => `<rect x="12" y="12" width="16" height="16" rx="2.5" ${st(c, 1.6)} />${text(c, 'H', 12, 24.5)}`,
  ccp: (c) => text(c, 'CCP', 8.5, 23.5),
  medevac: (c) =>
    `${rotor(c, 11.5)}<rect x="18.2" y="17" width="3.6" height="12" fill="${c}" /><rect x="14" y="21.2" width="12" height="3.6" fill="${c}" />`,
  triage: (c) =>
    `<path d="M 13 12 L 24 12 L 28 16 L 28 28 L 13 28 Z" ${st(c, 1.8)} /><circle cx="24" cy="15.8" r="1.2" fill="${c}" /><path d="M 15.5 20.5 L 25.5 20.5 M 15.5 24.5 L 25.5 24.5" ${st(c, 2)} />`,
  field_hospital: (c) =>
    `${tent(c).replace(/<path d="M 20 28[^>]*\/>/, '')}<rect x="18.8" y="19.5" width="2.4" height="7" fill="${c}" /><rect x="16.5" y="21.8" width="7" height="2.4" fill="${c}" />`,
  water: (c) => `<path d="M 20 10.5 C 20 10.5 13 18.5 13 23 A 7 7 0 0 0 27 23 C 27 18.5 20 10.5 20 10.5 Z" fill="${c}" />`,
  food: (c) =>
    `<path d="M 15 11 L 15 29 M 12.5 11 L 12.5 15.5 Q 15 19 17.5 15.5 L 17.5 11" ${st(c, 1.6)} /><path d="M 24.5 11 Q 28.5 15 25 20 L 25 29" ${st(c, 2)} />`,
  camp: (c) => `<path d="M 9.5 28 L 15.5 16 L 21.5 28 Z M 18.5 28 L 24.5 13.5 L 30.5 28" ${st(c, 1.8)} />`,
  school: (c) =>
    `<path d="M 20 15 Q 15 12 11 13 L 11 26 Q 15 25 20 28 Q 25 25 29 26 L 29 13 Q 25 12 20 15 Z" ${st(c, 1.8)} /><path d="M 20 15 L 20 28" ${st(c, 1.4)} />`,
  worship: (c) =>
    `<rect x="13" y="20" width="14" height="9" ${st(c, 1.8)} /><path d="M 13 20 Q 20 10 27 20" ${st(c, 1.8)} /><path d="M 20 12.5 L 20 9" ${st(c, 1.6)} /><path d="M 18.5 29 L 18.5 24.5 L 21.5 24.5 L 21.5 29" ${st(c, 1.3)} />`,
  embassy: (c) =>
    `<rect x="12" y="19" width="16" height="10" ${st(c, 1.8)} /><path d="M 15.5 21.5 L 15.5 26.5 M 20 21.5 L 20 26.5 M 24.5 21.5 L 24.5 26.5" ${st(c, 1.4)} /><path d="M 20 19 L 20 9.5" ${st(c, 1.5)} /><polygon points="20,9.5 27,11.5 20,13.8" fill="${c}" />`,
  marketplace: (c) =>
    `<path d="M 11 16 L 29 16 L 28.5 20 Q 26.5 22 24.5 20 Q 22.5 22 20.5 20 Q 18.5 22 16.5 20 Q 14.5 22 12.5 20 Z" ${st(c, 1.6)} /><path d="M 13 21 L 13 28 M 27 21 L 27 28 M 10.5 28.5 L 29.5 28.5" ${st(c, 1.8)} />`,
  civilian_evac: (c) =>
    `${person(c, 15, 13.5, 0.9)}<path d="M 18 24 L 29 24 M 25 20 L 29 24 L 25 28" ${st(c, 2)} />`,
  protected_loc: (c) =>
    `<path d="M 20 10.5 L 28 13 L 28 20 C 28 25 24 28 20 30 C 16 28 12 25 12 20 L 12 13 Z" ${st(c, 1.8)} /><polygon points="12,13 20,10.5 28,13 20,20" fill="${c}" /><polygon points="13.4,24.8 20,20 26.6,24.8 20,30" fill="${c}" />`,
  assembly_pt: (c) =>
    `<circle cx="20" cy="20" r="2.4" fill="${c}" /><path d="M 11 11 L 16.2 16.2 M 29 11 L 23.8 16.2 M 11 29 L 16.2 23.8 M 29 29 L 23.8 23.8" ${st(c, 2)} /><path d="M 13 16.5 L 16.5 16.5 L 16.5 13 M 27 16.5 L 23.5 16.5 L 23.5 13 M 13 23.5 L 16.5 23.5 L 16.5 27 M 27 23.5 L 23.5 23.5 L 23.5 27" ${st(c, 1.5)} />`,
  safety_perim: (c) => `<circle cx="20" cy="20" r="9" ${st(c, 1.6)} stroke-dasharray="3 2" />${person(c, 20, 16.5, 0.85)}`,
  pills: (c) =>
    `<g transform="rotate(-45 20 20)"><rect x="11.5" y="16.3" width="17" height="7.4" rx="3.7" ${st(c, 1.8)} /><path d="M 15.2 16.3 L 20 16.3 L 20 23.7 L 15.2 23.7 A 3.7 3.7 0 0 1 15.2 16.3 Z" fill="${c}" /></g>`,

  // ── Logistics, power & comms ─────────────────────────────────
  ammo_box: (c) =>
    `<rect x="11" y="15" width="18" height="12" rx="1" ${st(c, 2)} /><path d="M 11 19 L 29 19" ${st(c, 1.6)} /><rect x="17.5" y="12" width="5" height="3" fill="${c}" /><circle cx="20" cy="23" r="1.8" fill="${c}" />`,
  ammo: (c) =>
    [14, 20, 26]
      .map(
        (x) =>
          `<path d="M ${x - 2} 28.5 L ${x - 2} 17 Q ${x} 10.5 ${x + 2} 17 L ${x + 2} 28.5 Z" fill="${c}" /><path d="M ${x - 2} 25 L ${x + 2} 25" stroke="${CUT}" stroke-width="1" />`
      )
      .join(''),
  wrench: (c) =>
    `<path d="M 13 27.5 L 22.5 18" ${st(c, 3.4)} /><circle cx="24.6" cy="15.6" r="3.6" ${st(c, 2.4)} /><rect x="24.6" y="10.4" width="4" height="4" fill="${CUT}" transform="rotate(45 26.6 12.4)" />`,
  fuel_can: (c) =>
    `<rect x="14" y="15" width="12" height="13" rx="1.5" ${st(c, 2)} /><path d="M 16 15 L 16 12 L 20 12" ${st(c, 1.8)} /><line x1="16" y1="18" x2="24" y2="25" ${st(c, 1.5)} />`,
  lightning: (c) => `<polygon points="21,11.5 14,21 19,21 17,28.5 26,18 21,18" fill="${c}" />`,
  radio_set: (c) =>
    `<rect x="14" y="17" width="12" height="11" rx="1" ${st(c, 2)} /><line x1="16" y1="17" x2="16" y2="10" ${st(c, 2)} /><circle cx="20" cy="22" r="2" fill="${c}" />`,
  warehouse: (c) =>
    `<path d="M 11 28 L 11 17 L 20 12 L 29 17 L 29 28 Z" ${st(c, 1.8)} /><rect x="16" y="21" width="8" height="7" ${st(c, 1.5)} /><path d="M 16 23.5 L 24 23.5 M 16 26 L 24 26" ${st(c, 1)} />`,
  gears: (c) =>
    `<polygon points="${gear(17, 22, 6.5, 8)}" fill="${c}" /><circle cx="17" cy="22" r="2.2" fill="${CUT}" /><polygon points="${gear(25.5, 14.5, 4.4, 6)}" fill="${c}" /><circle cx="25.5" cy="14.5" r="1.4" fill="${CUT}" />`,
  crate: (c) =>
    `<rect x="12" y="13" width="16" height="15" ${st(c, 2)} /><path d="M 12 13 L 28 28 M 15 13 L 15 28 M 25 13 L 25 28" ${st(c, 1.2)} />`,
  water_tank: (c) =>
    `<ellipse cx="20" cy="13" rx="7" ry="2.4" ${st(c, 1.6)} /><path d="M 13 13 L 13 23 A 7 2.4 0 0 0 27 23 L 27 13" ${st(c, 1.8)} /><path d="M 15 25 L 14 30 M 25 25 L 26 30" ${st(c, 1.6)} /><path d="M 20 16.5 C 20 16.5 18 19 18 20.2 A 2 2 0 0 0 22 20.2 C 22 19 20 16.5 20 16.5 Z" fill="${c}" />`,
  rations: (c) =>
    `<rect x="13" y="13" width="14" height="16" rx="2" ${st(c, 1.8)} /><path d="M 13 17 L 27 17 M 13 25 L 27 25" ${st(c, 1.4)} />${text(c, 'R', 7, 23.5)}`,
  parking: (c) => `<rect x="12" y="12" width="16" height="16" rx="3" ${st(c, 1.6)} />${text(c, 'P', 13, 25)}`,
  farp: (c) =>
    `${rotor(c, 11.5)}<path d="M 20 16.5 C 20 16.5 14.5 23 14.5 25.5 A 5.5 5.5 0 0 0 25.5 25.5 C 25.5 23 20 16.5 20 16.5 Z" fill="${c}" />`,
  airdrop: (c) =>
    `<path d="M 12 16 Q 20 6 28 16 Z" ${st(c, 1.6)} /><path d="M 12 16 L 16 22 M 28 16 L 24 22 M 20 16 L 20 22" ${st(c, 1.1)} /><rect x="15" y="22" width="10" height="7.5" fill="${c}" />`,
  cache: (c) =>
    `<rect x="11" y="20" width="18" height="9" ${st(c, 1.8)} /><path d="M 12 17 L 27 12.5" ${st(c, 2.2)} /><path d="M 12 17 L 12.5 20 M 17 15.5 L 17.5 18" ${st(c, 1.5)} />`,
  satellite: (c) =>
    `<g transform="rotate(-30 20 20)"><rect x="17" y="17" width="6" height="6" fill="${c}" /><rect x="8.5" y="18" width="7" height="4" ${st(c, 1.4)} /><rect x="24.5" y="18" width="7" height="4" ${st(c, 1.4)} /><path d="M 15.5 20 L 17 20 M 23 20 L 24.5 20 M 20 23 L 20 26.5" ${st(c, 1.2)} /><path d="M 16.5 28.5 A 4 4 0 0 1 23.5 28.5" ${st(c, 1.4)} /></g>`,
  crane: (c) =>
    `<path d="M 15 29 L 15 11 M 11.5 11 L 29 11 M 11 29 L 19.5 29" ${st(c, 2)} /><path d="M 15 15 L 19 11" ${st(c, 1.2)} /><path d="M 26 11 L 26 20" ${st(c, 1.2)} /><path d="M 26 20 Q 28 22 26 24 Q 24 22.5 25 21.5" ${st(c, 1.4)} /><rect x="11" y="11.5" width="3" height="3" fill="${c}" />`,
  battery: (c) =>
    `<rect x="10.5" y="15" width="16.5" height="10" rx="1.5" ${st(c, 1.8)} /><rect x="27" y="18" width="2.5" height="4" fill="${c}" /><rect x="13" y="17.5" width="3.6" height="5" fill="${c}" /><rect x="17.8" y="17.5" width="3.6" height="5" fill="${c}" />`,
  server: (c) =>
    [11, 17.5, 24]
      .map(
        (y) =>
          `<rect x="12" y="${y}" width="16" height="5" rx="1" ${st(c, 1.5)} /><circle cx="15" cy="${y + 2.5}" r="1" fill="${c}" />`
      )
      .join(''),
};

// Older catalog keys that share a drawing with another glyph.
const ALIASES: Record<string, string> = {
  dz: 'parachute',
  hvt_location: 'hvt',
  sniper_threat: 'sniper',
  drone_threat: 'quadcopter',
};

export function glyphSvg(key: string, accent: string): string {
  const glyph = GLYPHS[key] ?? GLYPHS[ALIASES[key]];
  return glyph ? glyph(accent) : `<circle cx="20" cy="20" r="4" fill="${accent}" />`;
}

export function hasGlyph(key: string): boolean {
  return key in GLYPHS || key in ALIASES;
}

/** Groups shown in the inspector's icon picker. Every glyph appears once. */
export const GLYPH_GROUPS: Array<{ label: string; keys: string[] }> = [
  {
    label: 'People & teams',
    keys: [
      'squad', 'team', 'operator', 'patrol', 'specialist', 'reinforcement', 'sniper', 'machine_gun', 'mortar',
      'anti_tank', 'air_defense', 'command_post', 'eod', 'medic', 'forward_observer', 'k9', 'diver', 'parachute',
      'drone_operator', 'insurgent', 'hvt', 'hostage', 'civilian', 'civilian_group', 'casualty', 'unknown_person', 'custom',
    ],
  },
  {
    label: 'Ground vehicles',
    keys: [
      'transport', 'utility_veh', 'apc_tank', 'apc', 'civilian_car', 'logistics_truck', 'fuel_truck', 'ambulance',
      'technical', 'motorcycle', 'artillery', 'mlrs', 'bulldozer', 'train', 'bus', 'wreck_veh', 'custom_veh',
    ],
  },
  { label: 'Air & sea', keys: ['helicopter', 'attack_helo', 'aircraft', 'cargo_plane', 'uav', 'quadcopter', 'boat'] },
  {
    label: 'Positions & structures',
    keys: [
      'checkpoint', 'roadblock', 'compound', 'obs_point', 'watchtower', 'bunker', 'fighting_position', 'base',
      'protected_fac', 'antenna_tower', 'radar', 'sam', 'helipad', 'airfield', 'anchor', 'bridge', 'tunnel',
      'factory', 'government', 'safe_house', 'tent_structure', 'shelter', 'damaged_bldg', 'restricted_zone',
    ],
  },
  {
    label: 'Hazards & incidents',
    keys: [
      'bomb_suspected', 'bomb_confirmed', 'uxo', 'minefield', 'tripwire', 'wire', 'cbrn', 'radiation', 'chemical',
      'gas', 'fire', 'explosion', 'impact', 'gunfire', 'ambush', 'flood', 'rockfall', 'power_line', 'road_blocked',
      'broken_bridge', 'crash', 'megaphone', 'unverified_rpt', 'cleared_hazard',
    ],
  },
  {
    label: 'Control measures & objectives',
    keys: [
      'primary_obj', 'secondary_obj', 'poi', 'intel', 'aoi', 'trp', 'nav_point', 'rv_point', 'lz', 'pz', 'orp', 'start_point',
      'release_point', 'breach', 'assault', 'sbf', 'entry_exit', 'infil', 'exfil', 'evac_area', 'boundary_line',
      'phase_line', 'review_area', 'eye', 'custom_obj',
    ],
  },
  {
    label: 'Medical & civil',
    keys: [
      'aid_station', 'hospital', 'field_hospital', 'ccp', 'medevac', 'triage', 'pills', 'water', 'food', 'camp',
      'school', 'worship', 'embassy', 'marketplace', 'civilian_evac', 'protected_loc', 'assembly_pt', 'safety_perim',
    ],
  },
  {
    label: 'Logistics, power & comms',
    keys: [
      'ammo_box', 'ammo', 'crate', 'cache', 'airdrop', 'rations', 'water_tank', 'fuel_can', 'farp', 'warehouse',
      'parking', 'wrench', 'gears', 'crane', 'lightning', 'battery', 'radio_set', 'satellite', 'server',
    ],
  },
];

/** "fuel_truck" → "Fuel truck", for picker tooltips. */
export function glyphLabel(key: string): string {
  const special: Record<string, string> = {
    apc_tank: 'Tank / IFV', apc: 'Wheeled APC', uav: 'UAV (fixed-wing)', mlrs: 'Rocket launcher', lz: 'Landing zone',
    pz: 'Pickup zone', orp: 'Objective rally point', trp: 'Target reference point', sbf: 'Support by fire',
    ccp: 'Casualty collection point', eod: 'EOD team', farp: 'FARP', hvt: 'High-value target', k9: 'K9 unit',
    cbrn: 'CBRN', uxo: 'UXO', aoi: 'Area of interest', poi: 'Point of interest', intel: 'Intel report', obs_point: 'Observation post',
  };
  if (special[key]) return special[key];
  const words = key.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
