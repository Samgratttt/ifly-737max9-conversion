"""End-to-end tests of the installer engine in a throwaway folder. The real simulator folders are never written.
  python e2e.py mini                       every rule and failure case, on a tiny made-up aircraft
  python e2e.py full <Community> <release> the real release, compared byte for byte with the finished packages"""
import hashlib
import http.server
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CLI, PACK = REPO / "target/release/max9cli.exe", REPO / "target/release/max9pack.exe"
BASE, M8 = "ifly-mod-737max9-stretch", "ifly-aircraft-737max8"
fails = []


def check(name, ok, info=""):
    print(("pass  " if ok else "FAIL  ") + name + ("" if ok else f"   {info}"))
    if not ok:
        fails.append(name)


def link(at, to):
    subprocess.run(["cmd", "/c", "mklink", "/J", str(at), str(to)], check=True, capture_output=True)


def is_link(p):
    return os.path.isjunction(p)


def drop(root):
    """Delete a test tree; links are unlinked first so nothing behind them is touched."""
    for d, subs, _ in os.walk(root):
        for s in list(subs):
            p = os.path.join(d, s)
            if os.path.isjunction(p):
                os.rmdir(p)
                subs.remove(s)
    shutil.rmtree(root)


def put(p, data):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(data if isinstance(data, bytes) else data.encode())


def snap(root):
    """Every file and folder link below root, with contents."""
    out = {}
    for d, subs, files in os.walk(root):
        for s in list(subs):
            p = os.path.join(d, s)
            if os.path.isjunction(p):
                out[os.path.relpath(p, root)] = "link"
                subs.remove(s)
        for f in files:
            p = os.path.join(d, f)
            out[os.path.relpath(p, root)] = hashlib.md5(Path(p).read_bytes()).hexdigest()
    return out


def run(root, src, *args, **env):
    r = subprocess.run([str(CLI), *args], capture_output=True, text=True, encoding="utf-8",
                       env={**os.environ, "MAX9_SANDBOX": str(root), "MAX9_SOURCE": str(src), **env})
    return r.returncode, r.stdout + r.stderr


def layout_ok(pkg):
    want = {str(p.relative_to(pkg)).replace("\\", "/"): p.stat().st_size for p in pkg.rglob("*") if p.is_file()}
    want = {k: v for k, v in want.items() if k not in ("layout.json", "manifest.json") and not k.startswith("Data/Tool/EFB/data/")}
    c = json.loads((pkg / "layout.json").read_text(encoding="utf-8"))["content"]
    return {e["path"]: e["size"] for e in c} == want and all(e["date"] > 1.3e17 for e in c)


class Web(http.server.BaseHTTPRequestHandler):
    """A file server with ranges that can drop connections or damage data."""
    root, cut, damage, hits = None, 0, 0, []

    def log_message(self, *a):
        pass

    def do_GET(self):
        p = self.root / self.path.strip("/")
        if not p.is_file():
            return self.send_error(404)
        d = p.read_bytes()
        rng = re.match(r"bytes=(\d+)-", self.headers.get("Range", ""))
        at = int(rng[1]) if rng else 0
        Web.hits.append((p.name, at))
        self.send_response(206 if rng else 200)
        self.send_header("Content-Length", str(len(d) - at))
        self.end_headers()
        body = d[at:]
        if p.suffix == ".m9" and Web.damage:
            Web.damage -= 1
            body = bytes([body[0] ^ 255]) + body[1:]
        if p.suffix == ".m9" and Web.cut:
            Web.cut -= 1
            body = body[:len(body) // 2]
        self.wfile.write(body)
        self.close_connection = True


def mini():
    T = Path(tempfile.mkdtemp(prefix="max9-mini-"))
    rnd = random.Random(4)
    made = T / "made"
    m8 = made / M8
    put(m8 / "manifest.json", '{"package_version": "1.1.0.3"}')
    put(m8 / "layout.json", "{}")
    model = rnd.randbytes(900_000)
    put(m8 / "SimObjects/Airplanes/iFly 737-MAX8/model/iFly737Max.gltf", model)
    put(m8 / "Data/Tool/EFB/iFly-EFB.exe", b"tablet" * 9000)
    put(m8 / "Data/Tool/737MAX_Plugin.exe", b"plugin")
    put(m8 / "Data/same.bin", rnd.randbytes(50_000))
    A8, A9, X = "SimObjects/Airplanes/iFly 737-MAX8", "SimObjects/Airplanes/iFly 737-MAX9", "iFly737Max_INTERIOR.xml"
    knobs = {"iFly": b"<left and right click>" * 3000, "MSFS": b"<drag, push and wheel>" * 3000}  # same size, like the real ones
    for s, d in {**{f"VCStyle/{k}": v for k, v in knobs.items()}, "model": knobs["iFly"]}.items():
        put(m8 / A8 / s / X, d)
        put(made / BASE / A9 / s / X, d + b"<nine>" * (1 if b"drag" in d else 2))
    b = made / BASE
    put(b / "manifest.json", '{"title": "max9"}')
    put(b / "SimObjects/Airplanes/iFly 737-MAX9/model/iFly737Max.gltf", model[:400_000] + b"plug" * 500 + model[400_000:])
    put(b / "Data/Tool/EFB/iFly-MAX9-EFB.exe", b"tablet" * 8999 + b"TABLET")
    put(b / "Data/same.bin", (m8 / "Data/same.bin").read_bytes())
    put(b / "Data/Tool/EFB/Boot/max9.gif", b"GIF89a-nine")
    put(b / "Data/Tool/MAX9-Helper.exe", b"helper")
    put(b / "Data/empty.txt", b"")
    put(b / "Data/new.bin", rnd.randbytes(300_000))
    put(b / "Data/Tool/EFB/data/navigraph_tokens.json", "SECRET-LOGIN")
    put(b / "Data/Tool/EFB/config.ini", "PackageFolder=SECRET-PATH")
    put(b / "Data/Tool/settings.ini", "SECRET-SETTING")
    put(b / "layout.json", '{"content": "SECRET-LAYOUT"}')
    LV = ["ifly-mod-737max9-livery-a", "ifly-mod-737max9-livery-b"]
    common = rnd.randbytes(200_000)
    for n in LV:
        put(made / n / "manifest.json", "{}")
        put(made / n / "tex/common.dds", common)
        put(made / n / f"tex/{n}.dds", rnd.randbytes(400_000))
    parts = [dict(id="aircraft", kind="aircraft", title="737 MAX 9", packages=[BASE], group="aircraft"),
             dict(id="a", kind="livery", title="A", packages=[LV[0]], group="a", profile=dict(name="Livery A", text="[Options]\n")),
             dict(id="b", kind="livery", title="B", packages=[LV[1]], group="b")]
    plan = dict(version="1.0.0", community=str(made), max8=str(m8), level=3, components=parts)
    rel = T / "rel1"

    def pack(out):
        put(T / "plan.json", json.dumps(plan))
        r = subprocess.run([str(PACK), str(T / "plan.json"), str(out)], capture_output=True, text=True)
        assert r.returncode == 0, r.stderr
    pack(rel)
    blob = b"".join(p.read_bytes() for p in rel.iterdir())
    check("release holds no private files", b"SECRET" not in blob and "tokens" not in (rel / "index.json").read_text())
    check("release patches are small", sum(p.stat().st_size for p in rel.glob("*aircraft*")) < 330_000)

    XML = ('<?xml version="1.0" encoding="windows-1252"?>\r\n<SimBase.Document Type="SimConnect" version="1,0">\r\n  <Launch.Addon>\r\n'
           '    <Name>Other</Name>\r\n  </Launch.Addon>\r\n</SimBase.Document>\r\n').encode()

    def world(name, max8=True):
        w = T / name
        c = w / "Packages/Community"
        put(c / "someone-elses-addon/manifest.json", "{}")
        if max8:
            shutil.copytree(m8, c / M8)
        put(w / "LocalCache/exe.xml", XML)
        put(w / "WASM/MSFS2020" / M8 / "work/nav.db", "nav")
        return w, c

    # install, look, change, update, remove
    w, c = world("w1")
    before = snap(w)
    code, out = run(w, rel, "install", "all")
    check("installs", code == 0, out)
    for n in [BASE, *LV]:
        got = {k: v for k, v in snap(c / n).items() if "config.ini" not in k and k != "layout.json" and "iFly-EFB.ini" not in k}
        want = {k: v for k, v in snap(made / n).items() if not re.search(r"EFB\\data|config\.ini|settings\.ini|layout\.json", k)}
        check(f"{n}: files identical", got == want, set(got.items()) ^ set(want.items()))
        check(f"{n}: layout.json matches", layout_ok(c / n))
    wasm = w / "WASM/MSFS2020"
    check("work folders linked", all(is_link(wasm / n / "work") and (wasm / n / "work/nav.db").read_text() == "nav" for n in [BASE, "ifly-aircraft-737max9"]))
    xml = (w / "LocalCache/exe.xml").read_text()
    check("startup entry added, others kept", f"{BASE}\\Data\\Tool\\EFB\\iFly-MAX9-EFB.exe" in xml and "<Name>Other</Name>" in xml)
    cfg = (c / BASE / "Data/Tool/EFB/config.ini").read_text()
    check("iFly's plugin added too", f"{M8}\\Data\\Tool\\737MAX_Plugin.exe" in xml and "MAX9-Helper.exe" in xml and xml.count("<Launch.Addon>") == 4, xml)
    check("tablet config written", f"PackageFolder={c / BASE}\n" in cfg and f"WorkFolder={wasm / BASE}\n" in cfg, cfg)
    check("painter options written", (wasm / M8 / "work/Livery A.ini").read_text() == "[Options]\n")
    ini = c / BASE / "Data/Tool/EFB/config.ini"
    for how in ("folder", "repair"):
        ini.write_text(cfg.replace(f"WorkFolder={wasm / BASE}\n", f"WorkFolder={wasm / BASE}\\work\n"))
        ini.chmod(0o444)
        code, out = run(w, rel, how)
        check(f"wrong tablet folder, read-only: put right by {how}", code == 0 and ini.read_text() == cfg and layout_ok(c / BASE), out + ini.read_text())
    check("a right tablet folder is left alone", "put right: false" in run(w, rel, "folder")[1])
    check("no leftovers", sorted(p.name for p in (w / "Packages").iterdir()) == ["Community"])
    check("status is current", run(w, rel, "status")[1].count("current") == 3)
    t = (c / BASE / "Data/new.bin").stat().st_mtime_ns
    put(wasm / M8 / "work/Livery A.ini", "mine")
    put(c / BASE / "Data/Tool/EFB/config.ini", cfg.replace(str(wasm / BASE), str(wasm / BASE / "work")))  # as 1.1.7 wrote it
    code, out = run(w, rel, "install", "b")
    check("the tablet's old folder setting is put right", (c / BASE / "Data/Tool/EFB/config.ini").read_text() == cfg and layout_ok(c / BASE))
    check("removing one livery", code == 0 and not (c / LV[0]).exists() and (c / LV[1]).exists(), out)
    check("untouched parts aren't rebuilt", (c / BASE / "Data/new.bin").stat().st_mtime_ns == t)
    put(c / LV[1] / "SimObjects/Airplanes/B/aircraft.cfg", '[GENERAL]\nui_title="no"\n[FLTSIM.0]\ntitle = "Livery B" ; x\n')
    A, B = wasm / M8 / "work/Livery A.ini", wasm / M8 / "work/Livery B.ini"
    put(A, "[Styles]\nUNIT=1\nEngine_Type=LEAP_1B28\n")
    code, out = run(w, rel, "engine", "a=1B27", "b=1B27")
    check("engine: only that line changes, and a jet without options gets it", code == 0 and A.read_text() == "[Styles]\nUNIT=1\nEngine_Type=LEAP_1B27\n" and B.read_bytes() == b"[Styles]\r\nEngine_Type=LEAP_1B27\r\n", out)
    code, out = run(w, rel, "engine", "a=1B99")
    check("an engine iFly doesn't have is refused", code != 0 and "1B27" in A.read_text(), out)
    B.unlink(); put(A, "mine")
    code, out = run(w, rel, "install", "a", "b")
    check("adding it back keeps the pilot's options", code == 0 and (wasm / M8 / "work/Livery A.ini").read_text() == "mine", out)
    put(c / BASE / "Data/Tool/EFB/data/navigraph_tokens.json", "MY LOGIN")
    put(b / "Data/new.bin", rnd.randbytes(310_000))
    plan["version"] = "1.0.1"
    rel2 = T / "rel2"
    pack(rel2)
    check("update is noticed", "outdated  aircraft" in run(w, rel2, "status")[1])
    code, out = run(w, rel2, "install", "all")
    check("update keeps the tablet login", code == 0 and (c / BASE / "Data/Tool/EFB/data/navigraph_tokens.json").read_text() == "MY LOGIN", out)
    check("update installed", (c / BASE / "Data/new.bin").stat().st_size == 310_000 and layout_ok(c / BASE))
    put(wasm / BASE / "module.dll", "compiled")
    code, out = run(w, rel2, "uninstall")
    after = snap(w)
    extra = {k for k in after if after[k] != before.get(k)} | {k for k in before if k not in after}
    check("uninstall leaves everything else as it was", code == 0 and extra <= {r"WASM\MSFS2020\%s\work\Livery A.ini" % M8, r"LocalCache\exe.xml.before-max9"}, f"{out} {extra}")
    check("uninstalling twice is harmless", run(w, rel2, "uninstall")[0] == 0)

    # a livery that a later release no longer has (replaced by another) goes with the next change, or comes back on failure
    wr, cr = world("w-retired")
    run(wr, rel2, "install", "all")
    now = plan["components"]
    plan["components"] = [q for q in now if q["id"] != "b"]
    rel_less = T / "rel-less"
    pack(rel_less)
    plan["components"] = now
    with open(cr / LV[1] / "manifest.json", "rb+") as held:
        import msvcrt
        msvcrt.locking(held.fileno(), msvcrt.LK_NBLCK, 1)
        code, out = run(wr, rel_less, "install", "a")
        check("a retired livery in use: nothing changes", code != 0 and "in use" in out and (cr / LV[0]).exists() and layout_ok(cr / LV[1]), out)
    code, out = run(wr, rel_less, "install", "a")
    check("a retired livery is removed", code == 0 and not (cr / LV[1]).exists() and (cr / LV[0]).exists() and (cr / "someone-elses-addon").exists(), out)
    check("its note is gone, the rest is current", run(wr, rel_less, "status")[1].count("current") == 2 and LV[1] not in "".join(q.read_text(errors="ignore") for q in wr.rglob("installed.json")))

    run(w, rel2, "install", "all")
    shutil.rmtree(w / "state")
    code, out = run(w, rel2, "uninstall")
    check("uninstall also takes a copy installed by hand", code == 0 and sorted(p.name for p in c.iterdir()) == [M8, "someone-elses-addon"], out)

    # refusals leave the disk alone
    def refuses(name, words, source=rel, max8=True, prepare=lambda w, c: None, args=("install", "all"), **env):
        w, c = world("r" + str(len(list(T.iterdir()))), max8)
        prepare(w, c)
        s = snap(w)
        code, out = run(w, source, *args, **env)
        e = snap(w)
        gone = {k: v for k, v in e.items() if not k.startswith(r"Packages\_max9-downloads")}
        check(f"refuses: {name}", code != 0 and words in out and gone == s, f"{code} {out} {set(gone) ^ set(s)}")
        return w, c
    refuses("no MAX 8", "wasn't found", max8=False)
    refuses("other iFly version", "version 1.1.0.3", prepare=lambda w, c: put(c / M8 / "manifest.json", '{"package_version": "1.2"}'))
    refuses("changed MAX 8 file", "changed file: Data/same.bin", prepare=lambda w, c: put(c / M8 / "Data/same.bin", "x"))
    refuses("simulator running", "running", prepare=lambda w, c: put(w / "state/pretend-running", ""))
    refuses("simulator running, uninstall", "running", prepare=lambda w, c: put(w / "state/pretend-running", ""), args=("uninstall",))
    bad = T / "bad"
    shutil.copytree(rel, bad)
    p = next(bad.glob("*aircraft*"))
    d = bytearray(p.read_bytes())
    d[len(d) // 2] ^= 1
    p.write_bytes(d)
    refuses("damaged release", "damaged", source=bad)
    for name, words, edit in [("release writing outside its folders", "unexpected", lambda i: i["components"][0]["files"][0].update(path=BASE + "/../evil")),
                              ("release naming someone's package", "unexpected", lambda i: i["components"][0].update(packages=["someone-elses-addon"])),
                              ("not enough space", "Not enough space", lambda i: i["components"][0]["files"][0].update(size=10 ** 14))]:
        e = T / ("edit" + str(len(list(T.iterdir()))))
        shutil.copytree(rel, e)
        ix = json.loads((e / "index.json").read_text())
        edit(ix)
        (e / "index.json").write_text(json.dumps(ix))
        refuses(name, words, source=e)
    refuses("cancel during build", "Cancelled", MAX9_STOP_AT="0.5")

    # a file held open during an update: everything goes back
    w, c = world("w2")
    run(w, rel, "install", "all")
    s = snap(w)
    with open(c / LV[1] / "tex/common.dds", "rb"):
        code, out = run(w, rel2, "install", "a")
        check("folder in use: undone", code != 0 and "in use" in out and snap(w) == s, f"{code} {out}")
        code, out = run(w, rel2, "uninstall")
        check("folder in use: uninstall undone", code != 0 and "in use" in out and snap(w) == s, f"{code} {out}")
    check("then works once it's free", run(w, rel2, "install", "a")[0] == 0 and not (c / LV[1]).exists())

    # what starts with the simulator
    w, c = world("w7")
    x = w / "LocalCache/exe.xml"
    look = lambda *a: run(w, rel, "startup", *a)[1]
    check("nothing starts before installing", "plugin: false, tablet: false" in look())
    own = XML.replace(b"</SimBase", b"  <Launch.Addon><Name>iFly by Manager</Name><Disabled>True</Disabled><Path>" + str(c / M8).encode() + b"\\Data\\Tool\\737MAX_Plugin.exe</Path></Launch.Addon>\r\n</SimBase")
    put(x, own)
    run(w, rel, "install", "all")
    t = x.read_text()
    check("iFly's own entry is switched on, not doubled", t.count("737MAX_Plugin.exe") == 1 and "iFly by Manager</Name><Disabled>False" in t and "plugin: true, tablet: true, helper: true" in look(), t)
    put(x, XML)
    check("notices both are gone", "plugin: false, tablet: false" in look())
    check("fixes both", "plugin: true, tablet: true, helper: true" in look("fix"), x.read_text())
    put(x, x.read_bytes().replace(b'version="1,0">', b'version="1,0"><Disabled>True</Disabled>'))
    off = "plugin: false, tablet: false" in look()
    run(w, rel, "repair")
    check("a list that is off is noticed, and only switched on when asked", off and b"<Disabled>True" in x.read_bytes() and "plugin: true, tablet: true, helper: true" in look("fix"))
    put(w / "state/pretend-running", "")
    s = x.read_bytes()
    check("no fixing while the simulator runs", "running" in look("fix") and x.read_bytes() == s)
    (w / "state/pretend-running").unlink()
    (c / M8 / "Data/Tool/737MAX_Plugin.exe").unlink()
    check("says so when the plugin itself is missing", "plugin: false" in look() and "missing" in look("fix"))

    # repair
    w, c = world("w5")
    check("repair without an install refuses", "nothing to repair" in run(w, rel, "repair")[1])
    run(w, rel, "install", "all")
    put(c / BASE / "Data/Tool/EFB/data/navigraph_tokens.json", "MY LOGIN")
    s = snap(w)
    code, out = run(w, rel, "repair")
    check("repair finds nothing wrong in a good install", code == 0 and "fixed []" in out and snap(w) == s, out)
    put(c / BASE / "Data/same.bin", "broken")
    (c / BASE / "SimObjects/Airplanes/iFly 737-MAX9/model/iFly737Max.gltf").unlink()
    d = bytearray((c / LV[0] / "tex/common.dds").read_bytes())
    d[99] ^= 1
    (c / LV[0] / "tex/common.dds").write_bytes(d)
    (c / LV[1] / "layout.json").unlink()
    t = (c / BASE / "Data/new.bin").stat().st_mtime_ns
    broken = snap(w)
    with open(c / BASE / "Data/same.bin", "rb"):
        code, out = run(w, rel, "repair")
        check("repair with a file in use: undone", code != 0 and "in use" in out and snap(w) == broken, f"{code} {out}")
    code, out = run(w, rel, "repair", MAX9_STOP_AT="0.3")
    check("repair can be cancelled", code != 0 and snap(w) == broken, out)
    code, out = run(w, rel, "repair")
    same = {k: v for k, v in snap(w).items() if "layout.json" not in k} == {k: v for k, v in s.items() if "layout.json" not in k}
    check("repair fixes exactly the broken files", code == 0 and same and out.count('"') == 8 and all(layout_ok(c / n) for n in [BASE, *LV]), out)
    check("repair leaves good files and the login alone", (c / BASE / "Data/new.bin").stat().st_mtime_ns == t and (c / BASE / "Data/Tool/EFB/data/navigraph_tokens.json").read_text() == "MY LOGIN")
    check("repair leaves nothing behind", sorted(p.name for p in (w / "Packages").iterdir()) == ["Community"])
    put(w / "state/pretend-running", "")
    check("repair waits for the simulator", "running" in run(w, rel, "repair")[1])

    # the tablet: own program name, coming from 1.1.0, an antivirus that takes it away
    tab = "Data/Tool/EFB/iFly-MAX9-EFB.exe"
    (b / tab).rename(b / "Data/Tool/EFB/iFly-EFB.exe")
    gif = b / "Data/Tool/EFB/Boot/max9.gif"
    nine = gif.read_bytes()
    gif.unlink()
    pack(T / "rel-old")
    (b / "Data/Tool/EFB/iFly-EFB.exe").rename(b / tab)
    put(gif, nine)
    ix = json.loads((rel / "index.json").read_text())
    f = next(f for f in ix["components"][0]["files"] if f["path"].endswith(tab))
    check("tablet is a patch on iFly's own file", f["src"] and f["src"]["path"] == "Data/Tool/EFB/iFly-EFB.exe", f)
    w, c = world("w6")
    (w / "LocalCache/exe.xml").unlink()
    code, out = run(w, T / "rel-old", "install", "all")
    xml = (w / "LocalCache/exe.xml").read_text()
    check("an older release still starts its tablet", code == 0 and "\\EFB\\iFly-EFB.exe" in xml, out)
    check("a new startup list is a real one", 'Type="Launch"' in xml and "<Filename>EXE.xml</Filename>" in xml and "SimConnect" not in xml, xml)
    put(w / "LocalCache/exe.xml", xml.replace("EXE.xml", "SimConnect.xml").replace("Launch</Descr>", "SimConnect</Descr>").replace('Type="Launch"', 'Type="SimConnect"').replace("\n", "\r\n"))
    put(c / BASE / "Data/Tool/EFB/data/navigraph_tokens.json", "MY LOGIN")
    conf = c / BASE / "Data/Tool/EFB/data/iFly-EFB.ini"
    put(conf, '[efb1.user_settings]\njson = {"wallpaper": "mine.png", "bootGif": "begin.gif"}\n')
    code, out = run(w, rel2, "install", "all")
    check("update chooses the new start animation, keeps the rest", '"bootGif":"max9.gif"' in conf.read_text() and "mine.png" in conf.read_text(), conf.read_text())
    put(conf, conf.read_text().replace("max9.gif", "begin.gif"))
    run(w, rel, "install", "all")
    check("a later update leaves the pilot's choice", "max9.gif" not in conf.read_text())
    run(w, rel2, "install", "all")
    xml = (w / "LocalCache/exe.xml").read_text()
    check("update renames the tablet and its entry", code == 0 and xml.count("<Launch.Addon>") == 3 and "iFly-MAX9-EFB.exe" in xml and "\\iFly-EFB.exe" not in xml
          and (c / BASE / tab).is_file() and not (c / BASE / "Data/Tool/EFB/iFly-EFB.exe").exists(), out + xml)
    check("update puts a wrong startup list right", 'Type="Launch"' in xml and "SimConnect" not in xml, xml)
    check("update keeps the tablet login (renamed)", (c / BASE / "Data/Tool/EFB/data/navigraph_tokens.json").read_text() == "MY LOGIN")

    def thief(stop):
        while not stop.is_set():
            try:
                (c / BASE / tab).unlink()
            except OSError:
                time.sleep(.01)
    (c / BASE / tab).unlink()
    stop = threading.Event()
    t = threading.Thread(target=thief, args=(stop,))
    t.start()
    code, out = run(w, rel2, "repair")
    stop.set()
    t.join()
    check("blocked tablet is reported", code != 0 and "antivirus" in out and "iFly-MAX9-EFB.exe" in out, out)
    code, out = run(w, rel2, "repair")
    check("repair brings the tablet back", code == 0 and (c / BASE / tab).is_file(), out)

    # iFly's two switch styles: the MAX 9 has the MAX 8's, whichever it is and whenever it changes
    ix = json.loads((rel / "index.json").read_text())
    f = next(f for f in ix["components"][0]["files"] if f["path"].endswith(f"model/{X}"))
    check("cockpit is built from iFly's spare copy", f["src"]["path"] == f"{A8}/VCStyle/iFly/{X}", f)
    for first, then in (("MSFS", "iFly"), ("iFly", "MSFS")):
        w, c = world("w-style-" + first)
        theirs, ours = c / M8 / A8 / "model" / X, c / BASE / A9 / "model" / X
        nine = {s: (b / A9 / "VCStyle" / s / X).read_bytes() for s in knobs}
        put(theirs, knobs[first])
        eight = snap(c / M8)
        code, out = run(w, rel, "install", "all")
        check(f"{first}: installs with it", code == 0 and ours.read_bytes() == nine[first] and layout_ok(c / BASE) and "other cockpit: false" in out, out)
        s = snap(w)
        code, out = run(w, rel, "repair")
        check(f"{first}: repair finds nothing wrong", code == 0 and "fixed []" in out and snap(w) == s, out)
        put(ours, nine[first][:-1] + b"?")
        code, out = run(w, rel, "repair")
        check(f"{first}: repair fixes a damaged cockpit, same style", code == 0 and out.count(X) == 1 and ours.read_bytes() == nine[first] and layout_ok(c / BASE), out)
        code, out = run(w, rel2, "install", "all")
        check(f"{first}: an update keeps it", code == 0 and ours.read_bytes() == nine[first] and layout_ok(c / BASE), out)
        check(f"{first}: the MAX 8 is only read", snap(c / M8) == eight)
        put(theirs, knobs[then])
        with open(ours, "rb"):
            s = snap(w)
            code, out = run(w, rel2, "style")
            check(f"{first} to {then}, file in use: nothing changes", code != 0 and "in use" in out and snap(w) == s, out)
        code, out = run(w, rel2, "style")
        check(f"{first} to {then}: follows when the installer opens", "Changed" in out and ours.read_bytes() == nine[then] and layout_ok(c / BASE), out)
        check("and only once", "Same" in run(w, rel2, "style")[1])
        put(theirs, knobs[first])
        code, out = run(w, rel2, "repair")
        check(f"{then} to {first}: repair follows too", code == 0 and out.count(X) == 1 and ours.read_bytes() == nine[first] and layout_ok(c / BASE), out)
        put(theirs, "another add-on's cockpit")
        s = snap(w)
        check("a cockpit of another add-on: opening changes nothing", "Other" in run(w, rel2, "style")[1] and snap(w) == s)
        code, out = run(w, rel, "install", "all")
        check("and installing uses iFly Default and says so", code == 0 and ours.read_bytes() == nine["iFly"] and "other cockpit: true" in out, out)
    refuses("changed spare cockpit", f"changed file: {A8}/VCStyle/", prepare=lambda w, c: put(c / M8 / A8 / "VCStyle/MSFS" / X, "x"))

    # work folder that already has something in it
    w, c = world("w3")
    put(wasm3 := w / "WASM/MSFS2020" / BASE / "work/old.txt", "old")
    code, out = run(w, rel, "install", "a")
    check("existing work folder is set aside", code == 0 and (wasm3.parent.parent / "work.before-max9/old.txt").read_text() == "old", out)
    (w / "LocalCache/exe.xml").unlink()
    run(w, rel, "uninstall")

    # download: drops, damage, resume, offline
    Web.root = rel
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Web)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_port}"
    w, c = world("w4")
    Web.cut, Web.damage = 3, 1
    code, out = run(w, url, "install", "all")
    check("download survives drops and damage", code == 0 and layout_ok(c / BASE), out)
    check("download resumed midway", any(at > 0 for _, at in Web.hits))
    check("download folder removed", sorted(p.name for p in (w / "Packages").iterdir()) == ["Community"])
    w, c = refuses("cancel keeps finished downloads", "Cancelled", source=url, MAX9_STOP_AT="0.7")
    Web.hits.clear()
    code, out = run(w, url, "install", "all")
    check("second try downloads nothing again", code == 0 and [h[0] for h in Web.hits] == ["index.json"], Web.hits)
    Web.damage = 99
    refuses("download always damaged", "damaged twice", source=url)
    Web.damage = 0

    # the installer replacing itself
    me = T / "me/Installer.exe"
    put(me, b"MZ old")
    put(T / "v2.exe", b"MZ new" * 1000)
    renew = lambda v="1.0.0", src=url: run(w, src, "renew", str(me), v)
    check("no installer.json: nothing offered", "nothing newer" in renew()[1])
    run(w, rel, "stamp", str(T / "v2.exe"), "1.0.1", str(rel))
    check("same or older installer: nothing offered", all("nothing newer" in renew(v)[1] for v in ("1.0.1", "1.1.0")) and me.read_bytes() == b"MZ old")
    good = (rel / "737-MAX-9-Installer.exe").read_bytes()
    (rel / "737-MAX-9-Installer.exe").write_bytes(b"XX" + good[2:])
    code, out = renew()
    check("damaged installer is refused", code != 0 and "damaged" in out and me.read_bytes() == b"MZ old", out)
    (rel / "737-MAX-9-Installer.exe").write_bytes(good)
    code, out = renew()
    check("installer replaces itself", code == 0 and me.read_bytes() == good and [p.name for p in me.parent.glob("*.max9-*")] == [], out)
    put(me, b"MZ old")
    with open(me, "rb"):
        code, out = renew()
    check("installer that can't be replaced: kept, new one runs from the cache", code == 0 and "cache" in out and me.read_bytes() == b"MZ old" and not list(me.parent.glob("*.max9-*")), out)
    nj = json.loads((rel / "installer.json").read_text())
    nj["asset"]["name"] = "../evil.exe"
    (rel / "installer.json").write_text(json.dumps(nj))
    check("installer name outside its folder is ignored", "nothing newer" in renew()[1])
    srv.shutdown()
    srv.server_close()
    refuses("offline", "Couldn't reach GitHub", source=url)
    drop(T)


def eight():
    """MAX 8 Renewed: alone, beside the MAX 9, and with a livery pack that has a cabin of its own."""
    T = Path(tempfile.mkdtemp(prefix="max9-eight-"))
    made, R8, A = T / "made", "ifly-mod-737max8-renewed", "SimObjects/Airplanes"
    cab = f"{A}/iFly 737-MAX8/model.178Seat/iFly737Max_INTERIOR_178.xml"
    small = '<ModelInfo>\r\n\t<LOD ModelFile="..\\..\\iFly 737-MAX8\\model\\iFly737Max_INTERIOR_178.gltf"/>\r\n\t<Behaviors>\r\n\t\t<Include Path="iFly737Max_INTERIOR.xml"/>\r\n\t</Behaviors>\r\n</ModelInfo>'
    code8 = '<!-- engine wobble mod -->\r\n\t\t<Component ID="WOBBLE_Engines"/>'
    for p, d in {"manifest.json": '{"package_version": "1.1.0.3"}', "layout.json": "{}", f"{A}/iFly 737-MAX8/model/iFly737Max.gltf": b"model" * 500, cab: small, "Data/Tool/737MAX_Plugin.exe": b"plugin", "Data/Tool/EFB/iFly-EFB.exe": b"tablet" * 900}.items():
        put(made / M8 / p, d)
    for p, d in {"manifest.json": "{}", "layout.json": "{}", cab: small.replace("\t</Behaviors>", f"\t\t{code8}\r\n\t</Behaviors>"), "Data/Tool/MAX9-Helper.exe": b"helper"}.items():
        put(made / R8 / p, d)
    for p, d in {"manifest.json": "{}", "layout.json": "{}", "Data/Tool/EFB/iFly-MAX9-EFB.exe": b"nine" * 900, "Data/Tool/MAX9-Helper.exe": b"helper"}.items():
        put(made / BASE / p, d)
    put(made / "ifly-mod-737max9-livery-a/manifest.json", "{}"), put(made / "ifly-mod-737max9-livery-a/tex/a.dds", b"a" * 5000)
    parts = [dict(id="aircraft", kind="aircraft", title="737 MAX 9", packages=[BASE], group="aircraft"), dict(id="max8", kind="max8", title="MAX 8 Renewed", packages=[R8], group="max8"), dict(id="a", kind="livery", title="A", packages=["ifly-mod-737max9-livery-a"], group="a")]
    put(T / "plan.json", json.dumps(dict(version="1.9.9", community=str(made), max8=str(made / M8), level=3, components=parts)))
    r = subprocess.run([str(PACK), str(T / "plan.json"), str(T / "rel")], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    rel, w = T / "rel", T / "w"
    c, wasm = w / "Packages/Community", w / "WASM/MSFS2020"
    shutil.copytree(made / M8, c / M8)
    put(c / "HUES pack/manifest.json", "{}"), put(c / f"HUES pack/{A}/SWA/model.178Seat/cabin.xml", small)
    put(wasm / M8 / "work/nav.db", "nav"), put(w / "LocalCache/exe.xml", "")
    before = snap(c)
    code, out = run(w, rel, "install", "max8")
    xml = (w / "LocalCache/exe.xml").read_text()
    check("8: installs by itself", code == 0 and (c / R8).is_dir() and not (c / BASE).exists(), out)
    check("8: starts iFly's plugin and the helper, no MAX 9 tablet", "737MAX_Plugin.exe" in xml and f"{R8}\\Data\\Tool\\MAX9-Helper.exe" in xml and "MAX9-EFB" not in xml, xml)
    check("8: nothing left to fix at startup", "plugin: true, tablet: true, helper: true" in run(w, rel, "startup")[1], run(w, rel, "startup")[1])
    check("8: no MAX 9 folder links", not (wasm / BASE).exists())
    own = c / R8 / A / "SWA/model.178Seat/cabin.xml"
    check("8: a pack's own cabin gets the wobble, in our package", own.is_file() and "WOBBLE_Engines" in own.read_text() and layout_ok(c / R8))
    check("8: the pack and iFly's MAX 8 are untouched", {k: v for k, v in snap(c).items() if not k.startswith(R8)} == before)
    check("8: status", {"current max8", "absent aircraft"} <= {" ".join(l.split()) for l in run(w, rel, "status")[1].splitlines()}, run(w, rel, "status")[1])
    code, out = run(w, rel, "repair")
    check("8: repair finds nothing wrong", code == 0 and "fixed []" in out and own.is_file(), out)
    shutil.rmtree(c / "HUES pack")
    code, out = run(w, rel, "install", "max8", "a")
    xml = (w / "LocalCache/exe.xml").read_text()
    check("8: a MAX 9 livery brings the MAX 9, the MAX 8 stays", code == 0 and all((c / n).is_dir() for n in (R8, BASE, "ifly-mod-737max9-livery-a")) and is_link(wasm / BASE / "work"), out)
    check("8: one helper, and the tablet", xml.count("MAX9-Helper.exe") == 1 and f"{BASE}\\Data\\Tool\\MAX9-Helper.exe" in xml and "MAX9-EFB" in xml, xml)
    check("8: the copy goes with its pack", not (c / R8 / A / "SWA").exists() and layout_ok(c / R8))
    code, out = run(w, rel, "install", "max8")
    xml = (w / "LocalCache/exe.xml").read_text()
    check("8: taking the MAX 9 out leaves the MAX 8 working", code == 0 and (c / R8).is_dir() and not (c / BASE).exists() and "MAX9-EFB" not in xml and f"{R8}\\Data\\Tool\\MAX9-Helper.exe" in xml, out)
    check("8: its links are gone, the work folder is not", not os.path.lexists(wasm / BASE / "work") and (wasm / M8 / "work/nav.db").read_text() == "nav")
    code, out = run(w, rel, "uninstall")
    check("8: uninstall", code == 0 and [p.name for p in c.iterdir()] == [M8] and "MAX9" not in (w / "LocalCache/exe.xml").read_text(), out)
    drop(T)


def md5(p):
    with open(p, "rb") as f:
        return hashlib.file_digest(f, "md5").hexdigest()


def full(community, release):
    """Installs the whole real release beside a read-only link to the real MAX 8, then compares."""
    real = Path(community)
    root = Path(tempfile.mkdtemp(prefix="max9-full-", dir=real.anchor))
    c = root / "Packages/Community"
    c.mkdir(parents=True)
    (root / "WASM/MSFS2020").mkdir(parents=True)
    link(c / M8, real / M8)
    t = time.time()
    code, out = run(root, release, "install", "all")
    check(f"real release installs ({time.time() - t:.0f} s)", code == 0, out)
    ix = json.loads((Path(release) / "index.json").read_text(encoding="utf-8"))
    skip = re.compile(r"^(Data/Tool/EFB/(data/.*|config\.ini)|Data/Tool/settings\.ini|layout\.json|CHANGES\.md|\.built_by.*|.*/\.built_by.*|.*\.log)$", re.I)
    with ThreadPoolExecutor(6) as ex:
        for n in [p for k in ix["components"] for p in k["packages"]]:
            a = {str(p.relative_to(real / n)).replace("\\", "/") for p in (real / n).rglob("*") if p.is_file()}
            b = {str(p.relative_to(c / n)).replace("\\", "/") for p in (c / n).rglob("*") if p.is_file()}
            left, new = {x for x in a - b if not skip.match(x)}, b - a
            diff = [f for f, same in zip(sorted(a & b), ex.map(lambda f: md5(real / n / f) == md5(c / n / f), sorted(a & b))) if not same and not skip.match(f)]
            check(f"{n}: {len(a & b)} files", not left and not new and not diff and layout_ok(c / n), f"missing {left} new {new} different {diff[:5]}")
            if a - b:
                print("      left out on purpose:", sorted(a - b))
    code, out = run(root, release, "uninstall")
    check("real release uninstalls", code == 0 and [p.name for p in c.iterdir()] == [M8], out)
    check("real MAX 8 still there", (real / M8 / "manifest.json").is_file())
    drop(root)


if __name__ == "__main__":
    {"mini": mini, "eight": eight}[sys.argv[1]]() if len(sys.argv) == 2 else full(*sys.argv[2:4])
    print("\nALL PASSED" if not fails else f"\n{len(fails)} FAILED: {fails}")
    sys.exit(bool(fails))
