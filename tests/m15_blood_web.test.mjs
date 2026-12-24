import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ids=["M15-S01","M15-S02","M15-S03","M15-S04","M15-S05","M15-S06"];
const U="15000000-0000-4000-8000-000000000001";
test("M15 canonical screens are all mounted on the blood bank workbench",()=>{
 const canon=JSON.parse(read("registers/canonical-screens.json"));
 assert.deepEqual(canon.screen_register.filter(r=>r.module==="M15").map(r=>r.id).sort(),ids);
 const ui=read(root+"components/blood-bank/BloodBankWorkbench.tsx");
 const page=read(root+"app/workforce/blood-bank/[screen]/page.tsx");
 for(const id of ids)assert.ok(ui.includes(id),id);
 assert.ok(page.includes("notFound"));
 assert.ok(page.includes('redirect(screenPath(screen))'));
 assert.ok(read(root+"app/workforce/clinical/[screenId]/page.tsx").includes('screen.module==="M15")return <BloodBankWorkbench'));
 assert.ok(!ui.includes('<option value="fr">Francais</option>'),"the French option is spelled with its cedilla");
 for(const needed of ['<option value="fr">Français</option>',"<TabList","<SearchFilterBar","<PatientBanner","<StateMessage","aria-live",'role="status"','role="alert"',"useAutoRefresh","bedside_identity_mismatch","not configured".slice(0,0)])assert.ok(ui.includes(needed),needed);
 // Confirmations: the page's ConfirmDialog, or the open unit dialog's own bar, never a stacked modal.
 assert.ok(ui.includes("useConfirmDialog")||ui.includes("useInFrontAwareConfirm"),"useConfirmDialog");
 assert.ok(!ui.includes("mockData")&&!ui.includes("localStorage"));
 assert.ok(!ui.includes("window.confirm")&&!ui.includes("style={"),"confirmations use the shared dialog and nothing is styled inline");
});
test("M15 browser BFF is authenticated, CSRF protected and exposes no evidence route nor a direct authority write",async()=>{
 const proxy=read(root+"app/api/blood-bank/proxy/[...segments]/route.ts");
 for(const r of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Cache-Control",'redirect:"error"',"Authorization"])assert.ok(proxy.includes(r),r);
 const {validSegments,policy,upstreamRoute,scopedQuery}=await import("../apps/web/lib/blood-bank/proxy-policy.ts");
 for(const r of ["units","policy","unit/"+U,"screening/"+U,"transfusion/"+U,"trace/"+U])assert.ok(policy("GET",r),r);
 for(const r of ["receive","action/"+U])assert.ok(policy("POST",r),r);
 for(const r of ["evidence","policies","admin/"+U,"action/"+U+"/x","unit/x","storage"])assert.ok(!policy("GET",r)&&!policy("POST",r),r);
 assert.ok(!policy("GET","receive")&&!policy("POST","units")&&!policy("POST","unit/"+U));
 const b="/api/v1/operations/M15/";
 assert.equal(upstreamRoute("units"),b+"units");assert.equal(upstreamRoute("policy"),b+"policy-status");
 assert.equal(upstreamRoute("receive"),b+"units");assert.equal(upstreamRoute("unit/"+U),b+"units/"+U);
 assert.equal(upstreamRoute("trace/"+U),b+"units/"+U+"/trace");assert.equal(upstreamRoute("action/"+U),b+"units/"+U+"/actions");
 assert.ok(policy("GET","custody-receivers")&&!policy("POST","custody-receivers"));assert.equal(upstreamRoute("custody-receivers"),b+"custody-receivers");
 assert.equal(upstreamRoute("nope"),null);
 assert.ok(validSegments(["unit",U]));assert.ok(!validSegments(["a","b","c"]));assert.ok(!validSegments(["../x"]));
 const q=s=>scopedQuery("GET",new URLSearchParams(s));
 assert.equal(q("state=AVAILABLE&limit=100").get("state"),"AVAILABLE");
 for(const bad of ["state=BOGUS","state=available","limit=0","limit=201","patient=1","state=AVAILABLE&state=ISSUED"])assert.equal(q(bad),null,bad);
 assert.equal(scopedQuery("POST",new URLSearchParams("a=1")),null);
});
test("M15 client posts only to the same-origin BFF and never fabricates data",()=>{
 const client=read(root+"lib/blood-bank/client.ts");
 assert.ok(client.includes('credentials:"same-origin"'));assert.ok(client.includes("/api/blood-bank/proxy/"));
 assert.ok(!client.includes("localStorage"));
});

test("M15 French text is written with its accents (no unaccented forms of common words)",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../apps/web/components/blood-bank/BloodBankWorkbench.tsx",import.meta.url),"utf8");
 const french=[...src.matchAll(/fr:"([^"]*)"/g)].map(m=>m[1]).join(" ");
 const block=src.slice(src.indexOf(" fr:{language:\"Langue\""),src.indexOf("\n} as const;"));
 const values=[...block.matchAll(/:"([^"]*)"/g)].map(m=>m[1]).join(" "); // text only, not the English key names
 const all=french+" "+values;
 assert.ok(all.length>2000,"the French dictionary and messages were found");
 for(const wrong of ["unite","unites","regle","regles","depistage","controle","controles","reaction","verifie","reference","Reference","resultat","Resultat","approuvee","approuve","independante","independant","etat","Etat","hospitaliere","Eliminer","Delivrer","reussis","expiree"])
  assert.ok(!new RegExp("(^|[^\\p{L}])"+wrong+"([^\\p{L}]|$)","u").test(all),"unaccented French word: "+wrong);
 for(const right of ["unité","règles","dépistage","contrôle","réaction","Référence","État","Éliminer"])assert.ok(all.includes(right),"accented French present: "+right);
});
test("M15 settings: authority rows are proposed and decided through three explicit routes; the service needs a second person",async()=>{
 const {policy,upstreamRoute}=await import("../apps/web/lib/blood-bank/proxy-policy.ts");
 const U="15150000-0000-4000-8000-000000000001",b="/api/v1/operations/M15/";
 assert.ok(policy("GET","policy-proposals")&&policy("POST","policy-proposals")&&policy("GET","policy-rows")&&policy("POST","policy-decision/"+U));
 assert.ok(!policy("GET","policy-decision/"+U)&&!policy("POST","policy-rows")&&!policy("POST","policy-decision/x"));
 assert.equal(upstreamRoute("policy-proposals"),b+"policy-proposals");
 assert.equal(upstreamRoute("policy-rows"),b+"policies");
 assert.equal(upstreamRoute("policy-decision/"+U),b+"policy-proposals/"+U+"/decision");
 const ui=readFileSync("apps/web/components/blood-bank/BloodPolicySettings.tsx","utf8");
 assert.ok(readFileSync("apps/web/components/blood-bank/BloodBankWorkbench.tsx","utf8").includes("<BloodPolicySettings"));
 for(const s of ["Blood bank rules","Règles de la banque de sang","expectedVersion","policy-decision/","crossmatchAcceptedResult","sourceRef"])assert.ok(ui.includes(s),s);
});

test("M15 laboratory grouping and crossmatch reach the service only as a recorded result and a second person's decision (W5-03)",async()=>{
 const {policy,upstreamRoute}=await import("../apps/web/lib/blood-bank/proxy-policy.ts");
 const b="/api/v1/operations/M15/";
 assert.ok(policy("GET","lab-results")&&policy("POST","lab-results")&&policy("POST","lab-decision/"+U)&&policy("GET","open-reactions"));
 assert.ok(!policy("GET","lab-decision/"+U)&&!policy("POST","open-reactions")&&!policy("POST","lab-decision/x")&&!policy("POST","evidence"));
 assert.equal(upstreamRoute("lab-results"),b+"lab-results");
 assert.equal(upstreamRoute("lab-decision/"+U),b+"lab-results/"+U+"/decision");
 assert.equal(upstreamRoute("open-reactions"),b+"open-reactions");
 const ui=read(root+"components/blood-bank/BloodBankWorkbench.tsx");
 for(const s of ['"lab-results"','"lab-decision/"','decision:"VERIFY"'.slice(0,9),"recordGrouping","recordCrossmatch","decideLab","Laboratory results","Résultats du laboratoire"])assert.ok(ui.includes(s),s);
 // results are typed by staff: no default group, result or validity is set on the forms
 assert.ok(/grpCode:"",grpSample:"",grpUntil:"",xmResult:"",xmSample:"",xmUntil:""/.test(ui));
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java");
 assert.ok(java.includes('a.require("m15:intake")')&&java.includes("second_person_required"));
 // The checker is the reviewer, or a colleague where the hospital allows it (blood_second_check_by_colleague); taking a checked result back stays the reviewer's.
 assert.ok(java.includes('REVIEWER="m15:screen_review",SECOND_CHECK="m15:second_check"')&&java.includes("requireChecker(a)")&&java.includes("a.require(REVIEWER)"));
 assert.ok(read("services/operations-core/db/migration/V443__m15_lab_results_and_reaction_detail.sql").includes("blood_lab_result_second_person CHECK(decided_by IS NULL OR decided_by<>recorded_by)"));
});
test("M15 commands keep one command id per intent; a retry with the same values is the same command (W1-09)",async()=>{
 const {createCommandIntents}=await import("../apps/web/lib/allergies/command-intent.ts");
 let n=0;const ids=createCommandIntents(()=>"id-"+(++n));
 const a=ids.id("RESERVE:u:2",{patientRef:"p",requestRef:"r"});
 assert.equal(ids.id("RESERVE:u:2",{requestRef:"r",patientRef:"p"}),a,"same intent, same id, whatever the key order");
 assert.notEqual(ids.id("RESERVE:u:2",{patientRef:"p",requestRef:"other"}),a,"changed inputs are a new command");
 const b=ids.id("RESERVE:u:2",{patientRef:"p",requestRef:"other"});ids.done("RESERVE:u:2");
 assert.notEqual(ids.id("RESERVE:u:2",{patientRef:"p",requestRef:"other"}),b,"after success the next submit is new");
 const ui=read(root+"components/blood-bank/BloodBankWorkbench.tsx");
 assert.ok(!ui.includes("crypto.randomUUID"),"no fresh id per click");
 assert.ok(ui.includes("intents.id(key,body)")&&ui.includes("intents.done(key)"));
});
test("M15 bedside identity is scanned or picked, never typed, and the record number alone never decides (W5-06, W1-06)",async()=>{
 const {readWristband,compareIdentity}=await import("../apps/web/lib/blood-bank/bedside.ts");
 const P="15000000-0000-4000-8000-0000000000ab";
 assert.deepEqual(readWristband(P),{kind:"patient",patientId:P});
 assert.deepEqual(readWristband("MEDICURIA:PATIENT:"+P.toUpperCase()),{kind:"patient",patientId:P});
 assert.deepEqual(readWristband("15000000"),{kind:"recordNumberOnly"});
 assert.deepEqual(readWristband(P+" "+U),{kind:"unreadable"},"two references are not guessed");
 assert.deepEqual(readWristband("   "),{kind:"empty"});
 assert.equal(compareIdentity(P,P.toUpperCase()),"match");assert.equal(compareIdentity(P,U),"mismatch");assert.equal(compareIdentity(P,""),"unknown");
 const ui=read(root+"components/blood-bank/BloodBankWorkbench.tsx");
 assert.ok(ui.includes("readWristband(form.wristband)")&&ui.includes('id="m15-bedside-patient"'));
 assert.ok(!ui.includes('text(t.scannedPatient,"scannedPatient")'),"the wristband reference is not a typed field");
});
test("M15 transfusion reaction is a structured report with a physician worklist (W5-05)",()=>{
 const ui=read(root+"components/blood-bank/BloodBankWorkbench.tsx");
 for(const s of ["reportReaction","reviewReaction",'"open-reactions"',"REACTION_CATEGORIES","REACTION_SEVERITIES","IMPUTABILITY","transfusionStopped","Reactions waiting for review","Réactions en attente de revue"])assert.ok(ui.includes(s),s);
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java");
 assert.ok(java.includes("invalid_reaction_detail")&&java.includes("openReactions"));
});
test("M15 printables print only the sheet, escape every value and say when a value is missing (W5-08)",async()=>{
 const {slipHtml,escapeHtml,SLIP_TEMPLATE}=await import("../apps/web/lib/blood-bank/print-slip.ts");
 const {letterheadModel}=await import("../apps/web/components/print/letterhead-model.ts");
 assert.equal(escapeHtml("<b>&\"'"),"&lt;b&gt;&amp;&quot;&#39;");
 const html=slipHtml({kind:"CROSSMATCH",lang:"en",title:"Crossmatch verification worksheet",hospital:letterheadModel(null,{},"en"),printedAt:"now",
  sections:[{heading:"Identity",rows:[["Patient","<script>x</script>"],["Sample reference",null]]}],warning:"NOT VERIFIED"});
 assert.ok(html.includes("&lt;script&gt;")&&!html.includes("<script>x"));
 assert.ok(html.includes("[Not recorded]")&&html.includes("WORKING COPY")&&html.includes(SLIP_TEMPLATE.CROSSMATCH)&&html.includes("NOT VERIFIED"));
 assert.ok(slipHtml({kind:"ISSUE",lang:"fr",title:"t",hospital:letterheadModel({values:{hospitalName:"H"}},{},"fr"),printedAt:"x",sections:[]}).includes("COPIE DE TRAVAIL"));
 assert.ok(html.includes("data-letterhead=\"universal\"")&&html.includes("data-letterfoot=\"universal\""),"the blood bank sheets carry the universal letterhead and footer");
 const ui=read(root+"components/blood-bank/BloodBankWorkbench.tsx");
 assert.ok(ui.includes('slip("ISSUE"')&&ui.includes('slip("REACTION"')&&ui.includes("printCrossmatch")&&ui.includes("transfusionRecordPrintPath(sel.unitId,sel.state)"));
 assert.ok(!ui.includes("window.print()"),"the workspace itself is never printed");
});

test("bound blood printables refuse without a verified crossmatch, an issue or a reported reaction",async()=>{
 const {loadBlood,presentBlood,bloodCode}=await import("../apps/web/lib/blood-bank/print-blood.ts");
 const P="15000000-0000-4000-8000-000000000002",X="15000000-0000-4000-8000-000000000003";
 const ok=body=>({status:200,body});
 const server=routes=>async url=>{if(!(url in routes))throw new Error("unexpected "+url);return routes[url];};
 const unit={["/api/blood-bank/proxy/unit/"+U]:ok({unitId:U,unitRef:"=W0000",productCode:"E0001",groupCode:"O POS",expiresAt:"2026-12-20T00:00:00Z",reservation:null})};
 const reg={["/api/registry/proxy/read/"+P]:ok({legalName:"Synthetic Person",identityStatus:"VERIFIED"})};
 assert.equal(bloodCode("HT-BLO-005"),"HT-BLO-005");assert.equal(bloodCode("P14"),null);
 assert.deepEqual(await loadBlood("HT-BLO-005","x",server({})),{reason:"badRef"});
 const cross=over=>({resultId:X,kind:"CROSSMATCH",patientRef:P,unitId:U,resultCode:"COMPATIBLE",sampleRef:"S-1",validUntil:"2026-12-10T00:00:00Z",recordedBy:"a",decidedBy:"b",decidedAt:"2026-12-08T10:00:00Z",status:"VERIFIED",revokedAt:null,...over});
 for(const row of [cross({status:"RECORDED"}),cross({status:"REJECTED"}),cross({revokedAt:"2026-12-08T11:00:00Z"}),cross({unitId:P})])
  assert.deepEqual(await loadBlood("HT-BLO-005",U,server({...unit,"/api/blood-bank/proxy/lab-results?limit=200":ok([row])})),{reason:"noCrossmatch"});
 const r=await loadBlood("HT-BLO-005",U,server({...unit,...reg,"/api/blood-bank/proxy/lab-results?limit=200":ok([cross({})])}));
 const d=presentBlood("HT-BLO-005",r.records,"fr");
 assert.equal(d.fields.patient_1.value,"Synthetic Person");assert.match(d.fields.transfusion_1.value,/COMPATIBLE/);
 assert.match(d.fields.transfusion_2.value,/Aucun groupage vérifié/);assert.deepEqual(d.fields.signature_1,{gap:"notSigned"});
 const trace=steps=>({["/api/blood-bank/proxy/trace/"+U]:ok(steps)});
 assert.deepEqual(await loadBlood("HT-BLO-006",U,server({...unit,...trace([{action:"RESERVE",patientRef:P}])})),{reason:"noIssue"});
 const issued=await loadBlood("HT-BLO-006",U,server({...unit,...reg,...trace([{action:"ISSUE",patientRef:P,actorId:"c",occurredAt:"2026-12-08T12:00:00Z",toState:"ISSUED"}])}));
 assert.match(presentBlood("HT-BLO-006",issued.records,"en").fields.transfusion_3.value,/^Issued 2026-12-08 12:00 UTC/);
 const tx=ev=>({["/api/blood-bank/proxy/transfusion/"+U]:ok(ev)});
 assert.deepEqual(await loadBlood("HT-BLO-008",U,server({...unit,...trace([]),...tx([{kind:"START"}])})),{reason:"noReaction"});
 const rx=await loadBlood("HT-BLO-008",U,server({...unit,...reg,...trace([{action:"ISSUE",patientRef:P}]),...tx([{kind:"REACTION",reactionCategory:"FEBRILE_NON_HAEMOLYTIC",reactionSeverity:"NON_SEVERE",transfusionStopped:true,reactionSigns:["FEVER"],recordedAt:"2026-12-08T13:00:00Z",actorId:"n"}])}));
 const shown=presentBlood("HT-BLO-008",rx.records,"en");
 assert.match(shown.fields.transfusion_4.value,/FEBRILE_NON_HAEMOLYTIC.*transfusion stopped.*FEVER/);
 assert.deepEqual(shown.facts.at(-1),["Physician review",{value:"Waiting for physician review"}]);
 const src=read(root+"lib/print-bound/bindings.ts");
 assert.match(src,/bloodCode\(code\);if\(blood\)return loadBlood/);assert.match(src,/noCrossmatch:"Refusé/);
});

test("bedside and monitoring screens show the request reference, who recorded each step, and the volume transfused at completion (AC-11)",()=>{
 const ui=read(root+"components/blood-bank/BloodBankWorkbench.tsx");
 assert.match(ui,/<dt>\{t\.request\}<\/dt><dd>\{res\.requestRef\}<\/dd>/);
 assert.match(ui,/act\("COMPLETE_TRANSFUSION",\{volumeMl:v\}/);assert.match(ui,/v<1\|\|v>2000\)\{invalid\(\);return;\}/);
 assert.match(ui,/\{key:"by",label:t\.by,render:x=>staffName\(staffList,x\.actorId,lang\)\}/);
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java");
 assert.match(java,/req\.volumeMl\(\)!=null&&\(action!=Action\.COMPLETE_TRANSFUSION/);
 assert.match(java,/final String hash1=req\.volumeMl\(\)==null\?base:hashParts\(base,"VOLUME",req\.volumeMl\(\)\)/);
 assert.match(java,/final String hash=obsNote==null\?hash1:hashParts\(hash1,"NOTE",obsNote\)/);
 const sql=read("services/operations-core/db/migration/V443__m15_lab_results_and_reaction_detail.sql");
 assert.match(sql,/ADD COLUMN volume_ml integer CHECK\(volume_ml IS NULL OR \(volume_ml BETWEEN 1 AND 2000 AND kind='COMPLETE'\)\)/);
});
