import numpy as np, json, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from scipy import ndimage
from skimage.measure import find_contours, approximate_polygon
from PIL import Image
from dem import dem; from style import CMAP,VMAX
FIX={'Alausi':'Alausí','Banos':'Baños','Mulalo':'Mulaló','Nabon':'Nabón','Giron':'Girón','Pilalo':'Pilaló','Mariano Moreno':'Mariano Moreno II','Mariano Moreno N':'Mariano Moreno I','Loja Sur':'Loja Sur (Las Juntas)','Guano':'Guano','Huangra':'Huangra','Imantag':'Imantag'}
allS=json.load(open('sheets_all.json'))  # written by 06_sheet_stats.py
seen=set(); sel=[]
for d in allS:
    if d['med']<2500 or d['code'] in seen or d['name']=='Las Juntas': continue
    seen.add(d['code']); d['name']=FIX.get(d['name'],d['name']); sel.append(d)
print(len(sel))
idx=[]
for d in sel:
    key='s'+d['code'].replace('-','').lower()
    a,mpp=dem(d['N'],d['S'],d['W'],d['E'],12); a=np.clip(a,0,None)
    s=ndimage.gaussian_filter(a,1.0); H,Wd=s.shape; st=40
    lv=np.arange(np.ceil(s.min()/st)*st,s.max(),st)
    sc=1.4
    fig=plt.figure(figsize=(Wd/100*sc,H/100*sc),facecolor='black'); ax=fig.add_axes([0,0,1,1]); ax.set_facecolor('black')
    ax.contour(s,levels=[l for l in lv if l%200],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=0.5)
    ax.contour(s,levels=[l for l in lv if l%200==0],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=1.2)
    ax.set_xlim(0,Wd-1);ax.set_ylim(H-1,0);ax.axis('off')
    plt.savefig('tmp.png',dpi=100,facecolor='black'); plt.close()
    Image.open('tmp.png').convert('RGB').save(f'site/{key}.webp','WEBP',quality=84,method=5)
    X=[];Y=[];Z=[]
    for l in lv:
        for c in find_contours(s,l):
            if len(c)<8: continue
            c=approximate_polygon(c,1.0)
            X+=list(np.round(c[:,1]*mpp/1000,2))+[None]; Y+=list(np.round((H-1-c[:,0])*mpp/1000,2))+[None]; Z+=[int(l)]*len(c)+[None]
    g=s[::4,::4]
    json.dump({'x':X,'y':Y,'z':Z,'surf':np.round(g[::-1]).astype(int).tolist(),'step':4*mpp/1000},open(f'site/{key}.json','w'),separators=(',',':'))
    reg='North' if d['S']>-0.5 else ('Central' if d['S']>-2.2 else 'South')
    idx.append(dict(key=key,name=d['name'],code=d['code'].replace('-',' '),region=reg,peak=int(a.max()),low=int(a.min()),
       km=[round(Wd*mpp/1000,1),round(H*mpp/1000,1)],step=st,group='ign',N=d['N'],S=d['S'],W=d['W'],E=d['E'],
       blurb=f"IGM 1:50,000 sheet {d['code'].replace('-',' ')}, {abs(d['N']):.2f}°–{abs(d['S']):.2f}°{'N' if d['N']>0 else 'S'}, {abs(d['W']):.2f}°–{abs(d['E']):.2f}°W."))
    print(key,d['name'],int(a.max()),len(X))
json.dump(idx,open('sheets_idx.json','w'),ensure_ascii=False)
