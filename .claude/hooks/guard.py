"""Stops the accidents that have cost this project work. Reads the tool call from stdin; exit 2 refuses it and says why.

A guard against slips, not a wall: the rules themselves are in AGENTS.md.
"""
import json
import re
import sys

RULES = [
    (r"\bgit\b[^|;&\n]*\bpush\b[^|;&\n]*(\s--force(?!-with-lease)\b|\s-f\b|\s--force-with-lease|\s--mirror\b|\s--delete\b)", "No force push and no deleting of a remote branch (AGENTS.md section 7)."),
    (r"\bdocker[ -]compose\b[^|;&\n]*\bdown\b[^|;&\n]*(\s-v\b|\s--volumes\b)", "Never delete the volumes of the demo or live: that is the database."),
    (r"\bdocker\s+(volume\s+(rm|prune)|system\s+prune[^|;&\n]*--volumes)\b", "Never delete volumes by hand: that can be the database."),
    (r"\bgit\b[^|;&\n]*\bworktree\s+add\b", "One folder only: D:\\Medicuria. No worktrees, no copies."),
    (r"\bgit\b[^|;&\n]*\b(reset\s+--hard|clean\s+-[a-z]*f|checkout\s+(--\s+)?\.(\s|$)|restore\s+(--\S+\s+)*\.(\s|$)|stash(\s+(push|save|drop|clear|-\S*))?\s*($|[;&|]))", "This throws away or hides work of others in the one folder. Make a commit on a pushed branch first, and change single files by name."),
    (r"\bgit\b[^|;&\n]*\badd\b[^|;&\n]*(\s-f\b|\s--force\b)", "Ignored files are ignored for a reason: some are private and this repository is public."),
    (r"\bgh\b[^|;&\n]*\bauth\s+token\b[^|;&\n]*exerateanalytical", "Only the opeshealthsystems account is used for this repository."),
]
# The scratchpad is shared by all helpers: on 2 January 2027 one of them emptied it and the import files were lost.
SHARED = re.compile(r"""(?:\brm\b[^|;&\n]*\s-\w*r\w*|\bRemove-Item\b[^|;&\n]*-Recurse|\bfind\b)[^|;&\n]*?(?:scratchpad|\$\{?S\}?|\$\{?SCRATCH\w*\}?)["']?[\\/]?["']?(?:\*|\.)?["']?(?=\s|$|[;&|])""", re.I)
DRIVE = re.compile(r"""(?:\brm\b|\bRemove-Item\b|\bmv\b|\bdel\b)[^|;&\n]*(?:["'\s]/f/|["'\s]F:[\\/])""", re.I)
PRIVATE = re.compile(r"docs[\\/](security[\\/]|handover[\\/]LAUNCH-TEST)")


def reason(call: dict) -> str | None:
    tool, given = call.get("tool_name"), call.get("tool_input") or {}
    if tool in ("Bash", "PowerShell"):
        command = given.get("command", "")
        # Text that is only written into a file or a message is not a command.
        bare = re.sub(r"<<-?\s*'?\"?(\w+)'?\"?.*?^\s*\1\s*$", "", command, flags=re.S | re.M)
        bare = re.sub(r"(-m|--message|--body|--title|--grep)[ =]('[^']*'|\"[^\"]*\")", r"\1 x", bare)
        for pattern, why in RULES:
            if re.search(pattern, bare):
                return why
        if (hit := SHARED.search(bare)) and (not hit[0].lstrip().startswith("find") or "-delete" in bare or " rm " in bare):
            return "The scratchpad is shared with other helpers. Delete only inside your own subfolder, by its name."
        if DRIVE.search(bare):
            return "Drive F: holds the hospital's original data: read only."
        if re.search(r"\bgit\b[^|;&\n]*\badd\b", bare) and PRIVATE.search(re.sub(r"':!?[^']*'", lambda m: "" if m[0].startswith("':!") else m[0], bare)):
            return "This document is private and the repository is public."
    if tool in ("Edit", "Write") and re.search(r"docs[\\/]spec[\\/]TRACKER\.md$", given.get("file_path", "")):
        return "TRACKER.md is made by tools/tracker.py. Change registers/tracker.d/<module>.json and run: python tools/tracker.py write"
    return None


if __name__ == "__main__":
    try:
        why = reason(json.load(sys.stdin))
    except ValueError:
        why = None
    if why:
        print(why, file=sys.stderr)
        raise SystemExit(2)
