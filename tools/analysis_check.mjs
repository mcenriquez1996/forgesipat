/**
 * analysis_check.mjs
 * A hand worked case for analysis.js, so the numbers the teacher signs are
 * checked against arithmetic done on paper, not against the code that
 * produced them.
 *
 * Run with: node tools/analysis_check.mjs
 */
import {
  scorePaper, classStats, itemAnalysis, kr20, competencyRollup, toCsv,
} from '../docs/js/app/analysis.js';

let failures = 0;
function eq(label, got, want, tol = 1e-9) {
  const ok = typeof want === 'number' ? Math.abs(got - want) <= tol : got === want;
  if (!ok) { failures++; console.log(`  FAIL ${label}, got ${got}, want ${want}`); }
  else console.log(`  ok   ${label} = ${typeof got === 'number' ? +got.toFixed(4) : got}`);
}

const exam = { items: 5, key: { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'A' } };
const mk = (no, marks, status = {}) => ({ no, marks, status });

// Four papers. Paper 4 has one flagged item, which must stay out of every
// count rather than being guessed either way.
const papers = [
  mk(1, { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'A' }),            // 5 right
  mk(2, { 1: 'A', 2: 'B', 3: 'C', 4: 'A', 5: 'B' }),            // 3 right
  mk(3, { 1: 'A', 2: 'C', 3: 'C', 4: 'A', 5: 'B' }),            // 2 right
  mk(4, { 1: 'B', 2: 'C', 3: 'C', 4: 'A' }, { 5: 'flag_faint' }), // 1 right, 1 flagged
];
papers.forEach(p => scorePaper(p, exam));

console.log('scoring');
eq('paper 1 score', papers[0].score, 5);
eq('paper 2 score', papers[1].score, 3);
eq('paper 3 score', papers[2].score, 2);
eq('paper 4 score', papers[3].score, 1);
eq('paper 4 keyed items', papers[3].keyed, 4);
eq('paper 4 flags', papers[3].flags, 1);
eq('paper 4 percent is out of 4 not 5', papers[3].pct, 25, 1e-9);

console.log('class');
const cs = classStats(papers, exam);
eq('n', cs.n, 4);
eq('mean', cs.mean, (5 + 3 + 2 + 1) / 4);             // 2.75
eq('MPS', cs.mps, (2.75 / 5) * 100);                   // 55
eq('band', cs.band.label, 'Average');
eq('flags across the class', cs.flags, 1);
eq('passing at 75 percent', cs.passing, 1);

console.log('items');
const rows = itemAnalysis(papers, exam);
// Item 1, three of four correct, nobody flagged.
eq('Q1 p', rows[0].p, 3 / 4);
eq('Q1 answered', rows[0].answered, 4);
eq('Q1 chose A', rows[0].counts.A, 3);
eq('Q1 chose B', rows[0].counts.B, 1);
// Item 3, everybody correct, so it discriminates nothing.
eq('Q3 p', rows[2].p, 1);
eq('Q3 verdict', rows[2].verdict.label, 'Revise, too easy');
// Item 5 lost one paper to a flag, so it is scored out of three.
eq('Q5 answered', rows[4].answered, 3);
eq('Q5 flagged', rows[4].flagged, 1);
eq('Q5 p, reported to four places', rows[4].p, 1 / 3, 1e-4);
// Upper and lower groups on four papers, 27 percent rounds to one each.
// Q4, top paper right, bottom paper wrong, so D is a clean 1.
eq('Q4 D', rows[3].D, 1);
eq('Q4 verdict', rows[3].verdict.label, 'Retain');

console.log('band boundaries, where floating point bites');
{
  // Twenty papers, groups of five. The strong group gets four of five, the
  // weak group gets three of five, so D is exactly 0.20 and the decision
  // must be Revise. Computed raw, that subtraction lands just under 0.20.
  const ex2 = { items: 1, key: { 1: 'A' } };
  const ps = [];
  // ten strong papers, used to fill the ranking, four of the top five correct
  const topMarks = ['A', 'A', 'A', 'A', 'B'];
  const botMarks = ['A', 'A', 'A', 'B', 'B'];
  topMarks.forEach((m, i) => ps.push({ no: i + 1, score: 100 - i, marks: { 1: m }, status: {} }));
  for (let i = 0; i < 10; i++) ps.push({ no: 20 + i, score: 50, marks: { 1: 'A' }, status: {} });
  botMarks.forEach((m, i) => ps.push({ no: 90 + i, score: 5 - i, marks: { 1: m }, status: {} }));
  const r = itemAnalysis(ps, ex2)[0];
  eq('D is exactly two tenths', r.D, 0.2);
  eq('and that is Revise, not Reject', r.verdict.label, 'Revise');
}

console.log('reliability');
const kr = kr20(papers, exam, rows);
eq('KR-20 withheld on four papers', kr.ok, false);

console.log('competencies');
const blueprint = { 1: 'G7-T3-W01-1', 2: 'G7-T3-W01-1', 3: 'G7-T3-W02-1', 4: 'G7-T3-W02-1', 5: 'G7-T3-W02-1' };
const byCode = new Map([
  ['G7-T3-W01-1', { text: 'Add and subtract integers', grade: 7, week: 1, topic: 'Integers' }],
  ['G7-T3-W02-1', { text: 'Multiply and divide integers', grade: 7, week: 2, topic: 'Integers' }],
]);
const roll = competencyRollup(papers, exam, blueprint, byCode);
eq('two competencies', roll.length, 2);
const w1 = roll.find(r => r.code === 'G7-T3-W01-1');
const w2 = roll.find(r => r.code === 'G7-T3-W02-1');
// W1 covers items 1 and 2. Correct answers: p1 2, p2 2, p3 1, p4 0 = 5 of 8.
eq('W1 MPS', w1.mps, (5 / 8) * 100);
eq('W1 learners below 75 percent', w1.strugglers.length, 2);
// W2 covers items 3, 4, 5. Paper 4 has a flag there, so it is scored out of 2.
eq('W2 flagged count', w2.flagged, 1);
eq('W2 carries the week', w2.week, 2);
eq('weakest competency sorts first', roll[0].code, w1.mps <= w2.mps ? 'G7-T3-W01-1' : 'G7-T3-W02-1');

console.log('export');
const csv = toCsv(papers, exam, { 1: 'Dela Cruz, Ana' });
const line4 = csv.split('\r\n')[4];
eq('a flagged item exports as FLAG, never as a letter', line4.endsWith('FLAG'), true);
eq('roster name reaches the csv', csv.split('\r\n')[1].includes('Dela Cruz, Ana'), true);

console.log('');
if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
console.log('analysis_check, every case passed');
