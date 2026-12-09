/**
 * geomcheck.mjs
 * Self check on sheet/geometry.js, the single source of truth.
 *
 * This file exists because the printer and the scanner read the same
 * geometry. If a coordinate ever lands off the slip, overlaps a registration
 * mark, or collides with its neighbour, the product becomes silently wrong
 * and no amount of good computer vision saves it. So the geometry is checked
 * before anything else in CI.
 *
 * Since version 4 a page may be cut into two, three or four slips, and every
 * check below runs on every cut. Nothing here reads a constant out of the
 * module: the fiducial size, the marker band and the timing channel all step
 * down with the slip, so they are measured off the geometry that was drawn.
 *
 *   node tools/geomcheck.mjs
 */

import {
  layout, pageLayout, PAPER, FIT, fitGrid, capacity, whyNot,
  OPTION_CHOICES, PARTITION_CHOICES, PARTITION_SHAPE, slipSize, HARD_MAX,
} from '../docs/js/sheet/geometry.js';
import { decodeCode, CODE_BITS } from '../docs/js/sheet/code.js';

let failures = 0;
const fail = (msg) => { failures++; console.error(`  FAIL  ${msg}`); };
const ok = (msg) => console.log(`  ok    ${msg}`);

const counts = [1, 5, 15, 20, 21, 25, 30, 31, 45, 50, 51, 75, 99, 100];
const papers = Object.keys(PAPER);

/** The marker band, measured off the sheet rather than assumed. */
const bandOf = g => g.fiducials[0].x + g.fiducials[0].size / 2;

/* ---------------------------------------------------------------- the fit */

// The capacity of a sheet is the number the designer prints beside the
// slider, so it has to be exactly right in both directions. One item under
// it must draw, and one item over it must refuse.
for (const paper of papers) {
  for (const partitions of PARTITION_CHOICES) {
    for (const options of OPTION_CHOICES) {
      const at = `${paper} x${partitions} ${options}ch`;
      const max = capacity(paper, options, partitions);
      if (max < 1) { fail(`${at} holds nothing`); continue; }
      try { layout({ itemCount: max, paper, options, partitions }); }
      catch (e) { fail(`${at} claims ${max} but ${max} threw, ${e.message}`); }
      if (max < HARD_MAX) {
        let drew = false;
        try { layout({ itemCount: max + 1, paper, options, partitions }); drew = true; }
        catch { /* expected */ }
        if (drew) fail(`${at} claims ${max} but ${max + 1} drew anyway`);
        const msg = whyNot({ itemCount: max + 1, paper, options, partitions });
        if (!msg.includes(String(max))) fail(`${at}: the refusal does not name the capacity`);
        if (partitions > 1 && !msg.includes('to a page')) {
          fail(`${at}: the refusal does not say how the page was cut`);
        }
      }
    }
    // More choices can never hold more items.
    for (let i = 1; i < OPTION_CHOICES.length; i++) {
      const less = capacity(paper, OPTION_CHOICES[i - 1], partitions);
      const more = capacity(paper, OPTION_CHOICES[i], partitions);
      if (more > less) {
        fail(`${paper} x${partitions}: ${OPTION_CHOICES[i]} choices holds ${more}, more than ${OPTION_CHOICES[i - 1]} at ${less}`);
      }
    }
  }
}

// Every grid the fit returns must honour its own floors. These are the
// numbers that decide whether a ballpoint shade reads at arm's length, so
// a fit that quietly goes under one of them is the silent failure.
for (const paper of papers) {
  for (const partitions of PARTITION_CHOICES) {
    for (const options of OPTION_CHOICES) {
      const at = `${paper} x${partitions} ${options}ch`;
      for (let n = 1; n <= capacity(paper, options, partitions); n++) {
        const f = fitGrid({ itemCount: n, paper, options, partitions });
        if (!f) { fail(`${at}: no fit for ${n} inside the capacity`); break; }
        if (f.bubble < FIT.bubbleMin - 1e-9) fail(`${at} ${n}: bubble ${f.bubble} under the floor`);
        if (f.bubble > FIT.bubbleMax + 1e-9) fail(`${at} ${n}: bubble ${f.bubble} over the ceiling`);
        if (f.rowPitch - f.bubble < FIT.rowClear - 1e-9) fail(`${at} ${n}: rows too close`);
        if (f.optPitch - f.bubble < FIT.colClear - 1e-9) fail(`${at} ${n}: choices too close`);
        if (f.cols * f.rows < n) fail(`${at} ${n}: grid of ${f.cols}x${f.rows} cannot hold ${n}`);
        if (f.cols > 1 && (f.cols - 1) * f.rows >= n) {
          fail(`${at} ${n}: ${f.cols} columns but ${f.cols - 1} would have held it`);
        }
        // The gap a learner sees between two columns is the gutter plus the
        // next column's item number. It must beat the gap between two
        // choices of ONE item, or a shade lands in the wrong column and the
        // grade is silently wrong.
        if (f.cols > 1 && f.gutter + f.numW <= f.optPitch + 1) {
          fail(`${at} ${n}: columns ${(f.gutter + f.numW).toFixed(1)}mm apart, choices ${f.optPitch.toFixed(1)}mm`);
        }
      }
    }
  }
}

/* ------------------------------------------------------- the drawn sheets */

for (const paper of papers) {
  for (const partitions of PARTITION_CHOICES) {
    for (const n of counts) {
      if (n > capacity(paper, 5, partitions)) continue;
      const at = `${paper} x${partitions} ${n}`;
      let g;
      try { g = layout({ itemCount: n, paper, partitions }); }
      catch (e) { fail(`${at} items threw, ${e.message}`); continue; }

      const { w, h } = g.page;
      const band = bandOf(g);

      // the slip is the page divided, to the millimetre
      const want = slipSize(paper, partitions);
      if (Math.abs(w - want.w) > 1e-9 || Math.abs(h - want.h) > 1e-9) {
        fail(`${at}: slip is ${w}x${h}, the cut gives ${want.w}x${want.h}`);
      }

      // every bubble on the slip, clear of the fiducial band
      for (const b of g.bubbles) {
        if (b.x - b.r < band || b.x + b.r > w - band ||
            b.y - b.r < band || b.y + b.r > h - band) {
          fail(`${at}: bubble item ${b.item}${b.option} at ${b.x.toFixed(1)},${b.y.toFixed(1)} is outside the safe area`);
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
      if (collided) fail(`${at}: bubbles collide horizontally`);

      // rows must not touch
      const ys = [...new Set(g.bubbles.map(b => b.y))].sort((a, b) => a - b);
      for (let i = 1; i < ys.length; i++) {
        if (ys[i] - ys[i - 1] < g.form.bubble + 0.6) {
          fail(`${at}: rows collide vertically at ${ys[i].toFixed(1)}mm`);
          break;
        }
      }

      // exactly the asked for item count, no padding
      const items = new Set(g.bubbles.map(b => b.item));
      if (items.size !== n) fail(`${at}: printed ${items.size} items`);

      // one timing mark per occupied row, in the channel and nowhere else
      const rowsUsed = new Set(g.bubbles.map(b => b.row)).size;
      if (g.timing.length !== rowsUsed) {
        fail(`${at}: ${g.timing.length} timing marks for ${rowsUsed} rows`);
      }
      for (const t of g.timing) {
        if (t.w < 2) fail(`${at}: timing mark only ${t.w}mm wide`);
        if (t.x < band) { fail(`${at}: timing mark overlaps the corner marker band`); break; }
        if (t.x + t.w > g.form.gridLeft) { fail(`${at}: timing marks run into the answer grid`); break; }
      }

      // four fiducials, exactly one holed, ordered tl tr bl br, and each one
      // far enough in from the cut that a crooked pair of scissors cannot
      // take a corner off the sheet
      if (g.fiducials.length !== 4) fail(`${at}: ${g.fiducials.length} fiducials`);
      if (g.fiducials.filter(f => f.hole > 0).length !== 1) {
        fail(`${at}: orientation marker is not unique`);
      }
      const order = g.fiducialCentres.map(c => c.id).join(',');
      if (order !== 'tl,tr,bl,br') fail(`${at}: fiducial order is ${order}`);
      for (const f of g.fiducials) {
        const inset = Math.min(f.x, f.y, w - f.x, h - f.y) - f.size / 2;
        if (inset < 4.5) fail(`${at}: marker ${f.id} only ${inset.toFixed(1)}mm from the cut`);
      }

      // The detector tells a corner marker from a bubble by area, grouping
      // blobs within 0.45 of the largest. A marker that is not comfortably
      // bigger than a bubble is how a shaded answer gets mistaken for a
      // corner, which warps the homography and grades the whole class
      // against the wrong grid, silently.
      const markArea = g.fiducials[0].size ** 2;
      const bubArea = Math.PI * (g.form.bubble / 2) ** 2;
      if (markArea < bubArea * 2.5) {
        fail(`${at}: markers are ${(markArea / bubArea).toFixed(1)} times the bubble area, the detector needs 2.5`);
      }

      // the branding slot must sit STRICTLY inside the fiducial rectangle, or a
      // detector looking for extreme corners could pick it instead of a marker
      if (g.logo) {
        const lo = g.logo;
        if (lo.x <= band || lo.y <= band ||
            lo.x + lo.size >= w - band || lo.y + lo.size >= h - band) {
          fail(`${at}: logo at ${lo.x},${lo.y} is not clear of the marker band`);
        }
        for (const c2 of g.fiducialCentres) {
          const near = Math.hypot(c2.x - (lo.x + lo.size / 2), c2.y - (lo.y + lo.size / 2));
          if (near < g.fiducials[0].size * 2.5) fail(`${at}: logo sits too close to marker ${c2.id}`);
        }
      }

      // the ruler must sit below the last row and above the bottom markers
      const lastY = Math.max(...g.bubbles.map(b => b.y + b.r));
      if (g.ruler.y <= lastY) fail(`${at}: calibration ruler overlaps the answer grid`);
      if (g.ruler.y > h - band) fail(`${at}: calibration ruler runs into the bottom markers`);
      if (g.ruler.x + g.ruler.len > w - g.margin.right) {
        fail(`${at}: calibration ruler runs past the margin`);
      }

      // the two foot labels may not be printed through each other, and
      // neither may leave the margin
      const ft = g.foot;
      if (ft.noteX + ft.noteW > w - g.margin.right + 0.01) {
        fail(`${at}: the ruler note runs past the margin`);
      }
      if (ft.tag && ft.noteX + ft.noteW > ft.tag.x - 0.01) {
        fail(`${at}: the ruler note runs into the foot tag`);
      }
      if (ft.tag && ft.tag.x + ft.tag.w > w - g.margin.right + 0.01) {
        fail(`${at}: the foot tag runs past the margin`);
      }
      if (ft.noteW < 28) fail(`${at}: the ruler note has only ${ft.noteW.toFixed(1)}mm`);
      if (ft.noteX < g.ruler.x + g.ruler.len) fail(`${at}: the ruler note starts on the bar`);

      // nothing the header draws may leave the slip
      const hd = g.head;
      const rowEnd = hd.section ? hd.section.ruleX + hd.section.ruleW
        : g.margin.left + hd.nameLabelW + hd.nameRuleW;
      if (rowEnd > w - g.margin.right + 0.01) {
        fail(`${at}: the name row runs ${(rowEnd - (w - g.margin.right)).toFixed(1)}mm past the margin`);
      }
      // and the name row may not be ruled through the code box
      if (hd.nameY < g.qr.y + g.qr.h && hd.nameY + hd.nameH > g.qr.y && rowEnd > g.qr.x) {
        fail(`${at}: the name row runs under the code box`);
      }
      const idEnd = g.idBubbles[g.idBubbles.length - 1].x + g.idBubbles[0].r;
      if (idEnd > w - g.margin.right + 0.01) fail(`${at}: the student number runs past the margin`);
      if (g.setBubbles.length) {
        const sEnd = g.setBubbles[g.setBubbles.length - 1].x + g.setBubbles[0].r;
        if (sEnd > w - g.margin.right + 0.01) fail(`${at}: the set bubbles run past the margin`);
        if (g.setBubbles[0].x - g.idBubbles[g.idBubbles.length - 1].x < g.idBubbles[0].r * 4) {
          fail(`${at}: the set bubbles crowd the student number`);
        }
      }
      // the header must end above the grid
      const headBottom = Math.max(
        ...g.idBubbles.map(b => b.y + b.r),
        ...g.setBubbles.map(b => b.y + b.r),
        g.qr.y + g.qr.h,
      );
      if (headBottom > g.form.gridTop - 4.6) {
        fail(`${at}: the header reaches ${headBottom.toFixed(1)}mm, the choice letters sit at ${(g.form.gridTop - 4.6).toFixed(1)}mm`);
      }
    }
  }
}

/* --------------------------------------------------------- the cut page */

for (const paper of papers) {
  for (const partitions of PARTITION_CHOICES) {
    const n = Math.min(10, capacity(paper, 5, partitions));
    const s = pageLayout({ itemCount: n, paper, options: 5, partitions });
    const at = `${paper} x${partitions}`;
    const shape = PARTITION_SHAPE[partitions];

    if (s.rects.length !== partitions) fail(`${at}: ${s.rects.length} slips for a cut of ${partitions}`);
    if (s.cuts.length !== (shape.rows - 1) + (shape.cols - 1)) {
      fail(`${at}: ${s.cuts.length} cut lines for ${shape.rows}x${shape.cols}`);
    }

    // the slips tile the page exactly, no gap and no overlap
    const area = s.rects.reduce((a, r) => a + r.w * r.h, 0);
    if (Math.abs(area - s.page.w * s.page.h) > 1e-6) {
      fail(`${at}: the slips cover ${area.toFixed(1)} of ${(s.page.w * s.page.h).toFixed(1)} square mm`);
    }
    for (let i = 0; i < s.rects.length; i++) {
      for (let j = i + 1; j < s.rects.length; j++) {
        const a = s.rects[i], b = s.rects[j];
        const over = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
                   * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        if (over > 1e-9) fail(`${at}: slips ${i} and ${j} overlap`);
      }
    }
    for (const r of s.rects) {
      if (r.x < -1e-9 || r.y < -1e-9 || r.x + r.w > s.page.w + 1e-9 || r.y + r.h > s.page.h + 1e-9) {
        fail(`${at}: slip ${r.index} is off the page`);
      }
    }
    // every cut falls on a slip edge
    for (const c of s.cuts) {
      const onEdge = c.dir === 'h'
        ? s.rects.some(r => Math.abs(r.y - c.y) < 1e-9)
        : s.rects.some(r => Math.abs(r.x - c.x) < 1e-9);
      if (!onEdge) fail(`${at}: a cut line does not fall on a slip edge`);
    }
    // and no mark on a slip is closer to a cut than the marker inset
    const g = s.geometry;
    const edge = Math.min(...g.fiducials.map(f =>
      Math.min(f.x, f.y, g.page.w - f.x, g.page.h - f.y) - f.size / 2));
    const marks = [
      ...g.bubbles.map(b => ({ x: b.x - b.r, y: b.y - b.r, w: b.r * 2, h: b.r * 2 })),
      ...g.timing,
      { x: g.ruler.x, y: g.ruler.y - g.ruler.tick, w: g.ruler.len, h: g.ruler.tick + 0.5 },
    ];
    for (const m of marks) {
      if (m.x < edge - 1e-9 || m.y < edge - 1e-9 ||
          m.x + m.w > g.page.w - edge + 1e-9 || m.y + m.h > g.page.h - edge + 1e-9) {
        fail(`${at}: a mark sits closer to the cut than the corner markers do`);
        break;
      }
    }
  }
}

/* ------------------------------------------------------------ the guards */

// The grid must never run wider than the content box it was solved against,
// which is the check that used to live on the fixed form table.
for (const paper of papers) {
  for (const partitions of PARTITION_CHOICES) {
    for (const options of OPTION_CHOICES) {
      const max = capacity(paper, options, partitions);
      for (const n of [...new Set([1, Math.ceil(max / 2), max])]) {
        const at = `${paper} x${partitions} ${n}x${options}`;
        const g = layout({ itemCount: n, paper, options, partitions });
        if (g.form.gridW > g.form.contentW + 0.01) {
          fail(`${at}: grid ${g.form.gridW.toFixed(1)}mm in a ${g.form.contentW.toFixed(1)}mm box`);
        }
        if (g.form.gridBottom > g.form.gridTop + g.form.availH + 0.01) {
          fail(`${at}: grid runs ${(g.form.gridBottom - g.form.gridTop - g.form.availH).toFixed(1)}mm past the bottom`);
        }
        if (g.form.options !== options) fail(`${at}: drew ${g.form.options} choices`);
        if (new Set(g.bubbles.map(b => b.option)).size !== options) {
          fail(`${at}: drew the wrong set of choice letters`);
        }
      }
    }
  }
}

// An option count or a cut outside the table is refused rather than quietly
// rounded, since either one read wrong grades a whole class against the
// wrong grid.
for (const bad of [0, 1, 6, 2.5, '5']) {
  let drew = false;
  try { layout({ itemCount: 10, paper: 'a4', options: bad }); drew = true; } catch { /* expected */ }
  if (drew) fail(`options ${JSON.stringify(bad)} was accepted`);
}
for (const bad of [0, 5, 2.5, '2', -1]) {
  let drew = false;
  try { layout({ itemCount: 10, paper: 'a4', partitions: bad }); drew = true; } catch { /* expected */ }
  if (drew) fail(`partitions ${JSON.stringify(bad)} was accepted`);
}

/* ------------------------------------------------- the sheet's own code */
// The scanner reads these cells to decide whether the paper in front of the
// camera belongs to the open test. A cell drawn in the wrong place, or small
// enough that a phone cannot resolve it, turns that gate from the thing that
// prevents a silently wrong class set into the thing that causes one.
for (const paper of papers) {
  for (const partitions of PARTITION_CHOICES) {
    for (const options of OPTION_CHOICES) {
      const cap = capacity(paper, options, partitions);
      for (const itemCount of [1, Math.ceil(cap / 2), cap]) {
        const g = layout({ itemCount, paper, options, partitions });
        const tag = `${paper} x${partitions} o${options} n${itemCount}`;
        const c = g.code;

        if (g.codeCells.length !== CODE_BITS) {
          fail(`${tag}: ${g.codeCells.length} code cells, expected ${CODE_BITS}`);
        }
        // It must say what the sheet is, read back by the same module the
        // scanner uses, or the sheet is lying about itself in print.
        const back = decodeCode(g.codeBits);
        if (!back.ok) {
          fail(`${tag}: the printed code does not decode, ${back.reason}`);
        } else if (back.spec.itemCount !== itemCount || back.spec.options !== options
                || back.spec.partitions !== partitions
                || back.spec.paperIndex !== papers.indexOf(paper)) {
          fail(`${tag}: the printed code says ${JSON.stringify(back.spec)}`);
        }

        // Inside its own box, inside the slip, clear of the right margin.
        for (const cell of g.codeCells) {
          const half = c.cell / 2;
          if (cell.x - half < c.x - 0.01 || cell.x + half > c.x + c.w + 0.01
           || cell.y - half < c.y - 0.01 || cell.y + half > c.y + c.h + 0.01) {
            fail(`${tag}: code cell ${cell.index} is outside the code block`);
            break;
          }
          if (cell.x + half > g.page.w - 1 || cell.y - half < 1) {
            fail(`${tag}: code cell ${cell.index} runs off the slip`);
            break;
          }
        }

        // Nothing else may be printed through it.
        const boxes = [
          ...g.bubbles, ...g.idBubbles, ...g.setBubbles,
        ].map(b => ({ x: b.x - b.r, y: b.y - b.r, w: 2 * b.r, h: 2 * b.r, what: 'a bubble' }));
        boxes.push({ x: g.ruler.x, y: g.ruler.y - g.ruler.tick, w: g.ruler.len,
                     h: g.ruler.tick + 1, what: 'the ruler' });
        for (const f of g.fiducials) {
          boxes.push({ x: f.x - f.size / 2, y: f.y - f.size / 2,
                       w: f.size, h: f.size, what: 'a corner marker' });
        }
        for (const t of g.timing) {
          boxes.push({ x: t.x, y: t.y - t.h / 2, w: t.w, h: t.h, what: 'a timing mark' });
        }
        const over = boxes.find(b => b.x < c.x + c.w && b.x + b.w > c.x
                                  && b.y < c.y + c.h && b.y + b.h > c.y);
        if (over) fail(`${tag}: ${over.what} is printed through the sheet code`);

        // A phone that frames the slip at 1920 across its long edge gets
        // this many pixels per cell. Measured on simulated photographs, the
        // reader needs about five and a half, and it refuses rather than
        // guesses below that, so this floor is the margin not the cliff.
        const pxPerMm = 1920 / Math.max(g.page.w, g.page.h);
        const pxPerCell = c.cell * pxPerMm;
        if (pxPerCell < 8) {
          fail(`${tag}: a code cell is only ${pxPerCell.toFixed(1)} px at 1920 across the slip`);
        }
      }
    }
  }
}

// Two slips off one page must be the same sheet, to the coordinate.
for (const paper of papers) {
  for (const partitions of PARTITION_CHOICES) {
    const n = Math.min(10, capacity(paper, 5, partitions));
    const a = layout({ itemCount: n, paper, options: 5, partitions });
    const b = layout({ itemCount: n, paper, options: 5, partitions });
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      fail(`${paper} x${partitions}: the geometry is not the same twice`);
    }
  }
}

if (failures === 0) {
  const grid = PARTITION_CHOICES.map(p =>
    `x${p} ${papers.map(q => capacity(q, 5, p)).join('/')}`).join(', ');
  ok(`${papers.length} papers by ${PARTITION_CHOICES.length} cuts by ${counts.length} item counts, all geometry sound`);
  ok(`capacity at five choices, ${papers.join('/')}, ${grid}`);
  console.log('\nGEOMETRY OK.');
} else {
  console.error(`\nGEOMETRY FAILED, ${failures} problems.`);
  process.exit(1);
}
