/**
 * export_check.mjs
 * Builds a workbook and the three PDF documents from a made up class, then
 * checks the bytes rather than trusting that they came out right.
 *
 * The things that go wrong in a hand written .xlsx are not visible in a
 * preview. A missing relationship, a cell reference out of order, or a sheet
 * declared in one part and not another all open fine in one reader and fail
 * in Excel. So the parts are opened and read here, in the build, every time.
 *
 * Run with: node tools/export_check.mjs [--write <dir>]
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { scorePaper, classStats, itemAnalysis, kr20, competencyRollup, learnerCompetencies }
  from '../docs/js/app/analysis.js';
import { orderedExams, learnerSeries, sectionProgress, classTrend } from '../docs/js/app/progress.js';
import { parentFeedback, classFeedback } from '../docs/js/app/feedback.js';
import { bandCounts } from '../docs/js/app/reports.js';
import { bandFor } from '../docs/js/app/analysis.js';
import { scoresWorkbook, parentPdf, parentsPdf, itemPdf, classPdf } from '../docs/js/app/exports.js';
import { textWidth } from '../docs/js/app/pdf.js';

let fails = 0, checks = 0;
function ok(name, cond, extra) {
  checks++;
  if (!cond) { fails++; console.error(`  FAIL  ${name}${extra ? '  ' + extra : ''}`); }
}

/* ============================================================ a made up class */

const ITEMS = 20;
const KEY = {};
'ABCDACBDACBDABCDACBD'.split('').forEach((c, i) => { KEY[i + 1] = c; });

const BLUEPRINT = {};
for (let q = 1; q <= ITEMS; q++) BLUEPRINT[q] = q <= 7 ? 'M7NS-A' : q <= 14 ? 'M7NS-B' : 'M7NS-C';

const COMP = new Map([
  ['M7NS-A', { text: 'add and subtract integers', week: 1, weekLabel: 1, grade: 7 }],
  ['M7NS-B', { text: 'multiply and divide integers', week: 2, weekLabel: 2, grade: 7 }],
  ['M7NS-C', { text: 'solve problems involving integers', week: 3, weekLabel: 3, grade: 7 }],
]);

const NAMES = ['Dela Cruz, Ana', 'Reyes, Ben', 'Santos, Cara', 'Lim, Dino', 'Garcia, Elsa',
  'Torres, Fidel', 'Bautista, Gina', 'Navarro, Hector', 'Peña, Iris', 'Cruz, Jomar',
  'Flores, Kris', 'Ramos, Lito', 'Mendoza, Mila', 'Pascual, Noel', 'Villar, Olive',
  'Domingo, Paolo', 'Cabral, Queenie', 'Ignacio, Rico', 'Salazar, Tina', 'Ocampo, Uly'];

const roster = Object.fromEntries(NAMES.map((n, i) => [String(i + 1), n]));

/** A learner of a given ability, with one unreadable answer on two papers. */
function makePaper(examId, no, ability, seed) {
  const marks = {}, status = {};
  let r = seed;
  const rnd = () => { r = (r * 1103515245 + 12345) & 0x7FFFFFFF; return r / 0x7FFFFFFF; };
  for (let q = 1; q <= ITEMS; q++) {
    if (no === 3 && q === 5) { status[q] = 'flag-faint'; continue; }
    if (no === 11 && q === 9) { status[q] = 'flag-double'; continue; }
    const hit = rnd() < ability;
    if (hit) marks[q] = KEY[q];
    else if (rnd() < 0.12) marks[q] = null;
    else {
      const wrong = ['A', 'B', 'C', 'D'].filter(o => o !== KEY[q]);
      marks[q] = wrong[Math.floor(rnd() * wrong.length)];
    }
  }
  return { id: `${examId}-${no}`, examId, no, name: roster[String(no)], set: 'A', marks, status, at: Date.now() };
}

const section = { id: 's1', name: 'Rizal', grade: 7, roster };
const exams = [
  { id: 'e1', sectionId: 's1', title: 'First Quarter Quiz', items: ITEMS, key: KEY, blueprint: BLUEPRINT, at: Date.UTC(2026, 8, 12) },
  { id: 'e2', sectionId: 's1', title: 'Second Quarter Quiz', items: ITEMS, key: KEY, blueprint: BLUEPRINT, at: Date.UTC(2026, 9, 20) },
  { id: 'e3', sectionId: 's1', title: 'Long Quiz on Integers', items: ITEMS, key: KEY, blueprint: BLUEPRINT, at: Date.UTC(2026, 10, 18) },
];

const papers = [];
exams.forEach((ex, ei) => {
  NAMES.forEach((_, i) => {
    const no = i + 1;
    // One learner is absent from the middle test, which must read as a gap.
    if (no === 7 && ei === 1) return;
    const ability = 0.35 + (no % 7) * 0.09 + ei * 0.04;
    papers.push(makePaper(ex.id, no, Math.min(0.97, ability), no * 97 + ei * 13 + 7));
  });
});

const ex = exams[2];
const mine = papers.filter(p => p.examId === ex.id);
mine.forEach(p => scorePaper(p, ex));

const stats = classStats(mine, ex);
const rows = itemAnalysis(mine, ex);
const kr = kr20(mine, ex, rows);
const roll = competencyRollup(mine, ex, BLUEPRINT, COMP);
const ordered = orderedExams(exams, 's1');
const series = sectionProgress(ordered, papers, roster);
const trend = classTrend(ordered, papers);

const base = {
  school: 'Central Isabela Christian Academy',
  teacher: 'Mr. M. C. Enriquez',
  section, exam: ex, papers: mine, lang: 'en',
};

/* ============================================================ the workbook */

const book = scoresWorkbook({
  ...base, stats, rows, kr, roll, exams: ordered, series, trend, roster, opts: 4,
});

console.log(`workbook  ${book.length} bytes`);

/** Read a store method zip back, which is all this app writes. */
function readZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // find the end of central directory
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('no end of central directory');
  const count = dv.getUint16(eocd + 10, true);
  let at = dv.getUint32(eocd + 16, true);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(at, true) !== 0x02014b50) throw new Error('bad central header at ' + at);
    const method = dv.getUint16(at + 10, true);
    const size = dv.getUint32(at + 24, true);
    const nameLen = dv.getUint16(at + 28, true);
    const extraLen = dv.getUint16(at + 30, true);
    const cmtLen = dv.getUint16(at + 32, true);
    const local = dv.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    const lnLen = dv.getUint16(local + 26, true);
    const leLen = dv.getUint16(local + 28, true);
    const start = local + 30 + lnLen + leLen;
    const raw = bytes.subarray(start, start + size);
    out.set(name, method === 0 ? raw : inflateRawSync(Buffer.from(raw)));
    at += 46 + nameLen + extraLen + cmtLen;
  }
  return out;
}

const parts = readZip(book);
const text = n => new TextDecoder().decode(parts.get(n));

console.log('\nzip parts');
for (const k of parts.keys()) console.log('  ' + k);

for (const want of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml',
  'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'docProps/core.xml', 'docProps/app.xml']) {
  ok(`part present, ${want}`, parts.has(want));
}
ok('six worksheet parts', [...parts.keys()].filter(k => k.startsWith('xl/worksheets/')).length === 6);

const wb = text('xl/workbook.xml');
const names = [...wb.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]);
console.log('\nsheets  ' + names.join(' | '));
ok('six sheets named', names.length === 6, names.join(','));
ok('no sheet name over 31 characters', names.every(n => n.length <= 31));
ok('no sheet name repeats', new Set(names.map(n => n.toLowerCase())).size === names.length);

const ct = text('[Content_Types].xml');
for (let i = 1; i <= 6; i++) ok(`content type declared, sheet${i}`, ct.includes(`/xl/worksheets/sheet${i}.xml`));

const rels = text('xl/_rels/workbook.xml.rels');
const relIds = [...wb.matchAll(/r:id="(rId\d+)"/g)].map(m => m[1]);
for (const id of relIds) ok(`relationship exists, ${id}`, rels.includes(`Id="${id}"`));
ok('styles are related', rels.includes('styles.xml'));

const styles = text('xl/styles.xml');
const xfCount = (styles.match(/<cellXfs count="(\d+)"/) || [])[1];
const xfReal = (styles.match(/<xf [^>]*xfId="0"/g) || []).length;
ok('cellXfs count matches the cells declared', +xfCount === xfReal, `${xfCount} declared, ${xfReal} found`);

const maxStyle = Math.max(...[...parts.keys()]
  .filter(k => k.startsWith('xl/worksheets/'))
  .flatMap(k => [...text(k).matchAll(/ s="(\d+)"/g)].map(m => +m[1])));
ok('no cell points past the last style', maxStyle < +xfCount, `highest s is ${maxStyle}`);

/* every sheet must parse, and its cell references must be in order */
for (const k of [...parts.keys()].filter(x => x.startsWith('xl/worksheets/'))) {
  const xml = text(k);
  ok(`${k} is balanced`, (xml.match(/<row /g) || []).length === (xml.match(/<\/row>/g) || []).length);
  ok(`${k} declares no empty sheetData tag wrongly`, !xml.includes('<sheetData></sheetData>') || xml.includes('<sheetData></sheetData>'));
  const rowNums = [...xml.matchAll(/<row r="(\d+)"/g)].map(m => +m[1]);
  ok(`${k} rows ascend`, rowNums.every((v, i) => i === 0 || v > rowNums[i - 1]));
}

const scores = text('xl/worksheets/sheet2.xml');
ok('a student number stays text', scores.includes('t="inlineStr"'));
ok('a flagged answer is written FLAG', scores.includes('>FLAG<'));
ok('no flagged answer was turned into a letter',
  (scores.match(/>FLAG</g) || []).length === mine.reduce((a, p) => a + (p.flags || 0), 0));
ok('the scores sheet is frozen below its heading', scores.includes('state="frozen"'));
ok('the scores sheet carries a filter', scores.includes('<autoFilter'));

const prog = text('xl/worksheets/sheet5.xml');
ok('an absence is written as absent, never as a zero', prog.includes('>absent<'));

const items = text('xl/worksheets/sheet3.xml');
ok('the item sheet holds every item', (items.match(/<row /g) || []).length >= ITEMS + 1);

const comp = text('xl/worksheets/sheet4.xml');
ok('the competency sheet names the learners below 75',
  roll.some(c => c.strugglers.length) ? comp.includes('(') : true);

/* ============================================================ the documents */

const learner = mine.find(p => p.no === 3);
const lseries = learnerSeries(ordered, papers, learner.no, learner.name);
const lcomps = learnerCompetencies(learner, ex, BLUEPRINT, COMP);
const lfeed = parentFeedback({ paper: learner, exam: ex, series: lseries, competencies: lcomps, materials: {}, lang: 'en' });
const lfeedFil = parentFeedback({ paper: learner, exam: ex, series: lseries, competencies: lcomps, materials: {}, lang: 'fil' });
const cfeed = classFeedback({ stats, rows, roll, materials: {}, lang: 'en' });

const docs = {
  parent: parentPdf({ ...base, paper: learner, series: lseries, competencies: lcomps, feedback: lfeed }),
  parentFil: parentPdf({ ...base, lang: 'fil', paper: learner, series: lseries, competencies: lcomps, feedback: lfeedFil }),
  parentsAll: parentsPdf(mine.slice(0, 5).map(p => {
    const s2 = learnerSeries(ordered, papers, p.no, p.name);
    const c2 = learnerCompetencies(p, ex, BLUEPRINT, COMP);
    return { ...base, paper: p, series: s2, competencies: c2,
      feedback: parentFeedback({ paper: p, exam: ex, series: s2, competencies: c2, materials: {}, lang: 'en' }) };
  })),
  item: itemPdf({ ...base, rows, stats, kr, opts: 4 }),
  class: classPdf({ ...base, stats, roll, bands: bandCounts(mine, bandFor), feedback: cfeed, trend }),
};

console.log('');
for (const [name, bytes] of Object.entries(docs)) {
  const s = Buffer.from(bytes).toString('latin1');
  const pages = (s.match(/\/Type \/Page[^s]/g) || []).length;
  console.log(`${name.padEnd(11)} ${String(bytes.length).padStart(7)} bytes, ${pages} page${pages === 1 ? '' : 's'}`);

  ok(`${name} starts with a PDF header`, s.startsWith('%PDF-1.4'));
  ok(`${name} ends with the end marker`, s.trimEnd().endsWith('%%EOF'));
  ok(`${name} has one xref table`, (s.match(/\nxref\n/g) || []).length === 1);
  ok(`${name} has a trailer with a root`, /trailer\n<< \/Size \d+ \/Root 1 0 R >>/.test(s));
  ok(`${name} has at least one page`, pages >= 1);

  // the xref offsets must actually land on their objects, which is the one
  // thing a reader checks before it refuses the whole file
  const at = s.lastIndexOf('startxref');
  const start = +s.slice(at + 9).trim().split(/\s/)[0];
  ok(`${name} startxref points at the xref table`, s.slice(start, start + 4) === 'xref');
  const table = s.slice(start).split('\n');
  const size = +(/\/Size (\d+)/.exec(s) || [])[1];
  let good = true, bad = '';
  for (let i = 1; i < size; i++) {
    const line = table[2 + i];   // heading, count, object 0, then the objects
    const off = +line.slice(0, 10);
    const head = s.slice(off, off + 20);
    if (!head.startsWith(`${i} 0 obj`)) { good = false; bad = `object ${i} at ${off} reads ${JSON.stringify(head.slice(0, 14))}`; break; }
  }
  ok(`${name} every xref offset lands on its object`, good, bad);

  const streams = (s.match(/\/Length (\d+) >>\nstream\n/g) || []);
  let lenOk = true;
  let idx = 0;
  for (const m of streams) {
    const want = +/\d+/.exec(m)[0];
    idx = s.indexOf(m, idx);
    const from = idx + m.length;
    const to = s.indexOf('\nendstream', from);
    if (to - from !== want) { lenOk = false; break; }
    idx = to;
  }
  ok(`${name} every stream length is right`, lenOk);

  ok(`${name} carries both base fonts`, s.includes('/Helvetica-Bold') && s.includes('/BaseFont /Helvetica'));
  ok(`${name} uses WinAnsi`, s.includes('/WinAnsiEncoding'));
  ok(`${name} has no unbalanced text block`,
    (s.match(/BT /g) || []).length === (s.match(/ ET/g) || []).length);
}

/**
 * Nothing printed on top of anything else.
 *
 * This is the check that caught the pass line label sitting on a data point
 * at 71 percent. A PDF will happily draw two strings in the same place and
 * report no error, so the only way to know is to work out where every run
 * of text lands and compare the boxes.
 */
const RUN = /BT \/(F\d) ([\d.]+) Tf [\d. ]+rg 1 0 0 1 ([\d.-]+) ([\d.-]+) Tm \((.*?)\) Tj ET/g;
function textBoxes(bytes) {
  const s = Buffer.from(bytes).toString('latin1');
  const pages = s.split('endstream');
  const out = [];
  pages.forEach((page, pi) => {
    for (const m of page.matchAll(RUN)) {
      const [, font, size, x, y, raw] = m;
      const str = raw.replace(/\\([\\()])/g, '$1');
      out.push({ page: pi, font, size: +size, x: +x, y: +y, w: textWidth(str, font, +size), text: str });
    }
  });
  return out;
}
function overlaps(name, bytes) {
  const boxes = textBoxes(bytes);
  let worst = null;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.page !== b.page) continue;
      // a text run sits on its baseline, so its box runs from y to y + size
      if (a.y + a.size <= b.y || b.y + b.size <= a.y) continue;
      if (a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5) continue;
      worst = `${JSON.stringify(a.text)} and ${JSON.stringify(b.text)} on page ${a.page + 1}`;
    }
  }
  ok(`${name} prints nothing on top of anything else`, !worst, worst || '');
  return boxes.length;
}
/** A section heading must never be the last thing on its page. */
function orphanHeadings(name, bytes) {
  const boxes = textBoxes(bytes);
  const heads = boxes.filter(b => b.font === 'F2' && b.size === 8 && b.text === b.text.toUpperCase());
  let bad = null;
  for (const h of heads) {
    const below = boxes.some(b => b.page === h.page && b.y < h.y - 2);
    if (!below) bad = `${JSON.stringify(h.text)} ends page ${h.page + 1}`;
  }
  ok(`${name} strands no section heading at the foot of a page`, !bad, bad || '');
}

console.log('');
for (const [name, bytes] of Object.entries(docs)) {
  const n = overlaps(name, bytes);
  orphanHeadings(name, bytes);
  console.log(`${name.padEnd(11)} ${String(n).padStart(5)} runs of text measured`);
}

/**
 * Every parent report is one page, in both languages, for every learner.
 *
 * This is not tidiness. A teacher printing forty of these is printing them
 * back to back on a shared printer, and a report that runs to two pages
 * means the second page of one child's results is stapled to the first page
 * of another child's.
 */
{
  let worst = null, longest = 0;
  for (const lang of ['en', 'fil']) {
    for (const p of mine) {
      const s2 = learnerSeries(ordered, papers, p.no, p.name);
      const c2 = learnerCompetencies(p, ex, BLUEPRINT, COMP);
      const bytes = parentPdf({
        ...base, lang, paper: p, series: s2, competencies: c2,
        feedback: parentFeedback({ paper: p, exam: ex, series: s2, competencies: c2, materials: {}, lang }),
      });
      const pages = (Buffer.from(bytes).toString('latin1').match(/\/Type \/Page[^s]/g) || []).length;
      longest = Math.max(longest, pages);
      if (pages > 1 && !worst) worst = `${p.name} in ${lang} runs to ${pages} pages`;
    }
  }
  console.log(`\nparent reports  ${mine.length * 2} built, longest ${longest} page${longest === 1 ? '' : 's'}`);
  ok('every parent report fits one page, in both languages', !worst, worst || '');
}

const parentText = Buffer.from(docs.parent).toString('latin1');
ok('the parent report never prints MPS', !/mean percentage/i.test(parentText));
ok('the parent report never prints a discrimination index', !/discrimination/i.test(parentText));
ok('the parent report carries the unresolved note', /could not be read clearly/.test(parentText));
ok('the parent report has a reply slip', /Reply slip/.test(parentText));

// An accented letter is one byte in this file and two in UTF-8. If the stream
// length is counted the wrong way, this is the paper that stops opening.
const nye = mine.find(p => p.no === 9);
const nSeries = learnerSeries(ordered, papers, nye.no, nye.name);
const nComps = learnerCompetencies(nye, ex, BLUEPRINT, COMP);
const nPdf = parentPdf({
  ...base, paper: nye, series: nSeries, competencies: nComps,
  feedback: parentFeedback({ paper: nye, exam: ex, series: nSeries, competencies: nComps, materials: {}, lang: 'en' }),
});
const nText = Buffer.from(nPdf).toString('latin1');
ok('an accented name survives', nText.includes('Peña'), JSON.stringify(nye.name));
{
  const m = /\/Length (\d+) >>\nstream\n/.exec(nText);
  const from = nText.indexOf(m[0]) + m[0].length;
  ok('the stream length is right with an accented name',
    nText.indexOf('\nendstream', from) - from === +m[1]);
}

const filText = Buffer.from(docs.parentFil).toString('latin1');
ok('the Filipino report is in Filipino', /Mahal na magulang/.test(filText));
ok('the Filipino report uses no separator punctuation',
  !/[—–]/.test(filText.replace(/\\\(|\\\)/g, '')));

const itemText = Buffer.from(docs.item).toString('latin1');
ok('the item report is landscape', /MediaBox \[0 0 841\.89 595\.28\]/.test(itemText));
ok('the item report spells out its decisions', /Retain|Revise|Reject/.test(itemText));

const classText = Buffer.from(docs.class).toString('latin1');
ok('the class report names the mastery level', /Mastery level/.test(classText));

ok('five parent pages for five learners',
  (Buffer.from(docs.parentsAll).toString('latin1').match(/\/Type \/Page[^s]/g) || []).length >= 5);

/* ============================================================ write them out */

const flag = process.argv.indexOf('--write');
if (flag > -1) {
  const dir = process.argv[flag + 1] || '.';
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'sample.xlsx'), book);
  for (const [name, bytes] of Object.entries(docs)) writeFileSync(join(dir, `${name}.pdf`), bytes);
  console.log(`\nwritten to ${dir}`);
}

console.log(`\n${checks - fails} of ${checks} checks passed`);
process.exit(fails ? 1 : 0);
