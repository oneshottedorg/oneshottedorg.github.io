// Paint Studio: app wiring, state, UI.
import { LayerStack, BLEND_MODES, makeCanvas, cloneCanvas } from './layers.js';
import { History, pixelEntry } from './history.js';
import { View } from './view.js';
import { Painter, Stroke } from './engine.js';
import { attachInput } from './input.js';
import { PRESETS, PAINT_BRUSHES, parseHex } from './brushes.js';
import { ColorPicker, Swatches, rgbToHex } from './color.js';
import { exportImage, saveProject, loadProject, clearProject, loadPrefs, savePrefs, canvasToBlob, blobToImage } from './io.js';
import { icon, hydrateIcons } from './icons.js';

const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- state
const state = {
  tool: 'brush', brushId: 'pencil', color: '#1f1b18', color2: '#ffffff',
  brushes: {},
  fillTol: 24, fillSample: 'all',
  shape: 'line', shapeFill: false,
  sym: { mode: 'off', n: 6 },
};
for (const k of Object.keys(PRESETS)) state.brushes[k] = { ...PRESETS[k] };
{
  const p = loadPrefs() || {};
  if (p.brushes) for (const k of Object.keys(state.brushes)) if (p.brushes[k]) Object.assign(state.brushes[k], p.brushes[k]);
  for (const k of ['brushId', 'color', 'color2', 'fillTol', 'fillSample', 'shape', 'shapeFill', 'sym']) if (p[k] !== undefined) state[k] = p[k];
  if (!state.brushes[state.brushId] || !PAINT_BRUSHES.includes(state.brushId)) state.brushId = 'pencil';
}
let prefsT = 0;
function persistPrefs() {
  clearTimeout(prefsT);
  prefsT = setTimeout(() => savePrefs({ brushId: state.brushId, brushes: state.brushes, color: state.color, color2: state.color2, fillTol: state.fillTol, fillSample: state.fillSample, shape: state.shape, shapeFill: state.shapeFill, sym: state.sym }), 400);
}

// ---------------------------------------------------------------- document
let stack = new LayerStack(1920, 1080);
let comp = makeCanvas(1920, 1080), cctx = comp.getContext('2d');
let compRev = -1;
const history = new History({ max: 100 });
const stage = $('#stage'), canvas = $('#display'), cursorEl = $('#cursor');
const view = new View(stage, canvas);
const painter = new Painter(stack, history, { render: () => view.invalidate(), onCommit: onCommit });

view.drawContent = (ctx) => {
  if (painter.busy || stack.rev !== compRev) {
    stack.composite(cctx, painter.overlay());
    compRev = painter.busy ? -1 : stack.rev;
  }
  ctx.drawImage(comp, 0, 0);
};
view.drawOverlay = (ctx, v) => {
  if (state.sym.mode === 'off') return;
  const W = stack.w, H = stack.h, cx = W / 2, cy = H / 2;
  ctx.save();
  ctx.lineWidth = 1.5 / v.zoom; ctx.strokeStyle = 'rgba(255,106,61,0.75)';
  ctx.setLineDash([8 / v.zoom, 6 / v.zoom]);
  ctx.beginPath();
  const m = state.sym.mode;
  if (m === 'v' || m === 'quad') { ctx.moveTo(cx, 0); ctx.lineTo(cx, H); }
  if (m === 'h' || m === 'quad') { ctx.moveTo(0, cy); ctx.lineTo(W, cy); }
  if (m === 'radial' || m === 'kaleido') {
    const R = Math.hypot(W, H) / 2, n = state.sym.n;
    for (let k = 0; k < n; k++) { const a = (Math.PI * 2 * k) / n; ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); }
  }
  ctx.stroke();
  ctx.restore();
};

function newDoc(w, h, bg) {
  stack = new LayerStack(w, h);
  comp = makeCanvas(w, h); cctx = comp.getContext('2d'); compRev = -1;
  const base = stack.createLayer('Background');
  if (bg) { base.ctx.fillStyle = bg; base.ctx.fillRect(0, 0, w, h); }
  stack.insert(base, 0);
  stack.insert(stack.createLayer('Layer 2'), 1);
  stack.active = 1;
  painter.stack = stack; painter.cur = null; painter.initBuffers();
  history.clear();
  view.setDoc(w, h); view.flip = false; view.fit();
  refreshAll();
}

// ---------------------------------------------------------------- helpers: toast, brushes
let toastT = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), 2200);
}
const BRUSH_TOOLS = ['brush', 'eraser', 'smudge'];
function brushFor(tool = state.tool) {
  if (tool === 'eraser') return state.brushes.eraser;
  if (tool === 'smudge') return state.brushes.smudge;
  return state.brushes[state.brushId];
}
const curBrush = () => brushFor(state.tool === 'shape' || state.tool === 'fill' || state.tool === 'move' ? 'brush' : state.tool);

// ---------------------------------------------------------------- engine controller
let saveT = 0, thumbT = 0;
function onCommit(layer) {
  clearTimeout(thumbT);
  thumbT = setTimeout(() => updateThumb(layer), 120);
  scheduleSave();
}
function refreshAll() {
  stack.touch();
  renderLayers(); syncLayerProps(); updateStatus();
  view.invalidate();
  scheduleSave();
}
history.onChange = (h) => {
  $('#btn-undo').disabled = !h.canUndo;
  $('#btn-redo').disabled = !h.canRedo;
};
history.onApply = () => refreshAll();

function canPaint() {
  const l = stack.activeLayer;
  if (!l.visible) { toast('Layer is hidden. Show it to paint.'); return false; }
  return true;
}
function effectiveTool(e) {
  if (e.altKey && state.tool !== 'hand') return 'eyedropper';
  if (e.pointerType === 'pen' && (e.buttons & 32) && state.tool === 'brush') return 'eraser';
  return state.tool;
}
function setColor(hex, fromPicker = false) {
  state.color = hex;
  $('#chip-fg span').style.background = hex;
  $('#dock-chip').style.background = hex;
  if (!fromPicker && picker) picker.setColor(hex);
  drawPreview();
  persistPrefs();
}
function setColor2(hex) { state.color2 = hex; $('#chip-bg span').style.background = hex; persistPrefs(); }
function swapColors() { const a = state.color; setColor(state.color2); setColor2(a); }

const ctl = {
  canvas, view, painter,
  effectiveTool,
  canPaint,
  hover: (e) => hover(e),
  leave: () => { cursorEl.hidden = true; },
  setGrab: (on) => stage.classList.toggle('grab', on),
  pick(x, y) {
    const c = painter.pick(x, y);
    if (c && c.a > 0) setColor(rgbToHex(c));
  },
  fill(x, y) {
    if (!canPaint()) return;
    const ok = painter.fill(x, y, { color: state.color, opacity: 1, tolerance: state.fillTol, sample: state.fillSample });
    if (ok) swatches && swatches.addRecent(state.color);
  },
  beginStroke(tool, x, y, p, t, pen, tx, ty) {
    const brush = { ...brushFor(tool === 'shape' ? 'brush' : tool) };
    painter.begin(tool, { brush, color: state.color, zoom: view.zoom, sym: state.sym, shape: { type: state.shape, fill: state.shapeFill } }, x, y, p, t, pen, tx, ty);
    if (tool !== 'eraser' && tool !== 'smudge' && tool !== 'move' && swatches) swatches.addRecent(state.color);
  },
  moveStroke: (x, y, p, t, pen, tx, ty, shift) => painter.move(x, y, p, t, pen, tx, ty, shift),
  endStroke: (x, y, shift) => painter.end(x, y, shift),
  undo: () => doUndo(),
  redo: () => doRedo(),
};
attachInput(ctl);
function doUndo() { if (painter.busy) painter.cancel(); history.undo() ; }
function doRedo() { if (painter.busy) return; history.redo(); }

// ---------------------------------------------------------------- cursor
let lastHover = null;
function hover(e) {
  if (e) {
    if (e.pointerType === 'touch') { cursorEl.hidden = true; return; }
    lastHover = { x: e.clientX, y: e.clientY };
    const d = view.toDoc(e.clientX, e.clientY);
    $('#st-pos').textContent = `${Math.round(d.x)}, ${Math.round(d.y)}`;
  }
  const t = state.tool;
  if (!lastHover || !(BRUSH_TOOLS.includes(t) || t === 'shape') || (e && e.altKey)) { cursorEl.hidden = true; return; }
  const r = view.rect;
  const s = Math.max(6, curBrush().size * view.zoom);
  cursorEl.hidden = false;
  cursorEl.style.width = cursorEl.style.height = s + 'px';
  cursorEl.style.transform = `translate(${lastHover.x - r.left - s / 2}px, ${lastHover.y - r.top - s / 2}px)`;
}
view.onChange = () => { updateStatus(); hover(null); };

// ---------------------------------------------------------------- tools UI
const TOOLS = [
  ['brush', 'B', 'Brush'], ['eraser', 'E', 'Eraser'], ['smudge', 'S', 'Smudge'], ['fill', 'G', 'Fill'],
  ['eyedropper', 'I', 'Eyedropper'], ['shape', 'U', 'Shapes'], ['move', 'V', 'Move layer'], ['hand', 'H', 'Pan'],
];
const toolsEl = $('#tools');
for (const [id, key, label] of TOOLS) {
  const b = document.createElement('button');
  b.className = 'tool'; b.dataset.tool = id; b.title = `${label} (${key})`; b.setAttribute('aria-label', label);
  b.innerHTML = icon(id) + `<kbd>${key}</kbd>`;
  b.addEventListener('click', () => setTool(id));
  toolsEl.appendChild(b);
}
function setTool(id) {
  if (painter.busy) return;
  state.tool = id;
  document.body.dataset.tool = id;
  toolsEl.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === id));
  stage.dataset.cur = id;
  syncBrushUI(); updateOptVisibility(); hover(null);
}

// ---- slider builder
function makeSlider(o) {
  const wrap = document.createElement('label');
  wrap.className = 'sl';
  wrap.innerHTML = `<span class="sl-l">${o.label}</span><input type="range"><output></output>`;
  const inp = $('input', wrap), out = $('output', wrap);
  inp.min = o.min; inp.max = o.max; inp.step = o.step || 1;
  const toT = o.toT || ((v) => v), fromT = o.fromT || ((t) => t);
  const show = (v) => { out.textContent = o.fmt ? o.fmt(v) : v; inp.style.setProperty('--fill', ((inp.value - inp.min) / (inp.max - inp.min)) * 100 + '%'); };
  inp.addEventListener('input', () => { const v = fromT(parseFloat(inp.value)); show(v); o.onInput(v); });
  return { el: wrap, set(v) { inp.value = toT(v); show(v); } };
}
const pct = (v) => Math.round(v * 100) + '%';
const PARAMS = {
  size: { label: 'Size', min: 0, max: 1000, toT: (v) => (Math.log(v) / Math.log(300)) * 1000, fromT: (t) => Math.max(1, Math.round(Math.pow(300, t / 1000))), fmt: (v) => v + ' px' },
  opacity: { label: 'Opacity', min: 1, max: 100, toT: (v) => v * 100, fromT: (t) => t / 100, fmt: pct },
  flow: { label: 'Flow', min: 1, max: 100, toT: (v) => v * 100, fromT: (t) => t / 100, fmt: pct },
  hardness: { label: 'Hardness', min: 0, max: 100, toT: (v) => v * 100, fromT: (t) => t / 100, fmt: pct },
  spacing: { label: 'Spacing', min: 1, max: 60, toT: (v) => v * 100, fromT: (t) => t / 100, fmt: pct },
  smoothing: { label: 'Stabilizer', min: 0, max: 100, fmt: (v) => v },
  grain: { label: 'Texture', min: 0, max: 100, toT: (v) => (v || 0) * 100, fromT: (t) => t / 100, fmt: (v) => pct(v || 0) },
  wet: { label: 'Wet edge', min: 0, max: 100, toT: (v) => (v || 0) * 100, fromT: (t) => t / 100, fmt: (v) => pct(v || 0) },
};
const sliders = {}; // key -> [slider,...]
function paramSlider(key, host, extra = {}) {
  const P = PARAMS[key];
  const s = makeSlider({
    ...P, ...extra,
    onInput: (v) => {
      const b = curBrush();
      b[key] = v;
      if (key === 'size' || key === 'opacity' || key === 'smoothing') syncBrushUI(s);
      hover(null); drawPreview(); persistPrefs();
    },
  });
  (sliders[key] = sliders[key] || []).push(s);
  s.key = key;
  host.appendChild(s.el);
  return s;
}
function syncBrushUI(skip) {
  const b = curBrush();
  for (const k of Object.keys(sliders)) for (const s of sliders[k]) if (s !== skip) s.set(b[k] ?? 0);
  // toggles
  $('#btoggles').querySelectorAll('button').forEach((el) => el.classList.toggle('on', !!b[el.dataset.k]));
  // presets
  $('#presets').querySelectorAll('button').forEach((el) => el.classList.toggle('on', state.tool === 'brush' && el.dataset.id === state.brushId));
  $('#p-brush h2 span').textContent = state.tool === 'eraser' ? 'Eraser' : state.tool === 'smudge' ? 'Smudge' : 'Brush';
  $('#presets').hidden = state.tool === 'eraser' || state.tool === 'smudge';
  drawPreview();
}

// option bar
const opt = $('#opt');
function og(forTools, cls = '') { const d = document.createElement('div'); d.className = 'og ' + cls; d.dataset.for = forTools; opt.appendChild(d); return d; }
{
  const g1 = og('brush eraser smudge shape');
  paramSlider('size', g1); paramSlider('opacity', g1);
  const g2 = og('brush eraser smudge'); paramSlider('smoothing', g2, { label: 'Smooth' });
  const g3 = og('fill');
  const tol = makeSlider({ label: 'Tolerance', min: 0, max: 100, fmt: (v) => v + '%', onInput: (v) => { state.fillTol = v; persistPrefs(); } });
  tol.set(state.fillTol); g3.appendChild(tol.el);
  const sel = document.createElement('div'); sel.className = 'seg';
  sel.innerHTML = '<button data-v="layer">Layer</button><button data-v="all">All layers</button>';
  sel.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.fillSample = b.dataset.v; markSeg(); persistPrefs(); });
  const markSeg = () => sel.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === state.fillSample));
  markSeg(); g3.appendChild(sel);
  const g4 = og('shape');
  const sh = document.createElement('div'); sh.className = 'seg';
  sh.innerHTML = ['line', 'rect', 'ellipse'].map((t) => `<button data-v="${t}" title="${t}" aria-label="${t}">${icon(t)}</button>`).join('') + '<button data-v="fill" class="txt">Fill</button>';
  sh.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.v === 'fill') state.shapeFill = !state.shapeFill; else state.shape = b.dataset.v;
    markSh(); persistPrefs();
  });
  const markSh = () => sh.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === 'fill' ? state.shapeFill : x.dataset.v === state.shape));
  markSh(); g4.appendChild(sh);
  const g5 = og('eyedropper'); g5.innerHTML = '<span class="oh">Tap or drag on the canvas to pick a color from all layers.</span>';
  const g6 = og('move'); g6.innerHTML = '<span class="oh">Drag to move the active layer. Undo restores it.</span>';
  const g7 = og('hand'); g7.innerHTML = '<span class="oh">Drag to pan. Pinch or scroll to zoom.</span>';
}
function updateOptVisibility() {
  opt.querySelectorAll('.og').forEach((g) => { g.hidden = !g.dataset.for.split(' ').includes(state.tool); });
}

// brush panel
{
  const pr = $('#presets');
  for (const id of PAINT_BRUSHES) {
    const b = document.createElement('button');
    b.dataset.id = id; b.textContent = PRESETS[id].name;
    b.addEventListener('click', () => { state.brushId = id; if (state.tool !== 'brush') setTool('brush'); else syncBrushUI(); hover(null); persistPrefs(); });
    pr.appendChild(b);
  }
  const host = $('#bsliders');
  for (const k of ['size', 'opacity', 'flow', 'hardness', 'spacing', 'smoothing', 'grain', 'wet']) paramSlider(k, host);
  const tg = $('#btoggles');
  for (const [k, label] of [['pressureSize', 'Pressure: size'], ['pressureOpacity', 'Pressure: opacity']]) {
    const b = document.createElement('button');
    b.dataset.k = k; b.textContent = label; b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { const br = curBrush(); br[k] = !br[k]; syncBrushUI(); persistPrefs(); });
    tg.appendChild(b);
  }
  $('#btn-brush-reset').addEventListener('click', () => {
    const id = state.tool === 'eraser' ? 'eraser' : state.tool === 'smudge' ? 'smudge' : state.brushId;
    state.brushes[id] = { ...PRESETS[id] };
    syncBrushUI(); hover(null); persistPrefs(); toast(PRESETS[id].name + ' reset');
  });
}

// live preview
let drawPreview = () => {};
{
  drawPreview = () => {
    const c = $('#bpreview');
    const w = c.clientWidth || 260, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const h = 76;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    const src = curBrush();
    const b = { ...src, size: clamp(src.size, 2, 34), airbrush: false };
    if (b.smoothing > 0) b.smoothing = Math.min(b.smoothing, 30);
    const buf = makeCanvas(Math.ceil(w), h), bx = buf.getContext('2d');
    const col = state.tool === 'eraser' ? '#888' : state.tool === 'smudge' ? '#999' : state.color;
    const st = new Stroke({ ctx: bx, brush: b, color: col, mode: 'paint', zoom: 1, transforms: [null] });
    const N = 60, pad = 22;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const px = pad + t * (w - pad * 2), py = h / 2 + Math.sin(t * Math.PI * 2) * (h * 0.24);
      st.input(px, py, 0.15 + 0.85 * Math.sin(t * Math.PI), i * 16, true, 0, 0);
    }
    st.finish(w - pad, h / 2);
    x.globalAlpha = b.opacity;
    x.drawImage(buf, 0, 0);
    x.globalAlpha = 1;
  };
}


// ---------------------------------------------------------------- colors
let picker = null, swatches = null;
picker = new ColorPicker($('#picker'), { color: state.color, onChange: (hex) => setColor(hex, true) });
swatches = new Swatches($('#swatches'), { onPick: (hex) => setColor(hex) });
$('#chip-fg').addEventListener('click', () => $('#p-color').scrollIntoView({ block: 'nearest' }));
$('#chip-bg').addEventListener('click', swapColors);
$('#btn-swap').addEventListener('click', swapColors);
setColor(state.color); setColor2(state.color2);

// ---------------------------------------------------------------- layers
const llist = $('#llist');
function structEntry(undo, redo, bytes = 0) { history.push({ undo, redo, bytes }); }

function addLayer() {
  const prev = stack.active, idx = prev + 1, l = stack.createLayer();
  stack.insert(l, idx); stack.active = idx;
  structEntry(() => { stack.remove(l); stack.active = clamp(prev, 0, stack.layers.length - 1); }, () => { stack.insert(l, idx); stack.active = idx; });
  refreshAll();
}
function deleteLayer() {
  if (stack.layers.length === 1) { clearLayer(); return; }
  const idx = stack.active, l = stack.activeLayer;
  stack.remove(l); stack.active = clamp(idx, 0, stack.layers.length - 1);
  structEntry(() => { stack.insert(l, idx); stack.active = idx; }, () => { stack.remove(l); stack.active = clamp(idx, 0, stack.layers.length - 1); });
  refreshAll();
}
function duplicateLayer() {
  const src = stack.activeLayer, idx = stack.active + 1;
  const l = stack.createLayer(src.name + ' copy');
  l.ctx.drawImage(src.canvas, 0, 0);
  Object.assign(l, { opacity: src.opacity, blend: src.blend, visible: src.visible, alphaLock: src.alphaLock });
  stack.insert(l, idx); stack.active = idx;
  structEntry(() => { stack.remove(l); stack.active = idx - 1; }, () => { stack.insert(l, idx); stack.active = idx; }, stack.w * stack.h * 4);
  refreshAll();
}
function reorder(from, to) {
  if (from === to || to < 0 || to >= stack.layers.length) return;
  const l = stack.layers[from];
  stack.move(from, to); stack.active = to;
  structEntry(() => { stack.move(to, from); stack.active = from; }, () => { stack.move(from, to); stack.active = to; });
  refreshAll();
}
function mergeDown() {
  const i = stack.active;
  if (i < 1) { toast('Nothing below to merge into'); return; }
  const lower = stack.layers[i - 1], before = cloneCanvas(lower.canvas);
  const upper = stack.mergeDown(i);
  stack.active = i - 1;
  structEntry(() => {
    lower.ctx.save(); lower.ctx.globalAlpha = 1; lower.ctx.globalCompositeOperation = 'source-over';
    lower.ctx.clearRect(0, 0, stack.w, stack.h); lower.ctx.drawImage(before, 0, 0); lower.ctx.restore();
    stack.insert(upper, i); stack.active = i;
  }, () => { stack.mergeDown(i); stack.active = i - 1; }, stack.w * stack.h * 4);
  refreshAll();
}
function clearLayer() {
  const l = stack.activeLayer, before = cloneCanvas(l.canvas);
  l.ctx.clearRect(0, 0, stack.w, stack.h);
  structEntry(() => { l.ctx.clearRect(0, 0, stack.w, stack.h); l.ctx.drawImage(before, 0, 0); }, () => { l.ctx.clearRect(0, 0, stack.w, stack.h); }, stack.w * stack.h * 4);
  refreshAll();
}
function setProp(layer, key, val, old, record = true) {
  layer[key] = val;
  if (record) structEntry(() => { layer[key] = old; }, () => { layer[key] = val; });
  refreshAll();
}

function renderLayers() {
  llist.innerHTML = '';
  for (let i = stack.layers.length - 1; i >= 0; i--) {
    const l = stack.layers[i];
    const li = document.createElement('li');
    li.className = 'lrow' + (i === stack.active ? ' on' : '') + (l.visible ? '' : ' hid');
    li.dataset.i = i; li.dataset.id = l.id; li.draggable = true;
    li.innerHTML = `<canvas class="lthumb" width="52" height="40"></canvas><span class="lname"></span>` +
      `<button class="lb" data-a="lock" title="Lock transparency" aria-label="Lock transparency" aria-pressed="${l.alphaLock}">${icon(l.alphaLock ? 'lock' : 'unlock')}</button>` +
      `<button class="lb" data-a="vis" title="Show/hide" aria-label="Show or hide layer" aria-pressed="${l.visible}">${icon(l.visible ? 'eye' : 'eyeoff')}</button>`;
    $('.lname', li).textContent = l.name;
    if (l.alphaLock) $('[data-a=lock]', li).classList.add('on');
    stack.drawThumb(l, $('canvas', li));
    llist.appendChild(li);
  }
}
function updateThumb(layer) {
  const row = llist.querySelector(`[data-id="${layer.id}"] canvas`);
  if (row) stack.drawThumb(layer, row);
}
llist.addEventListener('click', (e) => {
  const li = e.target.closest('.lrow'); if (!li) return;
  const i = +li.dataset.i, l = stack.layers[i];
  const a = e.target.closest('[data-a]');
  if (a && a.dataset.a === 'vis') { setProp(l, 'visible', !l.visible, l.visible); return; }
  if (a && a.dataset.a === 'lock') { setProp(l, 'alphaLock', !l.alphaLock, l.alphaLock); return; }
  if (i !== stack.active) { stack.setActive(i); renderLayers(); syncLayerProps(); view.invalidate(); }
});
llist.addEventListener('dblclick', (e) => {
  const n = e.target.closest('.lname'); if (!n) return;
  const li = n.closest('.lrow'), l = stack.layers[+li.dataset.i];
  const inp = document.createElement('input');
  inp.className = 'lrename'; inp.value = l.name; inp.maxLength = 40;
  n.replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const fin = (ok) => {
    if (done) return; done = true;
    const v = inp.value.trim();
    if (ok && v && v !== l.name) setProp(l, 'name', v, l.name); else renderLayers();
  };
  inp.addEventListener('blur', () => fin(true));
  inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') fin(true); if (ev.key === 'Escape') fin(false); });
});
let dragFrom = null;
llist.addEventListener('dragstart', (e) => { const li = e.target.closest('.lrow'); if (!li) return; dragFrom = +li.dataset.i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'layer'); });
llist.addEventListener('dragover', (e) => { if (dragFrom === null) return; e.preventDefault(); const li = e.target.closest('.lrow'); llist.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); if (li) li.classList.add('over'); });
llist.addEventListener('drop', (e) => { e.preventDefault(); const li = e.target.closest('.lrow'); if (li && dragFrom !== null) reorder(dragFrom, +li.dataset.i); dragFrom = null; });
llist.addEventListener('dragend', () => { dragFrom = null; llist.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); });

{
  const lt = $('#ltools');
  const defs = [['plus', 'Add layer', addLayer], ['copy', 'Duplicate', duplicateLayer], ['up', 'Move up', () => reorder(stack.active, stack.active + 1)], ['down', 'Move down', () => reorder(stack.active, stack.active - 1)], ['merge', 'Merge down', mergeDown], ['clear', 'Clear layer', clearLayer], ['trash', 'Delete layer', deleteLayer]];
  for (const [ic, label, fn] of defs) {
    const b = document.createElement('button');
    b.className = 'btn ic'; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = icon(ic);
    b.addEventListener('click', fn); lt.appendChild(b);
  }
}
let layerOpacitySlider, blendSel, propStart = null;
{
  const host = $('#lprops');
  blendSel = document.createElement('select');
  blendSel.className = 'sel'; blendSel.setAttribute('aria-label', 'Blend mode');
  blendSel.innerHTML = BLEND_MODES.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
  blendSel.addEventListener('change', () => { const l = stack.activeLayer; setProp(l, 'blend', blendSel.value, l.blend); });
  layerOpacitySlider = makeSlider({
    label: 'Opacity', min: 0, max: 100, fmt: (v) => v + '%',
    onInput: (v) => {
      const l = stack.activeLayer;
      if (!propStart) propStart = l.opacity;
      l.opacity = v / 100; stack.touch(); view.invalidate(); scheduleSave();
    },
  });
  $('input', layerOpacitySlider.el).addEventListener('change', () => {
    const l = stack.activeLayer;
    if (propStart !== null && propStart !== l.opacity) { const o = propStart, n = l.opacity; structEntry(() => { l.opacity = o; }, () => { l.opacity = n; }); }
    propStart = null;
  });
  host.append(blendSel, layerOpacitySlider.el);
}
function syncLayerProps() {
  const l = stack.activeLayer; if (!l) return;
  blendSel.value = l.blend;
  layerOpacitySlider.set(Math.round(l.opacity * 100));
}

// ---------------------------------------------------------------- symmetry / view menus
const SYM_MODES = [['off', 'Off'], ['v', 'Vertical'], ['h', 'Horizontal'], ['quad', 'Quad'], ['radial', 'Radial'], ['kaleido', 'Kaleido']];
{
  const host = $('#sym-modes');
  for (const [id, name] of SYM_MODES) {
    const b = document.createElement('button'); b.dataset.m = id; b.textContent = name;
    b.addEventListener('click', () => { state.sym.mode = id; syncSym(); persistPrefs(); view.invalidate(); });
    host.appendChild(b);
  }
  const n = $('#sym-n');
  n.addEventListener('input', () => { state.sym.n = +n.value; n.nextElementSibling.textContent = n.value; syncSym(); persistPrefs(); view.invalidate(); });
}
function syncSym() {
  $('#sym-modes').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.m === state.sym.mode));
  $('#sym-n-wrap').hidden = !['radial', 'kaleido'].includes(state.sym.mode);
  $('#sym-n').value = state.sym.n; $('#sym-n').nextElementSibling.textContent = state.sym.n;
  const m = SYM_MODES.find((x) => x[0] === state.sym.mode);
  $('#sym-lbl').textContent = state.sym.mode === 'off' ? 'Symmetry' : m[1];
  $('#btn-sym').classList.toggle('active', state.sym.mode !== 'off');
}

const menus = { file: $('#menu-file'), sym: $('#menu-sym'), view: $('#menu-view') };
const menuBtn = { file: $('#btn-file'), sym: $('#btn-sym'), view: $('#btn-view') };
function toggleMenu(k) {
  for (const [id, m] of Object.entries(menus)) {
    const open = id === k && m.hidden;
    m.hidden = !open; menuBtn[id].setAttribute('aria-expanded', String(open));
    if (open) {
      const br = menuBtn[id].getBoundingClientRect(), tr = $('#top').getBoundingClientRect();
      const w = m.offsetWidth || 240;
      m.style.left = clamp(br.left - tr.left, 8, tr.width - w - 8) + 'px';
    }
  }
}
for (const k of Object.keys(menus)) menuBtn[k].addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(k); });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.menu') && !e.target.closest('#top .btn')) toggleMenu(null); });
$('#menu-file').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (!b) return; toggleMenu(null); act(b.dataset.act); });
$('#menu-view').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (!b) return; act(b.dataset.act); });
$('#rot-range').addEventListener('input', (e) => { view.setRotation((+e.target.value * Math.PI) / 180); });

function act(a) {
  switch (a) {
    case 'new': openNew(); break;
    case 'import': $('#file-in').click(); break;
    case 'export': openExport(); break;
    case 'clearlayer': clearLayer(); break;
    case 'shortcuts': $('#dlg-keys').showModal(); break;
    case 'zoom100': view.setZoom(1); break;
    case 'fit': view.fit(); break;
    case 'flip': view.toggleFlip(); break;
    case 'rot0': view.resetRotation(); break;
    default: break;
  }
}

$('#btn-undo').addEventListener('click', doUndo);
$('#btn-redo').addEventListener('click', doRedo);
$('#btn-zin').addEventListener('click', () => view.zoomBy(1.25));
$('#btn-zout').addEventListener('click', () => view.zoomBy(0.8));
$('#btn-fit').addEventListener('click', () => view.fit());
$('#btn-hideui').addEventListener('click', toggleUI);
$('#showui').addEventListener('click', toggleUI);
function toggleUI() { const on = document.body.classList.toggle('hide-ui'); $('#showui').hidden = !on; setTimeout(() => view.resize(), 30); }

function updateStatus() {
  $('#btn-view').textContent = Math.round(view.zoom * 100) + '%';
  $('#st-zoom').textContent = Math.round(view.zoom * 100) + '%';
  $('#st-size').textContent = `${stack.w} x ${stack.h}`;
  const deg = Math.round(((view.rot * 180) / Math.PI) % 360);
  $('#st-rot').textContent = deg ? deg + '°' : '';
  $('#rot-range').value = clamp(deg > 180 ? deg - 360 : deg, -180, 180);
  $('#rot-out').innerHTML = deg + '&deg;';
}

// mobile dock
{
  const app = $('#app');
  document.querySelectorAll('#dock [data-sheet]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sheet;
    app.dataset.sheet = app.dataset.sheet === k ? '' : k;
    document.querySelectorAll('#dock [data-sheet]').forEach((x) => x.classList.toggle('on', x.dataset.sheet === app.dataset.sheet));
    setTimeout(drawPreview, 50);
  }));
  stage.addEventListener('pointerdown', () => { if (app.dataset.sheet) { app.dataset.sheet = ''; document.querySelectorAll('#dock [data-sheet]').forEach((x) => x.classList.remove('on')); } }, true);
}

// ---------------------------------------------------------------- dialogs
const NEW_PRESETS = [
  ['Screen', () => [clamp(Math.round(innerWidth * (devicePixelRatio || 1)), 256, 4096), clamp(Math.round(innerHeight * (devicePixelRatio || 1)), 256, 4096)]],
  ['1920 x 1080', () => [1920, 1080]], ['2048 square', () => [2048, 2048]], ['A4 150dpi', () => [1240, 1754]], ['1080 x 1350', () => [1080, 1350]],
];
function openNew() {
  const host = $('#new-presets');
  if (!host.children.length) {
    for (const [n, fn] of NEW_PRESETS) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm'; b.textContent = n;
      b.addEventListener('click', () => { const [w, h] = fn(); $('#new-w').value = w; $('#new-h').value = h; });
      host.appendChild(b);
    }
  }
  $('#new-w').value = stack.w; $('#new-h').value = stack.h;
  $('#dlg-new').showModal();
}
$('#form-new').addEventListener('submit', (e) => {
  const v = e.submitter && e.submitter.value;
  if (v !== 'ok') return;
  const w = clamp(parseInt($('#new-w').value, 10) || 1920, 16, 4096), h = clamp(parseInt($('#new-h').value, 10) || 1080, 16, 4096);
  const bg = document.querySelector('input[name=bg]:checked').value;
  newDoc(w, h, bg === 'white' ? '#ffffff' : bg === 'color' ? $('#new-bgc').value : null);
  toast(`New ${w} x ${h} canvas`);
});
function openExport() {
  updateExportUI();
  $('#dlg-export').showModal();
}
function updateExportUI() {
  const jpg = document.querySelector('input[name=etype]:checked').value === 'jpg';
  $('#exp-tr-wrap').hidden = jpg; $('#exp-q-wrap').hidden = !jpg;
  $('#exp-info').textContent = `${stack.w} x ${stack.h} px, ${jpg ? 'flattened on white' : $('#exp-tr').checked ? 'transparent where empty' : 'flattened on white'}.`;
}
$('#form-export').addEventListener('change', updateExportUI);
$('#exp-q').addEventListener('input', (e) => { e.target.nextElementSibling.textContent = e.target.value + '%'; });
$('#form-export').addEventListener('submit', async (e) => {
  if (!e.submitter || e.submitter.value !== 'ok') return;
  const jpg = document.querySelector('input[name=etype]:checked').value === 'jpg';
  const transparent = !jpg && $('#exp-tr').checked;
  const name = ($('#exp-name').value || 'painting').replace(/[^\w\- ]+/g, '').trim() || 'painting';
  const c = stack.flatten(transparent ? null : '#ffffff');
  try {
    await exportImage(c, { type: jpg ? 'image/jpeg' : 'image/png', quality: +$('#exp-q').value / 100, filename: `${name}.${jpg ? 'jpg' : 'png'}` });
    toast('Exported ' + name + (jpg ? '.jpg' : '.png'));
  } catch (_) { toast('Export failed'); }
});
{
  const rows = [['B / E / S', 'Brush, eraser, smudge'], ['G / I / U', 'Fill, eyedropper, shapes'], ['V / H', 'Move layer, pan'], ['[ ]', 'Brush size (Shift: opacity)'], ['X', 'Swap colors'], ['Alt + click', 'Eyedropper'], ['Space + drag', 'Pan'], ['R + drag', 'Rotate view'], ['Wheel / pinch', 'Zoom'], ['0 / + / -', 'Fit / zoom in / out'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z / Y', 'Redo'], ['Ctrl S', 'Export'], ['Tab', 'Hide interface'], ['2-finger tap', 'Undo'], ['3-finger tap', 'Redo'], ['?', 'This list']];
  $('#keys-list').innerHTML = rows.map(([k, d]) => `<div><kbd>${k}</kbd><span>${d}</span></div>`).join('');
}
$('#file-in').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await importFile(f); });

async function importFile(file) {
  if (!file || !file.type.startsWith('image/')) { toast('That is not an image'); return; }
  try {
    const img = await blobToImage(file);
    const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
    const s = Math.min(1, stack.w / iw, stack.h / ih);
    const l = stack.createLayer(file.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Image');
    l.ctx.imageSmoothingQuality = 'high';
    l.ctx.drawImage(img, (stack.w - iw * s) / 2, (stack.h - ih * s) / 2, iw * s, ih * s);
    const idx = stack.active + 1;
    stack.insert(l, idx); stack.active = idx;
    structEntry(() => { stack.remove(l); stack.active = idx - 1; }, () => { stack.insert(l, idx); stack.active = idx; }, stack.w * stack.h * 4);
    refreshAll(); toast('Image added as a layer');
  } catch (_) { toast('Could not read that image'); }
}
window.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
window.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) { e.preventDefault(); importFile(f); } });
window.addEventListener('paste', (e) => {
  if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  const it = [...(e.clipboardData ? e.clipboardData.items : [])].find((i) => i.type.startsWith('image/'));
  if (it) importFile(it.getAsFile());
});

// ---------------------------------------------------------------- keyboard
window.addEventListener('keydown', (e) => {
  const t = e.target;
  if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) && t.type !== 'range') ) return;
  if (document.querySelector('dialog[open]')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod) {
    if (k === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (k === 'y') { e.preventDefault(); doRedo(); }
    else if (k === 's') { e.preventDefault(); openExport(); }
    return;
  }
  if (e.altKey) return;
  const map = { b: 'brush', e: 'eraser', s: 'smudge', g: 'fill', i: 'eyedropper', u: 'shape', v: 'move', h: 'hand' };
  if (map[k]) { setTool(map[k]); return; }
  if (k === 'x') { swapColors(); return; }
  if (e.key === '[' || e.key === '{' || e.key === ']' || e.key === '}') {
    const b = curBrush(), up = e.key === ']' || e.key === '}';
    if (e.shiftKey) b.opacity = clamp(b.opacity + (up ? 0.1 : -0.1), 0.01, 1);
    else b.size = clamp(up ? Math.max(b.size + 1, Math.round(b.size * 1.15)) : Math.min(b.size - 1, Math.round(b.size / 1.15)), 1, 300);
    syncBrushUI(); hover(null); persistPrefs();
    return;
  }
  if (k === '0') view.fit();
  else if (k === '+' || k === '=') view.zoomBy(1.25);
  else if (k === '-' || k === '_') view.zoomBy(0.8);
  else if (k === 'tab') { e.preventDefault(); toggleUI(); }
  else if (k === '?' || (e.key === '/' && e.shiftKey)) $('#dlg-keys').showModal();
  else if (k === 'escape') toggleMenu(null);
});

// ---------------------------------------------------------------- autosave
let saving = false, again = false;
function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(saveNow, 1800); }
async function saveNow() {
  if (saving) { again = true; return; }
  if (painter.busy) { scheduleSave(); return; }
  saving = true;
  try {
    const layers = [];
    for (const l of stack.layers) layers.push({ name: l.name, opacity: l.opacity, blend: l.blend, visible: l.visible, locked: l.alphaLock, blob: await canvasToBlob(l.canvas) });
    await saveProject({ width: stack.w, height: stack.h, layers, active: stack.active, updated: Date.now() });
  } catch (_) { /* storage unavailable */ }
  saving = false;
  if (again) { again = false; scheduleSave(); }
}
window.addEventListener('pagehide', () => { clearTimeout(saveT); saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { clearTimeout(saveT); saveNow(); } });

async function restore() {
  let proj = null;
  try { proj = await loadProject(); } catch (_) { proj = null; }
  if (!proj || !proj.layers || !proj.layers.length || !proj.width || !proj.height) return false;
  try {
    stack = new LayerStack(proj.width, proj.height);
    for (const pl of proj.layers) {
      const l = stack.createLayer(pl.name);
      l.opacity = pl.opacity ?? 1; l.blend = pl.blend || 'normal'; l.visible = pl.visible !== false; l.alphaLock = !!pl.locked;
      if (pl.blob) { const img = await blobToImage(pl.blob); l.ctx.drawImage(img, 0, 0); }
      stack.insert(l, stack.layers.length);
    }
    stack.active = clamp(proj.active ?? stack.layers.length - 1, 0, stack.layers.length - 1);
    comp = makeCanvas(stack.w, stack.h); cctx = comp.getContext('2d'); compRev = -1;
    painter.stack = stack; painter.initBuffers();
    view.setDoc(stack.w, stack.h); view.fit();
    history.clear(); refreshAll();
    return true;
  } catch (_) { return false; }
}

// ---------------------------------------------------------------- boot
hydrateIcons();
syncSym(); setTool('brush');
{
  const portrait = innerHeight > innerWidth;
  newDoc(portrait ? 1080 : 1920, portrait ? 1440 : 1080, '#ffffff');
}
history.onChange(history);
restore().then((ok) => { if (ok) toast('Restored your last painting'); });
window.addEventListener('resize', () => { drawPreview(); });
// expose for automated tests
window.__paint = { state, get stack() { return stack; }, history, view, painter };
