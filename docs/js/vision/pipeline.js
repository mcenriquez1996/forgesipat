/**
 * pipeline.js
 * The whole read, from one photograph to one classified sheet.
 *
 *   downscale -> threshold -> blobs -> fiducials -> homography
 *             -> timing refinement -> sample at FULL resolution -> classify
 *
 * Roughly seventy milliseconds on a mid range phone. No wasm, no library.
 */

import { toGray, downscaleTo } from './grayscale.js';
import { adaptiveThreshold } from './threshold.js';
import { findFiducials } from './fiducials.js';
import { solveHomography, reprojectionError, project } from './homography.js';
import { refineRows } from './timing.js';
import { sampleAll } from './sample.js';
import { classifySheet, summarise, DEFAULTS } from './classify.js';
import { readIdentity } from './identity.js';
import { layout } from '../sheet/geometry.js';

export const DETECT_WIDTH = 800;

/**
 * @param {ImageData} imageData a photograph of one answer sheet
 * @param {object} opts
 * @param {number} opts.itemCount
 * @param {string} [opts.paper]
 * @param {string} [opts.form]
 * @param {object} [opts.thresholds]
 * @returns {object} result
 */
export function readSheet(imageData, { itemCount, paper = 'a4', form = null, thresholds = DEFAULTS } = {}) {
  const t0 = now();
  const geometry = layout({ itemCount, paper, form });

  const full = toGray(imageData);
  const small = downscaleTo(full, DETECT_WIDTH);
  const tGray = now();

  const bin = adaptiveThreshold(small);
  const tThresh = now();

  const fid = findFiducials(bin, small.w, small.h, small);
  const tFid = now();
  if (!fid.ok) {
    return { ok: false, stage: 'fiducials', reason: fid.reason, geometry, timings: { gray: tGray - t0, threshold: tThresh - tGray, fiducials: tFid - tThresh } };
  }

  // Detected centres are in the DOWNSCALED frame. Lift them to full
  // resolution before fitting, so sampling happens in original pixels.
  const k = small.scale;
  const src = geometry.fiducialCentres.map(c => ({ x: c.x, y: c.y }));
  const dst = ['tl', 'tr', 'bl', 'br'].map(id => {
    const b = fid.corners[id];
    return { x: (b.cx + 0.5) * k, y: (b.cy + 0.5) * k };
  });
  // geometry.fiducialCentres is ordered tl, tr, bl, br by construction
  let H;
  try {
    H = solveHomography(src, dst);
  } catch (e) {
    return { ok: false, stage: 'homography', reason: e.message, geometry };
  }
  const rms = reprojectionError(H, src, dst);

  // Scale estimate, millimetres per pixel, from the fitted page width.
  const a = project(H, 0, geometry.page.h / 2);
  const b = project(H, geometry.page.w, geometry.page.h / 2);
  const mmPerPx = geometry.page.w / Math.hypot(b.x - a.x, b.y - a.y);
  const tH = now();

  // Calibration ruler. A sheet printed at "Fit to page" reads short.
  const scaleCheck = checkRuler(geometry, mmPerPx, full);

  const rows = refineRows(full, H, geometry, mmPerPx);
  const tRows = now();

  const samples = sampleAll(full, H, geometry, mmPerPx, rows.offsets);
  const tSample = now();

  const results = classifySheet(samples, thresholds);
  const summary = summarise(results);
  const identity = readIdentity(full, H, geometry, mmPerPx, thresholds);
  const tEnd = now();

  return {
    ok: true,
    geometry,
    H,
    mmPerPx,
    rotationQuarters: fid.rotationQuarters,
    reprojectionRms: rms,
    rowsRefined: rows.found,
    rowsMissing: rows.missing,
    scaleCheck,
    results,
    summary,
    identity,
    samples,
    timings: {
      gray: tGray - t0,
      threshold: tThresh - tGray,
      fiducials: tFid - tThresh,
      homography: tH - tFid,
      timing: tRows - tH,
      sample: tSample - tRows,
      classify: tEnd - tSample,
      total: tEnd - t0,
    },
  };
}

/**
 * The printed ruler is exactly 50mm. If the measured page scale says the
 * sheet is more than a few percent off, it was printed at "Fit to page",
 * which is the number one user error in this category.
 */
function checkRuler(geometry, mmPerPx, full) {
  const expectedPagePx = geometry.page.w / mmPerPx;
  const ratio = expectedPagePx / full.w;
  return {
    mmPerPx,
    pageFillsFrame: ratio,
    // a real warning needs the ruler read directly, which lands with the
    // corpus in the Gate milestone. Reported, not enforced, until then.
    suspectScaling: false,
  };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
