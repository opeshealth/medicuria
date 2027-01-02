// One press, one form: the step a link asks for, and what the goods receipt form fills in from the order. Pure functions, synthetic values.
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
const ts=createRequire(import.meta.url)("typescript");
const load=(file,mods={})=>{const m={exports:{}};new Function("require","module","exports",ts.transpileModule(readFileSync(new URL(file,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>mods[n]??{},m,m.exports);return m.exports;};
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const {stepHref,readStep}=load("./open-step.ts"),R=load("./receiving.ts");

test("a link carries the step and the record, and the page takes both out of the address",()=>{
 assert.equal(stepHref("/workforce/stores/requests/SR-1","next"),"/workforce/stores/requests/SR-1?do=next");
 assert.equal(stepHref("/a?view=x#part","open","id 1"),"/a?view=x&do=open&on=id%201#part");
 const got=readStep("https://h.test"+stepHref("/a?view=x","receive","42"));
 assert.deepEqual(got,{asked:{step:"receive",on:"42"},rest:"https://h.test/a?view=x"});
 assert.equal(readStep("https://h.test/a?do=../x").asked,null);
 assert.equal(readStep("https://h.test/a").asked,null);
});
const doc={lines:[{lineNo:1,description:"Gauze",quantity:10,stockItemId:"i1",unit:"BOX"},{lineNo:2,description:"Tape",quantity:5,stockItemId:"i2",unit:"ROLL"}],
 receipts:[{receipt_ref:"GRN-PO-1-1",line_no:1,quantity_received:10,quantity_accepted:9},{receipt_ref:"GRN-PO-1-2",line_no:2,quantity_received:2,stock_item_id:"i2",bin_code:"B7"}]};
test("the receipt form knows the line, what is left, the bin and the number, never the count, batch or expiry",()=>{
 const open=R.openLines(doc);
 assert.deepEqual(open.map(l=>[l.lineNo,l.left]),[[2,3]]);
 assert.equal(R.nextReceiptNumber("PO 1",doc),"GRN-PO-1-3");assert.equal(R.nextReceiptNumber("",doc),"");
 assert.deepEqual(R.receiptDefaults(open[0],doc,[]),{lineNo:"2",itemId:"i2",bin:"B7",purchaseUnits:""});
 const box=R.openLines({...doc,receipts:[]})[0];
 assert.deepEqual(R.receiptDefaults(box,{},[{itemId:"i1",purchaseUnit:"BOX",issueUnit:"PIECE",packFactor:"50",defaultBin:"A1"}]),{lineNo:"1",itemId:"i1",bin:"A1",purchaseUnits:"true"});
});
test("the service says what may still come: refused goods come again, and an order is closed by what was delivered",()=>{
 const some={...doc,status:"ORDERED",toReceive:[{lineNo:1,quantity:1},{lineNo:2,quantity:3}]};
 assert.deepEqual(R.openLines(some).map(l=>[l.lineNo,l.left]),[[1,1],[2,3]]);
 const all={...some,receipts:[...doc.receipts,{receipt_ref:"GRN-PO-1-3",line_no:2,quantity_received:3}],toReceive:[{lineNo:1,quantity:1},{lineNo:2,quantity:0}]};
 assert.deepEqual(R.openLines(all).map(l=>l.lineNo),[1]);
 assert.equal(R.receiptToClose(all),"GRN-PO-1-3","everything ordered was delivered once");
 assert.deepEqual(R.openLines({...all,toReceive:[]}),[]);
});
test("stock is not received without its batch and its bin",()=>{
 const v={order:"o",lineNo:"1",received:"5",accepted:"5",receiptRef:"G"};
 assert.deepEqual(R.receiptMissing(v,true),["lot","bin"]);assert.deepEqual(R.receiptMissing(v,false),[]);
 assert.deepEqual(R.receiptMissing({...v,accepted:"6"},false),["accepted"]);
 assert.deepEqual(R.receiptMissing({...v,accepted:"0",condition:"REJECTED"},true),[]);
});
