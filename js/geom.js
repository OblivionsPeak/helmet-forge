// Maps iRacing's helmet UV layout to helmet-space spherical coordinates.
//
// Derived empirically from 48 real helmet paints in the iRacing paint folder:
// the shell occupies a wide arch across the lower ~40% of the texture, with
// u = azimuth (0.5 = dead front, 0 and 1 = back of head) and the vertical axis
// running crown -> bottom rim. The arch is why vTop varies with u.

export const SHELL = {
  V_EDGE: 0.730,   // top of the arch at the back (u = 0 or 1)
  V_CENTER: 0.566, // top of the arch at the front (u = 0.5)
  V_BOT: 0.985,    // bottom rim
  THETA_MAX: 2.02, // polar angle at the rim, radians (~116 degrees from crown)
};

// Visor bands live in the upper right of the layout, three stacked strips.
export const VISOR_RECT = { u0: 0.45, v0: 0.00, u1: 1.00, v1: 0.48 };

// Eye port, measured from the mean of 48 helmets.
export const APERTURE = { u0: 0.304, u1: 0.696, v0: 0.787, v1: 0.873 };

export function shellTopV(u) {
  const s = Math.sin(Math.PI * u);
  return SHELL.V_EDGE + (SHELL.V_CENTER - SHELL.V_EDGE) * s;
}

// (u,v) -> { t, phi } where t is 0 at the crown and 1 at the rim,
// phi is azimuth in radians with 0 = front, positive = driver's right.
export function uvToShell(u, v) {
  const vt = shellTopV(u);
  const t = (v - vt) / (SHELL.V_BOT - vt);
  if (t < 0 || t > 1) return null;
  return { t, phi: (u - 0.5) * 2 * Math.PI };
}

// Unit direction in helmet space: +Y up, +Z forward, +X to the driver's right.
export function shellDir(t, phi) {
  const theta = t * SHELL.THETA_MAX;
  const st = Math.sin(theta);
  return { x: st * Math.sin(phi), y: Math.cos(theta), z: st * Math.cos(phi) };
}

// Surface point on the helmet body, including the chin bar bulge.
export function shellPoint(t, phi) {
  const d = shellDir(t, phi);
  let x = d.x * 0.80, y = d.y * 1.00, z = d.z * 0.92;
  const front = Math.max(0, Math.cos(phi));
  const low = smoothstep(0.58, 1.0, t);
  z += 0.20 * low * front * front;      // chin bar pushes forward
  y -= 0.06 * low * front;
  const back = Math.max(0, -Math.cos(phi));
  z += 0.10 * smoothstep(0.70, 1.0, t) * back * back;  // neck tucks in at the rear
  return { x, y, z };
}

export function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function inAperture(u, v) {
  const { u0, u1, v0, v1 } = APERTURE;
  if (u < u0 || u > u1 || v < v0 || v > v1) return 0;
  // Elliptical slot with a gentle upward curve towards the temples.
  const cx = (u0 + u1) / 2, hw = (u1 - u0) / 2;
  const nx = (u - cx) / hw;
  const lift = 0.16 * nx * nx;                   // ends ride higher
  const cy = (v0 + v1) / 2 - lift * (v1 - v0);
  const hh = (v1 - v0) / 2 * (1 - 0.28 * nx * nx);
  const ny = (v - cy) / Math.max(1e-6, hh);
  const r = nx * nx + ny * ny;
  return r <= 1 ? 1 : 0;
}

// Precompute per-texel shell coordinates so layer passes are pure lookups.
export function buildLUT(size) {
  const n = size * size;
  const t = new Float32Array(n);
  const phi = new Float32Array(n);
  const dx = new Float32Array(n), dy = new Float32Array(n), dz = new Float32Array(n);
  const mask = new Uint8Array(n);   // 1 = shell
  const ap = new Uint8Array(n);     // 1 = eye port
  let i = 0;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++, i++) {
      const u = (x + 0.5) / size;
      const s = uvToShell(u, v);
      if (!s) continue;
      mask[i] = 1;
      t[i] = s.t; phi[i] = s.phi;
      const d = shellDir(s.t, s.phi);
      dx[i] = d.x; dy[i] = d.y; dz[i] = d.z;
      ap[i] = inAperture(u, v);
    }
  }
  return { size, t, phi, dx, dy, dz, mask, ap };
}
