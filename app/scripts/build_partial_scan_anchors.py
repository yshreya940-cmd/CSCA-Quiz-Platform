#!/usr/bin/env python3
"""Reproduce visually checked anchors in two partially native source PDFs.

Only original source geometry is emitted. This does not transcribe questions,
perform OCR, or modify the shared question-boundaries.json. The output can be
reviewed and merged by the extraction owner. PDF coordinates are points with
top-left origin; pages are one-based.
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "tmp/question-extraction"
DESTINATION = CACHE / "partial-scan-anchors.json"

# All 48 labels were checked in the rendered Chinese January source. Some
# source text runs combine labels with nearby formula characters (36 -> 363,
# 40 -> 40 2 2, 44 -> 4416); unrelated answer values such as "40 牛" are never
# used as headings. Coordinates include the first stem line above a separately
# typeset label, keeping superscripts in that first line.
JANUARY_PHYSICS = {
    1: [(1, 90.2), (2, 151.8), (3, 214.2), (4, 276.6), (5, 339.1),
        (6, 401.4), (7, 495.0), (8, 651.0)],
    2: [(9, 73.8), (10, 307.8), (11, 354.6), (12, 417.1), (13, 666.6)],
    3: [(14, 73.8), (15, 245.4), (16, 307.8), (17, 385.8),
        (18, 447.3), (19, 635.4), (20, 697.8)],
    4: [(21, 73.8), (22, 136.2), (23, 323.4), (24, 401.4),
        (25, 588.6), (26, 651.0), (27, 713.4)],
    5: [(28, 73.8), (29, 120.6), (30, 370.2), (31, 619.8), (32, 713.4)],
    6: [(33, 89.4), (34, 370.2)],
    7: [(35, 73.8), (36, 307.8), (37, 510.6)],
    8: [(38, 73.8), (39, 136.2), (40, 214.2), (41, 463.8),
        (42, 557.4), (43, 744.6)],
    9: [(44, 339.1), (45, 417.1)],
    10: [(46, 73.8), (47, 323.4), (48, 635.4)],
}


def build_anchors():
    january = {}
    for page, entries in JANUARY_PHYSICS.items():
        for number, top in entries:
            january[str(number)] = {
                "page": page,
                "bbox": [90.0, top, 511.3, top + 16.0],
                "method": "visually-checked-printed-label-and-first-stem-line",
            }
    assert set(january) == {str(n) for n in range(1, 49)}

    # Physical order is p9 Q43, Q44, Q48, Q45, followed by p10 Q46, Q47.
    # Q46's heading overlaps the original source watermark. Preserve the
    # source, rather than dropping its heading at the usual y=32 body margin.
    april = {
        "45": {"page": 9, "bbox": [54.0, 539.5, 567.0, 550.0],
               "method": "visually-checked-pasted-source-label"},
        "46": {"page": 10, "bbox": [41.0, 24.0, 574.0, 33.0],
               "method": "visually-checked-pasted-source-label"},
        "47": {"page": 10, "bbox": [41.0, 188.0, 574.0, 197.0],
               "method": "visually-checked-pasted-source-label"},
    }
    return {
        "2026-01-physics-paper-2": january,
        "2026-04-chemistry-paper-2": april,
    }


def write_qa(variant_id, anchors):
    layout = json.loads((CACHE / "page-layouts" / f"{variant_id}.json").read_text())
    pages = {p["page"]: p for p in layout["pages"]}
    columns = 4
    tile_width, tile_height = 500, 125
    rows = (len(anchors) + columns - 1) // columns
    sheet = Image.new("RGB", (columns * tile_width, rows * tile_height), "#e2e8f0")
    draw = ImageDraw.Draw(sheet)
    for index, (number, anchor) in enumerate(anchors.items()):
        page = pages[anchor["page"]]
        with Image.open(CACHE / "page-renders" / variant_id / f"page-{anchor['page']:02}.png") as source:
            sx, sy = source.width / page["width"], source.height / page["height"]
            top = anchor["bbox"][1]
            # A larger first-line preview lets reviewers distinguish a printed
            # label from a numeric answer and inspect any initial superscript.
            preview = source.convert("RGB").crop((
                round(max(0, anchor["bbox"][0] - 4) * sx),
                round(max(0, top - 4) * sy),
                round(min(page["width"], anchor["bbox"][2] + 3) * sx),
                round(min(page["height"], top + 39) * sy),
            ))
            preview.thumbnail((tile_width - 8, tile_height - 25))
        x, y = index % columns * tile_width, index // columns * tile_height
        draw.text((x + 4, y + 4), f"Printed Q{number} / p{anchor['page']} / y={top}", fill="black")
        sheet.paste(preview, (x + 4, y + 24))
    path = CACHE / f"{variant_id}-partial-anchor-qa.jpg"
    sheet.save(path, quality=94)
    return path


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    output = build_anchors()
    DESTINATION.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n")
    for variant_id, anchors in output.items():
        qa = write_qa(variant_id, anchors)
        print(f"{variant_id}: {len(anchors)} anchors; QA {qa}")
    print(f"Proposed metadata: {DESTINATION}")
    print("Shared question-boundaries.json was not modified.")


if __name__ == "__main__":
    main()
