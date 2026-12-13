#!/usr/bin/env python3
"""SYNTHETIC-DEMO only. Extracts the owner's fictional demo baseline (demo-data/MEDICURIA_Demo_Dataset_v3.zip) for the synthetic seed.

Run on the CI host by deploy/synthetic/e2e/up-e2e.sh, never inside a production deployment. It reads only medicuria-demo-v3.json from the
archive (the generator scripts in the archive are never executed) and writes into OUT_DIR:
  medicuria-demo.json     the v3 baseline, read by init/seed-demo.sql through psql's jsonb functions
  encounters.txt         one deterministic UUID per demo reference encounter, provisioned through the real clinical API by init/seed-clinical.sh
  admissions.txt         the demo inpatients who are admitted now (at most MAX_ADMISSIONS): encounter UUID, bed UUID, ward UUID, date of birth,
                         language and name, tab separated. init/seed.sh registers them and init/seed-clinical.sh admits them through the real API.
  patients.txt           every other demo patient: deterministic UUID, date of birth, language, administrative sex and name, tab separated.
                         init/seed.sh registers them so the patient list holds the whole fictional baseline.
Usage: python3 -I demo_dataset.py <zip> <out_dir>
"""
import hashlib
import json
import re
import sys
import uuid
import zipfile
from pathlib import Path

NAMESPACE = uuid.UUID("5d0c1f8e-7a43-4c55-9b1e-53594e544845")  # fixed: the same DEMO id always maps to the same UUID (idempotent seed)
MAX_ENCOUNTERS = 12
MAX_ADMISSIONS = 6  # init/secrets.sh puts this many demo patient ids in the synthetic care scope


def sql_md5_uuid(demo_id: str) -> str:
    """The id init/seed-demo-clinical.sql (pg_temp.demo_uuid) gives a demo ward or bed: md5('SYNTHETIC-DEMO:'||id) with the
    version digit set to 5 and the variant digit set to a, so the id is a canonical UUID. Must stay identical to that SQL function."""
    h = hashlib.md5(("SYNTHETIC-DEMO:" + demo_id).encode()).hexdigest()
    return str(uuid.UUID(h[:12] + "5" + h[13:16] + "a" + h[17:20] + h[20:]))


def person(p: dict):
    """(date of birth, language, administrative sex or "-" when not recorded, name) of a demo patient, or None when the record cannot be registered."""
    name = re.sub(r"[^A-Za-z\u00c0-\u00ff' -]", "", str(p.get("name", "")))[:80].strip()
    dob = str(p.get("date_of_birth", ""))
    if not name or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", dob):
        return None
    # Male or female only (owner decision 2026-12-13). Anything else, including 'other' and 'unknown' in older archives, is not recorded:
    # written as "-", which init/seed.sh stores as NULL. Never guessed. ("-" keeps the tab-separated column; an empty field would shift it.)
    sex = p.get("sex") if p.get("sex") in ("male", "female") else "-"
    return dob, "fr" if p.get("language") == "fr" else "en", sex, name


def admissions(records: dict) -> list:
    """Demo inpatients admitted now, each with the in-service bed the baseline gives them, or else the next free in-service bed."""
    patients = {p["id"]: p for p in records.get("patients", [])}
    beds = {b["id"]: b for b in records.get("beds", []) if b.get("operational_status") == "active"}
    admission_of = {a["encounter_id"]: a["id"] for a in records.get("admissions", []) if a.get("status") == "admitted"}
    open_bed = {b["admission_id"]: b["bed_id"] for b in records.get("bed_assignments", []) if not b.get("ended_at")}
    taken = set(open_bed.values())
    free = [b for b in beds if b not in taken]
    out, used = [], set()
    for e in records.get("encounters", []):
        if e.get("status") != "admitted" or e["id"] not in admission_of or e.get("patient_id") not in patients:
            continue
        bed = open_bed.get(admission_of[e["id"]])
        if bed not in beds or bed in used:
            bed = next((b for b in free if b not in used), None)
        if bed is None:
            continue
        used.add(bed)
        p = patients[e["patient_id"]]
        who = person(p)
        if who is None:
            continue
        out.append((demo_uuid(e["id"]), sql_md5_uuid(bed), sql_md5_uuid(beds[bed]["room_id"]), who[0], who[1], who[2], who[3], e["id"], p["id"]))
        if len(out) == MAX_ADMISSIONS:
            break
    return out


def demo_uuid(demo_id: str) -> str:
    return str(uuid.uuid5(NAMESPACE, "SYNTHETIC-DEMO:" + demo_id))


def main(zip_path: str, out_dir: str) -> int:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as z:
        names = [n for n in z.namelist() if n.rsplit("/", 1)[-1] == "medicuria-demo-v3.json"]
        if len(names) != 1:
            print("demo dataset: medicuria-demo-v3.json not found exactly once", file=sys.stderr)
            return 1
        raw = z.read(names[0])
    data = json.loads(raw)
    if data.get("manifest", {}).get("synthetic") is not True:
        print("demo dataset: manifest is not marked synthetic; refusing", file=sys.stderr)
        return 1
    (out / "medicuria-demo.json").write_bytes(raw)
    # Scenario reference encounters first (chart navigation anchors), then baseline order, bounded so CI stays light.
    encounters = [s["reference_encounter_id"] for s in data.get("scenarios", []) if s.get("reference_encounter_id")]
    encounters += [e["id"] for e in data["baseline"]["records"]["encounters"]]
    # An admitted inpatient's encounter belongs to that demo patient (admissions.txt), so it is not also provisioned for the one synthetic patient.
    admitted = admissions(data["baseline"]["records"])
    seen, picked = {row[7] for row in admitted}, []
    for e in encounters:
        if e not in seen:
            seen.add(e)
            picked.append(e)
        if len(picked) == MAX_ENCOUNTERS:
            break
    (out / "encounters.txt").write_text("".join(f"{demo_uuid(e)} {e}\n" for e in picked), encoding="utf-8")
    (out / "admissions.txt").write_text("".join("\t".join(row[:7]) + "\n" for row in admitted), encoding="utf-8", newline="\n")
    inpatients = {row[8] for row in admitted}
    others = [(demo_uuid(p["id"]),) + person(p) for p in data["baseline"]["records"].get("patients", []) if p["id"] not in inpatients and person(p)]
    (out / "patients.txt").write_text("".join("\t".join(row) + "\n" for row in others), encoding="utf-8", newline="\n")
    print(f"demo dataset: baseline extracted, {len(picked)} encounters selected, {len(admitted)} admitted inpatients, {len(others)} other patients")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__, file=sys.stderr)
        sys.exit(2)
    sys.exit(main(sys.argv[1], sys.argv[2]))
