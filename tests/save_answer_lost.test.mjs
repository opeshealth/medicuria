// A proxy stops waiting before the service has answered: the save may be done. The page then never says "Not saved", and the next press is the same command.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {registerHooks} from "node:module";
// The browser clients name their neighbours without an ending; Node wants the file.
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(name.startsWith("."))return next(name+".ts",context);throw e;}}});
const web=new URL("../apps/web/",import.meta.url),read=p=>readFileSync(new URL(p,web),"utf8");
const {answerCode,sameCommand}=await import("../apps/web/lib/answer-lost.ts");
const {serverMessage,refusedMessage,refusedWith}=await import("../apps/web/lib/clinical/server-message.ts");
const UUID=/^[0-9a-f-]{36}$/;
let answers=[],sent=[];
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
globalThis.document={cookie:"__Host-synq_ops_csrf=one"};
globalThis.fetch=async(url,init)=>{
 sent.push({url,key:init.headers["Idempotency-Key"],body:init.body===undefined?null:JSON.parse(init.body)});
 const a=answers.shift();if(a==="cut")throw new TypeError("Failed to fetch");
 return a==="html"?new Response("<html>",{status:200}):Response.json(a.body,{status:a.status});
};
const late=name=>({status:503,body:{error:name+"_unavailable"}}),ok={status:201,body:{id:"x"}};
const start=(...list)=>{answers=list;sent=[];};

test("a lost answer has its own words in both languages, never after \"Not saved\"",()=>{
 assert.equal(serverMessage("lab_answer_lost","en"),"We do not know yet whether it was saved. Press again: it will not be recorded twice.");
 assert.match(serverMessage("lab_answer_lost","fr"),/^Nous ne savons pas encore.*deux fois\.$/);
 assert.doesNotMatch(refusedMessage("Not saved. ","beds_answer_lost","en"),/Not saved/);
 assert.equal(refusedWith("Not saved. ","x_answer_lost","Words"),"Words");
 assert.match(refusedMessage("Not saved. ","forbidden","en"),/^Not saved\. /);
});
test("only a save that was sent becomes a lost answer",()=>{
 for(const code of ["lab_unavailable","lab_upstream_unavailable","lab_protocol_error","response_too_large","invalid_response"])assert.equal(answerCode("lab","POST","orders",code),"lab_answer_lost",code);
 assert.equal(answerCode("lab","GET","orders","lab_unavailable"),"lab_unavailable");
 assert.equal(answerCode("registry","POST","search","registry_unavailable"),"registry_unavailable");
 for(const code of ["module_not_authorized","cell_not_integrated","service_token_unavailable","permission_denied","interaction_content_unavailable","offline"])assert.equal(answerCode("lab","POST","orders",code),code);
});
test("laboratory and other clinical pages: the second press repeats the lost command, also with a new id from the form",async()=>{
 const {bff}=await import("../apps/web/lib/clinical-bff.ts");
 for(const lost of [late("lab"),"cut","html"]){
  start(lost,ok,ok);
  const press=()=>{const id=crypto.randomUUID();return bff("lab","POST","orders/1/collect",{body:{commandId:id,tube:"A"},idempotencyKey:id});};
  const first=await press();assert.equal(first.ok,false);assert.equal(first.error,"lab_answer_lost");
  assert.equal((await press()).ok,true);await press();
  assert.match(sent[0].key,UUID);assert.deepEqual([sent[1].key,sent[1].body],[sent[0].key,sent[0].body]);
  assert.notEqual(sent[2].key,sent[0].key,"after a real answer the same words are a new act");
 }
 start(late("beds"),ok);await bff("beds","POST","ward",{body:{name:"A"}});await bff("beds","POST","ward",{body:{name:"B"}});
 assert.notEqual(sent[1].key,sent[0].key,"other words are another command");
});
test("another session, and a much later act, never repeat the lost command",()=>{
 const one=sameCommand("beds","POST","rounds/1",{pulse:80},"k1",()=>0);one.settle("beds_answer_lost");
 assert.equal(sameCommand("beds","POST","rounds/1",{pulse:80},"k2",()=>60_000).command.key,"k1");
 assert.equal(sameCommand("beds","POST","rounds/1",{pulse:80},"k2",()=>3_600_000).command.key,"k2");
 document.cookie="__Host-synq_ops_csrf=two";
 assert.equal(sameCommand("beds","POST","rounds/1",{pulse:80},"k3",()=>60_000).command.key,"k3");
 document.cookie="__Host-synq_ops_csrf=one";
});
test("nursing, imaging, maternity and the hospital services do the same",async()=>{
 const {nursingCall}=await import("../apps/web/lib/nursing/client.ts"),{imaging}=await import("../apps/web/lib/imaging/client.ts");
 const {maternity,refusal}=await import("../apps/web/lib/maternity/client.ts"),{call}=await import("../apps/web/lib/facility-configuration/api.ts");
 const id=()=>crypto.randomUUID();
 const ways={nursing:()=>nursingCall("POST","tasks",{commandId:id(),what:"a"}),imaging:()=>imaging("POST","requests",{commandId:id(),what:"a"}),maternity:()=>maternity("POST","births/1/care",{body:{care:"BCG"},commandId:id()}),
  operations:()=>call("M22/loans/1/close",{method:"POST",body:{commandId:id()}}).then(()=>({ok:true}),e=>({ok:false,error:e.message,status:e.status}))};
 for(const [name,press] of Object.entries(ways)){
  start(late(name),ok);const first=await press();assert.equal(first.error,name+"_answer_lost");assert.equal((await press()).ok,true,name);
  assert.match(sent[0].body.commandId,UUID);assert.equal(sent[1].body.commandId,sent[0].body.commandId,name);
  if(name==="maternity")assert.doesNotMatch(refusal("en",first),/Nothing was saved/);
 }
 start("cut");await assert.rejects(call("M22/loans"),TypeError,"a read is not a save");
});
test("the office services say it in their own words, and a read keeps its code",async()=>{
 const hr=await import("../apps/web/lib/hr/client.ts"),words=await import("../apps/web/lib/hr/i18n.ts"),bill=await import("../apps/web/lib/billing-and-cashier/client.ts"),{insuranceRefusal}=await import("../apps/web/lib/insurance/settings.ts");
 for(const [name,call] of [["hr",hr.call],["billing",bill.call]]){
  start(late(name),ok,late(name));const first=await call("POST","things",{body:{a:1}});assert.equal(first.code,name+"_answer_lost");await call("POST","things",{body:{a:1}});
  assert.equal(sent[1].key,sent[0].key,name);assert.equal((await call("GET","things")).code,name+"_unavailable");
 }
 assert.equal(words.errorKey("hr_answer_lost"),"err.hr_answer_lost");assert.match(insuranceRefusal("insurance_answer_lost","fr"),/deux fois/);
});
test("every proxy says that no answer came with a code the clients recognise",()=>{
 const root=new URL("app/api/",web);
 for(const f of readdirSync(root,{recursive:true}).map(String).filter(f=>/[\\/]proxy[\\/].*route\.ts$/.test(f))){
  const s=readFileSync(new URL(f.replaceAll("\\","/").split("/").map(encodeURIComponent).join("/"),root),"utf8");
  if(!/AbortSignal\.timeout/.test(s))continue;
  assert.match(s,/catch\s*\{\s*return (?:fail|send|error)\("\w+_unavailable",\s*503\)/,f);
 }
});
test("the laboratory forms and the other pages put nothing before the lost answer",()=>{
 assert.match(read("components/lab/drawn/LabDrawnFrame.tsx"),/lastLost\.current\?answerLostText\(lang\):t\.notSaved/);
 for(const f of ["LabAnalyserSendout","LabQualityEquipment","LabTeamSettings"])assert.doesNotMatch(read("components/lab/drawn/"+f+".tsx"),/setErr\(lt\.notSaved\)/,f);
 for(const f of ["beds/BedBoard","registry/RegistrationForm","nursing/NurseTaskPanel","imaging/ImagingWorkbench","scheduling/SchedulingWorkbench"])
  assert.ok(!/t\.(?:refused|denied|error)\+(?:serverMessage|refusal)\(r\.error/.test(read("components/"+f+".tsx")),f);
});
