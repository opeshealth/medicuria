"""Ensure each synthetic feed grant is routed to the service that creates its schema."""
import json
import re
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
setup = (root / "deploy/synthetic/init/secrets.sh").read_text(encoding="utf-8")
owners = {db: service for service, db in re.findall(r"^([\w-]+)\|[A-Z_]+\|(\w+)\|\w+$", setup, re.MULTILINE)}
sources = json.loads((root / "services/analytics-feed/config/feed-sources.json").read_text(encoding="utf-8"))
schemas = {item["table"].split(".")[0] for item in sources["sources"]}


def lookup(schema):
    return subprocess.run(
        ["sh", "-c", '. ./deploy/synthetic/init/source-db.sh; db_for_schema "$1"', "lookup", schema],
        cwd=root, text=True, capture_output=True,
    )


for schema in sorted(schemas):
    result = lookup(schema)
    db = result.stdout.strip()
    assert result.returncode == 0 and db in owners, (schema, db)
    migrations = (root / "services" / owners[db] / "db/migration").glob("*.sql")
    creation = re.compile(r"\bCREATE\s+SCHEMA\s+(?:IF\s+NOT\s+EXISTS\s+)?" + re.escape(schema) + r"\b", re.I)
    assert any(creation.search(path.read_text(encoding="utf-8")) for path in migrations), (schema, db)

for unknown in ("", "not_a_registered_schema"):
    result = lookup(unknown)
    assert result.returncode != 0 and not result.stdout.strip()
print(f"{len(schemas)} feed schemas map to their owning database. Empty and unknown mappings refused.")
