// Viewport: zoom / pan / rotate / flip, coordinate mapping, DPR-aware display canvas.

export class View {
  constructor(stage, canvas) {
    this.stage = stage; this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.docW = 1; this.docH = 1;
    this.zoom = 1; this.panX = 0; this.panY = 0; this.rot = 0; this.flip = false;
    this.dpr = 1;
    this.rect = { left: 0, top: 0, width: 1, height: 1 };
    this.drawContent = null; this.drawOverlay = null; this.onChange = null;
    this._raf = 0; this._fitted = false;
    const pc = document.createElement('canvas'); pc.width = pc.height = 16;
    const px = pc.getContext('2d');
    px.fillStyle = '#ffffff'; px.fillRect(0, 0, 16, 16);
    px.fillStyle = '#d9d6d0'; px.fillRect(0, 0, 8, 8); px.fillRect(8, 8, 8, 8);
    this.checker = this.ctx.createPattern(pc, 'repeat');
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(stage);
    this.resize();
  }
  setDoc(w, h) { this.docW = w; this.docH = h; }
  refreshRect() { this.rect = this.stage.getBoundingClientRect(); }
  resize() {
    this.refreshRect();
    const r = this.rect;
    if (r.width < 2 || r.height < 2) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.round(r.width * this.dpr), h = Math.round(r.height * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    if (!this._fitted) { this._fitted = true; this.fit(); }
    this.invalidate();
  }
  // Matrix mapping doc px -> stage css px.
  m() {
    const sx = this.zoom * (this.flip ? -1 : 1), sy = this.zoom;
    const cs = Math.cos(this.rot), sn = Math.sin(this.rot);
    const a = cs * sx, b = sn * sx, c = -sn * sy, d = cs * sy;
    const W = this.docW, H = this.docH;
    const e = this.rect.width / 2 + this.panX - (a * W / 2 + c * H / 2);
    const f = this.rect.height / 2 + this.panY - (b * W / 2 + d * H / 2);
    return { a, b, c, d, e, f };
  }
  toDoc(cx, cy) {
    const m = this.m(), x = cx - this.rect.left, y = cy - this.rect.top;
    const det = m.a * m.d - m.b * m.c;
    const dx = x - m.e, dy = y - m.f;
    return { x: (m.d * dx - m.c * dy) / det, y: (-m.b * dx + m.a * dy) / det };
  }
  toClient(x, y) {
    const m = this.m();
    return { x: m.a * x + m.c * y + m.e + this.rect.left, y: m.b * x + m.d * y + m.f + this.rect.top };
  }
  // Keep doc point under client position fixed while changing view params.
  _anchor(cx, cy, fn) {
    const d = this.toDoc(cx, cy);
    fn();
    const s = this.toClient(d.x, d.y);
    this.panX += cx - s.x; this.panY += cy - s.y;
    this._clampPan(); this._changed();
  }
  _clampPan() {
    const lim = Math.max(this.docW, this.docH) * this.zoom * 0.75 + Math.max(this.rect.width, this.rect.height) * 0.25;
    this.panX = Math.max(-lim, Math.min(lim, this.panX));
    this.panY = Math.max(-lim, Math.min(lim, this.panY));
  }
  _changed() { this.invalidate(); if (this.onChange) this.onChange(this); }
  setZoom(z, cx, cy) {
    z = Math.max(0.05, Math.min(48, z));
    if (cx === undefined) { cx = this.rect.left + this.rect.width / 2; cy = this.rect.top + this.rect.height / 2; }
    this._anchor(cx, cy, () => { this.zoom = z; });
  }
  zoomBy(f, cx, cy) { this.setZoom(this.zoom * f, cx, cy); }
  panBy(dx, dy) { this.panX += dx; this.panY += dy; this._clampPan(); this._changed(); }
  rotateBy(da, cx, cy) {
    if (cx === undefined) { cx = this.rect.left + this.rect.width / 2; cy = this.rect.top + this.rect.height / 2; }
    this._anchor(cx, cy, () => { this.rot += this.flip ? -da : da; });
  }
  setRotation(r) { this.rot = r; this._changed(); }
  resetRotation() { this.rot = 0; this._changed(); }
  toggleFlip() {
    const cx = this.rect.left + this.rect.width / 2, cy = this.rect.top + this.rect.height / 2;
    this._anchor(cx, cy, () => { this.flip = !this.flip; this.rot = -this.rot; });
  }
  fit(pad) {
    const r = this.rect;
    if (pad === undefined) pad = r.width < 600 ? 14 : 48;
    const z = Math.min((r.width - pad * 2) / this.docW, (r.height - pad * 2) / this.docH);
    this.zoom = Math.max(0.05, Math.min(48, z));
    this.panX = 0; this.panY = 0; this.rot = 0;
    this._changed();
  }
  actualSize() { this.setZoom(1 / this.dpr * this.dpr); }
  invalidate() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => this.render());
  }
  render() {
    this._raf = 0;
    const ctx = this.ctx, dpr = this.dpr, W = this.docW, H = this.docH;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const m = this.m();
    ctx.setTransform(dpr * m.a, dpr * m.b, dpr * m.c, dpr * m.d, dpr * m.e, dpr * m.f);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30 * dpr; ctx.shadowOffsetY = 8 * dpr;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.checker;
    ctx.fillRect(0, 0, this.rect.width, this.rect.height);
    ctx.restore();
    ctx.setTransform(dpr * m.a, dpr * m.b, dpr * m.c, dpr * m.d, dpr * m.e, dpr * m.f);
    ctx.imageSmoothingEnabled = this.zoom < 2.5;
    ctx.imageSmoothingQuality = 'high';
    if (this.drawContent) this.drawContent(ctx);
    if (this.drawOverlay) this.drawOverlay(ctx, this);
  }
}
