/**
 * The prescribing routes and screens: module switch first, each action with its own right, allergies confirmed only against the list that
 * was read, and no release from here.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {bodyLimit,handleMedicationRequest,MAX_BODY,moduleAuthorized,parseBody,VERBS,VOCABULARY} from "../apps/web/lib/medication/medication-bff.mjs";
import {dict,errorText,label,detectLang} from "../apps/web/components/medication/medication-i18n.ts";

const read=p=>readFileSync(p,"utf8");
const SPEC=JSON.parse(read("contracts/openapi/medicuria-m08-medication-v1.json"));
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",facility="33333333-3333-4333-8333-333333333333",patient="44444444-4444-4444-8444-444444444444",order="55555555-5555-4555-8555-555555555555",cmd="a7777777-7777-4777-a777-777777777777";
const REF="SYNTHETIC-AUTH-REF-0001";
const WEB="https://staff.examplehospital.cm",CELL="https://clinical.examplehospital.cm";
const base={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:CELL+"/",MEDICURIA_WEB_PUBLIC_ORIGIN:WEB,MEDICURIA_M08_ENABLED:"true",MEDICURIA_M08_AUTHORIZATION_REF:REF};
const qty={value:"1.5",unitSystem:"urn:synthetic:units",unitCode:"U1"},coding={system:"urn:synthetic:routes",code:"R1"};
const draft={commandId:cmd,patientId:patient,encounterId:patient,formularyEntryId:order,formularyVersion:1,priority:"routine",dose:qty,route:coding,frequency:coding,asNeeded:false,indicationText:"Synthetic indication"};
const bodies={draft,revise:{...draft,ifVersion:1},assess:{commandId:cmd,ifVersion:1},check:{commandId:cmd,ifVersion:1},authorize:{commandId:cmd,ifVersion:1,basisRevision:2},reassess:{commandId:cmd},doses:{commandId:cmd,ifVersion:1,scheduledTimes:["2026-12-06T08:00:00.000Z","2026-12-06T16:00:00.000Z"]},transition:{commandId:cmd,ifVersion:1,action:"HOLD",reasonCode:"SYNTH_REASON",effectiveAt:"2026-11-09T10:00:00Z"},
 prepare:{commandId:cmd,encounterId:patient,lines:[{sourceType:"REPORTED",discrepancy:false,disposition:"CONTINUE",reportedText:"Synthetic item"}]},decide:{commandId:cmd,decision:"CONFIRM"}};
const subject=s=>s==="none"?null:s==="entryVersion"?order+"-1":order;
const stamp=Date.now();
const cookie=env=>STAFF_COOKIE+"="+sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:"VerifiedOpaqueToken1234567890",issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:["patient:view",...new Set(Object.values(VERBS).map(v=>v.cap))]},{env,now:stamp});
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const req=(method,headers={},body)=>new Request(WEB+"/api/medication/proxy/x",{method,headers,...(body===undefined?{}:{body})});

test("every verb refuses until both the flag and the reference are set",async()=>{
 for(const env of [{},{MEDICURIA_M08_ENABLED:"true"},{MEDICURIA_M08_AUTHORIZATION_REF:REF},{MEDICURIA_M08_ENABLED:"TRUE",MEDICURIA_M08_AUTHORIZATION_REF:REF},{MEDICURIA_M08_ENABLED:"true",MEDICURIA_M08_AUTHORIZATION_REF:"x"}]){
  assert.equal(moduleAuthorized(env),false);
  for(const [verb,spec] of Object.entries(VERBS)){
   const r=await handleMedicationRequest(req(spec.method,{},spec.method==="POST"?"{}":undefined),verb,subject(spec.subject),spec.method==="POST"?"{}":null,{env});
   assert.equal(r.status,503,verb);assert.equal((await r.json()).code,"module_not_authorized",verb);
  }
 }
 assert.equal(moduleAuthorized({MEDICURIA_M08_ENABLED:"true",MEDICURIA_M08_AUTHORIZATION_REF:REF}),true);
});
test("the proxy route refuses first, and release routes are not exposed",()=>{
 const route=read("apps/web/app/api/medication/proxy/[...segments]/route.ts");
 assert.ok(route.indexOf("moduleAuthorized()")<route.indexOf("context.params"));
 assert.ok(route.includes("readBoundedBody"));
 for(const v of Object.keys(VERBS))assert.ok(!/release|consume/i.test(v),v);
});
test("every verb maps to a contract path with the same method and capability",()=>{
 for(const [verb,spec] of Object.entries(VERBS)){
  const path=spec.subject==="configVersion"?spec.path("{kind}/{version}"):spec.subject==="entryVersion"?spec.path(order+"-7").replace(order,"{entryId}").replace("/7/","/{version}/"):spec.subject==="frequency"?spec.path("{frequency}"):spec.path("{id}").replace("{id}",spec.subject==="patient"?"{patientId}":spec.subject==="order"?"{orderId}":"{reconciliationId}");
  const op=SPEC.paths[path]?.[spec.method.toLowerCase()];
  assert.ok(op,verb+" "+path);assert.equal(op["x-capability"],spec.cap,verb);
 }
});
test("closed bodies accept the valid shape and refuse extras and bad values",()=>{
 for(const [verb,b] of Object.entries(bodies)){
  assert.ok(parseBody(verb,b),verb);
  assert.equal(parseBody(verb,{...b,tenantId:tenant}),null,verb+" extra field");
  assert.equal(parseBody(verb,{...b,commandId:"nope"}),null,verb+" command id");
 }
 assert.equal(parseBody("draft",{...draft,dose:{...qty,value:"-1"}}),null);
 assert.equal(parseBody("draft",{...draft,dose:{...qty,value:"0"}}),null);
 assert.equal(parseBody("draft",{...draft,priority:"urgentish"}),null);
 assert.equal(parseBody("decide",{commandId:cmd,decision:"REJECT"}),null,"a rejection needs a reason");
 assert.equal(parseBody("prepare",{...bodies.prepare,lines:[]}),null);
 assert.equal(parseBody("prepare",{...bodies.prepare,lines:[{sourceType:"REPORTED",discrepancy:true,disposition:"CONTINUE",reportedText:"x"}]}),null,"a discrepancy needs a note");
 assert.equal(parseBody("doses",{...bodies.doses,scheduledTimes:[]}),null,"at least one time");
 assert.equal(parseBody("doses",{...bodies.doses,scheduledTimes:["2026-12-06T08:00:00Z","2026-12-06T08:00:00.000Z"]}),null,"duplicate time");
 assert.equal(parseBody("doses",{...bodies.doses,scheduledTimes:["tomorrow"]}),null,"not an instant");
 assert.equal(parseBody("unknown",{}),null);
});
test("a long interaction list reaches the service; another long proposal is refused here",async()=>{
 const sent=[],fetcher=async(url,o)=>{if(url.endsWith("/api/v1/facility/context"))return json({facilityId:facility,revision:2});sent.push(o.body.length);return json({kind:"M08_INTERACTION_CONTENT",version:1,status:"DRAFT"},201);};
 const env=base,evidenceRef="PT-COMMITTEE-2026-11",pair={a:[order],b:[patient],severity:"MAJOR",code:"SYNTH_PAIR",action:"BLOCK"};
 const c=cookie(env);
 const send=v=>{const text=JSON.stringify(v);return handleMedicationRequest(req("POST",{cookie:c,origin:WEB,"content-type":"application/json"},text),"configPropose",null,text,{env,fetcher});};
 const ok=await send({kind:"M08_INTERACTION_CONTENT",payload:{pairs:Array(5000).fill(pair),overrideReasonCodes:[]},evidenceRef});
 assert.equal(ok.status,201,JSON.stringify(await ok.json()));assert.ok(sent[0]>MAX_BODY);
 const long=await send({kind:"M08_RULE_PACKAGE",payload:{requiredInputIds:["patient.weight"],rules:Array(2000).fill({id:"rule"}),overrideReasonCodes:[]},evidenceRef});
 assert.equal(long.status,400);assert.equal(sent.length,1);
});
test("the routes of a medicine are asked by entry and version, and only a full digest confirms the allergies",async()=>{
 const c=cookie(base);let seen;const fetcher=async url=>{if(url.endsWith("/api/v1/facility/context"))return json({facilityId:facility,revision:2});seen=url;return json({choices:[]});};
 assert.equal((await handleMedicationRequest(req("GET",{cookie:c}),"entryRoutes",order+"-12",null,{env:base,fetcher})).status,200);
 assert.equal(seen,CELL+"/api/v1/medication/formulary/"+order+"/versions/12/routes");
 for(const bad of [order,order+"-0",order+"-","x-1",null])assert.equal((await handleMedicationRequest(req("GET",{cookie:c}),"entryRoutes",bad,null,{env:base,fetcher})).status,404,String(bad));
 assert.ok(parseBody("authorize",{...bodies.authorize,allergiesReadDigest:"a".repeat(64)}));
 for(const bad of ["yes","A".repeat(64),true])assert.equal(parseBody("authorize",{...bodies.authorize,allergiesReadDigest:bad}),null,String(bad));
});
test("post checks run in order, and no upstream call happens on refusal",async()=>{
 let calls=0;const fetcher=async()=>{calls++;throw new Error("unexpected");};
 const env=base;
 const body=JSON.stringify(bodies.reassess);
 assert.equal((await handleMedicationRequest(req("POST",{"content-type":"application/json"},body),"reassess",order,body,{env,fetcher})).status,403,"no origin");
 assert.equal((await handleMedicationRequest(req("POST",{origin:WEB,"content-type":"text/plain"},body),"reassess",order,body,{env,fetcher})).status,415);
 assert.equal((await handleMedicationRequest(req("POST",{origin:WEB,"content-type":"application/json"},"{}"),"reassess",order,"{}",{env,fetcher})).status,400);
 assert.equal((await handleMedicationRequest(req("GET"),"nothing",order,null,{env,fetcher})).status,404);
 assert.equal((await handleMedicationRequest(req("GET"),"detail","not-a-uuid",null,{env,fetcher})).status,404);
 assert.equal((await handleMedicationRequest(req("GET"),"worklist",order,null,{env,fetcher})).status,404,"a verb with no subject refuses one");
 assert.equal((await handleMedicationRequest(req("POST",{origin:WEB,"content-type":"application/json"},body),"reassess",order,body,{env,fetcher})).status,401,"no session");
 assert.equal(calls,0);
});
test("no trusted cell means cell_not_integrated",async()=>{
 const env={...base};delete env.MEDICURIA_TRUSTED_CELL_ORIGIN;
 const c=cookie(env);
 const r=await handleMedicationRequest(req("GET",{cookie:c}),"worklist",null,null,{env});
 assert.equal(r.status,503);assert.equal((await r.json()).code,"cell_not_integrated");
});
test("the upstream passes a refusal code only, and strips the browser's scope",async()=>{
 const c=cookie(base);let seen;
 const fetcher=async(url,init)=>{if(url.endsWith("/api/v1/facility/context"))return json({facilityId:facility,revision:2});seen={url,init};return json({status:412,code:"stale_revision",detail:"secret"},412);};
 const body=JSON.stringify(bodies.authorize);
 const r=await handleMedicationRequest(req("POST",{origin:WEB,"content-type":"application/json",cookie:c},body),"authorize",order,body,{env:base,fetcher});
 assert.equal(r.status,412);assert.deepEqual(await r.json(),{status:412,code:"stale_revision"});
 assert.equal(seen.url,CELL+"/api/v1/medication/orders/"+order+"/authorize");assert.equal(seen.init.headers.Authorization,"Bearer VerifiedOpaqueToken1234567890");assert.equal(seen.init.credentials,"omit");
});
test("EN and FR cover the same keys, and every value is filled",()=>{
 assert.deepEqual(Object.keys(dict.fr).sort(),Object.keys(dict.en).sort());
 for(const l of ["en","fr"])for(const [k,v] of Object.entries(dict[l]))assert.ok(typeof v==="string"&&v.trim(),l+" "+k);
 assert.notEqual(dict.fr.s04,dict.en.s04);
 assert.equal(detectLang(null,"fr-CM"),"fr");assert.equal(detectLang("en","fr-CM"),"en");
 assert.equal(label("fr","st","HELD"),"Suspendue");
 assert.match(errorText("en","no_such_code"),/support code: no_such_code\)$/);assert.doesNotMatch(errorText("fr","no_such_code"),/no such code/);assert.equal(label("en","st","SOME_NEW_STATE"),"Some new state");
});
test("the prescriber sees the dispensing status, the confirmed handover time and the quantity handed over",()=>{
 const src=read("apps/web/components/medication/MedicationWorkbench.tsx"),table=src.slice(src.indexOf("const fulfilTable="),src.indexOf("const orderPicker="));
 for(const s of ['t("dispensingStatus")','t("handedOver")','t("handoverNotConfirmed")',"f.handedOverAt","f.handedOverQuantity","f.handedOverUnitCode"])assert.ok(table.includes(s),s);
 for(const k of ["dispensingStatus","handedOver","handoverNotConfirmed"])assert.notEqual(dict.fr[k],dict.en[k],k);
});
test("screens are wired to the canonical route and carry the safety UI rules",()=>{
 const src=read("apps/web/components/medication/MedicationWorkbench.tsx"),page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.ok(page.includes('screen.module==="M08"'));
 for(let i=1;i<=7;i++)assert.ok(src.includes('"M08-S0'+i+'"'),"screen "+i);
 assert.ok(src.includes('aria-live="polite"'));assert.ok(src.includes('role="alert"'));
 assert.ok(src.includes("basisRevision"),"authorize sends the revision the reviewer saw");
 assert.ok(!/text-overflow|ellipsis/i.test(src),"no truncation of critical fields");
 assert.ok(src.includes("administrationsNA"),"an absent M09 is not shown as none given");
 assert.ok(!/localStorage\.setItem/.test(src),"an offline draft is not persisted as a prescription");
 for(const list of Object.values(VOCABULARY))for(const v of list)assert.ok(/^[A-Za-z]+$/.test(v),v);
});

test("the content review takes only a command id and needs the lifecycle permission",()=>{
 assert.equal(VERBS.contentReview.cap,"medication:lifecycle");assert.equal(VERBS.contentReview.path(),"/api/v1/medication/content-review");
 assert.ok(parseBody("contentReview",{commandId:"77777777-7777-4777-8777-777777777777"}));
 assert.equal(parseBody("contentReview",{commandId:"77777777-7777-4777-8777-777777777777",orderId:"77777777-7777-4777-8777-777777777777"}),null);
});

test("M08-S04 settings: governed rule package and ticket policy go through closed BFF verbs; approval is a second person in the service",async()=>{
 assert.equal(VERBS.configList.path(),"/api/v1/medication/config");assert.equal(VERBS.configList.method,"GET");
 assert.equal(VERBS.configPropose.cap,"medication:config:propose");
 assert.equal(VERBS.configApprove.path("rules-3"),"/api/v1/medication/config/M08_RULE_PACKAGE/3/approve");
 assert.equal(VERBS.configRetire.path("policy-12"),"/api/v1/medication/config/M08_RELEASE_POLICY/12/retire");
 assert.equal(VERBS.configApprove.cap,"medication:config:approve");
 assert.ok(parseBody("configPropose",{kind:"M08_RELEASE_POLICY",payload:{ticketTtlSeconds:900},evidenceRef:"PT-COMMITTEE-2026-11"}));
 assert.equal(parseBody("configPropose",{kind:"M08_RELEASE_POLICY",payload:{ticketTtlSeconds:0},evidenceRef:"PT-COMMITTEE-2026-11"}),null);
 assert.equal(parseBody("configPropose",{kind:"M08_RELEASE_POLICY",payload:{ticketTtlSeconds:900},evidenceRef:"x"}),null,"evidence reference is required");
 assert.ok(parseBody("configPropose",{kind:"M08_RULE_PACKAGE",payload:{requiredInputIds:["patient.weight"],rules:[{id:"r1"}],overrideReasonCodes:[]},evidenceRef:"PT-COMMITTEE-2026-11"}));
 assert.equal(parseBody("configPropose",{kind:"M08_RULE_PACKAGE",payload:{requiredInputIds:[],rules:[{id:"r1"}],overrideReasonCodes:[]},evidenceRef:"PT-COMMITTEE-2026-11"}),null);
 assert.equal(parseBody("configPropose",{kind:"OTHER",payload:{},evidenceRef:"PT-COMMITTEE-2026-11"}),null);
 // Only the interaction list may be long: 5,000 pairs. Every other body keeps the 16 KB limit.
 assert.equal(bodyLimit("configPropose"),1500000);for(const v of Object.keys(VERBS))if(v!=="configPropose")assert.equal(bodyLimit(v),MAX_BODY,v);
 assert.ok(parseBody("configApprove",{}));assert.equal(parseBody("configApprove",{x:1}),null);
 const ui=read("apps/web/components/medication/MedicationSettings.tsx");
 assert.ok(read("apps/web/components/medication/MedicationWorkbench.tsx").includes("<MedicationSettings"));
 for(const s of ["Medication content settings","Paramètres du contenu médicamenteux","configPropose","configApprove/","configRetire/"])assert.ok(ui.includes(s),s);
 // The page follows the hospital's rule medication.lists_second_person as the service sends it: words and button.
 assert.match(ui,/r\.proposedByMe!==true\|\|r\.ownProposalAllowed===true/);assert.match(ui,/\{mayApprove\(r\)&&<button/);assert.match(ui,/ownProposalAllowed===true\)\?t\.ownNote:t\.checkerNote/);
});

test("both prescribing screens let the prescriber choose the route and make them read the allergies before signing",()=>{
 const route=read("apps/web/components/medication/RoutePicker.tsx"),allergy=read("apps/web/components/medication/AllergyReading.tsx");
 for(const f of ["apps/web/components/medication/MedicationWorkbench.tsx","apps/web/components/consultation/ConsultationDrawers.tsx"]){
  const ui=read(f);
  assert.match(ui,/<RoutePicker /,f);assert.match(ui,/<AllergyReading /,f);assert.match(ui,/allergyRead\.ready/,f);assert.match(ui,/allergyRead\.digest/,f);
  assert.match(ui,/routeSystem:"",routeCode:""/,f+": another medicine clears the route");
 }
 // Nothing is chosen for the prescriber: the writer of the value is the select, and an empty choice stays first.
 // Changed 28 December 2026 (launch test D5, "pre-fill the route from the medicine"): a second writer exists behind `prefill`, which only the
 // consultation form asks for. It writes once for a medicine, only into an empty field, and only a route the approved rules allow for it.
 assert.equal((route.match(/onChange\(/g)??[]).length,2);assert.match(route,/<option value="">\{t\.pick\}/);
 assert.match(route,/if\(!prefill\|\|!now\?\.routes\|\|filled\.current===ask\)return;\r?\n  filled\.current=ask;\r?\n  if\(value\)return;/);
 assert.match(route,/const own=choices\.find\(c=>c\.code\.toUpperCase\(\)===entryRoute\.toUpperCase\(\)\)\?\?\(choices\.length===1\?choices\[0\]:undefined\);/);
 assert.doesNotMatch(read("apps/web/components/medication/MedicationWorkbench.tsx"),/<RoutePicker [^\n]*\bprefill\b/);
 assert.match(allergy,/if\(!check\)onChoice\(\{ready:false\}\)/,"unread allergies never allow signing");
 assert.doesNotMatch(read("apps/web/components/consultation/ConsultationDrawers.tsx"),/service checks allergies|system checks allergies|vérifie les allergies/);
});
test("the prescription editor picks unit, route and frequency from the published terminology lists instead of typing system and code",()=>{
 const editor=read("apps/web/components/medication/MedicationWorkbench.tsx"),picker=read("apps/web/components/medication/TerminologyPicker.tsx");
 assert.equal((editor.match(/<TerminologyPicker /g)??[]).length,5);
 assert.doesNotMatch(editor,/id="e-(us|uc|rs|rc|fs|fc|dus|duc|qs|qc|ws|wu)"/);
 assert.match(picker,/\/api\/content\/proxy\/code-systems/);assert.match(picker,/\/api\/content\/proxy\/concepts/);
 assert.match(picker,/displayFr/);   // EN/FR label
});
test("nothing can be typed into the prescription or reconciliation form before the page listens: such words would be lost without the leave question",()=>{
 const editor=read("apps/web/components/medication/MedicationWorkbench.tsx");
 for(const send of ["const body=lines.map(lineBody)","const b=orderBody(editor)"]){
  const at=editor.indexOf(send);assert.ok(at>0,send);
  assert.match(editor.slice(editor.lastIndexOf("<form ",at),at),/ inert=\{!seeded\} /,send);
 }
 assert.match(editor,/const \[seeded,setSeeded\]=useState\(false\)/);
 assert.match(editor,/ setSeeded\(true\);\r?\n \/\/ eslint-disable-next-line react-hooks\/exhaustive-deps\r?\n \},\[\]\);/);
});
