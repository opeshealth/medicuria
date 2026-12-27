/** Mark sent, short-dated goods and the chosen count. No database, browser or service. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {orderNumber,quoteWords,whyNotOrdered} from "./order-sent.ts";
import {heldAfterReceipt,isShortDated,receiptMissing,receiptToClose,releaseJobs,shortDatedRule,waitsForRelease} from "./receiving.ts";
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8");
const ID="0a1b2c3d-0000-4000-8000-000000000001";
test("the order number is made from the day and the request, in the shape the service takes",()=>{
 assert.equal(orderNumber(ID,"2026-12-24"),"PO-20261224-0A1B2C3D");
});
test("Mark sent performs the ORDER step once, and only for people who hold its right",()=>{
 const b=read("./OrderSentButton.tsx");
 assert.ok(b.includes('useCapabilities("operations",["m21:order"])'));assert.ok(b.includes('may.can("m21:order")===false)return null'));
 assert.ok(b.includes('action:"ORDER",expectedVersion:now.version'));assert.ok(b.includes("commandOnce("));
 // The queue reads the approved requisitions: an order row exists only after the step.
 assert.match(read("./StockHomeQueues.tsx"),/requisitions\?limit=100"\],keep:r=>s\(r\.status\)==="APPROVED"[^\n]*send:true/);
 assert.match(read("./StockDetailPages.tsx"),/status === "APPROVED" && [^\n]*<OrderSentButton/);
});
test("a short expiry follows the longer of the hospital's two limits",()=>{
 const rules=[{key:"expiry_warning_days",value:30},{key:"receipt_min_shelf_life_days",value:90}];
 assert.equal(isShortDated("2027-03-23","2026-12-24",rules),true);assert.equal(isShortDated("2027-03-24","2026-12-24",rules),false);
 assert.equal(isShortDated("","2026-12-24",rules),false);assert.equal(isShortDated("2027-03-23","2026-12-24",null),null,"unread settings are not taken as 'long enough'");
});
test("short-dated goods are not sent without the reason and the person who accepted them",()=>{
 const v={order:ID,lineNo:"1",received:"5",accepted:"5",itemId:ID,lot:"L",bin:"B",receiptRef:"R"};
 assert.deepEqual(receiptMissing(v,true,true),["shortReason","shortBy"]);
 assert.deepEqual(receiptMissing({...v,shortReason:"needed today",shortBy:ID},true,true),[]);
 assert.deepEqual(receiptMissing(v,true,false),[]);assert.deepEqual(receiptMissing({...v,accepted:"0",condition:"REJECTED"},true,true),[]);
 const page=read("./StockDrawnPages.tsx");
 assert.ok(page.includes("shortDatedApprovedBy:"));assert.ok(page.includes("!== me?.toLowerCase()"),"the receiver is not in the list");
});
test("who accepts a short expiry follows the hospital's setting",()=>{
 const v={order:ID,lineNo:"1",received:"5",accepted:"5",itemId:ID,lot:"L",bin:"B",receiptRef:"R",shortReason:"needed today"},set=x=>[{key:"short_dated_acceptance",value:x}];
 assert.equal(shortDatedRule(null),"OTHER_PERSON_NAMED");assert.equal(shortDatedRule(set("?")),"OTHER_PERSON_NAMED");
 assert.deepEqual(receiptMissing(v,true,true,shortDatedRule(set("OTHER_PERSON_CONFIRMS"))),["shortBy"]);
 assert.deepEqual(receiptMissing(v,true,true,shortDatedRule(set("RECEIVER_ALONE"))),[]);
 assert.deepEqual(receiptMissing({...v,shortReason:""},true,true,"RECEIVER_ALONE"),["shortReason"],"the reason is asked in every case");
 const page=read("./StockDrawnPages.tsx");
 assert.ok(page.includes("staff-options?for=short-dated"));assert.ok(page.includes("(!str(r.confirmBy) || mine(r)) &&"),"only the named person sees Release");
 assert.ok(read("../../app/api/operations/proxy/[...segments]/route.ts").includes('if(v!=="short-dated"&&v!=="release")return "invalid_filter"'));
});
test("goods that wait after a receipt say so, with the jobs that may release them and never the receiver's own",()=>{
 const doc={receipts:[{receipt_ref:"GRN-1",line_no:1,intake_state:"HELD"},{receipt_ref:"GRN-1",line_no:2,intake_state:null}]};
 assert.equal(heldAfterReceipt(doc,"GRN-1","1"),true);assert.equal(heldAfterReceipt(doc,"GRN-1","2"),false);assert.equal(heldAfterReceipt(null,"GRN-1","1"),false);
 const people=[{actorId:"A"},{actorId:"b"},{actorId:"c"},{actorId:"d"}],names=[{userRef:"a",role:"Storekeeper"},{userRef:"b",role:"Finance manager"},{userRef:"c",role:"Finance manager"}];
 assert.equal(releaseJobs(people,names,"a",x=>x),"Finance manager");
 assert.equal(waitsForRelease("Finance manager",false),"Held until another person releases it: Finance manager.");
 assert.equal(waitsForRelease("",true),"Bloqué jusqu’à ce qu’une autre personne le libère.");
 const page=read("./StockDrawnPages.tsx");assert.equal(page.split("useReleaseWords(lang)").length-1,2,"said after the receipt and in the waiting list");
});
test("the service decides who accepts short-dated goods, and a count is chosen, never typed",()=>{
 const dir="../../../../services/operations-core/src/main/java/org/medicuria/operations/";
 assert.ok(read(dir+"ProcurementService.java").includes("ShortDatedDelivery.accept(shortRule,"));
 assert.ok(read(dir+"StockOfficeService.java").includes("ShortDatedDelivery.release("));
 assert.match(read("./StockStepActions.tsx"),/name:"subjectRef",label:fr\?"Comptage":"Count",type:"select"/);
});
test("an order whose lines have all arrived is closed with its last receipt, once",()=>{
 const line={lineNo:1,quantity:5},rc=(ref,q)=>({receipt_ref:ref,line_no:1,quantity_received:q});
 assert.equal(receiptToClose({status:"ORDERED",lines:[line],receipts:[rc("A",2)]}),"");
 assert.equal(receiptToClose({status:"ORDERED",lines:[line],receipts:[rc("A",2),rc("B",3)]}),"B");
 assert.equal(receiptToClose({status:"RECEIVED",lines:[line],receipts:[rc("A",5)]}),"");assert.equal(receiptToClose(null),"");
 assert.ok(read("./StockDrawnPages.tsx").includes('action: "RECEIVE", expectedVersion: d.aggregateVersion'));
});
test("the condition agrees with what is accepted, and codes have no spaces, as the service asks",()=>{
 const v={order:ID,lineNo:"1",received:"5",accepted:"5",itemId:ID,lot:"L",bin:"B",receiptRef:"R"};
 assert.deepEqual(receiptMissing({...v,accepted:"4"},true),["condition"]);assert.deepEqual(receiptMissing({...v,accepted:"4",condition:"DAMAGED"},true),[]);
 assert.deepEqual(receiptMissing({...v,condition:"REJECTED"},true),["condition"]);assert.deepEqual(receiptMissing({...v,condition:"SHORT"},true),[]);
 assert.deepEqual(receiptMissing({...v,lot:"LOT 7",bin:"A 1"},true),["lot","bin"]);
});
test("a draft requisition is sent for approval with one press, by people who hold that right",()=>{
 const b=read("./OrderSentButton.tsx");
 assert.ok(b.includes('may.can("m21:submit")===false)return null'));assert.ok(b.includes('action:"SUBMIT",expectedVersion:now.version'));assert.ok(b.includes("{costCentre:pays}"),"the paying department goes with the step when the request names none");
 for(const f of ["./StockDetailPages.tsx","./StockDrawnPages.tsx"])assert.match(read(f),/=== "DRAFT" && [^\n]*<SubmitRequisitionButton/);
});
test("a quotation says before it is chosen whether the order can follow it, by the rule of the service",()=>{
 const ask={status:"APPROVED",fields:{amountMinor:12500,currency:"XAF"}},q={supplier_ref:ID,amount_minor:12500,currency:"XAF",expired:false};
 assert.equal(whyNotOrdered(q,ask),"");assert.equal(whyNotOrdered({...q,amount_minor:"12500"},ask),"","a number sent as text is the same amount");
 assert.equal(whyNotOrdered({...q,amount_minor:12000},ask),"amount","a lower price is another amount too: the rule stays as it is");
 assert.equal(whyNotOrdered({...q,amount_minor:13000},ask),"amount");assert.equal(whyNotOrdered({...q,currency:"EUR"},ask),"amount");
 assert.equal(whyNotOrdered({...q,expired:true},ask),"expired");
 assert.equal(whyNotOrdered(q,{...ask,fields:{...ask.fields,supplierRef:"0a1b2c3d-0000-4000-8000-000000000002"}}),"supplier");
 // An amount that could not be read, or an order already sent, is never judged here.
 for(const none of [null,{},{status:"APPROVED",fields:{}},{...ask,status:"ORDERED"}])assert.equal(whyNotOrdered(q,none),null);
 assert.match(quoteWords({...q,amount_minor:13000},ask,false),/500\sXAF above the approved amount/);assert.match(quoteWords({...q,amount_minor:12000},ask,true),/500\sXAF de moins que le montant approuvé/);
 assert.match(quoteWords({...q,amount_minor:12000},{...ask,status:"SUBMITTED"},false),/500\sXAF below the requested amount/);
});
