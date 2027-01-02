// The secret with which the audit service asks staff sign-in who holds the jobs that review the audit record.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const root=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8").replaceAll("\r\n","\n");
const script=read("deploy/synthetic/init/audit-signin-link.sh");
const sh=process.platform==="win32"?["C:/Program Files/Git/bin/bash.exe","C:/Program Files/Git/usr/bin/sh.exe"].find(existsSync)??"sh":"sh";
const run=dir=>spawnSync(sh,["-s","--",dir.replaceAll("\\","/")],{input:script,encoding:"utf8"});
const inTemp=work=>{const dir=mkdtempSync(join(tmpdir(),"audit-link-"));try{
 for(const s of ["staff-signin","audit-core"])mkdirSync(join(dir,s));
 work(dir,join(dir,"staff-signin","service.env"),join(dir,"audit-core","service.env"));
}finally{rmSync(dir,{recursive:true,force:true});}};
const secretIn=(text,name)=>new RegExp(name+"='([0-9A-Za-z]+)'").exec(text)?.[1];

test("both services get one secret of their own, other settings stay, and a second run changes nothing",()=>inTemp((dir,signin,audit)=>{
 const hr="h".repeat(48);
 writeFileSync(signin,`export MEDICURIA_SIGNIN_LEAVING_SECRET='${hr}'\n`);writeFileSync(audit,"export B='2'\n");
 const first=run(dir);assert.equal(first.status,0,first.stderr);assert.match(first.stdout,/audit sign-in link: changed/);
 const a=readFileSync(signin,"utf8"),b=readFileSync(audit,"utf8"),secret=secretIn(a,"MEDICURIA_SIGNIN_AUDIT_SECRET");
 assert.equal(secret?.length,48);assert.notEqual(secret,hr);assert.equal(secretIn(b,"MEDICURIA_AUDIT_SIGNIN_SECRET"),secret);
 assert.ok(a.includes(hr)&&b.includes("export B='2'")&&b.includes("MEDICURIA_AUDIT_SIGNIN_ORIGIN='http://staff-signin:8095'"));
 assert.ok(!(first.stdout+first.stderr).includes(secret),"the secret is never printed");
 assert.match(run(dir).stdout,/audit sign-in link: unchanged/);
 assert.equal(readFileSync(signin,"utf8"),a);assert.equal(readFileSync(audit,"utf8"),b);
}));
test("without the audit service the script says so and does not fail; without staff sign-in it refuses",()=>inTemp((dir,signin)=>{
 assert.notEqual(run(dir).status,0);
 writeFileSync(signin,"");
 const r=run(dir);assert.equal(r.status,0);assert.match(r.stderr,/will be refused/);
}));
test("set-up and every release use the one script, and the services read the names it writes",()=>{
 assert.match(read("deploy/synthetic/init/staff-signin-init.sh"),/sh \/init\/audit-signin-link\.sh "\$S"/);
 const deploy=read("deploy/release/deploy.sh");
 assert.match(deploy,/--entrypoint sh staff-signin-init \/init\/audit-signin-link\.sh/);assert.ok(deploy.includes('REDO+="staff-signin audit-core "'));
 assert.ok(read("registers/release-files.txt").includes("deploy/synthetic/init/audit-signin-link.sh"));
 const yml=read("services/audit-core/src/main/resources/application.yml");
 assert.ok(yml.includes("${MEDICURIA_AUDIT_SIGNIN_ORIGIN:}")&&yml.includes("${MEDICURIA_AUDIT_SIGNIN_SECRET:}"));
 assert.ok(read("services/staff-signin/src/main/java/org/medicuria/signin/AuditPickController.java").includes('"MEDICURIA_SIGNIN_AUDIT_SECRET"'));
});
