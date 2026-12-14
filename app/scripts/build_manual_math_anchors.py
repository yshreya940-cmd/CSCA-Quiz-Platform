#!/usr/bin/env python3
"""Reproduce visually checked question boundaries for the March maths scans.

This is image geometry, not a transcript: only original source crops are used.
The narrow left-number margin was checked against the rendered source pages.
Explicit exceptions skip same-margin option rows and account for pasted blocks.
"""
import json
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'tmp/question-extraction'
EXPECTED = [5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 1]


def margin_rows(image, width, height, left=132, right=158):
    sx, sy = image.width / width, image.height / height
    band = image.convert('L').crop((round(left * sx), 0, round(right * sx), image.height))
    mask = band.point(lambda value: 255 if value < 145 else 0)
    pixels = mask.load()
    rows = [y for y in range(mask.height) if sum(bool(pixels[x, y]) for x in range(mask.width)) > 2]
    spans = []
    for y in rows:
        if not spans or y - spans[-1][1] > 5:
            spans.append([y, y])
        else:
            spans[-1][1] = y
    return [[a / sy, b / sy] for a, b in spans if b - a > 10]


def first_line_top(image, height, number_top):
    """Include numerator/superscript ink above the printed question number."""
    sy = image.height / height
    low = max(0, round((number_top - 35) * sy))
    high = min(image.height, round((number_top + 30) * sy))
    band = image.convert('L').crop((0, low, image.width, high))
    binary = band.point(lambda value: 255 if value < 145 else 0)
    pixels = binary.load()
    rows = [y + low for y in range(binary.height) if sum(bool(pixels[x, y]) for x in range(binary.width)) > 2]
    groups = []
    for y in rows:
        if not groups or y - groups[-1][1] > round(4 * sy):
            groups.append([y, y])
        else:
            groups[-1][1] = y
    centre = (number_top + 6) * sy
    group = next((g for g in groups if g[0] <= centre <= g[1]), None)
    assert group, (number_top, groups)
    return max(0, group[0] / sy - 2)


def april_mathematics(output):
    vid = '2026-04-mathematics-paper-1'
    layout = json.loads((CACHE / 'page-layouts' / f'{vid}.json').read_text())
    counts = [6, 8, 7, 8, 8, 7, 4]
    anchors, previews = {}, []
    number = 1
    for page in layout['pages'][:7]:
        image = Image.open(CACHE / 'page-renders' / vid / f'page-{page["page"]:02}.png').convert('RGB')
        rows = margin_rows(image, page['width'], page['height'], 170, 202)
        rows = [r for r in rows if r[0] > (480 if page['page'] == 1 else 0)]
        if page['page'] == 7:
            rows = rows[:4]  # The key and worked solutions start below Q48.
        assert len(rows) == counts[page['page'] - 1], (page['page'], rows)
        sx, sy = image.width / page['width'], image.height / page['height']
        for top, bottom in rows:
            content_top = first_line_top(image, page['height'], top)
            if number == 29:
                # Only 3.6 pt of whitespace separates the previous fraction
                # option from Q29's numerator. Account for crop_boxes' pad.
                content_top = 1506.
            elif number == 39:
                content_top = 325.
            anchors[str(number)] = {'page': page['page'], 'bbox': [170, content_top, page['width'] - 25, bottom], 'method': 'visually-checked-number-margin'}
            preview = image.crop((round(165 * sx), max(0, round((content_top - 3) * sy)), round(590 * sx), round((top + 30) * sy)))
            preview.thumbnail((390, 75))
            previews.append((number, page['page'], preview))
            number += 1
    assert number == 49
    anchors['_sourceEnd'] = [7, 1110]
    output[vid] = anchors
    sheet = Image.new('RGB', (1600, 12 * 110), '#e2e8f0')
    draw = ImageDraw.Draw(sheet)
    for index, (n, pn, preview) in enumerate(previews):
        x, y = index % 4 * 400, index // 4 * 110
        draw.text((x + 4, y + 2), f'Expected Q{n} / source page {pn}', fill='black')
        sheet.paste(preview, (x + 4, y + 23))
    sheet.save(CACHE / f'{vid}-manual-anchor-qa.jpg')


def main():
    target = ROOT / 'scripts/question-boundaries.json'
    previous = CACHE / 'manual-anchors.json'
    if not target.exists() and previous.exists():
        target.write_text(previous.read_text())
    output = json.loads(target.read_text()) if target.exists() else {}
    for vid in ['2026-03-mathematics-paper-1', '2026-03-mathematics-paper-2']:
        layout = json.loads((CACHE / 'page-layouts' / f'{vid}.json').read_text())
        anchors, preview_items = {}, []
        number = 1
        for index, page in enumerate(layout['pages']):
            image_path = CACHE / 'page-renders' / vid / f'page-{page["page"]:02}.png'
            image = Image.open(image_path).convert('RGB')
            rows = margin_rows(image, page['width'], page['height'])
            if page['page'] == 4:
                rows = rows[:4] + rows[-1:]  # Q19 choices share the number margin.
            if vid.endswith('paper-2') and page['page'] == 10:
                pasted = margin_rows(image, page['width'], page['height'], 160, 178)
                rows += [pasted[2], pasted[4]]  # Pasted Q46/Q47 start farther right.
            if vid.endswith('paper-2') and page['page'] == 11:
                rows = rows[:1]  # Wrapped Q48 prose returns to the left margin.
            assert len(rows) == EXPECTED[index], (vid, page['page'], rows)
            for top, bottom in rows:
                content_top = first_line_top(image, page['height'], top)
                anchors[str(number)] = {'page': page['page'], 'bbox': [120, content_top, page['width'] - 25, bottom], 'method': 'visually-checked-number-margin'}
                sx, sy = image.width / page['width'], image.height / page['height']
                preview = image.crop((round(120 * sx), max(0, round((content_top - 3) * sy)), round(400 * sx), round((top + 24) * sy)))
                preview.thumbnail((390, 85))
                preview_items.append((number, page['page'], preview))
                number += 1
        assert number == 49
        output[vid] = anchors
        sheet = Image.new('RGB', (1600, 12 * 110), '#e2e8f0')
        draw = ImageDraw.Draw(sheet)
        for i, (n, pn, preview) in enumerate(preview_items):
            x, y = (i % 4) * 400, (i // 4) * 110
            draw.text((x + 4, y + 2), f'Expected Q{n} / source page {pn}', fill='black')
            sheet.paste(preview, (x + 4, y + 23))
        sheet.save(CACHE / f'{vid}-manual-anchor-qa.jpg')
    april_mathematics(output)
    target.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n')
    print('Prepared 144 March/April Mathematics question boundaries.')


if __name__ == '__main__':
    main()
