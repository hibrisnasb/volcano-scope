import numpy as np, json, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from scipy import ndimage
from skimage.measure import find_contours, approximate_polygon
from PIL import Image
from dem import dem; from style import CMAP,VMAX
def fit(N,S,W,E,z,margin=2.0,cap=0.12,step=0.02):
    """grow bounds on the side(s) where the highest point touches, until it is margin km inside"""
    N0,S0,W0,E0=N,S,W,E
    while True:
        a,mpp=dem(N,S,W,E,z); H,Wd=a.shape
        i,j=np.unravel_index(a.argmax(),a.shape); m=margin*1000/mpp; grew=False
        if i<m and N-N0<cap: N+=step; grew=True
        if H-1-i<m and S0-S<cap: S-=step; grew=True
        if j<m and W0-W<cap: W-=step; grew=True
        if Wd-1-j<m and E-E0<cap: E+=step; grew=True
        if not grew: return (N,S,W,E),a,mpp
def build(key,a,mpp,st=None,sm=1.0,tol=1.0,sc=1.4,q=84):
    s=ndimage.gaussian_filter(np.clip(a,0,None),sm); H,Wd=s.shape
    st=st or (20 if a.max()-a.min()<1100 else 40)
    lv=np.arange(np.ceil(s.min()/st)*st,s.max(),st)
    k=min(sc,1300/max(H,Wd)*1.4)
    fig=plt.figure(figsize=(Wd/100*k,H/100*k),facecolor='black'); ax=fig.add_axes([0,0,1,1]); ax.set_facecolor('black')
    ax.contour(s,levels=[l for l in lv if l%200],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=0.5)
    ax.contour(s,levels=[l for l in lv if l%200==0],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=1.2)
    ax.set_xlim(0,Wd-1);ax.set_ylim(H-1,0);ax.axis('off')
    plt.savefig('tmp.png',dpi=100,facecolor='black'); plt.close()
    Image.open('tmp.png').convert('RGB').save(f'site/{key}.webp','WEBP',quality=q,method=5)
    X=[];Y=[];Z=[]
    for l in lv:
        for c in find_contours(s,l):
            if len(c)<8: continue
            c=approximate_polygon(c,tol)
            X+=list(np.round(c[:,1]*mpp/1000,2))+[None]; Y+=list(np.round((H-1-c[:,0])*mpp/1000,2))+[None]; Z+=[int(l)]*len(c)+[None]
    ds=max(1,round(max(H,Wd)/200)); g=s[::ds,::ds]
    json.dump({'x':X,'y':Y,'z':Z,'surf':np.round(g[::-1]).astype(int).tolist(),'step':ds*mpp/1000},open(f'site/{key}.json','w'),separators=(',',':'))
    return dict(peak=int(a.max()),low=int(a.min()),km=[round(Wd*mpp/1000,1),round(H*mpp/1000,1)],step=st)
