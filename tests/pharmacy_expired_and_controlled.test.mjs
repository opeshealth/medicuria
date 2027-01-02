// 22 December 2026: 1,464 of the hospital's 2,227 batches are expired and no medicine is classified as controlled. An expired batch is never offered for
// dispensing, many leave the stock together with a second person, and the medicines still to classify are found. Run: node --test tests/pharmacy_expired_and_controlled.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {approvalOf,expiredLines,expiredToApprove,isExpired,removalOf,roomFor,sendEach,waitingForWitness} from "../apps/web/lib/pharmacy/expired-stock.mjs";
import {controlBody,controlOf} from "../apps/web/lib/pharmacy/medicine-control.mjs";
import {inPick,medicineRows} from "../apps/web/lib/pharmacy/medicine-list.ts";
import {usableBatch} from "../apps/web/components/record-detail/medicine-links.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const T="2026-12-22";
const b=(batchId,expiryDate,available="10",o={})=>({batchId,batchNo:"N"+batchId,productCode:"MED",locationCode:"MAIN",unit:"Tablet",status:"ACTIVE",onHand:available,reserved:"0",expiryDate,available,...o});
const out=(batchId,o={})=>({movementId:"M"+batchId,movementType:"ADJUST_OUT",batchId,locationCode:"MAIN",quantity:"10",status:"PROPOSED",proposedBy:"ann",...o});

test("the last day counts as expired, in the page as in the service",()=>{
 assert.ok(isExpired(b("1",T),T));assert.ok(!isExpired(b("1","2026-12-23"),T));
 assert.ok(!usableBatch(b("1",T),T));assert.ok(usableBatch(b("1","2026-12-23"),T));
 const java=read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/DispenseService.java");
 assert.match(java,/x\.status='ACTIVE' AND x\.expiry_date>\? AND s\.on_hand>s\.reserved ORDER BY/,"the reservation");
 assert.match(java,/throw new Violation\("batch_expired"\)/,"the hand-over reads the batch again");
});
test("the dispensing drawer offers no expired batch and says when only expired stock is left",()=>{
 const src=read("apps/web/components/pharmacy/drawn/dispense.tsx");
 assert.match(src,/const batches=Array\.isArray\(stock\)\?stock\.filter\(b=>isBatchOf\(b,product\)&&canGive\(b\)\)/);
 assert.match(src,/usableBatch\(b,today\)/);assert.match(src,/Expired stock only/);assert.match(src,/Stock périmé seulement/);
});
test("only expired lines with stock, not already proposed, the oldest first",()=>{
 const stock=[b("1","2026-06-30"),b("2","2025-01-31"),b("3","2027-01-31"),b("4","2026-01-31","0"),b("5","2026-02-28")];
 assert.deepEqual(expiredLines(stock,[out("5"),out("1",{status:"REJECTED"})],T).map(x=>x.batchId),["2","1"]);
});
test("no more proposals than the list of movements can show",()=>{
 const p=n=>Array.from({length:n},(_,i)=>out(String(i)));
 assert.equal(roomFor([]),50);assert.equal(roomFor(p(180)),20);assert.equal(roomFor(p(200)),0);
});
test("one movement for each batch; a refused one is named and the rest goes on; no right stops",async()=>{
 const sent=[];const post=bad=>async(route,body)=>{sent.push([route,body]);return bad[body.batchId]?{ok:false,error:bad[body.batchId]}:{ok:true,error:""};};
 const items=[b("A","2026-01-31","2.50"),b("B","2026-01-31"),b("C","2026-01-31")],cmd=x=>removalOf(x,"EXPIRED","List 1");
 const r=await sendEach(post({b:"invalid_code"}),items,cmd);
 assert.equal(r.done,2);assert.deepEqual(r.failed.map(x=>x.item.batchId),["B"]);assert.equal(r.stopped,false);
 assert.deepEqual(sent[0],["movements",{movementType:"ADJUST_OUT",batchId:"a",locationCode:"MAIN",quantity:"2.5",sourceRef:"List 1",reasonCode:"EXPIRED"}]);
 sent.length=0;assert.equal((await sendEach(post({a:"permission_denied"}),items,cmd)).stopped,true);assert.equal(sent.length,1);
});
test("the second person approves only what somebody else proposed, for expired batches, and nothing while it is not known who they are",()=>{
 const stock=[b("1","2026-01-31"),b("2","2027-12-31"),b("3","2026-01-31","4")],moves=[out("1"),out("2"),out("3"),out("1",{movementId:"MX",proposedBy:"BEA"})];
 assert.deepEqual(expiredToApprove(moves,stock,T,"bea").map(x=>x.movementId),["M1"],"in date and more than what is left are decided one by one");
 assert.deepEqual(expiredToApprove(moves,stock,T,null),[]);
 const controlled=out("1",{witnessNeeded:true});
 assert.deepEqual(expiredToApprove([controlled],stock,T,"bea"),[],"a controlled medicine is never approved in a pile: each has its witness");assert.deepEqual(waitingForWitness([controlled,out("3")]),[controlled]);
 assert.deepEqual(approvalOf(out("1")),["movements/m1/decision",{approve:true,note:null}]);
});

const ID="11111111-2222-3333-4444-555555555555",rule=(configKey,controlled,status="ACTIVE")=>({configKey,status,body:JSON.stringify({controlled,witnessRequired:controlled,maxDispenseQuantity:"10",unit:"Tablet"})});
test("a medicine without a rule in force is not classified; a shared code settles nothing",()=>{
 const m={id:ID,code:"MOR10"};
 assert.equal(controlOf([],m).state,"none");assert.equal(controlOf([],m).key,ID);
 assert.deepEqual([controlOf([rule("MOR10",true)],m).state,controlOf([rule("MOR10",true)],m).key],["controlled","MOR10"]);
 assert.equal(controlOf([rule("MOR10",true)],m,true).state,"none");
 assert.equal(controlOf([rule("MOR10",true),rule(ID,false)],m).state,"not","the medicine's own rule comes first");
 const waiting=controlOf([rule(ID,true,"PROPOSED")],m);assert.equal(waiting.state,"none");assert.equal(waiting.waiting,true);
});
test("a controlled medicine always has a witness, and no limit is made up",()=>{
 assert.deepEqual(controlBody({controlled:true,maxQty:"10",unit:"Tablet",witness:false}),{controlled:true,witnessRequired:true,maxDispenseQuantity:"10",unit:"Tablet"});
 assert.equal(controlBody({controlled:null,maxQty:"10",unit:"Tablet"}),null);assert.equal(controlBody({controlled:true,maxQty:"",unit:"Tablet"}),null);
});
test("the medicines list finds expired only, controlled and not classified",()=>{
 const entries=[{id:"A",code:"A",name:"Aspirin",form:""},{id:"B",code:"B",name:"Morphine",form:""},{id:"C",code:"C",name:"Zinc",form:""}];
 const rows=medicineRows({entries,batches:[b("1","2026-01-31","5",{productCode:"A"}),b("2","2027-12-31","5",{productCode:"B",reserved:"5"}),b("3","2026-01-31","5",{productCode:"B"})],references:[],prices:null,today:T,expiresSoon:()=>false,nameOf:c=>c,
  rules:[rule("B",true),rule("C",false)]});
 const names=p=>rows.filter(r=>inPick(r,p)).map(r=>r.name);
 assert.deepEqual(names("expiredOnly"),["Aspirin"],"stock that is in date but reserved is not expired only");
 assert.deepEqual(names("controlled"),["Morphine"]);assert.deepEqual(names("unclassified"),["Aspirin"]);
});
test("the pharmacist may propose a classification; a second person approves it as shipped, and always for a controlled medicine",()=>{
 const rights=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>l.startsWith("pharmacist|pharmacy|")).flatMap(l=>l.split("|")[3].split(","));
 assert.ok(rights.includes("pharmacy.config.propose"));
 // Since 27 December 2026 a hospital with one pharmacist may let one person approve its own rules (V1582). It ships with two people.
 const java="services/pharmacy-core/src/main/java/org/medicuria/pharmacy/",people=read(java+"SecondPersonService.java"),sql=read("services/pharmacy-core/db/migration/V1582__m13_second_person_is_a_setting.sql");
 assert.match(read(java+"ConfigService.java"),/people\.checkRule\(a,ask,c\.get\("proposedBy"\),/);
 assert.match(people,/check\(a,ask,first,"reviewer_must_be_independent"/);assert.match(people,/if\(!ask\.alone\(\)\|\|required\(a,ask\.rule\(\)\)\)throw new Violation\(refusal\);/);
 assert.match(sql,/ORDER BY s\.version DESC LIMIT 1\),true\)/,"without a decision of the hospital: two people");
 assert.equal(JSON.parse(read("registers/facility-settings.d/pharmacy-second-person.json")).find(s=>s.key==="m13.secondPerson.settings").default,true);
 // Switching the second person off takes a reason and another person, in the service and in the database.
 assert.match(people,/String reason=Domain\.text\(b\.reason\(\),5,300,"invalid_text"\)/);assert.match(people,/if\(b\.approve\(\)&&a\.id\(\)\.equals\(Db\.uuid\(q\.get\("requestedBy"\)\)\)\)throw new Violation\("approver_must_be_independent"\);/);
 assert.match(sql,/second_person_request_two_people CHECK\(approved IS NOT TRUE OR decided_by <> requested_by\)/);
 // Whatever the setting says: the control rule of a medicine that is or ever was controlled needs two people, in the service and in the database.
 assert.match(people,/if\(both&&"PRODUCT_CONTROL"\.equals\(kind\)\)neverControlled\(a,ask,Set\.of\(key\)\);/);
 assert.match(people,/neverControlled\(a,ask\.list\(\),products,"controlled_needs_two_people"\)/);assert.match(people,/ever_controlled\([^\n]*throw new Violation\(refusal,/);
 assert.match(sql,/NEW\.single_person_allowed := NOT controlled AND NOT medicuria_pharmacy\.second_person_required\(/);
 assert.match(sql,/CONSTRAINT TRIGGER control_rule_retired_by_two/);
});
test("the medicine page offers stock steps only to a job that may record stock",()=>{
 const src=read("apps/web/components/pharmacy/PharmacyDetailPages.tsx");
 assert.match(src,/\{records&&<><Btn x=\{x\} primary icon=\{Truck\}/);
 assert.match(read("apps/web/app/workforce/clinical/[screenId]/page.tsx"),/<PharmacyWorkbench screen=\{screenId as PharmacyScreen\} records=\{shellState\.pharmacyRecords===true\}/);
});
