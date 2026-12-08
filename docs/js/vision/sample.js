/**
 * sample.js
 * Fill ratio at every bubble, read from the ORIGINAL full resolution pixels.
 *
 * Detection ran on a downscaled copy. Sampling never does. The fiducials are
 * large enough to find small, the bubbles are not, so this is where the
 * accuracy actually comes from.
 */

import { project } from './homography.js';

/**
 * Ink fraction inside one bubble, normalised against the paper right beside it.
 *
 * The inner disc is sampled for ink. A ring outside the printed outline gives
 * the local paper brightness, so a shadow across the page does not read as a
 * mark and a grey photocopy does not read as blank.
 *
 * @param {{data: Uint8Array, w: number, h: number}} gray full resolution
 * @param {Float64Array} H  canonical mm to full resolution px
 * @param {{x:number,y:number,r:number}} bubble in mm
 * @param {number} mmPerPx scale estimate, for turning mm radii into px
 * @param {object} [opts]
 */
export function sampleBubble(gray, H, bubble, mmPerPx, { delta = 26 } = {}) {
  const c = project(H, bubble.x, bubble.y);
  const rpx = bubble.r / mmPerPx;
  if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(rpx) || rpx < 1) {
    return { fill: 0, paper: 255, ok: false };
  }

  const inner = rpx * 0.72;          // inside the printed outline
  const ringA = rpx * 1.35, ringB = rpx * 1.85;

  // local paper brightness, upper quartile of the ring keeps stray ink out
  const ring = [];
  collect(gray, c.x, c.y, ringB, (v, dx, dy) => {
    const d = Math.hypot(dx, dy);
    if (d >= ringA && d <= ringB) ring.push(v);
  });
  if (ring.length < 8) return { fill: 0, paper: 255, ok: false };
  ring.sort((a, b) => a - b);
  const paper = ring[Math.floor(ring.length * 0.75)];

  let ink = 0, n = 0, sum = 0;
  collect(gray, c.x, c.y, inner, (v, dx, dy) => {
    if (dx * dx + dy * dy > inner * inner) return;
    n++; sum += v;
    if (v < paper - delta) ink++;
  });
  if (!n) return { fill: 0, paper, ok: false };

  return {
    fill: ink / n,
    mean: sum / n,
    paper,
    px: { x: c.x, y: c.y, r: rpx },
    ok: true,
  };
}

function collect(gray, cx, cy, r, fn) {
  const { data, w, h } = gray;
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      fn(data[y * w + x], x - cx, y - cy);
    }
  }
}

/**
 * Sample every bubble of a geometry.
 * @returns {Array} one record per bubble, with its fill ratio
 */
export function sampleAll(gray, H, geometry, mmPerPx, rowOffsets = null, opts = {}) {
  return geometry.bubbles.map(b => {
    const dy = rowOffsets ? (rowOffsets[b.row] || 0) : 0;
    const s = sampleBubble(gray, H, { ...b, y: b.y + dy }, mmPerPx, opts);
    return { item: b.item, option: b.option, optionIndex: b.optionIndex, row: b.row, ...s };
  });
}
