/**
 * store.js
 * Everything the app remembers, and the only place that writes it down.
 *
 * Papers stay on the phone. There is no account, no server and no upload,
 * which is not a feature so much as the only arrangement a teacher should
 * accept for a list of children and their scores.
 */

const KEY = 'efc.v2';
const LEGACY = 'efc.v1';

export const S = loadState();

/* ============================================================ shape */

function blank() {
  const sid = uid();
  const eid = uid();
  return {
    v: 2,
    sections: [{ id: sid, name: 'My class', grade: 9, roster: {} }],
    activeSection: sid,
    exams: [{
      id: eid, sectionId: sid,
      title: 'Third Quarterly Examination',
      items: 50, paper: 'a4', options: 5, partitions: 1,
      key: {}, blueprint: {}, at: Date.now(),
    }],
    activeExam: eid,
    papers: [],
    settings: { hands: true, sound: true, seenHelp: false, school: '', teacher: '', lang: 'en' },
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.v === 2) return heal(s);
    }
  } catch { /* a corrupt record must not lock a teacher out of the app */ }

  // Carry over anything the first build left behind, rather than throwing
  // away papers somebody already scanned.
  try {
    const old = JSON.parse(localStorage.getItem(LEGACY) || 'null');
    if (old && old.exam) {
      const s = blank();
      s.exams[0].title = old.exam.title || s.exams[0].title;
      s.exams[0].items = old.exam.items || s.exams[0].items;
      s.exams[0].paper = old.exam.paper || s.exams[0].paper;
      s.exams[0].key = old.exam.key || {};
      s.papers = (old.papers || []).map(p => ({ ...p, examId: s.exams[0].id }));
      return s;
    }
  } catch { /* nothing to carry over */ }

  return blank();
}

/** Repair anything a half finished edit or an older build could leave behind. */
function heal(s) {
  s.sections = Array.isArray(s.sections) && s.sections.length ? s.sections : blank().sections;
  s.exams = Array.isArray(s.exams) && s.exams.length ? s.exams : blank().exams;
  s.papers = Array.isArray(s.papers) ? s.papers : [];
  s.settings = Object.assign(
    { hands: true, sound: true, seenHelp: false, school: '', teacher: '', lang: 'en' },
    s.settings || {});
  if (!s.sections.some(x => x.id === s.activeSection)) s.activeSection = s.sections[0].id;
  if (!s.exams.some(x => x.id === s.activeExam)) s.activeExam = s.exams[0].id;
  for (const e of s.exams) {
    e.key = e.key || {};
    e.blueprint = e.blueprint || {};
    e.options = e.options || 5;
    if (!s.sections.some(x => x.id === e.sectionId)) e.sectionId = s.activeSection;
  }
  return s;
}

let writeTimer = null;
export function save() {
  clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { console.warn('Could not save', e); }
  }, 60);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/* ============================================================ selectors */

export const section = () => S.sections.find(x => x.id === S.activeSection) || S.sections[0];
export const exam = () => S.exams.find(x => x.id === S.activeExam) || S.exams[0];
export const examsFor = sid => S.exams.filter(e => e.sectionId === sid);
export const papersFor = eid => S.papers.filter(p => p.examId === eid);
export const roster = () => section().roster || {};
export const nameFor = no => (no == null ? null : (roster()[String(no)] || null));

/* ============================================================ edits */

export function addSection(name, grade) {
  const s = { id: uid(), name: name || 'New class', grade: grade || 9, roster: {} };
  S.sections.push(s);
  S.activeSection = s.id;
  const e = addExam('Untitled test');
  save();
  return { section: s, exam: e };
}

export function addExam(title) {
  const prev = exam();
  const e = {
    id: uid(),
    sectionId: S.activeSection,
    title: title || 'Untitled test',
    items: prev?.items || 50,
    paper: prev?.paper || 'a4',
    options: prev?.options || 5,
    partitions: prev?.partitions || 1,
    key: {}, blueprint: {}, at: Date.now(),
  };
  S.exams.push(e);
  S.activeExam = e.id;
  save();
  return e;
}

export function removeExam(id) {
  S.exams = S.exams.filter(e => e.id !== id);
  S.papers = S.papers.filter(p => p.examId !== id);
  if (!S.exams.length) addExam('Untitled test');
  if (!S.exams.some(e => e.id === S.activeExam)) S.activeExam = examsFor(S.activeSection)[0]?.id || S.exams[0].id;
  save();
}

export function removeSection(id) {
  if (S.sections.length <= 1) return false;
  const gone = S.exams.filter(e => e.sectionId === id).map(e => e.id);
  S.sections = S.sections.filter(s => s.id !== id);
  S.exams = S.exams.filter(e => e.sectionId !== id);
  S.papers = S.papers.filter(p => !gone.includes(p.examId));
  S.activeSection = S.sections[0].id;
  S.activeExam = examsFor(S.activeSection)[0]?.id || addExam('Untitled test').id;
  save();
  return true;
}

export function clearPapers(eid) {
  S.papers = S.papers.filter(p => p.examId !== eid);
  save();
}

/**
 * A rescan of the same learner replaces the earlier record rather than
 * adding a second one, because a teacher rescans when the first read was
 * wrong, and two rows for one child is how a class record goes bad.
 */
export function putPaper(paper) {
  if (paper.no != null) {
    const i = S.papers.findIndex(p => p.examId === paper.examId && p.no === paper.no);
    if (i >= 0) { S.papers.splice(i, 1, paper); save(); return { replaced: true, paper }; }
  }
  S.papers.push(paper);
  save();
  return { replaced: false, paper };
}

export function removePaper(id) {
  S.papers = S.papers.filter(p => p.id !== id);
  save();
}

/* ============================================================ roster text */

/**
 * Accepts a pasted class list in the shapes a teacher actually has.
 *   1 Dela Cruz, Ana
 *   1. Dela Cruz, Ana
 *   1<tab>Dela Cruz, Ana
 * and a bare list of names, which is numbered in the order given.
 */
export function parseRoster(text) {
  const out = {};
  let count = 0;
  const lines = String(text || '').split(/[\r\n]+/).map(l => l.trim()).filter(Boolean);
  const numbered = lines.filter(l => /^\d+\s*[.)\t-]?\s+\S/.test(l));

  if (numbered.length >= Math.max(1, Math.floor(lines.length * 0.6))) {
    for (const l of numbered) {
      const m = l.match(/^(\d+)\s*[.)\t-]?\s+(.+)$/);
      if (!m) continue;
      const no = +m[1];
      if (no >= 1 && no <= 999) { out[String(no)] = m[2].trim(); count++; }
    }
  } else {
    lines.forEach((l, i) => { out[String(i + 1)] = l; count++; });
  }
  return { roster: out, count };
}

/* ============================================================ answer key text */

export function parseKey(text, max) {
  const key = {};
  let count = 0;
  const lines = String(text || '').split(/[\r\n]+/).map(l => l.trim()).filter(Boolean);
  const numbered = lines.filter(l => /^\d+\s*[.)\t -]?\s*[A-Ea-e]\b/.test(l));

  if (numbered.length) {
    for (const l of numbered) {
      const m = l.match(/^(\d+)\s*[.)\t -]?\s*([A-Ea-e])/);
      if (!m) continue;
      const q = +m[1];
      if (q >= 1 && q <= max) { key[q] = m[2].toUpperCase(); count++; }
    }
  } else {
    const letters = String(text).toUpperCase().replace(/[^A-E]/g, '').split('');
    letters.slice(0, max).forEach((o, i) => { key[i + 1] = o; count++; });
  }
  return { key, count };
}

/* ============================================================ reference data */

let bow = null;
let library = null;

/** The curriculum snapshot. Loaded once, read only, never written back. */
export async function loadReference() {
  if (bow && library) return { bow, library };
  const [b, l] = await Promise.all([
    fetch('data/bow-t3.json').then(r => r.json()).catch(() => null),
    fetch('data/library.json').then(r => r.json()).catch(() => null),
  ]);
  bow = b; library = l;
  return { bow, library };
}

/** Every competency in the snapshot, flattened and indexed by its code. */
export function competencyIndex() {
  const map = new Map();
  if (!bow) return map;
  for (const g of bow.grades || []) {
    for (const w of g.weeks || []) {
      for (const c of w.competencies || []) {
        map.set(c.code, {
          code: c.code, text: c.text,
          grade: g.grade, gradeLabel: g.label,
          week: w.week, weekLabel: w.weekLabel,
          topic: w.topic, strand: w.strand,
        });
      }
    }
  }
  return map;
}

export function weeksForGrade(grade) {
  if (!bow) return [];
  const g = (bow.grades || []).find(x => x.grade === +grade);
  return g ? g.weeks : [];
}

/**
 * What has been written for this grade and week. Coverage only, so the app
 * names the material without ever reaching into the folder that holds it.
 */
export function materialFor(grade, week) {
  if (!library) return [];
  const out = [];
  for (const line of library.lines || []) {
    const cov = line.coverage?.[String(grade)];
    if (!cov) continue;
    if (cov === 'term') { out.push({ ...line, scope: 'term' }); continue; }
    if (week != null && inRange(cov, week)) out.push({ ...line, scope: 'week' });
  }
  return out;
}

function inRange(spec, week) {
  return String(spec).split(',').some(part => {
    const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return false;
    const a = +m[1], b = m[2] ? +m[2] : a;
    return week >= a && week <= b;
  });
}
