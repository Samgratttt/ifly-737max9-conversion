"""iFly's landing answers against Boeing's charts for the MAX 8 and the MAX 9.

Waits for the sim (up to 4 h), then sends landing calculations the way the tablet does and saves every raw answer.
Takes about a minute. Changes nothing on the plane.   Run: python tools/efb_landing/measure.py
"""
import json, sys, time, threading
from pathlib import Path
import socketio

HERE = Path(__file__).parent
latest = {}; got = threading.Event()
sio = socketio.Client(reconnection=False)


@sio.on("ifly_data_update")
def _update(data):
    perf = (data.get("data") or data).get("perf") if isinstance(data, dict) else None
    if perf:
        latest.clear(); latest.update(perf); got.set()


def ask(cmd, vals):
    sio.emit("send_message", {"command": cmd, **{f"value{i + 1}": float(v) for i, v in enumerate(vals)}})
    time.sleep(0.45)
    for _ in range(2):
        got.clear(); got.wait(2)
    return {k: latest.get(k) for k in ("LastError_Landing", "MaxLandingWeight", "QuickTurnaroundLimitWeight", "LandingDistance", "VREF")}


# codes from iFly's perf-calculator.js: autobrakes 1-3, 4 = max; reversers 1 = all; failures 1 = none; 14 = wet ice
def enroute(flaps, kg, brakes=4, cond=0, rev=1, rwy=4000):
    return ask("JS2WASM_PERF_LANDING_ENROUTE", [0, rwy, cond, 0, 0, 15, 1013.25, flaps, 1, 0, brakes, 0, kg, rev, 0, 1])


def dispatch(flaps, rwy, brakes=4, cond=0):
    return ask("JS2WASM_PERF_LANDING_DISPATCH", [0, rwy, cond, 0, 0, 15, 1013.25, flaps, 1, 0, brakes, 0])


def run(wait_s=4 * 3600):
    end = time.time() + wait_s
    while True:
        try:
            sio.connect("http://localhost:8085", transports=["websocket"]); sio.emit("request_data")
            if got.wait(8) and (enroute(30, 62000)["LandingDistance"] or 0) > 0: break
            sio.disconnect()
        except Exception:
            pass
        if time.time() > end: sys.exit("the sim did not come up")
        time.sleep(10)
    t0 = time.time(); rows = []
    def add(kind, fn, **kw):
        rows.append({"kind": kind, **kw, **fn(**kw)}); print(json.dumps(rows[-1]), flush=True)
        (HERE / "measure_result.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    for f in (15, 30, 40):
        for kg in (50000, 56000, 62000, 68000, 74000): add("enroute", enroute, flaps=f, kg=kg)
        for m in (1300, 1500, 1700, 1900, 2200, 3000): add("dispatch", dispatch, flaps=f, rwy=m)
    for b in (1, 2, 3): add("enroute", enroute, flaps=30, kg=64000, brakes=b)
    for c in (1, 14): add("enroute", enroute, flaps=30, kg=64000, cond=c); add("dispatch", dispatch, flaps=30, rwy=2000, cond=c)
    add("enroute", enroute, flaps=30, kg=64000, rev=3)
    sio.disconnect(); print(f"DONE {len(rows)} answers in {time.time() - t0:.0f} s")
    return rows


if __name__ == "__main__":
    run()
