import numpy as np, json, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from scipy import ndimage
from skimage.measure import find_contours, approximate_polygon
from dem import dem; from style import CMAP,VMAX,col
M=[('chimborazo','Chimborazo',-1.4692,-78.8175,'Highest peak in Ecuador; its summit is the point on Earth farthest from its centre.'),
   ('cotopaxi','Cotopaxi',-0.6838,-78.4378,'Near-perfect glaciated cone, one of the world\'s highest active volcanoes.'),
   ('cayambe','Cayambe',0.0292,-77.9867,'Glaciated volcano sitting almost exactly on the equator.'),
   ('antisana','Antisana',-0.4814,-78.1411,'Broad, heavily glaciated massif east of Quito.'),
   ('altar','El Altar',-1.6758,-78.4106,'Collapsed caldera ringed by jagged summits, with a crater lake.'),
   ('illiniza','Illiniza',-0.6594,-78.7139,'Twin peaks: rocky Illiniza Norte and glaciated Illiniza Sur.'),
   ('sangay','Sangay',-2.0050,-78.3414,'Remote, constantly active cone at the edge of the Amazon.'),
   ('tungurahua','Tungurahua',-1.4672,-78.4425,'Steep active cone rising almost 3,000 m above Baños.'),
   ('catacocha','Catacocha (your sheet)',None,None,'The IGM 1:50,000 sheet 3681-I in Loja province, redrawn from elevation data.')]
out=[]
for key,name,la,lo,blurb in M:
    if key=='catacocha': N,S,W,E=-4.0,-4.1667,-79.75,-79.5
    else: r=0.105; N,S,W,E=la+r,la-r,lo-r,lo+r
    a,mpp=dem(N,S,W,E,12); a=np.clip(a,0,None)
    peak=int(a.max())
    s=ndimage.gaussian_filter(a,1.0)
    H,Wd=s.shape
    lv=np.arange(np.ceil(s.min()/40)*40,s.max(),40)
    # 2D render
    fig=plt.figure(figsize=(Wd/100*1.4,H/100*1.4),facecolor='black'); ax=fig.add_axes([0,0,1,1]); ax.set_facecolor('black')
    ax.contour(s,levels=[l for l in lv if l%200],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=0.55)
    ax.contour(s,levels=[l for l in lv if l%200==0],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=1.25)
    ax.set_xlim(0,Wd-1);ax.set_ylim(H-1,0);ax.axis('off')
    plt.savefig(f'site/{key}.png',dpi=100,facecolor='black'); plt.close()
    # 3D lines
    X=[];Y=[];Z=[]
    for l in lv:
        for c in find_contours(s,l):
            if len(c)<6: continue
            c=approximate_polygon(c,0.6)
            X+= list(np.round(c[:,1]*mpp/1000,3))+[None]; Y+=list(np.round((H-1-c[:,0])*mpp/1000,3))+[None]; Z+=[int(l)]*len(c)+[None]
    st=4; g=s[::st,::st]
    out.append(dict(key=key,name=name,blurb=blurb,peak=peak,low=int(a.min()),km=[round(Wd*mpp/1000,1),round(H*mpp/1000,1)],
        n=len(lv)))
    json.dump({'x':X,'y':Y,'z':Z,'surf':np.round(g[::-1]).astype(int).tolist(),'step':st*mpp/1000},open(f'site/{key}.json','w'),separators=(',',':'))
    print(key,peak,int(a.min()),len(lv),len(X))
json.dump(out,open('site/index.json','w'),indent=0)
