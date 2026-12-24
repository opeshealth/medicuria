"""Fail on a new hospital choice written as a constant in services/*/src/main or apps/web.

Found: currency codes, hospital names, facility time zones, phone numbers, prices and durations.
Every accepted hit is listed in registers/hardcoded-settings-allowlist.json with a category and a reason.
The same text may appear at most `count` times in that file, so a second copy is a new finding. Entries that no longer match must be removed.
"""
import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ALLOWLIST = "registers/hardcoded-settings-allowlist.json"
CATEGORIES = {
    "security_ceiling": "limit that protects accounts, tokens or evidence; never a hospital choice",
    "protocol_constant": "fixed by a protocol, standard or third party",
    "technical_timeout": "network, lease, retry or cache timing inside the software",
    "validation_bound": "safe bound that limits what a hospital may choose, or a reference list to choose from",
    "example_text": "example, placeholder or synthetic text that is never used as a real value",
    "to_fix": "hospital choice that must become a facility setting",
}
SUFFIXES = {".java", ".yml", ".yaml", ".properties", ".ts", ".tsx", ".mjs", ".cjs", ".js", ".json", ".sql"}
SKIP_PARTS = {"node_modules", ".next", "target", "test", "tests", "__tests__"}
# Generated list of the settings themselves: it names limits and examples by design.
SKIP_FILES = {"apps/web/lib/facility-configuration/facility-settings.json", "apps/web/package-lock.json"}

CURRENCY = "XAF|XOF|EUR|USD|GBP|NGN|GHS|KES|ZAR|CAD|CHF|RWF|UGX|TZS|MAD|TND|DZD|EGP|CDF|GNF|JPY|CNY|INR"
NAME = r"[A-Z][\w'’À-ÿ-]+"
PATTERNS = {
    "currency": re.compile(rf"(?<![A-Za-z0-9_])(?:{CURRENCY}|FCFA)(?![A-Za-z0-9_])"),
    "time_zone": re.compile(r"(?<![\w/])(?:Africa|Europe|America|Asia|Australia|Indian|Pacific|Atlantic)/[A-Z][A-Za-z_]+"
                            r"|\$\{[A-Za-z0-9_.-]*(?i:zone):[^}]+\}"),
    "phone": re.compile(r"(?<![\w+])\+\d{1,3}[ .-]?\d(?:[ .-]?\d){6,11}(?!\w)"),
    "hospital_name": re.compile(
        rf"(?<!\w)(?:{NAME} ){{1,3}}(?:Hospital|Clinic|Medical Cent(?:er|re))(?!\w)"
        rf"|(?<!\w)(?:Hôpital|Clinique|Centre Hospitalier) (?:(?:de|du|des|la) )*{NAME}"),
    "price": re.compile(r"(?i)(?<![a-z])(?:unit_?price|price|fee|tariff|cost|amount)(?:_?minor|_?cents)?[\"']?\s*[:=]\s*[\"']?[1-9]\d*(?:\.\d+)?(?![\w.])"),
    "duration": re.compile(
        r"Duration\.of(?:Seconds|Minutes|Hours|Days)\(\s*\d[\d_]*L?\s*\)|Duration\.parse\(\"[^\"]+\"\)"
        r"|(?:plus|minus)(?:Seconds|Minutes|Hours|Days|Weeks|Months|Years)\(\s*\d[\d_]*L?\s*\)"
        r"|(?i:interval)\s+'\d+ ?\w+'"
        r"|(?<![\w.])\d+\s*\*\s*(?:60\s*\*\s*)*(?:60|60_?000|3_?600|3_?600_?000|86_?400|86_?400_?000)\s*(?:\*\s*1_?000)?(?![\w.])"
        r"|(?<![\w.])\d+\s*\*\s*60\s*\*\s*1_?000(?![\w.])"
        r"|\$\{[A-Za-z0-9_.:${-]*(?i:seconds|minutes|hours|days|timeout|window|ttl|grace|retention)[A-Za-z0-9_.-]*:\d+\w*\}"
        r"|(?i:(?<![A-Za-z])[A-Za-z_]*(?:seconds|minutes|hours|days))[\"']?\s*[:=]\s*[\"']?[1-9]\d*(?![\w.])"),
}


def comments_removed(text: str, suffix: str) -> str:
    """Blank comments but keep line numbers. JSON has none; a // inside a string (a URL) is kept."""
    if suffix == ".json":
        return text
    if suffix in {".yml", ".yaml", ".properties"}:
        return re.sub(r"(?m)^\s*#.*$", "", text)
    token = r'"(?:\\.|[^"\\\n])*"|' + r"'(?:\\.|[^'\\\n])*'|" + r"`(?:\\.|[^`\\])*`|/\*.*?\*/|(?:--|//)[^\n]*" if suffix == ".sql" else \
        r'"(?:\\.|[^"\\\n])*"|' + r"'(?:\\.|[^'\\\n])*'|" + r"`(?:\\.|[^`\\])*`|/\*.*?\*/|//[^\n]*"
    return re.sub(token, lambda m: m.group(0) if m.group(0)[0] in "\"'`" else "\n" * m.group(0).count("\n"), text, flags=re.S)


def sources(root: Path):
    for base in [*sorted(root.glob("services/*/src/main")), root / "apps/web"]:
        for path in sorted(base.rglob("*")):
            rel = path.relative_to(root)
            if path.suffix in SUFFIXES and path.is_file() and not SKIP_PARTS & set(rel.parts) and rel.as_posix() not in SKIP_FILES:
                yield rel.as_posix(), path


def scan(root: Path):
    """[(file, kind, text, line)], text with its spacing normalised."""
    found = []
    for rel, path in sources(root):
        text = comments_removed(path.read_text(encoding="utf-8", errors="replace"), path.suffix)
        for kind, pattern in PATTERNS.items():
            for match in pattern.finditer(text):
                found.append((rel, kind, " ".join(match.group(0).split()), text.count("\n", 0, match.start()) + 1))
    return found


# Compares the fixed values found in the code with the allowed list. An allowed value that is gone is an error too: the list only
# shrinks.
def check(root: Path):
    errors, allowed = [], {}
    entries = json.loads((root / ALLOWLIST).read_text(encoding="utf-8"))["entries"]
    for e in entries:
        key = (e.get("file"), e.get("kind"), e.get("text"))
        if key in allowed:
            errors.append(f"{ALLOWLIST}: duplicate entry {key}")
        if e.get("category") not in CATEGORIES:
            errors.append(f"{ALLOWLIST}: unknown category for {key}")
        if len(str(e.get("reason", "")).strip()) < 10:
            errors.append(f"{ALLOWLIST}: no reason for {key}")
        allowed[key] = e.get("count", 1)
    hits = scan(root)
    counts = Counter(h[:3] for h in hits)
    for key, number in sorted(counts.items()):
        if number > allowed.get(key, 0):
            lines = [h[3] for h in hits if h[:3] == key]
            errors.append(f"{key[0]}:{lines[-1]} {key[1]} '{key[2]}' found {number}, allowed {allowed.get(key, 0)}. "
                          "Use a facility setting, or add an allow-list entry with a reason.")
    for key, number in sorted(allowed.items(), key=str):
        if counts.get(key, 0) < number:
            errors.append(f"{ALLOWLIST}: {key} allows {number} but {counts.get(key, 0)} remain. Lower or remove the entry.")
    return errors, entries


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list", action="store_true", help="print every hit as JSON lines and exit")
    args = parser.parse_args()
    if args.list:
        for hit in scan(ROOT):
            print(json.dumps(hit, ensure_ascii=False))
        return 0
    errors, entries = check(ROOT)
    for error in errors:
        print("FAIL", error)
    if errors:
        return 1
    totals = Counter(e["category"] for e in entries)
    print("PASS no new hardcoded hospital choice;", ", ".join(f"{k} {v}" for k, v in sorted(totals.items())))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
