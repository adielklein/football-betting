# Cuts a Gemini avatar on a flat magenta (#FF00FF) background into a 160px
# transparent webp like the rest of public/avatars, removing the magenta fringe.
#   python3 frontend/scripts/cut_avatar.py <gemini.jpg> frontend/public/avatars/<id>.webp
# then add { id, name, cat } to src/avatars.js and run: node backend/tools/buildGoliCatalog.js
import sys
import numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
# how "magenta" a pixel is: red and blue high, green low
m = np.minimum(r, b) - g
alpha = 1 - np.clip((m - 45) / (165 - 45), 0, 1)
# despill: a magenta cast (blue AND red above green) is removed everywhere -
# it is never in the character (pinks/skin have blue <= green)
cast = np.clip(np.minimum(r, b) - g, 0, None) * ((b > g + 15) & (r > g + 15))
r2 = np.clip(r - cast, 0, 255); b2 = np.clip(b - cast, 0, 255)
a = (alpha * 255).astype(np.uint8)
a[a < 8] = 0
rgba = np.dstack([r2, g, b2, a]).astype(np.uint8)
img = Image.fromarray(rgba, 'RGBA')
bbox = img.split()[-1].getbbox()
img = img.crop(bbox)
w, h = img.size
side = int(max(w, h) / 0.92)   # ~4% margin, like the existing avatars
canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
canvas.paste(img, ((side - w) // 2, (side - h) // 2))
canvas = canvas.resize((160, 160), Image.LANCZOS)
canvas.save(out, 'WEBP', quality=90, method=6)
print('bbox', bbox, '->', out)
