/**
 * geometry.js
 *
 * THE SINGLE SOURCE OF TRUTH for every coordinate on the answer sheet.
 *
 * The printer draws from this file. The scanner samples from this file.
 * If those two ever disagree the product is silently wrong, which is the one
 * unrecoverable failure in this category. So they are not two files.
 *
 * Units are MILLIMETRES throughout, origin at the top left of the page.
 * The scanner's canonical space is this same millimetre space, mapped into
 * the photograph by a homography fitted to the four fiducial centres.
 */

export const PAPER = {
  a4:    { w: 210, h: 297, label: 'A4' },
  short: { w: 216, h: 279, label: 'Short bond, 8.5 by 11' },
  long:  { w: 216, h: 330, label: 'Long bond, 8.5 by 13' },
};

/** Four corner squares. The top left one carries a white hole so that
 *  rotation and mirroring are both resolvable from the markers alone. */
export const FIDUCIAL = {
  size: 10,     // outer square, mm
  inset: 8,     // page edge to outer edge of the square, mm
  hole: 4,      // white square centred in the TOP LEFT marker only, mm
};

/** Timing marks run down the left edge, one per answer row, so a curved or
 *  folded photocopy is corrected row by row after the global warp. */
export const TIMING = { x: 20, w: 5, h: 3 };

/** Everything lives inside this inset from the page edge. */
const MARGIN = { left: 28, right: 22, top: 22, bottom: 22 };

/** Vertical budget of the header block, measured from MARGIN.top. */
const HEADER_H = 50;

/** Reserved strip at the foot for the calibration ruler. */
const RULER_RESERVE = 10;

/** A row may never be squeezed closer than the bubble plus this clearance. */
const ROW_CLEARANCE = 2.4;

/** Form definitions. A form is a parameter set, not a separate layout.
 *  f100 carries four options only, because five will not fit four columns
 *  across. Matching items, which need A to E, use f20, f30 or f50. */
export const FORMS = {
  f20:  { items: 20,  cols: 2, options: 5, rowPitch: 8.0, optPitch: 7.5, bubble: 4.4, numW: 10, gutter: 16 },
  f30:  { items: 30,  cols: 2, options: 5, rowPitch: 7.5, optPitch: 7.5, bubble: 4.4, numW: 10, gutter: 16 },
  f50:  { items: 50,  cols: 2, options: 5, rowPitch: 7.0, optPitch: 7.0, bubble: 4.2, numW: 9,  gutter: 16 },
  f100: { items: 100, cols: 4, options: 4, rowPitch: 7.0, optPitch: 6.5, bubble: 4.0, numW: 7,  gutter: 8  },
};

export const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E'];

/** Pick the smallest form that holds the requested item count. */
export function formFor(itemCount) {
  for (const key of ['f20', 'f30', 'f50', 'f100']) {
    if (itemCount <= FORMS[key].items) return key;
  }
  throw new Error(`No form holds ${itemCount} items. Maximum is 100.`);
}

/**
 * Build the complete geometry for one sheet.
 *
 * @param {object} opts
 * @param {number} opts.itemCount   how many items actually print, 1 to 100
 * @param {string} [opts.paper]     key of PAPER, default 'a4'
 * @param {string} [opts.form]      key of FORMS, default = formFor(itemCount)
 * @returns {object} geometry, all millimetres
 */
export function layout({ itemCount, paper = 'a4', form = null }) {
  if (!Number.isInteger(itemCount) || itemCount < 1 || itemCount > 100) {
    throw new Error(`itemCount must be an integer 1 to 100, got ${itemCount}`);
  }
  const page = PAPER[paper];
  if (!page) throw new Error(`Unknown paper "${paper}"`);

  const formKey = form || formFor(itemCount);
  const f = FORMS[formKey];
  if (!f) throw new Error(`Unknown form "${formKey}"`);
  if (itemCount > f.items) {
    throw new Error(`Form ${formKey} holds ${f.items} items, asked for ${itemCount}`);
  }

  // ---- fiducials -------------------------------------------------------
  const c = FIDUCIAL.inset + FIDUCIAL.size / 2;   // centre offset from edge
  const fiducials = [
    { id: 'tl', x: c,            y: c,            size: FIDUCIAL.size, hole: FIDUCIAL.hole },
    { id: 'tr', x: page.w - c,   y: c,            size: FIDUCIAL.size, hole: 0 },
    { id: 'bl', x: c,            y: page.h - c,   size: FIDUCIAL.size, hole: 0 },
    { id: 'br', x: page.w - c,   y: page.h - c,   size: FIDUCIAL.size, hole: 0 },
  ];

  // ---- answer grid -----------------------------------------------------
  const rows = Math.ceil(f.items / f.cols);
  const colW = f.numW + f.options * f.optPitch;
  const gridW = f.cols * colW + (f.cols - 1) * f.gutter;
  const contentW = page.w - MARGIN.left - MARGIN.right;
  if (gridW > contentW + 0.01) {
    throw new Error(`Form ${formKey} grid is ${gridW.toFixed(1)}mm, content area is ${contentW.toFixed(1)}mm`);
  }
  const gridLeft = MARGIN.left + (contentW - gridW) / 2;
  const gridTop = MARGIN.top + HEADER_H + 6;

  // The row pitch in FORMS is a maximum. Short bond is 18mm shorter than A4,
  // so the grid tightens to fit rather than running off the page or into the
  // calibration ruler. Below the clearance floor it is an honest failure.
  const availH = page.h - gridTop - MARGIN.bottom - RULER_RESERVE;
  const rowPitch = Math.min(f.rowPitch, availH / rows);
  const floor = f.bubble + ROW_CLEARANCE;
  if (rowPitch < floor) {
    throw new Error(
      `${itemCount} items will not fit on ${page.label}. ` +
      `Needs ${(rows * floor).toFixed(0)}mm of grid, has ${availH.toFixed(0)}mm.`
    );
  }

  const bubbles = [];
  const itemAnchors = [];
  for (let n = 1; n <= itemCount; n++) {
    const idx = n - 1;
    const col = Math.floor(idx / rows);
    const row = idx % rows;
    const x0 = gridLeft + col * (colW + f.gutter);
    const y = gridTop + row * rowPitch + rowPitch / 2;
    itemAnchors.push({ item: n, row, col, labelX: x0, y });
    for (let o = 0; o < f.options; o++) {
      bubbles.push({
        item: n,
        option: OPTION_LABELS[o],
        optionIndex: o,
        row,
        col,
        x: x0 + f.numW + f.optPitch * (o + 0.5),
        y,
        r: f.bubble / 2,
      });
    }
  }

  // One timing mark per OCCUPIED row, so a sheet printed to an exact item
  // count has exactly as many marks as it has rows of answers.
  const occupiedRows = [...new Set(itemAnchors.map(a => a.row))].sort((a, b) => a - b);
  const usedRows = occupiedRows.length;
  const timing = occupiedRows.map(row => ({
    row,
    x: TIMING.x,
    y: gridTop + row * rowPitch + rowPitch / 2,
    w: TIMING.w,
    h: TIMING.h,
  }));

  // ---- header ----------------------------------------------------------
  const headTop = MARGIN.top;
  const qrSize = 20;
  const qr = { x: page.w - MARGIN.right - qrSize, y: headTop, size: qrSize };

  const idBubble = 4.0;
  const idPitch = 6.4;
  const idLeft = MARGIN.left + 22;
  const idTop = headTop + 31;
  const idBubbles = [];
  ['tens', 'units'].forEach((digit, d) => {
    for (let v = 0; v <= 9; v++) {
      idBubbles.push({
        digit, value: v,
        x: idLeft + idPitch * (v + 0.5),
        y: idTop + d * 7 + 3.5,
        r: idBubble / 2,
      });
    }
  });

  const setLeft = idLeft + idPitch * 10 + 18;
  const setBubbles = ['A', 'B', 'C', 'D'].map((s, i) => ({
    set: s,
    x: setLeft + idPitch * (i + 0.5),
    y: idTop + 7,
    r: idBubble / 2,
  }));

  // ---- calibration ruler ----------------------------------------------
  // Printed at a known 50mm. The app measures it and refuses a sheet that
  // was printed at "Fit to page" instead of "Actual size".
  const ruler = { x: MARGIN.left, y: page.h - MARGIN.bottom - 6, len: 50, tick: 2.5 };

  // Branding slot. Kept STRICTLY inside the fiducial rectangle so it can never
  // become a geometric corner, and printed light so a photocopier does not turn
  // it into a blob the detector has to reason about.
  const logo = { x: MARGIN.left, y: headTop, size: 12 };
  const gridBottom = gridTop + rows * rowPitch;

  return {
    formKey, paper, page, itemCount,
    form: { ...f, rows, rowPitch, colW, gridW, gridLeft, gridTop, gridBottom },
    margin: MARGIN,
    headerHeight: HEADER_H,
    fiducials,
    fiducialCentres: fiducials.map(({ id, x, y }) => ({ id, x, y })),
    timing,
    bubbles,
    itemAnchors,
    idBubbles,
    setBubbles,
    qr,
    ruler,
    logo,
    usedRows,
  };
}

/** Stable identity for a geometry, so a sheet and a scan can be proven to
 *  have come from the same definition. Encoded into the sheet's QR. */
export function geometryKey(g) {
  return `${g.formKey}.${g.paper}.${g.itemCount}.${GEOMETRY_VERSION}`;
}

/** Bump whenever any printed coordinate changes. A scan whose QR carries a
 *  different version is refused rather than read against the wrong grid. */
export const GEOMETRY_VERSION = 2;
