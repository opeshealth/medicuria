import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {handleDoseAdministrationRequest,moduleAuthorized,parseBody,VERBS,VOCABULARY} from "../apps/web/lib/dose-administration/dose-administration-bff.mjs";
import {dict,errorText,detectLang} from "../apps/web/components/dose-administration/dose-administration-i18n.ts";
const read=p=>readFileSync(p,"utf8");
const SPEC=JSON.parse(read("contracts/openapi/medicuria-m09-medication-administration-v1.json"));
const HANDLER=read("services/clinical-core/src/main/java/org/medicuria/doseadministration/DoseAdministrationHttpHandler.java");
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",facility="33333333-3333-4333-8333-333333333333",patient="44444444-4444-4444-8444-444444444444",dose="55555555-5555-4555-8555-555555555555",cmd="a7777777-7777-4777-a777-777777777777";
const REF="SYNTHETIC-AUTH-REF-0001",ORIGIN="https://staff.examplehospital.cm";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:ORIGIN,MEDICURIA_M09_ENABLED:"true",MEDICURIA_M09_AUTHORIZATION_REF:REF};
const stamp=Date.now();
const ALL=["patient:view","medication:read","medication:check","medication:administer","medication:dose:outcome","medication:witness","medication:correct"];
const cookie=(caps,e=env)=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:"VerifiedOpaqueToken1234567890",issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:caps},{env:e,now:stamp});
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const c={system:"urn:synthetic:x",code:"C1"};
const given={medication:c,doseValue:"7",unit:c,route:c};
const check=()=>({commandId:cmd,doseId:dose,patientId:patient,orderVersion:1,identityMethod:"SYNTHETIC_SCAN",scanRef:"SYNTHETIC-SCAN-1",...given});
const give=()=>({commandId:cmd,doseId:dose,patientId:patient,orderVersion:1,safetyRevision:2,...given,occurredAt:"2026-11-09T08:00:00Z",entryMode:"REALTIME"});
function req(method,verb,id,{body,caps=ALL,origin=ORIGIN,headers={},e=env}={}){
 const h={cookie:STAFF_COOKIE+"="+cookie(caps,e),...headers};
 if(method==="POST"){h["Content-Type"]=h["Content-Type"]??"application/json";if(origin)h.origin=origin;}
 return new Request(ORIGIN+"/api/dose-administration/proxy/"+verb+"/"+id,{method,headers:h,body:method==="POST"?JSON.stringify(body):undefined});
}
function cell(calls,result={ok:true},status=200){return async(url,init)=>{calls.push({url,init});if(url.endsWith("/api/v1/facility/context"))return json({facilityId:facility,revision:2});return json(result,status);};}

test("T17 dark by default: every verb answers 503 module_not_authorized before anything else, and enabling needs both settings",async()=>{
 for(const e of [{},{MEDICURIA_M09_ENABLED:"true"},{MEDICURIA_M09_AUTHORIZATION_REF:REF},{...env,MEDICURIA_M09_ENABLED:"TRUE"},{...env,MEDICURIA_M09_ENABLED:"false"},{...env,MEDICURIA_M09_AUTHORIZATION_REF:"  "},{...env,MEDICURIA_M09_AUTHORIZATION_REF:"x"}]){
  assert.equal(moduleAuthorized(e),false);
  for(const verb of [...Object.keys(VERBS),"nonsense"]){
   const calls=[];const r=await handleDoseAdministrationRequest(new Request(ORIGIN+"/x",{method:VERBS[verb]?.method??"GET"}),verb,dose,null,{env:e,fetcher:cell(calls)});
   assert.equal(r.status,503,verb);assert.equal((await r.json()).code,"module_not_authorized");assert.equal(calls.length,0);
  }
 }
 assert.equal(moduleAuthorized(env),true);assert.equal(moduleAuthorized({}),false);
 const noCell={...env};delete noCell.MEDICURIA_TRUSTED_CELL_ORIGIN;
 const r=await handleDoseAdministrationRequest(req("GET","mar",patient,{e:noCell}),"mar",patient,null,{env:noCell,fetcher:cell([])});
 assert.equal(r.status,503);assert.equal((await r.json()).code,"cell_not_integrated");
 assert.equal((await handleDoseAdministrationRequest(new Request(ORIGIN+"/x"),"mar",patient,null,{env,fetcher:cell([])})).status,401);
});

test("T17 OpenAPI parity: BFF allow-list, Java handler routes and vocabularies equal the contract",()=>{
 const spec=new Set();
 for(const [p,ops] of Object.entries(SPEC.paths))for(const m of Object.keys(ops))spec.add(m.toUpperCase()+" "+p.replace(/\{[A-Za-z]+\}/g,"{id}"));
 const bff=new Set(Object.values(VERBS).map(v=>(v.upstreamMethod??"GET")+" "+v.path("{id}")));
 // Governed policy routes have their own allow-list (administrationPolicyRoute), asserted in tests/ops_gated_wiring.test.mjs.
 const governed=["POST /api/v1/clinical/medication-administration-policies","GET /api/v1/clinical/medication-administration-policies/{id}","POST /api/v1/clinical/medication-administration-policies/{id}/approve"];
 for(const g of governed)assert.ok(spec.delete(g),"governed route not in contract: "+g);
 assert.deepEqual([...bff].sort(),[...spec].sort());assert.equal(spec.size,bff.size);
 for(const seg of ["medication-administration-record","medication-dose-checks","medication-dose-witnesses","medication-administrations","medication-dose-outcomes","/corrections","/fhir"])assert.ok(HANDLER.includes(seg),seg);
 const props=p=>SPEC.paths[p].post.requestBody.content["application/json"].schema.properties;
 const P="/api/v1/clinical",A=P+"/medication-administrations";
 assert.deepEqual([...VOCABULARY.ENTRY_MODES].sort(),[...props(A).entryMode.enum].sort());
 assert.deepEqual([...VOCABULARY.OUTCOMES].sort(),[...props(P+"/medication-dose-outcomes").outcome.enum].sort());
 assert.deepEqual([...VOCABULARY.KINDS].sort(),[...props(A+"/{doseId}/corrections").kind.enum].sort());
 // closed bodies: the contract's field list is what the handler allows
 for(const [path,token] of [[P+"/medication-dose-checks","medication-dose-checks"],[A,"medication-administrations"],[P+"/medication-dose-outcomes","medication-dose-outcomes"],[P+"/medication-dose-witnesses","medication-dose-witnesses"]]){
  const at=HANDLER.indexOf('case "'+token+'"');const end=HANDLER.indexOf(");",HANDLER.indexOf("allow(b,",at));
  const fields=new Set([...HANDLER.slice(HANDLER.indexOf("allow(b,",at),end).matchAll(/"([A-Za-z]+)"/g)].map(m=>m[1]));
  assert.deepEqual([...fields].sort(),Object.keys(props(path)).sort(),path);
 }
});

test("closed bodies refuse scope, identity, witness names and malformed doses",()=>{
 assert.ok(parseBody("check",check()));assert.ok(parseBody("administer",give()));
 for(const extra of [{tenantId:tenant},{facilityId:facility},{actorId:actor},{witnessId:actor},{authorizationRef:"FORGED-REF-0001"},{status:"x"}]){
  assert.equal(parseBody("check",{...check(),...extra}),null);assert.equal(parseBody("administer",{...give(),...extra}),null);
 }
 for(const bad of [{doseValue:7},{doseValue:"-1"},{doseValue:"1e3"},{doseValue:""},{unit:{system:"x"}},{commandId:cmd.toUpperCase()},{orderVersion:0},{doseId:"no"}])assert.equal(parseBody("check",{...check(),...bad}),null,JSON.stringify(bad));
 const {doseId,...noDose}=check();assert.equal(doseId,dose);assert.equal(parseBody("check",noDose),null,"a dose id is required: the browser never omits it and nothing here invents one");
 assert.equal(parseBody("administer",{...give(),entryMode:"LATE"}),null,"late needs a reason");
 assert.equal(parseBody("administer",{...give(),entryMode:"DOWNTIME",lateReasonCode:"SYNTHETIC_LATE"}),null,"downtime needs its procedure reference");
 assert.equal(parseBody("administer",{...give(),occurredAt:"yesterday"}),null);
 assert.equal(parseBody("outcome",{commandId:cmd,doseId:dose,patientId:patient,orderVersion:1,outcome:"ADMINISTERED",reasonCode:"SYNTHETIC_X",occurredAt:"2026-11-09T08:00:00Z"}),null);
 assert.equal(parseBody("correct",{commandId:cmd,kind:"AMEND",reasonCode:"SYNTHETIC_X"}),null,"an amendment changes something");
 assert.equal(parseBody("correct",{commandId:cmd,kind:"ENTERED_IN_ERROR",reasonCode:"SYNTHETIC_X",doseValue:"1",unit:c}),null);
 assert.ok(parseBody("correct",{commandId:cmd,kind:"AMEND",reasonCode:"SYNTHETIC_X",site:c}));
 assert.equal(parseBody("witness",{commandId:cmd,doseId:dose,patientId:patient,purpose:"CORRECTION",checkId:cmd}),null);
 assert.equal(parseBody("nope",{}),null);
});

test("origin, content type, dose binding and If-Match are enforced before any upstream call",async()=>{
 const calls=[];const f=cell(calls);const body=check();const run=(r,v="check",b=body,id=dose)=>handleDoseAdministrationRequest(r,v,id,JSON.stringify(b),{env,fetcher:f});
 assert.equal((await run(req("POST","check",dose,{body,origin:"https://evil.example"}))).status,403);
 assert.equal((await run(req("POST","check",dose,{body,origin:null}))).status,403);
 assert.equal((await run(req("POST","check",dose,{body,headers:{"Content-Type":"text/plain"}}))).status,415);
 const other="66666666-6666-4666-8666-666666666666";
 assert.equal((await run(req("POST","check",other,{body}),"check",body,other)).status,400,"URL dose id must equal the body dose id");
 const fix={commandId:cmd,kind:"ENTERED_IN_ERROR",reasonCode:"SYNTHETIC_X"};
 assert.equal((await run(req("POST","correct",dose,{body:fix}),"correct",fix)).status,400,"If-Match is required");
 assert.equal(calls.length,0);
 assert.equal((await run(req("POST","check",dose,{body,caps:["patient:view","medication:read"]}))).status,404,"capability checked at the BFF too; platform admission answers 404");
 const ok=await run(req("POST","correct",dose,{body:fix,headers:{"If-Match":'"0"'}}),"correct",fix);assert.equal(ok.status,200);
 const up=calls.find(x=>x.url.endsWith("/corrections"));assert.equal(up.init.headers["If-Match"],'"0"');assert.equal(up.init.credentials,"omit");assert.ok(!JSON.stringify(up.init.body).includes(tenant));
 const leak=await handleDoseAdministrationRequest(req("GET","mar",patient),"mar",patient,null,{env,fetcher:cell([],{code:"wrong_patient",detail:"secret"},409)});
 assert.deepEqual(await leak.json(),{status:409,code:"wrong_patient"},"only the stable code reaches the browser");
});

test("T16 EN/FR parity, refusal codes translated, and the five screens are labelled, live and default-free",()=>{
 assert.deepEqual(Object.keys(dict.en).sort(),Object.keys(dict.fr).sort());
 for(const k of Object.keys(dict.en))assert.ok(dict.fr[k].trim(),k);
 const java=read("services/clinical-core/src/main/java/org/medicuria/doseadministration/DoseAdministrationJdbc.java");
 const codes=new Set([...java.matchAll(/new SafetyRefused\("([a-z_]+)"\)/g)].map(m=>m[1]));
 const skip=new Set(["invalid_check","invalid_witness","invalid_administration","invalid_outcome","invalid_correction","invalid_policy","policy_not_draft","maker_checker_violation"]);
 for(const code of codes)if(!skip.has(code)){assert.ok(dict.en["e_"+code],"EN "+code);assert.ok(dict.fr["e_"+code],"FR "+code);}
 assert.match(errorText("en","something_unknown"),/support code: something_unknown\)$/);assert.match(errorText("fr","something_unknown"),/code d’assistance : something_unknown\)$/);assert.equal(detectLang(null,"fr-CM"),"fr");assert.equal(detectLang("en","fr"),"en");
 const src=read("apps/web/components/dose-administration/DoseAdministrationWorkbench.tsx");
 for(const id of ["M09-S01","M09-S02","M09-S03","M09-S04","M09-S05"])assert.ok(src.includes('"'+id+'"'),id);
 for(const token of ['aria-live="polite"','role="status"','role="alert"','role="note"','<Field label=','useShellLanguage()','scope="col"',"<caption","data-dose-status"])assert.ok(src.includes(token),token);
 assert.ok(!src.includes("dangerouslySetInnerHTML"));
 assert.ok(!/text-overflow|truncate|line-clamp/.test(src));
 const empty=/const EMPTY=\{([^}]*)\}/.exec(src)[1];
 assert.ok([...empty.matchAll(/([a-zA-Z]+):("[^"]*")/g)].every(m=>m[2]==='""'),"every form field starts empty: no default values");
 assert.ok(!/doseId:\s*(crypto|newCommand)/.test(src),"the browser never mints a dose id");
 assert.ok(!/\b(mg|mcg|ml|paracetamol|insulin|morphine|oral|intravenous)\b/i.test(src+JSON.stringify(dict)),"no clinical vocabulary");
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");assert.ok(page.includes('screen.module==="M09"')&&page.includes("DoseAdministrationWorkbench"));
 const routes=read("registers/screen-routes.json");for(const id of ["M09-S01","M09-S02","M09-S03","M09-S04","M09-S05"])assert.ok(JSON.parse(routes).screens.some(row=>row.screen_id===id&&row.route===screenPath(id)),id);
 const r=read("apps/web/app/api/dose-administration/proxy/[...segments]/route.ts");assert.ok(r.indexOf("moduleAuthorized()")<r.indexOf("readBoundedBody("));
});

test("a manual check carries a closed reason, never together with a scan",()=>{
 const {scanRef,...manual}=check();
 assert.ok(parseBody("check",{...manual,identityMethod:"SYNTHETIC_MANUAL",scanUnavailableReason:"SCANNER_UNAVAILABLE"}));
 assert.equal(parseBody("check",{...manual,scanUnavailableReason:"DID_NOT_MATCH"}),null);
 assert.equal(parseBody("check",{...check(),scanUnavailableReason:"SCANNER_UNAVAILABLE"}),null);
});

test("drawing 21 countersign: closed body, a different person's capability, and the upstream route of the contract",async()=>{
 const correction="66666666-6666-4666-8666-666666666666";
 assert.ok(parseBody("countersign",{commandId:cmd}));assert.ok(parseBody("countersign",{commandId:cmd,note:"Checked with the chart"}));
 for(const bad of [{},{commandId:cmd,note:""},{commandId:cmd,note:"x".repeat(513)},{commandId:cmd,witnessId:actor}])assert.equal(parseBody("countersign",bad),null);
 let calls=[];
 let r=await handleDoseAdministrationRequest(req("POST","countersign",correction,{body:{commandId:cmd}}),"countersign",correction,JSON.stringify({commandId:cmd}),{env,fetcher:cell(calls,{countersignId:dose,correctionId:correction,replay:false},201)});
 assert.ok([200,201].includes(r.status),String(r.status));
 assert.ok(calls.some(x=>String(x.url).endsWith("/api/v1/clinical/medication-correction-countersigns/"+correction)&&x.init?.method==="POST"));
 calls=[];
 r=await handleDoseAdministrationRequest(req("POST","countersign",correction,{body:{commandId:cmd},caps:["patient:view","medication:read"]}),"countersign",correction,JSON.stringify({commandId:cmd}),{env,fetcher:cell(calls)});
 assert.ok(r.status>=400);assert.ok(!calls.some(x=>String(x.url).includes("countersigns")));
 const java=read("services/clinical-core/src/main/java/org/medicuria/doseadministration/DoseAdministrationJdbc.java");
 assert.match(java,/witness_same_as_actor/);
 const sql=read("services/clinical-core/db/migration/V1060__m09_dose_correction_countersign.sql");
 assert.match(sql,/CHECK \(countersigned_by <> corrected_by\)/);assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/add-only/);
});
