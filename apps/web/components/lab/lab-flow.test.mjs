// The laboratory patient page (owner request 2026-12-09): one click on a queued patient opens that patient on the order's next step.
// Run: node --test apps/web/components/lab/lab-flow.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {benchStep,canCallPatient,emptyLineWord,handoffLabTask,labStepFor,linesLeftEmpty,mayAddLines,notReported,rowStep,takeLabTask,verifyAllPlan} from "./lab-workflow.ts";

const ME="11111111-1111-4111-8111-111111111111",OTHER="22222222-2222-4222-8222-222222222222",ORDER="33333333-3333-4333-8333-333333333333";
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8");

test("the page opens on the step the order is at",()=>{
 assert.equal(labStepFor({status:"REQUESTED"},[],ME),"accept");
 assert.equal(labStepFor({status:"ACCEPTED"},[],ME),"collect");
 assert.equal(labStepFor({status:"RECOLLECT_REQUIRED"},[],ME),"collect");
 assert.equal(labStepFor({status:"RECEIVED"},[],ME),"enter");
 assert.equal(labStepFor({status:"PROCESSED"},[],ME),"enter","no entered value left: back to entry");
 assert.equal(labStepFor({status:"VERIFIED"},[],ME),"release");
 assert.equal(labStepFor({status:"CANCELLED"},[],ME),"closed");
 assert.equal(labStepFor(null,[],ME),"closed");
});

test("the collector waits for a second person's receipt; anyone else receives",()=>{
 const collected=me=>({status:"COLLECTED",specimens:[{status:"COLLECTED",collectedByMe:me},{status:"REJECTED"}]});
 assert.equal(labStepFor(collected(true),[],ME),"awaitReceipt");
 assert.equal(labStepFor(collected(false),[],ME),"receive");
 assert.equal(labStepFor({status:"COLLECTED",specimens:[{status:"COLLECTED"}]},[],ME),"receive","unknown collector: the service decides");
});

test("the person who entered the results waits for another verifier",()=>{
 const order={status:"PROCESSED"};
 assert.equal(labStepFor(order,[{status:"ENTERED",enteredBy:ME},{status:"VERIFIED",enteredBy:OTHER}],ME),"awaitVerify");
 assert.equal(labStepFor(order,[{status:"ENTERED",enteredBy:ME.toUpperCase()}],ME),"awaitVerify","ids compare without case");
 assert.equal(labStepFor(order,[{status:"ENTERED",enteredBy:ME},{status:"ENTERED",enteredBy:OTHER}],ME),"verify");
 assert.equal(labStepFor(order,[{status:"ENTERED",enteredBy:OTHER}],ME),"verify");
 assert.equal(labStepFor(order,[{status:"ENTERED",enteredBy:ME}],null),"verify","signed-in staff unknown: the service decides");
});

test("a patient is called only while a sample is awaited and only when the service records calls",()=>{
 assert.equal(canCallPatient({status:"ACCEPTED",lastCalledAt:null}),true);
 assert.equal(canCallPatient({status:"RECOLLECT_REQUIRED",lastCalledAt:"2026-12-09T08:00:00Z"}),true);
 assert.equal(canCallPatient({status:"COLLECTED",lastCalledAt:null}),false);
 assert.equal(canCallPatient({status:"ACCEPTED"}),false,"an older service without calls: no button");
});

test("the order travels in memory, once, and only as a record id",()=>{
 assert.equal(handoffLabTask("M11-S03",{order:"not-an-id"}),false);
 assert.equal(takeLabTask("M11-S03"),null);
 assert.equal(handoffLabTask("M11-S03",{order:ORDER.toUpperCase()},1000),true);
 assert.equal(takeLabTask("M11-S06",1000),null,"another screen does not take it");
 assert.deepEqual(takeLabTask("M11-S03",1000),{order:ORDER});
 assert.equal(takeLabTask("M11-S03",1000),null,"read once");
 handoffLabTask("M11-S03",{order:ORDER},1000);
 assert.equal(takeLabTask("M11-S03",1000+120001),null,"expires");
});

test("no patient or order identifier is put in an address by the laboratory screens",()=>{
 for(const f of ["./drawn/LabFlow.tsx","./drawn/LabDrawnFrame.tsx","./lab-kit.tsx"]){
  const src=read(f);
  assert.doesNotMatch(src,/[?&](order|orderId|specimen|patientId|encounterId)=/,f);
  assert.doesNotMatch(src,/sessionStorage|localStorage/,f);
 }
 // an older ?order= link is still honoured once, then removed from the address
 assert.match(read("./drawn/LabDrawnFrame.tsx"),/for\(const k of \["register","scan","order"\]\)query\.delete\(k\)/);
});

test("the sample type is the order's own, shown and not asked, never chosen from a built-in list",()=>{
 const flow=read("./drawn/LabFlow.tsx"),collect=flow.slice(flow.indexOf("function Collect("),flow.indexOf("function Receive("));
 assert.match(collect,/const typeName=plainCode\(s\(chosen\?\.specimenTypeCode\),lang\)/,"read from the specimen row of the order");
 assert.match(collect,/data-sample-type><small>[^\n]*<b>\{typeName\}<\/b>/,"the type is shown beside the checks");
 assert.doesNotMatch(collect,/id="lc-type"/,"one possible answer is not a question");
 assert.doesNotMatch(collect,/SPECIMEN_TYPES|WHOLE_BLOOD|SERUM/,"no sample type list");
 assert.doesNotMatch(flow,/specimenTypeCode\s*:/,"the type is never sent: the service keeps the ordered type");
});

test("no dead end: the collector and the enterer are not sent to a step the service refuses them",()=>{
 const flow=read("./drawn/LabFlow.tsx");
 assert.match(flow,/case "awaitReceipt":return <Waiting /,"collector sees who must receive");
 assert.match(flow,/case "awaitVerify":return <Waiting /,"no validation of one's own results");
 for(const step of ["collect","awaitReceipt","receive","enter","awaitVerify","verify","release","accept"])assert.match(flow,new RegExp('case "'+step+'":'),step);
 assert.match(flow,/"orders\/"\+s\(order\.orderId\)\+"\/call",\{callOutcome/,"the call goes to the laboratory service");
});

test("a value already saved is sent again only when the person changed it",()=>{
 const flow=read("./drawn/LabFlow.tsx");
 assert.match(flow,/const edited=\(l:Line\)=>!l\.current\|\|!!vals\[l\.key\]&&\(/,"an untouched line is never sent, whatever unit or type the form shows");
});

test("empty lines: named before the release, and only where the order allows them",()=>{
 const panels=[{testCode:"ECBU",missingAnalytes:["CASTS","PH"]}];
 assert.deepEqual(linesLeftEmpty({emptyLinesAllowed:true,panels}),[{testCode:"ECBU",analyteCode:"CASTS"},{testCode:"ECBU",analyteCode:"PH"}]);
 assert.deepEqual(linesLeftEmpty({emptyLinesAllowed:false,panels}),[]);
 assert.deepEqual(linesLeftEmpty({emptyLinesAllowed:true,panels:[{testCode:"OLD",missingAnalytes:null}]}),[],"an unknown panel lists nothing");
 assert.deepEqual(notReported({notReported:[{testCode:"ECBU",analyteCode:"PH"}]}),[{testCode:"ECBU",analyteCode:"PH"}]);
 assert.deepEqual(notReported(null),[]);
});

test("a line can still be entered after the first is validated, until the report is released",()=>{
 const order={status:"VERIFIED",emptyLinesAllowed:true,panels:[{testCode:"ECBU",missingAnalytes:["PH"]}]};
 assert.equal(mayAddLines(order,false,"release"),true);
 assert.equal(mayAddLines(order,true,"report"),false,"after the release only a correction is possible");
 assert.equal(mayAddLines({...order,emptyLinesAllowed:false},false,"release"),false);
 assert.equal(mayAddLines({status:"PROCESSED"},false,"verify"),true);
 assert.equal(mayAddLines({status:"PROCESSED"},false,"enter"),false);
});

test("the release step, the paper and the doctor's drawer say Not reported in both languages",()=>{
 const flow=read("./drawn/LabFlow.tsx"),drawer=read("../dashboards/doctor/drawn/ResultReport.tsx");
 assert.equal(flow.match(/say\("Not reported","Non rendu"\)/g)?.length,1);
 assert.match(flow,/emptyLineWord\(l,lang\)/);assert.equal(emptyLineWord({},"en"),"Not reported");assert.equal(emptyLineWord({},"fr"),"Non rendu");
 assert.match(flow,/notReported\(report\)\.filter\(l=>l\.testCode===code\)/);
 assert.match(drawer,/emptyLineWord\(l,lang\)/);
});

test("a received sample is worked on while the other sample of the order is still awaited",()=>{
 const blood={status:"RECEIVED"},urine={status:"AWAITING_COLLECTION"};
 for(const status of ["ACCEPTED","COLLECTED","RECOLLECT_REQUIRED"]){
  const order={status,specimens:[blood,urine]};
  assert.equal(benchStep(order,[],ME),"enter",status);
  assert.equal(benchStep(order,[{status:"ENTERED",enteredBy:OTHER}],ME),"verify",status);
  assert.equal(benchStep(order,[{status:"ENTERED",enteredBy:ME}],ME),"awaitVerify",status);
 }
 assert.equal(benchStep({status:"ACCEPTED",specimens:[urine]},[],ME),null,"nothing has arrived");
 assert.equal(benchStep({status:"PROCESSED",specimens:[blood]},[],ME),null,"the order's own step serves");
 // The worklist row is about its sample, not about the whole order.
 assert.equal(rowStep({orderStatus:"ACCEPTED",enteredResults:0}),"enter");
 assert.equal(rowStep({orderStatus:"RECOLLECT_REQUIRED",enteredResults:"2"}),"validate");
 assert.equal(rowStep({orderStatus:"PROCESSED",enteredResults:0}),"enter");
 assert.equal(rowStep({orderStatus:"PROCESSED"}),"validate","an older service sends no count");
 const flow=read("./drawn/LabFlow.tsx"),bench=flow.slice(flow.indexOf("const BENCH_CHIPS"),flow.indexOf("the side panels"));
 assert.doesNotMatch(bench,/match:r=>[^}]*orderStatus/,"no row of the service is hidden by the state of the whole order");
 assert.match(bench,/openOrder\(s\(r\.orderId\),\{bench:true\}\)/);
});

test("verify all: every patient is shown and ticked, critical values and corrections are read one by one",()=>{
 const rows=[{resultId:"1",patientId:"A",status:"ENTERED",interpretation:"NORMAL"},{resultId:"2",patientId:"B",status:"ENTERED",interpretation:"CRITICAL_HIGH"},{resultId:"3",patientId:"B",status:"ENTERED",interpretation:"HIGH"},
  {resultId:"4",patientId:"A",status:"ENTERED",criticalCheck:"MARKED"},{resultId:"5",patientId:"C",status:"ENTERED",amendsResultId:"9"},{resultId:"6",patientId:"C",status:"ENTERED",acceptanceRequired:true},
  {resultId:"7",patientId:"C",status:"ENTERED",mine:true},{resultId:"8",patientId:"C",status:"VERIFIED"}];
 const plan=verifyAllPlan(rows,r=>r.mine===true);
 assert.deepEqual(plan.patients.map(p=>[p.patientId,p.results.map(r=>r.resultId)]),[["A",["1"]],["B",["3"]]]);
 assert.deepEqual(plan.alone.map(r=>r.resultId),["2","4","5"]);
 const flow=read("./drawn/LabFlow.tsx"),all=flow.slice(flow.indexOf("function VerifyAll("),flow.indexOf("function Release("));
 assert.match(all,/useState<string\[\]>\(\[\]\)/,"no patient is ticked beforehand");
 assert.match(all,/off=\{!chosen\.length\}/);
});

test("a cut list keeps every open order and says how many older ones are missing",()=>{
 const kit=read("./lab-kit.tsx");
 for(const state of ["REQUESTED","ACCEPTED","COLLECTED","RECEIVED","RECOLLECT_REQUIRED","PROCESSED"])assert.ok(kit.includes('"'+state+'"'),state);
 assert.match(kit,/total>all\.length/);
 assert.match(read("./drawn/LabFlow.tsx"),/<OlderHidden count=\{orders\.hidden\}/);
 assert.match(read("./LabDrawnPages.tsx"),/<OlderHidden count=\{orders\.hidden\}/);
});

test("steps follow the person's rights, and a refused action does not close the page",()=>{
 const flow=read("./drawn/LabFlow.tsx"),pages=read("./LabDrawnPages.tsx"),frame=read("./drawn/LabDrawnFrame.tsx");
 for(const right of ["lab:verify","lab:release","lab:amend"]){assert.ok(flow.includes('may("'+right+'")'),right);assert.ok(pages.includes('may("'+right+'")'),right);}
 assert.match(pages,/may\("lab:critical_sweep"\)&&<button/);
 assert.match(flow,/mayOrder&&order\.status==="REQUESTED"&&<CancelOrder/);
 assert.match(frame,/r\.status===403&&r\.error==="permission_denied"\)\|\|!refuse/);
});

test("the report reads the critical calls of its own order",()=>{
 assert.match(read("./drawn/LabFlow.tsx"),/"orders\/"\+s\(order\.orderId\)\+"\/critical"/);
});

test("an everyday refusal is said in words in both languages, never as a support code",()=>{
 const blocks=[...read("./lab-text.ts").replace(/\r\n/g,"\n").matchAll(/^ errors:\{([\s\S]*?)\} as Record<string,string>/gm)].map(m=>[...m[1].matchAll(/(?:^|[,\n]) *([a-z_]+):"/g)].map(x=>x[1]).sort());
 assert.equal(blocks.length,2,"English and French");
 assert.deepEqual(blocks[0],blocks[1]);
 for(const code of ["invalid_observed_time","separation_of_duties","verifier_not_qualified","result_already_entered","already_decided","result_state","order_state","specimen_state","results_incomplete","report_already_exists","notification_closed","not_recipient","patient_merged","qc_failed","analyzer_or_method_required"])
  assert.ok(blocks[0].includes(code),code);
});

test("a refused time opens the folded time field, and a panel that waits for somebody else still says what was refused",()=>{
 const flow=read("./drawn/LabFlow.tsx"),waiting=flow.slice(flow.indexOf("function Waiting("),flow.indexOf("function CollectionNote("));
 assert.match(flow,/refusedFor\(problem,t\.errors\.invalid_collection_time\)/);
 assert.match(flow,/refusedFor\(problem,t\.errors\.invalid_observed_time\)/);
 assert.equal(flow.split("refusedFor(problem,t.errors.analyzer_or_method_required)").length,3,"the entry and the correction both open the method");
 assert.match(waiting,/<Problem text=\{problem\}\/>/,"the second value refused after the first was saved");
 assert.match(waiting,/r\.status==="ENTERED"&&isCriticalValue\(r\)/,"the alerted nurse reads the value here");
});

test("a form the service would refuse is not offered to a doctor or nurse; the doctor may still cancel before the sample is taken",()=>{
 const flow=read("./drawn/LabFlow.tsx");
 for(const step of ["accept","collect","receive"])assert.match(flow,new RegExp('case "'+step+'":return may\\("lab:specimen"\\)\\?<'),step);
 assert.match(flow,/case "enter":return !may\("lab:result_enter"\)\?wait\(/);
 assert.match(flow,/const mayEnter=[^\n]*step\)&&may\("lab:result_enter"\)\|\|[^\n]*&&may\("lab:result_enter"\);/);
 assert.match(flow,/case "collect":[^\n]*\{mayOrder&&<><CloseSample order=\{order\}\/><CancelOrder order=\{order\}\/><\/>\}/);
});

test("the print preview opened from a step keeps its own keys; a box inside a dialog still holds Tab",async()=>{
 const src=read("./drawn/use-keep-focus.ts"),line=src.split("\n").find(l=>l.startsWith("export const inDialogInFront="));
 const inFront=new Function("return "+line.replace("export const inDialogInFront=","").replace("(at:Element|null,box:Element|null):boolean","(at,box)").replace(/;\s*$/,""))();
 const box={},preview={contains:()=>false},around={contains:x=>x===box},at=d=>({closest:q=>q==="dialog[open]"?d:null});
 assert.equal(inFront(at(preview),box),true);assert.equal(inFront(at(around),box),false);assert.equal(inFront(at(null),box),false);assert.equal(inFront(null,box),false);
 assert.match(src,/now\.current\.paused\|\|inDialogInFront\(document\.activeElement,box\.current\)\)return;/);
});

test("the result report is printed only once its call records and tests were read",()=>{
 const report=read("./drawn/LabFlow.tsx").split("function Report(")[1];
 assert.match(report,/Promise\.allSettled\(\[calls,named\]\)\.then\(\(\)=>\{if\(live\)setPaperRead\(true\);\}\)/);
 assert.match(report,/off=\{!!who\?\.loading\|\|!paperRead\} onClick=\{print\}/);
});
