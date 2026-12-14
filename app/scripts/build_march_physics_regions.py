#!/usr/bin/env python3
"""Reviewed English Physics regions; no question content is transcribed."""
import json
from pathlib import Path
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'tmp/question-extraction'
VID = '2026-03-physics-paper-1'
# Native English heading locations, checked against the original source render.
STARTS = {
  1:(1,133.1847),2:(1,227.7447),3:(1,333.3447),4:(1,447.5067),5:(1,541.5987),6:(1,647.9847),
  7:(2,257.75),8:(2,348.7037),9:(2,454.069),10:(2,646.3033),11:(2,743.0247),
  12:(3,258.59),13:(3,347.6844),14:(3,458.5037),15:(3,565.5447),16:(3,743.474),
  17:(4,73.604),18:(5,77.9847),19:(5,186.4647),20:(5,277.604),21:(5,374.5467),
  22:(5,467.563),23:(5,561.057),24:(5,650.7447),25:(5,747.044),
  26:(6,155.563),27:(6,247.7197),28:(6,332.967),29:(6,637.429),30:(6,756.2247),
  31:(7,93.404),32:(7,187.526),33:(7,487.31),34:(7,791.75),35:(8,107.6667),
  37:(9,77.2044),38:(9,185.9197),39:(9,277.4247),40:(9,582.469),41:(9,682.124),
  42:(10,124.5433),43:(10,216.073),44:(10,310.1847),46:(10,602.269),48:(10,764.0797)
}
# Exact full bitmap bounds, used only as source-block boundaries. The duplicate
# Chinese text/choices are not shown in the English practice.
IMAGES = {
  7:(2,[89.88,120.60,504.60,256.32]),9:(2,[89.88,475.92,401.64,637.08]),
  12:(3,[89.88,73.08,476.76,257.04]),16:(3,[89.88,675.00,484.44,741.84]),
  29:(6,[89.88,417.60,501.60,635.76]),33:(7,[89.88,281.64,468.60,485.64]),
  34:(7,[89.88,616.08,392.88,790.08]),40:(9,[89.88,370.56,469.20,581.04]),
  46:(10,[89.88,416.16,477.00,600.60])
}
# Original graphic ink only, retaining every axis/point/direction label.
DIAGRAMS = {
  7:(2,[90,140,260,225]),9:(2,[89.88,497,401.64,637.08]),12:(3,[90,103,315,209]),
  29:(6,[90,465,340,596]),33:(7,[90,330,275,438]),34:(7,[90,637,320,747]),
  40:(9,[90,405,300,535]),46:(10,[90,465,340,542])
}

def main():
    pages = json.loads((CACHE/'page-layouts'/f'{VID}.json').read_text())['pages']
    end = (10, pages[-1]['height'])
    starts = {n:(IMAGES[n][0],IMAGES[n][1][1]) if n in IMAGES and n != 9 else start for n,start in STARTS.items()}
    numbers = list(STARTS)
    images = {}
    def boxes_between(start, finish, exclude_above=None):
        boxes = []
        for pn in range(start[0],finish[0]+1):
            page=pages[pn-1]
            top=max(0,start[1]-3) if pn==start[0] else 0
            if pn==start[0] and exclude_above is not None:
                top=max(top,exclude_above)
            bottom=min(page['height'],finish[1]-3) if pn==finish[0] else page['height']
            if bottom-top<3: continue
            image=images.setdefault(pn,Image.open(CACHE/'page-renders'/VID/f'page-{pn:02}.png').convert('RGB'))
            sx,sy=image.width/page['width'],image.height/page['height']
            crop=image.crop((0,round(top*sy),image.width,round(bottom*sy)))
            ink=ImageChops.difference(crop,Image.new('RGB',crop.size,'white')).convert('L').point(lambda x:255 if x>40 else 0).getbbox()
            if ink:
                boxes.append({'page':pn,'bbox':[0,top,page['width'],bottom]})
        return boxes

    mapping={'_sourceEnd':list(end),'_fullPageBody':True}
    for index,n in enumerate(numbers):
        finish=starts[numbers[index+1]] if index+1<len(numbers) else end
        if n==9:
            # Native English stem precedes the original graph-choice panel.
            source_boxes=boxes_between(STARTS[n],(2,IMAGES[n][1][1]))
            # Its second English line ends474.71pt; the bitmap begins475.92.
            # A generic3pt gap would clip the original line's descenders.
            source_boxes[-1]['bbox'][3]=475.7
        else:
            source_boxes=boxes_between(STARTS[n],finish,IMAGES[n][1][3]+.4 if n in IMAGES else None)
        if n in DIAGRAMS:
            pn,bbox=DIAGRAMS[n]
            diagram={'page':pn,'bbox':bbox}
            source_boxes=source_boxes+[diagram] if n==9 else [diagram]+source_boxes
        page,top=starts[n]
        mapping[str(n)]={
          'page':page,'bbox':[0,top,pages[page-1]['width'],max(top+10,STARTS[n][1]+10)],
          'method':'visually-reviewed-English-source-and-original-diagram-regions',
          'stemBoxes':source_boxes,'assetRevision':'source-review-v2'
        }
    target=ROOT/'scripts/question-boundaries.json'
    data=json.loads(target.read_text());data[VID]=mapping
    target.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    audit={'variantId':VID,'diagramRegions':{str(n):{'page':p,'bbox':b} for n,(p,b) in DIAGRAMS.items()},
      'excludedDuplicateBitmap':{'question':16,'reason':'Contains only duplicate Chinese stem/options; no diagram.'},
      'pageBottomQuestions':[11,30,34,48],'sourceEnd':list(end),'assetRevision':'source-review-v2'}
    (CACHE/'march-physics-source-review.json').write_text(json.dumps(audit,ensure_ascii=False,indent=2)+'\n')
    print('Prepared45 reviewed English Physics items with8 original diagrams and complete page-bottom choices.')
if __name__=='__main__':main()
