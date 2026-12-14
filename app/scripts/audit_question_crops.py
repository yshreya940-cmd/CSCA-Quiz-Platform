#!/usr/bin/env python3
"""Locate unrelated section headings inside published source-question crops.

Reads source PDF text/OCR only as geometry evidence. It never rewrites a
question, a formula, an option or an answer. Findings require source review.
"""
import argparse
import importlib.util
import json
import re
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('extract',ROOT/'scripts/extract_paper_questions.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
RANGE=re.compile(r'(?:第\s*)?(\d{1,2})\s*[-－—–~～至到]\s*(\d{1,2})\s*题|(?:Questions?|Items?)\s+(\d{1,2})\s*[-–—]\s*(\d{1,2})',re.I)
SECTION=re.compile(r'^(?:[一二三四五六七八九十]+\s*[、．.]|第[一二三四五六七八九十]+部分|(?:Part|Section)\s+[IVX\d]+\b)',re.I)
SOLUTION=re.compile(r'^(?:(?:答案|解析|解)\s*(?:Answer|Analysis|Solution)?\s*[:：]|(?:Answer|Analysis|Solution)\s*[:：]|Link to video\s*[:：])',re.I)

def layouts(variant):
    vid=variant['id']
    native=m.page_layout(ROOT/'public'/variant['url'].lstrip('/'),vid)
    result=[]
    for page in native['pages']:
        word_count=sum(len(l.get('words',[])) for l in page['lines'])
        if word_count<15 or vid=='2026-01-physics-paper-2':
            cached=m.ocr_layout(m.RENDERS/vid/f'page-{page["page"]:02}.png',page,None)
            result.append(cached or page)
        else:result.append(page)
    return result

def landmarks(pages):
    found=[]
    for page in pages:
        for line in page['lines']:
            text=line['text'].strip()
            heading=m.heading_info(text)
            kind=heading['kind'] if heading else 'answer-or-link' if SOLUTION.search(text) else None
            if not kind:continue
            nums=heading['range'] if heading else None
            found.append({'page':page['page'],'bbox':line['bbox'],'text':text,'kind':kind,'range':nums})
    return found

def intrusions(question,image,role,marks):
    box=image.get('bbox')
    if not box:return []
    hits=[]
    for mark in marks:
        if mark['page']!=image['page']:continue
        b=mark['bbox']
        overlap_y=min(box[3],b[3])-max(box[1],b[1])
        overlap_x=min(box[2],b[2])-max(box[0],b[0])
        if overlap_y<=1 or overlap_x<=3:continue
        if mark['kind']=='group-heading' and role!='option' and mark['range'][0]<=question['number']<=mark['range'][1]:continue
        # An instruction heading at the very start of the first question of a
        # section belongs to the paper. A heading after an option never does.
        if mark['kind']=='section-heading' and role!='option' and b[1]<box[1]+12:continue
        hits.append(mark)
    return hits

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--report',default='tmp/pdfs/crop-boundary-audit.json');parser.add_argument('--strict',action='store_true');args=parser.parse_args()
    catalog=m.read_json(ROOT/'src/data/pastPapers.json');data=m.read_json(ROOT/'src/data/extractedQuestions.json')
    variants={v['id']:v for p in catalog['papers'] for v in p['variants']}
    findings=[];count=0
    for paper in data['papers']:
        marks=landmarks(layouts(variants[paper['variantId']]))
        for question in paper['questions']:
            images=[('stem',i) for i in question['stemImages']]+[('context',i) for i in question.get('contextImages',[])]+[('option',i) for o in question['options'] for i in o.get('images',[])]
            for role,image in images:
                count+=1
                for mark in intrusions(question,image,role,marks):
                    findings.append({'variantId':paper['variantId'],'questionId':question['id'],'number':question['number'],'role':role,'image':image,**{'intrusion':mark}})
    report=ROOT/args.report;report.parent.mkdir(parents=True,exist_ok=True);m.write_json(report,{'imagesChecked':count,'findings':findings})
    counts={}
    for item in findings:counts[item['variantId']]=counts.get(item['variantId'],0)+1
    print(json.dumps({'imagesChecked':count,'findings':len(findings),'byVariant':counts,'report':str(report.relative_to(ROOT))}))
    if args.strict and findings:raise SystemExit(1)
if __name__=='__main__':main()
