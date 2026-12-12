// Brush engine: stamp-based strokes with spacing interpolation, lazy-rope + EMA stabilizer,
// quadratic-curve smoothing, symmetry, active-stroke overlay buffer and tools.
import { makeCanvas, cloneCanvas } from './layers.js';
import { createTip, getGrain, parseHex } from './brushes.js';
import { pixelEntry } from './history.js';
import { floodFill } from './fill.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function pool() {
  let c = null, x = null;
  return (w, h) => {
    if (!c || c.width < w || c.height < h) {
      c = makeCanvas(Math.max(w, c ? c.width : 0, 64), Math.max(h, c ? c.height : 0, 64));
      x = c.getContext('2d');
    }
    return { c, x };
  };
}
const grainPool = pool(), smA = pool(), smB = pool();

export function buildTransforms(sym, W, H) {
  const cx = W / 2, cy = H / 2;
  switch (sym.mode) {
    case 'v': return [null, (x, y) => [2 * cx - x, y]];
    case 'h': return [null, (x, y) => [x, 2 * cy - y]];
    case 'quad': return [null, (x, y) => [2 * cx - x, y], (x, y) => [x, 2 * cy - y], (x, y) => [2 * cx - x, 2 * cy - y]];
    case 'radial': case 'kaleido': {
      const n = Math.max(2, sym.n | 0 || 6), arr = [];
      for (let k = 0; k < n; k++) {
        const a = (Math.PI * 2 * k) / n, c = Math.cos(a), s = Math.sin(a);
        if (k > 0 || false) arr.push((x, y) => { const dx = x - cx, dy = y - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; });
        else arr.push(null);
        if (sym.mode === 'kaleido') arr.push((x, y) => { const dx = cx - x, dy = y - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; });
      }
      return arr;
    }
    default: return [null];
  }
}

export class Stroke {
  constructor(o) {
    this.ctx = o.ctx || null;
    this.layerCtx = o.layerCtx || null;
    this.layerCanvas = o.layerCanvas || null;
    this.brush = o.brush;
    this.mode = o.mode || 'paint'; // paint | erase | smudge
    this.zoom = o.zoom || 1;
    this.transforms = o.transforms || [null];
    const b = this.brush;
    this.size = Math.max(1, b.size);
    const rgb = this.mode === 'erase' ? { r: 0, g: 0, b: 0 } : parseHex(o.color);
    this.tip = createTip(this.size, b.hardness, b.shape, rgb);
    this.grain = b.grain > 0 && this.mode !== 'smudge' ? getGrain(b.grain) : null;
    this.paths = this.transforms.map(() => ({ rem: 0, dist: 0, base: 0, sm: null }));
    this.bbox = null;
    this.started = false;
    this.tiltScale = 1;
    this.lastP = 1; this.vp = 0.6;
    this.lastT = 0; this.rx = 0; this.ry = 0;
  }

  _grow(x, y, r) {
    const bb = this.bbox;
    if (!bb) this.bbox = { x0: x - r, y0: y - r, x1: x + r, y1: y + r };
    else { bb.x0 = Math.min(bb.x0, x - r); bb.y0 = Math.min(bb.y0, y - r); bb.x1 = Math.max(bb.x1, x + r); bb.y1 = Math.max(bb.y1, y + r); }
  }
  rect(W, H, margin = 2) {
    const b = this.bbox;
    if (!b) return null;
    const x0 = clamp(Math.floor(b.x0 - margin), 0, W), y0 = clamp(Math.floor(b.y0 - margin), 0, H);
    const x1 = clamp(Math.ceil(b.x1 + margin), 0, W), y1 = clamp(Math.ceil(b.y1 + margin), 0, H);
    if (x1 <= x0 || y1 <= y0) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  stepFor(p) {
    const b = this.brush;
    const sc = b.pressureSize ? lerp(b.minSize ?? 0.25, 1, p) : 1;
    return Math.max(0.6, this.size * sc * b.spacing);
  }

  // ---- input -> stabilizer -> curve -> dabs
  input(x, y, pressure, time, isPen, tx = 0, ty = 0) {
    const b = this.brush;
    let p = 1;
    if (isPen) { p = pressure > 0 ? pressure : 0.5; }
    else if (b.velocity && b.pressureSize) {
      if (this.started) {
        const dt = Math.max(1, time - this.lastT);
        const v = (Math.hypot(x - this.rx, y - this.ry) * this.zoom) / dt;
        const target = clamp(1 - ((v - 0.3) / 3) * 0.65, 0.35, 1);
        this.vp += (target - this.vp) * 0.18;
      }
      p = this.vp;
    }
    this.rx = x; this.ry = y; this.lastT = time;
    this.tiltScale = isPen && b.tilt ? 1 + Math.min(1, Math.hypot(tx, ty) / 90) * 0.8 : 1;
    if (!this.started) {
      this.bx = this.sx = x; this.by = this.sy = y;
      this.addPoint(x, y, p);
      return;
    }
    const R = (b.smoothing / 100) * 48 / this.zoom;
    const dx = x - this.bx, dy = y - this.by, d = Math.hypot(dx, dy);
    if (d > R) { const k = (d - R) / d; this.bx += dx * k; this.by += dy * k; }
    const a = 1 - Math.min(0.92, (b.smoothing / 100) * 0.9);
    this.sx += (this.bx - this.sx) * a; this.sy += (this.by - this.sy) * a;
    this.addPoint(this.sx, this.sy, p);
  }
  finish(x, y) {
    if (!this.started) return;
    this.addPoint(x, y, this.lastP);
    const c = this.ctrl;
    this.curve(this.mid, c, c);
  }
  addPoint(x, y, p) {
    this.lastP = p;
    this.last = { x, y };
    if (!this.started) {
      this.started = true;
      this.mid = { x, y, p }; this.ctrl = { x, y, p };
      for (let i = 0; i < this.transforms.length; i++) {
        const T = this.transforms[i];
        const q = T ? T(x, y) : [x, y];
        this.dab(i, q[0], q[1], p, 1);
        this.paths[i].rem = this.stepFor(p);
      }
      return;
    }
    const c = this.ctrl;
    const nm = { x: (c.x + x) / 2, y: (c.y + y) / 2, p: (c.p + p) / 2 };
    this.curve(this.mid, c, nm);
    this.mid = nm; this.ctrl = { x, y, p };
  }
  curve(a, c, b) {
    const len = Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(b.x - c.x, b.y - c.y);
    if (len < 1e-6) return;
    const n = Math.min(48, Math.max(1, Math.ceil(len / 4)));
    let px = a.x, py = a.y, pp = a.p;
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const x = u * u * a.x + 2 * u * t * c.x + t * t * b.x;
      const y = u * u * a.y + 2 * u * t * c.y + t * t * b.y;
      const p = lerp(a.p, b.p, t);
      this.seg(px, py, pp, x, y, p);
      px = x; py = y; pp = p;
    }
  }
  seg(x0, y0, p0, x1, y1, p1) {
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L < 1e-6) return;
    for (let i = 0; i < this.transforms.length; i++) {
      const T = this.transforms[i];
      let ax = x0, ay = y0, bx = x1, by = y1;
      if (T) { const q = T(x0, y0), r = T(x1, y1); ax = q[0]; ay = q[1]; bx = r[0]; by = r[1]; }
      const path = this.paths[i];
      let pos = 0, guard = 0;
      while (path.rem <= L - pos && guard++ < 4000) {
        pos += path.rem;
        const u = pos / L, p = lerp(p0, p1, u);
        path.dist = path.base + pos;
        this.dab(i, lerp(ax, bx, u), lerp(ay, by, u), p, 1);
        path.rem = this.stepFor(p);
      }
      path.rem -= L - pos;
      path.base += L;
    }
  }
  tick(dt) {
    if (!this.started || !this.brush.airbrush || !this.last) return;
    const f = Math.min(3, dt / 16) * 0.5;
    for (let i = 0; i < this.transforms.length; i++) {
      const T = this.transforms[i];
      const q = T ? T(this.last.x, this.last.y) : [this.last.x, this.last.y];
      this.dab(i, q[0], q[1], this.lastP, f);
    }
  }

  // ---- dab rendering
  dab(pi, x, y, p, alphaMul) {
    const b = this.brush, path = this.paths[pi];
    let sc = 1;
    if (b.pressureSize) sc *= lerp(b.minSize ?? 0.25, 1, p);
    if (b.taper > 0) { const t = Math.min(1, path.dist / (this.size * b.taper)); sc *= lerp(0.18, 1, t * t * (3 - 2 * t)); }
    sc *= this.tiltScale;
    const s = Math.max(0.6, this.size * sc);
    let a = b.flow * alphaMul;
    if (b.pressureOpacity) a *= lerp(0.15, 1, p);
    if (this.mode === 'smudge') { this.smudgeDab(path, x, y, p); return; }
    this.stamp(x, y, s, clamp(a, 0, 1));
  }
  stamp(x, y, s, a) {
    const ctx = this.ctx, tip = this.tip;
    const w = (tip.T * s) / tip.diam;
    if (this.grain) {
      const wi = Math.ceil(w) + 2;
      const { c, x: tx } = grainPool(wi, wi);
      const dx = Math.floor(x - w / 2), dy = Math.floor(y - w / 2);
      tx.globalCompositeOperation = 'source-over'; tx.globalAlpha = 1;
      tx.clearRect(0, 0, wi, wi);
      tx.drawImage(tip.canvas, x - w / 2 - dx, y - w / 2 - dy, w, w);
      tx.globalCompositeOperation = 'destination-in';
      const G = this.grain.size, M = Math.max(1, G - wi);
      const ox = ((dx % M) + M) % M, oy = ((dy % M) + M) % M;
      tx.drawImage(this.grain.canvas, ox, oy, wi, wi, 0, 0, wi, wi);
      tx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = a;
      ctx.drawImage(c, 0, 0, wi, wi, dx, dy, wi, wi);
    } else {
      ctx.globalAlpha = a;
      ctx.drawImage(tip.canvas, x - w / 2, y - w / 2, w, w);
    }
    this._grow(x, y, w / 2 + 1);
  }
  smudgeDab(path, x, y, p) {
    const D = Math.max(2, Math.ceil(this.size)), tip = this.tip;
    const k = clamp(this.brush.flow * (0.5 + 0.5 * p), 0.02, 0.98);
    const under = smA(D, D);
    under.x.globalAlpha = 1; under.x.globalCompositeOperation = 'source-over';
    under.x.clearRect(0, 0, D, D);
    under.x.drawImage(this.layerCanvas, Math.round(x - D / 2), Math.round(y - D / 2), D, D, 0, 0, D, D);
    if (!path.sm) {
      path.sm = makeCanvas(D, D);
      path.sm.getContext('2d').drawImage(under.c, 0, 0, D, D, 0, 0, D, D);
      return;
    }
    const smx = path.sm.getContext('2d');
    const m = smB(D, D);
    m.x.globalAlpha = 1; m.x.globalCompositeOperation = 'source-over';
    m.x.clearRect(0, 0, D, D);
    m.x.drawImage(path.sm, 0, 0);
    m.x.globalCompositeOperation = 'destination-in';
    const tw = (tip.T * D) / tip.diam;
    m.x.drawImage(tip.canvas, (D - tw) / 2, (D - tw) / 2, tw, tw);
    m.x.globalCompositeOperation = 'source-over';
    const lc = this.layerCtx;
    lc.globalAlpha = k;
    lc.drawImage(m.c, 0, 0, D, D, Math.round(x - D / 2), Math.round(y - D / 2), D, D);
    lc.globalAlpha = 1;
    smx.globalAlpha = 1 - k;
    smx.drawImage(under.c, 0, 0, D, D, 0, 0, D, D);
    smx.globalAlpha = 1;
    this._grow(x, y, D / 2 + 2);
  }
}

// Soften and darken the edges of a buffer region (wet-edge look).
function wetEdge(buf, rect, strength, radius) {
  const { x, y, w, h } = rect;
  const k = Math.max(2, Math.round(radius));
  const mask = makeCanvas(w, h), mx = mask.getContext('2d');
  mx.drawImage(buf, x, y, w, h, 0, 0, w, h);
  for (let i = 0; i < 7; i++) mx.drawImage(buf, x, y, w, h, 0, 0, w, h);
  const small = makeCanvas(Math.ceil(w / k) + 2, Math.ceil(h / k) + 2);
  const sx = small.getContext('2d');
  sx.imageSmoothingQuality = 'high';
  sx.drawImage(mask, 0, 0, w, h, 1, 1, small.width - 2, small.height - 2);
  const blur = makeCanvas(w, h), bx = blur.getContext('2d');
  bx.imageSmoothingQuality = 'high';
  bx.drawImage(small, 1, 1, small.width - 2, small.height - 2, 0, 0, w, h);
  mx.globalCompositeOperation = 'destination-out';
  mx.drawImage(blur, 0, 0);
  const bctx = buf.getContext('2d');
  bctx.save();
  bctx.globalAlpha = strength;
  bctx.globalCompositeOperation = 'source-over';
  bctx.drawImage(mask, 0, 0, w, h, x, y, w, h);
  bctx.restore();
}

function sliceImageData(src, rect) {
  const out = new ImageData(rect.w, rect.h);
  for (let r = 0; r < rect.h; r++) {
    const s = ((rect.y + r) * src.width + rect.x) * 4;
    out.data.set(src.data.subarray(s, s + rect.w * 4), r * rect.w * 4);
  }
  return out;
}

export class Painter {
  constructor(stack, history, hooks = {}) {
    this.stack = stack; this.history = history; this.hooks = hooks;
    this.cur = null;
    this.initBuffers();
    this._tick = (t) => {
      const c = this.cur;
      if (!c || !c.stroke || !c.airbrush) { this.ticking = false; return; }
      const dt = Math.min(50, t - (this.lastT || t));
      this.lastT = t;
      c.stroke.tick(dt);
      this.hooks.render && this.hooks.render();
      requestAnimationFrame(this._tick);
    };
  }
  initBuffers() {
    this.buf = makeCanvas(this.stack.w, this.stack.h);
    this.bctx = this.buf.getContext('2d');
  }
  get busy() { return !!this.cur; }
  overlay() {
    const c = this.cur;
    if (!c || !c.useBuffer) return null;
    return { layer: c.layer, buffer: this.buf, opacity: c.opacity, mode: c.compMode };
  }

  begin(tool, o, x, y, pressure, time, isPen, tx, ty) {
    const layer = this.stack.activeLayer;
    const W = this.stack.w, H = this.stack.h;
    this.bctx.globalAlpha = 1; this.bctx.globalCompositeOperation = 'source-over';
    const cur = { tool, layer, opacity: o.brush ? o.brush.opacity : 1, stroke: null, useBuffer: false, compMode: 'normal' };
    this.cur = cur;
    if (tool === 'brush' || tool === 'eraser') {
      cur.useBuffer = true;
      cur.compMode = tool === 'eraser' ? 'erase' : layer.alphaLock ? 'atop' : 'normal';
      cur.stroke = new Stroke({ ctx: this.bctx, brush: o.brush, color: o.color, mode: tool === 'eraser' ? 'erase' : 'paint', zoom: o.zoom, transforms: buildTransforms(o.sym, W, H) });
      cur.airbrush = !!o.brush.airbrush;
      cur.stroke.input(x, y, pressure, time, isPen, tx, ty);
      if (cur.airbrush && !this.ticking) { this.ticking = true; this.lastT = 0; requestAnimationFrame(this._tick); }
    } else if (tool === 'smudge') {
      cur.backup = cloneCanvas(layer.canvas);
      cur.stroke = new Stroke({ layerCtx: layer.ctx, layerCanvas: layer.canvas, brush: o.brush, color: '#000', mode: 'smudge', zoom: o.zoom, transforms: buildTransforms(o.sym, W, H) });
      cur.stroke.input(x, y, pressure, time, isPen, tx, ty);
    } else if (tool === 'shape') {
      cur.useBuffer = true;
      cur.compMode = layer.alphaLock ? 'atop' : 'normal';
      cur.shape = { type: o.shape.type, fill: o.shape.fill, x0: x, y0: y, x1: x, y1: y, size: o.brush.size, color: o.color, rect: null };
    } else if (tool === 'move') {
      cur.backup = cloneCanvas(layer.canvas);
      cur.mv = { x0: x, y0: y, dx: 0, dy: 0 };
    }
    this.hooks.render && this.hooks.render();
  }

  move(x, y, pressure, time, isPen, tx, ty, shift) {
    const c = this.cur;
    if (!c) return;
    if (c.stroke) c.stroke.input(x, y, pressure, time, isPen, tx, ty);
    else if (c.shape) { c.shape.x1 = x; c.shape.y1 = y; this._drawShape(shift); }
    else if (c.mv) {
      c.mv.dx = Math.round(x - c.mv.x0); c.mv.dy = Math.round(y - c.mv.y0);
      const lc = c.layer.ctx;
      lc.clearRect(0, 0, this.stack.w, this.stack.h);
      lc.drawImage(c.backup, c.mv.dx, c.mv.dy);
    }
    this.hooks.render && this.hooks.render();
  }

  _drawShape(shift, c = this.cur) {
    const s = c.shape, W = this.stack.w, H = this.stack.h;
    const ctx = this.bctx;
    if (s.rect) ctx.clearRect(s.rect.x, s.rect.y, s.rect.w, s.rect.h);
    let { x0, y0, x1, y1 } = s;
    if (shift) {
      if (s.type === 'line') {
        const a = Math.atan2(y1 - y0, x1 - x0), d = Math.hypot(x1 - x0, y1 - y0), q = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
        x1 = x0 + Math.cos(q) * d; y1 = y0 + Math.sin(q) * d;
      } else {
        const m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        x1 = x0 + Math.sign(x1 - x0 || 1) * m; y1 = y0 + Math.sign(y1 - y0 || 1) * m;
      }
    }
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.lineWidth = s.size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = s.color; ctx.fillStyle = s.color;
    ctx.beginPath();
    if (s.type === 'line') { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
    else if (s.type === 'rect') { ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); s.fill ? ctx.fill() : ctx.stroke(); }
    else { ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, Math.PI * 2); s.fill ? ctx.fill() : ctx.stroke(); }
    ctx.restore();
    const m = s.size / 2 + 3;
    const rx0 = clamp(Math.floor(Math.min(x0, x1) - m), 0, W), ry0 = clamp(Math.floor(Math.min(y0, y1) - m), 0, H);
    const rx1 = clamp(Math.ceil(Math.max(x0, x1) + m), 0, W), ry1 = clamp(Math.ceil(Math.max(y0, y1) + m), 0, H);
    s.rect = { x: rx0, y: ry0, w: Math.max(0, rx1 - rx0), h: Math.max(0, ry1 - ry0) };
  }

  end(x, y, shift) {
    const c = this.cur;
    if (!c) return;
    const W = this.stack.w, H = this.stack.h, L = c.layer;
    this.cur = null;
    if (c.stroke && c.useBuffer) {
      c.stroke.finish(x, y);
      const rect = c.stroke.rect(W, H, 3 + (c.stroke.brush.wet ? c.stroke.size : 0));
      this._commitBuffer(c, rect, c.stroke.brush);
    } else if (c.stroke) { // smudge
      c.stroke.finish(x, y);
      const rect = c.stroke.rect(W, H, 2);
      if (rect) {
        const before = c.backup.getContext('2d').getImageData(rect.x, rect.y, rect.w, rect.h);
        this.history.push(pixelEntry(L, rect, before, 'Smudge'));
        this.stack.touch(true);
        this.hooks.onCommit && this.hooks.onCommit(L);
      }
    } else if (c.shape) {
      this._drawShape(shift, c);
      this._commitBuffer(c, c.shape.rect && c.shape.rect.w > 0 ? c.shape.rect : null, null);
    } else if (c.mv) {
      if (c.mv.dx || c.mv.dy) {
        const rect = { x: 0, y: 0, w: W, h: H };
        const before = c.backup.getContext('2d').getImageData(0, 0, W, H);
        this.history.push(pixelEntry(L, rect, before, 'Move'));
        this.stack.touch(true);
        this.hooks.onCommit && this.hooks.onCommit(L);
      }
    }
    this.hooks.render && this.hooks.render();
  }

  _commitBuffer(c, rect, brush) {
    const L = c.layer;
    if (!rect) { this.hooks.render && this.hooks.render(); return; }
    const before = L.ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
    if (brush && brush.wet) wetEdge(this.buf, rect, brush.wet, Math.max(2, c.stroke.size * 0.12));
    const ctx = L.ctx;
    ctx.save();
    ctx.globalAlpha = c.opacity;
    ctx.globalCompositeOperation = c.compMode === 'erase' ? 'destination-out' : c.compMode === 'atop' ? 'source-atop' : 'source-over';
    ctx.drawImage(this.buf, rect.x, rect.y, rect.w, rect.h, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
    this.bctx.globalAlpha = 1; this.bctx.globalCompositeOperation = 'source-over';
    this.bctx.clearRect(rect.x, rect.y, rect.w, rect.h);
    this.history.push(pixelEntry(L, rect, before, c.tool === 'eraser' ? 'Erase' : 'Paint'));
    this.stack.touch(true);
    this.hooks.onCommit && this.hooks.onCommit(L);
  }

  cancel() {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    const W = this.stack.w, H = this.stack.h;
    if (c.useBuffer) {
      const r = c.stroke ? c.stroke.rect(W, H, 4 + c.stroke.size) : (c.shape && c.shape.rect);
      this.bctx.globalAlpha = 1; this.bctx.globalCompositeOperation = 'source-over';
      if (r) this.bctx.clearRect(r.x, r.y, r.w, r.h); else this.bctx.clearRect(0, 0, W, H);
    }
    if (c.backup) {
      c.layer.ctx.save();
      c.layer.ctx.globalAlpha = 1; c.layer.ctx.globalCompositeOperation = 'source-over';
      c.layer.ctx.clearRect(0, 0, W, H);
      c.layer.ctx.drawImage(c.backup, 0, 0);
      c.layer.ctx.restore();
    }
    this.stack.touch(true);
    this.hooks.render && this.hooks.render();
  }

  // ---- one-shot tools
  pick(x, y) {
    if (x < 0 || y < 0 || x >= this.stack.w || y >= this.stack.h) return null;
    return this.stack.sampleAt(x, y);
  }

  fill(x, y, o) {
    const L = this.stack.activeLayer, w = this.stack.w, h = this.stack.h;
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const target = L.ctx.getImageData(0, 0, w, h);
    const orig = new ImageData(new Uint8ClampedArray(target.data), w, h);
    let sample = orig;
    if (o.sample === 'all') sample = this.stack.flatten().getContext('2d').getImageData(0, 0, w, h);
    const c = parseHex(o.color);
    const box = floodFill(target, sample, x, y, { r: c.r, g: c.g, b: c.b, a: Math.round(clamp(o.opacity, 0, 1) * 255) }, { tolerance: o.tolerance, expand: o.expand ?? 1 });
    if (!box) return false;
    L.ctx.putImageData(target, 0, 0, box.x, box.y, box.w, box.h);
    const rect = { x: box.x, y: box.y, w: box.w, h: box.h };
    this.history.push(pixelEntry(L, rect, sliceImageData(orig, rect), 'Fill'));
    this.stack.touch(true);
    this.hooks.onCommit && this.hooks.onCommit(L);
    this.hooks.render && this.hooks.render();
    return true;
  }
}
