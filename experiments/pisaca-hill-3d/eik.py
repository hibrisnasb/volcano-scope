import numpy as np, json
from scipy import ndimage
from skimage.graph import MCP_Geometric
from skimage.morphology import skeletonize
m=np.load('pis_mask.npy'); X0,Y0=2100,820
wx0,wy0,wx1,wy1=2225,1000,2590,1250
w=m[wy0-Y0:wy1-Y0, wx0-X0:wx1-X0]
sk=skeletonize(w).astype(float)
dens=ndimage.gaussian_filter(sk,7)          # line length per px^2  ~ 1/spacing
slope=40*dens                                # metres per px
sx,sy=2399-wx0,1118-wy0
anch={'2200':(2482,1100,2200),'2000W':(2285,1040,2000),'2003':(2562,1205,2003)}
def build(k):
    mcp=MCP_Geometric(k*slope+0.15)
    T,_=mcp.find_costs([(sy,sx)])
    return 2452-T
best=None
for k in np.linspace(0.6,2.0,15):
    Z=build(k); err=[Z[y-wy0,x-wx0]-v for x,y,v in anch.values()]
    e=np.sqrt(np.mean(np.square(err)))
    if best is None or e<best[0]: best=(e,k,err)
print('best k',best[1],'rms',round(best[0],1),'errs',np.round(best[2],1))
Z=build(best[1])
# residual correction (smooth) so anchors match exactly
from scipy.interpolate import RBFInterpolator
P=[(sx,sy)]+[(x-wx0,y-wy0) for x,y,_ in anch.values()]
R=[0]+[v-Z[y-wy0,x-wx0] for x,y,v in anch.values()]
yy,xx=np.mgrid[0:Z.shape[0],0:Z.shape[1]]
corr=RBFInterpolator(np.array(P,float),np.array(R),kernel='gaussian',epsilon=1/90)(np.c_[xx.ravel(),yy.ravel()]).reshape(Z.shape)
Z=ndimage.gaussian_filter(Z+corr,1.5)
print([round(Z[y-wy0,x-wx0]) for x,y,_ in anch.values()], round(Z[sy,sx]), Z.min().round(), Z.max().round())
np.save('Z.npy',Z); np.save('wmask.npy',w)
