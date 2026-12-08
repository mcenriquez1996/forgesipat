/**
 * render.js
 * Draws the answer sheet from geometry.js, in millimetres, for printing.
 *
 * Browser printing with `@page` and mm units gives tighter control over a
 * physical sheet than a native PDF layer does, which is one of the reasons
 * this app is a web app.
 */

import { layout, OPTION_LABELS, geometryKey, GEOMETRY_VERSION } from './geometry.js';

const mm = v => `${round(v)}mm`;
const round = v => Math.round(v * 1000) / 1000;

/**
 * @param {object} opts
 * @param {number} opts.itemCount
 * @param {string} [opts.paper]
 * @param {string} [opts.form]
 * @param {object} [opts.header] {school, exam, subject, teacher, learner, section}
 * @param {string} [opts.qrDataUrl] optional pre-rendered QR image
 * @returns {{html: string, geometry: object, key: string}}
 */
export function renderSheet({ itemCount, paper = 'a4', form = null, header = {},
                              qrDataUrl = null, logoSrc = 'icons/logo-print.png' }) {
  const g = layout({ itemCount, paper, form });
  const parts = [];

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
  const m = g.margin, top = m.top;
  const tx0 = logoSrc ? g.logo.x + g.logo.size + 3.5 : m.left;
  if (logoSrc) {
    parts.push(`<img class="logo" src="${logoSrc}" alt="" style="left:${mm(g.logo.x)};top:${mm(g.logo.y)};`
      + `width:${mm(g.logo.size)};height:${mm(g.logo.size)}">`);
  }
  parts.push(text('ttl', tx0, top, g.page.w - tx0 - m.right - g.qr.size - 6, 7,
    header.exam || 'Answer Sheet'));
  parts.push(text('sub', tx0, top + 7.5, 120, 5,
    [header.school, header.subject].filter(Boolean).join(' · ')));

  parts.push(text('lbl', m.left, top + 14.5, 16, 5, 'Name'));
  parts.push(box('rule', m.left + 16, top + 19, 92, 0.35));
  parts.push(text('nm', m.left + 17, top + 14.5, 90, 5, header.learner || ''));
  parts.push(text('lbl', m.left + 112, top + 14.5, 18, 5, 'Section'));
  parts.push(box('rule', m.left + 130, top + 19, 40, 0.35));
  parts.push(text('nm', m.left + 131, top + 14.5, 38, 5, header.section || ''));

  parts.push(text('lbl', m.left, top + 26, 22, 5, 'Student No.'));
  const tens = g.idBubbles.filter(b => b.digit === 'tens');
  const units = g.idBubbles.filter(b => b.digit === 'units');
  parts.push(text('tiny', m.left, tens[0].y - 2, 20, 4, 'Tens'));
  parts.push(text('tiny', m.left, units[0].y - 2, 20, 4, 'Units'));
  for (const b of g.idBubbles) {
    parts.push(bubble(b.x, b.y, b.r, String(b.value)));
  }
  parts.push(text('lbl', g.setBubbles[0].x - 14, g.setBubbles[0].y - 9, 12, 5, 'Set'));
  for (const b of g.setBubbles) parts.push(bubble(b.x, b.y, b.r, b.set));

  // --- QR --------------------------------------------------------------
  if (qrDataUrl) {
    parts.push(`<img class="qr" src="${qrDataUrl}" style="left:${mm(g.qr.x)};top:${mm(g.qr.y)};width:${mm(g.qr.size)};height:${mm(g.qr.size)}">`);
  } else {
    parts.push(box('qr-ph', g.qr.x, g.qr.y, g.qr.size, g.qr.size));
    parts.push(text('tiny c', g.qr.x, g.qr.y + g.qr.size / 2 - 2, g.qr.size, 4, geometryKey(g)));
  }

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
  for (let i = 0; i <= 5; i++) {
    parts.push(box('rulertick', r.x + i * 10, r.y - r.tick, 0.5, r.tick));
  }
  parts.push(text('tiny', r.x + r.len + 3, r.y - 3.5, 70, 4,
    'This bar is exactly 50 mm. Print at Actual size, never Fit to page.'));
  parts.push(text('tiny r', g.page.w - m.right - 70, r.y - 3.5, 70, 4,
    `${g.formKey} · ${g.itemCount} items · v${GEOMETRY_VERSION}`));

  const html = `<div class="sheet" style="width:${mm(g.page.w)};height:${mm(g.page.h)}">\n${parts.join('\n')}\n</div>`;
  return { html, geometry: g, key: geometryKey(g) };
}

/** Full standalone printable document. */
export function renderDocument(opts) {
  const { html, geometry, key } = renderSheet(opts);
  const doc = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>Answer sheet, ${geometry.itemCount} items</title>
<style>@page { size: ${mm(geometry.page.w)} ${mm(geometry.page.h)}; margin: 0 }</style>
<link rel="stylesheet" href="../css/sheet.css">
</head><body class="print">${html}</body></html>`;
  return { doc, geometry, key };
}

// ---------------------------------------------------------------------------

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
