// Starting points drawn from the classic motorsport helmet design vocabulary.
// Each is just a layer stack — load one, then pull it apart.

export const PRESETS = [
  {
    id: 'crown-stripe', name: 'Crown Stripe', hint: 'The evergreen: one stripe over the top, front to back.',
    visor: '#101c26',
    layers: [
      { type: 'fill', name: 'Base coat', color: '#0e1013', opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Outline', color: '#f2f2f2', az: 90, el: 0, offset: 0, width: 0.175, feather: 0.008, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Centre stripe', color: '#d81f26', az: 90, el: 0, offset: 0, width: 0.135, feather: 0.008, opacity: 1, blend: 'normal', visible: true },
    ],
  },
  {
    id: 'tricolour', name: 'Tricolour Sash', hint: 'Three diagonal bands wrapping the shell.',
    visor: '#1a1208',
    layers: [
      { type: 'fill', name: 'Base coat', color: '#f4f2ed', opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Sash A', color: '#0b3d91', az: 55, el: 34, offset: 0.02, width: 0.13, feather: 0.01, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Sash B', color: '#d81f26', az: 55, el: 34, offset: 0.30, width: 0.10, feather: 0.01, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Sash C', color: '#101216', az: 55, el: 34, offset: -0.28, width: 0.08, feather: 0.01, opacity: 1, blend: 'normal', visible: true },
    ],
  },
  {
    id: 'halo', name: 'Halo Band', hint: 'A ring around the shell with a thin accent above it.',
    visor: '#0d1a24',
    layers: [
      { type: 'fill', name: 'Base coat', color: '#101216', opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Halo', color: '#e6b422', az: 0, el: 90, offset: 0.24, width: 0.11, feather: 0.008, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Pinstripe', color: '#f4f2ed', az: 0, el: 90, offset: 0.40, width: 0.018, feather: 0.005, opacity: 1, blend: 'normal', visible: true },
    ],
  },
  {
    id: 'chequer', name: 'Chequered Band', hint: 'Chequers around the brow line.',
    visor: '#0d1a24',
    layers: [
      { type: 'fill', name: 'Base coat', color: '#f4f2ed', opacity: 1, blend: 'normal', visible: true },
      { type: 'split', name: 'Lower half', color: '#101216', az: 0, el: 90, offset: 0.10, invert: true, feather: 0.01, opacity: 1, blend: 'normal', visible: true },
      { type: 'checker', name: 'Chequers', color: '#101216', cols: 24, rows: 2, offset: 0.42, height: 0.075, feather: 0.004, opacity: 1, blend: 'normal', visible: true },
    ],
  },
  {
    id: 'sunburst', name: 'Sunburst', hint: 'Rays fanning out from the crown.',
    visor: '#241004',
    layers: [
      { type: 'fill', name: 'Base coat', color: '#12121a', opacity: 1, blend: 'normal', visible: true },
      { type: 'rays', name: 'Rays', color: '#e8471f', az: 0, el: 90, count: 16, duty: 0.5, twist: 40, feather: 0.006, opacity: 1, blend: 'normal', visible: true },
      { type: 'gradient', name: 'Shade to base', color: '#08080c', az: 0, el: 90, from: -0.35, to: 0.45, feather: 0.01, opacity: 0.85, blend: 'normal', visible: true },
    ],
  },
  {
    id: 'arrowhead', name: 'Arrowhead', hint: 'Twin side blades with a crown stripe.',
    visor: '#0a1418',
    layers: [
      { type: 'fill', name: 'Base coat', color: '#f4f2ed', opacity: 1, blend: 'normal', visible: true },
      { type: 'spot', name: 'Side blades', color: '#0b2a4a', az: 88, el: -6, radius: 0.62, squash: 0.42, rot: -18, mirror: true, feather: 0.01, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Crown stripe', color: '#0b2a4a', az: 90, el: 0, offset: 0, width: 0.10, feather: 0.008, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Accent', color: '#e6b422', az: 90, el: 0, offset: 0, width: 0.035, feather: 0.005, opacity: 1, blend: 'normal', visible: true },
    ],
  },
  {
    id: 'two-tone', name: 'Two-Tone Split', hint: 'Hard horizontal split with a pinstripe on the seam.',
    visor: '#20140a',
    layers: [
      { type: 'fill', name: 'Upper', color: '#c8102e', opacity: 1, blend: 'normal', visible: true },
      { type: 'split', name: 'Lower', color: '#101216', az: 0, el: 90, offset: 0.30, invert: true, feather: 0.006, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Seam', color: '#e6b422', az: 0, el: 90, offset: 0.30, width: 0.014, feather: 0.004, opacity: 1, blend: 'normal', visible: true },
    ],
  },
  {
    id: 'carbon-gold', name: 'Carbon & Gold', hint: 'Dark satin with a gold brow and metal flake.',
    visor: '#241a06',
    layers: [
      { type: 'fill', name: 'Base coat', color: '#0b0c0f', opacity: 1, blend: 'normal', visible: true },
      { type: 'flake', name: 'Metal flake', color: '#8fa0b8', density: 0.5, feather: 0.01, opacity: 0.30, blend: 'screen', visible: true },
      { type: 'band', name: 'Brow', color: '#c9a227', az: 0, el: 90, offset: 0.06, width: 0.055, feather: 0.006, opacity: 1, blend: 'normal', visible: true },
      { type: 'gradient', name: 'Crown sheen', color: '#5a6070', az: 0, el: 90, from: 1.0, to: 0.25, feather: 0.01, opacity: 0.35, blend: 'screen', visible: true },
    ],
  },
  {
    id: 'remembrance', name: 'Remembrance', hint: 'Poppy red over charcoal — a nod to the OpMo colours.',
    visor: '#1a0a0a',
    layers: [
      { type: 'fill', name: 'Base coat', color: '#16181c', opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Poppy band', color: '#9b1b1b', az: 0, el: 90, offset: 0.30, width: 0.115, feather: 0.008, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Crown stripe', color: '#9b1b1b', az: 90, el: 0, offset: 0, width: 0.085, feather: 0.008, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Silver edge', color: '#c9ccd2', az: 90, el: 0, offset: 0, width: 0.022, feather: 0.004, opacity: 1, blend: 'normal', visible: true },
    ],
  },
  {
    id: 'maple', name: 'Maple', hint: 'Red flanks, white crown — a flag treatment without the flag.',
    visor: '#180c0c',
    layers: [
      { type: 'fill', name: 'Base coat', color: '#f4f2ed', opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Left flank', color: '#d81f26', az: 90, el: 0, offset: 0.60, width: 0.34, mirror: true, feather: 0.012, opacity: 1, blend: 'normal', visible: true },
      { type: 'band', name: 'Rim', color: '#101216', az: 0, el: 90, offset: -0.62, width: 0.16, feather: 0.02, opacity: 1, blend: 'normal', visible: true },
    ],
  },
];

export function clonePreset(p) {
  return { visor: p.visor, layers: p.layers.map(function (l) { return Object.assign({}, l); }) };
}
