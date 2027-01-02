#!/usr/bin/env python3
"""Institutional data of a hospital's former system, turned into SQL for Medicuria.

Usage: python legacy_import.py SOURCE.sqlite PLAN.json OUTPUT_FOLDER

The source is opened read only. The plan names the hospital's ids, the columns of the former system and the rows to take; nothing about any
hospital stands in this program. One file is written for each target database: hr.sql, clinical.sql and, when the plan asks, hr-birth-dates.sql.
Run a file as the database owner: psql -v ON_ERROR_STOP=1 -f hr.sql

Each file is one transaction and can be run again: the id of a row comes from its source table and source id, and a row that exists is left as it
is. No constraint or trigger is switched off. What the service writes beside a change (audit, outbox) is written here in the same words.
No password, token or PIN is read. Nothing is approved: a person joins as ONBOARDING without a sign-in, a laboratory range waits as PROPOSED.
"""
import datetime
import hashlib
import json
import pathlib
import re
import sqlite3
import sys
import uuid
import zoneinfo

NAMESPACE = uuid.UUID("6f0c8c1e-6a8e-5a52-9f0d-0d6a2d3c7b11")
SECRET = re.compile(r"pass|token|secu|pin$", re.I)


def uid(*parts):
    return str(uuid.uuid5(NAMESPACE, ":".join(str(p) for p in parts)))


def lit(value):
    """A SQL literal; an empty text is no value."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return "NULL"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(value)
    text = str(value).strip().replace("\x00", "")
    quoted = "'" + text.replace("\\", "\\\\").replace("'", "''") + "'"
    return "E" + quoted if "\\" in text else quoted


def written(value):
    """What a person wrote in a field, or None: rows of dots, dashes or blanks only fill a field that had to be filled."""
    text = "" if value is None else str(value).strip()
    return text if any(ch.isalnum() for ch in text) else None


def number(value):
    """A bound as the source has it: 5.0 is 5."""
    return None if value is None else format(float(value), "g") if abs(float(value)) < 1e6 else str(value)


def local_day(value, zone):
    """The former system kept midnight of the hospital as a UTC moment: 23:00 of the day before is the day after in the hospital's zone."""
    if not value:
        return None
    moment = datetime.datetime.fromisoformat(str(value)[:19])
    if moment.time() == datetime.time(0):
        return moment.date()
    return moment.replace(tzinfo=datetime.timezone.utc).astimezone(zoneinfo.ZoneInfo(zone)).date()


def digest(*parts):
    """LabKernel.digest: the parts joined by the unit separator."""
    return hashlib.sha256("\x1f".join(parts).encode()).hexdigest()


class Source:
    def __init__(self, path):
        self.db = sqlite3.connect(pathlib.Path(path).resolve().as_uri() + "?mode=ro", uri=True)
        self.db.row_factory = sqlite3.Row

    def row(self, table, source_id):
        found = self.db.execute('SELECT * FROM "%s" WHERE id=?' % table.replace('"', ""), (source_id,)).fetchall()
        if len(found) != 1:
            raise SystemExit("%s %s: %d rows" % (table, source_id, len(found)))
        return {k: found[0][k] for k in found[0].keys() if not SECRET.search(k)}


HR_HEAD = """\\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('medicuria.cell',{cell},true),set_config('medicuria.facility',{facility},true);
-- Db.audit of the HR service: the audit event and its outbox event, once.
CREATE FUNCTION pg_temp.hr_audit(p_event uuid,p_type text,p_id uuid,p_action text,p_from text,p_to text,p_version bigint,p_details text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO medicuria_hr.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest)
 VALUES(p_event,{cell},{facility},p_type,p_id,p_action,p_from,p_to,p_version,{actor},p_event,p_details::jsonb,encode(sha256(convert_to(p_type||p_id||p_action||p_version||p_details,'UTF8')),'hex'));
 INSERT INTO medicuria_hr.outbox(event_id,cell_id,facility_id,event_type,aggregate_id,payload)
 VALUES(p_event,{cell},{facility},'m24.'||lower(p_type)||'.'||lower(p_action),p_id,jsonb_build_object('aggregateId',p_id,'type',p_type,'action',p_action,'status',p_to,'version',p_version));
END $$;
-- The next staff ID, as StaffService.nextStaffId and StaffIds.format make it: the letters, the hospital's counter, a Damm check digit.
CREATE FUNCTION pg_temp.hr_staff_id(p_letters text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n integer; d text; c integer:=0; i integer; t text[]:=ARRAY['0317598642','7092154863','4206871359','1750983426','6123045978','3674209581','5869720134','8945362017','9438617205','2581436790'];
BEGIN
 INSERT INTO medicuria_hr.staff_id_counters(cell_id) VALUES({cell}) ON CONFLICT DO NOTHING;
 UPDATE medicuria_hr.staff_id_counters SET last_value=GREATEST(last_value+1,1001) WHERE cell_id={cell} RETURNING last_value INTO n;
 d:=lpad(n::text,6,'0');
 FOR i IN 1..6 LOOP c:=substr(t[c+1],substr(d,i,1)::integer+1,1)::integer; END LOOP;
 RETURN p_letters||'-'||d||'-'||c;
END $$;
"""


def hr(source, plan):
    scope = {k: lit(plan[k]) + "::uuid" if k == "actor" else lit(plan[k]) for k in ("cell", "facility", "actor")}
    out = [HR_HEAD.format(**scope)]
    table = plan["columns"]["department"]["table"]
    for d in plan.get("departments", []):
        source.row(table, d["source_id"])
        key = uid("department", d["source_id"])
        out.append("""DO $do$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.departments WHERE facility_id={f} AND (id='{id}' OR code={code})) THEN RETURN; END IF;
 INSERT INTO medicuria_hr.departments(id,cell_id,facility_id,code,name,name_fr) VALUES('{id}',{c},{f},{code},{name},{fr});
 PERFORM pg_temp.hr_audit('{ev}','DEPARTMENT','{id}','CREATE',NULL,'ACTIVE',1,{det});
END $do$;""".format(c=scope["cell"], f=scope["facility"], id=key, code=lit(d["code"]), name=lit(d["name"]), fr=lit(d.get("name_fr")),
                    ev=uid("department", d["source_id"], "create"), det=lit(json.dumps({"code": d["code"]}, separators=(",", ":")))))
    c = plan["columns"].get("staff", {})
    for s in plan.get("staff", []):
        r = source.row(c["table"], s["source_id"])
        get = lambda k: written(r.get(c[k])) if c.get(k) else None
        key, started = uid("staff", s["source_id"]), str(r[c["created"]])[:10]
        given = " ".join(x for x in (get("given"), get("middle")) if x)
        note = json.dumps({"note": "%s %s. Record created %s: this is not the hiring date. Former department %s, job %s." % (
            plan["source_label"], s["source_id"], started, get("department"), get("job")), "on": key}, ensure_ascii=False)
        sex = {"M": "MALE", "F": "FEMALE"}.get((get("sex") or "").upper()[:1])
        born = local_day(r[c["born"]], plan["time_zone"])
        out.append("""DO $do$ DECLARE dep uuid; pos uuid; sid text; BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.staff WHERE id='{id}') THEN RETURN; END IF;
 SELECT d.id,p.id INTO STRICT dep,pos FROM medicuria_hr.departments d JOIN medicuria_hr.positions p ON p.department_id=d.id WHERE d.facility_id={f} AND d.code={dep} AND p.code={pos};
 sid:=pg_temp.hr_staff_id({letters});
 INSERT INTO medicuria_hr.staff(id,cell_id,facility_id,staff_id,staff_number,given_name,family_name,status,classification,department_id,position_id,hire_date,hire_date_known,last_effective_date,version,created_by)
 VALUES('{id}',{c},{f},sid,sid,{given},{family},'ONBOARDING','STANDARD',dep,pos,'{start}',false,'{start}',1,{a});
 PERFORM pg_temp.hr_audit('{ev}','STAFF','{id}','ONBOARD',NULL,'ONBOARDING',1,'{{"classification":"STANDARD","staffId":"'||sid||'","staffNumber":"'||sid||'"}}');
 INSERT INTO medicuria_hr.staff_identity(cell_id,facility_id,staff_id,sex,birth_date,nationality,id_card,updated_by,version) VALUES({c},{f},'{id}',{sex},{born},{nat},{card},{a},1);
 INSERT INTO medicuria_hr.staff_profiles(cell_id,facility_id,staff_id,personal_phone,personal_email,address_line,emergency_name,emergency_phone,updated_by,version) VALUES({c},{f},'{id}',{phone},{mail},{addr},{en},{ep},{a},1);
 INSERT INTO medicuria_hr.staff_records(id,cell_id,facility_id,kind,staff_id,status,fields,requested_by,version) VALUES('{rec}',{c},{f},'note','{id}','RECORDED',{note}::jsonb,{a},1);
END $do$;""".format(c=scope["cell"], f=scope["facility"], a=scope["actor"], id=key, dep=lit(s["department_code"]), pos=lit(s["position_code"]), letters=lit(s["letters"]),
                    given=lit(given), family=lit(get("family")), start=started, ev=uid("staff", s["source_id"], "onboard"), sex=lit(sex), born=lit(born and str(born)),
                    nat=lit(plan.get("nationalities", {}).get(get("nationality"), get("nationality"))), card=lit(get("card")), phone=lit(get("phone")), mail=lit(get("email")),
                    addr=lit(get("address")), en=lit(get("emergency_name")), ep=lit(get("emergency_phone")), rec=uid("staff", s["source_id"], "note"), note=lit(note)))
    out.append("COMMIT;\n")
    return "\n".join(out)


def birth_dates(source, plan):
    """Birth dates that an earlier load took one day early. Only a file that still carries exactly that day is corrected, as StaffService.editDetails does."""
    scope = {k: lit(plan[k]) + "::uuid" if k == "actor" else lit(plan[k]) for k in ("cell", "facility", "actor")}
    c, rows = plan["columns"]["staff"], []
    for old, staff in sorted(plan["birth_dates"].items(), key=lambda x: int(x[0])):
        value = source.row(c["table"], int(old))[c["born"]]
        right = local_day(value, plan["time_zone"])
        if right and str(right) != str(value)[:10]:
            rows.append("('%s'::uuid,'%s'::uuid,'%s'::uuid,'%s'::date,'%s'::date)" % (staff, uid("staff", old, "birth-date"), uid("staff", old, "birth-date-audit"), str(value)[:10], right))
    if not rows:
        return None
    return HR_HEAD.format(**scope) + """DO $do$ DECLARE r record; v bigint; st text; BEGIN
 FOR r IN SELECT * FROM (VALUES
 {rows}
 ) x(staff,edit,event,was,is_now) LOOP
  PERFORM 1 FROM medicuria_hr.staff_identity WHERE staff_id=r.staff AND birth_date=r.was FOR UPDATE;
  IF NOT FOUND OR EXISTS(SELECT 1 FROM medicuria_hr.staff_detail_edits WHERE id=r.edit) THEN CONTINUE; END IF;
  UPDATE medicuria_hr.staff SET version=version+1,updated_at=clock_timestamp() WHERE id=r.staff RETURNING version,status INTO v,st;
  UPDATE medicuria_hr.staff_identity SET birth_date=r.is_now,updated_by={a},updated_at=clock_timestamp(),version=version+1 WHERE staff_id=r.staff;
  INSERT INTO medicuria_hr.staff_detail_edits(id,cell_id,facility_id,staff_id,edited_by,before,after,staff_version)
  VALUES(r.edit,{c},{f},r.staff,{a},jsonb_build_object('birthDate',r.was),jsonb_build_object('birthDate',r.is_now),v);
  PERFORM pg_temp.hr_audit(r.event,'STAFF',r.staff,'EDIT_DETAILS',st,st,v,'{{"fields":"birthDate"}}');
 END LOOP;
END $do$;
COMMIT;
""".format(rows=",\n ".join(rows), a=scope["actor"], c=scope["cell"], f=scope["facility"])


def clinical(source, plan):
    t, f, a = lit(plan["tenant"]), lit(plan["facility"]), lit(plan["actor"])
    out = ["\\set ON_ERROR_STOP on\nBEGIN;\nSELECT set_config('app.tenant_id',%s,true),set_config('app.facility_id',%s,true),set_config('app.actor_id',%s,true);" % (t, f, a)]
    c = plan["columns"]["range"]
    for r in plan.get("ranges", []):
        row = source.row(c["table"], r["source_id"])
        low, high, sex = number(row[c["low"]]), number(row[c["high"]]), r.get("sex")
        ref = ("%s %s, %s%s" % (plan["range_label"], r["source_id"], str(row[c["form"]]).strip(), (". " + r["note"]) if r.get("note") else ""))[:300]
        null = "null"
        payload = ("Proposal[testCode=%s, analyteCode=%s, unit=%s, reasonCode=null, display=null, terminologySystem=null, terminologyCode=null, specimenTypeCode=null, lowerBound=%s, "
                   "upperBound=%s, timerSeconds=null, escalateToRoleCode=null, sourceRef=%s" % (r["test"], r["analyte"], r["unit"], low or null, high or null, ref))
        payload += (", appliesToSex=%s, ageFromDays=null, ageToDays=null" % sex if sex else "") + "]"
        key, cmd = uid("range", r["source_id"]), uid("range", r["source_id"], "command")
        out.append("""DO $do$ DECLARE n integer; k text:={key}; BEGIN
 IF EXISTS(SELECT 1 FROM lab_config_versions WHERE config_id='{id}') THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM lab_config_versions WHERE config_kind='TEST' AND test_code={test} AND {an}=ANY(required_analytes) AND status='ACTIVE' AND tenant_id={t} AND facility_id={f}) THEN
  RAISE EXCEPTION 'no active test with this result line: % %',{test},{an}; END IF;
 IF EXISTS(SELECT 1 FROM lab_config_versions WHERE config_key=k AND status='ACTIVE' AND lower_bound IS NOT DISTINCT FROM {lo} AND upper_bound IS NOT DISTINCT FROM {hi} AND tenant_id={t} AND facility_id={f}) THEN RETURN; END IF;
 SELECT coalesce(max(version),0)+1 INTO n FROM lab_config_versions WHERE config_key=k AND tenant_id={t} AND facility_id={f};
 INSERT INTO lab_config_versions(tenant_id,facility_id,config_id,command_id,config_kind,test_code,analyte_code,unit,lower_bound,upper_bound,version,source_ref,status,proposed_by,proposed_at,applies_to_sex)
 VALUES({t},{f},'{id}','{cmd}','REFERENCE_INTERVAL',{test},{an},{unit},{lo},{hi},n,{ref},'PROPOSED',{a},transaction_timestamp(),{sex});
 INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload)
 VALUES({t},{f},'{ev}','lab_config','{id}',1,'lab.config.proposed',1,'{cmd}',jsonb_build_object('configId','{id}','configKind','REFERENCE_INTERVAL'));
 INSERT INTO lab_command_audit(tenant_id,facility_id,audit_id,command_id,operation,aggregate_type,aggregate_id,result_id,request_digest,actor_id,authorization_ref)
 VALUES({t},{f},'{au}','{cmd}','lab.config.propose','lab_config','{id}','{id}','{dig}',{a},{auth});
END $do$;""".format(key=lit("REFERENCE_INTERVAL|%s|%s|%s|%s" % (r["test"], r["analyte"], r["unit"], "|%s||" % sex if sex else "")), id=key, cmd=cmd, test=lit(r["test"]), an=lit(r["analyte"]),
                    unit=lit(r["unit"]), lo=low or "NULL", hi=high or "NULL", t=t, f=f, a=a, ref=lit(ref), sex=lit(sex), ev=uid("range", r["source_id"], "event"),
                    au=uid("range", r["source_id"], "audit"), dig=digest("lab.config.propose", "REFERENCE_INTERVAL", payload), auth=lit(plan["import_ref"])))
    out.append("COMMIT;\n")
    return "\n".join(out)


def main(argv):
    if len(argv) != 4:
        raise SystemExit(__doc__)
    source, plan, folder = Source(argv[1]), json.loads(pathlib.Path(argv[2]).read_text("utf-8")), pathlib.Path(argv[3])
    files = {"hr.sql": hr(source, plan), "clinical.sql": clinical(source, plan)}
    if plan.get("birth_dates"):
        files["hr-birth-dates.sql"] = birth_dates(source, plan)
    for name, text in files.items():
        if text:
            (folder / name).write_bytes(text.encode("utf-8"))
            print(name, hashlib.sha256(text.encode("utf-8")).hexdigest())


if __name__ == "__main__":
    main(sys.argv)
