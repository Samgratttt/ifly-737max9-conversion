"""The tablet patch puts the MAX 9 takeoff code into both copies of iFly's performance script, and both still parse.
Run: python tools/efb_takeoff/test_patch.py   (needs iFly's MAX 8 package and node)"""
import subprocess, sys, tempfile
from pathlib import Path
sys.path.insert(0, r"D:\MSFS mods\ifly-737max9-tools")
import efb_max9

T = efb_max9.templates(efb_max9.ORIG)
ok = True
for name in ("templates\\js\\Performance\\performance.js", "templates\\js\\Performance\\performance.min.js"):
    out = efb_max9.patch_js(name, T[name])
    checks = {
        "M9TO code": "globalThis.M9TO" in out and "M9TO_ACAP" in out and "M9TO.page" in out,
        "command kept twice": out.count("this._m9cmd=this.calculator.calculate(") == 2,
        "takeoff hook": out.count("M9TO.page.handle(this,") == 1,
        "code 25 text": "Takeoff N1 cannot be calculated. Select a different flap" in out,
    }
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
        f.write(out)
    checks["parses"] = subprocess.run(["node", "--check", f.name], capture_output=True).returncode == 0
    Path(f.name).unlink()
    for k, v in checks.items():
        print(("ok  " if v else "FAIL"), name.split("\\")[-1], k)
        ok &= v
sys.exit(0 if ok else 1)
