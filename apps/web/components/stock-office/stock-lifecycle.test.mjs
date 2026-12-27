/** Bringing stock items in, taking them out of use, and the supplier's steps: the pure parts of the screens. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {hasOpenWork,lifecyclePath,openWorkLines,supplierNeedsRegistration,supplierOmit,supplierStatusStep} from "./stock-lifecycle.ts";
import {STOCK_WIRES} from "./stock-form-wiring.ts";

const none={kind:"items",ref:"x",retired:false,remaining:[],onHand:0,openRequests:[],openPurchases:[],parLevels:0,kits:0,transfersOnTheWay:0};
test("what is left and what is open is said in both languages",()=>{
 const p={...none,onHand:1200,remaining:[{lot:"A",bin:"R1",onHand:1200}],openRequests:[{requestNo:"REQ-1"}],openPurchases:[{requisitionId:"r",purchaseRef:"PO-9",status:"ORDERED"}],transfersOnTheWay:1};
 assert.equal(hasOpenWork(none),false);assert.equal(hasOpenWork(p),true);
 assert.match(openWorkLines(p,"en").join(" "),/1,200 remain.*R1.*REQ-1.*PO-9.*Transfers on the way: 1/);
 assert.match(openWorkLines(p,"fr").join(" "),/Il reste.*R1.*REQ-1.*PO-9.*Transferts en route : 1/);
 assert.deepEqual(openWorkLines(none,"en"),["Nothing remains on the shelf."]);
 assert.equal(lifecyclePath("bins","A/1"),"M22/stores/office/lifecycle/bins/A%2F1");
});
test("a supplier shows only the steps that fit its state",()=>{
 assert.equal(supplierStatusStep({status:"SUPPLIER_QUALIFIED"}),"suspend");
 assert.equal(supplierStatusStep({status:"SUPPLIER_SUSPENDED"}),"reinstate");
 assert.equal(supplierStatusStep({status:"SUPPLIER_QUALIFIED",statusRequested:"SUPPLIER_SUSPENDED"}),null,"one request at a time");
 assert.equal(supplierStatusStep({status:"SUPPLIER_DRAFT"}),null);
 assert.ok(!supplierOmit({status:"SUPPLIER_DRAFT",approvalState:"PENDING"}).includes("supapp"));
 assert.ok(supplierOmit({status:"SUPPLIER_QUALIFIED",approvalState:"SIGNED"}).includes("supapp"));
 // Loaded from an earlier list: it is registered first, only then can it be approved.
 assert.equal(supplierNeedsRegistration({status:"SUPPLIER_DRAFT",approvalState:null}),true);
 assert.ok(supplierOmit({status:"SUPPLIER_DRAFT",approvalState:null}).includes("supapp"));
 for(const approvalState of ["PENDING","SIGNED","REFUSED"])assert.equal(supplierNeedsRegistration({status:"SUPPLIER_DRAFT",approvalState}),false,approvalState);
 assert.equal(supplierNeedsRegistration({status:"SUPPLIER_QUALIFIED",approvalState:null}),false);
});
const wire=STOCK_WIRES["items/newitem"];
/** An amount as typed on the form. */
const priced=(cost,currency="xaf")=>({...item,cost,$currency:currency});
const item={code:"glv-01",n:"Synthetic gloves",unit:"box",cs:"GENERAL_SUPPLIES",$currency:"xaf"};
test("a new item is sent whole, with its amounts in minor units and no stock",()=>{
 const b=wire.body({...priced("2500"),min:"5",rop:"10",max:"50"});
 assert.equal(b.sku,"GLV-01");assert.equal(b.reorderPoint,10);assert.equal(b.standardCostMinor,2500,"the franc has no minor unit");assert.equal(b.currency,item.$currency.toUpperCase());
 assert.equal(wire.body(priced("3","eur")).standardCostMinor,300);
 assert.equal("quantity" in b||"onHand" in b,false);
});
test("a new item is refused before sending when it is incomplete or its levels are in the wrong order",()=>{
 assert.equal(wire.body({...item,code:""}),"fields_required");assert.equal(wire.body({...item,min:"20",rop:"10"}),"level_order");
 assert.equal(wire.body({...item,rop:"ten"}),"unread:rop","the number that cannot be read is named");assert.equal(wire.body(priced("5","")),"currency_missing");
 for(const x of ["5.000","5,000"])assert.equal(wire.body(priced(x)),"unread:cost",x);
 assert.equal(wire.body(priced("5 000")).standardCostMinor,5000);
 assert.equal(wire.body({...item,factor:"5.000"}),"unread:factor");assert.equal(wire.body({...item,factor:"2.5"}).profile.packFactor,2.5);
});
