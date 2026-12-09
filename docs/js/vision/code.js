/**
 * code.js
 * Read the mark that says which sheet this is, and refuse a sheet that is
 * not the one the open test was printed from.
 *
 * This runs AFTER the homography is fitted, so every cell's position in the
 * photograph is already known. There is no searching here and no decoding in
 * the usual sense, only looking in twenty six places that the geometry named.
 *
 * It does not use sample.js. That sampler measures a bubble against the paper
 * in a ring around it, which is right for a bubble sitting alone on white and
 * wrong for a cell whose neighbour may be solid black. The mark carries its
 * own two reference cells instead, one always black and one always white, so
 * this sheet's own ink and this sheet's own paper set the threshold.
 */

import { project } from './homography.js';
import { decodeCode } from '../sheet/code.js';
import { PAPER, PARTITION_LABEL, OPTION_LABELS, GEOMETRY_VERSION } from '../sheet/geometry.js';

/**
 * Mean grey inside a small disc, in ORIGINAL pixels.
 * Returns null if the cell is not in the photograph at all.
 *
 * The floor on the radius is not cosmetic. A disc of radius one pixel holds
 * five pixel centres when it sits on a pixel and two when it sits on a
 * corner, so at low resolution whether a cell could be read at all came down
 * to where it happened to land between pixels. One long bond sheet in the
 * harness was refused for that reason alone, and the message blamed the
 * teacher's framing for a sheet that was entirely in the frame. At 1.2 the
 * four nearest centres are inside whatever the alignment.
 */
function discMean(gray, H, cell, mmPerPx) {
  const c = project(H, cell.x, cell.y);
  const rpx = cell.r / mmPerPx;
  if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(rpx)) return null;
  if (c.x < 0 || c.y < 0 || c.x >= gray.w || c.y >= gray.h) return null;

  const r = Math.max(1.2, rpx);
  let sum = 0, n = 0;
  const x0 = Math.floor(c.x - r), x1 = Math.ceil(c.x + r);
  const y0 = Math.floor(c.y - r), y1 = Math.ceil(c.y + r);
  for (let y = y0; y <= y1; y++) {
    if (y < 0 || y >= gray.h) continue;
    for (let x = x0; x <= x1; x++) {
      if (x < 0 || x >= gray.w) continue;
      const dx = x - c.x, dy = y - c.y;
      if (dx * dx + dy * dy > r * r) continue;
      sum += gray.data[y * gray.w + x];
      n++;
    }
  }
  if (n < 3) return null;   // only at the very edge of the picture
  return sum / n;
}

/**
 * @returns {{ok:boolean, reason?:string, spec?:object, levels?:number[]}}
 */
export function readCode(gray, H, geometry, mmPerPx) {
  const levels = geometry.codeCells.map(c => discMean(gray, H, c, mmPerPx));
  if (levels.some(v => v === null)) {
    return { ok: false, reason: 'the sheet code is not fully in the picture' };
  }

  // Split the cells into ink and paper at the threshold that separates them
  // best, rather than at halfway between two of them.
  //
  // The first version of this used cell nought and cell one, the two
  // reference cells, as the only black and the only white it knew. That
  // works until the picture is soft, and then it refuses sheets the rest of
  // the pipeline reads perfectly, because two readings of a blurred
  // photograph are two readings of noise. All twenty six cells carry the
  // same information about this sheet's ink and this sheet's paper, so all
  // twenty six set the threshold, and the reference cells go back to doing
  // the one thing they are best at, proving the mark was found at all.
  const cut = otsu(levels);
  const dark = levels.filter(v => v <= cut);
  const light = levels.filter(v => v > cut);
  if (!dark.length || !light.length) {
    return { ok: false, reason: 'the sheet code read as one solid block' };
  }
  const gap = Math.min(...light) - Math.max(...dark);
  const spread = mean(light) - mean(dark);
  // The gap is what a misread costs. A mark whose darkest paper and lightest
  // ink sit closer than this is one JPEG artefact away from a flipped bit,
  // and a flipped bit in the item count is a class graded on the wrong grid.
  if (!(spread >= 26) || !(gap >= 5)) {
    return { ok: false, reason: 'the sheet code is too faint or too blurred to read' };
  }

  const bits = levels.map(v => (v <= cut ? 1 : 0));
  if (bits[0] !== 1 || bits[1] !== 0) {
    return { ok: false, reason: 'the sheet code did not read as a code' };
  }

  const d = decodeCode(bits);
  if (!d.ok) return { ok: false, reason: d.reason, levels };
  return { ok: true, spec: d.spec, levels, contrast: spread, gap };
}

const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length;

/**
 * The threshold that best separates ink from paper among these cells.
 *
 * Otsu, but over twenty six readings rather than a histogram, because
 * twenty six is few enough to simply try every split between them and keep
 * the one that puts the most distance between the two groups.
 */
function otsu(levels) {
  const v = [...levels].sort((a, b) => a - b);
  let best = v[0], bestScore = -1;
  for (let i = 1; i < v.length; i++) {
    if (v[i] === v[i - 1]) continue;
    const lo = v.slice(0, i), hi = v.slice(i);
    const score = lo.length * hi.length * (mean(hi) - mean(lo)) ** 2;
    if (score > bestScore) { bestScore = score; best = (v[i - 1] + v[i]) / 2; }
  }
  return best;
}

/**
 * Does the sheet in the photograph match the test that is open?
 *
 * The comparison is on the four numbers the grid is solved from, plus the
 * geometry version, because two sheets that agree on all five are the same
 * sheet whatever else differs.
 *
 * @returns {{ok:boolean, reason?:string, mismatch?:string[]}}
 */
export function matchesSheet(spec, geometry) {
  const papers = Object.keys(PAPER);
  const want = {
    itemCount: geometry.itemCount,
    options: geometry.options,
    partitions: geometry.partitions,
    paperIndex: papers.indexOf(geometry.paper),
    version: GEOMETRY_VERSION,
  };

  const off = [];
  if (spec.version !== want.version) off.push('version');
  if (spec.itemCount !== want.itemCount) off.push('items');
  if (spec.options !== want.options) off.push('choices');
  if (spec.partitions !== want.partitions) off.push('cut');
  if (spec.paperIndex !== want.paperIndex) off.push('paper');
  if (!off.length) return { ok: true };

  return { ok: false, mismatch: off, reason: describe(spec, geometry) };
}

/** Say what the paper IS, not only that it is wrong. A teacher holding the
 *  sheet can act on "this is the 30 item paper" and cannot act on "no". */
function describe(spec, geometry) {
  const papers = Object.keys(PAPER);
  const sheet = `${spec.itemCount} items, A to ${OPTION_LABELS[spec.options - 1]}, `
    + `${(PAPER[papers[spec.paperIndex]] || {}).label || 'unknown paper'}, `
    + `${(PARTITION_LABEL[spec.partitions] || '').toLowerCase()}`;
  const open = `${geometry.itemCount} items, A to ${OPTION_LABELS[geometry.options - 1]}, `
    + `${PAPER[geometry.paper].label}, ${PARTITION_LABEL[geometry.partitions].toLowerCase()}`;
  if (spec.version !== GEOMETRY_VERSION) {
    return `This sheet was printed by an older version of the app. Print the test again and use the new sheets.`;
  }
  return `This paper is not from the open test. The paper says ${sheet}. The open test is ${open}.`;
}
