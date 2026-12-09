/**
 * identity.js
 * Read the student number and the set off the sheet, so a paper matches
 * itself to a learner and the teacher never types a name during scanning.
 *
 * Same rule as the answers. Two thresholds, and anything unclear is flagged
 * rather than guessed, because a paper filed against the wrong learner is
 * every bit as damaging as a wrong score.
 */

import { sampleBubble } from './sample.js';
import { DEFAULTS } from './classify.js';

/**
 * @returns {{studentNo:number|null, set:string|null, status:string, detail:object}}
 */
export function readIdentity(gray, H, geometry, mmPerPx, t = DEFAULTS) {
  const tens = pickDigit(gray, H, geometry.idBubbles.filter(b => b.digit === 'tens'), mmPerPx, t);
  const units = pickDigit(gray, H, geometry.idBubbles.filter(b => b.digit === 'units'), mmPerPx, t);
  const set = pickSet(gray, H, geometry.setBubbles, mmPerPx, t);

  let studentNo = null;
  let status = 'ok';

  if (tens.value === null || units.value === null) {
    status = (tens.reason === 'blank' && units.reason === 'blank') ? 'blank' : 'flag_number';
  } else {
    studentNo = tens.value * 10 + units.value;
  }

  return {
    studentNo,
    set: set.value,
    status,
    detail: { tens, units, set },
  };
}

function pickDigit(gray, H, bubbles, mmPerPx, t) {
  const fills = bubbles.map(b => ({ v: b.value, fill: sampleBubble(gray, H, b, mmPerPx).fill }));
  return decide(fills, t, 'v');
}

function pickSet(gray, H, bubbles, mmPerPx, t) {
  // A quarter slip has no width for the set bubbles, so the geometry draws
  // none and the sheet can only ever have been set A. Saying so beats
  // flagging every paper in the class for a question the sheet never asked.
  if (!bubbles.length) return { value: 'A', reason: 'single_set', fills: [] };
  const fills = bubbles.map(b => ({ v: b.set, fill: sampleBubble(gray, H, b, mmPerPx).fill }));
  return decide(fills, t, 'v');
}

function decide(fills, t, key) {
  const ranked = [...fills].sort((a, b) => b.fill - a.fill);
  const strong = ranked.filter(r => r.fill >= t.high);
  if (strong.length > 1) return { value: null, reason: 'multi', fills };
  if (strong.length === 1) {
    const second = ranked[1] ? ranked[1].fill : 0;
    if (second >= t.low && strong[0].fill - second < t.leadGap) {
      return { value: null, reason: 'close', fills };
    }
    return { value: strong[0][key], reason: 'ok', fills };
  }
  if (ranked[0].fill < t.low) return { value: null, reason: 'blank', fills };
  return { value: null, reason: 'faint', fills };
}
