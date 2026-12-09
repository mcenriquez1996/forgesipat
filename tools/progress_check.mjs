/**
 * progress_check.mjs
 * The tracker, the feedback and the reports, checked against cases worked by
 * hand. These three decide what a parent reads, so they are checked the same
 * way the scores are.
 *
 * Run with: node tools/progress_check.mjs
 */
import { scorePaper, classStats, itemAnalysis, kr20, competencyRollup, learnerCompetencies, bandFor }
  from '../docs/js/app/analysis.js';
import { orderedExams, learnerSeries, sectionProgress, classTrend, competencyHistory, trendOf }
  from '../docs/js/app/progress.js';
import { parentFeedback, classFeedback, quickLine } from '../docs/js/app/feedback.js';
import { parentReport, itemAnalysisReport, classReport, bandCounts } from '../docs/js/app/reports.js';

let failures = 0;
function eq(label, got, want, tol = 1e-9) {
  const ok = typeof want === 'number' ? Math.abs(got - want) <= tol : got === want;
  if (!ok) { failures++; console.log(`  FAIL ${label}\n       got  ${got}\n       want ${want}`); }
  else console.log(`  ok   ${label}${typeof got === 'number' ? ' = ' + (+got.toFixed(3)) : ''}`);
}
function has(label, haystack, needle) {
  const ok = String(haystack).includes(needle);
  if (!ok) { failures++; console.log(`  FAIL ${label}, did not find "${needle}"`); }
  else console.log(`  ok   ${label}`);
}
function lacks(label, haystack, needle) {
  const ok = !String(haystack).includes(needle);
  if (!ok) { failures++; console.log(`  FAIL ${label}, found "${needle}" and should not have`); }
  else console.log(`  ok   ${label}`);
}

/* ---------------------------------------------------------------- fixture */

const SID = 'sec1';
const codeA = 'G9-T3-W01-1', codeB = 'G9-T3-W02-1';
const byCode = new Map([
  [codeA, { text: 'Illustrate similarity of polygons', grade: 9, week: 1, weekLabel: '1', topic: 'Similarity' }],
  [codeB, { text: 'Solve problems involving triangle similarity', grade: 9, week: 2, weekLabel: '2 to 3', topic: 'Similarity' }],
]);

const mkExam = (id, title, at) => ({
  id, sectionId: SID, title, at, items: 4, paper: 'a4', options: 4,
  key: { 1: 'A', 2: 'B', 3: 'C', 4: 'D' },
  blueprint: { 1: codeA, 2: codeA, 3: codeB, 4: codeB },
});
const e1 = mkExam('e1', 'First Periodical Test', 1000);
const e2 = mkExam('e2', 'Second Periodical Test', 2000);
const e3 = mkExam('e3', 'Third Periodical Test', 3000);
const exams = [e3, e1, e2];   // deliberately out of order

const mkPaper = (examId, no, marks, status = {}) => ({ id: examId + no, examId, no, marks, status });

// Learner 1 climbs, 25 then 50 then 100.
// Learner 2 is absent in the middle test, so that test must be a gap.
// Learner 3 slides, 100 then 75 then 25.
const papers = [
  mkPaper('e1', 1, { 1: 'A', 2: 'X', 3: 'X', 4: 'X' }),
  mkPaper('e2', 1, { 1: 'A', 2: 'B', 3: 'X', 4: 'X' }),
  mkPaper('e3', 1, { 1: 'A', 2: 'B', 3: 'C', 4: 'D' }),

  mkPaper('e1', 2, { 1: 'A', 2: 'B', 3: 'C', 4: 'X' }),
  mkPaper('e3', 2, { 1: 'A', 2: 'B', 3: 'X', 4: 'X' }),

  mkPaper('e1', 3, { 1: 'A', 2: 'B', 3: 'C', 4: 'D' }),
  mkPaper('e2', 3, { 1: 'A', 2: 'B', 3: 'C', 4: 'X' }),
  mkPaper('e3', 3, { 1: 'A', 2: 'X', 3: 'X', 4: 'X' }),
];
const roster = { 1: 'Dela Cruz, Ana', 2: 'Bautista, Mia', 3: 'Santos, Luis' };

/* ---------------------------------------------------------------- order */

console.log('ordering');
const ord = orderedExams(exams, SID);
eq('oldest first', ord.map(e => e.id).join(','), 'e1,e2,e3');
eq('another class is left out', orderedExams(exams, 'other').length, 0);

/* ---------------------------------------------------------------- series */

console.log('one learner across tests');
const s1 = learnerSeries(ord, papers, 1, roster[1]);
eq('three tests listed', s1.tests.length, 3);
eq('three taken', s1.taken, 3);
eq('first was 25 percent', s1.tests[0].pct, 25);
eq('last was 100 percent', s1.latest.pct, 100);
eq('delta on the last pair', s1.delta, 50);
eq('best', s1.best, 100);
eq('trend reads as improving', s1.trend.code, 'up');

const s2 = learnerSeries(ord, papers, 2, roster[2]);
eq('the missed test is listed', s2.tests.length, 3);
eq('and marked not taken', s2.tests[1].taken, false);
eq('an absence is never a zero', s2.tests[1].score, undefined);
eq('only the sat tests count', s2.taken, 2);

const s3 = learnerSeries(ord, papers, 3, roster[3]);
eq('a falling learner reads as slipping', s3.trend.code, 'down');

console.log('trend thresholds');
eq('a four point rise is still steady', trendOf([50, 54]).code, 'flat');
eq('a five point rise is improving', trendOf([50, 55]).code, 'up');
eq('a five point fall is slipping', trendOf([55, 50]).code, 'down');
eq('one test alone has no trend', trendOf([70]).code, 'new');

/* ---------------------------------------------------------------- class */

console.log('the class');
const trend = classTrend(ord, papers);
eq('three tests in the trend', trend.length, 3);
// First test, learners scored 25, 75 and 100, so the mean is 66.666...
eq('first test class mean', trend[0].mps, (25 + 75 + 100) / 3, 1e-9);
eq('middle test counted only those present', trend[1].n, 2);
eq('a learner is measured against the class', s1.tests[0].aboveClass, 25 - (25 + 75 + 100) / 3, 1e-9);

const everyone = sectionProgress(ord, papers, roster);
eq('three learners tracked', everyone.length, 3);
eq('names carried through', everyone.find(x => x.no === 1).name, 'Dela Cruz, Ana');

/* ---------------------------------------------------------------- competencies */

console.log('competency history');
const hist = competencyHistory(ord, papers, 1, byCode);
eq('two competencies followed', hist.length, 2);
const hb = hist.find(h => h.code === codeB);
eq('three readings on the second one', hb.points.length, 3);
eq('it ends at 100 percent', hb.latest.pct, 100);
eq('and it is reached', hb.reached, true);
eq('the week label travels with it', hb.weekLabel, '2 to 3');

/* ---------------------------------------------------------------- feedback */

console.log('feedback for a parent');
const p1 = papers.find(p => p.examId === 'e3' && p.no === 1);
p1.name = roster[1];
scorePaper(p1, e3);
const comps1 = learnerCompetencies(p1, e3, e3.blueprint, byCode);
const materials = { [codeA]: [{ name: 'Learning Activity Sheet', forWhom: 'learner' }], [codeB]: [] };
const fbEn = parentFeedback({ paper: p1, exam: e3, series: s1, competencies: comps1, materials, lang: 'en' });

has('names the learner', fbEn.greeting, 'Dela Cruz, Ana');
has('states the raw score', fbEn.lines[0], '4 of 4');
has('states the percent', fbEn.lines[0], '100 percent');
has('compares with the class', fbEn.lines.join(' '), 'the class');
has('reports the movement', fbEn.lines.join(' '), 'better');
eq('nothing to reteach, so one encouragement', fbEn.home.length, 1);
eq('no unresolved note on a clean paper', fbEn.note, null);

const joined = [fbEn.greeting, ...fbEn.lines, ...fbEn.praise, ...fbEn.work, ...fbEn.home].join(' ');
lacks('a parent is never shown MPS', joined, 'MPS');
lacks('a parent is never shown a discrimination index', joined, 'discrimination');
lacks('a parent is never shown a band name', joined, 'mastery');
lacks('house rule, no colon in the copy', joined, ':');
lacks('house rule, no semicolon in the copy', joined, ';');
lacks('house rule, no em dash in the copy', joined, '—');
lacks('house rule, no en dash in the copy', joined, '–');

// A weak paper must name the work and point at the material.
const p3 = papers.find(p => p.examId === 'e3' && p.no === 3);
p3.name = roster[3];
scorePaper(p3, e3);
const comps3 = learnerCompetencies(p3, e3, e3.blueprint, byCode);
const fb3 = parentFeedback({ paper: p3, exam: e3, series: s3, competencies: comps3, materials, lang: 'en' });
has('a weak paper names what to work on', fb3.work.join(' '), 'Needs more practice to');
has('and a competency reads as a verb phrase, not a noun', fb3.work.join(' '), 'practice to solve problems');
has('and points at the written material', fb3.home.join(' '), 'Learning Activity Sheet');
has('a slipping learner is told so gently', fb3.lines.join(' '), 'more practice would help');

console.log('feedback in Filipino');
const fbFil = parentFeedback({ paper: p3, exam: e3, series: s3, competencies: comps3, materials, lang: 'fil' });
has('greets in Filipino', fbFil.greeting, 'Mahal na magulang');
has('states the score in Filipino', fbFil.lines[0], 'Nakasagot nang tama');
has('the competency keeps the curriculum wording', fbFil.work.join(' '), 'Solve problems involving triangle similarity');
has('and the Filipino wraps around it', fbFil.work.join(' '), 'Kailangan pa niya ng tulong dito');
const joinedFil = [fbFil.greeting, ...fbFil.lines, ...fbFil.work, ...fbFil.home].join(' ');
lacks('house rule holds in Filipino too', joinedFil, ';');
lacks('and no colon', joinedFil, ':');

console.log('an unresolved answer is always disclosed');
const pf = mkPaper('e3', 9, { 1: 'A', 2: 'B', 3: 'C' }, { 4: 'flag_faint' });
pf.name = 'Flagged, Fe';
scorePaper(pf, e3);
const fbF = parentFeedback({ paper: pf, exam: e3, series: null, competencies: [], materials, lang: 'en' });
has('the parent is told, not quietly scored', fbF.note, 'could not be read clearly');
has('and told it was not guessed', fbF.note, 'rather than guessed');

console.log('feedback for a teacher');
const inE3 = papers.filter(p => p.examId === 'e3');
inE3.forEach(p => scorePaper(p, e3));
const rows = itemAnalysis(inE3, e3);
const stats = classStats(inE3, e3);
const roll = competencyRollup(inE3, e3, e3.blueprint, byCode);
const cf = classFeedback({ stats, rows, roll, materials, lang: 'en' });
has('the teacher does get the MPS', cf.lines[0], 'mean percentage score');
has('and how many passed', cf.lines[1], 'learners reached 75 percent');
has('and what to reteach first', cf.actions.join(' '), 'Reteach');

console.log('the one line after a scan');
has('a flagged paper asks for eyes first', quickLine(pf, e3, null, 'en'), 'need your eyes');
has('a moved learner is told by how much', quickLine(p1, e3, s1, 'en'), 'Up 50 points');

/* ---------------------------------------------------------------- reports */

console.log('the documents');
const base = { school: 'Sampaguita National High School', teacher: 'G. Reyes', section: { id: SID, name: 'Grade 9 Sampaguita', grade: 9 } };

const parentHtml = parentReport({ ...base, exam: e3, paper: p1, series: s1, competencies: comps1, feedback: fbEn, lang: 'en' });
has('the parent page carries the school', parentHtml, 'Sampaguita National High School');
has('and the teacher above the signature', parentHtml, 'G. Reyes');
has('and a reply slip to sign', parentHtml, 'Reply slip');
has('and a line for the parent', parentHtml, 'Signature of parent or guardian');
has('and the sparkline, since there are three tests', parentHtml, 'rp-spark');
has('the pass line is drawn and labelled', parentHtml, 'pass at 75');
lacks('a name with markup in it cannot break the page', parentReport({ ...base, exam: e3, paper: { ...p1, name: '<script>x</script>' }, series: s1, competencies: comps1, feedback: fbEn, lang: 'en' }), '<script>');

const itemHtml = itemAnalysisReport({ ...base, exam: e3, rows, stats, kr: kr20(inE3, e3, rows), opts: 4 });
has('the item report names itself', itemHtml, 'Item analysis');
has('it holds a row per item', itemHtml, '<tbody>');
has('it explains p and D in words', itemHtml, 'How to read this');
has('it leaves room for the head teacher', itemHtml, 'Head teacher or department head');
has('KR-20 is shown as held back on three papers', itemHtml, 'held back');

const classHtml = classReport({ ...base, exam: e3, stats, roll, bands: bandCounts(inE3, bandFor), feedback: cf, trend });
has('the test report names itself', classHtml, 'Test report');
has('it states the mastery level', classHtml, 'Mastery level');
has('it shows the spread', classHtml, 'How the class is spread');
has('it says what to do next', classHtml, 'What to do next');
has('it lists competencies least mastered first', classHtml, 'least mastered first');

console.log('band counts');
const counts = bandCounts(inE3, bandFor);
eq('every paper lands in exactly one band', counts.reduce((a, b) => a + b.n, 0), inE3.length);

console.log('');
if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
console.log('progress_check, every case passed');
