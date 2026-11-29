import numpy as np, json
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve
from scipy.interpolate import RBFInterpolator
m=np.load('pis_mask.npy'); X0,Y0=2100,820
f=2
mm=m[:m.shape[0]//f*f,:m.shape[1]//f*f].reshape(m.shape[0]//f,f,m.shape[1]//f,f).any((1,3))
H,W=mm.shape
anch=[(2399,1118,2452),(2387,979,2170),(2627,1009,2175),(2562,1205,2003),(2285,1040,2000),(2482,1100,2200),(2722,1052,2000),(2705,1207,1800)]
A=np.array([((x-X0)/f,(y-Y0)/f) for x,y,_ in anch]); V=np.array([v for *_,v in anch],float)
yy,xx=np.mgrid[0:H,0:W]; P=np.c_[xx.ravel(),yy.ravel()]
S=RBFInterpolator(A,V,kernel='thin_plate_spline',smoothing=0)(P).reshape(H,W)
S=np.clip(S,1700,2452)
# laplace solver
N=H*W; idx=np.arange(N).reshape(H,W)
def solve(fixed,val):
    rows=[];cols=[];data=[];b=np.zeros(N)
    fi=fixed.ravel(); vv=val.ravel()
    for dy,dx in [(0,1),(0,-1),(1,0),(-1,0)]:
        y0=max(0,-dy);y1=H-max(0,dy);x0=max(0,-dx);x1=W-max(0,dx)
        a=idx[y0:y1,x0:x1].ravel(); n=idx[y0+dy:y1+dy,x0+dx:x1+dx].ravel()
        rows+= [a,a]; cols+=[a,n]; data+=[np.ones(len(a)),-np.ones(len(a))]
    r=np.concatenate(rows);c=np.concatenate(cols);d=np.concatenate(data)
    keep=~fi[r]; Lm=sparse.coo_matrix((d[keep],(r[keep],c[keep])),shape=(N,N)).tocsr()
    Lm=Lm+sparse.diags(fi.astype(float)); b[fi]=vv[fi]
    return spsolve(Lm.tocsc(),b).reshape(H,W)
adisk=np.zeros((H,W),bool); aval=np.zeros((H,W))
for (ax,ay),v in zip(A,V):
    d=np.hypot(xx-ax,yy-ay)<=1.5; adisk|=d; aval[d]=v
for it in range(8):
    snap=np.clip(np.round(S/40)*40,1640,2440)
    fixed=mm|adisk; val=np.where(adisk,aval,snap)
    S=solve(fixed,val)
    S=0.5*S+0.5*ndimage.gaussian_filter(S,1.2)
    print(it, [int(S[int(ay),int(ax)]) for ax,ay in A])
S=ndimage.gaussian_filter(S,1.0)
np.save('S.npy',S)
json.dump({'z':np.round(S,1).tolist(),'f':f,'pts':[{'x':(x-X0)/f,'y':(y-Y0)/f,'v':v} for x,y,v in anch]},open('hill.json','w'))
print(S.min(),S.max())
