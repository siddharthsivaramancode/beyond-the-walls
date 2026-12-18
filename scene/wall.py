"""Builds the taskbar out of the Wall in your picture: real stone and pillars, with a capstone for the critters to stand on."""
import numpy as np
from PIL import Image, ImageOps, ImageFilter, ImageEnhance
im = Image.open('scene/your-wallpaper.webp').convert('RGB')
half = im.crop((890, 345, 1530, 385)).resize((960, 60), Image.LANCZOS)
s = Image.new('RGB', (1920, 60)); s.paste(half, (0, 0)); s.paste(ImageOps.mirror(half), (960, 0))
a = np.asarray(ImageEnhance.Contrast(s.filter(ImageFilter.UnsharpMask(3, 130, 2))).enhance(1.5)).astype(float) / 255
a -= (np.asarray(s.filter(ImageFilter.GaussianBlur(120))).astype(float) / 255 - a.mean((0, 1))) * .8   # even out the haze
a = a / a.mean((0, 1)) * np.array([.235, .30, .315])
y = np.arange(60)[:, None, None]
a *= 1.12 - y / 60 * .42
# the Wall's pillars, spaced like they are in the picture
for x in range(70, 1920, 148):
    a[:, x:x + 20] *= 1.30; a[:, x:x + 3] *= 1.25; a[:, x + 20:x + 27] *= np.linspace(.52, .95, 7)[None, :, None]
cap = y[:, 0, 0] < 9
a[cap] = a[cap] * .45 + np.array([.36, .43, .42]) * .72
a[0:2] += .22; a[7:9] *= .8; a[9:14] *= np.linspace(.5, .95, 5)[:, None, None]
Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).save('scene/ledge.webp', quality=95)
