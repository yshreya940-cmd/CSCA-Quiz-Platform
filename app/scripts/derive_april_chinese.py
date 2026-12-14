#!/usr/bin/env python3
"""Derive a Chinese view from the same April bilingual question geometry.

OCR only locates the first Chinese line. Every visible formula and option is
rendered from the PDF, never transcribed or translated. Requires the inspected
OCR caches prepared under tmp/pdfs/coverage-review/ocr/apr-math/.
"""
import copy
import importlib.util
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('extract',root/'scripts/extract_paper_questions.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
original = '2026-04-mathematics-paper-1'
vid = '2026-04-mathematics-paper-2'
path = root/'src/data/extractedQuestions.json'
data = json.loads(path.read_text())
source = next(p for p in data['papers'] if p['variantId']==original)
catalog = json.loads((root/'src/data/pastPapers.json').read_text())
variant = next(v for p in catalog['papers'] for v in p['variants'] if v['id']==vid)
pdf_path = root/'public'/variant['url'].lstrip('/')
pages = m.page_layout(pdf_path,vid)['pages']
ocr = {}
for page in pages[:7]:
    raw = json.loads((root/f'tmp/pdfs/coverage-review/ocr/apr-math/page-{page["page"]:02}.json').read_text())
    sy = page['height']/raw['height']
    ocr[page['page']] = [{'text':l['text'],'top':l['bbox'][1]*sy,'bottom':l['bbox'][3]*sy} for l in raw['lines']]
questions=[]
proof=[]
with m.pdfium.PdfDocument(pdf_path) as pdf:
    for item in source['questions']:
        question = copy.deepcopy(item)
        question['id'] = f'{vid}-q{item["number"]}'
        candidates=[]
        for i,image in enumerate(item['stemImages']):
            lines=[l for l in ocr[image['page']] if l['top']>=image['bbox'][1]-1 and l['top']<image['bbox'][3]]
            option_top=min([l['top'] for l in lines if re.match(r'^[（(]\s*A\s*[）)]',l['text'])]+[image['bbox'][3]])
            candidates.extend((i,l) for l in lines if l['top']<option_top and re.match(r'^[\s\d.．]*(?:设|若|已知|下列|不等式|函数|在|过|一个|椭圆|直线)',l['text']))
        if item['number']==46:
            # OCR omitted this clear Chinese line. Boundary checked against
            # the original rendered source, directly above option A.
            candidates=[(0,{'top':324.0,'text':'Visually checked Chinese stem boundary; OCR omitted this line.'})]
        if not candidates and item['number'] in (7,30,35):
            # These three stems contain only a formula. The source repeats the
            # same formula on its Chinese line, without any Chinese words.
            first_image=item['stemImages'][0]
            lines=[l for l in ocr[first_image['page']] if l['top']>=first_image['bbox'][1]-1 and l['bottom']<=first_image['bbox'][3]+1]
            assert len(lines)>=2 and re.match(r'^'+str(item['number'])+r'[.．]',lines[0]['text'])
            candidates=[(0,lines[1])]
        assert candidates,(item['number'],'No Chinese line in original question region')
        start_index,chinese = min(candidates,key=lambda pair:(pair[0],pair[1]['top']))
        first = item['stemImages'][start_index]
        boxes=[{'page':image['page'],'bbox':image['bbox'][:]} for image in item['stemImages'][start_index:]]
        boxes[0]['bbox'][1]=max(boxes[0]['bbox'][1],chinese['top']-4)
        if item['number']==12:
            # The preceding English fraction descends beside this Chinese
            # line. Its right-hand fragment lies beyond all Chinese content
            # and all four options; exclude that separate English column.
            boxes[0]['bbox'][2]=500
        question['stemImages']=[m.save_crop(pdf,pages,vid,item['number'],f'stem-{i+1}',b) for i,b in enumerate(boxes)]
        question['extractionNotes']='Chinese question lines and unchanged original options from the supplied bilingual April paper.'
        questions.append(question)
        proof.append({'number':item['number'],'page':first['page'],'originalTop':first['bbox'][1],'chineseTop':chinese['top'],'locator':chinese['text'],'boxes':boxes})
assert len(questions)==48
data['papers']=[p for p in data['papers'] if p['variantId']!=vid]+[{**source,'variantId':vid,'questions':questions}]
path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
key_path=root/'server/data/pastPaperAnswerKeys.json'
keys=json.loads(key_path.read_text())
keys[vid]=copy.deepcopy(keys[original])
for key in keys[vid].values(): key['notes']='Same original question and option order as the bilingual April source; only the English stem lines are omitted in this view.'
key_path.write_text(json.dumps(keys,ensure_ascii=False,indent=2)+'\n')
proof_path=root/'tmp/pdfs/coverage-review/april-chinese-geometry.json'
proof_path.write_text(json.dumps(proof,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'chineseQuestions':len(questions),'verifiedKeys':len(keys[vid]),'geometry':str(proof_path.relative_to(root))}))
