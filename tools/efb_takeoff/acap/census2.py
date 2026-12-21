import numpy as np, json, sys
from cal import *
from trace import clean, ALT
from census import census
from PIL import Image, ImageDraw
def row_census(n, tips, left):
    D = clean(n); c = CAL[n]; mx = 6 if n == 77 else 12
    tx = np.array([t[0] for t in tips], float); ty = np.array([t[1] for t in tips], float)
    o = np.argsort(ty); out = {}
    for y in range(int(min(ty)) + 2, int(c[4]) - 1):
        alive = [i for i in range(8) if ty[i] < y < left[i]]
        bx = np.interp(y, ty[o], tx[o])   # brake line position on this row
        r = [(a + b) / 2 for a, b in runs(D[y, :]) if b - a < mx and lb2x(n, 93500) < a < max(tx) + 2 and abs((a + b) / 2 - bx) > 5]
        # lines that are not curves: keep only runs left of each curve's tip region
        if len(r) == len(alive):
            for i, x in zip(alive, r): out.setdefault(i, []).append((x, y))
    return out
def clean_curve(p):
    p = sorted(set((round(x, 1), round(y, 1)) for x, y in p)); keep = []
    for x, y in p:   # x up => y down (heavier needs more runway); drop points breaking that against their neighbours
        nb = [q for q in p if abs(q[0] - x) <= 25 and q != (x, y)]
        bad = sum(1 for qx, qy in nb if (qx - x) * (qy - y) > 4)   # same-direction pairs violate monotonicity
        if bad <= len(nb) * .2: keep.append((x, y))
    return keep
if __name__ == "__main__":
    n = int(sys.argv[1]); tips = json.loads(sys.argv[2]); left = json.loads(sys.argv[3])
    a = census(n, tips); b = row_census(n, tips, left)
    im = Image.open(f"i{n}.png").convert("RGB")
    if n != 77: im = im.rotate(-90, expand=True)
    d = ImageDraw.Draw(im); out = {}
    for i, alt in enumerate(ALT):
        p = clean_curve(a.get(i, []) + b.get(i, []))
        out[alt] = {"tip": tips[i], "pts": p}
        for x, y in p[::2]: d.rectangle([x - 1, y - 1, x + 1, y + 1], outline=(0, 200, 0))
        print(alt, len(a.get(i, [])), len(b.get(i, [])), len(p))
    json.dump(out, open(f"m{n}.json", "w")); im.save(f"q{n}.png")
