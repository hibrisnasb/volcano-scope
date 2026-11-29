"""Pull the brown contour lines out of the scanned IGM Catacocha sheet (reference-images/catacocha_IGM_3681-I_scan.png).
Method A (whole sheet): colour threshold -> contours_dark.png + mask.npy.
Method B (Pisaca hill crop, through the green forest tint): ridge filter -> ../pisaca-hill-3d/pis_mask.npy."""
import numpy as np
from PIL import Image
from scipy import ndimage
SRC='../../reference-images/catacocha_IGM_3681-I_scan.png'
im=np.array(Image.open(SRC).convert('RGB')).astype(int)
# ---- A: colour threshold over the map frame
R,G,B=im[...,0],im[...,1],im[...,2]
m=((R-G)>14)&((R-B)>14)&(R<240)&(R>90)
y0,y1,x0,x1=215,2830,160,4100
m=m[y0:y1,x0:x1]; m=ndimage.binary_closing(m,np.ones((3,3)))
lab,n=ndimage.label(m); sz=ndimage.sum(m,lab,range(1,n+1)); m=np.isin(lab,np.where(sz>=25)[0]+1)
out=np.zeros(m.shape+(3,),np.uint8); out[m]=(255,170,90)
Image.fromarray(out).save('contours_dark.png'); np.save('mask.npy',m)
# ---- B: ridge filter on the Pisaca crop
from skimage.filters import sato
from skimage.morphology import remove_small_objects, skeletonize, binary_dilation, disk
X0,Y0,X1,Y1=2100,820,2750,1250
c=ndimage.gaussian_filter(im[Y0-10:Y1+10,X0-10:X1+10].astype(float),(0.8,0.8,0))
R,G,B=c[...,0],c[...,1],c[...,2]
score=np.clip((R-G)+12,0,40)/40*np.clip((R-B)-5,0,60)/60*np.clip(225-(R+G+B)/3,0,120)/120
ridge=sato(score,sigmas=[1,1.5],black_ridges=False)
mb=(ridge>np.percentile(ridge,86))&(score>0.04)
mb=remove_small_objects(mb,40); mb=binary_dilation(skeletonize(mb),disk(1)); mb=remove_small_objects(mb,30)[10:-10,10:-10]
np.save('../pisaca-hill-3d/pis_mask.npy',mb)
