import numpy as np, json, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from scipy import ndimage
from skimage.measure import find_contours, approximate_polygon
from dem import dem; from style import CMAP,VMAX
P=json.load(open('data/small_peaks.json')); P['Atacazo']=(-0.357,-78.6192,4429)
S=[('pichincha','Guagua & Rucu Pichincha',(-0.170,-78.583),0.07,'Quito\'s own volcano: active Guagua Pichincha and rocky Rucu Pichincha above the city.'),
 ('ilalo','Ilaló',P['Ilaló'][:2],0.045,'Eroded old volcano rising between the Tumbaco and Los Chillos valleys.'),
 ('pasochoa','Pasochoa',P['Pasochoa'][:2],0.06,'Extinct volcano with a collapsed crater full of Andean forest, south of Quito.'),
 ('imbabura','Imbabura',P['Imbabura'][:2],0.065,'"Taita Imbabura", the sacred mountain above Ibarra and Lake San Pablo.'),
 ('cotacachi','Cotacachi',P['Cotacachi'][:2],0.065,'Imbabura\'s partner across the valley, with the Cuicocha crater lake at its foot.'),
 ('fuyafuya','Fuya Fuya (Mojanda)',P['Fuya Fuya'][:2],0.06,'Rocky summit of the Mojanda massif and its high lakes.'),
 ('atacazo','Atacazo',(-0.357,-78.6192),0.06,'Old caldera volcano on Quito\'s southwest edge.'),
 ('corazon','Corazón',P['Corazón'][:2],0.06,'Heart-shaped peak on the western rim of the Machachi valley.'),
 ('ruminahui','Rumiñahui',P['Rumiñahui'][:2],0.06,'Jagged eroded volcano facing Cotopaxi across the Limpiopungo plain.'),
 ('sincholagua','Sincholagua',P['Sincholagua'][:2],0.06,'Sharp, isolated peak between Cotopaxi and Antisana.'),
 ('carihuairazo','Carihuairazo',P['Carihuairazo'][:2],0.065,'Chimborazo\'s smaller, eroded neighbour to the northeast.'),
 ('quilotoa','Quilotoa',(-0.858,-78.901),0.045,'A 3 km-wide crater lake inside the rim of a collapsed volcano.')]
idx=json.load(open('site/index.json'))
for m in idx: m.setdefault('group','major'); m.setdefault('step',40)
idx=[m for m in idx if m['group']!='small']
for key,name,(la,lo),r,blurb in S:
    N,Sb,W,E=la+r,la-r,lo-r,lo+r
    a,mpp=dem(N,Sb,W,E,13); a=np.clip(a,0,None)
    s=ndimage.gaussian_filter(a,1.3)
    rel=a.max()-a.min(); st=20 if rel<1100 else 40
    H,Wd=s.shape; lv=np.arange(np.ceil(s.min()/st)*st,s.max(),st)
    sc=min(1.0,1300/max(H,Wd))*1.4
    fig=plt.figure(figsize=(Wd/100*sc,H/100*sc),facecolor='black'); ax=fig.add_axes([0,0,1,1]); ax.set_facecolor('black')
    ax.contour(s,levels=[l for l in lv if l%200],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=0.5)
    ax.contour(s,levels=[l for l in lv if l%200==0],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=1.2)
    ax.set_xlim(0,Wd-1);ax.set_ylim(H-1,0);ax.axis('off')
    plt.savefig(f'site/{key}.png',dpi=100,facecolor='black'); plt.close()
    X=[];Y=[];Z=[]
    for l in lv:
        for c in find_contours(s,l):
            if len(c)<8: continue
            c=approximate_polygon(c,0.8)
            X+=list(np.round(c[:,1]*mpp/1000,3))+[None]; Y+=list(np.round((H-1-c[:,0])*mpp/1000,3))+[None]; Z+=[int(l)]*len(c)+[None]
    ds=max(1,round(max(H,Wd)/200)); g=s[::ds,::ds]
    json.dump({'x':X,'y':Y,'z':Z,'surf':np.round(g[::-1]).astype(int).tolist(),'step':ds*mpp/1000},open(f'site/{key}.json','w'),separators=(',',':'))
    idx.append(dict(key=key,name=name,blurb=blurb,peak=int(a.max()),low=int(a.min()),km=[round(Wd*mpp/1000,1),round(H*mpp/1000,1)],n=len(lv),group='small',step=st,lat=la,lon=lo))
    print(key,int(a.max()),int(a.min()),st,len(lv),len(X),a.shape)
json.dump(idx,open('site/index.json','w'),ensure_ascii=False)
