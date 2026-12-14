#!/usr/bin/env python3
"""Enrich safe Professional Chinese question crops with their native PDF text.

This never OCRs, rewrites, answers, or replaces source images. Crops remain the
fallback. A question is left unchanged when its native text or choice boundaries
are ambiguous. Default is a read-only dry run; use --write only after extraction
has finished, or --output PATH to review a separate manifest first.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import statistics
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import pdfplumber

ROOT = Path(__file__).resolve().parents[1]
OPTION = re.compile(r'(?<![A-Za-z0-9])(?:[（(]\s*([A-J])\s*[）)]|([A-J])\s*[.．、，])')
BAD_GLYPH = re.compile(r'\(cid:\d+\)|\ufffd|[\ue000-\uf8ff\U000f0000-\U000ffffd\U00100000-\U0010fffd]')
RICH_MATH = set('∑∏∫∮√∛∜∂∇∞∈∉⊂⊆∪∩⇒⇔≠≡≈≤≥')
NEIGHBOR_HEADING = re.compile(r'第[一二三四五六七八九十⼀⼆⼒]部分|选项组\s*\d|第\s*\d+\s*[-—–]\s*\d+\s*题|^\s*\d{1,2}\s*[-—–]\s*\d{1,2}\s*题?\s*$', re.M)


class UnsafeText(ValueError):
    pass


def is_white(color):
    if isinstance(color, (int, float)):
        return color >= .985
    return bool(color) and all(isinstance(c, (int, float)) and c >= .985 for c in color)


def intersect(a, b):
    return max(0., min(a[2], b[2]) - max(a[0], b[0])) * max(0., min(a[3], b[3]) - max(a[1], b[1]))


def bbox(obj):
    return [obj['x0'], obj['top'], obj['x1'], obj['bottom']]


def native_char(char):
    matrix = char.get('matrix', (1, 0, 0, 1))
    if abs(matrix[1]) <= .01 and abs(matrix[2]) <= .01:
        return True
    # Known source watermarks are large diagonal Latin text. Never drop a
    # rotated mathematical label or a small rotated native character.
    if char.get('size', 0) > 22 and re.fullmatch(r'[A-Za-z0-9 .:@/_-]+', char.get('text', '')):
        return False
    raise UnsafeText('rotated_content')


def safe_string(text):
    if not text.strip():
        raise UnsafeText('no_native_text')
    if BAD_GLYPH.search(text):
        raise UnsafeText('bad_native_glyph')
    if any(unicodedata.category(c) in {'Cn', 'Cs', 'Co'} or (unicodedata.category(c) == 'Cc' and c not in '\n\t\r') for c in text):
        raise UnsafeText('unsupported_native_glyph')
    if any(c in RICH_MATH for c in text):
        raise UnsafeText('rich_formula')
    if re.search(r'(?:参考答案|答案\s*[:：]|解析\s*[:：]|Answer\s*[:：])', text, re.I):
        raise UnsafeText('answer_or_solution_text')
    return text


def row_text(chars):
    """Preserve explicit source spaces; infer only clear inter-word spacing."""
    ordered = sorted(chars, key=lambda c: c['x0'])
    out = ''
    previous = None
    for char in ordered:
        value = char.get('text', '')
        if previous and out and value and not out[-1].isspace() and not value[0].isspace():
            gap = char['x0'] - previous['x1']
            # No inserted spaces within Chinese words or between a Latin letter
            # and its combining accent. Spaces here are presentation whitespace.
            if gap > max(2.4, char.get('size', 10) * .24) and re.match(r'[A-Za-z0-9]', out[-1]) and re.match(r'[A-Za-z0-9]', value[0]):
                out += ' '
        out += value
        previous = char
    return re.sub(r'[ \t]+', ' ', out).strip()


class NativeReader:
    def __init__(self, pdf):
        self.pdf = pdf
        self.cache = {}

    def read_box(self, crop):
        key = (crop.get('page'), tuple(crop.get('bbox', [])))
        if key in self.cache:
            cached = self.cache[key]
            if isinstance(cached, UnsafeText):
                raise cached
            return cached
        try:
            value = self._read_box(crop)
        except UnsafeText as exc:
            self.cache[key] = exc
            raise
        self.cache[key] = value
        return value

    def _read_box(self, crop):
        page_number, region = crop.get('page'), crop.get('bbox')
        if not isinstance(page_number, int) or not 1 <= page_number <= len(self.pdf.pages) or not region or len(region) != 4:
            raise UnsafeText('missing_source_bbox')
        page = self.pdf.pages[page_number - 1]
        # A scan, figure, vector diagram, or source underline cannot safely be
        # replaced by a linear transcript. White erasure shapes and colored
        # rectangular text-cell backgrounds carry no question content.
        for image in page.images:
            if intersect(region, bbox(image)) > 3:
                raise UnsafeText('source_image_or_diagram')
        for shape in [*page.curves, *page.lines]:
            visible = (shape.get('stroke') and not is_white(shape.get('stroking_color'))) or (shape.get('fill') and not is_white(shape.get('non_stroking_color')))
            if visible and intersect(region, bbox(shape)) > 2:
                raise UnsafeText('source_vector_or_styled_content')
        chars = []
        for char in page.chars:
            if not intersect(region, bbox(char)):
                continue
            cx, cy = (char['x0'] + char['x1']) / 2, (char['top'] + char['bottom']) / 2
            if not (region[0] <= cx <= region[2] and region[1] <= cy <= region[3]):
                continue
            if not native_char(char) or is_white(char.get('non_stroking_color')):
                continue
            if not char.get('text', '').isspace():
                area = max(.01, (char['x1'] - char['x0']) * (char['bottom'] - char['top']))
                if intersect(region, bbox(char)) / area < .88:
                    raise UnsafeText('partially_clipped_native_glyph')
            chars.append(char)
        if not chars:
            raise UnsafeText('no_native_text')
        sizes = [c.get('size', 0) for c in chars if c.get('text', '').strip() and c.get('size', 0) > 0]
        normal_size = statistics.median(sizes) if sizes else 0
        if normal_size and any(c.get('size', normal_size) < normal_size * .72 and re.search(r'\w', c.get('text', '')) for c in chars):
            raise UnsafeText('superscript_or_subscript_layout')
        rows = []
        for char in sorted(chars, key=lambda c: (c['top'], c['x0'])):
            row = next((r for r in reversed(rows[-3:]) if abs(r['top'] - char['top']) < 3), None)
            if row is None:
                rows.append({'top': char['top'], 'bottom': char['bottom'], 'chars': [char]})
            else:
                row['chars'].append(char)
                row['bottom'] = max(row['bottom'], char['bottom'])
        kept = []
        for row in rows:
            text = row_text(row['chars'])
            # Strip page furniture only at the original page edge, not body text.
            if row['top'] < 65 and re.search(r'Prepare\s*CSCA|Good\s*Luck|www\s*\.\s*csca', text, re.I):
                continue
            if row['top'] > page.height - 60 and (re.fullmatch(r'[\d /]+', text) or '@' in text or text.lower() == 'sold to'):
                continue
            if text:
                kept.append((row, text))
        if not kept:
            raise UnsafeText('only_page_furniture')
        gaps = [kept[i][0]['top'] - kept[i - 1][0]['top'] for i in range(1, len(kept)) if kept[i][0]['top'] - kept[i - 1][0]['top'] < normal_size * 2.6]
        normal_gap = statistics.median(gaps) if gaps else max(normal_size * 1.4, 12)
        output = ''
        for i, (row, text) in enumerate(kept):
            if i:
                output += '\n\n' if row['top'] - kept[i - 1][0]['top'] > normal_gap * 1.45 else '\n'
            output += text
        return safe_string(output.strip())

    def read_crops(self, images, required=False):
        if not images:
            if required:
                raise UnsafeText('missing_source_crop')
            return ''
        texts = [self.read_box(image) for image in images]
        return safe_string('\n'.join(texts).strip())


def option_parts(text, expected):
    matches = list(OPTION.finditer(text))
    letters = [(m.group(1) or m.group(2)) for m in matches]
    if letters != expected:
        return None
    values = {}
    for i, match in enumerate(matches):
        stop = matches[i + 1].start() if i + 1 < len(matches) else len(text)
        content = text[match.end():stop].strip()
        if not content or NEIGHBOR_HEADING.search(content):
            return None
        values[letters[i]] = content
    return text[:matches[0].start()].strip(), values


def remove_option_label(text, letter):
    match = OPTION.match(text)
    if match and (match.group(1) or match.group(2)) == letter:
        return text[match.end():].strip()
    # Explicit optionBoxes can crop only the wording, with no printed label.
    if OPTION.search(text):
        raise UnsafeText('neighbor_option_in_crop')
    return text.strip()


def clean_stem(text, number):
    if not text:
        return ''
    if NEIGHBOR_HEADING.search(text):
        raise UnsafeText('neighbor_section_in_stem')
    # Do not accept another numbered question from a source crop. Numbers
    # inside running cloze passages have no punctuation and remain untouched.
    starts = re.findall(r'^\s*(\d{1,2})\s*[.．、!！“”]', text, re.M)
    if any(int(n) != number for n in starts):
        raise UnsafeText('neighbor_question_in_stem')
    return text


def enrich_question(reader, original):
    question = copy.deepcopy(original)
    number = question['number']
    letters = [option['letter'] for option in question.get('options', [])]
    if not letters or len(set(letters)) != len(letters) or any(not re.fullmatch('[A-J]', letter) for letter in letters):
        raise UnsafeText('invalid_choice_letters')
    stem = reader.read_crops(question.get('stemImages', []))
    context = reader.read_crops(question.get('contextImages', []))
    if not stem and not context:
        raise UnsafeText('no_native_question')
    option_text = {}
    if all(option.get('images') for option in question['options']):
        for option in question['options']:
            value = reader.read_crops(option['images'], required=True)
            value = remove_option_label(value, option['letter'])
            if not value:
                raise UnsafeText('empty_option_wording')
            option_text[option['letter']] = value
    else:
        # First inspect the vetted shared bank. This handles A–E/F/J banks,
        # including ones on the preceding source page. If it is a reading
        # passage with no bank, inspect the combined stem-and-choices crop.
        bank = option_parts(context, letters) if context else None
        if bank:
            prefix, option_text = bank
            # The words live on individual native answer choices; retain only
            # the original bank/group heading rather than duplicating it.
            context = re.sub(r'(?:选项\s*[:：]?|Options\s*[:：]?)\s*$', '', prefix, flags=re.I).strip()
        else:
            combined = option_parts(stem, letters) if stem else None
            if not combined:
                raise UnsafeText('choices_not_reliably_separable')
            stem, option_text = combined
            stem = re.sub(r'Options\s*[:：]?\s*$', '', stem, flags=re.I).strip()
            # A numbered cloze row can be only “41.” before its A–D choices.
            if re.fullmatch(rf'{number}\s*[.．、]?', stem):
                stem = ''
    stem = clean_stem(stem, number)
    for value in option_text.values():
        safe_string(value)
    if stem:
        question['stemText'] = stem
    if context:
        question['contextText'] = context
    elif question.get('contextImages'):
        # Empty context after bank removal is intentional. An empty string
        # would make the UI redisplay the bank image; retain the original
        # group instruction from the source where available, otherwise leave
        # that field as a source-image fallback instead of inventing text.
        question.pop('contextText', None)
    for option in question['options']:
        option['text'] = option_text[option['letter']]
    question['optionsIncludedInStem'] = False
    return question


def run(manifest, catalog, variants=None, question_numbers=None):
    result = copy.deepcopy(manifest)
    sources = {v['id']: v for p in catalog.get('papers', []) if p.get('subject') == 'Professional Chinese' and not p.get('practiceUnavailable') for v in p.get('variants', []) if not v.get('practiceUnavailable')}
    report = {'enrichedQuestions': 0, 'unchangedQuestions': 0, 'variants': {}, 'reasons': {}}
    reasons = Counter()
    for paper in result.get('papers', []):
        vid = paper.get('variantId')
        if vid not in sources or (variants and vid not in variants):
            continue
        source = ROOT / 'public' / sources[vid]['url'].lstrip('/')
        counts = {'enriched': 0, 'unchanged': 0, 'failures': []}
        with pdfplumber.open(source) as pdf:
            reader = NativeReader(pdf)
            for i, question in enumerate(paper.get('questions', [])):
                if question_numbers and question.get('number') not in question_numbers:
                    continue
                try:
                    paper['questions'][i] = enrich_question(reader, question)
                    counts['enriched'] += 1
                except UnsafeText as exc:
                    reason = str(exc)
                    counts['unchanged'] += 1
                    counts['failures'].append({'number': question.get('number'), 'reason': reason})
                    reasons[reason] += 1
        report['variants'][vid] = counts
        report['enrichedQuestions'] += counts['enriched']
        report['unchangedQuestions'] += counts['unchanged']
    report['reasons'] = dict(reasons)
    return result, report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, default=ROOT / 'src/data/extractedQuestions.json')
    parser.add_argument('--catalog', type=Path, default=ROOT / 'src/data/pastPapers.json')
    parser.add_argument('--variant', action='append', help='Process only this variant ID (repeatable).')
    parser.add_argument('--question', type=int, action='append', help='Process only these original question numbers (repeatable).')
    destinations = parser.add_mutually_exclusive_group()
    destinations.add_argument('--write', action='store_true', help='Replace the input manifest; run only after the extractor has finished.')
    destinations.add_argument('--output', type=Path, help='Write an enriched copy to a separate review path.')
    parser.add_argument('--report', type=Path, help='Write detailed JSON counts and fail-closed reasons.')
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text())
    catalog = json.loads(args.catalog.read_text())
    result, report = run(manifest, catalog, set(args.variant or []), set(args.question or []))
    destination = args.manifest if args.write else args.output
    if destination:
        destination.parent.mkdir(parents=True, exist_ok=True)
        temporary = destination.with_name(destination.name + '.native-text.tmp')
        temporary.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
        temporary.replace(destination)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'mode': 'write' if destination else 'dry-run', 'output': str(destination) if destination else None, **report}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
