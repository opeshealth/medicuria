"""Compare signed-in presentation answers with the recorded issuer and test independent approval."""
from collections import Counter, defaultdict
from pathlib import Path
from datetime import datetime, timezone
import json
import re
import subprocess

audit = Path(__file__).resolve().parents[1]

def load(name):
    return json.loads((audit/name).read_text(encoding="utf-8-sig"))

def totals():
    return Counter(granted=0, withheld=0, unknown=0, discrepancies=0)

accounts = load("scenarios/accounts.json")
entitlements = load("scenarios/workflow-round-entitlements.json")
observations = load("scenarios/account-workflows.json")["rows"]
repeat = load("evidence/rbac-own-permissions.json")
db = load("evidence/rbac-commissioning.json")
source_rows = {r["id"]:r for r in load("evidence/account-permissions.json")["demoAccountRows"]}
root = audit.parents[3]

def source(path):
    return subprocess.check_output(["git","show",db["head"]+":"+path],cwd=root).decode()

# Parse only unconditional literal permission fields. Never evaluate deployment shell code.
bootstrap = source("deploy/synthetic/init/secrets.sh").splitlines()
self_script = source("deploy/synthetic/init/staff-self-profile.sh")
self_caps = re.search(r"^SELF_PERMS=([a-z0-9_:,]+)$",self_script,re.M)[1].split(",")
aud_vars={}
static_grants=defaultdict(set)
actor_names=defaultdict(set)
clinical_lines=defaultdict(dict)
for line in bootstrap:
    alias=re.fullmatch(r'([A-Z_]+)="?(medicuria-synthetic-[a-z-]+)"?',line)
    if alias:aud_vars["$"+alias[1]]=alias[2]
for i,line in enumerate(bootstrap,1):
    fields=line.split("|")
    if len(fields)==7 and re.fullmatch(r"[a-z][a-z0-9_-]*",fields[0]) and fields[1].startswith("SYNTHETIC"):
        persona=fields[0]
        if re.fullmatch(r"\$[A-Z_0-9]+",fields[2]):actor_names[fields[2]].add(persona)
        for part in fields[-1].split(";"):
            audience,sep,terms=part.partition("=")
            audience=aud_vars.get(audience,audience)
            if sep and re.fullmatch("medicuria-synthetic-[a-z-]+",audience):
                static_grants[persona].update((audience.removeprefix("medicuria-synthetic-"),c) for c in terms.split(",") if re.fullmatch(r"[a-z][a-z0-9_.:-]+",c))
    match=re.fullmatch(r"grant\.(\d+)\.(actor|capabilities|facilityActive|shiftActive|revoked)=(.*)",line)
    if match:clinical_lines[match[1]][match[2]]=match[3]
for rule in clinical_lines.values():
    if (rule.get("facilityActive"),rule.get("shiftActive"),rule.get("revoked"))==("true","true","false"):
        for persona in actor_names.get(rule.get("actor"),set()):
            static_grants[persona].update(("clinical",c) for c in rule.get("capabilities","").split(",") if re.fullmatch(r"[a-z][a-z0-9_.:-]+",c))
assert repeat["finished"] and db["databaseRemoved"]
assert len(db["files"]) == 2 and all(s["exit"] == 0 and s["cases"] for s in db["files"])
assert all(c["outcome"] == "pass" for s in db["files"] for c in s["cases"])
indexed = {r["card"]:(i,r) for i,r in enumerate(entitlements["rows"])}
old = {r["card"]:(i,r) for i,r in enumerate(observations)}
fresh = {r["card"]:(i,r) for i,r in enumerate(repeat["rows"])}
assert len(accounts) == len(indexed) == len(old) == 186 and len(fresh)==10
services = ("operations","hr","nutrition")
summary = {s:totals() for s in services}
repeat_summary = totals()
presentation_changes = []
unanswered_audiences = Counter()
profiles = defaultdict(list)
rows = []
attribution = Counter()
all_audiences=set()
for account in accounts:
    card = account["card"]
    issuer_i, config = indexed[card]
    ix, visit = old[card]
    scope = [sorted((aud, sorted(terms)) for aud,terms in config["audiences"].items()),
             sorted([sorted(r["capabilities"]),r["facilityActive"],r["shiftActive"],r["revoked"]] for r in config["clinicalRoster"])]
    profiles[json.dumps(scope,sort_keys=True)].append(card)
    entry = {"card":card,"menuProfile":account["profile"],"issuerReceipt":f"scenarios/workflow-round-entitlements.json#/rows/{issuer_i}",
             "sessionReceipt":f"scenarios/account-workflows.json#/rows/{ix}","services":{}}
    rows.append(entry)
    declared=source_rows[card]
    base={(r["audience"],c) for r in declared["sourceDeclaredRows"] if r["audience"]!="existing" for c in r["capabilitiesListed"]}
    pilot={(r["audience"],c) for r in declared["conditionalPilotOverlay"] if r["audience"]!="existing" for c in r["conditionalCapabilities"]}
    installed={(s,c) for s,terms in config["audiences"].items() for c in terms}
    installed.update(("clinical",c) for r in config["clinicalRoster"] if r["facilityActive"] and r["shiftActive"] and not r["revoked"] for c in r["capabilities"])
    all_audiences.update(s for s,c in installed)
    self_terms={("hr",c) for c in self_caps} if "hr" in config["audiences"] and not declared["portal"] else set()
    sources=base|pilot|self_terms|static_grants[config["persona"]]
    remaining=installed-sources
    gaps=(base|pilot)-installed
    entry["sourceComparison"]={"installed":len(installed),"catalogueAndPilot":len(installed&(base|pilot)),
        "additionalSelfService":len((installed&self_terms)-base-pilot),
        "additionalLiteralBootstrap":len((installed&static_grants[config["persona"]])-base-pilot-self_terms),
        "unattributed":[list(x) for x in sorted(remaining)],"listedButAbsent":[list(x) for x in sorted(gaps)]}
    attribution.update({k:v for k,v in entry["sourceComparison"].items() if isinstance(v,int)})
    attribution.update(unattributed=len(remaining),listedButAbsent=len(gaps),cardsWithUnattributed=int(bool(remaining)))
    if card=="patient":
        assert account["capabilities"]["patientPortal"]
        entry["scope"]="Separate patient portal authorization"
        continue
    for service in services:
        observed=visit["presentationRights"][service]
        configured=set(config["audiences"].get(service,[]))
        rights={k:set(observed[k]) for k in ("granted","withheld","unknown")}
        assert rights["granted"].isdisjoint(rights["withheld"]|rights["unknown"]) and rights["withheld"].isdisjoint(rights["unknown"])
        assert {k:set(account["capabilities"][service][k]) for k in rights}==rights
        questions=set.union(*rights.values())
        mismatch=(rights["granted"]-configured)|(rights["withheld"]&configured)
        tally=Counter({k:len(v) for k,v in rights.items()})
        tally["discrepancies"]=len(mismatch)
        entry["services"][service]={**tally,"mismatchedCapabilities":sorted(mismatch),"statuses":observed["statuses"],
                                    "audienceConfigured":service in config["audiences"]}
        summary[service].update(tally)
        if rights["unknown"]:
            unanswered_audiences[(service,service in config["audiences"])]+=1
        if card in fresh:
            index, retest=fresh[card]
            assert retest["signedIn"] and not retest.get("error")
            live=retest["presentationRights"][service]
            new={k:set(live[k]) for k in rights}
            assert set.union(*new.values())==questions
            repeat_summary.update({k:len(v) for k,v in new.items()})
            repeat_summary["discrepancies"]+=len((new["granted"]-configured)|(new["withheld"]&configured))
            if new!=rights:presentation_changes.append([card,service])
            entry["repeatReceipt"]=f"evidence/rbac-own-permissions.json#/rows/{index}"

matches=[sorted(v) for v in profiles.values() if len(v)>1]
report={"generatedUTC":datetime.now(timezone.utc).isoformat(),"sourceHead":db["head"],"services":summary,
        "sourceComparison":dict(attribution),"audiencesReviewed":sorted(all_audiences),
        "unknownByService":[{"service":s,"audienceConfigured":c,"cards":n} for (s,c),n in unanswered_audiences.items()],
        "repeat":repeat_summary,"repeatChanges":presentation_changes,"equivalentConfiguredProfiles":matches,
        "profileComparison":"Includes exchange audiences, sorted permissions and recorded active facility, shift and revocation flags. Record assignments and hospital job policy are outside this comparison.",
        "rows":rows}
(audit/"evidence/rbac-comparison.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
print(json.dumps({k:v for k,v in report.items() if k in ("services","repeat","repeatChanges","equivalentConfiguredProfiles")}))
