#!/usr/bin/env python3
"""Derive readable preview/document addresses without changing stable source IDs."""
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def slug(value):
    ascii_text = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")


def build():
    catalog = load("apps/web/lib/app-shell/catalog.json")
    modules = {m["id"]: m for g in catalog["groups"] for m in g["modules"]}
    screens = catalog["shared"]["screens"] + [s for m in modules.values() for s in m["screens"]]
    result = {"catalog": {}, "printables": {}, "documents": {}}
    for screen in screens:
        suffix = screen["route"].removeprefix("/workforce/")
        if screen["route"].startswith("/portal/"):
            suffix = "patient-portal/" + screen["route"].removeprefix("/portal/")
        result["catalog"][screen["id"]] = "/ui/catalog/" + suffix
    structured = [t for p in sorted((ROOT / "apps/web/app/ui/printables").glob("catalog-*.json")) for t in json.loads(p.read_text())]
    for kind, templates, prefix in [("printables", structured, "/ui/printables/"), ("documents", load("registers/hospital-document-template-catalog-v1.json")["templates"], "/documents/")]:
        for template in templates:
            module = modules.get(template["module"])
            area = module["home"].removeprefix("/workforce/") if module else "shared"
            title = template.get("en", template.get("title", ""))
            assert title and slug(title), template["id"]
            result[kind][template["id"]] = prefix + area + "/" + slug(title)
    # These allowlists retain the existing page guards and source authorization.
    for kind, file, constant, prefix in [
        ("portalDocuments", "apps/web/lib/patient-portal/documents.ts", "M18_DOC_IDS", "/portal/documents/"),
        ("boundPrintables", "apps/web/lib/print-bound/bindings.ts", "BOUND_CODES", "/workforce/printables/"),
    ]:
        source = (ROOT / file).read_text(encoding="utf-8")
        match = re.search(r"export const " + constant + r"\s*=\s*(\[[^\]]+\])\s*as const", source)
        assert match, constant
        ids = json.loads(match.group(1))
        result[kind] = {id: prefix + result["documents"][id].removeprefix("/documents/") for id in ids}
    paths = [path for group in result.values() for path in group.values()]
    assert len(paths) == len(set(paths)), "Readable routes must be unique; resolve names explicitly."
    assert all(re.fullmatch(r"/[a-z0-9/-]+", path) for path in paths)
    return {kind: dict(sorted(group.items())) for kind, group in result.items()}


if __name__ == "__main__":
    output = ROOT / "apps/web/lib/app-shell/public-page-routes.json"
    output.write_text(json.dumps(build(), indent=2) + "\n")
    print(output.relative_to(ROOT))
