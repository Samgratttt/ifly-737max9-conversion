"""Turn the fitted chart curves into the table m9_takeoff.js reads: max weight by runway length, per altitude and ISA deviation."""
import json, numpy as np
from cal import *
CH = {77: 0, 78: 15, 79: 25, 80: 35}          # ISA deviation of each chart (Rev K pages 3-29..3-32)
BAD = {78: [], 79: [10000, 2000], 80: [14000]}   # curves the tracer could not follow: filled from neighbours
ALTS = [0, 2000, 4000, 6000, 8000, 10000, 12000, 14000]
LEN = np.arange(3500, 15001, 250)
TIPS = {78: [[1078,309],[1218,365],[1370,440],[1475,472],[1565,518],[1705,533],[1840,560],[1903,672]],
        79: [[905,297],[1076,298],[1220,368],[1340,395],[1460,440],[1578,482],[1680,510],[1770,520]],
        80: [[730,273],[898,278],[1073,280],[1190,310],[1298,360],[1378,380],[1458,398],[1537,412]]}
TIP_ALT = [14000, 12000, 10000, 8000, 6000, 4000, 2000, 0]
def curve(n, alt):
    f = json.load(open(f"f{n}.json"))[str(alt)]
    x = np.array(f["x"]); y = np.array(f["y"])
    lb = np.array([x2lb(n, v) for v in x]); ft = np.array([y2ft(n, v) for v in y])
    ft = np.maximum.accumulate(ft)               # heavier never needs less runway
    tip_lb, tip_ft = lb[-1], ft[-1]
    w = np.interp(LEN, ft, lb, left=np.nan, right=tip_lb)
    return w, tip_lb, tip_ft
out = {"source": "Boeing D6-38A004 Rev K (July 2025), 3.3.21-3.3.24, 737-9 LEAP-1B28, dry runway, zero wind, A/C off",
       "lengthsFt": LEN.tolist(), "alts": ALTS, "charts": []}
for n, dev in CH.items():
    W = {a: curve(n, a) for a in ALTS}
    for a in BAD.get(n, []):
        i = ALTS.index(a)
        lo, hi = (ALTS[i - 1], ALTS[i + 1]) if 0 < i < len(ALTS) - 1 and ALTS[i + 1] not in BAD.get(n, []) else (ALTS[i - 2], ALTS[i - 1])
        if a == 14000 and 12000 in W: lo, hi = 10000, 12000
        t = (a - lo) / (hi - lo)
        w = W[lo][0] * (1 - t) + W[hi][0] * t
        tx, ty = TIPS[n][TIP_ALT.index(a)]; tl, tf = x2lb(n, tx), y2ft(n, ty)
        w = np.where(LEN >= tf, tl, np.minimum(w, tl))
        W[a] = (w, tl, tf)
    out["charts"].append({"isaDev": dev, "lb": {str(a): [None if np.isnan(v) else round(float(v)) for v in W[a][0]] for a in ALTS},
                          "tipLb": {str(a): round(float(W[a][1])) for a in ALTS}, "tipFt": {str(a): round(float(W[a][2])) for a in ALTS}})
json.dump(out, open("acap_max9.json", "w"), indent=0)
for c in out["charts"]: print(c["isaDev"], {a: c["tipLb"][a] for a in c["tipLb"]})
