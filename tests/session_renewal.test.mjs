// The length of a staff sign-in: a person who works stays signed in for a shift with short sessions that are renewed after a new check of the
// account; a lock, a sign-out and the hospital's longest sign-in end it. The issuer's own rules: tests/synthetic_issuer_staff_signin_test.py.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
import * as renewal from "../apps/web/lib/session-renewal.mjs";
import {createKeeper,nextLook,oneAtATime,sessionNotice} from "../apps/web/components/app-shell/session-keeper.mjs";
import * as resting from "../apps/web/lib/app-shell/resting-session.mjs";
import {workspaceScopeKey} from "../apps/web/lib/app-shell/scope-key.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const ts=createRequire(path.join(root,"apps/web/package.json"))("typescript");
const TOKEN="__Host-synq_ops_access",CSRF="__Host-synq_ops_csrf",HELD="__Secure-medicuria_screen_lock",REST="__Secure-medicuria_resting",MARKER="medicuria_screen_locked",LOCK="/api/operations/auth/screen-lock";
const now=()=>Math.floor(Date.now()/1000);
const reply=(status,body)=>({status,ok:status===200,json:async()=>body});

/** Loads a route with small stand-ins; tokens are names of claims in `known`. */
function route(file,{known,answer,ended=[],channel=null,issuer=true,refused=false}){
 const js=ts.transpileModule(read(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 class Reply{constructor(body,status){this.body=body;this.status=status;this.set={};this.cookies={set:(name,value,options)=>{this.set[name]={value,...options};}};}
  static json(body,init={}){return new Reply(body,init.status??200);} static redirect(to,status){return new Reply(String(to),status);}}
 const calls=[],mod={exports:{}};
 const ops={OPS_COOKIE:{token:TOKEN,csrf:CSRF,state:"s",verifier:"v",reviewer:"r",demoRole:"d"},opsConfig:()=>({issuer:"i",clientId:"web",clientSecret:"secret"}),opsCheckOrigin:()=>true,opsCheckCsrf:()=>true,
  opsCookieOptions:(extra={})=>({httpOnly:true,path:"/",sameSite:"lax",...extra}),opsDiscovery:async()=>{if(!issuer)throw new Error("unreachable");return {token_endpoint:"https://issuer.test/token"};}};
 const clear=response=>{response.cookies.set(HELD,"",{maxAge:0});response.cookies.set(MARKER,"",{maxAge:0});response.cookies.set(REST,"",{maxAge:0});};
 new Function("require","module","exports",js)(name=>{
  if(name==="next/server")return {NextResponse:Reply};
  if(name.endsWith("operations-auth"))return ops;
  if(name.endsWith("issuer-keys.mjs"))return {claimsWithKeptKeys:async token=>known[token]&&known[token].exp>now()?known[token]:null};
  if(name.endsWith("screen-lock-cookies"))return {HELD_SESSION:HELD,clearScreenLock:clear};
  if(name.endsWith("screen-lock.mjs"))return {LOCKED_MARKER:MARKER,SCREEN_LOCK_ROUTE:LOCK};
  if(name.endsWith("scope-key.mjs"))return {sessionTag:(sub,at)=>sub+":"+(at??"")};
  if(name.endsWith("return-page.mjs"))return {clearReturnPage:response=>{for(const n of ["return","person"])response.cookies.set(n,"",{maxAge:0});}};
  if(name.endsWith("session-renewal.mjs"))return {...renewal,signinChannel:()=>channel,reportSignOut:async claims=>{ended.push(claims?.sid??null);return true;},renewToken:async token=>{calls.push(token);return answer;}};
  if(name.endsWith("resting-session.mjs"))return resting;
  if(name.endsWith("resume-session"))return {resumeSession:request=>resting.resume(request.cookies.get(REST)?.value,{refused:async()=>refused,
   renew:async token=>{if(!issuer)throw new Error("unreachable");calls.push(token);return answer;},verify:async token=>known[token]&&known[token].exp>now()?known[token]:null})};
  throw new Error("unexpected "+name);
 },mod,mod.exports);
 const ask=(cookies,body)=>mod.exports.POST({cookies:{get:name=>name in cookies?{value:cookies[name]}:undefined},json:async()=>body});
 return {ask,calls,ended};
}
const session=(left,more={})=>({sub:"person-a",sid:"sign-in-one-0001",exp:now()+left,...more});
const LOCK_FILE="apps/web/app/api/operations/auth/screen-lock/route.ts";

test("a session close to its end gets the next short token; the form token keeps its value for the other tabs",async()=>{
 const {ask,calls}=route(LOCK_FILE,{known:{old:session(500),next:session(900,{session_end:now()+7200})},answer:{state:"renewed",token:"next"}});
 const res=await ask({[TOKEN]:"old",[CSRF]:"form-token"},{action:"renew"});
 assert.deepEqual(calls,["old"]);
 assert.equal(res.body.state,"active");assert.equal(res.body.person,"person-a");assert.ok(res.body.expiresIn>890&&res.body.endsIn>7190);
 assert.equal(res.set[TOKEN].value,"next");assert.ok(res.set[TOKEN].httpOnly&&res.set[TOKEN].maxAge<=900);assert.equal(res.set[TOKEN].sameSite,"strict");
 assert.equal(res.set[CSRF].value,"form-token");assert.equal(res.set[CSRF].httpOnly,false);
 assert.ok(!JSON.stringify(res.body).includes("next"),"the token never reaches the page");
});

test("a fresh session is kept without asking the issuer, so many tabs cost nothing",async()=>{
 const {ask,calls}=route(LOCK_FILE,{known:{old:session(850)},answer:{state:"renewed",token:"next"}});
 const res=await ask({[TOKEN]:"old",[CSRF]:"f"},{action:"renew"});
 assert.equal(res.body.state,"active");assert.deepEqual(calls,[]);assert.deepEqual(res.set,{});
});

test("behind the lock the held session is renewed and stays held: the page gets no session",async()=>{
 const {ask}=route(LOCK_FILE,{known:{held:session(300),stray:session(300),next:session(900)},answer:{state:"renewed",token:"next"}});
 const res=await ask({[HELD]:"held",[MARKER]:"1",[TOKEN]:"stray",[CSRF]:"f"},{action:"renew"});
 assert.equal(res.set[HELD].value,"next");assert.equal(res.set[HELD].path,LOCK);assert.equal(res.set[MARKER].value,"1");
 assert.equal(res.set[TOKEN].value,"");assert.equal(res.set[TOKEN].maxAge,0);
 assert.ok(renewal.sessionLocked(session(900,{iat:now()-1})),"the new token opens no page before the PIN");renewal.markUnlocked(session(1));
 const none=await ask({[MARKER]:"1",[TOKEN]:"stray",[CSRF]:"f"},{action:"renew"});
 assert.equal(none.body.state,"ended","a lock without its held session renews nothing");
});

test("a refused account loses the session at once; no answer changes nothing",async()=>{
 const refused=await route(LOCK_FILE,{known:{old:session(500)},answer:{state:"ended"}}).ask({[TOKEN]:"old",[CSRF]:"f"},{action:"renew"});
 assert.equal(refused.body.state,"ended");assert.equal(refused.set[TOKEN].maxAge,0);
 const silent=await route(LOCK_FILE,{known:{old:session(500)},answer:{state:"unavailable"}}).ask({[TOKEN]:"old",[CSRF]:"f"},{action:"renew"});
 assert.equal(silent.body.state,"waiting");assert.ok(silent.body.expiresIn<=500);assert.deepEqual(silent.set,{});
 const away=await route(LOCK_FILE,{known:{old:session(500)},issuer:false}).ask({[TOKEN]:"old",[CSRF]:"f"},{action:"renew"});
 assert.deepEqual([away.body.state,away.body.person],["waiting","person-a"],"the issuer cannot be reached: the answer still names the person, so their other tabs open");assert.deepEqual(away.set,{});
 const gone=await route(LOCK_FILE,{known:{old:session(-1)},answer:{state:"renewed",token:"old"}}).ask({[TOKEN]:"old",[CSRF]:"f"},{action:"renew"});
 assert.equal(gone.body.state,"ended","a session that has run out is never revived");
});

/** A token as it lies in the browser: only its middle part is read there, and nothing is opened with it. */
const slept=(more={})=>"h."+Buffer.from(JSON.stringify(session(-3000,more))).toString("base64url")+".s";

test("after the device slept the sign-in goes on with a new short token; only the issuer says so, for the same person and sign-in",async()=>{
 const token=slept(),known={next:session(900,{session_end:now()+7200})};
 const {ask,calls}=route(LOCK_FILE,{known,answer:{state:"renewed",token:"next"}});
 const res=await ask({[REST]:token,[CSRF]:"form-token"},{action:"renew"});
 assert.deepEqual(calls,[token]);assert.equal(res.body.state,"active");assert.equal(res.body.resumed,true);assert.equal(res.body.person,"person-a");
 assert.equal(res.set[TOKEN].value,"next");assert.ok(res.set[TOKEN].maxAge<=900,"the session cookie stays short");
 assert.equal(res.set[REST].value,"next");assert.equal(res.set[REST].path,"/api/operations/auth","no page and no proxy receives it");assert.ok(res.set[REST].httpOnly&&res.set[REST].sameSite==="strict"&&res.set[REST].maxAge>7100&&res.set[REST].maxAge<=7200);
 assert.equal(res.set[CSRF].value,"form-token");assert.ok(res.set[CSRF].maxAge>7100);
 for(const other of [{sub:"person-b"},{sid:"another-sign-in-2"}]){
  const wrong=await route(LOCK_FILE,{known:{next:session(900,other)},answer:{state:"renewed",token:"next"}}).ask({[REST]:token,[CSRF]:"f"},{action:"renew"});
  assert.equal(wrong.body.state,"waiting");assert.deepEqual(wrong.set,{});}
 const late=await route(LOCK_FILE,{known,answer:{state:"ended"}}).ask({[REST]:token,[CSRF]:"f"},{action:"renew"});
 assert.equal(late.body.state,"ended");assert.equal(late.set[REST].maxAge,0);assert.equal(late.set[TOKEN],undefined);
 const away=await route(LOCK_FILE,{known,issuer:false}).ask({[REST]:token,[CSRF]:"f"},{action:"renew"});
 assert.equal(away.body.state,"waiting");assert.deepEqual(away.set,{},"no answer changes nothing");
});

test("a resting sign-in is never a way around the lock or a sign-out",async()=>{
 const token=slept(),known={old:session(500),next:session(900)},answer={state:"renewed",token:"next"};
 const gone=route(LOCK_FILE,{known,answer,refused:true}),no=await gone.ask({[REST]:token,[CSRF]:"f"},{action:"renew"});
 assert.equal(no.body.state,"ended");assert.deepEqual(gone.calls,[],"locked or signed out elsewhere: the issuer is not even asked");
 const behind=route(LOCK_FILE,{known,answer}),held=await behind.ask({[REST]:token,[MARKER]:"1",[CSRF]:"f"},{action:"renew"});
 assert.equal(held.body.state,"ended");assert.deepEqual(behind.calls,[]);
 const env={MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"http://signin.test",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:"x".repeat(32)},channel=renewal.signinChannel(env);
 const lock=await route(LOCK_FILE,{known,answer,channel}).ask({[TOKEN]:"old",[REST]:token,[CSRF]:"f"},{action:"lock"});
 assert.equal(lock.set[REST].maxAge,0,"the lock leaves no resting copy");
 const woke=await route(LOCK_FILE,{known,answer,channel}).ask({[REST]:token,[CSRF]:"f"},{action:"lock"});
 assert.equal(woke.body.locked,true);assert.equal(woke.set[HELD].value,"next");assert.equal(woke.set[REST].maxAge,0);renewal.markUnlocked(session(1));
 const out=route("apps/web/app/api/operations/auth/logout/route.ts",{known,answer}),bye=await out.ask({[REST]:token,[CSRF]:"f"},{});
 assert.deepEqual(out.ended,["sign-in-one-0001"],"signing out after a rest ends it for good");assert.equal(bye.set[REST].maxAge,0);
});

test("only a staff page of this site is opened after a rest",()=>{
 for(const ok of ["/workforce","/workforce/billing/billing-account?tab=prices","/platform/x"])assert.equal(resting.resumeTarget(ok),ok);
 for(const bad of [null,"","/login","//evil.test/workforce","https://evil.test/workforce","/workforce//evil.test","/workforce\\evil","/workforcex","/api/x"])assert.equal(resting.resumeTarget(bad),null,String(bad));
 const proxy=read("apps/web/proxy.ts");assert.match(proxy,/next-router-prefetch/,"a page fetched ahead is no use of the screen");
 assert.ok(proxy.indexOf('LOCKED_MARKER)?.value==="1"')<proxy.indexOf("new URL(RESUME_ROUTE"),"the lock comes first");
});

test("a renewal never changes the person or the sign-in",async()=>{
 for(const other of [{sub:"person-b"},{sid:"another-sign-in-2"}]){
  const res=await route(LOCK_FILE,{known:{old:session(500),next:session(900,other)},answer:{state:"renewed",token:"next"}}).ask({[TOKEN]:"old",[CSRF]:"f"},{action:"renew"});
  assert.equal(res.body.state,"waiting");assert.deepEqual(res.set,{});
 }
});

test("the right PIN gives a new short token of the same sign-in, and the held one when the issuer does not answer",async()=>{
 const env={MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"http://signin.test",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:"x".repeat(32)},fetched=globalThis.fetch;
 globalThis.fetch=async()=>reply(200,{result:"ok"});
 try{
  const open=async answer=>{
   const known={held:session(300,{iat:now()-600}),next:session(900,{iat:now()})},page=route(LOCK_FILE,{known,answer,channel:renewal.signinChannel(env)});
   await page.ask({[TOKEN]:"held",[CSRF]:"f"},{action:"lock"});assert.ok(renewal.sessionLocked(known.held));
   const waiting=await page.ask({[TOKEN]:"held",[CSRF]:"f"},{action:"renew"});assert.equal(waiting.body.state,"waiting","a locked session is not renewed without its lock");assert.deepEqual(waiting.set,{});
   const res=await page.ask({[HELD]:"held",[MARKER]:"1",[CSRF]:"f"},{action:"unlock",pin:"739204"});
   return {res,locked:renewal.sessionLocked(known.held)};
  };
  const fresh=await open({state:"renewed",token:"next"});
  assert.equal(fresh.res.body.result,"ok");assert.equal(fresh.res.set[TOKEN].value,"next");assert.equal(fresh.res.set[TOKEN].sameSite,"strict");assert.ok(fresh.res.set[TOKEN].maxAge>890&&fresh.res.set[CSRF].value==="f");
  assert.equal(fresh.locked,false);assert.equal(fresh.res.set[HELD].maxAge,0);
  const same=await open({state:"unavailable"});assert.equal(same.res.set[TOKEN].value,"held");assert.equal(same.locked,false);
  const gone=await open({state:"ended"});assert.deepEqual(gone.res.body,{result:"refused",signOut:true});assert.equal(gone.res.set[TOKEN],undefined);
  renewal.markUnlocked(session(1));
 }finally{globalThis.fetch=fetched;}
});

test("sign-out, from the menu and from the lock screen, ends that session for good",async()=>{
 const out=route("apps/web/app/api/operations/auth/logout/route.ts",{known:{old:session(500)}});
 const res=await out.ask({[TOKEN]:"old",[CSRF]:"f"},{});
 assert.deepEqual(res.body,{signedOut:true});assert.equal(res.set[TOKEN].maxAge,0);assert.deepEqual(out.ended,["sign-in-one-0001"]);
 const lock=route(LOCK_FILE,{known:{held:session(500)}});
 await lock.ask({[HELD]:"held",[MARKER]:"1",[CSRF]:"f"},{action:"signout"});
 assert.deepEqual(lock.ended,["sign-in-one-0001"]);
 assert.match(read("apps/web/app/api/operations/auth/callback/route.ts"),/if\(before\)await reportSignOut\(/,"a new sign-in ends the one this browser had");
});

test("the call to the issuer: one for equal requests, ended only when it says so, never a guess",async()=>{
 const long="t".repeat(90),at={tokenEndpoint:"https://issuer.test/token",clientId:"web",clientSecret:"secret"};
 let asked=0,form;
 const fetcher=async(url,init)=>{asked++;form=new URLSearchParams(init.body);await new Promise(r=>setTimeout(r,5));return reply(200,{token_type:"Bearer",access_token:long});};
 const both=await Promise.all([renewal.renewToken("same",{...at,fetcher}),renewal.renewToken("same",{...at,fetcher})]);
 assert.equal(asked,1);assert.deepEqual(both,[{state:"renewed",token:long},{state:"renewed",token:long}]);
 assert.equal(form.get("grant_type"),renewal.RENEWAL_GRANT);assert.equal(form.get("subject_token"),"same");
 const say=async answer=>(await renewal.renewToken("x",{...at,fetcher:answer})).state;
 assert.equal(await say(async()=>reply(403,{error:"access_denied"})),"ended");
 assert.equal(await say(async()=>reply(400,{error:"invalid_grant"})),"unavailable","an issuer that does not know renewals signs nobody out");
 assert.equal(await say(async()=>reply(503,{error:"temporarily_unavailable"})),"unavailable");
 assert.equal(await say(async()=>{throw new Error("down");}),"unavailable");
});

test("a sign-out is reported with the server's own secret for the checked session, and a failure is not an error",async()=>{
 const env={MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"http://signin.test",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:"x".repeat(32)};
 let sent;
 assert.equal(await renewal.reportSignOut(session(100),{env,fetcher:async(url,init)=>{sent={url,init};return reply(200,{});}}),true);
 assert.equal(sent.url,"http://signin.test/internal/session-end");assert.equal(String(sent.init.body),"user_ref=person-a&session_id=sign-in-one-0001");
 assert.equal(await renewal.reportSignOut(session(100),{env,fetcher:async()=>{throw new Error("down");}}),false);
 assert.equal(await renewal.reportSignOut(session(100),{env:{}}),false);
 assert.equal(await renewal.reportSignOut(null,{env}),false);
});

test("the page asks only while the person uses it, once at a time, and not before it is due",async()=>{
 let time=0,used=true,asked=0,open;const shown=[];
 const keeper=createKeeper({now:()=>time,inUse:()=>used,show:a=>shown.push(a.state),ask:()=>{asked++;return new Promise(r=>{open=r;});}});
 const first=keeper.look();await keeper.look();assert.equal(asked,1);
 open({state:"active",expiresIn:900});await first;
 time=299_000;await keeper.look();assert.equal(asked,1,"not due yet");
 time=301_000;used=false;await keeper.look();assert.equal(asked,1,"an unused screen is not kept signed in");
 used=true;const second=keeper.look();assert.equal(asked,2);
 open(null);await second;assert.equal(shown.at(-1),"waiting");
 time=301_000+61_000;const third=keeper.look();open(null);await third;
 time=900_000;const last=keeper.look();open(null);await last;assert.equal(shown.at(-1),"ended","without an answer the page counts down by itself");
 assert.equal(nextLook(0,{state:"active",expiresIn:620}),60_000);assert.equal(nextLook(0,null),60_000);
});

test("lock, unlock, sign-out and renewal never overlap in one browser",async()=>{
 const names=[];assert.equal(await oneAtATime(async()=>7,{request:(name,work)=>{names.push(name);return work();}}),7);
 assert.deepEqual(names,["medicuria-session"]);assert.equal(await oneAtATime(async()=>8,null),8,"an old browser still works");
 const shell=read("apps/web/components/app-shell/AppShell.tsx"),lock=read("apps/web/components/app-shell/ScreenLock.tsx"),keeper=read("apps/web/components/app-shell/SessionKeeper.tsx");
 assert.match(shell,/oneAtATime\(\(\)=>fetch\(SCREEN_LOCK_ROUTE/);assert.match(shell,/oneAtATime\(\(\)=>fetch\("\/api\/operations\/auth\/logout"/);
 assert.equal(lock.match(/oneAtATime\(\(\)=>fetch\(/g).length,2);assert.match(keeper,/oneAtATime\(async\(\)=>\{[^}]*await askSession\(\)/);
});

test("the end is said in words, English and French, and the typed form stays; another person's session reads the page again",()=>{
 assert.deepEqual(sessionNotice({state:"active",expiresIn:900,endsIn:null},"a"),{show:"none"});
 assert.deepEqual(sessionNotice({state:"active",person:"a",expiresIn:540,endsIn:540},"a"),{show:"soon",minutes:9});
 assert.deepEqual(sessionNotice({state:"waiting",person:"a",expiresIn:400,endsIn:null},"a"),{show:"none"});
 assert.deepEqual(sessionNotice({state:"waiting",person:"a",expiresIn:100,endsIn:9000},"a"),{show:"soon",minutes:2});
 assert.deepEqual(sessionNotice({state:"ended"},"a"),{show:"ended"});
 assert.deepEqual(sessionNotice({state:"active",person:"b",expiresIn:900},"a"),{show:"reload"});
 const src=read("apps/web/components/app-shell/SessionKeeper.tsx");
 assert.match(src,/Your sign-in has ended\. What you typed is still on this page/);assert.match(src,/Votre connexion est terminée\. Votre saisie est encore sur cette page/);
 assert.match(src,/role="alert"/);assert.match(src,/target="_blank" rel="noopener"/);
 assert.equal((src.match(/window\.location/g)||[]).length,1,"only another person's session reloads the page");
});

test("a renewed token does not empty the open forms; another sign-in or other rights do",()=>{
 const scope=more=>({service:"operations",scope:{sub:"a",medicuria_permissions:["m22:read"],auth_time:1,medicuria_grant_expires:2,exp:3,...more}});
 const key=workspaceScopeKey("sid:one",scope({}));
 assert.equal(workspaceScopeKey("sid:one",scope({auth_time:9,medicuria_grant_expires:9,exp:9})),key);
 assert.notEqual(workspaceScopeKey("sid:two",scope({})),key);
 assert.notEqual(workspaceScopeKey("sid:one",scope({medicuria_permissions:[]})),key);
 assert.match(read("apps/web/lib/app-shell/load-shell-state.ts"),/workspaceScopeKey\(typeof claims\?\.sid==="string"\?"sid:"\+claims\.sid:token,/);
});

test("the longest sign-in is one hospital setting: 12 hours, the same in the register, the database, the contract and the Settings page",()=>{
 const [setting]=JSON.parse(read("registers/facility-settings.d/session-length.json"));
 assert.deepEqual([setting.key,setting.default,setting.min,setting.max],["m33.session.maxHours",12,1,24]);
 const sql=read("services/staff-signin/db/migration/V438__session_length.sql");
 assert.match(sql,/session_max_hours smallint NOT NULL DEFAULT 12 CHECK\(session_max_hours BETWEEN 1 AND 24\)/);
 const earlier=read("services/staff-signin/db/migration/V435__one_time_password_expiry.sql").split("audit_kind_check CHECK")[1].match(/'[A-Z_]+'/g);
 for(const kind of earlier)assert.ok(sql.includes(kind),kind+" stays an audit kind");
 assert.match(read("contracts/openapi/medicuria-staff-signin-v1.yaml"),/maxHours: \{type: integer, minimum: 1, maximum: 24, default: 12\}/);
 for(const file of ["apps/web/lib/identity-and-access/workforce-proxy.mjs","services/staff-signin/src/main/java/org/medicuria/signin/AdminSettingsStore.java"])assert.match(read(file),/"appr", "hrs"/);
 assert.match(read("apps/web/lib/identity-and-access/admin-it/spec.ts"),/"k":"hrs"/);
 assert.ok(read("apps/web/lib/facility-configuration/facility-settings.json").includes("m33.session.maxHours"));
});

test("the preview issuer renews its own signed token only",async()=>{
 const {handleSyntheticTokenPost,issueSyntheticAuthCode,decodeSyntheticToken}=await import("../apps/web/lib/synthetic-preview/oidc.mjs");
 const {createHash}=await import("node:crypto"),env={MEDICURIA_OPS_OIDC_CLIENT_ID:"web"},verifier="v".repeat(43);
 const post=fields=>handleSyntheticTokenPost(new URLSearchParams({client_id:"web",...fields}).toString(),env);
 const code=issueSyntheticAuthCode({roleId:"doctor",clientId:"web",redirectUri:"r",codeChallenge:createHash("sha256").update(verifier,"ascii").digest("base64url")});
 const first=post({grant_type:"authorization_code",code,code_verifier:verifier}).body.access_token;
 const next=post({grant_type:renewal.RENEWAL_GRANT,subject_token:first});
 assert.equal(next.status,200);const a=decodeSyntheticToken(first),b=decodeSyntheticToken(next.body.access_token);
 assert.ok(renewal.sameSession(a,b));assert.equal(b.auth_time,a.auth_time);assert.equal(b.session_end,a.auth_time+43200);
 assert.equal(post({grant_type:renewal.RENEWAL_GRANT,subject_token:first.slice(0,-6)+"AAAAAA"}).status,400);
});

test("a 503 for want of the sign-in service says its cause in the server log, once a minute, without the secret",()=>{
 const said=[],log=line=>said.push(line),url="http://staff-signin:8095",secret="s".repeat(40),at=(found,env,now)=>renewal.signinFault("the screen lock",found,{env,log,now});
 at(undefined,{},1e6);at(undefined,{MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:url},1e6);
 at(undefined,{MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:url,MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE:"no-such-folder/secret"},1e6);
 at(undefined,{MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"ftp://x",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:secret},1e6);
 at(500,{},1e6);at(Object.assign(new TypeError("fetch failed "+secret),{cause:{code:"ECONNREFUSED"}}),{},1e6);
 for(const [i,word] of ["no address","secret is missing","ENOENT","not valid","answered 500","ECONNREFUSED"].entries())assert.ok(said[i].includes(word),said[i]);
 at(500,{},1e6+59000);assert.equal(said.length,6,"the same cause is not repeated within a minute");
 at(500,{},1e6+61000);assert.equal(said.length,7);
 assert.ok(!said.join("\n").includes(secret));
});
