import numpy as np
from matplotlib.colors import LinearSegmentedColormap
STOPS=[(0,'#1d5f7a'),(1000,'#2a9d8f'),(2000,'#8ab94a'),(2800,'#e9c46a'),(3600,'#f4a261'),(4400,'#e76f51'),(5000,'#d16ba5'),(5500,'#b8a1f0'),(6300,'#f2f5ff')]
VMAX=6300
CMAP=LinearSegmentedColormap.from_list('andes',[(v/VMAX,c) for v,c in STOPS])
def col(h): return CMAP(np.clip(np.asarray(h)/VMAX,0,1))
