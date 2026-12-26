# python test/light-sheet.py out.jpg <columns> <tile width> <jpg...>   Contact sheet with names. "a.jpg|b.jpg" stacks nothing, just list them in order.
import sys, os
from PIL import Image, ImageDraw
out, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); ims = [(Image.open(f).convert('RGB'), f) for f in sys.argv[4:]]; h = max(round(w * i.height / i.width) for i, _ in ims)
S = Image.new('RGB', (w * cols, h * ((len(ims) + cols - 1) // cols)))
for k, (im, f) in enumerate(ims):
    t = im.resize((w, round(w * im.height / im.width)), Image.LANCZOS); ImageDraw.Draw(t).text((6, 4), '/'.join(f.replace('\\', '/').split('/')[-2:]), fill=(255, 255, 0)); S.paste(t, ((k % cols) * w, (k // cols) * h))
S.save(out, quality=88)
