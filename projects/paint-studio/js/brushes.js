// Brush presets, tip generation and procedural paper grain.
import { makeCanvas } from './layers.js';

export const PRESETS = {
  pencil:     { name: 'Pencil',     size: 5,  opacity: 1,    flow: 0.8,  hardness: 0.8,  spacing: 0.07, smoothing: 10, pressureSize: true,  pressureOpacity: true,  minSize: 0.4,  velocity: true, grain: 0.55, tilt: true },
  ink:        { name: 'Ink pen',    size: 9,  opacity: 1,    flow: 1,    hardness: 1,    spacing: 0.05, smoothing: 50, pressureSize: true,  pressureOpacity: false, minSize: 0.2,  velocity: true, taper: 2.5 },
  marker:     { name: 'Marker',     size: 26, opacity: 0.8,  flow: 1,    hardness: 0.92, spacing: 0.08, smoothing: 25, pressureSize: false, pressureOpacity: false, shape: { roundness: 0.42, angle: -0.7 } },
  airbrush:   { name: 'Airbrush',   size: 70, opacity: 1,    flow: 0.12, hardness: 0,    spacing: 0.1,  smoothing: 20, pressureSize: false, pressureOpacity: true,  airbrush: true },
  watercolor: { name: 'Watercolor', size: 46, opacity: 0.75, flow: 0.28, hardness: 0.35, spacing: 0.1,  smoothing: 30, pressureSize: true,  pressureOpacity: true,  minSize: 0.6, wet: 0.55, grain: 0.18 },
  charcoal:   { name: 'Charcoal',   size: 34, opacity: 1,    flow: 0.7,  hardness: 0.55, spacing: 0.12, smoothing: 12, pressureSize: true,  pressureOpacity: true,  minSize: 0.5, grain: 0.9, tilt: true },
  eraser:     { name: 'Eraser',     size: 30, opacity: 1,    flow: 1,    hardness: 0.85, spacing: 0.08, smoothing: 8,  pressureSize: true,  pressureOpacity: false, minSize: 0.4 },
  smudge:     { name: 'Smudge',     size: 40, opacity: 1,    flow: 0.55, hardness: 0.5,  spacing: 0.07, smoothing: 15, pressureSize: false, pressureOpacity: false },
};
export const PAINT_BRUSHES = ['pencil', 'ink', 'marker', 'airbrush', 'watercolor', 'charcoal'];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function parseHex(hex) {
  const h = String(hex || '#000').replace('#', '');
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  const n = parseInt(f.slice(0, 6), 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

// Pre-rendered, pre-coloured brush tip. Stamped (and scaled) per dab.
export function createTip(size, hardness, shape, rgb) {
  const diam = Math.max(1, Math.min(512, Math.ceil(size)));
  const T = diam + 2;
  const c = makeCanvas(T, T);
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(T, T);
  const d8 = id.data;
  const r = diam / 2, cx = T / 2, cy = T / 2;
  const inner = Math.max(0, Math.min(r * clamp(hardness, 0, 1), r - 0.75));
  const den = Math.max(r - inner, 0.75);
  const rd = shape ? shape.roundness : 1;
  const cos = shape ? Math.cos(shape.angle) : 1, sin = shape ? Math.sin(shape.angle) : 0;
  for (let y = 0; y < T; y++) {
    for (let x = 0; x < T; x++) {
      const px = x + 0.5 - cx, py = y + 0.5 - cy;
      let d;
      if (rd !== 1) { const rx = px * cos + py * sin, ry = -px * sin + py * cos; d = Math.hypot(rx, ry / rd); }
      else d = Math.hypot(px, py);
      let a = d <= inner ? 1 : (r - d) / den;
      a = a < 0 ? 0 : a > 1 ? 1 : a;
      a = a * a * (3 - 2 * a);
      const i = (y * T + x) * 4;
      d8[i] = rgb.r; d8[i + 1] = rgb.g; d8[i + 2] = rgb.b; d8[i + 3] = (a * 255 + 0.5) | 0;
    }
  }
  ctx.putImageData(id, 0, 0);
  return { canvas: c, diam, T };
}

// ---- Paper grain (world-anchored: sampled by stamp position) ----
const GN = 512;
let base = null;
function buildBase() {
  const fine = new Float32Array(GN * GN);
  for (let i = 0; i < fine.length; i++) fine[i] = Math.random();
  const S = 64, coarse = new Float32Array(S * S);
  for (let i = 0; i < coarse.length; i++) coarse[i] = Math.random();
  const blot = new Float32Array(GN * GN), k = GN / S;
  for (let y = 0; y < GN; y++) {
    const fy = y / k, y0 = Math.floor(fy) % S, y1 = (y0 + 1) % S, ty = fy - Math.floor(fy);
    for (let x = 0; x < GN; x++) {
      const fx = x / k, x0 = Math.floor(fx) % S, x1 = (x0 + 1) % S, tx = fx - Math.floor(fx);
      const a = coarse[y0 * S + x0] * (1 - tx) + coarse[y0 * S + x1] * tx;
      const b = coarse[y1 * S + x0] * (1 - tx) + coarse[y1 * S + x1] * tx;
      blot[y * GN + x] = a * (1 - ty) + b * ty;
    }
  }
  base = new Float32Array(GN * GN);
  for (let i = 0; i < base.length; i++) {
    const v = fine[i] * 0.62 + blot[i] * 0.38;
    const t = clamp((v - 0.36) / 0.34, 0, 1);
    base[i] = t * t * (3 - 2 * t);
  }
}
const grainCache = new Map();
export function getGrain(strength) {
  const key = Math.round(strength * 20);
  if (grainCache.has(key)) return grainCache.get(key);
  if (!base) buildBase();
  const s = key / 20;
  const c = makeCanvas(GN, GN), ctx = c.getContext('2d');
  const id = ctx.createImageData(GN, GN), d = id.data;
  for (let i = 0; i < base.length; i++) {
    const a = (1 - s) + s * base[i];
    d[i * 4 + 3] = (a * 255) | 0;
  }
  ctx.putImageData(id, 0, 0);
  const g = { canvas: c, size: GN };
  grainCache.set(key, g);
  return g;
}
