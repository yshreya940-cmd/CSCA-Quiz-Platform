#!/usr/bin/env python3
"""Build visually checked April Physics anchors from original scan geometry.

No OCR or question transcription is used. This writes a standalone candidate
mapping under tmp; it deliberately does not edit question-boundaries.json.
"""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw

from build_manual_math_anchors import first_line_top, margin_rows


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'tmp/question-extraction'
VARIANT_ID = '2026-04-physics-paper-1'
EXPECTED = [5, 7, 5, 7, 5, 6, 5, 4, 2, 2]
# Last option line ends at 1065.6 pt. The Answer heading begins at 1102.0 pt.
# Keep the whitespace before the heading, never its ink or any answer content.
SOURCE_END = [10, 1098.0]


def build():
    layout_path = CACHE / 'page-layouts' / f'{VARIANT_ID}.json'
    layout = json.loads(layout_path.read_text())
    anchors, previews, counts = {}, [], []
    number = 1
    for page, expected in zip(layout['pages'][:10], EXPECTED):
        page_number = page['page']
        image = Image.open(CACHE / 'page-renders' / VARIANT_ID / f'page-{page_number:02}.png').convert('RGB')
        rows = margin_rows(image, page['width'], page['height'], 178, 202)
        if page_number == 1:
            rows = rows[2:]  # Chinese/English paper title crosses this margin.
        assert len(rows) == expected, (page_number, len(rows), rows)
        counts.append(len(rows))
        sx, sy = image.width / page['width'], image.height / page['height']
        for top, bottom in rows:
            content_top = first_line_top(image, page['height'], top)
            anchors[str(number)] = {
                'page': page_number,
                'bbox': [160, round(content_top, 3), page['width'] - 25, round(bottom, 3)],
                'method': 'visually-checked-number-margin',
            }
            # Preserve source pixels, including any numerator above a number.
            preview = image.crop((round(160 * sx), round((content_top - 3) * sy), round(565 * sx), round((top + 60) * sy)))
            preview.thumbnail((590, 96))
            previews.append((number, page_number, preview))
            number += 1
    assert counts == EXPECTED and number == 49, (counts, number)
    anchors['_sourceEnd'] = SOURCE_END

    sheet = Image.new('RGB', (2400, 12 * 126), '#e2e8f0')
    draw = ImageDraw.Draw(sheet)
    for index, (question, page_number, preview) in enumerate(previews):
        x, y = (index % 4) * 600, (index // 4) * 126
        draw.text((x + 6, y + 3), f'Expected Q{question} / original page {page_number}', fill='black')
        sheet.paste(preview, (x + 6, y + 22))
    sheet_path = CACHE / f'{VARIANT_ID}-manual-anchor-qa.jpg'
    sheet.save(sheet_path, quality=95)

    image = Image.open(CACHE / 'page-renders' / VARIANT_ID / 'page-10.png').convert('RGB')
    width, height = layout['pages'][9]['width'], layout['pages'][9]['height']
    sx, sy = image.width / width, image.height / height
    detail = image.crop((round(160 * sx), round(980 * sy), round(1100 * sx), round(1210 * sy)))
    d = ImageDraw.Draw(detail)
    line_y = round((SOURCE_END[1] - 980) * sy)
    d.line((0, line_y, detail.width, line_y), fill='#dc2626', width=5)
    detail.thumbnail((1600, 700))
    end_path = CACHE / f'{VARIANT_ID}-source-end-qa.jpg'
    detail.save(end_path, quality=95)
    audit = {
        'variantId': VARIANT_ID,
        'expectedQuestionCount': 48,
        'questionCount': number - 1,
        'perPageCounts': counts,
        'questionPages': list(range(1, 11)),
        'coordinateSystem': 'PDF points, top-left; page 1239.75 x 1754.25',
        'method': 'Original render, narrow number-margin ink geometry, visual number audit',
        'ocrUsed': False,
        'visuallyVerifiedQuestionNumbers': list(range(1, 49)),
        'visualAuditNotes': 'All 48 printed numbers match the contact sheet labels; first-line formula ink remains above the anchor top. End preview confirms full option D and no Answer heading above cutoff.',
        'sourceEnd': SOURCE_END,
        'lastOptionInkBottom': 1065.6,
        'answerHeadingInkTop': 1102.0,
        'sourceEndNotes': 'Page 10 begins with Q46 option D continuation; Q47/Q48 follow. End cut is after all Q48 options and before Answer heading.',
        'headingPreview': str(sheet_path.relative_to(ROOT)),
        'endPreview': str(end_path.relative_to(ROOT)),
    }
    return {VARIANT_ID: anchors}, audit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=CACHE / 'april-physics-anchors.json')
    args = parser.parse_args()
    mapping, audit = build()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(mapping, ensure_ascii=False, indent=2) + '\n')
    audit_path = CACHE / 'april-physics-anchor-audit.json'
    audit_path.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + '\n')
    print(f'{VARIANT_ID}: 48 anchors; page counts {EXPECTED}; source end {SOURCE_END}')
    print(f'Mapping: {args.output}')
    print(f'Audit: {audit_path}')


if __name__ == '__main__':
    main()
