/**
 * The allergy routes and screens: module switch first, the same routes and words as the API contract, checked bodies, and every refusal
 * worded in both languages.
 * Needs no database, browser or running service.
 */
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {handleAllergyRequest,moduleAuthorized,parseBody,parseEntry,VERBS,VOCABULARY} from "../apps/web/lib/allergies/allergy-bff.mjs";
import {dict,errorText,label,detectLang} from "../apps/web/components/allergies/allergy-i18n.ts";
const read=p=>readFileSync(p,"utf8");
const SPEC=JSON.parse(read("contracts/openapi/medicuria-m07-allergies-v1.json"));
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",facility="33333333-3333-4333-8333-333333333333",
 patient="44444444-4444-4444-8444-444444444444",allergy="55555555-5555-4555-8555-555555555555",recon="66666666-6666-4666-8666-666666666666",cmd="a7777777-7777-4777-a777-777777777777";
const REF="SYNTHETIC-AUTH-REF-0001";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:"https://staff.examplehospital.cm",MEDICURIA_M07_ENABLED:"true",MEDICURIA_M07_AUTHORIZATION_REF:REF};
const stamp=Date.now(),token="VerifiedOpaqueToken1234567890";
const ALL=["patient:view","allergy:read","allergy:record","allergy:correct","allergy:assess","allergy:reconcile","allergy:reconcile:check"];
const cookie=(caps,e=env)=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:token,issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:caps},{env:e,now:stamp});
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const entry=()=>({type:"allergy",verificationStatus:"confirmed",substance:{system:"urn:synthetic:substances",code:"S1",display:"Synthetic S1"},reactions:[{system:"urn:synthetic:manifestations",code:"R1",severity:"mild"}],sourceType:"PATIENT"});
function req(method,verb,id,{body,caps=ALL,origin="https://staff.examplehospital.cm",headers={},e=env,search=""}={}){
 const h={cookie:STAFF_COOKIE+"="+cookie(caps,e)+"; __Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40),...headers};
 if(method==="POST"){h["Content-Type"]=h["Content-Type"]??"application/json";if(origin)h.origin=origin;}
 return new Request("https://staff.examplehospital.cm/api/allergies/proxy/"+verb+"/"+id+search,{method,headers:h,body:method==="POST"?(typeof body==="string"?body:JSON.stringify(body)):undefined});
}
function cell(calls,result={ok:true},status=200){
 return async(url,init)=>{
  calls.push({url,init});
  if(url.endsWith("/api/v1/facility/context"))return json({facilityId:facility,revision:2});
  return json(result,status);
 };
}
const call=(r,verb,id,body,opts={})=>handleAllergyRequest(r,verb,id,body===undefined?null:(typeof body==="string"?body:JSON.stringify(body)),{env:opts.env??env,fetcher:opts.fetcher??cell([])});

test("dark by default: every verb and method answers 503 module_not_authorized before anything else",async()=>{
 const off=[{},{MEDICURIA_M07_ENABLED:"true"},{MEDICURIA_M07_AUTHORIZATION_REF:REF},{...env,MEDICURIA_M07_ENABLED:"TRUE"},{...env,MEDICURIA_M07_ENABLED:"1"},{...env,MEDICURIA_M07_AUTHORIZATION_REF:"  "},{...env,MEDICURIA_M07_AUTHORIZATION_REF:"x"},{...env,MEDICURIA_M07_ENABLED:"false"}];
 for(const e of off){
  assert.equal(moduleAuthorized(e),false);
  for(const verb of [...Object.keys(VERBS),"nonsense"]){
   const calls=[];
   const r=await handleAllergyRequest(new Request("https://staff.examplehospital.cm/x",{method:VERBS[verb]?.method??"GET"}),verb,patient,null,{env:e,fetcher:cell(calls)});
   assert.equal(r.status,503,verb);assert.equal((await r.json()).code,"module_not_authorized");assert.equal(calls.length,0,"no upstream call when disabled");
  }
 }
 assert.equal(moduleAuthorized(env),true);assert.equal(moduleAuthorized(undefined),false);
 assert.equal(moduleAuthorized({}),false,"the process default is refusal");
});

test("enabled but with no trusted cell: 503 cell_not_integrated, and no session: 401",async()=>{
 const noCell={...env};delete noCell.MEDICURIA_TRUSTED_CELL_ORIGIN;
 const r=await call(req("GET","summary",patient,{e:noCell}),"summary",patient,undefined,{env:noCell});
 assert.equal(r.status,503);assert.equal((await r.json()).code,"cell_not_integrated");
 const anon=await handleAllergyRequest(new Request("https://staff.examplehospital.cm/x",{method:"GET"}),"summary",patient,null,{env,fetcher:cell([])});
 assert.equal(anon.status,401);
});

test("the BFF allow-list equals the OpenAPI contract route for route",()=>{
 const spec=new Set();
 for(const [p,ops] of Object.entries(SPEC.paths))for(const m of Object.keys(ops))spec.add(m.toUpperCase()+" "+p.replace(/\{[A-Za-z]+\}/g,"{id}"));
 const bff=new Set();
 for(const v of Object.values(VERBS))if(!v.path("x").includes("allergy-feed"))bff.add((v.upstreamMethod??"GET")+" "+v.path("{id}"));
 for(const s of bff)assert.ok(spec.has(s),"BFF route not in contract: "+s);
 // Governed configuration has its own allow-list (safetyConfigRoute), asserted in tests/ops_gated_wiring.test.mjs.
 const governed=new Set(["GET /api/v1/clinical/safety-config","POST /api/v1/clinical/safety-config/{id}","GET /api/v1/clinical/safety-config/{id}/{id}","POST /api/v1/clinical/safety-config/{id}/{id}/approve"]);
 for(const s of governed)assert.ok(spec.has(s),"governed route not in contract: "+s);
 for(const s of spec)if(!s.includes("allergy-feed")&&!governed.has(s))assert.ok(bff.has(s),"contract route missing in BFF: "+s);
 assert.equal(Object.keys(VERBS).length,10);
});

test("vocabulary of the BFF equals the contract and the closed bodies refuse scope and unknown fields",()=>{
 const e=SPEC.paths["/api/v1/clinical/patients/{patientId}/allergies"].post.requestBody.content["application/json"].schema.properties;
 assert.deepEqual([...VOCABULARY.TYPES].sort(),[...e.type.enum].sort());assert.deepEqual([...VOCABULARY.CATEGORIES].sort(),[...e.category.enum].sort());assert.deepEqual([...VOCABULARY.CRITICALITY].sort(),[...e.criticality.enum].sort());
 assert.deepEqual([...VOCABULARY.VERIFICATION].sort(),[...e.verificationStatus.enum].sort());assert.deepEqual([...VOCABULARY.CLINICAL].sort(),e.clinicalStatus.enum.filter(x=>x!==null).sort());
 assert.deepEqual([...VOCABULARY.SEVERITY].sort(),[...e.reactions.items.properties.severity.enum].sort());assert.deepEqual([...VOCABULARY.SOURCES].sort(),[...e.sourceType.enum].sort());
 assert.ok(parseEntry(entry()));
 for(const extra of [{tenantId:tenant},{patientId:patient},{facilityId:facility},{actorId:actor},{source:"AUTO"},{recordedBy:actor},{listVersion:3},{safetyRevision:3},{authorizationRef:"FORGED-REF-0001"},{status:"x"}])
  assert.equal(parseEntry({...entry(),...extra}),null,Object.keys(extra)[0]);
 assert.equal(parseBody("record",{commandId:cmd,...entry(),tenantId:tenant}),null);
 assert.equal(parseBody("record",{...entry()}),null,"commandId required");
 assert.equal(parseBody("record",{commandId:cmd.toUpperCase(),...entry()}),null,"canonical lower-case id");
 assert.ok(parseBody("record",{commandId:cmd,...entry()}));
 for(const bad of [{type:"food"},{verificationStatus:"likely"},{sourceType:"SYSTEM_DERIVED"},{category:"x"},{onsetOn:"2026-13-40"},{substance:{system:"urn:x",code:"C1",text:"both"}},{substance:{system:"urn:x"}},{substance:{text:""}},{substance:{text:"x",extra:1}},{reactions:[{system:"urn:x",code:"C",severity:"fatal"}]},{reactions:Array(21).fill({system:"urn:x",code:"C"})}])
  assert.equal(parseEntry({...entry(),...bad}),null,JSON.stringify(bad));
 assert.ok(parseEntry({...entry(),substance:{text:"free text"}}),"uncoded text is shape-valid; the server decides if the configuration accepts it");
 assert.equal(parseBody("correct",{commandId:cmd,...entry()}),null,"a correction needs a reason code");
 assert.ok(parseBody("correct",{commandId:cmd,...entry(),reasonCode:"SYNTHETIC_REASON"}));
 assert.ok(parseBody("correct",{commandId:cmd,type:"allergy",verificationStatus:"entered-in-error",clinicalStatus:null,substance:{text:"x"},sourceType:"PATIENT",reasonCode:"SYNTHETIC_REASON"}));
 assert.equal(parseBody("assess",{commandId:cmd,kind:"UNKNOWN",sourceType:"PATIENT"}),null,"unknown needs a reason");
 assert.equal(parseBody("assess",{commandId:cmd,kind:"HAS_ALLERGIES",sourceType:"PATIENT"}),null);
 assert.ok(parseBody("assess",{commandId:cmd,kind:"NO_KNOWN_ALLERGIES",sourceType:"PATIENT",sourceRef:"INTERVIEW-1"}));
 assert.equal(parseBody("decide",{commandId:cmd,decision:"REJECT"}),null,"reject needs a reason");
 assert.ok(parseBody("decide",{commandId:cmd,decision:"CONFIRM"}));assert.equal(parseBody("decide",{commandId:cmd,decision:"CONFIRM",decidedBy:actor}),null);
 const lines=[{disposition:"CONFIRM_CURRENT",allergyId:allergy,observedVersion:1},{disposition:"ADD_INCOMING",incoming:entry()}];
 const prep={commandId:cmd,contextType:"ADMISSION",declaredState:"HAS_ALLERGIES",sourceType:"EXTERNAL_RECORD",lines};
 assert.ok(parseBody("prepare",prep));assert.equal(parseBody("prepare",{...prep,preparedBy:actor}),null);
 assert.equal(parseBody("prepare",{...prep,lines:[{disposition:"REFUTE",allergyId:allergy,observedVersion:1}]}),null,"refute needs a reason");
 assert.equal(parseBody("prepare",{...prep,lines:[{disposition:"ADD_INCOMING",allergyId:allergy,incoming:entry()}]}),null);
 assert.equal(parseBody("prepare",{...prep,declaredState:"UNKNOWN"}),null);
 assert.equal(parseBody("nope",{}),null);
});

test("origin, content type, size, query and If-Match are enforced before any upstream call",async()=>{
 const calls=[];const f=cell(calls);const body=JSON.stringify({commandId:cmd,...entry()});
 const run=(r,b=body)=>handleAllergyRequest(r,"record",patient,b,{env,fetcher:f});
 assert.equal((await run(req("POST","record",patient,{body,origin:"https://evil.example"}))).status,403);
 assert.equal((await run(req("POST","record",patient,{body,origin:null}))).status,403);
 assert.equal((await run(req("POST","record",patient,{body,headers:{"Content-Type":"text/plain"}}))).status,415);
 assert.equal((await run(req("POST","record",patient,{body}),"x".repeat(9000))).status,400);
 assert.equal((await run(req("POST","record",patient,{body}),"{not json")).status,400);
 assert.equal((await run(req("POST","record",patient,{body}),JSON.stringify({commandId:cmd,...entry(),tenantId:tenant}))).status,400);
 assert.equal((await handleAllergyRequest(req("GET","summary",patient,{search:"?patient=x"}),"summary",patient,null,{env,fetcher:f})).status,400);
 assert.equal((await handleAllergyRequest(req("GET","summary","not-a-uuid"),"summary","not-a-uuid",null,{env,fetcher:f})).status,404);
 assert.equal((await handleAllergyRequest(req("POST","summary",patient,{body}),"summary",patient,body,{env,fetcher:f})).status,405);
 const fix=JSON.stringify({commandId:cmd,...entry(),reasonCode:"SYNTHETIC_REASON"});
 assert.equal((await handleAllergyRequest(req("POST","correct",allergy,{body:fix}),"correct",allergy,fix,{env,fetcher:f})).status,400,"If-Match is required");
 assert.equal((await handleAllergyRequest(req("POST","correct",allergy,{body:fix,headers:{"If-Match":"W/\"1\""}}),"correct",allergy,fix,{env,fetcher:f})).status,400);
 assert.equal(calls.length,0,"every refusal happened before the cell was contacted");
});

test("the summaries of one list are one upstream read; only 1 to 50 different patients are accepted",async()=>{
 const calls=[],other="00000000-0000-4000-8000-000000000777";
 const run=search=>handleAllergyRequest(req("GET","summaries",null,{search,caps:["patient:view","allergy:read"]}),"summaries",null,null,{env,fetcher:cell(calls,{items:[]})});
 for(const bad of ["","?patients=","?patients=x","?patients="+patient+","+patient,"?patients="+patient+"&limit=1"])assert.equal((await run(bad)).status,400,bad);
 assert.equal(calls.length,0);
 assert.equal((await run("?patients="+patient+","+other)).status,200);
 assert.equal(calls.filter(c=>c.url.includes("allergy-summaries")).length,1);
 assert.ok(calls.at(-1).url.endsWith("/api/v1/clinical/allergy-summaries?patients="+patient+","+other));
});

test("a capability the session lacks is a 404 and never reaches the cell; the bearer never reaches the browser",async()=>{
 const calls=[];
 const body={commandId:cmd,...entry()};
 const denied=await call(req("POST","record",patient,{body,caps:["patient:view","allergy:read"]}),"record",patient,body,{fetcher:cell(calls)});
 assert.equal(denied.status,404);assert.ok(!calls.some(c=>c.url.includes("/allergies")));
 const decide={commandId:cmd,decision:"CANCEL"};
 const cancelOnlyMaker=await call(req("POST","decide",recon,{body:decide,caps:["patient:view","allergy:reconcile"]}),"decide",recon,decide,{fetcher:cell(calls,{status:"CANCELLED"})});
 assert.equal(cancelOnlyMaker.status,200,"cancel needs the maker capability only");
 const confirm={commandId:cmd,decision:"CONFIRM"};
 assert.equal((await call(req("POST","decide",recon,{body:confirm,caps:["patient:view","allergy:reconcile"]}),"decide",recon,confirm)).status,404,"confirm needs the checker capability");
 const ok=await call(req("POST","record",patient,{body}),"record",patient,body,{fetcher:cell(calls,{allergyId:allergy,version:1,listVersion:1,safetyRevision:2,assessmentState:"HAS_ALLERGIES",replay:false},201)});
 assert.equal(ok.status,201);const text=await ok.text();assert.ok(!text.includes(token),"the bearer never reaches the browser");
 assert.ok(ok.headers.get("cache-control").includes("no-store"));
});

test("upstream mapping: PATCH with If-Match for corrections, stable refusal codes pass through, detail never does",async()=>{
 const calls=[];
 const fix={commandId:cmd,...entry(),reasonCode:"SYNTHETIC_REASON"};
 const ok=await call(req("POST","correct",allergy,{body:fix,headers:{"If-Match":"\"3\""}}),"correct",allergy,fix,{fetcher:cell(calls,{allergyId:allergy,version:4},200)});
 assert.equal(ok.status,200);
 const up=calls.find(c=>c.url.includes("/api/v1/clinical/allergies/"));
 assert.equal(up.init.method,"PATCH");assert.equal(up.init.headers["If-Match"],"\"3\"");assert.equal(up.init.headers.Authorization,"Bearer "+token);assert.equal(up.init.redirect,"error");assert.equal(up.init.credentials,"omit");
 assert.ok(up.url.startsWith("https://clinical.examplehospital.cm/api/v1/clinical/allergies/"+allergy));
 const body={commandId:cmd,...entry()};
 for(const [status,code] of [[409,"duplicate_active_entry"],[412,"stale_version"],[422,"terminology_unconfigured"],[403,"permission_denied"],[503,"module_not_authorized"]]){
  const r=await call(req("POST","record",patient,{body}),"record",patient,body,{fetcher:cell([],{status,code,patient:"SHOULD_NOT_LEAK",detail:"stack trace"},status)});
  assert.equal(r.status,status);assert.deepEqual(await r.json(),{status,code});
 }
 const weird=await call(req("POST","record",patient,{body}),"record",patient,body,{fetcher:cell([],{code:"Contains Spaces And Detail"},409)});
 assert.deepEqual(await weird.json(),{status:409,code:"request_failed"});
 const redirected=await call(req("GET","summary",patient),"summary",patient,undefined,{fetcher:async(u)=>u.endsWith("/facility/context")?json({facilityId:facility,revision:2}):json({x:1},302)});
 assert.equal(redirected.status,503);
 const nonJson=await call(req("GET","summary",patient),"summary",patient,undefined,{fetcher:async(u)=>u.endsWith("/facility/context")?json({facilityId:facility,revision:2}):new Response("<html>",{status:200,headers:{"Content-Type":"text/html"}})});
 assert.equal(nonJson.status,503);
 const get=await call(req("GET","summary",patient),"summary",patient,undefined,{fetcher:cell(calls,{patientId:patient,assessmentState:"NOT_ASSESSED",listVersion:0,assessment:null,entries:[]})});
 assert.equal(get.status,200);assert.equal((await get.json()).assessmentState,"NOT_ASSESSED");
});

test("EN and FR cover exactly the same keys, every refusal code has text, and states are worded distinctly",()=>{
 assert.deepEqual(Object.keys(dict.en).sort(),Object.keys(dict.fr).sort());
 for(const [k,v] of Object.entries(dict.en)){assert.ok(v.length>0,k);assert.ok(dict.fr[k].length>0,"fr."+k);}
 for(const lang of ["en","fr"]){
  const states=["NOT_ASSESSED","UNKNOWN","NO_KNOWN_ALLERGIES","HAS_ALLERGIES"].map(s=>dict[lang]["state_"+s]);
  assert.equal(new Set(states).size,4,"four distinct assessment state labels");
  assert.match(dict[lang].stateText_NOT_ASSESSED,lang==="en"?/NOT the same as no known allergies/:/PAS équivalent/);
  assert.match(dict[lang].stateText_UNKNOWN,lang==="en"?/NOT the same/:/PAS équivalent/);
 }
 const codes=new Set([...read("services/clinical-core/src/main/java/org/medicuria/allergy/AllergyHttpHandler.java").matchAll(/case "([a-z_]+)"(?:,"[a-z_]+")*->(?:403|404|409|412|422)/g)].flatMap(m=>[m[0].match(/"([a-z_]+)"/g)].flat()).flat().map(x=>x.replaceAll('"',"")));
 const must=["module_not_authorized","permission_denied","maker_checker_violation","not_found","duplicate_active_entry","stale_version","stale_basis","entry_closed","active_entries_exist","unreviewed_entries","terminology_unconfigured","terminology_system_not_allowed","invalid_entry","reason_required","declared_state_conflict","reconciliation_closed","cell_not_integrated"];
 for(const c of must){assert.notEqual(errorText("en",c),c.replaceAll("_"," "),"en "+c);assert.notEqual(errorText("fr",c),c.replaceAll("_"," "),"fr "+c);}
 assert.match(errorText("en","something_unknown"),/not accepted.*support code: something_unknown/,"unknown codes get the shared sentence with the code, never server detail");assert.match(errorText("fr","something_unknown"),/code d’assistance : something_unknown/,"and in French");
 assert.equal(label("fr","src","PATIENT"),"Patient");assert.equal(detectLang(null,"fr-CM"),"fr");assert.equal(detectLang("en","fr"),"en");assert.ok(codes.size>5);
});

test("the five screens are real, labelled, live-region, bilingual and routed on the canonical route",()=>{
 const src=read("apps/web/components/allergies/AllergyWorkbench.tsx");
 for(const id of ["M07-S01","M07-S02","M07-S03","M07-S04","M07-S05"])assert.ok(src.includes('"'+id+'"'),id);
 for(const token of ['aria-live="polite"','role="status"','role="alert"','role="note"','<nav className={styles.nav} aria-label','<KitField','<PatientContextBar','data-assessment-state','useShellLanguage()','aria-current','scope="col"',"<caption"])assert.ok(src.includes(token),token);
 assert.ok(!src.includes("dangerouslySetInnerHTML")&&!src.includes("localStorage.setItem(\"synq_allergy")&&!src.includes("sessionStorage"));
 assert.ok(!/penicillin|peanut|latex|sulfa|anaphyla/i.test(src+read("apps/web/components/allergies/allergy-i18n.ts")),"no clinical vocabulary");
 assert.ok(src.includes("screenPath(")&&src.includes("allergyCall"));
 assert.ok(!/text-overflow|truncate|line-clamp/.test(src),"R07: no truncation of substance or reaction text");
 for(const label of ["startReconciliation","recordAllergy","requestCorrection","submitCorrection","confirm"])assert.ok(src.includes('t("'+label+'")'),label);
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.ok(page.includes('screen.module==="M07"')&&page.includes("AllergyWorkbench"));
 const reg=JSON.parse(read("registers/screen-routes.json"));const routes=JSON.stringify(reg);
 for(const id of ["M07-S01","M07-S02","M07-S03","M07-S04","M07-S05"])assert.ok(JSON.parse(routes).screens.some(row=>row.screen_id===id&&row.route===screenPath(id)),id);
});

test("the proxy route is gated first, bounded and does not touch ops credentials",()=>{
 const r=read("apps/web/app/api/allergies/proxy/[...segments]/route.ts");
 assert.ok(r.indexOf("moduleAuthorized()")<r.indexOf("readBoundedBody("));
 for(const token of ["module_not_authorized","readBoundedBody(request,8192)","no-store","handleAllergyRequest"])assert.ok(r.includes(token),token);
 assert.ok(!/localStorage|OPS_COOKIE|opsConfig/.test(r));
 const b=read("apps/web/lib/allergies/allergy-bff.mjs");
 assert.ok(b.indexOf("moduleAuthorized(env)")<b.indexOf("admission("));
 assert.ok(b.includes('redirect:"error"')&&b.includes('credentials:"omit"')&&b.includes("1048576"));
});

test("M07 substance comes from a terminology picker, an uncoded entry is flagged for review, and each intent keeps one command id (W3-04, W3-08)",async()=>{
 const {readFileSync}=await import("node:fs");
 const ui=readFileSync("apps/web/components/allergies/AllergyWorkbench.tsx","utf8"),picker=readFileSync("apps/web/components/allergies/SubstancePicker.tsx","utf8");
 assert.ok(ui.includes("<SubstancePicker")&&!ui.includes('label={t("system")} value={d.system}'),"no free-text system/code boxes on the entry form");
 assert.ok(picker.includes("/api/content/proxy/concepts?")&&picker.includes("pickFail")&&picker.includes("uncodedWarning"),"terminology read, honest failure, uncoded warning");
 assert.ok(ui.includes('t("uncodedBadge")')&&ui.includes('t("uncodedWarning")'));
 assert.ok(!ui.includes("crypto.randomUUID")&&ui.includes("intents.id(key,body)")&&ui.includes("intents.done(key)"));
 const java=readFileSync("services/clinical-core/src/main/java/org/medicuria/medication/M30MedicationContent.java","utf8");
 assert.ok(java.includes("UNCODED_ALLERGY_NOT_EVALUATED"),"an uncoded active allergy reaches the prescribing check as a warning to review");
});

test("the checker worklist (R-W3-02) has no subject, needs the check capability, and the screen fences late reads and shows a stale-version banner (SY-08, SY-09)",async()=>{
 const calls=[];
 const pendingReq=(caps=ALL)=>new Request("https://staff.examplehospital.cm/api/allergies/proxy/pending",{method:"GET",headers:{cookie:STAFF_COOKIE+"="+cookie(caps)}});
 assert.equal((await handleAllergyRequest(pendingReq(),"pending",patient,null,{env,fetcher:cell(calls)})).status,404,"a subject is refused");
 assert.equal((await handleAllergyRequest(pendingReq(),"summary",null,null,{env,fetcher:cell(calls)})).status,404,"other verbs still need one");
 assert.equal((await handleAllergyRequest(pendingReq(["patient:view","allergy:read"]),"pending",null,null,{env,fetcher:cell(calls)})).status,404,"no check capability");
 assert.equal(calls.filter(c=>c.url.includes("allergy-reconciliations")).length,0);
 const ok=await handleAllergyRequest(pendingReq(),"pending",null,null,{env,fetcher:cell(calls,{reconciliations:[]})});
 assert.equal(ok.status,200);assert.ok(calls.some(c=>c.url.endsWith("/api/v1/clinical/allergy-reconciliations")&&(c.init.method??"GET")==="GET"));
 const route=read("apps/web/app/api/allergies/proxy/[...segments]/route.ts");
 assert.match(route,/segments\.length===1&&!\["pending","summaries"\]\.includes\(segments\[0\]\)/);
 const java=read("services/clinical-core/src/main/java/org/medicuria/allergy/AllergyJdbc.java");
 assert.match(java,/"allergy\.read\.pending",null,auth,"allergy:reconcile:check"[\s\S]{0,40}need\(a,"allergy:read"\)/);
 assert.match(java,/status='SUBMITTED' ORDER BY r\.prepared_at/);
 const ui=read("apps/web/components/allergies/AllergyWorkbench.tsx");
 assert.match(ui,/allergyCall<\{reconciliations:Pending\[\]\}>\("GET","pending"\)/);
 assert.match(ui,/patientLabel\(queueNames\[r\.patientId\],lang\)/,"names, never identifiers");
 assert.match(ui,/if\(patientNow\.current!==asked\)return;/);assert.match(ui,/allergyNow\.current!==asked\|\|historySeq\.current!==seq/);
 assert.match(ui,/<select id="al-allergy" disabled=\{busy\}/);
 assert.match(ui,/r\.status===412\|\|\(r\.status===409&&STALE\.includes\(r\.error\)\)/);assert.match(ui,/loadHistory\(true\)/);
 for(const l of ["en","fr"])for(const k of ["queueHeading","queueEmpty","queueDenied","queueFail","queueRefresh","queueOpen","queueMine","conflict"])assert.ok(dict[l][k],l+" "+k);
});
