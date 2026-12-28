// A save whose answer was lost, in the offices: buying, stores, maintenance, leave, pay, access, audit and partners. The page never says "Nothing was saved", an
// unchanged second press is the first command, and a changed one is a new command (tests/save_answer_lost.test.mjs holds the shared rule).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(name.startsWith("."))return next(name+".ts",context);throw e;}}});
const web=new URL("../apps/web/",import.meta.url),read=p=>readFileSync(new URL(p,web),"utf8").replaceAll("\r\n","\n");
const {operationsRefusal,operationsRefusalText}=await import("../apps/web/lib/operations/refusals.mjs");
const {answerLostText,unlessLost}=await import("../apps/web/lib/clinical/server-message.ts");
let answers=[],sent=[];
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
globalThis.document={cookie:"__Host-synq_ops_csrf=one"};
globalThis.fetch=async(url,init)=>{
 sent.push({url,key:init.headers["Idempotency-Key"],body:init.body===undefined?null:JSON.parse(init.body)});
 const a=answers.shift();if(a==="cut")throw new TypeError("Failed to fetch");if(a==="unreadable")return new Response("<html>",{status:200});return Response.json(a.body,{status:a.status});
};
const start=(...list)=>{answers=list;sent=[];},ok={status:200,body:{id:"x"}},late=code=>({status:503,body:{error:code}});

test("the operations words never say that nothing was saved after a lost answer",()=>{
 for(const lang of ["en","fr"]){
  assert.equal(operationsRefusalText("operations_answer_lost",lang),answerLostText(lang));
  assert.equal(operationsRefusal("settings_answer_lost",lang),answerLostText(lang));
  assert.equal(unlessLost("hr_answer_lost",lang,"Not sent"),answerLostText(lang));
  assert.equal(unlessLost("stale_version",lang,"Not sent"),"Not sent");
 }
 assert.match(operationsRefusalText("some_refusal","en"),/Nothing was saved/);
});
test("the stock request words too",async()=>{
 const {refusalText}=await import("../apps/web/lib/stock-requests/labels.ts");
 assert.equal(refusalText("en","operations_answer_lost"),answerLostText("en"));assert.equal(refusalText("fr","operations_answer_lost"),answerLostText("fr"));
 assert.match(refusalText("en","odd_code"),/^Refused by the server/);
});
test("access, audit and partner saves: honest code, same key again, new key when the content changed",async()=>{
 const access=(await import("../apps/web/lib/identity-and-access/client.ts")).call,audit=(await import("../apps/web/lib/audit/client.ts")).call,partner=(await import("../apps/web/lib/integrations/client.ts")).api;
 const ways={identity:[access,"identity_unavailable"],audit:[audit,"audit_upstream_unavailable"],integrations:[partner,"integrations_unavailable"]};
 for(const [name,[call,down]] of Object.entries(ways))for(const lost of [late(down),"cut","unreadable"]){
  start(lost,ok,ok);const body={a:name+JSON.stringify(lost)};
  const first=await call("POST","things",{body});assert.equal(first.code??first.error,name+"_answer_lost",name+" "+JSON.stringify(lost));
  assert.equal((await call("POST","things",{body})).ok,true);assert.equal(sent[1].key,sent[0].key,name);
  await call("POST","things",{body:{a:"other"+Math.random()}});assert.notEqual(sent[2].key,sent[0].key,name);
  start(lost);const readOnly=await call("GET","things");assert.doesNotMatch(readOnly.code??readOnly.error??"",/answer_lost/,"a read saved nothing");
 }
 start({status:403,body:{error:"authority_denied"}});assert.equal((await access("POST","things",{body:{b:1}})).code,"authority_denied");
 start({status:503,body:{error:"pin_check_unavailable"}});assert.equal((await access("POST","things",{body:{b:2}})).code,"pin_check_unavailable","nothing was opened: that stays true");
});
test("a file of a pay record is attached once",async()=>{
 const {attachPayFile}=await import("../apps/web/lib/hr/pay-attachments.ts"),file=(text)=>new File([text],"a.pdf",{type:"application/pdf"});
 for(const lost of [late("hr_unavailable"),"cut"]){
  start(lost,ok,ok);const text="one"+JSON.stringify(lost);
  assert.equal((await attachPayFile("advances","r1",file(text),{note:"n"})).code,"hr_answer_lost");
  assert.equal((await attachPayFile("advances","r1",file(text),{note:"n"})).ok,true);assert.equal(sent[1].key,sent[0].key);
  await attachPayFile("advances","r1",file("two"),{note:"n"});assert.notEqual(sent[2].key,sent[0].key);
 }
 start({status:422,body:{error:"attachment_too_large"}});const r=await attachPayFile("advances","r1",file("big"));assert.deepEqual([r.code,r.kind],["attachment_too_large","invalid"]);
});
/** The page's own call, run as the page runs it. */
async function callOf(file,name){
 const src=read(file),at=src.indexOf(`async function ${name}<T>`),{stripTypeScriptTypes}=await import("node:module"),{answerCode,sameCommand}=await import("../apps/web/lib/answer-lost.ts");
 const code=stripTypeScriptTypes(src.slice(at,src.indexOf("\n}\n",at)+2));
 return new Function("endpoint","csrf","RESP_INVALID","answerCode","sameCommand",code+";return "+name)("/api/operations/proxy/",()=>"t","Response unavailable or invalid.",answerCode,sameCommand);
}
test("buying, equipment and stores: the second press is the first command, also with a new command id",async()=>{
 for(const [file,name] of [["components/OperationsWorkbench.tsx","call"],["components/StoresControlPanel.tsx","rawCall"]]){
  const call=await callOf(file,name),press=(id,qty)=>call("M21/x/"+name,{method:"POST",body:{commandId:id,qty}});
  for(const lost of [late("operations_upstream_unavailable"),"cut","unreadable"]){
   start(lost,ok,ok);const qty=JSON.stringify(lost);
   await assert.rejects(press("a",qty),e=>e.message==="operations_answer_lost"&&!(e.status>=400&&e.status<500));
   await press("b",qty);assert.equal(sent[1].body.commandId,"a",file);
   await press("c",qty+"more");assert.equal(sent[2].body.commandId,"c",file);
  }
  start({status:409,body:{error:"stale_version"}});await assert.rejects(press("d",1),e=>e.message==="stale_version"&&e.status===409);
  start("unreadable");await assert.rejects(call("M21/items"),e=>e.message==="Response unavailable or invalid.");
 }
});
test("the pages put no 'not saved' before a lost answer",()=>{
 for(const [file,words] of Object.entries({
  "components/StoresControlPanel.tsx":/unlessLost\([^\n]*stores\.notCompleted/,"components/ProcurementPanel.tsx":/unlessLost\([^\n]*common\.notCompleted/,"components/ProcurementExtPanel.tsx":/unlessLost\([^\n]*common\.notCompleted/,
  "components/maintenance/AssetDetailScreens.tsx":/unlessLost\([^\n]*asset\.notCompleted/,"components/hr/MyLeave.tsx":/unlessLost\(r\.code,lang,t\.notCancelled\)/,"components/hr/pay/RoleChoice.tsx":/unlessLost\(r\.code,lang,w\.failed\)/,
  "components/hr/pay/Attachments.tsx":/key\.current=newKey\(\);setFile/,"components/stock-office/StockFinancePosting.tsx":/unlessLost\(code/,"components/audit/AuditWorkbench.tsx":/unlessLost\(codeValue/,
  "components/integrations/IntegrationWorkbench.tsx":/refusedWith\(t\.error/,"components/identity-and-access/AccessFrame.tsx":/unlessLost\(code,lang,TEXT\[lang\]\.refused\)/,
  "components/stock-office/StockDrawnPages.tsx":/receive_close_unknown/}))assert.match(read(file),words,file);
 for(const file of ["components/maintenance/MaintenancePlans.tsx","components/maintenance/MaintenancePolicyForm.tsx","components/operations/SettingProposals.tsx","components/hospital-areas/HospitalAreasEditor.tsx"])
  assert.match(read(file),/await sendSave/,file);
});
test("a request for credit keeps its first end, and a step keeps its id, until the service answers",()=>{
 assert.match(read("components/billing-and-cashier/cx/CashierDesk.tsx"),/coverAsked\.of\(intent,[^\n]+\n\s*coverAsked\.settle\(intent,res\.status\)/);
 for(const file of ["bindings/operations-calls.ts","bindings/with-steps.ts","record-trail.ts"])assert.match(read("lib/identity-and-access/admin-it/"+file),/unavailable\|answer_lost\|\^5/,file);
});
