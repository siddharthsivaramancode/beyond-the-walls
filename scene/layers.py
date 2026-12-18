"""Marks which parts of your wallpaper move: red = flowers and grass, green = tree leaves, blue = open sky."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
im = Image.open('scene/your-wallpaper.webp').convert('RGB'); W, H = im.size
a = np.asarray(im).astype(float) / 255; r, g, b = a[..., 0], a[..., 1], a[..., 2]
def poly(p):
    m = Image.new('L', (W, H)); ImageDraw.Draw(m).polygon(p, fill=255); return np.asarray(m) / 255
def soft(m, s): return np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(s))) / 255
above = poly([(0, 0), (W, 0), (W, 100), (1800, 92), (1700, 120), (1560, 160), (1420, 145), (1330, 190), (1180, 190), (1050, 205), (940, 180), (850, 160), (815, 170), (815, 262), (0, 262)])
crown = poly([(20, 60), (60, 0), (760, 0), (790, 90), (835, 260), (800, 400), (560, 400), (395, 365), (330, 300), (140, 270), (20, 190)])
blue = np.clip((b - g) * 9 + .25, 0, 1) * np.clip((b - .42) * 6, 0, 1)
white = np.clip((np.minimum(np.minimum(r, g), b) - .62) * 8, 0, 1)
sky = above * np.clip(np.maximum(blue, white), 0, 1)
sky = np.where(crown > 0, sky * (b > g * .98), sky)
sky = np.asarray(Image.fromarray((sky * 255).astype('uint8')).filter(ImageFilter.MedianFilter(5))) / 255
sky = np.where((crown == 0) & (above > 0) & (xx > 840), 1, sky) if False else np.where((crown == 0) & (above > 0), np.maximum(sky, np.arange(W)[None] > 840), sky)
tree = crown * (1 - sky) * np.clip((415 - np.arange(H)[:, None]) / 90, 0, 1)
yy, xx = np.mgrid[0:H, 0:W]
line = np.interp(xx[0], [0, 250, 480, 700, 800, 1180, 1450, 1920], [440, 600, 640, 690, 800, 800, 800, 820])
flowers = np.clip((yy - line[None]) / 150, 0, 1)
flowers *= 1 - soft(poly([(770, 800), (850, 712), (1080, 705), (1185, 790), (1170, 830), (780, 830)]), 8)
out = np.dstack([soft(flowers, 6), soft(tree, 7), soft(sky, 1.2)])
Image.fromarray((out * 255).astype('uint8')).resize((960, 540), Image.LANCZOS).save('scene/mask.webp', lossless=True)
s = Image.fromarray((soft(sky, .8) * 255).astype('uint8')); m = Image.new('RGBA', (W, H), (0, 0, 0, 0)); m.putalpha(s); m.crop((0, 0, W, 300)).save('scene/sky.webp', lossless=True)
# a weathered stone ledge for the taskbar
rng = np.random.default_rng(4); n = np.zeros((60, 1920))
for k, w in ((120, .5), (40, .3), (12, .25), (3, .2)):
    n += w * (np.asarray(Image.fromarray((rng.random((60 // k + 2, 1920 // k + 2)) * 255).astype('uint8')).resize((1920, 60), Image.BICUBIC)) / 255 - .5)
v = .37 + .16 * n; v[:3] += .20; v[3:6] += .06; v[-4:] -= .08
x = 0
while x < 1920:
    x += int(rng.integers(150, 250))
    if x < 1917: v[4:, x:x + 2] -= .13; v[4:, x + 2:x + 3] += .07
Image.fromarray((np.clip(np.dstack([v * .93, v * 1.0, v * 1.06]), 0, 1) * 255).astype('uint8')).save('scene/ledge.webp', quality=92)
Image.fromarray((out * 255).astype('uint8')).resize((960, 540)).save('scene/mask-check.png')
