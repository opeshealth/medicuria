#!/usr/bin/env python3
"""Patients of a hospital's former system, made ready for Medicuria.

Usage: python patients.py SOURCE.sqlite PLAN.json OUTPUT_FOLDER [--limit N]

The source is opened read only. The plan names the hospital's ids and the columns of the former system; nothing about any hospital stands in this
program. Three files are written. They hold patient data: keep them off every repository and delete them after the import.

patients.sql     for psql as the database owner, which steps down to the restricted service role first, so row-level security, triggers and
                 constraints all apply. One transaction for each batch: stopped half-way, it is simply run again and skips what is there.
attributes.tsv   for the service command PatientAttributeImport, which seals numbers, phones and addresses with the deployment's own keys.
findings.json    counts, and the source ids (never a name) of what needs a person: birth dates that cannot be true, possible duplicates.

The id of a row comes from its source table and source id, so a second run changes nothing. The registration keeps its original time; the day of the
import stays visible in the issue time of the patient number and in the audit events of the attributes. No outbox event is written: an import is no
registration at the desk, and must not bill or notify. Unknown stays empty. Duplicates are listed, never merged. No national Health ID is made.
"""
import argparse
import collections
import datetime
import json
import pathlib
import re
import sqlite3
import unicodedata
import zoneinfo

from legacy_import import SECRET, lit, uid

UTC = datetime.timezone.utc
CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f]+")


def text(value, most=200):
    """One line without control characters; None when nothing is left."""
    value = " ".join(CONTROL.sub(" ", str(value or "")).split())
    return value[:most].strip() or None


def moment(value):
    return datetime.datetime.fromisoformat(str(value)[:19]).replace(tzinfo=UTC)


def birth(value, registered, zone, earliest):
    """(date, reason it is not taken). The former system kept midnight of the hospital as a UTC moment."""
    if not value:
        return None, "missing"
    try:
        found = datetime.datetime.fromisoformat(str(value)[:19])
        day = found.date() if found.time() == datetime.time(0) else found.replace(tzinfo=UTC).astimezone(zone).date()
    except (ValueError, OverflowError):
        return None, "unreadable"
    if day.year < earliest:
        return None, "too early"
    return (None, "after registration") if day > registered.astimezone(zone).date() else (day, None)


def main():
    args = argparse.ArgumentParser()
    args.add_argument("source"), args.add_argument("plan"), args.add_argument("folder")
    args.add_argument("--limit", type=int)
    args = args.parse_args()
    plan = json.loads(pathlib.Path(args.plan).read_text("utf-8"))
    zone, folder, c = zoneinfo.ZoneInfo(plan["time_zone"]), pathlib.Path(args.folder), plan["columns"]["patient"]
    if any(SECRET.search(str(v)) for k, v in c.items() if k != "table"):
        raise SystemExit("the plan asks for a column that may hold a secret")
    db = sqlite3.connect(pathlib.Path(args.source).resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    t, f, a = (lit(plan[k]) + "::uuid" for k in ("tenant", "facility", "actor"))
    kin, g = {}, plan["columns"].get("next_of_kin")
    if g:
        for r in db.execute('SELECT "%s" p,"%s" v FROM "%s"' % (g["patient"], g["phone"], g["table"])):
            kin[r["p"]] = r["v"]
    count, findings, same = collections.Counter(), collections.defaultdict(list), collections.defaultdict(list)
    months = collections.Counter()
    sql = (folder / "patients.sql").open("w", encoding="utf-8", newline="\n")
    tsv = (folder / "attributes.tsv").open("w", encoding="utf-8", newline="\n")
    sql.write("\\set ON_ERROR_STOP on\n\\set QUIET on\n\\pset tuples_only on\nSET ROLE medicuria_clinical_runtime;\n")
    batch, done = [], 0

    def flush():
        nonlocal batch, done
        if not batch:
            return
        done += len(batch)
        sql.write("BEGIN;\nSELECT set_config('app.tenant_id',%s,true),set_config('app.facility_id',%s,true),set_config('app.actor_id',%s,true) \\g /dev/null\n" % (
            lit(plan["tenant"]), lit(plan["facility"]), lit(plan["actor"])))
        sql.write("INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) SELECT %s,x.p::uuid,%s,'PROVISIONAL',1 FROM (VALUES\n" % (t, f))
        sql.write(",\n".join("(%d,'%s')" % (n, b["id"]) for n, b in enumerate(batch)))
        # In this order, so the patient numbers follow the order of registration.
        sql.write("\n) x(n,p) ORDER BY x.n ON CONFLICT DO NOTHING;\n")
        sql.write("INSERT INTO patient_registration_demographics(tenant_id,facility_id,patient_id,legal_name,date_of_birth,birth_information_status,administrative_sex,recorded_at) VALUES\n")
        sql.write(",\n".join("(%s,%s,'%s',%s,%s,'%s',%s,'%s')" % (t, f, b["id"], lit(b["name"]), lit(b["born"] and str(b["born"])), "KNOWN" if b["born"] else "UNKNOWN",
                                                              lit(b["sex"]), b["at"]) for b in batch))
        sql.write("\nON CONFLICT DO NOTHING;\n")
        # The time of the former system, and next to it where the row comes from and when it came (V1698). The service's role may not write that: the
        # database administrator does, in the same transaction.
        sql.write("RESET ROLE;\nINSERT INTO patient_registration_audit(tenant_id,facility_id,event_id,actor_id,patient_id,correlation_id,recorded_at,operation,imported_from,imported_at) VALUES\n")
        sql.write(",\n".join("(%s,%s,'%s',%s,'%s','%s','%s','patient:register:provisional',%s,transaction_timestamp())" % (
            t, f, uid("patient", b["old"], "registered"), a, b["id"], uid("import", plan["import_ref"]), b["at"], lit(plan["import_ref"])) for b in batch))
        sql.write("\nON CONFLICT DO NOTHING;\nSET ROLE medicuria_clinical_runtime;\nCOMMIT;\n\\echo %d patients\n" % done)
        batch = []

    def attribute(old, kind, code, **fields):
        fields = {k: v for k, v in fields.items() if v}
        count["%s %s" % (kind, code or "")] += 1
        tsv.write("\t".join([uid("patient", old, kind, code or ""), uid("patient", old), kind, code or ""] + [x for k in fields for x in (k, fields[k])]) + "\n")

    wanted = {k: v for k, v in c.items() if k != "table" and v}
    query = 'SELECT %s FROM "%s" ORDER BY "%s","%s"' % (",".join('"%s" AS "%s"' % (v, k) for k, v in wanted.items()), c["table"], c["created"], c["id"])
    if args.limit:
        query += " LIMIT %d" % args.limit
    for r in db.execute(query):
        get = lambda k, most=200: text(r[k], most) if k in wanted else None
        old, at = get("id"), moment(r["created"])
        born, why = birth(r["born"], at, zone, plan.get("earliest_birth_year", 1900))
        if why:
            count["birth date not taken: " + why] += 1
            findings["birth date not taken: " + why].append(old)
        name = text(" ".join(x for x in (get("family"), get("middle"), get("given")) if x))
        sex = plan["sex"].get(r["sex"])
        count["sex %s" % (sex or "not recorded")] += 1
        count["patients"] += 1
        months[at.astimezone(zone).strftime("%Y-%m")] += 1
        if name and born:
            plain = "".join(x for x in unicodedata.normalize("NFD", name.lower()) if x.isalnum() or x == " ")
            same[(" ".join(sorted(plain.split())), born, sex)].append(old)
        batch.append({"old": old, "id": uid("patient", old), "name": name, "born": born, "sex": sex, "at": at.isoformat()})
        attribute(old, "IDENTIFIER", "OLD_FILE_NUMBER", value=old)
        if get("phone") and re.search(r"\d", get("phone")):
            attribute(old, "CONTACT", "PHONE", value=get("phone"))
        if re.search(r"\d", str(kin.get(old) or "")):
            attribute(old, "CONTACT", "NEXT_OF_KIN_PHONE", value=text(kin[old]))
        if get("national_id", 120):
            attribute(old, "IDENTIFIER", "NATIONAL_ID", value=get("national_id", 120))
        if get("address") or get("city"):
            attribute(old, "ADDRESS", None, line1=get("address"), line2=get("quarter"), locality=get("city"), region=get("region"))
        if get("occupation", 120):
            attribute(old, "OCCUPATION", None, value=get("occupation", 120))
        if len(batch) == 500:
            flush()
    flush()
    sql.write("RESET ROLE;\n"), sql.close(), tsv.close()
    twins = [v for v in same.values() if len(v) > 1]
    count["possible duplicates: groups"], count["possible duplicates: records"] = len(twins), sum(map(len, twins))
    (folder / "findings.json").write_text(json.dumps({"counts": count, "registered per month": months, "source ids": findings, "same name, birth date and sex": twins}, indent=1), "utf-8")
    for k in sorted(count):
        print(count[k], k)


if __name__ == "__main__":
    main()
