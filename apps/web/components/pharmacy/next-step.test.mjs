/** The pharmacy's shorter way: what opens by itself, what is filled in, and what never is. No database, browser or service. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allergyNotRead,boxesToGive,deliveryReason,openProblemOf,readyNow,receiverOf,stoppedByChange,factText} from "./drawn/next-step.ts";
const stageOf=r=>r.stage;
test("after the stock is reserved the same prescription opens for the hand-over, never another one",()=>{
 const own={orderRef:"A1",productCode:"P",stage:"Ready to hand over"},other={orderRef:"B2",productCode:"P",stage:"Ready to hand over"};
 assert.equal(readyNow([other,own],"a1","P",stageOf),own);
 for(const x of [{stage:"Awaiting second check"},{holdStatus:"ACTIVE"},{orderStopId:"x"},{stopRequested:true},{productCode:"Q"}])assert.equal(readyNow([other,{...own,...x}],"a1","P",stageOf),undefined);
 assert.equal(readyNow(null,"a1","P",stageOf),undefined);
});
test("the receiver follows where the patient is, and is asked when that is not certain or the medicine is controlled",()=>{
 assert.equal(receiverOf(null,true,true),"Ward nurse");assert.equal(receiverOf(null,true,false),"The patient");
 for(const unknown of [null,undefined,"","false"])assert.equal(receiverOf(null,true,unknown),"");
 assert.equal(receiverOf(null,false,true),"");assert.equal(receiverOf(null,false,false),"");assert.equal(receiverOf("",true,false),"");assert.equal(receiverOf("A relative",true,true),"A relative");
});
test("a problem row opens its own open problem",()=>{
 const rows=[{dispenseId:"D1",status:"RESOLVED",kind:"X"},{dispenseId:"D1",status:"OPEN",kind:"OUTCOME_UNKNOWN"},{dispenseId:"D2",status:"OPEN",kind:"STOP_REQUESTED"}];
 assert.equal(openProblemOf(rows,"d1",false),rows[1]);assert.equal(openProblemOf(rows,"d1",true),undefined);assert.equal(openProblemOf(rows,"d2",true),rows[2]);
});
test("a delivery from the stores is not called a supplier delivery",()=>{
 assert.equal(deliveryReason(["SUPPLIER_DELIVERY","OTHER"],false),"SUPPLIER_DELIVERY");assert.equal(deliveryReason(["SUPPLIER_DELIVERY","OTHER"],true),"");assert.equal(deliveryReason(["ONLY"],true),"ONLY");
});
test("the identity check, the ticks and the witness start empty",()=>{
 const drawer=readFileSync(new URL("./drawn/dispense.tsx",import.meta.url),"utf8");
 for(const start of ['[idc,setIdc]=useState("")','[wit,setWit]=useState("")','[ack,setAck]=useState(false)','[c2,setC2]=useState(false)'])assert.ok(drawer.includes(start),start);
});
test("nothing is handed over while the page does not show which batch is given",()=>{
 const drawer=readFileSync(new URL("./drawn/dispense.tsx",import.meta.url),"utf8"),button=drawer.slice(0,drawer.indexOf("void hand()}")).split("<Ok ").pop();
 assert.ok(button.includes("nameHold")&&button.includes("!boxes.length"));
});
test("the hand-over names every reserved box, and never a part as all of it",()=>{
 const own={dispenseId:"D1",orderRef:"A",status:"AUTHORIZED",batchNo:"B1",quantity:"5"},first={...own,dispenseId:"D0",batchNo:"B0",quantity:"25"};
 assert.deepEqual(boxesToGive(own,[own,first,{...first,dispenseId:"D2",status:"HANDED_OVER"},{...first,dispenseId:"D3",orderRef:"B"},{...first,dispenseId:"D4",stopRequested:true},{...first,dispenseId:"D5",witnessRequired:true}],"a").map(b=>b.batchNo+" "+b.quantity),["B0 25","B1 5"]);
 for(const unread of [null,"failed"])assert.deepEqual(boxesToGive(own,unread,"A"),[]);
 assert.deepEqual(boxesToGive({...own,witnessRequired:true},[own,first],"A").length,1);assert.deepEqual(boxesToGive({...own,status:"RESERVED"},null,"A").length,1);assert.deepEqual(boxesToGive(null,[own],"A"),[]);
});
test("a reservation is taken up again although no free stock is left, and a lost list never reserves twice",()=>{
 const drawer=readFileSync(new URL("./drawn/dispense.tsx",import.meta.url),"utf8");
 assert.match(drawer,/!reserved&&batches!==null&&!fefo/);assert.match(drawer,/!reserved&&\(!QTY\.test\(qty\)/);assert.match(drawer,/const own=s\(r\.data\?\.dispenseId\)/);
});
test("a refused release and a lost answer each have a next step",()=>{
 const pages=readFileSync(new URL("./drawn/PharmacyDrawnPages.tsx",import.meta.url),"utf8");
 assert.match(pages,/==="DENIED"\?<DeniedRelease/);assert.match(pages,/function DeniedRelease[\s\S]{0,1200}<ReleaseStockForm/);assert.equal(pages.match(/<AskAnswer /g).length,2);
});
test("allergies that did not come with the list are said to be unread, never to be none",()=>{
 for(const state of ["UNKNOWN",undefined,null,""])assert.equal(allergyNotRead({waiting:true,allergyState:state}),true);
 for(const state of ["HAS_ALLERGIES","NO_KNOWN_ALLERGIES","NOT_ASSESSED"])assert.equal(allergyNotRead({waiting:true,allergyState:state}),false);
 assert.equal(allergyNotRead({waiting:false,allergyState:"UNKNOWN"}),false,"nothing is given any more");
 const pages=readFileSync(new URL("./drawn/PharmacyDrawnPages.tsx",import.meta.url),"utf8");
 assert.equal(pages.split('say("Allergies not read yet","Allergies pas encore lues")').length-1,2,"in the queue and among the patients");
 assert.ok(pages.includes("Allergies not read yet for ${unread}"),"on the review page");
});
test("a stop that nobody asked for is not said to come from the doctor",()=>{
 const stopped={stopRequested:true,status:"ACTIVE",sourceStatus:"AUTHORIZED",orderStopId:null};
 assert.equal(stoppedByChange(stopped),true);
 for(const other of [{sourceStatus:"HELD"},{status:"CANCELLED"},{orderStopId:"x"},{stopRequested:false}])assert.equal(stoppedByChange({...stopped,...other}),false);
 assert.equal(factText({note:"x"}),"");assert.equal(factText("late"),"late");
});
test("unread claims are not said to be none; a batch on its last day reads expired; a job without the right starts no count",()=>{
 const file=f=>readFileSync(new URL(f,import.meta.url),"utf8");
 assert.ok(file("./drawn/PharmacyDrawnPages.tsx").includes('followRead!=="failed"&&!claims.length'));
 assert.ok(file("./PharmacyStockPages.tsx").includes('b.days<=0?<Tag key="d" tone="Pending">{y.expired}'));
 assert.ok(file("./PharmacyWorkbench.tsx").includes("<StockCountPage records={records} approve={approves} "));
});
