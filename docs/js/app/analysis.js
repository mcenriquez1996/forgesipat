/**
 * analysis.js
 * Every number the paperwork needs, computed from the papers in hand.
 *
 * Nothing here touches the DOM, the camera or storage. Give it papers and a
 * key and it gives back scores, MPS, mastery, item analysis and the
 * competency rollup. That is deliberate, because these are the numbers a
 * teacher signs their name under, and a number you cannot test on its own is
 * a number you cannot defend.
 *
 * One rule runs through all of it. A FLAGGED item is not an answer. It is
 * never counted right, never counted wrong, and never silently guessed. It is
 * carried as unresolved and it is reported as unresolved.
 */

export const OPTIONS = ['A', 'B', 'C', 'D', 'E'];

/* ============================================================ scoring */

/**
 * Score one paper against the key.
 * Returns the same paper object, with score, wrong, blank, flags, pct.
 */
export function scorePaper(paper, exam) {
  let right = 0, wrong = 0, blank = 0, flags = 0, keyed = 0;
  for (let q = 1; q <= exam.items; q++) {
    const want = exam.key[q];
    const status = String(paper.status?.[q] || '');
    if (status.startsWith('flag')) { flags++; continue; }
    if (!want) continue;
    keyed++;
    const got = paper.marks?.[q];
    if (got == null) blank++;
    else if (got === want) right++;
    else wrong++;
  }
  paper.score = right;
  paper.wrong = wrong;
  paper.blank = blank;
  paper.flags = flags;
  paper.keyed = keyed;
  paper.pct = keyed ? (right / keyed) * 100 : 0;
  return paper;
}

/* ============================================================ MPS and mastery */

/**
 * DepEd mastery bands, read off the Mean Percentage Score. These are the
 * descriptive equivalents a division office expects printed beside the
 * figure, not a scale invented here.
 */
export const BANDS = [
  { min: 96, label: 'Mastered',                      short: 'Mastered' },
  { min: 86, label: 'Closely approximating mastery', short: 'Closely approximating' },
  { min: 66, label: 'Moving towards mastery',        short: 'Moving towards' },
  { min: 35, label: 'Average',                       short: 'Average' },
  { min: 15, label: 'Low',                           short: 'Low' },
  { min: 5,  label: 'Very low',                      short: 'Very low' },
  { min: 0,  label: 'Absolutely no mastery',         short: 'No mastery' },
];

export function bandFor(mps) {
  return BANDS.find(b => mps >= b.min) || BANDS[BANDS.length - 1];
}

export function classStats(papers, exam) {
  const n = papers.length;
  const items = Object.keys(exam.key).length || exam.items;
  if (!n) {
    return { n: 0, mean: 0, mps: 0, items, band: bandFor(0), sd: 0,
             flags: 0, unresolved: 0, passing: 0, failing: 0 };
  }
  const scores = papers.map(p => p.score || 0);
  const mean = scores.reduce((a, b) => a + b, 0) / n;
  const mps = items ? (mean / items) * 100 : 0;
  const varc = scores.reduce((a, s) => a + (s - mean) ** 2, 0) / n;
  const passing = papers.filter(p => (p.pct || 0) >= 75).length;
  return {
    n, mean, mps, items,
    band: bandFor(mps),
    sd: Math.sqrt(varc),
    flags: papers.reduce((a, p) => a + (p.flags || 0), 0),
    unresolved: papers.filter(p => (p.flags || 0) > 0).length,
    passing,
    failing: n - passing,
  };
}

/* ============================================================ item analysis */

/**
 * The upper and lower 27 percent analysis.
 *
 * Difficulty p is the share who answered correctly. Discrimination D is the
 * gap between the strong group and the weak group. A good item is one the
 * strong group gets and the weak group does not, which is the whole purpose
 * of an item, and D is how that becomes visible.
 *
 * Flagged papers are left out of both groups for that item only, and the
 * count left out travels with the row, so a thin number never reads as a
 * confident one.
 */
export function itemAnalysis(papers, exam) {
  const rows = [];
  const n = papers.length;
  if (!n) return rows;

  const ranked = [...papers].sort((a, b) => (b.score || 0) - (a.score || 0));
  const g = Math.max(1, Math.round(n * 0.27));
  const upper = ranked.slice(0, g);
  const lower = ranked.slice(-g);

  for (let q = 1; q <= exam.items; q++) {
    const want = exam.key[q] || null;
    const counts = Object.fromEntries(OPTIONS.map(o => [o, 0]));
    let blank = 0, flagged = 0, answered = 0, right = 0;

    for (const p of papers) {
      if (String(p.status?.[q] || '').startsWith('flag')) { flagged++; continue; }
      answered++;
      const got = p.marks?.[q];
      if (got == null) blank++;
      else {
        counts[got] = (counts[got] || 0) + 1;
        if (want && got === want) right++;
      }
    }

    const share = grp => {
      let ok = 0, seen = 0;
      for (const p of grp) {
        if (String(p.status?.[q] || '').startsWith('flag')) continue;
        seen++;
        if (want && p.marks?.[q] === want) ok++;
      }
      return seen ? ok / seen : 0;
    };

    const p = answered ? right / answered : 0;
    // Round before banding. On twenty papers the groups are five each, so a
    // true D of 0.20 arrives as 0.19999999999999996 and lands one band low,
    // which is the difference between Revise and Reject on a teacher's
    // signed item analysis.
    const D = want ? round4(share(upper) - share(lower)) : 0;

    rows.push({
      item: q,
      key: want,
      right, blank, flagged, answered,
      p: round4(p), D, counts,
      difficulty: difficultyLabel(round4(p)),
      verdict: verdictFor(round4(p), D, want),
      deadOptions: want ? OPTIONS.filter(o => o !== want && counts[o] === 0) : [],
      weakOptions: want ? OPTIONS.filter(o => o !== want && counts[o] > 0 &&
                                              counts[o] / Math.max(1, answered) < 0.05) : [],
    });
  }
  return rows;
}

const round4 = v => Math.round(v * 1e4) / 1e4;

function difficultyLabel(p) {
  if (p >= 0.86) return 'Very easy';
  if (p >= 0.71) return 'Easy';
  if (p >= 0.31) return 'Moderate';
  if (p >= 0.15) return 'Difficult';
  return 'Very difficult';
}

/**
 * Retain, revise or reject, on the usual bands for D, with the difficulty
 * extremes overriding. An item everybody gets right discriminates nothing,
 * however clean its D looks on a small class.
 */
function verdictFor(p, D, want) {
  if (!want) return { code: 'nokey', label: 'No key set', tone: 'idle' };
  if (p >= 0.95) return { code: 'revise', label: 'Revise, too easy', tone: 'warn' };
  if (p <= 0.10) return { code: 'revise', label: 'Revise, too hard', tone: 'warn' };
  if (D >= 0.40) return { code: 'retain', label: 'Retain', tone: 'good' };
  if (D >= 0.30) return { code: 'retain', label: 'Retain, light edit', tone: 'good' };
  if (D >= 0.20) return { code: 'revise', label: 'Revise', tone: 'warn' };
  if (D >= 0)    return { code: 'reject', label: 'Reject', tone: 'bad' };
  return { code: 'reject', label: 'Reject, is the key right?', tone: 'bad' };
}

/**
 * KR-20, reported only when there are enough papers and enough spread for it
 * to mean anything. A reliability figure taken from eight papers is
 * decoration, not evidence, so it is withheld rather than dressed up.
 */
export function kr20(papers, exam, rows) {
  const n = papers.length;
  const k = rows.filter(r => r.key).length;
  if (n < 10 || k < 5) {
    return { ok: false, reason: `Needs 10 papers and 5 keyed items, has ${n} and ${k}` };
  }
  const scores = papers.map(p => p.score || 0);
  const mean = scores.reduce((a, b) => a + b, 0) / n;
  const varc = scores.reduce((a, s) => a + (s - mean) ** 2, 0) / n;
  if (varc <= 0) {
    return { ok: false, reason: 'Every paper scored the same, reliability cannot be computed' };
  }
  const sumPQ = rows.filter(r => r.key).reduce((a, r) => a + r.p * (1 - r.p), 0);
  const value = (k / (k - 1)) * (1 - sumPQ / varc);
  return { ok: true, value, label: krLabel(value) };
}

function krLabel(v) {
  if (v >= 0.90) return 'Excellent';
  if (v >= 0.80) return 'Very good';
  if (v >= 0.70) return 'Good';
  if (v >= 0.60) return 'Acceptable';
  if (v >= 0.50) return 'Weak';
  return 'Unreliable';
}

/* ============================================================ competencies */

/**
 * The rollup the rest of the field does not do.
 *
 * A blueprint maps each item to a competency code. Out of that comes, per
 * competency, how the class did and exactly which learners did not reach it.
 * That list of learners is what a remediation plan is made of, and it is the
 * reason this app exists at all.
 */
export function competencyRollup(papers, exam, blueprint, byCode) {
  const groups = new Map();
  for (let q = 1; q <= exam.items; q++) {
    const code = blueprint?.[q];
    if (!code) continue;
    if (!groups.has(code)) groups.set(code, []);
    groups.get(code).push(q);
  }
  if (!groups.size) return [];

  const out = [];
  for (const [code, items] of groups) {
    const meta = byCode?.get?.(code) || null;
    let totalRight = 0, totalScored = 0, totalFlagged = 0;
    const strugglers = [];

    for (const p of papers) {
      let right = 0, scored = 0, flagged = 0;
      for (const q of items) {
        if (String(p.status?.[q] || '').startsWith('flag')) { flagged++; continue; }
        if (!exam.key[q]) continue;
        scored++;
        if (p.marks?.[q] === exam.key[q]) right++;
      }
      totalRight += right;
      totalScored += scored;
      totalFlagged += flagged;
      const pct = scored ? (right / scored) * 100 : null;
      if (pct !== null && pct < 75) {
        strugglers.push({ no: p.no, name: p.name || null, right, of: scored, pct });
      }
    }

    const mps = totalScored ? (totalRight / totalScored) * 100 : 0;
    out.push({
      code,
      text: meta?.text || code,
      grade: meta?.grade ?? null,
      week: meta?.week ?? null,
      weekLabel: meta?.weekLabel ?? null,
      topic: meta?.topic || null,
      strand: meta?.strand || null,
      items, mps,
      band: bandFor(mps),
      flagged: totalFlagged,
      strugglers: strugglers.sort((a, b) => a.pct - b.pct),
      reached: papers.length - strugglers.length,
    });
  }
  return out.sort((a, b) => a.mps - b.mps);
}

/**
 * One learner, broken down by competency. The class rollup answers "who
 * missed this competency". This answers the question a parent asks, which is
 * "what exactly did my child not get".
 */
export function learnerCompetencies(paper, exam, blueprint, byCode) {
  const groups = new Map();
  for (let q = 1; q <= exam.items; q++) {
    const code = blueprint?.[q];
    if (!code) continue;
    if (!groups.has(code)) groups.set(code, []);
    groups.get(code).push(q);
  }

  const out = [];
  for (const [code, items] of groups) {
    const meta = byCode?.get?.(code) || null;
    let right = 0, scored = 0, flagged = 0;
    for (const q of items) {
      if (String(paper.status?.[q] || '').startsWith('flag')) { flagged++; continue; }
      if (!exam.key[q]) continue;
      scored++;
      if (paper.marks?.[q] === exam.key[q]) right++;
    }
    out.push({
      code,
      text: meta?.text || code,
      topic: meta?.topic || null,
      grade: meta?.grade ?? null,
      week: meta?.week ?? null,
      weekLabel: meta?.weekLabel ?? null,
      items, right, of: scored, flagged,
      pct: scored ? (right / scored) * 100 : null,
      reached: scored ? (right / scored) * 100 >= 75 : null,
    });
  }
  return out.sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999));
}

/* ============================================================ export */

export function toCsv(papers, exam, roster) {
  const head = ['No', 'Name', 'Set', 'Score', 'Items keyed', 'Percent', 'Flagged'];
  for (let q = 1; q <= exam.items; q++) head.push('Q' + q);
  const lines = [head.join(',')];
  const sorted = [...papers].sort((a, b) => (a.no ?? 1e9) - (b.no ?? 1e9));
  for (const p of sorted) {
    const row = [
      p.no ?? '',
      csvCell(p.name || roster?.[p.no] || ''),
      p.set || '',
      p.score ?? 0,
      p.keyed ?? 0,
      (p.pct ?? 0).toFixed(1),
      p.flags ?? 0,
    ];
    for (let q = 1; q <= exam.items; q++) {
      const st = String(p.status?.[q] || '');
      row.push(st.startsWith('flag') ? 'FLAG' : (p.marks?.[q] || ''));
    }
    lines.push(row.join(','));
  }
  return lines.join('\r\n');
}

export function itemCsv(rows) {
  const head = ['Item', 'Key', 'Correct', 'Blank', 'Flagged', 'p', 'Difficulty',
                'D', 'Decision', ...OPTIONS.map(o => 'Chose ' + o)];
  const lines = [head.join(',')];
  for (const r of rows) {
    lines.push([
      r.item, r.key || '', r.right, r.blank, r.flagged,
      r.p.toFixed(3), r.difficulty, r.D.toFixed(3), csvCell(r.verdict.label),
      ...OPTIONS.map(o => r.counts[o] || 0),
    ].join(','));
  }
  return lines.join('\r\n');
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
