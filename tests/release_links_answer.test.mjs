// A release proves that two links answer: medicines received by departments (operations to pharmacy) and who holds a job (HR to staff sign-in, pharmacy
// to the identity database). The probe runs here against pretend services; the shell script runs against a pretend docker.
import test from "node:test";import assert from "node:assert/strict";
import {createServer} from "node:http";import {spawn} from "node:child_process";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync,chmodSync} from "node:fs";
import {tmpdir} from "node:os";import {join,dirname} from "node:path";import {fileURLToPath} from "node:url";
const root=join(dirname(fileURLToPath(import.meta.url)),".."),read=p=>readFileSync(join(root,p),"utf8").replaceAll("\r\n","\n");
const CELL="11111111-1111-4111-8111-111111111111",FAC="22222222-2222-4222-8222-222222222222";
const run=(cmd,args,env,cwd)=>new Promise(done=>{const p=spawn(cmd,args,{cwd,env:{...process.env,...env}});let out="";
 p.stdout.on("data",d=>out+=d);p.stderr.on("data",d=>out+=d);p.on("close",code=>done({code,out}));p.stdin.end();});
async function probe({pharmacy=[422,"{\"error\":\"malformed_request\"}"],linked=true}={}){
 const dir=mkdtempSync(join(tmpdir(),"links-")),seen=[];
 const put=(p,s)=>{mkdirSync(dirname(join(dir,p)),{recursive:true});writeFileSync(join(dir,p),s);};
 const server=createServer((q,r)=>{let body="";q.on("data",d=>body+=d);q.on("end",()=>{seen.push({url:q.url,body,headers:q.headers});
  const say=(s,t)=>{r.writeHead(s,{"Content-Type":"application/json"});r.end(t);};
  if(q.url==="/token")return new URLSearchParams(body).get("client_secret")==="pretend-a"?say(200,"{\"access_token\":\"pretend-token\"}"):say(401,"{}");
  if(q.url.startsWith("/internal/"))return q.headers.authorization==="Bearer pretend-b"?say(200,"{\"held\":false}"):say(401,"{}");
  say(...pharmacy);});});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const at=`http://127.0.0.1:${server.address().port}`;
 try{
  put("issuer/issuer_url",at);put("issuer/service_clients",`medicuria-synthetic-m10-roster|x|y|${CELL}|${FAC}|z\n`);
  put("operations-core/service.env",linked?`export MEDICURIA_M22_PHARMACY_CLIENT_SECRET='pretend-a' MEDICURIA_M22_PHARMACY_CELL='${CELL}' MEDICURIA_M22_PHARMACY_FACILITY='${FAC}'\n`:"");
  put("hr-payroll-core/service.env","export MEDICURIA_HR_SIGNIN_ORIGIN='http://x' MEDICURIA_HR_SIGNIN_LEAVING_SECRET='pretend-b'\n");
  const r=await run(process.execPath,[join(root,"deploy/release/token-check.mjs")],{TOKEN_CHECK_DIR:dir,TOKEN_CHECK_LINKS:"1",TOKEN_CHECK_PHARMACY:at,TOKEN_CHECK_SIGNIN:at,TOKEN_CHECK_PAUSE_MS:"1"});
  return {...r,seen};
 }finally{server.close();rmSync(dir,{recursive:true,force:true});}
}
test("both links answer, with the settings of the asking service, and the message has no content to write",async()=>{
 const r=await probe();assert.equal(r.code,0,r.out);assert.match(r.out,/accepted by pharmacy-core/);assert.match(r.out,/accepted by staff-signin/);
 const told=r.seen.find(x=>x.url.endsWith("/told"));
 assert.deepEqual(Object.keys(JSON.parse(told.body)),["eventId"]);assert.equal(told.headers["idempotency-key"],JSON.parse(told.body).eventId);
 assert.match(r.seen.find(x=>x.url.startsWith("/internal/")).url,new RegExp(`cell_id=${CELL}&facility_id=${FAC}&jobs=JOB_PAYROLL_OFFICER&except=$`));
});
test("a missing right, a missing setting and a closed service fail; a module switched off does not",async()=>{
 for(const o of [{pharmacy:[403,"{}"]},{linked:false},{pharmacy:[503,"{}"]}]){const r=await probe(o);assert.equal(r.code,1,r.out);assert.match(r.out,/REFUSED by pharmacy-core/);assert.doesNotMatch(r.out,/pretend-/);}
 const off=await probe({pharmacy:[503,"{\"error\":\"module_not_authorized\",\"details\":[]}"]});assert.equal(off.code,0,off.out);assert.match(off.out,/switched off/);
});
async function must(env={}){
 const dir=mkdtempSync(join(tmpdir(),"links-"));
 try{
  for(const d of ["deploy/synthetic","deploy/release","bin"])mkdirSync(join(dir,d),{recursive:true});
  copyFileSync(join(root,"deploy/release/token-check.mjs"),join(dir,"deploy/release/token-check.mjs"));
  writeFileSync(join(dir,"deploy/synthetic/check-links.sh"),read("deploy/synthetic/check-links.sh"));
  writeFileSync(join(dir,"bin/docker"),`#!/usr/bin/env bash
case "$1" in
 ps) s=$(sed -n 's/.*compose.service=\\([a-z0-9-]*\\).*/\\1/p' <<<"$*"); case " $GONE " in *" $s "*) ;; *) echo "c-$s" ;; esac ;;
 network) echo net1 ;; inspect) echo x ;; logs) echo "$LOG" ;;
 run) cat >/dev/null; echo "$SAID"; exit "\${RUN:-0}" ;;
 exec) if [ "$2" = -i ]; then cat >/dev/null; exit "\${DB:-0}"; fi ;;
esac
`);chmodSync(join(dir,"bin/docker"),0o755);
  return await run("bash",["-c",'PATH="$(pwd)/bin:$PATH" bash deploy/synthetic/check-links.sh must'],{GONE:"",LOG:"",SAID:"",...env},dir);
 }finally{rmSync(dir,{recursive:true,force:true});}
}
test("the script stops a release for each of the links that does not answer, and for nothing else",async()=>{
 const good=await must();assert.equal(good.code,0,good.out);
 const pharmacy=await must({RUN:"1",SAID:"token REFUSED by pharmacy-core: 403"});assert.equal(pharmacy.code,3);assert.match(pharmacy.out,/refresh-personas/);assert.doesNotMatch(pharmacy.out,/hr-signin-link/);
 const hr=await must({RUN:"1",SAID:"token REFUSED by staff-signin: 401"});assert.equal(hr.code,3);assert.match(hr.out,/hr-signin-link/);
 const jobs=await must({DB:"2"});assert.equal(jobs.code,3);assert.match(jobs.out,/identity-init/);
 const old=await must({LOG:"MEDICURIA_M22_PHARMACY_* is not configured: x"});assert.equal(old.code,3);
 const without=await must({GONE:"pharmacy-core",DB:"2"});assert.equal(without.code,0,without.out);
});
test("the release asks before it calls itself good, and starts a service again whose settings are newer than its process",()=>{
 const d=read("deploy/release/deploy.sh"),at=s=>{const i=d.indexOf(s);assert.ok(i>0,s);return i;};
 assert.ok(at("bash ./check-links.sh must || die")<at("FINISHED=1; trap"));
 assert.ok(at("settings_read operations-core MEDICURIA_M22_PHARMACY_CLIENT_SECRET")<at("\nswap operations-core"));
 assert.ok(at("\nidentity_step\n")<at("settings_read pharmacy-core MEDICURIA_M13_STAFF_IDENTITY_DB_PASSWORD")&&at("settings_read pharmacy-core MEDICURIA_M13")<at('swap "${G_PHARMACY[@]}"'));
 assert.ok(at("settings_read hr-payroll-core")<at("\nswap hr-payroll-core"));
});
