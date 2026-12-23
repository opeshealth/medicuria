// A session that was signed out, locked or ended by an administrator is not used any longer, and a silent sign-in service sends nobody away.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {markLocked,markUnlocked,reportLock,reportSignOut,sessionRefused} from "../apps/web/lib/session-renewal.mjs";
import {withSessionCheck} from "../apps/web/lib/service-token-exchange.mjs";
const env={MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"http://signin.test",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:"x".repeat(32)};
const T0=Math.floor(Date.now()/1000);let n=0;
const claims=(more={})=>({sub:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",sid:"sign-in-number-"+ ++n,auth_time:T0-900,iat:T0-60,...more});
const token=c=>"h."+Buffer.from(JSON.stringify(c)).toString("base64url")+".s";
const says=(status,body)=>async()=>({status,json:async()=>body});

test("only a clear no refuses; no answer, an older service and a slow one refuse nobody",async()=>{
 const ask=(fetcher,more={})=>sessionRefused(token(claims()),{env,fetcher,...more});
 assert.equal(await ask(says(200,{allowed:false})),true);assert.equal(await ask(says(200,{allowed:true})),false);
 assert.equal(await ask(says(404,{allowed:false})),false);assert.equal(await ask(says(503,{})),false);
 assert.equal(await ask(async()=>{throw new Error("down");}),false);
 assert.equal(await ask(()=>new Promise(()=>{}),{wait:20}),false);
 assert.equal(await sessionRefused(token(claims()),{env:{},fetcher:says(200,{allowed:false})}),false,"no sign-in service here");
 for(const bad of ["","a.b",undefined])assert.equal(await sessionRefused(bad,{env}),false);
});
test("many reads at once ask once; an old answer serves while the next is fetched",async()=>{
 let time=T0*1000,asked=0,allowed=true;const t=token(claims());
 const at={env,now:()=>time,fetcher:async(url,init)=>{asked++;assert.equal(url,"http://signin.test/internal/session-state");assert.match(init.body,/^user_ref=.*&session_id=sign-in-number-\d+&signed_in_at=\d+$/);return {status:200,json:async()=>({allowed})};}};
 assert.deepEqual(await Promise.all([1,2,3].map(()=>sessionRefused(t,at))),[false,false,false]);assert.equal(asked,1);
 allowed=false;time+=21_000;assert.equal(await sessionRefused(t,at),false,"no wait for the new answer");
 await new Promise(r=>setTimeout(r,5));assert.equal(await sessionRefused(t,at),true);assert.equal(asked,2);
});
test("an answer about one token says nothing about another token of the same session",async()=>{
 const c=claims();
 assert.equal(await sessionRefused(token({...c,auth_time:1}),{env,fetcher:says(200,{allowed:false})}),true);
 assert.equal(await sessionRefused(token(c),{env,fetcher:says(200,{allowed:true})}),false);
});
test("a sign-out counts at once, also when it could not be reported; the other computer stays signed in",async()=>{
 const c=claims(),other=claims();
 assert.equal(await reportSignOut(c,{env:{}}),false);
 assert.equal(await sessionRefused(token(c),{env:{}}),true);assert.equal(await sessionRefused(token(other),{env:{}}),false);
});
test("a locked session opens nothing until the PIN; a token from after the lock works on every copy of the web server",async()=>{
 const c=claims();markLocked(c);
 assert.equal(await sessionRefused(token(c),{env:{}}),true);
 assert.equal(await sessionRefused(token({...c,iat:T0+60}),{env:{}}),false);
 markUnlocked(c);assert.equal(await sessionRefused(token(c),{env:{}}),false);
});
test("the sign-in service keeps the lock: after a restart the session is refused, and it opens at once after the PIN",async()=>{
 const c=claims(),t=token(c),sent=[];let locked=false;
 const fetcher=async(url,init)=>{sent.push(url);if(url.endsWith("/session-lock")){assert.match(init.body,/^user_ref=.*&session_id=sign-in-number-\d+$/);locked=true;return {status:200};}return {status:200,json:async()=>({allowed:!locked})};};
 // markLocked is left out on purpose: this is the web server that was started again and remembers nothing.
 assert.equal(await reportLock(c,{env,fetcher}),true);assert.deepEqual(sent,["http://signin.test/internal/session-lock"]);
 assert.equal(await sessionRefused(t,{env,fetcher}),true);
 locked=false;markUnlocked(c);assert.equal(await sessionRefused(t,{env,fetcher}),false);
 assert.equal(await reportLock(c,{env,fetcher:async()=>({status:404})}),false,"an older sign-in service does not stop the lock");
 assert.equal(await reportLock(c,{env,fetcher:async()=>{throw new Error("down");}}),false);
});
test("a refused session gets no service token, also not one still in memory",async()=>{
 let refused=false,used=0;const exchange=withSessionCheck(async()=>{used++;return {ok:true,token:"kept"};},async()=>refused);
 assert.deepEqual(await exchange("t","clinical",{}),{ok:true,token:"kept"});
 refused=true;assert.deepEqual(await exchange("t","clinical",{}),{ok:false,status:401,error:"identity_denied"});assert.equal(used,1);
});

// ---- cookies and addresses (lib/operations-auth.ts) ---------------------------------------------------------------------------
const require=createRequire(new URL("../apps/web/package.json",import.meta.url)),ts=require("typescript");
function auth({demo=true,preview=false}={}){
 const src=readFileSync(new URL("../apps/web/lib/operations-auth.ts",import.meta.url),"utf8"),mod={exports:{}};
 const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const set={},to=[];
 new Function("require","module","exports","process","fetch",js)(name=>{
  if(name==="node:crypto")return require("node:crypto");
  if(name==="next/server")return {NextResponse:{redirect:url=>{to.push(url);return {cookies:{set:(k,v,o)=>{set[k]=o;}}};}}};
  if(name.endsWith("demo-login.mjs"))return {demoLoginEnabled:()=>demo,demoReviewersOnly:()=>false};
  if(name.endsWith("oidc.mjs"))return {syntheticInProcessEnabled:()=>preview};
  return {demoTicket:()=>"",installSyntheticPreviewFetch:()=>false};
 },mod,mod.exports,{env:{MEDICURIA_OPS_OIDC_ISSUER:"https://h.test:13443/oidc",MEDICURIA_OPS_OIDC_CLIENT_ID:"web",MEDICURIA_OPS_WEB_ORIGIN:"https://h.test:13443",MEDICURIA_OPS_API_ORIGIN:"https://api.test"}},
  async()=>({ok:true,json:async()=>({issuer:"https://h.test:13443/oidc",authorization_endpoint:"https://h.test:13443/oidc/authorize",token_endpoint:"https://h.test:13443/oidc/token"})}));
 return {...mod.exports,set,to};
}
const from=(host,origin,proto="https")=>({headers:new Headers({host,"x-forwarded-host":host,"x-forwarded-proto":proto,...(origin?{origin}:{})}),nextUrl:new URL("https://inner.test")});
test("no session cookie is sent to other sites, except in the in-process preview",()=>{
 const lax=auth(),site=auth({demo:false}),preview=auth({preview:true});
 assert.equal(lax.opsCookieOptions().sameSite,"lax");assert.equal(lax.opsCookieOptions({sameSite:"strict"}).sameSite,"lax");
 assert.equal(lax.opsCookieOptions({sameSite:"strict",path:"/api/x"}).sameSite,"strict");
 assert.equal(site.opsCookieOptions({sameSite:"strict"}).sameSite,"strict");assert.equal(preview.opsCookieOptions({sameSite:"strict"}).sameSite,"none");
 for(const a of [lax,site,preview])assert.ok(a.opsCookieOptions().secure&&a.opsCookieOptions().httpOnly);
});
test("only the hospital's own address, or this computer, is accepted; any other host name leads to the configured address",()=>{
 const a=auth(),config=a.opsConfig(),home="https://h.test:13443";
 for(const [host,want,proto] of [["h.test:13443",home],["h.test","https://h.test"],["localhost:3999","http://localhost:3999","http"],["evil.test",home],["h.test.evil.test",home],["h.test@evil.test",home],["h.test:13443",home,"http"]])
  assert.equal(a.opsRequestOrigin(from(host,null,proto),config),want,host);
 assert.equal(a.opsCheckOrigin(from("h.test:13443",home),config),true);assert.equal(a.opsCheckOrigin(from("h.test","https://h.test"),config),true);
 assert.equal(a.opsCheckOrigin(from("localhost:3999","http://localhost:3999","http"),config),true);
 assert.equal(a.opsCheckOrigin(from("evil.test","https://evil.test"),config),false);assert.equal(a.opsCheckOrigin(from("h.test:13443","https://evil.test"),config),false);
 assert.equal(auth({demo:false}).opsCheckOrigin(from("localhost:3999","http://localhost:3999"),config),false);
});
test("the sign-in request carries state and the PKCE challenge, and no value that nothing checks",async()=>{
 const a=auth();await a.opsBeginLogin();
 const q=a.to[0].searchParams;assert.ok(q.get("state")&&q.get("code_challenge"));assert.equal(q.get("code_challenge_method"),"S256");assert.equal(q.has("nonce"),false);
 assert.deepEqual(Object.values(a.set).map(o=>o.sameSite),["lax","lax"]);
});
