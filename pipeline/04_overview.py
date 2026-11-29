import numpy as np, json, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from scipy import ndimage; import matplotlib.patheffects as pe
from dem import dem; from style import CMAP,VMAX
N,S,W,E=0.50,-2.25,-79.35,-77.75
a,m=dem(N,S,W,E,10); a=ndimage.gaussian_filter(np.clip(a,0,None),0.8)
H,Wd=a.shape
fig=plt.figure(figsize=(Wd/100*1.6,H/100*1.6),facecolor='black'); ax=fig.add_axes([0,0,1,1]); ax.set_facecolor('black')
ext=(W,E,S,N); lv=np.arange(200,6400,200)
ax.contour(a,levels=[l for l in lv if l%1000],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=0.45,extent=ext,origin='upper')
ax.contour(a,levels=[l for l in lv if l%1000==0],cmap=CMAP,vmin=0,vmax=VMAX,linewidths=1.1,extent=ext,origin='upper')
LL={'chimborazo':(-1.4692,-78.8175),'cotopaxi':(-0.6838,-78.4378),'cayambe':(0.0292,-77.9867),'antisana':(-0.4814,-78.1411),'altar':(-1.6758,-78.4106),'illiniza':(-0.6594,-78.7139),'sangay':(-2.0050,-78.3414),'tungurahua':(-1.4672,-78.4425)}
idx=json.load(open('site/index.json'))
halo=[pe.withStroke(linewidth=3,foreground='black')]
off={'ilalo':(0.02,-0.03),'atacazo':(-0.33,-0.035),'pasochoa':(0.02,-0.03),'corazon':(-0.30,0.0),'ruminahui':(0.02,-0.035),'sincholagua':(0.02,0.0),'pichincha':(-0.36,0.015),'fuyafuya':(0.025,-0.02),'carihuairazo':(-0.40,0.02),'illiniza':(-0.33,0.0)}
for mm in idx:
    if mm['key']=='catacocha': continue
    la,lo=(mm['lat'],mm['lon']) if 'lat' in mm else LL[mm['key']]
    mm['lat'],mm['lon']=la,lo
    mm['ox']=round((lo-W)/(E-W)*100,2); mm['oy']=round((N-la)/(N-S)*100,2)
    big=mm['group']=='major'
    ax.plot(lo,la,marker='^',ms=6 if big else 4,color='white' if big else '#d9dde6',mec='black',mew=0.6)
    dx,dy=off.get(mm['key'],(0.025,0.012))
    nm=mm['name'].replace('Guagua & Rucu ','').replace(' (Mojanda)','')
    ax.text(lo+dx,la+dy,f"{nm}  {mm['peak']:,}",color='white' if big else '#c9ced8',fontsize=10 if big else 8,path_effects=halo)
for n,la,lo in [('Quito',-0.1807,-78.4678),('Riobamba',-1.6636,-78.6546),('Ibarra',0.3517,-78.1223),('Latacunga',-0.9352,-78.6155),('Ambato',-1.2491,-78.6168)]:
    ax.plot(lo,la,marker='s',ms=3.5,color='#7f8794',mec='black',mew=0.5); ax.text(lo+0.02,la-0.03,n,color='#8f96a3',fontsize=8.5,path_effects=halo)
ax.set_xlim(W,E);ax.set_ylim(S,N);ax.set_aspect('equal');ax.axis('off')
plt.savefig('overview.png',dpi=100,facecolor='black')
json.dump(idx,open('site/index.json','w'),ensure_ascii=False)
from PIL import Image
im=Image.open('overview.png').convert('RGB'); im.save('site/overview.webp','WEBP',quality=86,method=5)
im.crop((750,350,1450,1300)).save('ovq.png')
