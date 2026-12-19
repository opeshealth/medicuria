/** V870 M12 workflow rules on a real disposable PostgreSQL: defaults on old rows, append-only versions, FORCE RLS kept, and the
 *  database refusal of a non-recipient acknowledgement when "only the ordering doctor may acknowledge" is on. The V509 tables are
 *  reduced to the columns V870 touches (the full chain runs in the clinical-core migration job). */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const env={...process.env,PGHOST:process.env.PGHOST||"127.0.0.1",PGPORT:process.env.PGPORT||"5432",PGUSER:process.env.PGUSER||"postgres",
 PGPASSWORD:process.env.PGPASSWORD||"test-only-never-use-production",PGDATABASE:process.env.PGDATABASE||"medicuria_oidc_test"};
const run=(sql,{fail=false}={})=>{
 const o=spawnSync(process.env.PSQL_BIN||"psql",["-X","-A","-t","-q","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8",env,timeout:30000});
 if(fail){assert.notEqual(o.status,0,"must fail: "+sql);return o.stderr;}
 assert.equal(o.status,0,(o.stderr||o.error?.message)+"\n"+sql);
 return o.stdout.split(String.fromCharCode(13)).join("").trim().split("\n").pop();
};
const schema="m12_v870_"+randomUUID().replaceAll("-","").slice(0,10);
const v870=readFileSync(new URL("../services/clinical-core/db/migration/V870__m12_imaging_workflow_rules.sql",import.meta.url),"utf8");
const t=randomUUID(),f=randomUUID(),doctor=randomUUID(),other=randomUUID();
const S=`SET search_path=${schema};`;
const settings=(v,only)=>`${S}INSERT INTO imaging_settings (tenant_id,facility_id,version,command_id,ack_minutes,vetting_required,reason_code,changed_by,changed_at${only===undefined?"":",only_ordering_doctor_acknowledges"})
 VALUES ('${t}','${f}',${v},gen_random_uuid(),30,false,'TEST_CHANGE','${other}',now()${only===undefined?"":","+only});`;

test("setup: reduced V509 tables, then V870",()=>{
 run(`CREATE SCHEMA ${schema};${S}
 CREATE TABLE hospital_facilities(tenant_id uuid,facility_id uuid,PRIMARY KEY(tenant_id,facility_id));
 CREATE TABLE imaging_settings(tenant_id uuid NOT NULL,facility_id uuid NOT NULL,version bigint NOT NULL,command_id uuid NOT NULL,ack_minutes integer NOT NULL,
  escalate_to_role_code text,vetting_required boolean NOT NULL,reason_code text NOT NULL,changed_by uuid NOT NULL,changed_at timestamptz NOT NULL,PRIMARY KEY(tenant_id,facility_id,version),
  FOREIGN KEY(tenant_id,facility_id) REFERENCES hospital_facilities(tenant_id,facility_id));
 ALTER TABLE imaging_settings ENABLE ROW LEVEL SECURITY;ALTER TABLE imaging_settings FORCE ROW LEVEL SECURITY;
 CREATE TABLE imaging_critical_alerts(tenant_id uuid,facility_id uuid,alert_id uuid PRIMARY KEY,recipient_id uuid,status text,acknowledged_by uuid);
 INSERT INTO hospital_facilities VALUES('${t}','${f}');`);
 run(settings(1));            // a row written before V870
 run(S+v870);
 assert.equal(run(`${S}SELECT relforcerowsecurity FROM pg_class WHERE oid='imaging_settings'::regclass`),"t");
});

test("an old row takes the catalogue defaults; the functions read the version in force",()=>{
 assert.equal(run(`${S}SELECT concat_ws('|',risky_screening_second_person,only_ordering_doctor_acknowledges,payment_before_scan,sonographer_preliminary_reports) FROM imaging_settings WHERE version=1`),"true|false|false|true");
 assert.equal(run(`${S}SELECT imaging_only_ordering_doctor_acknowledges('${t}','${f}')`),"f");
 assert.equal(run(`${S}SELECT imaging_payment_before_scan('${t}','${f}')`),"f");
 assert.equal(run(`${S}SELECT imaging_only_ordering_doctor_acknowledges(gen_random_uuid(),gen_random_uuid())`),"f");
});

test("setting off: an escalated verifier may acknowledge; setting on: only the recipient, the database refuses anyone else",()=>{
 const a1=randomUUID(),a2=randomUUID(),a3=randomUUID();
 run(`${S}INSERT INTO imaging_critical_alerts VALUES('${t}','${f}','${a1}','${doctor}','OPEN',NULL),('${t}','${f}','${a2}','${doctor}','OPEN',NULL),('${t}','${f}','${a3}','${doctor}','OPEN',NULL);`);
 run(`${S}UPDATE imaging_critical_alerts SET status='ACKNOWLEDGED',acknowledged_by='${other}' WHERE alert_id='${a1}'`);
 run(settings(2,true));
 assert.equal(run(`${S}SELECT imaging_only_ordering_doctor_acknowledges('${t}','${f}')`),"t");
 assert.match(run(`${S}UPDATE imaging_critical_alerts SET status='ACKNOWLEDGED',acknowledged_by='${other}' WHERE alert_id='${a2}'`,{fail:true}),/only the ordering doctor/);
 run(`${S}UPDATE imaging_critical_alerts SET status='ACKNOWLEDGED',acknowledged_by='${doctor}' WHERE alert_id='${a3}'`);
 assert.equal(run(`${S}SELECT count(*) FROM imaging_critical_alerts WHERE status='ACKNOWLEDGED'`),"2");
});

test("V871: screening second person and payment before the scan are read from the setting in force",()=>{
 const v871=readFileSync(new URL("../services/clinical-core/db/migration/V871__m12_workflow_rules_enforced.sql",import.meta.url),"utf8");
 run(`${S}CREATE TABLE imaging_requests(tenant_id uuid,facility_id uuid,request_id uuid PRIMARY KEY,requester_id uuid,screening_state text,cancelled_at timestamptz,priority text,arrived_at timestamptz);
  CREATE TABLE imaging_screening_reviews(tenant_id uuid,facility_id uuid,request_id uuid,reviewer_id uuid);
  CREATE FUNCTION imaging_screening_reviews_guard() RETURNS trigger LANGUAGE plpgsql AS $g$BEGIN RETURN NEW; END$g$;
  CREATE TRIGGER imaging_screening_reviews_guard BEFORE INSERT ON imaging_screening_reviews FOR EACH ROW EXECUTE FUNCTION imaging_screening_reviews_guard();`);
 run(S+v871);
 const r1=randomUUID(),r2=randomUUID(),r3=randomUUID(),r4=randomUUID();
 run(`${S}INSERT INTO imaging_requests VALUES('${t}','${f}','${r1}','${doctor}','PENDING_REVIEW',NULL,'ROUTINE',NULL)`);
 // default on: the requester may not review
 assert.match(run(`${S}INSERT INTO imaging_screening_reviews VALUES('${t}','${f}','${r1}','${doctor}')`,{fail:true}),/separation of duties/);
 run(`${S}INSERT INTO imaging_screening_reviews VALUES('${t}','${f}','${r1}','${other}')`);
 // payment before the scan off (version 2 row from the earlier test keeps the default false): arrival is free
 run(`${S}INSERT INTO imaging_requests VALUES('${t}','${f}','${r2}','${doctor}','CLEARED',NULL,'ROUTINE',NULL),('${t}','${f}','${r3}','${doctor}','CLEARED',NULL,'STAT',NULL),('${t}','${f}','${r4}','${doctor}','CLEARED',NULL,'ROUTINE',NULL)`);
 run(`${S}UPDATE imaging_requests SET arrived_at=now() WHERE request_id='${r2}'`);
 run(`${S}INSERT INTO imaging_settings (tenant_id,facility_id,version,command_id,ack_minutes,vetting_required,reason_code,changed_by,changed_at,payment_before_scan,risky_screening_second_person)
  VALUES ('${t}','${f}',3,gen_random_uuid(),30,false,'TEST_CHANGE','${other}',now(),true,false)`);
 assert.match(run(`${S}UPDATE imaging_requests SET arrived_at=now() WHERE request_id='${r4}'`,{fail:true}),/payment before the scan/);
 run(`${S}UPDATE imaging_requests SET arrived_at=now() WHERE request_id='${r3}'`); // STAT never waits for payment
 run(`${S}UPDATE imaging_requests SET arrived_at=now(),payment_receipt_ref='RC-0001' WHERE request_id='${r4}'`);
 assert.match(run(`${S}UPDATE imaging_requests SET payment_receipt_ref='RC-0002' WHERE request_id='${r4}'`,{fail:true}),/never changed/);
 // setting off: the requester may review (an administrator's audited choice)
 run(`${S}UPDATE imaging_requests SET screening_state='PENDING_REVIEW' WHERE request_id='${r2}'`);
 run(`${S}INSERT INTO imaging_screening_reviews VALUES('${t}','${f}','${r2}','${doctor}')`);
});

test("cleanup",()=>{run(`DROP SCHEMA ${schema} CASCADE`);});
