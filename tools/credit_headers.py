#!/usr/bin/env python3
"""Put the Opes Health Systems credit line at the top of Medicuria's own source files.

  python tools/credit_headers.py            dry run: counts what would change, writes nothing
  python tools/credit_headers.py --check    the same, and ends with code 1 when a file lacks the line
  python tools/credit_headers.py --write    adds the line; running it again changes nothing
  --list also names the files; paths after the options limit the run to those files or folders.

Where the line goes: on the first line, except after a shebang, a Python encoding line, a directive such as "use client", or
a CSS @charset, because those only work in front. Line ends and a byte order mark stay as they are.

What is left alone, and why:
  - types that are not code, and SQL, YAML and JSON: applied migrations never change, JSON has no comments;
  - generated, vendored, third-party and fixture files: the next run would drop the line, or the credit would be wrong;
  - every file whose SHA-256 is written down in this repository: one more line would break that record.
"""
from __future__ import annotations

import argparse
import hashlib
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CREDIT = "Medicuria - Developed by Opes Health Systems. Copyright (c) 2026 Opes Health Systems. See LICENSE."

# File type -> text before and after the credit.
SLASHES, HASH, BLOCK = ("// ", ""), ("# ", ""), ("/* ", " */")
STYLES = {
    **dict.fromkeys((".java", ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".go", ".kt", ".swift", ".gradle"), SLASHES),
    **dict.fromkeys((".py", ".sh", ".ps1", ".pl"), HASH),
    ".css": BLOCK,
}

# Documents, evidence and data. services/identity/db is listed file by file in its MANIFEST.sha256.
SKIP_FOLDERS = ("docs/", "evidence/", "demo-data/", "preview/", "registers/", "services/identity/db/")
SKIP_PARTS = {"node_modules", "vendor", "vendored", "third_party", "third-party", "fixtures", "target", "dist", "build", ".next"}
# next-env.d.ts is rewritten by Next.js; Package.swift must start with its tools version.
SKIP_NAMES = {"next-env.d.ts", "Package.swift"}
GENERATED_NAME = re.compile(r"(\.generated\.|_generated\.|-generated\.|\.min\.)")
# Read in the first lines only, so code that merely talks about generating something is not caught.
GENERATED_TEXT = re.compile(rb"(?im)^\W*(?:@generated\b|(?:auto-?)?generated (?:by|from|file)\b)|^\s*(?://|/\*|\*|#).*\bdo not edit\b(?! the)")
THIRD_PARTY_TEXT = re.compile(rb"(?i)spdx-license-identifier|\b(?:MIT|ISC|BSD|Apache|Mozilla|GNU)[\w .-]{0,30}licen[cs]e\b|copyright (?:\(c\)|\xc2\xa9) (?!2026 opes)")

HEX64 = re.compile(rb"(?<![0-9A-Za-z])[0-9a-fA-F]{64}(?![0-9A-Za-z])")
BINARY = {".png", ".webp", ".jpg", ".pdf", ".zip", ".docx", ".woff2", ".jar", ".ico"}
BOM = b"\xef\xbb\xbf"

SHEBANG = re.compile(rb"^#!")
ENCODING = re.compile(rb"^[ \t\f]*#.*?coding[:=][ \t]*[-\w.]+")
# Only a directive alone on its line: a line can go after it without landing inside the next statement.
DIRECTIVE = re.compile(rb"""^\s*(["'])use [\w -]+\1\s*;?\s*(?://.*|/\*.*\*/\s*)?$""")
CHARSET = re.compile(rb'^@charset\s+"[^"]*"\s*;\s*$')


def git(root: Path, *args: str, stdin: bytes | None = None) -> bytes:
    return subprocess.run(["git", "-c", "core.safecrlf=false", *args], cwd=root, input=stdin, stdout=subprocess.PIPE, check=True).stdout


def repository_files(root: Path) -> list[str]:
    """Tracked files and new files that git does not ignore."""
    names = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard").decode("utf-8").split("\0")
    return sorted({n for n in names if n and (root / n).is_file() and not (root / n).is_symlink()})


def digests(data: bytes) -> set[str]:
    """Hash of the file as it is on this disk and as git stores it (LF): records use either."""
    return {hashlib.sha256(v).hexdigest() for v in (data, data.replace(b"\r\n", b"\n"))}


def recorded_hashes(root: Path, names: list[str]) -> set[str]:
    """Every SHA-256 written in any text file of the repository, whatever the list is called."""
    found: set[str] = set()
    for name in names:
        if Path(name).suffix.lower() not in BINARY:
            found.update(m.decode().lower() for m in HEX64.findall((root / name).read_bytes()))
    return found


def committed_versions(root: Path) -> dict[str, bytes]:
    """Last committed text of files with open edits: an edit must not hide that the committed file is on a list."""
    changed = [n for n in git(root, "diff", "--name-only", "--diff-filter=M", "-z", "HEAD").decode("utf-8").split("\0")
               if Path(n).suffix in STYLES]
    out, versions, at = git(root, "cat-file", "--batch", stdin="".join(f"HEAD:{n}\n" for n in changed).encode()), {}, 0
    for name in changed:
        end = out.index(b"\n", at)
        size = int(out[at:end].split()[-1])
        versions[name] = out[end + 1:end + 1 + size]
        at = end + size + 2
    return versions


def skip_reason(name: str, data: bytes, recorded: set[str], committed: bytes | None = None) -> str | None:
    """Why a file is left alone, or None when it should carry the line."""
    path = Path(name)
    if path.suffix not in STYLES:
        return "other file type"
    if name.startswith(SKIP_FOLDERS):
        return "documents, evidence or data"
    if SKIP_PARTS.intersection(path.parts[:-1]) or path.name in SKIP_NAMES or ".fixture." in path.name:
        return "fixture, vendored or tool-owned"
    head = b"\n".join(data.splitlines()[:6])
    if GENERATED_NAME.search(path.name) or GENERATED_TEXT.search(head):
        return "generated"
    if CREDIT.encode() not in head and THIRD_PARTY_TEXT.search(head):
        return "names another licence or owner"
    if digests(data) & recorded or (committed is not None and digests(committed) & recorded):
        return "hash recorded in the repository"
    if not data.strip():
        return "empty"
    try:
        data.decode("utf-8")
    except UnicodeDecodeError:
        return "not UTF-8"
    return None


def has_credit(data: bytes) -> bool:
    return any(CREDIT.encode() in line for line in data.splitlines()[:8])


def with_credit(data: bytes, suffix: str) -> bytes:
    """The same file with the credit line; unchanged when it already has it."""
    if has_credit(data):
        return data
    bom, body = (BOM, data[len(BOM):]) if data.startswith(BOM) else (b"", data)
    # Split on \n only: splitlines() would also cut at a form feed.
    lines = re.findall(rb"[^\n]*\n|[^\n]+$", body)
    at = 0
    for front in {".py": (SHEBANG, ENCODING), ".css": (CHARSET,)}.get(suffix, (SHEBANG, DIRECTIVE)):
        if at < len(lines) and front.match(lines[at].rstrip(b"\r\n")):
            at += 1
    # Use the line end of the neighbouring line, so a Windows checkout does not become mixed.
    near = lines[at - 1] if at else lines[0]
    eol = b"\r\n" if near.endswith(b"\r\n") else b"\n"
    if at and not lines[at - 1].endswith(b"\n"):
        lines[at - 1] += eol
    before, after = STYLES[suffix]
    credit = (before + CREDIT + after).encode() + eol
    if suffix == ".go":
        credit += eol  # without the empty line Go would read the credit as the package's documentation
    return bom + b"".join(lines[:at]) + credit + b"".join(lines[at:])


def run(root: Path, write: bool = False, only: list[str] | None = None) -> tuple[list[str], int, dict[str, list[str]]]:
    """Files that lacked the line, the number that already had it, and the skipped files by reason."""
    names = repository_files(root)
    recorded, committed = recorded_hashes(root, names), committed_versions(root)
    missing, present, skipped = [], 0, defaultdict(list)
    for name in names:
        if only and not any(name == o or name.startswith(o.rstrip("/") + "/") for o in only):
            continue
        path = root / name
        data = path.read_bytes() if path.suffix in STYLES else b""
        reason = skip_reason(name, data, recorded, committed.get(name))
        if reason:
            skipped[reason].append(name)
        elif has_credit(data):
            present += 1
        else:
            missing.append(name)
            if write:
                path.write_bytes(with_credit(data, path.suffix))
    return missing, present, dict(skipped)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Credit line of Opes Health Systems in source files (dry run by default).")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="end with code 1 when a file lacks the line")
    mode.add_argument("--write", action="store_true", help="add the line")
    parser.add_argument("--list", action="store_true", help="name the files")
    parser.add_argument("paths", nargs="*", help="files or folders, from the top of the repository")
    args = parser.parse_args(argv)
    only = [p.replace("\\", "/").removeprefix("./") for p in args.paths]
    missing, present, skipped = run(ROOT, args.write, only)
    print(f"{'added' if args.write else 'to add'}: {len(missing)}; already there: {present}")
    for suffix, count in Counter(Path(n).suffix for n in missing).most_common():
        print(f"  {suffix}: {count}")
    for reason, names in sorted(skipped.items()):
        print(f"skipped, {reason}: {len(names)}")
        if args.list and reason != "other file type":
            print("".join(f"  {n}\n" for n in names), end="")
    if args.list or args.check:
        print("".join(f"{n}\n" for n in missing), end="")
    return 1 if args.check and missing else 0


if __name__ == "__main__":
    sys.exit(main())
