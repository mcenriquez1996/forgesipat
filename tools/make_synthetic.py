#!/usr/bin/env python3
"""
make_synthetic.py

Draw a synthetic answer sheet straight from the geometry and key it, so the
engine can be regression tested without waiting for the real photographs.

This is a BASELINE, not the corpus. It proves the pipeline is wired and
catches regressions. It cannot tell you anything about real paper, real
pencil, real photocopiers or real classroom light, which is what the Gate
milestone is for. Never let a green run here stand in for that.

    node  -e "...dump geometry..."      # done automatically below
    python tools/make_synthetic.py
"""
import json, os, random, subprocess, sys
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
ITEMS, PAPER, DPI, SEED = 50, "a4", 200, 7


def dump_geometry():
    out = os.path.join(REPO, "corpus", "_geo.json")
    js = ("import {layout} from './docs/js/sheet/geometry.js';import fs from 'node:fs';"
          f"fs.writeFileSync({json.dumps(out)},JSON.stringify(layout({{itemCount:{ITEMS},paper:'{PAPER}'}})));")
    subprocess.run(["node", "--input-type=module", "-e", js], cwd=REPO, check=True)
    return json.load(open(out, encoding="utf-8"))


def main():
    random.seed(SEED)
    G = dump_geometry()
    mm = lambda v: v * DPI / 25.4
    W, H = int(mm(G["page"]["w"])), int(mm(G["page"]["h"]))
    im = Image.new("L", (W, H), 248)          # paper is never pure white
    d = ImageDraw.Draw(im)

    for f in G["fiducials"]:
        s = f["size"]
        d.rectangle([mm(f["x"]-s/2), mm(f["y"]-s/2), mm(f["x"]+s/2), mm(f["y"]+s/2)], fill=18)
        if f["hole"]:
            h = f["hole"]
            d.rectangle([mm(f["x"]-h/2), mm(f["y"]-h/2), mm(f["x"]+h/2), mm(f["y"]+h/2)], fill=248)

    for t in G["timing"]:
        d.rectangle([mm(t["x"]), mm(t["y"]-t["h"]/2), mm(t["x"]+t["w"]), mm(t["y"]+t["h"]/2)], fill=22)

    # The sheet's own code. Without it the scanner refuses this sheet, and
    # rightly: a paper that does not say which test it belongs to is a paper
    # that can be graded against any of them.
    half = G["code"]["cell"] / 2
    for cell in G["codeCells"]:
        if not cell["bit"]:
            continue
        d.rectangle([mm(cell["x"]-half), mm(cell["y"]-half),
                     mm(cell["x"]+half), mm(cell["y"]+half)], fill=14)

    def circle(cx, cy, r, outline=None, fill=None, width=1):
        d.ellipse([mm(cx-r), mm(cy-r), mm(cx+r), mm(cy+r)], outline=outline, fill=fill, width=width)

    for b in G["bubbles"] + G["idBubbles"] + G["setBubbles"]:
        circle(b["x"], b["y"], b["r"], outline=90, width=2)

    opts = ["A", "B", "C", "D", "E"]
    truth = {str(n): (None if n % 13 == 0 else opts[(n*7+3) % 5]) for n in range(1, ITEMS+1)}
    for b in G["bubbles"]:
        if truth[str(b["item"])] == b["option"]:
            circle(b["x"]+random.uniform(-.25, .25), b["y"]+random.uniform(-.25, .25),
                   b["r"]*random.uniform(.78, .97), fill=random.randint(40, 95))

    for b in G["idBubbles"]:
        if (b["digit"] == "tens" and b["value"] == 1) or (b["digit"] == "units" and b["value"] == 4):
            circle(b["x"], b["y"], b["r"]*0.88, fill=55)
    for b in G["setBubbles"]:
        if b["set"] == "A":
            circle(b["x"], b["y"], b["r"]*0.88, fill=55)

    im = im.filter(ImageFilter.GaussianBlur(0.7))
    px = im.load()
    for y in range(H):
        gy = 1.0 - 0.10*((y/H)**1.2)
        for x in range(W):
            px[x, y] = max(0, min(255, int(px[x, y]*(gy - 0.16*((x/W)**1.4)) + random.randint(-4, 4))))

    for sub in ("images", "truth"):
        os.makedirs(os.path.join(REPO, "corpus", sub), exist_ok=True)
    img_p = os.path.join(REPO, "corpus", "images", "synthetic-50-clean.jpg")
    im.convert("RGB").save(img_p, quality=88)
    json.dump({"itemCount": ITEMS, "paper": PAPER, "studentNo": 14, "set": "A",
               "note": "SYNTHETIC, drawn from the geometry rather than photographed. "
                       "A regression baseline only. It does not substitute for the real corpus.",
               "answers": truth},
              open(os.path.join(REPO, "corpus", "truth", "synthetic-50-clean.json"), "w"), indent=1)
    print(f"wrote {img_p}  {im.size}  {os.path.getsize(img_p)//1024} KB")
    print(f"  {ITEMS} items, {sum(1 for v in truth.values() if v is None)} deliberately blank")
    return 0


if __name__ == "__main__":
    sys.exit(main())
