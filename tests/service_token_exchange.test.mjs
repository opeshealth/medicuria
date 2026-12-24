/**
 * One token per backend service: the session token is never forwarded, tokens are kept no longer than the rights in them, and a failure
 * refuses.
 * Needs no database, browser or running service.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {createServiceTokenExchanger} from "../apps/web/lib/service-token-exchange.mjs";

const SESSION="s".repeat(40);
const config={audiences:{MEDICURIA_SCHEDULING_OIDC_AUDIENCE:"aud-scheduling",MEDICURIA_CLINICAL_OIDC_AUDIENCE:"aud-clinical"},clientId:"web",clientSecret:"x".repeat(32),tokenEndpoint:"https://issuer.example/token"};
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const issued=(token,expires=900)=>reply(200,{access_token:token,issued_token_type:"urn:ietf:params:oauth:token-type:access_token",token_type:"Bearer",expires_in:expires});

test("exchange requests exactly the service audience and never forwards the session token",async()=>{
 const calls=[];
 const exchange=createServiceTokenExchanger({fetcher:async(url,init)=>{calls.push(new URLSearchParams(init.body));return issued("t".repeat(40));}});
 const r=await exchange(SESSION,"scheduling",config);
 assert.equal(r.ok,true);assert.notEqual(r.token,SESSION);
 assert.equal(calls[0].get("audience"),"aud-scheduling");
 assert.equal(calls[0].get("grant_type"),"urn:ietf:params:oauth:grant-type:token-exchange");
 assert.equal(calls[0].get("subject_token"),SESSION);
});
test("tokens are cached per audience and refreshed after expiry",async()=>{
 let calls=0,clock=1000;
 const exchange=createServiceTokenExchanger({now:()=>clock,fetcher:async()=>{calls++;return issued("t".repeat(39)+calls);}});
 const first=await exchange(SESSION,"scheduling",config);
 assert.equal((await exchange(SESSION,"scheduling",config)).token,first.token);
 assert.equal(calls,1);
 assert.notEqual((await exchange(SESSION,"clinical",config)).token,first.token);
 assert.equal(calls,2);
 clock+=900*1000;
 await exchange(SESSION,"scheduling",config);
 assert.equal(calls,3);
});
test("the pharmacy service exchanges to its own audience, fails closed without it, and is not capped by the clinical login limit",async()=>{
 const calls=[];
 const exchange=createServiceTokenExchanger({fetcher:async(url,init)=>{calls.push(new URLSearchParams(init.body));return issued("t".repeat(40));}});
 const withPharmacy={...config,audiences:{...config.audiences,MEDICURIA_PHARMACY_OIDC_AUDIENCE:"aud-pharmacy"}};
 const r=await exchange(SESSION,"pharmacy",withPharmacy);
 assert.equal(r.ok,true);assert.notEqual(r.token,SESSION);
 assert.equal(calls[0].get("audience"),"aud-pharmacy");
 assert.equal((await exchange(SESSION,"pharmacy",withPharmacy)).token,r.token);
 assert.equal(calls.length,1,"cached under the pharmacy audience");
 assert.deepEqual({...await createServiceTokenExchanger({fetcher:async()=>{throw new Error("must not be called");}})(SESSION,"pharmacy",config)},{ok:false,status:503,error:"service_token_not_configured"});
});
test("fails closed when unconfigured",async()=>{
 const exchange=createServiceTokenExchanger({fetcher:async()=>{throw new Error("must not be called");}});
 assert.deepEqual({...await exchange(SESSION,"hr",config)},{ok:false,status:503,error:"service_token_not_configured"});
 assert.deepEqual({...await exchange(SESSION,"unknown",config)},{ok:false,status:503,error:"service_token_not_configured"});
 assert.deepEqual({...await exchange(SESSION,"scheduling",{...config,clientSecret:""})},{ok:false,status:503,error:"service_token_not_configured"});
 assert.deepEqual({...await exchange("short","scheduling",config)},{ok:false,status:401,error:"identity_denied"});
});
for(const [name,response,status,error] of [
 ["an audience the persona does not hold",reply(400,{error:"invalid_target"}),403,"service_access_denied"],
 ["a bad session",reply(400,{error:"invalid_grant"}),401,"identity_denied"],
 ["an issuer outage",reply(500,{}),503,"service_token_unavailable"],
 ["a wrong issued type",reply(200,{access_token:"t".repeat(40),issued_token_type:"other",token_type:"Bearer",expires_in:900}),503,"service_token_unavailable"],
 ["a short lifetime",issued("t".repeat(40),10),503,"service_token_unavailable"]
])test("refuses "+name,async()=>{
 const exchange=createServiceTokenExchanger({fetcher:async()=>response});
 assert.deepEqual({...await exchange(SESSION,"scheduling",config)},{ok:false,status,error});
});
test("a network failure is a refusal",async()=>{
 const exchange=createServiceTokenExchanger({fetcher:async()=>{throw new Error("down");}});
 assert.deepEqual({...await exchange(SESSION,"scheduling",config)},{ok:false,status:503,error:"service_token_unavailable"});
});

const b64=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt=claims=>b64({alg:"RS256"})+"."+b64(claims)+".signature-part";
const START=1_800_000_000;
const clinicalToken=(authAge,lifetime=900)=>jwt({auth_time:START-authAge,iat:START,exp:START+lifetime});
function cached(service,token,{limit,clock=START*1000,expires=900}={}){
 let calls=0,time=clock;
 const exchange=createServiceTokenExchanger({now:()=>time,fetcher:async()=>{calls++;return issued(token,expires);}});
 const run=()=>exchange(SESSION,service,{...config,maxLoginAgeSeconds:limit});
 return {run,calls:()=>calls,advance:s=>{time+=s*1000;}};
}
test("a token is not served from memory once the rights in it have ended, though the token itself lives longer",async()=>{
 const c=cached("scheduling",jwt({iat:START,exp:START+900,medicuria_grant_expires:START+600}));
 await c.run();c.advance(570);await c.run();assert.equal(c.calls(),1);
 c.advance(15);await c.run();assert.equal(c.calls(),2,"twenty seconds before the end of the rights a new one is asked for");
});
test("a clinical token is not served from memory once its login reaches the limit",async()=>{
 const c=cached("clinical",clinicalToken(600),{limit:"3600"});
 await c.run();c.advance(800);await c.run();
 assert.equal(c.calls(),1,"inside the login limit the cache is used");
 const near=cached("clinical",clinicalToken(3300),{limit:"3600"});
 await near.run();near.advance(279);await near.run();
 assert.equal(near.calls(),1);
 near.advance(1);await near.run();
 assert.equal(near.calls(),2,"20 seconds before the limit the token leaves the cache, well inside the 840-second cap");
});
test("the 840-second cap and the token's own expiry still apply to an aged login",async()=>{
 const c=cached("clinical",clinicalToken(0,3000),{limit:"86400",expires:3000});
 await c.run();c.advance(839);await c.run();assert.equal(c.calls(),1);
 c.advance(1);await c.run();assert.equal(c.calls(),2);
 const short=cached("clinical",clinicalToken(0,100),{limit:"86400",expires:3000});
 await short.run();short.advance(80);await short.run();assert.equal(short.calls(),2,"exp inside the token wins over a longer expires_in");
});
test("a login already at the limit is exchanged but never cached",async()=>{
 const c=cached("clinical",clinicalToken(3600),{limit:"3600"});
 assert.equal((await c.run()).ok,true);await c.run();
 assert.equal(c.calls(),2);
});
for(const [name,limit] of [["absent",undefined],["blank",""],["zero","0"],["negative","-1"],["not a number","abc"],["fractional","1.5"]])
 test("a clinical token is not cached when the login-age limit is "+name,async()=>{
  const c=cached("clinical",clinicalToken(0),{limit});
  assert.equal((await c.run()).ok,true);await c.run();
  assert.equal(c.calls(),2);
 });
test("a clinical token without a readable auth_time is not cached",async()=>{
 for(const token of ["t".repeat(40),jwt({iat:START,exp:START+900})]){
  const c=cached("clinical",token,{limit:"3600"});
  await c.run();await c.run();
  assert.equal(c.calls(),2);
 }
});
test("other services keep their existing cache without a login-age limit",async()=>{
 const c=cached("scheduling","t".repeat(40));
 await c.run();c.advance(839);await c.run();assert.equal(c.calls(),1);
 c.advance(41);await c.run();assert.equal(c.calls(),2);
});
test("concurrent requests for one session and audience share a single exchange",async()=>{
 let calls=0,release;
 const gate=new Promise(r=>{release=r;});
 const exchange=createServiceTokenExchanger({fetcher:async(url,init)=>{calls++;await gate;return issued("t".repeat(39)+new URLSearchParams(init.body).get("audience").length);}});
 const burst=Array.from({length:15},()=>exchange(SESSION,"scheduling",config));
 const other=exchange(SESSION,"clinical",config);
 const otherSession=exchange("u".repeat(40),"scheduling",config);
 release();
 const results=await Promise.all(burst);
 await other;await otherSession;
 assert.equal(calls,3,"one exchange per session and audience, not one per request");
 assert.ok(results.every(r=>r.ok&&r.token===results[0].token));
});
test("a failed shared exchange is not remembered: the next request asks again",async()=>{
 let calls=0;
 const exchange=createServiceTokenExchanger({fetcher:async()=>{calls++;if(calls===1)throw new Error("down");return issued("t".repeat(40));}});
 const [a,b]=await Promise.all([exchange(SESSION,"scheduling",config),exchange(SESSION,"scheduling",config)]);
 assert.deepEqual({...a},{ok:false,status:503,error:"service_token_unavailable"});
 assert.equal(a,b,"both concurrent callers receive the same refusal");
 assert.equal(calls,1);
 assert.equal((await exchange(SESSION,"scheduling",config)).ok,true);
 assert.equal(calls,2);
});
test("an uncacheable clinical token is shared by concurrent callers but exchanged again afterwards",async()=>{
 const c=cached("clinical",clinicalToken(0),{limit:undefined});
 await Promise.all([c.run(),c.run(),c.run()]);
 assert.equal(c.calls(),1);
 await c.run();
 assert.equal(c.calls(),2);
});
