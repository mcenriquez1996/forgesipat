/**
 * geometry.js
 *
 * THE SINGLE SOURCE OF TRUTH for every coordinate on the answer sheet.
 *
 * The printer draws from this file. The scanner samples from this file.
 * If those two ever disagree the product is silently wrong, which is the one
 * unrecoverable failure in this category. So they are not two files.
 *
 * Units are MILLIMETRES throughout, origin at the top left of the SLIP.
 *
 * A slip, not a page. A page may be cut into two, three or four slips, and
 * each slip is a whole answer sheet, with its own four corner markers, its
 * own header and its own ruler. The teacher prints one page, cuts along the
 * dashed line and hands out the pieces. The scanner is handed one cut slip
 * and never has to know it had neighbours, which is why the millimetre space
 * below is the slip's and not the paper's.
 */

export const PAPER = {
  a4:    { w: 210, h: 297, label: 'A4' },
  short: { w: 216, h: 279, label: 'Short bond, 8.5 by 11' },
  long:  { w: 216, h: 330, label: 'Long bond, 8.5 by 13' },
};

/** How many slips come off one page. */
export const PARTITION_CHOICES = [1, 2, 3, 4];

/**
 * How those slips are arranged.
 *
 * Two and three stack, because cutting a bond paper straight across is the
 * cut a Philippine classroom already makes and already names, one half
 * crosswise. Four goes to quarters, since four stacked bands would each be
 * shorter than the header needs.
 */
export const PARTITION_SHAPE = {
  1: { rows: 1, cols: 1 },
  2: { rows: 2, cols: 1 },
  3: { rows: 3, cols: 1 },
  4: { rows: 2, cols: 2 },
};

/** Plain words for the cut, for the screen and for the printed line. */
export const PARTITION_LABEL = {
  1: 'Whole page, 1 sheet',
  2: 'Half crosswise, 2 a page',
  3: 'Three bands, 3 a page',
  4: 'Quarters, 4 a page',
};

/**
 * Three sizes of slip, three sets of furniture.
 *
 * A half slip cannot carry a 50 mm header, and a quarter slip cannot carry
 * the 10 mm corner markers and still leave a channel for the timing marks.
 * So the margins, the markers and the header all step down together, and the
 * step is chosen by the slip, never by the paper it was cut from.
 *
 * The logo goes at the first step down. Branding is worth a strip of a whole
 * page and is not worth a row of answers on a quarter of one.
 */
const TIERS = [
  {
    name: 'full', minW: 180, minH: 230,
    margin: { left: 28, right: 22, top: 22 },
    fid: { size: 10, inset: 8 },
    footer: 32, rulerUp: 28, rulerLen: 50, gap: 6,
    head: {
      h: 50, logo: 12, title: 7, sub: 5,
      nameY: 14.5, nameH: 5, ruleDrop: 4.5,
      idLabelY: 26, idTop: 31, idStep: 7,
      idBubble: 4.0, idPitch: 6.4, idLabelW: 22, setGap: 18,
      code: 24, codeH: 9,
    },
  },
  {
    name: 'half', minW: 150, minH: 115,
    margin: { left: 24, right: 17, top: 13 },
    fid: { size: 9, inset: 6 },
    footer: 20, rulerUp: 16, rulerLen: 50, gap: 5,
    head: {
      h: 32, logo: 0, title: 5.5, sub: 0,
      nameY: 7, nameH: 4.6, ruleDrop: 4.2,
      idLabelY: 13.5, idTop: 17.5, idStep: 6.2,
      idBubble: 3.6, idPitch: 5.8, idLabelW: 13, setGap: 12,
      code: 24, codeH: 9,
    },
  },
  {
    name: 'quarter', minW: 0, minH: 0,
    margin: { left: 20, right: 13, top: 11 },
    fid: { size: 7, inset: 5 },
    footer: 17, rulerUp: 13, rulerLen: 40, gap: 4,
    head: {
      h: 25, logo: 0, title: 4.6, sub: 0,
      nameY: 5.6, nameH: 4.2, ruleDrop: 3.9,
      idLabelY: 10.6, idTop: 14, idStep: 5.4,
      idBubble: 3.2, idPitch: 5.0, idLabelW: 11, setGap: 8,
      code: 24, codeH: 9,
    },
  },
];

import { encodeCode, CODE_COLS, CODE_ROWS, CODE_CELL, CODE_SAMPLE_R } from './code.js';

export const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E'];

/** How many choices a sheet may carry. Four fits far more items across. */
export const OPTION_CHOICES = [2, 3, 4, 5];

/** The size of one slip once the page has been cut. */
export function slipSize(paper = 'a4', partitions = 1) {
  const page = PAPER[paper];
  if (!page) throw new Error(`Unknown paper "${paper}"`);
  const shape = PARTITION_SHAPE[partitions];
  if (!shape) throw new Error(`partitions must be one of ${PARTITION_CHOICES.join(', ')}, got ${partitions}`);
  return { w: page.w / shape.cols, h: page.h / shape.rows };
}

/** Which set of furniture a slip of this size gets. */
function tierFor(slip) {
  return TIERS.find(t => slip.w >= t.minW && slip.h >= t.minH) || TIERS[TIERS.length - 1];
}

/**
 * Timing marks run down the left edge, one per answer row, so a curved or
 * folded photocopy is corrected row by row after the global warp.
 *
 * They sit in the channel between the corner markers and the grid. On a
 * quarter slip that channel is narrow, so the mark is measured out of it
 * rather than fixed, which is what keeps a tick from ever touching a marker.
 */
function timingFor(tier) {
  const x = tier.fid.inset + tier.fid.size + 1;
  return { x, w: Math.min(5, tier.margin.left - x - 2), h: 3 };
}

/** Everything one slip needs before a single bubble is placed. */
function frame(paper, partitions) {
  const slip = slipSize(paper, partitions);
  const tier = tierFor(slip);
  // The footer is one number, not a margin plus a reserve. It is the strip
  // below the grid that holds the ruler and still clears the bottom corner
  // markers, and keeping it in one place is what stops a tier being tuned
  // until the ruler is printed through a marker the detector depends on.
  const m = { ...tier.margin, bottom: tier.footer };
  const gridTop = m.top + tier.head.h + tier.gap;
  return {
    slip, tier, margin: m, gridTop,
    contentW: slip.w - m.left - m.right,
    availH: slip.h - gridTop - tier.footer,
  };
}

/**
 * The fit.
 *
 * There used to be four fixed forms here, f20, f30, f50 and f100, and the
 * sheet snapped up to whichever one held the item count. That is why a 25
 * item quiz printed on a 30 item grid, with two of its fifteen rows blank
 * and every bubble smaller than the paper could have carried.
 *
 * Now the grid is solved for the slip in hand. The one number worth
 * maximising is the bubble, because that is what a learner has to hit with a
 * ballpoint and what the camera has to resolve at arm's length. Everything
 * else follows from it.
 *
 * All millimetres.
 */
export const FIT = {
  rowPitchMax: 11.0,   // past this a sheet just looks empty
  optPitchMax: 7.6,    // past this the choices drift apart and the eye wanders
  bubbleMax: 4.6,      // bigger wastes toner and buys the reader nothing
  bubbleMin: 3.6,      // smaller and a ballpoint shade stops being reliable
  rowClear: 2.4,       // white between two bubbles, one above the other
  colClear: 2.2,       // white between two bubbles, side by side
  maxCols: 4,          // past four columns a learner loses their place
  numSlack: 5.0,       // spare width a column may hand back to the number
};

/** Width the item number needs, by how many digits the last item has. */
const numWidth = lastItem => 3.4 + 2.1 * String(lastItem).length;

/**
 * Space between columns. Four columns cannot afford a wide one.
 *
 * Scaled to the slip, because sixteen millimetres is a comfortable gap on a
 * whole page and a fifth of the width of a quarter one. The floor is the
 * number that matters: a column always begins with its item number, so the
 * white a learner actually sees between two columns is this gutter plus that
 * number's width, and eight keeps that well clear of the gap between two
 * choices of one item, which is the gap a wrong shade comes from.
 */
const gutterFor = (cols, contentW) => {
  const base = cols <= 2 ? 16 : cols === 3 ? 11 : 8;
  return Math.max(Math.min(base, contentW * 0.12), 8);
};

/**
 * Solve one candidate layout, or return null when it cannot be drawn.
 * Pure arithmetic, no page state, so every number below can be checked by
 * hand against the slip it claims to fit.
 */
function candidate({ cols, itemCount, options, env }) {
  const rows = Math.ceil(itemCount / cols);
  // A column with nothing in it is a printing mistake a teacher can see from
  // across the room. Four items never go in three columns, however well the
  // bubbles would have fitted.
  if (cols > 1 && (cols - 1) * rows >= itemCount) return null;
  const gutter = gutterFor(cols, env.contentW);
  const perCol = (env.contentW - (cols - 1) * gutter) / cols;
  const numMin = numWidth(itemCount);

  const optPitch = Math.min(FIT.optPitchMax, (perCol - numMin) / options);
  const rowPitch = Math.min(FIT.rowPitchMax, env.availH / rows);
  // Down to a hundredth, never up. The bubble is a drawn dimension and the
  // clearances either side of it are the floor, so rounding the diameter up
  // by five microns is how a grid passes the fit and fails the gate.
  const bubble = down2(Math.min(FIT.bubbleMax, optPitch - FIT.colClear, rowPitch - FIT.rowClear));
  if (!(bubble >= FIT.bubbleMin)) return null;

  // Width the choices did not take goes back to the item number, up to a
  // point, so a three digit number is never crammed against its first bubble.
  const spare = perCol - options * optPitch;
  const numW = Math.min(Math.max(spare, numMin), numMin + FIT.numSlack);

  const colW = numW + options * optPitch;
  const gridW = cols * colW + (cols - 1) * gutter;
  const gridH = rows * rowPitch;

  return {
    cols, rows, options, gutter, numW, optPitch, rowPitch,
    bubble, colW, gridW, gridH,
    // How much of the slip the grid actually uses, across and down. A layout
    // that fills one direction and leaves the other blank reads as a mistake
    // even when every bubble on it is the right size.
    fillW: gridW / env.contentW,
    fillH: gridH / env.availH,
  };
}

const down2 = v => Math.floor(v * 100) / 100;

/**
 * Choose the grid for an item count on a slip.
 * Largest bubble wins. Where several tie, the one that uses the slip most
 * evenly wins, which is what stops twenty items printing as a single tall
 * strip down the left of an otherwise blank sheet.
 *
 * @returns {object|null} null when nothing fits
 */
export function fitGrid({ itemCount, paper = 'a4', options = 5, partitions = 1 }) {
  const env = frame(paper, partitions);
  if (!(env.availH > 0) || !(env.contentW > 0)) return null;

  let best = null;
  for (let cols = 1; cols <= FIT.maxCols; cols++) {
    if (cols > itemCount) break;
    const c = candidate({ cols, itemCount, options, env });
    if (!c) continue;
    if (!best
        || c.bubble > best.bubble + 1e-9
        || (Math.abs(c.bubble - best.bubble) < 1e-9 && waste(c) < waste(best) - 1e-9)) {
      best = c;
    }
  }
  return best;
}

/** How far a grid is from using the slip evenly, nought is perfect. */
const waste = c => Math.abs(c.fillW - c.fillH) + (1 - Math.max(c.fillW, c.fillH));

/**
 * The most items one slip can hold at this many choices.
 *
 * Counted rather than reasoned about. Every item count is a different number
 * of rows, a different number of digits in the item number and possibly a
 * different column count, so the honest way to answer the question is to ask
 * the fit, from the top down, until it says yes.
 */
const capCache = new Map();

export function capacity(paper = 'a4', options = 5, partitions = 1) {
  // Cached, because it is a pure function of the constants in this file and
  // the designer asks it on every keystroke of the item count.
  const k = `${paper}.${options}.${partitions}`;
  if (capCache.has(k)) return capCache.get(k);
  let max = 0;
  for (let n = HARD_MAX; n >= 1; n--) {
    if (fitGrid({ itemCount: n, paper, options, partitions })) { max = n; break; }
  }
  capCache.set(k, max);
  return max;
}

/**
 * Capacity on every paper, for one option count and one cut. What the
 * designer prints beside the slider, so a teacher can see the long bond is
 * the answer before they hit the wall rather than after.
 */
export function capacityTable(options = 5, partitions = 1) {
  return Object.entries(PAPER).map(([key, p]) => ({
    paper: key, label: p.label, max: capacity(key, options, partitions),
  }));
}

/** The student number is two bubbled digits, so a class tops out at 99, and
 *  an item number past three digits stops fitting its column. */
export const HARD_MAX = 100;

/**
 * Why a sheet will not fit, and what would fix it.
 *
 * Four things can be changed, the item count, the number of choices, the cut
 * and the paper. This names the cheapest ones that work rather than leaving
 * a teacher to find out by trial, which in this job costs a print run. They
 * are named in the order of what they cost, since dropping a choice costs
 * nothing and printing one slip to a page costs four times the paper.
 */
export function whyNot({ itemCount, paper = 'a4', options = 5, partitions = 1 }) {
  const page = PAPER[paper];
  const here = capacity(paper, options, partitions);
  const cut = partitions > 1 ? ` at ${partitions} to a page` : '';
  const parts = [`${itemCount} items at ${options} choices will not fit on ${page.label}${cut}, which holds ${here}.`];

  const fewer = OPTION_CHOICES.filter(o => o < options)
    .reverse().find(o => capacity(paper, o, partitions) >= itemCount);
  if (fewer) {
    parts.push(`${OPTION_LABELS[0]} to ${OPTION_LABELS[fewer - 1]} would fit it on this sheet.`);
  }

  // A tighter cut is named before a looser one, and not only because it is
  // cheaper. Three bands across a short bond are shorter than quarters of it
  // are tall, so quarters hold MORE items than thirds do. A teacher stuck at
  // three would never guess that, and the whole point of this sentence is
  // that they should not have to.
  const tighter = PARTITION_CHOICES.filter(p => p > partitions)
    .find(p => capacity(paper, options, p) >= itemCount);
  const looser = PARTITION_CHOICES.filter(p => p < partitions)
    .reverse().find(p => capacity(paper, options, p) >= itemCount);
  const alt = tighter || looser;
  if (alt) {
    const n = capacity(paper, options, alt);
    const how = alt === 1 ? 'One sheet to a page holds' : `${alt} to a page holds`;
    parts.push(`${how} ${n}${tighter ? ', on less paper' : ''}.`);
  }

  const bigger = Object.entries(PAPER)
    .filter(([k]) => k !== paper)
    .find(([k]) => capacity(k, options, partitions) >= itemCount);
  if (bigger) parts.push(`${bigger[1].label} holds ${capacity(bigger[0], options, partitions)} at ${options} choices.`);

  if (!fewer && !alt && !bigger) parts.push(`No paper here holds that many at ${options} choices.`);
  return parts.join(' ');
}

/**
 * Build the complete geometry for ONE SLIP.
 *
 * Origin is the top left of the slip, so this is exactly what the scanner is
 * handed once the page has been cut. Where the slip sits on the paper it was
 * cut from is pageLayout's business, not this function's.
 *
 * @param {object} opts
 * @param {number} opts.itemCount    how many items actually print, 1 to 100
 * @param {string} [opts.paper]      key of PAPER, default 'a4'
 * @param {number} [opts.options]    choices an item carries, 2 to 5, default 5
 * @param {number} [opts.partitions] slips a page is cut into, 1 to 4, default 1
 * @returns {object} geometry, all millimetres
 */
export function layout({ itemCount, paper = 'a4', options = 5, partitions = 1 }) {
  if (!Number.isInteger(itemCount) || itemCount < 1 || itemCount > HARD_MAX) {
    throw new Error(`itemCount must be an integer 1 to ${HARD_MAX}, got ${itemCount}`);
  }
  if (!OPTION_CHOICES.includes(options)) {
    throw new Error(`options must be one of ${OPTION_CHOICES.join(', ')}, got ${options}`);
  }
  if (!PARTITION_CHOICES.includes(partitions)) {
    throw new Error(`partitions must be one of ${PARTITION_CHOICES.join(', ')}, got ${partitions}`);
  }

  const env = frame(paper, partitions);
  const { slip: page, tier, margin: M, gridTop, contentW, availH } = env;
  const H = tier.head;

  const f = fitGrid({ itemCount, paper, options, partitions });
  if (!f) {
    // Say what would fix it. A teacher reading "will not fit" has to guess
    // between fewer items, fewer choices, a looser cut and a longer sheet,
    // and three of those four guesses cost them a reprint.
    throw new Error(whyNot({ itemCount, paper, options, partitions }));
  }
  const formKey = `c${f.cols}r${f.rows}o${options}`;

  // ---- fiducials -------------------------------------------------------
  const FID = tier.fid;
  const hole = Math.round(FID.size * 0.4 * 10) / 10;
  const c = FID.inset + FID.size / 2;   // centre offset from the slip edge
  const fiducials = [
    { id: 'tl', x: c,            y: c,            size: FID.size, hole },
    { id: 'tr', x: page.w - c,   y: c,            size: FID.size, hole: 0 },
    { id: 'bl', x: c,            y: page.h - c,   size: FID.size, hole: 0 },
    { id: 'br', x: page.w - c,   y: page.h - c,   size: FID.size, hole: 0 },
  ];

  // ---- answer grid -----------------------------------------------------
  // The fit has already solved all of this against the slip. Nothing here
  // may recompute a pitch or a width, or the printer and the scanner would
  // be reading two different grids again.
  const { rows, colW, gridW, rowPitch } = f;
  const gridLeft = M.left + (contentW - gridW) / 2;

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
  const TIMING = timingFor(tier);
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
  const headTop = M.top;
  const qr = { x: page.w - M.right - H.code, y: headTop, size: H.code, h: H.codeH };

  // ---- the machine readable mark ---------------------------------------
  // Printed inside the code box, above the human readable key. Its cells are
  // coordinates like any other, so they live here and not in the renderer.
  const codeW = CODE_COLS * CODE_CELL;
  const codeX = qr.x + (H.code - codeW) / 2;
  const codeY = qr.y + 0.6;
  const codeBits = encodeCode({
    itemCount, options, partitions,
    paperIndex: Object.keys(PAPER).indexOf(paper),
    version: GEOMETRY_VERSION,
  });
  const codeCells = codeBits.map((bit, i) => ({
    index: i, bit,
    col: i % CODE_COLS,
    row: Math.floor(i / CODE_COLS),
    x: codeX + (i % CODE_COLS) * CODE_CELL + CODE_CELL / 2,
    y: codeY + Math.floor(i / CODE_COLS) * CODE_CELL + CODE_CELL / 2,
    r: CODE_SAMPLE_R,
  }));
  const code = {
    x: codeX, y: codeY,
    w: codeW, h: CODE_ROWS * CODE_CELL,
    cell: CODE_CELL,
    cols: CODE_COLS, rows: CODE_ROWS,
    // where the human readable key goes, under the mark
    textY: codeY + CODE_ROWS * CODE_CELL + 0.8,
    textH: 4,
  };

  const idBubble = H.idBubble;
  const idPitch = H.idPitch;
  const idLeft = M.left + H.idLabelW;
  const idTop = headTop + H.idTop;
  const idBubbles = [];
  ['tens', 'units'].forEach((digit, d) => {
    for (let v = 0; v <= 9; v++) {
      idBubbles.push({
        digit, value: v,
        x: idLeft + idPitch * (v + 0.5),
        y: idTop + d * H.idStep + H.idStep / 2,
        r: idBubble / 2,
      });
    }
  });

  // The set bubbles pick which version of the paper a learner was handed. On
  // a quarter slip there is no width left for them beside the student number,
  // and a row of bubbles printed off the edge of the paper is worse than a
  // feature the teacher does without, so they are dropped and every scan off
  // that sheet is read as set A.
  const setLeft = idLeft + idPitch * 10 + H.setGap;
  const setFits = setLeft + idPitch * 4 <= page.w - M.right;
  const setBubbles = !setFits ? [] : ['A', 'B', 'C', 'D'].map((s, i) => ({
    set: s,
    x: setLeft + idPitch * (i + 0.5),
    y: idTop + H.idStep,
    r: idBubble / 2,
  }));

  // Where the words go. Held here rather than in the renderer, because a
  // half slip and a whole page put them in different places and a renderer
  // that works that out for itself is a second source of truth.
  //
  // The name row is measured, not fixed. It stops short of the code box
  // only where the two would share a band of the slip, and it gives up the
  // section line entirely once what is left would not hold a section name.
  // Fixed widths are how the old whole page sheet came to rule a line for
  // the section straight through the code box on every paper it printed.
  const nameTop = headTop + H.nameY;
  const codeBottom = headTop + H.codeH;
  const clearsCode = nameTop >= codeBottom || nameTop + H.nameH <= headTop;
  const rowRight = clearsCode ? page.w - M.right : qr.x - 4;
  const avail = rowRight - M.left;
  const nameLabelW = tier.name === 'full' ? 16 : 12;
  const sectionLabelW = tier.name === 'full' ? 18 : 14;
  const rowGap = 6;
  const free = avail - nameLabelW - sectionLabelW - rowGap;
  const sectionOn = free >= 60;
  const sectionRuleW = sectionOn ? Math.min(42, free * 0.34) : 0;
  const nameRuleW = sectionOn ? free - sectionRuleW : avail - nameLabelW;

  const tensTop = idTop + H.idStep / 2;
  const head = {
    tier: tier.name,
    top: headTop,
    height: H.h,
    logo: H.logo ? { x: M.left, y: headTop, size: H.logo } : null,
    titleY: headTop,
    titleH: H.title,
    // The logo slot is part of the sheet whether or not a logo is handed to
    // the renderer, so the title starts in the same place either way and the
    // app can measure the title box without drawing the sheet.
    titleX: H.logo ? M.left + H.logo + 3.5 : M.left,
    titleW: Math.max(20, (qr.x - 6) - (H.logo ? M.left + H.logo + 3.5 : M.left)),
    subY: H.sub ? headTop + H.title + 0.5 : null,
    subH: H.sub,
    nameY: nameTop,
    nameH: H.nameH,
    nameRuleY: nameTop + H.ruleDrop,
    nameLabelW,
    nameRuleW,
    section: sectionOn ? {
      labelX: M.left + nameLabelW + nameRuleW + rowGap,
      labelW: sectionLabelW,
      ruleX: M.left + nameLabelW + nameRuleW + rowGap + sectionLabelW,
      ruleW: sectionRuleW,
    } : null,
    idLabelY: headTop + H.idLabelY,
    // The label box stops above the row of digits it introduces. It used to
    // be a fixed 4.4 mm, which on a quarter slip reached three tenths of a
    // millimetre into the word Tens.
    idLabelH: Math.min(4.4, tensTop - 2 - (headTop + H.idLabelY) - 0.2),
    idLabelW: H.idLabelW,
    idLabelTextW: tier.name === 'full' ? 26 : tier.name === 'half' ? 22 : 20,
    // Beside the bubbles where the gap holds it, above them where it does
    // not. The old renderer always put it fourteen millimetres to the left
    // of the first bubble, which on a slip with an eight millimetre gap is
    // on top of the last digit of the student number.
    setLabel: !setBubbles.length ? null : (H.setGap >= 14 ? {
      x: setLeft - 14, y: idTop - 2, w: 12, h: 4.4, where: 'beside',
    } : {
      x: setBubbles[0].x - idBubble / 2,
      y: idTop - 2,
      w: idPitch * 4,
      h: H.idStep / 2 - idBubble / 2 + 1.8,
      where: 'above',
    }),
  };

  // ---- calibration ruler ----------------------------------------------
  // Printed at a known length. The app measures it and refuses a sheet that
  // was printed at "Fit to page" instead of "Actual size".
  const ruler = {
    x: M.left,
    y: page.h - tier.rulerUp,
    len: tier.rulerLen,
    tick: tier.name === 'full' ? 2.5 : 2,
    step: 10,
  };

  // The foot line. Two pieces of text share one line beside the ruler, and on
  // a quarter slip there is not room for both, so the one that can be spared
  // is dropped rather than printed through the other. The code box above
  // already carries the item count and the version, which is what the tag
  // repeats, so the tag is the one that goes.
  const footNote = ruler.len >= 50
    ? `This bar is exactly ${ruler.len} mm. Print at Actual size, never Fit to page.`
    : `${ruler.len} mm. Print at Actual size.`;
  const footX = ruler.x + ruler.len + 3;
  const footRoom = (page.w - M.right) - footX;
  const tagW = tier.name === 'full' ? 34 : 30;
  const tagFits = footRoom - tagW - 3 >= 30;
  const foot = {
    y: ruler.y - 3.5,
    noteX: footX,
    noteW: tagFits ? footRoom - tagW - 3 : footRoom,
    note: footNote,
    tag: tagFits ? { x: page.w - M.right - tagW, w: tagW } : null,
  };

  // Branding slot. Kept STRICTLY inside the fiducial rectangle so it can never
  // become a geometric corner, and printed light so a photocopier does not turn
  // it into a blob the detector has to reason about.
  const logo = head.logo;
  const gridBottom = gridTop + rows * rowPitch;

  return {
    formKey, paper, page, itemCount, options, partitions,
    slip: { w: page.w, h: page.h },
    tier: tier.name,
    form: {
      ...f, items: itemCount,
      gridLeft, gridTop, gridBottom,
      contentW, availH,
      // what this slip could have held, so the designer can say so without
      // solving the fit a second time
      capacity: capacity(paper, options, partitions),
    },
    margin: M,
    headerHeight: H.h,
    head,
    fiducials,
    fiducialCentres: fiducials.map(({ id, x, y }) => ({ id, x, y })),
    timing,
    bubbles,
    itemAnchors,
    idBubbles,
    setBubbles,
    qr,
    code,
    codeCells,
    codeBits,
    ruler,
    foot,
    logo,
    usedRows,
  };
}

/**
 * The physical page, with every slip placed on it and the cuts marked.
 *
 * Every slip on a page is the same sheet, so the geometry is solved once and
 * drawn wherever each rectangle says. That is not an optimisation, it is the
 * guarantee that two learners handed two halves of one page are sitting the
 * same paper.
 */
export function pageLayout({ itemCount, paper = 'a4', options = 5, partitions = 1 }) {
  const geometry = layout({ itemCount, paper, options, partitions });
  const sheet = PAPER[paper];
  const shape = PARTITION_SHAPE[partitions];
  const slip = slipSize(paper, partitions);

  const rects = [];
  for (let r = 0; r < shape.rows; r++) {
    for (let col = 0; col < shape.cols; col++) {
      rects.push({
        index: r * shape.cols + col,
        x: col * slip.w, y: r * slip.h, w: slip.w, h: slip.h,
      });
    }
  }

  const cuts = [];
  for (let r = 1; r < shape.rows; r++) {
    cuts.push({ dir: 'h', x: 0, y: r * slip.h, len: sheet.w });
  }
  for (let col = 1; col < shape.cols; col++) {
    cuts.push({ dir: 'v', x: col * slip.w, y: 0, len: sheet.h });
  }

  return {
    paper, page: { ...sheet }, partitions, shape, slip, rects, cuts,
    perPage: shape.rows * shape.cols,
    label: PARTITION_LABEL[partitions],
    geometry,
  };
}

/** Stable identity for a geometry, so a sheet and a scan can be proven to
 *  have come from the same definition. Encoded into the sheet's QR. */
export function geometryKey(g) {
  return `${g.formKey}.${g.paper}.x${g.partitions}.${g.itemCount}.${GEOMETRY_VERSION}`;
}

/** Bump whenever any printed coordinate changes. A scan whose QR carries a
 *  different version is refused rather than read against the wrong grid.
 *
 *  3, the auto fit. Every pitch, every bubble and every column count is now
 *  solved against the paper instead of snapped to one of four fixed forms.
 *
 *  4, the cut. The millimetre space is the slip's and not the paper's, and
 *  the margins, the corner markers and the header step down with the slip.
 *  A whole page sheet keeps every coordinate version 3 gave it but one, the
 *  timing channel, which is now measured out of the left margin rather than
 *  fixed at 20 mm, and one moved mark is a different sheet. */
export const GEOMETRY_VERSION = 4;
