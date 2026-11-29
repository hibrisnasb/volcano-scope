"""Height grids for the 16:9 "visual experience" page (visuals/).
Each mountain gets a 16:9 crop centred on its own summit (snapped to the DEM maximum). If anything in the crop
is higher than the summit, the crop shrinks until the summit is the highest point (rule 3 in CLAUDE.md).
Output per mountain: visuals/<key>.txt = base64(gzip(int16 row-wise deltas of height in 0.25 m units)), GW x GH grid.
Run from anywhere: python3 pipeline/12_visuals.py (uses ../cache/tiles, no network if cached)."""
import os, sys, json, gzip, base64, numpy as np
from scipy import ndimage
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0,os.path.join(ROOT,'pipeline')); os.chdir(os.path.join(ROOT,'cache'))   # dem.get reads tiles/...
from dem import dem
OUT=os.path.join(ROOT,'visuals'); os.makedirs(OUT,exist_ok=True)
GW,GH=640,360
idx={m['key']:m for m in json.load(open(os.path.join(ROOT,'site','index.json')))}
SP=json.load(open(os.path.join(ROOT,'pipeline','data','small_peaks.json')))
# north to south, roughly along the Avenue of Volcanoes; (key, display name, lat, lon, half-height deg, zoom)
L=[('cotacachi','Cotacachi',*SP['Cotacachi'][:2],0.075,13),('imbabura','Imbabura',*SP['Imbabura'][:2],0.075,13),
   ('fuyafuya','Fuya Fuya',*SP['Fuya Fuya'][:2],0.07,13),('cayambe','Cayambe',None,None,0.11,12),
   ('pichincha','Guagua Pichincha',*SP['Guagua Pichincha'][:2],0.075,13),('atacazo','Atacazo',-0.357,-78.6192,0.065,13),
   ('ilalo','Ilaló',*SP['Ilaló'][:2],0.05,13),('antisana','Antisana',None,None,0.11,12),
   ('pasochoa','Pasochoa',*SP['Pasochoa'][:2],0.065,13),('corazon','Corazón',*SP['Corazón'][:2],0.065,13),
   ('illiniza','Illiniza',None,None,0.1,12),('ruminahui','Rumiñahui',*SP['Rumiñahui'][:2],0.065,13),
   ('sincholagua','Sincholagua',*SP['Sincholagua'][:2],0.065,13),('cotopaxi','Cotopaxi',None,None,0.11,12),
   # Quilotoa left out: any 16:9 frame wide enough for the whole crater takes in higher ground to the east.
('carihuairazo','Carihuairazo',*SP['Carihuairazo'][:2],0.07,13),
   ('chimborazo','Chimborazo',None,None,0.11,12),('tungurahua','Tungurahua',None,None,0.1,12),
   ('altar','El Altar',None,None,0.1,12),('sangay','Sangay',None,None,0.1,12)]
AR=16/9
def crop(la,lo,r,z):
    a,mpp=dem(la+r,la-r,lo-r*AR,lo+r*AR,z); a=a[8:-8,8:-8]   # edge pixels can be empty where tiles meet
    return np.clip(a,0,None),mpp
man=[]
for key,name,la,lo,r,z in L:
    m=idx[key]
    if la is None: la,lo=m['lat'],m['lon']
    if key=='quilotoa': summit_h=None   # a crater: the "summit" is the rim; centre on the lake instead
    else:
        # snap to the DEM maximum within ~1.5 km
        b,mpp=dem(la+0.014,la-0.014,lo-0.014,lo+0.014,z); i,j=np.unravel_index(b.argmax(),b.shape)
        la=la+0.014-0.028*(i+0.5)/b.shape[0]; lo=lo-0.014+0.028*(j+0.5)/b.shape[1]; summit_h=b.max()
    while True:
        a,mpp=crop(la,lo,r,z)
        if summit_h is None:   # crater: the highest ground must be on the rim, within 2.5 km of the lake centre
            i,j=np.unravel_index(a.argmax(),a.shape)
            if np.hypot(i-a.shape[0]/2,j-a.shape[1]/2)*mpp<2500: break
        elif a.max()<=summit_h+1: break
        r*=0.92
    H,W=a.shape
    s=ndimage.gaussian_filter(a,max(0.8,0.5*W/GW))
    g=ndimage.zoom(s,(GH/H,GW/W),order=1)[:GH,:GW]
    g=ndimage.gaussian_filter(g,0.6)
    q=np.round(g*4).astype(np.int32)
    d=np.diff(q,axis=1,prepend=0).astype(np.int16)   # first column holds absolute value (<= 25200 fits int16)
    blob=gzip.compress(d.tobytes(),9)
    open(os.path.join(OUT,key+'.txt'),'w').write(base64.b64encode(blob).decode())   # artifacts serve text, not raw binary
    peak=int(round(a.max()))
    km=[round(W*mpp/1000,1),round(H*mpp/1000,1)]
    man.append(dict(key=key,name=name,peak=peak,low=int(round(g.min())),km=km,lat=round(la,4),lon=round(lo,4)))
    print(f"{key:13s} peak {peak:5d} low {int(g.min()):5d} {km[0]:5.1f}x{km[1]:4.1f} km  half-h {r:.3f}  {len(blob)//1024} KB")
json.dump(dict(w=GW,h=GH,scale=0.25,list=man),open(os.path.join(OUT,'mountains.json'),'w'),ensure_ascii=False,indent=0)
