// The reviewing hospital administrator's "Switch account" (owner, 22 December 2026), and the retired access administrator job.
import * as bounded from "../apps/web/lib/bounded-bytes.mjs";
import * as returnPage from "../apps/web/lib/app-shell/return-page.mjs";
import {personMark} from "../apps/web/lib/app-shell/person-mark.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {REVIEWER_PERSONAS,isReviewerToken} from "../apps/web/lib/app-shell/reviewer.mjs";
import {createRequire} from "node:module";
import * as proofs from "../apps/web/lib/app-shell/reviewer-proof.mjs";
import {sessionId} from "../apps/web/lib/session-renewal.mjs";
import {DRAWN_SIGN_IN_GROUPS,SYNTHETIC_ISSUER,demoReviewersOnly,demoRole,withSecondPerson} from "../apps/web/lib/demo-login.mjs";
const {demoTicket}=proofs;
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const token=claims=>"h."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".s";
test("only the reviewer's own session is marked, and a broken token never is",()=>{
 for(const key of REVIEWER_PERSONAS)assert.equal(isReviewerToken(token({medicuria_persona:key})),true);
 for(const other of [token({medicuria_persona:"jobnurse"}),token({}),"",undefined,"a.b.c"])assert.equal(isReviewerToken(other),false);
});
test("every account the switch list offers is one the server opens, the second person of each job included",()=>{
 const offered=withSecondPerson(DRAWN_SIGN_IN_GROUPS.flatMap(g=>g.roles));
 for(const role of offered)assert.ok(demoRole(role.id),role.id);
 for(const id of ["job-pharmacist","job-pharmacist-2","job-laboratoryscientist","job-laboratoryscientist-2","job-receptionist"])assert.ok(offered.some(r=>r.id===id),id);
});
test("every job has one login name of its own, and no address ending is written in the code",()=>{
 const rows=f=>read("deploy/synthetic/init/"+f).split(/\r?\n/).filter(l=>l.startsWith("job")).map(l=>l.split("|"));
 const names=rows("login-names.catalog");
 assert.deepEqual(names.map(r=>r[0]).sort(),rows("job-accounts.catalog").map(r=>r[0]).sort());
 assert.equal(new Set(names.flatMap(r=>[r[1],r[1]+"2"])).size,names.length*2);
 for(const [,name] of names)assert.match(name,/^[a-z]+$/);
 assert.match(read("deploy/synthetic/compose.staff-signin.yaml"),/MEDICURIA_SYNTHETIC_LOGIN_DOMAIN:-\}/);
});
test("every installed account has department letters for its staff ID, and none says demo",()=>{
 const rows=f=>read("deploy/synthetic/init/"+f).split(/\r?\n/).filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
 const letters=new Map(rows("staff-id-prefixes.catalog"));
 for(const [job] of rows("job-accounts.catalog"))assert.ok(letters.has(job),job+" has department letters");
 for(const [who,l] of letters){assert.match(l,/^[A-Z]{2,6}$/,who);assert.notEqual(l,"DEMO");}
});
test("the reviewer account is built on the installation and holds no name; the retired job is gone",()=>{
 assert.match(read("deploy/synthetic/init/job-accounts.sh"),/^account hospitalreviewer "Hospital administrator" orgeditor$/m);
 assert.match(read("deploy/synthetic/init/job-accounts.sh"),/^account hospitalreviewer2 "Hospital director" jobhospitaldirector$/m);
 for(const f of ["job-accounts","job-access","job-account-names"])assert.doesNotMatch(read("deploy/synthetic/init/"+f+".catalog"),/jobaccessadministrator/);
 assert.equal(demoRole("job-accessadministrator"),null);
});

// ---- the one-click job sign-in for reviewers only (MEDICURIA_DEMO_LOGIN_FOR) ------------------------------------------------------------------
// The three real routes run in one pretend browser with a cookie jar. The issuer is a stand-in that follows Issuer.java's rules: a login_hint opens a
// job, marked "reviewer" only when it carried the web server's ticket (tests/synthetic_issuer_staff_signin_test.py proves the ticket itself).
const require=createRequire(new URL("../apps/web/package.json",import.meta.url)),ts=require("typescript");
const SECRET="s".repeat(48),STAFF="https://issuer.test",PROOF="__Host-synq_ops_reviewer",TOKEN="__Host-synq_ops_access";
const seconds=()=>Math.floor(Date.now()/1000);
function browser({mode,secret=SECRET}={}){
 const env={MEDICURIA_DEMO_LOGIN:"true",MEDICURIA_OPS_OIDC_ISSUER:SYNTHETIC_ISSUER,...(mode===undefined?{}:{MEDICURIA_DEMO_LOGIN_FOR:mode})};
 const config={issuer:STAFF,clientId:"web",webOrigin:"https://web.test",clientSecret:secret},jar=new Map(),known={},codes={};let n=0;
 class Reply{constructor(body,status){this.body=body;this.status=status;this.cookies={set:(name,value,o={})=>{if(o.maxAge===0||value==="")jar.delete(name);else jar.set(name,value);(this.options??={})[name]=o;}};}
  static json(body,init={}){return new Reply(body,init.status??200);}static redirect(to,status){return new Reply(String(to),status);}}
 const NAMES={token:TOKEN,csrf:"csrf",state:"state",verifier:"verifier",reviewer:PROOF,demoRole:"role"};
 const load=file=>{
  const js=ts.transpileModule(read("apps/web/app/api/operations/auth/"+file+"/route.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,mod={exports:{}};
  new Function("require","module","exports","process","fetch",js)(name=>{
   if(name==="next/server")return {NextResponse:Reply};
   if(name.endsWith("operations-auth"))return {OPS_COOKIE:NAMES,opsConfig:()=>config,opsCheckOrigin:()=>true,opsCheckCsrf:()=>true,opsRequestOrigin:()=>"https://web.test",opsCallback:()=>"cb",opsEqual:(a,b)=>a===b,opsRandom:()=>"r".repeat(43),
    opsCookieOptions:(o={})=>o,opsDiscovery:async()=>({token_endpoint:"t"}),
    opsBeginLogin:async(login_hint,demo_role)=>{const e={login_hint,demo_role,client_id:"web",redirect_uri:"cb",state:"st",code_challenge:"ch"};return new Reply({hint:login_hint,ticket:demoReviewersOnly(env)?demoTicket(secret,e):undefined},303);}};
   if(name.endsWith("demo-login.mjs"))return {demoLoginEnabled:()=>true,demoReviewersOnly,demoRole};
   if(name.endsWith("reviewer-proof.mjs"))return proofs;
   if(name.endsWith("/reviewer.mjs"))return {isReviewerToken:t=>isReviewerToken(token(known[t]??{}))};
   if(name.endsWith("issuer-keys.mjs"))return {claimsWithKeptKeys:async t=>known[t]?.exp>seconds()?known[t]:null};
   if(name.endsWith("bounded-bytes.mjs"))return bounded;
   if(name.endsWith("session-renewal.mjs"))return {sessionId,reportSignOut:async()=>true};
   if(name.endsWith("auth-navigation-error.mjs"))return {operationsSignInError:(_,status,error)=>new Reply({error},status)};
   if(name.endsWith("synthetic-preview/oidc.mjs"))return {syntheticInProcessEnabled:()=>false};
   if(name.endsWith("return-page.mjs"))return returnPage;
   if(name.endsWith("person-mark.mjs"))return {personMark};
   if(name.endsWith("resting-session.mjs"))return {keepResting:()=>{},restSeconds:()=>43200};
   if(name.endsWith("resume-session"))return {resumeSession:async()=>({state:"ended"})};
   if(name.endsWith("screen-lock-cookies"))return {clearScreenLock:()=>{}};
   if(name.endsWith("check-in/return.mjs"))return {CHECKIN_RETURN_COOKIE:"checkin",checkInPath:()=>null};
   return {};
  },mod,mod.exports,{env},async(_,init)=>({ok:true,json:async()=>({token_type:"Bearer",access_token:codes[new URLSearchParams(init.body).get("code")],expires_in:900})}));
  return mod.exports;
 };
 const start=load("demo-start"),callback=load("callback"),logout=load("logout");
 const cookies={get:name=>jar.has(name)?{value:jar.get(name)}:undefined};
 /** The issuer has decided who this is and how they signed in; the browser comes back. */
 const land=async(persona,how,more={})=>{
  const code="c"+ ++n,t="token-"+n+"-"+"x".repeat(90);
  known[t]={sub:"sub-"+persona,sid:"sid-"+n,exp:seconds()+900,medicuria_persona:persona,...(how?{medicuria_sign_in:how}:{}),...more};codes[code]=t;
  jar.set("state","st");jar.set("verifier","v".repeat(43));
  const res=await callback.GET({nextUrl:{searchParams:new URLSearchParams({state:"st",code})},cookies});assert.equal(res.status,303);
  return res;
 };
 return {jar,known,land,
  /** Chooses a job in the list; returns the status, and follows the redirect when there is one. */
  choose:async(role,more)=>{const before=[...jar],res=await start.POST({cookies,headers:new Headers({"content-type":"application/x-www-form-urlencoded"}),body:new Response("role="+encodeURIComponent(role)).body});
   if(res.status!==303){assert.deepEqual([...jar],before,"a refusal sets and removes nothing");return res.status;}
   await land(res.body.hint,res.body.ticket?"reviewer":null,more);return res.status;},
  out:()=>logout.POST({cookies}),session:()=>known[jar.get(TOKEN)]};
}
test("nothing set, or everyone: anybody opens a job, and the reviewer's mark is the plain one of before",async()=>{
 for(const mode of [undefined,"everyone"]){
  const b=browser({mode});
  assert.equal(await b.choose("job-nurse"),303);assert.equal(b.session().medicuria_persona,"jobnurse");assert.equal(b.jar.has(PROOF),false);
  await b.land("hospitalreviewer","password");assert.equal(b.jar.has(PROOF),false);
  assert.equal(await b.choose("job-nurse"),303);assert.equal(b.jar.get(PROOF),"1");
 }
 assert.deepEqual([undefined,"everyone","reviewers","Everyone","","all"].map(v=>demoReviewersOnly(v===undefined?{}:{MEDICURIA_DEMO_LOGIN_FOR:v})),[false,false,true,true,true,true]);
});
test("reviewers only: a stranger, a member of staff and a made-up cookie open nothing",async()=>{
 for(const mode of ["reviewers","typo"]){
  const b=browser({mode});
  assert.equal(await b.choose("job-nurse"),403);
  b.jar.set(PROOF,"1");assert.equal(await b.choose("job-nurse"),403);
  await b.land("jobnurse","password");assert.equal(b.jar.has(PROOF),false);assert.equal(await b.choose("job-hospitaldirector"),403);
  const mine={sub:"sub-hospitalreviewer",sid:b.session().sid,exp:seconds()+3600};
  for(const forged of ["1",proofs.signReviewerProof("x".repeat(48),mine),Buffer.from(JSON.stringify(mine)).toString("base64url")+"."]){
   b.jar.set(PROOF,forged);assert.equal(await b.choose("job-nurse"),403,forged.slice(0,20));}
 }
});
test("reviewers only: the reviewer who signed in with the password switches twice and signs out for good",async()=>{
 for(const persona of REVIEWER_PERSONAS){
  const b=browser({mode:"reviewers"});
  await b.land(persona,"password");
  assert.equal(await b.choose("job-nurse"),303);assert.equal(b.session().medicuria_persona,"jobnurse");
  assert.equal(await b.choose("job-pharmacist"),303);assert.equal(b.session().medicuria_persona,"jobpharmacist");
  assert.equal(await b.choose("job-nurse"),303,"and back");
  const kept=b.jar.get(PROOF),session=b.jar.get(TOKEN);
  await b.out();assert.equal(b.jar.has(PROOF),false);assert.equal(await b.choose("job-nurse"),403);
  b.jar.set(PROOF,kept);assert.equal(await b.choose("job-nurse"),403,"a kept copy opens nothing without the running session");
  await b.land("jobnurse","password");b.jar.set(PROOF,kept);assert.equal(await b.choose("job-pharmacist"),403,"nor beside the session of somebody else");
  assert.ok(session);
 }
});
test("reviewers only: the hospital director's job account is no reviewer, and neither is a reviewer account opened without a password",async()=>{
 for(const [persona,how] of [["jobhospitaldirector",null],["jobhospitaldirector","password"],["jobhospitaldirector","reviewer"],["hospitalreviewer2",null],["hospitalreviewer2","reviewer"]]){
  const b=browser({mode:"reviewers"});
  await b.land(persona,how);assert.equal(b.jar.has(PROOF),false,persona+" "+how);assert.equal(await b.choose("job-nurse"),403);
 }
});
test("reviewers only: the proof ends with its time and never outlives the first sign-in",async()=>{
 const b=browser({mode:"reviewers"});
 await b.land("hospitalreviewer","password",{session_end:seconds()+1000});
 const value=b.jar.get(PROOF),sid=b.session().sid;
 assert.ok(proofs.readReviewerProof(SECRET,value,sid));
 assert.equal(proofs.readReviewerProof(SECRET,value,sid,Date.now()+proofs.PROOF_SECONDS*1000+1000),null);
 b.jar.set(PROOF,proofs.signReviewerProof(SECRET,{sub:"s",sid,exp:seconds()-1}));assert.equal(await b.choose("job-nurse"),403,"expired");
 b.jar.set(PROOF,value);assert.equal(await b.choose("job-nurse",{}),303);
 const after=proofs.readReviewerProof(SECRET,b.jar.get(PROOF),b.session().sid);
 assert.ok(after.exp<=seconds()+1000,"no later than the end of the sign-in it was given for");
 const o=proofs.proofCookieOptions(after);assert.ok(o.httpOnly&&o.secure&&o.path==="/"&&o.maxAge<=1000);
});
test("reviewers only: without a usable server secret nobody switches",async()=>{
 for(const secret of ["","short"]){
  const b=browser({mode:"reviewers",secret});await b.land("hospitalreviewer","password");
  assert.equal(b.jar.has(PROOF),false);assert.equal(await b.choose("job-nurse"),403);
  assert.throws(()=>demoTicket(secret,{}));
 }
});
test("the page and the menu ask the same question as the start address, and both servers get the same setting",()=>{
 const page=read("apps/web/app/login/page.tsx"),shell=read("apps/web/lib/app-shell/load-shell-state.ts"),compose=read("deploy/synthetic/compose.e2e.yaml");
 assert.match(page,/const demo=demoLoginEnabled\(process\.env\)&&\(!demoReviewersOnly\(process\.env\)\|\|await reviewerHere\(\)\);/);
 assert.match(page,/const roleGroups=!demo\?\[\]:/);assert.match(page,/readReviewerProof\(config\.clientSecret/);
 assert.match(shell,/demoReviewersOnly\(process\.env\)\s*\?readReviewerProof\(/);
 assert.equal(compose.match(/^      MEDICURIA_DEMO_LOGIN_FOR: \$\{MEDICURIA_DEMO_LOGIN_FOR:-everyone\}\r?$/gm).length,2,"the web server and the issuer");
 const lock=read("apps/web/app/api/operations/auth/screen-lock/route.ts");
 assert.equal(lock.match(/OPS_COOKIE\.reviewer/g).length,4,"every end of a session behind the lock clears the proof");
});
