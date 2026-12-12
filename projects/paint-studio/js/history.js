// Undo/redo. Each entry is {undo, redo, bytes, label}. Pixel entries use dirty-rect swap snapshots.

export function pixelEntry(layer, rect, data, label = 'Paint') {
  let held = data;
  const swap = () => {
    const cur = layer.ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
    layer.ctx.putImageData(held, rect.x, rect.y);
    held = cur;
  };
  return { label, bytes: rect.w * rect.h * 4, undo: swap, redo: swap };
}

export class History {
  constructor({ max = 100, budget = 320 * 1024 * 1024 } = {}) {
    this.max = max; this.budget = budget;
    this.undos = []; this.redos = [];
    this.onChange = null; this.onApply = null;
  }
  get canUndo() { return this.undos.length > 0; }
  get canRedo() { return this.redos.length > 0; }
  clear() { this.undos = []; this.redos = []; this._c(); }
  push(e) {
    e.bytes = e.bytes || 0;
    this.undos.push(e);
    this.redos = [];
    let total = this.undos.reduce((s, x) => s + x.bytes, 0);
    while (this.undos.length > 1 && (this.undos.length > this.max || total > this.budget)) {
      total -= this.undos.shift().bytes;
    }
    this._c();
  }
  undo() {
    const e = this.undos.pop();
    if (!e) return false;
    e.undo(); this.redos.push(e);
    if (this.onApply) this.onApply(e);
    this._c();
    return true;
  }
  redo() {
    const e = this.redos.pop();
    if (!e) return false;
    e.redo(); this.undos.push(e);
    if (this.onApply) this.onApply(e);
    this._c();
    return true;
  }
  _c() { if (this.onChange) this.onChange(this); }
}
