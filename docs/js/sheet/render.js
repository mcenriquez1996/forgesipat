/**
 * render.js
 * Draws the answer sheet from geometry.js, in millimetres, for printing.
 *
 * Browser printing with `@page` and mm units gives tighter control over a
 * physical sheet than a native PDF layer does, which is one of the reasons
 * this app is a web app.
 *
 * A page may carry more than one slip. Each slip is drawn from the SAME
 * geometry, translated, so two learners handed two halves of one page are
 * provably sitting the same paper. Nothing in here recomputes a coordinate.
 */

import { pageLayout, OPTION_LABELS, geometryKey, GEOMETRY_VERSION } from './geometry.js';

const mm = v => `${round(v)}mm`;
const round = v => Math.round(v * 1000) / 1000;

/**
 * @param {object} opts
 * @param {number} opts.itemCount
 * @param {string} [opts.paper]
 * @param {number} [opts.options]    choices an item carries, 2 to 5
 * @param {number} [opts.partitions] slips cut from one page, 1 to 4
 * @param {object} [opts.header] {school, exam, subject, teacher, learner, section}
 * @param {string} [opts.qrDataUrl] optional pre-rendered QR image
 * @returns {{html: string, geometry: object, sheet: object, key: string}}
 */
export function renderSheet({ itemCount, paper = 'a4', options = 5, partitions = 1,
                              header = {}, qrDataUrl = null,
                              logoSrc = 'icons/logo-print.png' }) {
  const sheet = pageLayout({ itemCount, paper, options, partitions });
  const g = sheet.geometry;
  const one = slipParts(g, header, qrDataUrl, logoSrc).join('\n');

  // The tier rides on the slip, so the stylesheet can step the type down
  // with the paper instead of the renderer writing a size on every word.
  const parts = sheet.rects.map(r =>
    `<div class="slip tier-${g.tier}" style="left:${mm(r.x)};top:${mm(r.y)};`
    + `width:${mm(r.w)};height:${mm(r.h)}">\n${one}\n</div>`);

  for (const c of sheet.cuts) parts.push(cutMark(c, sheet));

  const html = `<div class="sheet" style="width:${mm(sheet.page.w)};height:${mm(sheet.page.h)}">\n`
    + `${parts.join('\n')}\n</div>`;
  return { html, geometry: g, sheet, key: geometryKey(g) };
}

/** Full standalone printable document. */
export function renderDocument(opts) {
  const { html, geometry, sheet, key } = renderSheet(opts);
  const doc = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>Answer sheet, ${geometry.itemCount} items</title>
<style>@page { size: ${mm(sheet.page.w)} ${mm(sheet.page.h)}; margin: 0 }</style>
<link rel="stylesheet" href="../css/sheet.css">
</head><body class="print">${html}</body></html>`;
  return { doc, geometry, sheet, key };
}

// ---------------------------------------------------------------------------

/** One slip, in its own millimetre space, origin at its top left. */
function slipParts(g, header, qrDataUrl, logoSrc) {
  const parts = [];
  const m = g.margin;
  const h = g.head;

  // --- fiducials -------------------------------------------------------
  for (const f of g.fiducials) {
    const s = f.size;
    parts.push(box('fid', f.x - s / 2, f.y - s / 2, s, s));
    if (f.hole) {
      parts.push(box('fid-hole', f.x - f.hole / 2, f.y - f.hole / 2, f.hole, f.hole));
    }
  }

  // --- timing marks ----------------------------------------------------
  for (const t of g.timing) {
    parts.push(box('tick', t.x, t.y - t.h / 2, t.w, t.h));
  }

  // --- header ----------------------------------------------------------
  // A slip smaller than a page carries no logo. The slot is reserved either
  // way, so a sheet printed without one has its title in the same place as a
  // sheet printed with one.
  if (logoSrc && h.logo) {
    parts.push(`<img class="logo" src="${logoSrc}" alt="" style="left:${mm(h.logo.x)};top:${mm(h.logo.y)};`
      + `width:${mm(h.logo.size)};height:${mm(h.logo.size)}">`);
  }
  parts.push(text('ttl', h.titleX, h.titleY, h.titleW, h.titleH,
    header.exam || 'Answer Sheet'));
  if (h.subY !== null) {
    parts.push(text('sub', h.titleX, h.subY, h.titleW, h.subH,
      [header.school, header.subject].filter(Boolean).join(' · ')));
  }

  parts.push(text('lbl', m.left, h.nameY, h.nameLabelW, h.nameH, 'Name'));
  parts.push(box('rule', m.left + h.nameLabelW, h.nameRuleY, h.nameRuleW, 0.35));
  parts.push(text('nm', m.left + h.nameLabelW + 1, h.nameY, h.nameRuleW - 2, h.nameH,
    header.learner || ''));
  if (h.section) {
    parts.push(text('lbl', h.section.labelX, h.nameY, h.section.labelW, h.nameH, 'Section'));
    parts.push(box('rule', h.section.ruleX, h.nameRuleY, h.section.ruleW, 0.35));
    parts.push(text('nm', h.section.ruleX + 1, h.nameY, h.section.ruleW - 2, h.nameH,
      header.section || ''));
  }

  parts.push(text('lbl', m.left, h.idLabelY, h.idLabelTextW, h.idLabelH, 'Student No.'));
  const tens = g.idBubbles.filter(b => b.digit === 'tens');
  const units = g.idBubbles.filter(b => b.digit === 'units');
  parts.push(text('tiny', m.left, tens[0].y - 2, h.idLabelW - 1, 4, 'Tens'));
  parts.push(text('tiny', m.left, units[0].y - 2, h.idLabelW - 1, 4, 'Units'));
  for (const b of g.idBubbles) {
    parts.push(bubble(b.x, b.y, b.r, String(b.value)));
  }
  if (g.setBubbles.length) {
    const sl = h.setLabel;
    parts.push(text(sl.where === 'above' ? 'lbl c' : 'lbl', sl.x, sl.y, sl.w, sl.h, 'Set'));
    for (const b of g.setBubbles) parts.push(bubble(b.x, b.y, b.r, b.set));
  }

  // --- the mark, and the key under it ------------------------------------
  // The mark is what the scanner reads. The key under it is what a teacher
  // reads, and the two say the same thing, because both come from the same
  // geometry. A cell is drawn only when its bit is set, so white cells are
  // the paper itself and cost no toner.
  const c = g.code;
  parts.push(box('codeframe', c.x - 0.6, c.y - 0.6, c.w + 1.2, c.h + 1.2));
  for (const cell of g.codeCells) {
    if (!cell.bit) continue;
    parts.push(box('codecell', cell.x - c.cell / 2, cell.y - c.cell / 2, c.cell, c.cell));
  }
  // The key is set in its own size. It grew by three characters when the
  // cut went into it, which is how a sheet came to print an identifier
  // with its last two characters clipped off the end of the box.
  parts.push(text('tiny c code', g.qr.x, c.textY, g.qr.size, c.textH, geometryKey(g)));

  // --- answer grid -----------------------------------------------------
  const opts = OPTION_LABELS.slice(0, g.form.options);
  // option letters once per column, above the first row
  const colsSeen = new Set();
  for (const a of g.itemAnchors) {
    if (colsSeen.has(a.col)) continue;
    colsSeen.add(a.col);
    opts.forEach((o, i) => {
      parts.push(text('opthead', a.labelX + g.form.numW + g.form.optPitch * i, g.form.gridTop - 4.6,
        g.form.optPitch, 4, o));
    });
  }
  for (const a of g.itemAnchors) {
    parts.push(text('num', a.labelX, a.y - 2.4, g.form.numW - 1.5, 5, String(a.item)));
  }
  for (const b of g.bubbles) parts.push(bubble(b.x, b.y, b.r, b.option, 'ans'));

  // --- calibration ruler ------------------------------------------------
  const r = g.ruler;
  parts.push(box('rulerbar', r.x, r.y, r.len, 0.5));
  for (let i = 0; i * r.step <= r.len + 0.01; i++) {
    parts.push(box('rulertick', r.x + i * r.step, r.y - r.tick, 0.5, r.tick));
  }
  const ft = g.foot;
  parts.push(text('tiny', ft.noteX, ft.y, ft.noteW, 4, ft.note));
  if (ft.tag) {
    parts.push(text('tiny r', ft.tag.x, ft.y, ft.tag.w, 4,
      `${g.itemCount} items · v${GEOMETRY_VERSION}`));
  }

  return parts;
}

/** The dashed line a teacher cuts along, named so nobody has to guess. */
function cutMark(c, sheet) {
  const out = [];
  if (c.dir === 'h') {
    out.push(`<div class="cut cut-h" style="left:0;top:${mm(c.y)};width:${mm(c.len)}"></div>`);
    out.push(`<div class="t tiny cutlbl" style="left:${mm(c.len / 2 - 20)};top:${mm(c.y + 0.8)};`
      + `width:40mm;height:4mm">cut here</div>`);
  } else {
    out.push(`<div class="cut cut-v" style="left:${mm(c.x)};top:0;height:${mm(c.len)}"></div>`);
  }
  return out.join('\n');
}

function box(cls, x, y, w, h) {
  return `<div class="${cls}" style="left:${mm(x)};top:${mm(y)};width:${mm(w)};height:${mm(h)}"></div>`;
}

function text(cls, x, y, w, h, s) {
  return `<div class="t ${cls}" style="left:${mm(x)};top:${mm(y)};width:${mm(w)};height:${mm(h)}">${esc(s)}</div>`;
}

function bubble(cx, cy, r, label, cls = 'id') {
  const d = r * 2;
  return `<div class="bub ${cls}" style="left:${mm(cx - r)};top:${mm(cy - r)};width:${mm(d)};height:${mm(d)}">${esc(label)}</div>`;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
