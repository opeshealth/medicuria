/**
 * The laboratory routes and screens: module switch first, exactly the documented addresses, both languages, and no clinical value built
 * into the page.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as lab from "../apps/web/lib/lab/proxy-policy.ts";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

test("the laboratory BFF is dark by default and needs BOTH settings", () => {
 assert.equal(lab.labModuleState({}),"module_not_authorized");
 assert.equal(lab.labModuleState({MEDICURIA_M11_ENABLED:"true"}),"module_not_authorized");
 assert.equal(lab.labModuleState({MEDICURIA_M11_AUTHORIZATION_REF:"SYNTHETIC-AUTH-0001"}),"module_not_authorized");
 for (const bad of ["TRUE","1","yes","","false"]) assert.equal(lab.labModuleState({MEDICURIA_M11_ENABLED:bad,MEDICURIA_M11_AUTHORIZATION_REF:"SYNTHETIC-AUTH-0001"}),"module_not_authorized",bad);
 for (const bad of ["short","has space in it","bad;ref-value-1",""]) assert.equal(lab.labModuleState({MEDICURIA_M11_ENABLED:"true",MEDICURIA_M11_AUTHORIZATION_REF:bad}),"module_not_authorized",bad);
 assert.equal(lab.labModuleState({MEDICURIA_M11_ENABLED:"true",MEDICURIA_M11_AUTHORIZATION_REF:"SYNTHETIC-AUTH-0001"}),"enabled");
});

test("the laboratory proxy refuses before anything else and then needs a trusted cell, authentication, CSRF, origin and bounds", () => {
 const proxy=read(root+"app/api/lab/proxy/[...segments]/route.ts");
 const gate=proxy.indexOf('labModuleState(process.env)!=="enabled"');
 assert.ok(gate>0&&gate<proxy.indexOf("opsConfig()")&&gate<proxy.indexOf("await context.params")&&gate<proxy.indexOf("fetch(endpoint"),"gate precedes every other step");
 assert.ok(proxy.includes('fail("module_not_authorized",503)')&&proxy.includes('fail("cell_not_integrated",503)'));
 for (const required of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Idempotency-Key","Cache-Control",'redirect:"error"',"MEDICURIA_CLINICAL_API_ORIGIN","8192",'parsed.protocol!=="https:"',"lib/lab/proxy-policy","readBoundedBody"]) assert.ok(proxy.includes(required), required);
 assert.ok(!proxy.includes("localStorage")&&!proxy.includes("PASSWORD")&&!proxy.includes("AUTHORIZATION_REF"),"the reference is never sent to the browser or upstream by the BFF");
});

test("the laboratory BFF allows exactly the documented routes", () => {
 const spec=JSON.parse(read("contracts/openapi/medicuria-m11-laboratory-v1.json"));
 const base="/api/v1/clinical/lab/";
 let gets=0,posts=0;
 for (const [path,ops] of Object.entries(spec.paths)) for (const method of Object.keys(ops)) {
  const concrete=path.slice(base.length).replaceAll("{id}",ID).replace("{kind}","TEST").replace("{status}","REQUESTED").replace("{range}","2026-12-01_2026-12-10").replace("{section}","SYN-SECTION").replace("{orders}",ID);
  // the instrument/LIS submission route is server-to-server only and must not be reachable from the browser (PA-14)
  // the GET (analyser results waiting for review) is a read the laboratory screen makes
  if (concrete==="results/submissions"&&method==="post") { assert.ok(!lab.policy("POST",concrete),"server-to-server route closed"); continue; }
  assert.ok(lab.policy(method.toUpperCase(),concrete), method+" "+concrete);
  assert.ok(!lab.policy(method==="get"?"POST":"GET",concrete)||concrete==="orders"||concrete==="config/TEST"||concrete==="order-flow-settings"||concrete==="qc-runs"||concrete==="analyzers"||concrete==="lab-settings"||concrete==="outside-labs"||concrete==="sendouts"||concrete==="tasks", "method confusion on "+concrete);
  if (method==="get") gets++; else posts++;
  assert.equal(lab.upstreamRoute(concrete),path.replaceAll("{id}",ID).replace("{kind}","TEST").replace("{status}","REQUESTED").replace("{range}","2026-12-01_2026-12-10").replace("{section}","SYN-SECTION").replace("{orders}",ID));
 }
 assert.equal(gets,42); // +1 config/standard-critical-limits (V1693), +1 orders/{id}/critical (24 Dec), +1 results/first/{orders} (22 Dec)
 assert.equal(posts,54); // +1 qc-levels/retire (V1691), +1 specimens/{id}/close (V1510, 26 Dec), +1 results/{id}/critical (V1356), +1 orders/{id}/return (V860, 19 Dec), +1 sendouts/{id}/return (22 Dec)
 for (const r of ["delete/"+ID,"orders/"+ID+"/purge","orders/not-a-uuid","config/test","config/TEST/extra","results/"+ID+"/verifications/x","../orders","orders//accept","critical/"+ID+"/sweep","specimens/"+ID]) {
  assert.ok(!lab.policy("POST",r)&&!lab.policy("GET",r), r);
 }
 assert.ok(!lab.policy("POST","critical/"+ID+"/timeout")&&!lab.policy("GET","critical/"+ID+"/timeout"),"no route closes a critical result by time");
 // patient call (V483): POST only, an order id only, no other verb on the order
 assert.ok(lab.policy("POST","orders/"+ID+"/call")&&!lab.policy("GET","orders/"+ID+"/call")&&!lab.policy("POST","orders/not-a-uuid/call")&&!lab.policy("POST","orders/"+ID+"/recall"));
 assert.ok(!lab.policy("GET","orders/"+ID+"/accept")&&!lab.policy("POST","worklist")&&!lab.policy("POST","orders/"+ID+"/results"));
 assert.ok(lab.validSegments(["orders",ID,"accept"])&&!lab.validSegments([])&&!lab.validSegments(["..",ID])&&!lab.validSegments(["a","b","c","d","e"])&&!lab.validSegments(["a b"]));
 // The home reads the first results of its last five orders in one address; a list of anything but order numbers stays refused.
 const five=Array(5).fill(ID).join(",");assert.ok(lab.validSegments(["results","first",five])&&lab.policy("GET","results/first/"+five)&&!lab.validSegments(["results","first","a,b"])&&!lab.validSegments([Array(21).fill(ID).join(",")]));
 assert.equal(lab.scopedQuery("GET",new URLSearchParams("x=1")),null);
 assert.equal(lab.scopedQuery("POST",new URLSearchParams()).size,0);
});

test("M11-S01..S09 render through the one canonical route, bilingual, labelled, with live regions and no built-in clinical content", () => {
 const page=read(root+"app/workforce/clinical/[screenId]/page.tsx");
 // The laboratory screens are split by step; the markers below are looked for across all of them.
 const code=["drawn/LabDrawnFrame.tsx","drawn/LabFlow.tsx","lab-kit.tsx","lab-drawn-route.ts","LabDrawnPages.tsx","ExpectedResultWorklist.tsx"].map(f=>read(root+"components/lab/"+f));
 const ui=[...code,read(root+"components/lab/lab-text.ts")].join(" ");
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(s=>s.module==="M11");
 assert.deepEqual(canon.map(s=>s.id),["M11-S01","M11-S02","M11-S03","M11-S04","M11-S05","M11-S06","M11-S07","M11-S08","M11-S09"]);
 assert.ok(page.includes('screen.module==="M11"')&&page.includes("<LabDrawnScreen key={screenId} page={labStepPage(screenId)"));
 for (const c of canon) assert.ok(ui.includes('"'+c.id+'"'), c.id);
 for (const [en,fr] of [["Laboratory orders","Demandes de laboratoire"],["Specimen receipt and rejection","Réception et rejet d'échantillon"],["Critical result acknowledgement","Accusé de réception des résultats critiques"],["Laboratory report and amendment","Rapport de laboratoire et rectification"]]) assert.ok(ui.includes(en)&&ui.includes(fr), en);
 // The language of a paper is chosen in the one print preview, not on the laboratory page.
 assert.ok(read(root+"components/print/PrintPreview.tsx").includes('<option value="fr">Français</option>'),"Français");
 for (const marker of ['aria-live="polite"','role="status"','role="alert"',"<label htmlFor=","<Ident ","<CriticalAlert ","aria-pressed=","lang={lang}","uuidV4()","commands.current[intent]??=","idempotencyKey:commandId",'bff<','"lab"','"module_not_authorized"','"cell_not_integrated"']) assert.ok(ui.includes(marker), marker);
 assert.ok(!ui.includes("localStorage")&&!ui.includes("sessionStorage"));
 // One command id per user intent (SY-04): reused on retry, freed only by a definite answer; never a fresh id on every call.
 assert.ok(!/commandId\s*:\s*crypto\.randomUUID\(\)/.test(ui),"no per-call command id");
 assert.ok(ui.includes("if(r.ok||(r.status>0&&r.status<500&&r.status!==401))delete commands.current[intent];"),"the id is freed only by a definite answer");
 // no scope, provenance or server-derived member can be sent from the browser
 assert.ok(!/tenantId|facilityId|actorId|[{,]\s*(enteredBy|verifiedBy|interpretation|status)\s*:/.test(code.join(" ").replaceAll("{status:unknown}","")), "no forged scope or flag members in request bodies");
 // no clinical vocabulary, unit, range or threshold literal
 for (const word of ["mmol","mg/dL","g/L","potassium","glucose","haemoglobin","hemoglobin","creatinine","sodium","LOINC"]) assert.ok(!ui.toLowerCase().includes(word.toLowerCase()), word);
 // a result with no configured range says so in plain words, in both languages, and the missing set-up is named
 assert.ok(ui.includes("Not checked against a range")&&ui.includes("Non comparé à un intervalle")&&ui.includes("Reference ranges or critical limits are not set up yet")&&ui.includes("ne sont pas encore configurés"));
 // no enum name in capitals is shown as text
 assert.ok(!ui.includes("NOT EVALUATED")&&!ui.includes("NOT CONFIGURED"));
 // time alone never closes a critical result: no timeout action exists in the screens
 assert.ok(ui.includes("Time alone never closes a critical result")&&ui.includes("Le temps seul ne clôt jamais")&&!ui.includes("/timeout"));
 // label printing and analyzer binding are not faked
 // The analyzer form-label key (analyzer:"Analyzer (optional)") is a field label, not a binding claim; binding claims stay forbidden.
 assert.ok(ui.includes("not relied on until the printer is validated on site")&&ui.includes("validée sur site")&&!ui.includes("P03")&&!/bound to (an |the )?analyzer|analyzer binding/i.test(ui));
});

test("the shared BFF client knows the lab base and nothing else changed in it", () => {
 const bff=read(root+"lib/clinical-bff.ts");
 assert.ok(bff.includes('"registry"|"beds"|"diagnoses"|"lab"'));
});

test("the drawn laboratory pages mount the authorized expected-result queue",()=>{
 const frame=read("apps/web/components/lab/drawn/LabDrawnFrame.tsx"),flow=read("apps/web/components/lab/drawn/LabFlow.tsx");
 assert.ok(frame.includes('<ExpectedResultWorklist lang={lang}/>')&&frame.includes('(page==="results"||page==="samples")&&followUp'));
 assert.ok(flow.includes('key:"awaited"'),"a clinician reaches it from Samples too");
});

test("lab codes read as words in the staff language, and a new order tells billing", () => {
 const text=readFileSync("apps/web/components/lab/lab-text.ts","utf8"),bench=readFileSync("apps/web/components/lab/drawn/LabFlow.tsx","utf8");
 assert.doesNotMatch(text,/replaceAll\("_"," "\)/);
 assert.match(text,/export function plainCode\(code:string,lang:Lang="en"\):string\{[\s\S]*?return stateLabel\(code,lang\);\r?\n\}/);
 assert.match(bench,/await post\("orders",\{[^\n]*\n\s*announceQueueChanged\(\);/);
});
