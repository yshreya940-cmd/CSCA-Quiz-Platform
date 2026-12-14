#!/usr/bin/env python3
"""Locate recurring original scan labels, then emit auditable source boundaries.

No question text is generated. The fixed raster 'Question' label is matched
locally using NumPy; source question numbers are visually checked in a QA sheet.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'tmp/question-extraction'
TARGET = ROOT / 'scripts/question-boundaries.json'


def label_peaks(image, template):
    data = (255 - np.asarray(image.convert('L').crop((105, 0, 300, image.height)), dtype=float)) / 255
    kernel = template - template.mean()
    norm = np.sqrt((kernel * kernel).sum())
    h, w = kernel.shape
    H, W = data.shape
    shape = [1 << (H + h - 2).bit_length(), 1 << (W + w - 2).bit_length()]
    correlation = np.fft.irfft2(np.fft.rfft2(data, shape) * np.fft.rfft2(kernel[::-1, ::-1], shape), shape)[h - 1:H, w - 1:W]

    def area(values):
        integral = np.pad(values.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        return integral[h:, w:] - integral[:-h, w:] - integral[h:, :-w] + integral[:-h, :-w]

    variance = np.maximum(0, area(data * data) - area(data) ** 2 / (h * w))
    score = np.where(variance > 1, correlation / np.maximum(np.sqrt(variance) * norm, 1e-8), 0)
    row_score = score.max(axis=1)
    candidates = np.where(row_score > .65)[0]
    groups = []
    for y in candidates:
        if not groups or y - groups[-1][-1] > 40:
            groups.append([int(y)])
        else:
            groups[-1].append(int(y))
    peaks = []
    for group in groups:
        y = max(group, key=lambda item: row_score[item])
        x = int(score[y].argmax())
        peaks.append({'y': y + 5, 'x': x + 110, 'score': float(row_score[y])})
    return peaks


def january_chemistry(output):
    vid = '2026-01-chemistry-paper-1'
    layout = json.loads((CACHE / 'page-layouts' / f'{vid}.json').read_text())
    first_image = Image.open(CACHE / 'page-renders' / vid / 'page-01.png').convert('RGB')
    template = (255 - np.asarray(first_image.convert('L').crop((130, 773, 268, 818)), dtype=float)) / 255
    counts = [2, 3, 3, 3, 3, 3, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1, 1]
    anchors, previews = {}, []
    number = 1
    for page in layout['pages']:
        image = Image.open(CACHE / 'page-renders' / vid / f'page-{page["page"]:02}.png').convert('RGB')
        peaks = label_peaks(image, template)
        if page['page'] == 1:
            peaks = peaks[1:]  # Plural section title 'Questions', not Q1.
        assert len(peaks) == counts[page['page'] - 1], (page['page'], peaks)
        sx, sy = image.width / page['width'], image.height / page['height']
        for peak in peaks:
            anchors[str(number)] = {'page': page['page'], 'bbox': [peak['x'] / sx, peak['y'] / sy - 2, page['width'] - 25, (peak['y'] + 40) / sy], 'method': 'visually-checked-recurring-source-label'}
            preview = image.crop((120, max(0, peak['y'] - 5), 390, peak['y'] + 75))
            previews.append((number, page['page'], preview))
            number += 1
    assert number == 49
    anchors['_globalContextBoxes'] = [{'page': 1, 'bbox': [51, 199, 401, 225]}]
    output[vid] = anchors
    sheet = Image.new('RGB', (1600, 12 * 120), '#e2e8f0')
    draw = ImageDraw.Draw(sheet)
    for index, (n, pn, image) in enumerate(previews):
        x, y = index % 4 * 400, index // 4 * 120
        draw.text((x + 4, y + 2), f'Expected Q{n} / source page {pn}', fill='black')
        sheet.paste(image, (x + 4, y + 23))
    sheet.save(CACHE / f'{vid}-manual-anchor-qa.jpg')


def march_chemistry_chinese(output):
    """Use source separator rules; the source table in Q46 is not a boundary."""
    vid = '2026-03-chemistry-paper-2'
    layout = json.loads((CACHE / 'page-layouts' / f'{vid}.json').read_text())
    candidates = json.loads((CACHE / f'{vid}-rule-candidates.json').read_text())
    numbers = [list(range(1, 6)), list(range(6, 11)), list(range(11, 16)),
               list(range(16, 21)), list(range(21, 26)), [26, 27, 29, 30, 31],
               list(range(32, 38)), list(range(38, 43)), list(range(43, 49))]
    anchors, previews = {}, []
    for page, found, page_numbers in zip(layout['pages'], candidates, numbers):
        image = Image.open(CACHE / 'page-renders' / vid / f'page-{page["page"]:02}.png').convert('RGB')
        tops = found['heads']
        if page['page'] == 9:
            # The extra internal Q46 table rules must not become questions.
            # Q47/Q48 were visually checked below the short separator rules.
            tops = tops[:4] + [563.98472, 681.98152]
        assert len(tops) == len(page_numbers), (page['page'], tops)
        sx, sy = image.width / page['width'], image.height / page['height']
        for number, top in zip(page_numbers, tops):
            anchors[str(number)] = {'page': page['page'], 'bbox': [75, top - 3, page['width'] - 25, top + 12], 'method': 'visually-checked-source-rule-and-number'}
            preview = image.crop((round(75 * sx), round((top - 4) * sy), round(330 * sx), round((top + 22) * sy)))
            preview.thumbnail((390, 65))
            previews.append((number, page['page'], preview))
    # The supplied source prints only three options for Q46.
    anchors['46']['optionLetters'] = list('ABC')
    output[vid] = anchors
    sheet = Image.new('RGB', (1600, 12 * 100), '#e2e8f0')
    draw = ImageDraw.Draw(sheet)
    for index, (number, page_number, preview) in enumerate(previews):
        x, y = index % 4 * 400, index // 4 * 100
        draw.text((x + 4, y + 2), f'Expected Q{number} / source page {page_number}', fill='black')
        sheet.paste(preview, (x + 4, y + 23))
    sheet.save(CACHE / f'{vid}-manual-anchor-qa.jpg')


def main():
    output = json.loads(TARGET.read_text()) if TARGET.exists() else {}
    january_chemistry(output)
    march_chemistry_chinese(output)
    TARGET.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n')
    print('Prepared 95 January/March Chemistry source-question boundaries.')


if __name__ == '__main__':
    main()
