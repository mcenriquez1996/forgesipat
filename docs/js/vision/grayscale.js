/**
 * grayscale.js
 * ImageData to a single channel luma plane.
 */

/**
 * @param {ImageData} imageData
 * @returns {{data: Uint8Array, w: number, h: number}}
 */
export function toGray(imageData) {
  const { data: src, width: w, height: h } = imageData;
  const out = new Uint8Array(w * h);
  for (let i = 0, p = 0; p < out.length; i += 4, p++) {
    // Rec. 601 luma, integer weights to stay off the float path.
    out[p] = (src[i] * 77 + src[i + 1] * 150 + src[i + 2] * 29) >> 8;
  }
  return { data: out, w, h };
}

/**
 * Box downscale by an integer factor. Detection runs small, sampling runs
 * large, which is the whole performance trick of this pipeline.
 *
 * @param {{data: Uint8Array, w: number, h: number}} g
 * @param {number} targetW
 * @returns {{data: Uint8Array, w: number, h: number, scale: number}}
 */
export function downscaleTo(g, targetW) {
  if (g.w <= targetW) return { ...g, scale: 1 };
  const factor = Math.max(1, Math.floor(g.w / targetW));
  const w = Math.floor(g.w / factor);
  const h = Math.floor(g.h / factor);
  const out = new Uint8Array(w * h);
  const area = factor * factor;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      const sy = y * factor, sx = x * factor;
      for (let dy = 0; dy < factor; dy++) {
        const row = (sy + dy) * g.w + sx;
        for (let dx = 0; dx < factor; dx++) sum += g.data[row + dx];
      }
      out[y * w + x] = (sum / area) | 0;
    }
  }
  return { data: out, w, h, scale: factor };
}
