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
 // The second person: whoever proposes never approves the same receipt (service and database); no right to skip that exists.
 assert.match(read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/StockService.java"),/a\.id\(\)\.equals\(mv\.get\("proposedBy"\)\)\)throw new Violation\("approver_must_be_independent"\)/);
});
test("the set-up gives ordinary reasons, keeps the hospital's own, and each reads in both languages without the set-up marker",()=>{
 const seed=read("deploy/synthetic/e2e/seed-demo-clinical-config.mjs");
 const block=seed.slice(seed.indexOf("const pharmacyItems"),seed.indexOf("const productControl"));
 const codes=[...block.matchAll(/"MOVEMENT_REASONS", "([A-Z_]+)", \{codes: \[([^\]]+)\]/g)].flatMap(m=>m[2].match(/[A-Z_]+/g));
 for(const c of ["SUPPLIER_DELIVERY","OPENING_STOCK","TRANSFER_IN","RETURN","STOCK_CORRECTION","EXPIRED","DAMAGED","LOST","RETURN_TO_SUPPLIER"])assert.ok(codes.includes(c),c);
 for(const c of codes)assert.notEqual(stateLabel(c,"en"),stateLabel(c,"fr"),c);
 assert.equal(stateLabel("SUPPLIER_DELIVERY","fr"),"Livraison du fournisseur");
 assert.equal(stateLabel("SYNTHETIC_OPENING_STOCK","en"),"Opening stock");assert.equal(stateLabel("SYNTHETIC_MAIN","en"),"Main");
 assert.match(seed,/\[\.\.\.new Set\(\[\.\.\.own, \.\.\.body\.codes\.filter\(c => !own\.includes\("SYNTHETIC_" \+ c\)\)\]\)\]/);
});
