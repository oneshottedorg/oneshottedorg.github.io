// Layer stack: one canvas per layer, composited with blend modes.

export const BLEND_MODES = [
  ['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'],
  ['darken', 'Darken'], ['lighten', 'Lighten'], ['color-dodge', 'Color Dodge'], ['color-burn', 'Color Burn'],
  ['hard-light', 'Hard Light'], ['soft-light', 'Soft Light'], ['difference', 'Difference'],
  ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Color'], ['luminosity', 'Luminosity'],
];

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
export function cloneCanvas(src) {
  const c = makeCanvas(src.width, src.height);
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

let uid = 1;
export class Layer {
  constructor(w, h, name = 'Layer') {
    this.id = uid++;
    this.name = name;
    this.opacity = 1;
    this.blend = 'normal';
    this.visible = true;
    this.alphaLock = false;
    this.canvas = makeCanvas(w, h);
    this.ctx = this.canvas.getContext('2d');
  }
}

export class LayerStack {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.layers = [];
    this.active = 0;
    this.rev = 0;        // any change
    this.belowRev = 0;   // change that invalidates the cached lower layers
    this.scratch = makeCanvas(w, h); this.sctx = this.scratch.getContext('2d');
    this.below = makeCanvas(w, h); this.bctx = this.below.getContext('2d');
    this.belowKey = '';
    this.mini = makeCanvas(1, 1); this.mctx = this.mini.getContext('2d', { willReadFrequently: true });
  }
  get activeLayer() { return this.layers[this.active]; }
  touch(activeOnly = false) { this.rev++; if (!activeOnly) this.belowRev++; }
  createLayer(name) { return new Layer(this.w, this.h, name || `Layer ${this.layers.length + 1}`); }
  insert(layer, index) {
    index = Math.max(0, Math.min(this.layers.length, index));
    this.layers.splice(index, 0, layer);
    this.touch();
    return index;
  }
  remove(layer) {
    const i = this.layers.indexOf(layer);
    if (i < 0) return -1;
    this.layers.splice(i, 1);
    this.touch();
    return i;
  }
  setActive(i) { this.active = Math.max(0, Math.min(this.layers.length - 1, i)); this.touch(); }
  move(from, to) {
    if (from === to || from < 0 || to < 0 || from >= this.layers.length || to >= this.layers.length) return false;
    const [l] = this.layers.splice(from, 1);
    this.layers.splice(to, 0, l);
    this.touch();
    return true;
  }

  _draw(ctx, l, overlay) {
    if (!l.visible || l.opacity <= 0) return;
    let src = l.canvas;
    if (overlay && overlay.layer === l && overlay.mode === 'normal' && l.blend === 'normal' && l.opacity === 1) {
      // fast path: plain source-over stack, no scratch copy needed
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(l.canvas, 0, 0);
      ctx.globalAlpha = overlay.opacity;
      ctx.drawImage(overlay.buffer, 0, 0);
      ctx.globalAlpha = 1;
      return;
    }
    if (overlay && overlay.layer === l) {
      const s = this.sctx;
      s.globalCompositeOperation = 'source-over'; s.globalAlpha = 1;
      s.clearRect(0, 0, this.w, this.h);
      s.drawImage(l.canvas, 0, 0);
      s.globalAlpha = overlay.opacity;
      s.globalCompositeOperation = overlay.mode === 'erase' ? 'destination-out' : overlay.mode === 'atop' ? 'source-atop' : 'source-over';
      s.drawImage(overlay.buffer, 0, 0);
      s.globalAlpha = 1; s.globalCompositeOperation = 'source-over';
      src = this.scratch;
    }
    ctx.globalAlpha = l.opacity;
    ctx.globalCompositeOperation = l.blend === 'normal' ? 'source-over' : l.blend;
    ctx.drawImage(src, 0, 0);
  }

  // Draw the whole stack (isolated, transparent base) onto ctx (doc space).
  composite(ctx, overlay = null) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, this.w, this.h);
    const ai = overlay ? this.layers.indexOf(overlay.layer) : -1;
    let start = 0;
    if (ai > 0) {
      const key = this.belowRev + ':' + ai;
      if (key !== this.belowKey) {
        this.bctx.globalAlpha = 1; this.bctx.globalCompositeOperation = 'source-over';
        this.bctx.clearRect(0, 0, this.w, this.h);
        for (let i = 0; i < ai; i++) this._draw(this.bctx, this.layers[i], null);
        this.bctx.globalAlpha = 1; this.bctx.globalCompositeOperation = 'source-over';
        this.belowKey = key;
      }
      ctx.drawImage(this.below, 0, 0);
      start = ai;
    }
    for (let i = start; i < this.layers.length; i++) this._draw(ctx, this.layers[i], overlay);
    ctx.restore();
  }

  flatten(bg = null) {
    const c = makeCanvas(this.w, this.h), ctx = c.getContext('2d');
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, this.w, this.h); }
    const t = makeCanvas(this.w, this.h);
    this.composite(t.getContext('2d'), null);
    ctx.drawImage(t, 0, 0);
    return c;
  }

  sampleAt(x, y) {
    x = Math.floor(x); y = Math.floor(y);
    const m = this.mctx;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalAlpha = 1; m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, 1, 1);
    for (const l of this.layers) {
      if (!l.visible || l.opacity <= 0) continue;
      m.globalAlpha = l.opacity;
      m.globalCompositeOperation = l.blend === 'normal' ? 'source-over' : l.blend;
      m.drawImage(l.canvas, -x, -y);
    }
    m.globalAlpha = 1; m.globalCompositeOperation = 'source-over';
    const d = m.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] };
  }

  // Merge layer i into the one below. Returns the removed layer.
  mergeDown(i) {
    const upper = this.layers[i], lower = this.layers[i - 1];
    if (!upper || !lower) return null;
    const c = lower.ctx;
    c.save();
    if (upper.visible) {
      c.globalAlpha = upper.opacity;
      c.globalCompositeOperation = upper.blend === 'normal' ? 'source-over' : upper.blend;
      c.drawImage(upper.canvas, 0, 0);
    }
    c.restore();
    this.layers.splice(i, 1);
    this.touch();
    return upper;
  }

  drawThumb(layer, canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const s = Math.min(canvas.width / this.w, canvas.height / this.h);
    const w = this.w * s, h = this.h * s;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(layer.canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  }
}
