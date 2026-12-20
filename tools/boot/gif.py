"""python gif.py <raw frames> <out.gif> [sheet.png]: 16 greys, played once, the last picture stays."""
import sys
import numpy as np
from PIL import Image, ImageDraw

W, H, MS, HOLD = 960, 720, 40, 700
d = np.fromfile(sys.argv[1], np.uint8).reshape(-1, H, W)
pal = [v for i in range(16) for v in [i * 17] * 3]
ims = []
for f in d:
    im = Image.fromarray(((f.astype(np.uint16) + 8) // 17).astype(np.uint8), "P")
    im.putpalette(pal)
    ims.append(im)
ims[0].save(sys.argv[2], save_all=True, append_images=ims[1:], duration=[MS] * (len(ims) - 1) + [HOLD], optimize=False, disposal=1)
g = Image.open(sys.argv[2])
t = 0
for k in range(g.n_frames):
    g.seek(k)
    t += g.info["duration"]
print(g.size, g.n_frames, "frames,", t, "ms, plays", "once" if "loop" not in g.info else "forever")
if len(sys.argv) > 3:
    pick = [int(x * len(d) / 24) for x in range(24)]
    s = Image.new("L", (6 * 326, 4 * 246), 128)
    for i, k in enumerate(pick):
        s.paste(Image.fromarray(d[k]).resize((320, 240)), (i % 6 * 326 + 3, i // 6 * 246 + 3))
        ImageDraw.Draw(s).text((i % 6 * 326 + 8, i // 6 * 246 + 6), f"{k * MS / 1000:.2f}", fill=128)
    s.save(sys.argv[3])
