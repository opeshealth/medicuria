// The page of a machine shows its whole file (owner, 27 Dec): identity, warranty, blocks, repairs, calibration, parts, papers, costs and history.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {costTotals,historyLines,machineParts,plainName,repairParts} from "../apps/web/lib/support-clinics/equipment-profile.ts";
import {placeButtons} from "../apps/web/components/support-clinics/register/buttons.ts";
import {lg} from "../apps/web/components/support-clinics/register/text.ts";

const A="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",R1="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",R2="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const facts=(over={})=>({machine:{id:A,status:"MAINTENANCE",fields:{title:"Pump",manufacturer:"Baxter",model:"Infusion pump",serial:"SN1",locationRef:"Ward_A",safetyClass:"HIGH",supplierName:"Medi Plus",installedOn:"2025-01-05",warrantyExpiresOn:"2027-01-10"}},
 today:"2026-12-27",repairs:[{id:R1,status:"WORK_ASSIGNED",fields:{title:"Pump: no power",severity:"HIGH",dueAt:"2026-12-30T00:00:00Z"}}],
 holds:[{assetRef:A,placedAt:"2026-12-20T08:00:00Z",reasonCode:"SUSPECTED_FAULT",noticeRef:"smoke_seen",releasedAt:null,active:true}],
 history:{events:[{action:"VERIFY_WORK",toStatus:"WORK_VERIFIED",occurredAt:"2026-12-02T08:00:00Z"},{action:"CREATE",toStatus:"REGISTERED",occurredAt:"2026-12-01T08:00:00Z",actorId:"x"}],
  occurrences:[],calibrations:[{performedAt:"2026-11-01T08:00:00Z",nextDueAt:"2027-05-01T08:00:00Z"}],
  parts:[{workOrderRef:R1,partRef:"FILTER_9",lotRef:"-",quantity:2,unit:"PCS",recordedAt:"2026-12-21T08:00:00Z"},{workOrderRef:R2,partRef:"FUSE",lotRef:"L1",quantity:1,unit:"PCS",recordedAt:"2026-12-01T08:00:00Z"}],
  serviceDocuments:[{workOrderRef:R1,kind:"SUPPLIER_REPORT",externalRef:"SR-1",issuerName:"Medi Plus",recordedAt:"2026-12-21T08:00:00Z"}],
  costs:[{workOrderRef:R1,amountMinor:125000,currency:"XAF",costCentreRef:"Biomed",recordedAt:"2026-12-21T08:00:00Z"},{workOrderRef:R2,amountMinor:5000,currency:"XAF",costCentreRef:"Biomed",recordedAt:"2026-12-01T08:00:00Z"}]},
 technician:()=>"",dayOf:v=>v.slice(0,10),asked:100,...over});
const part=(l,id)=>l.find(p=>p.id===id);

test("the whole file of a machine, in both languages and without codes",()=>{
 const l=machineParts(facts());
 assert.deepEqual(l.map(p=>p.id),["identity","state","holds","repairs","planned","calibration","parts","papers","costs"]);
 const all=JSON.stringify(l);
 for(const code of ["SUSPECTED_FAULT","WORK_ASSIGNED","SUPPLIER_REPORT","\"MAINTENANCE\"","Ward_A"])assert.ok(!all.includes(code),code);
 const id=Object.fromEntries(part(l,"identity").rows.map(([k,v])=>[k[0],v]));
 assert.equal(id.Place,"Ward A");assert.equal(id.Supplier,"Medi Plus");
 assert.equal(lg(id["Warranty until"],"en"),"10/01/2027 (14 days left)");assert.equal(lg(id["Warranty until"],"fr"),"10/01/2027 (encore 14 jours)");
 assert.match(part(l,"holds").note[0],/do not use/);
 assert.deepEqual(part(l,"repairs").table.go,[{screen:"work",record:R1}]);
 assert.equal(part(l,"parts").table.rows[0][1],"","no lot is not shown as a dash code");
 assert.match(part(l,"costs").note[0],/130\s000/);
});
test("a warranty that ended says so",()=>{
 const x=facts();x.machine.fields.warrantyExpiresOn="2026-12-26";
 assert.match(part(machineParts(x),"identity").rows.find(r=>r[0][0]==="Warranty until")[1],/ended/);
});
test("what was not read is never shown as empty, and costs stay away from who may not see them",()=>{
 const none=machineParts(facts({history:null,holds:null}));
 for(const id of ["holds","planned","calibration","parts","papers","costs"])assert.match(part(none,id).none[0],/could not be read/,id);
 const {costs,...rest}=facts().history;
 assert.equal(part(machineParts(facts({history:rest})),"costs"),undefined);assert.ok(costs.length);
});
test("no total is given for a list that may go on",()=>{
 const l=facts().history.costs;
 assert.deepEqual(costTotals(l,100),[{currency:"XAF",minor:130000}]);assert.deepEqual(costTotals(l,2),[]);
});
test("the page of a repair shows its own parts, papers and costs only",()=>{
 const l=repairParts(facts(),R1);
 assert.deepEqual(l.map(p=>p.id),["identity","parts","papers","costs"]);
 assert.equal(part(l,"parts").table.rows.length,1);assert.equal(part(l,"costs").table.rows.length,1);
});
test("a repair of a machine with more lines than one reading gives no total and says that lines may be missing",()=>{
 const l=repairParts(facts({asked:2}),R1),none=repairParts(facts({asked:2}),"other");
 for(const id of ["parts","costs"]){assert.match(part(l,id).note[0],/older ones of this repair may be missing/);assert.match(part(none,id).none[0],/lines that were read/);}
 assert.equal(part(l,"papers").note,undefined);assert.match(part(repairParts(facts(),R1),"costs").note[0],/Total/);
});
test("the history is told in words, oldest first",()=>{
 const h=historyLines(facts().history,()=>"Serge");
 assert.equal(lg(h[0].what,"en"),"Recorded");assert.equal(h[0].by,"Serge");assert.equal(lg(h[1].what,"fr"),"Réparation vérifiée par une seconde personne");
 assert.equal(lg(historyLines({events:[{action:"NEW_THING",occurredAt:"2026-12-01T08:00:00Z"}]},()=>"")[0].what,"en"),"Record changed");
});
test("a name with accents is written as the service accepts it",()=>{
 assert.equal(plainName("Société Médicale d’Akwa"),"Societe Medicale d Akwa");
});
const src=readFileSync(new URL("../apps/web/components/support-clinics/connections-18.ts",import.meta.url),"utf8");
test("the registers read every machine, not the 50 changed last, and the newest checked repair clears a return",()=>{
 assert.match(src,/M23\/items\?limit=100"\+\(page\?"&offset="/);assert.match(src,/===asset\)\.at\(0\);/);
 const door=readFileSync(new URL("../apps/web/app/api/operations/proxy/[...segments]/route.ts",import.meta.url),"utf8");
 assert.match(door,/offsetLists=\(path:string\)=>[^;\n]*path==="M23\/items"/);
});
test("a machine page leads to the fault form, the commissioning and the return; a repair takes parts, costs and papers",()=>{
 assert.match(src,/screen:"work",about:row\.id,right:"m23:create"/);assert.match(src,/screen:"commissioning",record:row\.id/);assert.match(src,/screen:"returns",record:row\.id/);
 for(const s of ["parts","costs","service-references"])assert.ok(src.includes('"/'+s+'"'),s);
 const page=readFileSync(new URL("../apps/web/components/support-clinics/register/Workspace.tsx",import.meta.url),"utf8");
 assert.match(page,/filter\(a=>!a\.aside\),works=/,"an extra step is never the button of a line");
 assert.match(page,/\.some\(a=>!a\.aside\)/,"nor work that waits");
});
test("the head of a record keeps one main button and two others; a step that adds to a list stands on its card, and none is lost",()=>{
 const l=[{key:"a1",main:true},{key:"a3"},{key:"a4"},{key:"part",part:"parts"},{key:"cost",part:"costs"},{key:"file",part:"identity"},{key:"print"}],keys=x=>x.map(y=>y.key);
 const p=placeButtons(l,["identity","parts","papers"]);
 assert.deepEqual(keys(p.head),["a1","a3","a4"]);assert.deepEqual(keys(p.onCard("parts")),["part"]);assert.deepEqual(keys(p.onCard("identity")),["file"]);
 assert.deepEqual(keys(p.details),["print","cost"],"a card this reader does not get leaves its button on the first card");
 assert.deepEqual(keys(placeButtons(l,undefined).details),["print"],"nothing jumps while the cards are read");
 assert.match(src,/aside:true,part:id\+"s"/);assert.match(src,/record:a\.id,part:"identity"/);
 const page=readFileSync(new URL("../apps/web/components/support-clinics/register/Workspace.tsx",import.meta.url),"utf8");
 assert.match(page,/placed\.head\.map/);assert.match(page,/extra=\{onCard\(placed\.details\)\}/);assert.match(page,/onCard\(placed\.onCard\(x\)\)/);
});
test("the paper of a record says when the rest of its file was not read, and an incomplete operation register says so too",()=>{
 const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8");
 assert.match(read("support-clinics/register/Workspace.tsx"),/conn\?\.parts&&!parts\?\[\{heading:w\.file,rows:\[\["",w\.partsUnread\]/);
 const theatre=read("surgery-and-theatre/TheatreRegisters.tsx");
 assert.match(theatre,/opsRead==="failed"\?\{warnings:/);assert.match(theatre,/disabled=\{opsRead==="loading"\} onClick=\{\(\)=>printPaper\("operations"\)\}/);
});
