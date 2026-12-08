# The accuracy gate corpus

This folder is the product. Everything else is delivery.

`tools/gate.mjs` reads every image in `images/`, finds the matching hand keyed
truth in `truth/`, runs the vision engine, and fails the build on a regression.

## What to collect

Five hundred images. One hundred filled sheets, photographed five ways each.

Fill them **badly on purpose**. The corpus is worthless if every sheet is neat.

- clean, confident shading
- faint shading, barely there
- heavy shading that spills outside the circle
- erased and re-marked
- two options marked on one item
- half shaded, a tick instead of a fill, a cross instead of a fill
- ballpoint over pencil
- a stray mark in the margin
- a blank sheet, every item empty
- a sheet filled right to the last item

Photograph each one five ways.

- bright, flat, straight on
- dim indoor light
- tilted twenty to thirty degrees
- folded or curled, as a paper lives in a bag
- upside down, which the orientation marker must resolve

At least a third of the sheets should be **photocopies of photocopies**, because that
is what a public school classroom actually hands out.

## Truth file format

`truth/<same base name as the image>.json`

```json
{
  "itemCount": 50,
  "paper": "a4",
  "note": "faint pencil, photocopied twice",
  "answers": { "1": "A", "2": "C", "3": null, "4": "B" }
}
```

`null` means the learner genuinely left the item blank. Key every item, not only the
interesting ones. An item that is deliberately ambiguous, such as two marks, should be
keyed to what a teacher would rule, and the engine is expected to **flag** it rather
than match it. A flag is never counted as an error.

## The gate

| | |
|---|---|
| correct per asserted bubble | 99.5 percent or better, negotiable |
| **silent errors** | **zero, not negotiable** |
| sheets that fail to read at all | under 2 percent |

Tune thresholds in `docs/js/vision/classify.js` and the sheet in
`docs/js/sheet/geometry.js` until both hold. Do not tune by loosening the gate.

## Size

Five hundred JPEGs at roughly 200 KB is about 100 MB, which a normal repository
carries. If it grows past that, move it to Git LFS or a second repository and have
the workflow fetch it.
