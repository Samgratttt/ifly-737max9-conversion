"""How well do speeds scaled from a lighter weight match iFly's own answer at the heavier weight?

Needs the sim running with the MAX 9 loaded and its tablet up (http://localhost:8085). Sends takeoff calculations
the same way the tablet does (socket.io 'send_message'), reads the answers from the tablet's data stream, and
compares M9TO.scaleSpeeds (run through node) with iFly. Finishes in about a minute.
Run: python tools/efb_takeoff/measure.py
"""
import json, math, subprocess, sys, time, threading
from pathlib import Path
import socketio

HERE = Path(__file__).parent
URL = "http://localhost:8085"
WEIGHTS = list(range(56000, 76001, 2000))
FLAPS = (5, 15, 25)
BASE = dict(elev=0, rwy_m=3000, cond=0, wind=0, oat=15, qnh=1013.25, thrust=0, atm=0, ac=1, ai=0, cg=20, depth=0)

latest = {}; got = threading.Event()
sio = socketio.Client(reconnection=False)


@sio.on("ifly_data_update")
def _update(data):
    perf = (data.get("data") or data).get("perf") if isinstance(data, dict) else None
    if perf:
        latest.clear(); latest.update(perf); got.set()


@sio.on("connection_rejected")
def _rejected(data):
    print("tablet refused the connection:", data); sys.exit(2)


def calc(flaps, kg):
    b = BASE
    vals = [b["elev"], b["rwy_m"], b["cond"], 0, b["wind"], b["oat"], b["qnh"], b["thrust"], b["atm"], flaps, b["ac"], b["ai"], b["cg"], kg, b["depth"], 0]
    msg = {"command": "JS2WASM_PERF_TAKEOFF", **{f"value{i + 1}": float(v) for i, v in enumerate(vals)}}
    sio.emit("send_message", msg)
    time.sleep(0.45)                     # iFly's own page waits 0.16 s; take two fresh updates after that
    for _ in range(2):
        got.clear(); got.wait(2)
    p = dict(latest)
    return {"err": int(p.get("LastError_Takeoff") or 0), "v1": p.get("V1") or 0, "vr": p.get("VR") or 0, "v2": p.get("V2") or 0, "n1": p.get("N1") or 0}


def scale(s, w_from, w_to):
    js = (f"const M=require({json.dumps(str(HERE / 'm9_takeoff.js'))});"
          f"console.log(JSON.stringify(M.scaleSpeeds({json.dumps(s)},{w_from},{w_to})))")
    return json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)


def main():
    sio.connect(URL, transports=["websocket"]); sio.emit("request_data")
    if not got.wait(5): sys.exit("no data from the tablet: is the sim running with the MAX 9 and its tablet?")
    t0 = time.time(); R = {}
    for f in FLAPS:
        for w in WEIGHTS:
            R[(f, w)] = r = calc(f, w)
            print(f"flaps {f:2d} {w:6d} kg  err {r['err']:2d}  V1 {r['v1']:5.1f} VR {r['vr']:5.1f} V2 {r['v2']:5.1f} N1 {r['n1']:5.1f}")
    sio.disconnect()
    worst = {"v1": 0, "vr": 0, "v2": 0}; pairs = []
    for f in FLAPS:
        ok = [w for w in WEIGHTS if R[(f, w)]["err"] == 0 and R[(f, w)]["vr"] > 0]
        for i, w1 in enumerate(ok):
            for w2 in ok[i + 1:]:
                if w2 - w1 < 4000: continue
                s = scale({k: R[(f, w1)][k] for k in ("v1", "vr", "v2")}, w1, w2)
                d = {k: s[k] - R[(f, w2)][k] for k in ("v1", "vr", "v2")}
                pairs.append({"flaps": f, "from": w1, "to": w2, **d})
                for k in worst: worst[k] = max(worst[k], abs(d[k]))
    n1 = {f: sorted({round(R[(f, w)]["n1"], 1) for w in WEIGHTS if R[(f, w)]["err"] == 0}) for f in FLAPS}
    out = {"results": {f"{f}/{w}": r for (f, w), r in R.items()}, "pairs": pairs, "worst_kt": worst, "n1_by_flaps": n1}
    (HERE / "measure_result.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"\n{len(pairs)} pairs, worst error kt: V1 {worst['v1']:.1f}  VR {worst['vr']:.1f}  V2 {worst['v2']:.1f}"
          f"   (target VR/V2 <= 2, V1 <= 4)   N1 values per flap: {n1}   {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
