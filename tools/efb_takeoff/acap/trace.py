import numpy as np, json, sys
from cal import *
from PIL import Image, ImageDraw
ALT = [14000, 12000, 10000, 8000, 6000, 4000, 2000, 0]
def clean(n):
    D, cols, rows = load(n); D = D.copy()
    for x in cols: D[:, x] = False
    for y in rows: D[y, :] = False
    c = CAL[n]; x0, x1 = int(c[1]), int(c[2])
    for y in range(D.shape[0]):
        if D[y, x0:x1].mean() > .2: D[y, :] = False   # long dashed lines (1799 m line)
    y0, y1 = int(c[3]), int(c[4])
    for x in range(D.shape[1]):
        if D[y0:y1, x].mean() > .1: D[:, x] = False   # vertical dashed lines (max takeoff weight)
    return D
def snap(D, x, y, r=6):
    ys, xs = np.nonzero(D[y - r:y + r + 1, x - r:x + r + 1]); k = np.argmin((ys - r) ** 2 + (xs - r) ** 2)
    return x - r + xs[k], y - r + ys[k]
def trace(D, n, x, y, stop_lb=93000):
    global MAXRUN; MAXRUN = 7 if n == 77 else 14
    x, y = snap(D, x, y)
    for _ in range(12):   # walk a little way down the line, away from the limit lines
        for dx, dy in ((0, 1), (-1, 1), (-1, 0)):
            if D[y + dy, x + dx]: x, y = x + dx, y + dy; break
        else: break
    pts = [(x, y)]; gap = 0
    while x > lb2x(n, stop_lb):
        x -= 1
        k = pts[-8:]; s = (k[-1][1] - k[0][1]) / max(1, len(k) - 1) if len(k) > 1 else 0
        s = max(s, 0); p = pts[-1][1] + s * (gap + 1); tol = (6 if len(pts) < 4 else 2) + 1.5 * s + gap * .3
        lo, hi = int(p - tol), int(p + tol) + 1
        ys = np.nonzero(D[lo:hi, x])[0] + lo
        if len(ys):
            # steep: the run continues downwards from the previous point; take the lowest connected pixel nearest the prediction
            yy = int(ys[np.argmin(abs(ys - p))])
            top = yy
            while D[yy + 1, x] and yy - top < MAXRUN: yy += 1   # steep part: follow the line down this column
            pts.append((x, (top + yy) / 2)); pts[-1] = (x, yy); gap = 0
        else:
            gap += 1
            if gap > 60: break
    return pts
if __name__ == "__main__":
    n = int(sys.argv[1]); ends = json.loads(sys.argv[2]); D = clean(n)
    im = Image.open(f"i{n}.png").convert("RGB")
    if n != 77: im = im.rotate(-90, expand=True)
    d = ImageDraw.Draw(im); out = {}
    for alt, (x, y) in zip(ALT, ends):
        p = trace(D, n, x, y); out[alt] = p
        d.line(p, fill=(255, 0, 0), width=2 if n != 77 else 1); print(alt, len(p), p[0], p[-1])
    json.dump({str(k): v for k, v in out.items()}, open(f"t{n}.json", "w"), default=int)
    im.save(f"o{n}.png")
