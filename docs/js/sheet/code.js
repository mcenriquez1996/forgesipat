/**
 * code.js
 * The machine readable mark that says which sheet this is.
 *
 * WHY THIS EXISTS
 *
 * Until now the sheet printed its identity as a line of small text and
 * nothing ever read it. The scanner built a grid from whichever test was
 * open on the phone and sampled the paper under the camera at those
 * coordinates, whatever paper it happened to be. Hand it last week's 30 item
 * sheet with this week's 40 item test open and it does not refuse, it reads
 * forty positions off a thirty item grid and hands back a confident score.
 * That is the one unrecoverable failure in this product, and it was wide
 * open.
 *
 * So the sheet now carries 26 cells that the scanner reads through the same
 * homography it fitted to the four corner markers, with the same sampling
 * the answer bubbles use. If what they say is not what the open test says,
 * the scan is refused and the teacher is told what the paper actually is.
 *
 * WHY NOT A QR
 *
 * A QR would need an encoder and a decoder, and a decoder is Reed Solomon,
 * perspective search and format parsing, around a thousand lines that must
 * work offline on a cheap phone. None of that work is needed here. By the
 * time this mark is read the four markers have already been found and the
 * homography already fitted, so every cell's position in the photograph is
 * known to a fraction of a millimetre. All that is left is to look.
 *
 * WHAT IT CARRIES
 *
 * Seventeen bits of payload, which is the whole geometry, because the grid
 * is SOLVED from these four numbers rather than stored. Plus a seven bit
 * check so a misread is refused rather than acted on, and two cells of known
 * colour so the reader has this sheet's own black and white to measure
 * against instead of a constant from another photograph.
 */

/** Cells in the mark. Thirteen across, two down. */
export const CODE_COLS = 13;
export const CODE_ROWS = 2;
export const CODE_BITS = CODE_COLS * CODE_ROWS;

/** Millimetres. A cell is half a bubble, and the reader samples the middle
 *  half of it, which leaves a clear margin for ink spread and for blur. */
export const CODE_CELL = 1.8;
export const CODE_SAMPLE_R = 0.55;

/** Where each field sits. First two cells are the colour references. */
const REF_BLACK = 0;
const REF_WHITE = 1;
const FIELDS = [
  { name: 'itemCount',  at: 2,  bits: 7, min: 1, max: 100 },
  { name: 'options',    at: 9,  bits: 2, min: 2, max: 5 },
  { name: 'partitions', at: 11, bits: 2, min: 1, max: 4 },
  { name: 'paperIndex', at: 13, bits: 2, min: 0, max: 3 },
  { name: 'version',    at: 15, bits: 4, min: 0, max: 15 },
];
const CHECK_AT = 19;
const CHECK_BITS = 7;

/**
 * A seven bit shift register check over the payload bits.
 *
 * Not a sum. Two sheets that differ only by swapping an item count of 40 for
 * one of 20 have payloads a few bits apart, and a sum would let a one bit
 * misread turn one into the other. A shift register with feedback spreads
 * every input bit across the whole check.
 */
function check7(bits) {
  let h = 0x2a;
  for (const b of bits) {
    const top = (h >> 6) & 1;
    h = ((h << 1) & 0x7f) | (b ? 1 : 0);
    if (top) h ^= 0x09;
  }
  return h & 0x7f;
}

const payloadBits = (cells) => {
  const out = [];
  for (const f of FIELDS) for (let i = 0; i < f.bits; i++) out.push(cells[f.at + i]);
  return out;
};

const put = (cells, at, bits, value) => {
  for (let i = 0; i < bits; i++) cells[at + i] = (value >> (bits - 1 - i)) & 1;
};
const get = (cells, at, bits) => {
  let v = 0;
  for (let i = 0; i < bits; i++) v = (v << 1) | (cells[at + i] & 1);
  return v;
};

/**
 * Build the 26 cells for one sheet.
 * @param {{itemCount:number, options:number, partitions:number,
 *          paperIndex:number, version:number}} spec
 * @returns {number[]} 0 or 1 per cell
 */
export function encodeCode(spec) {
  const cells = new Array(CODE_BITS).fill(0);
  cells[REF_BLACK] = 1;
  cells[REF_WHITE] = 0;
  put(cells, 2, 7, spec.itemCount - 1);
  put(cells, 9, 2, spec.options - 2);
  put(cells, 11, 2, spec.partitions - 1);
  put(cells, 13, 2, spec.paperIndex);
  put(cells, 15, 4, spec.version);
  put(cells, CHECK_AT, CHECK_BITS, check7(payloadBits(cells)));
  return cells;
}

/**
 * Read 26 cells back.
 *
 * Returns ok false rather than a guess whenever anything is off, because a
 * mark that cannot be read is a sheet that cannot be trusted, and a sheet
 * that cannot be trusted must not be graded.
 *
 * @param {number[]} cells 0 or 1 per cell
 * @returns {{ok:boolean, reason?:string, spec?:object}}
 */
export function decodeCode(cells) {
  if (!Array.isArray(cells) || cells.length !== CODE_BITS) {
    return { ok: false, reason: 'the mark is the wrong size' };
  }
  if (cells[REF_BLACK] !== 1 || cells[REF_WHITE] !== 0) {
    return { ok: false, reason: 'the mark did not read as a mark' };
  }
  if (get(cells, CHECK_AT, CHECK_BITS) !== check7(payloadBits(cells))) {
    return { ok: false, reason: 'the mark did not check out' };
  }
  const spec = {
    itemCount: get(cells, 2, 7) + 1,
    options: get(cells, 9, 2) + 2,
    partitions: get(cells, 11, 2) + 1,
    paperIndex: get(cells, 13, 2),
    version: get(cells, 15, 4),
  };
  for (const f of FIELDS) {
    const v = spec[f.name];
    if (v < f.min || v > f.max) return { ok: false, reason: `the mark gave an impossible ${f.name}` };
  }
  return { ok: true, spec };
}

/** The fields a reader compares, in the order a teacher would notice them. */
export const CODE_FIELDS = FIELDS.map(f => f.name);
