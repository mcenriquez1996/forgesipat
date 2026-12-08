/**
 * threshold.js
 * Adaptive threshold via an integral image, so lighting gradients across a
 * classroom desk do not turn one side of the sheet black.
 */

/**
 * @param {{data: Uint8Array, w: number, h: number}} g
 * @returns {Float64Array} integral image, (w+1) by (h+1)
 */
export function integral(g) {
  const { data, w, h } = g;
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      rowSum += data[y * w + x];
      I[(y + 1) * (w + 1) + (x + 1)] = I[y * (w + 1) + (x + 1)] + rowSum;
    }
  }
  return I;
}

/** Mean of the rectangle [x0,x1) by [y0,y1) from an integral image. */
export function boxMean(I, W, x0, y0, x1, y1) {
  const s = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1]
          - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];
  const n = (x1 - x0) * (y1 - y0);
  return n > 0 ? s / n : 0;
}

/**
 * Local mean threshold. A pixel is INK when it is at least `delta` darker
 * than the mean of its neighbourhood.
 *
 * @param {{data: Uint8Array, w: number, h: number}} g
 * @param {object} [opts]
 * @param {number} [opts.window] neighbourhood side in pixels, odd-ish
 * @param {number} [opts.delta]  how much darker than local mean counts as ink
 * @returns {Uint8Array} 1 for ink, 0 for paper
 */
export function adaptiveThreshold(g, { window = 0, delta = 12 } = {}) {
  const { data, w, h } = g;
  const win = window || Math.max(15, (Math.min(w, h) / 24) | 0);
  const r = Math.max(3, win >> 1);
  const I = integral(g);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = boxMean(I, w, x0, y0, x1, y1);
      out[y * w + x] = data[y * w + x] < mean - delta ? 1 : 0;
    }
  }
  return out;
}
