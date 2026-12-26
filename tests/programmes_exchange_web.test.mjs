/**
 * The health-programme pages for surveillance and data exchange: own addresses, both languages, only allowed reads and commands.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {allowed,query,safeSegments} from "../apps/web/lib/programmes/proxy-policy.ts";
import {PAGES,SUR_PAGES,WORD_KEYS,ERROR_KEYS,word,errorText} from "../apps/web/lib/programmes/pages.ts";

const id="0b6f3c1e-8f1a-4d2b-9c3e-2a1b4c5d6e7f";
test("the eight exchange pages exist with their own route and EN/FR text",()=>{
 assert.deepEqual(PAGES.map(p=>p.id),["X-F-P01","X-F-P02","X-F-P03","X-F-P04","X-F-P05","X-F-P06","X-F-P07","X-F-P08"]);
 for(const p of PAGES){assert.ok(p.en&&p.fr&&p.introEn&&p.introFr&&p.en!==p.fr,p.id);}
 assert.ok(existsSync("apps/web/app/workforce/programmes/exchange/[page]/page.tsx"));
 for(const k of WORD_KEYS)assert.ok(word("en",k).length>0&&word("fr",k).length>0,k);
 for(const k of ERROR_KEYS)assert.notEqual(errorText("en",k),errorText("fr",k),k);
});
test("the weekly report day and the zero report are settings the surveillance service reads",()=>{
 const J="services/programmes-core/src/main/java/org/medicuria/programmes/",specs=readFileSync(J+"FacilitySettings.java","utf8"),svc=readFileSync(J+"Surveillance.java","utf8"),
  ui=readFileSync("apps/web/components/programmes/SurveillanceWorkspace.tsx","utf8");
 for(const k of ["surveillance_weekly_report_day","surveillance_zero_report_required"]){assert.ok(specs.includes('"'+k+'"'),k);assert.ok(svc.includes('get("'+k+'")'),k);}
 assert.match(ui,/disabled=\{cmd\.busy\|\|!f\.due&&!oneWeek\(f\.start,f\.end\)\}/,"a week may leave its due time to the hospital setting");
});
test("reads and commands are allowlisted; anything else is refused",()=>{
 assert.ok(allowed("GET","connection"));assert.ok(allowed("GET","outbox/"+id));
 assert.ok(allowed("POST","connection/"+id+"/handshake"));assert.ok(allowed("POST","datasets/surveillance.case.revised.v1/switch"));
 assert.ok(allowed("POST","exceptions/"+id+"/resolution"));assert.ok(allowed("POST","identity-links/"+id+"/decision"));
 assert.ok(!allowed("POST","outbox"),"the browser never submits owner events");
 assert.ok(!allowed("GET","connection/"+id+"/handshake"));assert.ok(!allowed("POST","connection/"+id+"/delete"));
 assert.ok(!allowed("GET","../actuator"));
});
test("path segments refuse traversal and odd characters",()=>{
 assert.ok(safeSegments(["datasets","claims.claim.submitted.v1","switch"]));
 for(const bad of [[".."],["."],["a/b"],["%2e%2e"],[],["a","b","c","d","e"]])assert.ok(!safeSegments(bad),JSON.stringify(bad));
});
test("only known filters with valid values pass",()=>{
 assert.equal(query("GET","outbox",new URLSearchParams("page=0&size=25&state=queued"))?.toString(),"page=0&size=25&state=queued");
 assert.equal(query("GET","outbox",new URLSearchParams("evil=1")),null);
 assert.equal(query("GET","outbox",new URLSearchParams("page=1&page=2")),null);
 assert.equal(query("GET","identity-links",new URLSearchParams("patient=not-a-uuid")),null);
 assert.equal(query("POST","connection",new URLSearchParams("x=1")),null);
});
test("the proxy keeps the security of the model proxy",()=>{
 const src=readFileSync("apps/web/app/api/programmes/proxy/[...segments]/route.ts","utf8");
 for(const s of ["opsCheckCsrf","opsCheckOrigin","readBoundedBody","redirect:\"error\"","idempotency_key_required",'serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"programmes")',"u.protocol!==\"https:\""])
  assert.ok(src.includes(s),s);
 assert.ok(readFileSync("apps/web/lib/service-token-exchange.mjs","utf8").includes('programmes:"MEDICURIA_PROGRAMMES_OIDC_AUDIENCE"'));
});
test("no product address of OHN is written in the web code",()=>{
 for(const f of ["apps/web/lib/programmes/pages.ts","apps/web/components/programmes/ExchangeWorkspace.tsx","apps/web/components/programmes/SurveillanceWorkspace.tsx"])
  assert.ok(!/opeshealthnetwork/i.test(readFileSync(f,"utf8")),f);
});
test("the first four surveillance pages exist with EN/FR text and their routes",()=>{
 assert.deepEqual(SUR_PAGES.map(p=>p.id),["SUR-F-P02","SUR-F-P03","SUR-F-P04","SUR-F-P10"]);
 for(const p of SUR_PAGES){assert.ok(p.en&&p.fr&&p.introEn&&p.introFr&&p.en!==p.fr,p.id);}
 assert.ok(existsSync("apps/web/app/workforce/programmes/surveillance/[page]/page.tsx"));
 const reg=JSON.parse(readFileSync("registers/health-programmes.json","utf8"));
 for(const p of SUR_PAGES){const r=reg.pages.find(x=>x.id===p.id);assert.equal(r.route,"/workforce/programmes/surveillance/"+p.slug,p.id);}
});
test("surveillance commands are allowlisted and the browser cannot write a case directly",()=>{
 assert.ok(allowed("GET","sur/cases"));assert.ok(allowed("GET","sur/cases/"+id));assert.ok(allowed("POST","sur/cases/"+id+"/revision"));assert.ok(allowed("POST","sur/cases/"+id+"/notification"));
 assert.ok(allowed("POST","sur/signals/"+id+"/review"));assert.ok(allowed("POST","sur/reports/drafts"));assert.ok(allowed("POST","sur/reports/"+id+"/decision"));
 assert.ok(!allowed("POST","sur/cases"),"cases open only from a reviewed signal");assert.ok(!allowed("POST","sur/cases/"+id+"/delete"));
 assert.equal(query("GET","sur/cases",new URLSearchParams("state=confirmed&page=0"))?.toString(),"state=confirmed&page=0");
 assert.equal(query("GET","sur/cases",new URLSearchParams("patient=x")),null);
});
test("the OHN Health ID calls are allowlisted and only the request list is readable",()=>{
 for(const p of ["health-ids/lookup","health-ids/match","health-ids/links","health-ids/requests"])assert.ok(allowed("POST",p),p);
 assert.ok(allowed("GET","health-ids/requests"));assert.ok(!allowed("GET","health-ids/lookup"));assert.ok(!allowed("POST","health-ids/issue"));
 assert.equal(query("GET","health-ids/requests",new URLSearchParams("patient="+id))?.toString(),"patient="+id);
 for(const k of ["health_id_off","ohn_unavailable","health_id_not_found"])assert.notEqual(errorText("en",k),errorText("fr",k));
});
test("malaria pages are views over the surveillance kernel",async()=>{
 const {MAL_PAGES}=await import("../apps/web/lib/programmes/pages.ts");
 assert.deepEqual(MAL_PAGES.map(p=>p.id),Array.from({length:14},(_,i)=>"MAL-F-P"+String(i+1).padStart(2,"0")));
 const reg=JSON.parse(readFileSync("registers/health-programmes.json","utf8"));
 for(const p of MAL_PAGES){assert.ok(p.en!==p.fr&&p.introEn&&p.introFr,p.id);assert.equal(reg.pages.find(x=>x.id===p.id).route,"/workforce/programmes/malaria/"+p.slug,p.id);}
 const src=readFileSync("apps/web/components/programmes/SurveillanceWorkspace.tsx","utf8");
 assert.ok(src.includes('programme="MAL"')&&!/mal_cases|malaria_cases/.test(src),"no separate malaria record");
 assert.equal(query("GET","sur/reports",new URLSearchParams("programme=MAL"))?.toString(),"programme=MAL");
});
test("a Health ID is never typed as a link: it comes from OHN",async()=>{
 const {errorText}=await import("../apps/web/lib/programmes/pages.ts");
 const dir="services/programmes-core/src/main/java/org/medicuria/programmes/";
 assert.match(readFileSync(dir+"Api.java","utf8"),/g\.proposeLink\(actor\(j\),key\(k\),HealthIds\.notTyped\(req\(b\)\)\)/);
 assert.notEqual(errorText("en","health_id_from_ohn"),errorText("fr","health_id_from_ohn"));
 assert.match(readFileSync("apps/web/components/programmes/ExchangeWorkspace.tsx","utf8"),/The Health ID comes from OHN: use the search above/);
});
test("UHC-F-P02 reads the Health ID link and M20 coverage and keeps no copy",async()=>{
 const {UHC_PAGES}=await import("../apps/web/lib/programmes/pages.ts");
 assert.deepEqual(UHC_PAGES.map(p=>p.id),Array.from({length:12},(_,i)=>"UHC-F-P"+String(i+1).padStart(2,"0")));
 const reg=JSON.parse(readFileSync("registers/health-programmes.json","utf8"));
 assert.equal(reg.pages.find(x=>x.id==="UHC-F-P02").route,"/workforce/programmes/universal-health-coverage/beneficiary-search");
 const src=readFileSync("apps/web/components/programmes/UhcWorkspace.tsx","utf8");
 assert.ok(src.includes('"identity-links?patient="')&&src.includes('"coverages"')&&src.includes("HealthIdPanel"));
 assert.ok(!/opeshealthnetwork/i.test(src));
});

test("malaria care, coverage and finance pages have their routes, EN/FR text and no copied owner record",async()=>{
 const {MAL_PAGES,UHC_PAGES,FIN_PAGES}=await import("../apps/web/lib/programmes/pages.ts");
 const reg=JSON.parse(readFileSync("registers/health-programmes.json","utf8"));
 for(const [pages,dir] of [[MAL_PAGES,"malaria"],[UHC_PAGES,"universal-health-coverage"],[FIN_PAGES,"health-financing"]]){
  for(const p of pages){const r=reg.pages.find(x=>x.id===p.id);assert.ok(r,p.id);assert.equal(r.route,"/workforce/programmes/"+dir+"/"+p.slug,p.id);
   assert.ok(p.en!==p.fr&&p.introEn&&p.introFr&&p.introEn!==p.introFr,p.id);assert.equal(r.status,"built-unverified",p.id);}
  assert.ok(existsSync("apps/web/app/workforce/programmes/"+dir+"/[page]/page.tsx"),dir);
 }
 assert.deepEqual(FIN_PAGES.map(p=>p.id),Array.from({length:13},(_,i)=>"FIN-F-P"+String(i+1).padStart(2,"0")));
 const care=readFileSync("apps/web/components/programmes/CareWorkspace.tsx","utf8"),fin=readFileSync("apps/web/components/programmes/FinanceWorkspace.tsx","utf8"),uhc=readFileSync("apps/web/components/programmes/UhcWorkspace.tsx","utf8");
 for(const src of [care,fin,uhc]){assert.ok(!/opeshealthnetwork/i.test(src));assert.ok(src.includes('"/workforce/clinical/"')||src.includes("OwnerScreens"));}
 // Pages without an owner, adapter or approved definition say so and change nothing.
 for(const [src,n] of [[care,1],[uhc,1],[fin,1]])assert.ok((src.match(/<Unavailable /g)??[]).length>=n);
 // Owner reads (MAL-F-P13, FIN-F-P08) show no figure when an owner is down or its answer is incomplete.
 for(const src of [care,fin])assert.ok(src.includes('data-fail-closed="true"')&&src.includes('d.state!=="READ"'));
 // Indicator pages show numbers only from M28 for approved definitions, and say why otherwise.
 const ind=readFileSync("apps/web/components/programmes/IndicatorsPanel.tsx","utf8");
 for(const page of ["MAL-F-P01","UHC-F-P12","FIN-F-P13"])assert.ok((care+uhc+fin).includes('page="'+page+'"'),page);
 assert.ok(ind.includes("NO_APPROVED_DEFINITION")&&ind.includes('data-fail-closed="true"')&&ind.includes('"programme-indicators"'));
 assert.ok(!/dose|regimen/i.test(care.replace(/no regimen or dose|aucun schéma ni dose|no dose rule|aucune règle de dose/gi,"")),"no dose or regimen field");
});
test("care, coverage and finance commands are allowlisted; owner relays stay out of the browser",()=>{
 for(const p of ["code-lists","code-lists/"+id+"/decision","mal/links","mal/links/"+id+"/withdraw","mal/cases/"+id+"/outcomes","mal/outcomes/"+id+"/review","mal/interventions","mal/interventions/"+id+"/void",
  "uhc/applications","uhc/applications/"+id+"/review","uhc/applications/"+id+"/decision","uhc/applications/"+id+"/owner-record","fin/remittances","fin/remittance-lines/"+id+"/proposal","fin/cost-snapshots/"+id+"/decision","fin/closes","fin/closes/"+id+"/decision"])assert.ok(allowed("POST",p),p);
 for(const p of ["mal/commodities","fin/receivables","fin/closes"])assert.ok(allowed("GET",p),p);
 assert.ok(!allowed("POST","fin/closes/"+id+"/reopen"),"a closed month is never reopened from the browser");
 for(const p of ["indicators","indicators/"+id+"/decision","indicators/"+id+"/retire","fin/expenditure-feeds"])assert.ok(allowed("POST",p),p);
 assert.ok(allowed("GET","fin/expenditure-feeds"));assert.equal(query("GET","indicators",new URLSearchParams("page=UHC-F-P12"))?.toString(),"page=UHC-F-P12");
 assert.equal(query("GET","indicators",new URLSearchParams("page=MAL-F-P02")),null);assert.ok(!allowed("POST","indicators/"+id+"/delete"));
 assert.ok(!allowed("POST","mal/lab-evidence"),"verified results come from the M11 relay only");
 assert.ok(!allowed("POST","mal/links/"+id+"/delete"));assert.ok(!allowed("POST","fin/remittances/"+id+"/write-off"));
 assert.equal(query("GET","mal/links",new URLSearchParams("page=MAL-F-P03"))?.toString(),"page=MAL-F-P03");
 assert.equal(query("GET","mal/links",new URLSearchParams("page=X")),null);
 assert.equal(query("GET","code-lists",new URLSearchParams("programme=SUR")),null);
 assert.equal(query("GET","inbox",new URLSearchParams("page=0&size=100&dataset=coverage.eligibility.decided.v1"))?.toString(),"page=0&size=100&dataset=coverage.eligibility.decided.v1");
 for(const f of ["UhcWorkspace","FinanceWorkspace"])assert.ok(!/items\.filter\(x=>x\.dataset/.test(readFileSync("apps/web/components/programmes/"+f+".tsx","utf8")),f+" filters on the server");
 for(const k of ["code_list_not_approved","code_not_approved","patient_mismatch","independent_reviewer_required","period_locked","open_items_in_period","report_not_in_period","period_not_ended"])assert.notEqual(errorText("en",k),errorText("fr",k),k);
});
test("UHC adapters: configuration, checks and tariffs are allowlisted; consumption stays closed",async()=>{
 for(const p of ["uhc/adapters","uhc/adapters/"+id+"/decision","uhc/adapters/"+id+"/stop","uhc/eligibility/check","uhc/registry/search","uhc/authority/check","uhc/tariffs/lookup",
  "uhc/tariffs","uhc/tariffs/"+id+"/decision","uhc/tariffs/"+id+"/retire"])assert.ok(allowed("POST",p),p);
 assert.ok(!allowed("POST","uhc/consumption"),"no consumption command exists");assert.ok(!allowed("POST","uhc/adapters/"+id+"/delete"));
 assert.equal(query("GET","uhc/answers",new URLSearchParams("kind=ELIGIBILITY&subject="+id))?.toString(),"kind=ELIGIBILITY&subject="+id);
 assert.equal(query("GET","uhc/answers",new URLSearchParams("subject=x")),null);
 const uhc=readFileSync("apps/web/components/programmes/UhcWorkspace.tsx","utf8");
 assert.ok(uhc.includes('"uhc/eligibility/check"')&&uhc.includes('"uhc/registry/search"')&&uhc.includes('"uhc/authority/check"')&&uhc.includes('"uhc/tariffs/lookup"'));
 assert.ok(/consumption:.*<Unavailable /.test(uhc),"UHC-F-P08 stays fail-closed");
 const {word}=await import("../apps/web/lib/programmes/pages.ts");
 for(const k of ["notBinding","checkEligibility","searchRegistry","askAuthority","lookupTariff","adapters","tariffs"])assert.notEqual(word("en",k),word("fr",k),k);
 assert.notEqual(errorText("en","authority_answer_conflict"),errorText("fr","authority_answer_conflict"));
});
test("a form named by an address waits until its line is found, and a patient chosen by hand can be changed",()=>{
 const web=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8");
 for(const p of ["programmes/drawn/Register.tsx","support-clinics/register/Workspace.tsx"])
  assert.match(web(p),/if\(pressed\.current===mark\|\|read\.phase==="loading"\|\|seek\)return;/,p+": a line on the second page keeps its press");
 const form=web("programmes/drawn/FormDrawer.tsx");
 assert.match(form,/!\(ofCase&&vals\.patientRef===ofCase\)&&<PatientCombobox/,"only the patient of the chosen case is not asked again");
 assert.match(web("programmes/drawn/Register.tsx"),/put\.status===422\)\)return cardRefusal\(lang,put\)/,"a value the child's record refuses is not called a failure to try again");
});
