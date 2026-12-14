"""Copy explicit supplied answer letters; never solve, repair, or invent a key.

Reads catalog and PDF text inventory produced during source inspection. Manual
image-only transcriptions below are tied to a visible original-page reference.
"""
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
CATALOG = json.loads((ROOT / 'src/data/pastPapers.json').read_text())
DOCS = {d['id']: d for p in CATALOG['papers'] for d in p['variants'] + p['answers']}
VARIANTS = {v['id']: v for p in CATALOG['papers'] for v in p['variants']}
OUTPUT = {variant: {} for variant in VARIANTS}
AUDIT = {'method': 'Explicit letters copied from supplied answer documents; no answers solved or inferred.', 'sources': [], 'skipped': []}


def text_for(doc_id):
    doc = DOCS[doc_id]
    return (ROOT / 'tmp/pdf-inventory' / (doc['sha256'][:16] + '.txt')).read_text().replace('\u200b', '')


def page_at(text, offset):
    pages = re.findall(r'--- PAGE (\d+) ---', text[:offset])
    return int(pages[-1]) if pages else 1


def source_at(doc_id, text, offset):
    return DOCS[doc_id]['url'] + '#page=' + str(page_at(text, offset))


def parse_blocks(doc_id, heading=r'(?m)^[ \t]*([1-9]\d?)\.(?!\d)[ \t]*'):
    text = text_for(doc_id)
    starts = list(re.finditer(heading, text))
    found = {}
    for index, match in enumerate(starts):
        number = int(match[1])
        stop = starts[index + 1].start() if index + 1 < len(starts) else len(text)
        block = text[match.end():stop]
        answer = re.search(r'(?:answer|答案)\s*[：:]\s*[（(]?\s*([A-Ja-j])(?![A-Za-z0-9])', block, re.I)
        if not answer:
            continue
        value = {'answer': answer[1].upper(), 'source': source_at(doc_id, text, match.end() + answer.start())}
        if number in found and found[number]['answer'] != value['answer']:
            AUDIT['skipped'].append({'source': doc_id, 'question': number, 'reason': 'Conflicting duplicate numeric key labels in source.'})
            continue
        found[number] = value
    return found


def parse_inline(doc_id, start_page):
    text = text_for(doc_id)
    start = text.index(f'--- PAGE {start_page} ---')
    found = {}
    last_number = 0
    for match in re.finditer(r'(?<!\d)(\d{1,2})\s*[.．]\s*([A-J])(?=\b|\d)', text[start:]):
        number = int(match[1])
        if number <= last_number:
            AUDIT['skipped'].append({'source': doc_id, 'printedQuestion': number, 'reason': 'Out-of-order duplicate answer label; presumed intended numbering has not been reconstructed.'})
            continue
        last_number = number
        found[number] = {'answer': match[2], 'source': source_at(doc_id, text, start + match.start())}
    return found


def parse_brackets(doc_id):
    text = text_for(doc_id)
    return {int(m[1]): {'answer': m[2], 'source': source_at(doc_id, text, m.start())}
            for m in re.finditer(r'(?m)^\s*(\d+)\.\s*【([A-J])】', text)}


def assign(variant_id, doc_id, keys, skip=None):
    skip = skip or {}
    allowed = set(VARIANTS[variant_id].get('questionNumbers', []))
    for number, value in keys.items():
        if number not in allowed:
            continue
        if number in skip:
            AUDIT['skipped'].append({'variantId': variant_id, 'question': number, 'source': doc_id, 'reason': skip[number]})
            continue
        OUTPUT[variant_id][str(number)] = value
    AUDIT['sources'].append({'variantId': variant_id, 'answerDocument': doc_id, 'sourceSha256': DOCS[doc_id]['sha256'], 'verifiedCount': len(OUTPUT[variant_id]), 'missingQuestionNumbers': sorted(allowed - {int(n) for n in OUTPUT[variant_id]})})


# January Mathematics: both supplied keys agree on their explicit labels, except
# Q37's D header contradicts a later statement that B is correct.
for suffix in (1, 2):
    doc_id = f'2026-01-mathematics-answers-{suffix}'
    assign(f'2026-01-mathematics-paper-{suffix}', doc_id, parse_blocks(doc_id), {
        37: 'Answer header D conflicts with explanation later explicitly correcting the answer to B.'})

# January Physics. The English key has some OCR-corrupted numeric labels; only
# clean, explicit labels are copied. The Chinese paper Q44 has v2=2 m/s while the
# supplied answer explanation uses v2=1 m/s, so it is not graded against that key.
physics_skip = {9: 'No answer letter supplied; source discusses possible graph types instead.',
                18: 'Supplied explanation disputes its own answer and speculates about printing errors.',
                45: 'Supplied explanation explicitly says mass distribution/answer may differ.'}
zh_physics = '2026-01-physics-answers-2'
assign('2026-01-physics-paper-2', zh_physics, parse_blocks(zh_physics), {
    **physics_skip, 44: 'Question version differs: paper has rebound speed 2 m/s; key explanation uses 1 m/s.'})
en_physics = '2026-01-physics-answers-1'
en_text = text_for(en_physics)
en_keys = {}
last_number = 0
for match in re.finditer(r'(?m)^[ \t]*(\d{1,2})[. \t]+(?:answer)\s*[：:]\s*[（(]?\s*([A-Da-d])', en_text, re.I):
    number = int(match[1])
    if number <= last_number:
        continue
    last_number = number
    en_keys[number] = {'answer': match[2].upper(), 'source': source_at(en_physics, en_text, match.start())}
assign('2026-01-physics-paper-1', en_physics, en_keys, physics_skip)

# January Chemistry: question numbers and A-D order match their own supplied key.
for suffix in (1, 2):
    doc_id = f'2026-01-chemistry-answers-{suffix}'
    keys = parse_blocks(doc_id, r'(?m)^[ \t]*(?:Question|问题)\s*(\d+)[ \t]*')
    assign(f'2026-01-chemistry-paper-{suffix}', doc_id, keys, {
        25: 'Key presumes a change from cuprous oxide to cupric oxide in the question.',
        35: 'Key explicitly presumes a saturated/unsaturated printing error.',
        47: 'Key explanation explicitly states its answer is speculative and the question may be erroneous.'})

# January STEM key labels its first seven entries 1-7, but its own section title
# names the original paper labels 1,3,4,6,7,9,10. Stems/options were checked to
# establish these seven exact correspondences rather than shift the whole paper.
stem_doc = '2026-01-chinese-stem-answers-1'
stem_text = text_for(stem_doc)
stem_keys = {}
first_labels = {1: 1, 2: 3, 3: 4, 4: 6, 5: 7, 6: 9, 7: 10}
for match in re.finditer(r'(?m)^\s*(\d+)\.\s*答案\s*[：:]\s*([A-J])', stem_text):
    printed = int(match[1])
    number = first_labels.get(printed, printed)
    stem_keys[number] = {'answer': match[2], 'source': source_at(stem_doc, stem_text, match.start())}
    if printed in first_labels and number != printed:
        stem_keys[number]['notes'] = f'Source key item {printed}; original paper question {number}, verified by matching stem and choices.'
assign('2026-01-chinese-stem-paper-1', stem_doc, stem_keys)

humanities_doc = '2026-01-chinese-humanities-paper-1'
assign(humanities_doc, humanities_doc, parse_inline(humanities_doc, 8))


# March Mathematics and sciences use explicit numbered answer paragraphs.
for subject in ('mathematics', 'physics', 'chemistry'):
    for suffix in (1, 2):
        doc_id = f'2026-03-{subject}-answers-{suffix}'
        skip = {26: 'Source explicitly corrects its own calculation and says the listed options may be a formatting error.',
                46: 'Source explicitly says this question duplicates Q45 with mismatched options.'} if subject == 'mathematics' else {}
        assign(f'2026-03-{subject}-paper-{suffix}', doc_id, parse_blocks(doc_id), skip)

for track, start_page in (('stem', 7), ('humanities', 8)):
    doc_id = f'2026-03-chinese-{track}-paper-1'
    assign(doc_id, doc_id, parse_inline(doc_id, start_page))

# April Mathematics has a legible explicit 1-48 key table on original page 7.
# This is a manual transcription of that table, not a computed answer set.
april_math = '2026-04-mathematics-paper-1'
april_math_rows = [
    'A C D D D A D D B C',
    'C D B B B D A D C A',
    'B D D D D A D A A C',
    'D D D A A A A D D B',
    'B B D C D B D C',
]
april_math_letters = ' '.join(april_math_rows).split()
assert len(april_math_letters) == 48
assign(april_math, april_math, {i: {'answer': a, 'source': DOCS[april_math]['url'] + '#page=7',
       'notes': 'Transcribed from the supplied original answer table.'}
       for i, a in enumerate(april_math_letters, 1)})

# April Physics is an image-only PDF. Each row below was visually transcribed
# from its explicit numbered "Answer:" labels, retaining the original letters.
april_physics = '2026-04-physics-paper-1'
april_physics_by_page = {
    10: {1: 'D', 2: 'B'},
    11: {3: 'C', 4: 'A', 5: 'B', 6: 'B', 7: 'B', 8: 'D', 10: 'A'},
    12: {12: 'A', 13: 'A', 14: 'A', 15: 'C', 16: 'D', 17: 'C', 18: 'D'},
    13: {19: 'A', 20: 'D', 21: 'D', 22: 'C', 23: 'D', 24: 'A', 25: 'D', 26: 'D', 27: 'B'},
    14: {28: 'C', 29: 'B', 30: 'C', 31: 'C', 32: 'C', 33: 'A', 34: 'A', 35: 'B'},
    15: {36: 'B', 37: 'A', 39: 'C', 40: 'A', 41: 'B', 42: 'D', 43: 'A', 44: 'C'},
    16: {45: 'A', 46: 'B', 47: 'A', 48: 'D'},
}
april_physics_keys = {n: {'answer': a, 'source': DOCS[april_physics]['url'] + '#page=' + str(page),
                         'notes': 'Transcribed from the explicit Answer label on the supplied original page.'}
                      for page, rows in april_physics_by_page.items() for n, a in rows.items()}
assign(april_physics, april_physics, april_physics_keys)
for n in (9, 11, 38):
    AUDIT['skipped'].append({'variantId': april_physics, 'question': n, 'reason': 'Source gives a numerical answer and explicitly flags misprinted/missing choices; no letter mapping inferred.'})

# One owner-authorized practice revision supplies the missing choices. This
# letter belongs only to that revision; it is not an original answer-table label.
practice_revision = next((q for p in json.loads((ROOT / 'src/data/extractedQuestions.json').read_text())['papers']
                         if p['variantId'] == april_physics for q in p['questions']
                         if q['id'] == '2026-04-physics-paper-1-q38-practice-v1'), None)
if practice_revision and practice_revision.get('practiceSupplement'):
    assert next(o['text'] for o in practice_revision['options'] if o['letter'] == 'B') == '9 × 10⁴ N/C'
    OUTPUT[april_physics]['38'] = {
        'answer': 'B', 'source': DOCS[april_physics]['url'] + '#page=15',
        'appliesToQuestionId': '2026-04-physics-paper-1-q38-practice-v1',
        'notes': 'Numerical answer 9 × 10^4 N/C is supplied on page 15. B is its label in the platform-added practice choices B–D, not an original paper label. Existing saved attempts retain their original ungraded result.',
    }

april_chem = '2026-04-chemistry-answers-1'
april_chem_keys = parse_blocks(april_chem, r'(?m)^[ \t]*第[ \t]*(\d+)[ \t]*题')
for suffix in (1, 2):
    assign(f'2026-04-chemistry-paper-{suffix}', april_chem, april_chem_keys)

for track in ('stem', 'humanities'):
    doc_id = f'2026-04-chinese-{track}-answers-1'
    issues = ({53: 'Source explains that the question omits the comparison preposition and uses a closest-intent reading.',
               66: 'Source proposes changing the question wording to make the stated answer grammatical.'}
              if track == 'stem' else
              {5: 'Source identifies a printing/editing problem in this question.',
               57: 'Source identifies duplicated words between stem and options; answer depends on editing the stem.',
               66: 'Source identifies a missing connective in the stem; answer depends on editing the stem.'})
    assign(f'2026-04-chinese-{track}-paper-1', doc_id, parse_brackets(doc_id), issues)

# Some December sources identify correct choices by red type, without an
# "Answer:" label. Preserve the reviewed color-mark transcription separately so
# regeneration needs only the Python standard library. The source hash prevents
# reusing a reviewed color key for a changed or different version of the paper.
color_snapshot = json.loads((ROOT / 'scripts/answer_key_color_snapshot.json').read_text())
for subject in ('physics', 'chemistry'):
    for suffix in (1, 2):
        doc_id = (f'2025-12-physics-paper-{suffix}' if subject == 'physics'
                  else f'2025-12-chemistry-answers-{suffix}')
        reviewed = color_snapshot[doc_id]
        assert reviewed['sourceSha256'] == DOCS[doc_id]['sha256'], f'Color-key source version changed: {doc_id}'
        assign(f'2025-12-{subject}-paper-{suffix}', doc_id,
               {int(n): value for n, value in reviewed['keys'].items()})
        for number in reviewed['omittedQuestionNumbers']:
            if subject == 'physics' and number in (25, 26):
                reason = 'The supplied answer section has two questions labelled 26 and no unambiguous label 25; neither has been renumbered.'
            elif subject == 'physics' and number in (33, 34):
                reason = 'A missing question label makes the colored choice association ambiguous around questions 33-34.'
            elif subject == 'chemistry' and number == 19:
                reason = 'Supplied answer source highlights both A and B in red for this question.'
            else:
                reason = 'No single explicitly marked choice could be associated confidently with this source question label.'
            AUDIT['skipped'].append({'variantId': f'2025-12-{subject}-paper-{suffix}', 'question': number, 'source': doc_id, 'reason': reason})

# December Humanities source questions and explanation key have matching stems
# and original A-D order. December Mathematics versions do not match and are
# deliberately not assigned any cross-version key.
dec_humanities = '2025-12-chinese-humanities-answers-1'
assign('2025-12-chinese-humanities-paper-1', dec_humanities, parse_blocks(dec_humanities))
AUDIT['skipped'].append({'variantId': '2025-12-mathematics-paper-1', 'reason': 'Supplied December Mathematics versions differ; no cross-version answer key inferred.'})
AUDIT['skipped'].append({'variantId': '2025-12-mathematics-paper-2', 'reason': 'Supplied December Mathematics versions differ; no cross-version answer key inferred.'})


def save():
    target = ROOT / 'server/data/pastPaperAnswerKeys.json'
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(OUTPUT, ensure_ascii=False, indent=2) + '\n')
    audit = {**AUDIT, 'variantCountWithKeys': sum(bool(v) for v in OUTPUT.values()),
             'totalVerifiedVariantAnswers': sum(len(v) for v in OUTPUT.values()),
             'variants': {k: len(v) for k, v in OUTPUT.items()}}
    (ROOT / 'tmp/answer-key-audit.json').write_text(json.dumps(audit, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'verified': audit['totalVerifiedVariantAnswers'], 'variantsWithKeys': audit['variantCountWithKeys'], 'counts': audit['variants']}, ensure_ascii=False))


if __name__ == '__main__':
    save()
