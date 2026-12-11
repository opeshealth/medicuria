// D41: the response headers every page of the web app carries. Runs the real builder of apps/web/next.config.ts as a pure function of the environment.
// Not browser evidence: whether each page still runs under the policy needs a browser pass.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {stripTypeScriptTypes} from "node:module";
import {demoLoginEnabled,SYNTHETIC_ISSUER} from "../apps/web/lib/demo-login.mjs";

const source=readFileSync("apps/web/next.config.ts","utf8");
const body=stripTypeScriptTypes(source).replace(/^import .*$/gm,"").replace("export default nextConfig","return {nextConfig,buildSecurityHeaders}");
const {nextConfig,buildSecurityHeaders}=new Function("readFileSync","join","__dirname",body)(readFileSync,join,resolve("apps/web"));
const header=(env,key)=>buildSecurityHeaders(env).find(h=>h.key===key)?.value;
const policy=env=>Object.fromEntries(header(env,"Content-Security-Policy").split("; ").map(d=>{const [name,...values]=d.split(" ");return [name,values];}));
const PRODUCTION={NODE_ENV:"production"};
const DEMO={NODE_ENV:"production",MEDICURIA_DEMO_LOGIN:"true",MEDICURIA_OPS_OIDC_ISSUER:SYNTHETIC_ISSUER};

test("every route carries the built headers",async()=>{
 const rules=await nextConfig.headers();
 assert.equal(rules.length,1);
 assert.equal(rules[0].source,"/:path*");
 assert.ok(rules[0].headers.some(h=>h.key==="Content-Security-Policy"));
});
test("the builder is pure: same environment, same headers, and it reads only its argument",()=>{
 assert.deepEqual(buildSecurityHeaders(DEMO),buildSecurityHeaders({...DEMO}));
 assert.notDeepEqual(buildSecurityHeaders(DEMO),buildSecurityHeaders(PRODUCTION));
});
test("the baseline headers are kept",()=>{
 assert.equal(header(PRODUCTION,"X-Content-Type-Options"),"nosniff");
 assert.equal(header(PRODUCTION,"Referrer-Policy"),"strict-origin-when-cross-origin");
 assert.equal(header(PRODUCTION,"Strict-Transport-Security"),"max-age=15552000");
 assert.equal(header(PRODUCTION,"Permissions-Policy"),"camera=(self), microphone=(self), geolocation=()");
 assert.equal(header(PRODUCTION,"X-Frame-Options"),"SAMEORIGIN");
});
test("the policy starts closed and names every loose source",()=>{
 const p=policy(PRODUCTION);
 assert.deepEqual(p["default-src"],["'self'"]);
 assert.deepEqual(p["object-src"],["'none'"]);
 assert.deepEqual(p["base-uri"],["'self'"]);
 assert.deepEqual(p["frame-ancestors"],["'self'"]);
 assert.deepEqual(p["connect-src"],["'self'"]);
 assert.deepEqual(p["frame-src"],["'self'"]);
 // Still loose, and why: Next writes its start-up scripts inline and static pages cannot carry a per-request nonce; React writes style attributes.
 assert.deepEqual(p["script-src"],["'self'","'unsafe-inline'"]);
 assert.deepEqual(p["style-src"],["'self'","'unsafe-inline'"]);
 assert.deepEqual(p["img-src"],["'self'","data:","blob:"]);
 assert.deepEqual(p["font-src"],["'self'","data:"]);
 const all=header(PRODUCTION,"Content-Security-Policy");
 assert.ok(!all.includes("*"),"no wildcard source");
 assert.ok(!all.includes("'unsafe-eval'"),"no eval in a production build");
 assert.ok(!/\bhttp:/.test(all),"no plain-http source");
});
test("script evaluation and the reload socket are allowed only outside a production build",()=>{
 const p=policy({NODE_ENV:"development"});
 assert.ok(p["script-src"].includes("'unsafe-eval'"));
 assert.ok(p["connect-src"].includes("ws:"));
 assert.ok(!policy({})["script-src"].includes("'unsafe-eval'"),"an unset NODE_ENV counts as production");
});
test("forms may post to the app and to the configured sign-in issuers only",()=>{
 const p=policy({NODE_ENV:"production",MEDICURIA_OPS_OIDC_ISSUER:"https://id.hospital.example/realms/staff/",MEDICURIA_OIDC_ISSUER:"https://sso.hospital.example:8443",
  MEDICURIA_OIDC_AUTHORIZATION_ENDPOINT:"https://login.hospital.example/authorize?x=1"});
 assert.deepEqual(p["form-action"],["'self'","https://id.hospital.example","https://sso.hospital.example:8443","https://login.hospital.example"]);
});
test("an issuer that is not a plain https address is never added to the policy",()=>{
 for(const bad of ["http://id.hospital.example","javascript:alert(1)","https://user:pw@id.hospital.example","not a url","https://id.example; script-src *",""]){
  const p=policy({NODE_ENV:"production",MEDICURIA_OPS_OIDC_ISSUER:bad,MEDICURIA_OIDC_ISSUER:"https://sso.hospital.example"});
  assert.deepEqual(p["form-action"],["'self'","https://sso.hospital.example"],bad);
  assert.deepEqual(p["script-src"],["'self'","'unsafe-inline'"],bad);
 }
});
test("with no issuer known when the app is built, forms are held to https and never left open",()=>{
 assert.deepEqual(policy(PRODUCTION)["form-action"],["'self'","https:"]);
});
test("framing is released only where the demo sign-in gate itself is open",()=>{
 const values={
  MEDICURIA_DEMO_LOGIN:[undefined,"true","1"],
  MEDICURIA_OPS_OIDC_ISSUER:[undefined,SYNTHETIC_ISSUER,SYNTHETIC_ISSUER+"/","https://id.hospital.example","https://web.hospital.test:13443/oidc"],
  MEDICURIA_OIDC_ISSUER:[undefined,"https://sso.hospital.example"],
  MEDICURIA_SYNTHETIC_ISSUER:[undefined,"https://web.hospital.test:13443/oidc","https://elsewhere.example/oidc"],
  MEDICURIA_OPS_WEB_ORIGIN:[undefined,"https://web.hospital.test:13443"]
 };
 let open=0,total=0;
 const walk=(keys,env)=>{
  if(keys.length===0){
   total++;
   const demo=demoLoginEnabled(env),p=policy(env);
   if(demo)open++;
   assert.equal(header(env,"X-Frame-Options"),demo?undefined:"SAMEORIGIN",JSON.stringify(env));
   assert.deepEqual(p["frame-ancestors"],demo?undefined:["'self'"],JSON.stringify(env));
   return;
  }
  const [key,...rest]=keys;
  for(const value of values[key])walk(rest,value===undefined?env:{...env,[key]:value});
 };
 walk(Object.keys(values),{NODE_ENV:"production"});
 assert.ok(open>0&&open<total,`${open} of ${total}`);
});
test("the old mismatch is gone: a real operations issuer with demo sign-in switched on keeps the framing protection",()=>{
 const env={NODE_ENV:"production",MEDICURIA_DEMO_LOGIN:"true",MEDICURIA_OPS_OIDC_ISSUER:"https://id.hospital.example"};
 assert.equal(demoLoginEnabled(env),false);
 assert.equal(header(env,"X-Frame-Options"),"SAMEORIGIN");
 assert.deepEqual(policy(env)["frame-ancestors"],["'self'"]);
});
