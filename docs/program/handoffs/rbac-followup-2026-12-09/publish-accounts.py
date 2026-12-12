"""Publish the current role directory using the fresh grant trace and dated UI/owner receipts."""
from pathlib import Path
from html import escape
import json

folder = Path(__file__).resolve().parent
old_folder = folder.parent/"platform-audit-2026-12-09"/"scenarios"
def load(path): return json.loads(path.read_bytes())
def e(text): return escape(str(text),quote=True)
def named(values): return ", ".join("<code>"+e(v)+"</code>" for v in values) or "None recorded"
def permission_rows(data):
    return "".join("<tr><th>"+e(svc)+"</th>"+"".join("<td>"+named(data[svc][k])+"</td>" for k in ("granted","withheld","unknown"))+"</tr>" for svc in data if isinstance(data[svc],dict) and all(k in data[svc] for k in ("granted","withheld","unknown")))
def document():
    trace=load(folder/"grant-trace.json")
    counts=load(old_folder/"accounts.json")
    original={r["card"]:r for r in counts}
    visits=load(folder/"installed-workflows.json")["rows"]
    recovered=load(folder/"hr-repeat-workflow.json")["rows"]
    latest={r["card"]:r for r in visits+recovered}
    cards=[]
    for r in sorted(trace["rows"], key=lambda x:original[x["card"]]["name"].casefold()):
        card=r["card"]; historic=original[card]
        active=latest.get(card,{})
        profile=historic["profile"] or "Unmapped"
        extra=[c["capability"] for c in r["priorOpenGrants"] if c["attribution"]=="removed from Git role, still configured"]
        cap_data={k:v for k,v in historic["capabilities"].items() if isinstance(v,dict) and set(("granted","withheld","unknown"))<=set(v)}
        if "presentation" in active:
            a=active["presentation"]; cap_data[a["service"]]=a
        block="<details id='"+e(card)+"'><summary>"+e(historic["name"])+" <small>"+e(card)+" · "+e(profile)+"</small></summary>"
        if extra:block+="<p><strong>Still configured after removal from the role in GitHub</strong> "+named(extra)+"</p>"
        block+="<h2>Configured grants in the installed demo</h2>"
        block+="".join("<p><strong>"+e(svc)+"</strong> "+named(caps)+"</p>" for svc,caps in sorted(r["configuredByAudience"].items())) or "<p>No named capabilities in this snapshot.</p>"
        if cap_data:
            block+="<h2>Signed-in permission answers</h2><p>The earlier account audit supplies these answers. The follow-up replaces the service row for each account it rechecked. Unknown means the service did not supply a decision.</p><div class='table'><table><thead><tr><th>Service</th><th>Granted</th><th>Withheld</th><th>Unknown</th></tr></thead><tbody>"+permission_rows(cap_data)+"</tbody></table></div>"
        else:block+="<p>The patient portal uses its own authorization and has no workforce permission answers here.</p>"
        if active:
            block+="<h2>Latest workstation visit</h2><p>"+e(active["registeredAddress"])+" · "+("Reached" if active.get("atTask") else "Unverified")+" · "+e(active["finishedUTC"])+"</p>"
        block+="<p><a href='grant-trace.json'>Current grant evidence</a> · <a href='installed-workflows.json'>Workstation visits</a> · <a href='hr-repeat-workflow.json'>HR repeat visit</a></p></details>"
        cards.append(block)
    assert len(cards)==186 and len(original)==186
    return """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Medicuria account access</title>
<style>body{font:16px/1.5 system-ui,sans-serif;color:#172c38;max-width:80rem;margin:2rem auto;padding:0 1rem}h1{font-size:2rem}h2{font-size:1.1rem}small{color:#4c616e;font-weight:normal}details{border-bottom:1px solid #cdd6da;padding:.55rem 0}summary{cursor:pointer;font-weight:650}code{font-size:.88em;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;text-align:left}td,th{border:1px solid #cdd6da;padding:.4rem;vertical-align:top}a{color:#12547d}input{padding:.6rem;width:min(25rem,90%)}.table{overflow:auto}</style>
<h1>Medicuria account access</h1><p>9 December 2026 · 186 published demo sign-ins. The configured list covers the issuer and active clinical roster. Patient assignment, shift, facility, record state and independent approval can further restrict a transaction.</p>
<p><label for="q">Find an account or profile</label><br><input id="q" type="search" autocomplete="off"></p>
"""+"".join(cards)+"""<script>const q=document.querySelector('#q');q.addEventListener('input',()=>{const t=q.value.trim().toLowerCase();for(const d of document.querySelectorAll('details'))d.hidden=!d.querySelector('summary').textContent.toLowerCase().includes(t)});</script></html>"""
(folder/"account-access.html").write_text(document(),encoding="utf8")
