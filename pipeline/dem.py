import numpy as np, math, os, io, urllib.request
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
def tile_xy(lat,lon,z):
    n=2**z; x=(lon+180)/360*n; y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n; return x,y
def get(z,x,y):
    p=f'tiles/{z}_{x}_{y}.png'
    if not os.path.exists(p):
        urllib.request.urlretrieve(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png',p)
    a=np.array(Image.open(p).convert('RGB')).astype(float)
    return a[...,0]*256+a[...,1]+a[...,2]/256-32768
def dem(lat0,lat1,lon0,lon1,z):
    """lat0 north, lat1 south. returns array (north at top) and pixel size m"""
    x0,y0=tile_xy(lat0,lon0,z); x1,y1=tile_xy(lat1,lon1,z)
    tx=range(int(x0),int(x1)+1); ty=range(int(y0),int(y1)+1)
    jobs=[(z,i,j) for j in ty for i in tx]
    with ThreadPoolExecutor(16) as ex: arrs=list(ex.map(lambda a:get(*a),jobs))
    rows=[np.hstack(arrs[k*len(tx):(k+1)*len(tx)]) for k in range(len(ty))]
    big=np.vstack(rows)
    px0=int((x0-int(x0))*256); py0=int((y0-int(y0))*256)
    px1=int((x1-int(x0))*256); py1=int((y1-int(y0))*256)
    a=big[py0:py1,px0:px1]
    mpp=40075016.7*math.cos(math.radians((lat0+lat1)/2))/(2**z*256)
    return a,mpp
