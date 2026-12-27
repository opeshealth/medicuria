// The demo sign-ins for hospital titles (deploy/synthetic/init/demo-titles.catalog, owner 27 December 2026): each is a new person with exactly the
// rights of one existing account, opens a page of its own work, and is never made on the live server.
// Needs sh; no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DEMO_ROLES,DEMO_SIGN_IN_ROLES,JOB_ROLES,TITLE_ROLES,demoRole} from "../apps/web/lib/demo-login.mjs";
import roleNav from "../apps/web/lib/app-shell/role-nav.mjs";
import {jobOf} from "../deploy/synthetic/e2e/demo-jobs.mjs";

const init="deploy/synthetic/init",read=f=>readFileSync(f,"utf8").replace(/\r\n/g,"\n");
const rows=read(`${init}/demo-titles.catalog`).split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>{const [key,label,source,given,family,profession,room]=l.split("|");return {key,label,source,given,family,profession,room};});
const T="11111111-1111-4111-8111-111111111111",F="22222222-2222-4222-8222-222222222222",C="33333333-3333-4333-8333-333333333333";
const sub=n=>`aaaaaaaa-0000-4000-8000-0000000000${String(n).padStart(2,"0")}`;
const patient="bbbbbbbb-0000-4000-8000-000000000001";

/** A small set of generated secrets with the four accounts the titles copy. */
function secrets(){
 const dir=mkdtempSync(join(tmpdir(),"titles-")).replaceAll("\\","/");
 for(const d of ["issuer","clinical-core","seed"])mkdirSync(join(dir,d));
 const person=(key,n,ents)=>`${key}|${key}|${sub(n)}|${T}|${F}|${C}|${ents}`;
 writeFileSync(join(dir,"issuer/personas.txt"),[
  person("midwife",1,"medicuria-synthetic-clinical=;medicuria-synthetic-operations=m22:request"),person("jobdoctor",2,"medicuria-synthetic-clinical=;medicuria-synthetic-specialty=m17:read"),
  person("jobspecialistdoctor",3,"medicuria-synthetic-clinical=;medicuria-synthetic-specialty=m17:read,m17:assess"),
  person("staffselfservice",4,"medicuria-synthetic-operations=m37:read;medicuria-synthetic-hr=staff:self_profile,m24:self_workday_read")].join("\n")+"\n");
 const grant=(n,caps)=>[`grant.${n}.actor=${sub(n)}`,`grant.${n}.tenant=${T}`,`grant.${n}.facility=${F}`,`grant.${n}.capabilities=${caps}`,`grant.${n}.patients=${patient}`,`grant.${n}.facilityActive=true`,`grant.${n}.shiftActive=true`,`grant.${n}.revoked=false`].join("\n");
 writeFileSync(join(dir,"clinical-core/roster.txt"),["synthetic=true",grant(1,"maternity:read,maternity:write"),grant(2,"note.read,medication:prescribe"),grant(3,"note.read,medication:prescribe,diagnosis:read")].join("\n")+"\n");
 writeFileSync(join(dir,"seed/ops_grants.txt"),"");
 return dir;
}
const files=["issuer/personas.txt","clinical-core/roster.txt","seed/ops_grants.txt"],state=dir=>files.map(f=>readFileSync(join(dir,f),"utf8"));
const run=(dir,on,catalog=`${init}/demo-titles.catalog`)=>{const env={...process.env};delete env.MEDICURIA_SYNTHETIC_DEMO_TITLES;if(on!==undefined)env.MEDICURIA_SYNTHETIC_DEMO_TITLES=on;
 return execFileSync("sh",[`${init}/demo-titles.sh`,dir,catalog],{encoding:"utf8",env,stdio:["ignore","pipe","pipe"]});};
/** key -> what the services would read for this person. */
function people(dir){
 const [personas,roster,ops]=state(dir),lines=roster.split("\n"),out={};
 for(const l of personas.trim().split("\n")){
  const f=l.split("|"),n=lines.find(x=>x.endsWith(".actor="+f[2]))?.split(".")[1],g=name=>lines.find(x=>x.startsWith(`grant.${n}.${name}=`))?.split("=")[1];
  assert.equal(f.length,7,l);
  out[f[0]]={sub:f[2],scope:f.slice(3,6).join("|"),ents:f[6],clinical:n?["tenant","facility","capabilities","patients","facilityActive","shiftActive","revoked"].map(g).join("|"):null,ops:ops.split("\n").find(x=>x.startsWith(f[2]+"|"))?.split("|")[1]??null};
 }
 return out;
}

test("every title is a new person with exactly the rights of the account it names, and a second run changes nothing",()=>{
 const dir=secrets();run(dir,"1");
 const p=people(dir);
 assert.equal(rows.length,TITLE_ROLES.length);
 for(const r of rows){
  assert.ok(p[r.key],r.key);
  for(const right of ["scope","ents","clinical"])assert.equal(p[r.key][right],p[r.source][right],`${r.key} ${right}`);
  assert.equal(p[r.key].ops,/medicuria-synthetic-operations=([^;]*)/.exec(p[r.source].ents)?.[1]??null,r.key);
 }
 assert.equal(new Set(Object.values(p).map(x=>x.sub)).size,Object.keys(p).length,"every account is a different person");
 const before=people(dir);run(dir,"1");assert.deepEqual(people(dir),before);
 // A right the copied account loses is lost here too on the next run.
 writeFileSync(join(dir,files[1]),state(dir)[1].replace(/^(grant\.2\.capabilities=).*$/m,"$1note.read"));run(dir,"1");
 assert.match(people(dir).titlegeneralpractitioner.clinical,/\|note\.read\|/);
});
test("an unknown account stops the run before anything is written",()=>{
 const dir=secrets(),before=state(dir),bad=join(dir,"bad.catalog");
 writeFileSync(bad,"titlea|A|jobdoctor|X|Y||\ntitleb|B|nobody|X|Y||\n");
 assert.throws(()=>run(dir,"1",bad),/unknown account nobody/);assert.deepEqual(state(dir),before);
 writeFileSync(bad,"jobx|X|jobdoctor|X|Y||\n");assert.throws(()=>run(dir,"1",bad),/must start with title/);
});
test("live never gets them: without the switch, or where the job buttons are off, the script changes nothing",()=>{
 const dir=secrets(),before=state(dir);
 for(const value of [undefined,"","0","true","yes"]){assert.match(run(dir,value),/switched off/);assert.deepEqual(state(dir),before,String(value));}
 writeFileSync(join(dir,"issuer/demo_personas"),"0");assert.match(run(dir,"1"),/buttons are off/);assert.deepEqual(state(dir),before);
});
test("live never gets them: the switch is a fixed 0 in the live files, off by default, and on in the demo release only",()=>{
 const live=read("deploy/synthetic/compose.live.yaml");
 assert.match(live,/\n  secrets-init:\n    environment:\n      MEDICURIA_SYNTHETIC_DEMO_TITLES: "0"\n/,"a plain value, not one a settings file can change");
 assert.equal(live.split("MEDICURIA_SYNTHETIC_DEMO_TITLES").length,2);
 assert.match(read("deploy/synthetic/compose.e2e.yaml"),/MEDICURIA_SYNTHETIC_DEMO_TITLES: \$\{MEDICURIA_SYNTHETIC_DEMO_TITLES:-0\}/);
 const deploy=read("deploy/release/deploy.sh"),at=deploy.indexOf('if [ "$TARGET" = demo ]; then'),middle=deploy.indexOf("\nelse\n",at),end=deploy.indexOf("\nfi\n",middle);
 const demo=deploy.slice(at,middle),onLive=deploy.slice(middle,end);
 assert.match(demo,/export MEDICURIA_SYNTHETIC_DEMO_TITLES=1/);
 assert.match(onLive,/\. "\$LIVE_ENV"; set \+a\n  export MEDICURIA_SYNTHETIC_DEMO_TITLES=0/,"set after the settings file, so the file cannot win");
 assert.match(onLive,/FILES=\([^)]*compose\.live\.yaml/);
 assert.equal(deploy.split("MEDICURIA_SYNTHETIC_DEMO_TITLES").length,3,"nowhere else");
 for(const f of ["deploy/synthetic/install-hospital.sh","deploy/synthetic/upgrade.sh","deploy/live/deploy-release.sh"])if(existsSync(f))assert.doesNotMatch(read(f),/DEMO_TITLES/,f);
 // Only these two scripts make them, through the script that asks the switch.
 for(const f of ["refresh-personas.sh","secrets.sh"])assert.match(read(`${init}/${f}`),/sh \/init\/demo-titles\.sh "\$OUT" \/init\/demo-titles\.catalog/,f);
 const lists=read(`${init}/job-accounts.catalog`)+read(`${init}/job-access.catalog`)+read(`${init}/personas.catalog`);
 for(const r of rows)assert.ok(!lists.includes(r.key),r.key+" is in no list that live reads");
 // The start address of a reviewers-only installation refuses them as well.
 for(const card of TITLE_ROLES){assert.equal(demoRole(card.id,true),null,card.id);assert.ok(!DEMO_SIGN_IN_ROLES.includes(card));assert.equal(demoRole(card.id)?.persona,card.persona);}
});
test("each title opens its own work, with a menu of the account it copies",()=>{
 const others=new Set([...JOB_ROLES,...DEMO_ROLES].map(r=>r.id)),menus={midwife:["R57"],jobdoctor:["JOB-DOCTOR","R04"],jobspecialistdoctor:["JOB-SPECIALISTDOCTOR","JOB-DOCTOR"],staffselfservice:["R58"]};
 assert.deepEqual(TITLE_ROLES.map(r=>r.persona).sort(),rows.map(r=>r.key).sort());
 for(const card of TITLE_ROLES){
  const row=rows.find(r=>r.key===card.persona);
  assert.match(card.id,/^[a-z][a-z-]{0,47}$/,"the issuer takes no other id");assert.ok(!others.has(card.id),card.id);
  assert.ok(card.en&&card.fr&&card.en===row.label,card.id);assert.ok(card.home.startsWith("/workforce/"),card.id);
  assert.ok(menus[row.source].includes(card.menu),card.id);assert.ok(roleNav.roles[card.menu],card.menu);assert.equal(roleNav.personas[card.persona],card.menu);
 }
 const home=id=>demoRole(id)?.home??DEMO_ROLES.find(r=>r.id===id).home;
 assert.equal(home("midwife"),"/workforce/wards/maternity?view=labour");assert.equal(home("antenatal-midwife"),"/workforce/wards/maternity?view=anc");
 assert.equal(home("paediatrician"),home("job-doctor"),"the doctor's page: its queue holds the patients of the rooms the doctor works in");
 for(const id of ["student-doctor","surface-technician","customer-service"]){assert.equal(home(id),"/workforce/my-profile");assert.equal(rows.find(r=>r.key===demoRole(id).persona).source,"staffselfservice",id+" holds no right of a care job");}
});
test("each title has a department, a job title and a roster line; a doctor has a register entry and a room",()=>{
 const roster=read("deploy/synthetic/e2e/seed-demo-roster.mjs"),points=read("deploy/synthetic/e2e/seed-demo-consultation-points.mjs");
 for(const r of rows){
  assert.ok(jobOf(r.key)?.dept.name,r.key);assert.ok(roster.includes(`["${r.key}", "SYNK-`),r.key);assert.ok(r.given&&r.family,r.key);
  const doctor=r.source.startsWith("job");assert.equal(!!r.profession,doctor,r.key);assert.equal(!!r.room,doctor,r.key);
  if(r.room)assert.ok(points.includes(`["${r.room}"`)||points.includes(`${r.room}: [`),r.room);
 }
 const numbers=[...roster.matchAll(/"(SYN[JDK]-\d+)"/g)].map(m=>m[1]);assert.equal(new Set(numbers).size,numbers.length,"no staff number twice");
 assert.equal(jobOf("titlepaediatrician").dept.name,"Paediatrics");
});
