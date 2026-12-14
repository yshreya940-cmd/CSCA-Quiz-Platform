#!/usr/bin/env python3
"""Repair source crops containing a following section's heading.

Only source rectangles change. IDs, numbering, choice labels/text, answer keys,
question order, and all unaffected question objects are preserved. Original
assets remain available to saved attempts and open browser tabs.
"""
import copy
import importlib.util
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('audit',ROOT/'scripts/audit_question_crops.py')
audit=importlib.util.module_from_spec(spec);spec.loader.exec_module(audit)
m=audit.m

def main():
    report=m.read_json(ROOT/'tmp/pdfs/crop-boundary-audit.json')
    findings=report['findings']
    if not findings:
        print(json.dumps({'questionsRepaired':0,'imagesRepaired':0}))
        return
    data_path=ROOT/'src/data/extractedQuestions.json';data=m.read_json(data_path)
    catalog=m.read_json(ROOT/'src/data/pastPapers.json')
    variants={v['id']:v for p in catalog['papers'] for v in p['variants']}
    target_urls={f['image']['url'] for f in findings}
    target_ids={f['questionId'] for f in findings}
    boundary_path=ROOT/'scripts/question-boundaries.json';boundaries=m.read_json(boundary_path)
    changes=[]
    for paper in data['papers']:
        vid=paper['variantId']
        if not any(q['id'] in target_ids for q in paper['questions']):continue
        pages=audit.layouts(variants[vid])
        with m.pdfium.PdfDocument(ROOT/'public'/variants[vid]['url'].lstrip('/')) as pdf:
            for question in paper['questions']:
                if question['id'] not in target_ids:continue
                before=copy.deepcopy(question)
                sections=[('stem',question['stemImages']),('context',question.get('contextImages',[]))]+[(f'option-{option["letter"]}',option.get('images',[])) for option in question['options']]
                entry=boundaries.setdefault(vid,{}).setdefault(str(question['number']),{})
                first=next(image for _,images in sections for image in images)
                position=question.get('sourcePosition',[first['page'],first['bbox'][1]])
                entry.update(page=position[0],bbox=[0,position[1],pages[position[0]-1]['width'],position[1]+5],assetRevision='heading-cleanup-v1')
                # save_crop reads this metadata for a unique, immutable URL.
                m.write_json(boundary_path,boundaries)
                for tag,images in sections:
                    retained=[]
                    for index,image in enumerate(images):
                        if image['url'] not in target_urls:
                            retained.append(image)
                            continue
                        role='option' if tag.startswith('option-') else tag
                        corrected=m.trim_unrelated_headings(pages,[{'page':image['page'],'bbox':image['bbox']}],question['number'],role)
                        if not corrected or not m.has_rendered_ink(pdf,pages,vid,corrected[0]):
                            assert role!='option',(question['id'],tag,'Refusing to remove an original option')
                            changes.append({'questionId':question['id'],'variantId':vid,'number':question['number'],'role':role,'old':copy.deepcopy(image),'new':None})
                            continue
                        box=corrected[0]
                        assert box['bbox'][:3]==image['bbox'][:3]
                        assert image['bbox'][1]+5<box['bbox'][3]<image['bbox'][3]
                        result=m.save_crop(pdf,pages,vid,question['number'],f'{tag}-{index+1}',box)
                        changes.append({'questionId':question['id'],'variantId':vid,'number':question['number'],'role':role,'old':copy.deepcopy(image),'new':result})
                        retained.append(result)
                    images[:]=retained
                # Persist exact source rectangles so the standard extractor
                # cannot reintroduce the intruding heading on a later run.
                entry['stemBoxes']=[{'page':i['page'],'bbox':i['bbox']} for i in question['stemImages']]
                entry['contextBoxes']=[{'page':i['page'],'bbox':i['bbox']} for i in question.get('contextImages',[])]
                entry['optionLetters']=[o['letter'] for o in question['options']]
                if any(o.get('images') for o in question['options']):
                    entry['optionBoxes']={o['letter']:[{'page':i['page'],'bbox':i['bbox']} for i in o.get('images',[])] for o in question['options']}
                assert [o['letter'] for o in before['options']]==[o['letter'] for o in question['options']]
                assert before['id']==question['id'] and before['number']==question['number']
                assert question['stemImages'] or question.get('stemText') or question.get('contextImages') or question.get('contextText'),question['id']
                question['sourcePages']=sorted({i['page'] for _,images in sections for i in images})
    m.write_json(boundary_path,boundaries)
    m.write_json(data_path,data)
    output=ROOT/'tmp/heading-cleanup-20261027/repairs.json';m.write_json(output,changes)
    print(json.dumps({'questionsRepaired':len(target_ids),'imagesRepaired':len(changes),'report':str(output.relative_to(ROOT))}))
if __name__=='__main__':main()
