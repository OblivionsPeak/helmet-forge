// Procedural helmet mesh. It is parameterised by exactly the same (phi, t)
// coordinates the paint system uses, so the UVs it emits land on the real
// iRacing atlas and the preview shows what the game will show.

import { shellPoint, shellTopV, SHELL } from './geom.js';

const SEAM = 0.030;

export function buildHelmet(segPhi, segT) {
  const cols = segPhi + 1;
  const rows = segT + 1;
  const pos = new Float32Array(cols * rows * 3);
  const uv = new Float32Array(cols * rows * 2);
  const nrm = new Float32Array(cols * rows * 3);

  for (let j = 0; j < rows; j++) {
    const t = j / segT;
    for (let i = 0; i < cols; i++) {
      const f = i / segPhi;                      // 0 = back, 0.5 = front, 1 = back
      const phi = (f - 0.5) * 2 * Math.PI;       // geometry always wraps a full 360
      // Sampling is inset a hair: the atlas arch has a sliver of background at
      // u=0 and u=1, and reading it puts a dark wedge down the back of the head.
      const u = SEAM + f * (1 - 2 * SEAM);
      const p = shellPoint(t, phi);
      const k = (j * cols + i);
      pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z;
      const vTop = shellTopV(u);
      uv[k * 2] = u;
      uv[k * 2 + 1] = vTop + t * (SHELL.V_BOT - vTop);
    }
  }

  const idx = [];
  for (let j = 0; j < segT; j++) {
    for (let i = 0; i < segPhi; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      if (j > 0) idx.push(a, c, b);
      idx.push(b, c, d);
    }
  }

  // Accumulate face normals so the chin bulge shades correctly.
  for (let f = 0; f < idx.length; f += 3) {
    const a = idx[f] * 3, b = idx[f + 1] * 3, c = idx[f + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { nrm[o] += nx; nrm[o + 1] += ny; nrm[o + 2] += nz; }
  }
  for (let k = 0; k < nrm.length; k += 3) {
    const l = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]) || 1;
    nrm[k] /= l; nrm[k + 1] /= l; nrm[k + 2] /= l;
  }

  return { pos, uv, nrm, idx: new Uint32Array(idx), count: idx.length };
}
