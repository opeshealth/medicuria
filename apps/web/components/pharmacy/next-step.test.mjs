/** The pharmacy's shorter way: what opens by itself, what is filled in, and what never is. No database, browser or service. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {deliveryReason,openProblemOf,readyNow,receiverOf} from "./drawn/next-step.ts";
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
