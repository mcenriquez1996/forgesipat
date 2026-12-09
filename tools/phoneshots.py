#!/usr/bin/env python3
"""
phoneshots.py

Draw answer sheets from the geometry and then photograph them the way a
teacher's phone would, so the scanner can be tested without waiting for five
hundred real pictures.

WHAT THIS IS FOR

The sheet now carries a machine readable code, and the scanner refuses a
paper whose code does not match the open test. That refusal is the only
thing standing between a teacher and a confidently wrong class set, so it
cannot be checked by looking at a preview. It has to be photographed and
read back.

A phone photograph is not a scan. It is held at an angle, so the paper is a
trapezium and not a rectangle. It is lit from one side. It is soft, because
the hand moved and the lens is small. It is JPEG, so every edge has ringing
around it. And it is taken from whatever distance frames the paper, which
means a quarter slip arrives at twice the resolution of a whole page. All
five are applied here.

WHAT IT IS NOT

It is not the corpus. Real paper, real ballpoint, real photocopiers and real
classroom light are the Gate milestone, and a green run here never stands in
for that. What this does prove is that the code is drawn where the geometry
says, survives a plausible photograph, and refuses the sheets it should.

    python tools/phoneshots.py           writes corpus/_phone/*.bin
    node tools/scan_check.mjs            reads them back through the pipeline
"""
import json, math, os, random, struct, subprocess, sys, zlib
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT = os.path.join(REPO, "corpus", "_phone")

# Every case is (name, paper, partitions, options, itemCount, how it is shot).
# The "shot" names a severity, not a one off: a run that only ever passes on
# the gentlest photograph has proved nothing about the hardest one.
SHOTS = {
    #        tilt  roll  blur  light  jpeg  long edge of the frame
    "flat":  (0.00, 0.0, 0.5, 0.06, 92, 1600),
    "easy":  (0.06, 1.5, 0.8, 0.14, 88, 1600),
    "hard":  (0.16, 4.0, 1.5, 0.28, 72, 1280),
    "worst": (0.26, 7.0, 2.2, 0.40, 58, 1024),
}

CASES = [
    ("a4-50-x1",      "a4",    1, 5, 50),
    ("short-40-x1",   "short", 1, 4, 40),
    ("long-100-x1",   "long",  1, 5, 100),
    ("short-30-x2",   "short", 2, 5, 30),
    ("a4-24-x2",      "a4",    2, 4, 24),
    ("short-20-x3",   "short", 3, 5, 20),
    ("short-12-x4",   "short", 4, 5, 12),
    ("a4-26-x4",      "a4",    4, 4, 26),
]


def seed_of(text):
    """A seed that is the same on every machine and in every process."""
    return zlib.crc32(text.encode('utf-8')) & 0xffffffff


def geometry(paper, partitions, options, items):
    """Ask the real module. Nothing here may recompute a coordinate."""
    js = (
        "import {layout} from './docs/js/sheet/geometry.js';"
        "process.stdout.write(JSON.stringify(layout(%s)));"
        % json.dumps({"itemCount": items, "paper": paper,
                      "options": options, "partitions": partitions})
    )
    r = subprocess.run(["node", "--input-type=module", "-e", js],
                       cwd=REPO, check=True, capture_output=True)
    return json.loads(r.stdout.decode("utf-8"))


def draw_slip(G, truth, dpi, ink=None):
    """One slip, flat on, at `dpi`. `ink` overrides the printed code cells."""
    mm = lambda v: v * dpi / 25.4
    W, H = int(round(mm(G["page"]["w"]))), int(round(mm(G["page"]["h"])))
    im = Image.new("L", (W, H), 247)        # paper is never pure white
    d = ImageDraw.Draw(im)

    for f in G["fiducials"]:
        s = f["size"]
        d.rectangle([mm(f["x"] - s / 2), mm(f["y"] - s / 2),
                     mm(f["x"] + s / 2), mm(f["y"] + s / 2)], fill=16)
        if f["hole"]:
            h = f["hole"]
            d.rectangle([mm(f["x"] - h / 2), mm(f["y"] - h / 2),
                         mm(f["x"] + h / 2), mm(f["y"] + h / 2)], fill=247)

    for t in G["timing"]:
        d.rectangle([mm(t["x"]), mm(t["y"] - t["h"] / 2),
                     mm(t["x"] + t["w"]), mm(t["y"] + t["h"] / 2)], fill=20)

    # The code. Drawn from the geometry's own cells, so a cell that moves in
    # the module moves in the photograph too.
    c = G["code"]
    bits = ink if ink is not None else [cell["bit"] for cell in G["codeCells"]]
    for cell, bit in zip(G["codeCells"], bits):
        if not bit:
            continue
        half = c["cell"] / 2
        d.rectangle([mm(cell["x"] - half), mm(cell["y"] - half),
                     mm(cell["x"] + half), mm(cell["y"] + half)], fill=14)

    def circle(cx, cy, r, outline=None, fill=None, width=1):
        d.ellipse([mm(cx - r), mm(cy - r), mm(cx + r), mm(cy + r)],
                  outline=outline, fill=fill, width=width)

    for b in G["bubbles"] + G["idBubbles"] + G["setBubbles"]:
        circle(b["x"], b["y"], b["r"], outline=95, width=max(1, int(dpi / 150)))

    for b in G["bubbles"]:
        if truth["answers"].get(str(b["item"])) == b["option"]:
            circle(b["x"] + random.uniform(-.22, .22), b["y"] + random.uniform(-.22, .22),
                   b["r"] * random.uniform(.78, .96), fill=random.randint(40, 92))

    for b in G["idBubbles"]:
        want = truth["studentNo"] // 10 if b["digit"] == "tens" else truth["studentNo"] % 10
        if b["value"] == want:
            circle(b["x"], b["y"], b["r"] * 0.88, fill=52)
    for b in G["setBubbles"]:
        if b["set"] == truth["set"]:
            circle(b["x"], b["y"], b["r"] * 0.88, fill=52)

    # the calibration bar, so the ruler check has something to measure
    r = G["ruler"]
    d.rectangle([mm(r["x"]), mm(r["y"]), mm(r["x"] + r["len"]), mm(r["y"] + 0.5)], fill=20)
    for i in range(0, int(r["len"] / r["step"]) + 1):
        d.rectangle([mm(r["x"] + i * r["step"]), mm(r["y"] - r["tick"]),
                     mm(r["x"] + i * r["step"] + 0.5), mm(r["y"])], fill=20)
    return im


def solve8(A, b):
    """Gaussian elimination, 8 by 8. Small enough to want no dependency."""
    n = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(M[r][col]))
        M[col], M[piv] = M[piv], M[col]
        p = M[col][col]
        for r in range(n):
            if r == col:
                continue
            f = M[r][col] / p
            for k in range(col, n + 1):
                M[r][k] -= f * M[col][k]
    return [M[i][n] / M[i][i] for i in range(n)]


def perspective_coeffs(dst_quad, src_quad):
    """PIL wants the map from OUTPUT back to INPUT."""
    A, b = [], []
    for (dx, dy), (sx, sy) in zip(dst_quad, src_quad):
        A.append([dx, dy, 1, 0, 0, 0, -dx * sx, -dy * sx]); b.append(sx)
        A.append([0, 0, 0, dx, dy, 1, -dx * sy, -dy * sy]); b.append(sy)
    return solve8(A, b)


def photograph(im, shot, rnd):
    """Hold it at an angle, light it from one side, and press the shutter."""
    tilt, roll, blur, light, quality, longEdge = shot
    W, H = im.size

    # pad, so a rotated corner never falls off the sensor
    pad = int(max(W, H) * 0.14)
    big = Image.new("L", (W + 2 * pad, H + 2 * pad), 236)
    big.paste(im, (pad, pad))
    W2, H2 = big.size

    # a trapezium, which is what a page looks like from a hand held phone
    t = tilt
    corners = [
        (pad + W * rnd.uniform(-.02, .02),          pad + H * (t * rnd.uniform(.5, 1.0))),
        (pad + W * (1 + rnd.uniform(-.02, .02)),    pad + H * (t * rnd.uniform(0, .4))),
        (pad + W * (1 - t * rnd.uniform(.3, .8)),   pad + H * (1 + rnd.uniform(-.02, .02))),
        (pad + W * (t * rnd.uniform(.3, .8)),       pad + H * (1 + rnd.uniform(-.02, .02))),
    ]
    src = [(pad, pad), (pad + W, pad), (pad + W, pad + H), (pad, pad + H)]
    big = big.transform((W2, H2), Image.PERSPECTIVE,
                        perspective_coeffs(corners, src),
                        resample=Image.BICUBIC, fillcolor=236)
    if roll:
        big = big.rotate(rnd.uniform(-roll, roll), resample=Image.BICUBIC, fillcolor=236)

    # frame it the way a phone does, long edge to the sensor
    scale = longEdge / max(big.size)
    big = big.resize((max(8, int(big.width * scale)), max(8, int(big.height * scale))),
                     Image.LANCZOS)

    big = big.filter(ImageFilter.GaussianBlur(blur))

    # one window, one side of the room, plus sensor noise
    import numpy as np
    W3, H3 = big.size
    a = np.asarray(big, dtype=np.float32)
    ax, ay = rnd.uniform(-1, 1), rnd.uniform(-1, 1)
    fx = (np.arange(W3, dtype=np.float32) / W3 - .5) * 2
    fy = (np.arange(H3, dtype=np.float32) / H3 - .5) * 2
    k = 1.0 - light * (0.5 + 0.5 * (ax * fx[None, :] + ay * fy[:, None]))
    noise = np.random.default_rng(rnd.randint(0, 1 << 30)).integers(-3, 4, a.shape)
    big = Image.fromarray(np.clip(a * k + noise, 0, 255).astype(np.uint8), "L")

    # JPEG, because that is what a camera hands over
    import io as _io
    buf = _io.BytesIO()
    big.convert("RGB").save(buf, "JPEG", quality=quality)
    buf.seek(0)
    return Image.open(buf).convert("RGB")


def write_raw(path, im):
    """Width, height, then RGBA, which is what an ImageData holds."""
    im = im.convert("RGBA")
    with open(path, "wb") as f:
        f.write(struct.pack("<II", im.width, im.height))
        f.write(im.tobytes())


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        os.remove(os.path.join(OUT, f))

    opts = ["A", "B", "C", "D", "E"]
    manifest = []
    made = 0

    # Seeded from the case name by CRC, never by hash(). Python randomises
    # hash() per process, so seeding from it made this harness give a
    # different answer on every run: the first two runs reported 46 answers
    # saved by the sheet code and then 0, from the same source, because the
    # photographs were not the same photographs. A gate that moves under you
    # is worse than no gate, since it teaches you to ignore it.
    for name, paper, parts, options, items in CASES:
        G = geometry(paper, parts, options, items)
        truth = {
            "studentNo": 14, "set": "A",
            "answers": {str(n): (None if n % 13 == 0 else opts[(n * 7 + 3) % options])
                        for n in range(1, items + 1)},
        }
        # a slip is photographed from closer, so it arrives sharper
        dpi = 200 if parts == 1 else 260

        for shot_name, shot in SHOTS.items():
            rnd = random.Random(seed_of(name + '/' + shot_name))
            random.seed(rnd.randint(0, 1 << 30))
            im = photograph(draw_slip(G, truth, dpi), shot, rnd)
            stem = f"{name}-{shot_name}"
            write_raw(os.path.join(OUT, stem + ".bin"), im)
            manifest.append({
                "file": stem + ".bin", "case": name, "shot": shot_name,
                "exam": {"itemCount": items, "paper": paper,
                         "options": options, "partitions": parts},
                "expect": "ok", "truth": truth,
                "px": [im.width, im.height],
            })
            made += 1

    # ---- the sheets that must be REFUSED ---------------------------------
    # Each one is a mistake a teacher can actually make in a classroom, and
    # each one used to be graded without a murmur.
    refusals = [
        ("wrong-items",  dict(paper="short", parts=1, options=5, items=30),
                         dict(itemCount=40, paper="short", options=5, partitions=1),
                         "a 30 item sheet scanned with a 40 item test open"),
        ("wrong-cut",    dict(paper="short", parts=2, options=5, items=20),
                         dict(itemCount=20, paper="short", options=5, partitions=1),
                         "a half slip scanned with the test set to whole pages"),
        ("wrong-choices", dict(paper="a4", parts=1, options=4, items=40),
                         dict(itemCount=40, paper="a4", options=5, partitions=1),
                         "an A to D sheet scanned with the test set to A to E"),
        ("wrong-paper",  dict(paper="long", parts=1, options=5, items=50),
                         dict(itemCount=50, paper="a4", options=5, partitions=1),
                         "a long bond sheet scanned with the test set to A4"),
    ]
    for stem, printed, exam, why in refusals:
        G = geometry(printed["paper"], printed["parts"], printed["options"], printed["items"])
        truth = {"studentNo": 14, "set": "A",
                 "answers": {str(n): opts[(n * 7 + 3) % printed["options"]]
                             for n in range(1, printed["items"] + 1)}}
        rnd = random.Random(seed_of(stem))
        random.seed(rnd.randint(0, 1 << 30))
        im = photograph(draw_slip(G, truth, 200), SHOTS["easy"], rnd)
        write_raw(os.path.join(OUT, stem + ".bin"), im)
        manifest.append({"file": stem + ".bin", "case": stem, "shot": "easy",
                         "exam": exam, "expect": "refuse", "why": why,
                         "px": [im.width, im.height]})
        made += 1

    # A sheet whose code has been damaged. The reader must say so rather than
    # read the rest of the mark and hope.
    G = geometry("short", 1, 5, 40)
    truth = {"studentNo": 14, "set": "A",
             "answers": {str(n): opts[(n * 7 + 3) % 5] for n in range(1, 41)}}
    damaged = [cell["bit"] for cell in G["codeCells"]]
    damaged[7] ^= 1
    rnd = random.Random(seed_of('damaged-code')); random.seed(seed_of('damaged-ink'))
    im = photograph(draw_slip(G, truth, 200, ink=damaged), SHOTS["easy"], rnd)
    write_raw(os.path.join(OUT, "damaged-code.bin"), im)
    manifest.append({"file": "damaged-code.bin", "case": "damaged-code", "shot": "easy",
                     "exam": {"itemCount": 40, "paper": "short", "options": 5, "partitions": 1},
                     "expect": "refuse", "why": "one cell of the code flipped by a smudge",
                     "px": [im.width, im.height]})
    made += 1

    json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
    print(f"wrote {made} photographs to {OUT}")
    print(f"  {len(CASES)} sheets at {len(SHOTS)} severities, "
          f"{len(refusals) + 1} that must be refused")
    return 0


if __name__ == "__main__":
    sys.exit(main())
