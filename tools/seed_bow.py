#!/usr/bin/env python3
"""
seed_bow.py

One way snapshot of the verified Third Term BOW competency spine into the
app's own data folder.

ISOLATION RULE. This script READS a source file and WRITES only inside this
repository. It never writes to, moves or renames anything in the LAS tree.
Run it by hand when the spine changes. The app has no live link to the
source and never reaches outside its own folder at runtime.

Usage
    python tools/seed_bow.py "<path to Third-Term-BOW-verified-scope.json>"
    EDUFORGE_BOW_SOURCE=<path> python tools/seed_bow.py

The source lives outside this repository, in whichever folder holds the
material library. Its path is given on the command line or in the
environment, never written down here: this repository is public, and where
somebody keeps their own files is nobody else's business.
"""

import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT = os.path.join(REPO, "docs", "data", "bow-t3.json")

DEFAULT_SOURCE = os.environ.get("EDUFORGE_BOW_SOURCE", "")

GRADE_NUM = re.compile(r"(\d+)")
FIRST_NUM = re.compile(r"(\d+)")


def week_start(week):
    """Weeks are mostly "4" but some are ranges such as "2 to 4"."""
    m = FIRST_NUM.search(str(week))
    return int(m.group(1)) if m else 0


def slug(grade_num, week, index):
    return f"G{grade_num}-T3-W{week_start(week):02d}-{index + 1}"


def convert(src):
    out = {
        "generated": date.today().isoformat(),
        "term": 3,
        "note": "One way snapshot. Edit the source, then re-run tools/seed_bow.py.",
        "source_verification": src.get("verification", ""),
        "grades": [],
    }
    for g in src.get("grades", []):
        m = GRADE_NUM.search(g.get("grade", ""))
        if not m:
            continue
        gnum = int(m.group(1))
        weeks = []
        for w in g.get("weeks", []):
            comps = []
            for i, text in enumerate(w.get("competencies", [])):
                comps.append({
                    "code": slug(gnum, w.get("week", 0), i),
                    "text": text.strip(),
                })
            raw_week = w.get("week", 0)
            weeks.append({
                "week": week_start(raw_week),
                "weekLabel": str(raw_week),
                "strand": w.get("strand", ""),
                "topic": w.get("topic", ""),
                "competencies": comps,
            })
        out["grades"].append({
            "grade": gnum,
            "label": g.get("grade", f"Grade {gnum}"),
            "contentStandard": g.get("thirdTermContentStandard", []),
            "performanceStandard": g.get("thirdTermPerformanceStandard", []),
            "weeks": weeks,
        })
    out["grades"].sort(key=lambda x: x["grade"])
    return out


def main():
    source = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SOURCE
    if not os.path.isfile(source):
        print(f"Source not found.\n  {source}\n"
              f"Pass the path as an argument.", file=sys.stderr)
        return 2

    with open(source, "r", encoding="utf-8") as fh:
        src = json.load(fh)

    data = convert(src)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)

    total = sum(len(w["competencies"]) for g in data["grades"] for w in g["weeks"])
    print(f"Wrote {OUT}")
    print(f"  grades {len(data['grades'])}, "
          f"weeks {sum(len(g['weeks']) for g in data['grades'])}, "
          f"competencies {total}")
    print("  the source was not modified")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
