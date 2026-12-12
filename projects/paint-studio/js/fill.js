// Scanline flood fill for Paint Studio.
// Non-recursive: uses an explicit stack, so large canvases never overflow the call stack.

const MAX_RGBA_DIST = Math.sqrt(4 * 255 * 255); // 510, the largest RGBA Euclidean distance

/**
 * Flood fill imageData in place, starting at (x, y).
 * Region membership is decided by comparing pixels in `sample` against the start pixel's color in `sample`.
 * Only imageData is written.
 *
 * @param {ImageData} imageData target RGBA buffer (only .width, .height, .data are used)
 * @param {ImageData} sample same-size RGBA buffer to compare against (layer or composite)
 * @param {number} x start column (integer)
 * @param {number} y start row (integer)
 * @param {{r:number,g:number,b:number,a?:number}} fill color 0..255 (a defaults to 255)
 * @param {{tolerance?:number, expand?:number}} [opts] tolerance 0..100 (percent of max RGBA distance),
 *        expand: dilate the mask by this many px (8-neighbour) before painting
 * @returns {{x:number,y:number,w:number,h:number}|null} bounding box of changed pixels, or null if nothing changed
 */
export function floodFill(imageData, sample, x, y, fill, { tolerance = 20, expand = 1 } = {}) {
  if (!imageData || !imageData.data || !fill) return null;

  const W = imageData.width | 0;
  const H = imageData.height | 0;
  const D = imageData.data;
  const S = (sample && sample.data) || D;

  const sx = Math.floor(x);
  const sy = Math.floor(y);
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || sx < 0 || sy < 0 || sx >= W || sy >= H) return null;
  if (W <= 0 || H <= 0) return null;

  const tol = Math.min(100, Math.max(0, Number(tolerance) || 0));
  const exp = Math.max(0, Math.floor(Number(expand) || 0));
  const thr = (tol / 100) * MAX_RGBA_DIST;
  const thr2 = thr * thr;

  const si = (sy * W + sx) * 4;
  const sr = S[si], sg = S[si + 1], sb = S[si + 2], sa = S[si + 3];

  // 1 = pixel belongs to the filled region (visited during the scan).
  const mask = new Uint8Array(W * H);

  // Pixel index p = row * W + col. Matches the start color within tolerance.
  const matches = (p) => {
    const i = p * 4;
    const dr = S[i] - sr, dg = S[i + 1] - sg, db = S[i + 2] - sb, da = S[i + 3] - sa;
    return dr * dr + dg * dg + db * db + da * da <= thr2;
  };

  let minX = W, minY = H, maxX = -1, maxY = -1;
  const stack = [sy * W + sx];

  while (stack.length) {
    const p = stack.pop();
    if (mask[p] || !matches(p)) continue;

    const py = (p / W) | 0;
    const row = py * W;
    const px = p - row;

    // Extend the span left and right.
    let l = px;
    while (l > 0 && !mask[row + l - 1] && matches(row + l - 1)) l--;
    let r = px;
    while (r < W - 1 && !mask[row + r + 1] && matches(row + r + 1)) r++;

    for (let k = l; k <= r; k++) mask[row + k] = 1;
    if (l < minX) minX = l;
    if (r > maxX) maxX = r;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;

    // Seed one pixel per matching run in the rows above and below.
    if (py > 0) scanRow(row - W, l, r);
    if (py < H - 1) scanRow(row + W, l, r);
  }

  function scanRow(base, l, r) {
    let inRun = false;
    for (let k = l; k <= r; k++) {
      const q = base + k;
      if (!mask[q] && matches(q)) {
        if (!inRun) { stack.push(q); inRun = true; }
      } else {
        inRun = false;
      }
    }
  }

  // Optional dilation, limited to the mask bounding box grown by `exp`.
  const rx0 = Math.max(0, minX - exp);
  const rx1 = Math.min(W - 1, maxX + exp);
  const ry0 = Math.max(0, minY - exp);
  const ry1 = Math.min(H - 1, maxY + exp);
  const rw = rx1 - rx0 + 1;
  const rh = ry1 - ry0 + 1;

  let region = new Uint8Array(rw * rh);
  for (let yy = 0; yy < rh; yy++) {
    const src = (ry0 + yy) * W + rx0;
    region.set(mask.subarray(src, src + rw), yy * rw);
  }

  for (let it = 0; it < exp; it++) {
    const next = region.slice();
    for (let yy = 0; yy < rh; yy++) {
      for (let xx = 0; xx < rw; xx++) {
        if (!region[yy * rw + xx]) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = yy + dy;
          if (ny < 0 || ny >= rh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = xx + dx;
            if (nx < 0 || nx >= rw) continue;
            next[ny * rw + nx] = 1;
          }
        }
      }
    }
    region = next;
  }

  // Paint the fill color, source-over blended (overwrite when fill is opaque).
  const fr = fill.r | 0, fg = fill.g | 0, fb = fill.b | 0;
  const fa = fill.a === undefined ? 255 : Math.min(255, Math.max(0, fill.a | 0));
  const opaque = fa >= 255;
  const a = fa / 255;

  let cMinX = W, cMinY = H, cMaxX = -1, cMaxY = -1;
  for (let yy = 0; yy < rh; yy++) {
    const gy = ry0 + yy;
    for (let xx = 0; xx < rw; xx++) {
      if (!region[yy * rw + xx]) continue;
      const gx = rx0 + xx;
      const i = (gy * W + gx) * 4;
      let changed = false;

      if (opaque) {
        if (D[i] !== fr || D[i + 1] !== fg || D[i + 2] !== fb || D[i + 3] !== 255) {
          D[i] = fr; D[i + 1] = fg; D[i + 2] = fb; D[i + 3] = 255;
          changed = true;
        }
      } else if (fa > 0) {
        const da = D[i + 3] / 255;
        const outA = a + da * (1 - a);
        if (outA > 0) {
          const k = da * (1 - a);
          const nr = (fr * a + D[i] * k) / outA;
          const ng = (fg * a + D[i + 1] * k) / outA;
          const nb = (fb * a + D[i + 2] * k) / outA;
          const na = outA * 255;
          // Uint8ClampedArray rounds and clamps on assignment.
          if (D[i] !== nr || D[i + 1] !== ng || D[i + 2] !== nb || D[i + 3] !== na) {
            D[i] = nr; D[i + 1] = ng; D[i + 2] = nb; D[i + 3] = na;
            changed = true;
          }
        }
      }

      if (changed) {
        if (gx < cMinX) cMinX = gx;
        if (gx > cMaxX) cMaxX = gx;
        if (gy < cMinY) cMinY = gy;
        if (gy > cMaxY) cMaxY = gy;
      }
    }
  }

  if (cMaxX < 0) return null;
  return { x: cMinX, y: cMinY, w: cMaxX - cMinX + 1, h: cMaxY - cMinY + 1 };
}
