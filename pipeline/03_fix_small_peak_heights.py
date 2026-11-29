"""Smaller-peak views can contain a higher neighbour (e.g. Carihuairazo's window touches Chimborazo).
Report each small peak's own summit: the highest point within 0.02 deg of its centre."""
import json
from dem import dem
idx=json.load(open('site/index.json'))
for m in idx:
    if m.get('group')=='small':
        r=0.02; a,_=dem(m['lat']+r,m['lat']-r,m['lon']-r,m['lon']+r,13); m['peak']=int(a.max())
json.dump(idx,open('site/index.json','w'),ensure_ascii=False)
