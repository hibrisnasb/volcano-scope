import numpy as np
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve
m=np.load('pis_mask.npy'); X0,Y0=2100,820
H,W=m.shape
line=ndimage.binary_dilation(m,iterations=1)
sx,sy=2399-X0,1118-Y0
# ray counting from summit
vals=[[] for _ in range(H*W)]
acc=np.zeros((H,W)); cnt=np.zeros((H,W))
lev=lambda k: 2452 if k==0 else 2440-40*(k-1)
for a in np.linspace(0,2*np.pi,1440,endpoint=False):
    dx,dy=np.cos(a),np.sin(a); k=0; inl=False; last=-99
    for t in np.arange(4,260,0.5):
        x=int(round(sx+dx*t)); y=int(round(sy+dy*t))
        if not(0<=x<W and 0<=y<H): break
        if line[y,x]:
            if not inl and t-last>2.5: k+=1
            inl=True; last=t
            if k<=11: acc[y,x]+=lev(k); cnt[y,x]+=1
        else: inl=False
        if k>11: break
ray=np.where(cnt>0,acc/np.maximum(cnt,1),np.nan)
# robust: median of ray values in 5px neighborhood, snap to 40 grid
from scipy.ndimage import generic_filter
def nanmed(v):
    v=v[~np.isnan(v)]; return np.median(v) if len(v) else np.nan
rs=generic_filter(ray,nanmed,size=5,mode='constant',cval=np.nan)
rs=np.where(m,np.round(rs/40)*40,np.nan)
for name,(x,y) in {'2200 label':(2482,1100),'2000 label W':(2285,1040)}.items():
    y-=Y0;x-=X0; w=rs[y-8:y+9,x-8:x+9]; print(name, np.unique(w[~np.isnan(w)],return_counts=True))
np.save('rs.npy',rs)
