import assert from "node:assert/strict";
import test from "node:test";
import {createServiceTokenExchanger} from "../apps/web/lib/service-token-exchange.mjs";

const SESSION="s".repeat(40);
const config={audiences:{SYNQORIA_SCHEDULING_OIDC_AUDIENCE:"aud-scheduling",SYNQORIA_CLINICAL_OIDC_AUDIENCE:"aud-clinical"},clientId:"web",clientSecret:"x".repeat(32),tokenEndpoint:"https://issuer.example/token"};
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
