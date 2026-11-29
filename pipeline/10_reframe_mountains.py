"""Hand-checked framings:
 - Carihuairazo: centred 3 km NE of its summit so Chimborazo's upper slopes stay out of frame.
 - Quilotoa: a crater ringed by higher ground; tight crop around the lake."""
import json
from dem import dem
from render import build
idx=json.load(open('site/index.json'))
for key,c1,c2,r in [('carihuairazo',-1.398,-78.721,0.07),('quilotoa',-0.858,-78.901,0.035)]:
    a,mpp=dem(c1+r,c1-r,c2-r,c2+r,13); m=next(x for x in idx if x['key']==key)
    m.update(build(key,a,mpp))
    if key=='quilotoa':
        b,_=dem(-0.838,-0.878,-78.921,-78.881,13); m['peak']=int(b.max())
json.dump(idx,open('site/index.json','w'),ensure_ascii=False)
