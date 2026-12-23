"""Check every registered worker source against the database actually provisioned by the synthetic stack."""
import json
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
INIT = ROOT / "deploy/synthetic/init"
SERVICES = ROOT / "services"


def mapped(kind, name, *, required=True):
    result = subprocess.run([os.environ.get("SH", "sh"), "-c",
                             '. "$1"; "$2" "$3"', "mapping", "deploy/synthetic/init/source-db.sh", kind, name],
                            cwd=ROOT, capture_output=True, text=True, timeout=10)
    if required:
        assert result.returncode == 0 and result.stdout.strip(), (kind, name)
    else:
        assert result.returncode != 0 and not result.stdout.strip(), (kind, name)
    return result.stdout.strip()


def sources(worker, name):
    return json.loads((SERVICES / worker / "config" / name).read_text())["sources"]


def main():
    provisioned = dict(re.findall(r"^([a-z-]+)\|[A-Z_]+\|([a-z_]+_synthetic_test)\|[a-z_]+$",
                                  (INIT / "secrets.sh").read_text(), re.MULTILINE))
    # Clinical uses its dedicated composition root and is provisioned separately from the Spring manifest.
    assert "clinical_synthetic_test medicuria_clinical_runtime" in (INIT / "secrets.sh").read_text()
    provisioned["clinical-core"] = "clinical_synthetic_test"
    # Made by their own one-shots (staff-signin-init.sh, identity-init.sh); audit-links.sh connects the relay to them.
    for service, script in {"staff-signin": "staff-signin-init.sh", "identity": "identity-init.sh"}.items():
        provisioned[service] = re.search(r"^DB=([a-z_]+_synthetic_test)$", (INIT / script).read_text(encoding="utf-8"), re.MULTILINE)[1]
    owners = {db: service for service, db in provisioned.items()}
    audit = sources("audit-relay", "sources.json")
    for entry in audit:
        service = entry["service"]
        assert mapped("db_for_service", service) == provisioned[service], entry["key"]

    feed = sources("analytics-feed", "feed-sources.json")
    for entry in feed:
        schema = entry["table"].split(".", 1)[0]
        service = owners[mapped("db_for_schema", schema)]
        create = re.compile(r"\bCREATE\s+SCHEMA\s+(?:IF\s+NOT\s+EXISTS\s+)?" + re.escape(schema) + r"\b", re.I)
        assert any(create.search(sql.read_text(encoding="utf-8-sig"))
                   for sql in (SERVICES / service / "db/migration").glob("V*.sql")), (entry["key"], service)
    mapped("db_for_service", "unregistered-service", required=False)
    mapped("db_for_schema", "medicuria_unregistered", required=False)
    print(f"Verified {len(audit)} audit and {len(feed)} feed sources against provisioned databases; 2 unknown mappings denied")


if __name__ == "__main__":
    main()
