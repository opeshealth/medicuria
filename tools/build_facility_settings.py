"""Merge registers/facility-settings.json with registers/facility-settings.d/*.json, check every entry and write the list the M29-S01 settings area shows.

--check fails when the generated file is out of date.

registers/facility-settings-forms.json says how a setting without a module settings API is changed from that area. With that file present,
every entry must have a way: the general form of its module, a form, the page that owns it, or the place at installation. A setting without
one stops the build (owner's order of 23 December 2026: everything configurable has its screen).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = "apps/web/lib/facility-configuration/facility-settings.json"
INDEX = "apps/web/lib/facility-configuration/settings-index.json"
DECIDED = "apps/web/lib/facility-configuration/settings-decided.json"
RULE_NAMES = "apps/web/lib/facility-configuration/rule-names.json"
REQUIRED = ("key", "module", "labelEn", "labelFr", "type", "scope", "ownerService", "readApi", "writeApi", "screenId", "permission", "effect", "basis")
STATES = {"working", "form_here", "gap", "installation"}
FORMS = "registers/facility-settings-forms.json"
TOPICS = "registers/facility-settings-topics.json"
# Dedicated BFF routes allowed as web read/write paths: each checks origin and CSRF on its write and forwards only this path.
DEDICATED_BFF = {"/api/clinical/triage/queue-calls/display-settings",  # lib/queue-calls/queue-calls.mjs (M03 V1154)
                 "/api/clinical/triage/arrivals/settings",  # lib/consultation/arrivals-bff.mjs (M03 V1157)
                 "/api/clinical/triage/consultation/queue/home-settings",  # lib/consultation-bff.mjs (M03 V1171)
                 "/api/clinical/triage/emergency/settings",  # M03 emergency settings
                 "/api/clinical/observation-governance/settings", "/api/clinical/observation-governance/device-verification",
                 "/api/clinical/observation-governance/device-verification/mode",  # M06 observation governance
                 "/api/identity-and-access/workforce/settings", "/api/identity-and-access/workforce/settings/proposals",
                 "/api/identity-and-access/workforce/director-stand-ins"}  # staff sign-in service (M33)
# Entries whose own form is part of the settings area: ProfileSection, GovernanceSettingsForm.
OWN_FORMS = {"PUT /api/v1/operations/M29/facility-profile": "profile",
             "POST /api/v1/content/governance/settings": "governance"}
# Service API prefix -> browser proxy. Longest first.
PROXIES = [
    ("/api/v1/operations/M19/billing/", "/api/billing-and-cashier/proxy/"), ("/api/v1/operations/M36/", "/api/devices-and-gateways/proxy/"),
    ("/api/v1/operations/M15/", "/api/blood-bank/proxy/"), ("/api/v1/operations/", "/api/operations/proxy/"),
    ("/api/v1/clinical/lab/", "/api/lab/proxy/"), ("/api/v1/clinical/nursing/", "/api/nursing/proxy/"),
    ("/api/v1/imaging/", "/api/imaging/proxy/"), ("/api/v1/portal/", "/api/patient-portal/proxy/"),
    ("/api/v1/integrations/", "/api/integrations/proxy/"), ("/api/v1/programmes/", "/api/programmes/proxy/"),
    *[(f"/api/v1/{name}/", f"/api/{name}/proxy/") for name in
      ("scheduling", "hr", "privacy", "reliability", "analytics", "insurance", "specialty", "nutrition", "offline", "fleet", "content", "referrals")],
]


def proxy_path(api: str) -> str:
    path = api.split(" ")[-1]
    if not api.startswith("GET ") or "{" in path or "?" in path:
        return ""
    return next((web + path[len(prefix):] for prefix, web in PROXIES if path.startswith(prefix)), "")


def module_settings(entry):
    """The browser base and the service key of a setting kept behind a module's facility-settings API, or None."""
    found = re.match(r"POST (/api/v1/[A-Za-z0-9/_-]+/facility-settings)/\{(?:key|settingKey)\}", entry["writeApi"])
    if not found:
        return None
    path, key = found[1], entry.get("serviceKey") or re.sub(r"^programmes\.", "", entry["key"])
    # The cashier's proxy gives the M19 settings the short name "settings".
    base = "/api/billing-and-cashier/proxy/settings" if path == "/api/v1/operations/M19/facility-settings" else proxy_path("GET " + path)
    return {"base": base, "key": key} if base and re.fullmatch(r"[a-z][a-z0-9_]{2,59}", key) else None


def screens_of(forms):
    """key -> ("form", form) | ("page", page) | ("installation", words). A key declared twice is returned in the second list."""
    out, twice = {}, []
    for kind, items in (("form", ((k, {**f, "valuePath": p}) for f in forms["forms"] for k, p in f["settings"].items())),
                        ("page", ((k, p) for p in forms["pages"] for k in p["settings"])), ("installation", forms["installation"].items())):
        for key, how in items:
            if key in out:
                twice.append(key)
            out[key] = (kind, how)
    return out, twice


def give_screen(entry, web, declared, forms):
    """Adds the way this setting is changed (web.screen). Returns False when there is none."""
    kind, how = declared.get(entry["key"], (None, None))
    module = module_settings(entry)
    if kind == "installation":
        entry["state"], entry["changedEn"], entry["changedFr"] = "installation", how["en"], how["fr"]
    elif kind == "form":
        web["read"], web["write"] = how["read"], how["write"]
        if how["valuePath"]:
            web["valuePath"] = how["valuePath"]
        entry["state"] = "form_here"
    elif kind == "page":
        entry["state"] = "working"
    elif web.get("write") and not (module and web["write"]["path"].startswith(module["base"] + "/")):
        kind = "form"
    elif module:
        web.pop("write", None)
        kind, web["module"], web["read"], web["valuePath"] = "module", module, module["base"], f"settings.key={module['key']}.value"
        entry["state"] = "working"
    else:
        kind = OWN_FORMS.get(entry["writeApi"])
    if not kind:
        return False
    web["screen"] = kind
    entry.pop("gapEn", None)
    entry.pop("gapFr", None)
    if entry["key"] in forms["safety"]:
        entry["safety"] = True
    # The other way round: switching it on lets one person, or a missing check, through.
    if entry["key"] in forms.get("safetyWhenOn", []):
        entry["safetyWhenOn"] = True
    return True


def mark_fields(merged, mark):
    """Puts the safety mark of a setting on its own yes-or-no field."""
    marked = set()
    for item in merged:
        write = item["web"].get("write")
        if item.get(mark) and write:
            yes_no = [f["name"] for f in write["fields"] if f["type"] == "boolean"]
            last = (item["web"].get("valuePath") or "").split(".")[-1]
            marked |= {(write["path"], json.dumps(write.get("fixed")), n) for n in yes_no if len(yes_no) == 1 or n.split(".")[-1] == last}
    for item in merged:
        write = item["web"].get("write")
        if write:
            item["web"]["write"] = {**write, "fields": [{**f, mark: True} if (write["path"], json.dumps(write.get("fixed")), f["name"]) in marked else f for f in write["fields"]]}


def give_topics(merged, topics, errors):
    """Writes the sub-heading of a long module into each of its settings: English, French and its place in the list."""
    modules = {entry["module"] for entry in merged}
    errors += [f"{TOPICS}: {module} has no setting" for module in topics if module not in modules]
    for entry in merged:
        short = re.sub(r"^m\d\d\.", "", entry["key"])
        for place, topic in enumerate(topics.get(entry["module"], [])):
            if re.search(topic["match"], short):
                entry["topic"] = [topic["en"], topic["fr"], place]
                break


# Joins the setting files into one register and collects every error first, so that one run shows them all.
def build(root: Path):
    errors, merged, seen = [], [], set()
    catalog = json.loads((root / "apps/web/lib/app-shell/catalog.json").read_text(encoding="utf-8"))
    screens = set(re.findall(r'"(M\d\d-S\d\d)"', json.dumps(catalog)))
    programmes = root / "registers/health-programmes.json"
    if programmes.exists():  # facility pages of the health programmes have their own register, outside the 261 canonical screens
        screens |= {page["id"] for page in json.loads(programmes.read_text(encoding="utf-8"))["pages"]}
    forms = json.loads((root / FORMS).read_text(encoding="utf-8")) if (root / FORMS).exists() else None
    declared, twice = screens_of(forms) if forms else ({}, [])
    errors += [f"{FORMS}: {key} is declared twice" for key in twice]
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
            if forms and state != "gap" or entry["key"] in declared:
                if not give_screen(entry, web, declared, forms):
                    errors.append(f"{where}: no screen changes it. Declare its form, page or place in {FORMS}")
            elif forms and module_settings(entry):
                give_screen(entry, web, declared, forms)
            for target in [web.get("read"), (web.get("write") or {}).get("path"), (web.get("decision") or {}).get("path")]:
                # A browser proxy path, or one of the few dedicated BFF routes that guard their own writes (origin + CSRF).
                if target and not (re.fullmatch(r"/api/[a-z0-9-]+/proxy/[A-Za-z0-9/_{}-]+", target) or target in DEDICATED_BFF):
                    errors.append(f"{where}: {target} is not a browser proxy path")
            if "read" not in web:
                web["read"] = proxy_path(entry["readApi"])
            entry["web"] = web
            merged.append(entry)
    errors += [f"{FORMS}: {key} is not a registered setting" for key in [*declared, *(forms or {"safety": []})["safety"], *(forms or {}).get("safetyWhenOn", [])] if key not in seen]
    # A field that switches an automatic safety check off is marked in every form that carries it.
    for mark in ("safety", "safetyWhenOn"):
        mark_fields(merged, mark)
    if (root / TOPICS).exists():
        give_topics(merged, json.loads((root / TOPICS).read_text(encoding="utf-8"))["topics"], errors)
    merged.sort(key=lambda item: item["module"])
    return errors, json.dumps(merged, ensure_ascii=False, indent=1) + "\n"


def parts(text):
    """The small files the settings page opens with, so that the whole register is read only when a list of settings or a search opens:
    what the menu counts by, the settings whose proposals wait on that page for a second person,
    and the names of the clinical rules, for the list of rules being switched off (switch-off.ts)."""
    rows = json.loads(text)
    index = [{"key": s["key"], "module": s["module"], "web": {k: s["web"][k] for k in (("screen", "module") if "module" in s["web"] else ("screen", "read", "valuePath")) if k in s["web"]}} for s in rows]
    decided = [s for s in rows if s["web"].get("decision") and s["web"]["read"] and not s.get("clinical")]
    lines = ",\n".join(json.dumps(s, ensure_ascii=False, separators=(",", ":")) for s in index)
    names = {m[1]: [s["labelEn"], s["labelFr"]] for s in rows if (m := re.match(r"POST /api/v1/clinical/workflow-rules/([a-z0-9_.]+)", s["writeApi"]))}
    # Choices of a department that wait in the same list (V1590 clinical_second_person_flags).
    names.update({s["key"]: [s["labelEn"], s["labelFr"]] for s in rows if s["ownerService"] == "clinical-core" and s.get("approval") == "two-person" and s["key"] not in names})
    # Settings that wait in the list of their own service: the key which that service sends stands in the fixed values of the save address.
    for s in rows:
        write = s["web"].get("write") or {}
        path = write.get("path", "")
        if path.endswith("/register-setting-propose"):
            names[f'{s["module"]}:{write["fixed"]["key"]}'] = [s["labelEn"], s["labelFr"]]
        elif path.endswith("/admin/settings/changes") or "/evidence/settings/" in path or "/authority-evidence/settings/" in path or path.endswith(("/procurement/policy", "/signing-settings")):
            names[s["key"]] = [s["labelEn"], s["labelFr"]]
    return {RULE_NAMES: json.dumps(names, ensure_ascii=False, indent=0) + "\n", INDEX: f"[\n{lines}\n]\n", DECIDED: json.dumps(decided, ensure_ascii=False, indent=1) + "\n"}


def main() -> int:
    errors, text = build(ROOT)
    files = {} if errors else {OUT: text, **parts(text)}
    if "--check" in sys.argv:
        for name, wanted in files.items():
            if not (ROOT / name).is_file() or (ROOT / name).read_text(encoding="utf-8") != wanted:
                errors.append(f"{name} is out of date. Run python tools/build_facility_settings.py")
    for error in errors:
        print("FAIL", error)
    if errors:
        return 1
    if "--check" not in sys.argv:
        for name, wanted in files.items():
            (ROOT / name).write_text(wanted, encoding="utf-8", newline="\n")
    print(f"PASS {len(json.loads(text))} facility settings")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
