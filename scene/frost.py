"""Pre-blurs your picture for the glass, so it doesn't have to be blurred live on every frame."""
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance
im = Image.open('scene/your-wallpaper.webp').convert('RGB').resize((960, 540), Image.LANCZOS)
b = ImageEnhance.Color(im.filter(ImageFilter.GaussianBlur(16))).enhance(1.5); b.save('scene/frost.webp', quality=90)
a = np.asarray(b).astype(float) / 255; l = a @ [.3, .59, .11]
n = (l[..., None] * .45 + a * .55) * [.21, .31, .54]
yy, xx = np.mgrid[0:540, 0:960] / 960.0
n += np.exp(-((xx * 1.78 - .40) ** 2 + (yy - .20) ** 2) * 9)[..., None] * np.array([.12, .34, .46])
Image.fromarray((np.clip(n, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(8)).save('scene/frost-night.webp', quality=90)
