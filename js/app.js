import { decodeTGA, encodeTGA } from './tga.js';
import { buildLUT, VISOR_RECT } from './geom.js';
import { buildHelmet } from './mesh.js';
import { HelmetView } from './gl.js';
import { renderShell, defaultLayer, LAYER_TYPES, hexToRGBA } from './paint.js';
import { PRESETS, clonePreset } from './presets.js';

const PREVIEW = 512;
const EXPORT_SIZE = 1024;
const STORE_KEY = 'helmet-forge.v1';

const $ = (s) => document.querySelector(s);

const state = {
  mode: 'showroom',   // 'showroom' renders a finished helmet as-is; 'design' repaints the shell
  layers: [],
  sel: -1,
  visor: '#0d1a24',
  visorGloss: 0.5,
  gloss: 0.72,
  custId: '',
  view: '3d',
  loadedName: '',
};

const lutCache = new Map();
function lut(size) {
  if (!lutCache.has(size)) lutCache.set(size, buildLUT(size));
  return lutCache.get(size);
}

let plateImg = null;         // base plate used underneath a repainted shell
let helmetImg = null;        // a finished helmet atlas, shown as-is in showroom mode
let view = null;
let composite = null;        // full-res canvas used for preview + export
let dirty = true;

/* ------------------------------------------------------------------ boot */

async function boot() {
  buildAddRow();
  buildPresetSelect();
  buildGlobalProps();

  plateImg = await loadImage('assets/plate.png').catch(() => null);
  // A local assets/my-helmet.png wins if you have one — it is gitignored, so
  // your own paint never ships with the repo. Otherwise fall back to the demo.
  helmetImg = await loadImage('assets/my-helmet.png').catch(() => null);
  state.loadedName = helmetImg ? 'my-helmet.png (local)' : '';
  if (!helmetImg) {
    helmetImg = await loadImage('assets/demo-helmet.png').catch(() => null);
    state.loadedName = helmetImg ? 'demo-helmet.png' : '';
  }

  const mesh = buildHelmet(160, 88);
  try {
    view = new HelmetView($('#view3d'), mesh);
  } catch (e) {
    toast('WebGL2 unavailable: ' + e.message, true);
    return;
  }
  uploadApertureMask();
  wireStage();
  wireButtons();

  if (!restore()) { loadPreset(PRESETS[0], true); state.mode = 'showroom'; }
  setMode(state.mode);
  view.yaw = 0.72; view.pitch = 0.16;
  requestRender();
  loop();
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('could not load ' + src));
    i.src = src;
  });
}

/* ------------------------------------------------- texture construction */

function ensureComposite(size) {
  if (!composite || composite.width !== size) {
    composite = document.createElement('canvas');
    composite.width = composite.height = size;
  }
  return composite;
}

// Paints the shell stack onto the base plate at `size`, tints the visor strips,
// and returns the finished atlas canvas — the same pixels the game will read.
// In showroom mode there is nothing to paint: the loaded helmet is the atlas.
function buildAtlas(size) {
  const c = ensureComposite(size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, size, size);

  if (state.mode === 'showroom') {
    if (helmetImg) ctx.drawImage(helmetImg, 0, 0, size, size);
    else { ctx.fillStyle = '#4f4741'; ctx.fillRect(0, 0, size, size); }
    return c;
  }

  if (plateImg) ctx.drawImage(plateImg, 0, 0, size, size);
  else { ctx.fillStyle = '#4f4741'; ctx.fillRect(0, 0, size, size); }

  // Visor strips: multiply the plate's shading by the visor colour, then add a
  // touch of gloss so iridium/mirror tints read as mirrored rather than muddy.
  const vr = VISOR_RECT;
  const vx = vr.u0 * size, vy = vr.v0 * size, vw = (vr.u1 - vr.u0) * size, vh = (vr.v1 - vr.v0) * size;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = state.visor;
  ctx.fillRect(vx, vy, vw, vh);
  if (state.visorGloss > 0.01) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = state.visorGloss * 0.35;
    const g = ctx.createLinearGradient(vx, vy, vx, vy + vh);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.45, 'rgba(120,160,200,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(vx, vy, vw, vh);
  }
  ctx.restore();

  // Backfill the whole arch with the base coat first. The painted region is a
  // hair smaller than the atlas island, and without this the game can show a
  // sliver of bare plate along the arch's outer corners.
  const fill = state.layers.find((l) => l.type === 'fill');
  if (fill) {
    ctx.fillStyle = fill.color;
    ctx.fillRect(0, 0.54 * size, size, 0.45 * size);
  }

  // Shell.
  const buf = renderShell(state.layers, lut(size), state.visor);
  const img = new ImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const o = i * 4;
    img.data[o] = buf[o];
    img.data[o + 1] = buf[o + 1];
    img.data[o + 2] = buf[o + 2];
    img.data[o + 3] = buf[o + 3];
  }
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = size;
  tmp.getContext('2d').putImageData(img, 0, 0);
  ctx.drawImage(tmp, 0, 0);

  return c;
}

function uploadApertureMask() {
  const L = lut(PREVIEW);
  const img = new ImageData(PREVIEW, PREVIEW);
  for (let i = 0; i < L.ap.length; i++) {
    const v = L.ap[i] ? 255 : 0;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  const c = document.createElement('canvas');
  c.width = c.height = PREVIEW;
  c.getContext('2d').putImageData(img, 0, 0);
  view.upload(c, 'ap');
}

function requestRender() { dirty = true; }

function doRender() {
  const c = buildAtlas(PREVIEW);
  view.gloss = state.gloss;
  view.visorTint = state.visorGloss;
  view.upload(c, 'tex');
  if (state.view === 'flat') drawFlat(c);
  save();
}

function drawFlat(src) {
  const fc = $('#viewFlat');
  fc.width = fc.height = PREVIEW;
  const ctx = fc.getContext('2d');
  ctx.fillStyle = '#0d0e11';
  ctx.fillRect(0, 0, PREVIEW, PREVIEW);
  ctx.drawImage(src, 0, 0, PREVIEW, PREVIEW);
}

/* --------------------------------------------------------------- 3D loop */

let spinning = false;
function loop() {
  if (dirty) { dirty = false; doRender(); }
  if (spinning) view.yaw += 0.006;
  if (view) view.draw();
  requestAnimationFrame(loop);
}

function wireStage() {
  const cv = $('#view3d');
  let down = false, lx = 0, ly = 0;
  cv.addEventListener('pointerdown', (e) => {
    down = true; lx = e.clientX; ly = e.clientY;
    cv.classList.add('drag'); cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!down) return;
    view.yaw += (e.clientX - lx) * 0.008;
    view.pitch = Math.max(-1.15, Math.min(1.15, view.pitch + (e.clientY - ly) * 0.006));
    lx = e.clientX; ly = e.clientY;
  });
  const up = (e) => { down = false; cv.classList.remove('drag'); };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.dist = Math.max(1.9, Math.min(6.5, view.dist + e.deltaY * 0.0022));
  }, { passive: false });

  document.querySelectorAll('#modeSel button').forEach((b) => {
    b.onclick = () => setMode(b.dataset.mode);
  });

  document.querySelectorAll('.views button[data-view]').forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll('.views button[data-view]').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      state.view = b.dataset.view;
      $('#view3d').classList.toggle('hidden', state.view !== '3d');
      $('#viewFlat').classList.toggle('hidden', state.view !== 'flat');
      $('#hint').textContent = state.view === '3d'
        ? 'Drag to orbit · scroll to zoom'
        : 'The full 1024×1024 atlas — only the arch is repainted';
      requestRender();
    };
  });

  const ANGLES = {
    front: [0, 0.05], three: [0.72, 0.16], side: [Math.PI / 2, 0.05],
    rear: [Math.PI, 0.05], top: [0.5, 1.05],
  };
  document.querySelectorAll('.angles button').forEach((b) => {
    b.onclick = () => {
      const a = ANGLES[b.dataset.angle];
      view.yaw = a[0]; view.pitch = a[1];
      document.querySelectorAll('.angles button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
    };
  });

  $('#spin').onchange = (e) => { spinning = e.target.checked; };
}

/* --------------------------------------------------------------- layers */

function buildAddRow() {
  const row = $('#addRow');
  Object.keys(LAYER_TYPES).forEach((k) => {
    if (k === 'fill') return;   // there is always exactly one base coat
    const b = document.createElement('button');
    b.textContent = LAYER_TYPES[k].label;
    b.title = 'Add a ' + LAYER_TYPES[k].label.toLowerCase() + ' layer';
    b.onclick = () => {
      state.layers.push(defaultLayer(k));
      state.sel = state.layers.length - 1;
      refreshLayers(); showProps(); requestRender();
    };
    row.appendChild(b);
  });
}

function refreshLayers() {
  const list = $('#layerList');
  list.innerHTML = '';
  $('#layerCount').textContent = state.layers.length;
  state.layers.forEach((L, i) => {
    const el = document.createElement('div');
    el.className = 'layer' + (i === state.sel ? ' sel' : '') + (L.visible ? '' : ' off');
    const sw = document.createElement('span');
    sw.className = 'sw';
    sw.style.background = L.type === 'decal' ? 'repeating-linear-gradient(45deg,#555 0 4px,#888 4px 8px)' : L.color;
    const nm = document.createElement('span');
    nm.className = 'nm'; nm.textContent = L.name;
    const kind = document.createElement('span');
    kind.className = 'kind'; kind.textContent = LAYER_TYPES[L.type].icon;
    const eye = document.createElement('button');
    eye.className = 'eye'; eye.textContent = L.visible ? '◉' : '○';
    eye.title = L.visible ? 'Hide layer' : 'Show layer';
    eye.onclick = (e) => { e.stopPropagation(); L.visible = !L.visible; refreshLayers(); requestRender(); };
    el.append(sw, nm, kind, eye);
    el.onclick = () => { state.sel = i; refreshLayers(); showProps(); };
    list.appendChild(el);
  });
}

/* ------------------------------------------------------------ properties */

const SCHEMA = {
  band:     [['az','Azimuth',-180,180,1],['el','Elevation',-90,90,1],['offset','Offset',-1,1,0.005],['width','Width',0,0.6,0.002],['feather','Feather',0,0.12,0.001]],
  split:    [['az','Azimuth',-180,180,1],['el','Elevation',-90,90,1],['offset','Position',-1,1,0.005],['feather','Feather',0,0.12,0.001]],
  spot:     [['az','Azimuth',-180,180,1],['el','Elevation',-90,90,1],['radius','Size',0.05,1.4,0.005],['squash','Squash',0.15,3,0.01],['rot','Rotation',-90,90,1],['feather','Feather',0,0.12,0.001]],
  rays:     [['az','Axis azimuth',-180,180,1],['el','Axis elevation',-90,90,1],['count','Ray count',3,48,1],['duty','Thickness',0.05,0.95,0.01],['twist','Twist',-180,180,1],['feather','Feather',0,0.12,0.001]],
  checker:  [['cols','Columns',4,64,1],['rows','Rows',1,8,1],['offset','Height',0,1,0.005],['height','Band depth',0.01,0.4,0.002],['feather','Feather',0,0.06,0.001]],
  gradient: [['az','Azimuth',-180,180,1],['el','Elevation',-90,90,1],['from','From',-1,1,0.01],['to','To',-1,1,0.01]],
  flake:    [['density','Density',0,1,0.01]],
  decal:    [['az','Azimuth',-180,180,1],['el','Elevation',-90,90,1],['scale','Size',0.05,2,0.01],['rot','Rotation',-180,180,1]],
  fill:     [],
};

const TOGGLES = {
  band: [['mirror', 'Mirror across centre']],
  split: [['invert', 'Invert side']],
  spot: [['mirror', 'Mirror left/right']],
  decal: [['mirror', 'Mirror left/right'], ['keepAspect', 'Keep aspect ratio']],
};

function showProps() {
  const box = $('#props');
  box.innerHTML = '';
  const L = state.layers[state.sel];
  if (!L) { box.innerHTML = '<p class="muted">Select a layer to edit it.</p>'; $('#propTitle').textContent = 'Properties'; return; }
  $('#propTitle').textContent = L.name;

  box.appendChild(textProp('Layer name', L.name, (v) => { L.name = v; refreshLayers(); }));

  if (L.type !== 'decal' || L.mode === 'text') {
    box.appendChild(colorProp('Colour', L.color, (v) => { L.color = v; if (L.mode === 'text') rasterText(L); refreshLayers(); requestRender(); }));
  }

  if (L.type === 'decal') box.appendChild(decalSource(L));

  (SCHEMA[L.type] || []).forEach(([key, label, min, max, step]) => {
    box.appendChild(rangeProp(label, L[key], min, max, step, (v) => { L[key] = v; requestRender(); }));
  });

  box.appendChild(rangeProp('Opacity', L.opacity, 0, 1, 0.01, (v) => { L.opacity = v; requestRender(); }));

  if (L.type !== 'fill') {
    box.appendChild(selectProp('Blend', L.blend, ['normal', 'multiply', 'screen', 'add', 'overlay'], (v) => { L.blend = v; requestRender(); }));
  }

  (TOGGLES[L.type] || []).forEach(([key, label]) => {
    box.appendChild(checkProp(label, !!L[key], (v) => { L[key] = v; requestRender(); }));
  });

  if (L.type !== 'fill' || state.layers.filter((x) => x.type === 'fill').length > 1) {
    const del = document.createElement('button');
    del.className = 'danger';
    del.textContent = 'Delete layer';
    del.onclick = () => {
      state.layers.splice(state.sel, 1);
      state.sel = Math.min(state.sel, state.layers.length - 1);
      refreshLayers(); showProps(); requestRender();
    };
    box.appendChild(del);
  }
}

function wrap(label, node) {
  const d = document.createElement('div');
  d.className = 'prop';
  const l = document.createElement('label');
  l.innerHTML = '<span>' + label + '</span>';
  d.append(l, node);
  return { d, l };
}

function rangeProp(label, val, min, max, step, on) {
  const inp = document.createElement('input');
  inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step;
  inp.value = val == null ? min : val;
  const { d, l } = wrap(label, inp);
  const b = document.createElement('b');
  b.textContent = fmt(inp.value, step);
  l.appendChild(b);
  inp.oninput = () => { b.textContent = fmt(inp.value, step); on(parseFloat(inp.value)); };
  return d;
}
function fmt(v, step) {
  const n = parseFloat(v);
  return step >= 1 ? String(Math.round(n)) : n.toFixed(step >= 0.01 ? 2 : 3);
}
function colorProp(label, val, on) {
  const row = document.createElement('div'); row.className = 'row';
  const c = document.createElement('input'); c.type = 'color'; c.value = (val || '#000000').slice(0, 7);
  const t = document.createElement('input'); t.type = 'text'; t.value = c.value; t.style.flex = '1';
  c.oninput = () => { t.value = c.value; on(c.value); };
  t.onchange = () => { if (/^#[0-9a-f]{6}$/i.test(t.value)) { c.value = t.value; on(t.value); } };
  row.append(c, t);
  return wrap(label, row).d;
}
function textProp(label, val, on) {
  const i = document.createElement('input'); i.type = 'text'; i.value = val || '';
  i.oninput = () => on(i.value);
  return wrap(label, i).d;
}
function selectProp(label, val, opts, on) {
  const s = document.createElement('select');
  opts.forEach((o) => { const e = document.createElement('option'); e.value = o; e.textContent = o; s.appendChild(e); });
  s.value = val;
  s.onchange = () => on(s.value);
  return wrap(label, s).d;
}
function checkProp(label, val, on) {
  const d = document.createElement('label'); d.className = 'check';
  const c = document.createElement('input'); c.type = 'checkbox'; c.checked = val;
  c.onchange = () => on(c.checked);
  d.append(c, document.createTextNode(label));
  return d;
}

/* ------------------------------------------------------------ decals */

const FONTS = ['900 200px Inter, Segoe UI, sans-serif', '900 200px Impact, Haettenschweiler, sans-serif', '700 200px Georgia, serif', '900 200px Consolas, monospace'];

function decalSource(L) {
  const box = document.createElement('div');
  box.className = 'prop';
  const lab = document.createElement('label');
  lab.innerHTML = '<span>Source</span>';
  const row = document.createElement('div'); row.className = 'row';

  const bImg = document.createElement('button'); bImg.textContent = 'Image…'; bImg.style.flex = '1';
  bImg.onclick = () => pickFile('image/*', async (file) => {
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas');
    const m = 512 / Math.max(bmp.width, bmp.height);
    c.width = Math.max(1, Math.round(bmp.width * m));
    c.height = Math.max(1, Math.round(bmp.height * m));
    const cx = c.getContext('2d');
    cx.drawImage(bmp, 0, 0, c.width, c.height);
    const d = cx.getImageData(0, 0, c.width, c.height);
    L._img = { data: d.data, width: c.width, height: c.height };
    L.mode = 'image'; L.name = file.name.replace(/\.[^.]+$/, '');
    refreshLayers(); showProps(); requestRender();
  });

  const bTxt = document.createElement('button'); bTxt.textContent = 'Text…'; bTxt.style.flex = '1';
  bTxt.onclick = () => {
    const t = prompt('Text or number for this decal:', L.text || '22');
    if (t == null) return;
    L.mode = 'text'; L.text = t; L.font = L.font || 0; L.name = t;
    rasterText(L);
    refreshLayers(); showProps(); requestRender();
  };

  row.append(bImg, bTxt);
  box.append(lab, row);

  if (L.mode === 'text') {
    box.appendChild(selectProp('Typeface', String(L.font || 0),
      FONTS.map((_, i) => String(i)), (v) => { L.font = +v; rasterText(L); requestRender(); }));
    const names = ['Grotesque', 'Condensed', 'Serif', 'Mono'];
    box.querySelectorAll('select option').forEach((o, i) => { if (names[i]) o.textContent = names[i]; });
    box.appendChild(checkProp('Outline', !!L.outline, (v) => { L.outline = v; rasterText(L); requestRender(); }));
  }
  return box;
}

function rasterText(L) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = FONTS[L.font || 0];
  ctx.font = font;
  const m = ctx.measureText(L.text || '');
  const pad = 40;
  c.width = Math.max(8, Math.ceil(m.width) + pad * 2);
  c.height = 280;
  const cx = c.getContext('2d');
  cx.font = font;
  cx.textAlign = 'center';
  cx.textBaseline = 'middle';
  if (L.outline) {
    cx.lineWidth = 18;
    cx.strokeStyle = '#000';
    cx.lineJoin = 'round';
    cx.strokeText(L.text, c.width / 2, c.height / 2);
  }
  cx.fillStyle = L.color || '#ffffff';
  cx.fillText(L.text, c.width / 2, c.height / 2);
  const d = cx.getImageData(0, 0, c.width, c.height);
  L._img = { data: d.data, width: c.width, height: c.height };
}

function pickFile(accept, cb) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = accept;
  i.onchange = () => { if (i.files[0]) cb(i.files[0]); };
  i.click();
}

/* --------------------------------------------------------- global props */

const BACKDROPS = {
  'Studio dark':  'radial-gradient(90% 70% at 50% 22%, #1c212b 0%, #0a0b0d 72%)',
  'Pit lane':     'radial-gradient(80% 60% at 50% 30%, #2a2118 0%, #0c0a08 74%)',
  'Cool white':   'radial-gradient(85% 65% at 50% 25%, #e9edf3 0%, #9aa4b2 78%)',
  'Blackout':     '#050506',
};

function buildGlobalProps() {
  const box = $('#globalProps');
  const visorTint = colorProp('Visor tint', state.visor, (v) => { state.visor = v; requestRender(); });
  const visorMirror = rangeProp('Visor mirror', state.visorGloss, 0, 1, 0.01, (v) => { state.visorGloss = v; requestRender(); });
  visorTint.classList.add('designOnly');
  visorMirror.classList.add('designOnly');
  box.append(visorTint, visorMirror);
  box.appendChild(rangeProp('Clearcoat', state.gloss, 0, 1, 0.01, (v) => { state.gloss = v; }));

  const lb = $('#lightProps');
  lb.appendChild(selectProp('Backdrop', 'Studio dark', Object.keys(BACKDROPS), (v) => {
    document.querySelector('.stage').style.background = BACKDROPS[v];
  }));
  lb.appendChild(rangeProp('Visor gloss', state.visorGloss, 0, 1, 0.01, (v) => { state.visorGloss = v; }));
}

function buildPresetSelect() {
  const s = $('#presetSel');
  PRESETS.forEach((p, i) => {
    const o = document.createElement('option');
    o.value = String(i); o.textContent = p.name; o.title = p.hint;
    s.appendChild(o);
  });
  s.onchange = () => loadPreset(PRESETS[+s.value]);
}

function loadPreset(p, quiet) {
  const c = clonePreset(p);
  state.layers = c.layers;
  state.visor = c.visor;
  state.sel = c.layers.length - 1;
  const vi = $('#globalProps').querySelector('input[type=color]');
  if (vi) vi.value = state.visor;
  refreshLayers(); showProps(); requestRender();
  if (!quiet) toast(p.name + ' — ' + p.hint);
}

function setMode(m) {
  state.mode = m;
  document.querySelectorAll('#modeSel button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  document.querySelectorAll('.designOnly').forEach((e) => e.classList.toggle('hidden', m !== 'design'));
  document.querySelectorAll('.showroomOnly').forEach((e) => e.classList.toggle('hidden', m !== 'showroom'));
  updateInstall();
  requestRender();
}

/* ------------------------------------------------------------- exports */

function fileBase() {
  const id = (state.custId || '').replace(/\D/g, '');
  return id ? 'helmet_' + id : 'helmet_YOURID';
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function wireButtons() {
  $('#custId').value = state.custId;
  $('#custId').oninput = (e) => { state.custId = e.target.value; updateInstall(); save(); };

  // Any helmet_<id>.tga from the paint folder — yours or anyone you have raced.
  $('#btnOpen').onclick = () => pickFile('.tga,image/*', async (file) => {
    try {
      let src;
      if (/\.tga$/i.test(file.name)) {
        const img = decodeTGA(await file.arrayBuffer());
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        c.getContext('2d').putImageData(img, 0, 0);
        src = c;
      } else {
        src = await createImageBitmap(file);
      }
      helmetImg = src;
      plateImg = src;                 // its visor/lining/trim also make the best base plate
      state.loadedName = file.name;
      const m = file.name.match(/helmet_(\d+)/i);
      if (m && !state.custId) { state.custId = m[1]; $('#custId').value = m[1]; }
      setMode('showroom');
      toast('Loaded ' + file.name);
    } catch (e) { toast('Could not read that file: ' + e.message, true); }
  });

  $('#btnShot').onclick = () => {
    if (state.view !== '3d') { toast('Switch to the 3D view first.', true); return; }
    view.draw();
    $('#view3d').toBlob((b) => {
      download(b, fileBase() + '-render.png');
      toast('Saved the current 3D view.');
    }, 'image/png');
  };

  $('#btnPng').onclick = () => {
    buildAtlas(EXPORT_SIZE).toBlob((b) => {
      download(b, fileBase() + '.png');
      toast('Saved ' + fileBase() + '.png');
    }, 'image/png');
  };

  $('#btnTga').onclick = () => {
    const c = buildAtlas(EXPORT_SIZE);
    const img = c.getContext('2d').getImageData(0, 0, EXPORT_SIZE, EXPORT_SIZE);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    const buf = encodeTGA(img);
    download(new Blob([buf], { type: 'image/x-tga' }), fileBase() + '.tga');
    toast('Saved ' + fileBase() + '.tga — drop it in Documents\\iRacing\\paint\\');
  };

  $('#btnWebm').onclick = recordTurntable;
  updateInstall();
}

function updateInstall() {
  const note = $('#loaded');
  if (note) note.innerHTML = state.loadedName
    ? '<b>Showing</b><br><code>' + state.loadedName + '</code>'
    : '';

  $('#install').innerHTML = state.mode === 'showroom'
    ? '<b>Showroom</b><br>Open any <code>helmet_&lt;id&gt;.tga</code> from ' +
      '<code>Documents\\iRacing\\paint\\</code> — every driver you have raced is already in there. ' +
      'Save a render or a turntable for something Trading Paints will not give you.'
    : '<b>Install</b><br>Export the TGA, then drop it in<br>' +
      '<code>Documents\\iRacing\\paint\\' + fileBase() + '.tga</code><br>' +
      'iRacing picks it up at the next session load.';
}

async function recordTurntable() {
  if (state.view !== '3d') { toast('Switch to the 3D view first.', true); return; }
  const cv = $('#view3d');
  const stream = cv.captureStream(60);
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
    .find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) { toast('This browser cannot record WebM.', true); return; }
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12e6 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const wasSpinning = spinning, y0 = view.yaw;
  const btn = $('#btnWebm');
  btn.disabled = true; btn.textContent = 'Recording…';
  spinning = false;

  rec.start();
  const DUR = 6000;
  const t0 = performance.now();
  await new Promise((res) => {
    const step = () => {
      const k = (performance.now() - t0) / DUR;
      if (k >= 1) return res();
      view.yaw = y0 + k * Math.PI * 2;
      requestAnimationFrame(step);
    };
    step();
  });
  rec.stop();
  await new Promise((r) => { rec.onstop = r; });

  view.yaw = y0; spinning = wasSpinning;
  btn.disabled = false; btn.textContent = 'Turntable';
  download(new Blob(chunks, { type: 'video/webm' }), fileBase() + '-turntable.webm');
  toast('Saved a 6s turntable. Convert to MP4 if you want it to play everywhere.');
}

/* ---------------------------------------------------------- persistence */

function save() {
  try {
    const slim = state.layers.map((L) => {
      const o = {};
      for (const k in L) if (k !== '_img') o[k] = L[k];
      return o;
    });
    localStorage.setItem(STORE_KEY, JSON.stringify({
      layers: slim, visor: state.visor, visorGloss: state.visorGloss,
      gloss: state.gloss, custId: state.custId,
    }));
  } catch (e) { /* storage can be unavailable; the design just will not persist */ }
}

function restore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d.layers || !d.layers.length) return false;
    state.layers = d.layers;
    state.visor = d.visor || state.visor;
    state.visorGloss = d.visorGloss == null ? state.visorGloss : d.visorGloss;
    state.gloss = d.gloss == null ? state.gloss : d.gloss;
    state.custId = d.custId || '';
    state.layers.forEach((L) => { if (L.type === 'decal' && L.mode === 'text') rasterText(L); });
    state.sel = state.layers.length - 1;
    $('#custId').value = state.custId;
    refreshLayers(); showProps(); updateInstall();
    return true;
  } catch (e) { return false; }
}

/* ---------------------------------------------------------------- toast */

let toastTimer = null;
function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('err', !!err);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), err ? 6000 : 3600);
}

boot();
