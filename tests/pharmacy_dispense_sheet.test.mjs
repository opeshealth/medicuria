// Dispensing on one screen (launch test OW5, P3): the whole prescription of a patient, one press for a line, one press for all.
// The short way never passes a safety question: an allergy, an interaction, a controlled medicine, a second person, a witness, a payment
// that is missing and stock from two batches keep the step-by-step form, and every step is still the pharmacy service's own command.
// Needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {batchesFor,giveLine,isWaiting,lineBlock,onlyUnchecked,plainDose,pressesFor,quantityProblem,sheetFits,sheetWords,treatmentNeeds} from "../apps/web/lib/pharmacy/dispense-sheet.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const ORDER="11111111-1111-4111-8111-111111111111",ID="22222222-2222-4222-8222-222222222222";
const rx={dose:"500 MG",route:"ORAL",frequency:"BD",asNeeded:false,duration:"5 DAY",indication:"Fever"};

test("the dose is said in plain words, only when it is a count of single ones a few times a day",()=>{
 assert.equal(plainDose(rx,"Amoxicillin 500 mg caps","en"),"1 morning, 1 evening, for 5 days");
 assert.equal(plainDose(rx,"Amoxicillin 500 mg caps","fr"),"1 matin, 1 soir, pendant 5 jours");
 assert.equal(plainDose({...rx,frequency:"TDS"},"Amoxicillin 500 mg caps","en"),"1 morning, 1 afternoon, 1 evening, for 5 days");
 assert.equal(plainDose({...rx,frequency:"QDS",dose:"250 MG",duration:"1 WEEK"},"Amoxicillin 500 mg caps","en"),"½ morning, ½ afternoon, ½ evening, ½ night, for 7 days");
 assert.equal(plainDose({...rx,frequency:"OD",dose:"2 TABLET",duration:null},"Some medicine","en"),"2 once a day, how long not stated");
 assert.equal(plainDose({...rx,asNeeded:true},"Amoxicillin 500 mg caps","fr"),"1 matin, 1 soir si besoin, pendant 5 jours");
 // Not a count of single ones, or not "so many times a day": nothing is said, and the screen shows the prescription's own words.
 assert.equal(plainDose({...rx,dose:"5 ML"},"Amoxicillin 125 mg/5 ml syrup","en"),"");
 assert.equal(plainDose({...rx,frequency:"EVERY_8_HOURS"},"Amoxicillin 500 mg caps","en"),"");
 assert.equal(plainDose({...rx,frequency:"NOCTE"},"Amoxicillin 500 mg caps","en"),"","at night is not said as the morning");
 assert.equal(plainDose({...rx,dose:"300 MG"},"Amoxicillin 500 mg caps","en"),"");
 assert.equal(plainDose(null,"Amoxicillin 500 mg caps","en"),"");
});

test("the single ones the treatment needs are shown with the packs that hold them",()=>{
 assert.equal(treatmentNeeds(rx,"Amoxicillin 500 mg caps","B/20","en"),"10 single ones for the treatment: 1 × 20");
 assert.equal(treatmentNeeds({...rx,frequency:"TDS",duration:"7 DAY"},"Amoxicillin 500 mg caps","B/20","fr"),"21 à l’unité pour le traitement : 2 × 20");
 assert.equal(treatmentNeeds({...rx,asNeeded:true},"Amoxicillin 500 mg caps","B/20","en"),"");
 assert.equal(treatmentNeeds({...rx,duration:null},"Amoxicillin 500 mg caps","B/20","en"),"");
});

const ROW={orderRef:ORDER,productCode:"AMOX",unit:"UNIT",quantity:"2",waiting:true,allergyState:"NO_KNOWN_ALLERGIES"};
test("a queue row opens on the sheet only when nothing is open for it",()=>{
 assert.equal(sheetFits(ROW),true);
 assert.equal(sheetFits({...ROW,allergyState:"NOT_ASSESSED"}),true);
 for(const open of [{allergyState:"HAS_ALLERGIES"},{allergyState:"UNKNOWN"},{allergyState:undefined},{allergyAfterOrder:true},{paymentHolds:true},{approvedSubstitutionId:ID},{substitutionWaiting:true},
  {questionStatus:"OPEN"},{holdStatus:"ACTIVE"},{stopRequested:true},{orderStopId:ID},{latestDispenseStatus:"RESERVED"},{notSuppliedReason:"OUT_OF_STOCK"},{waiting:false}])
  assert.equal(sheetFits({...ROW,...open}),false,JSON.stringify(open));
 assert.equal(sheetFits(null),false);
});

const CLEAR={status:"CLEAR",findings:[],blocked:false,overrideRequired:false,acknowledgementRequired:false,pharmacyReview:null};
const BATCH={productCode:"AMOX",status:"ACTIVE",expiryDate:"2028-01-31",available:"10",unit:"UNIT",locationCode:"MAIN",batchNo:"B1"};
const FACTS={nameHold:"",technicianOff:false,technician:false,allergy:{status:"none"},allergyHold:true,screen:CLEAR,rulesRead:true,controlled:false,secondForAll:false,unclassified:false,otherRule:false,stock:[BATCH],batches:[BATCH],rxRead:true};
test("a line goes the short way only with every safety question closed",()=>{
 assert.equal(lineBlock(FACTS),"");
 assert.equal(lineBlock({...FACTS,allergy:{status:"unknown",why:"not_assessed"}}),"","not assessed is said on the screen, as on the step-by-step form");
 const held=[[{nameHold:"no name"},"name"],[{technicianOff:true},"technician"],[{allergy:{status:"present",summary:"Penicillin"}},"allergy"],
  [{allergy:{status:"unknown",why:"unread"}},"allergy_unread"],[{allergy:{status:"unknown",why:"denied"}},"allergy_unread"],[{allergy:{status:"unknown",why:"reading"}},"allergy_reading"],
  [{screen:"failed"},"interaction_unread"],[{screen:null},"interaction_reading"],[{screen:{...CLEAR,status:"FINDINGS",blocked:true}},"interaction_stop"],
  [{screen:{...CLEAR,status:"FINDINGS",overrideRequired:true}},"interaction"],[{screen:{...CLEAR,status:"FINDINGS",findings:[{severity:"MAJOR"}]}},"interaction"],
  [{screen:{...CLEAR,status:"FINDINGS",findings:[{severity:"MINOR"}],pharmacyReview:{status:"REVIEWED"}}},"interaction"],
  [{rulesRead:false},"rules_unread"],[{controlled:true},"controlled"],[{secondForAll:true},"second_person"],[{unclassified:true},"unclassified"],
  [{rxRead:"failed"},"dose_unread"],[{rxRead:false},"dose_reading"],[{otherRule:true},"unit"],[{stock:"failed"},"stock_unread"],[{stock:null},"stock_reading"],[{batches:[]},"no_stock"]];
 for(const [change,code] of held){
  assert.equal(lineBlock({...FACTS,...change}),code);
  assert.ok(sheetWords(code,"en")&&sheetWords(code,"fr")&&sheetWords(code,"en")!==sheetWords(code,"fr"),"words in both languages for "+code);
 }
 // An allergy on record goes the short way only when the hospital switched the hold off, never for a technician, never while the rule is unread.
 const allergic={...FACTS,allergy:{status:"present",summary:"Penicillin"}};
 assert.equal(lineBlock({...allergic,allergyHold:false}),"");
 assert.equal(lineBlock({...allergic,allergyHold:null}),"allergy");
 assert.equal(lineBlock({...allergic,allergyHold:false,technician:true}),"allergy");
 assert.equal(isWaiting("stock_reading"),true);assert.equal(isWaiting("no_stock"),false);
});

test("the tick for 'nothing was checked' is asked only when the screening found nothing to show",()=>{
 const none={...CLEAR,status:"NOT_CONFIGURED",acknowledgementRequired:true};
 assert.equal(onlyUnchecked(none),true);
 assert.equal(onlyUnchecked(CLEAR),false);
 assert.equal(onlyUnchecked({...none,pharmacyReview:{status:"REVIEWED"}}),false);
 assert.equal(onlyUnchecked({...none,status:"FINDINGS",findings:[{}]}),false);
 assert.equal(onlyUnchecked(null),false);
});

test("the batch to take is the first to use, never an expired one, one of another medicine or one in another unit",()=>{
 const stock=[{...BATCH,batchNo:"LATE",expiryDate:"2029-01-31"},BATCH,{...BATCH,batchNo:"OLD",expiryDate:"2026-01-31"},{...BATCH,batchNo:"OTHER",productCode:"PARA"},
  {...BATCH,batchNo:"TABS",unit:"TABLET"},{...BATCH,batchNo:"EMPTY",available:"0"},{...BATCH,batchNo:"HELD",status:"QUARANTINED"},{...BATCH,batchNo:"FIRST",expiryDate:"2029-06-30",useFirst:true}];
 assert.deepEqual(batchesFor(stock,"AMOX","UNIT","2026-12-28").map(b=>b.batchNo),["FIRST","B1","LATE"]);
 assert.deepEqual(batchesFor(null,"AMOX","UNIT","2026-12-28"),[]);
});

test("the quantity is the prescribed one unless the person changes it, and less asks its reason only when less is given",()=>{
 const two=[BATCH,{...BATCH,batchNo:"B2",available:"5"}];
 assert.equal(quantityProblem({quantity:"2",owed:"2",batches:two,partialReasonRequired:true}),"");
 assert.equal(quantityProblem({quantity:"1",owed:"2",batches:two,partialReasonRequired:true}),"partial_reason");
 assert.equal(quantityProblem({quantity:"1",owed:"2",batches:two,partialReason:"LOW_STOCK",partialReasonRequired:true}),"");
 assert.equal(quantityProblem({quantity:"1",owed:"2",batches:two,partialReasonRequired:false}),"");
 assert.equal(quantityProblem({quantity:"3",owed:"2",batches:two}),"too_much");
 assert.equal(quantityProblem({quantity:"12",owed:"20",batches:two}),"two_batches");
 assert.equal(quantityProblem({quantity:"16",owed:"20",batches:two}),"not_enough");
 for(const bad of ["","0","-1","abc","1e3"])assert.equal(quantityProblem({quantity:bad,owed:"2",batches:two}),"quantity",bad);
 for(const code of ["quantity","too_much","not_enough","two_batches","partial_reason"])assert.ok(sheetWords(code,"en")&&sheetWords(code,"fr"));
});

/** A pharmacy service that walks RESERVED -> RELEASE_REQUESTED -> PREPARED -> AUTHORIZED -> HANDED_OVER; `refuse` names a step it refuses. */
function service({refuse="",start="",second=false,witness=false,stop=false,decision="AUTHORIZED",named=true}={}){
 const calls=[];let status=start;
 const next={dispenses:"RESERVED","release-request":"RELEASE_REQUESTED",preparation:"PREPARED","release-consumption":decision,handover:"HANDED_OVER"};
 return {calls,status:()=>status,
  get:async route=>route==="orders/"+ORDER+"/dispenses"?(status?[{dispenseId:"33333333-3333-4333-8333-333333333333",status:"RESERVED",orderRef:"99999999-9999-4999-8999-999999999999"},{dispenseId:ID,status,orderRef:ORDER}]:[])
   :route==="dispenses/"+ID?{dispenseId:ID,status,secondPersonRequired:second,witnessRequired:witness,stopRequested:stop,quantity:"2.0000",unit:"UNIT"}:null,
  post:async(route,body)=>{
   const step=route.split("/").pop();calls.push([step,body]);
   if(step===refuse)return {ok:false,error:"refused_"+step};
   status=next[step];return {ok:true,error:"",data:step==="dispenses"&&named?{dispenseId:ID}:null};
  }};
}
const INPUT={orderRef:ORDER,productCode:"AMOX",quantity:"2",unit:"UNIT",locationCode:"MAIN",partialReasonCode:null,releaseBody:{},checks:["PRODUCT","LABEL"],
 handover:{recipientRef:"The patient",recipientCheckCode:"NAME_CHECKED",instructionsAcknowledged:true,collectedBy:"PATIENT",recipientName:null,recipientPhone:null}};

test("one press runs the service's own steps in order: reserve, release request, preparation checks, release, hand-over",async()=>{
 const s=service(),r=await giveLine(s,INPUT);
 assert.deepEqual(r,{done:true,dispenseId:ID});
 assert.deepEqual(s.calls.map(c=>c[0]),["dispenses","release-request","preparation","release-consumption","handover"]);
 assert.deepEqual(s.calls[0][1],{orderRef:ORDER,productCode:"AMOX",quantity:"2",unit:"UNIT",locationCode:"MAIN",substitutionId:null,partialReasonCode:null,restFollows:false});
 assert.deepEqual(s.calls[2][1],{checks:["PRODUCT","LABEL"]},"the preparation checks the person ticked go with the preparation");
 assert.deepEqual(s.calls[4][1],{...INPUT.handover,quantity:"2.0000",witnessId:null},"the reserved quantity is the one handed over");
});

test("the interaction review is recorded before the release is asked, and its refusal stops the line with the stock reserved",async()=>{
 const order=[],s=service();
 await giveLine({...s,post:async(route,body)=>{order.push(route.split("/").pop());return s.post(route,body);},review:async()=>{order.push("review");return "";}},INPUT);
 assert.deepEqual(order.slice(0,3),["dispenses","review","release-request"]);
 const no=service(),r=await giveLine({...no,review:async()=>"order_version_changed"},INPUT);
 assert.deepEqual(r,{done:false,dispenseId:ID,stoppedAt:"interaction-review",reason:"order_version_changed"});
 assert.deepEqual(no.calls.map(c=>c[0]),["dispenses"]);
});

test("a second person, a witness, a stop and a release that was not given are never passed",async()=>{
 let s=service({second:true}),r=await giveLine(s,INPUT);
 assert.deepEqual(r,{done:false,dispenseId:ID,stoppedAt:"second-check",reason:"second_check"});
 assert.ok(!s.calls.some(c=>c[0]==="release-consumption"||c[0]==="handover"),"the person who prepared never releases a medicine that needs two people");
 // The service did not say "no second person": that is not a no.
 s=service();r=await giveLine({...s,get:async route=>{const d=await s.get(route);if(d&&!Array.isArray(d))delete d.secondPersonRequired;return d;}},INPUT);
 assert.equal(r.reason,"second_check");
 s=service({witness:true});r=await giveLine(s,INPUT);
 assert.deepEqual([r.stoppedAt,r.reason],["handover","witness_required"]);assert.ok(!s.calls.some(c=>c[0]==="handover"));
 s=service({stop:true});r=await giveLine(s,INPUT);
 assert.deepEqual([r.stoppedAt,r.reason],["handover","stop_requested"]);assert.ok(!s.calls.some(c=>c[0]==="handover"));
 s=service({decision:"DENIED"});r=await giveLine(s,INPUT);
 assert.deepEqual([r.done,r.reason],[false,"not_released"]);assert.ok(!s.calls.some(c=>c[0]==="handover"));
 s=service({decision:"PREPARED"});r=await giveLine(s,INPUT);
 assert.deepEqual([r.done,r.reason],[false,"not_released"]);assert.equal(s.calls.filter(c=>c[0]==="release-consumption").length,1,"a command is never repeated");
 for(const code of ["second_check","witness_required","stop_requested","not_released","unavailable"])assert.ok(sheetWords(code,"en")&&sheetWords(code,"fr"));
});

test("a refusal stops at its step with the service's own word, and a second press goes on without reserving twice",async()=>{
 for(const step of ["dispenses","release-request","preparation","release-consumption","handover"]){
  const s=service({refuse:step}),r=await giveLine(s,INPUT);
  assert.deepEqual([r.done,r.stoppedAt,r.reason],[false,step,"refused_"+step]);
  assert.equal(s.calls.at(-1)[0],step,"nothing is sent after the refusal");
 }
 // Payment before the hand-over is the service's rule: its refusal leaves the medicine reserved and not handed over.
 const s=service({refuse:"handover"}),first=await giveLine(s,INPUT);
 assert.equal(s.status(),"AUTHORIZED");
 const again=service({start:"AUTHORIZED"}),r=await giveLine(again,{...INPUT,dispenseId:first.dispenseId});
 assert.deepEqual(r,{done:true,dispenseId:ID});assert.deepEqual(again.calls.map(c=>c[0]),["handover"]);
 // The answer of the reservation did not name the supply: only a reservation of this very prescription is taken from the list.
 const unnamed=service({named:false});assert.deepEqual(await giveLine(unnamed,INPUT),{done:true,dispenseId:ID});
 // A service that does not answer ends the run.
 const blind={get:async()=>null,post:async()=>({ok:true,error:"",data:{dispenseId:ID}})};
 assert.deepEqual(await giveLine(blind,INPUT),{done:false,dispenseId:ID,stoppedAt:"read",reason:"unavailable"});
});

test("a prescription of two medicines takes half the presses and one form instead of four",()=>{
 const two=pressesFor({lines:2,preparationChecks:2,uncheckedTick:true,receiverKnown:true});
 assert.deepEqual(two,{before:16,after:7,formsBefore:4,formsAfter:1});
 assert.deepEqual(pressesFor({lines:0,preparationChecks:2}),{before:0,after:0,formsBefore:0,formsAfter:0});
});

test("the queue opens the sheet for a plain line and keeps the step-by-step form for everything else",()=>{
 const pages=read("apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx"),sheet=read("apps/web/components/pharmacy/drawn/DispenseSheet.tsx"),drawer=read("apps/web/components/pharmacy/drawn/dispense.tsx");
 assert.match(pages,/if\(!classic&&st==="To verify"&&sheetFits\(r\)&&rows\)\{drawer\.open\(\{title:<>\{say\("Dispense","Dispenser"\)\}/);
 assert.match(pages,/onStepByStep=\{x=>disp\(x,true\)\}/,"the step-by-step form stays one press away");
 assert.ok(pages.indexOf("if(!classic&&st===\"To verify\"")>pages.indexOf("if(isId(r.orderStopId))"),"a stop, a hold and a problem still open first");
 assert.match(pages,/<DispenseDrawer key=/,"the step-by-step drawer is still there");
 // The sheet gives a line only through the tested run, with the person's own answers.
 assert.match(sheet,/await giveLine\(/);assert.match(sheet,/lineBlock\(\{nameHold,technicianOff:techOff,technician,allergy,/);
 assert.match(sheet,/const no=missing\(\);if\(no\)return setErr\(no\);/);
 for(const answer of ["prep.some(c=>!picked.includes(c))","tickNeeded&&!ackNone","if(!to)","if(!idc)","if(!ack)"])assert.ok(sheet.includes(answer),answer);
 assert.ok(!/useState\(true\)/.test(sheet),"no tick starts ticked");
 assert.match(sheet,/const \[toChosen,setTo\]=useState<string\|null>\(null\),\[who,setWho\]=useState\(""\),\[phone,setPhone\]=useState\(""\),\[idc,setIdc\]=useState\(""\),\[ack,setAck\]=useState\(false\)/);
 // The review is sent only inside the run, after the person ticked.
 assert.equal(sheet.split('"interactionReview/"').length,2);
 for(const hook of ['data-testid="pharmacy-dispense-sheet"',"data-sheet-line=","data-line-state=","data-plain-dose=","data-pack-words=","data-patient-name-hold=","data-pregnancy=","data-ward="])assert.ok(sheet.includes(hook),hook);
 for(const words of ["Dispense all ${ready.length} and print labels","Dispenser les ${ready.length} et imprimer les étiquettes","Step by step","Pas à pas"])assert.ok(sheet.includes(words),words);
 // The step-by-step form keeps its hooks, and asks the reason for giving less only when less is given (P3).
 for(const hook of ['data-testid="pharmacy-dispense-drawer"','data-testid="rx-dose"',"data-reserved=","data-pack-words=",'id="ph-wit"','id="ph-wpin"'])assert.ok(drawer.includes(hook),hook);
 assert.match(drawer,/\{!reserved&&Number\(qty\)<asked&&<Field label=\{short\?say\("Why not the full quantity"/);
});
