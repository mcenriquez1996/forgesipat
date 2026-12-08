# EduForge Check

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
node tools/swgen.mjs          refresh the offline cache list
node tools/gate.mjs           the accuracy gate
```

---

## Layout

```
docs/                 the app, and the GitHub Pages root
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
    pipeline.js       the whole read, about 70 ms
  data/bow-t3.json    competency spine, a copied snapshot
tools/                development only, never shipped
corpus/               the accuracy gate's sheets and hand keyed truth
docs-project/         research, scope and build plan
```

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
- **A QR** carrying the form, paper, item count and geometry version. A sheet whose QR
  does not match the open exam is refused rather than read against the wrong grid.
- **A 50 mm calibration bar** at the foot. Printed at Fit to page instead of Actual size,
  it reads short, which is the number one user error in this category.
- **Exact item count.** A 60 item exam prints items 1 to 60, not a padded form.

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
| Capture | camera loop, batch import, QR match, tap correct | |
| Paperwork | MPS, item analysis, competencies, PDFs, Excel | |
| Ship | manifest, service worker, backup, licence | |

The Gate milestone does not end on a date. It ends when the numbers hold.

---

## The next concrete thing

Print the sheet on the worst photocopier you can reach. Fill it in ten ways including
badly. Photograph it in bad light with a mid range phone. Put the images in
`corpus/images/` and the hand keyed truth in `corpus/truth/`.

Those photographs become the accuracy gate, and the accuracy gate is the product.
