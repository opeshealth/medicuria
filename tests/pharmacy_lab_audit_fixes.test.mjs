// Code audit of the pharmacy and the laboratory (28 December 2026): what the buttons say is what they do.
// Pharmacy: all labels of "Dispense all" in one print job; pay-first rows are not offered as "next"; the medicine of a change is searched while typing;
// the dispensing report of an earlier day; hand-overs CSV in the page's language with names; stock request states in words; two menu entries told apart.
// Laboratory: a refused line of a panel loses nothing typed; a correction reads "5,4"; every page of the stores reports; "Results I am waiting for"
// only for those who order; the daily register on paper from reads the laboratory holds.
// Run: node --test tests/pharmacy_lab_audit_fixes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const load=file=>import(new URL("../"+file,import.meta.url).href);
const web="apps/web/",ph=web+"components/pharmacy/drawn/",lab=web+"components/lab/";
const pages=read(ph+"PharmacyDrawnPages.tsx"),sheet=read(ph+"DispenseSheet.tsx"),data=read(ph+"data.ts"),printsDoc=read(ph+"prints-doc.ts");
const flow=read(lab+"drawn/LabFlow.tsx"),frame=read(lab+"drawn/LabDrawnFrame.tsx"),bits=read(lab+"lab-drawn-bits.tsx"),labPages=read(lab+"LabDrawnPages.tsx");

// ---------------------------------------------------------------- pharmacy
test("P1 Dispense all prints the label of EVERY medicine just given, in one print job",()=>{
 assert.ok(!sheet.includes("firstLabel"),"the sheet no longer keeps only the first label");
 assert.match(sheet,/const labels:string\[\]=\[\]/);assert.match(sheet,/labels\.push\(id\)/);assert.match(sheet,/setLabelFor\(labels\)/);
 assert.match(sheet,/label:\(dispenseIds:string\[\],close:\(\)=>void\)=>ReactNode/);
 assert.match(pages,/label=\{\(ids,close\)=><LabelsPreview ids=\{ids\} onClose=\{close\} med=\{med\}\/>\}/);
 // One paper of the one print engine: a "sheet" section starts the next label (print-engine layOutLabel), and an unread label keeps its sheet and says so.
 const fn=printsDoc.slice(printsDoc.indexOf("export function labelsDoc"),printsDoc.indexOf("/** One paper. printed"));
 assert.match(fn,/kind:"label"/);assert.match(fn,/\{type:"sheet"\} as Section/);assert.match(fn,/Étiquette non lue · Label not read/);
 assert.match(read(web+"components/print/print-engine.ts"),/if\(x\.type==="sheet"\)all\.push\(\[\]\)/,"the engine makes one label for each sheet");
 const many=pages.slice(pages.indexOf("export function LabelsPreview"),pages.indexOf("/** Today's facility date"));
 assert.match(many,/<PrintPreview doc=\{doc\}/,"through the one print preview");assert.ok(!many.includes("window.print"));
});

test("P2 a prescription held for payment is not the next one, and sorts after those that can be served; urgent ones never move",()=>{
 assert.match(data,/export const waitsForPayment=\(r:Row\)=>r\.paymentHolds===true&&urgency\(r\)===URG\.length;/,"the service's own word (paymentHolds), never for an urgent row");
 assert.match(data,/urgency\(a\.r\)-urgency\(b\.r\)\|\|Number\(waitsForPayment\(a\.r\)\)-Number\(waitsForPayment\(b\.r\)\)\|\|\(Date\.parse/,"urgency first, then payment, then time");
 assert.match(pages,/const next=waiting\?\.find\(r=>!r\.stopRequested&&stageOf\(r\)!=="Exception"&&s\(r\.holdStatus\)!=="ACTIVE"&&!waitsForPayment\(r\)\);/);
 assert.match(pages,/wait for payment at the cashier/);assert.match(pages,/attendent le paiement à la caisse/);
 // The same order, proven on the comparator itself.
 const URG=["stat","asap","urgent"],urgency=r=>{const i=URG.indexOf(String(r.priority??"").toLowerCase());return i<0?URG.length:i;};
 const waits=r=>r.paymentHolds===true&&urgency(r)===URG.length;
 const sorted=rows=>rows.map((r,i)=>({r,i})).sort((a,b)=>urgency(a.r)-urgency(b.r)||Number(waits(a.r))-Number(waits(b.r))||Date.parse(a.r.receivedAt)-Date.parse(b.r.receivedAt)||a.i-b.i).map(x=>x.r.id);
 assert.deepEqual(sorted([{id:"unpaid-old",paymentHolds:true,receivedAt:"2026-12-28T08:00:00Z"},{id:"paid-new",receivedAt:"2026-12-28T09:00:00Z"},
  {id:"urgent-unpaid",priority:"URGENT",paymentHolds:true,receivedAt:"2026-12-28T09:30:00Z"},{id:"paid-old",receivedAt:"2026-12-28T08:30:00Z"}]),["urgent-unpaid","paid-old","paid-new","unpaid-old"]);
});

test("P3 the new medicine of a change is found by typing, in the shared search box",()=>{
 const form=pages.slice(pages.indexOf('const [q,setQ]=useState("")'),pages.indexOf("/** Drawn \"Release reserved stock\""));
 assert.match(pages,/import \{LiveBox\} from "\.\.\/\.\.\/shared-pickers\/LiveBox";/);
 assert.match(form,/<LiveBox id="ph-change-to"/);assert.ok(!/<select value=\{to\}/.test(form),"no dropdown of the whole medicines list");
 assert.match(form,/No medicine with these words\./);assert.match(form,/Aucun médicament avec ces mots\./);
 assert.match(form,/onType=\{v=>\{setQ\(v\);setTo\(""\)/,"typing again takes the choice back, so nothing is proposed by mistake");
});

test("P4 the dispensing report of yesterday or another day: contract, handler, proxy rule, screen",async()=>{
 const contract=JSON.parse(read("contracts/openapi/medicuria-m13-pharmacy-v1.json"));
 const op=contract.paths["/api/v1/pharmacy/reports/summary/day/{day}"]?.get;
 assert.equal(op?.operationId,"reportSummaryOfDay");assert.match(op.description,/YYYY-MM-DD, today or earlier/);
 const api=read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/Api.java"),svc=read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/ReportsService.java");
 assert.match(api,/@GetMapping\("\/reports\/summary\/day\/\{day\}"\)/);assert.match(api,/reports\.summaryOfDay\(actor\(jwt\),day\)/);
 assert.match(svc,/public Map<String,Object> summaryOfDay\(Actor a,String day\)\{\s*a\.require\(Perm\.READ\);/,"the same permission as the other periods");
 assert.match(svc,/if\(d\.isAfter\(today\)\)throw new Violation\("invalid_period"\);/);
 const {policy:allowed}=await load(web+"lib/pharmacy/proxy-policy.ts");
 const policy=read(web+"lib/pharmacy/proxy-policy.ts");
 assert.match(policy,/new RegExp\("\^reports\/summary\/day\/\\\\d\{4\}-\\\\d\{2\}-\\\\d\{2\}\$"\)/);
 assert.equal(allowed("GET","reports/summary/day/2026-12-27"),true);assert.equal(allowed("GET","reports/summary/day/yesterday"),false);assert.equal(allowed("POST","reports/summary/day/2026-12-27"),false);
 assert.match(pages,/"reports\/summary\/day\/"\+oneDay/);assert.match(pages,/Yesterday:"Hier"/);assert.match(pages,/say\("Another day","Un autre jour"\)/);
});

test("P5 hand-overs CSV in the page's language with the person's name; stock request states in words; the search says what it searches",()=>{
 const dl=pages.slice(pages.indexOf("const download=()=>{"),pages.indexOf("/** Five papers are about one record"));
 assert.ok(!dl.includes('["time","patient","medicine","quantity","unit","by"]'));
 assert.match(dl,/say\("Handed over by","Remis par"\)/);assert.match(dl,/staffName\(csvStaff,s\(r\.handedOverBy\),lang\)/);
 const req=pages.slice(pages.indexOf("export function PharmacyStockRequests"));
 assert.match(req,/PART_ISSUED:"Part issued"/);assert.match(req,/\{stateWords\(r\.status\)\}<\/td>/);assert.ok(!/:r\.status\}<\/td>/.test(req),"no raw state code in the list");
 assert.ok(!req.includes("Search number, item or reason"));assert.match(req,/Search number, state or date needed/);assert.match(req,/Rechercher un numéro, un état ou la date requise/);
 assert.ok(req.indexOf("const statusFr")<req.indexOf("const shown="),"the words are declared before the search uses them");
});

test("P6 the pharmacy's two ways to ask the store are told apart in both languages, and both stay",()=>{
 const nav=JSON.parse(read(web+"lib/app-shell/role-nav.json")).drawn;
 for(const role of ["R11","JOB-PHARMACIST","JOB-PHARMACYTECHNICIAN"]){
  const items=nav[role].sections.flatMap(x=>x.items),med=items.find(i=>i.ids?.includes("M21-S01")),other=items.find(i=>i.ids?.includes("M22-S03"));
  assert.ok(other,role+" keeps the store requests");assert.deepEqual([other.en,other.fr],["Request other items from the store","Demander d’autres articles au magasin"]);
  if(med)assert.deepEqual([med.en,med.fr],["Request medicines from the store","Demander des médicaments au magasin"]);
 }
 assert.ok(["R11","JOB-PHARMACYTECHNICIAN"].every(r=>nav[r].sections.flatMap(x=>x.items).some(i=>i.ids?.includes("M21-S01"))));
});

// ---------------------------------------------------------------- laboratory
test("L1 a refused line of a panel leaves every typed value, marks what was saved, and a second press sends only the rest",()=>{
 assert.match(frame,/if\(!how\?\.line\)setChanged\(n=>n\+1\);return true;/,"a line of several does not draw the panel anew");
 assert.match(frame,/if\(how\?\.line\)lineWhy\.current=words;else setProblem\(words\);/);
 assert.match(frame,/commandId=commands\.current\[intent\]\?\?=uuidV4\(\)/,"each line keeps its own command id until it is answered");
 const enter=flow.slice(flow.indexOf("function Enter("),flow.indexOf("/** The stored value:"));
 assert.match(enter,/post\("specimens\/"\+specimen\+"\/results",body,\{line:true\}\)/);assert.match(enter,/\/supersede",body,\{line:true\}\)/);
 assert.match(enter,/&&!saved\[l\.key\]&&val\(l\)\.value\.trim\(\)/,"a saved line is not sent again");
 assert.match(enter,/setLineErr\(\{\[l\.key\]:lineProblem\(\)\|\|notSavedText\(\)\}\)/);assert.match(enter,/data-line-refused=""/);assert.match(enter,/data-line-saved=""/);
 assert.match(enter,/Only the lines not saved yet are sent\./);assert.match(enter,/Seules les lignes non encore enregistrées sont envoyées\./);
 assert.match(enter,/if\(sending\.current\)return;/,"a second press while lines are sent does nothing");
 assert.ok(enter.lastIndexOf("finish();")>enter.indexOf("finally{sending.current=false;}"),"the panel is read again only when every line was saved");
});

test("L2 a correction reads the number as the entry form does",async()=>{
 const fix=flow.slice(flow.indexOf("// A number is read as on the entry form (readNumber)"),flow.indexOf('"/amendments",{reasonCode,testCode:s(r.testCode),analyteCode:s(r.analyteCode),valueKind:s(r.valueKind),value:sent,')+1);
 assert.match(fix,/if\(r\.valueKind==="QUANTITY"\)\{const n=readNumber\(sent\);/);assert.match(fix,/sent=n\.value;/);
 assert.ok(!flow.includes("valueKind:s(r.valueKind),value:value.trim(),"));
 const {readNumber}=await load(web+"lib/lab/specimen-input.mjs");
 assert.deepEqual(readNumber("5,4"),{ok:true,value:"5.4"});assert.equal(readNumber("1,234").ok,false);
});

test("L3 the stores reports are read to their last page; a page that fails makes the list partial, never whole",async()=>{
 const {readEveryPage,labShelf,labMarker,STORES_READ_LIMIT}=await load(lab+"lab-stock.ts");
 const full=Array.from({length:STORES_READ_LIMIT},(_,i)=>({itemId:"1",sku:"S",title:"CRP reagent",lot:"L"+i,bin:"A",daysToExpiry:90}));
 const asked=[];
 const whole=await readEveryPage(async offset=>{asked.push(offset);return offset<200?full:full.slice(0,7);});
 assert.deepEqual(asked,[0,100,200]);assert.equal(whole.rows.length,207);assert.equal(whole.complete,true);
 const cut=await readEveryPage(async offset=>{if(offset)throw new Error("down");return full;});
 assert.equal(cut.rows.length,100);assert.equal(cut.complete,false,"what was read is kept, and it is said to be partial");
 await assert.rejects(readEveryPage(async()=>{throw new Error("down");}),"a first page that fails is a failed read, not an empty shelf");
 const ours=labMarker(["REAGENT"]);
 assert.equal(labShelf([],whole.rows,[],[],ours,true).partial,false,"207 lots read to the end are the whole shelf");
 assert.equal(labShelf([],full,[],[],ours).partial,true,"one full page alone may have more behind it");
 assert.match(bits,/readEveryPage\(offset=>call<Row\[\]>\(route\+"limit="\+STORES_READ_LIMIT\+"&offset="\+offset\)\)/);
 assert.match(bits,/partial:shelf\.partial\|\|!items\.complete\|\|!all\.complete\|\|!warned\.complete/);
});

test("L4 Results I am waiting for is offered to those who order tests, not to the bench",()=>{
 assert.match(labPages,/\{\(office\|\|mayOrderTests===true\)&&<button type="button" className=\{css\.chip\} aria-pressed=\{false\} data-lab-awaited=""/);
 assert.match(labPages,/mayOrderTests=useMayOrderLab\(\)/);
});

test("L6 the daily register: the day's released requests, their validated values, and an honest paper",async()=>{
 const {ordersOfDay,registerLines,labNumbers,REGISTER_ORDER_LIMIT}=await load(lab+"lab-register.ts");
 const dayOf=m=>m.slice(0,10);
 const orders=[{orderId:"b",releasedAt:"2026-12-27T15:00:00Z",accessionNos:["L-2"]},{orderId:"a",releasedAt:"2026-12-27T09:00:00Z",accessionNos:["L-1","L-1b"]},
  {orderId:"c",releasedAt:"2026-12-26T09:00:00Z"},{orderId:"d",releasedAt:null}];
 const mine=ordersOfDay(orders,"2026-12-27",dayOf);
 assert.deepEqual(mine.map(o=>o.orderId),["a","b"],"only that day, in the order of release; a request not released is not on it");
 const {lines,unread}=registerLines(mine,{a:[{resultId:"1",status:"VERIFIED"},{resultId:"2",status:"AMENDED"},{resultId:"3",status:"ENTERED"}],b:null});
 assert.deepEqual(lines.map(l=>l.result.resultId),["1"],"only a value in force");assert.deepEqual(unread.map(o=>o.orderId),["b"],"an unread request is named, not dropped");
 assert.equal(labNumbers(mine[0]),"L-1, L-1b");assert.equal(REGISTER_ORDER_LIMIT,500);
 const paper=read(lab+"drawn/LabDailyRegister.tsx");
 assert.match(paper,/printDocument\(doc,lang\)/,"the one print engine, with the letterhead");assert.ok(!/plain:true|bare:true|window\.print/.test(paper));
 assert.match(paper,/get<\{orders:Row\[\]\}>\("orders\/status\/VERIFIED",true\)/);assert.match(paper,/"orders\/"\+s\(order\.orderId\)\+"\/results"/);
 assert.match(paper,/all\.length>=REGISTER_ORDER_LIMIT\?\[both\(`Only the \$\{REGISTER_ORDER_LIMIT\} newest validated requests could be read/,"the limit is said on the paper when it is reached");
 for(const words of ["Registre journalier du laboratoire","N° de laboratoire","Demandé par","Validé par","Résultats diffusés le "])assert.ok(paper.includes(words),words);
 assert.match(read(lab+"drawn/LabReagentsReports.tsx"),/<DailyRegister\/>/);
 // Both reads are ones the laboratory's proxy already lets through: no new endpoint.
 const policy=read(web+"lib/lab/proxy-policy.ts");
 assert.match(policy,/"\^orders\/status\/"\+K\+"\$"/);assert.match(policy,/"\^orders\/"\+U\+"\/results\$"/);
});
// ---------------------------------------------------------------- round 6: the questions become settings
test("the daily register is kept by day of release or by day of reception",async()=>{
 const {ordersOfDay,registerMoment}=await load(lab+"lab-register.ts");
 const dayOf=m=>m.slice(0,10);
 const orders=[{orderId:"a",releasedAt:"2026-12-28T09:00:00Z",firstReceivedAt:"2026-12-27T16:00:00Z"},{orderId:"b",releasedAt:"2026-12-27T15:00:00Z",firstReceivedAt:"2026-12-27T08:00:00Z"},
  {orderId:"c",releasedAt:"2026-12-27T10:00:00Z",firstReceivedAt:null}];
 assert.deepEqual(ordersOfDay(orders,"2026-12-27",dayOf).map(o=>o.orderId),["c","b"],"by release, as before, when nothing is said");
 assert.deepEqual(ordersOfDay(orders,"2026-12-27",dayOf,"received").map(o=>o.orderId),["b","a"],"by reception: in the order the samples came in; a request without a received sample is not on it");
 assert.equal(registerMoment(orders[0],"received"),"2026-12-27T16:00:00Z");assert.equal(registerMoment(orders[0]),"2026-12-28T09:00:00Z");
 const paper=read(lab+"drawn/LabDailyRegister.tsx");
 assert.match(paper,/<select id="lab-register-by"/);assert.match(paper,/<label htmlFor="lab-register-by">/);
 for(const words of ["Réception de l’échantillon","Diffusion des résultats","Résultats validés des échantillons reçus le ","Seules les demandes entièrement validées figurent ici."])assert.ok(paper.includes(words),words);
 // The service gives the moment on the list read, and the contract says so.
 const java=read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabOrderService.java");
 assert.match(java,/SELECT min\(sp\.received_at\) FROM lab_specimens sp WHERE [^"]*sp\.status<>'REJECTED'\) FROM lab_orders /);assert.match(java,/"newestUnreported", "firstReceivedAt"\);/);
 assert.ok(read("contracts/openapi/medicuria-m11-laboratory-v1.json").includes("firstReceivedAt (when the laboratory received its first sample that was not refused"));
});

test("the item list of the stores is read to its last page too",async()=>{
 const route=read(web+"app/api/operations/proxy/[...segments]/route.ts");
 assert.match(route,/const offsetLists=\(path:string\)=>path==="M22\/items"\|\|path==="M23\/items"/);
 assert.match(bits,/pages\("M22\/items\?"\)/);assert.ok(!bits.includes('call<Row[]>("M22/items?limit="'),"no single read of the items is left");
 const {labShelf,STORES_READ_LIMIT}=await load(lab+"lab-stock.ts");
 const full=Array.from({length:STORES_READ_LIMIT},(_,i)=>({id:"i"+i,recordType:"STOCK_ITEM",fields:{sku:"S"+i,title:"Reagent "+i}}));
 assert.equal(labShelf(full,[],[],[],()=>true,true,true).partial,false,"a list read to its end is whole, however long");
 assert.equal(labShelf(full,[],[],[],()=>true,true).partial,true,"a full page that was not followed is still said to be partial");
});

test("the pharmacy's two store pages carry the words of the menu, in the menu of the technician and of the pharmacy manager, and in the drawing",()=>{
 const nav=JSON.parse(read(web+"lib/app-shell/role-nav.json")).drawn;
 for(const job of ["R11","R12","JOB-PHARMACIST","JOB-PHARMACYTECHNICIAN"]){
  const text=JSON.stringify(nav[job]);
  assert.ok(!/"en":"(Procurement|Stock requests)"/.test(text),job+" keeps no old word");
  assert.ok(text.includes('"en":"Request other items from the store","fr":"Demander d’autres articles au magasin"'),job);
 }
 for(const job of ["R11","R12","JOB-PHARMACYTECHNICIAN"])assert.ok(JSON.stringify(nav[job]).includes('"en":"Request medicines from the store","fr":"Demander des médicaments au magasin"'),job);
 assert.match(pages,/procurement:\["Request medicines from the store","Demander des médicaments au magasin"\]/);
 assert.match(pages,/<h1>\{say\("Request other items from the store","Demander d’autres articles au magasin"\)\}<\/h1>/);
 const drawing=read("docs/drawings/5-pharmacy.html");
 assert.match(drawing,/const NAVLBL=\{"Procurement":"Request medicines from the store"\};/);assert.match(drawing,/NAME="Request other items from the store";/);
 assert.ok(drawing.includes('"Request medicines from the store":"Demander des médicaments au magasin"')&&drawing.includes('"Request other items from the store":"Demander d’autres articles au magasin"'));
});

test("a result typed by hand after a failed control is a setting, and the service, the database, the contract and the page say the same",()=>{
 const setting=JSON.parse(read("registers/facility-settings.d/lab-manual-entry-qc-failed.json"))[0];
 assert.deepEqual([setting.key,setting.default,setting.values.join(),setting.approval,setting.web.valuePath,setting.web.write.secondPersonFrom],
  ["lab.manualEntryWhenQcFailed","REASON_AND_SECOND_PERSON","ALLOWED,REASON_AND_SECOND_PERSON,REFUSED","two-person","manualEntryWhenQcFailed","manualEntryWhenQcFailed_waits"]);
 const field=setting.web.write.fields.find(x=>x.name==="manualEntryWhenQcFailed");
 for(const v of setting.values)assert.equal(field.optionLabels[v].length,2,v+" in both languages");
 assert.ok(JSON.parse(read(web+"lib/facility-configuration/facility-settings.json")).some(s=>s.key===setting.key),"built into the control panel list");
 const topic=JSON.parse(read("registers/facility-settings-topics.json")).topics.M11.find(x=>new RegExp(x.match).test(setting.key));
 assert.equal(topic.en,"Validation and quality control");
 const sql=read("services/clinical-core/db/migration/V1643__m11_typed_result_after_a_failed_control.sql"),undo=read("services/clinical-core/db/undo/U1643__m11_typed_result_after_a_failed_control.sql"),
  grant=read("services/clinical-core/db/runtime-authority/R1643__m11_typed_result_after_a_failed_control_runtime_scope.sql");
 assert.match(sql,/DEFAULT 'REASON_AND_SECOND_PERSON'\s+CHECK \(manual_entry_when_qc_failed IN \('ALLOWED','REASON_AND_SECOND_PERSON','REFUSED'\)\)/);
 assert.match(sql,/IF rule = 'REFUSED' THEN RAISE EXCEPTION 'manual_entry_qc_refused'/,"the database refuses on its own");
 assert.match(sql,/CHECK \(manual_qc_setting IS DISTINCT FROM 'REASON_AND_SECOND_PERSON' OR manual_qc_reason IS NOT NULL\)/);
 assert.match(sql,/CHECK \(manual_qc_setting IS DISTINCT FROM 'REASON_AND_SECOND_PERSON' OR verified_by IS NULL OR verified_by <> entered_by\)/,"the second person is read from the rule stamped on the row");
 assert.match(sql,/\('lab\.manualEntryWhenQcFailed', 'lab_settings_versions', 'manual_entry_qc_free', true, false\)/,"going to ALLOWED is held by the two-person guard");
 assert.match(sql,/^-- Apply R1643 straight after this file/m);assert.match(grant,/GRANT EXECUTE ON FUNCTION lab_manual_entry_when_qc_failed\(uuid,uuid\), lab_failed_control_analyzer\(uuid,uuid,text\) TO medicuria_clinical_runtime;/);
 for(const gone of ["DROP FUNCTION lab_failed_control_analyzer(uuid,uuid,text);","DROP COLUMN manual_entry_when_qc_failed","DROP TRIGGER lab_results_manual_qc_stamp ON lab_results;"])assert.ok(undo.includes(gone),gone);
 // Every line the list of V1590 holds is kept, word for word.
 const v1590=read("services/clinical-core/db/migration/V1590__m01_m06_m12_the_last_second_person_checks_are_settings.sql").replaceAll("\r\n","\n");
 const list=t=>t.slice(t.indexOf(" VALUES ('orderFlow.triageSecondCheck'"),t.indexOf("('m08.manager.mayValidate', 'lab_settings_versions', 'manager_may_validate', true, true)"));
 const before=list(v1590.slice(v1590.indexOf("CREATE FUNCTION clinical_second_person_flags()")));
 assert.ok(before.length>500);
 assert.equal(list(sql.replaceAll("\r\n","\n").slice(sql.replaceAll("\r\n","\n").indexOf("CREATE OR REPLACE FUNCTION clinical_second_person_flags()"))),before);
 assert.equal(list(undo.replaceAll("\r\n","\n")),before);
 const results=read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabResultService.java"),settings=read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabSettingsService.java"),
  http=read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabHttpHandler.java");
 assert.match(results,/SELECT lab_failed_control_analyzer\(\?,\?,\?\)/,"the service asks the function the database asks");
 assert.match(results,/throw new Refused\("manual_entry_qc_refused"\)/);assert.match(results,/throw new Refused\("manual_entry_reason_required"\)/);
 assert.match(results,/a\.actorId\(\)\.equals\(r\[1\]\) && LabSettingsService\.MANUAL_QC_REASON\.equals\(r\[7\]\)\) throw new Refused\("separation_of_duties"\)/);
 assert.match(results,/if \("FAULT_REPORTED"\.equals\(last\)\) throw new Refused\("analyzer_out_of_service"\);/,"with the control stop off, a machine reported unusable is still refused");
 assert.match(settings,/static final String DEFAULT_MANUAL_QC = MANUAL_QC_REASON;/);assert.match(settings,/new Choice\("lab\.manualEntryWhenQcFailed", "manualEntryWhenQcFailed", true, manualQcFree\)/);
 assert.match(http,/case "manual_entry_qc_refused":/);assert.match(http,/case "manual_entry_reason_required":/);assert.match(http,/typedOpt\.add\("manualQcReason"\);/);
 const contract=JSON.parse(read("contracts/openapi/medicuria-m11-laboratory-v1.json")).paths;
 for(const path of ["/api/v1/clinical/lab/specimens/{id}/results","/api/v1/clinical/lab/results/{id}/supersede","/api/v1/clinical/lab/results/{id}/amendments"])
  assert.deepEqual(contract[path].post.requestBody.content["application/json"].schema.properties.manualQcReason.maxLength,300,path);
 assert.deepEqual(contract["/api/v1/clinical/lab/lab-settings"].post.requestBody.content["application/json"].schema.properties.manualEntryWhenQcFailed.enum,["ALLOWED","REASON_AND_SECOND_PERSON","REFUSED",true]);
 // The page: the reason is offered when Manual is chosen while a control has failed, sent with each line, and shown to the validator.
 assert.match(flow,/const controlFailed=!analyzer&&\(analyzers\?\?\[\]\)\.some\(a=>a\.qcFailed===true\);/);
 assert.match(flow,/\.\.\.\(controlFailed&&qcWhy\.trim\(\)\.length>=3\?\{manualQcReason:qcWhy\.trim\(\)\}:\{\}\)/);
 assert.match(flow,/\{s\(r\.manualQcRule\)&&<small className=\{pages\.red\} data-manual-qc-reason="">/);
 const words=read(lab+"lab-text.ts");
 for(const code of ["manual_entry_reason_required","manual_entry_qc_refused"])assert.equal(words.split(code+":\"").length,3,code+" has words in English and French");
});
