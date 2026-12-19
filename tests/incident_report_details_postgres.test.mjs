/** V920 incident report details on a real disposable PostgreSQL (pattern of m12_imaging_workflow_rules_postgres.test.mjs): the 8 drawn
 *  fields are stored and read back on the append-only row, their length limits are enforced by the database, FORCE RLS keeps another
 *  facility out, and the runtime role still cannot UPDATE or DELETE a report. incident_reports is reduced to the columns this test needs
 *  (the full chain runs in the clinical-core migration job). */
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
const tag=randomUUID().replaceAll("-","").slice(0,10);
const schema="inc_v920_"+tag,role="inc_v920_rt_"+tag;
const v920=readFileSync(new URL("../services/clinical-core/db/migration/V920__incident_drawn_report_details.sql",import.meta.url),"utf8");
const t=randomUUID(),f=randomUUID(),f2=randomUUID(),actor=randomUUID();
const S=`SET search_path=${schema};`;
const AS=(tenant,facility)=>`${S}SET ROLE ${role};SELECT set_config('app.tenant_id','${tenant}',false),set_config('app.facility_id','${facility}',false);`;
const DETAILS="affected_person,sequence_of_events,injury_after,vitals_after,examined_by,who_was_told,contributing_factors,prevention";

test("setup: reduced incident_reports with FORCE RLS and insert-only runtime grants, then V920",()=>{
 run(`CREATE SCHEMA ${schema};${S}
 CREATE ROLE ${role} NOLOGIN;
 CREATE TABLE incident_reports(tenant_id uuid NOT NULL,facility_id uuid NOT NULL,incident_id uuid PRIMARY KEY,command_id uuid NOT NULL UNIQUE,
  category text NOT NULL,severity text NOT NULL,description varchar(1000) NOT NULL,reported_by uuid NOT NULL,reported_at timestamptz NOT NULL DEFAULT now(),
  why_it_happened varchar(1000));
 ALTER TABLE incident_reports ENABLE ROW LEVEL SECURITY;ALTER TABLE incident_reports FORCE ROW LEVEL SECURITY;
 CREATE POLICY incident_scope ON incident_reports USING (tenant_id=current_setting('app.tenant_id',true)::uuid AND facility_id=current_setting('app.facility_id',true)::uuid)
  WITH CHECK (tenant_id=current_setting('app.tenant_id',true)::uuid AND facility_id=current_setting('app.facility_id',true)::uuid);
 GRANT USAGE ON SCHEMA ${schema} TO ${role};GRANT SELECT,INSERT ON incident_reports TO ${role};
 INSERT INTO incident_reports(tenant_id,facility_id,incident_id,command_id,category,severity,description,reported_by)
  VALUES('${t}','${f}',gen_random_uuid(),gen_random_uuid(),'PATIENT_FALL','MINOR','A report written before V920','${actor}');`);
 run(S+v920);
 assert.equal(run(`${S}SELECT relforcerowsecurity FROM pg_class WHERE oid='incident_reports'::regclass`),"t");
 assert.equal(run(`${S}SELECT count(*) FROM information_schema.columns WHERE table_schema='${schema}' AND table_name='incident_reports' AND column_name = ANY(string_to_array('${DETAILS}',','))`),"8");
});

test("a report written before V920 reads every detail as not recorded",()=>{
 assert.equal(run(`${S}SELECT count(*) FROM incident_reports WHERE coalesce(${DETAILS.split(",").join(",")}) IS NULL`),"1");
});

test("the runtime role stores and reads back the 8 details in its own facility; another facility sees nothing",()=>{
 const id=randomUUID();
 run(`${AS(t,f)}INSERT INTO incident_reports(tenant_id,facility_id,incident_id,command_id,category,severity,description,reported_by,${DETAILS})
  VALUES('${t}','${f}','${id}',gen_random_uuid(),'PATIENT_FALL','MINOR','Patient slipped near bed 4','${actor}',
  'Patient in bed 4','Got up alone; slipped; found by nurse','Bruise on the left arm','BP 120/80, pulse 84','Dr. Mensah','Doctor and family','Wet floor','Floor sign and help to stand');`);
 assert.equal(run(`${AS(t,f)}SELECT concat_ws('|',${DETAILS}) FROM incident_reports WHERE incident_id='${id}'`),
  "Patient in bed 4|Got up alone; slipped; found by nurse|Bruise on the left arm|BP 120/80, pulse 84|Dr. Mensah|Doctor and family|Wet floor|Floor sign and help to stand");
 assert.equal(run(`${AS(t,f2)}SELECT count(*) FROM incident_reports WHERE incident_id='${id}'`),"0");
 // append-only: no UPDATE or DELETE grant on the runtime role
 assert.match(run(`${AS(t,f)}UPDATE incident_reports SET prevention='changed' WHERE incident_id='${id}'`,{fail:true}),/permission denied/);
 assert.match(run(`${AS(t,f)}DELETE FROM incident_reports WHERE incident_id='${id}'`,{fail:true}),/permission denied/);
 // a row for another facility is refused by the policy
 assert.match(run(`${AS(t,f)}INSERT INTO incident_reports(tenant_id,facility_id,incident_id,command_id,category,severity,description,reported_by)
  VALUES('${t}','${f2}',gen_random_uuid(),gen_random_uuid(),'OTHER','NO_HARM','Not my facility at all','${actor}')`,{fail:true}),/row-level security/);
});

test("the database enforces the contract lengths",()=>{
 assert.match(run(`${AS(t,f)}INSERT INTO incident_reports(tenant_id,facility_id,incident_id,command_id,category,severity,description,reported_by,vitals_after)
  VALUES('${t}','${f}',gen_random_uuid(),gen_random_uuid(),'OTHER','NO_HARM','Too long vital signs','${actor}',repeat('x',501))`,{fail:true}),/too long/);
 assert.match(run(`${AS(t,f)}INSERT INTO incident_reports(tenant_id,facility_id,incident_id,command_id,category,severity,description,reported_by,sequence_of_events)
  VALUES('${t}','${f}',gen_random_uuid(),gen_random_uuid(),'OTHER','NO_HARM','Too long order of events','${actor}',repeat('x',2001))`,{fail:true}),/too long/);
});

test("cleanup",()=>{run(`DROP SCHEMA ${schema} CASCADE;DROP ROLE ${role};`);});
