#!/usr/bin/env python3
"""Copy supplied CSCA documents unchanged and create the local practice catalog.

Run with the bundled Python (pypdf). This imports source files, never rewrites a
PDF, removes a watermark, fabricates a question, or extracts an automatic key.
Question-number overrides below were checked against the supplied documents.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import shutil
from pathlib import Path

from pypdf import PdfReader

logging.getLogger('pypdf').setLevel(logging.ERROR)

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCES = [
    Path('/Users/shreyayadav/Downloads/1月真题2026'),
    Path('/Users/shreyayadav/Downloads/CSCA 入学考试'),
    Path('/Users/shreyayadav/Downloads/考试大纲Syllabus'),
]


def numbers(last: int, missing: tuple[int, ...] = ()) -> list[int]:
    return [n for n in range(1, last + 1) if n not in missing]


def doc(prefix: str, label: str, language: str, **extra) -> dict:
    return {'prefix': prefix, 'label': label, 'language': language, **extra}


PAPERS = [
    {
        'id': '2026-04-mathematics', 'session': 'April 2026', 'date': '2026-04-25',
        'subject': 'Mathematics', 'questionNumbers': numbers(48),
        'variants': [doc('5415e2d968', 'English & Chinese', 'bilingual', containsSolutions=True, solutionsStartPage=7)],
        'answers': [],
        'notes': 'This supplied PDF includes its answer key and explanations, starting on page 7. The original pages are preserved.',
    },
    {
        'id': '2026-04-physics', 'session': 'April 2026', 'date': '2026-04-25',
        'subject': 'Physics', 'questionNumbers': numbers(48),
        'variants': [doc('2c3878b445', 'English & Chinese', 'bilingual', containsSolutions=True, solutionsStartPage=10)],
        'answers': [],
        'notes': 'This supplied PDF includes answers and explanations, starting on page 10. The original pages are preserved.',
    },
    {
        'id': '2026-04-chemistry', 'session': 'April 2026', 'date': '2026-04-25',
        'subject': 'Chemistry', 'questionNumbers': numbers(48, (22, 33, 34, 38, 40, 42)),
        'variants': [
            doc('8742779961', 'English & Chinese', 'bilingual'),
            doc('3ad57869f7', 'Alternate source with solutions', 'bilingual', containsSolutions=True, solutionsStartPage=11),
        ],
        'answers': [doc('dfbe85cabf', 'English & Chinese explanations', 'bilingual')],
        'notes': 'The supplied reconstruction contains 42 questions, retaining labels through 48. Questions 22, 33, 34, 38, 40 and 42 are absent. No replacement questions have been added.',
    },
    {
        'id': '2026-04-chinese-stem', 'session': 'April 2026', 'date': '2026-04-25',
        'subject': 'Professional Chinese', 'track': 'STEM', 'questionNumbers': numbers(80),
        'variants': [doc('7f2733ca01', 'Chinese', 'zh')],
        'answers': [doc('1b7cd34c10', 'Chinese answers & explanations', 'zh')],
    },
    {
        'id': '2026-04-chinese-humanities', 'session': 'April 2026', 'date': '2026-04-25',
        'subject': 'Professional Chinese', 'track': 'Humanities', 'questionNumbers': numbers(80),
        'variants': [doc('fb9ecd5d08', 'Chinese', 'zh')],
        'answers': [doc('4921427a6f', 'Chinese answers & explanations', 'zh')],
        'notes': 'The supplied answer document notes several printing issues in the question paper. The question pages have been left unchanged.',
    },
    {
        'id': '2026-03-mathematics', 'session': 'March 2026', 'date': '2026-03-15',
        'subject': 'Mathematics', 'questionNumbers': numbers(48),
        'variants': [doc('e14b15b71d', 'English', 'en'), doc('b48db3bf69', 'Chinese', 'zh')],
        'answers': [doc('4762a5a1c2', 'English explanations', 'en'), doc('ec086a8707', 'Chinese explanations', 'zh')],
    },
    {
        'id': '2026-03-physics', 'session': 'March 2026', 'date': '2026-03-15',
        'subject': 'Physics', 'questionNumbers': numbers(48, (36, 45, 47)),
        'variants': [
            doc('ab6a9d1b7b', 'English', 'en', optionLetters=list('ABCDE')),
            doc('6ed9a70410', 'Chinese (partial source)', 'zh', questionNumbers=numbers(48, (7, 9, 12, 16, 28, 29, 33, 34, 36, 40, 45, 46, 47))),
        ],
        'answers': [doc('edb48acfc5', 'English explanations', 'en'), doc('de53b59c68', 'Chinese explanations', 'zh')],
        'notes': 'The English source omits questions 36, 45 and 47. The Chinese source omits additional numbers. Original numbering is retained; the English source also prints an E option in question 40.',
    },
    {
        'id': '2026-03-chemistry', 'session': 'March 2026', 'date': '2026-03-15',
        'subject': 'Chemistry', 'questionNumbers': numbers(48, (28,)),
        'variants': [doc('407dcc92ed', 'English', 'en'), doc('cafbd1313e', 'Chinese', 'zh')],
        'answers': [doc('e2f602063c', 'English explanations', 'en'), doc('78db60ee48', 'Chinese explanations', 'zh')],
        'notes': 'Question 28 is absent from the supplied question documents. Some recalled questions are incomplete in the source; their wording has been preserved.',
    },
    {
        'id': '2026-03-chinese-stem', 'session': 'March 2026', 'date': '2026-03-15',
        'subject': 'Professional Chinese', 'track': 'STEM', 'questionNumbers': numbers(80),
        'variants': [doc('d94ea91321', 'Chinese', 'zh', containsSolutions=True, solutionsStartPage=7)],
        'answers': [],
        'notes': 'The supplied PDF contains its reference answer key on page 7, alongside the final reading questions.',
    },
    {
        'id': '2026-03-chinese-humanities', 'session': 'March 2026', 'date': '2026-03-15',
        'subject': 'Professional Chinese', 'track': 'Humanities', 'questionNumbers': numbers(80, (36, 38)),
        'variants': [doc('71bc579fb4', 'Chinese', 'zh', containsSolutions=True, solutionsStartPage=8)],
        'answers': [],
        'notes': 'The source explicitly marks questions 36 and 38 as missing. Its reference answers begin on page 8. Missing questions have not been replaced.',
    },
    {
        'id': '2026-01-mathematics', 'session': 'January 2026', 'date': '2026-01-25',
        'subject': 'Mathematics', 'questionNumbers': numbers(48),
        'variants': [doc('6e073f2571', 'English', 'en'), doc('79c03a3a58', 'Chinese', 'zh')],
        'answers': [doc('e57cd4668f', 'English explanations', 'en'), doc('eba5f37182', 'Chinese explanations', 'zh')],
    },
    {
        'id': '2026-01-physics', 'session': 'January 2026', 'date': '2026-01-25',
        'subject': 'Physics', 'questionNumbers': numbers(48),
        'variants': [doc('77e08513fb', 'English', 'en'), doc('8d319908aa', 'Chinese', 'zh')],
        'answers': [doc('2aa2f9a920', 'English explanations', 'en'), doc('0841daa0f6', 'Chinese explanations', 'zh')],
    },
    {
        'id': '2026-01-chemistry', 'session': 'January 2026', 'date': '2026-01-25',
        'subject': 'Chemistry', 'questionNumbers': numbers(48),
        'variants': [doc('9f9eaca574', 'English', 'en'), doc('5a3affd100', 'Chinese', 'zh')],
        'answers': [doc('9fcc0d18fb', 'English explanations', 'en'), doc('552bf2a179', 'Chinese explanations', 'zh')],
    },
    {
        'id': '2026-01-chinese-stem', 'session': 'January 2026', 'date': '2026-01-25',
        'subject': 'Professional Chinese', 'track': 'STEM', 'questionNumbers': numbers(80, (2, 5, 8, 33)),
        'variants': [doc('da2ce2a54d', 'Chinese (partial source)', 'zh')],
        'answers': [doc('b62f691be6', 'Chinese explanations', 'zh')],
        'notes': 'The supplied paper omits questions 2, 5, 8 and 33. Its answer document uses inconsistent numbering in the opening section, so compare against the printed question text.',
    },
    {
        'id': '2026-01-chinese-humanities', 'session': 'January 2026', 'date': '2026-01-25',
        'subject': 'Professional Chinese', 'track': 'Humanities', 'questionNumbers': numbers(80),
        'variants': [doc('7b465c01ad', 'Chinese', 'zh', containsSolutions=True, solutionsStartPage=8)],
        'answers': [],
        'notes': 'The supplied PDF includes its answer key on page 8. Some sections use options A through J.',
    },
    {
        'id': '2025-12-mathematics', 'session': 'December 2025', 'date': '2025-12-21',
        'subject': 'Mathematics', 'questionNumbers': numbers(48),
        'variants': [
            doc('b75391637e', 'English', 'en'),
            doc('a32906481b', 'English & Chinese (alternate version)', 'bilingual', practiceUnavailable=True, notes='This alternate source repeats the label 12 and omits the label 13. It is available as an original document only because its question numbers cannot be mapped unambiguously to an answer sheet. Question and option order differs from the English source.'),
        ],
        'answers': [doc('d208e0c8b9', 'Supplied worked solutions', 'zh')],
        'notes': 'Supplied versions differ in question and option order. Use the matching printed solution carefully; no automatic answer key has been inferred.',
    },
    {
        'id': '2025-12-physics', 'session': 'December 2025', 'date': '2025-12-21',
        'subject': 'Physics', 'questionNumbers': numbers(48, (34,)),
        'variants': [
            doc('58f3a29514', 'English with worked notes', 'en', containsSolutions=True),
            doc('fc44b588f4', 'Chinese with worked notes', 'zh', containsSolutions=True),
        ],
        'answers': [],
        'notes': 'Both supplied reconstructions include some worked notes among the questions and omit question 34. The original pages and numbering are retained.',
    },
    {
        'id': '2025-12-chemistry', 'session': 'December 2025', 'date': '2025-12-21',
        'subject': 'Chemistry', 'questionNumbers': numbers(48),
        'variants': [doc('a47a1776cf', 'English', 'en'), doc('1591d62128', 'Chinese', 'zh')],
        'answers': [doc('aea4cf8253', 'English explanations', 'en'), doc('0da69d74b5', 'Chinese explanations', 'zh')],
    },
    {
        'id': '2025-12-chinese-stem', 'session': 'December 2025', 'date': '2025-12-21',
        'subject': 'Professional Chinese', 'track': 'STEM', 'questionNumbers': [],
        'questionCount': None, 'practiceUnavailable': True,
        'variants': [doc('66249b8aad', 'Chinese (incomplete source)', 'zh')],
        'answers': [{'filenameMatch': '理科中文12月答案.jpg', 'label': 'Supplied answer image', 'language': 'zh'}],
        'notes': 'This supplied PDF is incomplete: most Chinese question text is missing from the visible pages. It is kept as a source reference only; missing questions have not been reconstructed.',
    },
    {
        'id': '2025-12-chinese-humanities', 'session': 'December 2025', 'date': '2025-12-21',
        'subject': 'Professional Chinese', 'track': 'Humanities', 'questionNumbers': numbers(80),
        'variants': [doc('fc47690f96', 'Chinese', 'zh')],
        'answers': [doc('fd70e823af', 'Chinese answers', 'zh')],
    },
]

SYLLABI = [
    ('05d0055a09', 'Mathematics', None, 'en'),
    ('bf57b68fbe', 'Mathematics', None, 'zh'),
    ('5b7128c5d0', 'Physics', None, 'en'),
    ('ee23bb6fed', 'Physics', None, 'zh'),
    ('e43e0fa660', 'Chemistry', None, 'en'),
    ('e9184bc88e', 'Chemistry', None, 'zh'),
    ('774026277e', 'Professional Chinese', 'STEM', 'zh'),
    ('46c85e0bd9', 'Professional Chinese', 'Humanities', 'zh'),
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', action='append', type=Path, help='Supplied source directory (repeatable).')
    args = parser.parse_args()
    sources = args.source or DEFAULT_SOURCES
    inventory = []
    for source in sources:
        if not source.is_dir():
            raise FileNotFoundError(f'Source directory not found: {source}')
        for path in sorted(source.rglob('*')):
            if not path.is_file() or path.suffix.lower() not in ('.pdf', '.jpg', '.jpeg', '.png'):
                continue
            raw = path.read_bytes()
            inventory.append({'path': path, 'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw)})

    selected_hashes = set()
    copied = {}
    used_sources = []

    def import_file(spec: dict, file_id: str, folder: str) -> dict:
        matches = [entry for entry in inventory if
                   (spec.get('prefix') and entry['sha256'].startswith(spec['prefix'])) or
                   (spec.get('filenameMatch') and entry['path'].name == spec['filenameMatch'])]
        if not matches:
            raise ValueError(f'Supplied source not found for {file_id}: {spec}')
        selected = matches[0]
        if len({entry['sha256'] for entry in matches}) != 1:
            raise ValueError(f'Ambiguous source selector for {file_id}')
        path = selected['path']
        sha = selected['sha256']
        selected_hashes.add(sha)
        if sha not in copied:
            filename = f'{file_id}{path.suffix.lower()}'
            destination = ROOT / 'public' / folder / filename
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, destination)
            if hashlib.sha256(destination.read_bytes()).hexdigest() != sha:
                raise RuntimeError(f'Copied file did not match source: {destination}')
            copied[sha] = f'/{folder}/{filename}'
            used_sources.append({'source': str(path), 'destination': str(destination.relative_to(ROOT)), 'sha256': sha, 'bytes': selected['bytes']})
        result = {
            'id': file_id,
            'label': spec['label'],
            'language': spec['language'],
            'url': copied[sha],
            'filename': path.name,
            'pageCount': len(PdfReader(path).pages) if path.suffix.lower() == '.pdf' else 1,
            'mimeType': 'application/pdf' if path.suffix.lower() == '.pdf' else 'image/jpeg',
            'sha256': sha,
            'bytes': selected['bytes'],
        }
        result.update({key: value for key, value in spec.items() if key not in ('prefix', 'filenameMatch', 'label', 'language')})
        if 'questionNumbers' in result:
            result['questionCount'] = len(result['questionNumbers'])
        return result

    papers = []
    for definition in PAPERS:
        paper = {key: value for key, value in definition.items() if key not in ('variants', 'answers')}
        paper['title'] = paper['subject'] + (f" · {paper['track']}" if paper.get('track') else '')
        paper['durationMinutes'] = 90 if paper['subject'] == 'Professional Chinese' else 60
        paper.setdefault('questionCount', len(paper['questionNumbers']))
        paper['lastQuestionNumber'] = 80 if paper['subject'] == 'Professional Chinese' else 48
        paper['optionLetters'] = list('ABCDEFGHIJ') if paper['subject'] == 'Professional Chinese' else list('ABCD')
        paper['variants'] = []
        for index, spec in enumerate(definition['variants'], 1):
            variant = import_file(spec, f"{paper['id']}-paper-{index}", 'papers')
            variant.setdefault('questionNumbers', paper['questionNumbers'])
            variant.setdefault('questionCount', paper['questionCount'])
            paper['variants'].append(variant)
        paper['answers'] = [import_file(spec, f"{paper['id']}-answers-{index}", 'papers')
                            for index, spec in enumerate(definition['answers'], 1)]
        papers.append(paper)

    syllabi = []
    for prefix, subject, track, language in SYLLABI:
        slug = subject.lower().replace(' ', '-') + (f'-{track.lower()}' if track else '')
        item = import_file(doc(prefix, 'English' if language == 'en' else 'Chinese', language), f'2025-{slug}-{language}', 'syllabi')
        item.update({'title': f"{subject}{f' · {track}' if track else ''} syllabus (2025)", 'subject': subject})
        if track:
            item['track'] = track
        syllabi.append(item)

    ignored_reasons = {
        'f03e6d32ca': 'Sample paper, not an actual past-session paper.',
        '177e40e309': 'Redundant watermarked source of the January Mathematics English paper; the supplied question PDF is retained.',
        '14b84a88cb': 'Redundant watermarked source of the January Physics English paper; the supplied question PDF is retained.',
        'b27e97317e': 'Alternate copy of the January Chemistry English question paper; the supplied En Q document is retained.',
        '0d88537971': 'Misfiled Mathematics PDF in the March Humanities folder, with the same questions as the retained March Mathematics source.',
        '3bcb1c1414': 'Shorter partial English version of the March Physics paper; the more complete supplied version is retained.',
    }
    excluded = []
    seen = set()
    for entry in inventory:
        sha = entry['sha256']
        if sha in selected_hashes or sha in seen:
            continue
        seen.add(sha)
        reason = next((v for p, v in ignored_reasons.items() if sha.startswith(p)), 'Supporting non-paper source.')
        excluded.append({'filename': entry['path'].name, 'sha256': sha, 'reason': reason})
    output = {'papers': papers, 'syllabi': syllabi, 'excluded': excluded}
    # Check every exposed document URL against the exact source bytes before
    # replacing the catalog that the application imports.
    exposed = [file for paper in papers for file in paper['variants'] + paper['answers']] + syllabi
    for item in exposed:
        destination = ROOT / 'public' / item['url'].lstrip('/')
        if not destination.is_file() or hashlib.sha256(destination.read_bytes()).hexdigest() != item['sha256']:
            raise RuntimeError(f"Catalog URL is missing or differs from source: {item['url']}")
    if len({paper['id'] for paper in papers}) != len(papers):
        raise ValueError('Duplicate paper id')
    for paper in papers:
        if paper['questionCount'] is not None and paper['questionCount'] != len(paper['questionNumbers']):
            raise ValueError(f"Question-number mismatch in {paper['id']}")
        for variant in paper['variants']:
            if variant['questionCount'] is not None and variant['questionCount'] != len(variant['questionNumbers']):
                raise ValueError(f"Question-number mismatch in {variant['id']}")
    target = ROOT / 'src/data/pastPapers.json'
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n')
    audit_dir = ROOT / 'tmp/pdf-inventory'
    audit_dir.mkdir(parents=True, exist_ok=True)
    (audit_dir / 'import-audit.json').write_text(json.dumps({'sources': [str(p) for p in sources], 'files': used_sources, 'sourceFileCount': len(inventory), 'uniqueSourceCount': len({i['sha256'] for i in inventory})}, ensure_ascii=False, indent=2) + '\n')
    print(f"Imported {len(papers)} paper groups, {sum(len(p['variants']) for p in papers)} question documents, {sum(len(p['answers']) for p in papers)} separate answer documents, {len(syllabi)} syllabi.")
    print(f"Verified {len(copied)} byte-identical document copies, {sum(item['bytes'] for item in used_sources):,} bytes.")
    print(f"Practice available for {sum(not p.get('practiceUnavailable') for p in papers)} papers; one incomplete supplied PDF retained as a source reference.")


if __name__ == '__main__':
    main()
