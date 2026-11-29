from PIL import Image; import numpy as np
from scipy import ndimage
im=np.array(Image.open('../../reference-images/how_to_read_contours_shapes.png').convert('L'))
d=im<150
W=d.shape[1]//2
left=d[:, :W]
rows=left.sum(1)>0
runs=[];i=0
while i<len(rows):
    if rows[i]:
        j=i
        while j<len(rows) and rows[j]: j+=1
        if j-i>40: runs.append((i,j))
        i=j
    else: i+=1
print(runs)
shapes=[]
for k,(a,b) in enumerate(runs):
    sub=left[a-6:b+6]
    cols=np.where(sub.any(0))[0]; sub=sub[:,cols[0]-6:cols[-1]+7]
    line=ndimage.binary_dilation(sub,iterations=1)
    free=~line
    lab,n=ndimage.label(free)
    outer=lab[0,0]
    # adjacency: regions touching across line within 4px
    adj={r:set() for r in range(1,n+1)}
    for r in range(1,n+1):
        m=lab==r
        if m.sum()<4: continue
        ring=ndimage.binary_dilation(m,iterations=5)&~m
        for o in np.unique(lab[ring]):
            if o and o!=r and (lab==o).sum()>=4: adj[r].add(o)
    depth={outer:0};q=[outer]
    while q:
        r=q.pop(0)
        for o in adj[r]:
            if o not in depth: depth[o]=depth[r]+1;q.append(o)
    D=np.zeros(sub.shape)
    for r,dv in depth.items(): D[lab==r]=dv
    known=np.isin(lab,list(depth.keys()))
    lab=np.where(known,lab,0)
    # assign line pixels the nearest region depth average via fill
    idx=ndimage.distance_transform_edt(lab==0,return_distances=False,return_indices=True)
    D=D[idx[0],idx[1]]
    print(k,'max depth',max(depth.values()),'regions',len(depth))
    # smooth surface: boundary-constrained harmonic smoothing on terraces
    H=ndimage.gaussian_filter(D,4)
    # innermost dome bump
    for r,dv in depth.items():
        m=lab==r
        if dv>0 and not any(depth.get(o,-1)>dv for o in adj[r]):
            dt=ndimage.distance_transform_edt(m); H+=0.6*dt/ (dt.max()+1e-9)*m
    H=ndimage.gaussian_filter(H,2)
    shapes.append((sub,H,D))
np.save('shapes.npy',np.array(shapes,dtype=object),allow_pickle=True)
