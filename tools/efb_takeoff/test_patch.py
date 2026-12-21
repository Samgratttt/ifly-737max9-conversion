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
        "M9TO code": "window.M9TO" in out and "M9TO_ACAP" in out and "M9TO.page" in out,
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
# Features the sim's tablet browser lacks (iFly's own code avoids them too) must not be in our code.
code = efb_max9.takeoff_code()
for feat in (".finally(", "globalThis", "?.", "??", "Object.fromEntries", ".flat(", ".flatMap(", "matchAll", "replaceAll"):
    v = feat not in code
    print(("ok  " if v else "FAIL"), "sim engine: no", feat); ok &= v
# The sim's tablet browser has no globalThis: the MAX 9 code must still load there, and iFly's code after it must run
# even if ours throws (otherwise the Performance app fails with "function is not a constructor").
js = r"""
const vm = require('vm'), fs = require('fs');
const code = fs.readFileSync(process.argv[1], 'utf8');
const run = extra => { const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext('delete globalThis.globalThis; delete Promise.prototype.finally;' + extra, ctx); vm.runInContext(code + '\nwindow.after = 1;', ctx); return ctx; };
const a = run('');
const b = run('Object.defineProperty(window, "M9TO_ACAP", { set() { throw new Error("boom"); } });');
console.log(JSON.stringify({ loads: typeof a.M9TO === 'object' && !!a.M9TO.page && !!a.M9TO_ACAP, after: a.after === 1, afterOnError: b.after === 1 }));
"""
with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
    f.write(efb_max9.takeoff_code())
r = subprocess.run(["node", "-e", js, f.name], capture_output=True, text=True)
Path(f.name).unlink()
import json as _json
res = _json.loads(r.stdout or "{}") if r.returncode == 0 else {}
for k in ("loads", "after", "afterOnError"):
    v = bool(res.get(k)); print(("ok  " if v else "FAIL"), "sim engine (no globalThis)", k); ok &= v
if r.returncode: print(r.stderr[-400:])
sys.exit(0 if ok else 1)
