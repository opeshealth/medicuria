"""Fail on a new hospital choice written as a constant in services/*/src/main or apps/web.

Found: currency codes, hospital names, facility time zones, phone numbers, prices and durations.
Every accepted hit is listed in registers/hardcoded-settings-allowlist.json with a category and a reason.
The same text may appear at most `count` times in that file, so a second copy is a new finding. Entries that no longer match must be removed:
`--shrink` does that in one step and never adds one.

Also found (kind second_person): a rule "another person decides" that reads no setting, in Java (a refusal of the same person) and in the
migrations (one *_by column compared with another). A hospital must be able to choose it: read a setting and stamp it on the row (the pattern is
operations-core V1702). What AGENTS.md section 5 keeps fixed goes in the allow-list with its reason. Rules older than this check are listed in
registers/second-person-baseline.json, which only shrinks.
"""
import argparse
import json
import os
import re
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ALLOWLIST = "registers/hardcoded-settings-allowlist.json"
BASELINE = "registers/second-person-baseline.json"
CATEGORIES = {
    "security_ceiling": "limit that protects accounts, tokens or evidence; never a hospital choice",
    "protocol_constant": "fixed by a protocol, standard or third party",
    "technical_timeout": "network, lease, retry or cache timing inside the software",
    "validation_bound": "safe bound that limits what a hospital may choose, or a reference list to choose from",
    "example_text": "example, placeholder or synthetic text that is never used as a real value",
    "never_setting": "AGENTS.md section 5: own access, pay or leave, a witness for controlled drugs, the audit log's own protection, the two people of a setting change",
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


# Words one of which stands in every match, so that a pattern is only tried near them: the whole tree is read in seconds instead of minutes.
# Compared with the lower-case text. tests/test_hardcoded_settings.py proves that nothing is lost.
NEAR = {
    "currency": tuple(c.lower() for c in [*CURRENCY.split("|"), "FCFA"]),
    "time_zone": ("africa/", "europe/", "america/", "asia/", "australia/", "indian/", "pacific/", "atlantic/", "zone:"),
    "phone": ("+",),
    "hospital_name": ("hospital", "clinic", "medical cent", "hôpital", "clinique", "centre hospitalier"),
    "price": ("price", "fee", "tariff", "cost", "amount"),
    "duration": ("duration.", "plus", "minus", "interval", "*", "${", "seconds", "minutes", "hours", "days"),
}


def sources(root: Path):
    for base in [*sorted(root.glob("services/*/src/main")), root / "apps/web"]:
        # Folders that are never read are not entered: node_modules alone holds more files than the rest.
        for folder, folders, names in os.walk(base):
            folders[:] = sorted(f for f in folders if f not in SKIP_PARTS)
            for name in sorted(names):
                path = Path(folder, name)
                rel = path.relative_to(root).as_posix()
                if path.suffix in SUFFIXES and rel not in SKIP_FILES and ".test." not in name:
                    yield rel, path


def windows(text: str, low: str, words):
    """[(start, end)] of the lines that hold one of the words, with the line before and the two after: a match may break over lines."""
    spans = []
    for word in words:
        at = low.find(word)
        while at >= 0:
            start = text.rfind("\n", 0, max(text.rfind("\n", 0, at), 0)) + 1
            end = at
            for _ in range(3):
                end = text.find("\n", end + 1)
                if end < 0:
                    end = len(text)
                    break
            spans.append((start, end))
            line = text.find("\n", at)
            at = low.find(word, line) if line >= 0 else -1
    merged = []
    for start, end in sorted(spans):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(end, merged[-1][1])
        else:
            merged.append([start, end])
    return merged


def matches(text: str, kind: str, low: str):
    for start, end in windows(text, low, NEAR[kind]):
        yield from PATTERNS[kind].finditer(text, start, end)


# ---- "Another person decides", without a setting ----
# What tells that the hospital's choice is read: the setting itself, or the stamp of it on the row.
CHOICE = re.compile(r"(?i)setting|single_?person|one_?person|one_?may|alone_?allowed|person_rule_off|may_?decide|second_?person_?(?:required|on|needed)\b(?!\")|separate_?people|"
                    r"_rule_on|workflowrule|approval_mode|single_allowed|\bone\w*\(|\.number\(|!one\b|proposermay")
SQL_PAIR = re.compile(r"(?i)\b(?:\w+\.)?(\w+_by)\s*(?:<>|!=|=|IS\s+(?:NOT\s+)?DISTINCT\s+FROM)\s*(?:\w+\.)?(\w+_by)\b")
JAVA_REFUSAL = re.compile(r"throw\s+new\s+[\w.]+\(\s*\"([^\"]+)\"|return\s+[\w.]+\.(SELF_FORBIDDEN|SAME_PERSON)\b")
SAME_PERSON_CODE = re.compile(r"(?i)maker_checker|second_person|self_approv|self_review|same_person|another_person|other_person|independent(?!_nonowner)|must_differ|"
                              r"separation_required|self_grant")
# The caller is the other person; "!x.equals(caller)" is the opposite (only the author may) and is left out.
SAME_PERSON_TEST = re.compile(r"(?<![!\w.])(?:\w+\.)?(?:actor|id|userId|subject)\(\)\.equals\(|(?<![!\w.])\w[\w.]*(?:\([^()]*\))?\.equals\(\s*(?:\w+\.)?(?:actor|id|userId|subject)\(\)\s*\)")


def enclosing_check(text: str, at: int):
    """The CHECK(...) around a position, or None."""
    start = text.upper().rfind("CHECK", max(0, at - 2000), at)
    if start < 0:
        return None
    depth = 0
    for i in range(text.find("(", start), len(text)):
        depth += (text[i] == "(") - (text[i] == ")")
        if depth == 0:
            return text[start:i + 1] if i > at else None
    return None


def second_person_sql(text: str):
    """A comparison of two different *_by columns that refuses somebody: in a CHECK, or in a condition that raises."""
    for match in SQL_PAIR.finditer(text):
        if match.group(1).lower() == match.group(2).lower():
            continue  # the same column before and after a change: nothing about two people
        part = enclosing_check(text, match.start())
        if part is None:
            start = max(text.rfind(mark, 0, match.start()) for mark in (";", "BEGIN", "$$"))
            end = text.find(";", match.end())
            part = text[start + 1:end if end >= 0 else len(text)]
            if not re.search(r"(?i)\bRAISE\b|\bRETURN\b", part):
                continue
        if not CHOICE.search(part):
            yield match


def second_person_java(text: str):
    """A refusal because it is the same person, in a statement that asks no setting."""
    for match in JAVA_REFUSAL.finditer(text):
        start = max(text.rfind(mark, 0, match.start()) for mark in ";{}")
        statement = text[start + 1:match.start()]
        if not (SAME_PERSON_CODE.search(match.group(1) or match.group(2)) or SAME_PERSON_TEST.search(statement)):
            continue
        # The answer may have been read into a flag just before: if(alone&&!one)throw …
        if not CHOICE.search(statement):
            yield match


def second_person(root: Path):
    found = []
    for folder, pattern, finder, suffix in (("src/main/java", "**/*.java", second_person_java, ".java"), ("db/migration", "*.sql", second_person_sql, ".sql")):
        for base in sorted(root.glob("services/*/" + folder)):
            for path in sorted(base.glob(pattern)):
                raw = path.read_text(encoding="utf-8", errors="replace")
                if suffix == ".sql" and "_by" not in raw or suffix == ".java" and "throw" not in raw and "SELF_" not in raw:
                    continue
                text = comments_removed(raw, suffix)
                for match in finder(text):
                    found.append((path.relative_to(root).as_posix(), "second_person", " ".join(match.group(0).split()), text.count("\n", 0, match.start()) + 1))
    return found


def scan(root: Path):
    """[(file, kind, text, line)], text with its spacing normalised."""
    found = []
    for rel, path in sources(root):
        text = comments_removed(path.read_text(encoding="utf-8", errors="replace"), path.suffix)
        low = text.lower()
        if len(low) != len(text):  # a rare letter grows in lower case: the places would no longer agree
            low = "".join(c.lower() if len(c.lower()) == 1 else c for c in text)
        for kind in PATTERNS:
            for match in matches(text, kind, low):
                found.append((rel, kind, " ".join(match.group(0).split()), text.count("\n", 0, match.start()) + 1))
    return found


def entries_of(root: Path, name: str):
    path = root / name
    return json.loads(path.read_text(encoding="utf-8"))["entries"] if path.exists() else []


# Compares what is found in the code with the two lists. An entry that is gone is an error too: the lists only shrink.
def check(root: Path):
    errors, allowed, home = [], {}, {}
    entries = entries_of(root, ALLOWLIST)
    for name, listed in ((ALLOWLIST, entries), (BASELINE, entries_of(root, BASELINE))):
        for e in listed:
            key = (e.get("file"), e.get("kind", "second_person" if name == BASELINE else None), e.get("text"))
            if key in home and home[key] == name:
                errors.append(f"{name}: duplicate entry {key}")
            if name == BASELINE and key[1] != "second_person":
                errors.append(f"{name}: holds only the kind second_person, not {key}")
            if name == ALLOWLIST and e.get("category") not in CATEGORIES:
                errors.append(f"{name}: unknown category for {key}")
            if name == ALLOWLIST and len(str(e.get("reason", "")).strip()) < 10:
                errors.append(f"{name}: no reason for {key}")
            allowed[key] = allowed.get(key, 0) + e.get("count", 1)
            home[key] = name
    baseline = json.loads((root / BASELINE).read_text(encoding="utf-8")) if (root / BASELINE).exists() else {"entries": []}
    if sum(e.get("count", 1) for e in baseline["entries"]) > baseline.get("most", 0):
        errors.append(f"{BASELINE}: it only shrinks; a new rule reads a setting, or goes in {ALLOWLIST} with its reason. Do not raise \"most\".")
    hits = scan(root) + second_person(root)
    counts = Counter(h[:3] for h in hits)
    for key, number in sorted(counts.items()):
        if number > allowed.get(key, 0):
            lines = [h[3] for h in hits if h[:3] == key]
            advice = "Read a setting and stamp it on the row (pattern: operations-core V1702), or, for a rule of AGENTS.md section 5," if key[1] == "second_person" else "Use a facility setting, or"
            errors.append(f"{key[0]}:{lines[-1]} {key[1]} '{key[2]}' found {number}, allowed {allowed.get(key, 0)}. {advice} add an allow-list entry with a reason.")
    for key, number in sorted(allowed.items(), key=str):
        if counts.get(key, 0) < number:
            errors.append(f"{home[key]}: {key} allows {number} but {counts.get(key, 0)} remain. Run: python tools/check_hardcoded_settings.py --shrink")
    return errors, entries


def write(path: Path, text: str) -> None:
    """Windows refuses to open a file for writing while another program searches it: wait a little and try again."""
    for left in range(20, -1, -1):
        try:
            path.write_text(text, encoding="utf-8", newline="\n")
            return
        except OSError:
            if not left:
                raise
            time.sleep(1)


def shrink(root: Path) -> int:
    """Lowers or removes the entries whose text is gone from the code. Never adds or raises one."""
    counts = Counter(h[:3] for h in scan(root) + second_person(root))
    gone = 0
    for name in (ALLOWLIST, BASELINE):
        path = root / name
        if not path.exists():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        kept = []
        for e in data["entries"]:
            key = (e.get("file"), e.get("kind", "second_person"), e.get("text"))
            left = min(counts[key], e.get("count", 1))
            counts[key] -= left
            gone += e.get("count", 1) - left
            if left:
                kept.append({**e, "count": left} if left != e.get("count", 1) else e)
        if kept != data["entries"]:
            data["entries"] = kept
            if name == BASELINE:
                data["most"] = sum(e.get("count", 1) for e in kept)
            write(path, json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    return gone


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list", action="store_true", help="print every hit as JSON lines and exit")
    parser.add_argument("--shrink", action="store_true", help="remove the entries of both lists whose text is gone from the code, then check")
    args = parser.parse_args()
    if args.list:
        for hit in scan(ROOT) + second_person(ROOT):
            print(json.dumps(hit, ensure_ascii=False))
        return 0
    started = time.monotonic()
    print("Reading the services and the web app; this takes about half a minute.", flush=True)
    if args.shrink:
        print(f"Removed {shrink(ROOT)} entries that no longer match.", flush=True)
    errors, entries = check(ROOT)
    for error in errors:
        print("FAIL", error)
    seconds = round(time.monotonic() - started)
    if errors:
        print(f"FAIL {len(errors)} problems, listed above ({seconds} s)")
        return 1
    totals = Counter(e["category"] for e in entries)
    print(f"PASS no new hardcoded hospital choice ({seconds} s);", ", ".join(f"{k} {v}" for k, v in sorted(totals.items())),
          f"; older second-person rules without a setting: {sum(e.get('count', 1) for e in entries_of(ROOT, BASELINE))}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
