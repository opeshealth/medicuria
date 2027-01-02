// Hospital mode in the web app: no job buttons, no personas, no preview with invented data; analytics works; a test switch beside it stops the start.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {TEST_SWITCHES,hospitalMode,startRefusals,refuseMixedStart} from "../apps/web/lib/deployment-mode.mjs";
import {SYNTHETIC_ISSUER,demoLoginEnabled} from "../apps/web/lib/demo-login.mjs";
import {syntheticInProcessEnabled} from "../apps/web/lib/synthetic-preview/oidc.mjs";
import {installSyntheticPreviewFetch} from "../apps/web/lib/synthetic-preview/install.mjs";
import {syntheticAnalyticsExchange} from "../apps/web/lib/analytics/synthetic-exchange.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ACK="I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS";
const hospital={MEDICURIA_PROFILE:"hospital",MEDICURIA_HOSPITAL_AUTHORIZATION_REF:"HOSP/2027/001",MEDICURIA_HOSPITAL_AUTHORIZATION_DATE:"2026-12-20",MEDICURIA_HOSPITAL_AUTHORIZATION_JOB:"Director"};
const demo={MEDICURIA_DEMO_LOGIN:"true",MEDICURIA_OPS_OIDC_ISSUER:SYNTHETIC_ISSUER,MEDICURIA_SYNTHETIC_IN_PROCESS:"true"};
const now=new Date("2027-01-05T08:00:00Z");

test("only the exact word switches hospital mode on",()=>{
 assert.equal(hospitalMode(hospital),true);
 for(const v of [undefined,"","Hospital","hospital ","production","test-deployment"])assert.equal(hospitalMode({MEDICURIA_PROFILE:v}),false,String(v));
});
test("job buttons and the preview work in the demo and are closed in hospital mode, also when their switches are still set",()=>{
 assert.equal(demoLoginEnabled(demo),true);assert.equal(syntheticInProcessEnabled(demo),true);
 assert.equal(demoLoginEnabled({...demo,...hospital}),false);assert.equal(syntheticInProcessEnabled({...demo,...hospital}),false);
});
test("the preview does not put itself before the real calls in hospital mode",()=>{
 const before=globalThis.fetch,saved={...process.env};
 try{Object.assign(process.env,demo,hospital);assert.equal(installSyntheticPreviewFetch(),false);assert.equal(globalThis.fetch,before);}
 finally{for(const k of Object.keys({...demo,...hospital}))if(k in saved)process.env[k]=saved[k];else delete process.env[k];}
});
test("the start address of the job buttons answers as if it were not there, and the sign-in page asks the same question",()=>{
 assert.match(read("apps/web/app/api/operations/auth/demo-start/route.ts"),/if\(!demoLoginEnabled\(process\.env\)\)return NextResponse\.json\(\{error:"demo_login_disabled"\},\{status:404\}\)/);
 assert.match(read("apps/web/app/login/page.tsx"),/const demo=demoLoginEnabled\(process\.env\)/);
});
test("analytics uses the service exchange in hospital mode without a test declaration",()=>{
 const on={...hospital,MEDICURIA_ANALYTICS_BFF_MODE:"service-exchange"};
 assert.equal(syntheticAnalyticsExchange(on),true);
 assert.equal(syntheticAnalyticsExchange({...on,MEDICURIA_ANALYTICS_BFF_MODE:undefined}),false);
 assert.equal(syntheticAnalyticsExchange({...on,MEDICURIA_HOSPITAL_AUTHORIZATION_REF:""}),false,"without the authorisation");
 assert.equal(syntheticAnalyticsExchange({...on,MEDICURIA_SYNTHETIC_DATA_ACK:ACK}),false,"with the test declaration beside it");
 assert.equal(syntheticAnalyticsExchange({MEDICURIA_ANALYTICS_BFF_MODE:"service-exchange"}),false,"outside hospital mode");
});
test("the demo's own analytics rule is unchanged",()=>{
 const on={MEDICURIA_ANALYTICS_BFF_MODE:"synthetic-service-exchange",MEDICURIA_PROFILE:"test-deployment",MEDICURIA_SYNTHETIC_DATA_ACK:ACK};
 assert.equal(syntheticAnalyticsExchange(on),true);
 for(const k of Object.keys(on))assert.equal(syntheticAnalyticsExchange({...on,[k]:"x"}),false,k);
});
test("every test switch beside hospital mode stops the start and is named, never its value",()=>{
 assert.deepEqual(startRefusals(hospital,now),[]);
 for(const k of TEST_SWITCHES){const r=startRefusals({...hospital,[k]:"secret-value"},now);assert.equal(r.length,1,k);assert.ok(r[0].includes(k)&&!r[0].includes("secret-value"));}
 for(const off of ["","0","false"])assert.deepEqual(startRefusals({...hospital,MEDICURIA_DEMO_LOGIN:off},now),[]);
 assert.equal(startRefusals({...hospital,MEDICURIA_ANALYTICS_BFF_MODE:"synthetic-service-exchange"},now).length,1);
 assert.equal(startRefusals({...hospital,MEDICURIA_M07_AUTHORIZATION_REF:"SYNTHETIC-CI-NOT-AUTHORIZED"},now).length,1,"the placeholder of the test stack is no reference");
});
test("the three values of the authorisation must be there and make sense",()=>{
 for(const k of ["REF","DATE","JOB"])assert.equal(startRefusals({...hospital,["MEDICURIA_HOSPITAL_AUTHORIZATION_"+k]:""},now).length,1,k);
 for(const d of ["02/01/2027","2026-02-30","2027-01-07"])assert.equal(startRefusals({...hospital,MEDICURIA_HOSPITAL_AUTHORIZATION_DATE:d},now).length,1,d);
 assert.equal(startRefusals({...hospital,MEDICURIA_HOSPITAL_AUTHORIZATION_REF:"SYNTHETIC-CI-NOT-AUTHORIZED"},now).length,1);
});
test("outside hospital mode nothing is refused; in it the process ends before it serves a page",()=>{
 let code=null;const said=[];
 refuseMixedStart({...demo,MEDICURIA_PROFILE:"test-deployment"},{exit:c=>{code=c;},log:l=>said.push(l)});assert.equal(code,null);
 refuseMixedStart({...hospital,MEDICURIA_DEMO_LOGIN:"true"},{exit:c=>{code=c;},log:l=>said.push(l)});
 assert.equal(code,1);assert.match(said.join("\n"),/MEDICURIA_DEMO_LOGIN/);
 const start=read("apps/web/instrumentation.ts");
 assert.ok(start.indexOf("refuseMixedStart(")>0&&start.indexOf("refuseMixedStart(")<start.indexOf("installSyntheticPreviewFetch("),"asked first");
});
