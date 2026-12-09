/**
 * feedback.js
 * Sentences written from the numbers, in English or Filipino.
 *
 * Every line here is produced by a rule you can read, from a figure already
 * on the screen. Nothing is invented, nothing is sent anywhere, and the same
 * paper always produces the same words. That matters more than fluency,
 * because this text goes home to a parent with a teacher's name on it.
 *
 * Two audiences, written differently.
 *   A parent gets no MPS, no discrimination index and no band names. They
 *   get what the child scored, how that compares with the class, whether it
 *   is moving, what to practise, and nothing else.
 *   A teacher gets the figures, because the figures are the job.
 */

export const LANGS = { en: 'English', fil: 'Filipino' };

/* ============================================================ wording */

const PLAIN = [
  { min: 90, en: 'a very strong result',            fil: 'napakahusay na resulta' },
  { min: 80, en: 'a strong result',                 fil: 'mahusay na resulta' },
  { min: 75, en: 'a passing result',                fil: 'pasadong resulta' },
  { min: 60, en: 'just short of the passing mark',  fil: 'kulang nang kaunti sa pasang marka' },
  { min: 40, en: 'well below the passing mark',     fil: 'malayo pa sa pasang marka' },
  { min: 0,  en: 'far below the passing mark',      fil: 'napakalayo pa sa pasang marka' },
];
const plain = (pct, lang) => (PLAIN.find(b => pct >= b.min) || PLAIN[PLAIN.length - 1])[lang];

const BAND_FIL = {
  'Mastered': 'Lubos na natutuhan',
  'Closely approximating mastery': 'Malapit nang lubos na matutuhan',
  'Moving towards mastery': 'Papalapit sa lubos na pagkatuto',
  'Average': 'Katamtaman',
  'Low': 'Mababa',
  'Very low': 'Napakababa',
  'Absolutely no mastery': 'Wala pang natutuhan',
};
export const bandText = (label, lang) => (lang === 'fil' ? (BAND_FIL[label] || label) : label);

const n1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
const n0 = v => String(Math.round(v));

/* ============================================================ for a parent */

/**
 * The letter that goes home. Built from the learner's own paper, their series
 * in this class, and what has already been written for the weeks they missed.
 *
 * @returns {{greeting:string, lines:string[], praise:string[], work:string[], home:string[], note:string|null}}
 */
export function parentFeedback({ paper, exam, series, competencies, materials, lang = 'en' }) {
  const L = lang === 'fil' ? fil : en;
  const who = paper.name || null;
  const pct = paper.pct || 0;
  const of = paper.keyed || exam.items;

  const lines = [L.scored(who, paper.score, of, pct, exam.title)];
  lines.push(L.howItReads(plain(pct, lang), pct));

  const latest = series?.latest;
  if (latest?.classMean != null) lines.push(L.versusClass(latest.classMean, pct));
  if (series && series.taken > 1 && series.delta != null) lines.push(L.movement(series.delta, series.trend.code));
  else lines.push(L.firstTest());

  const done = (competencies || []).filter(c => c.pct != null && c.pct >= 75);
  const todo = (competencies || []).filter(c => c.pct != null && c.pct < 75);

  const praise = done.slice(-2).reverse().map(c => L.strongAt(c.text, c.right, c.of));
  const work = todo.slice(0, 3).map(c => L.needsWork(c.text, c.right, c.of));

  const home = [];
  for (const c of todo.slice(0, 2)) {
    const mats = (materials?.[c.code] || []).filter(m => m.forWhom === 'learner');
    const pick = mats[0];
    if (pick) home.push(L.practiseWith(pick.name, c.text));
    else home.push(L.practisePlain(c.text));
  }
  if (!home.length) home.push(L.keepGoing());

  const note = paper.flags
    ? L.unresolved(paper.flags, of)
    : null;

  return { greeting: L.greeting(who), lines, praise, work, home, note };
}

/* ============================================================ for a teacher */

/**
 * The class read, in the teacher's own vocabulary. This one does use MPS and
 * discrimination, because withholding the figures from the person who has to
 * act on them helps nobody.
 */
export function classFeedback({ stats, rows, roll, materials, lang = 'en' }) {
  const L = lang === 'fil' ? fil : en;
  const lines = [];

  lines.push(L.classMps(stats.mps, bandText(stats.band.label, lang)));
  lines.push(L.classPassing(stats.passing, stats.n, stats.failing));
  if (stats.flags) lines.push(L.classUnresolved(stats.flags, stats.unresolved));

  const actions = [];
  const weak = (roll || []).filter(c => c.mps < 75);
  if (weak.length) {
    const first = weak[0];
    actions.push(L.reteach(first.text, n0(first.mps), first.strugglers.length));
    const mats = (materials?.[first.code] || []);
    const forClass = mats.find(m => m.forWhom === 'class') || mats.find(m => m.forWhom === 'learner');
    if (forClass) actions.push(L.useMaterial(forClass.name, first.weekLabel ?? first.week));
  } else if ((roll || []).length) {
    actions.push(L.allReached());
  }

  const reject = (rows || []).filter(r => r.verdict.code === 'reject');
  const revise = (rows || []).filter(r => r.verdict.code === 'revise');
  if (reject.length) actions.push(L.rejectItems(reject.map(r => r.item)));
  if (revise.length) actions.push(L.reviseItems(revise.map(r => r.item)));

  const dead = (rows || []).filter(r => r.deadOptions.length);
  if (dead.length >= 3) actions.push(L.deadChoices(dead.length));

  return { lines, actions };
}

/* ============================================================ one liner */

/** The sentence that appears the instant a paper is read. */
export function quickLine(paper, exam, series, lang = 'en') {
  const L = lang === 'fil' ? fil : en;
  const pct = paper.pct || 0;
  if (paper.flags) return L.quickFlagged(paper.flags);
  if (series && series.delta != null && Math.abs(series.delta) >= 5) return L.quickMoved(series.delta);
  return L.quickPlain(plain(pct, lang));
}

/* ============================================================ English */

const en = {
  greeting: who => (who ? `Dear parent or guardian of ${who},` : 'Dear parent or guardian,'),
  scored: (who, s, of, pct, title) =>
    `${who || 'Your child'} answered ${s} of ${of} items correctly in the ${title}, which is ${n0(pct)} percent.`,
  howItReads: (word) => `For this test that is ${word}.`,
  versusClass: (mean, pct) => {
    const d = pct - mean;
    if (Math.abs(d) < 3) return `The class as a whole averaged ${n0(mean)} percent, so this is about the same as the class.`;
    return d > 0
      ? `The class as a whole averaged ${n0(mean)} percent, so this is ${n0(d)} points above the class.`
      : `The class as a whole averaged ${n0(mean)} percent, so this is ${n0(-d)} points below the class.`;
  },
  movement: (delta, code) => {
    if (code === 'up') return `Compared with the last test, this is ${n0(Math.abs(delta))} points better. The work at home is showing.`;
    if (code === 'down') return `Compared with the last test, this is ${n0(Math.abs(delta))} points lower, so a little more practice would help.`;
    return `Compared with the last test, this is about the same.`;
  },
  firstTest: () => 'This is the first test on record, so there is nothing to compare it with yet.',
  // A competency is written as a verb phrase, so every sentence that carries
  // one has to be built to take a verb phrase, not a noun.
  strongAt: (what, r, o) => `Can now ${lower(what)}, ${r} of ${o} correct.`,
  needsWork: (what, r, o) => `Needs more practice to ${lower(what)}, ${r} of ${o} correct.`,
  practiseWith: (mat, what) => `Practise how to ${lower(what)} at home, using the ${mat} for that week.`,
  practisePlain: what => `Practise how to ${lower(what)} at home, a few minutes a day.`,
  keepGoing: () => 'Nothing needs reteaching from this test. Keep up the reading and the daily practice.',
  unresolved: (n, of) => `${n} of the ${of} answers could not be read clearly, so they were left out of the score rather than guessed.`,

  classMps: (mps, band) => `The class mean percentage score is ${n1(mps)}, which reads as ${lower(band)}.`,
  classPassing: (pass, n, fail) =>
    fail === 0
      ? `All ${n} learners reached 75 percent or better.`
      : `${pass} of ${n} learners reached 75 percent or better, so ${fail} did not.`,
  classUnresolved: (flags, papers) =>
    `${flags} answer${flags === 1 ? '' : 's'} across ${papers} paper${papers === 1 ? '' : 's'} were left unresolved rather than guessed. Settle those before you sign anything.`,
  reteach: (what, mps, n) => `Reteach ${lower(what)} first. The class reached ${mps} percent on it and ${n} learner${n === 1 ? '' : 's'} fell below 75 percent.`,
  useMaterial: (mat, week) => `The ${mat} for Week ${week} already covers it.`,
  allReached: () => 'Every mapped competency reached 75 percent or better.',
  rejectItems: items => `Item${items.length === 1 ? '' : 's'} ${list(items)} did not separate the strong learners from the weak ones. Check the key before you reuse ${items.length === 1 ? 'it' : 'them'}.`,
  reviseItems: items => `Item${items.length === 1 ? '' : 's'} ${list(items)} need revising, being too easy, too hard, or too weak at discriminating.`,
  deadChoices: n => `${n} items carry a choice nobody picked. Those choices are doing no work and can be rewritten.`,

  quickFlagged: n => `${n} answer${n === 1 ? '' : 's'} need your eyes before this paper is final.`,
  quickMoved: d => (d > 0 ? `Up ${n0(Math.abs(d))} points on the last test.` : `Down ${n0(Math.abs(d))} points on the last test.`),
  quickPlain: word => `That is ${word}.`,
};

/* ============================================================ Filipino */

const fil = {
  greeting: who => (who ? `Mahal na magulang o tagapag alaga ni ${who},` : 'Mahal na magulang o tagapag alaga,'),
  scored: (who, s, of, pct, title) =>
    `Nakasagot nang tama si ${who || 'ang inyong anak'} sa ${s} sa ${of} na tanong sa ${title}, o ${n0(pct)} bahagdan.`,
  howItReads: word => `Sa pagsusulit na ito, ${word} ito.`,
  versusClass: (mean, pct) => {
    const d = pct - mean;
    if (Math.abs(d) < 3) return `Ang karaniwang nakuha ng buong klase ay ${n0(mean)} bahagdan, kaya halos pareho lang ito sa klase.`;
    return d > 0
      ? `Ang karaniwang nakuha ng buong klase ay ${n0(mean)} bahagdan, kaya mas mataas ito nang ${n0(d)} puntos kaysa sa klase.`
      : `Ang karaniwang nakuha ng buong klase ay ${n0(mean)} bahagdan, kaya mas mababa ito nang ${n0(-d)} puntos kaysa sa klase.`;
  },
  movement: (delta, code) => {
    if (code === 'up') return `Kumpara sa nakaraang pagsusulit, mas mataas ito nang ${n0(Math.abs(delta))} puntos. Nakikita na ang bunga ng pag aaral sa bahay.`;
    if (code === 'down') return `Kumpara sa nakaraang pagsusulit, mas mababa ito nang ${n0(Math.abs(delta))} puntos, kaya makakatulong ang kaunti pang pagsasanay.`;
    return 'Kumpara sa nakaraang pagsusulit, halos pareho lang ito.';
  },
  firstTest: () => 'Ito ang unang pagsusulit na naitala, kaya wala pa itong maihahambing.',
  // The competency itself stays in the words of the curriculum, so it is set
  // down as its own sentence and the Filipino wraps around it.
  strongAt: (what, r, o) => `${sentence(what)} Kaya na niya ito, ${r} sa ${o} ang tama.`,
  needsWork: (what, r, o) => `${sentence(what)} Kailangan pa niya ng tulong dito, ${r} sa ${o} ang tama.`,
  practiseWith: (mat, what) => `${sentence(what)} Sanayin siya rito sa bahay gamit ang ${mat} para sa linggong iyon.`,
  practisePlain: what => `${sentence(what)} Sanayin siya rito sa bahay, ilang minuto bawat araw.`,
  keepGoing: () => 'Walang kailangang ituro muli mula sa pagsusulit na ito. Ipagpatuloy lamang ang pagbabasa at ang araw araw na pagsasanay.',
  unresolved: (n, of) => `May ${n} sa ${of} na sagot na hindi nabasa nang malinaw, kaya hindi ito binilang sa halip na hulaan.`,

  classMps: (mps, band) => `Ang mean percentage score ng klase ay ${n1(mps)}, na nangangahulugang ${lower(band)}.`,
  classPassing: (pass, n, fail) =>
    fail === 0
      ? `Lahat ng ${n} mag aaral ay umabot sa 75 bahagdan pataas.`
      : `${pass} sa ${n} mag aaral ang umabot sa 75 bahagdan pataas, kaya ${fail} ang hindi umabot.`,
  classUnresolved: (flags, papers) =>
    `May ${flags} sagot sa ${papers} papel na iniwang hindi malinaw sa halip na hulaan. Ayusin muna ang mga iyon bago pumirma.`,
  reteach: (what, mps, n) => `Ituro muli ang ${lower(what)} bilang una. ${mps} bahagdan lamang ang naabot ng klase dito at ${n} mag aaral ang bumaba sa 75 bahagdan.`,
  useMaterial: (mat, week) => `Saklaw na ito ng ${mat} para sa Linggo ${week}.`,
  allReached: () => 'Lahat ng naka mapang kasanayan ay umabot sa 75 bahagdan pataas.',
  rejectItems: items => `Hindi naibukod ng bilang ${list(items)} ang magagaling sa nahihirapan. Suriin ang susi bago ito gamitin muli.`,
  reviseItems: items => `Kailangang baguhin ang bilang ${list(items)}, masyadong madali, masyadong mahirap, o mahina sa pagbubukod.`,
  deadChoices: n => `May ${n} bilang na may pagpipiliang walang pumili. Walang silbi ang mga pagpipiliang iyon at maaaring isulat muli.`,

  quickFlagged: n => `May ${n} sagot na kailangan mo munang tingnan bago matapos ang papel na ito.`,
  quickMoved: d => (d > 0 ? `Mas mataas nang ${n0(Math.abs(d))} puntos kaysa sa nakaraan.` : `Mas mababa nang ${n0(Math.abs(d))} puntos kaysa sa nakaraan.`),
  quickPlain: word => `${cap(word)} ito.`,
};

/* ============================================================ small helpers */

function lower(s) {
  const t = String(s || '').trim();
  // Keep an acronym or a proper noun as written, lower only an ordinary
  // sentence start, so a competency reads naturally inside a sentence.
  if (/^[A-Z]{2,}/.test(t)) return t;
  return t.charAt(0).toLowerCase() + t.slice(1).replace(/\.$/, '');
}
/** The curriculum's own words, set down as a sentence of their own. */
function sentence(s) {
  const t = String(s || '').trim();
  if (!t) return '';
  const capped = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(capped) ? capped : capped + '.';
}
function cap(s) {
  const t = String(s || '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function list(items) {
  const v = items.map(String);
  if (v.length === 1) return v[0];
  if (v.length === 2) return `${v[0]} and ${v[1]}`;
  if (v.length > 8) return `${v.slice(0, 8).join(', ')} and ${v.length - 8} more`;
  return `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`;
}
