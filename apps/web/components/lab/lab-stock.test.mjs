// The laboratory's reagents out of the stores reads, and the days of the Reports page.
// Run: node --test apps/web/components/lab/lab-stock.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {labMarker,labShelf,stockProblem} from "./lab-stock.ts";
import {changeDay,periodDays} from "./lab-report-days.ts";

const item=(id,title,unit="box")=>({id,recordType:"STOCK_ITEM",fields:{sku:"S-"+id,title,unit}});
const lot=(itemId,title,code,days)=>({itemId,sku:"S-"+itemId,title,lot:code,bin:"A1",onHand:4,reserved:0,held:0,expiryDate:"2027-01-01",daysToExpiry:days,status:days<0?"EXPIRED":"EXPIRING"});
const ours=labMarker(["REAGENT"]);

test("a lot that is far from its expiry date is listed, and is not called expiring",()=>{
 const shelf=labShelf([item("1","CRP reagent")],[lot("1","CRP reagent","L1",12),lot("1","CRP reagent","L2",400),lot("1","CRP reagent","L0",-3)],[lot("1","CRP reagent","L1",12)],[],ours);
 assert.deepEqual(shelf.lots.map(l=>[l.lot,l.statusWord]),[["L1","EXPIRING"],["L2","OK"],["L0","EXPIRED"]]);
 assert.equal(shelf.lots[0].unit,"box");
});
test("only the laboratory's items are listed, by the hospital's own words",()=>{
 const shelf=labShelf([item("1","CRP reagent"),item("2","Bed sheet")],[lot("2","Bed sheet","L1",40)],[],[],ours);
 assert.equal(shelf.lots.length,0);assert.deepEqual(shelf.labItems.map(r=>r.id),["1"]);
 assert.equal(labMarker(null)("HIV test strip"),true);assert.equal(labMarker(["LAB"])("Label roll"),false);
});
test("an unread reorder report leaves low unknown, and a full read says there may be more",()=>{
 assert.equal(labShelf([],[],[],null,ours).lowUnread,true);
 assert.equal(labShelf([],[],[],[],ours).partial,false);
 assert.equal(labShelf([],Array.from({length:100},(_,i)=>lot("1","CRP reagent","L"+i,5)),[],[],ours).partial,true);
 assert.equal(labShelf([item("1","CRP reagent")],[lot("1","CRP reagent","L",90)],[],[{itemId:"1",usableAvailable:1,reorderPoint:2}],ours).lots[0].low,true);
});
test("a refused read and a failed read are told apart",()=>{
 assert.equal(stockProblem(403),"denied");
 for(const x of [401,404,500,503,0,undefined])assert.equal(stockProblem(x),"failed");
});
test("Reports: the boxes show the hospital's day, week from Monday, month from the 1st",()=>{
 assert.deepEqual(periodDays("today","2026-12-22"),{from:"2026-12-22",to:"2026-12-22"});
 assert.deepEqual(periodDays("week","2026-12-27"),{from:"2026-12-21",to:"2026-12-27"});
 assert.deepEqual(periodDays("month","2026-12-22"),{from:"2026-12-01",to:"2026-12-22"});
});
test("Reports: changing one day keeps the other, keeps the section, and never makes a range that runs backwards",()=>{
 const none={from:"",to:"",sec:"HEM"},shown={from:"2026-12-22",to:"2026-12-22"};
 assert.deepEqual(changeDay(none,shown,"from","2026-12-20"),{from:"2026-12-20",to:"2026-12-22",sec:"HEM"});
 assert.deepEqual(changeDay(none,shown,"to","2026-12-20"),{from:"2026-12-20",to:"2026-12-20",sec:"HEM"});
 assert.deepEqual(changeDay({from:"2026-12-01",to:"2026-12-05",sec:""},{from:"2026-12-01",to:"2026-12-05"},"from",""),{from:"",to:"",sec:""});
});
