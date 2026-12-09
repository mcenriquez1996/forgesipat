# ForgeSipat

**Every mark. Every learner. Every progress.**
by EduForge PH

An offline bubble sheet checker and instructional design tool for Philippine teachers.
Scan an answer sheet with a phone camera, get the score, the DepEd MPS, item analysis
and the least mastered competencies, then open straight onto the material that reteaches them.

A Progressive Web App. No install, no APK, no store. It runs in the browser, works
offline after the first load, and installs to the home screen.

**Status.** Scaffold. Milestone Paper is wired, the accuracy gate has no corpus yet,
and nothing here should be put in front of a teacher until it does.

---

## The one rule

**A silently wrong grade is the only unrecoverable failure in this product.**

A teacher who finds one wrong score uninstalls and tells the staff room. So the engine
never guesses. A bubble it cannot read confidently is flagged and handed back to the
human, every time. `tools/gate.mjs` enforces this and blocks the build.

| | |
|---|---|
| correct per asserted bubble | 99.5 percent or better, negotiable |
| **silent errors** | **zero, not negotiable** |

A bubble read wrong and *flagged* is not an error. It is the design working.

---

## Isolation

This project is solo and self contained. It **does not touch the LAS production tree**.
Nothing under `Desktop\LAS` is read at runtime, written to, moved or renamed by anything
in this repository, at any phase.

Content arrives by one way snapshot. `tools/seed_bow.py` reads the verified BOW scope
file once and writes `docs/data/bow-t3.json` inside this repository. The source stays
where it is, unchanged and unaware. Nothing here has a write path back into it.

---

## Running it

No build step. Vanilla ES modules, served straight from `docs/`.

```
npx serve docs
```

Then open the printed address. Modules need a real origin, so `file://` will not work.

- `/` prints an answer sheet at any item count on A4, short or long bond
- `/dev/harness.html` loads a photograph and runs the whole pipeline over it

Checks.

```
node tools/geomcheck.mjs      geometry self check, runs first in CI
node tools/overviewcheck.mjs  overview.html imports the geometry and keeps no copy
node tools/swgen.mjs          refresh the offline cache list
node tools/gate.mjs           the accuracy gate
node tools/analysis_check.mjs every reported number against hand arithmetic
node tools/progress_check.mjs the tracker, the feedback and the three reports
node tools/export_check.mjs   opens the built .xlsx and .pdf and reads them back

python tools/phoneshots.py    draw sheets, then photograph them the way a phone would
node tools/scan_check.mjs     read those photographs back through the real pipeline
```

`export_check.mjs --write <dir>` also drops a sample workbook and the five documents in
that folder, which is the quickest way to look at a layout change.

---

## Layout

```
docs/                 the app, and the GitHub Pages root
  index.html          markup only, five screens, no logic
  js/app/
    main.js           the screens, the camera, and the wiring between them
    store.js          everything remembered, and the only place that writes it
    analysis.js       scores, MPS, mastery, item analysis, competency rollup
    progress.js       one learner, and the class, across every test
    feedback.js       the sentences, written from the figures, English or Filipino
    reports.js        the parent report, the item analysis, the test report
    exports.js        the six sheet workbook and the three PDF documents
    xlsx.js           a real Excel file, OOXML parts in a hand written zip
    pdf.js            a real PDF, base 14 fonts, text that can still be selected
  js/sheet/
    geometry.js       THE SINGLE SOURCE OF TRUTH for every coordinate
    render.js         draws the printable sheet from it
  js/vision/
    grayscale.js      luma, and the downscale for detection
    threshold.js      integral image adaptive threshold
    blobs.js          two pass connected components, union find
    fiducials.js      find four corner squares, resolve orientation
    homography.js     four point projective solve, eight by eight
    timing.js         per row correction from the left edge marks
    sample.js         fill ratio at FULL resolution
    classify.js       two thresholds, flag the middle band
    pipeline.js       the whole read, start to finish
  data/bow-t3.json    competency spine, a one way snapshot
  data/library.json   what has been written, by grade and week, titles only
  sheet/code.js       what the printed code carries, and how it reads back
  vision/code.js      reading that code off the paper, and refusing a stranger
tools/                development only, never shipped
corpus/               the accuracy gate's sheets and hand keyed truth
```

The scope, the market research and the build plan are deliberately not in this
repository. They hold pricing and competitor work, and this repository is public.

### Why `geometry.js` matters more than anything else here

The printer draws from it. The scanner samples from it. If those two ever disagree the
product is silently wrong and no amount of good computer vision saves it. So they are
not two files, and `tools/geomcheck.mjs` runs before everything else in CI.

---

## The sheet

Accuracy is a paper design problem far more than a computer vision problem.

- **Four corner squares**, 10 mm, inset 8 mm. The top left one carries a 4 mm white hole,
  which is what resolves all four rotations, so an upside down paper reads correctly.
- **Timing marks** down the left edge, one per answer row, so a curved, folded or
  photocopied sheet is corrected row by row after the global warp.
- **A printed code**, twenty six cells carrying the item count, choice count, paper, cut and
  geometry version. It is read through the same four point solve that found the paper and the same
  sampling the bubbles use, so there is no decoder and no library. A sheet whose code does not
  match the open test is refused, and the teacher is told what the paper actually is rather than
  only that it is wrong. This is the gate that stops the app reading one test against another
  test's grid, and `tools/scan_check.mjs` measures what it is worth on every build.
- **A 50 mm calibration bar** at the foot. Printed at Fit to page instead of Actual size,
  it reads short, which is the number one user error in this category.
- **Exact item count.** A 60 item exam prints items 1 to 60, not a padded form.
- **Auto fit.** There is no table of fixed forms. The columns, the row pitch, the choice
  pitch and the bubble diameter are solved against the paper in hand, maximising the
  bubble a learner has to hit and the camera has to resolve, then using the page evenly.
  A 25 item quiz on short bond draws 2 columns of 13 rows at 4.59 mm, where the old f30
  form gave it 15 rows at 4.4 mm with two slots empty.
- **Sheets from one page.** A page prints as one sheet, or is cut into two, three or
  four, which for a twenty item quiz is the difference between forty sheets of bond and
  ten. Two and three stack, since cutting straight across is the cut a Philippine
  classroom already makes and already names, one half crosswise; four goes to quarters.
  Each slip is a WHOLE answer sheet with its own four corner markers, its own header and
  its own ruler, so the teacher cuts, hands them out, and the camera is handed a sheet
  that never has to know it had neighbours. The margins, the markers and the header step
  down with the slip, in three sizes; below the largest the logo is dropped, and on a
  quarter slip the set bubbles are dropped too, because a row of bubbles printed off the
  edge of the paper is worse than a feature the teacher does without.
- **A capacity that is stated, not discovered.** Each paper holds a different number of
  items at each choice count and each cut, and the designer prints that number before the
  print dialog. Over it, the refusal names the cheapest fixes in the order of what they
  cost, instead of saying only that it will not fit.

Items one slip holds at A to E, and at A to D in brackets where it differs.

| Paper | 1 a page | 2 a page | 3 a page | 4 a page |
|---|---|---|---|---|
| A4 | 93 (100) | 39 (52) | 28 | 15 (30) |
| Short bond, 8.5 by 11 | 84 (100) | 44 | 24 | 13 (26) |
| Long bond, 8.5 by 13 | 100 | 60 | 32 | 18 (36) |

100 is the most a sheet carries, because the student number is two bubbled digits.
On a short bond, three bands hold fewer items than quarters do, which looks wrong and
is not: a third of that page is 93 mm tall where a quarter of it is 139.5 mm, and
height is what runs out first. The refusal names the tighter cut when a teacher hits
that, because it is both the fix and the cheaper one.

---

## Vision, in one table

No OpenCV, no wasm, no library. Detection runs on a downscaled copy, sampling always
reads the original pixels. That is the whole performance trick.

| Stage | Method |
|---|---|
| Downscale | box filter to 800 px wide, detection only |
| Grayscale | Rec. 601 luma, integer weights |
| Threshold | integral image, local mean minus delta |
| Blobs | two pass connected components, union find |
| Fiducials | square and solid filter, then geometric corners, hole resolves rotation |
| Homography | four point DLT, Gaussian elimination on eight by eight |
| Timing | per row vertical refinement |
| Sample | ink disc against a paper ring, at full resolution |
| Classify | two thresholds, flag the middle |

Measured end to end on a 3.9 megapixel synthetic sheet in a desktop browser, **370 to 475 ms**,
all four rotations, 50 of 50 correct with zero silent errors. Not yet measured on a phone.

---

## Milestones

| | | |
|---|---|---|
| Paper | sheet and engine, nothing else | **scaffolded** |
| Gate | 500 abused sheets, hand keyed, wired into CI | next |
| Shell | IndexedDB, classes, exams, keys, regrade | |
| Capture | camera loop, batch import, sheet code match, tap correct | |
| Paperwork | MPS, item analysis, competencies, PDFs, Excel | |
| Ship | manifest, service worker, backup, licence | |

The Gate milestone does not end on a date. It ends when the numbers hold.

---

## The next concrete thing

Print the sheet on the worst photocopier you can reach. Fill it in ten ways including
badly. Photograph it in bad light with a mid range phone. Put the images in
`corpus/images/` and the hand keyed truth in `corpus/truth/`.

Those photographs become the accuracy gate, and the accuracy gate is the product.

---

## Licence

PolyForm Noncommercial 1.0.0. The full text is in [LICENSE](LICENSE).

In plain words. Teachers, schools, universities, government offices, charities and
anyone studying or experimenting may use this, change it and pass it on, free, with
no permission needed and no time limit. Selling it, or building a paid product or
service on it, is not permitted without a separate licence from EduForge PH.

That second sentence is the only reason this licence is here. The code is a client
side web app, so anyone can already read it in a browser. The licence does not hide
anything. It says what somebody may do with what they can plainly see.

Nothing here limits what EduForge PH may do with its own work, including selling it
or licensing it to others on different terms.
