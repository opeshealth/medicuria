import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {AUDIENCE_ENV,createServiceTokenExchanger} from "../apps/web/lib/service-token-exchange.mjs";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const route=(dir)=>readFileSync(join(root,"apps/web/app/api",dir,"proxy/[...segments]/route.ts"),"utf8");

// Each browser-to-service route and the service whose audience it must exchange for.
const ROUTES=[["m15","operations"],["m19","operations"],["m36","operations"],["insurance","insurance"],["specialty","specialty"]];

for(const [dir,service] of ROUTES){
 test(`${dir}: the browser session token is exchanged for the ${service} audience and never forwarded`,()=>{
  const src=route(dir);
  assert.match(src,/import \{serviceBearer\} from "[./]+\/lib\/service-token";/,"uses the shared exchange wrapper");
  assert.match(src,new RegExp(`serviceBearer\\(session,"${service}"\\)`),"exchanges for this service's audience");
  // The cookie value is held in `session` and used only as the subject of the exchange.
  const authorization=[...src.matchAll(/"Authorization":"Bearer "\+(\w+)/g)].map(m=>m[1]);
  assert.equal(authorization.length,1,"exactly one upstream Authorization header");
  assert.notEqual(authorization[0],"session","the session token must never be the upstream bearer");
  assert.match(src,/const (token|access)=exchange\.token;/,"the upstream bearer is the exchanged token");
  assert.match(src,/if\(!exchange\.ok\)return \w+\(exchange\.error,exchange\.status\);/,"a refused or unconfigured exchange stops the request (fail closed)");
  // CSRF and Origin are still checked before the issuer is called.
  assert.ok(src.indexOf("opsCheckCsrf(request)")<src.indexOf("serviceBearer("),"CSRF/Origin are checked before the exchange");
 });
}

test("insurance and specialty services have an audience variable, matching the one their service validates",()=>{
 assert.equal(AUDIENCE_ENV.insurance,"SYNQORIA_INSURANCE_OIDC_AUDIENCE");
 assert.equal(AUDIENCE_ENV.specialty,"SYNQORIA_SPECIALTY_OIDC_AUDIENCE");
});

test("the insurance and specialty exchanges request their own audience and fail closed when it is not configured",async()=>{
 const SESSION="s".repeat(40);
 const calls=[];
 const ok=(t)=>new Response(JSON.stringify({access_token:t,issued_token_type:"urn:ietf:params:oauth:token-type:access_token",token_type:"Bearer",expires_in:900}),{status:200,headers:{"Content-Type":"application/json"}});
 const exchange=createServiceTokenExchanger({fetcher:async(url,init)=>{calls.push(new URLSearchParams(init.body));return ok("t".repeat(40));}});
 const base={clientId:"web",clientSecret:"x".repeat(32),tokenEndpoint:"https://issuer.example/token"};
 const configured={...base,audiences:{SYNQORIA_INSURANCE_OIDC_AUDIENCE:"aud-insurance",SYNQORIA_SPECIALTY_OIDC_AUDIENCE:"aud-specialty"}};
 for(const [service,audience] of [["insurance","aud-insurance"],["specialty","aud-specialty"]]){
  const r=await exchange(SESSION,service,configured);
  assert.equal(r.ok,true);assert.notEqual(r.token,SESSION);
  assert.equal(calls.at(-1).get("audience"),audience);
  assert.equal(calls.at(-1).get("subject_token"),SESSION);
 }
 const refused=createServiceTokenExchanger({fetcher:async()=>{throw new Error("must not be called without an audience");}});
 for(const service of ["insurance","specialty"]){
  assert.deepEqual({...await refused(SESSION,service,{...base,audiences:{}})},{ok:false,status:503,error:"service_token_not_configured"});
 }
});
