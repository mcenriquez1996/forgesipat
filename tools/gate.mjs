/**
 * gate.mjs
 *
 * THE ACCURACY GATE.
 *
 * Runs the vision engine over every image in corpus/images, compares the
 * read against the hand keyed truth in corpus/truth, and fails the build if
 * either number regresses.
 *
 *   correct per bubble   >= 99.5 percent     negotiable
 *   silent errors        == 0                NOT negotiable
 *
 * A silent error is a bubble the engine got wrong and ASSERTED. A bubble it
 * got wrong and FLAGGED is not an error, it is the design working. A teacher
 * who finds one wrong score uninstalls and tells the staff room.
 *
 * Usage
 *   node tools/gate.mjs
 *
 * Truth file format, corpus/truth/<same-name>.json
 *   { "itemCount": 50, "paper": "a4", "answers": { "1": "A", "2": null, ... } }
 *   null means the learner left the item blank.
 */

import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.dirname(HERE);
const IMAGES = path.join(REPO, 'corpus', 'images');
const TRUTH = path.join(REPO, 'corpus', 'truth');

const THRESHOLD_CORRECT = 0.995;
const THRESHOLD_SILENT = 0;

async function main() {
  if (!existsSync(IMAGES)) {
    console.log('No corpus directory. Nothing to gate.');
    return 0;
  }
  const files = (await readdir(IMAGES)).filter(f => /\.(jpe?g|png|webp)$/i.test(f));

  if (files.length === 0) {
    console.log('CORPUS IS EMPTY.');
    console.log('');
    console.log('  The Gate milestone is not started. Until it is, nothing in this');
    console.log('  repository is trustworthy enough to put in front of a teacher.');
    console.log('');
    console.log('  Print the sheet. Fill a hundred of them in by hand, badly on purpose.');
    console.log('  Photograph each one five ways. Hand key the truth. Put it here.');
    console.log('');
    return 0;   // not a failure yet, the milestone simply has not begun
  }

  let decoder;
  try {
    decoder = await loadDecoder();
  } catch (e) {
    console.error('No image decoder available in Node.');
    console.error('Install one, for example  npm i sharp  or  npm i @napi-rs/canvas');
    console.error(e.message);
    return 1;
  }

  const { readSheet } = await import('../docs/js/vision/pipeline.js');

  let bubbles = 0, correct = 0, silent = 0, flagged = 0, failedSheets = 0;
  const silentCases = [];

  for (const file of files) {
    const base = file.replace(/\.[^.]+$/, '');
    const truthPath = path.join(TRUTH, `${base}.json`);
    if (!existsSync(truthPath)) {
      console.warn(`  no truth for ${file}, skipped`);
      continue;
    }
    const truth = JSON.parse(await readFile(truthPath, 'utf8'));
    const imageData = await decoder(path.join(IMAGES, file));

    const res = readSheet(imageData, {
      itemCount: truth.itemCount,
      paper: truth.paper || 'a4',
      // the sheet in the photograph was printed with this many choices, and
      // reading it against any other number is reading the wrong grid
      options: truth.options || 5,
      partitions: truth.partitions || 1,
    });

    if (!res.ok) {
      failedSheets++;
      console.log(`  FAIL ${file}  ${res.stage}, ${res.reason}`);
      continue;
    }

    for (const r of res.results) {
      const want = truth.answers[String(r.item)] ?? null;
      bubbles++;
      const isFlag = String(r.status).startsWith('flag');
      if (isFlag) { flagged++; continue; }
      if (r.mark === want) correct++;
      else {
        silent++;
        silentCases.push(`${file} item ${r.item}, read ${r.mark ?? 'blank'}, truth ${want ?? 'blank'}`);
      }
    }
  }

  const asserted = bubbles - flagged;
  const rate = asserted ? correct / asserted : 1;

  console.log('');
  console.log(`  sheets          ${files.length}, unreadable ${failedSheets}`);
  console.log(`  items           ${bubbles}`);
  console.log(`  asserted        ${asserted}`);
  console.log(`  flagged         ${flagged}  (handed to the teacher, not an error)`);
  console.log(`  correct         ${correct}  (${(rate * 100).toFixed(3)} percent of asserted)`);
  console.log(`  SILENT ERRORS   ${silent}`);
  console.log('');

  let bad = false;
  if (silent > THRESHOLD_SILENT) {
    bad = true;
    console.error(`GATE FAILED. ${silent} silent errors, the limit is ${THRESHOLD_SILENT}.`);
    silentCases.slice(0, 20).forEach(c => console.error(`    ${c}`));
    if (silentCases.length > 20) console.error(`    and ${silentCases.length - 20} more`);
  }
  if (rate < THRESHOLD_CORRECT) {
    bad = true;
    console.error(`GATE FAILED. ${(rate * 100).toFixed(3)} percent correct, the floor is ${(THRESHOLD_CORRECT * 100).toFixed(1)}.`);
  }
  if (failedSheets > files.length * 0.02) {
    bad = true;
    console.error(`GATE FAILED. ${failedSheets} sheets could not be read at all.`);
  }
  if (!bad) console.log('GATE PASSED.');
  return bad ? 1 : 0;
}

/** Return a function path -> ImageData-like {data, width, height}. */
async function loadDecoder() {
  try {
    const { default: sharp } = await import('sharp');
    return async (p) => {
      const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
    };
  } catch { /* fall through */ }
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  return async (p) => {
    const img = await loadImage(p);
    const c = createCanvas(img.width, img.height);
    const cx = c.getContext('2d');
    cx.drawImage(img, 0, 0);
    return cx.getImageData(0, 0, img.width, img.height);
  };
}

process.exit(await main());
