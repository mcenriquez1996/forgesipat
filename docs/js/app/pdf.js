/**
 * pdf.js
 * A real PDF, written by hand, with no library.
 *
 * The text in these files is text. It can be selected, searched and copied,
 * and it stays sharp at any zoom, because the pages are drawn with the two
 * fonts every PDF reader already has rather than rasterised from the screen.
 * That also keeps a whole class of parent reports down to a size that sends
 * over a phone connection.
 *
 * Only what the three documents need is here. Two fonts, text, rules,
 * filled boxes, tables that repeat their heading across a page break, and
 * one small line chart.
 */

/* ============================================================ font metrics */

// Character widths in thousandths of the type size, for the two fonts every
// reader carries. Without these a line cannot be wrapped or right aligned,
// and a table column cannot be sized.
const W_REG = ' 278!278"355#556$556%889&667\'191(333)333*389+584,278-333.278/278'
  + '0556155625563556455655566556755685569556:278;278<584=584>584?556@1015'
  + 'A667B667C722D722E667F611G778H722I278J500K667L556M833N722O778P667Q778R722'
  + 'S667T611U722V667W944X667Y667Z611[278\\278]278^469_556`333'
  + 'a556b556c500d556e556f278g556h556i222j222k500l222m833n556o556p556q556r333'
  + 's500t278u556v500w722x500y500z500{334|260}334~584';

const W_BOLD = ' 278!333"474#556$556%889&722\'238(333)333*389+584,278-333.278/278'
  + '0556155625563556455655665566556755685569556:333;333<584=584>584?611@975'
  + 'A722B722C722D722E667F611G778H722I278J556K722L611M833N722O778P667Q778R722'
  + 'S667T611U722V667W944X667Y667Z611[333\\278]333^584_556`333'
  + 'a556b611c556d611e556f333g611h611i278j278k556l278m889n611o611p611q611r389'
  + 's556t333u611v556w778x556y556z500{389|280}389~584';

function parseWidths(src) {
  const w = new Array(256).fill(556);
  let i = 0;
  while (i < src.length) {
    const ch = src.charCodeAt(i);
    const num = src.slice(i + 1, i + 4);
    w[ch] = +num;
    i += 4;
  }
  return w;
}
const WIDTHS = { F1: parseWidths(W_REG), F2: parseWidths(W_BOLD) };

/**
 * PDF text is written in WinAnsi, which is Latin 1 with a handful of
 * typographic characters in the 0x80 band. Anything outside it is folded to
 * the nearest plain character rather than dropped, so a name never loses a
 * letter without the reader noticing.
 */
const FOLD = {
  '‘': "'", '’': "'", '“': '"', '”': '"',
  '–': '-', '—': '-', '…': '...', ' ': ' ',
  '•': '\u0095', '·': '·', '→': '>', '✓': 'v', '✗': 'x',
};

function toWinAnsi(s) {
  let out = '';
  for (const ch of String(s ?? '')) {
    if (FOLD[ch] !== undefined) { out += FOLD[ch]; continue; }
    const c = ch.codePointAt(0);
    if (c <= 0xFF) out += ch;
    else out += '?';
  }
  return out;
}

const escText = s => toWinAnsi(s).replace(/[\\()]/g, m => '\\' + m);

/** Width of a string at a size, in points. */
export function textWidth(s, font, size) {
  const w = WIDTHS[font] || WIDTHS.F1;
  const t = toWinAnsi(s);
  let total = 0;
  for (let i = 0; i < t.length; i++) total += w[t.charCodeAt(i) & 0xFF] || 556;
  return (total * size) / 1000;
}

/** Break a string into lines that fit a width. */
export function wrap(s, font, size, maxWidth) {
  const words = String(s ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? line + ' ' + word : word;
    if (textWidth(next, font, size) <= maxWidth || !line) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/* ============================================================ the document */

const SIZES = { a4: [595.28, 841.89], short: [612, 792], long: [612, 936] };
const INK = '0.08 0.09 0.11';
const GREY = '0.42 0.46 0.52';
const LINE = '0.87 0.89 0.92';

/**
 * @param {object} opts
 * @param {string} [opts.size] a4, short or long
 * @param {number} [opts.margin] points
 * @param {string} [opts.footer] printed at the foot of every page
 */
export function createPdf({ size = 'a4', margin = 44, footer = '', landscape = false } = {}) {
  const base = SIZES[size] || SIZES.a4;
  const [W, H] = landscape ? [base[1], base[0]] : base;
  const pages = [];
  let ops = [];
  let y = H - margin;
  const left = margin;
  const right = W - margin;
  const width = right - left;

  const out = s => ops.push(s);
  const num = v => (Math.round(v * 100) / 100).toString();

  function newPage() {
    if (ops.length) pages.push(ops);
    ops = [];
    y = H - margin;
  }
  function need(h) {
    if (y - h < margin + 26) newPage();
  }

  /* ---------- primitives ---------- */

  function text(str, x, yy, { font = 'F1', size = 10, colour = INK } = {}) {
    out(`BT /${font} ${num(size)} Tf ${colour} rg 1 0 0 1 ${num(x)} ${num(yy)} Tm (${escText(str)}) Tj ET`);
  }
  function rule(yy, colour = LINE, thick = 0.7) {
    out(`${colour} RG ${num(thick)} w ${num(left)} ${num(yy)} m ${num(right)} ${num(yy)} l S`);
  }
  function box(x, yy, w, h, fill) {
    out(`${fill} rg ${num(x)} ${num(yy)} ${num(w)} ${num(h)} re f`);
  }
  function stroke(x, yy, w, h, colour = LINE, thick = 0.5) {
    out(`${colour} RG ${num(thick)} w ${num(x)} ${num(yy)} ${num(w)} ${num(h)} re S`);
  }

  /* ---------- flowing content ---------- */

  const api = {
    get y() { return y; },
    set y(v) { y = v; },
    width, left, right, pageWidth: W, pageHeight: H,

    gap(h = 8) { y -= h; },

    heading(str, size = 16) {
      need(size + 12);
      text(str, left, y - size, { font: 'F2', size });
      y -= size + 7;
    },

    sub(str, size = 9.5) {
      need(size + 8);
      text(str, left, y - size, { font: 'F1', size, colour: GREY });
      y -= size + 8;
    },

    /**
     * A small all caps rule, the way the screen marks a section.
     * It carries room for what follows, so a heading is never the last thing
     * on a page with its paragraph stranded on the next one.
     */
    section(str, keep = 34) {
      need(26 + keep);
      y -= 6;
      text(str.toUpperCase(), left, y - 8, { font: 'F2', size: 8, colour: GREY });
      y -= 11;
      rule(y);
      y -= 7;
    },

    para(str, { size = 10, lead = 1.38, font = 'F1', colour = INK, indent = 0 } = {}) {
      const lines = wrap(str, font, size, width - indent);
      for (const line of lines) {
        need(size * lead);
        text(line, left + indent, y - size, { font, size, colour });
        y -= size * lead;
      }
      y -= 2;
    },

    bullet(str, marker = '>') {
      const size = 10, indent = 15;
      const lines = wrap(str, 'F1', size, width - indent);
      lines.forEach((line, i) => {
        need(size * 1.38);
        if (i === 0) text(marker, left, y - size, { font: 'F2', size, colour: GREY });
        text(line, left + indent, y - size, { size });
        y -= size * 1.38;
      });
      y -= 2;
    },

    /** The four figure strip at the head of a report. */
    strip(items) {
      const h = 40, gapX = 7;
      const cw = (width - gapX * (items.length - 1)) / items.length;
      need(h + 10);
      items.forEach((it, i) => {
        const x = left + i * (cw + gapX);
        stroke(x, y - h, cw, h);
        const vs = 15;
        text(it.value, x + cw / 2 - textWidth(it.value, 'F2', vs) / 2, y - 20, { font: 'F2', size: vs });
        const ls = 7.5;
        text(it.label, x + cw / 2 - textWidth(it.label, 'F1', ls) / 2, y - 32, { size: ls, colour: GREY });
      });
      y -= h + 12;
    },

    /** A labelled horizontal bar, with its own number beside it. */
    bars(rows, { labelW = 150, max = null } = {}) {
      const top = max ?? Math.max(1, ...rows.map(r => r.n));
      for (const r of rows) {
        need(16);
        text(r.label, left, y - 9, { size: 8.5, colour: GREY });
        const bx = left + labelW;
        const bw = width - labelW - 26;
        box(bx, y - 11, bw, 8, '0.93 0.95 0.96');
        box(bx, y - 11, Math.max(1, (r.n / top) * bw), 8, '0.08 0.38 0.48');
        const nStr = String(r.n);
        text(nStr, right - textWidth(nStr, 'F2', 9), y - 9, { font: 'F2', size: 9 });
        y -= 15;
      }
      y -= 4;
    },

    /**
     * A table that repeats its heading when it runs onto another page, so no
     * page of an item analysis is ever a grid of numbers with no column names.
     */
    table({ head, rows, widths, aligns = [], tones = [] }) {
      // Padding is set across and down separately. Down decides how many
      // rows reach a page, and a twenty item analysis that spills one row
      // onto a second sheet is a sheet a teacher has to staple.
      const size = 8.2, pad = 4, padY = 2.4, rowH = 15;
      const total = widths.reduce((a, b) => a + b, 0);
      const cols = widths.map(w => (w / total) * width);

      const drawHead = () => {
        need(rowH + 4);
        box(left, y - rowH, width, rowH, '0.08 0.38 0.48');
        let x = left;
        head.forEach((h, i) => {
          const lines = wrap(h, 'F2', 7.4, cols[i] - pad * 2);
          text(lines[0], x + cols[i] / 2 - textWidth(lines[0], 'F2', 7.4) / 2, y - 10,
            { font: 'F2', size: 7.4, colour: '1 1 1' });
          x += cols[i];
        });
        y -= rowH;
      };

      drawHead();
      rows.forEach((row, ri) => {
        const cellLines = row.map((c, i) => wrap(String(c ?? ''), 'F1', size, cols[i] - pad * 2));
        const lines = Math.max(...cellLines.map(l => l.length));
        const h = Math.max(rowH, lines * (size * 1.25) + padY * 2);
        if (y - h < margin + 26) { newPage(); drawHead(); }
        if (ri % 2 === 1) box(left, y - h, width, h, '0.975 0.98 0.985');
        let x = left;
        cellLines.forEach((ls, i) => {
          const align = aligns[i] || 'c';
          const t = tones[ri]?.[i];
          const colour = t === 'good' ? '0.08 0.40 0.23' : t === 'warn' ? '0.54 0.33 0' : t === 'bad' ? '0.56 0.13 0.13' : INK;
          const font = t ? 'F2' : 'F1';
          ls.forEach((line, li) => {
            const lw = textWidth(line, font, size);
            const tx = align === 'l' ? x + pad : align === 'r' ? x + cols[i] - pad - lw : x + cols[i] / 2 - lw / 2;
            text(line, tx, y - padY - size - li * (size * 1.25), { font, size, colour });
          });
          stroke(x, y - h, cols[i], h);
          x += cols[i];
        });
        y -= h;
      });
      y -= 8;
    },

    /** One series over time, with every point carrying its own number. */
    chart(points, { h = 104 } = {}) {
      if (points.length < 2) return;
      need(h + 14);
      const top = y, bottom = y - h + 20;
      // The pass line is named in a lane of its own at the right, because a
      // class sitting near 75 puts its last point exactly where that label
      // would otherwise be, and two numbers printed on top of each other is
      // worse than no label at all.
      const lane = textWidth('pass at 75', 'F1', 7) + 8;
      const span = width - 24 - lane;
      const px = i => left + 12 + (i * span) / (points.length - 1);
      const py = v => bottom + (Math.max(0, Math.min(100, v)) / 100) * (top - bottom - 16);

      const pass = py(75);
      const laneAt = right - lane;
      out(`${GREY} RG 0.6 w [3 2] 0 d ${num(left)} ${num(pass)} m ${num(laneAt)} ${num(pass)} l S [] 0 d`);
      text('pass at 75', laneAt + 4, pass - 2.4, { size: 7, colour: GREY });

      out(`0.08 0.38 0.48 RG 1.6 w ${num(px(0))} ${num(py(points[0].pct))} m`);
      for (let i = 1; i < points.length; i++) out(`${num(px(i))} ${num(py(points[i].pct))} l`);
      out('S');

      points.forEach((p, i) => {
        const cx = px(i), cy = py(p.pct), r = 3.4;
        const k = r * 0.5523;
        const col = p.pct >= 75 ? '0.08 0.40 0.23' : '0.56 0.13 0.13';
        out(`${col} rg ${num(cx + r)} ${num(cy)} m`
          + ` ${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c`
          + ` ${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c`
          + ` ${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c`
          + ` ${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c f`);
        const v = String(Math.round(p.pct));
        text(v, cx - textWidth(v, 'F2', 8) / 2, cy + 7, { font: 'F2', size: 8 });
        text(p.short, cx - textWidth(p.short, 'F1', 7) / 2, bottom - 10, { size: 7, colour: GREY });
      });
      y -= h + 2;
    },

    /** A dashed panel, for a slip somebody signs and sends back. */
    panel(title, body, inner) {
      const startY = y;
      need(100);
      y -= 8;
      text(title, left + 12, y - 9, { font: 'F2', size: 9 });
      y -= 18;
      api.para(body, { size: 9.5, indent: 12 });
      y -= 6;
      if (inner) inner();
      const h = startY - y + 6;
      out(`${GREY} RG 0.8 w [3 2] 0 d ${num(left)} ${num(y - 6)} ${num(width)} ${num(h)} re S [] 0 d`);
      y -= 10;
    },

    /** Signature lines, side by side. */
    signatures(items) {
      need(52);
      y -= 20;
      const gapX = 26;
      const cw = (width - gapX * (items.length - 1)) / items.length;
      items.forEach((it, i) => {
        const x = left + i * (cw + gapX);
        if (it.name) {
          text(it.name, x + cw / 2 - textWidth(it.name, 'F2', 10) / 2, y + 4, { font: 'F2', size: 10 });
        }
        out(`${INK} RG 0.8 w ${num(x)} ${num(y)} m ${num(x + cw)} ${num(y)} l S`);
        text(it.label, x + cw / 2 - textWidth(it.label, 'F1', 7.5) / 2, y - 10, { size: 7.5, colour: GREY });
      });
      y -= 22;
    },

    /** Start the next document on a fresh sheet. */
    pageBreak() { newPage(); },

    rule(colour) { rule(y, colour); y -= 6; },
    text, box, stroke,

    /** The finished file. */
    bytes() {
      if (ops.length) pages.push(ops);
      return assemble(pages, W, H, footer, margin);
    },
  };

  return api;
}

/* ============================================================ assembly */

function assemble(pages, W, H, footer, margin) {
  const objects = [];
  const add = s => { objects.push(s); return objects.length; };

  // 1 catalog, 2 page tree, then a content stream and a page object each.
  add('');   // catalog, filled below
  add('');   // page tree
  const fontReg = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageIds = [];
  pages.forEach((ops, i) => {
    const foot = footer ? `${footer}   Page ${i + 1} of ${pages.length}` : `Page ${i + 1} of ${pages.length}`;
    const fw = textWidth(foot, 'F1', 7.5);
    const withFoot = ops.concat(
      `BT /F1 7.5 Tf ${GREY} rg 1 0 0 1 ${(W - margin - fw).toFixed(2)} ${(margin - 10).toFixed(2)} Tm (${escText(foot)}) Tj ET`);
    const stream = withFoot.join('\n');
    // The file is written one byte a character, so the stream length is the
    // character count. Counting UTF-8 bytes here instead puts /Length two
    // over on every accented letter, and one name with a tilde in it is
    // enough to make a reader reject the page.
    const len = stream.length;
    const contentId = add(`<< /Length ${len} >>\nstream\n${stream}\nendstream`);
    const pageId = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] `
      + `/Resources << /Font << /F1 ${fontReg} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  });

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let body = '%PDF-1.4\n%âãÏÓ\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(byteLength(body));
    body += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefAt = byteLength(body);
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  body += xref + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;

  return latin1Bytes(body);
}

/** Every byte written here is one character, so length is the byte count. */
function byteLength(s) { return s.length; }

function latin1Bytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xFF;
  return out;
}
