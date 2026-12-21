"""Writes plan.json for max9pack: which finished packages go in the release, with titles and credits.
usage: python make_plan.py <conversion tools folder> <version> <out plan.json> [zstd level]"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, sys.argv[1])
import livery_convert as LC  # noqa: E402

AIRLINES = {"UAL": "United Airlines", "COR": "Corendon Dutch Airlines", "THY": "Turkish Airlines", "AMX": "Aeromexico",
            "CMP": "Copa Airlines", "ASA": "Alaska Airlines", "ICE": "Icelandair", "FDB": "flydubai"}

parts = [
    dict(id="aircraft", kind="aircraft", title="737 MAX 9", credit="Samgratttt, based on the 737 MAX 8 by iFly",
         packages=["ifly-mod-737max9-stretch"], group="aircraft"),
    dict(id="lights", kind="lights", title="MAX 9 lighting", credit="xhvxuvx and Ashton Sweet",
         packages=["xhvxuvx-ifly737-lighting-overhaul-2024-max9", "z-Ashton-Sweet-iFly737Max8-lights-mod MSFS2024-max9"],
         group="lights"),
]
for reg in LC.ALL:
    job = LC.JOBS[reg]
    code = job["pkg"].split("livery-")[1].split("-")[0]
    man = json.loads((LC.COMMUNITY / job["pkg"] / "manifest.json").read_text(encoding="utf-8"))
    obj, root = LC.source_layout(job["src"])
    inis = sorted(set(root.glob("*.ini")) | set(obj.glob("*.ini")))
    profile = None
    if inis:
        t = inis[0].read_text(encoding="utf-8", errors="replace")
        assert not re.search(r"(?i)token|simbrief|navigraph|password|user ?name|[A-Z]:\\", t), inis[0]
        profile = dict(name=job["title"], text=re.sub(r"(?m)^Engine_Type=.*$", "Engine_Type=LEAP_1B28", t))
    parts.append(dict(id=f"livery-{reg}", kind="livery", title=f"{AIRLINES[code]} {reg}", airline=AIRLINES[code], reg=reg,
                      credit=man.get("creator") or job.get("painter", ""), packages=[job["pkg"]], profile=profile,
                      group=code.lower()))
plan = dict(version=sys.argv[2], community=str(LC.COMMUNITY), max8=str(LC.COMMUNITY / "ifly-aircraft-737max8"),
            level=int(sys.argv[4]) if len(sys.argv) > 4 else 12, components=parts,
            news=json.loads((Path(__file__).parent / "news.json").read_text(encoding="utf-8")))
Path(sys.argv[3]).write_text(json.dumps(plan, indent=1), encoding="utf-8")
for p in parts:
    print(f"{p['id']:22} {p['title']:34} by {p['credit']}{'  +options' if p.get('profile') else ''}")
