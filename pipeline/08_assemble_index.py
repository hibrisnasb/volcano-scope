"""Catacocha (the user's original paper sheet) gets its own group; append the IGM sheets."""
import json
idx=json.load(open('site/index.json'))
for m in idx:
    if m['key']=='catacocha': m['group']='sheet'
idx=[m for m in idx if m['group']!='ign']+json.load(open('sheets_idx.json'))
json.dump(idx,open('site/index.json','w'),ensure_ascii=False)
