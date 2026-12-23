// What a patient chooses on the portal must reach the chart and the SMS sender: the service clients, their single right each, the relay's settings
// and its database login are made by the installation itself, on a new stack and on a running hospital.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const root=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8").replaceAll("\r\n","\n");
const sh=process.platform==="win32"?["C:/Program Files/Git/bin/bash.exe","C:/Program Files/Git/usr/bin/sh.exe"].find(existsSync)??"sh":"sh";
// Git Bash on Windows has no kernel uuid file; the containers do.
const uuid=String.raw`od -An -N16 -tx1 /dev/urandom | tr -d ' \n' | sed 's/^\(.\{8\}\)\(.\{4\}\).\(.\{3\}\).\(.\{3\}\)/\1-\2-4\3-8\4-/'`;
const script=read("deploy/synthetic/init/round3-links.sh").replace("cat /proc/sys/kernel/random/uuid",existsSync("/proc/sys/kernel/random/uuid")?"cat /proc/sys/kernel/random/uuid":()=>uuid),compose=read("deploy/synthetic/compose.e2e.yaml");
const CELL="11111111-1111-4111-8111-111111111111",FAC="22222222-2222-4222-8222-222222222222",TENANT="33333333-3333-4333-8333-333333333333";
const CHART="medicuria-synthetic-m18-chart-choices",SMS="medicuria-synthetic-m18-sms-choices";
const setting=name=>new RegExp("MEDICURIA_PORTAL_"+name+": (.+)").exec(compose)?.[1].trim();

function installation(work){
 const dir=mkdtempSync(join(tmpdir(),"portal-relay-"));
 try{
  for(const d of ["issuer","clinical-core","db","seed"])mkdirSync(join(dir,d));
  writeFileSync(join(dir,"issuer/service_clients"),`medicuria-synthetic-m11-alerts|x|medicuria-synthetic-operations|${CELL}|${FAC}|m37:create|a\n`);
  writeFileSync(join(dir,"issuer/personas.txt"),"clinician|Doctor|s\n");
  // No newline at the end: an addition must not run into the last line.
  writeFileSync(join(dir,"clinical-core/roster.txt"),`schema=medicuria.synthetic-roster.v1\nsynthetic=true\ngrant.1.tenant=${TENANT}\ngrant.1.actor=b\ngrant.9.actor=c\ngrant.12.actor=d`);
  writeFileSync(join(dir,"db/helper_roles"),"medicuria_outbox_dispatcher pw1");
  const run=()=>{const r=spawnSync(sh,["-s","--",dir.replaceAll("\\","/")],{input:script,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout+r.stderr;};
  work(Object.assign(p=>readFileSync(join(dir,p),"utf8"),{write:(p,text)=>writeFileSync(join(dir,p),text)}),run);
 }finally{rmSync(dir,{recursive:true,force:true});}
}

test("one principal per receiver, each with one right, known to its receiver; a second run changes nothing",()=>installation((file,run)=>{
 const printed=run(),lines=file("issuer/service_clients").split("\n");
 const client=id=>{const found=lines.filter(l=>l.startsWith(id+"|"));assert.equal(found.length,1,id);return found[0].split("|");};
 const chart=client(CHART),sms=client(SMS);
 for(const c of [chart,sms])assert.match(c[6],/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
 assert.deepEqual(chart.slice(2,6),["medicuria-synthetic-clinical",CELL,FAC,"portal.consent.feed"]);
 assert.equal(chart[7],TENANT,"clinical-core reads a tenant");
 assert.deepEqual(sms.slice(2,6),["medicuria-synthetic-operations",CELL,FAC,"m37:consent_feed"]);
 assert.equal(file("portal-core/chart_choices_client_secret"),chart[1]);assert.equal(file("portal-core/sms_choices_client_secret"),sms[1]);
 assert.notEqual(chart[1],sms[1]);
 const roster=file("clinical-core/roster.txt");
 assert.ok(roster.includes("grant.12.actor=d\n"),"the last line stays whole");
 assert.ok(roster.includes(`grant.13.actor=${chart[6]}\ngrant.13.tenant=${TENANT}\ngrant.13.facility=${FAC}\ngrant.13.capabilities=portal.consent.feed\ngrant.13.patients=\n`),"no patient and no other right");
 assert.ok(file("seed/ops_grants.txt").split("\n").includes(`${sms[6]}|m37:consent_feed`));
 const login=/^medicuria_portal_dispatcher ([0-9a-f]{48})$/m.exec(file("db/helper_roles"));
 assert.ok(login&&file("db/helper_roles").startsWith("medicuria_outbox_dispatcher pw1\n"));
 assert.equal(file("portal-core/dispatcher_password"),login[1]);
 for(const secret of [chart[1],sms[1],login[1]])assert.ok(!printed.includes(secret),"no secret is printed");
 const kept=["issuer/service_clients","clinical-core/roster.txt","seed/ops_grants.txt","db/helper_roles","portal-core/dispatcher_password","portal-core/chart_choices_client_secret"];
 const before=kept.map(file);run();
 assert.deepEqual(kept.map(file),before);
}));
test("the relay's settings name the same clients, services and files, in one order",()=>{
 const list=name=>setting("EVENT_RELAY_"+name).split(",");
 assert.deepEqual(list("CLIENT_IDS"),[CHART,SMS]);
 assert.deepEqual(list("AUDIENCES"),["medicuria-synthetic-clinical","medicuria-synthetic-operations"]);
 assert.deepEqual(list("CLIENT_SECRET_FILES"),["/run/medicuria/chart_choices_client_secret","/run/medicuria/sms_choices_client_secret"]);
 const [chart,sms]=list("TARGETS").map(u=>new URL(u));
 assert.ok(read("services/clinical-core/src/main/java/org/medicuria/consent/PortalConsentEventsHttpHandler.java").includes(`PATH="${chart.pathname}"`));
 assert.ok(read("services/operations-core/src/main/java/org/medicuria/operations/PortalConsentFeedApi.java").includes(`@RequestMapping("${sms.pathname}")`));
 for(const u of [chart,sms])assert.match(compose,new RegExp("aliases: \\[[^\\]]*"+u.hostname.replaceAll(".","\\.")));
 assert.equal(setting("DISPATCHER_USER"),"medicuria_portal_dispatcher");
 assert.equal(setting("DISPATCHER_PASSWORD_FILE"),"/run/medicuria/dispatcher_password");
});
test("a merged patient record is told to the programmes service, by a principal with that right only",()=>installation((file,run)=>{
 run();const id="medicuria-synthetic-m01-programmes",c=file("issuer/service_clients").split("\n").filter(l=>l.startsWith(id+"|"));
 assert.equal(c.length,1);const f=c[0].split("|");
 assert.deepEqual(f.slice(2,6),["medicuria-synthetic-programmes",CELL,FAC,"programmes:outbox:command"]);
 assert.equal(file("clinical-core/m01_programmes_client_secret"),f[1]);
 assert.ok(file("clinical-core/service.env").includes(`export MEDICURIA_M01_PROGRAMMES_SERVICE_ACTOR_ID='${f[6]}'\n`));
 const relay=read("services/clinical-core/src/main/java/org/medicuria/registration/PatientOhnMergeRelay.java"),env=n=>new RegExp("MEDICURIA_M01_PROGRAMMES_"+n+": (.+)").exec(compose)?.[1].trim();
 assert.ok(relay.includes('PERMISSIONS=Set.of("programmes:outbox:command")'),"the relay refuses a token with any other right");
 assert.deepEqual([env("CLIENT_ID"),env("AUDIENCE"),env("CLIENT_SECRET_FILE"),env("SYNTHETIC")],[id,"medicuria-synthetic-programmes","/run/medicuria/m01_programmes_client_secret",'"true"']);
 assert.match(compose,new RegExp("aliases: \\[[^\\]]*"+new URL(env("ORIGIN")).hostname.replaceAll(".","\\.")));
}));
test("a refused prescription is told to its prescriber, by a principal that may only report a refusal",()=>installation((file,run)=>{
 const printed=run(),id="medicuria-synthetic-m13-refusals",c=file("issuer/service_clients").split("\n").filter(l=>l.startsWith(id+"|"));
 assert.equal(c.length,1);const f=c[0].split("|");
 assert.deepEqual(f.slice(2,6),["medicuria-synthetic-clinical",CELL,FAC,"pharmacy.refusal.feed"]);assert.equal(f[7],TENANT);
 assert.equal(file("m13-feed-relay/refusals_client_secret"),f[1]);assert.ok(!printed.includes(f[1]),"no secret is printed");
 const n=new RegExp("^grant\\.(\\d+)\\.actor="+f[6]+"$","m").exec(file("clinical-core/roster.txt"))[1];
 assert.ok(file("clinical-core/roster.txt").includes(`grant.${n}.facility=${FAC}\ngrant.${n}.capabilities=pharmacy.refusal.feed\ngrant.${n}.patients=\n`),"no patient and no other right");
 const kept=["issuer/service_clients","clinical-core/roster.txt","m13-feed-relay/refusals_client_secret"],before=kept.map(file);run();assert.deepEqual(kept.map(file),before);
 const env=k=>new RegExp("MEDICURIA_M13_REFUSALS_"+k+": (.+)").exec(compose)?.[1].trim();
 assert.deepEqual([env("CLIENT_ID"),env("AUDIENCE"),env("CLIENT_SECRET_FILE")],[id,"medicuria-synthetic-clinical","/run/medicuria/refusals_client_secret"]);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/medication/MedicationRelease.java"),/REFUSAL_FEED="pharmacy\.refusal\.feed"/);
 assert.match(compose,new RegExp("aliases: \\[[^\\]]*"+new URL(env("BASE_URL")).hostname.replaceAll(".","\\.")));
}));
test("a recorded death reaches the portal, by a principal with that right only",()=>installation((file,run)=>{
 run();const id="medicuria-synthetic-m01-portal",c=file("issuer/service_clients").split("\n").filter(l=>l.startsWith(id+"|"));
 assert.equal(c.length,1);const f=c[0].split("|");
 assert.deepEqual(f.slice(2,6),["medicuria-synthetic-portal",CELL,FAC,"m18:death_mark"]);
 assert.equal(file("clinical-core/m01_portal_client_secret"),f[1]);
 assert.ok(file("clinical-core/service.env").includes(`export MEDICURIA_M01_PORTAL_SERVICE_ACTOR_ID='${f[6]}'\n`));
 const kept=["issuer/service_clients","clinical-core/service.env","clinical-core/m01_portal_client_secret"],before=kept.map(file);run();assert.deepEqual(kept.map(file),before);
 const relay=read("services/clinical-core/src/main/java/org/medicuria/registration/PatientProofRevocationRelay.java"),env=n=>new RegExp("MEDICURIA_M01_PORTAL_"+n+": (.+)").exec(compose)?.[1].trim();
 assert.ok(relay.includes('PORTAL_PERMISSIONS=Set.of("m18:death_mark")'),"the relay refuses a token with any other right");
 assert.match(read("services/portal-core/src/main/java/org/medicuria/portal/Rules.java"),/"m18:death_mark"/,"the portal knows the right");
 assert.deepEqual([env("CLIENT_ID"),env("AUDIENCE"),env("CLIENT_SECRET_FILE")],[id,"medicuria-synthetic-portal","/run/medicuria/m01_portal_client_secret"]);
 assert.match(compose,new RegExp("aliases: \\[[^\\]]*"+new URL(env("ORIGIN")).hostname.replaceAll(".","\\.")));
 // The start-up warning of clinical-core is one the release check knows by name.
 assert.match(read("deploy/synthetic/check-links.sh"),/^clinical-core\|MEDICURIA_M01_PORTAL_/m);
}));
test("the message service admits the right it asks for, and both starts of clinical-core take the choices",()=>{
 const right=/a\.require\("([^"]+)"\)/.exec(read("services/operations-core/src/main/java/org/medicuria/operations/PortalConsentFeedApi.java"))[1];
 const owned=/OWNED=[^"]*"([^"]+)"/.exec(read("services/operations-core/src/main/java/org/medicuria/operations/OperationsActor.java"))[1];
 assert.match(right,new RegExp("^(?:"+owned+")$"),"a right outside this pattern is never admitted");
 assert.equal(right,"m37:consent_feed");
 for(const f of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"])
  assert.match(read("services/clinical-core/src/main/java/org/medicuria/"+f),/new (?:org\.medicuria\.consent\.)?PortalConsentEventsHttpHandler\(/,f);
});
test("a running hospital gets the same database login as a new one: the grants and policies of V340, nothing more",()=>{
 const login=read("deploy/synthetic/init/portal-dispatcher.sh"),v340=read("services/portal-core/db/migration/V340__m18_outbox_dispatch_state.sql");
 const clean=s=>s.replace(/\s+/g," ").trim();
 const wanted=[...v340.matchAll(/EXECUTE '((?:GRANT|CREATE POLICY) [^']+)'/g)].map(m=>clean(m[1]));
 assert.equal(wanted.length,6);
 for(const w of wanted)assert.ok(clean(login).includes(w+";"),w);
 const given=[...login.matchAll(/^\s*(GRANT [^;]+);/gm)].map(m=>clean(m[1])).filter(g=>!wanted.includes(g));
 assert.deepEqual(given,["GRANT CONNECT ON DATABASE portal_synthetic_test TO medicuria_portal_dispatcher"]);
 assert.match(login,/NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS/);
 assert.doesNotMatch(login,/\b(DELETE|DROP|TRUNCATE)\b/);
});
test("notices of appointments, human resources and the portal: one principal each that may only send a message",()=>installation((file,run)=>{
 run();const lines=file("issuer/service_clients").split("\n");
 for(const [id,dir,prefix,s] of [["medicuria-synthetic-m02-notices","scheduling-core","MEDICURIA_SCHEDULING_NOTICES_",""],["medicuria-synthetic-m24-notices","hr-payroll-core","MEDICURIA_HR_NOTICES_",""],
  ["medicuria-synthetic-m18-notices","portal-core","MEDICURIA_PORTAL_STAFF_NOTICES_","S"]]){
  const f=lines.filter(l=>l.startsWith(id+"|")).map(l=>l.split("|"));assert.equal(f.length,1,id);
  assert.deepEqual(f[0].slice(2,6),["medicuria-synthetic-operations",CELL,FAC,"m37:create"]);
  assert.equal(file(dir+"/notices_client_secret"),f[0][1]);
  assert.ok(file("seed/ops_grants.txt").split("\n").includes(f[0][6]+"|m37:create"),id);
  const env=n=>new RegExp("\\b"+prefix+n+": (.+)").exec(compose)?.[1].trim();
  assert.deepEqual([env("CLIENT_ID"+s),env("AUDIENCE"+s),env("CLIENT_SECRET_FILE"+s)],[id,"medicuria-synthetic-operations","/run/medicuria/notices_client_secret"]);
 }
 assert.equal(new URL(/MEDICURIA_PORTAL_STAFF_NOTICES_TARGETS: (.+)/.exec(compose)[1].trim()).pathname,"/api/v1/operations/connectors/M37/compose");
}));
test("an older installation: a client gets its later right once, and keeps the rest",()=>installation((file,run)=>{
 const of=id=>file("issuer/service_clients").split("\n").filter(l=>l.startsWith(id+"|")).map(l=>l.split("|"));
 run();const S="medicuria-synthetic-m18-scheduling",D="medicuria-synthetic-m18-documents",docs="documents:read,documents:attach,documents:kind_portal_message";
 const kept=[of(S),of(D),file("seed/ops_grants.txt")];
 // As it was before these rights existed.
 const back=(p,from,to)=>file.write(p,file(p).replaceAll(from,to));
 const R="medicuria-synthetic-m16-reminders",ambulance=of(R);
 back("issuer/service_clients","m37:create,m25:request","m37:create");back("seed/ops_grants.txt","m37:create,m25:request","m37:create");
 back("issuer/service_clients",",m02:cancel","");back("issuer/service_clients",",documents:patient_portal_read","");back("seed/ops_grants.txt",",documents:patient_portal_read","");
 assert.equal(of(D)[0][5],docs);
 run();
 assert.deepEqual([of(S),of(D),file("seed/ops_grants.txt")],kept);
 // A referral asks for its ambulance; the insurance reminders keep their one right.
 assert.deepEqual(of(R),ambulance);assert.equal(of(R)[0][5],"m37:create,m25:request");assert.equal(of("medicuria-synthetic-m20-reminders")[0][5],"m37:create");
 assert.equal(of(S)[0][5],"m02:read,m02:read_patient,m02:cancel");assert.equal(of(D)[0][5],docs+",documents:patient_portal_read");
 assert.ok(file("seed/ops_grants.txt").split("\n").includes(of(D)[0][6]+"|"+docs+",documents:patient_portal_read"));
}));
