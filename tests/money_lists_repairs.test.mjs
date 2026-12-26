/**
 * What the audit of 24 December found on the cashier, billing and finance pages stays repaired: every receipt can be found, a part refund is not
 * a full one, a refused supplier bill is not owed, and a second bill of the same amount is not refused. Needs no database, browser or service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {expenseState,givenBack,hoursOf,oneList,receiptState,sameBill,stillOwed} from "../apps/web/lib/billing-and-cashier/receipt-state.ts";
const cx=f=>readFileSync(new URL("../apps/web/components/billing-and-cashier/cx/"+f,import.meta.url),"utf8");
const pay={paymentId:"p",amountMinor:10000,status:"CONFIRMED"};
const back=(amountMinor,status="SETTLED",kind="REFUND")=>({paymentId:"p",amountMinor,status,kind});

test("a payment given back in part says so, and only the rest can be asked for",()=>{
 assert.equal(receiptState(pay,[]),"Paid");
 assert.equal(receiptState(pay,[back(4000)]),"Partly refunded");assert.equal(givenBack(pay,[back(4000)]).left,6000);
 assert.equal(receiptState(pay,[back(4000),back(6000)]),"Refunded");assert.equal(givenBack(pay,[back(4000),back(6000)]).left,0);
 assert.equal(receiptState(pay,[back(1000,"REQUESTED"),back(4000)]),"Refund requested");assert.equal(givenBack(pay,[back(1000,"REQUESTED"),back(4000)]).left,5000);
 assert.equal(receiptState(pay,[back(9000,"REJECTED")]),"Paid");
});
test("an old refund outside the refund list is known from the payment itself; money never received is not a refund",()=>{
 assert.equal(receiptState({...pay,refundedMinor:10000},[]),"Refunded");
 assert.equal(receiptState(pay,[back(10000,"SETTLED","NOT_RECEIVED")]),"Not received");
 assert.equal(receiptState({...pay,status:"FAILED"},[]),"Not received");assert.equal(receiptState({...pay,status:"INITIATED"},[]),"Waiting");
});
test("the rows held and the rows found are one list, each record once",()=>{
 assert.deepEqual(oneList(r=>r.id,[{id:1,n:"a"},{id:2}],[{id:1,n:"b"},{id:3}]),[{id:1,n:"a"},{id:2},{id:3}]);
});
test("a refused supplier bill is Refused and not owed",()=>{
 assert.equal(expenseState({status:"REFUSED"}),"Refused");assert.equal(stillOwed({status:"REFUSED"}),false);assert.equal(stillOwed({status:"DRAFT"}),true);
});
test("the supplier's invoice number tells two bills apart; without one the same amount asks again",()=>{
 const rows=[{vendorName:"Supplier A",billNumber:"F-1",netMinor:500,status:"PAID"},{vendorName:"Supplier A",billNumber:null,netMinor:700,status:"DRAFT"},{vendorName:"Supplier A",billNumber:"F-9",netMinor:9,status:"REFUSED"}];
 assert.equal(sameBill(rows,{vendor:"supplier a",number:"F-2",netMinor:500}),undefined);
 assert.equal(sameBill(rows,{vendor:"supplier a",number:"f-1",netMinor:1}),rows[0]);
 assert.equal(sameBill(rows,{vendor:"Supplier A",number:"",netMinor:700}),rows[1]);
 assert.equal(sameBill(rows,{vendor:"Supplier A",number:"F-9",netMinor:9}),undefined);
 assert.match(cx("Books.tsx"),/Press again to save it all the same/);
});
test("money taken in the evening is on the hourly chart",()=>{
 assert.deepEqual(hoursOf([]),[7,8,9,10,11,12,13,14,15,16,17]);
 const h=hoursOf([{hour:5,amountMinor:1},{hour:22,amountMinor:1},{hour:23,amountMinor:0}]);assert.equal(h[0],5);assert.equal(h.at(-1),22);
});
test("the money lists search on the service and every page can be reached",()=>{
 for(const [file,path] of [["ReceiptsRefunds.tsx","payments"],["ReceiptsRefunds.tsx","deposits"],["Accounts.tsx","accounts"],["Accounts.tsx","invoices"]])
  assert.match(cx(file),new RegExp('useSeek\\("'+path+'"'),path);
 assert.match(cx("ReceiptsRefunds.tsx"),/usePaged\("payments",\{status:"CONFIRMED"\}/);
 assert.match(cx("CashierDesk.tsx"),/search<Row\[\]>\("payments",\{q:/);assert.match(cx("CashierDesk.tsx"),/search<\{items\?:Row\[\]\}>\("deposits",\{q:/);
});
test("unpaid supplier bills and bank movements are read to the end, or the page says it is cut",()=>{
 assert.match(cx("Books.tsx"),/status:"DRAFT,APPROVED"/);assert.match(cx("Books.tsx"),/x\.cleared!==true/);
});
