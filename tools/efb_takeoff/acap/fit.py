import numpy as np, json, sys
from cal import *
from trace import clean, trace, ALT
from census import census
from census2 import row_census
from PIL import Image, ImageDraw
def hat(x, k):
    B = np.zeros((len(x), len(k)))
    for j in range(len(k)):
        if j > 0: m = (x >= k[j-1]) & (x <= k[j]); B[m, j] = (x[m] - k[j-1]) / (k[j] - k[j-1])
        if j < len(k) - 1: m = (x >= k[j]) & (x < k[j+1]); B[m, j] = (k[j+1] - x[m]) / (k[j+1] - k[j])
    return B
def fit(pts, wts, x0, x1, step):
    x = np.array([p[0] for p in pts], float); y = np.array([p[1] for p in pts], float); w0 = np.array(wts, float)
    k = np.unique(np.r_[np.arange(x0, x1, step), x1]); w = w0.copy()
    for _ in range(8):
        B = hat(x, k); A = B * np.sqrt(w)[:, None]
        # light smoothness so empty knot spans stay sane
        S = np.diff(np.eye(len(k)), 2, axis=0) * .3
        c = np.linalg.lstsq(np.vstack([A, S]), np.r_[y * np.sqrt(w), np.zeros(len(S))], rcond=None)[0]
        r = B @ c - y; w = w0 / (1 + (r / 2.5) ** 2) ** 2
    return k, c, r
if __name__ == "__main__":
    n = int(sys.argv[1]); tips = json.loads(sys.argv[2]); left = json.loads(sys.argv[3])
    D = clean(n); a = census(n, tips); b = row_census(n, tips, left); floor = CAL[n][4] - (15 if n == 77 else 25)
    step = (lb2x(n, 2500) - lb2x(n, 0))
    im = Image.open(f"i{n}.png").convert("RGB")
    if n != 77: im = im.rotate(-90, expand=True)
    d = ImageDraw.Draw(im); out = {}
    for i, alt in enumerate(ALT):
        L = trace(D, n, *tips[i])
        P = [(x, y) for x, y in L] + a.get(i, []) + b.get(i, [])
        W = [1] * len(L) + [4] * (len(a.get(i, [])) + len(b.get(i, [])))
        keep = [(p, w) for p, w in zip(P, W) if p[1] < floor]
        x0 = min(p[0] for p, _ in keep); x1 = tips[i][0]
        k, c, r = fit([p for p, _ in keep], [w for _, w in keep], x0, x1, step)
        out[alt] = {"x": k.tolist(), "y": c.tolist()}
        d.line(list(zip(k, c)), fill=(230, 0, 0), width=1)
    json.dump(out, open(f"f{n}.json", "w")); im.save(f"q{n}.png")
