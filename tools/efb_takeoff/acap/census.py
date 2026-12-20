import numpy as np, json, sys
from cal import *
from trace import clean, ALT
from PIL import Image, ImageDraw
def census(n, tips):
    D = clean(n); c = CAL[n]
    tx = [t[0] for t in tips]; ty = [t[1] for t in tips]
    order = np.argsort(tx); bx = np.array(tx)[order]; by = np.array(ty)[order]
    x0 = int(lb2x(n, 93000)); cols = {}
    for x in range(x0, max(tx) + 1, 2):
        alive = [i for i in range(8) if tx[i] >= x]
        lim = np.interp(x, bx, by)   # brake/tire limit line joins the tips
        r = [(a + b) / 2 for a, b in runs(D[:, x]) if a > lim + 2 and b < c[4] - 1 and b - a < (6 if n == 77 else 12)]
        if len(r) == len(alive):
            for i, y in zip(alive, r): cols.setdefault(i, []).append((x, y))
    return cols
if __name__ == "__main__":
    n = int(sys.argv[1]); tips = json.loads(sys.argv[2]); cols = census(n, tips)
    im = Image.open(f"i{n}.png").convert("RGB")
    if n != 77: im = im.rotate(-90, expand=True)
    d = ImageDraw.Draw(im); out = {}
    for i, alt in enumerate(ALT):
        p = cols.get(i, []); out[alt] = {"tip": tips[i], "pts": p}
        for x, y in p[::3]: d.rectangle([x - 1, y - 1, x + 1, y + 1], outline=(0, 190, 0))
        print(alt, len(p), p[0] if p else None)
    json.dump(out, open(f"m{n}.json", "w"))
    im.save(f"q{n}.png")
