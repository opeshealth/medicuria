"""Make a portable reviewer copy out of the audit reports and generated receipts."""
import hashlib
import json
import posixpath
import re
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit
from zipfile import ZipFile, ZIP_DEFLATED

audit = Path(__file__).resolve().parents[1]
handoffs = audit.parent
root = audit.parents[3]
plan = handoffs / "platform-audit-plan-2026-12-09"
start = handoffs / "MEDICURIA-AUDIT-START-HERE-2026-12-09.md"
archive = handoffs / "Medicuria-audit-handoff-2026-12-09.zip"
head = json.loads((audit/"scenarios/ledger.json").read_text(encoding="utf8"))["sourceHead"]
files = {start:"START-HERE.md"}
for folder in (plan,audit):
    for item in folder.rglob("*"):
        if not item.is_file() or item.suffix.lower() not in {".md",".json",".txt",".html"}:continue
        assert not item.is_symlink() and item.resolve().is_relative_to(folder)
        files[item]=item.relative_to(handoffs).as_posix()
tree=subprocess.check_output(["git","ls-tree","-rz","--name-only",head],cwd=root).decode().split("\0")
tracked=set(tree)
directories={str(Path(x).parent).replace("\\","/") for x in tracked}
link=re.compile(r"\[([^\]\n]+)\]\(([^()\n]+)\)")
source_notes=[]

def relocate(match, original):
    label,target=match.groups()
    loc=urlsplit(target)
    if loc.scheme or loc.netloc or target.startswith("#"):return match[0]
    dest=(original.parent/unquote(loc.path)).resolve()
    suffix=("#"+loc.fragment) if loc.fragment else ""
    if dest in files:
        return f"[{label}]({posixpath.relpath(files[dest],posixpath.dirname(files[original]) or '.')}{suffix})"
    if dest.is_relative_to(root):
        rel=dest.relative_to(root).as_posix()
        if rel in tracked or rel in directories:
            view="blob" if rel in tracked else "tree"
            return f"[{label}](https://github.com/opeshealth/medicuria/{view}/{head}/{quote(rel)}{suffix})"
        source_notes.append(rel)
        return f"{label} (workspace reference `{rel}`)"
    return f"{label} (workspace reference)"

digest=lambda b:hashlib.sha256(b).hexdigest()
manifest={}
forbidden=re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{24,}|eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,}|(?:postgres(?:ql)?|https?)://[^\s/@:]{1,60}:[^\s/@]{1,100}@")
user_path=re.compile(r"(?i)(C:[\\/]+Users[\\/]+)[^\\/\r\n\x22]+")
with tempfile.TemporaryDirectory(dir=handoffs) as scratch:
    stage=Path(scratch)/archive.name
    with ZipFile(stage,"w",compression=ZIP_DEFLATED,compresslevel=6) as z:
        for original,name in sorted(files.items(),key=lambda v:v[1]):
            raw=original.read_bytes()
            value=raw.decode("utf-8-sig")
            adjusted=user_path.sub(lambda m:m[1]+"REDACTED",value)
            if original.suffix==".md":adjusted=link.sub(lambda m:relocate(m,original),adjusted)
            if forbidden.search(adjusted):raise ValueError("Review potential sensitive value in "+name)
            data=raw if adjusted==value else adjusted.encode("utf8")
            if original.suffix==".json":json.loads(data.decode("utf-8-sig"))
            z.writestr(name,data)
            manifest[name]={"bytes":len(data),"sha256":digest(data),"sourceSHA256":digest(raw)}
        z.writestr("MANIFEST.json",json.dumps({"auditSource":head,"files":manifest,
            "workspaceReferences":sorted(set(source_notes)),"exportNotes":"Text reports and collected receipts only. Markdown source links resolve on pinned GitHub where available. Local user profile directory names are redacted."},indent=2)+"\n")
    with ZipFile(stage) as z:
        assert z.testzip() is None
        names=set(z.namelist())
        assert len(names)==len(z.namelist())==len(manifest)+1
        for name,entry in manifest.items():
            data=z.read(name)
            assert digest(data)==entry["sha256"] and len(data)==entry["bytes"]
            if name.endswith(".md"):
                for _,target in link.findall(data.decode("utf-8-sig")):
                    loc=urlsplit(target)
                    if loc.scheme or loc.netloc or not loc.path:continue
                    assert posixpath.normpath(posixpath.join(posixpath.dirname(name),unquote(loc.path))) in names,(name,target)
        prefix=audit.name+"/scenarios/"
        read=lambda n:json.loads(z.read(n).decode("utf-8-sig"))
        ledger=read(prefix+"ledger.json")
        assert len(ledger["scenarios"])==1518 and len(read(prefix+"accounts.json"))==186
        assert len(read(prefix+"workflow-round-summary.json")["modules"])==40
        assert len(read(audit.name+"/evidence/rbac-comparison.json")["rows"])==186
        cache={}
        def verify_ref(file,pointer):
            dest=posixpath.normpath(posixpath.join(prefix,file))
            if dest not in cache:cache[dest]=read(dest)
            obj=cache[dest]
            for key in pointer.split("/")[1:]:
                key=key.replace("~1","/").replace("~0","~")
                obj=obj[int(key)] if isinstance(obj,list) else obj[key]
        for r in ledger["scenarios"]:
            for e in r["evidence"]:
                verify_ref(e["file"],e["pointer"])
                if "receiptFile" in e:verify_ref(e["receiptFile"],e["receiptPointer"])
    stage.replace(archive)
print(f"{len(manifest)+1} files, {archive.stat().st_size:,} bytes, verified all scenario evidence references. SHA-256 {digest(archive.read_bytes())}")
