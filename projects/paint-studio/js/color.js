// Color math, HSV picker widget and swatch palette for Paint Studio.
// Vanilla ES module, no dependencies. Styles live in css/color.css (cp-/sw- classes).

const DEFAULT_COLOR = '#1e1e1e';
const SV_MAX_HEIGHT = 260;
const HUE_BAR_HEIGHT = 18;
const RECENT_KEY = 'ps.recent';
const RECENT_MAX = 16;

// 24 curated colors: neutrals, earth tones, saturated primaries/secondaries, skin tones.
const PALETTE = [
  // ink and neutrals
  '#1e1e1e', '#4a4540', '#8a837a', '#c9c2b6', '#eef0f3', '#6b7480',
  // earth tones
  '#8b5a2b', '#c9962e', '#a0522d', '#6b7a3a', '#b4553b',
  // saturated primaries and secondaries
  '#e0242b', '#f07f1a', '#f5d412', '#2fa84f', '#14a3a0', '#2563eb', '#4b3fb8', '#8e3fb8', '#d6337e',
  // skin tones
  '#fbe3cf', '#f0c09a', '#d69a6e', '#9b6244',
];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

// ---------- pure color math ----------

// h 0..360, s and v 0..1 -> {r,g,b} integers 0..255
export function hsvToRgb(h, s, v) {
  const hue = (((Number(h) || 0) % 360) + 360) % 360;
  const sat = clamp(Number(s) || 0, 0, 1);
  const val = clamp(Number(v) || 0, 0, 1);
  const c = val * sat;
  const hp = hue / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const m = val - c;
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

// r,g,b 0..255 -> {h 0..360, s 0..1, v 0..1}. Hue is 0 for achromatic colors.
export function rgbToHsv(r, g, b) {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

// {r,g,b} -> '#rrggbb' (lowercase)
export function rgbToHex({ r, g, b }) {
  const part = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return '#' + part(r) + part(g) + part(b);
}

// '#rgb' or '#rrggbb' (leading # optional) -> {r,g,b} or null when invalid
export function hexToRgb(hex) {
  if (typeof hex !== 'string') return null;
  let s = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(s)) return null;
  return {
    r: parseInt(s.slice(0, 2), 16),
    g: parseInt(s.slice(2, 4), 16),
    b: parseInt(s.slice(4, 6), 16),
  };
}

// ---------- ColorPicker ----------

export class ColorPicker {
  constructor(container, { color = DEFAULT_COLOR, onChange } = {}) {
    this._container = container;
    this._onChange = typeof onChange === 'function' ? onChange : null;

    // Internal HSV state. Hue is kept here so it survives s or v reaching 0.
    const rgb = hexToRgb(color) || hexToRgb(DEFAULT_COLOR);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    this._h = hsv.h;
    this._s = hsv.s;
    this._v = hsv.v;

    this._drag = null; // { kind: 'sv' | 'hue', id: pointerId }
    this._w = 0;       // CSS width of the widget
    this._svH = 0;     // CSS height of the SV square
    this._dpr = 0;

    this._root = el('div', 'cp-root');

    this._sv = el('canvas', 'cp-sv');
    this._sv.setAttribute('aria-label', 'Saturation and brightness');
    this._hue = el('canvas', 'cp-hue');
    this._hue.setAttribute('aria-label', 'Hue');

    const row = el('div', 'cp-row');
    this._preview = el('span', 'cp-preview');
    this._preview.setAttribute('aria-hidden', 'true');
    this._hex = el('input', 'cp-hex');
    this._hex.type = 'text';
    this._hex.maxLength = 7;
    this._hex.spellcheck = false;
    this._hex.autocomplete = 'off';
    this._hex.setAttribute('aria-label', 'Hex color');
    row.append(this._preview, this._hex);

    this._root.append(this._sv, this._hue, row);
    container.append(this._root);

    for (const canvas of [this._sv, this._hue]) {
      canvas.style.touchAction = 'none';
      canvas.addEventListener('pointerdown', (e) => this._start(e));
      canvas.addEventListener('pointermove', (e) => this._move(e));
      canvas.addEventListener('pointerup', (e) => this._end(e));
      canvas.addEventListener('pointercancel', (e) => this._end(e));
      canvas.addEventListener('lostpointercapture', (e) => this._end(e));
    }

    this._hex.addEventListener('change', () => this._commitHex());
    this._hex.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._commitHex();
      } else if (e.key === 'Escape') {
        this._updateOutput();
        this._hex.blur();
      }
    });
    this._hex.addEventListener('blur', () => this._updateOutput());

    this._ro = null;
    this._onWinResize = () => this._layout();
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._layout());
      this._ro.observe(this._root);
    } else {
      window.addEventListener('resize', this._onWinResize);
    }

    this._layout();
  }

  setColor(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return;
    this._setFromRgb(rgb);
    this._sync(false);
  }

  getColor() {
    const { r, g, b } = hsvToRgb(this._h, this._s, this._v);
    return rgbToHex({ r, g, b });
  }

  destroy() {
    if (this._ro) this._ro.disconnect();
    else window.removeEventListener('resize', this._onWinResize);
    this._root.remove();
  }

  // ----- internals -----

  _setFromRgb({ r, g, b }) {
    const hsv = rgbToHsv(r, g, b);
    this._s = hsv.s;
    this._v = hsv.v;
    // Keep the current hue for greys and blacks, where RGB has no hue.
    if (hsv.s > 0 && hsv.v > 0) this._h = hsv.h;
  }

  _commitHex() {
    const rgb = hexToRgb(this._hex.value);
    if (!rgb) {
      this._updateOutput();
      return;
    }
    this._setFromRgb(rgb);
    this._sync(true);
  }

  _start(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const kind = e.currentTarget === this._sv ? 'sv' : 'hue';
    this._drag = { kind, id: e.pointerId };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) { /* capture unsupported; drag still works inside the canvas */ }
    this._pick(e);
  }

  _move(e) {
    if (!this._drag || e.pointerId !== this._drag.id) return;
    this._pick(e);
  }

  _end(e) {
    if (!this._drag || e.pointerId !== this._drag.id) return;
    const canvas = this._drag.kind === 'sv' ? this._sv : this._hue;
    this._drag = null;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch (_) { /* ignore */ }
  }

  _pick(e) {
    const kind = this._drag.kind;
    const canvas = kind === 'sv' ? this._sv : this._hue;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    if (kind === 'sv') {
      const y = clamp((e.clientY - rect.top) / rect.height, 0, 1);
      this._s = x;
      this._v = 1 - y;
    } else {
      this._h = Math.min(x * 360, 359.99);
    }
    this._sync(true);
  }

  _layout() {
    const width = Math.floor(this._root.clientWidth || 0);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const svH = Math.min(width, SV_MAX_HEIGHT);
    if (width && (width !== this._w || svH !== this._svH || dpr !== this._dpr)) {
      this._w = width;
      this._svH = svH;
      this._dpr = dpr;
      sizeCanvas(this._sv, width, svH, dpr);
      sizeCanvas(this._hue, width, HUE_BAR_HEIGHT, dpr);
    }
    this._sync(false);
  }

  _sync(fire) {
    this._drawSv();
    this._drawHue();
    this._updateOutput();
    if (fire && this._onChange) this._onChange(this.getColor());
  }

  _updateOutput() {
    const hex = this.getColor();
    this._preview.style.background = hex;
    if (this._hex !== document.activeElement) this._hex.value = hex;
  }

  _drawSv() {
    if (!this._w) return;
    const ctx = this._sv.getContext('2d');
    const w = this._w;
    const h = this._svH;
    const hueRgb = hsvToRgb(this._h, 1, 1);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = rgbToHex(hueRgb);
    ctx.fillRect(0, 0, w, h);

    let grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Ring marker
    const mx = this._s * w;
    const my = (1 - this._v) * h;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.arc(mx, my, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mx, my, 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  _drawHue() {
    if (!this._w) return;
    const ctx = this._hue.getContext('2d');
    const w = this._w;
    const h = HUE_BAR_HEIGHT;
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 6; i++) {
      grad.addColorStop(i / 6, rgbToHex(hsvToRgb(i * 60, 1, 1)));
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Vertical bar marker
    const mx = (this._h / 360) * w;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mx - 2, 0, 4, h);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeRect(mx - 2.5, -0.5, 5, h + 1);
  }
}

function sizeCanvas(canvas, width, height, dpr) {
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
}

// ---------- Swatches ----------

function normalizeHex(hex) {
  const rgb = hexToRgb(hex);
  return rgb ? rgbToHex(rgb) : null;
}

function loadRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY));
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      const hex = normalizeHex(item);
      if (hex && !out.includes(hex)) out.push(hex);
      if (out.length >= RECENT_MAX) break;
    }
    return out;
  } catch (_) {
    return [];
  }
}

function saveRecent(list) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch (_) { /* storage unavailable or full; keep in memory only */ }
}

export class Swatches {
  constructor(container, { onPick } = {}) {
    this._onPick = typeof onPick === 'function' ? onPick : null;
    this._recent = loadRecent();

    this._root = el('div', 'sw-root');

    const paletteLabel = el('div', 'sw-label');
    paletteLabel.textContent = 'Palette';
    this._grid = el('div', 'sw-grid');
    this._grid.setAttribute('role', 'group');
    this._grid.setAttribute('aria-label', 'Palette');
    for (const hex of PALETTE) this._grid.append(this._makeSwatch(hex));

    const recentLabel = el('div', 'sw-label');
    recentLabel.textContent = 'Recent';
    this._recentRow = el('div', 'sw-recent');
    this._recentRow.setAttribute('role', 'group');
    this._recentRow.setAttribute('aria-label', 'Recent colors');

    this._root.append(paletteLabel, this._grid, recentLabel, this._recentRow);
    container.append(this._root);

    this._root.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('button.sw-swatch') : null;
      if (!btn || !this._root.contains(btn)) return;
      this._pick(btn.dataset.hex);
    });

    this._renderRecent();
  }

  addRecent(hex) {
    const norm = normalizeHex(hex);
    if (!norm) return;
    this._recent = [norm, ...this._recent.filter((c) => c !== norm)].slice(0, RECENT_MAX);
    saveRecent(this._recent);
    this._renderRecent();
  }

  _pick(hex) {
    // Picking a swatch also records it as recent; addRecent is idempotent.
    this.addRecent(hex);
    if (this._onPick) this._onPick(hex);
  }

  _makeSwatch(hex) {
    const btn = el('button', 'sw-swatch');
    btn.type = 'button';
    btn.dataset.hex = hex;
    btn.style.background = hex;
    btn.setAttribute('aria-label', 'Color ' + hex);
    btn.title = hex;
    return btn;
  }

  _renderRecent() {
    this._recentRow.textContent = '';
    if (!this._recent.length) {
      const empty = el('span', 'sw-empty');
      empty.textContent = 'No recent colors yet';
      this._recentRow.append(empty);
      return;
    }
    for (const hex of this._recent) this._recentRow.append(this._makeSwatch(hex));
  }
}
