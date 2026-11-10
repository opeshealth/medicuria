#!/usr/bin/env python3
"""SYNTHETIC-DEMO only. Extracts the owner's fictional demo baseline (demo data/SYNQORIA_Demo_Dataset_v2.zip, PR #432) for the synthetic seed.

Run on the CI host by deploy/synthetic/e2e/up-e2e.sh, never inside a production deployment. It reads only synqoria-demo-v2.json from the
archive (the generator scripts in the archive are never executed) and writes into OUT_DIR:
  synqoria-demo-v2.json  the baseline, read by init/seed-demo.sql through psql's jsonb functions
  encounters.txt         one deterministic UUID per demo reference encounter, provisioned through the real clinical API by init/seed-clinical.sh
Usage: python3 -I demo_dataset.py <zip> <out_dir>
"""
import json
import sys
import uuid
import zipfile
from pathlib import Path

NAMESPACE = uuid.UUID("5d0c1f8e-7a43-4c55-9b1e-53594e544845")  # fixed: the same DEMO id always maps to the same UUID (idempotent seed)
MAX_ENCOUNTERS = 12


def demo_uuid(demo_id: str) -> str:
    return str(uuid.uuid5(NAMESPACE, "SYNTHETIC-DEMO:" + demo_id))


def main(zip_path: str, out_dir: str) -> int:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as z:
        names = [n for n in z.namelist() if n.rsplit("/", 1)[-1] == "synqoria-demo-v2.json"]
        if len(names) != 1:
            print("demo dataset: synqoria-demo-v2.json not found exactly once", file=sys.stderr)
            return 1
        raw = z.read(names[0])
    data = json.loads(raw)
    if data.get("manifest", {}).get("synthetic") is not True:
        print("demo dataset: manifest is not marked synthetic; refusing", file=sys.stderr)
        return 1
    (out / "synqoria-demo-v2.json").write_bytes(raw)
    # Scenario reference encounters first (chart navigation anchors), then baseline order, bounded so CI stays light.
    encounters = [s["reference_encounter_id"] for s in data.get("scenarios", []) if s.get("reference_encounter_id")]
    encounters += [e["id"] for e in data["baseline"]["records"]["encounters"]]
    seen, picked = set(), []
    for e in encounters:
        if e not in seen:
            seen.add(e)
            picked.append(e)
        if len(picked) == MAX_ENCOUNTERS:
            break
    (out / "encounters.txt").write_text("".join(f"{demo_uuid(e)} {e}\n" for e in picked), encoding="utf-8")
    print(f"demo dataset: baseline extracted, {len(picked)} encounters selected")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__, file=sys.stderr)
        sys.exit(2)
    sys.exit(main(sys.argv[1], sys.argv[2]))
