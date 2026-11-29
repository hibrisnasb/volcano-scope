"""Rule: every summit appears in full exactly once. Sheets whose widened views reached the
same summit are merged into one combined sheet (union of ORIGINAL bounds, then fit())."""
import json, os
from render import build, fit
idx=json.load(open('site/index.json'))
G=[('Chimborazo','s3889iv','s3889iii'),('Nevado Cayambe','s4094iii','s3994ii','s3993i'),('Antisana','s3992i','s3992ii'),
   ('Illiniza','s3892ii','s3892iii','s3891i'),('Cotacachi','s3995iii','s3994iv'),('Angarmarca','s3890iv','s3891iii'),('Cañar','s3886iii','s3885iv')]
by={m['key']:m for m in idx}; drop=set(); new=[]
for summit,*ks in G:
    ms=[by[k] for k in ks]
    N=max(m['N'] for m in ms);S=min(m['S'] for m in ms);W=min(m['W'] for m in ms);E=max(m['E'] for m in ms)
    (N2,S2,W2,E2),a,mpp=fit(N,S,W,E,12)
    key='c'+'_'.join(k[1:] for k in ks)
    info=build(key,a,mpp,st=40,tol=1.2)
    names=' + '.join(m['name'] for m in ms); codes=' + '.join(m['code'] for m in ms)
    ext='' if (N2,S2,W2,E2)==(N,S,W,E) else ' Widened slightly so the full summit is shown.'
    new.append(dict(key=key,name=names,code=codes,group='ign',region='North' if S>-0.5 else ('Central' if S>-2.2 else 'South'),
        N=N2,S=S2,W=W2,E=E2,blurb=f"IGM 1:50,000 sheets {codes} combined so the {summit} summit appears once, in full.{ext}",**info))
    drop|=set(ks)
idx=[m for m in idx if m['key'] not in drop]+new
for k in drop:
    for e in ('.json','.webp'):
        if os.path.exists(f'site/{k}{e}'): os.remove(f'site/{k}{e}')
json.dump(idx,open('site/index.json','w'),ensure_ascii=False)
