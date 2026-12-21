"""Curves the tracer could not follow on its own (ISA+15 chart): follow a hand-read guide polyline, snapping to the drawn line."""
import numpy as np, json
from cal import *
from trace import clean
from fit import fit
G = {14000: [(1078,308),(1042,345),(998,465),(908,545),(890,610),(868,660),(798,712),(740,760),(650,828),(500,930),(320,1005)],
     12000: [(1218,365),(1180,458),(1080,535),(1070,580),(1055,645),(968,695),(950,720),(898,763),(890,775),(795,828),(650,910),(600,950),(450,995),(320,1047)],
     10000: [(1370,440),(1355,460),(1265,520),(1253,560),(1225,635),(1137,688),(1125,705),(1065,742),(1055,760)],
     8000: [(1472,473),(1410,527),(1397,580),(1358,647),(1270,695),(1250,720)],
     2000: [(1840,560),(1828,600),(1795,655),(1690,730),(1610,775)]}
MID = {8000: (10000, 6000), 2000: (4000, 0)}
n = 78; D = clean(n); f = json.load(open("f78_pass1.json")); floor = CAL[n][4] - 25
for alt, g in G.items():
    gx = np.array([p[0] for p in g][::-1], float); gy = np.array([p[1] for p in g][::-1], float)
    pts = []
    for x in range(int(gx[0]), int(gx[-1]) + 1):
        p = np.interp(x, gx, gy); s = abs(np.interp(x + 1, gx, gy) - np.interp(x - 1, gx, gy)) / 2
        lo, hi = int(p - 8 - s), int(p + 8 + s) + 1
        ys = np.nonzero(D[lo:hi, x])[0] + lo
        if len(ys): pts += [(x, float(y)) for y in ys if abs(y - p) <= 8 + s]
    # below the guide: keep the earlier fit (those parts were fine)
    old = f[str(alt)]; ox, oy = np.array(old["x"]), np.array(old["y"])
    if alt in MID:   # smooth low-weight part: halfway between the curves either side
        a, b = MID[alt]; A, B = f[str(a)], f[str(b)]
        for x in range(int(min(A["x"][0], B["x"][0])) + 1, int(gx[0])):
            y = (np.interp(x, A["x"], A["y"]) + np.interp(x, B["x"], B["y"])) / 2
            if y < floor: pts.append((float(x), float(y)))
    else:
        pts += [(float(x), float(y)) for x, y in zip(ox, oy) if x < gx[0] and y < floor]
    k, c, r = fit(pts, [1] * len(pts), min(p[0] for p in pts), gx[-1], lb2x(n, 2500) - lb2x(n, 0))
    f[str(alt)] = {"x": k.tolist(), "y": c.tolist()}; print(alt, len(pts))
json.dump(f, open("f78.json", "w"))
