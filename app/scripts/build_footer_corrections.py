#!/usr/bin/env python3
"""Restore five source regions proven to contain question ink near a page edge."""
import json
from pathlib import Path
from PIL import Image, ImageChops
ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/'tmp/question-extraction'
FIXES={'2026-01-mathematics-paper-2':{6:1,28:5},
       '2025-12-chemistry-paper-1':{9:1,21:3,48:9}}
def main():
    target=ROOT/'scripts/question-boundaries.json'
    mapping=json.loads(target.read_text())
    entries={e['variantId']:e for e in json.loads((ROOT/'src/data/extractedQuestions.json').read_text())['papers']}
    for vid,fixes in FIXES.items():
        pages=json.loads((CACHE/'page-layouts'/f'{vid}.json').read_text())['pages']
        for number,page_to_extend in fixes.items():
            question=next(q for q in entries[vid]['questions'] if q['number']==number)
            boxes=[{'page':im['page'],'bbox':list(im['bbox'])} for im in question['stemImages']]
            clean=[]
            for box in boxes:
                page=pages[box['page']-1]
                if box['page']==page_to_extend:
                    box['bbox'][3]=page['height']-(3 if number==48 else 0)
                image=Image.open(CACHE/'page-renders'/vid/f'page-{box["page"]:02}.png').convert('RGB')
                sx,sy=image.width/page['width'],image.height/page['height']
                a=box['bbox'];crop=image.crop((round(a[0]*sx),round(a[1]*sy),round(a[2]*sx),round(a[3]*sy)))
                if ImageChops.difference(crop,Image.new('RGB',crop.size,'white')).convert('L').point(lambda x:255 if x>40 else 0).getbbox():clean.append(box)
            pn,top=question['sourcePosition']
            mapping.setdefault(vid,{})[str(number)]={'page':pn,'bbox':[0,top,pages[pn-1]['width'],top+15],
                'stemBoxes':clean,'assetRevision':'footer-source-v2','method':'visually-verified-original-page-edge-ink'}
    target.write_text(json.dumps(mapping,ensure_ascii=False,indent=2)+'\n')
    print('Prepared5 source footer corrections; old assets remain untouched.')
if __name__=='__main__':main()
