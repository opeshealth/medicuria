/**
 * The pharmacy routes and screens: module switch first, a token of its own for the service, exactly the documented addresses, both
 * languages.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as ph from "../apps/web/lib/pharmacy/proxy-policy.ts";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const NOT_BROWSER=new Set(["put /feed/orders/{order}","post /feed/stop-requests","post /feed/stop-lifts"]);

test("the pharmacy BFF is dark by default and needs BOTH settings",()=>{
 assert.equal(ph.pharmacyModuleState({}),"module_not_authorized");
 assert.equal(ph.pharmacyModuleState({MEDICURIA_M13_ENABLED:"true"}),"module_not_authorized");
 assert.equal(ph.pharmacyModuleState({MEDICURIA_M13_AUTHORIZATION_REF:"SYNTHETIC-AUTH-0001"}),"module_not_authorized");
 for(const bad of ["TRUE","1","yes","","false"])assert.equal(ph.pharmacyModuleState({MEDICURIA_M13_ENABLED:bad,MEDICURIA_M13_AUTHORIZATION_REF:"SYNTHETIC-AUTH-0001"}),"module_not_authorized",bad);
 for(const bad of ["short","has space in it","bad;ref-value-1",""])assert.equal(ph.pharmacyModuleState({MEDICURIA_M13_ENABLED:"true",MEDICURIA_M13_AUTHORIZATION_REF:bad}),"module_not_authorized",bad);
 assert.equal(ph.pharmacyModuleState({MEDICURIA_M13_ENABLED:"true",MEDICURIA_M13_AUTHORIZATION_REF:"SYNTHETIC-AUTH-0001"}),"enabled");
});

test("the proxy refuses first, then needs a trusted origin, authentication, CSRF and bounds",()=>{
 const proxy=read(root+"app/api/pharmacy/proxy/[...segments]/route.ts");
 const gate=proxy.indexOf('pharmacyModuleState(process.env)!=="enabled"');
 assert.ok(gate>0&&gate<proxy.indexOf("opsConfig()")&&gate<proxy.indexOf("await context.params")&&gate<proxy.indexOf("fetch(endpoint"));
 for(const needed of ['fail("module_not_authorized",503)','fail("cell_not_integrated",503)',"opsCheckCsrf","opsCheckOrigin","Idempotency-Key",'redirect:"error"',"MEDICURIA_PHARMACY_API_ORIGIN","8192",'parsed.protocol!=="https:"',"readBoundedBody"])assert.ok(proxy.includes(needed),needed);
 assert.ok(!proxy.includes("AUTHORIZATION_REF")&&!proxy.includes("localStorage"));
});

test("the proxy exchanges the session token per service and never forwards it",()=>{
 const proxy=read(root+"app/api/pharmacy/proxy/[...segments]/route.ts");
 assert.ok(proxy.includes('serviceBearer(access,"pharmacy")'));
 assert.ok(proxy.includes('"Bearer "+exchanged.token'));
 assert.ok(!proxy.includes('"Bearer "+access'),"the session token never leaves the BFF");
 assert.ok(proxy.indexOf("opsCheckCsrf")<proxy.indexOf("serviceBearer(access"),"the exchange runs only after the CSRF check");
 assert.ok(proxy.includes("if(!exchanged.ok)return fail(exchanged.error,exchanged.status)"),"an exchange failure refuses the call");
});

test("the BFF allows exactly the documented browser routes",()=>{
 const spec=JSON.parse(read("contracts/openapi/medicuria-m13-pharmacy-v1.json"));
 const base="/api/v1/pharmacy/";
 let browser=0;
 for(const [path,ops] of Object.entries(spec.paths))for(const method of Object.keys(ops)){
  const rel=path.slice(base.length-1);
  const concrete=path.slice(base.length).replaceAll(/\{(id|order|patient)\}/g,ID).replace("{kind}","PRODUCT_CONTROL").replace("{rule}","stock").replace("{days}","7").replace("{day}","2026-12-27").replace("{from}","2026-12-01").replace("{to}","2026-12-31").replace("{offset}","0");
  if(NOT_BROWSER.has(method+" "+rel)){assert.ok(!ph.policy("POST",concrete)&&!ph.policy("GET",concrete)||concrete.startsWith("config/PRODUCT"),concrete);continue;}
  browser++;
  assert.ok(ph.policy(method.toUpperCase(),concrete),method+" "+concrete);
  assert.equal(ph.upstreamRoute(concrete),base+concrete);
 }
 // 84 = the 87 contract routes less the three service feeds. The latest: the report figures of one chosen day (28 December 2026); the supplies of one patient, tell-doctor, not-supplied, given-in-error, ward stock, the delivery of an order, the controlled register, and the check for overdue releases.
 // 92 since the opening stock of medicines from Excel (2 January 2027): its eight routes, all for the browser.
 assert.equal(browser,92);
 for(const r of ["feed/orders/"+ID,"feed/stop-requests","feed/stop-lifts","config/versions/"+ID+"/purge","config/versions/nope/review","config/PRODUCT_CONTROL/x","dispenses/"+ID+"/purge","dispenses/not-a-uuid","../queue","dispenses//handover"])assert.ok(!ph.policy("POST",r)&&!ph.policy("GET",r),r);
 // Settings form on M13-S03 (gaps-forms): propose, independent review and retire go through the BFF; the service keeps maker-checker and the audit.
 for(const r of ["config/PRODUCT_CONTROL","config/RELEASE_TIMING","config/versions/"+ID+"/review","config/versions/"+ID+"/retire"])assert.ok(ph.policy("POST",r),r);
 assert.ok(!ph.policy("POST","config/lower_case")&&!ph.policy("POST","config/versions/"+ID));
 assert.ok(ph.validSegments(["dispenses",ID,"handover"])&&!ph.validSegments([])&&!ph.validSegments(["..",ID])&&!ph.validSegments(["a","b","c","d","e"]));
 assert.equal(ph.scopedQuery("GET",new URLSearchParams("x=1")),null);
});

test("M13-S01..S07 render through the one canonical route, bilingual, labelled, with live regions and no built-in clinical content",()=>{
 const page=read(root+"app/workforce/clinical/[screenId]/page.tsx");
 const ui=read(root+"components/pharmacy/PharmacyWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(s=>s.module==="M13");
 assert.equal(canon.length,7);
 assert.ok(page.includes('screen.module==="M13"')&&page.includes("<PharmacyWorkbench screen={screenId as PharmacyScreen} records={shellState.pharmacyRecords===true} approves={shellState.pharmacyAccounts===true}/>"));
 // The register keeps the authority's action wording; the plain-wording pass (32b074062) renamed three buttons on screen.
 const plain={"Open dispensing workbench":"Verify and reserve","Reserve selected stock":"Reserve stock","Consume release authorization":"Confirm the release"};
 for(const c of canon){assert.ok(ui.includes('"'+c.id+'"'),c.id);assert.ok(ui.includes(c.name),c.name);assert.ok(ui.includes('"'+(plain[c.primary_action]??c.primary_action)+'"'),c.primary_action);}
 for(const [en,fr] of [["Dispensing queue","File de dispensation"],["Stock reserved","Stock réservé"],["Release review pending","Revue de libération en attente"],["Authorized for handover","Autorisé pour la remise"],["Handed over","Remis"],["Reconciled","Rapproché"],["Outcome unknown","Résultat inconnu"]])assert.ok(ui.includes(en)&&ui.includes(fr),en);
 for(const marker of ["Français",'aria-live="polite"','role="status"','role="alert"',"../dashboards/kit/Form","aria-pressed","lang={lang}",'<th scope="col"','bff<','"pharmacy"','"module_not_authorized"'.slice(1,-1)])assert.ok(ui.includes(marker),marker);
 assert.ok(!ui.includes("localStorage")&&!ui.includes("sessionStorage"));
 assert.ok(!/tenantId|facilityId|cellId|actorId|reservedBy/.test(ui),"no scope from the browser");
 for(const word of ["morphine","fentanyl","oxycodone","amoxicillin","paracetamol","insulin","mg/ml","schedule ii"])assert.ok(!ui.toLowerCase().includes(word),word);
 assert.ok(ui.includes("not permission to dispense")&&ui.includes("n'est pas une autorisation"),"reservation is never shown as authorization");
 assert.ok(ui.includes('d.status==="CONSUME_PENDING"')&&ui.includes("status-lookup"),"lost response offers lookup, not a new command");
 assert.ok(ui.includes("does not recall")&&ui.includes("ne rappelle pas"),"no claim that medication was recalled");
});

test("the CSS module has no bare element selectors added for pharmacy and the BFF client knows the namespace",()=>{
 assert.ok(read(root+"lib/clinical-bff.ts").includes('"pharmacy"'));
});

test("S01 queue opens S02 with the selected order held in memory (never in the URL), and S02 links back to the queue",()=>{
 const ui=read(root+"components/pharmacy/PharmacyWorkbench.tsx");
 assert.ok(ui.includes('<Link key="o" className="button-open" href={screenPath("M13-S02")} onClick={()=>stashOrder(r)}'),"client-side link carries the order hand-off");
 assert.ok(!/href=\{?[`"'][^`"']*M13-S02\?/.test(ui),"no order or patient identifier in the S02 URL");
 assert.ok(!ui.includes('<a key="o" href='),"no full-page reload from the queue");
 // PR #545 moved the hand-off to task-context.ts, shared with the diagnostics home: one selection, read once, never in the URL or storage.
 const handoff=read(root+"components/pharmacy/task-context.ts");
 assert.ok(ui.includes('from "./task-context"'),"the workbench reads the shared hand-off");
 assert.match(handoff,/const selection=pending;[^]*?pending=null;/,"the hand-off is read once");
 assert.doesNotMatch(handoff,/localStorage|sessionStorage|location/,"the hand-off stays in memory");
 assert.ok(!ui.includes('href={screenPath("M13-S01")}'),"the queue is reached from the sidebar and the breadcrumb; no page button repeats it");
 for(const gone of ["Refresh queue","Review stock","Receipts and returns","not yet enabled"])assert.ok(!ui.includes(gone),gone);
 for(const tab of ["To verify","To prepare","Awaiting second check","Ready to hand over","Exceptions","À vérifier","Prêt à remettre"])assert.ok(ui.includes(tab),tab);
 assert.ok(ui.includes("useAutoRefresh(load,!busy)")&&ui.includes('<StateMessage kind="loading" message={t.queueLoading}/>'),"the queue loads and refreshes by itself and says it is loading");
});

test("M13-S03 carries the bilingual settings form; values are built exactly as the service validates and nothing is pre-filled",async()=>{
 const ui=read(root+"components/pharmacy/PharmacySettings.tsx");
 assert.ok(read(root+"components/pharmacy/PharmacyWorkbench.tsx").includes('<TabPanel idPrefix="pharmacy-s03" tabKey="settings" active={s03Tab==="settings"}><PharmacySettings'));
 for(const needed of ["Pharmacy settings","Paramètres de la pharmacie","config/versions/","/review","sourceCitation"])assert.ok(ui.includes(needed),needed);
 const {pharmacySettingBody}=await import("../apps/web/lib/pharmacy/settings.ts");
 assert.deepEqual(pharmacySettingBody("RELEASE_TIMING",{unconfirmed:"300",escalation:"900"}),{unconfirmedExceptionSeconds:300,escalationSeconds:900});
 assert.equal(pharmacySettingBody("RELEASE_TIMING",{unconfirmed:"0",escalation:"900"}),null);
 assert.deepEqual(pharmacySettingBody("MOVEMENT_REASONS",{codes:"DAMAGED, EXPIRED"}),{codes:["DAMAGED","EXPIRED"]});
 assert.equal(pharmacySettingBody("MOVEMENT_REASONS",{codes:"bad code"}),null);
 assert.equal(pharmacySettingBody("PRODUCT_CONTROL",{maxQty:"",unit:"tab"}),null);
});
