/**
 * reports.js
 * The three documents a teacher has to hand somebody.
 *
 *   parentReport      one page, goes home with the child
 *   itemAnalysisReport the class item analysis, the form a head teacher asks for
 *   classReport       the test report, scores, mastery and what to reteach
 *
 * Each returns a complete block of HTML that prints on one paper size with a
 * signature block, because a report a teacher cannot sign is a report they
 * cannot submit. Nothing here computes a figure. Every number arrives from
 * analysis.js or progress.js already worked out, so a figure can never differ
 * between the screen and the paper.
 */

import { OPTIONS } from './analysis.js';
import { bandText } from './feedback.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad2 = n => String(n).padStart(2, '0');
const n1 = v => (Math.round(v * 10) / 10).toFixed(1);
const n0 = v => String(Math.round(v));
const dateText = ts => new Date(ts || Date.now()).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });

/* ============================================================ shared pieces */

function head({ school, teacher, section, exam, title, subtitle }) {
  return `
  <header class="rp-head">
    <img class="rp-logo" src="icons/logo-256.png" alt="">
    <div class="rp-org">
      <b>${esc(school || 'Name of school')}</b>
      <small>${esc(section?.name || '')}${section?.grade ? ', Grade ' + esc(section.grade) : ''}</small>
    </div>
    <div class="rp-meta">
      <span>${esc(dateText(exam?.at))}</span>
      <span>${esc(teacher || 'Name of teacher')}</span>
    </div>
  </header>
  <h1 class="rp-title">${esc(title)}</h1>
  <p class="rp-sub">${esc(subtitle)}</p>`;
}

function signature(teacher, label, second) {
  return `
  <div class="rp-sign">
    <div class="rp-sig">
      <span class="rp-line">${esc(teacher || '')}</span>
      <small>${esc(label)}</small>
    </div>
    ${second ? `<div class="rp-sig"><span class="rp-line"></span><small>${esc(second)}</small></div>` : ''}
  </div>`;
}

/**
 * One series, drawn small. A single line needs no legend, the title names it,
 * and every point carries its own number so the shape is never the only way
 * to read the value.
 */
function sparkline(points, { w = 420, h = 150 } = {}) {
  if (points.length < 2) return '';
  // The right hand lane belongs to the pass label alone, so a point near 75
  // can never be printed on top of it.
  const padL = 10, padR = 62, padT = 22, padB = 26;
  const iw = w - padL - padR, ih = h - padT - padB;
  const x = i => padL + (points.length === 1 ? iw / 2 : (i * iw) / (points.length - 1));
  const y = v => padT + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.pct).toFixed(1)}`).join(' ');
  const pass = y(75).toFixed(1);

  return `
  <svg class="rp-spark" viewBox="0 0 ${w} ${h}" role="img"
       aria-label="Percentage on each test, oldest first">
    <line x1="${padL}" x2="${w - padR + 6}" y1="${pass}" y2="${pass}" class="rp-pass"></line>
    <text x="${w - padR + 10}" y="${(+pass + 3).toFixed(1)}" class="rp-passlabel" text-anchor="start">pass at 75</text>
    <path d="${path}" class="rp-line2"></path>
    ${points.map((p, i) => `
      <circle cx="${x(i).toFixed(1)}" cy="${y(p.pct).toFixed(1)}" r="5" class="rp-dot ${p.pct >= 75 ? 'ok' : 'low'}"></circle>
      <text x="${x(i).toFixed(1)}" y="${(y(p.pct) - 10).toFixed(1)}" class="rp-dotlabel" text-anchor="middle">${n0(p.pct)}</text>
      <text x="${x(i).toFixed(1)}" y="${h - 8}" class="rp-xlabel" text-anchor="middle">${esc(p.short)}</text>
    `).join('')}
  </svg>`;
}

/* ============================================================ parent report */

/**
 * One page, for the parent. No MPS, no discrimination index, no band names.
 * A parent needs to know what the child scored, how that sits beside the
 * class, whether it is moving, and what to do on a Tuesday evening.
 */
export function parentReport({ school, teacher, section, exam, paper, series, competencies, feedback, lang }) {
  const of = paper.keyed || exam.items;
  const pct = Math.round(paper.pct || 0);
  const points = (series?.tests || [])
    .filter(t => t.taken)
    .map(t => ({ pct: t.pct, short: shortTitle(t.title) }));

  const F = feedback;
  const T = lang === 'fil' ? FIL : EN;

  return `
  <article class="rp rp-parent">
    ${head({
      school, teacher, section, exam,
      title: T.parentTitle,
      subtitle: `${esc(exam.title)}`,
    })}

    <div class="rp-who">
      <div>
        <small>${T.learner}</small>
        <b>${esc(paper.name || (paper.no != null ? 'Student No. ' + pad2(paper.no) : 'Unnamed'))}</b>
        ${paper.no != null ? `<span>${T.number} ${pad2(paper.no)}</span>` : ''}
      </div>
      <div class="rp-bigscore">
        <b>${paper.score}<small> / ${of}</small></b>
        <span class="rp-pct ${pct >= 75 ? 'ok' : 'low'}">${pct}%</span>
      </div>
    </div>

    <p class="rp-greet">${esc(F.greeting)}</p>
    ${F.lines.map(l => `<p class="rp-p">${esc(l)}</p>`).join('')}

    ${points.length > 1 ? `
      <section class="rp-sec">
        <h2>${T.overTime}</h2>
        ${sparkline(points)}
      </section>` : ''}

    ${F.praise.length ? `
      <section class="rp-sec">
        <h2>${T.doingWell}</h2>
        <ul class="rp-ul ok">${F.praise.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      </section>` : ''}

    ${F.work.length ? `
      <section class="rp-sec">
        <h2>${T.needsWork}</h2>
        <ul class="rp-ul low">${F.work.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      </section>` : ''}

    <section class="rp-sec">
      <h2>${T.atHome}</h2>
      <ul class="rp-ul do">${F.home.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
    </section>

    ${F.note ? `<p class="rp-note">${esc(F.note)}</p>` : ''}

    <div class="rp-reply">
      <b>${T.replySlip}</b>
      <p>${T.replyText}</p>
      <div class="rp-sign">
        <div class="rp-sig"><span class="rp-line"></span><small>${T.parentSig}</small></div>
        <div class="rp-sig"><span class="rp-line"></span><small>${T.dateSig}</small></div>
      </div>
    </div>

    ${signature(teacher, T.teacherSig)}
  </article>`;
}

const EN = {
  parentTitle: 'Report to the parent or guardian',
  learner: 'Learner', number: 'Student number',
  overTime: 'How this learner has done over time',
  doingWell: 'Doing well', needsWork: 'Needs more work', atHome: 'What would help at home',
  replySlip: 'Reply slip', replyText: 'Please sign below and return this slip to the teacher.',
  parentSig: 'Signature of parent or guardian', dateSig: 'Date', teacherSig: 'Subject teacher',
};
const FIL = {
  parentTitle: 'Ulat sa magulang o tagapag alaga',
  learner: 'Mag aaral', number: 'Bilang ng mag aaral',
  overTime: 'Takbo ng resulta sa paglipas ng panahon',
  doingWell: 'Magaling dito', needsWork: 'Kailangan pa ng tulong', atHome: 'Makakatulong sa bahay',
  replySlip: 'Sagutang bahagi', replyText: 'Pakipirmahan sa ibaba at ibalik sa guro.',
  parentSig: 'Lagda ng magulang o tagapag alaga', dateSig: 'Petsa', teacherSig: 'Gurong nagtuturo',
};

/* ============================================================ item analysis */

/**
 * The form a head teacher asks for. One row an item, the figures beside it,
 * and the decision spelled out as a word rather than left for the reader to
 * work out from a number.
 */
export function itemAnalysisReport({ school, teacher, section, exam, rows, stats, kr, opts = 5 }) {
  const letters = OPTIONS.slice(0, opts);
  return `
  <article class="rp rp-item">
    ${head({
      school, teacher, section, exam,
      title: 'Item analysis',
      subtitle: `${exam.title}, ${rows.length} items, ${stats.n} papers`,
    })}

    <div class="rp-strip">
      <div><b>${n1(stats.mps)}</b><small>mean percentage score</small></div>
      <div><b>${n1(stats.mean)}</b><small>mean score of ${stats.items}</small></div>
      <div><b>${n1(stats.sd)}</b><small>standard deviation</small></div>
      <div><b>${kr.ok ? kr.value.toFixed(2) : 'held back'}</b><small>KR-20 reliability</small></div>
    </div>
    ${kr.ok ? '' : `<p class="rp-note">KR-20 is not reported. ${esc(kr.reason)}.</p>`}

    <div class="rp-scroll">
    <table class="rp-table">
      <thead>
        <tr>
          <th>Item</th><th>Key</th><th>Correct</th><th>p</th><th>Level</th><th>D</th>
          ${letters.map(o => `<th>${o}</th>`).join('')}
          <th>Blank</th><th>Unresolved</th><th>Decision</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(r => `
          <tr class="v-${r.verdict.tone}">
            <td>${r.item}</td>
            <td>${r.key || ''}</td>
            <td>${r.right}</td>
            <td>${r.p.toFixed(2)}</td>
            <td>${esc(r.difficulty)}</td>
            <td>${r.D.toFixed(2)}</td>
            ${letters.map(o => `<td class="${o === r.key ? 'key' : (r.counts[o] ? '' : 'dead')}">${r.counts[o] || 0}</td>`).join('')}
            <td>${r.blank}</td>
            <td>${r.flagged || ''}</td>
            <td>${esc(r.verdict.label)}</td>
          </tr>`).join('')}
      </tbody>
    </table>
    </div>

    <section class="rp-sec">
      <h2>How to read this</h2>
      <p class="rp-p">p is the share of learners who answered the item correctly, so a high p is an easy item.
        D is the difference between the strongest 27 percent and the weakest 27 percent, so a high D means the
        item separated them. A count under a choice is how many learners picked it, and a choice nobody picked
        is doing no work. An unresolved answer was too unclear to read and was left out of that item rather
        than guessed.</p>
    </section>

    ${signature(teacher, 'Subject teacher', 'Head teacher or department head')}
  </article>`;
}

/* ============================================================ class report */

export function classReport({ school, teacher, section, exam, stats, roll, bands, feedback, trend }) {
  const points = (trend || []).filter(t => t.mps != null).map(t => ({ pct: t.mps, short: shortTitle(t.title) }));
  return `
  <article class="rp rp-class">
    ${head({
      school, teacher, section, exam,
      title: 'Test report',
      subtitle: `${exam.title}, ${stats.n} papers`,
    })}

    <div class="rp-strip">
      <div><b>${n1(stats.mps)}</b><small>mean percentage score</small></div>
      <div><b>${n1(stats.mean)}</b><small>mean score of ${stats.items}</small></div>
      <div><b>${stats.passing}</b><small>reached 75 percent</small></div>
      <div><b>${stats.failing}</b><small>did not</small></div>
    </div>
    <p class="rp-band">Mastery level, <b>${esc(stats.band.label)}</b></p>

    <section class="rp-sec">
      <h2>How the class is spread</h2>
      <div class="rp-bars">
        ${bands.map(b => `
          <div class="rp-bar">
            <span class="rp-barlab">${esc(b.label)}</span>
            <span class="rp-bartrack"><i style="width:${stats.n ? Math.round((b.n / stats.n) * 100) : 0}%"></i></span>
            <span class="rp-barn">${b.n}</span>
          </div>`).join('')}
      </div>
    </section>

    ${points.length > 1 ? `
      <section class="rp-sec">
        <h2>Class mean percentage score over time</h2>
        ${sparkline(points)}
      </section>` : ''}

    <section class="rp-sec">
      <h2>What the figures say</h2>
      ${feedback.lines.map(l => `<p class="rp-p">${esc(l)}</p>`).join('')}
    </section>

    ${feedback.actions.length ? `
      <section class="rp-sec">
        <h2>What to do next</h2>
        <ul class="rp-ul do">${feedback.actions.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      </section>` : ''}

    ${roll.length ? `
      <section class="rp-sec">
        <h2>Competencies, least mastered first</h2>
        <table class="rp-table narrow">
          <thead><tr><th>Competency</th><th>Week</th><th>Items</th><th>Reached</th><th>Percent</th><th>Level</th></tr></thead>
          <tbody>
            ${roll.map(c => `
              <tr class="${c.mps >= 75 ? 'v-good' : c.mps >= 50 ? 'v-warn' : 'v-bad'}">
                <td class="wide">${esc(c.text)}</td>
                <td>${esc(c.weekLabel ?? c.week ?? '')}</td>
                <td>${c.items.length}</td>
                <td>${c.reached} of ${c.reached + c.strugglers.length}</td>
                <td>${n0(c.mps)}</td>
                <td>${esc(c.band.label)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </section>` : ''}

    ${signature(teacher, 'Subject teacher', 'Head teacher or department head')}
  </article>`;
}

/** Group the class into the DepEd mastery bands, for the spread chart. */
export function bandCounts(papers, bandFor) {
  const order = ['Mastered', 'Closely approximating mastery', 'Moving towards mastery',
                 'Average', 'Low', 'Very low', 'Absolutely no mastery'];
  const counts = Object.fromEntries(order.map(k => [k, 0]));
  for (const p of papers) counts[bandFor(p.pct || 0).label]++;
  return order.map(label => ({ label, n: counts[label] })).filter(b => b.n > 0);
}

function shortTitle(t) {
  const s = String(t || '').trim();
  if (s.length <= 10) return s;
  const words = s.split(/\s+/).filter(w => /^[A-Za-z0-9]/.test(w));
  if (words.length >= 2) return words.map(w => w[0].toUpperCase()).join('').slice(0, 4);
  return s.slice(0, 8);
}

export { bandText };
