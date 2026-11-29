"""IGM grid lines cut through mountains. Where a sheet's highest point touches an edge,
grow that side (0.02 deg steps, max 0.12 deg) until the summit is >= 2 km inside."""
import json, numpy as np
from render import fit, build
idx=json.load(open('site/index.json'))
for m in idx:
    if m['group']!='ign': continue
    (N,S,W,E),a,mpp=fit(m['N'],m['S'],m['W'],m['E'],12)
    ext=[]
    if N>m['N']+1e-9: ext.append(f"{(N-m['N'])*111:.0f} km north")
    if S<m['S']-1e-9: ext.append(f"{(m['S']-S)*111:.0f} km south")
    if W<m['W']-1e-9: ext.append(f"{(m['W']-W)*111:.0f} km west")
    if E>m['E']+1e-9: ext.append(f"{(E-m['E'])*111:.0f} km east")
    if not ext: continue
    m.update(build(m['key'],a,mpp,st=40)); m['ext']=', '.join(ext)   # N/S/W/E keep the ORIGINAL sheet bounds
    m['blurb']=m['blurb'].split(' Extended')[0]+f" Extended {m['ext']} so the full summit is shown."
json.dump(idx,open('site/index.json','w'),ensure_ascii=False)
