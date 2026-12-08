/**
 * geomcheck.mjs
 * Self check on sheet/geometry.js, the single source of truth.
 *
 * This file exists because the printer and the scanner read the same
 * geometry. If a coordinate ever lands off the page, overlaps a registration
 * mark, or collides with its neighbour, the product becomes silently wrong
 * and no amount of good computer vision saves it. So the geometry is checked
 * before anything else in CI.
 *
 *   node tools/geomcheck.mjs
 */

import { layout, PAPER, FORMS, FIDUCIAL, TIMING } from '../docs/js/sheet/geometry.js';

let failures = 0;
const fail = (msg) => { failures++; console.error(`  FAIL  ${msg}`); };
const ok = (msg) => console.log(`  ok    ${msg}`);

const counts = [1, 5, 15, 20, 21, 25, 30, 31, 45, 50, 51, 75, 99, 100];
const papers = Object.keys(PAPER);

for (const paper of papers) {
  for (const n of counts) {
    let g;
    try { g = layout({ itemCount: n, paper }); }
    catch (e) { fail(`${paper} ${n} items threw, ${e.message}`); continue; }

    const { w, h } = g.page;

    // every bubble on the page, clear of the fiducial band
    const band = FIDUCIAL.inset + FIDUCIAL.size;
    for (const b of g.bubbles) {
      if (b.x - b.r < band || b.x + b.r > w - band ||
          b.y - b.r < band || b.y + b.r > h - band) {
        fail(`${paper} ${n}: bubble item ${b.item}${b.option} at ${b.x.toFixed(1)},${b.y.toFixed(1)} is outside the safe area`);
        break;
      }
    }

    // bubbles must not touch each other
    const byRow = new Map();
    for (const b of g.bubbles) {
      const k = `${b.col}:${b.row}`;
      if (!byRow.has(k)) byRow.set(k, []);
      byRow.get(k).push(b);
    }
    let collided = false;
    for (const group of byRow.values()) {
      group.sort((a, b) => a.x - b.x);
      for (let i = 1; i < group.length; i++) {
        if (group[i].x - group[i - 1].x < group[i].r * 2 + 0.6) { collided = true; break; }
      }
      if (collided) break;
    }
    if (collided) fail(`${paper} ${n}: bubbles collide horizontally`);

    // rows must not touch
    const ys = [...new Set(g.bubbles.map(b => b.y))].sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) {
      if (ys[i] - ys[i - 1] < g.form.bubble + 0.6) {
        fail(`${paper} ${n}: rows collide vertically at ${ys[i].toFixed(1)}mm`);
        break;
      }
    }

    // exactly the asked for item count, no padding
    const items = new Set(g.bubbles.map(b => b.item));
    if (items.size !== n) fail(`${paper} ${n}: printed ${items.size} items`);

    // one timing mark per occupied row, and they must clear the grid
    const rowsUsed = new Set(g.bubbles.map(b => b.row)).size;
    if (g.timing.length !== rowsUsed) {
      fail(`${paper} ${n}: ${g.timing.length} timing marks for ${rowsUsed} rows`);
    }
    if (TIMING.x + TIMING.w > g.form.gridLeft) {
      fail(`${paper} ${n}: timing marks run into the answer grid`);
    }
    for (const t of g.timing) {
      if (t.x < FIDUCIAL.inset + FIDUCIAL.size) {
        fail(`${paper} ${n}: timing mark overlaps the corner marker band`);
        break;
      }
    }

    // four fiducials, exactly one holed, ordered tl tr bl br
    if (g.fiducials.length !== 4) fail(`${paper} ${n}: ${g.fiducials.length} fiducials`);
    if (g.fiducials.filter(f => f.hole > 0).length !== 1) {
      fail(`${paper} ${n}: orientation marker is not unique`);
    }
    const order = g.fiducialCentres.map(c => c.id).join(',');
    if (order !== 'tl,tr,bl,br') fail(`${paper} ${n}: fiducial order is ${order}`);

    // the branding slot must sit STRICTLY inside the fiducial rectangle, or a
    // detector looking for extreme corners could pick it instead of a marker
    if (g.logo) {
      const lo = g.logo, bandIn = FIDUCIAL.inset + FIDUCIAL.size;
      if (lo.x <= bandIn || lo.y <= bandIn ||
          lo.x + lo.size >= w - bandIn || lo.y + lo.size >= h - bandIn) {
        fail(`${paper} ${n}: logo at ${lo.x},${lo.y} is not clear of the marker band`);
      }
      const corners = g.fiducialCentres;
      for (const c2 of corners) {
        const near = Math.hypot(c2.x - (lo.x + lo.size / 2), c2.y - (lo.y + lo.size / 2));
        if (near < FIDUCIAL.size * 2.5) fail(`${paper} ${n}: logo sits too close to marker ${c2.id}`);
      }
    }

    // the ruler must sit below the last row and above the bottom markers
    const lastY = Math.max(...g.bubbles.map(b => b.y + b.r));
    if (g.ruler.y <= lastY) fail(`${paper} ${n}: calibration ruler overlaps the answer grid`);
    if (g.ruler.y > h - FIDUCIAL.inset - FIDUCIAL.size) {
      fail(`${paper} ${n}: calibration ruler runs into the bottom markers`);
    }
  }
}

// form table sanity
for (const [key, f] of Object.entries(FORMS)) {
  const colW = f.numW + f.options * f.optPitch;
  const gridW = f.cols * colW + (f.cols - 1) * f.gutter;
  const narrowest = Math.min(...Object.values(PAPER).map(p => p.w));
  if (gridW > narrowest - 50) fail(`${key}: grid ${gridW.toFixed(1)}mm is too wide for ${narrowest}mm paper`);
  if (f.items % f.cols !== 0) fail(`${key}: ${f.items} items do not divide into ${f.cols} columns`);
}

if (failures === 0) {
  ok(`${papers.length} papers by ${counts.length} item counts, all geometry sound`);
  console.log('\nGEOMETRY OK.');
} else {
  console.error(`\nGEOMETRY FAILED, ${failures} problems.`);
  process.exit(1);
}
