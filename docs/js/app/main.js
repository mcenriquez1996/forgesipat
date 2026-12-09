/**
 * main.js
 * The screens, the camera, and the wiring between them.
 *
 * The shape of this app comes from one observation. The scan is not the
 * hard part and it is not the valuable part. Six products already photograph
 * a bubble sheet. What none of them do is carry a failed competency back to
 * the material that teaches it, which is why Class, Test, Scan, Results and
 * Teach are five steps of one job rather than five features.
 */

import { readSheet } from '../vision/pipeline.js';
import { geometryKey, capacity, whyNot, PAPER, HARD_MAX,
         PARTITION_CHOICES, PARTITION_LABEL } from '../sheet/geometry.js';
import { renderSheet } from '../sheet/render.js';
import { MARK } from '../vision/classify.js';
import {
  S, save, uid, section, exam, examsFor, papersFor, roster, nameFor,
  addSection, addExam, removeSection, removeExam, clearPapers, putPaper,
  parseRoster, parseKey, loadReference, competencyIndex, weeksForGrade, materialFor,
} from './store.js';
import {
  scorePaper, classStats, itemAnalysis, kr20, competencyRollup,
  learnerCompetencies, bandFor, toCsv, itemCsv, OPTIONS,
} from './analysis.js';
import {
  orderedExams, learnerSeries, sectionProgress, classTrend, competencyHistory,
} from './progress.js';
import { parentFeedback, classFeedback, quickLine } from './feedback.js';
import { parentReport, itemAnalysisReport, classReport, bandCounts } from './reports.js';
import {
  scoresWorkbook, parentPdf, parentsPdf, itemPdf, classPdf,
  saveFile, XLSX_MIME, PDF_MIME,
} from './exports.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad2 = n => String(n).padStart(2, '0');

let COMP = new Map();     // competency code to its curriculum record
let sheetOptions = 5;     // how many bubbles the printed form actually carries

/* ============================================================ navigation */

const TITLES = {
  class:   ['Class', 'Who is in it, and which grade'],
  test:    ['Test', 'Items, key, blueprint and the sheet'],
  scan:    ['Scan', 'Lay the paper flat, all four corners showing'],
  results: ['Results', 'Scores, MPS and item analysis'],
  teach:   ['Teach', 'What they missed, and what fixes it'],
};

function go(name) {
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === 'sc-' + name));
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.s === name));
  $('#tbTitle').textContent = TITLES[name][0];
  $('#tbSub').textContent = TITLES[name][1];
  document.body.classList.toggle('dark-shell', name === 'scan');
  if (name !== 'scan') { stopCam(); keyMode = false; $('#keymode').hidden = true; }
  if (name === 'class') drawClass();
  if (name === 'test') { drawTest(); drawKey(); drawBlueprint(); drawSheet(); }
  if (name === 'results') drawResults();
  if (name === 'teach') drawTeach();
}

$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) go(b.dataset.s);
});
$('#help').addEventListener('click', () => { location.href = 'overview.html'; });

/* ============================================================ context bar */

function drawCtx() {
  const sec = section(), ex = exam();
  $('#ctxClass').textContent = sec.name || 'Untitled class';
  $('#ctxExam').textContent = `${ex.title || 'Untitled test'}, ${ex.items} items`;
  const n = papersFor(ex.id).length;
  $('#ctxCount').textContent = n;
  $('#ctxCount').className = 'ctx-n' + (n ? ' live' : '');
}

$('#ctx').addEventListener('click', openPicker);
$('#pClose').addEventListener('click', () => { $('#picker').hidden = true; });

function openPicker() {
  $('#pBody').innerHTML = S.sections.map(sec => {
    const exams = examsFor(sec.id);
    return `
      <div class="pgroup${sec.id === S.activeSection ? ' on' : ''}">
        <div class="phead">${esc(sec.name)} <small>Grade ${sec.grade}</small></div>
        ${exams.length ? exams.map(e => {
          const n = S.papers.filter(p => p.examId === e.id).length;
          return `<button class="prow${e.id === S.activeExam ? ' on' : ''}" data-sec="${sec.id}" data-ex="${e.id}">
            <span class="prow-t"><b>${esc(e.title)}</b><small>${e.items} items, ${Object.keys(e.key).length} keyed</small></span>
            <span class="prow-n">${n}</span></button>`;
        }).join('') : `<div class="pempty">No test yet in this class</div>`}
      </div>`;
  }).join('');
  $('#picker').hidden = false;
}

$('#pBody').addEventListener('click', e => {
  const b = e.target.closest('.prow');
  if (!b) return;
  S.activeSection = b.dataset.sec;
  S.activeExam = b.dataset.ex;
  save();
  $('#picker').hidden = true;
  drawCtx(); drawClass(); drawTest(); drawKey(); drawBlueprint(); drawResults(); drawBadge();
  toast('Switched');
});

/* ============================================================ class screen */

function drawClass() {
  const sec = section();
  $('#secName').value = sec.name || '';
  $('#secGrade').value = String(sec.grade || 9);
  $('#secPick').innerHTML = S.sections.map(s =>
    `<option value="${s.id}"${s.id === sec.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
  $('#schoolName').value = S.settings.school || '';
  $('#teacherName').value = S.settings.teacher || '';
  $('#repLang').value = S.settings.lang || 'en';
  drawRoster();
}

function drawRoster() {
  const r = roster();
  const nos = Object.keys(r).map(Number).sort((a, b) => a - b);
  $('#rosterN').textContent = nos.length === 1 ? '1 learner' : `${nos.length} learners`;
  $('#rosterList').innerHTML = nos.length
    ? nos.map(n => `<div class="rrow"><b>${pad2(n)}</b><span>${esc(r[String(n)])}</span></div>`).join('')
    : `<div class="empty small">No list yet. Scores will show a number instead of a name.</div>`;
}

$('#secName').addEventListener('input', e => { section().name = e.target.value; save(); drawCtx(); });
$('#secGrade').addEventListener('change', e => {
  section().grade = +e.target.value; save();
  drawBlueprint(); drawTeach();
  toast(`Grade ${e.target.value}, competencies reloaded`);
});
$('#secPick').addEventListener('change', e => {
  S.activeSection = e.target.value;
  const first = examsFor(S.activeSection)[0];
  S.activeExam = first ? first.id : addExam('Untitled test').id;
  save(); drawCtx(); drawClass(); drawTest(); drawKey(); drawBlueprint(); drawResults(); drawBadge();
});
$('#addSection').addEventListener('click', () => {
  addSection('New class', section().grade);
  drawCtx(); drawClass(); drawTest(); drawKey(); drawBlueprint(); drawResults(); drawBadge();
  $('#secName').focus(); $('#secName').select();
  toast('Class added');
});
$('#delSection').addEventListener('click', () => {
  if (S.sections.length <= 1) { toast('Keep at least one class'); return; }
  const sec = section();
  const n = examsFor(sec.id).reduce((a, e) => a + S.papers.filter(p => p.examId === e.id).length, 0);
  if (!confirm(`Remove ${sec.name}, its tests and ${n} scanned paper${n === 1 ? '' : 's'}? This cannot be undone.`)) return;
  removeSection(sec.id);
  drawCtx(); drawClass(); drawTest(); drawKey(); drawBlueprint(); drawResults(); drawBadge();
  toast('Class removed');
});
$('#schoolName').addEventListener('input', e => { S.settings.school = e.target.value; save(); });
$('#teacherName').addEventListener('input', e => { S.settings.teacher = e.target.value; save(); });
$('#repLang').addEventListener('change', e => { S.settings.lang = e.target.value; save(); });

$('#pasteRoster').addEventListener('click', async () => {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch { /* clipboard may be refused */ }
  text = prompt('Paste the class list', text || '') || '';
  if (!text.trim()) return;
  const { roster: r, count } = parseRoster(text);
  if (!count) { toast('Nothing recognised in that text'); return; }
  section().roster = r; save();
  drawRoster(); drawResults();
  toast(`${count} learner${count === 1 ? '' : 's'} read`);
});
$('#clearRoster').addEventListener('click', () => {
  section().roster = {}; save(); drawRoster(); drawResults(); toast('List cleared');
});

/* ============================================================ test screen */

function drawTest() {
  const ex = exam();
  $('#exTitle').value = ex.title || '';
  $('#exItems').value = ex.items;
  $('#exPaper').value = ex.paper;
  $('#exOpts').value = String(ex.options || 5);
  $('#exCut').value = String(ex.partitions || 1);
  $('#exPick').innerHTML = examsFor(S.activeSection).map(e =>
    `<option value="${e.id}"${e.id === ex.id ? ' selected' : ''}>${esc(e.title)}</option>`).join('');
  drawFit();
}

/**
 * What this paper holds, said before the print dialog rather than after.
 *
 * The four controls above this line trade against each other. More choices
 * means fewer items across, a longer sheet means more items down, and a
 * tighter cut means less of everything but four times the sheets. A teacher
 * who finds that out from a failed print has already lost the paper.
 */
function drawFit() {
  const ex = exam();
  const opts = ex.options || 5;
  const cut = ex.partitions || 1;
  const max = capacity(ex.paper, opts, cut);
  const paper = PAPER[ex.paper];
  const el = $('#exFit');
  const letters = `A to ${OPTIONS[opts - 1]}`;
  const per = cut > 1 ? ` at ${cut} to a page` : '';

  if (ex.items > max) {
    el.className = 'fitline over';
    el.textContent = whyNot({ itemCount: ex.items, paper: ex.paper, options: opts, partitions: cut });
    return;
  }

  el.className = 'fitline';
  const g = lastRender?.geometry;
  const shape = g
    ? ` This sheet, <b>${g.form.cols} column${g.form.cols === 1 ? '' : 's'} of ${g.form.rows}`
      + ` row${g.form.rows === 1 ? '' : 's'}</b>, `
      + `${g.form.bubble.toFixed(1)} mm bubbles, ${g.form.rowPitch.toFixed(1)} mm apart.`
    : '';

  // The saving in pages, counted against the class actually on the roll.
  // A cut that halves the paper is the whole point of the control, and a
  // teacher reading "2 a page" still has to do that sum in their head.
  const heads = Object.keys(roster()).length;
  const saving = cut > 1 && heads
    ? ` ${heads} learner${heads === 1 ? '' : 's'} take <b>${Math.ceil(heads / cut)} page`
      + `${Math.ceil(heads / cut) === 1 ? '' : 's'}</b> instead of ${heads}.`
    : cut > 1 ? ` One page gives <b>${cut} sheets</b>.` : '';

  const cut2 = lastRender?.titleCut
    ? ' The title is longer than this sheet prints, so it comes out cut short.'
    : '';

  el.innerHTML = `${esc(paper.label)}${per} holds <b>${max} items</b> at ${letters}`
    + `${max === HARD_MAX ? ', the most a sheet carries' : ''}.${shape}${saving}${cut2}`;
}

$('#exTitle').addEventListener('input', e => {
  exam().title = e.target.value; save(); drawCtx(); drawSheet();
});

/**
 * Does the exam title print cut short on this sheet?
 *
 * Measured, never guessed from a character count, because the answer depends
 * on the typeface and on which letters are in the name. It is measured in a
 * probe hung off the body rather than on the drawn sheet, because the Test
 * screen is often not the screen on show, and an element inside a hidden
 * screen reports a width of nought, which reads as "it fits" every time.
 */
function titleRunsOver(r, title) {
  const h = r.geometry.head;
  const probe = document.createElement('div');
  probe.className = 'sheet';
  probe.style.cssText = 'position:absolute;left:-9999px;top:0;width:200mm;height:20mm';
  probe.innerHTML = `<div class="slip tier-${r.geometry.tier}" style="width:200mm;height:20mm">`
    + `<div class="t ttl" style="left:0;top:0;width:${h.titleW}mm;height:${h.titleH}mm"></div></div>`;
  document.body.appendChild(probe);
  const el = probe.querySelector('.t.ttl');
  el.textContent = title || 'Answer Sheet';
  const over = el.scrollWidth > el.clientWidth + 1;
  probe.remove();
  return over;
}
$('#exItems').addEventListener('change', e => {
  const n = Math.max(1, Math.min(HARD_MAX, +e.target.value || 50));
  exam().items = n; e.target.value = n; save();
  drawKey(); drawSheet(); drawBlueprint(); drawCtx(); drawFit(); regradeAll();
});
$('#exPaper').addEventListener('change', e => {
  exam().paper = e.target.value; save(); drawSheet(); drawFit();
});
$('#exCut').addEventListener('change', e => {
  // A sheet already scanned was printed to the old cut, and its geometry is
  // not this one. The papers stay, their key stays, but the teacher is told
  // plainly that the sheets in the pile no longer match what prints now.
  const ex = exam();
  const n = +e.target.value;
  if (!PARTITION_CHOICES.includes(n)) return;
  const scanned = papersFor(ex.id).length;
  if (scanned && !confirm(
    `${scanned} paper${scanned === 1 ? '' : 's'} here `
    + `${scanned === 1 ? 'was' : 'were'} read off the old sheet. `
    + `Reprint before scanning any more. Change to ${PARTITION_LABEL[n].toLowerCase()}?`)) {
    e.target.value = String(ex.partitions || 1);
    return;
  }
  ex.partitions = n; save(); drawSheet(); drawFit();
});
$('#exOpts').addEventListener('change', e => {
  // Changing the number of choices changes every answer key letter that is
  // now out of range, so the key is cut back rather than left holding an E
  // the sheet no longer prints.
  const ex = exam();
  const n = +e.target.value;
  const dropped = Object.entries(ex.key || {})
    .filter(([, v]) => OPTIONS.indexOf(v) >= n).map(([q]) => q);
  if (dropped.length && !confirm(
    `${dropped.length} answer${dropped.length === 1 ? '' : 's'} in the key use a letter past `
    + `${OPTIONS[n - 1]}. Change to A to ${OPTIONS[n - 1]} and clear ${dropped.length === 1 ? 'it' : 'them'}?`)) {
    e.target.value = String(ex.options || 5);
    return;
  }
  for (const q of dropped) delete ex.key[q];
  ex.options = n;
  save();
  drawKey(); drawSheet(); drawFit(); regradeAll();
  if (dropped.length) toast(`${dropped.length} key letter${dropped.length === 1 ? '' : 's'} cleared`);
});
$('#exPick').addEventListener('change', e => {
  S.activeExam = e.target.value; save();
  drawCtx(); drawTest(); drawKey(); drawBlueprint(); drawSheet(); drawResults(); drawBadge();
});
$('#addExam').addEventListener('click', () => {
  addExam('New test');
  drawCtx(); drawTest(); drawKey(); drawBlueprint(); drawSheet(); drawResults(); drawBadge();
  $('#exTitle').focus(); $('#exTitle').select();
  toast('Test added');
});

/* ---------- answer key ---------- */

function drawKey() {
  const ex = exam();
  const opts = OPTIONS.slice(0, sheetOptions);
  $('#keyN').textContent = `${Object.keys(ex.key).length} of ${ex.items}`;
  $('#keygrid').innerHTML = Array.from({ length: ex.items }, (_, i) => {
    const q = i + 1, k = ex.key[q] || null;
    return `<div class="krow"><b>${q}</b>${opts.map(o =>
      `<button class="kopt${k === o ? ' on' : ''}" data-q="${q}" data-o="${o}">${o}</button>`).join('')}</div>`;
  }).join('');
}

$('#keygrid').addEventListener('click', e => {
  const b = e.target.closest('.kopt');
  if (!b) return;
  const ex = exam(), q = +b.dataset.q, o = b.dataset.o;
  if (ex.key[q] === o) delete ex.key[q]; else ex.key[q] = o;
  save(); drawKey(); regradeAll();
});
$('#clearKey').addEventListener('click', () => {
  exam().key = {}; save(); drawKey(); regradeAll(); toast('Key cleared');
});
$('#pasteKey').addEventListener('click', async () => {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch { /* clipboard may be refused */ }
  text = prompt('Paste the answer key', text || '') || '';
  if (!text.trim()) return;
  const parsed = parseKey(text, exam().items);
  if (!parsed.count) { toast('Nothing recognised in that text'); return; }
  exam().key = parsed.key; save(); drawKey(); regradeAll();
  toast(`Key set, ${parsed.count} item${parsed.count === 1 ? '' : 's'}`);
});

let keyMode = false;
$('#scanKey').addEventListener('click', () => {
  keyMode = true;
  $('#keymode').hidden = false;
  go('scan');
  chip('Show the bubbled key sheet', '');
  toast('The next sheet read becomes the key');
});

/* ---------- blueprint ---------- */

function parseItems(text, max) {
  const out = new Set();
  for (const part of String(text || '').split(/[,\s]+/)) {
    if (!part) continue;
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) continue;
    const a = +m[1], b = m[2] ? +m[2] : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= max) out.add(i);
  }
  return [...out].sort((x, y) => x - y);
}

function compressItems(list) {
  if (!list.length) return '';
  const s = [...list].sort((a, b) => a - b);
  const parts = [];
  let a = s[0], prev = s[0];
  for (let i = 1; i <= s.length; i++) {
    const v = s[i];
    if (v === prev + 1) { prev = v; continue; }
    parts.push(a === prev ? String(a) : `${a}-${prev}`);
    a = v; prev = v;
  }
  return parts.join(', ');
}

function drawBlueprint() {
  const ex = exam(), sec = section();
  const weeks = weeksForGrade(sec.grade);
  const mapped = Object.keys(ex.blueprint || {}).length;
  $('#bpN').textContent = `${mapped} of ${ex.items} items mapped`;

  if (!weeks.length) {
    $('#bpWeek').innerHTML = '';
    $('#bplist').innerHTML = `<div class="empty small">No competency list for Grade ${sec.grade} in this build.</div>`;
    return;
  }

  const current = $('#bpWeek').value || String(weeks[0].week);
  $('#bpWeek').innerHTML = weeks.map(w =>
    `<option value="${w.week}"${String(w.week) === current ? ' selected' : ''}>Week ${esc(w.weekLabel)}</option>`).join('');

  const w = weeks.find(x => String(x.week) === String($('#bpWeek').value)) || weeks[0];
  const byCode = {};
  for (const [q, code] of Object.entries(ex.blueprint || {})) {
    (byCode[code] = byCode[code] || []).push(+q);
  }

  $('#bplist').innerHTML = `
    <div class="bptopic">${esc(w.topic || '')}</div>
    ${w.competencies.map(c => `
      <div class="bprow">
        <div class="bptext">${esc(c.text)}</div>
        <div class="bpin">
          <input type="text" inputmode="numeric" placeholder="items, like 1-5"
                 data-code="${esc(c.code)}" value="${compressItems(byCode[c.code] || [])}">
          <span class="bpcount">${(byCode[c.code] || []).length}</span>
        </div>
      </div>`).join('')}`;
}

$('#bpWeek').addEventListener('change', drawBlueprint);
$('#bplist').addEventListener('change', e => {
  const input = e.target.closest('input[data-code]');
  if (!input) return;
  const ex = exam(), code = input.dataset.code;
  for (const [q, c] of Object.entries(ex.blueprint)) if (c === code) delete ex.blueprint[q];
  for (const q of parseItems(input.value, ex.items)) ex.blueprint[q] = code;
  save(); drawBlueprint();
});
$('#bpClear').addEventListener('click', () => {
  exam().blueprint = {}; save(); drawBlueprint(); toast('Blueprint cleared');
});

/* ---------- answer sheet ---------- */

const pageStyle = document.createElement('style');
document.head.appendChild(pageStyle);
let lastRender = null;

function drawSheet() {
  const ex = exam();
  try {
    const r = renderSheet({
      itemCount: ex.items, paper: ex.paper, options: ex.options || 5,
      partitions: ex.partitions || 1,
      header: { exam: ex.title, school: section().name, subject: '' },
    });
    lastRender = r;
    sheetOptions = r.geometry.form.options || 5;
    $('#stage').innerHTML = r.html;
    const g = r.geometry;
    // The preview and the print dialog are sized to the PAGE, which is what
    // goes through the printer. Everything else here is the slip.
    const P = r.sheet.page;
    pageStyle.textContent = `@page{size:${P.w}mm ${P.h}mm;margin:0}`;
    const box = $('.sheetbox'), node = $('#stage').firstChild;
    const pxmm = node.offsetWidth / P.w;
    const sc = Math.min(1, (box.clientWidth - 18) / (P.w * pxmm));
    $('#stage').style.transform = `scale(${sc})`;
    box.style.height = (P.h * pxmm * sc + 18) + 'px';
    r.titleCut = titleRunsOver(r, ex.title);

    // The bar is shorter on a small slip, so the instruction names the length
    // actually printed. A hint that says 50 mm beside a 40 mm bar teaches a
    // teacher to distrust the one measurement that catches a shrunk photocopy.
    $('#printHint').innerHTML =
      `Print at <b>Actual size</b>, never Fit to page. Measure the ${g.ruler.len} mm bar at `
      + 'the foot with a ruler before you photocopy a class set. A sheet shrunk by a '
      + 'photocopier is the one fault this app cannot read around.'
      + (r.sheet.perPage > 1
        ? ` Cut along the dashed line${r.sheet.cuts.length === 1 ? '' : 's'} and hand out `
          + `the ${r.sheet.perPage} sheets.`
        : '');

    $('#geoTag').textContent =
      `${g.form.cols} column${g.form.cols === 1 ? '' : 's'} of ${g.form.rows}`
      + ` row${g.form.rows === 1 ? '' : 's'}, ${g.form.options} choices`
      + (r.sheet.perPage > 1 ? `, ${r.sheet.perPage} a page` : '');
    drawFit();
  } catch (err) {
    lastRender = null;
    $('#stage').innerHTML = '';
    $('#geoTag').textContent = 'will not fit';
    $('#printHint').textContent = '';
    $('.sheetbox').style.height = 'auto';
    $('#stage').innerHTML = `<div class="empty small">${esc(err.message)}</div>`;
    drawFit();
  }
}

$('#doPrint').addEventListener('click', () => window.print());
$('#zoomSheet').addEventListener('click', () => {
  if (!lastRender) { toast('Nothing to show yet'); return; }
  $('#zStage').innerHTML = lastRender.html;
  $('#zSub').textContent = geometryKey(lastRender.geometry);
  $('#zoom').hidden = false;
});
$('#zClose').addEventListener('click', () => { $('#zoom').hidden = true; });

/* ============================================================ camera */

let stream = null, track = null, loop = null, busy = false, lastFingerprint = '';
const video = $('#video');
const work = document.createElement('canvas');

async function startCam() {
  if (stream) return;
  if (!navigator.mediaDevices?.getUserMedia) { chip('This browser cannot open a camera, use Photo', 'bad'); return; }
  if (!window.isSecureContext) { chip('Cameras need a secure address, use Photo', 'bad'); return; }
  chip('Opening the camera', '');
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
  } catch {
    chip('The camera was refused, use Photo instead', 'bad');
    return;
  }
  video.srcObject = stream;
  track = stream.getVideoTracks()[0];
  try { await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch { /* not every phone exposes focus */ }
  $('#camoff').hidden = true;
  $('#shutter').classList.add('live');
  chip(keyMode ? 'Show the bubbled key sheet' : 'Looking for a sheet', '');
  loop = setInterval(tick, 260);
}

function stopCam() {
  if (loop) { clearInterval(loop); loop = null; }
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; track = null; }
  $('#camoff').hidden = false;
  $('#shutter').classList.remove('live');
  $('#torch').classList.remove('on');
  $('#guide').className = 'guide';
  chip('Camera is off', '');
}

$('#shutter').addEventListener('click', () => (stream ? stopCam() : startCam()));
$('#torch').addEventListener('click', async () => {
  if (!track) { toast('Turn the camera on first'); return; }
  const on = !$('#torch').classList.contains('on');
  try {
    await track.applyConstraints({ advanced: [{ torch: on }] });
    $('#torch').classList.toggle('on', on);
  } catch { toast('This phone has no torch control'); }
});

function tick() {
  if (busy || !$('#auto').checked || !video.videoWidth) return;
  busy = true;
  try {
    work.width = video.videoWidth;
    work.height = video.videoHeight;
    const cx = work.getContext('2d', { willReadFrequently: true });
    cx.drawImage(video, 0, 0);
    handle(cx.getImageData(0, 0, work.width, work.height), true);
  } finally { busy = false; }
}

/* ---------- photographs ---------- */

$('#pickWrap').addEventListener('click', () => $('#pick').click());
$('#pick').addEventListener('change', async e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  stopCam();
  let done = 0, failed = 0;
  const why = [];
  for (const f of files) {
    chip(`Reading ${done + failed + 1} of ${files.length}`, '');
    lastFailure = null;
    try {
      const bmp = await createImageBitmap(f);
      work.width = bmp.width; work.height = bmp.height;
      const cx = work.getContext('2d', { willReadFrequently: true });
      cx.drawImage(bmp, 0, 0);
      if (handle(cx.getImageData(0, 0, bmp.width, bmp.height), false)) done++;
      else { failed++; if (lastFailure) why.push(lastFailure); }
    } catch { failed++; }
    await new Promise(r => setTimeout(r, 24));
  }

  // The count alone is not an answer. This loop used to end by writing
  // "0 read, 1 could not be read" straight over the sentence that said the
  // paper was from a different test, which is the one thing the teacher
  // needed and the only thing they could have acted on.
  if (!failed) { chip(`${done} read`, 'ok'); return; }
  if (files.length === 1) return;   // handle() already said why, in full

  chip(`${done} read, ${failed} could not be read`, 'warn');
  // A paper the code refused and a paper the code could not read are both
  // papers that may belong to another test, so neither is reported as a
  // photography problem the teacher can fix by trying again.
  const strangers = why.filter(r => r.mismatch).length;
  const unread = failed - strangers;
  const is = (n) => (n === 1 ? 'is' : 'are');
  if (strangers && !unread) {
    toast(`${strangers} of these ${is(strangers)} not from the open test.`);
  } else if (strangers) {
    toast(`${strangers} of these ${is(strangers)} not from the open test, and `
        + `${unread} would not read at all.`);
  } else if (why[0]) {
    toast(why[0].advice || why[0].reason);
  }
});

/* ---------- the read ---------- */

/** Why the last sheet was turned away, so a batch can report more than a count. */
let lastFailure = null;

function handle(imageData, live) {
  const ex = exam();
  let res;
  try {
    res = readSheet(imageData, {
      itemCount: ex.items, paper: ex.paper, options: ex.options || 5,
      partitions: ex.partitions || 1,
    });
  } catch (err) { chip(err.message, 'bad'); return false; }

  if (!res.ok) {
    $('#guide').className = 'guide';
    // A sheet whose code does not match the open test is not a framing
    // problem that will right itself on the next frame, so it is said in
    // full and said loudly, even while the camera is running. Everything
    // else is the teacher still lining the paper up.
    lastFailure = res;
    if (res.mismatch) {
      chip(res.reason, 'bad');
      if (res.advice) toast(res.advice);
      beep(false);
    } else {
      chip(hint(res.reason), live ? '' : 'bad');
    }
    return false;
  }
  $('#guide').className = 'guide found';

  if (keyMode) return takeKey(res);

  const no = res.identity.studentNo;
  const fingerprint = (no ?? 'x') + ':' + res.results.map(r => r.mark || '-').join('');
  if (live && fingerprint === lastFingerprint) {
    chip('Same paper, lay the next one down', 'ok');
    return false;
  }
  lastFingerprint = fingerprint;
  commit(res);
  return true;
}

function hint(reason) {
  if (/four corner/i.test(reason)) return 'Show all four corners of the paper';
  if (/which way up/i.test(reason)) return 'Flatten the paper, the corner mark is unclear';
  if (/cropped|size/i.test(reason)) return 'Move the phone back a little';
  if (/sheet code/i.test(reason)) return 'Fill the frame with the sheet and let it focus';
  if (/did not check out/i.test(reason)) return 'The sheet code is damaged, use another copy';
  return reason;
}

/**
 * Reading the key off a bubbled sheet, which is how a teacher who has just
 * finished the test actually has the key. An item the reader is unsure of is
 * left out of the key and reported, never guessed, because a guessed key
 * misgrades the whole class at once.
 */
function takeKey(res) {
  const ex = exam();
  const key = {};
  let unclear = 0, blank = 0;
  for (const r of res.results) {
    if (String(r.status || '').startsWith('flag')) { unclear++; continue; }
    if (!r.mark) { blank++; continue; }
    key[r.item] = r.mark;
  }
  ex.key = key;
  save();
  keyMode = false;
  $('#keymode').hidden = true;
  stopCam();
  drawKey(); regradeAll();
  go('test');
  const parts = [`${Object.keys(key).length} items read`];
  if (blank) parts.push(`${blank} left blank`);
  if (unclear) parts.push(`${unclear} unclear and not keyed`);
  toast(parts.join(', '));
  return true;
}

function commit(res) {
  const ex = exam();
  // Keep the measured darkness of each bubble for the flagged items only.
  // On review the teacher sees what the reader saw, rounded to whole
  // percents, instead of being asked to trust a verdict with no evidence.
  const flaggedFills = {};
  for (const r of res.results) {
    if (String(r.status || '').startsWith('flag') && Array.isArray(r.fills)) {
      flaggedFills[r.item] = r.fills.map(v => Math.round(v * 100) / 100);
    }
  }

  const paper = {
    id: uid(),
    examId: ex.id,
    no: res.identity.studentNo,
    set: res.identity.set,
    idStatus: res.identity.status,
    marks: Object.fromEntries(res.results.map(r => [r.item, r.mark])),
    status: Object.fromEntries(res.results.map(r => [r.item, r.status])),
    fills: flaggedFills,
    at: Date.now(),
  };
  paper.name = nameFor(paper.no);
  scorePaper(paper, ex);
  const { replaced } = putPaper(paper);
  showCard(paper, replaced);
  beep(paper.flags > 0);
  drawCtx(); drawResults(); drawBadge();
}

function regradeAll() {
  const ex = exam();
  papersFor(ex.id).forEach(p => { p.name = nameFor(p.no); scorePaper(p, ex); });
  save();
  drawResults(); drawBadge();
}

/* ============================================================ result card */

let current = null;

function showCard(p, replaced) {
  const ex = exam();
  current = p;
  $('#cScore').innerHTML = `${p.score}<small> of ${p.keyed || ex.items}</small>`;
  $('#cPct').textContent = Math.round(p.pct || 0) + '%';
  $('#cPct').className = 'pctring ' + (p.pct >= 75 ? 'good' : p.pct >= 50 ? 'warn' : 'bad');
  const who = p.name
    ? `${esc(p.name)} <small>No. ${pad2(p.no)}</small>`
    : (p.no != null ? `Student No. ${pad2(p.no)}` : 'Student number not shaded');
  $('#cWho').innerHTML = who + (p.set ? ` <small>Set ${esc(p.set)}</small>` : '') +
    (replaced ? ' <small class="repl">rescanned, the earlier read was replaced</small>' : '');
  // The one line of feedback that appears the instant a paper is read, with
  // the learner's own history behind it when there is any.
  let series = null;
  try {
    const exams = orderedExams(S.exams, section().id);
    const all = S.papers.filter(x => exams.some(e => e.id === x.examId));
    if (p.no != null) series = learnerSeries(exams, all, p.no, p.name);
  } catch { /* feedback is a courtesy, never a blocker */ }
  $('#cAuto').textContent = quickLine(p, ex, series, 'en');

  $('#cFlags').innerHTML = p.flags
    ? `<span class="pill warn">&#9888; ${p.flags} item${p.flags > 1 ? 's' : ''} this app will not guess</span>`
    : `<span class="pill good">&#10003; Every item read cleanly</span>`;
  $('#cReview').hidden = !p.flags;
  $('#card').hidden = false;
  requestAnimationFrame(() => $('#card').classList.add('up'));
}

function hideCard() {
  $('#card').classList.remove('up');
  setTimeout(() => { $('#card').hidden = true; }, 220);
}
$('#cNext').addEventListener('click', () => { hideCard(); chip('Lay the next paper down', ''); });
$('#cReview').addEventListener('click', () => { hideCard(); openReview(current); });

/* ============================================================ flag review */

const WHY = {
  flag_faint: 'Too faint to be sure',
  flag_multi: 'Two marks found',
  flag_close: 'Two marks too close to call',
  flag_unread: 'Could not be read',
};

let reviewTarget = null;

function openReview(p) {
  if (!p) return;
  reviewTarget = p;
  const ex = exam();
  const opts = OPTIONS.slice(0, sheetOptions);
  const flagged = [];
  for (let q = 1; q <= ex.items; q++) if (String(p.status?.[q] || '').startsWith('flag')) flagged.push(q);

  $('#rSub').textContent = `${flagged.length} item${flagged.length === 1 ? '' : 's'} on ` +
    (p.name || (p.no != null ? 'No. ' + pad2(p.no) : 'this paper'));

  $('#rBody').innerHTML = flagged.map(q => {
    const fill = p.fills?.[q] || null;
    return `<div class="ritem">
      <div class="rhead"><b>Item ${q}</b><span>${WHY[p.status[q]] || 'Unclear'}</span></div>
      ${fill ? `<div class="rfill">${opts.map((o, i) =>
        `<i style="--h:${Math.round(Math.max(0, Math.min(1, fill[i] || 0)) * 100)}%"><em>${o}</em></i>`).join('')}</div>` : ''}
      <div class="ropts">
        ${opts.map(o => `<button class="ropt" data-q="${q}" data-o="${o}">${o}</button>`).join('')}
        <button class="ropt blank" data-q="${q}" data-o="">Blank</button>
      </div></div>`;
  }).join('');
  $('#review').hidden = false;
}

$('#rBody').addEventListener('click', e => {
  const b = e.target.closest('.ropt');
  if (!b || !reviewTarget) return;
  const q = +b.dataset.q;
  b.closest('.ropts').querySelectorAll('.ropt').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  reviewTarget.marks[q] = b.dataset.o || null;
  reviewTarget.status[q] = MARK.MARKED;
});
$('#rDone').addEventListener('click', () => {
  if (reviewTarget) { scorePaper(reviewTarget, exam()); save(); }
  $('#review').hidden = true;
  drawResults(); drawBadge();
  toast('Saved');
});
$('#rClose').addEventListener('click', () => { $('#review').hidden = true; });

/* ============================================================ results */

function drawResults() {
  const ex = exam();
  const papers = papersFor(ex.id);
  const st = classStats(papers, ex);

  if (!papers.length) {
    $('#sum').innerHTML = `<div class="empty">No papers yet in <b>${esc(ex.title)}</b>.
      Go to Scan and lay the first one down.</div>`;
    $('#papers').innerHTML = '';
    $('#itemRows').innerHTML = '';
    $('#krbox').innerHTML = '';
    return;
  }

  $('#sum').innerHTML = `
    <div class="statrow">
      <div class="stat"><b>${st.n}</b><small>papers</small></div>
      <div class="stat"><b>${st.mps.toFixed(1)}</b><small>MPS</small></div>
      <div class="stat"><b>${st.mean.toFixed(1)}</b><small>mean of ${st.items}</small></div>
      <div class="stat ${st.flags ? 'warn' : ''}"><b>${st.flags}</b><small>unresolved</small></div>
    </div>
    <div class="bandline"><span class="pill band b${bandIdx(st.mps)}">${esc(st.band.label)}</span>
      <span class="muted">${st.passing} of ${st.n} at 75 percent or better</span></div>`;

  const r = roster();
  $('#papers').innerHTML = [...papers]
    .sort((a, b) => (a.no ?? 1e9) - (b.no ?? 1e9))
    .map(p => {
      const name = p.name || r[String(p.no)] || null;
      const pct = Math.round(p.pct || 0);
      return `<button class="paper${p.flags ? ' hasflag' : ''}" data-id="${p.id}">
        <span class="pno">${p.no != null ? pad2(p.no) : '??'}</span>
        <span class="pmid">
          <b>${name ? esc(name) : 'Student No. ' + (p.no != null ? pad2(p.no) : 'not shaded')}</b>
          <small>${p.score} of ${p.keyed || ex.items}${p.flags ? ' &middot; ' + p.flags + ' to check' : ''}${p.set ? ' &middot; Set ' + esc(p.set) : ''}</small>
        </span>
        <span class="pct ${pct >= 75 ? 'good' : pct >= 50 ? 'warn' : 'bad'}">${pct}%</span>
      </button>`;
    }).join('');

  drawItems(papers, ex);
}

function bandIdx(mps) {
  if (mps >= 86) return 'a';
  if (mps >= 66) return 'b';
  if (mps >= 35) return 'c';
  return 'd';
}

function drawItems(papers, ex) {
  const rows = itemAnalysis(papers, ex);
  const kr = kr20(papers, ex, rows);

  $('#krbox').innerHTML = kr.ok
    ? `<div class="kr"><b>KR-20 ${kr.value.toFixed(2)}</b><span>${esc(kr.label)} reliability across ${papers.length} papers</span></div>`
    : `<div class="kr muted"><b>KR-20 held back</b><span>${esc(kr.reason)}</span></div>`;

  $('#itemRows').innerHTML = rows.map(r => {
    const pc = Math.round(r.p * 100);
    const bars = OPTIONS.slice(0, sheetOptions).map(o => {
      const n = r.counts[o] || 0;
      const share = r.answered ? n / r.answered : 0;
      const isKey = o === r.key;
      return `<span class="opt${isKey ? ' key' : ''}${!isKey && n === 0 ? ' dead' : ''}">
        <i style="--w:${Math.round(share * 100)}%"></i><em>${o}</em><u>${n}</u></span>`;
    }).join('');
    return `<div class="irow">
      <div class="ihead">
        <b>Item ${r.item}</b>
        <span class="ikey">${r.key ? 'Key ' + r.key : 'No key'}</span>
        <span class="pill v-${r.verdict.tone}">${verdictIcon(r.verdict.tone)} ${esc(r.verdict.label)}</span>
      </div>
      <div class="imeta">
        <span><b>${pc}%</b> correct, ${esc(r.difficulty.toLowerCase())}</span>
        <span><b>D ${r.D.toFixed(2)}</b></span>
        ${r.flagged ? `<span class="warn">${r.flagged} left out, unresolved</span>` : ''}
      </div>
      <div class="opts">${bars}</div>
      ${r.deadOptions.length ? `<div class="idead">Nobody chose ${r.deadOptions.join(' or ')}, ${r.deadOptions.length === 1 ? 'that choice is' : 'those choices are'} doing no work</div>` : ''}
    </div>`;
  }).join('');
}

function verdictIcon(tone) {
  return tone === 'good' ? '&#10003;' : tone === 'warn' ? '&#9888;' : tone === 'bad' ? '&#10007;' : '&#9675;';
}

$('#resTabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  $$('#resTabs button').forEach(x => x.classList.toggle('on', x === b));
  $('#viewPapers').hidden = b.dataset.v !== 'papers';
  $('#viewItems').hidden = b.dataset.v !== 'items';
  $('#viewProgress').hidden = b.dataset.v !== 'progress';
  if (b.dataset.v === 'progress') drawProgress();
});

/* ============================================================ progress */

/**
 * One test says who failed. A series says whether anything done about it
 * worked, which is the only question worth asking after the second test.
 */
function drawProgress() {
  const sec = section();
  const exams = orderedExams(S.exams, sec.id);
  const papers = S.papers.filter(p => exams.some(e => e.id === p.examId));
  const pad = $('#progressPad');

  if (exams.length < 2) {
    pad.innerHTML = `<div class="block"><h3>One test is not a trend</h3>
      <p class="hint">This class has ${exams.length} test${exams.length === 1 ? '' : 's'} on record.
      Scan a second one and every learner here gets a line you can follow, against the class and
      against the passing mark.</p></div>`;
    return;
  }

  const trend = classTrend(exams, papers).filter(t => t.mps != null);
  const rows = sectionProgress(exams, papers, roster());

  pad.innerHTML = `
    <div class="block tight">
      <div class="bhead"><h3>The class, test by test</h3><span class="tag">${trend.length} tests</span></div>
      ${trendStrip(trend)}
    </div>
    ${rows.length ? `
      <div class="seglabel">Every learner, weakest latest result first</div>
      ${[...rows].sort((a, b) => (a.latest?.pct ?? 999) - (b.latest?.pct ?? 999)).map(r => learnerRow(r, exams)).join('')}`
    : `<div class="empty">No papers in this class yet.</div>`}`;

  pad.querySelectorAll('.lrn').forEach(el => {
    el.querySelector('.lrnhead').addEventListener('click', () => {
      el.classList.toggle('open');
      if (el.classList.contains('open') && !el.dataset.filled) {
        el.dataset.filled = '1';
        el.querySelector('.lrnbody').innerHTML = learnerDetail(+el.dataset.no, exams, papers);
      }
    });
  });
}

function trendStrip(trend) {
  const max = 100;
  return `<div class="tstrip">${trend.map((t, i) => {
    const prev = i ? trend[i - 1].mps : null;
    const d = prev == null ? null : t.mps - prev;
    return `<div class="tcol">
      <span class="tbar"><i style="--h:${Math.round((t.mps / max) * 100)}%"></i></span>
      <b>${Math.round(t.mps)}</b>
      <small>${esc(shortName(t.title))}</small>
      ${d == null ? '' : `<u class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : ''}${Math.round(d)}</u>`}
    </div>`;
  }).join('')}</div>`;
}

function learnerRow(r, exams) {
  const pct = r.latest ? Math.round(r.latest.pct) : null;
  const tone = pct == null ? 'idle' : pct >= 75 ? 'good' : pct >= 50 ? 'warn' : 'bad';
  const d = r.delta;
  return `
  <div class="lrn ${tone}" data-no="${r.no}">
    <button class="lrnhead">
      <span class="pno">${pad2(r.no)}</span>
      <span class="lrntxt">
        <b>${esc(r.name || 'Student No. ' + pad2(r.no))}</b>
        <small>${r.taken} of ${exams.length} tests taken &middot; best ${Math.round(r.best)}%</small>
      </span>
      <span class="lrnnum">
        <b>${pct == null ? '&#8211;' : pct + '%'}</b>
        ${d == null ? `<u class="flat">${esc(r.trend.label)}</u>`
                    : `<u class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : ''}${Math.round(d)}</u>`}
      </span>
    </button>
    <div class="lrnbody"></div>
  </div>`;
}

function learnerDetail(no, exams, papers) {
  const series = learnerSeries(exams, papers, no, nameFor(no));
  const hist = competencyHistory(exams, papers, no, COMP);

  const dots = series.tests.map(t => {
    if (!t.taken) return `<div class="tdot miss"><b>&#8211;</b><small>${esc(shortName(t.title))}</small><u>absent</u></div>`;
    const v = Math.round(t.pct);
    const rel = t.aboveClass == null ? '' :
      `<u class="${t.aboveClass >= 0 ? 'up' : 'down'}">${t.aboveClass >= 0 ? '+' : ''}${Math.round(t.aboveClass)} vs class</u>`;
    return `<div class="tdot ${v >= 75 ? 'ok' : 'low'}"><b>${v}%</b><small>${esc(shortName(t.title))}</small>${rel}</div>`;
  }).join('');

  const comp = hist.length ? `
    <div class="sub">Competency by competency</div>
    ${hist.map(c => `
      <div class="chist ${c.reached ? 'ok' : 'low'}">
        <div class="chtxt">${esc(c.text)}</div>
        <div class="chnums">
          ${c.points.map(p => `<span>${Math.round(p.pct)}%</span>`).join('<i>&rarr;</i>')}
          ${c.delta == null ? '' : `<u class="${c.delta >= 0 ? 'up' : 'down'}">${c.delta >= 0 ? '+' : ''}${Math.round(c.delta)}</u>`}
        </div>
      </div>`).join('')}` : '';

  return `
    <div class="pillrow">
      <span class="pill v-${series.trend.tone}">${esc(series.trend.label)}</span>
      ${series.mean != null ? `<span class="pill flat">average ${Math.round(series.mean)}%</span>` : ''}
    </div>
    <div class="tdots">${dots}</div>
    ${comp}
    <button class="btn ghost wide mt" data-parent="${no}">Parent report for this learner</button>`;
}

$('#progressPad').addEventListener('click', e => {
  const b = e.target.closest('[data-parent]');
  if (!b) return;
  const no = +b.dataset.parent;
  const p = papersFor(exam().id).find(x => x.no === no)
         || S.papers.filter(x => x.no === no).sort((a, b2) => b2.at - a.at)[0];
  if (p) openParentReport(p); else toast('No paper for that learner yet');
});

const shortName = t => {
  const s = String(t || '').trim();
  if (s.length <= 10) return s;
  const w = s.split(/\s+/).filter(x => /^[A-Za-z0-9]/.test(x));
  return w.length >= 2 ? w.map(x => x[0].toUpperCase()).join('').slice(0, 4) : s.slice(0, 8);
};

$('#papers').addEventListener('click', e => {
  const b = e.target.closest('.paper');
  if (!b) return;
  const p = S.papers.find(x => String(x.id) === b.dataset.id);
  if (!p) return;
  if (p.flags) openReview(p); else showCard(p, false);
});

$('#wipePapers').addEventListener('click', () => {
  const ex = exam();
  const n = papersFor(ex.id).length;
  if (!n) return;
  if (!confirm(`Clear all ${n} paper${n === 1 ? '' : 's'} from ${ex.title}? This cannot be undone.`)) return;
  clearPapers(ex.id);
  lastFingerprint = '';
  drawCtx(); drawResults(); drawBadge(); drawTeach();
  toast('Papers cleared');
});

/** Everything about this test, in one workbook of six sheets. */
function workbookArgs() {
  const ctx = reportContext();
  const ex = ctx.exam;
  const rows = itemAnalysis(ctx.papers, ex);
  const stats = classStats(ctx.papers, ex);
  const exams = orderedExams(S.exams, ctx.section.id);
  const allPapers = S.papers.filter(p => exams.some(e => e.id === p.examId));
  return {
    ...ctx, rows, stats,
    kr: kr20(ctx.papers, ex, rows),
    roll: competencyRollup(ctx.papers, ex, ex.blueprint, COMP),
    exams,
    series: sectionProgress(exams, allPapers, roster()),
    trend: classTrend(exams, allPapers),
    roster: roster(),
    opts: sheetOptions,
  };
}

$('#xlsAll').addEventListener('click', () => {
  const ex = exam();
  if (!papersFor(ex.id).length) { toast('No papers yet'); return; }
  try {
    saveFile(`${safeName(ex.title)}.xlsx`, scoresWorkbook(workbookArgs()), XLSX_MIME);
    toast('Workbook saved to your downloads');
  } catch (err) {
    console.error(err);
    toast('Could not build the workbook');
  }
});

$('#csvScores').addEventListener('click', () => {
  const ex = exam();
  download(`${safeName(ex.title)}-scores.csv`, toCsv(papersFor(ex.id), ex, roster()));
});
$('#csvItems').addEventListener('click', () => {
  const ex = exam();
  download(`${safeName(ex.title)}-item-analysis.csv`, itemCsv(itemAnalysis(papersFor(ex.id), ex)));
});

function drawBadge() {
  const f = papersFor(exam().id).reduce((a, p) => a + (p.flags || 0), 0);
  const b = $('#badge');
  b.hidden = !f;
  b.textContent = f > 99 ? '99+' : f;
}

/* ============================================================ teach */

function drawTeach() {
  const ex = exam(), sec = section();
  const papers = papersFor(ex.id);
  const pad = $('#teachPad');

  if (!Object.keys(ex.blueprint || {}).length) {
    pad.innerHTML = `
      <div class="block">
        <h3>Nothing to point at yet</h3>
        <p class="hint">This screen turns a low score into a lesson. Map the items of
           <b>${esc(ex.title)}</b> to competencies on the Test screen and it will tell you which
           competency the class missed, exactly which learners missed it, and what has already
           been written for that week.</p>
        <button class="btn" id="goBp">Open the blueprint</button>
      </div>`;
    $('#goBp').addEventListener('click', () => { go('test'); setTimeout(() => $('#bplist').scrollIntoView({ behavior: 'smooth' }), 80); });
    return;
  }
  if (!papers.length) {
    pad.innerHTML = `<div class="block"><h3>No papers yet</h3>
      <p class="hint">The blueprint is set. Scan the class and this screen fills itself.</p></div>`;
    return;
  }

  const roll = competencyRollup(papers, ex, ex.blueprint, COMP);
  const weakest = roll.filter(c => c.mps < 75);

  pad.innerHTML = `
    <div class="block tight">
      <div class="bhead"><h3>Least mastered first</h3><span class="tag">${roll.length} competenc${roll.length === 1 ? 'y' : 'ies'}</span></div>
      <p class="hint">${weakest.length
        ? `${weakest.length} competenc${weakest.length === 1 ? 'y is' : 'ies are'} under 75 percent. Those are the ones to reteach.`
        : 'Every mapped competency is at 75 percent or better.'}</p>
    </div>
    ${roll.map(c => card(c, sec.grade)).join('')}`;

  pad.querySelectorAll('.cmp').forEach(el => {
    el.querySelector('.cmphead').addEventListener('click', () => el.classList.toggle('open'));
  });
}

function card(c, grade) {
  const mats = materialFor(grade, c.week);
  const pct = Math.round(c.mps);
  const tone = c.mps >= 75 ? 'good' : c.mps >= 50 ? 'warn' : 'bad';
  return `
  <div class="cmp ${tone}${c.mps < 75 ? ' open' : ''}">
    <button class="cmphead">
      <span class="cmptxt">
        <b>${esc(c.text)}</b>
        <small>${c.week != null ? 'Week ' + esc(c.weekLabel || c.week) + ' &middot; ' : ''}items ${c.items.join(', ')}</small>
      </span>
      <span class="cmppct">${pct}%</span>
    </button>
    <div class="cmpbody">
      <div class="pillrow">
        <span class="pill band b${bandIdx(c.mps)}">${esc(c.band.label)}</span>
        <span class="pill flat">${c.reached} of ${c.reached + c.strugglers.length} reached it</span>
        ${c.flagged ? `<span class="pill warn">&#9888; ${c.flagged} unresolved</span>` : ''}
      </div>

      ${c.strugglers.length ? `
        <div class="sub">Reteach these ${c.strugglers.length} learner${c.strugglers.length === 1 ? '' : 's'}</div>
        <div class="whochips">${c.strugglers.map(s =>
          `<span class="who-chip"><b>${s.no != null ? pad2(s.no) : '??'}</b>${s.name ? ' ' + esc(s.name) : ''}
            <u>${s.right} of ${s.of}</u></span>`).join('')}</div>` : ''}

      ${mats.length ? `
        <div class="sub">Already written for Grade ${grade}${c.week != null ? ', Week ' + esc(c.weekLabel || c.week) : ''}</div>
        <div class="mats">${mats.map(m => `
          <div class="mat">
            <b>${esc(m.name)}</b>
            <small>${esc(m.use)}</small>
            <span class="matwho">${esc(m.forWhom)}${m.scope === 'term' ? ', for the whole term' : ''}</span>
          </div>`).join('')}</div>`
      : `<div class="sub muted">Nothing catalogued yet for this grade and week.</div>`}
    </div>
  </div>`;
}

/* ============================================================ reports */

let reportState = null;   // what is on screen, so the language toggle can redraw it

/** Material lookup for a set of competencies, keyed by competency code. */
function materialsByCode(codes, grade) {
  const out = {};
  for (const code of codes) {
    const meta = COMP.get(code);
    out[code] = materialFor(grade, meta?.week ?? null);
  }
  return out;
}

function openReport(title, sub, html, state) {
  reportState = state || null;
  $('#repTitle').textContent = title;
  $('#repSub').textContent = sub;
  $('#repBody').innerHTML = html;
  $('#repLangBtn').hidden = !state || state.kind !== 'parent';
  $('#repLangBtn').textContent = (S.settings.lang === 'fil') ? 'In English' : 'In Filipino';
  $('#report').hidden = false;
  document.body.classList.add('pr');
}

$('#repClose').addEventListener('click', () => {
  $('#report').hidden = true;
  document.body.classList.remove('pr');
  reportState = null;
});
$('#repPrint').addEventListener('click', () => printReport());
$('#repPrint2').addEventListener('click', () => printReport());

/**
 * A real PDF, not the print dialog. The print dialog gives a teacher a file
 * whose margins, headers and page size depend on the phone they happen to
 * hold. This one is the same A4 document on every phone.
 */
$('#repPdf').addEventListener('click', () => {
  if (!reportState?.pdf) { toast('Nothing to save yet'); return; }
  try {
    saveFile(reportState.file, reportState.pdf(), PDF_MIME);
    toast('PDF saved to your downloads');
  } catch (err) {
    console.error(err);
    toast('Could not build that PDF');
  }
});
$('#repLangBtn').addEventListener('click', () => {
  S.settings.lang = S.settings.lang === 'fil' ? 'en' : 'fil';
  $('#repLang').value = S.settings.lang;
  save();
  if (reportState?.kind === 'parent') {
    if (reportState.all) openAllParents(); else openParentReport(reportState.paper);
  }
});

/**
 * A report prints on A4 with a real margin, which is a different page box
 * from the answer sheet. Set it for the print, then hand the page back.
 */
function printReport() {
  const was = pageStyle.textContent;
  pageStyle.textContent = '@page{size:A4;margin:14mm}';
  window.print();
  setTimeout(() => { pageStyle.textContent = was; }, 800);
}

function reportContext() {
  const ex = exam(), sec = section();
  return {
    school: S.settings.school, teacher: S.settings.teacher,
    section: sec, exam: ex,
    papers: papersFor(ex.id),
    lang: S.settings.lang || 'en',
  };
}

/** One learner, one page, for the parent. */
function openParentReport(paper) {
  const ctx = reportContext();
  const ex = ctx.exam;
  const exams = orderedExams(S.exams, ctx.section.id);
  const all = S.papers.filter(p => exams.some(e => e.id === p.examId));
  const series = learnerSeries(exams, all, paper.no, paper.name || nameFor(paper.no));
  const comps = learnerCompetencies(paper, ex, ex.blueprint, COMP);
  const materials = materialsByCode(comps.map(c => c.code), ctx.section.grade);
  const feedback = parentFeedback({ paper, exam: ex, series, competencies: comps, materials, lang: ctx.lang });
  const args = { ...ctx, paper, series, competencies: comps, feedback };

  openReport('Parent report', paper.name || ('Student No. ' + (paper.no != null ? pad2(paper.no) : '??')),
    parentReport(args),
    {
      kind: 'parent', paper,
      file: `${safeName(ex.title)}-${safeName(paper.name || 'no-' + pad2(paper.no ?? 0))}.pdf`,
      pdf: () => parentPdf(args),
    });
}

/** Every learner, one page each, ready to print the whole class at once. */
function openAllParents() {
  const ctx = reportContext();
  const ex = ctx.exam;
  if (!ctx.papers.length) { toast('No papers yet'); return; }
  const exams = orderedExams(S.exams, ctx.section.id);
  const all = S.papers.filter(p => exams.some(e => e.id === p.examId));

  const each = [...ctx.papers]
    .sort((a, b) => (a.no ?? 1e9) - (b.no ?? 1e9))
    .map(paper => {
      const series = learnerSeries(exams, all, paper.no, paper.name || nameFor(paper.no));
      const comps = learnerCompetencies(paper, ex, ex.blueprint, COMP);
      const materials = materialsByCode(comps.map(c => c.code), ctx.section.grade);
      const feedback = parentFeedback({ paper, exam: ex, series, competencies: comps, materials, lang: ctx.lang });
      return { ...ctx, paper, series, competencies: comps, feedback };
    });

  const html = each.map(a => `<div class="rp-page">${parentReport(a)}</div>`).join('');

  openReport('Parent reports', `${ctx.papers.length} learners, one page each`, html,
    {
      kind: 'parent', all: true,
      file: `${safeName(ex.title)}-parent-reports.pdf`,
      pdf: () => parentsPdf(each),
    });
}

function openItemReport() {
  const ctx = reportContext();
  if (!ctx.papers.length) { toast('No papers yet'); return; }
  const rows = itemAnalysis(ctx.papers, ctx.exam);
  const stats = classStats(ctx.papers, ctx.exam);
  const kr = kr20(ctx.papers, ctx.exam, rows);
  const args = { ...ctx, rows, stats, kr, opts: sheetOptions };
  openReport('Item analysis', ctx.exam.title, itemAnalysisReport(args),
    {
      kind: 'items',
      file: `${safeName(ctx.exam.title)}-item-analysis.pdf`,
      pdf: () => itemPdf(args),
    });
}

function openClassReport() {
  const ctx = reportContext();
  if (!ctx.papers.length) { toast('No papers yet'); return; }
  const ex = ctx.exam;
  const rows = itemAnalysis(ctx.papers, ex);
  const stats = classStats(ctx.papers, ex);
  const roll = competencyRollup(ctx.papers, ex, ex.blueprint, COMP);
  const materials = materialsByCode(roll.map(c => c.code), ctx.section.grade);
  const feedback = classFeedback({ stats, rows, roll, materials, lang: 'en' });
  const exams = orderedExams(S.exams, ctx.section.id);
  const allPapers = S.papers.filter(p => exams.some(e => e.id === p.examId));
  const trend = classTrend(exams, allPapers);

  const args = { ...ctx, stats, roll, bands: bandCounts(ctx.papers, bandFor), feedback, trend };
  openReport('Test report', ex.title, classReport(args),
    {
      kind: 'class',
      file: `${safeName(ex.title)}-test-report.pdf`,
      pdf: () => classPdf(args),
    });
}

$('#repClass').addEventListener('click', openClassReport);
$('#repItems').addEventListener('click', openItemReport);
$('#repParents').addEventListener('click', openAllParents);
$('#cParent').addEventListener('click', () => { if (current) { hideCard(); openParentReport(current); } });

/* ============================================================ odds and ends */

function chip(text, kind) {
  const c = $('#chip');
  c.textContent = text;
  c.className = 'chip ' + (kind || '');
}

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), 2100);
}

let actx;
function beep(warn) {
  if (!$('#snd').checked) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.connect(g); g.connect(actx.destination);
    o.frequency.value = warn ? 420 : 900;
    g.gain.value = 0.06;
    o.start();
    o.stop(actx.currentTime + (warn ? 0.2 : 0.09));
  } catch { /* audio is a courtesy, never a requirement */ }
}

function safeName(s) {
  return String(s || 'test').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'test';
}

function download(filename, text) {
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast('Saved to your downloads');
}

$('#auto').addEventListener('change', e => { S.settings.hands = e.target.checked; save(); });
$('#snd').addEventListener('change', e => { S.settings.sound = e.target.checked; save(); });

window.addEventListener('resize', () => { if ($('#sc-test').classList.contains('on')) drawSheet(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCam(); });

/* ============================================================ boot */

(async function boot() {
  $('#auto').checked = S.settings.hands !== false;
  $('#snd').checked = S.settings.sound !== false;

  drawCtx(); drawClass(); drawTest(); drawSheet(); drawKey();
  await loadReference();
  COMP = competencyIndex();
  drawBlueprint();
  regradeAll();
  go('scan');

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline is a bonus here, not a requirement */ });
  }
})();
