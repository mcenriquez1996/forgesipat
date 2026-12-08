/**
 * blobs.js
 * Two pass connected components with union find. No library, no wasm.
 */

/**
 * @param {Uint8Array} bin  1 for ink, 0 for paper
 * @param {number} w
 * @param {number} h
 * @param {object} [opts]
 * @param {number} [opts.minArea]
 * @returns {Array<object>} blobs with bbox, area, centroid, fill, aspect
 */
export function connectedComponents(bin, w, h, { minArea = 24 } = {}) {
  const labels = new Int32Array(w * h);
  const parent = [0];

  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };

  let next = 1;
  // first pass, 8 connectivity using the four already-seen neighbours
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!bin[i]) continue;
      const nb = [];
      if (x > 0 && bin[i - 1]) nb.push(labels[i - 1]);
      if (y > 0) {
        if (bin[i - w]) nb.push(labels[i - w]);
        if (x > 0 && bin[i - w - 1]) nb.push(labels[i - w - 1]);
        if (x < w - 1 && bin[i - w + 1]) nb.push(labels[i - w + 1]);
      }
      if (nb.length === 0) { parent[next] = next; labels[i] = next++; }
      else {
        const m = Math.min(...nb);
        labels[i] = m;
        for (const n of nb) union(m, n);
      }
    }
  }

  // second pass, accumulate
  const acc = new Map();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!bin[i]) continue;
      const root = find(labels[i]);
      let b = acc.get(root);
      if (!b) { b = { n: 0, sx: 0, sy: 0, x0: x, y0: y, x1: x, y1: y }; acc.set(root, b); }
      b.n++; b.sx += x; b.sy += y;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
    }
  }

  const out = [];
  for (const [label, b] of acc) {
    if (b.n < minArea) continue;
    const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
    out.push({
      label,
      area: b.n,
      cx: b.sx / b.n,
      cy: b.sy / b.n,
      x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1,
      w: bw, h: bh,
      aspect: bw / bh,
      fill: b.n / (bw * bh),       // 1.0 for a solid rectangle
      extent: bw * bh,
    });
  }
  return out;
}
