"""Check tracked names, file contents and ZIP entries against a retired release name."""
import argparse
import io
import json
import re
import subprocess
import sys
import zipfile
from collections import Counter


def git(*args):
    return subprocess.check_output(["git", *args])


def inspect_zip(data, label, check, counts, depth=0):
    if depth >= 8:
        raise ValueError(f"Too many nested archives in {label}")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        check(archive.comment, label)
        for item in archive.infolist():
            member = f"{label}!{item.filename}"
            counts["archive entries"] += 1
            check(item.filename.encode(), member)
            check(item.comment + item.extra, member)
            if item.file_size > 128 * 1024 * 1024:
                raise ValueError(f"Archive member exceeds inspection limit: {member}")
            with archive.open(item) as stream:
                body = stream.read()
            check(body, member)
            if item.filename.lower().endswith((".zip", ".jar", ".docx", ".xlsx", ".pptx")) or body.startswith(b"PK\x03\x04"):
                inspect_zip(body, member, check, counts, depth + 1)


# Searches every file of the tree for a retired product name in several encodings.
def audit(tree, retired):
    if not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9-]{2,63}", retired):
        raise ValueError("Expected an ASCII product name from the prior release manifest")
    needles = [retired.lower().encode(enc) for enc in ("ascii", "utf-16-le", "utf-16-be", "utf-32-le", "utf-32-be")]
    counts = Counter()
    failures = set()

    def check(data, label):
        value = data.lower()
        if any(needle in value for needle in needles):
            failures.add(label)

    tree_id = git("rev-parse", "--verify", tree + "^{tree}").strip().decode()
    entries = git("ls-tree", "-r", "-z", tree_id).split(b"\0")
    with subprocess.Popen(["git", "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as reader:
        try:
            for entry in filter(None, entries):
                metadata, rawpath = entry.split(b"\t", 1)
                mode, kind, oid = metadata.split()
                label = rawpath.decode("utf-8")
                check(rawpath, label)
                if kind != b"blob":
                    raise ValueError(f"Cannot inspect external object {label}")
                reader.stdin.write(oid + b"\n")
                reader.stdin.flush()
                size = int(reader.stdout.readline().split()[2])
                data = reader.stdout.read(size)
                if len(data) != size or reader.stdout.read(1) != b"\n":
                    raise ValueError(f"Incomplete Git object for {label}")
                counts["tracked files"] += 1
                check(data, label)
                if label.lower().endswith((".zip", ".jar", ".docx", ".xlsx", ".pptx")) or data.startswith(b"PK\x03\x04"):
                    inspect_zip(data, label, check, counts)
        finally:
            reader.stdin.close()
    for label in sorted(failures):
        print(label, file=sys.stderr)
    print(json.dumps({**counts, "matching locations": len(failures)}))
    return not failures


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tree", default="HEAD")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--term")
    group.add_argument("--previous-release", help="Immutable commit whose root package.json names the prior product")
    args = parser.parse_args()
    term = args.term
    if args.previous_release:
        if not re.fullmatch(r"[0-9a-f]{40}", args.previous_release):
            parser.error("Use a full immutable commit for the previous release")
        term = json.loads(git("show", args.previous_release + ":package.json"))["name"]
    sys.exit(0 if audit(args.tree, term) else 1)
