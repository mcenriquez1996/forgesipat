/**
 * progress.js
 * One learner across every test in a class, and the class across every test.
 *
 * A single test tells a teacher who failed. A series tells them whether
 * anything they did about it worked, which is the only question worth
 * asking after the second test. Identity across tests is the student number
 * inside one class, because that is the number the learner shades and the
 * only one the paper carries.
 *
 * Pure functions. Give it exams and papers, it gives back series.
 */

import { scorePaper, bandFor } from './analysis.js';

/** Exams of one class, oldest first, so a series reads left to right. */
export function orderedExams(exams, sectionId) {
  return exams
    .filter(e => e.sectionId === sectionId)
    .sort((a, b) => (a.at || 0) - (b.at || 0));
}

/**
 * The series for one learner.
 * A test the learner has no paper in is a gap, not a zero. Marking an absence
 * as zero is how a progress chart tells a lie that follows a child all year.
 */
export function learnerSeries(exams, papers, no, name) {
  const tests = [];
  for (const ex of exams) {
    const paper = papers.find(p => p.examId === ex.id && p.no === no);
    if (!paper) {
      tests.push({ examId: ex.id, title: ex.title, at: ex.at, taken: false });
      continue;
    }
    scorePaper(paper, ex);
    const classMean = meanPct(papers.filter(p => p.examId === ex.id), ex);
    tests.push({
      examId: ex.id, title: ex.title, at: ex.at, taken: true,
      score: paper.score, of: paper.keyed || ex.items,
      pct: paper.pct, flags: paper.flags || 0,
      classMean,
      aboveClass: classMean != null ? paper.pct - classMean : null,
      paper,
    });
  }

  const taken = tests.filter(t => t.taken);
  const latest = taken[taken.length - 1] || null;
  const previous = taken[taken.length - 2] || null;
  const pcts = taken.map(t => t.pct);

  return {
    no, name: name || null,
    tests, taken: taken.length,
    latest, previous,
    delta: latest && previous ? latest.pct - previous.pct : null,
    best: pcts.length ? Math.max(...pcts) : null,
    mean: pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null,
    trend: trendOf(pcts),
    band: latest ? bandFor(latest.pct) : null,
  };
}

/**
 * Improving, steady or slipping, decided on the whole run rather than on the
 * last pair. Two tests apart by a point is noise, and calling that progress
 * is the fastest way to make a progress tracker worthless.
 */
export function trendOf(pcts) {
  if (pcts.length < 2) return { code: 'new', label: 'First test on record', tone: 'idle', change: null };
  const half = Math.max(1, Math.floor(pcts.length / 2));
  const early = pcts.slice(0, half);
  const late = pcts.slice(-half);
  const a = early.reduce((x, y) => x + y, 0) / early.length;
  const b = late.reduce((x, y) => x + y, 0) / late.length;
  const change = b - a;
  if (change >= 5) return { code: 'up', label: 'Improving', tone: 'good', change };
  if (change <= -5) return { code: 'down', label: 'Slipping', tone: 'bad', change };
  return { code: 'flat', label: 'Holding steady', tone: 'warn', change };
}

/** Every learner in the class, weakest latest score first. */
export function sectionProgress(exams, papers, roster) {
  const nos = new Set();
  for (const p of papers) if (p.no != null) nos.add(p.no);
  for (const k of Object.keys(roster || {})) nos.add(+k);

  return [...nos]
    .sort((a, b) => a - b)
    .map(no => learnerSeries(exams, papers, no, roster?.[String(no)] || null))
    .filter(s => s.taken > 0);
}

/** The class mean percentage, test by test, oldest first. */
export function classTrend(exams, papers) {
  return exams.map(ex => {
    const inTest = papers.filter(p => p.examId === ex.id);
    return {
      examId: ex.id, title: ex.title, at: ex.at,
      n: inTest.length,
      mps: meanPct(inTest, ex),
    };
  });
}

/**
 * One competency, followed across every test that measured it. This is what
 * tells a teacher whether the reteaching landed.
 */
export function competencyHistory(exams, papers, no, byCode) {
  const seen = new Map();
  for (const ex of exams) {
    const paper = papers.find(p => p.examId === ex.id && p.no === no);
    const groups = new Map();
    for (let q = 1; q <= ex.items; q++) {
      const code = ex.blueprint?.[q];
      if (!code) continue;
      if (!groups.has(code)) groups.set(code, []);
      groups.get(code).push(q);
    }
    for (const [code, items] of groups) {
      if (!seen.has(code)) {
        const meta = byCode?.get?.(code) || null;
        seen.set(code, {
          code,
          text: meta?.text || code,
          week: meta?.week ?? null,
          weekLabel: meta?.weekLabel ?? null,
          points: [],
        });
      }
      if (!paper) continue;
      let right = 0, scored = 0;
      for (const q of items) {
        if (String(paper.status?.[q] || '').startsWith('flag')) continue;
        if (!ex.key[q]) continue;
        scored++;
        if (paper.marks?.[q] === ex.key[q]) right++;
      }
      if (scored) {
        seen.get(code).points.push({
          examId: ex.id, title: ex.title, at: ex.at,
          right, of: scored, pct: (right / scored) * 100,
        });
      }
    }
  }

  return [...seen.values()]
    .filter(c => c.points.length)
    .map(c => {
      const pcts = c.points.map(p => p.pct);
      const latest = c.points[c.points.length - 1];
      const previous = c.points[c.points.length - 2] || null;
      return {
        ...c, latest, previous,
        delta: previous ? latest.pct - previous.pct : null,
        trend: trendOf(pcts),
        reached: latest.pct >= 75,
      };
    })
    .sort((a, b) => a.latest.pct - b.latest.pct);
}

function meanPct(papers, exam) {
  const vals = papers.map(p => (scorePaper(p, exam), p.pct)).filter(v => Number.isFinite(v));
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}
