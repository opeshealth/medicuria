// Hospital mode on the server: the keys step (init/hospital-mode.sh) in a made-up secrets folder, the settings check, the compose overlay, and the switch
// (deploy/live/hospital-mode.sh) against a pretend docker. No real docker, server, key or person is used.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {TEST_SWITCHES} from "../apps/web/lib/deployment-mode.mjs";

const root=fileURLToPath(new URL("../",import.meta.url)),read=p=>readFileSync(join(root,p),"utf8");
const win=process.platform==="win32",bash=win?["C:/Program Files/Git/bin/bash.exe"].find(existsSync)??"bash":"bash";
const posix=p=>p.replaceAll("\\","/").replace(/^([A-Za-z]):/,(_,d)=>win?`/${d.toLowerCase()}`:`${d}:`);
const clean=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith("MEDICURIA_")));
const sh=(args,env={},input="")=>{const r=spawnSync(bash,args,{encoding:"utf8",input,timeout:110000,env:{...clean,...env}});return {code:r.status,out:r.stdout+r.stderr};};
const today=new Date().toISOString().slice(0,10);

// ---------------------------------------------------------------- the keys
const SERVICE=randomUUID(),PERSON=randomUUID(),T=randomUUID(),F=randomUUID();
function box(run){
 const dir=mkdtempSync(join(tmpdir(),"hospital-keys-")),at=(...p)=>join(dir,...p);
 try{
  for(const d of ["issuer","probe","clinical-core"])mkdirSync(at(d));
  const key=randomBytes(32).toString("base64"),put=(p,s)=>writeFileSync(at(...p.split("/")),s);
  put("issuer/signing.pk8","the former key");put("probe/signing.pk8","the former key");put("issuer/jwk_kid","synthetic-test-issuer-1");put("issuer/jwk_n","old");
  put("issuer/demo_personas","1");put("issuer/clinical_audience","medicuria-synthetic-clinical");
  put("issuer/service_clients",[["medicuria-synthetic-m18-chart-choices","s","medicuria-synthetic-clinical",T,F,"x:read",SERVICE],["medicuria-synthetic-seed-a","s","medicuria-synthetic-clinical",T,F,"x:read",PERSON],
   ["medicuria-synthetic-m37-roster","s","medicuria-synthetic-scheduling",T,F,"m02:read",randomUUID()]].map(a=>a.join("|")).join("\n")+"\n");
  const grant=(n,a)=>[`actor=${a}`,`tenant=${T}`,`facility=${F}`,"patients=","capabilities=patient:read","facilityActive=true","shiftActive=true","revoked=false"].map(l=>`grant.${n}.${l}\n`).join("");
  put("clinical-core/roster.txt","schema=medicuria.synthetic-roster.v1\nsynthetic=true\n"+grant(1,PERSON)+grant(2,SERVICE));
  put("clinical-core/service.env",`export MEDICURIA_TEST_DB_PASSWORD='pw'\nexport MEDICURIA_TEST_ISSUER_JWK_N='old'\nexport MEDICURIA_TEST_ISSUER_JWK_THUMBPRINT='old'\nexport MEDICURIA_TEST_DATA_KEY_B64='${key}'\n`+
   `export MEDICURIA_TEST_CELL_ID='${T}' MEDICURIA_TEST_TENANT_ID='${T}' MEDICURIA_M11_ALERTS_SERVICE_ACTOR_ID='${SERVICE}'\nexport JAVA_OPTS="$JAVA_OPTS -Xmx64m" # medicuria-jvm-tuning\n`);
  return run({at,key,put,text:p=>readFileSync(at(...p.split("/")),"utf8"),has:p=>existsSync(at(...p.split("/"))),go:c=>sh([posix(join(root,"deploy/synthetic/init/hospital-mode.sh")),c],{MEDICURIA_SECRETS_DIR:posix(dir)})});
 }finally{for(const d of readdirSync(dir))for(const f of readdirSync(at(d)))chmodSync(at(d,f),0o600);rmSync(dir,{recursive:true,force:true});}
}
test("the data key moves to its own file with the same bytes, and the signing key is new and in one place",()=>box(b=>{
 assert.equal(b.go("mode").out.trim(),"test");
 const r=b.go("to");assert.equal(r.code,0,r.out);assert.ok(!r.out.includes(b.key),"no key on the screen");
 const env=b.text("clinical-core/service.env");
 assert.equal(b.text("clinical-core/data-key.b64").trim(),b.key);assert.ok(!env.includes(b.key));assert.doesNotMatch(env,/MEDICURIA_TEST_/);
 for(const l of ["export MEDICURIA_HOSPITAL_DATA_KEY_FILE='/run/medicuria/data-key.b64'","export MEDICURIA_HOSPITAL_DB_PASSWORD='pw'",`MEDICURIA_HOSPITAL_TENANT_ID='${T}'`,"-Xmx64m"])assert.ok(env.includes(l),l);
 assert.equal(b.has("probe/signing.pk8"),false);assert.notEqual(b.text("issuer/signing.pk8"),"the former key");
 const kid=b.text("issuer/jwk_kid"),n=b.text("issuer/jwk_n");
 assert.match(kid,/^hospital-issuer-[0-9a-f]{12}$/);assert.ok(env.includes(`MEDICURIA_HOSPITAL_ISSUER_KID='${kid}'`));assert.equal(Buffer.from(n,"base64url").length,384);
 const thumb=createHash("sha256").update(`{"e":"AQAB","kty":"RSA","n":"${n}"}`).digest("base64url");assert.ok(env.includes(`ISSUER_JWK_THUMBPRINT='${thumb}'`));
 assert.equal(b.text("issuer/demo_personas"),"0");assert.equal(b.go("mode").out.trim(),"hospital");
}));
test("the list for the clinical service holds service logins and nobody else",()=>box(b=>{
 b.go("to");const l=b.text("clinical-core/service-roster.txt");
 assert.match(l,/^schema=medicuria\.service-roster\.v1\ngrant\.1\.service=m18-chart-choices\n/);assert.ok(l.includes(SERVICE));assert.ok(!l.includes(PERSON));assert.match(l,/^grant\.1\.patients=$/m);assert.doesNotMatch(l,/synthetic|grant\.2/);
}));
test("a second run changes no key, and a run that was cut short is finished",()=>box(b=>{
 assert.equal(b.go("to").code,0);const before=b.text("issuer/jwk_kid");assert.equal(b.go("to").code,0);assert.equal(b.text("issuer/jwk_kid"),before);
 // cut short after the new signing key was written and before its name was
 chmodSync(b.at("issuer","jwk_kid"),0o600);b.put("issuer/jwk_kid","synthetic-test-issuer-1");const r=b.go("to");assert.equal(r.code,0,r.out);assert.equal(b.text("clinical-core/data-key.b64").trim(),b.key);assert.equal(b.go("mode").out.trim(),"hospital");
}));
test("two different data keys, or none, stop before anything changes",()=>box(b=>{
 b.put("clinical-core/data-key.b64",randomBytes(32).toString("base64"));const was=b.text("clinical-core/service.env");let r=b.go("to");assert.notEqual(r.code,0);assert.match(r.out,/two different keys/);assert.equal(b.text("clinical-core/service.env"),was);
 rmSync(b.at("clinical-core","data-key.b64"));b.put("clinical-core/service.env","export A='1'\n");r=b.go("to");assert.notEqual(r.code,0);assert.match(r.out,/was not found/);assert.equal(b.text("issuer/signing.pk8"),"the former key");
}));
test("a second copy of the signing key is found",()=>box(b=>{
 b.go("to");writeFileSync(b.at("probe","copy.pk8"),readFileSync(b.at("issuer","signing.pk8")));const r=b.go("refresh");assert.notEqual(r.code,0);assert.match(r.out,/second copy/);
}));
test("back gives test mode with the same data key and another signing key",()=>box(b=>{
 b.go("to");const key=readFileSync(b.at("issuer","signing.pk8"));const r=b.go("back");assert.equal(r.code,0,r.out);
 const env=b.text("clinical-core/service.env");assert.ok(env.includes(`export MEDICURIA_TEST_DATA_KEY_B64='${b.key}'`));assert.doesNotMatch(env,/HOSPITAL|ISSUER_KID/);
 assert.ok(!key.equals(readFileSync(b.at("issuer","signing.pk8"))));assert.ok(readFileSync(b.at("probe","signing.pk8")).equals(readFileSync(b.at("issuer","signing.pk8"))));
 assert.equal(b.text("issuer/demo_personas"),"1");assert.equal(b.has("clinical-core/data-key.b64"),false);assert.equal(b.go("back").code,0);assert.equal(b.go("to").code,0);assert.equal(b.text("clinical-core/data-key.b64").trim(),b.key);
}));

// ---------------------------------------------------------------- the settings
const MODULES=["M07","M08","M09","M10","M11","M12","M13","M14","M15","M17","M18","M19","M20","M36"];
const SETTINGS={MEDICURIA_HOSPITAL_AUTHORIZATION_REF:"HPP/DG/2026/0417",MEDICURIA_HOSPITAL_AUTHORIZATION_DATE:today,MEDICURIA_HOSPITAL_AUTHORIZATION_JOB:"Director of the hospital",MEDICURIA_SYNTHETIC_ISSUER:"https://hospital.medicuria.com/oidc",
 ...Object.fromEntries(MODULES.flatMap(m=>[[`MEDICURIA_${m}_ENABLED`,"true"],[`MEDICURIA_${m}_AUTHORIZATION_REF`,"HPP/DG/2026/0417"]]))};
const guard=env=>sh(["-c",`. "${posix(join(root,"deploy/synthetic/hospital-guard.sh"))}"; if medicuria_hospital_guard; then echo HOSPITAL; else echo TEST; fi`],env);
test("the same test switches stop the web app, the sign-in service and the scripts",()=>{
 const list=read("deploy/synthetic/hospital-guard.sh").match(/^MEDICURIA_TEST_SWITCHES="(.*)"$/m)[1].split(" ");assert.deepEqual(list,[...TEST_SWITCHES]);
 const java=read("deploy/synthetic/oidc-issuer/Issuer.java");for(const s of list)assert.ok(java.includes(`"${s}"`),s);
});
test("hospital mode is off until the settings say it, and a test switch beside it stops",()=>{
 assert.match(guard({}).out,/^TEST/);assert.match(guard({...SETTINGS}).out,/^TEST/);const ok=guard({...SETTINGS,MEDICURIA_PROFILE:"hospital"});assert.match(ok.out,/^HOSPITAL/,ok.out);
 for(const [s,v] of [["MEDICURIA_DEMO_LOGIN","1"],["MEDICURIA_TEST_DEPLOYMENT","true"],["MEDICURIA_SYNTHETIC_DATA_ACK","I-ACKNOWLEDGE"]]){const r=guard({...SETTINGS,MEDICURIA_PROFILE:"hospital",[s]:v});assert.equal(r.code,2);assert.ok(r.out.includes(s));}
});
test("a missing, invented or future authorisation stops, without showing its value",()=>{
 for(const [k,v] of [["MEDICURIA_HOSPITAL_AUTHORIZATION_REF",""],["MEDICURIA_HOSPITAL_AUTHORIZATION_REF","TODO-REFERENCE"],["MEDICURIA_HOSPITAL_AUTHORIZATION_REF","SYNTHETIC-LOCAL-1"],["MEDICURIA_HOSPITAL_AUTHORIZATION_DATE","2026-02-30"],
  ["MEDICURIA_HOSPITAL_AUTHORIZATION_DATE","2999-01-01"],["MEDICURIA_HOSPITAL_AUTHORIZATION_JOB","-"],["MEDICURIA_M09_AUTHORIZATION_REF","test-9999"],["MEDICURIA_M09_ENABLED",""],["MEDICURIA_M19_ENABLED","false"],["MEDICURIA_SYNTHETIC_ISSUER","https://a.test/oidc"]]){
  const r=guard({...SETTINGS,MEDICURIA_PROFILE:"hospital",[k]:v});assert.equal(r.code,2,`${k}=${v}\n${r.out}`);assert.ok(r.out.includes(k),r.out);if(v.length>6&&!v.startsWith("2"))assert.ok(!r.out.includes(v));
 }
});
// ---------------------------------------------------------------- the overlay
const block=(file,service)=>{const t=read(`deploy/synthetic/${file}`).replaceAll("\r\n","\n");const m=t.match(new RegExp(`^  ${service}:.*\\n((?:    .*\\n|\\s*\\n|  #.*\\n)*)`,"m"));return m?.[1]??"";};
const STACK=["compose.yaml","compose.e2e.yaml","compose.live.yaml","compose.staff-signin.yaml","compose.identity.yaml"];
test("no setting of test mode is left on the clinical service, the web app, billing or sign-in",()=>{
 const sw=read("deploy/synthetic/compose.yaml").replaceAll("\r\n","\n").match(/environment: &clinical-switches\n((?: {6}.*\n)+)/)?.[1]??"";assert.ok(sw,"the shared switches of the clinical service");
 for(const [s,pattern] of [["clinical-core",/^MEDICURIA_(TEST|SYNTHETIC|DEMO|E2E)_/],["web",/^MEDICURIA_(TEST_DEPLOYMENT|SYNTHETIC_DATA_ACK|DEMO_.*)$/],["operations-core",/^MEDICURIA_(TEST_DEPLOYMENT|SYNTHETIC_DATA_ACK)$/],["oidc-issuer",/^MEDICURIA_DEMO_/]]){
  const had=new Set([...STACK.map(f=>block(f,s)).join("")+(s==="clinical-core"?sw:"")].join("").match(/^ +(MEDICURIA_[A-Z0-9_]+):/gm)?.map(l=>l.trim().slice(0,-1)).filter(n=>pattern.test(n)));
  const off=block("compose.hospital.yaml",s);assert.match(off,/MEDICURIA_PROFILE: hospital|<<: \*hospital/);if(s!=="oidc-issuer")assert.ok(had.size,s);
  for(const n of had)assert.ok(off.includes(`${n}: ""`),`${s}: ${n}`);
 }
 assert.match(block("compose.hospital.yaml","operations-core"),/DEATH_GATE_MODE: deny/);assert.match(block("compose.hospital.yaml","clinical-core"),/PROGRAMMES_SYNTHETIC: "false"/);
 assert.match(block("compose.hospital.yaml","db-init"),/MEDICURIA_FORCE_RLS_ENFORCE: strict/);
});
test("each module is off by itself and every gated service is told the mode",()=>{
 const t=read("deploy/synthetic/compose.hospital.yaml");assert.doesNotMatch(t,/_ENABLED: (?!\$\{MEDICURIA_M\d\d_ENABLED:-false\})/);assert.doesNotMatch(t,/AUTHORIZATION_REF: (?!\$\{MEDICURIA_[A-Z0-9_]+(:-|:\?[^}]+)\}$)/m);
 for(const f of STACK){const c=read(`deploy/synthetic/${f}`).replaceAll("\r\n","\n");for(const [,s] of c.matchAll(/^  ([a-z0-9-]+):$/gm)){const ms=[...block(f,s).matchAll(/MEDICURIA_(M\d\d)_ENABLED/g)].map(m=>m[1]);
  for(const m of ms){const o=block("compose.hospital.yaml",s);assert.ok(o.includes(`MEDICURIA_${m}_ENABLED`),`${s} ${m}`);assert.match(o,/MEDICURIA_PROFILE: hospital|<<: \*hospital/);}}}
});
test("the health page of the clinical service is the one that hospital mode answers",()=>assert.match(read("deploy/synthetic/backup/server-health.yml"),/clinical-core:8480\/api\/v1\/clinical\/deployment-mode"/));

// ---------------------------------------------------------------- the switch
const ADMIN=randomUUID(),JOB=randomUUID(),OLD=randomUUID();
const DOCKER=String.raw`#!/usr/bin/env bash
F=$FAKE; all="$*"; echo "$all" >> "$F/calls"
case "$all" in
 "volume inspect"*) exit 1 ;;
 "exec "*HospitalClinicalCoreApplication*) exit "$OLD_IMAGE" ;;
 *"hospital-mode.sh mode"*) cat "$F/mode" ;;
 *"hospital-mode.sh to"*) [ "$KEYS_FAIL" = 0 ] || exit 1; echo hospital > "$F/mode" ;;
 *"hospital-mode.sh back"*) echo test > "$F/mode" ;;
 *personas.txt*) cat "$F/installed" ;; *service_clients*) cat "$F/listed" ;;
 *"-s /secrets/staff-signin/demo_accounts.txt"*) echo "$PASSWORDS_LEFT" ;;
 *role_passwords*) echo clinical_synthetic_test; echo signin_synthetic_test ;;
 *force-rls-check.sh*) exit "$RLS" ;;
 *patient_registration_audit*) echo "$NEW_PATIENTS" ;; *patient_master_index*) echo 12 ;;
 *staff_assignments*) cat "$F/jobs" ;; *medicuria_signin.credentials*) cat "$F/signin" ;;
 *" ps --services"*) printf '%s\n' postgres oidc-issuer clinical-core operations-core web ;; *" ps -q"*) echo c1 ;;
 *TOKEN_CHECK_ONLY*) cat >/dev/null; exit "$TOKENS" ;;
 "ps -q"*|"network ls"*|"inspect"*) echo id ;;
esac
exit 0
`;
function live({args=[],settings={},env={},input="",admin=true,sets="today",note}={}){
 const dir=mkdtempSync(join(tmpdir(),"hospital-switch-")),put=(p,s)=>{mkdirSync(join(dir,p,".."),{recursive:true});writeFileSync(join(dir,p),s);};
 try{
  for(const f of ["deploy/live/hospital-mode.sh","deploy/live/hospital-mode-check.sh","deploy/release/deploy.sh","deploy/release/token-check.mjs","deploy/synthetic/hospital-guard.sh"])put(f,read(f).replaceAll("\r\n","\n"));
  put("deploy/synthetic/readiness.sh","exit 0\n");put("bin/docker",DOCKER);chmodSync(join(dir,"bin/docker"),0o755);put("first.sh",'PATH="$FAKE/bin:$PATH"\n');put("calls","");put("pass","x\n");
  put("mode",settings.MEDICURIA_PROFILE?"hospital\n":"test\n");put("installed",JOB+"\n");put("listed",`${SERVICE}\n--\n${OLD}\n${SERVICE}\n`);
  put("jobs",`${JOB} JOB_IT_ADMINISTRATOR\n${admin?`${ADMIN} JOB_IT_ADMINISTRATOR\n`:""}`);put("signin",`${ADMIN} PPH-001 f\n${JOB} PPH-900 f\n${OLD} PPH-777 f\n`);
  const text="A=1\n"+Object.entries({MEDICURIA_BACKUP_PASSPHRASE_FILE:posix(join(dir,"pass")),...settings}).map(([k,v])=>`${k}='${v}'\n`).join("");put("live.env",text);
  mkdirSync(join(dir,"backups"));
  if(sets!=="none"){const d=sets==="old"?"20200101T010000Z":new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d+/,""),files=[`medicuria-${d}-databases.sql.gz${sets==="plain"?"":".enc"}`,`medicuria-${d}-secrets.tar.gz.enc`];
   for(const f of files)put(`backups/${f}`,"x");put(`backups/medicuria-${d}.sha256`,files.map(f=>`${sets==="damaged"?"0".repeat(64):createHash("sha256").update("x").digest("hex")}  ${f}\n`).join(""));}
  if(note)put("backups/hospital-mode.env",note);
  const r=sh([posix(join(dir,"deploy/live/hospital-mode.sh")),...args],{FAKE:posix(dir),BASH_ENV:posix(join(dir,"first.sh")),MEDICURIA_LIVE_ENV:posix(join(dir,"live.env")),MEDICURIA_LIVE_BACKUP_DIR:posix(join(dir,"backups")),
   OLD_IMAGE:"0",KEYS_FAIL:"0",PASSWORDS_LEFT:"no",RLS:"0",NEW_PATIENTS:"0",TOKENS:"0",...env},input);
  return {...r,was:text,env:readFileSync(join(dir,"live.env"),"utf8"),mode:readFileSync(join(dir,"mode"),"utf8").trim(),calls:readFileSync(join(dir,"calls"),"utf8"),note:existsSync(join(dir,"backups/hospital-mode.env"))};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
const GIVEN=Object.fromEntries(Object.entries(SETTINGS));
const untouched=r=>{assert.equal(r.env,r.was);assert.equal(r.mode,"test");assert.doesNotMatch(r.calls,/ up -d|hospital-mode\.sh to/);};
test("the dry run names everything that is missing, asks nothing and changes nothing",()=>{
 const r=live({settings:{MEDICURIA_SYNTHETIC_ISSUER:SETTINGS.MEDICURIA_SYNTHETIC_ISSUER},sets:"none",admin:false,env:{PASSWORDS_LEFT:"yes",RLS:"1",OLD_IMAGE:"1"}});assert.equal(r.code,1,r.out);untouched(r);
 for(const w of [/AUTHORIZATION_REF is missing/,/MEDICURIA_M07_ENABLED is not answered/,/backup made today/,/IT administrator with a named account/,/one-time passwords/,/forced row-level security/,/knows hospital mode/,/NOT READY/])assert.match(r.out,w);
});
test("a complete installation is ready, and people known only from the old list are named on the screen",()=>{
 const r=live({settings:GIVEN});assert.equal(r.code,0,r.out);assert.match(r.out,/READY/);assert.match(r.out,/NOTE     1 open account[\s\S]*PPH-777/);assert.doesNotMatch(r.out,/PPH-001|PPH-900/);untouched(r);
});
test("an old, unencrypted or damaged backup is refused",()=>{for(const [sets,why] of [["old",/made today/],["plain",/not encrypted/],["damaged",/checksums/]]){const r=live({settings:GIVEN,sets});assert.equal(r.code,1);assert.match(r.out,why);untouched(r);}});
test("an installed job account is no administrator",()=>{const r=live({settings:GIVEN,admin:false});assert.equal(r.code,1);assert.match(r.out,/IT administrator with a named account/);});
test("without the word nothing is switched",()=>{const r=live({args:["--apply"],settings:GIVEN,input:"yes\n"});assert.notEqual(r.code,0);assert.match(r.out,/not confirmed/);untouched(r);});
test("the switch writes what the person gave, changes the keys and starts sign-in and the clinical service first",()=>{
 const some={...GIVEN};delete some.MEDICURIA_HOSPITAL_AUTHORIZATION_JOB;const r=live({args:["--apply"],settings:some,input:"Directeur général de l'hôpital\nhospital\n"});
 assert.equal(r.code,0,r.out);assert.equal(r.mode,"hospital");assert.match(r.env,/^MEDICURIA_PROFILE=hospital$/m);assert.match(r.env,/MEDICURIA_HOSPITAL_AUTHORIZATION_JOB=/);assert.ok(r.note);
 const up=[...r.calls.matchAll(/ up -d .* ([a-z-]+)$/gm)].map(m=>m[1]);assert.deepEqual(up,["oidc-issuer","clinical-core","operations-core","web"]);assert.match(r.calls,/compose\.hospital\.yaml.* up -d/);
});
test("a switch that does not work goes back by itself",()=>{for(const env of [{TOKENS:"1"},{KEYS_FAIL:"1"}]){const r=live({args:["--apply"],settings:GIVEN,env,input:"hospital\n"});assert.notEqual(r.code,0);assert.match(r.out,/in test mode again/);assert.equal(r.env,r.was);assert.equal(r.mode,"test");assert.equal(r.note,false);}});
test("back to test mode only while no patient was registered",()=>{
 const note="SWITCHED_AT=2027-01-02T08:00:00Z\nPATIENTS_BEFORE=12\n",on={...GIVEN,MEDICURIA_PROFILE:"hospital"};
 const ok=live({args:["--back"],settings:on,note,env:{NEW_PATIENTS:"0"}});assert.equal(ok.mode,"test",ok.out);
 for(const [n,e] of [[note,{NEW_PATIENTS:"1"}],[note,{NEW_PATIENTS:""}],[note.replace("12","11"),{}],[undefined,{}]]){const r=live({args:["--back"],settings:on,note:n,env:e});assert.notEqual(r.code,0);assert.equal(r.mode,"hospital");assert.equal(r.env,r.was);}
});
