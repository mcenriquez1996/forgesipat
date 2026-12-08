/**
 * timing.js
 * Per row correction from the marks down the left edge.
 *
 * The homography straightens the page as a plane. Paper is not a plane once
 * it has been folded, curled in a bag or run through a tired photocopier.
 * Each row carries its own mark, so each row gets its own vertical offset
 * after the global warp. This is what rescues a bad photocopy.
 */

import { project } from './homography.js';

/**
 * @param {{data: Uint8Array, w: number, h: number}} gray full resolution
 * @param {Float64Array} H canonical mm to px
 * @param {object} geometry from sheet/geometry.js
 * @param {number} mmPerPx
 * @returns {{offsets: Object<number, number>, found: number, missing: number[]}}
 *          offsets are in MILLIMETRES, keyed by row index
 */
export function refineRows(gray, H, geometry, mmPerPx, { searchMm = 3.0 } = {}) {
  const offsets = {};
  const missing = [];
  let found = 0;

  const halfW = geometry.form ? Math.max(1.5, 2.0) : 2.0;

  for (const t of geometry.timing) {
    const best = findMarkCentre(gray, H, t, mmPerPx, searchMm, halfW);
    if (best === null) { missing.push(t.row); offsets[t.row] = 0; continue; }
    offsets[t.row] = best;
    found++;
  }

  // A row whose own mark was not found inherits the nearest neighbour's
  // offset rather than nothing, which is better than snapping back to zero
  // in the middle of a curved page.
  for (const row of missing) {
    let nearest = null, dist = Infinity;
    for (const k of Object.keys(offsets)) {
      const r = Number(k);
      if (missing.includes(r)) continue;
      const d = Math.abs(r - row);
      if (d < dist) { dist = d; nearest = r; }
    }
    if (nearest !== null) offsets[row] = offsets[nearest];
  }

  return { offsets, found, missing };
}

/**
 * Scan a vertical window at the mark's expected position and return the
 * offset, in mm, of the darkest band's centre.
 */
function findMarkCentre(gray, H, mark, mmPerPx, searchMm, halfWmm) {
  const steps = Math.max(9, Math.round((searchMm * 2) / (mmPerPx * 0.5)));
  let bestScore = Infinity, bestDy = null;

  for (let s = 0; s <= steps; s++) {
    const dy = -searchMm + (2 * searchMm * s) / steps;
    const score = bandDarkness(gray, H, mark.x, mark.y + dy, halfWmm, mark.h / 2, mmPerPx);
    if (score === null) continue;
    if (score < bestScore) { bestScore = score; bestDy = dy; }
  }

  // Reject a window that has no dark band in it at all. 210 is roughly
  // mid grey, well above printed ink even on a weak photocopy.
  if (bestDy === null || bestScore > 190) return null;
  return bestDy;
}

function bandDarkness(gray, H, xMm, yMm, halfWmm, halfHmm, mmPerPx) {
  const c = project(H, xMm, yMm);
  const hw = halfWmm / mmPerPx, hh = Math.max(1, halfHmm / mmPerPx);
  const x0 = Math.max(0, Math.round(c.x - hw)), x1 = Math.min(gray.w - 1, Math.round(c.x + hw));
  const y0 = Math.max(0, Math.round(c.y - hh)), y1 = Math.min(gray.h - 1, Math.round(c.y + hh));
  if (x1 <= x0 || y1 <= y0) return null;
  let sum = 0, n = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) { sum += gray.data[y * gray.w + x]; n++; }
  }
  return n ? sum / n : null;
}
