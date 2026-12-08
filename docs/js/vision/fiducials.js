/**
 * fiducials.js
 * Find the four corner squares and work out which way up the sheet is.
 *
 * Three markers are solid. The top left one has a white square cut from its
 * centre, which is what resolves all four rotations. Detection of that hole
 * reads the centre of the blob rather than its fill ratio, because a centre
 * sample is near binary while a fill ratio is only a ten point difference.
 */

import { connectedComponents } from './blobs.js';

const CAND = {
  aspectMin: 0.6,
  aspectMax: 1.65,
  fillMin: 0.48,     // a donut sits near 0.84, a solid square near 0.95
  areaFracMin: 0.00012,   // of the whole detection image
  areaFracMax: 0.02,
};

/**
 * @param {Uint8Array} bin   1 for ink
 * @param {number} w
 * @param {number} h
 * @returns {{ok: true, corners: object} | {ok: false, reason: string, candidates: number}}
 */
export function findFiducials(bin, w, h) {
  const px = w * h;
  const blobs = connectedComponents(bin, w, h, { minArea: Math.max(24, px * CAND.areaFracMin) });

  const cands = blobs.filter(b =>
    b.aspect >= CAND.aspectMin && b.aspect <= CAND.aspectMax &&
    b.fill >= CAND.fillMin &&
    b.area >= px * CAND.areaFracMin && b.area <= px * CAND.areaFracMax
  );

  if (cands.length < 4) {
    return { ok: false, reason: 'Fewer than four corner markers found', candidates: cands.length };
  }

  // Keep the group whose areas agree, which throws away stray ink that
  // happens to be square. Median filter, generous band.
  const areas = cands.map(b => b.area).sort((a, b) => a - b);
  const med = areas[areas.length >> 1];
  const kept = cands.filter(b => b.area > med * 0.35 && b.area < med * 2.8);
  if (kept.length < 4) {
    return { ok: false, reason: 'Corner markers disagree in size', candidates: kept.length };
  }

  // Geometric corners of the quadrilateral. Valid for any rotation under
  // about forty five degrees, which is far more tilt than a desk produces.
  const pick = (score, want) => kept.reduce((best, b) =>
    (want === 'min' ? score(b) < score(best) : score(b) > score(best)) ? b : best, kept[0]);

  const sum = b => b.cx + b.cy;
  const dif = b => b.cx - b.cy;
  const geo = {
    tl: pick(sum, 'min'),
    br: pick(sum, 'max'),
    tr: pick(dif, 'max'),
    bl: pick(dif, 'min'),
  };

  const ids = new Set([geo.tl.label, geo.tr.label, geo.br.label, geo.bl.label]);
  if (ids.size !== 4) {
    return { ok: false, reason: 'Corner markers collapsed, the sheet is probably cropped', candidates: ids.size };
  }

  // Which marker carries the hole. Sample a small disc at each centroid.
  const order = ['tl', 'tr', 'br', 'bl'];
  const holeScores = order.map(k => centreInk(bin, w, h, geo[k]));
  let holeAt = 0, lowest = Infinity;
  holeScores.forEach((s, i) => { if (s < lowest) { lowest = s; holeAt = i; } });

  const sorted = [...holeScores].sort((a, b) => a - b);
  if (sorted[1] - sorted[0] < 0.25) {
    return { ok: false, reason: 'Cannot tell which way up the sheet is, the orientation marker is unclear', candidates: 4 };
  }

  // Rotate so that the holed marker becomes canonical top left.
  const corners = {};
  for (let i = 0; i < 4; i++) {
    corners[order[i]] = geo[order[(holeAt + i) % 4]];
  }

  return {
    ok: true,
    corners,
    rotationQuarters: holeAt,
    detected: order.map(k => ({ id: k, x: geo[k].cx, y: geo[k].cy, ink: holeScores[order.indexOf(k)] })),
  };
}

/** Ink fraction in a small disc at a blob's centroid. Solid near 1, holed near 0. */
function centreInk(bin, w, h, blob) {
  const r = Math.max(1.5, Math.min(blob.w, blob.h) * 0.14);
  let ink = 0, n = 0;
  const x0 = Math.max(0, Math.floor(blob.cx - r)), x1 = Math.min(w - 1, Math.ceil(blob.cx + r));
  const y0 = Math.max(0, Math.floor(blob.cy - r)), y1 = Math.min(h - 1, Math.ceil(blob.cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if ((x - blob.cx) ** 2 + (y - blob.cy) ** 2 > r * r) continue;
      n++; if (bin[y * w + x]) ink++;
    }
  }
  return n ? ink / n : 1;
}
