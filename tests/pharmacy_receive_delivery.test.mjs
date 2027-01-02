// 22 December 2026: on an emptied hospital the pharmacist could not bring stock in. The delivery form asked for a batch that did not exist, registering
// one was refused, and a receipt for a new batch carried no storage place. Run: node --test tests/pharmacy_receive_delivery.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {lastDayOf,missingOf,placeCode,receiveInOne} from "../apps/web/lib/pharmacy/receive-delivery.mjs";
import {stateLabel} from "../apps/web/lib/clinical/server-message.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const NEW={productCode:"MED",batchId:"",batchNo:" AX-1 ",expiry:"02/2028",unit:"Tablet",quantity:"100",place:"Main shelves",source:"Supplier",reasonCode:"SUPPLIER_DELIVERY"};

test("a new batch is registered and received in one go",async()=>{
 const sent=[];
 const r=await receiveInOne(async(route,body)=>{sent.push([route,body]);return {ok:true,error:"",data:{batchId:"B1"}};},NEW);
 assert.deepEqual(r,{done:true,batchId:"b1"});
 assert.deepEqual(sent,[["batches",{productCode:"MED",batchNo:"AX-1",expiryDate:"2028-02-29",unit:"Tablet"}],
  ["movements",{movementType:"RECEIPT",batchId:"b1",locationCode:"MAIN_SHELVES",quantity:"100",sourceRef:"Supplier",reasonCode:"SUPPLIER_DELIVERY"}]]);
});
test("a receipt that fails keeps the saved batch, and the next press sends the receipt only",async()=>{
 const sent=[];const post=ok=>async route=>{sent.push(route);return route==="batches"||ok?{ok:true,error:"",data:{batchId:"B1"}}:{ok:false,error:"reason_not_configured"};};
 const first=await receiveInOne(post(false),NEW);
 assert.deepEqual(first,{done:false,batchId:"b1",stoppedAt:"receipt",error:"reason_not_configured"});
 assert.equal((await receiveInOne(post(true),{...NEW,batchId:first.batchId})).done,true);
 assert.deepEqual(sent,["batches","movements","movements"]);
});
test("a refused batch sends no receipt",async()=>{
 const sent=[];const r=await receiveInOne(async route=>{sent.push(route);return {ok:false,error:"duplicate_record"};},NEW);
 assert.equal(r.stoppedAt,"batch");assert.deepEqual(sent,["batches"]);
});
test("the missing fields are named; a batch already registered needs no number, expiry or unit",()=>{
 assert.deepEqual(missingOf({productCode:"",batchId:"",batchNo:"",expiry:"13/2028",unit:"",quantity:"0",place:"",source:"",reasonCode:""}),["medicine","batchNo","expiry","unit","quantity","place","source","reason"]);
 assert.deepEqual(missingOf({...NEW,batchId:"b1",batchNo:"",expiry:"",unit:""}),[]);
 assert.equal(lastDayOf("2/2028"),"");assert.equal(placeCode("Réserve n° 2"),"RESERVE_N_2");
});
test("a pharmacist on a stack built before the right existed is given it",()=>{
 const rights=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>l.startsWith("pharmacist|pharmacy|")).flatMap(l=>l.split("|")[3].split(","));
 assert.ok(rights.includes("pharmacy.stock.propose"));
 // The second person: whoever proposes does not approve the same receipt, as shipped. Since 27 December 2026 a hospital with one pharmacist may decide
 // otherwise (V1582), never for a medicine that is or was controlled; no right to skip that exists.
 const java="services/pharmacy-core/src/main/java/org/medicuria/pharmacy/",people=read(java+"SecondPersonService.java"),sql=read("services/pharmacy-core/db/migration/V1582__m13_second_person_is_a_setting.sql");
 assert.match(read(java+"StockService.java"),/people\.check\(a,ask,mv\.get\("proposedBy"\),"approver_must_be_independent",\(\)->List\.of\(Db\.uuid\(mv\.get\("batchId"\)\)\)\)/);
 assert.match(people,/if\(!ask\.alone\(\)\|\|required\(a,ask\.rule\(\)\)\)throw new Violation\(refusal\);[\s\S]*?neverControlled\(a,ask,products\);\s*return true;/);
 assert.match(people,/private void neverControlled\(Actor a,Ask ask,Set<String> products\)\{neverControlled\(a,ask\.list\(\),products,"controlled_needs_two_people"\);\}/);
 assert.match(people,/if\(list==null\)throw new Violation\("medicines_list_unavailable"\);[\s\S]*?ever_controlled\([^\n]*throw new Violation\(refusal,/);
 assert.match(sql,/ORDER BY s\.version DESC LIMIT 1\),true\)/,"without a decision of the hospital: two people");
 assert.match(sql,/NEW\.single_person_allowed := NOT controlled AND NOT medicuria_pharmacy\.second_person_required\(/);
 assert.equal(JSON.parse(read("registers/facility-settings.d/pharmacy-second-person.json")).find(s=>s.key==="m13.secondPerson.stock").default,true);
});
test("the set-up gives ordinary reasons, keeps the hospital's own, and each reads in both languages without the set-up marker",()=>{
 const seed=read("deploy/synthetic/e2e/seed-demo-clinical-config.mjs");
 const block=seed.slice(seed.indexOf("const pharmacyItems"),seed.indexOf("const productControl"));
 const codes=[...block.matchAll(/"MOVEMENT_REASONS", "([A-Z_]+)", \{codes: \[([^\]]+)\]/g)].flatMap(m=>m[2].match(/[A-Z_]+/g));
 for(const c of ["SUPPLIER_DELIVERY","OPENING_STOCK","TRANSFER_IN","RETURN","STOCK_CORRECTION","EXPIRED","DAMAGED","LOST","RETURN_TO_SUPPLIER"])assert.ok(codes.includes(c),c);
 for(const c of codes)assert.notEqual(stateLabel(c,"en"),stateLabel(c,"fr"),c);
 assert.equal(stateLabel("SUPPLIER_DELIVERY","fr"),"Livraison du fournisseur");
 assert.equal(stateLabel("SYNTHETIC_OPENING_STOCK","en"),"Opening stock");assert.equal(stateLabel("SYNTHETIC_MAIN","en"),"Main");
 assert.match(seed,/\[\.\.\.new Set\(\[\.\.\.own, \.\.\.body\.codes\.filter\(c => WRITTEN_BY_COUNTS\.includes\(c\) \|\| !own\.includes\("SYNTHETIC_" \+ c\)\)\]\)\]/);
 // The two reasons an approved count writes are always added word for word: with only the marked ones the approval was refused (reason_not_configured).
 const written=seed.match(/WRITTEN_BY_COUNTS = \[([^\]]+)\]/)[1].match(/[A-Z_]+/g),service=read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/CountsCounsellingService.java");
 for(const c of written){assert.ok(codes.includes(c),c);assert.ok(service.includes('"'+c+'"'),c);}
});
