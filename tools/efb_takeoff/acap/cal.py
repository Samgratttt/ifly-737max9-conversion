import numpy as np
from PIL import Image
# chart: (dark threshold, x of 90k lb, x of 200k lb, y of 15k ft, y of 3k ft, grid cols, grid rows)
CAL = {77: (160, 148, 1078, 110, 618.5), 78: (128, 255.5, 1988.5, 198.5, 1145.5)}
CAL[79] = CAL[80] = CAL[78]
def load(n):
    im = Image.open(f"i{n}.png").convert("L")
    if n != 77: im = im.rotate(-90, expand=True)
    a = np.asarray(im); D = a < CAL[n][0]
    H, W = D.shape
    g = a < 200 if n == 77 else D
    cols = [x for x in range(W) if g[:, x].mean() > (.4 if n == 77 else .45)]
    rows = [y for y in range(H) if g[y, :].mean() > (.4 if n == 77 else .45)]
    return D, cols, rows
def x2lb(n, x): c = CAL[n]; return 90000 + (x - c[1]) / (c[2] - c[1]) * 110000
def lb2x(n, lb): c = CAL[n]; return c[1] + (lb - 90000) / 110000 * (c[2] - c[1])
def y2ft(n, y): c = CAL[n]; return 15000 - (y - c[3]) / (c[4] - c[3]) * 12000
def runs(col):
    r, s = [], None
    for y, v in enumerate(col):
        if v and s is None: s = y
        if not v and s is not None: r.append((s, y - 1)); s = None
    return r
