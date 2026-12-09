/**
 * fiducials.js
 * Find the four corner squares and work out which way up the sheet is.
 *
 * Three markers are solid. The top left one has a white square cut from its
 * centre, which is what resolves all four rotations.
 *
 * The hole test reads the GRAYSCALE, never the binary. Adaptive thresholding
 * hollows out any shape wider than its own window, because deep inside a
 * solid black square the local mean is itself black and no pixel is darker
 * than it. A 10mm marker is wider than the window, so in the binary every
 * marker looks like a ring and the holed one stops standing out. Measured on
 * a synthetic sheet, all four centres read between 0.00 and 0.23, a spread
 * too small to call. In the grayscale a solid centre is ink dark and a holed
 * centre is paper bright, which is never ambiguous.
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
export function findFiducials(bin, w, h, gray = null) {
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

  // Narrow to the markers by SIZE, anchored on the largest candidates.
  //
  // A median over all candidates does not work and is the trap here. On a
  // 50 item sheet there are 250 answer bubbles, and a printed circle is
  // square enough in its bounding box to survive the shape filter. The
  // candidate list is therefore roughly 250 bubbles against 4 markers, so
  // the median IS a bubble, and a band around it keeps the bubbles and
  // throws away every marker. Measured on a synthetic sheet, that filter
  // kept 75 bubbles and discarded all four corners.
  //
  // A marker is several times the area of a bubble, so anchoring on the large
  // end separates them cleanly. On a whole page that is a 10mm square against
  // a 4.6mm circle, about six times. On a quarter slip the markers shrink to
  // 7mm and the ratio falls to about three, which is why the band below is
  // 0.45 of the anchor and not 0.3, and why tools/geomcheck.mjs refuses any
  // sheet whose markers are less than two and a half times its bubbles.
  // Several anchors are tried because the largest blob may be a smudge, a
  // staple or a logo.
  const bySize = [...cands].sort((a, b) => b.area - a.area);
  let geo = null;

  for (let i = 0; i < Math.min(6, bySize.length); i++) {
    const anchor = bySize[i].area;
    const group = cands.filter(b => b.area >= anchor * 0.45 && b.area <= anchor * 2.2);
    if (group.length < 4) continue;

    const quad = extremes(group);
    if (!quad) continue;

    // The markers span the sheet. Four blobs huddled together are not them.
    //
    // Measured against the MARKER, not against the picture. The rule used to
    // ask that the shorter side of the quad cover 45% of the shorter side of
    // the image, which quietly assumed the sheet is roughly square. A slip
    // cut three to a page is 216mm by 93mm, and once it sits in a photograph
    // with room around it that 45% is unreachable however good the picture
    // is, so the app refused a perfectly readable sheet and blamed the
    // teacher's framing. What the rule is actually for is telling four
    // corner markers from four marks sitting close together, and the honest
    // measure of that is how many markers wide the quad is.
    const span = Math.min(
      Math.hypot(quad.tr.cx - quad.tl.cx, quad.tr.cy - quad.tl.cy),
      Math.hypot(quad.bl.cx - quad.tl.cx, quad.bl.cy - quad.tl.cy)
    );
    const markerSide = Math.sqrt(anchor);
    // The shortest sheet this app prints is a third of a page, and its
    // markers sit eight marker widths apart across the short side. Five is
    // well inside that and well outside any cluster.
    if (span < markerSide * 5) continue;
    // A weak absolute floor as well, so a sheet far away in the corner of a
    // picture is not read at a resolution nothing else will survive.
    //
    // This is a looser floor than the 45% it replaces, and what it gives up
    // is caught twice over below: the orientation test needs one of the four
    // to be brighter at its centre than its own body, which no group of
    // bubbles is, and behind that the sheet code will not decode unless the
    // quad really was the four corners of this sheet.
    if (span < Math.min(w, h) * 0.15) continue;

    geo = quad;
    break;
  }

  if (!geo) {
    return { ok: false, reason: 'Could not find four corner markers spanning the sheet', candidates: cands.length };
  }

  // Which marker carries the hole. Positive score means the centre is
  // brighter than the marker's own body, which is what a hole looks like.
  const order = ['tl', 'tr', 'br', 'bl'];
  const src = gray || { data: null, w, h };
  const holeScores = order.map(k => holeScore(src, bin, w, h, geo[k]));

  let holeAt = 0, highest = -Infinity;
  holeScores.forEach((s, i) => { if (s > highest) { highest = s; holeAt = i; } });

  const sorted = [...holeScores].sort((a, b) => b - a);
  if (sorted[0] < HOLE_MIN || sorted[0] - sorted[1] < HOLE_MARGIN) {
    return {
      ok: false,
      reason: 'Cannot tell which way up the sheet is, the orientation marker is unclear',
      candidates: 4,
      holeScores,
    };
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
    detected: order.map(k => ({ id: k, x: geo[k].cx, y: geo[k].cy, hole: holeScores[order.indexOf(k)] })),
  };
}

/**
 * The four geometric corners of a set of blobs.
 * Valid for any rotation under about forty five degrees, which is far more
 * tilt than a sheet on a desk ever gets. Returns null if two corners resolve
 * to the same blob, which means the sheet is cropped.
 */
function extremes(group) {
  const pick = (score, want) => group.reduce((best, b) =>
    (want === 'min' ? score(b) < score(best) : score(b) > score(best)) ? b : best, group[0]);
  const sum = b => b.cx + b.cy;
  const dif = b => b.cx - b.cy;
  const quad = {
    tl: pick(sum, 'min'),
    tr: pick(dif, 'max'),
    br: pick(sum, 'max'),
    bl: pick(dif, 'min'),
  };
  const ids = new Set([quad.tl.label, quad.tr.label, quad.br.label, quad.bl.label]);
  return ids.size === 4 ? quad : null;
}

/** Gray levels, how much brighter a marker's centre is than its own body. */
const HOLE_MIN = 28;      // a real hole on a weak photocopy still clears this
const HOLE_MARGIN = 20;   // and must beat every solid marker by this much

/**
 * Compare the centre of a marker with the body of that same marker.
 *
 * The sample radii are set by the printed geometry. The hole is 4mm in a
 * 10mm square, so a disc at 0.12 of the width sits inside the hole and a
 * ring at 0.30 to 0.40 sits in the body of both a holed and a solid marker.
 * Self relative, so it does not care how dark the print or the room is.
 */
function holeScore(gray, bin, w, h, blob) {
  const side = Math.min(blob.w, blob.h);
  if (!gray.data) return binFallback(bin, w, h, blob);

  const centre = meanAt(gray, w, h, blob.cx, blob.cy, 0, side * 0.12);
  const body = meanAt(gray, w, h, blob.cx, blob.cy, side * 0.30, side * 0.40);
  if (centre === null || body === null) return -999;
  return centre - body;
}

/** Mean gray in a disc, or in an annulus when rIn is above zero. */
function meanAt(gray, w, h, cx, cy, rIn, rOut) {
  let sum = 0, n = 0;
  const x0 = Math.max(0, Math.floor(cx - rOut)), x1 = Math.min(w - 1, Math.ceil(cx + rOut));
  const y0 = Math.max(0, Math.floor(cy - rOut)), y1 = Math.min(h - 1, Math.ceil(cy + rOut));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d2 = (x - cx) ** 2 + (y - cy) ** 2;
      if (d2 > rOut * rOut || d2 < rIn * rIn) continue;
      sum += gray.data[y * w + x]; n++;
    }
  }
  return n >= 4 ? sum / n : null;
}

/** Only reached if no grayscale was handed in. Kept honest about its limits. */
function binFallback(bin, w, h, blob) {
  const r = Math.max(1.5, Math.min(blob.w, blob.h) * 0.12);
  let ink = 0, n = 0;
  for (let y = Math.max(0, Math.floor(blob.cy - r)); y <= Math.min(h - 1, Math.ceil(blob.cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(blob.cx - r)); x <= Math.min(w - 1, Math.ceil(blob.cx + r)); x++) {
      if ((x - blob.cx) ** 2 + (y - blob.cy) ** 2 > r * r) continue;
      n++; if (bin[y * w + x]) ink++;
    }
  }
  return n ? (1 - ink / n) * 100 : -999;
}
