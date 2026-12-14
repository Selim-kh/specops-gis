// Procedural low-poly 3D models for the Cesium globe.
//
// Every model is built in code from boxes, cylinders and extruded profiles
// and written out as a binary glTF (GLB), so the app ships no model files.
// Conventions: metres, glTF Y-up, the model faces +X (Cesium heading 0 =
// east), origin on the ground at the model's centre.

export type ModelKind =
  | 'soldier' | 'fireteam' | 'squad' | 'sniper' | 'heavy_weapon' | 'civilian'
  | 'tank' | 'apc' | 'truck' | 'cargo_truck' | 'fuel_truck' | 'car' | 'ambulance' | 'technical' | 'motorcycle'
  | 'artillery' | 'mlrs' | 'bulldozer' | 'bus' | 'train' | 'wreck'
  | 'helicopter' | 'attack_helicopter' | 'jet' | 'cargo_plane' | 'uav' | 'quadcopter' | 'boat'
  | 'house' | 'compound' | 'bunker' | 'watchtower' | 'tent' | 'field_hospital' | 'hospital' | 'government'
  | 'factory' | 'warehouse' | 'antenna' | 'radar' | 'sam' | 'checkpoint' | 'roadblock' | 'helipad' | 'base'
  | 'crates' | 'fuel_bladder' | 'water_tank' | 'generator' | 'satellite_dish' | 'crane' | 'ied' | 'uxo' | 'flag';

type V3 = [number, number, number];
type RGB = [number, number, number];

// ── Colour helpers ─────────────────────────────────────────────────────────

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: RGB, f: number): RGB => [c[0] * f, c[1] * f, c[2] * f];
/** glTF vertex colours are linear; our palette is sRGB. */
const toLinear = (c: RGB): RGB => c.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))) as RGB;

interface Palette {
  paint: RGB;   // main body, tinted toward the faction colour
  accent: RGB;  // bright faction colour for markings
  dark: RGB;    // tyres, tracks, weapons
  metal: RGB;
  glass: RGB;
  canvas: RGB;
  skin: RGB;
  concrete: RGB;
  roof: RGB;
  wood: RGB;
  red: RGB;
  white: RGB;
}

function palette(factionHex: string): Palette {
  const accent = hexToRgb(factionHex);
  return {
    paint: mix(hexToRgb('#4b5320'), accent, 0.45),
    accent,
    dark: hexToRgb('#1f2328'),
    metal: hexToRgb('#6b7280'),
    glass: hexToRgb('#0f2a3a'),
    canvas: mix(hexToRgb('#7a6f4f'), accent, 0.25),
    skin: hexToRgb('#c99a6e'),
    concrete: hexToRgb('#9a958c'),
    roof: hexToRgb('#6b3f2a'),
    wood: hexToRgb('#8a6a3f'),
    red: hexToRgb('#d32f2f'),
    white: hexToRgb('#eeeeee'),
  };
}

// ── Mesh builder (flat-shaded triangles with vertex colours) ──────────────

class Mesh {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly col: number[] = [];
  private stack: Array<(p: V3) => V3> = [];

  /** Run `fn` with every vertex passed through `t` (nestable). */
  with(t: (p: V3) => V3, fn: () => void): void {
    this.stack.push(t);
    fn();
    this.stack.pop();
  }

  private tf(p: V3): V3 {
    for (let i = this.stack.length - 1; i >= 0; i--) p = this.stack[i](p);
    return p;
  }

  tri(a: V3, b: V3, c: V3, color: RGB): void {
    a = this.tf(a); b = this.tf(b); c = this.tf(c);
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-9) return;
    n = [n[0] / len, n[1] / len, n[2] / len];
    const lc = toLinear(color);
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nrm.push(n[0], n[1], n[2]);
      this.col.push(lc[0], lc[1], lc[2]);
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3, color: RGB): void {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /** Axis-aligned box from its centre and full size. */
  box(c: V3, s: V3, color: RGB): void {
    const [x0, y0, z0] = [c[0] - s[0] / 2, c[1] - s[1] / 2, c[2] - s[2] / 2];
    const [x1, y1, z1] = [c[0] + s[0] / 2, c[1] + s[1] / 2, c[2] + s[2] / 2];
    const top = shade(color, 1.05);
    const side = shade(color, 0.92);
    this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], top); // top
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], shade(color, 0.6)); // bottom
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], color); // +x
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color); // -x
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], side); // +z
    this.quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], side); // -z
  }

  /** Side profile in the XY plane, extruded across Z from z0 to z1. Profile is counter-clockwise. */
  extrude(profile: Array<[number, number]>, z0: number, z1: number, color: RGB): void {
    const n = profile.length;
    for (let i = 1; i < n - 1; i++) {
      const [a, b, c] = [profile[0], profile[i], profile[i + 1]];
      this.tri([a[0], a[1], z1], [b[0], b[1], z1], [c[0], c[1], z1], shade(color, 0.92));
      this.tri([a[0], a[1], z0], [c[0], c[1], z0], [b[0], b[1], z0], shade(color, 0.92));
    }
    for (let i = 0; i < n; i++) {
      const p = profile[i];
      const q = profile[(i + 1) % n];
      this.quad([p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1], color);
    }
  }

  /** Cylinder (or cone when r1 differs) along an axis, centred on `c`. */
  cyl(c: V3, r0: number, r1: number, length: number, axis: 'x' | 'y' | 'z', color: RGB, seg = 12): void {
    const at = (t: number, ang: number, r: number): V3 => {
      const a = r * Math.cos(ang);
      const b = r * Math.sin(ang);
      const h = t * length - length / 2;
      // Mirrored on x / z so every axis keeps outward-facing triangles.
      if (axis === 'x') return [c[0] + h, c[1] + a, c[2] - b];
      if (axis === 'y') return [c[0] + a, c[1] + h, c[2] + b];
      return [c[0] + a, c[1] - b, c[2] + h];
    };
    const cap0 = at(0, 0, 0);
    const cap1 = at(1, 0, 0);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const p00 = at(0, a0, r0), p01 = at(0, a1, r0), p10 = at(1, a0, r1), p11 = at(1, a1, r1);
      this.quad(p00, p10, p11, p01, color);
      if (r1 > 0) this.tri(cap1, p11, p10, shade(color, 1.05));
      if (r0 > 0) this.tri(cap0, p00, p01, shade(color, 0.9));
    }
  }

  /** Low-poly sphere (or ellipsoid with per-axis radii). */
  sphere(c: V3, r: V3, color: RGB, seg = 10, rings = 6): void {
    const p = (i: number, j: number): V3 => {
      const th = (i / seg) * Math.PI * 2;
      const ph = (j / rings) * Math.PI;
      return [c[0] + r[0] * Math.sin(ph) * Math.cos(th), c[1] + r[1] * Math.cos(ph), c[2] + r[2] * Math.sin(ph) * Math.sin(th)];
    };
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < seg; i++) this.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), color);
  }
}

// Transform helpers for Mesh.with()
const translate = (t: V3) => (p: V3): V3 => [p[0] + t[0], p[1] + t[1], p[2] + t[2]];
const rotY = (deg: number) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (p: V3): V3 => [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
};
const rotZ = (deg: number) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (p: V3): V3 => [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
};

// ── Part helpers ───────────────────────────────────────────────────────────

function wheels(m: Mesh, xs: number[], halfTrack: number, r: number, w: number, P: Palette): void {
  for (const x of xs)
    for (const z of [-halfTrack, halfTrack]) {
      m.cyl([x, r, z], r, r, w, 'z', P.dark, 10);
      m.cyl([x, r, z + (z > 0 ? w / 2 + 0.01 : -w / 2 - 0.01)], r * 0.5, r * 0.5, 0.02, 'z', P.metal, 8);
    }
}

function soldier(m: Mesh, P: Palette, opts: { rifle?: number; kneel?: boolean } = {}): void {
  const k = opts.kneel ? 0.45 : 0;
  m.box([0, 0.45 - k / 2, -0.13], [0.22, 0.9 - k, 0.18], P.paint); // legs
  m.box([0, 0.45 - k / 2, 0.13], [0.22, 0.9 - k, 0.18], P.paint);
  m.box([0, 1.2 - k, 0], [0.32, 0.62, 0.5], P.paint); // torso
  m.box([0.05, 1.25 - k, 0], [0.36, 0.4, 0.46], shade(P.paint, 0.8)); // plate carrier
  m.sphere([0, 1.68 - k, 0], [0.13, 0.15, 0.13], P.skin, 8, 5); // head
  m.sphere([0, 1.75 - k, 0], [0.16, 0.1, 0.16], shade(P.paint, 0.75), 8, 4); // helmet
  m.box([0.25, 1.15 - k, 0.18], [opts.rifle ?? 0.9, 0.08, 0.06], P.dark); // rifle
  m.box([0.02, 1.55 - k, 0], [0.04, 0.08, 0.52], P.accent); // shoulder flash
}

function pickup(m: Mesh, P: Palette, body: RGB): void {
  m.extrude([[-2.4, 0.5], [2.3, 0.5], [2.4, 1.0], [-2.4, 1.0]], -0.95, 0.95, body);
  m.extrude([[0.2, 1.0], [1.7, 1.0], [1.2, 1.7], [0.3, 1.7]], -0.9, 0.9, body); // cab
  m.extrude([[1.25, 1.05], [1.65, 1.05], [1.18, 1.62], [0.9, 1.62]], -0.82, 0.82, P.glass);
  wheels(m, [-1.5, 1.5], 0.85, 0.42, 0.3, P);
}

function gable(m: Mesh, w: number, d: number, wallH: number, roofH: number, wall: RGB, roof: RGB): void {
  m.box([0, wallH / 2, 0], [w, wallH, d], wall);
  m.extrude([[-w / 2 - 0.3, wallH], [w / 2 + 0.3, wallH], [0, wallH + roofH]], -d / 2 - 0.3, d / 2 + 0.3, roof);
}

function redCross(m: Mesh, c: V3, size: number, P: Palette, axis: 'y' | 'z' = 'y'): void {
  const t = 0.03;
  if (axis === 'y') {
    m.box(c, [size, t, size / 3], P.red);
    m.box(c, [size / 3, t, size], P.red);
  } else {
    m.box(c, [size, size / 3, t], P.red);
    m.box(c, [size / 3, size, t], P.red);
  }
}

// ── Model builders ─────────────────────────────────────────────────────────

const BUILDERS: Record<ModelKind, (m: Mesh, P: Palette) => void> = {
  soldier: (m, P) => soldier(m, P),
  sniper: (m, P) => soldier(m, P, { rifle: 1.4, kneel: true }),
  civilian: (m, P) => {
    const shirt = mix(hexToRgb('#5b6b8a'), P.accent, 0.3);
    m.box([0, 0.45, -0.12], [0.2, 0.9, 0.17], hexToRgb('#3a3f4a'));
    m.box([0, 0.45, 0.12], [0.2, 0.9, 0.17], hexToRgb('#3a3f4a'));
    m.box([0, 1.2, 0], [0.28, 0.6, 0.46], shirt);
    m.sphere([0, 1.67, 0], [0.13, 0.15, 0.13], P.skin, 8, 5);
  },
  fireteam: (m, P) => {
    for (const [x, z] of [[1.2, 0], [0, -1.4], [0, 1.4], [-1.2, 0]] as Array<[number, number]>)
      m.with(translate([x, 0, z]), () => soldier(m, P));
  },
  squad: (m, P) => {
    const spots: Array<[number, number]> = [[2.4, 0], [1.2, -1.5], [1.2, 1.5], [0, -3], [0, 3], [-1.4, -1.2], [-1.4, 1.2], [-2.6, 0]];
    for (const [x, z] of spots) m.with(translate([x, 0, z]), () => soldier(m, P));
  },
  heavy_weapon: (m, P) => {
    m.with(translate([-0.6, 0, 0.5]), () => soldier(m, P, { kneel: true }));
    m.with(translate([-0.6, 0, -0.7]), () => soldier(m, P, { kneel: true }));
    m.cyl([0.6, 0.55, 0], 0.07, 0.07, 1.5, 'x', P.dark, 8); // barrel
    m.box([-0.05, 0.55, 0], [0.5, 0.25, 0.25], P.dark);
    m.with(translate([0.2, 0, 0]), () => {
      m.with(rotZ(-25), () => m.cyl([0, 0.3, 0.2], 0.03, 0.03, 0.7, 'y', P.metal, 6));
      m.with(rotZ(-25), () => m.cyl([0, 0.3, -0.2], 0.03, 0.03, 0.7, 'y', P.metal, 6));
    });
  },

  tank: (m, P) => {
    for (const z of [-1.45, 1.45]) {
      m.extrude([[-3.6, 0.25], [3.6, 0.25], [3.9, 0.9], [-3.8, 0.9]], z - 0.4, z + 0.4, P.dark); // track
      for (let x = -2.8; x <= 2.81; x += 0.93) m.cyl([x, 0.42, z + (z > 0 ? 0.42 : -0.42)], 0.34, 0.34, 0.04, 'z', P.metal, 8);
    }
    m.extrude([[-3.7, 0.8], [3.2, 0.8], [3.9, 1.25], [3.4, 1.55], [-3.7, 1.55]], -1.85, 1.85, P.paint); // hull
    m.extrude([[-1.6, 1.55], [1.1, 1.55], [1.7, 1.85], [1.2, 2.3], [-1.7, 2.3]], -1.4, 1.4, shade(P.paint, 1.06)); // turret
    m.cyl([3.9, 2.0, 0], 0.1, 0.08, 4.4, 'x', P.paint, 10); // gun
    m.cyl([1.9, 2.0, 0], 0.17, 0.17, 0.5, 'x', P.paint, 10); // mantlet
    m.cyl([-0.6, 2.42, -0.6], 0.32, 0.32, 0.22, 'y', shade(P.paint, 0.9), 10); // hatch
    m.box([-1.2, 2.32, 0.7], [0.5, 0.04, 0.5], P.accent); // ID panel
  },
  apc: (m, P) => {
    m.extrude([[-3.6, 0.7], [2.9, 0.7], [3.7, 1.4], [3.0, 2.1], [-3.6, 2.1]], -1.35, 1.35, P.paint);
    m.box([0.4, 2.3, 0], [1.3, 0.4, 1.1], shade(P.paint, 1.05)); // RWS
    m.cyl([1.6, 2.35, 0], 0.05, 0.05, 1.6, 'x', P.dark, 8);
    m.box([-1.2, 2.12, 0], [1.0, 0.04, 1.0], P.accent);
    wheels(m, [-2.5, -1.1, 0.9, 2.3], 1.25, 0.6, 0.45, P);
  },
  truck: (m, P) => {
    m.box([0, 0.9, 0], [6.6, 0.3, 2.2], P.dark); // chassis
    m.box([2.5, 1.9, 0], [1.6, 1.7, 2.3], P.paint); // cab
    m.box([3.32, 2.2, 0], [0.04, 0.7, 1.9], P.glass);
    m.box([-0.9, 1.65, 0], [4.4, 1.2, 2.4], P.paint); // bed
    m.extrude([[-3.1, 2.25], [1.3, 2.25], [1.3, 3.0], [1.0, 3.35], [-2.8, 3.35], [-3.1, 3.0]], -1.2, 1.2, P.canvas); // canvas
    wheels(m, [-2.3, -1.0, 2.4], 1.0, 0.55, 0.4, P);
  },
  cargo_truck: (m, P) => {
    m.box([0, 0.9, 0], [6.8, 0.3, 2.2], P.dark);
    m.box([2.6, 1.9, 0], [1.6, 1.7, 2.3], P.paint);
    m.box([3.42, 2.2, 0], [0.04, 0.7, 1.9], P.glass);
    m.box([-0.9, 1.15, 0], [4.6, 0.2, 2.4], shade(P.paint, 0.85)); // flatbed
    for (const [x, z, h] of [[-2.4, -0.55, 0.9], [-2.4, 0.55, 0.9], [-1.3, -0.55, 0.9], [-1.3, 0.55, 0.9], [-0.2, 0, 0.9], [-1.85, 0, 0.7]] as V3[])
      m.box([x, 1.25 + h / 2 + (x === -1.85 ? 0.9 : 0), z], [1.0, h, 1.0], P.wood);
    wheels(m, [-2.3, -1.0, 2.5], 1.0, 0.55, 0.4, P);
  },
  fuel_truck: (m, P) => {
    m.box([0, 0.9, 0], [6.8, 0.3, 2.2], P.dark);
    m.box([2.6, 1.9, 0], [1.6, 1.7, 2.3], P.paint);
    m.box([3.42, 2.2, 0], [0.04, 0.7, 1.9], P.glass);
    m.cyl([-0.9, 1.95, 0], 1.05, 1.05, 4.4, 'x', P.metal, 14);
    m.box([-0.9, 3.0, 0], [0.5, 0.15, 0.5], P.dark);
    m.box([-0.9, 1.95, 1.06], [2.0, 0.4, 0.03], P.accent);
    wheels(m, [-2.3, -1.0, 2.5], 1.0, 0.55, 0.4, P);
  },
  car: (m, P) => {
    const body = mix(hexToRgb('#8a8f98'), P.accent, 0.35);
    m.extrude([[-2.2, 0.35], [2.2, 0.35], [2.25, 0.85], [-2.2, 0.85]], -0.88, 0.88, body);
    m.extrude([[-1.4, 0.85], [0.9, 0.85], [0.3, 1.45], [-1.1, 1.45]], -0.8, 0.8, body);
    m.extrude([[0.45, 0.88], [0.86, 0.88], [0.3, 1.4], [0.05, 1.4]], -0.82, 0.82, P.glass);
    wheels(m, [-1.4, 1.4], 0.8, 0.34, 0.24, P);
  },
  ambulance: (m, P) => {
    m.box([-0.4, 1.5, 0], [4.2, 2.2, 2.1], P.white);
    m.extrude([[1.7, 0.4], [2.7, 0.4], [2.75, 1.2], [2.3, 1.9], [1.7, 1.9]], -1.0, 1.0, P.white);
    m.extrude([[2.3, 1.25], [2.68, 1.25], [2.28, 1.85], [2.0, 1.85]], -0.95, 0.95, P.glass);
    m.box([-0.4, 1.0, 0], [4.25, 0.25, 2.12], P.accent); // stripe
    redCross(m, [-0.4, 1.8, 1.06], 1.0, P, 'z');
    redCross(m, [-0.4, 1.8, -1.06], 1.0, P, 'z');
    redCross(m, [-0.4, 2.62, 0], 1.2, P);
    m.box([1.2, 2.68, 0], [0.3, 0.15, 1.2], P.red);
    wheels(m, [-1.6, 1.9], 0.9, 0.4, 0.28, P);
  },
  technical: (m, P) => {
    pickup(m, P, mix(hexToRgb('#c8b98a'), P.accent, 0.25));
    m.cyl([-1.2, 1.5, 0], 0.08, 0.08, 1.0, 'y', P.dark, 6);
    m.box([-1.2, 2.05, 0], [0.6, 0.25, 0.25], P.dark);
    m.cyl([-0.3, 2.05, 0], 0.05, 0.05, 1.4, 'x', P.dark, 6);
    m.box([-1.5, 1.6, 0], [0.04, 0.6, 1.0], P.metal); // shield
  },
  motorcycle: (m, P) => {
    m.cyl([-0.7, 0.32, 0], 0.32, 0.32, 0.12, 'z', P.dark, 10);
    m.cyl([0.75, 0.32, 0], 0.32, 0.32, 0.12, 'z', P.dark, 10);
    m.extrude([[-0.7, 0.4], [0.6, 0.4], [0.75, 0.75], [-0.3, 0.85], [-0.8, 0.7]], -0.13, 0.13, P.paint);
    m.with(translate([-0.15, 0.5, 0]), () => soldier(m, P, { kneel: true }));
  },
  artillery: (m, P) => {
    m.cyl([0, 0.55, -1.0], 0.55, 0.55, 0.3, 'z', P.dark, 12);
    m.cyl([0, 0.55, 1.0], 0.55, 0.55, 0.3, 'z', P.dark, 12);
    m.box([0, 0.8, 0], [1.4, 0.5, 1.6], P.paint);
    m.box([0.2, 1.25, 0], [0.4, 0.8, 1.4], P.metal); // shield
    m.with(translate([0.1, 1.1, 0]), () => m.with(rotZ(28), () => m.cyl([2.2, 0, 0], 0.12, 0.1, 4.6, 'x', P.paint, 10)));
    m.with(rotY(14), () => m.box([-2.0, 0.35, 0.3], [3.4, 0.2, 0.2], P.paint));
    m.with(rotY(-14), () => m.box([-2.0, 0.35, -0.3], [3.4, 0.2, 0.2], P.paint));
  },
  mlrs: (m, P) => {
    m.box([0, 0.9, 0], [7.0, 0.3, 2.3], P.dark);
    m.box([2.7, 1.9, 0], [1.6, 1.7, 2.4], P.paint);
    m.box([3.52, 2.2, 0], [0.04, 0.7, 2.0], P.glass);
    m.with(translate([-1.2, 1.5, 0]), () =>
      m.with(rotZ(22), () => {
        m.box([0, 0.6, 0], [3.6, 1.0, 2.0], P.paint);
        for (let r = 0; r < 2; r++)
          for (let c = 0; c < 4; c++) m.cyl([1.81, 0.35 + r * 0.5, -0.75 + c * 0.5], 0.17, 0.17, 0.02, 'x', P.dark, 8);
      })
    );
    wheels(m, [-2.6, -1.3, 2.6], 1.05, 0.55, 0.4, P);
  },
  bulldozer: (m, P) => {
    const yellow = mix(hexToRgb('#d4a017'), P.accent, 0.2);
    for (const z of [-1.1, 1.1]) m.extrude([[-2.0, 0.1], [1.8, 0.1], [2.1, 0.7], [-2.2, 0.7]], z - 0.35, z + 0.35, P.dark);
    m.box([-0.3, 1.25, 0], [3.2, 1.1, 1.8], yellow);
    m.box([-0.9, 2.4, 0], [1.4, 1.2, 1.4], P.glass);
    m.box([-0.9, 3.05, 0], [1.6, 0.12, 1.6], yellow);
    m.extrude([[2.4, 0.05], [2.7, 0.05], [2.7, 1.5], [2.2, 1.6]], -1.7, 1.7, yellow); // blade
    m.box([1.9, 0.8, 0], [0.9, 0.2, 1.2], P.dark);
    m.cyl([0.6, 2.2, 0.5], 0.08, 0.08, 0.9, 'y', P.dark, 6); // exhaust
  },
  bus: (m, P) => {
    const body = mix(hexToRgb('#e0c341'), P.accent, 0.2);
    m.box([0, 1.75, 0], [11, 2.7, 2.5], body);
    m.box([0, 2.25, 1.26], [10.2, 0.9, 0.02], P.glass);
    m.box([0, 2.25, -1.26], [10.2, 0.9, 0.02], P.glass);
    m.box([5.51, 2.1, 0], [0.02, 1.4, 2.2], P.glass);
    wheels(m, [-3.6, 3.5], 1.1, 0.5, 0.35, P);
  },
  train: (m, P) => {
    m.box([0, 0.35, -0.72], [16, 0.12, 0.1], P.metal); // rails
    m.box([0, 0.35, 0.72], [16, 0.12, 0.1], P.metal);
    m.box([0, 1.4, 0], [14, 2.2, 2.9], P.paint);
    m.box([5.0, 2.75, 0], [3.5, 0.6, 2.9], shade(P.paint, 1.1));
    m.box([7.01, 2.0, 0], [0.02, 0.8, 2.3], P.glass);
    m.box([0, 1.0, 1.46], [14, 0.3, 0.02], P.accent);
    for (let x = -5.5; x <= 5.6; x += 2.2) m.cyl([x, 0.45, 0], 0.45, 0.45, 1.6, 'z', P.dark, 10);
  },
  wreck: (m, P) => {
    const burnt = hexToRgb('#3a3330');
    m.with(rotZ(8), () => {
      m.extrude([[-2.2, 0.3], [2.2, 0.3], [2.25, 0.8], [-2.2, 0.8]], -0.88, 0.88, burnt);
      m.extrude([[-1.3, 0.8], [0.8, 0.8], [0.2, 1.25], [-1.0, 1.3]], -0.8, 0.8, shade(burnt, 0.8));
    });
    m.cyl([1.5, 0.3, 0.8], 0.34, 0.34, 0.24, 'z', P.dark, 8);
    m.cyl([-1.5, 0.32, -0.8], 0.34, 0.34, 0.24, 'z', P.dark, 8);
  },

  helicopter: (m, P) => {
    m.sphere([0.4, 1.5, 0], [2.6, 1.15, 1.15], P.paint, 12, 8); // cabin
    m.sphere([2.4, 1.55, 0], [0.9, 0.75, 0.9], P.glass, 10, 6);
    m.cyl([-3.4, 1.8, 0], 0.4, 0.18, 4.6, 'x', P.paint, 10); // tail boom
    m.extrude([[-6.0, 1.7], [-5.3, 1.7], [-5.5, 3.2], [-6.2, 3.3]], -0.08, 0.08, P.paint); // fin
    m.box([-5.8, 2.6, 0.25], [0.05, 1.4, 0.1], P.dark); // tail rotor
    m.box([-5.8, 2.6, 0.25], [1.4, 0.05, 0.1], P.dark);
    m.cyl([0.4, 2.85, 0], 0.18, 0.18, 0.5, 'y', P.dark, 8); // mast
    m.box([0.4, 3.1, 0], [11, 0.06, 0.35], P.dark); // rotor
    m.box([0.4, 3.1, 0], [0.35, 0.06, 11], P.dark);
    m.box([0.0, 0.15, 1.0], [3.6, 0.1, 0.12], P.metal); // skids
    m.box([0.0, 0.15, -1.0], [3.6, 0.1, 0.12], P.metal);
    m.box([0.6, 0.5, 0.9], [0.1, 0.7, 0.1], P.metal);
    m.box([-0.8, 0.5, 0.9], [0.1, 0.7, 0.1], P.metal);
    m.box([0.6, 0.5, -0.9], [0.1, 0.7, 0.1], P.metal);
    m.box([-0.8, 0.5, -0.9], [0.1, 0.7, 0.1], P.metal);
    m.box([0.0, 1.6, 1.12], [1.2, 0.6, 0.03], P.accent);
  },
  attack_helicopter: (m, P) => {
    m.sphere([0.2, 1.5, 0], [3.0, 0.8, 0.65], P.paint, 12, 8);
    m.sphere([1.9, 1.85, 0], [1.0, 0.55, 0.5], P.glass, 10, 6);
    m.cyl([-3.6, 1.7, 0], 0.35, 0.15, 4.2, 'x', P.paint, 10);
    m.extrude([[-6.0, 1.6], [-5.4, 1.6], [-5.6, 3.0], [-6.2, 3.1]], -0.08, 0.08, P.paint);
    m.box([-0.2, 1.3, 0], [0.8, 0.12, 3.6], P.paint); // stub wings
    for (const z of [-1.5, 1.5]) m.cyl([0.0, 1.05, z], 0.18, 0.18, 1.6, 'x', P.dark, 8); // rocket pods
    m.cyl([2.6, 0.8, 0], 0.05, 0.05, 1.2, 'x', P.dark, 6); // gun
    m.cyl([0.2, 2.45, 0], 0.16, 0.16, 0.5, 'y', P.dark, 8);
    m.box([0.2, 2.7, 0], [11, 0.06, 0.35], P.dark);
    m.box([0.2, 2.7, 0], [0.35, 0.06, 11], P.dark);
    m.box([0.0, 0.3, 0.6], [1.6, 0.6, 0.12], P.metal);
    m.box([0.0, 0.3, -0.6], [1.6, 0.6, 0.12], P.metal);
  },
  jet: (m, P) => {
    m.cyl([0, 1.4, 0], 0.7, 0.55, 12, 'x', P.paint, 12);
    m.cyl([7.0, 1.4, 0], 0.55, 0.02, 2.0, 'x', P.paint, 12); // nose
    m.sphere([3.4, 1.95, 0], [1.4, 0.5, 0.45], P.glass, 10, 6);
    // Wings: a plan-view profile rotated to lie flat (profile Y becomes span).
    const wing: Array<[number, number]> = [[-3.5, 0], [2.0, 0], [-1.5, 5.2], [-3.2, 5.2]];
    m.with(rotX90, () => m.extrude(wing, -1.48, -1.32, P.paint));
    m.with(rotX90neg, () => m.extrude(wing, 1.32, 1.48, P.paint));
    m.extrude([[-6.0, 1.8], [-4.0, 1.8], [-5.2, 4.0], [-6.2, 4.0]], -0.07, 0.07, P.paint); // fin
    m.box([-1.0, 1.42, 4.2], [1.0, 0.04, 0.8], P.accent);
  },
  cargo_plane: (m, P) => {
    m.cyl([0, 2.6, 0], 2.0, 2.0, 22, 'x', P.paint, 14);
    m.sphere([11, 2.6, 0], [2.2, 2.0, 2.0], P.paint, 12, 8);
    m.cyl([-13.5, 3.2, 0], 1.6, 0.4, 5, 'x', P.paint, 12);
    m.box([11.8, 3.4, 0], [1.2, 0.6, 2.4], P.glass);
    m.box([1.0, 4.4, 0], [4.0, 0.3, 40], P.paint); // wing
    for (const z of [-12, -6, 6, 12]) {
      m.cyl([2.2, 3.6, z], 0.6, 0.6, 3.0, 'x', P.metal, 10);
      m.box([3.75, 3.6, z], [0.05, 3.6, 0.2], P.dark);
    }
    m.extrude([[-16, 3.5], [-12.5, 3.5], [-14.5, 9.0], [-16.5, 9.0]], -0.15, 0.15, P.paint);
    m.box([-15.3, 8.9, 0], [2.6, 0.25, 13], P.paint);
    m.box([0, 2.6, 2.01], [8, 0.8, 0.03], P.accent);
  },
  uav: (m, P) => {
    m.cyl([0, 1.2, 0], 0.45, 0.3, 9, 'x', P.paint, 10);
    m.sphere([4.6, 1.3, 0], [0.8, 0.55, 0.5], P.paint, 10, 6);
    m.box([0.6, 1.25, 0], [1.1, 0.12, 20], P.paint); // long wing
    m.with(translate([-4.2, 1.4, 0]), () => {
      m.with(rotX(35), () => m.box([0, 0.9, 0], [1.0, 1.8, 0.08], P.paint));
      m.with(rotX(-35), () => m.box([0, 0.9, 0], [1.0, 1.8, 0.08], P.paint));
    });
    m.box([-4.7, 1.2, 0], [0.05, 0.2, 2.4], P.dark); // pusher prop
    m.box([0.6, 1.33, 6.0], [0.8, 0.03, 1.2], P.accent);
  },
  quadcopter: (m, P) => {
    m.box([0, 0.35, 0], [0.32, 0.14, 0.32], P.paint);
    for (const [x, z] of [[0.35, 0.35], [-0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]] as Array<[number, number]>) {
      m.box([x / 2, 0.38, z / 2], [Math.abs(x) + 0.05, 0.04, 0.04], P.dark);
      m.box([x / 2, 0.38, z / 2], [0.04, 0.04, Math.abs(z) + 0.05], P.dark);
      m.cyl([x, 0.44, z], 0.2, 0.2, 0.02, 'y', P.accent, 12);
    }
    m.box([0.1, 0.24, 0], [0.12, 0.1, 0.12], P.dark); // camera
  },
  boat: (m, P) => {
    m.extrude([[-4.0, 0.0], [3.2, 0.0], [5.0, 1.2], [-4.0, 1.2]], -1.2, 1.2, P.paint);
    m.box([-0.5, 1.75, 0], [2.4, 1.1, 1.8], shade(P.paint, 1.1));
    m.box([0.72, 1.9, 0], [0.02, 0.6, 1.6], P.glass);
    m.cyl([2.5, 1.6, 0], 0.05, 0.05, 1.3, 'x', P.dark, 6);
    m.box([-2.8, 1.5, 0], [1.0, 0.6, 0.6], P.dark); // engine
    m.box([0, 1.0, 1.21], [6, 0.25, 0.02], P.accent);
  },

  house: (m, P) => gable(m, 8, 7, 3.2, 2.2, hexToRgb('#cfc6b4'), P.roof),
  compound: (m, P) => {
    const wall = hexToRgb('#b8a98a');
    m.box([0, 1.25, 12], [24.5, 2.5, 0.5], wall);
    m.box([0, 1.25, -12], [24.5, 2.5, 0.5], wall);
    m.box([12, 1.25, -6.5], [0.5, 2.5, 11], wall);
    m.box([12, 1.25, 6.5], [0.5, 2.5, 11], wall);
    m.box([-12, 1.25, 0], [0.5, 2.5, 24], wall);
    m.box([12, 1.0, 0], [0.2, 2.0, 2.0], P.dark); // gate
    m.box([-3, 2.5, -2], [12, 5, 10], hexToRgb('#cbbd9c'));
    m.box([-3, 5.15, -2], [12.4, 0.3, 10.4], shade(hexToRgb('#cbbd9c'), 0.85));
    m.box([6, 1.6, 7], [5, 3.2, 5], hexToRgb('#c2b391'));
    m.box([-3, 5.32, -2], [3, 0.05, 3], P.accent);
  },
  bunker: (m, P) => {
    m.extrude([[-4, 0], [4, 0], [3, 2.4], [-3, 2.4]], -3, 3, P.concrete);
    m.box([3.4, 1.5, 0], [0.4, 0.3, 3.0], P.dark); // firing slit
    m.box([0, 2.45, 0], [2, 0.05, 2], P.accent);
  },
  watchtower: (m, P) => {
    for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]] as Array<[number, number]>)
      m.box([x, 3.5, z], [0.22, 7, 0.22], P.wood);
    m.box([0, 7.6, 0], [3.2, 0.2, 3.2], P.wood);
    m.box([0, 8.2, 1.55], [3.2, 1.0, 0.1], P.wood);
    m.box([0, 8.2, -1.55], [3.2, 1.0, 0.1], P.wood);
    m.box([1.55, 8.2, 0], [0.1, 1.0, 3.2], P.wood);
    m.box([-1.55, 8.2, 0], [0.1, 1.0, 3.2], P.wood);
    m.extrude([[-2.0, 9.6], [2.0, 9.6], [0, 10.8]], -2.0, 2.0, P.roof);
    m.box([0, 9.5, 0], [0.1, 1.2, 0.1], P.wood);
    m.box([1.6, 8.75, 0], [0.04, 0.12, 3.2], P.accent);
  },
  tent: (m, P) => {
    m.extrude([[-3, 0], [3, 0], [0, 3]], -4, 4, P.canvas);
    m.box([0, 1.0, 4.01], [1.2, 2.0, 0.02], shade(P.canvas, 0.6));
  },
  field_hospital: (m, P) => {
    const canvas = hexToRgb('#c9c3ad');
    m.extrude([[-3.5, 0], [3.5, 0], [3.5, 2.0], [0, 3.4], [-3.5, 2.0]], -5, 5, canvas);
    redCross(m, [0, 3.45, 0], 2.0, P);
    m.box([0, 1.0, 5.01], [1.4, 2.0, 0.02], shade(canvas, 0.6));
  },
  hospital: (m, P) => {
    m.box([0, 6, 0], [24, 12, 14], P.white);
    m.box([0, 12.2, 0], [24.3, 0.4, 14.3], shade(P.white, 0.8));
    redCross(m, [0, 12.45, 0], 6, P);
    for (let y = 2.5; y < 12; y += 3) m.box([0, y, 7.01], [22, 1.1, 0.02], P.glass);
    m.box([12.01, 1.5, 0], [0.02, 3, 4], P.glass);
  },
  government: (m, P) => {
    const stone = hexToRgb('#d8d2c2');
    m.box([0, 0.5, 0], [22, 1, 16], stone);
    m.box([-2, 5, 0], [16, 8, 14], stone);
    for (let z = -6; z <= 6.01; z += 2.4) m.cyl([8, 4.5, z], 0.45, 0.45, 7, 'y', P.white, 10);
    m.extrude([[-10.5, 8.6], [8.8, 8.6], [8.8, 9.0], [-1, 11.5], [-10.5, 9.0]], -7.5, 7.5, stone);
    m.box([-2, 12.5, 0], [0.12, 3.0, 0.12], P.metal);
    m.box([-1.3, 13.4, 0], [1.4, 0.9, 0.04], P.accent);
  },
  factory: (m, P) => {
    const wall = hexToRgb('#8d8a84');
    m.box([0, 4, 0], [24, 8, 14], wall);
    for (let x = -10; x <= 6; x += 4) m.extrude([[x, 8], [x + 4, 8], [x + 4, 11]], -7, 7, shade(wall, 0.8));
    m.cyl([9, 9, 4], 1.0, 0.8, 18, 'y', hexToRgb('#7a4a3a'), 12);
    m.box([0, 2, 7.01], [6, 4, 0.02], P.dark);
  },
  warehouse: (m, P) => {
    const wall = mix(hexToRgb('#7c8471'), P.accent, 0.15);
    m.box([0, 3, 0], [20, 6, 12], wall);
    m.extrude([[-10.3, 6], [10.3, 6], [10.3, 6.5], [0, 8.5], [-10.3, 6.5]], -6.2, 6.2, shade(wall, 0.8));
    m.box([10.01, 2.2, 0], [0.02, 4.4, 5], P.dark);
  },
  antenna: (m, P) => {
    m.box([0, 0.3, 0], [3, 0.6, 3], P.concrete);
    for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]] as Array<[number, number]>)
      m.with(translate([x * 0.5, 0, z * 0.5]), () => m.cyl([0, 10, 0], 0.12, 0.05, 20, 'y', P.metal, 6));
    for (let y = 2; y < 20; y += 3) m.box([0, y, 0], [1.8 - y * 0.06, 0.08, 1.8 - y * 0.06], P.metal);
    m.cyl([0, 21, 0], 0.05, 0.05, 3, 'y', P.metal, 6);
    m.with(translate([0.5, 15, 0]), () => m.cyl([0, 0, 0], 1.1, 0.4, 0.5, 'x', P.white, 12));
    m.sphere([0, 22.6, 0], [0.25, 0.25, 0.25], P.red, 6, 4);
  },
  radar: (m, P) => {
    m.box([0, 1.0, 0], [5, 2, 3], P.paint);
    m.cyl([0, 2.6, 0], 0.3, 0.3, 1.2, 'y', P.metal, 8);
    m.with(translate([0, 4.2, 0]), () => m.with(rotZ(-20), () => m.box([0, 0, 0], [0.4, 2.6, 5.0], P.metal)));
    m.box([0, 2.02, 0], [1.2, 0.04, 1.2], P.accent);
  },
  sam: (m, P) => {
    m.box([0, 0.9, 0], [6.4, 0.3, 2.3], P.dark);
    m.box([2.4, 1.8, 0], [1.4, 1.5, 2.3], P.paint);
    m.with(translate([-0.8, 1.6, 0]), () =>
      m.with(rotZ(38), () => {
        for (const z of [-0.6, 0.6]) {
          m.cyl([0, 0.4, z], 0.28, 0.28, 4.6, 'x', P.paint, 10);
          m.cyl([2.5, 0.4, z], 0.28, 0.02, 0.6, 'x', P.white, 10);
        }
      })
    );
    wheels(m, [-2.2, -0.9, 2.3], 1.0, 0.5, 0.4, P);
  },
  checkpoint: (m, P) => {
    m.box([-2, 1.3, -3], [2, 2.6, 2], hexToRgb('#cfc6b4'));
    m.box([-2, 2.7, -3], [2.4, 0.2, 2.4], P.roof);
    m.box([-1.0, 1.8, -3], [0.02, 0.8, 1.6], P.glass);
    m.box([-0.6, 0.5, -1.5], [0.4, 1.0, 0.4], P.metal);
    m.box([-0.6, 1.0, 1.5], [0.15, 0.15, 6.5], P.red); // barrier arm
    m.box([-0.6, 1.0, 0.0], [0.16, 0.16, 0.6], P.white);
    m.box([-0.6, 1.0, 3.0], [0.16, 0.16, 0.6], P.white);
    m.box([-2, 2.82, -3], [1, 0.05, 1], P.accent);
  },
  roadblock: (m, P) => {
    for (let z = -4; z <= 4.01; z += 2.1)
      m.extrude([[-0.4, 0], [0.4, 0], [0.12, 0.85], [-0.12, 0.85]], z - 1, z + 1, P.concrete);
    m.box([0, 0.6, 0], [0.82, 0.12, 9], P.red);
  },
  helipad: (m, P) => {
    m.cyl([0, 0.05, 0], 12, 12, 0.1, 'y', P.concrete, 24);
    m.cyl([0, 0.11, 0], 10.5, 10.5, 0.02, 'y', P.white, 24);
    m.cyl([0, 0.12, 0], 10, 10, 0.02, 'y', P.concrete, 24);
    m.box([0, 0.14, -2.5], [6, 0.02, 1.0], P.accent);
    m.box([0, 0.14, 2.5], [6, 0.02, 1.0], P.accent);
    m.box([0, 0.14, 0], [1.0, 0.02, 4.0], P.accent);
  },
  base: (m, P) => {
    const hesco = hexToRgb('#a89470');
    for (const s of [-1, 1]) {
      m.box([s * 20, 1.2, 0], [1.4, 2.4, 40], hesco);
      m.box([0, 1.2, s * 20], [40, 2.4, 1.4], hesco);
    }
    for (const [x, z] of [[-20, -20], [20, -20], [20, 20], [-20, 20]] as Array<[number, number]>)
      m.with(translate([x, 0, z]), () => BUILDERS.watchtower(m, P));
    for (const [x, z] of [[-8, -8], [6, -8], [-8, 6]] as Array<[number, number]>)
      m.with(translate([x, 0, z]), () => BUILDERS.tent(m, P));
    m.box([6, 3.5, 8], [0.15, 7, 0.15], P.metal);
    m.box([7.2, 6.4, 8], [2.2, 1.3, 0.05], P.accent);
  },

  crates: (m, P) => {
    const crate = mix(P.wood, P.accent, 0.12);
    for (const [x, y, z] of [[0, 0.5, 0], [1.05, 0.5, 0], [0.5, 0.5, 1.05], [0.5, 1.5, 0.5], [-1.05, 0.5, 0.4]] as V3[]) {
      m.box([x, y, z], [1, 1, 1], crate);
      m.box([x, y, z + 0.505], [0.9, 0.1, 0.01], shade(crate, 0.6));
    }
    m.box([0.5, 2.01, 0.5], [0.6, 0.02, 0.6], P.accent);
  },
  fuel_bladder: (m, P) => {
    m.sphere([0, 0.6, 0], [4, 0.6, 2.2], hexToRgb('#2d2f2a'), 14, 6);
    m.cyl([4.6, 0.25, 0], 0.08, 0.08, 1.4, 'x', P.dark, 6);
    m.box([0, 1.21, 0], [1, 0.02, 1], P.accent);
  },
  water_tank: (m, P) => {
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as Array<[number, number]>) m.box([x, 1.5, z], [0.2, 3, 0.2], P.metal);
    m.cyl([0, 4.2, 0], 1.6, 1.6, 2.4, 'y', mix(hexToRgb('#3f6f8f'), P.accent, 0.3), 14);
    m.cyl([0, 5.5, 0], 1.65, 0.2, 0.3, 'y', P.metal, 14);
  },
  generator: (m, P) => {
    m.box([0, 0.75, 0], [2.6, 1.3, 1.2], P.paint);
    m.box([0, 0.1, 0], [2.8, 0.2, 1.3], P.dark);
    m.cyl([0.9, 1.7, 0.3], 0.07, 0.07, 0.7, 'y', P.dark, 6);
    m.box([-0.4, 0.9, 0.61], [1.0, 0.5, 0.02], P.accent);
  },
  satellite_dish: (m, P) => {
    m.with(rotY(0), () => {
      m.box([0, 0.1, 0], [1.8, 0.2, 1.8], P.dark);
      m.cyl([0, 0.8, 0], 0.08, 0.08, 1.4, 'y', P.metal, 6);
      m.with(translate([0.2, 1.6, 0]), () => m.with(rotZ(35), () => m.cyl([0, 0, 0], 1.2, 0.3, 0.45, 'x', P.white, 14)));
      m.box([0, 0.3, 0.6], [0.6, 0.4, 0.4], P.accent);
    });
  },
  crane: (m, P) => {
    const y = mix(hexToRgb('#d4a017'), P.accent, 0.2);
    m.box([0, 0.5, 0], [3, 1, 3], P.concrete);
    m.box([0, 9, 0], [0.8, 16, 0.8], y);
    m.box([3.5, 17.2, 0], [13, 0.7, 0.7], y);
    m.box([-3.2, 16.6, 0], [1.8, 1.4, 1.2], P.concrete);
    m.box([8.5, 13.0, 0], [0.04, 8, 0.04], P.dark);
    m.box([8.5, 8.8, 0], [0.5, 0.5, 0.5], P.dark);
  },
  ied: (m, P) => {
    m.with(rotZ(10), () => m.cyl([0, 0.2, 0], 0.16, 0.16, 0.9, 'x', hexToRgb('#5a5a4a'), 10));
    m.cyl([0.55, 0.28, 0], 0.16, 0.02, 0.25, 'x', hexToRgb('#5a5a4a'), 10);
    m.box([-0.3, 0.15, 0.4], [0.35, 0.2, 0.25], P.dark);
    m.box([-0.1, 0.12, 0.25], [0.5, 0.02, 0.02], P.red);
    m.sphere([0, 0.02, 0], [1.6, 0.05, 1.6], hexToRgb('#6b5b45'), 10, 3);
  },
  uxo: (m, P) => {
    m.with(rotZ(-12), () => {
      m.cyl([0, 0.35, 0], 0.3, 0.3, 1.6, 'x', hexToRgb('#4d5a3a'), 12);
      m.cyl([1.05, 0.35, 0], 0.3, 0.02, 0.5, 'x', hexToRgb('#4d5a3a'), 12);
      m.cyl([-1.0, 0.35, 0], 0.22, 0.22, 0.4, 'x', P.dark, 8);
      m.box([-1.15, 0.35, 0], [0.3, 0.7, 0.05], P.dark);
      m.box([-1.15, 0.35, 0], [0.3, 0.05, 0.7], P.dark);
    });
  },
  flag: (m, P) => {
    m.cyl([0, 0.1, 0], 0.5, 0.5, 0.2, 'y', P.concrete, 10);
    m.cyl([0, 3, 0], 0.06, 0.05, 6, 'y', P.metal, 6);
    m.extrude([[0.05, 4.6], [2.4, 5.2], [0.05, 5.9]], -0.03, 0.03, P.accent);
  },
};

// Rotations used by the jet builder (wings lie flat in XZ).
function rotX90(p: V3): V3 { return [p[0], -p[2], p[1]]; }
function rotX90neg(p: V3): V3 { return [p[0], p[2], -p[1]]; }
function rotX(deg: number) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (p: V3): V3 => [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
}

// ── Which model a marker gets ──────────────────────────────────────────────

/** Model for each icon key. Icons with no physical object keep the 2D billboard. */
const MODEL_BY_ICON: Record<string, ModelKind> = {
  squad: 'squad', team: 'fireteam', patrol: 'fireteam', reinforcement: 'squad', specialist: 'fireteam',
  operator: 'soldier', insurgent: 'soldier', unknown_person: 'soldier', hvt: 'soldier', medic: 'soldier', eod: 'fireteam',
  forward_observer: 'soldier', k9: 'soldier', diver: 'soldier', parachute: 'soldier', drone_operator: 'soldier',
  command_post: 'tent', sniper: 'sniper', machine_gun: 'heavy_weapon', mortar: 'heavy_weapon', anti_tank: 'heavy_weapon',
  air_defense: 'heavy_weapon', civilian: 'civilian', civilian_group: 'civilian', hostage: 'civilian', casualty: 'civilian',
  transport: 'truck', utility_veh: 'car', apc_tank: 'tank', apc: 'apc', civilian_car: 'car', logistics_truck: 'cargo_truck',
  fuel_truck: 'fuel_truck', ambulance: 'ambulance', technical: 'technical', motorcycle: 'motorcycle', artillery: 'artillery',
  mlrs: 'mlrs', bulldozer: 'bulldozer', bus: 'bus', train: 'train', wreck_veh: 'wreck', custom_veh: 'truck',
  helicopter: 'helicopter', attack_helo: 'attack_helicopter', aircraft: 'jet', cargo_plane: 'cargo_plane', uav: 'uav',
  quadcopter: 'quadcopter', boat: 'boat',
  compound: 'compound', bunker: 'bunker', watchtower: 'watchtower', obs_point: 'watchtower', tent_structure: 'tent',
  base: 'base', antenna_tower: 'antenna', radar: 'radar', sam: 'sam', checkpoint: 'checkpoint', roadblock: 'roadblock',
  helipad: 'helipad', lz: 'helipad', medevac: 'helipad', factory: 'factory', government: 'government', safe_house: 'house',
  shelter: 'house', damaged_bldg: 'house', protected_fac: 'government', embassy: 'government', school: 'house',
  worship: 'government', warehouse: 'warehouse', hospital: 'hospital', field_hospital: 'field_hospital',
  aid_station: 'field_hospital', triage: 'field_hospital', ccp: 'field_hospital', camp: 'tent', fighting_position: 'bunker',
  ammo_box: 'crates', ammo: 'crates', crate: 'crates', cache: 'crates', rations: 'crates', airdrop: 'crates',
  fuel_can: 'fuel_bladder', farp: 'fuel_bladder', water_tank: 'water_tank', water: 'water_tank', lightning: 'generator',
  battery: 'generator', gears: 'generator', wrench: 'generator', radio_set: 'satellite_dish', satellite: 'satellite_dish',
  server: 'generator', crane: 'crane', bomb: 'ied', bomb_confirmed: 'ied', bomb_suspected: 'ied', uxo: 'uxo',
  primary_obj: 'flag', secondary_obj: 'flag', rv_point: 'flag', orp: 'flag', custom_obj: 'flag', command_flag: 'flag',
};

export function modelKindFor(symbolIcon: string): ModelKind | null {
  return MODEL_BY_ICON[symbolIcon] ?? null;
}

/** Aircraft fly: default height above ground for these kinds, in metres. */
export const AIRBORNE_ALTITUDE: Partial<Record<ModelKind, number>> = {
  helicopter: 80,
  attack_helicopter: 80,
  jet: 450,
  cargo_plane: 400,
  uav: 300,
  quadcopter: 40,
};

/** Rough model length in metres, used to keep tiny objects visible when zoomed out. */
export function modelMinimumPixelSize(kind: ModelKind): number {
  switch (kind) {
    case 'soldier': case 'sniper': case 'civilian': case 'heavy_weapon': case 'quadcopter': case 'ied': case 'uxo':
      return 34;
    case 'compound': case 'base': case 'hospital': case 'factory': case 'government': case 'cargo_plane':
      return 64;
    default:
      return 48;
  }
}

// ── GLB writer ─────────────────────────────────────────────────────────────

function toGlb(mesh: Mesh): ArrayBuffer {
  const count = mesh.pos.length / 3;
  const pos = new Float32Array(mesh.pos);
  const nrm = new Float32Array(mesh.nrm);
  const col = new Float32Array(mesh.col);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], pos[i + k]);
      max[k] = Math.max(max[k], pos[i + k]);
    }

  const views = [pos, nrm, col];
  const binLength = views.reduce((n, v) => n + v.byteLength, 0);
  const json = {
    asset: { version: '2.0', generator: 'specops-gis procedural models' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, material: 0, mode: 4 }] }],
    materials: [
      {
        pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.05, roughnessFactor: 0.85 },
        doubleSided: true,
      },
    ],
    buffers: [{ byteLength: binLength }],
    bufferViews: views.map((v, i) => ({
      buffer: 0,
      byteOffset: views.slice(0, i).reduce((n, w) => n + w.byteLength, 0),
      byteLength: v.byteLength,
      target: 34962,
    })),
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count, type: 'VEC3' },
    ],
  };

  let jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  const jsonChunk = new Uint8Array(jsonBytes.length + jsonPad).fill(0x20);
  jsonChunk.set(jsonBytes);
  jsonBytes = jsonChunk;

  const total = 12 + 8 + jsonBytes.length + 8 + binLength;
  const out = new ArrayBuffer(total);
  const dv = new DataView(out);
  const u8 = new Uint8Array(out);
  dv.setUint32(0, 0x46546c67, true); // "glTF"
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.length, true);
  dv.setUint32(16, 0x4e4f534a, true); // "JSON"
  u8.set(jsonBytes, 20);
  let off = 20 + jsonBytes.length;
  dv.setUint32(off, binLength, true);
  dv.setUint32(off + 4, 0x004e4942, true); // "BIN\0"
  off += 8;
  for (const v of views) {
    u8.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), off);
    off += v.byteLength;
  }
  return out;
}

/** Builds a model as GLB bytes (exported for tests). */
export function buildModelGlb(kind: ModelKind, factionColor: string): ArrayBuffer {
  const mesh = new Mesh();
  BUILDERS[kind](mesh, palette(factionColor));
  return toGlb(mesh);
}

export const ALL_MODEL_KINDS = Object.keys(BUILDERS) as ModelKind[];

const footprintCache = new Map<ModelKind, number>();

/** Longest horizontal extent of a model in metres (for label offsets). */
export function modelFootprint(kind: ModelKind): number {
  let size = footprintCache.get(kind);
  if (size === undefined) {
    const mesh = new Mesh();
    BUILDERS[kind](mesh, palette('#888888'));
    let ext = 0;
    for (let i = 0; i < mesh.pos.length; i += 3) ext = Math.max(ext, Math.abs(mesh.pos[i]), Math.abs(mesh.pos[i + 2]));
    size = ext * 2;
    footprintCache.set(kind, size);
  }
  return size;
}

const urlCache = new Map<string, string>();

/** Object URL of the GLB for a model kind painted in a faction colour (cached). */
export function modelUrl(kind: ModelKind, factionColor: string): string {
  const key = `${kind}|${factionColor}`;
  let url = urlCache.get(key);
  if (!url) {
    url = URL.createObjectURL(new Blob([buildModelGlb(kind, factionColor)], { type: 'model/gltf-binary' }));
    urlCache.set(key, url);
  }
  return url;
}
