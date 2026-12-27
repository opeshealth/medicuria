// The secret with which the patient portal asks whether its module is switched off: made on the server, kept, never printed, and wired in every place.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const root=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8").replaceAll("\r\n","\n");
const script=read("deploy/synthetic/init/portal-signin-link.sh");
const sh=process.platform==="win32"?["C:/Program Files/Git/bin/bash.exe","C:/Program Files/Git/usr/bin/sh.exe"].find(existsSync)??"sh":"sh";
const run=dir=>spawnSync(sh,["-s","--",dir.replaceAll("\\","/")],{input:script,encoding:"utf8"});
const inTemp=work=>{const dir=mkdtempSync(join(tmpdir(),"portal-link-"));try{
 mkdirSync(join(dir,"staff-signin"));work(dir,join(dir,"staff-signin","service.env"),join(dir,"portal-core","signin_modules_secret"));
}finally{rmSync(dir,{recursive:true,force:true});}};
const secretIn=text=>/MEDICURIA_SIGNIN_MODULES_READ_SECRET='([0-9A-Za-z]+)'/.exec(text)?.[1];

test("both sides get the same secret, other settings stay, and a second run changes nothing",()=>inTemp((dir,signin,portal)=>{
 mkdirSync(join(dir,"portal-core"));writeFileSync(signin,"export A='1'\n");
 const first=run(dir);
 assert.equal(first.status,0,first.stderr);
 assert.match(first.stdout,/portal sign-in link: changed/);
 const a=readFileSync(signin,"utf8"),secret=secretIn(a);
 assert.equal(secret?.length,48);
 assert.equal(readFileSync(portal,"utf8"),secret);
 assert.ok(a.includes("export A='1'"));
 assert.ok(!(first.stdout+first.stderr).includes(secret),"the secret is never printed");
 assert.match(run(dir).stdout,/portal sign-in link: unchanged/);
 assert.equal(readFileSync(signin,"utf8"),a);
 assert.deepEqual(readdirSync(join(dir,"portal-core")),["signin_modules_secret"]);
}));
test("a secret in use is kept, and a portal that lost its copy gets it back",()=>inTemp((dir,signin,portal)=>{
 mkdirSync(join(dir,"portal-core"));const kept="k".repeat(48);
 writeFileSync(signin,`export MEDICURIA_SIGNIN_MODULES_READ_SECRET='${kept}'\n`);writeFileSync(portal,"old");
 assert.match(run(dir).stdout,/link: changed/);
 assert.equal(readFileSync(portal,"utf8"),kept);assert.equal(secretIn(readFileSync(signin,"utf8")),kept);
}));
test("without the portal the script says so and does not fail; without staff sign-in it refuses",()=>inTemp((dir,signin)=>{
 assert.notEqual(run(dir).status,0);
 writeFileSync(signin,"");
 const r=run(dir);assert.equal(r.status,0);assert.match(r.stderr,/does not follow/);
}));
test("set-up, every release and the portal use it",()=>{
 assert.match(read("deploy/synthetic/init/staff-signin-init.sh"),/sh \/init\/portal-signin-link\.sh "\$S"/);
 const deploy=read("deploy/release/deploy.sh");
 assert.ok(deploy.indexOf("staff-signin-init /init/portal-signin-link.sh")>0&&deploy.indexOf("staff-signin-init /init/portal-signin-link.sh")<deploy.indexOf('swap "${G_PORTAL[@]}"'),"before the new portal starts");
 const portal=/\n  portal-core:\n([\s\S]*?)\n\n/.exec(read("deploy/synthetic/compose.staff-signin.yaml"))?.[1]??"";
 assert.match(portal,/MEDICURIA_PORTAL_SIGNIN_ORIGIN: http:\/\/staff-signin:8095/);
 assert.match(portal,/MEDICURIA_PORTAL_SIGNIN_SECRET_FILE: \/run\/medicuria\/signin_modules_secret/);
 assert.match(portal,/staff-signin-init: \{ condition: service_completed_successfully \}/);
});
