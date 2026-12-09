/**
 * overviewcheck.mjs
 * Keeps docs/overview.html honest about the one source of truth.
 *
 * The page used to carry its own copy of the geometry and its own copy of the
 * renderer, about two hundred lines, under a comment asking whoever came next
 * to keep them in step. A tool here ran both and compared 1,177 sheets bubble
 * by bubble to prove they were in step, which worked, and which was the wrong
 * shape of answer. A project whose entire safety argument is that the printer
 * and the scanner read ONE file cannot keep a second copy of that file on its
 * own shop window, however well checked.
 *
 * So the copy is gone and the page imports the module. This file is what stops
 * it coming back, and it is cheap enough to run on every push.
 *
 *   node tools/overviewcheck.mjs
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(resolve(here, '../docs/overview.html'), 'utf8');

let failures = 0;
const fail = (msg) => { failures++; console.error(`  FAIL  ${msg}`); };
const ok = (msg) => console.log(`  ok    ${msg}`);

/* ----------------------------------------------- it must import, not copy */

const imports = [
  ['./js/sheet/geometry.js', 'the geometry'],
  ['./js/sheet/render.js', 'the renderer'],
];
for (const [path, what] of imports) {
  if (!page.includes(`from '${path}'`)) {
    fail(`overview.html does not import ${what} from ${path}`);
  }
}
if (!/<script type="module">/.test(page)) {
  fail('overview.html has no module script, so it cannot import anything');
}
if (!page.includes('href="css/sheet.css"')) {
  fail('overview.html does not link css/sheet.css, so the sheet is styled twice');
}

/* ------------------------------------------------- and hold no copy of it */

// Each of these is a line the old copy had. Any one of them reappearing means
// somebody has started a second geometry, which is the failure this file
// exists to catch, long before it drifts far enough to grade a class wrong.
const smells = [
  [/\bvar\s+PAPER\s*=/, 'a second paper table'],
  [/\bvar\s+FIDUCIAL\s*=/, 'a second fiducial definition'],
  [/\bvar\s+TIMING\s*=/, 'a second timing definition'],
  [/\bvar\s+MARGIN\s*=/, 'a second margin table'],
  [/\bvar\s+FIT\s*=/, 'a second fit table'],
  [/\bfunction\s+layout\s*\(/, 'a second layout function'],
  [/\bfunction\s+fitGrid\s*\(/, 'a second fit'],
  [/\bfunction\s+capacity\s*\(/, 'a second capacity'],
  [/\bfunction\s+candidate\s*\(/, 'a second candidate solver'],
  [/\bfunction\s+geometryKey\s*\(/, 'a second key'],
  [/\bHEADER_H\s*=/, 'a second header budget'],
  [/\bGEOMETRY_VERSION\s*=/, 'a second version stamp'],
];
for (const [re, what] of smells) {
  if (re.test(page)) fail(`overview.html contains ${what}`);
}

// The sheet styles belong to css/sheet.css too. The page may add the drop
// shadow it draws under the paper and the shading its demo fills in, and
// nothing else.
const styleSmells = [
  [/\.fid\s*\{/, '.fid'],
  [/\.tick\s*\{/, '.tick'],
  [/\.t\.opthead\s*\{/, '.t.opthead'],
  [/\.bub\s*\{/, '.bub'],
  [/\.slip\s*\{/, '.slip'],
  [/\.cut-[hv]\s*\{/, '.cut'],
];
for (const [re, what] of styleSmells) {
  if (re.test(page)) fail(`overview.html restyles ${what}, which css/sheet.css owns`);
}

/* ------------------------------------- the demo offers every real control */

const { PARTITION_CHOICES, OPTION_CHOICES, PAPER } =
  await import('../docs/js/sheet/geometry.js');

for (const p of PARTITION_CHOICES) {
  if (!new RegExp(`<option value="${p}"[ >]`).test(page)) fail(`the demo offers no cut of ${p}`);
}
for (const key of Object.keys(PAPER)) {
  if (!page.includes(`value="${key}"`)) fail(`the demo offers no ${key} paper`);
}
for (const id of ['items', 'itemsn', 'opts', 'paper', 'cut', 'fill', 'cap', 'geo', 'stage']) {
  if (!page.includes(`id="${id}"`)) fail(`the demo is missing the ${id} control`);
}

if (failures === 0) {
  ok('overview.html imports the geometry and the renderer, and holds no copy of either');
  ok(`${smells.length} copy smells and ${styleSmells.length} style smells, none present`);
  ok(`the demo offers ${PARTITION_CHOICES.length} cuts, ${OPTION_CHOICES.length} choice counts, ${Object.keys(PAPER).length} papers`);
  console.log('\nOVERVIEW OK.');
} else {
  console.error(`\nOVERVIEW FAILED, ${failures} problems.`);
  process.exit(1);
}
