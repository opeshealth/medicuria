// Called by TriageSyntheticFlowPgIntegrationTest with synthetic session grants and a private real Java HTTP server.
// Only the trusted HTTPS origin is mapped to a loopback socket. All upstream replies, including facility context, come from real handlers.
import assert from "node:assert/strict";
import {randomBytes,randomUUID} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {readTriageWorklist} from "../apps/web/lib/clinical-cell.mjs";
import {writeEmergencyIntake} from "../apps/web/lib/triage-emergency-intake.mjs";
import {writeTriageCommand,readQueueAnnotations,readActiveAcuityLabels} from "../apps/web/lib/triage-connected.mjs";

const [phase,loopback,tenantId,facilityId,nurse,receiver,station,nurseToken,receiverToken,patientId,caseId]=process.argv.slice(2);
assert.equal(new URL(loopback).hostname,"127.0.0.1");
const clinical="https://clinical.examplehospital.cm",web="https://staff.examplehospital.cm";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:clinical,MEDICURIA_WEB_PUBLIC_ORIGIN:web};
const csrf=randomBytes(24).toString("hex");
function cookie(actorId,bearer,capabilities){
 const now=Date.now();
 const value=sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId,tenantId,facilityId,bearer,issuedAt:now-1000,expiresAt:now+300000,capabilities},{env,now});
 return STAFF_COOKIE+"="+value+"; __Host-synq_ops_csrf="+csrf;
}
const sender=cookie(nurse,nurseToken,["patient:register","triage:intake","triage:emergency-intake","triage:queue","triage:assess","triage:sign","triage:prioritize","triage:handover","triage:read","patient:view"]);
const receiving=cookie(receiver,receiverToken,["triage:receive","triage:read","patient:view"]);
const options={env,fetcher:async(url,init)=>{
 const u=new URL(url);assert.equal(u.origin,clinical);
 const local=loopback+u.pathname+u.search;
 const r=await fetch(local,init);assert.equal(r.url,local);assert.equal(r.redirected,false);
 return new Response(r.body,{status:r.status,headers:r.headers});
}};
function request(staff,body){
 const headers={cookie:staff,origin:web,"x-synq-ops-csrf":csrf,"content-type":"application/json"};
 return new Request(web+"/api/clinical/triage/test",body?{method:"POST",headers,body:JSON.stringify(body)}:{headers});
}
async function accepted(response){
 const r=await response;const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));return body;
}
async function browserIntake(){
 const {withIntakeBrowser}=await import("./m03_intake_browser_harness.mjs");
 const receipts=[],commands=[];
 let origin;
 return withIntakeBrowser(async app=>{
  origin=app.origin;
  const context=await app.browser.newContext();
  const page=await context.newPage();page.setDefaultTimeout(8000);
  await page.goto(origin+"/api/synthetic-test-session");
  await page.goto(origin+"/intake");
  await page.locator('button[type="submit"]').click();
  await page.getByRole("status").filter({hasText:"unconfirmed"}).waitFor().catch(async error=>{
   throw Error("First arrival state: requests="+commands.length+", receipts="+receipts.length+", notices="+await page.locator("[role=status],[role=alert]").allTextContents(),{cause:error});
  });
  await page.getByRole("button",{name:"Retry the original registration"}).click();
  const link=page.getByRole("link",{name:"Start triage assessment"});
  await link.waitFor();
  assert.equal(receipts.length,2);assert.equal(receipts[0].replay,false);assert.equal(receipts[1].replay,true);
  assert.equal(receipts[0].patientId,receipts[1].patientId);assert.equal(receipts[0].caseId,receipts[1].caseId);
  assert.equal(commands[0],commands[1]);const target=new URL(await link.getAttribute("href"),origin);
  assert.equal(target.searchParams.get("case"),receipts[0].caseId);assert.equal(target.searchParams.get("patient"),receipts[0].patientId);
  await context.close();return receipts[0];
 },async (req,res)=>{
  if(req.url==="/api/synthetic-test-session"){
   const flags="; Path=/; Secure; SameSite=Strict";
   res.setHeader("Set-Cookie",[sender.split(";")[0]+flags+"; HttpOnly","__Host-synq_ops_csrf="+csrf+flags]);res.end("Synthetic session");return;
  }
  if(req.url!=="/api/clinical/triage/emergency-intake"||req.method!=="POST"){res.writeHead(404);res.end();return;}
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const body=Buffer.concat(chunks).toString("utf8");commands.push(body);
  const response=await writeEmergencyIntake(new Request(origin+req.url,{method:req.method,headers:req.headers,body}),{...options,env:{...env,MEDICURIA_WEB_PUBLIC_ORIGIN:origin}});
  const json=await response.json();
  if(response.status!==200)console.error("browser intake refusal",response.status,json.code,"hasSession",Boolean(req.headers.cookie?.includes(STAFF_COOKIE+"=")),"hasCSRF",Boolean(req.headers["x-synq-ops-csrf"]));
  if(response.status===200){receipts.push(json);if(receipts.length===1){
    // Interrupt an already-started success body, after commit. Browsers may transparently retry if the TCP socket is closed before headers.
    res.writeHead(200,{"Content-Type":"application/json","Content-Length":512});res.write("{");
    await new Promise(resolve=>setTimeout(resolve,30));res.destroy();return;
   }}
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(JSON.stringify(json));
 });
}
if(phase==="intake"&&process.env.MEDICURIA_TRIAGE_BRIDGE_BROWSER==="1"){
 console.log(JSON.stringify(await browserIntake()));
}else if(phase==="intake"){
 const body={commandId:randomUUID(),arrivalMode:"WALK_IN",birthInformation:"UNKNOWN",language:"en"};
 const first=await accepted(writeEmergencyIntake(request(sender,body),options));
 const replay=await accepted(writeEmergencyIntake(request(sender,body),options));
 assert.equal(first.replay,false);assert.equal(replay.replay,true);
 assert.equal(replay.patientId,first.patientId);assert.equal(replay.caseId,first.caseId);assert.equal(first.facilityId,facilityId);
 console.log(JSON.stringify(first));
}else{
 assert.equal(phase,"handover");
 let revision=1;
 async function command(staff,screen,action,fields={}){
  const result=await accepted(writeTriageCommand(request(staff,{screen,action,expectedRevision:revision,commandId:randomUUID(),...fields}),patientId,caseId,options));
  assert.equal(result.revision,revision+1);revision=result.revision;
 }
 const policy=await accepted(readActiveAcuityLabels(request(sender),options));
 assert.equal(policy.active.labels[0].code,"SYN-A");
 await command(sender,"M03-S01","QUEUE_ENQUEUE",{reference:station});
 await command(sender,"M03-S01","QUEUE_CALL");
 await command(sender,"M03-S03","ASSESSMENT_BEGIN");
 await command(sender,"M03-S03","OBSERVATION_RECORD",{observation:{id:randomUUID(),code:"synthetic-observation",value:"1",unit:"test-unit",takenAt:new Date().toISOString()}});
 await command(sender,"M03-S03","ASSESSMENT_NARRATIVE",{text:"Synthetic integration assessment"});
 await command(sender,"M03-S03","ASSESSMENT_ATTEST");
 await command(sender,"M03-S03","CLINICIAN_PRIORITY_SET",{text:policy.active.labels[0].code});
 await command(sender,"M03-S05","CLINICIAN_ASSIGNMENT",{reference:receiver});
 await command(sender,"M03-S05","HANDOVER_DESTINATION",{text:"Synthetic receiving team"});
 await command(sender,"M03-S05","HANDOVER_REQUEST");
 const worklist=()=>accepted(readTriageWorklist(request(receiving,{view:"PENDING_HANDOVERS",caseIds:[caseId]}),patientId,options));
 const pending=await worklist();assert.deepEqual(pending.cases.map(c=>[c.caseId,c.assignee,c.revision]),[[caseId,receiver,revision]]);
 const annotations=await accepted(readQueueAnnotations(request(receiving,{caseIds:[caseId]}),patientId,options));
 assert.equal(annotations.cases[0].priority.code,"SYN-A");
 await command(sender,"M03-S05","HANDOVER_NOTE",{text:"Synthetic receiving handover note"});
 await command(receiving,"M03-S05","HANDOVER_ACCEPT");
 await command(receiving,"M03-S05","RECEIVER_ACKNOWLEDGEMENT");
 assert.deepEqual((await worklist()).cases,[]);
 console.log(JSON.stringify({caseId,revision}));
}
