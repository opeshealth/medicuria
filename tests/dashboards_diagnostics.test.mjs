import {screenPath,homeArea} from "../apps/web/lib/app-shell/workforce-routes.mjs";
// Diagnostics role homes (pharmacist M13, laboratory M11, imaging M12, blood bank M15): data rules, BFF allow-lists, EN/FR rendering and style rules.
import test from "node:test";
import assert from "node:assert/strict";
import {dynamicSync} from "./fixtures/next_dynamic_sync.mjs";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
const diag=await import(pathToFileURL(path.join(root,"apps/web/lib/dashboards/diagnostics.mjs")).href);
const dash=await import(pathToFileURL(path.join(root,"apps/web/lib/app-shell/role-dashboard.mjs")).href);
const {DEMO_ROLES,JOB_ROLES}=await import(pathToFileURL(path.join(root,"apps/web/lib/demo-login.mjs")).href);
const {ownHomeArea}=await import(pathToFileURL(path.join(root,"apps/web/lib/app-shell/role-profile.mjs")).href);
const catalog=JSON.parse(readFileSync(path.join(root,"apps/web/lib/app-shell/catalog.json"),"utf8"));
const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
// The drawn laboratory pages (owner, 13 December: total replacement by the drawing) live at plain-word addresses outside the screen catalogue.
const labPages=[...readFileSync(new URL("../apps/web/components/lab/lab-pages-text.ts",import.meta.url),"utf8").split("LAB_PAGE_ROUTES")[1].split("};")[0].matchAll(/"(\/workforce\/laboratory\/[a-z-]+)"/g)].map(m=>m[1]);
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const localRequire=name=>{
  if(name==="next/dynamic")return dynamicSync(React,localRequire);
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  // The reception home reads ?desk= (its drawn Arrivals and Check-in points pages); outside the router there is no query.
  if(name==="next/navigation")return {useSearchParams:()=>null,usePathname:()=>"/workforce",useRouter:()=>({push(){},replace(){},refresh(){}})};
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("dashboards/diagnostics.mjs"))return diag;
  if(name.endsWith("role-dashboard.mjs"))return dash;
  if(name.startsWith(".")&&!path.extname(name)){const t=path.resolve(path.dirname(file),name);const f=[".ts",".tsx","/index.ts","/index.tsx"].map(x=>t+x).find(x=>existsSync(x));return load(path.relative(root,f??t+".tsx"));}
  if(name==="lucide-react")return appRequire(name);
  return from(name);
 };
 new Function("require","module","exports",out)(localRequire,module,module.exports);return module.exports;
}
const NOW=Date.UTC(2026,11,4,12,0,0);
const ok=(rows,capped=false)=>({phase:rows.length?"ready":"empty",rows,capped});

test("the diagnostics home is chosen by the role's work area, only where the server lets the session open the module",()=>{
 const open={M11:"check",M12:"check",M13:"available",M15:"available"};
 assert.equal(diag.diagnosticsRole("M13",open),"pharmacy");assert.equal(diag.diagnosticsRole("M11",open),"laboratory");
 assert.equal(diag.diagnosticsRole("M12",open),"imaging");assert.equal(diag.diagnosticsRole("M15",open),"bloodbank");
 for(const s of [undefined,"role","off","setup","unreachable","signin"])assert.equal(diag.diagnosticsRole("M13",{M13:s}),null,String(s));
 for(const a of [undefined,"","M05","M10","M22","programmes","__proto__","toString"])assert.equal(diag.diagnosticsRole(a,{...open,M05:"available"}),null,String(a));
 const homes=Object.fromEntries(DEMO_ROLES.filter(r=>!r.portal).map(r=>[r.id,homeArea(r.home)]));
 assert.equal(diag.diagnosticsRole(homes.pharmacist,open),"pharmacy");
 assert.equal(diag.diagnosticsRole(homes["lab-technician"],open),"laboratory");
 assert.equal(diag.diagnosticsRole(homes.radiographer,open),"imaging");
 assert.equal(diag.diagnosticsRole(homes.doctor,open),null,"sibling homes keep their own dashboards");
});

test("every source is an allow-listed BFF read and every panel opens a canonical screen",()=>{
 const policy=rel=>load(rel);
 const lab=policy("apps/web/lib/lab/proxy-policy.ts"),img=policy("apps/web/lib/imaging/proxy-policy.ts"),ph=policy("apps/web/lib/pharmacy/proxy-policy.ts"),m15=policy("apps/web/lib/blood-bank/proxy-policy.ts");
 const ops=readFileSync(path.join(root,"apps/web/app/api/operations/proxy/[...segments]/route.ts"),"utf8");
 const check={
  "/api/lab/proxy/":(r,q)=>lab.policy("GET",r)&&lab.scopedQuery("GET",q)!==null,
  "/api/imaging/proxy/":(r,q)=>img.policy("GET",r)&&img.scopedQuery("GET",q)!==null,
  "/api/pharmacy/proxy/":(r,q)=>ph.policy("GET",r)&&ph.scopedQuery("GET",q)!==null,
  "/api/blood-bank/proxy/":(r,q)=>m15.policy("GET",r)&&m15.scopedQuery("GET",q)!==null,
  "/api/operations/proxy/":(r,q)=>/^M22\/stores\/reports\/(?:reorder|expiry)$/.test(r)&&ops.includes("reports/(?:reorder|expiry|returns-review|classification-review)")
   &&ops.includes("const storesLimited=/^M22\\/stores\\/(?:reports\\/(?:reorder|expiry|returns-review)|adjustments|stock-counts)$/;")&&[...q.keys()].every(k=>k==="limit")&&Number(q.get("limit"))<=100,
 };
 for(const [role,sources] of Object.entries(diag.SOURCES)){
  assert.equal(new Set(sources.map(s=>s.id)).size,sources.length,role);
  for(const s of sources){
   const url=new URL(s.api,"https://x.invalid"),prefix=Object.keys(check).find(p=>url.pathname.startsWith(p));
   assert.ok(prefix,s.api);assert.ok(check[prefix](url.pathname.slice(prefix.length),url.searchParams),"allow-listed: "+s.api);
   assert.ok(routes.has(s.module+"-S01"),s.module);
  }
 }
 for(const [role,targets] of Object.entries(diag.TARGETS))for(const [k,id] of Object.entries(targets))
  assert.equal(routes.get(id),screenPath(id),role+"."+k);
 for(const item of ["pharmacy","laboratory","imaging","bloodbank"])assert.ok(diag.SOURCES[item].length>0);
 // v2.4 quick actions: every action opens a catalogued screen of the home's own module (the module whose status selects the home), in both languages, without codes.
 const areaOf=Object.fromEntries(Object.entries(diag.DIAGNOSTICS_AREAS).map(([area,role])=>[role,area]));
 const spec={pharmacy:["M13-S01","M13-S02","M13-S03"],laboratory:["M11-S05","M11-S06","M11-S04"],imaging:["M12-S04","M12-S02","M12-S05","M12-S06","M12-S07"],bloodbank:["M15-S05","M15-S03","M15-S02","M15-S04"]};
 assert.equal(diag.ACTION_LIMIT,5);
 for(const role of ["pharmacy","laboratory","imaging","bloodbank"]){
  const en=diag.DIAGNOSTICS_TEXT.en[role].actions,fr=diag.DIAGNOSTICS_TEXT.fr[role].actions;
  assert.deepEqual(Object.keys(en),Object.keys(fr),role+" keeps one row order in both languages");
  for(const key of Object.keys(en)){
   const id=diag.TARGETS[role][key];assert.ok(routes.has(id),role+"."+key);assert.equal(id.split("-")[0],areaOf[role],role+"."+key+" stays in the home's own module");
   for(const label of [en[key],fr[key]])assert.doesNotMatch(label,/\bM\d\d\b|-S\d\d/,"no internal code in "+role+"."+key);
  }
  const row=Object.keys(en).slice(0,diag.ACTION_LIMIT).map(key=>diag.TARGETS[role][key]);
  for(const id of spec[role])assert.ok(row.includes(id),role+" row offers "+id);
 }
 assert.deepEqual(Object.keys(diag.DIAGNOSTICS_TEXT.en.pharmacy.actions).slice(0,3),["queue","workbench","release"]);
 assert.deepEqual(Object.keys(diag.DIAGNOSTICS_TEXT.en.laboratory.actions).slice(0,3),["bench","results","specimen"]);
 assert.deepEqual(Object.keys(diag.DIAGNOSTICS_TEXT.en.imaging.actions).slice(0,5),["acquisition","screening","study","report","verify"]);
});

test("only a successful recognisable list may say nothing is waiting; gate, role and sign-in refusals stay distinct",()=>{
 const src={id:"x",list:"items",cap:3};
 assert.deepEqual(diag.readPhase(200,{items:[]},src),{phase:"empty",rows:[],capped:false});
 assert.deepEqual(diag.readPhase(200,{items:[{a:1},{a:2},{a:3}]},src),{phase:"ready",rows:[{a:1},{a:2},{a:3}],capped:true});
 assert.deepEqual(diag.readPhase(200,[{a:1}],{id:"y"}),{phase:"ready",rows:[{a:1}],capped:false});
 for(const body of [null,{},{items:"x"},{items:[1]},[null],"[]"])assert.equal(diag.readPhase(200,body,src).phase,"unavailable",JSON.stringify(body));
 assert.equal(diag.readPhase(401,null,src).phase,"login");
 for(const s of [403,404])assert.equal(diag.readPhase(s,null,src).phase,"denied");
 assert.equal(diag.readPhase(503,{error:"module_not_authorized"},src).phase,"off");
 for(const s of [0,400,409,500,503])assert.equal(diag.readPhase(s,{error:"lab_unavailable"},src).phase,"unavailable");
 assert.equal(diag.combinedPhase({a:ok([]),b:{phase:"unavailable"}},["a","b"]),"unavailable");
 assert.equal(diag.combinedPhase({a:ok([]),b:ok([])},["a","b"]),"empty");
 assert.equal(diag.combinedPhase({a:ok([{}])},["a","b"]),"loading");
});

const pharmacyReads=()=>({
 queue:ok([{orderRef:"o1",priority:"ROUTINE",latestDispenseStatus:null,patientLabel:"Synthetic A",productCode:"P1",quantity:2,unit:"tab"},
  {orderRef:"o2",priority:"STAT",latestDispenseStatus:"RELEASE_REQUESTED",patientLabel:"Synthetic B",productCode:"P2",quantity:1,unit:"amp"},
  {orderRef:"o3",priority:"URGENT",latestDispenseStatus:"AUTHORIZED",patientLabel:"Synthetic C",productCode:"P3",quantity:5,unit:"ml"},
  {orderRef:"o4",priority:"ASAP",latestDispenseStatus:"DENIED",patientLabel:"Synthetic D",productCode:"P4",quantity:1,unit:"tab"}]),
 exceptions:ok([{exceptionId:"e1",kind:"STOP_REQUESTED",status:"OPEN",openedAt:"2026-12-04T09:00:00Z"},{exceptionId:"e2",kind:"OUTCOME_UNKNOWN",status:"RESOLVED"},
  {exceptionId:"e3",kind:"STOP_REQUESTED",status:"RESOLVED",stopConfirmationStatus:"PENDING",openedAt:"2026-12-03T09:00:00Z"}]),
 movements:ok([{movementId:"m1",movementType:"ADJUST_OUT",status:"PROPOSED",quantity:1,locationCode:"PH-1",reasonCode:"BREAKAGE",proposedAt:"2026-12-04T08:00:00Z"},{movementId:"m2",status:"APPROVED"}]),
 stock:ok([{batchId:"b1",productCode:"P1",batchNo:"L1",expiryDate:"2026-12-03",status:"ACTIVE",onHand:4,available:4,locationCode:"PH-1"},
  {batchId:"b2",productCode:"P2",batchNo:"L2",expiryDate:"2027-06-01",status:"QUARANTINED",onHand:3,available:3},
  {batchId:"b3",productCode:"P3",batchNo:"L3",expiryDate:"2027-06-01",status:"ACTIVE",onHand:2,available:0,reserved:2},
  {batchId:"b4",productCode:"P4",batchNo:"L4",expiryDate:"2026-12-04",status:"ACTIVE",onHand:2,available:2}]),
 references:ok([{productCode:"P5",reorderLevel:"100"}]),
 reorder:ok([{itemId:"i1",title:"Gloves",usableAvailable:2,reorderPoint:10},{itemId:"i2",title:"Gauze",usableAvailable:50,reorderPoint:10}]),
 expiry:ok([{itemId:"i3",title:"Saline",lot:"S1",bin:"B1",expiryDate:"2026-12-20",status:"EXPIRING",daysToExpiry:16}]),
 // Updated 2026-12-13 (pharmacy drawing 5-pharmacy.html): the dispenses read gives Dispensed Today, Patients Served, Common Medicines and Patient History.
 dispenses:ok([{dispenseId:"d1",orderRef:"o9",patientRef:"p1",productCode:"P1",quantity:2,unit:"tab",status:"HANDED_OVER",reservedAt:"2026-12-04T10:00:00Z"},
  {dispenseId:"d2",orderRef:"o8",patientRef:"p2",productCode:"P1",quantity:1,unit:"tab",status:"RECONCILED",reservedAt:"2026-12-04T09:00:00Z"},
  {dispenseId:"d3",orderRef:"o7",patientRef:"p2",productCode:"P2",quantity:1,unit:"amp",status:"HANDED_OVER",reservedAt:"2026-12-03T10:00:00Z"},
  {dispenseId:"d4",orderRef:"o2",patientRef:"p2",productCode:"P2",quantity:1,unit:"amp",status:"RESERVED",reservedAt:"2026-12-04T11:00:00Z"}]),
});
test("pharmacist: handed-over dispenses give today's figures against yesterday and the medicines given most",()=>{
 const v=diag.pharmacyView(pharmacyReads(),NOW);
 assert.deepEqual(v.givenToday.map(d=>d.dispenseId),["d1","d2"],"handed over or reconciled today; a reservation is not a dispense given");
 assert.deepEqual(v.givenYesterday.map(d=>d.dispenseId),["d3"]);
 assert.equal(v.servedToday,2);assert.equal(v.servedYesterday,1);
 assert.deepEqual(v.common,[{value:"P1",count:2},{value:"P2",count:1}]);
 const none=diag.pharmacyView({...pharmacyReads(),dispenses:ok([])},NOW);
 assert.equal(none.givenToday.length,0);assert.equal(none.servedToday,0);assert.deepEqual(none.common,[]);
});
test("pharmacist: STAT first, stages from the latest dispense, open interventions, register checks and factual stock alerts",()=>{
 const v=diag.pharmacyView(pharmacyReads(),NOW);
 assert.deepEqual(v.queue.map(r=>r.orderRef),["o2","o4","o3","o1"]);
 assert.deepEqual(v.queue.map(r=>r.stage),["release","denied","handover","verify"]);
 assert.deepEqual(v.stat.map(r=>r.orderRef),["o2","o4"]);
 assert.deepEqual(v.exceptions.map(e=>e.exceptionId),["e1","e3"],"a resolved stop still waiting for M08 confirmation stays open");
 assert.deepEqual(v.registerChecks.map(m=>m.movementId),["m1"]);
 assert.deepEqual(v.expired.map(b=>b.batchId),["b1","b4"],"the last day itself is already expired, as in the service");
 assert.deepEqual(v.blocked.map(b=>b.batchId),["b2"]);assert.deepEqual(v.outOfStock.map(b=>b.batchId),["b1","b2","b3","b4"],"medicines with nothing that can be given");
 assert.deepEqual(v.lowStock,[]);assert.deepEqual(v.nearExpiry,[]);
 assert.deepEqual(v.storeLow.map(r=>r.itemId),["i1"],"gloves are supplies of the stores");assert.equal(v.storeNear.length,1);
 const items=diag.urgentItems("pharmacy",pharmacyReads(),NOW);
 assert.deepEqual(items.map(i=>[i.id,i.count]),[["stopRequests",2],["statQueue",2],["expiredStock",2],["releaseDenied",1]]);
 const failed={...pharmacyReads(),queue:{phase:"unavailable"}};
 assert.ok(!diag.urgentItems("pharmacy",failed,NOW).some(i=>i.id==="statQueue"),"a failed read never produces an urgent figure");
 assert.equal(diag.failedReads("pharmacy",failed),1);
});

const labReads=()=>({
 critical:ok([{notificationId:"n1",interpretation:"HH",createdAt:"2026-12-04T10:00:00Z",dueAt:"2026-12-04T11:00:00Z",attempts:1,status:"OPEN"},
  {notificationId:"n2",interpretation:"LL",createdAt:"2026-12-04T11:50:00Z",dueAt:"2026-12-04T12:30:00Z",attempts:0,status:"OPEN",escalatedAt:null}]),
 bench:ok([{specimenId:"s1",accessionNo:"A-1",priority:"ROUTINE",specimenTypeCode:"BLD"},{specimenId:"s2",accessionNo:"A-2",priority:"STAT",specimenTypeCode:"SER"}]),
 ...Object.fromEntries(diag.LAB_ORDER_STATUSES.map((s,i)=>["orders-"+s,ok(Array.from({length:i},(_,k)=>({orderId:s+k,priority:k===0?"STAT":"ROUTINE"})),s==="PROCESSED")])),
});
test("blood bank: 'expiring soon' is the hospital's own rule, as the service says it",()=>{
 const units=[{unitId:"u1",unitRef:"U-1",groupCode:"O+",state:"AVAILABLE",expiresAt:"2026-12-16T00:00:00Z",expired:false,expiringSoon:true},{unitId:"u2",unitRef:"U-2",groupCode:"O+",state:"AVAILABLE",expiresAt:"2026-12-06T00:00:00Z",expired:false,expiringSoon:false}];
 const reads={...bloodReads(),"units-AVAILABLE":ok(units)};
 assert.match(view("bloodbank","en",reads),/Expiring soon \(1\)/);assert.match(view("bloodbank","fr",reads),/Bientôt périmées \(1\)/);
 assert.doesNotMatch(readFileSync(path.join(root,"apps/web/components/blood-bank/BloodBankWorkbench.tsx"),"utf8"),/hours<=168/);
});
test("pharmacist: low stock, near expiry and out of stock are counted by medicine, from the pharmacy's own stock",()=>{
 const E="0A1B2C3D-0000-4000-8000-00000000000",entries=[{id:E+"1",code:"PARA",name:"Paracetamol"},{id:E+"2",code:"AMOX",name:"Amoxicillin"}];
 const b=(batchId,o)=>({batchId,status:"ACTIVE",unit:"BOX",reserved:0,available:o.onHand,...o});
 const reads={...pharmacyReads(),references:ok([{productCode:"PARA",reorderLevel:"100"}]),stock:ok([
  // Saved under the entry id, while the level was approved under the product code.
  b("p1",{productCode:E+"1",medicineCodes:[E+"1","PARA"],onHand:100,expiryDate:"2027-12-01"}),
  b("a1",{productCode:"AMOX",onHand:0,expiryDate:"2027-12-01"}),b("a2",{productCode:"AMOX",onHand:30,expiryDate:"2027-01-10"})])};
 const v=diag.pharmacyView(reads,NOW,{today:"2026-12-04",entries,soonDays:90});
 assert.deepEqual(v.lowStock.map(m=>m.name),["Paracetamol"],"exactly at its level is low");
 assert.deepEqual(v.nearExpiry.map(m=>m.name),["Amoxicillin"]);
 assert.deepEqual(v.outOfStock,[],"one empty batch is no shortage while another can be given");
 assert.equal(diag.SOURCES.pharmacy.find(s=>s.id==="stock").cap,undefined,"the service gives the whole stock: a long list is not 'at least'");
 for(const [lang,word] of [["en","Store supplies: Gloves"],["fr","Fournitures du magasin : Gloves"]])assert.ok(view("pharmacy",lang,{...reads,references:ok([])}).includes(word),word);
});
test("pharmacist: a medicine with a reorder level and no batch ever received is named in the stock alerts",()=>{
 const E="0A1B2C3D-0000-4000-8000-00000000000",entries=[{id:E+"1",code:"PARA",name:"Paracetamol"},{id:E+"2",code:"AMOX",name:"Amoxicillin"},{id:E+"3",code:"IBU",name:"Ibuprofen"}];
 const reads={...pharmacyReads(),references:ok([{productCode:"PARA",reorderLevel:"100"},{productCode:"AMOX",reorderLevel:"20"}]),
  stock:ok([{batchId:"a1",productCode:"AMOX",status:"ACTIVE",unit:"BOX",onHand:0,reserved:0,available:0,expiryDate:"2027-12-01"}])};
 const v=diag.pharmacyView(reads,NOW,{today:"2026-12-04",entries,soonDays:90});
 assert.deepEqual(v.lowStock.map(m=>m.name),["Amoxicillin","Paracetamol"]);
 assert.deepEqual(v.neverHeld.map(m=>m.name),["Paracetamol"],"no level, no alert; an empty batch already has its own line");
 assert.deepEqual(v.outOfStock.map(b=>b.batchId),["a1"]);
 assert.match(readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx"),"utf8"),/known\(lowPhase\)\?v\.neverHeld:\[\]\)\.map\(m=>\(\{[^}]*units:"0",word:w\("Out","Rupture"\)/);
});
test("laboratory: statuses, bench STAT first, overdue critical results; TAT and QC are honestly not connected",()=>{
 const v=diag.labView(labReads(),NOW);
 assert.deepEqual(v.bench.map(s=>s.specimenId),["s2","s1"]);
 assert.deepEqual(v.overdue.map(n=>n.notificationId),["n1"]);
 assert.deepEqual(v.statuses.map(s=>s.count),[0,1,2,3,4,5]);assert.equal(v.statuses.find(s=>s.status==="PROCESSED").capped,true);
 assert.equal(v.statuses[1].stat,1);
 assert.deepEqual(diag.urgentItems("laboratory",labReads(),NOW).map(i=>[i.id,i.count]),[["criticalOverdue",1],["criticalOpen",1],["statBench",1],["recollect",5]]);
 const t=diag.DIAGNOSTICS_TEXT;
 assert.match(t.en.laboratory.tatGap,/not configured/);assert.match(t.en.laboratory.qcGap,/not connected/);
});

const imagingReads=()=>({
 requests:ok([{requestId:"r1",priority:"ROUTINE",modalityCode:"CT",lifecycleState:"ACQUIRED",accessionNumber:"ACC1",procedureDisplay:"CT head"},
  {requestId:"r2",priority:"STAT",modalityCode:"XR",lifecycleState:"REQUESTED",accessionNumber:"ACC2",procedureDisplay:"Chest X-ray"},
  {requestId:"r3",priority:"URGENT",modalityCode:"CT",lifecycleState:"VERIFIED"},
  {requestId:"r4",priority:"STAT",modalityCode:"US",lifecycleState:"REQUESTED",cancelledAt:"2026-12-04T09:00:00Z"},
  {requestId:"r5",priority:"STAT",modalityCode:"CT",lifecycleState:"ACQUIRED",accessionNumber:"ACC5",procedureDisplay:"CT chest"}]),
 acquisition:ok([]),
 verification:ok([{versionId:"v1",accessionNumber:"ACC9",versionNo:1,kind:"ORIGINAL",criticalFinding:false},{versionId:"v2",accessionNumber:"ACC8",versionNo:2,kind:"AMENDMENT",criticalFinding:true}]),
});
test("imaging: open requests by modality and priority, reports to write and verify, critical findings first",()=>{
 const v=diag.imagingView(imagingReads());
 assert.deepEqual(v.open.map(r=>r.requestId),["r2","r5","r1"],"cancelled and verified requests are not open work");
 assert.deepEqual(v.byModality,[{value:"CT",count:2},{value:"XR",count:1}]);
 assert.deepEqual(v.byPriority.map(x=>x.value),["STAT","ROUTINE"]);
 assert.deepEqual(v.toReport.map(r=>r.requestId),["r5","r1"]);
 assert.deepEqual(v.verification.map(r=>r.versionId),["v2","v1"]);assert.deepEqual(v.critical.map(r=>r.versionId),["v2"]);
 assert.deepEqual(diag.urgentItems("imaging",imagingReads()).map(i=>[i.id,i.count]),[["criticalFindings",1],["statImaging",2]]);
});

const bloodReads=()=>({
 "units-AVAILABLE":ok([{unitId:"u1",unitRef:"U-1",groupCode:"O_NEG",state:"AVAILABLE",expiresAt:"2026-12-03T00:00:00Z",expired:true},{unitId:"u2",unitRef:"U-2",groupCode:"A_POS",state:"AVAILABLE",expiresAt:"2026-12-20T00:00:00Z",expired:false}]),
 "units-RESERVED":ok([{unitId:"u3",unitRef:"U-3",groupCode:"B_POS",state:"RESERVED",expired:false,reservation:{requestRef:"REQ-7",status:"ACTIVE",reactionOpen:false}}]),
 "units-QUARANTINED":ok([{unitId:"u4",unitRef:"U-4",state:"QUARANTINED",expired:false}]),
 "units-RECEIVED":ok([]),
 "units-ISSUED":ok([{unitId:"u5",unitRef:"U-5",state:"ISSUED",reservation:{reactionOpen:true}}]),
});
test("blood bank: units by state and expiry, reservations, quarantine, open reactions and expired units held",()=>{
 const v=diag.bloodView(bloodReads());
 assert.deepEqual(v.counts.map(c=>c.count),[2,1,1,0,1]);
 assert.deepEqual(v.expiredHeld.map(u=>u.unitId),["u1"]);assert.deepEqual(v.byGroup,[{value:"A_POS",count:1}],"expired units are not counted as usable");
 assert.deepEqual(v.reactions.map(u=>u.unitId),["u5"]);assert.deepEqual(v.quarantine.map(u=>u.unitId),["u4"]);
 assert.deepEqual(diag.urgentItems("bloodbank",bloodReads()).map(i=>i.id),["transfusionReactions","expiredUnits"]);
 const partial={...bloodReads(),"units-RECEIVED":{phase:"denied"}};
 assert.ok(!diag.urgentItems("bloodbank",partial).some(i=>i.id==="expiredUnits"),"expired-held count needs every held state read");
});

const {DiagnosticsView}=load("apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx");
const view=(role,lang,reads,readAt=NOW)=>renderToStaticMarkup(React.createElement(DiagnosticsView,{role,lang,reads,readAt,refresh(){},now:NOW}));
test("each home renders real rows, links to canonical screens and its urgent strip in EN and FR",()=>{
 const cases=[["pharmacy",pharmacyReads(),/Synthetic B/,"M13-S01",/Prescriptions to verify and dispense/,/Prescriptions à valider et à dispenser/],
  ["laboratory",labReads(),/A-2/,"M11-S08",/Critical results awaiting acknowledgement/,/Résultats critiques à acquitter/],
  ["imaging",imagingReads(),/CT chest/,"M12-S07",/Reports to verify/,/Comptes rendus à valider/],
  ["bloodbank",bloodReads(),/REQ-7/,"M15-S03",/Pending crossmatch and requests/,/Compatibilités et demandes en attente/]];
 for(const [role,reads,row,screen,en,fr] of cases){
  const html=view(role,"en",reads);
  assert.match(html,new RegExp('data-diagnostics-home="'+role+'"'));assert.match(html,row);assert.match(html,en);
  assert.ok(html.includes('href="'+screenPath(screen)+'"'),role+" links "+screen);
  assert.match(html,/data-urgent-strip/);assert.match(html,/Needs attention now/);
  for(const match of html.matchAll(/href="([^"]+)"/g))assert.ok([...routes.values(),...labPages].includes(match[1].split(/[?#]/)[0]),"only canonical screen routes (a row may add its own reference): "+match[1]);
  const f=view(role,"fr",reads);assert.match(f,fr);assert.match(f,/À traiter maintenant/);
 }
 // Page actions sit in the role home frame (RoleHome, at most three, first one primary).
 const nav=html=>{const from=html.indexOf("data-home-actions");return from<0?"":html.slice(from,html.indexOf("</nav>",from));};
 const quick=[["imaging",imagingReads(),"M12-S02","Review screening","Examiner le dépistage",5],
  ["imaging",imagingReads(),"M12-S05","Open study","Ouvrir l’étude",5],["bloodbank",bloodReads(),"M15-S03","Check compatibility and reserve","Vérifier la compatibilité et réserver",4],
  ["bloodbank",bloodReads(),"M15-S05","Bedside check before transfusion","Contrôle au chevet avant transfusion",4]];
 for(const [role,reads,screen,en,fr,count] of quick){
  const row=nav(view(role,"en",reads));
  assert.ok(row.includes('href="'+screenPath(screen)+'"'),role+" quick action opens "+screen);assert.ok(row.includes(en),role+" "+en);
  assert.equal((row.match(/<li/g)||[]).length,Math.min(count,3),role+" keeps one compact row of at most three");
  assert.ok(nav(view(role,"fr",reads)).includes(fr),role+" "+fr);
 }
 // Pharmacist home (owner's drawing v5): its own Quick Actions card of four tiles; what has no screen yet is a disabled tile, never a dead link.
 for(const lang of ["en","fr"]){
  const row=nav(view("pharmacy",lang,pharmacyReads()));
  // 5-pharmacy.html: F4 opens the dispense drawer of the chosen prescription; with an empty queue there is nothing to dispense and it opens the queue page.
  const waiting=pharmacyReads();waiting.queue=ok([{orderRef:"00000000-0000-4000-8000-000000000001",priority:"ROUTINE",patientLabel:"Synthetic A",productCode:"AMX",quantity:1}]);
  assert.match(nav(view("pharmacy",lang,waiting)),/<button type="button" class="phQTile" data-key="F4"[^>]*aria-haspopup="dialog"/,"Dispense opens the drawer of the chosen prescription");
  assert.match(nav(view("pharmacy",lang,{...pharmacyReads(),queue:ok([])})),new RegExp('<a href="'+screenPath("M13-S01")+'" class="phQTile" data-key="F4"'),"with no prescription waiting, Dispense opens the queue page");
  assert.ok(row.includes(lang==="en"?"Dispense":"Dispenser"));assert.ok(row.includes(lang==="en"?"Find Patient":"Trouver un patient"));
  assert.equal((row.match(/<button type="button" class="phQTile" disabled=""/g)||[]).length,0,"every drawn tile is on (owner order 14 Dec 2026)");assert.match(row,/<button type="button" class="phQTile" data-key="F2"[^>]*aria-haspopup="dialog"/,"Scan Prescription opens its drawer");
  assert.equal((row.match(/class="phQTile"/g)||[]).length,4,"the drawn four tiles");
 }
 const lab=view("laboratory","en",labReads());
 // Owner's approved laboratory drawing (12 December): its quick actions open real screens; what has no source says so and no button pretends to work.
 for(const screen of ["M11-S01","M11-S05","M11-S09"])assert.ok(lab.includes('href="'+screenPath(screen)+'"'),"laboratory quick action opens "+screen);
 assert.equal((lab.match(/Not available yet:/g)||[]).length,0,"every list has a source; the reagent figures come from the stores");assert.equal((lab.match(/title="No comparison available">—<\/em>/g)||[]).length,4,"no made-up trend: a dash until the day figures were read");assert.equal((lab.match(/<button type="button" class="lhTile" disabled=""/g)||[]).length,0,"every drawn tile is on (owner order 14 Dec 2026)");
 // Updated 2026-12-13: the drawn pharmacy home has no interventions or register panels; they are on Dispensing (exceptions) and Returns & Waste (movements).
 assert.doesNotMatch(view("pharmacy","en",pharmacyReads()),/id="diag-interventions"|id="diag-register"/);
 assert.match(view("bloodbank","fr",bloodReads()),/Non connecté/);
});
test("loading, empty, denied, gated and unavailable states are explicit and never shown as zero",()=>{
 const loading=view("imaging","en",{},null);
 assert.match(loading,/Loading…/);assert.doesNotMatch(loading,/Nothing waiting|Read at/);
 const empty=view("imaging","en",{requests:ok([]),acquisition:ok([]),verification:ok([])});
 assert.match(empty,/Nothing waiting\./);assert.match(empty,/No urgent exceptions in the lists that could be read/);
 const denied=view("bloodbank","fr",Object.fromEntries(diag.SOURCES.bloodbank.map(s=>[s.id,{phase:"denied"}])));
 assert.match(denied,/Votre rôle ne permet pas de consulter cette liste/);assert.doesNotMatch(denied,/Rien en attente/);
 const off=view("laboratory","en",Object.fromEntries(diag.SOURCES.laboratory.map(s=>[s.id,{phase:"off"}])));
 assert.match(off,/not switched on for this hospital/);assert.match(off,/Could not be loaded./,"the urgent strip says the lists could not be read (the home frame message), never zero");
 assert.doesNotMatch(off,/<p class="tileValue">0<\/p>/);
 const down=view("pharmacy","en",{...pharmacyReads(),queue:{phase:"unavailable"}});
 assert.match(down,/Could not be loaded\./,"the home frame says a list could not be read (RoleHome HomeFailed, with retry)");assert.match(down,/Unavailable\. This list could not be read/);
 assert.match(view("pharmacy","en",{...pharmacyReads(),queue:{phase:"login"}}),/Sign in again/);
 const capped=view("laboratory","en",labReads());assert.match(capped,/at least 7/);
});
test("EN and FR text have the same keys, and the French differs",()=>{
 const keys=(o,p="")=>Object.entries(o).flatMap(([k,v])=>typeof v==="object"?keys(v,p+k+"."):[p+k]);
 const {en,fr}=diag.DIAGNOSTICS_TEXT;assert.deepEqual(keys(en).sort(),keys(fr).sort());
 const get=(o,k)=>k.split(".").reduce((x,y)=>x[y],o);
 // Words spelled the same in both languages.
 const shared=new Set(["STAT","Urgent","Routine","Patient","Type","Lot","Interventions","Version","Original","{n} STAT"]);
 const same=keys(en).filter(k=>get(en,k)===get(fr,k)&&!shared.has(get(en,k)));
 assert.deepEqual(same,[],"untranslated: "+same.join(", "));
});
test("the role home shows the diagnostics home instead of the generic cards for these areas only",()=>{
 // The switch lives in ModuleHome (the one role-home chooser); RoleDashboard only frames a home.
 const {ModuleHome}=load("apps/web/components/app-shell/ModuleHome.tsx");
 const state={signedIn:true,identityReady:true,user:"u",facility:"f",statuses:{M13:"available",M11:"check",M01:"available"}};
 const pharmacist=renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",state,workArea:"M13"}));
 assert.match(pharmacist,/data-diagnostics-home="pharmacy"/);assert.doesNotMatch(pharmacist,/data-dashboard-card|data-role-dashboard/);
 const other=renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",state,workArea:"M01"}));
 assert.doesNotMatch(other,/data-diagnostics-home/);
 const src=readFileSync(path.join(root,"apps/web/components/app-shell/ModuleHome.tsx"),"utf8");
 assert.ok(src.split("\n").filter(l=>/[Dd]iagnostics/.test(l)).length<=8,"the hook stays small");
});
test("My work without an area (where sign-in lands) shows a department person's own diagnostics home",()=>{
 const open={M11:"available",M12:"check",M13:"available",M15:"available"};
 const menu=id=>[...JOB_ROLES,...DEMO_ROLES].find(r=>r.id===id).menu;
 // The confirmed role decides first, designed and job menus alike, even when other diagnostics areas are open.
 for(const [id,role] of [["pharmacist","pharmacy"],["pharmacy-technician","pharmacy"],["lab-technician","laboratory"],["lab-verifier","laboratory"],["radiographer","imaging"],["radiologist","imaging"],["blood-bank-technician","bloodbank"],
  ["job-pharmacist","pharmacy"],["job-pharmacytechnician","pharmacy"],["job-laboratoryscientist","laboratory"],["job-laboratorymanager","laboratory"],["job-radiographer","imaging"],["job-radiologist","imaging"],["job-bloodbankscientist","bloodbank"]])
  assert.equal(diag.diagnosticsRole(ownHomeArea(menu(id),open),open),role,id);
 // A role whose home is elsewhere keeps its own home, even with diagnostics areas open (a doctor who orders tests).
 const wide={...open,M01:"available",M05:"available",M06:"available",M10:"available",M22:"available"};
 for(const id of ["doctor","job-doctor","nurse","receptionist","stores"])assert.equal(diag.diagnosticsRole(ownHomeArea(menu(id),wide),wide),null,id);
 for(const p of [null,undefined,"__proto__","toString","M05","M13",""])assert.equal(ownHomeArea(p,open),null,String(p));
 // The role's own area must still be open to this session.
 for(const s of ["role","off","setup","unreachable","signin",undefined])assert.equal(ownHomeArea("R11",{M13:s}),null,String(s));
 // Role unknown: the general home stays, whatever is open.
 for(const st of [{M13:"available",M01:"available",M05:"available"},{M11:"check"},{M11:"available",M13:"available"},{M01:"available"},undefined])assert.equal(ownHomeArea(null,st),null,JSON.stringify(st));
 // Rendered My work: no area given.
 const {ModuleHome}=load("apps/web/components/app-shell/ModuleHome.tsx");
 const base={signedIn:true,identityReady:true,user:"u",facility:"f"};
 const render=state=>renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",state}));
 assert.match(render({...base,roleProfile:"R11",statuses:{M13:"available",M11:"available"}}),/data-diagnostics-home="pharmacy"/);
 assert.match(render({...base,roleProfile:"JOB-LABORATORYSCIENTIST",statuses:{M11:"available",M01:"available"}}),/data-diagnostics-home="laboratory"/);
 for(const state of [{...base,statuses:{M12:"available",M01:"available"}},{...base,statuses:{M13:"available",M11:"available"}},{...base,statuses:{M01:"available"}},{...base,roleProfile:"R01",statuses:{M11:"available",M05:"available",M08:"available"}},
  {...base,roleProfile:"R11",statuses:{M13:"role",M11:"available"}}])
  assert.doesNotMatch(render(state),/data-diagnostics-home/,JSON.stringify(state));
 assert.doesNotMatch(renderToStaticMarkup(React.createElement(ModuleHome,{scope:"workforce",state:{...base,signedIn:false,roleProfile:"R11",statuses:{M13:"available"}}})),/data-diagnostics-home/);
});
test("styles use shared tokens only: no hex colours, shadows or gradients; UI/UX v1.1 section 6 type sizes; layout is responsive",()=>{
 const css=readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/diagnostics.module.css"),"utf8");
 assert.doesNotMatch(css,/#[0-9a-fA-F]{3,8}\b/);assert.doesNotMatch(css,/shadow|gradient/i);
 for(const m of css.matchAll(/font-size:\s*([\d.]+)(px|rem)/g))assert.ok(Number(m[1])*(m[2]==="rem"?16:1)>=12,"UI/UX v1.1 s6: no text under 12px, "+m[0]);
 assert.match(css,/@media\(max-width:600px\)/);assert.match(css,/repeat\(auto-fill,minmax\(min\(100%,calc\(var\(--space-9\) \* 3\)\),1fr\)\)/);
 assert.match(css,/:focus-visible\{outline:2px solid var\(--focus\)/);
 const src=readFileSync(path.join(root,"apps/web/lib/dashboards/diagnostics.mjs"),"utf8")+readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx"),"utf8");
 assert.doesNotMatch(src,/XAF|FCFA|Yaound|Douala|\+237|withinDays=\d|expiry_warning_days/,"no hospital value hardcoded");
});


test("v2.2 diagnostics priority matches DOM order, with operational queues before secondary counts",()=>{
 for(const lang of ["en","fr"]){
  const cases=[["laboratory",labReads(),["diag-lab-critical","diag-lab-bench","diag-lab-status"],'id="diag-urgent"'],["bloodbank",bloodReads(),["diag-urgent","diag-blood-expiry","diag-blood-reserved","diag-blood-quarantine"],'id="diag-blood-states"']];
  for(const [role,reads,panels,last] of cases){
   const html=view(role,lang,reads);
   const order=[...panels.map(id=>html.indexOf('id="'+id+'"')),html.indexOf(last)];
   assert.ok(order.every(i=>i>=0),role+": "+order);assert.ok(order.every((i,n)=>n===0||i>order[n-1]),role+": "+order);
  }
 }
 const css=readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/diagnostics.module.css"),"utf8");
 assert.doesNotMatch(css,/order:\s*-/);
});

test("diagnostics dashboard copy hides specification IDs in both languages",()=>{
 for(const [language,copy] of Object.entries(diag.DIAGNOSTICS_TEXT)){
  assert.doesNotMatch(JSON.stringify(copy),/\bM\d{2}(?:-S\d{2})?\b|\bG-S\d{2}\b/,language);
 }
});

test("pharmacist home follows the owner's layout: four figures, the queue as separate rows beside the chosen prescription, then stock and problems",()=>{
 for(const lang of ["en","fr"]){
  const html=view("pharmacy",lang,pharmacyReads());
  const order=["data-kpi-row",'id="diag-queue"','id="diag-detail"',"data-home-actions",'id="ph-common-title"','id="diag-stock"'].map(s=>html.indexOf(s));
  assert.ok(order.every((i,n)=>i>=0&&(n===0||i>order[n-1])),lang+": "+order);
  assert.match(html,/class="list-rows /,"the queue is the platform patient list, drawn as the drawing's rows");assert.doesNotMatch(html,/role="tablist"/,"everything is on one page, not behind tabs");
  assert.equal((html.match(/aria-pressed="true"[^>]*data-pick/g)||[]).length,1,"one prescription is chosen and shown");
 }
});

test("owner's drawings copied verbatim: pharmacy queue beside the prescription with row actions in words, laboratory figures open their lists, Lucide only",()=>{
 for(const lang of ["en","fr"]){
  const html=view("pharmacy",lang,pharmacyReads());
  const work=html.slice(html.indexOf('class="pharmacyWork"'));
  assert.ok(html.includes('class="pharmacyWork"'),"queue and prescription share one row");
  assert.ok(work.indexOf('id="diag-queue"')<work.indexOf('id="diag-detail"'));
  assert.match(html,/aria-pressed="true"[^>]*>(?:Toutes|All) \(4\)/,"All is the default view, with its count");
  assert.match(html,lang==="en"?/3 Urgent<\/span> · 1 Normal/:/3 urgentes<\/span> · 1 normales/,"the queue figure splits urgent and normal, as drawn");
  assert.equal((work.slice(0,work.indexOf('id="diag-detail"')).match(/<td data-label="Action">/g)||[]).length,4,"each queue row has its own action cell (words, or a dash when the order reference is not valid)");
  // Updated 2026-12-13 (exact drawing): what no read gives keeps its drawn place and shows a dash, with "Not available yet" on hover; never invented.
  const na=lang==="en"?"Not available yet":"Pas encore disponible";
  assert.equal((html.match(new RegExp('<td title="'+na+'">—</td>','g'))||[]).length,2,"dose and instructions are dashes");
  // The pill stays hidden until a read says the identity was checked (DiagnosticsDashboard.tsx, P20): the page never makes that claim.
  assert.doesNotMatch(html,/Patient Verified|Patient vérifié/,"no unproven claim that the patient's identity was checked");
  // The chip names the cover billing recorded for the patient; no insurer is written in the code, so without a record it is off and says only "Cover".
  assert.match(html,lang==="en"?/class="phCnps" disabled=""[^>]*>.*?Cover<\/span>/:/class="phCnps" disabled=""[^>]*>.*?Couverture<\/span>/,"the drawn cover chip");assert.doesNotMatch(html,/CNPS/,"no insurer is invented");assert.match(html,lang==="en"?/Coverage(?:<!-- -->)? —/:/Couverture(?:<!-- -->)? —/,"cover: a dash");
  assert.match(html,lang==="en"?/Prescriber<\/span><br\/><b>—<\/b>/:/Prescripteur<\/span><br\/><b>—<\/b>/,"prescriber: a dash");
  assert.match(html,lang==="en"?/ · 1 Normal · 0 couns\./:/ · 1 normales · 0 cons\./,"counselling count: the queue read says who needs counselling, none of these four");
  assert.doesNotMatch(html,/phAllergy|Dose and instructions/,"no line the drawing does not have");
  // Updated 2026-12-13 (5-pharmacy.html): Dispensed Today, Patients Served and Common Medicines come from the dispenses read.
  for(const block of lang==="en"?["Dispensed Today","Patients Served","Common Medicines"]:["Dispensés aujourd’hui","Patients servis","Médicaments courants"])assert.ok(html.includes(block),block);
  assert.match(html,/Dispens[^<]*<\/b><strong>2<\/strong><em class="phTrend">[\s\S]*?\+100%/,"two handed over today, double yesterday");
  assert.match(html,/Patients (?:Served|servis)<\/b><strong>2<\/strong>/);
  assert.match(html,lang==="en"?/aria-label="Medicines handed over most often"/:/aria-label="Médicaments les plus remis"/);
  assert.equal((html.match(lang==="en"?/Not available yet/g:/Pas encore disponible/g)||[]).length>=3,true,"each drawn part without a source says it is not available yet");
  // The drawn queue: eight columns (#, time, patient, prescription, priority, status, action, more), Counselling and Filter. The drawn tick
  // boxes are the hospital's setting QUEUE_BULK_SELECT, off until its configuration was read.
  const queuePart=work.slice(0,work.indexOf('id="diag-detail"'));
  assert.equal((queuePart.match(/<col[ >\/]/g)||[]).length,8,"the drawn columns without the tick boxes");assert.doesNotMatch(queuePart,/type="checkbox"/,"no tick boxes before the setting was read");
  assert.equal((queuePart.match(lang==="en"?/<td data-label="More">/g:/<td data-label="Plus">/g)||[]).length,4,"each row has the drawn dots");
  assert.match(queuePart,/class="tbtn toneCounsel" aria-pressed="false"/,"the drawn Counselling filter, fed by the queue read");
  assert.match(queuePart,/aria-controls="ph-filter-menu"/,"the drawn Filter button");
  for(const key of ["F2","F3","F4","F5"])assert.match(html,new RegExp('data-key="'+key+'"'),key+" is shown on its tile");
  const detail=html.slice(html.indexOf('id="diag-detail"'),html.indexOf("data-home-actions"));
  for(const tab of lang==="en"?["Prescription","Patient History","Allergies","Notes"]:["Ordonnance","Historique","Allergies","Notes"])assert.match(detail,new RegExp('class="tbtn" aria-pressed="(?:true|false)">'+tab),tab+" tab");
  const lab=view("laboratory",lang,labReads());
  assert.equal((lab.match(/data-lab-kpi/g)||[]).length,4);
  assert.ok(lab.includes('href="'+screenPath("M11-S09")+'"'));
  assert.match(lab,/data-critical-alert="critical-n1"/,"critical results use the one CriticalAlert");
 }
 const src=readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx"),"utf8");
 assert.doesNotMatch(src,/@tabler\/icons-react/,"Lucide icons only");
 // Owner, 13 December: the drawings' CSS is copied verbatim (sizes, radii, colours); a token only where its value is identical. Still flat.
 for(const file of ["lab-home","pharmacy-home"]){
  const css=readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/"+file+".module.css"),"utf8");
  assert.doesNotMatch(css,/shadow|gradient/i,file+" stays flat");
  for(const hex of css.replace(/\/\*[\s\S]*?\*\//g,"").match(/#[0-9a-fA-F]{6}\b/g)||[])assert.ok(["#F1E9FE","#5B21B6","#C2620E","#D9A400","#B98900","#F8FAFC","#0B4AA2"].includes(hex.toUpperCase()),file+": a literal colour only where no token has the drawn value: "+hex);
 }
 const labCss=readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/lab-home.module.css"),"utf8");
 // Owner, 28 December 2026: the home is no fixed 1242 px canvas; its cards stand in a grid that takes the width (tests/lab_pharmacy_home_fluid.test.mjs).
 assert.doesNotMatch(labCss,/width:1242px/);assert.match(labCss,/\.lhCanvas\{grid-template-columns:repeat\(16,minmax\(0,1fr\)\)/,"the lab cards in a fluid grid");
 const phCss=readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/pharmacy-home.module.css"),"utf8");
 assert.doesNotMatch(phCss,/width:1378px/);assert.match(phCss,/\.phCanvas \.phQueue\{grid-column:span 14\}/,"the queue beside the details in a fluid grid");
});

test("pharmacy home v2 (FINAL-pharmacy-v2): names open the prescription and drug detail pages, a doctor's stop shows in the queue, eight rows a page",()=>{
 const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const queue=Array.from({length:9},(_,i)=>({orderRef:id(i+1),priority:"ROUTINE",latestDispenseStatus:i===0?"RESERVED":null,latestDispenseId:i===0?id(100):null,patientLabel:"Synthetic "+i,productCode:id(200),quantity:1,unit:"tab"}));
 const reads={...pharmacyReads(),queue:ok(queue),exceptions:ok([{exceptionId:"e9",dispenseId:id(100),kind:"STOP_REQUESTED",status:"OPEN",openedAt:"2026-12-04T09:00:00Z"}]),
  stock:ok([{batchId:"b9",productCode:id(200),batchNo:"L9",expiryDate:"2026-12-01",status:"ACTIVE",onHand:4,available:4}])};
 for(const lang of ["en","fr"]){
  const html=view("pharmacy",lang,reads);
  const queuePart=html.slice(html.indexOf('id="diag-queue"'),html.indexOf('id="diag-detail"'));
  assert.equal((queuePart.match(/<td data-label="#">/g)||[]).length,8,"eight rows a page");
  assert.match(queuePart,lang==="en"?/Page 1 of 2/:/Page 1 sur 2/);
  assert.match(queuePart,lang==="en"?/>Stop</:/>Arrêt</,"the doctor's stop request is visible in the queue");
  // 5-pharmacy.html dispense(no): a stopped prescription opens the drawer that asks for the stop to be confirmed; it is never offered for dispensing.
  const stopRow=queuePart.slice(queuePart.indexOf("Synthetic 0"),queuePart.indexOf("Synthetic 1"));
  assert.match(stopRow,lang==="en"?/<td data-label="Action"><button[^>]*aria-haspopup="dialog"[^>]*>Stop</:/<td data-label="Action"><button[^>]*aria-haspopup="dialog"[^>]*>Arrêt</,"the stop's own action opens the drawer");
  assert.doesNotMatch(stopRow,lang==="en"?/>Dispense</:/>Dispenser</,"a stopped prescription is not offered for dispensing");
  const detail=html.slice(html.indexOf('id="diag-detail"'),html.indexOf('id="diag-stock"'));
  assert.ok(detail.includes('href="'+screenPath("M13-S01")+"?order="+id(1)+'"'),"the patient name opens the prescription detail page");
  assert.ok(detail.includes('href="'+screenPath("M13-S06")+"?medicine="+id(200)+'"'),"the medicine opens the drug detail page");
  const stock=html.slice(html.indexOf('id="diag-stock"'));
  assert.ok(stock.includes('href="'+screenPath("M13-S06")+"?medicine="+id(200)+'"'),"a pharmacy batch alert opens the drug detail page");
 }
 const css=readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/pharmacy-home.module.css"),"utf8");
 // Owner, 28 December 2026: the home is fluid, so the pager stands in the queue head (a wrapping row) and no longer at a drawn pixel place.
 assert.match(css,/\.phQueueHead\{display:flex;align-items:center;gap:12px;flex-wrap:wrap\}/);assert.doesNotMatch(css,/\.phPager\{position:absolute/,"the pager stands in the queue head");
});
