// Layer rasteriser. Every layer is evaluated in 3D helmet space rather than in
// UV space, so a "stripe over the crown" is an actual plane through the helmet
// and comes out undistorted in game instead of following the texture atlas.

import { smoothstep } from './geom.js';

export const LAYER_TYPES = {
  fill:     { label: 'Base coat',   icon: 'FILL' },
  band:     { label: 'Band',        icon: 'BAND' },
  split:    { label: 'Split',       icon: 'SPLT' },
  spot:     { label: 'Spot',        icon: 'SPOT' },
  rays:     { label: 'Rays',        icon: 'RAYS' },
  checker:  { label: 'Checkers',    icon: 'CHEK' },
  gradient: { label: 'Gradient',    icon: 'GRAD' },
  flake:    { label: 'Metal flake', icon: 'FLAK' },
  decal:    { label: 'Decal',       icon: 'DECL' },
};

export function defaultLayer(type) {
  const base = { type, name: LAYER_TYPES[type].label, color: '#d81f26', opacity: 1, blend: 'normal', visible: true, feather: 0.012 };
  switch (type) {
    case 'fill':     return { ...base, color: '#101216', name: 'Base coat' };
    case 'band':     return { ...base, az: 90, el: 0, offset: 0, width: 0.12, mirror: false };
    case 'split':    return { ...base, az: 0, el: 90, offset: 0.25, invert: false };
    case 'spot':     return { ...base, az: 90, el: -10, radius: 0.30, squash: 1.0, rot: 0, mirror: true };
    case 'rays':     return { ...base, az: 0, el: 0, count: 12, duty: 0.5, twist: 0 };
    case 'checker':  return { ...base, cols: 16, rows: 6, offset: 0.62, height: 0.12 };
    case 'gradient': return { ...base, az: 0, el: 90, from: 0.9, to: -0.2 };
    case 'flake':    return { ...base, color: '#ffffff', density: 0.35, opacity: 0.25 };
    case 'decal':    return { ...base, az: 0, el: 12, scale: 0.55, rot: 0, mirror: false, keepAspect: true };
    default:         return base;
  }
}

export function hexToRGBA(hex) {
  let h = (hex || '#000000').replace('#', '');
  if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), a];
}

function axis(azDeg, elDeg) {
  const az = azDeg * Math.PI / 180, el = elDeg * Math.PI / 180;
  const ce = Math.cos(el);
  return [Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce];
}

function basis(a) {
  // Stable tangent frame around axis a.
  const up = Math.abs(a[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
  let r = [a[1] * up[2] - a[2] * up[1], a[2] * up[0] - a[0] * up[2], a[0] * up[1] - a[1] * up[0]];
  const rl = Math.hypot(r[0], r[1], r[2]) || 1;
  r = [r[0] / rl, r[1] / rl, r[2] / rl];
  const u = [r[1] * a[2] - r[2] * a[1], r[2] * a[0] - r[0] * a[2], r[0] * a[1] - r[1] * a[0]];
  return [r, u];
}

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

// Per-layer coverage in [0,1] for one texel.
function coverage(L, i, lut) {
  const dx = lut.dx[i], dy = lut.dy[i], dz = lut.dz[i];
  const f = Math.max(1e-5, L.feather == null ? 0.012 : L.feather);
  switch (L.type) {
    case 'fill': return 1;
    case 'band': {
      const n = axis(L.az, L.el);
      let d = dx * n[0] + dy * n[1] + dz * n[2];
      if (L.mirror) d = Math.abs(d);
      return 1 - smoothstep(L.width, L.width + f, Math.abs(d - L.offset));
    }
    case 'split': {
      const n = axis(L.az, L.el);
      const d = dx * n[0] + dy * n[1] + dz * n[2] - L.offset;
      const s = smoothstep(-f, f, d);
      return L.invert ? 1 - s : s;
    }
    case 'spot': {
      let best = 0;
      const signs = L.mirror ? [1, -1] : [1];
      for (let k = 0; k < signs.length; k++) {
        const sg = signs[k];
        const ax = axis(L.az * sg, L.el);
        const dot = dx * ax[0] + dy * ax[1] + dz * ax[2];
        if (dot <= 0.05) continue;
        const fr = basis(ax), r2 = fr[0], u2 = fr[1];
        let px = (dx / dot) * r2[0] + (dy / dot) * r2[1] + (dz / dot) * r2[2];
        const py = (dx / dot) * u2[0] + (dy / dot) * u2[1] + (dz / dot) * u2[2];
        if (sg < 0) px = -px;
        const ro = (L.rot || 0) * Math.PI / 180, cs = Math.cos(ro), sn = Math.sin(ro);
        const qx = px * cs - py * sn, qy = px * sn + py * cs;
        const rad = Math.max(0.05, L.radius);
        const rr = Math.hypot(qx / rad, qy / (rad * (L.squash || 1)));
        best = Math.max(best, 1 - smoothstep(1, 1 + f * 6, rr));
      }
      return best;
    }
    case 'rays': {
      const a = axis(L.az, L.el);
      const fr = basis(a), r = fr[0], up = fr[1];
      const px = dx * r[0] + dy * r[1] + dz * r[2];
      const py = dx * up[0] + dy * up[1] + dz * up[2];
      const dot = dx * a[0] + dy * a[1] + dz * a[2];
      const ang = Math.atan2(py, px) + (L.twist || 0) * Math.PI / 180 * (1 - dot);
      let w = (ang / (2 * Math.PI) * L.count) % 1;
      if (w < 0) w += 1;
      const duty = L.duty == null ? 0.5 : L.duty;
      return 1 - smoothstep(duty, duty + f * 4, w);
    }
    case 'checker': {
      const t = lut.t[i], ph = lut.phi[i];
      const inBand = 1 - smoothstep(L.height, L.height + f, Math.abs(t - L.offset));
      if (inBand <= 0) return 0;
      const cx = Math.floor(((ph / (2 * Math.PI)) + 0.5) * L.cols);
      const cy = Math.floor(((t - L.offset + L.height) / (2 * L.height)) * L.rows);
      return ((cx + cy) & 1) ? inBand : 0;
    }
    case 'gradient': {
      const n = axis(L.az, L.el);
      const d = dx * n[0] + dy * n[1] + dz * n[2];
      const t = (d - L.to) / Math.max(1e-5, L.from - L.to);
      return Math.min(1, Math.max(0, t));
    }
    case 'flake': {
      const s = lut.size;
      const n = hash2(i % s, (i / s) | 0);
      return n < (L.density == null ? 0.35 : L.density) * 0.06 ? 1 : 0;
    }
    default: return 0;
  }
}

// Soften decals as they approach the horizon so they do not stretch to infinity.
function fadeEdge(dot) { return smoothstep(0.12, 0.34, dot); }

// Decal layers sample a raster through a gnomonic projection about their anchor,
// which is what makes text and logos wrap the shell instead of smearing.
function stampDecal(L, out, lut) {
  const src = L._img;
  if (!src) return;
  const alpha = L.opacity == null ? 1 : L.opacity;
  const signs = L.mirror ? [1, -1] : [1];
  const aspect = L.keepAspect === false ? 1 : (src.width / src.height);
  const n = lut.mask.length;
  for (let k = 0; k < signs.length; k++) {
    const sg = signs[k];
    const a = axis(L.az * sg, L.el);
    const fr = basis(a), r = fr[0], up = fr[1];
    for (let i = 0; i < n; i++) {
      if (!lut.mask[i] || lut.ap[i]) continue;
      const dx = lut.dx[i], dy = lut.dy[i], dz = lut.dz[i];
      const dot = dx * a[0] + dy * a[1] + dz * a[2];
      if (dot <= 0.12) continue;
      let px = (dx / dot) * r[0] + (dy / dot) * r[1] + (dz / dot) * r[2];
      const py = (dx / dot) * up[0] + (dy / dot) * up[1] + (dz / dot) * up[2];
      if (sg < 0) px = -px;
      const ro = (L.rot || 0) * Math.PI / 180, cs = Math.cos(ro), sn = Math.sin(ro);
      const qx = px * cs - py * sn, qy = px * sn + py * cs;
      const sc = Math.max(0.02, L.scale);
      const tx = 0.5 + qx / (sc * aspect);
      const ty = 0.5 - qy / sc;
      if (tx < 0 || tx >= 1 || ty < 0 || ty >= 1) continue;
      const so = (((ty * src.height) | 0) * src.width + ((tx * src.width) | 0)) * 4;
      const sa = (src.data[so + 3] / 255) * alpha * fadeEdge(dot);
      if (sa <= 0.002) continue;
      const o = i * 4;
      out[o]     = src.data[so]     * sa + out[o]     * (1 - sa);
      out[o + 1] = src.data[so + 1] * sa + out[o + 1] * (1 - sa);
      out[o + 2] = src.data[so + 2] * sa + out[o + 2] * (1 - sa);
    }
  }
}

const BLEND = {
  normal:   function (s) { return s; },
  multiply: function (s, d) { return s * d / 255; },
  screen:   function (s, d) { return 255 - (255 - s) * (255 - d) / 255; },
  add:      function (s, d) { return Math.min(255, s + d); },
  overlay:  function (s, d) { return d < 128 ? 2 * s * d / 255 : 255 - 2 * (255 - s) * (255 - d) / 255; },
};

/**
 * Composite the layer stack into an RGBA float buffer covering the shell region.
 * The alpha channel carries 0 for the eye port so the 3D preview can shade it
 * as glass and the exporter can tint it as a visor.
 */
export function renderShell(layers, lut, visorColor) {
  const n = lut.mask.length;
  const out = new Float32Array(n * 4);
  const s = lut.size;

  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    if (!L.visible) continue;
    if (L.type === 'decal') { stampDecal(L, out, lut); continue; }
    const c = hexToRGBA(L.color);
    const blend = BLEND[L.blend] || BLEND.normal;
    const op = L.opacity == null ? 1 : L.opacity;
    for (let i = 0; i < n; i++) {
      if (!lut.mask[i]) continue;
      const cov = coverage(L, i, lut);
      if (cov <= 0.002) continue;
      const a = cov * op;
      const o = i * 4;
      out[o]     = blend(c[0], out[o])     * a + out[o]     * (1 - a);
      out[o + 1] = blend(c[1], out[o + 1]) * a + out[o + 1] * (1 - a);
      out[o + 2] = blend(c[2], out[o + 2]) * a + out[o + 2] * (1 - a);
    }
  }

  // Alpha marks "this texel belongs to the shell" so the result can be
  // composited straight onto the base plate. The eye port is painted in the
  // visor colour; the 3D view shades it as glass via the separate aperture mask.
  const vc = hexToRGBA(visorColor || '#0d1a24');
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (!lut.mask[i]) { out[o + 3] = 0; continue; }
    if (lut.ap[i]) { out[o] = vc[0]; out[o + 1] = vc[1]; out[o + 2] = vc[2]; }
    out[o + 3] = 255;
  }
  return out;
}
