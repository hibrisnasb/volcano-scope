"""Matplotlib writes PNGs; the site serves WebP."""
import glob, os
from PIL import Image
for p in glob.glob('site/*.png'):
    Image.open(p).convert('RGB').save(p[:-4]+'.webp','WEBP',quality=86,method=5); os.remove(p)
if os.path.exists('overview.png'):
    Image.open('overview.png').convert('RGB').save('site/overview.webp','WEBP',quality=86,method=5)
