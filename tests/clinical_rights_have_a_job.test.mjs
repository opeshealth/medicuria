// Every right the clinical service asks for is held by at least one job of the hospital, or is written below with the reason why no person holds it.
// A route whose right nobody holds looks finished and refuses everyone. The rights are read from the Java source; the jobs from the catalogues that
// make the job accounts (init/secrets.sh, pilot-roles.catalog, retired-grants.catalog, job-accounts.catalog), which init/job-access.sh turns into jobs.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");
const lines=p=>read("deploy/synthetic/init/"+p).split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));

/** Texts of the same shape that are not rights of a person in this service. */
const NOT_A_RIGHT=[
 [/::/,"a database cast"],
 [/^(alert|system|urn|role):/,"a message address, a reserved note key or an identifier"],
 [/^(m\d\d|programmes):/,"a right of another service, held by the service account that calls it"]];

/** Rights no job holds, each with its reason. Take a line out when a job receives the right: the last test asks for it. */
const NO_JOB=JSON.parse(read("tests/fixtures/clinical-rights-without-a-job.json"));

function required(){
 const base="services/clinical-core/src/main/java/org/medicuria/",found=new Map();
 const add=(right,file)=>{if(!NOT_A_RIGHT.some(([shape])=>shape.test(right)))found.set(right,(found.get(right)??new Set()).add(file));};
 for(const f of readdirSync(new URL(base,root),{recursive:true})){
  const file=String(f).replaceAll("\\","/");
  if(!file.endsWith(".java")||file.startsWith("testdeployment/"))continue;
  const source=read(base+file).replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,"");
  for(const [,right] of source.matchAll(/"([a-z][a-z0-9_-]*:[a-z0-9_:-]*[a-z0-9])"/g))add(right,file);
  // The older rights of the record use dots, as its operations do: only a text given to a rights check, or named as one, is a right.
  const asked=[...source.matchAll(/\b(?:need|require|contains|any)\(((?:[^()]|\([^()]*\))*)\)/g)].map(m=>m[1]).concat(source.match(/^.*\b(?:capability|CAPABILITY|READ|WRITE)\b\s*=.*$/gm)??[]);
  for(const text of asked)for(const [,right] of text.matchAll(/"((?:encounter|note|observation)\.[a-z._]*[a-z])"/g))add(right,file);
 }
 return found;
}
function held(){
 const seed=read("deploy/synthetic/init/secrets.sh"),keys={},rights=new Map(),give=(key,list)=>rights.set(key,new Set([...(rights.get(key)??[]),...list.filter(Boolean)]));
 for(const [,key,name] of seed.matchAll(/^([a-z0-9]+)\|[^|\n]*\|\$([A-Z0-9_]+)\|/gm))keys[name]=key;
 for(const [,name,key] of seed.matchAll(/^\s*([A-Z][A-Z0-9_]*)=\$\(grep '\^([a-z0-9]+)\|'/gm))keys[name]??=key;
 const grant=(name,list)=>{assert.ok(keys[name],"the grant of $"+name+" belongs to a persona");give(keys[name],list);};
 for(const [,name,list] of seed.matchAll(/^grant\.\d+\.actor=\$([A-Z0-9_]+)\n(?:grant\.\d+\.(?:tenant|facility)=.*\n)*grant\.\d+\.capabilities=(.*)$/gm))grant(name,list.split(","));
 const table=seed.slice(seed.indexOf("done <<EOF3"),seed.indexOf("\nEOF3\n",seed.indexOf("done <<EOF3")));
 for(const [,name,list] of table.matchAll(/^\$([A-Z0-9_]+)\|P?\|(.*)$/gm))grant(name,[...list.split(","),"patient:read","patient:view","facility:view"]);
 for(const [key,audience,,list] of lines("pilot-roles.catalog"))if(audience==="clinical")give(key,list.split(","));
 for(const [key,audience,right] of lines("retired-grants.catalog"))if(audience==="clinical")rights.get(key)?.delete(right);
 const jobs=new Map();
 for(const [job,,members] of lines("job-accounts.catalog"))jobs.set(job,members.split(/[,;]/).filter(Boolean));
 const of=(key,seen=new Set())=>{if(seen.has(key))return [];seen.add(key);return jobs.has(key)?jobs.get(key).flatMap(m=>of(m,seen)):[...(rights.get(key)??[])];};
 return new Map([...jobs.keys()].map(job=>[job,new Set(of(job))]));
}
const needs=required(),jobs=held(),has=right=>[...jobs.values()].some(r=>r.has(right));

test("the reader finds the rights and the jobs",()=>{
 for(const right of ["observation:alert_act","encounter.worklist","lab:verify","triage:queue"])assert.ok(needs.has(right),right);
 assert.ok(needs.size>150&&jobs.size>30,`${needs.size} rights, ${jobs.size} jobs`);
 assert.ok(jobs.get("jobspecialistdoctor").has("encounter.write"),"a job inside a job");
});
test("every right the clinical service asks for is held by a job, or written down with a reason",()=>{
 const missing=[...needs].filter(([right])=>!has(right)&&!(right in NO_JOB)).map(([right,files])=>`${right} (${[...files].join(", ")})`).sort();
 assert.deepEqual(missing,[],"give the right to a job, or write the reason in tests/fixtures/clinical-rights-without-a-job.json");
});
test("the written list holds only rights that are asked for and that no job holds",()=>{
 for(const [right,reason] of Object.entries(NO_JOB)){
  assert.ok(needs.has(right),right+" is no longer asked for");assert.ok(!has(right),right+" is held by a job now");
  assert.ok(typeof reason==="string"&&reason.length>30,right+" has a reason");
 }
});
test("a critical alert of the ward can be answered, passed on and set up by the jobs that do so",()=>{
 const answer=["observation:alert_read","observation:alert_acknowledge","observation:alert_act"];
 for(const job of ["jobdoctor","jobspecialistdoctor","jobnurse","jobwardmanager"])for(const right of answer)assert.ok(jobs.get(job).has(right),job+" "+right);
 for(const job of ["jobnurse","jobwardmanager"])assert.ok(jobs.get(job).has("observation:alert_escalate"),job);
 assert.deepEqual([...jobs].filter(([,r])=>r.has("observation:settings_manage")).map(([job])=>job).sort(),["jobhospitaldirector","jobitadministrator"]);
 // Live jobs an administrator edited receive the same rights from the identity file.
 const sql=read("services/identity/db/job_roles_added_rights_v1.sql");
 for(const [job,rights] of [["JOB_DOCTOR",answer.slice(1)],["JOB_SPECIALIST_DOCTOR",answer.slice(1)],["JOB_NURSE",[...answer.slice(1),"observation:alert_escalate"]],["JOB_WARD_MANAGER",[...answer.slice(1),"observation:alert_escalate"]],["JOB_IT_ADMINISTRATOR",["observation:settings_manage"]]]){
  const row=sql.match(new RegExp(`\\('${job}',ARRAY\\[([^\\]]*)\\]`))?.[1]??"";
  for(const right of rights)assert.ok(row.includes(`'${right}'`),job+" "+right);
 }
});
test("ward entries and held-back readings: who enters, who decides",()=>{
 const with_=right=>[...jobs].filter(([,r])=>r.has(right)).map(([job])=>job).sort();
 assert.deepEqual(with_("nursing_task:write"),["jobnurse","jobwardmanager"]);
 assert.deepEqual(with_("observation:quarantine_resolve"),["jobdoctor","jobspecialistdoctor","jobwardmanager"]);
 for(const right of ["observation:quarantine_read","observation:quarantine_reenter"])assert.deepEqual(with_(right),["jobdoctor","jobnurse","jobspecialistdoctor","jobwardmanager"]);
 // Somebody else decides on a reading that was held back. Since 27 December 2026 this second person is a setting (owner's order), which ships on.
 const rule=JSON.parse(read("registers/facility-settings.d/care-second-person.json")).find(s=>s.key==="workflowRules.observation.held_second_person");
 const rules=read("services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java"),change=read("services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRules.java");
 const sql=read("services/clinical-core/db/migration/V1590__m01_m06_m12_the_last_second_person_checks_are_settings.sql");
 assert.equal(rule.default,true);assert.match(rules,/OBSERVATION_HELD_SECOND_PERSON\("observation\.held_second_person",true\)/);assert.match(sql,/'observation\.held_second_person', true/);
 // While it is on, one's own decision is refused by the service and by the database, which takes the rule from the setting and never from the sender.
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/observation/ObservationGovernanceJdbc.java"),/if\(by\.equals\(a\.actorId\(\)\)&&WorkflowRules\.on\(c,a,WorkflowRule\.OBSERVATION_HELD_SECOND_PERSON\)\)throw new Refused\("maker_checker"\)/);
 assert.match(sql,/CHECK \(resolved_by IS NULL OR resolved_by <> quarantined_by OR single_person_allowed\)/);
 assert.match(sql,/NEW\.single_person_allowed := NOT clinical_workflow_rule_on\(NEW\.tenant_id, NEW\.facility_id, 'observation\.held_second_person'\)/);
 // Switching it off takes a reason and, as shipped, another person: in the service and in the database.
 assert.match(rules,/SETTINGS_SWITCH_OFF_SECOND_PERSON\("settings\.switch_off_second_person",true\)/);
 assert.ok(new RegExp(rules.match(/PROTECTED=(?:java\.util\.regex\.)?Pattern\.compile\("([^\n]*?)"\)/)[1].replaceAll("\\\\","\\")).test("observation.held_second_person"),"a protected rule");
 assert.match(change,/enabled==rule\.looseValue\(\)&&onNow!=enabled&&needsSecond\(/);assert.match(change,/return a\.actorId\(\)\.equals\(r\.getObject\(1,UUID\.class\)\);/,"the same person again still waits");
 assert.match(sql,/reason_code text NOT NULL/);assert.match(sql,/q\.requested_by <> NEW\.changed_by;\n  IF NEW\.asked_by IS NULL THEN RAISE EXCEPTION 'switching off % needs a second person'/);
});
