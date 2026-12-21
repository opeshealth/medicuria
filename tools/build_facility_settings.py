"""Merge registers/facility-settings.json with registers/facility-settings.d/*.json, check every entry and write the list the M29-S01 settings area shows.

--check fails when the generated file is out of date.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = "apps/web/lib/facility-configuration/facility-settings.json"
REQUIRED = ("key", "module", "labelEn", "labelFr", "type", "scope", "ownerService", "readApi", "writeApi", "screenId", "permission", "effect", "basis")
STATES = {"working", "form_here", "gap"}
# Dedicated BFF routes allowed as web read/write paths: each checks origin and CSRF on its write and forwards only this path.
DEDICATED_BFF = {"/api/clinical/triage/queue-calls/display-settings",  # lib/queue-calls/queue-calls.mjs (M03 V1154)
                 "/api/clinical/triage/arrivals/settings",  # lib/consultation/arrivals-bff.mjs (M03 V1157)
                 "/api/clinical/triage/consultation/queue/home-settings"}  # lib/consultation-bff.mjs (M03 V1171)
# Service API prefix -> browser proxy. Longest first.
PROXIES = [
    ("/api/v1/operations/M19/billing/", "/api/billing-and-cashier/proxy/"), ("/api/v1/operations/M36/", "/api/devices-and-gateways/proxy/"),
    ("/api/v1/operations/M15/", "/api/blood-bank/proxy/"), ("/api/v1/operations/", "/api/operations/proxy/"),
    ("/api/v1/clinical/lab/", "/api/lab/proxy/"), ("/api/v1/clinical/nursing/", "/api/nursing/proxy/"),
    ("/api/v1/imaging/", "/api/imaging/proxy/"), ("/api/v1/portal/", "/api/patient-portal/proxy/"),
    *[(f"/api/v1/{name}/", f"/api/{name}/proxy/") for name in
      ("scheduling", "hr", "privacy", "reliability", "analytics", "insurance", "specialty", "nutrition", "offline", "fleet", "content", "referrals")],
]


def proxy_path(api: str) -> str:
    path = api.split(" ")[-1]
    if not api.startswith("GET ") or "{" in path or "?" in path:
        return ""
    return next((web + path[len(prefix):] for prefix, web in PROXIES if path.startswith(prefix)), "")


def build(root: Path):
    errors, merged, seen = [], [], set()
    catalog = json.loads((root / "apps/web/lib/app-shell/catalog.json").read_text(encoding="utf-8"))
    screens = set(re.findall(r'"(M\d\d-S\d\d)"', json.dumps(catalog)))
    programmes = root / "registers/health-programmes.json"
    if programmes.exists():  # facility pages of the health programmes have their own register, outside the 261 canonical screens
        screens |= {page["id"] for page in json.loads(programmes.read_text(encoding="utf-8"))["pages"]}
    sources = [(root / "registers/facility-settings.json", True)] + [(p, False) for p in sorted((root / "registers/facility-settings.d").glob("*.json"))]
    for path, main in sources:
        data = json.loads(path.read_text(encoding="utf-8"))
        for entry in data["settings"] if main else data:
            key = entry.get("key")
            where = f"{path.name}: {key}"
            missing = [name for name in REQUIRED if name not in entry]
            if missing:
                errors.append(f"{where}: missing {', '.join(missing)}")
                continue
            if key in seen:
                errors.append(f"{where}: key used twice")
            seen.add(key)
            if entry["screenId"] not in screens:
                errors.append(f"{where}: {entry['screenId']} is not a canonical screen")
            if entry["scope"] != "facility":
                errors.append(f"{where}: scope must be facility")
            entry = dict(entry)
            state = entry.setdefault("state", "working" if entry["writeApi"] else "gap")
            if state not in STATES:
                errors.append(f"{where}: unknown state {state}")
            web = dict(entry.get("web") or {})
            if state == "gap" and not (entry.get("gapEn") and entry.get("gapFr")):
                if main:
                    errors.append(f"{where}: a gap needs gapEn and gapFr")
                else:
                    entry["gapEn"], entry["gapFr"] = "No write API.", "Aucune API d'écriture."
            if state == "form_here" and not web.get("write"):
                errors.append(f"{where}: form_here needs web.write")
            if entry.get("clinical") and web.get("decision"):
                errors.append(f"{where}: a clinical value cannot be activated in the settings area")
            if entry["type"] == "secret" and (web.get("write") or entry.get("default")):
                errors.append(f"{where}: a secret shows only set or not set")
            for target in [web.get("read"), (web.get("write") or {}).get("path"), (web.get("decision") or {}).get("path")]:
                # A browser proxy path, or one of the few dedicated BFF routes that guard their own writes (origin + CSRF).
                if target and not (re.fullmatch(r"/api/[a-z0-9-]+/proxy/[A-Za-z0-9/_{}-]+", target) or target in DEDICATED_BFF):
                    errors.append(f"{where}: {target} is not a browser proxy path")
            if "read" not in web:
                web["read"] = proxy_path(entry["readApi"])
            entry["web"] = web
            merged.append(entry)
    merged.sort(key=lambda item: item["module"])
    return errors, json.dumps(merged, ensure_ascii=False, indent=1) + "\n"


def main() -> int:
    errors, text = build(ROOT)
    out = ROOT / OUT
    if not errors and "--check" in sys.argv:
        if not out.is_file() or out.read_text(encoding="utf-8") != text:
            errors.append(f"{OUT} is out of date. Run python tools/build_facility_settings.py")
    for error in errors:
        print("FAIL", error)
    if errors:
        return 1
    if "--check" not in sys.argv:
        out.write_text(text, encoding="utf-8", newline="\n")
    print(f"PASS {len(json.loads(text))} facility settings")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
