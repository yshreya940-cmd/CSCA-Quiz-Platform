#!/usr/bin/env python3
"""Extract individual original question crops without retyping exam content.

Native text/OCR is used to locate source boundaries only. The displayed question
and choices are crops rendered directly from the supplied PDF. Never generate a
missing question or use an OCR transcript as mathematical truth.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import logging
import math
import re
import subprocess
import unicodedata
from functools import lru_cache
from pathlib import Path

import pdfplumber
import pypdfium2 as pdfium
from PIL import Image, ImageChops

logging.getLogger('pdfminer').setLevel(logging.ERROR)
ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'tmp/question-extraction'
LAYOUTS = CACHE / 'page-layouts'
RENDERS = CACHE / 'page-renders'
OCR_CACHE = CACHE / 'ocr'
OUT = ROOT / 'public/extracted-questions'
SCALE = 2.5

QUESTION_RE = re.compile(r'^(?:(?:Question|问题)\s*|第\s*)?(\d{1,2})\s*(?:[.．、，!！“”"\)]|题|\s+(?=[A-Za-z\u4e00-\u9fff]))', re.I)
OPTION_RE = re.compile(r'^\s*(?:[（(]\s*([A-Ja-j])\s*[）)]|([A-Ja-j])[.．、，])')
GROUP_HEADING_RE = re.compile(r'(?:第\s*)?(\d{1,2})\s*[-－—–~～至到]\s*(\d{1,2})\s*题|(?:Questions?|Items?)\s+(\d{1,2})\s*[-–—]\s*(\d{1,2})', re.I)
SECTION_HEADING_RE = re.compile(r'^(?:[一二三四五六七八九十]+\s*[、．.]|第[一二三四五六七八九十]+部分|(?:Part|Section)\s+[IVX\d]+\b)', re.I)


def heading_info(text):
    text = unicodedata.normalize('NFKC', text).strip()
    match = GROUP_HEADING_RE.search(text)
    if match:
        return {'kind': 'group-heading', 'range': [int(x) for x in match.groups() if x]}
    if SECTION_HEADING_RE.search(text):
        return {'kind': 'section-heading', 'range': None}
    return None


def trim_unrelated_headings(pages, boxes, number, role='stem'):
    """Keep the following section's heading out of a preceding source crop.

    A heading for this question's shared range may remain in its stem/context.
    No section heading belongs inside an individual option image.
    """
    result = []
    for original in boxes:
        box = {'page': original['page'], 'bbox': list(original['bbox'])}
        x0, top, x1, bottom = box['bbox']
        for line in pages[box['page'] - 1]['lines']:
            info = heading_info(line['text'])
            if not info: continue
            left, y, right, end = line['bbox']
            if min(x1, right) - max(x0, left) <= 3 or min(bottom, end) - max(top, y) <= 1: continue
            if role != 'option' and info['range'] and info['range'][0] <= number <= info['range'][1]: continue
            if role != 'option' and not info['range'] and y < top + 12: continue
            bottom = min(bottom, y - 3)
        if bottom - top >= 5:
            box['bbox'][3] = bottom
            result.append(box)
    return result


def read_json(path: Path, default=None):
    return json.loads(path.read_text()) if path.exists() else default


def write_json(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name('.' + path.name + '.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    temporary.replace(path)


def page_layout(pdf_path: Path, variant_id: str):
    target = LAYOUTS / f'{variant_id}.json'
    cached = read_json(target)
    if cached:
        return cached
    result = {'variantId': variant_id, 'pages': []}
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            horizontal = page.filter(lambda o: o.get('object_type') != 'char' or (
                abs(o.get('matrix', (1, 0, 0, 1, 0, 0))[1]) < .03 and
                abs(o.get('matrix', (1, 0, 0, 1, 0, 0))[2]) < .03))
            words = horizontal.extract_words(x_tolerance=1.5, y_tolerance=3)
            lines = []
            for word in sorted(words, key=lambda w: (w['top'], w['x0'])):
                row = next((r for r in reversed(lines[-5:]) if abs(r['bbox'][1] - word['top']) < 3), None)
                if row is None:
                    lines.append({'words': [word], 'bbox': [word['x0'], word['top'], word['x1'], word['bottom']]})
                else:
                    row['words'].append(word)
                    row['bbox'] = [min(row['bbox'][0], word['x0']), min(row['bbox'][1], word['top']), max(row['bbox'][2], word['x1']), max(row['bbox'][3], word['bottom'])]
            for line in lines:
                line['words'].sort(key=lambda w: w['x0'])
                line['text'] = ' '.join(w['text'] for w in line['words'])
            result['pages'].append({'page': i + 1, 'width': page.width, 'height': page.height, 'lines': lines})
    write_json(target, result)
    return result


def render_page(pdf, variant_id: str, page_number: int):
    target = RENDERS / variant_id / f'page-{page_number:02}.png'
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        page = pdf[page_number - 1]
        bitmap = page.render(scale=SCALE)
        bitmap.to_pil().convert('RGB').save(target)
        bitmap.close()
        page.close()
    return target


def ocr_layout(image_path: Path, page: dict, ocr_binary: Path | None):
    cache_path = OCR_CACHE / image_path.parent.name / f'{image_path.stem}.json'
    result = read_json(cache_path)
    if result is None and ocr_binary and ocr_binary.exists():
        cp = subprocess.run([str(ocr_binary), str(image_path)], capture_output=True, text=True, timeout=180)
        if cp.returncode:
            raise RuntimeError(f'OCR failed for {image_path}: {cp.stderr[:400]}')
        raw = json.loads(cp.stdout)
        result = raw[0] if isinstance(raw, list) else raw
        write_json(cache_path, result)
    if result is None:
        return None
    sx = page['width'] / result['width']
    sy = page['height'] / result['height']
    lines = []
    for item in result['lines']:
        bbox = item['bbox']
        words = []
        for token in item.get('tokens', []):
            b = token['bbox']
            words.append({'text': token['text'], 'x0': b[0] * sx, 'top': b[1] * sy, 'x1': b[2] * sx, 'bottom': b[3] * sy})
        lines.append({'text': item['text'], 'confidence': item.get('confidence'),
                      'bbox': [bbox[0] * sx, bbox[1] * sy, bbox[2] * sx, bbox[3] * sy], 'words': words})
    return {**page, 'lines': sorted(lines, key=lambda l: (l['bbox'][1], l['bbox'][0])), 'ocr': True}


def question_number(line: dict, width: float):
    # Number labels are at the left edge of this single-column paper corpus.
    if line['bbox'][0] > width * .28:
        return None
    text = line['text'].strip()
    isolated = re.match(r'^(\d{1,2})[.．]?$' , text)
    if isolated and line['bbox'][2] - line['bbox'][0] < 35 and line['bbox'][0] < width * .20:
        return int(isolated.group(1))
    labeled = re.match(r'^(?:Question|问题)\s*(\d{1,2})(?:\b|$)', text, re.I)
    if labeled:
        return int(labeled.group(1))
    match = QUESTION_RE.match(text)
    if match:
        n = int(match.group(1))
        return n if 1 <= n <= 80 else None
    return None


# Explicit fixes locate malformed labels exactly as printed in the supplied
# source, without changing any question text or introducing absent questions.
HEADING_OVERRIDES = {
    '2025-12-chemistry-paper-1': {20: r'^disinfect\s*20[.]', 30: r'^S024.*Ag\s*30[.]', 34: r'^At\s+34[.]25'},
    '2025-12-chemistry-paper-2': {24: r'^24H[.]'},
    '2025-12-physics-paper-1': {17: r'seconds[.]\s*17[.]', 20: r'^2[.]\s*When light enters', 26: r'^The total resistance.*2620Ω'},
    '2025-12-physics-paper-2': {20: r'^2[.]光线', 24: r'^244[.]', 26: r'^2620Ω'},
}


def detect_anchors(pages: list[dict], numbers: list[int], variant_id: str, metadata: dict, document_end):
    expected = set(numbers)
    candidates = []
    overrides = HEADING_OVERRIDES.get(variant_id, {})
    for page in pages:
        for line in page['lines']:
            if (page['page'], line['bbox'][1]) >= document_end:
                continue
            number = question_number(line, page['width'])
            special = False
            for special_number, expression in overrides.items():
                if re.search(expression, line['text'], re.I):
                    number = special_number
                    special = True
            if number in expected:
                bbox = list(line['bbox'])
                if re.match(r'^\d{1,2}[.．]?$', line['text'].strip()):
                    # These PDFs set the small number in a different font and
                    # baseline from its first stem line. Include that stem.
                    nearby = [l for l in page['lines'] if abs(l['bbox'][1] - bbox[1]) < 5 and l['bbox'][0] > bbox[2] and len(l['text']) > 4]
                    if nearby:
                        bbox[1] = min(bbox[1], min(l['bbox'][1] for l in nearby))
                text = line['text'].strip()
                priority = -1 if special else (0 if re.match(r'^(?:Question|问题|第)', text, re.I) else (2 if re.match(r'^\d{1,2}[.．]?$', text) else 1))
                candidate = {'number': number, 'page': page['page'], 'bbox': bbox, 'line': line['text'], 'priority': priority}
                if special and number in (17, 20, 30) and not re.match(r'^(?:2[.]|At\b)', text):
                    target = next((w for w in line.get('words', []) if re.search(r'(?<!\d)' + str(number) + r'[.]', w['text'])), None)
                    if target and target['x0'] > bbox[0] + 20:
                        candidate.update({'inlineStartX': target['x0'], 'inlineLineBottom': line['bbox'][3]})
                candidates.append(candidate)
    # Select the first occurrence after the previous retained question. This
    # excludes answer-key numbering later in combined source documents.
    candidates.sort(key=lambda a: (a['page'], a['bbox'][1], a['bbox'][0]))
    anchors = {}
    manual = read_json(ROOT / 'scripts/question-boundaries.json', read_json(CACHE / 'manual-anchors.json', {})).get(variant_id, {})
    for number in numbers:
        if str(number) in manual:
            entry = manual[str(number)]
            anchors[number] = {'number': number, 'page': entry['page'], 'bbox': entry['bbox'], 'line': 'Visually checked original scan boundary', 'explicit': True}
            continue
        explicit = metadata.get(str(number), {}).get('stemBoxes')
        if explicit:
            first = explicit[0]
            anchors[number] = {'number': number, 'page': first['page'], 'bbox': first['bbox'], 'line': 'Explicit source region', 'explicit': True}
            continue
        matches = [c for c in candidates if c['number'] == number]
        if matches:
            anchors[number] = min(matches, key=lambda a: (a['priority'], a['page'], a['bbox'][1]))
    return anchors


def page_body(page: dict):
    # Preserve all question content while excluding page edges and page-number
    # footer. Crop images are later trimmed horizontally to their ink extent.
    return page.get('bodyBox', [0., 32., page['width'], page['height'] - 35.])


def source_end(pages: list[dict], variant: dict):
    manual = read_json(ROOT / 'scripts/question-boundaries.json', {}).get(variant['id'], {})
    if manual.get('_sourceEnd'):
        # Image-only combined papers need an explicitly inspected boundary
        # before the first answer heading on the final question page.
        return tuple(manual['_sourceEnd'])
    if variant['id'].startswith('2025-12-physics'):
        # The supplied files restart with worked versions from page 8.
        return (7, pages[6]['height'] - 35.)
    last = pages[-1]
    page_number = variant.get('solutionsStartPage')
    if page_number:
        page = pages[page_number - 1]
        # Answer keys can begin halfway down the same page as the final question.
        key_lines = [line for line in page['lines'] if re.search(r'^(?:Answer|答案|参考答案|.*试卷参考答案|.*标准答案速查表)|1[.．]\s*[A-J]\s*2[.．]\s*[A-J]', line['text'].strip(), re.I)]
        if key_lines:
            return (page_number, key_lines[0]['bbox'][1] - 3)
        # If the answer boundary cannot be found, exclude that page rather
        # than accidentally displaying a key during practice.
        return (page_number, 0.)
    return (last['page'], last['height'] - 35.)


def crop_boxes(pages: list[dict], start: dict, end: tuple[int, float]):
    boxes = []
    for page_number in range(start['page'], end[0] + 1):
        page = pages[page_number - 1]
        x0, top, x1, bottom = page_body(page)
        if page_number == start['page']:
            top = max(0., start['bbox'][1] - 3)
            if start.get('inlineStartX'):
                line_bottom = start['inlineLineBottom'] + 1
                boxes.append({'page': page_number, 'bbox': [start['inlineStartX'] - 1, top, x1, line_bottom]})
                top = line_bottom
        if page_number == end[0]:
            bottom = min(bottom, end[1] - 3)
        if bottom - top >= 8:
            boxes.append({'page': page_number, 'bbox': [x0, top, x1, bottom]})
    return boxes


def save_crop(pdf, pages, variant_id: str, number: int, tag: str, box: dict):
    page = pages[box['page'] - 1]
    page_image = load_page_image(str(render_page(pdf, variant_id, box['page'])))
    sx = page_image.width / page['width']
    sy = page_image.height / page['height']
    x0, top, x1, bottom = box['bbox']
    pixels = [max(0, math.floor(x0 * sx)), max(0, math.floor(top * sy)), min(page_image.width, math.ceil(x1 * sx)), min(page_image.height, math.ceil(bottom * sy))]
    crop = page_image.crop(pixels)
    # Only remove blank whitespace; all rendered ink stays intact.
    mask = ImageChops.difference(crop, Image.new('RGB', crop.size, 'white')).convert('L').point(lambda x: 255 if x > 30 else 0)
    ink = mask.getbbox()
    if ink and ink[2] - ink[0] > 12:
        left = max(0, ink[0] - 14)
        right = min(crop.width, ink[2] + 14)
        crop = crop.crop((left, max(0, ink[1] - 10), right, min(crop.height, ink[3] + 10)))
    manual = read_json(ROOT / 'scripts/question-boundaries.json', {}).get(variant_id, {})
    revision = manual.get(str(number), {}).get('assetRevision')
    image_bytes = io.BytesIO()
    crop.save(image_bytes, 'WEBP', quality=96, method=4)
    data = image_bytes.getvalue()
    suffix = f'-{hashlib.sha256(data).hexdigest()[:12]}' if revision else ''
    destination = OUT / variant_id / (revision or '') / f'q{number:02}-{tag}{suffix}.webp'
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(data)
    return {'url': '/' + str(destination.relative_to(ROOT / 'public')), 'width': crop.width, 'height': crop.height, 'page': box['page'], 'bbox': [round(x, 2) for x in box['bbox']]}


@lru_cache(maxsize=3)
def load_page_image(path: str):
    return Image.open(path).convert('RGB')


def has_question_content(pdf, pages, variant_id, boxes):
    """A bare printed number is not an extracted question."""
    for box in boxes:
        page = pages[box['page'] - 1]
        image = load_page_image(str(render_page(pdf, variant_id, box['page'])))
        sx, sy = image.width / page['width'], image.height / page['height']
        b = box['bbox']
        crop = image.crop((int(b[0] * sx), int(b[1] * sy), int(b[2] * sx), int(b[3] * sy)))
        ink = ImageChops.difference(crop, Image.new('RGB', crop.size, 'white')).convert('L').point(lambda x: 255 if x > 50 else 0).getbbox()
        if ink and ((ink[2] - ink[0]) / sx > 50 or (ink[3] - ink[1]) / sy > 22):
            return True
    return False


def has_rendered_ink(pdf, pages, variant_id, box):
    page = pages[box['page'] - 1]
    image = load_page_image(str(render_page(pdf, variant_id, box['page'])))
    sx, sy = image.width / page['width'], image.height / page['height']
    b = box['bbox']
    crop = image.crop((int(b[0] * sx), int(b[1] * sy), int(b[2] * sx), int(b[3] * sy)))
    ink = ImageChops.difference(crop, Image.new('RGB', crop.size, 'white')).convert('L').point(lambda value: 255 if value > 30 else 0).getbbox()
    return bool(ink and ink[2] - ink[0] > 4 and ink[3] - ink[1] > 4)


def get_context_meta(variant_id: str):
    raw = read_json(ROOT / 'scripts/chinese-question-context.json', read_json(ROOT / 'tmp/pdf-inventory/chinese-context.json', {}))
    return raw.get(variant_id, {})


def option_anchors(pages: list[dict], boxes: list[dict]):
    anchors = []
    for box in boxes:
        page = pages[box['page'] - 1]
        for line in page['lines']:
            if line['bbox'][1] < box['bbox'][1] or line['bbox'][3] > box['bbox'][3] + 2:
                continue
            for word in line.get('words', []):
                match = OPTION_RE.match(word['text'])
                if match:
                    anchors.append({'letter': (match.group(1) or match.group(2)).upper(), 'page': box['page'], 'bbox': [word['x0'], word['top'], word['x1'], word['bottom']]})
            # OCR lines retain original question + all choices as a single
            # crop unless their own option bounding boxes are supplied.
    return anchors


def split_options(pages, boxes, anchors):
    """Return exact option crop boxes for confident single-page A-D layouts."""
    by_letter = {}
    for anchor in anchors:
        by_letter.setdefault(anchor['letter'], []).append(anchor)
    if set(by_letter) != set('ABCD') or any(len(values) != 1 for values in by_letter.values()) or len(boxes) != 1:
        return None
    ordered = [by_letter[letter][0] for letter in 'ABCD']
    if len({a['page'] for a in ordered}) != 1:
        return None
    box = boxes[0]
    first_top = min(a['bbox'][1] for a in ordered)
    if first_top <= box['bbox'][1] + 12:
        # Cloze option rows can consist solely of number + A/B/C/D choices.
        if first_top < box['bbox'][1] - 3:
            return None
    # One option per row. Crop until the next row, preserving any wrapped text.
    if all(ordered[i + 1]['bbox'][1] - ordered[i]['bbox'][1] > 6 for i in range(3)):
        result = []
        for index, anchor in enumerate(ordered):
            bottom = ordered[index + 1]['bbox'][1] - 2 if index < 3 else box['bbox'][3]
            result.append({'letter': anchor['letter'], 'boxes': [{'page': anchor['page'], 'bbox': [box['bbox'][0], anchor['bbox'][1] - 2, box['bbox'][2], bottom]}]})
        return {'stemBoxes': [{'page': box['page'], 'bbox': [*box['bbox'][:3], first_top - 3]}], 'options': result}
    # A/B then C/D in two columns, with no other layout ambiguity.
    if abs(ordered[0]['bbox'][1] - ordered[1]['bbox'][1]) < 4 and abs(ordered[2]['bbox'][1] - ordered[3]['bbox'][1]) < 4 and ordered[2]['bbox'][1] - ordered[0]['bbox'][1] > 7:
        split_x = min(ordered[1]['bbox'][0], ordered[3]['bbox'][0]) - 3
        if ordered[1]['bbox'][0] - ordered[0]['bbox'][0] < 90:
            return None
        result = []
        for i, anchor in enumerate(ordered):
            left = box['bbox'][0] if i % 2 == 0 else split_x
            right = split_x if i % 2 == 0 else box['bbox'][2]
            bottom = ordered[2]['bbox'][1] - 2 if i < 2 else box['bbox'][3]
            result.append({'letter': anchor['letter'], 'boxes': [{'page': anchor['page'], 'bbox': [left, anchor['bbox'][1] - 2, right, bottom]}]})
        return {'stemBoxes': [{'page': box['page'], 'bbox': [*box['bbox'][:3], first_top - 3]}], 'options': result}
    # Four choices printed on a single horizontal row.
    if max(a['bbox'][1] for a in ordered) - min(a['bbox'][1] for a in ordered) < 4 and all(ordered[i + 1]['bbox'][0] - ordered[i]['bbox'][0] > 25 for i in range(3)):
        result = []
        for index, anchor in enumerate(ordered):
            left = anchor['bbox'][0] - 3
            right = ordered[index + 1]['bbox'][0] - 3 if index < 3 else box['bbox'][2]
            result.append({'letter': anchor['letter'], 'boxes': [{'page': anchor['page'], 'bbox': [left, first_top - 2, right, box['bbox'][3]]}]})
        stem = [] if first_top - box['bbox'][1] < 12 else [{'page': box['page'], 'bbox': [*box['bbox'][:3], first_top - 3]}]
        return {'stemBoxes': stem, 'options': result}
    return None


def stop_at_solution(pages, boxes):
    """Do not include supplied worked answers inside a question image."""
    for index, box in enumerate(boxes):
        page = pages[box['page'] - 1]
        for line in page['lines']:
            top = line['bbox'][1]
            if not box['bbox'][1] + 10 < top < box['bbox'][3]:
                continue
            if re.search(r'^(?:(?:答案|解析|解)\s*(?:Answer|Analysis|Explanation|Solution)?\s*[:：]|(?:Answer|Analysis|Explanation|Solution)\s*[:：]|Link to video\s*[:：]|合外力|移位|合外力做功)', line['text'].strip(), re.I):
                result = boxes[:index] + [{'page': box['page'], 'bbox': [*box['bbox'][:3], top - 3]}]
                return [b for b in result if b['bbox'][3] - b['bbox'][1] >= 8]
    return boxes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--variant', action='append', help='Extract only these variant IDs (repeatable).')
    parser.add_argument('--prepare-only', action='store_true', help='Prepare OCR page images and report missing heading anchors.')
    parser.add_argument('--ocr-binary', type=Path, default=Path('/private/tmp/csca-paper-ocr'))
    parser.add_argument('--no-ocr', action='store_true')
    args = parser.parse_args()
    catalog = read_json(ROOT / 'src/data/pastPapers.json')
    manifest_path = ROOT / 'src/data/extractedQuestions.json'
    previous = read_json(manifest_path, {'version': 1, 'papers': []})
    output_by_variant = {p['variantId']: p for p in previous['papers']}
    audit = []
    ocr_needed = []
    for paper in catalog['papers']:
        for variant in paper['variants']:
            vid = variant['id']
            if args.variant and vid not in args.variant:
                continue
            if paper.get('practiceUnavailable') or variant.get('practiceUnavailable'):
                continue
            path = ROOT / 'public' / variant['url'].lstrip('/')
            native = page_layout(path, vid)
            pdf = pdfium.PdfDocument(path)
            pages = []
            for page in native['pages']:
                # Combined answer sections do not need OCR for question bounds.
                if variant.get('solutionsStartPage') and page['page'] > variant['solutionsStartPage']:
                    pages.append(page)
                    continue
                word_count = sum(len(line.get('words', [])) for line in page['lines'])
                if word_count < 15 or vid == '2026-01-physics-paper-2':
                    image_path = render_page(pdf, vid, page['page'])
                    ocr_needed.append(str(image_path))
                    replacement = ocr_layout(image_path, page, None if args.no_ocr else args.ocr_binary)
                    pages.append(replacement or page)
                else:
                    pages.append(page)
            nums = variant.get('questionNumbers', paper.get('questionNumbers', []))
            contexts = get_context_meta(vid)
            question_meta = contexts.get('questions', contexts)
            manual_metadata = read_json(ROOT / 'scripts/question-boundaries.json', {}).get(vid, {})
            if manual_metadata.get('_fullPageBody'):
                for page in pages:
                    page['bodyBox'] = [0., 0., page['width'], page['height']]
            for number, entry in manual_metadata.items():
                if number.isdigit():
                    overrides = {key: value for key, value in entry.items() if key in ('stemBoxes', 'contextBoxes', 'optionBoxes', 'optionLetters', 'optionTexts', 'notes')}
                    if overrides:
                        question_meta.setdefault(number, {}).update(overrides)
            document_end = source_end(pages, variant)
            anchors = detect_anchors(pages, nums, vid, question_meta, document_end)
            global_boxes = manual_metadata.get('_globalContextBoxes', [])
            if paper['subject'] == 'Chemistry' and 1 in anchors and anchors[1]['page'] == 1 and not global_boxes:
                for line in pages[0]['lines']:
                    if line['bbox'][1] < anchors[1]['bbox'][1] and re.search(r'Atomic (?:weights|number)|原子量', line['text'], re.I):
                        global_boxes.append({'page': 1, 'bbox': [max(0, line['bbox'][0] - 3), max(0, line['bbox'][1] - 3), min(pages[0]['width'], line['bbox'][2] + 3), line['bbox'][3] + 3]})
            missing = []
            questions = []
            for index, number in enumerate(nums):
                unavailable = next((item for item in manual_metadata.get('_unavailableQuestions', []) if item['number'] == number), None)
                if unavailable:
                    missing.append(unavailable)
                    continue
                if vid.startswith('2026-03-chemistry-paper-') and number == 33:
                    missing.append({'number': number, 'status': 'source-missing', 'reason': 'The source explicitly omits the diagram and provides no answer choices for this question. No missing content has been invented.'})
                    continue
                meta = question_meta.get(str(number), {})
                start = anchors.get(number)
                explicit = meta.get('stemBoxes')
                if not start and not explicit:
                    missing.append({'number': number, 'status': 'extraction-uncertain', 'reason': 'The original question boundary could not be established reliably.'})
                    continue
                # Source versions can print Q48 before Q45-47, or have inline
                # cloze labels. Crop by physical document position, never by
                # guessed numerical adjacency.
                position = (start['page'], start['bbox'][1]) if start else (0, 0)
                later_numbers = sorted([n for n, a in anchors.items() if (a['page'], a['bbox'][1]) > position], key=lambda n: (anchors[n]['page'], anchors[n]['bbox'][1]))
                end = (anchors[later_numbers[0]]['page'], anchors[later_numbers[0]]['bbox'][1]) if later_numbers else document_end
                # The next group's passage/bank belongs with that group, not
                # at the bottom of the preceding standalone question.
                if start and later_numbers:
                    current_context = meta.get('contextBoxes', [])
                    next_context = question_meta.get(str(later_numbers[0]), {}).get('contextBoxes', [])
                    context_starts = [(b['page'], b['bbox'][1]) for b in next_context if b not in current_context and (b['page'], b['bbox'][1]) > (start['page'], start['bbox'][1])]
                    if context_starts:
                        end = min([end] + context_starts)
                generic_boxes = crop_boxes(pages, start, end) if start else []
                if start and later_numbers:
                    next_anchor = anchors[later_numbers[0]]
                    if next_anchor.get('inlineStartX'):
                        body = page_body(pages[next_anchor['page'] - 1])
                        generic_boxes.append({'page': next_anchor['page'], 'bbox': [body[0], next_anchor['bbox'][1] - 2, next_anchor['inlineStartX'] - 1, next_anchor['inlineLineBottom'] + 1]})
                boxes = explicit if explicit else generic_boxes
                boxes = stop_at_solution(pages, boxes)
                boxes = trim_unrelated_headings(pages, boxes, number)
                if not boxes:
                    missing.append({'number': number, 'status': 'extraction-uncertain', 'reason': 'The original question crop is empty or ambiguous.'})
                    continue
                if args.prepare_only:
                    continue
                context_boxes = [box for box in trim_unrelated_headings(pages, meta.get('contextBoxes', []) + global_boxes, number, 'context') if has_rendered_ink(pdf, pages, vid, box)]
                if not context_boxes and not has_question_content(pdf, pages, vid, boxes):
                    missing.append({'number': number, 'status': 'source-missing', 'reason': 'The supplied source contains only the number or a blank question block; no question has been invented.'})
                    continue
                anchors_for_options = option_anchors(pages, boxes)
                # Scientific formulas/diagrams contain free letters, and a
                # native PDF may merge a printed option label into its value.
                # Never turn those extraction artifacts into answer choices.
                choice_letters = meta.get('optionLetters') or manual_metadata.get(str(number), {}).get('optionLetters')
                if paper['subject'] != 'Professional Chinese':
                    choice_letters = list('ABCD')
                    if vid == '2026-03-physics-paper-1' and number == 40:
                        choice_letters = list('ABCE')  # The source prints E, not D.
                    if vid.startswith('2026-03-chemistry-paper-') and number == 46:
                        choice_letters = list('ABC')  # No D is printed in either source.
                elif not choice_letters:
                    choice_letters = sorted({a['letter'] for a in anchors_for_options})
                if not choice_letters or len(choice_letters) < 2:
                    choice_letters = variant.get('optionLetters', paper.get('optionLetters', list('ABCD')))
                explicit_options = meta.get('optionBoxes')
                if explicit_options:
                    split = {'stemBoxes': explicit if explicit is not None else boxes, 'options': [{'letter': letter, 'boxes': choice_boxes} for letter, choice_boxes in explicit_options.items()]}
                else:
                    split = None if explicit else split_options(pages, boxes, anchors_for_options)
                    if split and [item['letter'] for item in split['options']] != choice_letters:
                        split = None
                    # Scientific source PDFs use detached fraction, exponent,
                    # and chemical subscript glyphs whose text boxes are not
                    # reliable option boundaries. Keep each complete original
                    # question and its choices together; the UI supplies only
                    # matching letter controls. Explicitly reviewed option
                    # regions (Chinese banks/reading rows) remain separate.
                    if paper['subject'] != 'Professional Chinese':
                        split = None
                stem_boxes = split['stemBoxes'] if split else boxes
                if 'stemBoxes' in meta and explicit == [] and split:
                    stem_boxes = []
                stem_boxes = [b for b in stem_boxes if b['bbox'][3] - b['bbox'][1] >= 5 and has_rendered_ink(pdf, pages, vid, b)]
                images = [save_crop(pdf, pages, vid, number, f'stem-{j + 1}', box) for j, box in enumerate(stem_boxes)]
                q = {'id': manual_metadata.get(str(number), {}).get('practiceRevisionId', f'{vid}-q{number}'), 'number': number, 'stemImages': images,
                     'sourcePages': sorted({box['page'] for box in boxes + context_boxes}),
                     'sourcePosition': [start['page'], start['bbox'][1]] if start else [boxes[0]['page'], boxes[0]['bbox'][1]],
                     'optionsIncludedInStem': not bool(split),
                     'options': []}
                if vid.startswith('2025-12-physics-paper-') and number == 20:
                    q['printedNumber'] = '2'
                    q['extractionNotes'] = 'The source prints 2 for this question after question 19. Its original label is preserved; this is a separate source item from the earlier question 2.'
                printed_number = manual_metadata.get(str(number), {}).get('printedNumber')
                if printed_number is not None:
                    q['printedNumber'] = str(printed_number)
                if context_boxes:
                    q['contextImages'] = [save_crop(pdf, pages, vid, number, f'context-{j + 1}', box) for j, box in enumerate(context_boxes)]
                if split:
                    for item in split['options']:
                        option_boxes = trim_unrelated_headings(pages, item['boxes'], number, 'option')
                        if not option_boxes:
                            raise ValueError(f'{vid} Q{number} option {item["letter"]}: no source option remains before the next heading')
                        q['options'].append({'letter': item['letter'], 'images': [save_crop(pdf, pages, vid, number, f'option-{item["letter"]}-{j + 1}', box) for j, box in enumerate(option_boxes)]})
                else:
                    q['options'] = [{'letter': letter} for letter in choice_letters]
                if meta.get('optionTexts'):
                    # Some supplied worked sections reproduce every labeled
                    # word in a missing shared bank. Transcribe only that
                    # complete bank; never derive or invent distractors.
                    assert set(meta['optionTexts']) == set(choice_letters)
                    q['options'] = [{'letter': letter, 'text': meta['optionTexts'][letter]} for letter in choice_letters]
                    q['optionsIncludedInStem'] = False
                if meta.get('notes'):
                    q['extractionNotes'] = meta['notes']
                if manual_metadata.get(str(number), {}).get('practiceSupplement'):
                    q['practiceSupplement'] = manual_metadata[str(number)]['practiceSupplement']
                questions.append(q)
            audit.append({'variantId': vid, 'expected': len(nums), 'anchors': len(anchors), 'extracted': len(questions), 'missing': missing})
            if not args.prepare_only:
                questions.sort(key=lambda q: (q['sourcePosition'], q['number']))
                output_by_variant[vid] = {'paperId': paper['id'], 'variantId': vid, 'questions': questions, 'unavailableQuestions': missing}
                # Persist each completed variant so browser development can
                # proceed while the remaining corpus is processed.
                write_json(manifest_path, {'version': 1, 'papers': list(output_by_variant.values())})
            pdf.close()
            print(f'{vid}: {len(anchors)}/{len(nums)} anchors; {len(questions)} extracted; {len(missing)} missing', flush=True)
    write_json(CACHE / 'audit.json', audit)
    write_json(CACHE / 'ocr-needed.json', ocr_needed)
    print(f'OCR page images prepared: {len(ocr_needed)}', flush=True)


if __name__ == '__main__':
    main()
