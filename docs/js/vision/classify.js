/**
 * classify.js
 *
 * TWO thresholds, never one.
 *
 *   above HIGH            marked
 *   below LOW             blank
 *   between, or ambiguous flagged, and NEVER guessed
 *
 * A silently wrong grade is the only unrecoverable failure in this product.
 * A teacher who finds one wrong score uninstalls and tells the staff room.
 * So the middle band is handed back to the human, every time.
 *
 * Erasure handling falls out of this design rather than needing its own
 * logic. An erased mark reads light and patchy, which LOW already rejects.
 */

export const DEFAULTS = {
  high: 0.42,     // fill ratio at or above this is a deliberate mark
  low: 0.16,      // below this is clean paper
  leadGap: 0.18,  // a winner must beat the runner up by this much
};

export const MARK = {
  BLANK: 'blank',
  MARKED: 'marked',
  FLAG_FAINT: 'flag_faint',
  FLAG_MULTI: 'flag_multi',
  FLAG_CLOSE: 'flag_close',
  FLAG_UNREAD: 'flag_unread',
};

/**
 * Resolve one item's options into a single answer or a flag.
 * @param {Array} samples the option records for one item, in A..E order
 * @param {object} [t] thresholds
 */
export function classifyItem(samples, t = DEFAULTS) {
  if (samples.some(s => !s.ok)) {
    return { mark: null, status: MARK.FLAG_UNREAD, confidence: 0, fills: samples.map(s => s.fill) };
  }

  const fills = samples.map(s => s.fill);
  const ranked = samples.map((s, i) => ({ i, fill: s.fill, option: s.option }))
                        .sort((a, b) => b.fill - a.fill);
  const top = ranked[0], second = ranked[1] || { fill: 0 };

  const strong = ranked.filter(r => r.fill >= t.high);

  if (strong.length > 1) {
    return { mark: null, status: MARK.FLAG_MULTI, options: strong.map(r => r.option), confidence: 0, fills };
  }
  if (strong.length === 1) {
    if (second.fill >= t.low && top.fill - second.fill < t.leadGap) {
      return { mark: null, status: MARK.FLAG_CLOSE, options: [top.option, second.option], confidence: 0, fills };
    }
    return { mark: top.option, status: MARK.MARKED, confidence: clamp01(top.fill - second.fill), fills };
  }
  if (top.fill < t.low) {
    return { mark: null, status: MARK.BLANK, confidence: clamp01(t.low - top.fill), fills };
  }
  // between LOW and HIGH. A real mark that is too faint to assert.
  return { mark: null, status: MARK.FLAG_FAINT, options: [top.option], confidence: 0, fills };
}

/** Group a flat sample list by item and classify each one. */
export function classifySheet(samples, t = DEFAULTS) {
  const byItem = new Map();
  for (const s of samples) {
    if (!byItem.has(s.item)) byItem.set(s.item, []);
    byItem.get(s.item).push(s);
  }
  const out = [];
  for (const [item, group] of [...byItem].sort((a, b) => a[0] - b[0])) {
    group.sort((a, b) => a.optionIndex - b.optionIndex);
    out.push({ item, ...classifyItem(group, t) });
  }
  return out;
}

/** A sheet is only committed when the teacher has seen every flag. */
export function summarise(results) {
  const flags = results.filter(r => String(r.status).startsWith('flag'));
  return {
    total: results.length,
    marked: results.filter(r => r.status === MARK.MARKED).length,
    blank: results.filter(r => r.status === MARK.BLANK).length,
    flagged: flags.length,
    flaggedItems: flags.map(r => r.item),
    needsReview: flags.length > 0,
  };
}

const clamp01 = v => Math.max(0, Math.min(1, v));
