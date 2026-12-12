# Paint Studio — build spec (orchestrator-authored)

Static, dependency-free, vanilla ES modules. Folder: `projects/paint-studio/`. Served at a subpath, so ALL paths relative. No build step. Must run on GitHub Pages, desktop + mobile, no console errors.

## Files and owners
| File | Owner | Purpose |
|---|---|---|
| `index.html`, `css/app.css` | Sonnet | Shell, layout, toolbar, panels, design |
| `js/main.js` | Sonnet | Wiring, state, shortcuts, UI |
| `js/engine.js` | Sonnet | Brush engine, stroke buffer, stabilizer, tools |
| `js/layers.js` | Sonnet | Layer stack, compositing, blend modes |
| `js/history.js` | Sonnet | Undo/redo (dirty-rect snapshots) |
| `js/view.js` | Sonnet | Zoom/pan/rotate/flip, pinch gestures, coordinate mapping |
| `js/color.js` | Haiku | Color math + HSV picker widget |
| `js/fill.js` | Haiku | Scanline flood fill |
| `js/io.js` | Haiku | PNG/JPEG export, IndexedDB project save/load, localStorage prefs |

## Module contracts (Haiku modules — exact exports)

### js/color.js
```js
export function hsvToRgb(h, s, v)        // h 0..360, s,v 0..1 -> {r,g,b} 0..255 ints
export function rgbToHsv(r, g, b)        // -> {h,s,v}
export function rgbToHex({r,g,b})        // -> '#rrggbb'
export function hexToRgb(hex)            // accepts '#rgb' or '#rrggbb' -> {r,g,b} | null
export class ColorPicker {
  constructor(container, { color = '#1e1e1e', onChange })  // renders into container (HTMLElement)
  // UI: SV square (canvas) + hue slider/ring (canvas) + hex input + alpha-free.
  // Pointer-driven (pointer events, setPointerCapture, touch-action:none), works on touch.
  // Canvases sized for devicePixelRatio. Size adapts to container width (ResizeObserver).
  setColor(hex)          // updates UI without firing onChange
  getColor()             // -> '#rrggbb'
  // onChange(hex) fires during drag and on hex input commit.
}
export class Swatches {
  constructor(container, { onPick })   // renders a default 24-color curated palette + "recent" row (max 16)
  addRecent(hex)                        // dedupe, move to front, persist to localStorage key 'ps.recent' (try/catch)
}
```
Styling: use only CSS classes prefixed `cp-` and `sw-`; put their CSS in `css/color.css`. Use CSS variables `--ink`, `--panel`, `--line`, `--accent` (defined by app.css) with fallbacks.

### js/fill.js
```js
// imageData: ImageData of target layer (RGBA). sample: ImageData to compare against (same size; layer or composite).
// x,y integer start. fill: {r,g,b,a} 0..255. tolerance 0..100 (percent of max RGBA distance).
// Returns {x,y,w,h} bounding box of changed pixels, or null if nothing changed.
// Writes in place into imageData. Non-recursive scanline with explicit stack. Uses a Uint8Array visited mask.
// Option expand (int px, default 1): dilate the filled mask by N px before painting, to cover anti-aliased edges.
export function floodFill(imageData, sample, x, y, fill, { tolerance = 20, expand = 1 } = {})
```
Must handle 4096x4096 without stack overflow; target <100ms for 1920x1080.

### js/io.js
```js
export async function exportImage(canvas, { type = 'image/png', quality = 0.92, filename = 'painting.png' })
   // toBlob -> object URL -> <a download> click -> revoke. Fallback to toDataURL if toBlob null.
export async function saveProject(project)   // IndexedDB db 'paint-studio', store 'projects', key 'autosave'.
   // project = { width, height, layers: [{name, opacity, blend, visible, locked, blob: Blob(PNG)}], updated: Date.now() }
export async function loadProject()          // -> project | null
export async function clearProject()
export function loadPrefs()                  // localStorage 'ps.prefs' -> object ({} on failure)
export function savePrefs(obj)               // try/catch
export async function canvasToBlob(canvas)   // PNG blob helper
export async function blobToImage(blob)      // -> HTMLImageElement or ImageBitmap (createImageBitmap if available)
```
All storage calls wrapped in try/catch; never throw on private mode — resolve null/false.

## Feature set (Sonnet, core)
Brushes (presets, each a param set over one stamp engine): Pencil (hard, small, pressure size), Ink pen (smooth, pressure size, tapered), Marker (flat-ish, no overlap buildup), Soft airbrush (builds while held still), Watercolor (low flow, wet-edge darkening on composite of stroke buffer), Charcoal/chalk (textured grain tip, procedural noise), Smudge (samples layer, drags color), Eraser (uses brush engine with destination-out).
Brush params: size 1–300, opacity, flow, hardness, spacing, smoothing (stabilizer 0–100, lazy-radius + EMA), pressure → size / opacity toggles. Live brush preview stroke in panel. Brush cursor outline at real size.
Input: Pointer Events, getCoalescedEvents fallback, pen pressure + tilt; mouse/touch simulated pressure from velocity (optional). Palm rejection: ignore touch while pen active.
Stroke buffer: active stroke drawn to an overlay canvas, composited onto layer on pointerup at stroke opacity (no overlap buildup).
Tools: Brush, Eraser, Smudge, Fill (uses fill.js, tolerance slider, sample layer/all), Eyedropper (alt-hold also), Shapes (line, rect, ellipse, filled/outline, with shift constraint), Move layer (drag offset), Hand (pan).
Symmetry: off / vertical / horizontal / quad / radial N (3–12), with guide overlay.
Layers: add, delete, duplicate, reorder (drag or up/down), rename (dblclick), visibility, lock alpha, opacity, blend mode (normal, multiply, screen, overlay, darken, lighten, color-dodge, color-burn, hard-light, soft-light, difference, hue, saturation, color, luminosity), merge down, clear. Thumbnails.
History: undo/redo ≥50 steps with dirty-rect ImageData snapshots per layer; layer structural ops also undoable. Buttons + Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y.
View: zoom (wheel, ctrl+wheel, pinch, buttons, fit), pan (space-drag, middle-drag, two-finger), rotate canvas (R-drag or slider, reset), flip view horizontal. Checkerboard behind transparent canvas.
Canvas: new canvas dialog with presets (screen size, 1920×1080, 2048² square, A4 portrait at 150dpi, custom), background white/transparent/color. Resize not required.
Import image as new layer (file input + drag-drop + paste).
Export: PNG (transparent or flattened), JPEG; filename. Autosave to IndexedDB (debounced) + restore on load with "restored" toast.
Shortcuts: B brush, E eraser, S smudge, G fill, I eyedropper, U shapes, V move, H hand, [ ] size, Shift+[ ] opacity, X swap fg/bg colors, Ctrl+Z/Y, Ctrl+S export, 0 fit, +/- zoom, Space pan, Tab hide UI, ? shortcuts dialog.
Colors: primary/secondary swatches with swap, picker (color.js), swatches + recent (color.js).
Mobile: collapsible panels as bottom sheets, large hit targets, toolbar scrolls horizontally, two-finger pan/zoom, two-finger tap undo, three-finger tap redo.
Design: deliberate studio aesthetic — warm dark UI (charcoal panels, paper-white canvas), one accent color, compact icon toolbar with inline SVG icons + tooltips, not generic. Respect prefers-reduced-motion.
