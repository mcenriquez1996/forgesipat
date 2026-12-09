/**
 * exports.js
 * The workbook and the PDF documents, built from figures already worked out.
 *
 * Nothing here computes anything. Every number arrives from analysis.js,
 * progress.js or feedback.js, exactly as it arrives at the screen and at the
 * printed report, so a figure can never differ between what a teacher saw,
 * what they handed in, and what is in the file they emailed.
 *
 * Two kinds of file, for two different jobs.
 *   The workbook is for a teacher who has to put the figures into a form
 *   somebody else designed. It is six sheets, with real numbers in real
 *   number cells, widths set, the heading row frozen and a filter on it.
 *   The PDF is for handing over. It is the same three documents the screen
 *   shows, in real selectable text, on A4.
 */

import { OPTIONS, BANDS } from './analysis.js';
import { workbook, ST, cell, head, txt, mid, int, one, tone } from './xlsx.js';
import { createPdf, textWidth, wrap } from './pdf.js';

// One decimal place, as a string, exactly as the screen prints it. A figure
// that reads 71.0 on the screen and 71 on the paper is a figure a head
// teacher has to ask about.
const n1 = v => (Number.isFinite(v) ? v : 0).toFixed(1);
const n0 = v => String(Math.round(Number.isFinite(v) ? v : 0));
const pad2 = n => String(n).padStart(2, '0');
const dateText = ts => new Date(ts || Date.now())
  .toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });
const shortDate = ts => new Date(ts || Date.now())
  .toLocaleDateString('en-PH', { year: '2-digit', month: 'short', day: 'numeric' });

/** The letter a learner put down, or FLAG where it was never resolved. */
const answerOf = (p, q) =>
  String(p.status?.[q] || '').startsWith('flag') ? 'FLAG' : (p.marks?.[q] || '');

function shortTitle(t) {
  const s = String(t || '').trim();
  if (s.length <= 10) return s;
  const w = s.split(/\s+/).filter(x => /^[A-Za-z0-9]/.test(x));
  return w.length >= 2 ? w.map(x => x[0].toUpperCase()).join('').slice(0, 4) : s.slice(0, 8);
}

/* ============================================================ the workbook */

/**
 * Every figure of one test, in six sheets.
 *
 * @param {object} a
 * @param {string} a.school
 * @param {string} a.teacher
 * @param {object} a.section
 * @param {object} a.exam
 * @param {object[]} a.papers already scored
 * @param {object} a.stats from classStats
 * @param {object[]} a.rows from itemAnalysis
 * @param {object} a.kr from kr20
 * @param {object[]} a.roll from competencyRollup
 * @param {object[]} a.series one per learner, from sectionProgress
 * @param {object[]} a.trend from classTrend
 * @param {object[]} a.exams the class's tests, oldest first
 * @param {object} a.roster
 * @param {number} a.opts how many choices this sheet carries
 * @returns {Uint8Array} the bytes of an .xlsx file
 */
export function scoresWorkbook(a) {
  const letters = OPTIONS.slice(0, a.opts || 5);
  return workbook([
    summarySheet(a),
    scoresSheet(a),
    itemSheet(a, letters),
    competencySheet(a),
    progressSheet(a),
    overTimeSheet(a),
  ]);
}

const labelCell = v => cell(v, ST.label);
const titleCell = v => cell(v, ST.title);
const subCell = v => cell(v, ST.subtitle);

function summarySheet(a) {
  const { stats, kr, exam, section } = a;
  const rows = [
    [titleCell('EduForge Check')],
    [subCell('Every figure in this workbook was computed on the teacher\'s own phone, offline.')],
    [],
    [labelCell('School'), txt(a.school || 'Name of school')],
    [labelCell('Teacher'), txt(a.teacher || 'Name of teacher')],
    [labelCell('Class'), txt(`${section?.name || ''}${section?.grade ? ', Grade ' + section.grade : ''}`)],
    [labelCell('Test'), txt(exam.title)],
    [labelCell('Date'), txt(dateText(exam.at))],
    [],
    [labelCell('Papers read'), int(stats.n)],
    [labelCell('Items keyed'), int(stats.items)],
    [labelCell('Mean score'), one(stats.mean)],
    [labelCell('Mean percentage score'), one(stats.mps)],
    [labelCell('Mastery level'), txt(stats.band.label)],
    [labelCell('Standard deviation'), one(stats.sd)],
    [labelCell('Reached 75 percent'), int(stats.passing)],
    [labelCell('Did not reach 75 percent'), int(stats.failing)],
    [labelCell('KR-20 reliability'),
      kr.ok ? { v: Math.round(kr.value * 100) / 100, s: ST.dec2 } : txt('Held back, ' + kr.reason)],
    [],
    [labelCell('Answers left unresolved'), int(stats.flags)],
    [labelCell('Papers holding one or more'), int(stats.unresolved)],
    [subCell('An unresolved answer was too unclear to read. It is counted as neither right nor wrong, '
      + 'and it is never guessed. Settle those on the phone before you sign anything.')],
  ];
  return { name: 'Summary', rows, widths: [30, 46] };
}

function scoresSheet(a) {
  const { exam, papers, roster, stats } = a;
  const headRow = [
    head('No'), head('Name'), head('Set'), head('Score'), head('Of'),
    head('Percent'), head('Mastery level'), head('Unresolved'),
  ];
  for (let q = 1; q <= exam.items; q++) headRow.push(head('Q' + q));

  const rows = [headRow];
  const sorted = [...papers].sort((x, y) => (x.no ?? 1e9) - (y.no ?? 1e9));
  for (const p of sorted) {
    const band = BANDS.find(b => (p.pct || 0) >= b.min) || BANDS[BANDS.length - 1];
    const row = [
      // The student number stays text, so 07 is still 07 after a sort.
      mid(p.no != null ? pad2(p.no) : ''),
      txt(p.name || roster?.[String(p.no)] || ''),
      mid(p.set || ''),
      int(p.score || 0),
      int(p.keyed || 0),
      one(p.pct || 0),
      txt(band.label),
      p.flags ? tone(p.flags, 'bad') : mid(''),
    ];
    for (let q = 1; q <= exam.items; q++) {
      const v = answerOf(p, q);
      row.push(v === 'FLAG' ? tone('FLAG', 'bad') : v === exam.key[q] ? tone(v, 'good') : mid(v));
    }
    rows.push(row);
  }

  const widths = [6, 28, 6, 8, 7, 9, 26, 11, ...Array(exam.items).fill(4.6)];
  return {
    name: 'Scores', rows, widths, freeze: 1,
    filter: [1, Math.max(1, rows.length)],
    landscape: true,
  };
}

function itemSheet(a, letters) {
  const rows = [[
    head('Item'), head('Key'), head('Correct'), head('Blank'), head('Unresolved'),
    head('p'), head('Level'), head('D'), head('Decision'),
    ...letters.map(o => head('Chose ' + o)),
  ]];
  for (const r of a.rows) {
    rows.push([
      int(r.item),
      mid(r.key || ''),
      int(r.right),
      int(r.blank),
      r.flagged ? tone(r.flagged, 'bad') : mid(''),
      { v: Math.round(r.p * 100) / 100, s: ST.dec2 },
      mid(r.difficulty),
      { v: Math.round(r.D * 100) / 100, s: ST.dec2 },
      tone(r.verdict.label, r.verdict.tone === 'good' ? 'good' : r.verdict.tone === 'warn' ? 'warn' : 'bad'),
      ...letters.map(o => (o === r.key ? cell(r.counts[o] || 0, ST.keyCell) : int(r.counts[o] || 0))),
    ]);
  }
  rows.push([]);
  rows.push([subCell('p is the share who answered correctly, so a high p is an easy item. '
    + 'D is the gap between the strongest 27 percent and the weakest 27 percent. '
    + 'The shaded count under each item is the keyed choice.')]);
  return {
    name: 'Item analysis', rows, freeze: 1,
    filter: [1, a.rows.length + 1],
    widths: [6, 6, 9, 7, 11, 7, 14, 7, 24, ...letters.map(() => 9)],
  };
}

function competencySheet(a) {
  if (!a.roll?.length) {
    return {
      name: 'Competencies',
      rows: [[titleCell('No blueprint on this test')],
             [subCell('Map the items to competencies on the Test screen and this sheet fills itself.')]],
      widths: [70],
    };
  }
  const rows = [[
    head('Code'), head('Competency'), head('Week'), head('Items'),
    head('Reached'), head('Of'), head('Percent'), head('Mastery level'),
    head('Learners below 75 percent'),
  ]];
  for (const c of a.roll) {
    rows.push([
      mid(c.code),
      txt(c.text),
      mid(c.weekLabel ?? c.week ?? ''),
      int(c.items.length),
      int(c.reached),
      int(c.reached + c.strugglers.length),
      one(c.mps),
      tone(c.band.label, c.mps >= 75 ? 'good' : c.mps >= 50 ? 'warn' : 'bad'),
      txt(c.strugglers.map(s => `${s.name || 'No. ' + pad2(s.no)} (${s.right} of ${s.of})`).join(', ')),
    ]);
  }
  return {
    name: 'Competencies', rows, freeze: 1,
    filter: [1, rows.length],
    widths: [16, 56, 8, 7, 9, 6, 9, 26, 60],
    landscape: true,
  };
}

function progressSheet(a) {
  if (!a.series?.length || !a.exams?.length) {
    return {
      name: 'Progress',
      rows: [[titleCell('Only one test on record')],
             [subCell('A second test in this class fills this sheet, and a progress line is drawn from it.')]],
      widths: [70],
    };
  }
  const rows = [[
    head('No'), head('Name'),
    ...a.exams.map(e => head(e.title)),
    head('Mean'), head('Best'), head('Change'), head('Trend'),
  ]];
  for (const s of a.series) {
    const row = [mid(s.no != null ? pad2(s.no) : ''), txt(s.name || '')];
    for (const t of s.tests) {
      // An absence is a gap, not a zero. Writing a zero here is how a
      // spreadsheet turns a sick day into a year of bad averages.
      row.push(t.taken ? one(t.pct) : mid('absent'));
    }
    row.push(one(s.mean ?? 0));
    row.push(one(s.best ?? 0));
    row.push(s.delta == null ? mid('') : one(s.delta));
    row.push(tone(s.trend.label, s.trend.tone === 'good' ? 'good' : s.trend.tone === 'bad' ? 'bad' : 'warn'));
    rows.push(row);
  }
  return {
    name: 'Progress', rows, freeze: 1,
    filter: [1, rows.length],
    widths: [6, 28, ...a.exams.map(() => 13), 9, 9, 10, 20],
    landscape: true,
  };
}

function overTimeSheet(a) {
  const rows = [[head('Test'), head('Date'), head('Papers'), head('Mean percentage score')]];
  for (const t of a.trend || []) {
    rows.push([
      txt(t.title), mid(dateText(t.at)), int(t.n),
      t.mps == null ? mid('no papers') : one(t.mps),
    ]);
  }
  return { name: 'Class over time', rows, widths: [34, 20, 9, 22], freeze: 1 };
}

/* ============================================================ the documents */

const INK = '0.08 0.09 0.11';
const GREY = '0.42 0.46 0.52';

/** The band at the head of every document. */
function docHead(doc, { school, teacher, section, exam, title, subtitle }) {
  const topY = doc.y;
  doc.text(school || 'Name of school', doc.left, topY - 11, { font: 'F2', size: 11 });
  const sub = `${section?.name || ''}${section?.grade ? ', Grade ' + section.grade : ''}`;
  if (sub.trim()) doc.text(sub, doc.left, topY - 22, { size: 8.5, colour: GREY });

  const d = dateText(exam?.at);
  const t = teacher || 'Name of teacher';
  doc.text(d, doc.right - textWidth(d, 'F1', 8.5), topY - 11, { size: 8.5, colour: GREY });
  doc.text(t, doc.right - textWidth(t, 'F1', 8.5), topY - 22, { size: 8.5, colour: GREY });

  doc.y = topY - 30;
  doc.rule();
  doc.gap(6);
  doc.heading(title, 16);
  if (subtitle) doc.sub(subtitle);
}

/** A report nobody can sign is a report nobody can submit. */
function docSignatures(doc, teacher, label, second) {
  const items = [{ name: teacher || '', label }];
  if (second) items.push({ name: '', label: second });
  doc.signatures(items);
}

function footerFor(exam) {
  return `EduForge Check   ${exam?.title || ''}`;
}

/* ---------- parent ---------- */

const EN = {
  parentTitle: 'Report to the parent or guardian',
  learner: 'LEARNER', number: 'Student number',
  overTime: 'How this learner has done over time',
  doingWell: 'Doing well', needsWork: 'Needs more work', atHome: 'What would help at home',
  replySlip: 'Reply slip', replyText: 'Please sign below and return this slip to the teacher.',
  parentSig: 'Signature of parent or guardian', dateSig: 'Date', teacherSig: 'Subject teacher',
};
const FIL = {
  parentTitle: 'Ulat sa magulang o tagapag alaga',
  learner: 'MAG AARAL', number: 'Bilang ng mag aaral',
  overTime: 'Takbo ng resulta sa paglipas ng panahon',
  doingWell: 'Magaling dito', needsWork: 'Kailangan pa ng tulong', atHome: 'Makakatulong sa bahay',
  replySlip: 'Sagutang bahagi', replyText: 'Pakipirmahan sa ibaba at ibalik sa guro.',
  parentSig: 'Lagda ng magulang o tagapag alaga', dateSig: 'Petsa', teacherSig: 'Gurong nagtuturo',
};

/** One learner, one page. Draws into a document that may already hold pages. */
export function drawParent(doc, a) {
  const T = a.lang === 'fil' ? FIL : EN;
  const F = a.feedback;
  const of = a.paper.keyed || a.exam.items;
  const pct = Math.round(a.paper.pct || 0);

  docHead(doc, { ...a, title: T.parentTitle, subtitle: a.exam.title });

  // who, and the score, on one band
  const who = a.paper.name || (a.paper.no != null ? 'Student No. ' + pad2(a.paper.no) : 'Unnamed');
  const bandTop = doc.y;
  doc.stroke(doc.left, bandTop - 46, doc.width, 46);
  doc.text(T.learner, doc.left + 12, bandTop - 16, { size: 7.5, colour: GREY });
  doc.text(who, doc.left + 12, bandTop - 32, { font: 'F2', size: 13 });
  if (a.paper.no != null) {
    doc.text(`${T.number} ${pad2(a.paper.no)}`, doc.left + 12, bandTop - 42, { size: 7.5, colour: GREY });
  }
  const score = `${a.paper.score} / ${of}`;
  const pctStr = `${pct}%`;
  doc.text(score, doc.right - 14 - textWidth(score, 'F2', 17), bandTop - 26, { font: 'F2', size: 17 });
  doc.text(pctStr, doc.right - 14 - textWidth(pctStr, 'F2', 10), bandTop - 40,
    { font: 'F2', size: 10, colour: pct >= 75 ? '0.08 0.40 0.23' : '0.56 0.13 0.13' });
  doc.y = bandTop - 46;
  doc.gap(10);

  doc.para(F.greeting, { font: 'F2', size: 10.5 });
  for (const line of F.lines) doc.para(line, { size: 10.5 });

  const points = (a.series?.tests || []).filter(t => t.taken)
    .map(t => ({ pct: t.pct, short: shortTitle(t.title) }));
  if (points.length > 1) {
    doc.section(T.overTime);
    doc.chart(points);
  }

  if (F.praise.length) {
    doc.section(T.doingWell);
    for (const l of F.praise) doc.bullet(l, 'v');
  }
  if (F.work.length) {
    doc.section(T.needsWork);
    for (const l of F.work) doc.bullet(l, '!');
  }
  doc.section(T.atHome);
  for (const l of F.home) doc.bullet(l, '>');

  if (F.note) {
    doc.gap(4);
    doc.para(F.note, { size: 9, colour: GREY });
  }

  doc.gap(6);
  doc.panel(T.replySlip, T.replyText, () => {
    doc.signatures([{ name: '', label: T.parentSig }, { name: '', label: T.dateSig }]);
  });

  docSignatures(doc, a.teacher, T.teacherSig);
}

/** One learner's report as a file of its own. */
export function parentPdf(a) {
  const doc = createPdf({ size: 'a4', footer: footerFor(a.exam) });
  drawParent(doc, a);
  return doc.bytes();
}

/** The whole class, one learner a page, in the order they are numbered. */
export function parentsPdf(list) {
  const doc = createPdf({ size: 'a4', footer: footerFor(list[0]?.exam) });
  list.forEach((a, i) => {
    if (i) doc.pageBreak();
    drawParent(doc, a);
  });
  return doc.bytes();
}

/* ---------- item analysis ---------- */

/** The form a head teacher asks for. Landscape, because it is fourteen columns. */
export function itemPdf(a) {
  const letters = OPTIONS.slice(0, a.opts || 5);
  const doc = createPdf({ size: 'a4', landscape: true, margin: 38, footer: footerFor(a.exam) });

  docHead(doc, {
    ...a, title: 'Item analysis',
    subtitle: `${a.exam.title}, ${a.rows.length} items, ${a.stats.n} papers`,
  });

  doc.strip([
    { value: n1(a.stats.mps), label: 'mean percentage score' },
    { value: n1(a.stats.mean), label: `mean score of ${a.stats.items}` },
    { value: n1(a.stats.sd), label: 'standard deviation' },
    { value: a.kr.ok ? a.kr.value.toFixed(2) : 'held back', label: 'KR-20 reliability' },
  ]);
  if (!a.kr.ok) doc.para(`KR-20 is not reported. ${a.kr.reason}.`, { size: 8.5, colour: GREY });

  doc.table({
    head: ['Item', 'Key', 'Correct', 'p', 'Level', 'D', ...letters, 'Blank', 'Unresolved', 'Decision'],
    rows: a.rows.map(r => ([
      r.item, r.key || '', r.right, r.p.toFixed(2), r.difficulty, r.D.toFixed(2),
      ...letters.map(o => r.counts[o] || 0),
      r.blank, r.flagged || '', r.verdict.label,
    ])),
    widths: [5, 4, 7, 5, 11, 5, ...letters.map(() => 5), 6, 8, 20],
    aligns: ['c', 'c', 'c', 'c', 'l', 'c', ...letters.map(() => 'c'), 'c', 'c', 'l'],
    // The decision column is the only coloured one, and it carries its own
    // word, so the colour never has to be read on its own.
    tones: a.rows.map(r => {
      const t = new Array(9 + letters.length).fill(null);
      t[6 + letters.length + 2] =
        r.verdict.tone === 'good' ? 'good' : r.verdict.tone === 'warn' ? 'warn' : 'bad';
      return t;
    }),
  });

  doc.section('How to read this');
  doc.para('p is the share of learners who answered the item correctly, so a high p is an easy item. '
    + 'D is the difference between the strongest 27 percent and the weakest 27 percent, so a high D '
    + 'means the item separated them. A count under a choice is how many learners picked it, and a '
    + 'choice nobody picked is doing no work. An unresolved answer was too unclear to read and was '
    + 'left out of that item rather than guessed.', { size: 9 });

  docSignatures(doc, a.teacher, 'Subject teacher', 'Head teacher or department head');
  return doc.bytes();
}

/* ---------- class ---------- */

export function classPdf(a) {
  const doc = createPdf({ size: 'a4', footer: footerFor(a.exam) });

  docHead(doc, { ...a, title: 'Test report', subtitle: `${a.exam.title}, ${a.stats.n} papers` });

  doc.strip([
    { value: n1(a.stats.mps), label: 'mean percentage score' },
    { value: n1(a.stats.mean), label: `mean score of ${a.stats.items}` },
    { value: String(a.stats.passing), label: 'reached 75 percent' },
    { value: String(a.stats.failing), label: 'did not' },
  ]);
  doc.para(`Mastery level, ${a.stats.band.label}`, { font: 'F2', size: 10.5 });

  doc.section('How the class is spread');
  doc.bars((a.bands || []).map(b => ({ label: b.label, n: b.n })), { max: a.stats.n });

  const points = (a.trend || []).filter(t => t.mps != null)
    .map(t => ({ pct: t.mps, short: shortTitle(t.title) }));
  if (points.length > 1) {
    doc.section('Class mean percentage score over time');
    doc.chart(points);
  }

  doc.section('What the figures say');
  for (const l of a.feedback.lines) doc.para(l, { size: 10 });

  if (a.feedback.actions.length) {
    doc.section('What to do next');
    for (const l of a.feedback.actions) doc.bullet(l, '>');
  }

  if (a.roll?.length) {
    doc.section('Competencies, least mastered first');
    doc.table({
      head: ['Competency', 'Week', 'Items', 'Reached', 'Percent', 'Level'],
      rows: a.roll.map(c => ([
        c.text, String(c.weekLabel ?? c.week ?? ''), c.items.length,
        `${c.reached} of ${c.reached + c.strugglers.length}`, n0(c.mps), c.band.label,
      ])),
      widths: [40, 7, 7, 11, 9, 26],
      aligns: ['l', 'c', 'c', 'c', 'c', 'l'],
      tones: a.roll.map(c => {
        const t = [null, null, null, null, null, null];
        t[5] = c.mps >= 75 ? 'good' : c.mps >= 50 ? 'warn' : 'bad';
        return t;
      }),
    });
  }

  docSignatures(doc, a.teacher, 'Subject teacher', 'Head teacher or department head');
  return doc.bytes();
}

/* ============================================================ saving */

/** Put a built file into the teacher's downloads. */
export function saveFile(filename, bytes, mime) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const PDF_MIME = 'application/pdf';

export { wrap };
