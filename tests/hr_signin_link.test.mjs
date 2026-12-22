// The secret that lets the HR service close the sign-in of a person who leaves (and link a new account) must reach a running hospital
// without the full set-up script, which would also turn the demo job buttons on again.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const root=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8").replaceAll("\r\n","\n");
const script=read("deploy/synthetic/init/hr-signin-link.sh");
const sh=process.platform==="win32"?["C:/Program Files/Git/bin/bash.exe","C:/Program Files/Git/usr/bin/sh.exe"].find(existsSync)??"sh":"sh";
const run=dir=>spawnSync(sh,["-s","--",dir.replaceAll("\\","/")],{input:script,encoding:"utf8"});
const inTemp=work=>{const dir=mkdtempSync(join(tmpdir(),"hr-link-"));try{
 for(const s of ["staff-signin","hr-payroll-core"])mkdirSync(join(dir,s));
 work(dir,join(dir,"staff-signin","service.env"),join(dir,"hr-payroll-core","service.env"));
}finally{rmSync(dir,{recursive:true,force:true});}};
const secretIn=(text,name)=>new RegExp(name+"='([0-9A-Za-z]+)'").exec(text)?.[1];

test("both services get the same secret, other settings stay, and a second run changes nothing",()=>inTemp((dir,signin,hr)=>{
 writeFileSync(signin,"export A='1'\n");writeFileSync(hr,"export B='2'\nexport MEDICURIA_HR_SIGNIN_ORIGIN='http://old'\n");
 const first=run(dir);
 assert.equal(first.status,0,first.stderr);
 assert.match(first.stdout,/hr sign-in link: changed/);
 const a=readFileSync(signin,"utf8"),b=readFileSync(hr,"utf8"),secret=secretIn(a,"MEDICURIA_SIGNIN_LEAVING_SECRET");
 assert.equal(secret?.length,48);
 assert.equal(secretIn(b,"MEDICURIA_HR_SIGNIN_LEAVING_SECRET"),secret);
 assert.ok(a.includes("export A='1'")&&b.includes("export B='2'"));
 assert.ok(b.includes("MEDICURIA_HR_SIGNIN_ORIGIN='http://staff-signin:8095'")&&!b.includes("http://old"));
 assert.ok(!(first.stdout+first.stderr).includes(secret),"the secret is never printed");
 const again=run(dir);
 assert.match(again.stdout,/hr sign-in link: unchanged/);
 assert.equal(readFileSync(signin,"utf8"),a);assert.equal(readFileSync(hr,"utf8"),b);
}));
test("a secret already in use is kept, so sign-in does not have to change it",()=>inTemp((dir,signin,hr)=>{
 const kept="k".repeat(48);
 writeFileSync(signin,`export MEDICURIA_SIGNIN_LEAVING_SECRET='${kept}'\n`);writeFileSync(hr,"");
 assert.equal(run(dir).status,0);
 assert.equal(secretIn(readFileSync(hr,"utf8"),"MEDICURIA_HR_SIGNIN_LEAVING_SECRET"),kept);
}));
test("without the HR service the script says so and does not fail; without staff sign-in it refuses",()=>inTemp((dir,signin)=>{
 assert.notEqual(run(dir).status,0);
 writeFileSync(signin,"");
 const r=run(dir);assert.equal(r.status,0);assert.match(r.stderr,/closed by hand/);
}));
test("set-up and every release use the one script",()=>{
 assert.match(read("deploy/synthetic/init/staff-signin-init.sh"),/sh \/init\/hr-signin-link\.sh "\$S"/);
 assert.match(read("deploy/release/deploy.sh"),/--entrypoint sh staff-signin-init \/init\/hr-signin-link\.sh/);
});
