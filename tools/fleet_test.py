"""The registration system on real data, in throwaway folders.
  python fleet_test.py update <old release> <release> <plan> <max9cli of that release>
                                                                 the old full-size liveries become the same registrations in the new size
  python fleet_test.py all <release> <plan>                      every registration, compared with the finished packages"""
import sys
from e2e import *

real = Path("D:/MSFS mods/Community")


def start():
    root = Path(tempfile.mkdtemp(prefix="max9-fleet-", dir=os.environ.get("TEST_DIR", "D:/")))
    c = root / "Packages/Community"
    c.mkdir(parents=True)
    (root / "WASM/MSFS2020").mkdir(parents=True)
    link(c / M8, real / M8)
    return root, c


def state(root, rel):
    return {l[10:].strip(): l[:9].strip() for l in run(root, rel, "status")[1].splitlines() if l[:9].strip() in ("absent", "current", "outdated")}


def same(c, rel, plan, only=None):
    """every installed file of this release equals the finished package it was made from"""
    home = {p: Path(k.get("root") or real) for k in json.load(open(plan, encoding="utf-8"))["components"] for p in k["packages"]}
    ix = json.load(open(Path(rel) / "index.json", encoding="utf-8"))
    fs = [f["path"] for k in ix["components"] if k["kind"] in ("set", "livery") and (only is None or k["id"] in only) for f in k["files"]]
    with ThreadPoolExecutor(6) as ex:
        ok = list(ex.map(lambda f: (c / f).is_file() and md5(c / f) == md5(home[f.split("/")[0]] / f), fs))
    return len(fs), [f for f, o in zip(fs, ok) if not o]


def update(old, rel, plan, cli):
    root, c = start()
    L = "ifly-mod-737max9-livery-"
    try:
        r = subprocess.run([cli, "install", "all"], capture_output=True, text=True, encoding="utf-8", env={**os.environ, "MAX9_SANDBOX": str(root), "MAX9_SOURCE": str(old)})   # its own engine: the receipt has to be an old one
        code, out = r.returncode, r.stdout + r.stderr
        check("old release installs", code == 0, out[-500:])
        put(c / (L + "XYZ-MINE") / "manifest.json", "{}")                      # a livery we didn't install
        s = state(root, rel)
        have = {i for i, v in s.items() if v != "absent"}
        moved = "livery-TF-ICC" in have and "livery-N918AK" in have and "livery-TF-ICB" not in have
        check("old liveries show under their new names", moved and "livery-N17401" in have and len([i for i in have if i.startswith("livery-")]) == 13, sorted(have))
        code, out = run(root, rel, "install", *sorted(i for i in have if not i.startswith("set-")))
        check("updates", code == 0, out[-500:])
        s = state(root, rel)
        now = {i for i, v in s.items() if v != "absent"}
        check("same registrations, all current", {i for i in have if i.startswith("livery-")} == {i for i in now if i.startswith("livery-")} and all(s[i] == "current" for i in now), s)
        pk = {p.name for p in c.iterdir()}
        check("old packages gone, the pilot's own livery untouched", L + "ASA-N913AK" not in pk and L + "ICE-TF-ICB" not in pk and L + "XYZ-MINE" in pk, sorted(pk))
        n, bad = same(c, rel, plan, now)
        check(f"{n} livery files are right", not bad, bad[:5])
        size = sum(f.stat().st_size for p in pk if p.startswith(L) for f in (c / p).rglob("*") if f.is_file())
        print(f"      liveries take {size / 1e9:.2f} GB")
        check("options for every new name", all((root / "WASM/MSFS2020" / M8 / "work" / f"iFly 737-MAX9 {n} (178Seats).ini").is_file() for n in ("Icelandair TF-ICC", "Alaska Airlines N918AK")))
        # a broken shared file and a broken registration
        shared = next((c / (L + "UAL")).rglob("*FUSELAGE3*.dds"))
        own = next((c / (L + "UAL-N17423")).rglob("*.dds"))
        shared.write_bytes(b"x")
        own.unlink()
        code, out = run(root, rel, "repair")
        check("repair fixes a shared and an own texture", code == 0 and "fixed" in out and not same(c, rel, plan, now)[1], out[-400:])
        # one more registration, then none
        keep = [i for i in now if not i.startswith("set-")]
        code, out = run(root, rel, "install", *keep, "livery-N37563", "livery-TF-ICB")
        check("adding registrations", code == 0 and not same(c, rel, plan, {"livery-N37563", "livery-TF-ICB", "set-UAL"})[1], out[-400:])
        code, out = run(root, rel, "install", *[i for i in keep if not i.startswith("livery-N17")])
        pk = {p.name for p in c.iterdir()}
        check("the last United takes the shared textures with it", code == 0 and not [p for p in pk if "UAL" in p] and L + "THY" in pk, sorted(pk))
        code, out = run(root, rel, "uninstall")
        check("uninstalls", code == 0 and {p.name for p in c.iterdir()} == {M8, L + "XYZ-MINE"}, [p.name for p in c.iterdir()])
    finally:
        drop(root)


def every(rel, plan):
    root, c = start()
    try:
        t = time.time()
        code, out = run(root, rel, "install", "all")
        check(f"all registrations install ({time.time() - t:.0f} s)", code == 0, out[-500:])
        n, bad = same(c, rel, plan)
        check(f"{n} files are right", not bad, bad[:5])
        check("file lists correct", all(layout_ok(p) for p in c.iterdir() if p.name != M8))
        print(f"      {sum(f.stat().st_size for p in c.iterdir() if p.name != M8 for f in p.rglob('*') if f.is_file()) / 1e9:.1f} GB on disk")
    finally:
        drop(root)


if __name__ == "__main__":
    update(*sys.argv[2:6]) if sys.argv[1] == "update" else every(*sys.argv[2:4])
    check("real MAX 8 still there", (real / M8 / "manifest.json").is_file())
    print("\nALL PASSED" if not fails else f"\n{len(fails)} FAILED: {fails}")
    sys.exit(bool(fails))
