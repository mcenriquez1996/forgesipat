/**
 * scan_check.mjs
 * Run the REAL scan pipeline over simulated phone photographs.
 *
 * Everything else in this repository checks the sheet before it is printed.
 * This checks it after it has been printed, photographed at an angle, lit
 * from one side, softened by a moving hand and squeezed through JPEG, which
 * is the only state a teacher's paper is ever actually in.
 *
 * It exists because of one hole. Until now the sheet printed a code that
 * nothing read, so the scanner would take any paper put in front of it and
 * grade it against whatever test was open. The refusals below are the proof
 * that it no longer does, and they are the half of this file that matters.
 *
 *   python tools/phoneshots.py     draws and photographs them
 *   node tools/scan_check.mjs      reads them back
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { readSheet, readSheetUnchecked } from '../docs/js/vision/pipeline.js';

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, '../corpus/_phone');

let failures = 0;
const fail = (m) => { failures++; console.error(`  FAIL  ${m}`); };
const ok = (m) => console.log(`  ok    ${m}`);

if (!existsSync(join(dir, 'manifest.json'))) {
  console.error('No photographs. Run: python tools/phoneshots.py');
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

/** Raw file to the shape an ImageData has. */
function loadImage(file) {
  const buf = readFileSync(join(dir, file));
  const width = buf.readUInt32LE(0);
  const height = buf.readUInt32LE(4);
  const data = new Uint8ClampedArray(buf.buffer, buf.byteOffset + 8, width * height * 4);
  return { data, width, height };
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) : '0.0');

/** How many answers would be WRONG if this photograph were graded? */
function wrongIn(res, truth) {
  if (!res.ok) return null;
  let wrong = 0, flagged = 0;
  for (const r of res.results) {
    const want = truth.answers[String(r.item)] ?? null;
    if (r.status === 'flag') { flagged++; continue; }
    if ((r.mark ?? null) !== want) wrong++;
  }
  return { wrong, flagged, items: res.results.length };
}

// The one rule this file exists to enforce. A refusal is a good outcome and a
// wrong grade is the only unrecoverable one, so the harness never demands a
// read. It demands that nothing is ever graded wrong, and then it MEASURES
// whether the gate is paying for itself or standing in the way.
let graded = 0, answers = 0, wrong = 0, flagged = 0;
let refusedBad = 0;        // refused, and would have been graded wrong
let refusedGood = 0;       // refused, though it would have read correctly
let caughtWrong = 0;       // answers the gate saved from being graded wrong
const slowest = [];

for (const m of manifest) {
  const img = loadImage(m.file);
  const t0 = Date.now();
  let res;
  try {
    res = readSheet(img, m.exam);
  } catch (e) {
    fail(`${m.case} ${m.shot}: the pipeline threw, ${e.message}`);
    continue;
  }
  const ms = Date.now() - t0;
  slowest.push([ms, `${m.case} ${m.shot}`, img.width + 'x' + img.height]);

  /* ---- sheets that must be refused ---------------------------------- */
  if (m.expect === 'refuse') {
    if (res.ok) { fail(`${m.case}: ACCEPTED a sheet it must refuse, ${m.why}`); continue; }
    if (res.stage !== 'code') {
      fail(`${m.case}: refused at "${res.stage}" rather than at the code, ${res.reason}`);
      continue;
    }
    if (!res.advice) fail(`${m.case}: refused without telling the teacher what to do`);
    refusedBad++;
    ok(`refused, ${m.why}`);
    console.log(`        ${res.reason}`);
    continue;
  }

  /* ---- sheets printed from the open test ----------------------------- */
  if (res.ok) {
    graded++;
    const c = wrongIn(res, m.truth);
    answers += c.items; wrong += c.wrong; flagged += c.flagged;
    if (res.identity.studentNo !== m.truth.studentNo) {
      fail(`${m.case} ${m.shot}: student number read ${res.identity.studentNo}, printed ${m.truth.studentNo}`);
    }
    if (res.identity.set !== m.truth.set) {
      fail(`${m.case} ${m.shot}: set read ${res.identity.set}, printed ${m.truth.set}`);
    }
    if (c.wrong) fail(`${m.case} ${m.shot}: GRADED ${c.wrong} of ${c.items} answers wrong`);
    else ok(`${m.case} ${m.shot}, ${img.width}x${img.height}, ${c.items} items, `
          + `${c.flagged} flagged, ${ms} ms`);
    continue;
  }

  // Refused. The photograph is too poor, or the markers were not found. That
  // is allowed, and it is correct, but only if the sheet really was past
  // reading. So read it again with the gate off and find out.
  const shadow = readSheetUnchecked(img, m.exam);
  const c = wrongIn(shadow, m.truth);
  if (!c) {
    refusedBad++;
    ok(`refused at "${res.stage}", and the sheet was past reading anyway`);
    console.log(`        ${m.case} ${m.shot}, ${res.reason}`);
  } else if (c.wrong > 0) {
    refusedBad++; caughtWrong += c.wrong;
    ok(`refused at "${res.stage}", which saved ${c.wrong} of ${c.items} answers from a wrong grade`);
    console.log(`        ${m.case} ${m.shot}, ${res.reason}`);
  } else {
    refusedGood++;
    fail(`${m.case} ${m.shot}: refused at "${res.stage}" a sheet that would have read correctly`
       + `, ${res.reason}`);
  }

  // The gentler severities are what a classroom actually produces. A refusal
  // there is a product that does not work, whatever the reason.
  if (m.shot !== 'worst') {
    fail(`${m.case} ${m.shot}: refused at "${res.stage}" on a photograph a teacher would call normal`);
  }
}

/* ------------------------------------------------------------- the rules */

if (wrong > 0) fail(`${wrong} answers graded wrong out of ${answers}`);
const flagRate = answers ? flagged / answers : 0;
if (flagRate > 0.06) {
  fail(`${pct(flagged, answers)}% of answers flagged, over the 6% the engine is allowed`);
}
const mustRefuse = manifest.filter(m => m.expect === 'refuse').length;
const refusedWrongSheets = manifest.filter(m => m.expect === 'refuse').length;
if (refusedBad < refusedWrongSheets) fail(`only ${refusedBad} of ${mustRefuse} bad sheets refused`);
if (refusedGood > 0) fail(`${refusedGood} good sheets refused, the gate is standing in the way`);

slowest.sort((a, b) => b[0] - a[0]);
const worst = slowest[0];
if (worst && worst[0] > 4000) fail(`slowest read was ${worst[0]} ms on ${worst[1]}, too slow for a phone`);

// The gate must never be reachable from the app with its check switched off.
const appDir = resolve(here, '../docs/js/app');
for (const f of readdirSync(appDir)) {
  if (!f.endsWith('.js')) continue;
  if (readFileSync(join(appDir, f), 'utf8').includes('readSheetUnchecked')) {
    fail(`docs/js/app/${f} imports readSheetUnchecked, which is for this harness only`);
  }
}

console.log('');
if (failures === 0) {
  ok(`${graded} photographs graded, ${answers} answers, 0 wrong, ${pct(flagged, answers)}% flagged`);
  ok(`${refusedBad} refused, none of which would have graded correctly`);
  ok(`${caughtWrong} answers kept from a silent wrong grade by the sheet code`);
  ok(`slowest read ${worst[0]} ms, ${worst[1]} at ${worst[2]}`);
  console.log('');
  console.log('SCAN OK.');
} else {
  console.error('');
  console.error(`SCAN FAILED, ${failures} problems.`);
  process.exit(1);
}
