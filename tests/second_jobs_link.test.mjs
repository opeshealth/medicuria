// The secret with which the health programmes, clinical content and offline work ask staff sign-in whether a job picked for the second person is held,
// and the claim with which the sign-in issuer names the jobs of a person to them.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const root=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8").replaceAll("\r\n","\n");
const script=read("deploy/synthetic/init/second-jobs-link.sh");
const sh=process.platform==="win32"?["C:/Program Files/Git/bin/bash.exe","C:/Program Files/Git/usr/bin/sh.exe"].find(existsSync)??"sh":"sh";
const run=dir=>spawnSync(sh,["-s","--",dir.replaceAll("\\","/")],{input:script,encoding:"utf8"});
const ASKING=[["programmes-core","PROGRAMMES","programmes","medicuria_programmes"],["clinical-content-core","CONTENT","content","medicuria_content"],["offline-sync-core","OFFLINE","offline","medicuria_offline"]];
const inTemp=work=>{const dir=mkdtempSync(join(tmpdir(),"jobs-link-"));try{for(const s of ["staff-signin",...ASKING.map(x=>x[0])])mkdirSync(join(dir,s));work(dir);}finally{rmSync(dir,{recursive:true,force:true});}};

test("the three services and staff sign-in get one secret, other settings stay, and a second run changes nothing",()=>inTemp(dir=>{
 const hr="h".repeat(48),file=s=>join(dir,s,"service.env");
 writeFileSync(file("staff-signin"),`export MEDICURIA_SIGNIN_LEAVING_SECRET='${hr}'\n`);for(const [s] of ASKING)writeFileSync(file(s),"export B='2'\n");
 const first=run(dir);assert.equal(first.status,0,first.stderr);assert.match(first.stdout,/second jobs link: changed/);
 const a=readFileSync(file("staff-signin"),"utf8"),secret=/MEDICURIA_SIGNIN_JOB_HELD_SECRET='([0-9a-f]{48})'/.exec(a)?.[1];
 assert.ok(secret&&a.includes(hr)&&secret!==hr);assert.ok(!(first.stdout+first.stderr).includes(secret),"the secret is never printed");
 const texts=ASKING.map(([s,N])=>{const b=readFileSync(file(s),"utf8");assert.ok(b.includes("export B='2'")&&b.includes(`MEDICURIA_${N}_SIGNIN_ORIGIN='http://staff-signin:8095' MEDICURIA_${N}_SIGNIN_SECRET='${secret}'`),s);return b;});
 assert.match(run(dir).stdout,/second jobs link: unchanged/);
 assert.deepEqual(ASKING.map(([s])=>readFileSync(file(s),"utf8")),texts);
}));
test("a hospital without one of the services is told and not stopped; without staff sign-in the script refuses",()=>inTemp(dir=>{
 assert.notEqual(run(dir).status,0);
 writeFileSync(join(dir,"staff-signin","service.env"),"");
 const r=run(dir);assert.equal(r.status,0,r.stderr);assert.equal(r.stderr.match(/will be refused/g)?.length,3);
}));
test("set-up and every release use the one script, and each service reads what it writes",()=>{
 assert.match(read("deploy/synthetic/init/staff-signin-init.sh"),/sh \/init\/second-jobs-link\.sh "\$S"/);
 const deploy=read("deploy/release/deploy.sh");
 assert.match(deploy,/--entrypoint sh staff-signin-init \/init\/second-jobs-link\.sh/);assert.ok(deploy.includes('REDO+="staff-signin programmes-core clinical-content-core offline-sync-core "'));
 assert.ok(read("registers/release-files.txt").includes("deploy/synthetic/init/second-jobs-link.sh"));
 assert.ok(read("services/staff-signin/src/main/java/org/medicuria/signin/JobHeldController.java").includes('"MEDICURIA_SIGNIN_JOB_HELD_SECRET"'));
 for(const [s,N] of ASKING){const yml=read(`services/${s}/src/main/resources/application.yml`);assert.ok(yml.includes(`\${MEDICURIA_${N}_SIGNIN_ORIGIN:}`)&&yml.includes(`\${MEDICURIA_${N}_SIGNIN_SECRET:}`),s);}
});
test("the issuer names the jobs to the three services, each reads them from the token and hands them to the database",()=>{
 const issuer=read("deploy/synthetic/oidc-issuer/Issuer.java");
 for(const [s,,d] of ASKING){
  assert.ok(issuer.includes(`!aud.endsWith("-${d}")`),d);
  const at=`services/${s}/src/main/java/org/medicuria/${d}/`;
  assert.match(read(at+"Platform.java"),/SecondJobs\.held\(jwt\.getClaim\("medicuria_jobs"\)\)/);
  assert.match(read(at+"Db.java"),/set_config\('medicuria\.jobs',\?,true\)/);
 }
});
test("the tick list, the service and the register name the same jobs",()=>{
 const reg=JSON.parse(read("registers/facility-settings.d/second-jobs.json")),forms=JSON.parse(read("registers/facility-settings-forms.json"));
 const all=Array.isArray(forms)?forms:Object.values(forms).find(Array.isArray);
 for(const [s,,d] of ASKING){
  const one=reg.find(x=>x.ownerService===s),java=read(`services/${s}/src/main/java/org/medicuria/${d}/SecondJobs.java`);
  const inJava=[.../JOBS=Set\.of\(([^)]*)\)/.exec(java)[1].matchAll(/"(JOB_\w+)"/g)].map(m=>m[1]).sort();
  assert.equal(one.default,"BY_RIGHT");assert.deepEqual(one.tick.filter(x=>x!=="BY_RIGHT").sort(),inJava,s);
  const form=all.find(f=>f.settings?.[one.key]);assert.deepEqual(form.write.fields[0].tick,one.tick,s);
 }
});
