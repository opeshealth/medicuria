// Mounts the real triage assessment screen and triage queue (with their real style sheets) in a browser, in front of a synthetic hospital
// served by this process, and runs the nurse's "sign and send to the doctor" cases against it. Synthetic data only.
// The browser is driven through a two-method page ({goto, evaluate}), so the cases do not depend on one browser driver.
// PostgreSQL, permissions and the payment rule are proven by the clinical-core integration tests, not here.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const PATIENT="22222222-2222-4222-8222-222222222222",CASE="55555555-5555-4555-8555-555555555555",ROOM1="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",ROOM2="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const NAME="Awa Synthetic",DIGEST="a".repeat(64);
const point=(pointId,nameEn,nameFr,active=true)=>({pointId,code:nameEn.toUpperCase().replace(/[^A-Z0-9]+/g,"_"),nameEn,nameFr,department:"",active,revision:1,mine:false,qrToken:null,staff:[{staffId:"dddddddd-dddd-4ddd-8ddd-dddddddddddd",role:"DOCTOR",displayName:"Synthetic Doctor One"}]});
const ONE=[point(ROOM1,"Outpatient room 1","Salle de consultation 1")];
const TWO=[...ONE,point(ROOM2,"Outpatient room 2","Salle de consultation 2")];

/** Builds the page once. Returns {serve(api) -> {origin, close}, dispose}. */
export async function buildSignAndSendPage(){
 const {webpack}=require("next/dist/compiled/webpack/webpack");
 const temp=await mkdtemp(path.join(tmpdir(),"m03-sign-and-send-"));
 const loader=path.join(temp,"tsx.cjs"),css=path.join(temp,"css.cjs"),entry=path.join(temp,"entry.jsx");
 await writeFile(loader,`const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(text){return ts.transpileModule(text,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText}`);
 // The real style sheets, so that width and reachability are measured on the real layout. A module's class names get a per-file prefix.
 await writeFile(css,`const fs=require("fs"),path=require("path");let n=0;
module.exports=function(text){
 const file=this.resourcePath;
 const inline=(source,from)=>source.replace(/@import\\s+"([^"]+)";/g,(m,rel)=>{const p=path.resolve(path.dirname(from),rel);return inline(fs.readFileSync(p,"utf8"),p);});
 let sheet=inline(text,file);const names={};
 if(/\\.module\\.css$/.test(file)){const prefix="m"+(++n)+"_";sheet=sheet.replace(/(?<![0-9-])\\.([A-Za-z_][A-Za-z0-9_-]*)/g,(m,name)=>{names[name]=prefix+name;return "."+prefix+name;});}
 return "const s=document.createElement('style');s.textContent="+JSON.stringify(sheet)+";document.head.appendChild(s);export default "+JSON.stringify(names)+";";
};`);
 const web=p=>JSON.stringify(path.join(root,"apps/web",p));
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";
 import ${web("app/globals.css")};
 import {TriageAssessmentWorkspace} from ${web("components/triage/TriageAssessmentWorkspace.tsx")};
 import {NurseTriage} from ${web("components/nursing/NurseTriage.tsx")};
 import Queue from ${web("app/workforce/clinical/TriageQueueWorkspace.tsx")};
 createRoot(document.getElementById("root")).render(React.createElement(location.pathname.startsWith("/drawn")?NurseTriage:location.pathname.startsWith("/queue")?Queue:TriageAssessmentWorkspace));`);
 const compiler=webpack({mode:"development",devtool:false,entry,output:{path:temp,filename:"page.js"},
  plugins:[new webpack.ProvidePlugin({process:require.resolve("next/dist/compiled/process/browser")})],
  module:{rules:[{test:/\.tsx?$/,use:loader},{test:/\.css$/,use:css}]},
  // Packages are taken from the repository's node_modules, then from wherever this process finds Next.js (a worktree may link elsewhere).
  resolve:{extensions:[".tsx",".ts",".mjs",".js",".json"],modules:[path.join(root,"node_modules"),path.dirname(path.dirname(require.resolve("next/package.json"))),"node_modules"]}});
 try{
  await new Promise((resolve,reject)=>compiler.run((error,stats)=>compiler.close(()=>{
   if(error||stats?.hasErrors())reject(error||new Error(stats.toString({all:false,errors:true})));else resolve();
  })));
 }catch(error){await rm(temp,{recursive:true,force:true});throw error;}
 const script=await readFile(path.join(temp,"page.js"));
 return {
  async serve(api){
   const server=createServer((req,res)=>{
    // One request per connection: a browser silently repeats a request whose reused connection was reset, which would hide the screen's own retry.
    res.setHeader("Connection","close");
    if(req.url.startsWith("/api/")){Promise.resolve(api(req,res)).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end();});return;}
    if(req.url==="/page.js"){res.writeHead(200,{"Content-Type":"application/javascript; charset=utf-8"});res.end(script);return;}
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
    res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/page.js"></script></body></html>');
   });
   await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
   return {origin:"http://127.0.0.1:"+server.address().port,close:()=>new Promise(resolve=>{server.closeAllConnections?.();server.close(resolve);})};
  },
  dispose:()=>rm(temp,{recursive:true,force:true})
 };
}

/**
 * One patient being assessed, as the web BFF would answer for her. `sign(body,attempt)` answers a signing request: a status and body,
 * or "drop" (the request is recorded but its reply never arrives). `send(body)` answers "send to a consultation point".
 * `held` is a handoff kept back ({pointId,waitingReason}); `handoffRead` false makes the handoff read unavailable and `queueRead` false the
 * doctors' queues; `record` "unreadable" makes the saved assessment unreadable; `saved` is what is already on the record.
 */
export function syntheticHospital({points=ONE,arrivals=[],canSend=true,sign,send,queuedAt=null,stage="ASSESSING",held=null,handoffRead=true,queueRead=true,record="live",saved=null,safetyHold=false,ticket="WAITING",arrivedAt="2026-12-12T08:15:00Z",policy=false}={}){
 const state={escalated:false,declined:[],stage,revision:7,queuedAt,held,narrative:saved?.narrative??null,observations:[...(saved?.observations??[])],signs:[],sends:[],commands:[],reads:{handoff:0,assessment:0}};
 const row=()=>({patientId:PATIENT,caseId:CASE,stage:state.stage,revision:state.revision,station:null,assignee:null,arrivedAt,paused:false,safetyHold,manualEscalation:state.escalated,
  emergency:false,firstLook:"NO_EMERGENCY_SIGNS",paymentState:"PAID",paymentCheckedAt:"2026-12-12T08:20:00Z",paymentCleared:null,priorityCode:null,consultationPoint:null});
 const json=(res,status,body)=>{res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify(body));};
 const read=req=>new Promise(resolve=>{let text="";req.on("data",c=>text+=c);req.on("end",()=>resolve(text));});
 const open=["ARRIVED","WAITING","CALLED","ASSESSING"];
 async function api(req,res){
  const url=new URL(req.url,"http://x"),p=url.pathname;
  if(req.method==="GET"){
   if(p==="/api/clinical/triage/facility-queue"){
    const view=url.searchParams.get("view");
    const items=view==="FACILITY_QUEUE"?(open.includes(state.stage)?[row()]:[]):view==="AWAITING_PRIORITY"?(state.stage==="ASSESSED"?[row()]:[]):[];
    return json(res,200,{items,truncated:false,facilityId:"33333333-3333-4333-8333-333333333333",view,canSendToConsultation:canSend});
   }
   if(p==="/api/clinical/triage/consultation/points")return json(res,200,{canManage:false,points});
   if(p==="/api/clinical/triage/consultation/queue"){
    if(!queueRead)return json(res,503,{status:503,code:"queue_unavailable"});
    const at=url.searchParams.get("pointId"),where=points.find(x=>x.pointId===at);
    return json(res,200,{entries:state.queuedAt===at&&where?[{entryId:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",patientId:PATIENT,pointId:at,pointNameEn:where.nameEn,pointNameFr:where.nameFr,source:"TRIAGE",state:ticket,revision:1,triageCaseId:CASE,encounterId:null}]:[],assignedPoints:0,hidden:0,truncated:false});
   }
   // Where the signed case stands, as the service says it: a live ticket, a handoff kept back, or nothing.
   if(p==="/api/clinical/triage/"+PATIENT+"/"+CASE+"/handoff"){
    state.reads.handoff++;
    if(!handoffRead)return json(res,404,{status:404,code:"not_found"});
    return json(res,200,state.queuedAt?{handoff:{outcome:"QUEUED",pointId:state.queuedAt},ticketState:ticket}
     :state.held?{handoff:{outcome:"HELD",pointId:state.held.pointId,waitingReason:state.held.waitingReason},ticketState:null}:{handoff:{outcome:"NONE",pointId:null},ticketState:null});
   }
   // What is saved on the case, in the members the web service lets through.
   if(p==="/api/clinical/triage/"+PATIENT+"/"+CASE+"/assessment"){
    state.reads.assessment++;
    if(record==="unreadable")return json(res,503,{status:503,code:"assessment_unavailable"});
    return json(res,200,{caseId:CASE,patientId:PATIENT,stage:state.stage,revision:state.revision,signed:state.stage==="ASSESSED",arrivalReason:null,narrative:state.narrative,addenda:[],declinedMeasurements:state.declined,observations:state.observations});
   }
   if(p==="/api/clinical/triage/arrivals")return json(res,200,{serviceDay:"2026-12-12",arrivals,truncated:false,points:[],canRegister:false,canIdentify:false});
   // `policy`: the signed-in person may read the priority policy (none is set yet). Otherwise 404, "no right", and the card hides itself.
   if(policy&&p==="/api/clinical/triage/acuity-policy")return json(res,200,{active:null,versions:[]});
   if(p==="/api/registry/proxy/read/"+PATIENT)return json(res,200,{patientId:PATIENT,legalName:NAME,identityStatus:"VERIFIED",dateOfBirth:"1990-01-01",administrativeSex:"F"});
   return json(res,404,{status:404,code:"not_found"});
  }
  const text=await read(req);
  if(p==="/api/clinical/triage/commands/"+PATIENT+"/"+CASE){
   const body=JSON.parse(text);state.commands.push(text);
   if(body.action!=="ASSESSMENT_ATTEST"){
    if(body.action==="ASSESSMENT_NARRATIVE")state.narrative=body.text;
    if(body.action==="ESCALATION_RAISED")state.escalated=true;
    if(body.action==="MEASUREMENT_DECLINED")state.declined.push({code:body.text,reason:body.rationale});
    if(body.action==="OBSERVATION_SET")state.observations.push(...body.observations.map(o=>({...o,replaces:null,replacedBy:null})));
    state.revision++;return json(res,200,{revision:state.revision,eventDigest:DIGEST,replay:false});
   }
   state.signs.push(text);
   const answer=sign(body,state.signs.length,state);
   // Recorded, and then the reply is lost on the way back.
   if(answer==="drop"){state.stage="ASSESSED";res.destroy();return;}
   if(answer.status===200){
    state.stage="ASSESSED";const handoff=answer.body.handoff;
    if(handoff?.outcome==="QUEUED")state.queuedAt=handoff.pointId;
    if(handoff?.outcome==="HELD")state.held={pointId:handoff.pointId,waitingReason:handoff.waitingReason};
   }
   return json(res,answer.status,answer.body);
  }
  if(p==="/api/clinical/triage/consultation/queue"){
   state.sends.push(text);
   const answer=send(JSON.parse(text),state.sends.length,state);
   return json(res,answer.status,answer.body);
  }
  return json(res,404,{status:404,code:"not_found"});
 }
 return {api,state};
}

/** Helpers evaluated inside the page. Text is compared after collapsing white space. */
const IN_PAGE=`window.__t??={
 norm:s=>(s||"").replace(/\\s+/g," ").trim(),
 shown:e=>e.getClientRects().length>0,
 find(sel,text){return [...document.querySelectorAll(sel)].filter(this.shown).find(e=>this.norm(e.textContent)===text)||null;},
 has(text){return this.norm(document.body.innerText).includes(text);},
 reachable(e){e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  return r.width>0&&r.height>=32&&!!hit&&(hit===e||e.contains(hit))&&r.left>=0&&r.right<=window.innerWidth+0.5&&r.top>=0&&r.bottom<=window.innerHeight+0.5;},
 click(sel,text){const e=this.find(sel,text);if(!e)return "missing";if(e.disabled)return "disabled";if(!this.reachable(e))return "unreachable";e.click();return "ok";},
 type(id,value){const e=document.getElementById(id);if(!e)return "missing";Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value").set.call(e,value);e.dispatchEvent(new Event("input",{bubbles:true}));return "ok";},
 choose(id,value){const e=document.getElementById(id);if(!e)return "missing";Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(e,value);e.dispatchEvent(new Event("change",{bubbles:true}));return "ok";},
 filled(){return [...document.querySelectorAll("button,a")].filter(e=>this.shown(e)&&!e.closest("dialog")&&/(^|[ _-])(button-)?primary( |$)/.test(e.className)).map(e=>this.norm(e.textContent));},
 fits(){return document.documentElement.scrollWidth<=window.innerWidth;}
};`;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

/**
 * Runs every case. `openPage({width,height})` returns {goto(url), evaluate(expression), close()}; `evaluate` returns the JSON value of an
 * expression evaluated in the page. `log` receives one line per passed case.
 */
export async function runSignAndSendCases(openPage,{log=console.log,only=null}={}){
 const built=await buildSignAndSendPage();
 try{
  const visit=async(hospital,{lang,width,pathname="/"},run)=>{
   const served=await built.serve(hospital.api);
   const page=await openPage({width,height:900});
   const ask=expression=>page.evaluate(IN_PAGE+";("+expression+")");
   const until=async(expression,what)=>{for(let i=0;i<120;i++){if(await ask(expression))return;await wait(50);}throw new Error("timed out waiting for: "+what+" ["+lang+" "+width+"]\nThe page showed: "+await ask("__t.norm(document.body.innerText).slice(0,1500)"));};
   const sees=text=>until("__t.has("+JSON.stringify(text)+")","text “"+text+"”");
   // A button that waits for a read (the consultation points) is pressed once it is enabled.
   const press=async(selector,text)=>{await until("(e=>!!e&&!e.disabled)(__t.find("+JSON.stringify(selector)+","+JSON.stringify(text)+"))","button “"+text+"” ready");assert.equal(await ask("__t.click("+JSON.stringify(selector)+","+JSON.stringify(text)+")"),"ok",text+" can be reached and pressed ["+lang+" "+width+"]");};
   // The filled buttons settle once the reads behind them have answered.
   const filledIs=async(expected,message="the filled buttons")=>{let last;for(let i=0;i<120;i++){last=await ask("__t.filled()");if(JSON.stringify(last)===JSON.stringify(expected))return;await wait(50);}assert.deepEqual(last,expected,message+" ["+lang+" "+width+"]");};
   const fits=async when=>assert.equal(await ask("__t.fits()"),true,"no sideways scrolling "+when+" ["+lang+" "+width+"]");
   try{
    await page.goto(served.origin+pathname+"?"+new URLSearchParams({patient:PATIENT,case:CASE,lang}).toString());
    // Opens the screen again with no patient in the address, as a reload does once the old link has been tidied away.
    const reopen=()=>page.goto(served.origin+pathname+"?"+new URLSearchParams({lang}).toString());
    const refresh=async()=>{await ask("(setTimeout(()=>location.reload(),50),1)");await wait(1500);};
    const shot=name=>page.shot?.(name+"-"+lang+"-"+width)??Promise.resolve();
    await run({ask,until,sees,press,fits,filledIs,reopen,refresh,shot,state:hospital.state});
   }finally{await page.close();await served.close();}
  };
  const receipt=(handoff,replay=false)=>({status:200,body:{revision:8,eventDigest:DIGEST,replay,...(handoff?{handoff}:{})}});
  const T={
   en:{declHeading:"A measurement could not be taken",declRecord:"Record as not taken",declRefused:"The patient refused",declDone:"Recorded as not taken. The doctor sees it with the reason.",declMissing:"Choose the measurement and give the reason.",escButton:"Escalate now",escDone:"Escalated. The patient is marked urgent in every queue, and the priority can be set now.",escTitle:"Escalate this patient",signSend:"Sign and send to the doctor",sign:"Sign assessment",back:"Back to the triage queue",sendToDoctor:"Send to the doctor",retry:"Try again",room1:"Outpatient room 1",room2:"Outpatient room 2",
    queued:`Signed. ${NAME} is now waiting for Outpatient room 1.`,heldPayment:`Signed. ${NAME} will appear in Outpatient room 1's queue when payment is confirmed.`,
    heldVitals:`Signed. ${NAME} will appear in Outpatient room 1's queue once the triage record has been checked. Nothing more is needed from you.`,
    heldTriage:`Signed. ${NAME} will appear in Outpatient room 1's queue once the triage record has been read. Nothing more is needed from you.`,
    none:"Signed. Not sent to a doctor yet.",unknown:"Signed.",elsewhere:`Signed. ${NAME} already has a ticket at Outpatient room 2 and stays there.`,whereSent2:`${NAME} is waiting for Outpatient room 2.`,whereSent:`${NAME} is waiting for Outpatient room 1.`,whereNot:`${NAME} is not in a doctor's queue yet.`,
    lostSign:`The answer did not arrive, so it is not known yet whether the assessment for ${NAME} was signed. Try again: it is never signed or sent twice.`,
    needPoint:"Choose the consultation point to send the patient to.",pointClosed:"That consultation point is closed. Choose another.",
    staleGone:"This patient is no longer in your triage queue: someone else has signed or moved the record. Nothing was recorded from this screen.",
    inConsultation:"Already with the doctor.",alreadyConsulted:"This visit has already been seen by a doctor.",moved:`${NAME} was moved to Outpatient room 2.`,move:"Move to this point",
    resume:"Triage",triagedToday:"Triaged today (1)",room1:"Outpatient room 1",triageCard:"Sign and send to the doctor",waitingAt:"Waiting for the doctor at Outpatient room 1",cashier:"Waiting for payment at the cashier",outCashier:"Waiting for payment at the cashier.",noAction:"Nothing to do",
    signedOut:"1 patient with a signed assessment is not in a doctor's queue.",listNotInQueue:"Not in a doctor's queue",listUnsure:"Not in a doctor's queue: not sent, or waiting for payment",
    whereNotSure:`${NAME} is not in a doctor's queue: not sent yet, or waiting for payment.`,
    whereUnread:"Where the patient is could not be checked. Check again, or look at the signed assessments on the triage queue.",checkAgain:"Check again",
    save:"Save complaint and vital signs",saved:"Saved to the patient's triage record.",recHeading:"Recorded for this visit",recEmpty:"Nothing is recorded for this visit yet. Save the complaint and vital signs first.",
    recFailed:"What is recorded could not be read. This does not mean nothing is recorded.",holdSign:"This patient is on a safety hold. The assessment cannot be signed until the hold is cleared.",
    temp:n=>n+" °C",movedQueued:`${NAME} is now waiting for Outpatient room 1.`,filters:"More filters"},
   fr:{declHeading:"Une mesure n'a pas pu être prise",declRecord:"Enregistrer comme non prise",declRefused:"Le patient a refusé",declDone:"Enregistrée comme non prise. Le médecin la voit avec le motif.",declMissing:"Choisissez la mesure et indiquez le motif.",escButton:"Escalader maintenant",escDone:"Escalade enregistrée. Le patient est marqué urgent dans toutes les files et la priorité peut être définie maintenant.",escTitle:"Escalader ce patient",signSend:"Signer et envoyer au médecin",sign:"Signer l'évaluation",back:"Retour à la file de triage",sendToDoctor:"Envoyer au médecin",retry:"Réessayer",room1:"Salle de consultation 1",room2:"Salle de consultation 2",
    queued:`Signé. ${NAME} est maintenant en attente pour Salle de consultation 1.`,heldPayment:`Signé. ${NAME} apparaîtra dans la file de Salle de consultation 1 dès que le paiement sera confirmé.`,
    heldVitals:`Signé. ${NAME} apparaîtra dans la file de Salle de consultation 1 dès que le dossier de triage aura été vérifié. Vous n'avez rien d'autre à faire.`,
    heldTriage:`Signé. ${NAME} apparaîtra dans la file de Salle de consultation 1 dès que le dossier de triage aura été lu. Vous n'avez rien d'autre à faire.`,
    none:"Signé. Pas encore envoyé à un médecin.",unknown:"Signé.",elsewhere:`Signé. ${NAME} a déjà un ticket à Salle de consultation 2 et y reste.`,whereSent2:`${NAME} est en attente pour Salle de consultation 2.`,whereSent:`${NAME} est en attente pour Salle de consultation 1.`,whereNot:`${NAME} n'est pas encore dans la file d'un médecin.`,
    lostSign:`La réponse n'est pas arrivée : on ne sait pas encore si l'évaluation de ${NAME} a été signée. Réessayez : elle n'est jamais signée ni envoyée deux fois.`,
    needPoint:"Choisissez le point de consultation où envoyer le patient.",pointClosed:"Ce point de consultation est fermé. Choisissez-en un autre.",
    staleGone:"Ce patient n'est plus dans votre file de triage : quelqu'un d'autre a signé ou déplacé le dossier. Rien n'a été enregistré depuis cet écran.",
    inConsultation:"Déjà avec le médecin.",alreadyConsulted:"Cette visite a déjà été vue par un médecin.",moved:`${NAME} a été déplacé vers Salle de consultation 2.`,move:"Déplacer vers ce point",
    resume:"Trier",triagedToday:"Triés aujourd’hui (1)",room1:"Salle de consultation 1",triageCard:"Signer et envoyer au médecin",waitingAt:"En attente du médecin : Salle de consultation 1",cashier:"En attente de paiement à la caisse",outCashier:"En attente de paiement à la caisse.",noAction:"Rien à faire",
    signedOut:"1 patient dont l'évaluation est signée n'est dans la file d'aucun médecin.",listNotInQueue:"Dans la file d'aucun médecin",listUnsure:"Dans la file d'aucun médecin : pas envoyé, ou en attente de paiement",
    whereNotSure:`${NAME} n'est dans la file d'aucun médecin : pas encore envoyé, ou en attente de paiement.`,
    whereUnread:"L'emplacement du patient n'a pas pu être vérifié. Vérifiez de nouveau, ou consultez les évaluations signées dans la file de triage.",checkAgain:"Vérifier de nouveau",
    save:"Enregistrer le motif et les signes vitaux",saved:"Enregistré dans le dossier de triage du patient.",recHeading:"Enregistré pour cette visite",recEmpty:"Rien n'est encore enregistré pour cette visite. Enregistrez d'abord le motif et les signes vitaux.",
    recFailed:"Ce qui est enregistré n'a pas pu être lu. Cela ne signifie pas que rien n'est enregistré.",holdSign:"Ce patient fait l'objet d'un blocage de sécurité. L'évaluation ne peut pas être signée avant la levée du blocage.",
    temp:n=>n.replace(".",",")+" °C",movedQueued:`${NAME} est maintenant en attente pour Salle de consultation 1.`,filters:"Plus de filtres"}
  };
  const VIEWS=[{lang:"en",width:1280},{lang:"fr",width:375}];
  /** Presses the signing button and confirms in the dialog. */
  const signNow=async(c,label)=>{await c.press("#m03-s03-sign button",label);await c.press("dialog[open] button",label);};
  const cases={
   // A. One action, with the only open point already chosen. B. The answer in words, then one filled button back to the queue.
   async "signs and sends in one action and says where the patient is"(view,t){
    const outcomes=[["queued",{outcome:"QUEUED",pointId:ROOM1}],["heldPayment",{outcome:"HELD",pointId:ROOM1,waitingReason:"AWAITING_PAYMENT"}],["heldVitals",{outcome:"HELD",pointId:ROOM1,waitingReason:"AWAITING_VITALS"}],["heldTriage",{outcome:"HELD",pointId:ROOM1,waitingReason:"AWAITING_TRIAGE"}]];
    for(const [key,handoff] of outcomes){
     const hospital=syntheticHospital({sign:()=>receipt(handoff)});
     await visit(hospital,view,async c=>{
      await c.until("document.getElementById('m03-s03-send-point')?.value==="+JSON.stringify(ROOM1),"the only open point already chosen");
      assert.equal(await c.ask("__t.norm(document.getElementById('m03-s03-send-point').selectedOptions[0].textContent)"),t.room1);
      await c.filledIs([t.signSend],"one filled button before signing");
      await c.fits("before signing");
      await signNow(c,t.signSend);
      await c.sees(t[key]);
      // Green is kept for a patient who is in the doctor's queue; anything held is a warning, in words and with its own icon.
      assert.equal(await c.ask("document.querySelector('[data-m03-outcome]').getAttribute('data-tone')"),key==="queued"?"ok":"warning",key+": tone of the outcome");
      assert.equal(await c.ask("document.querySelector('[data-m03-outcome]').tagName"),"SECTION");
      if(key==="heldPayment")await c.sees(t.outCashier);
      await c.filledIs([t.back],"one filled button after signing: back to the queue");
      assert.equal(await c.ask("__t.reachable(__t.find('a',"+JSON.stringify(t.back)+"))"),true,"the way back to the queue can be reached");
      assert.match(await c.ask("__t.find('a',"+JSON.stringify(t.back)+").getAttribute('href')"),/^\/workforce\//);
      await c.fits("after signing");
      assert.equal(c.state.signs.length,1);
      const sent=JSON.parse(c.state.signs[0]);
      assert.deepEqual(Object.keys(sent).sort(),["action","commandId","expectedRevision","reference","screen"]);
      assert.deepEqual({action:sent.action,expectedRevision:sent.expectedRevision,reference:sent.reference},{action:"ASSESSMENT_ATTEST",expectedRevision:7,reference:ROOM1});
     });
    }
   },
   async "nobody queued: says so and offers to send"(view,t){
    await visit(syntheticHospital({sign:()=>receipt({outcome:"NONE",pointId:null}),send:(body,n,state)=>{state.queuedAt=ROOM1;return {status:201,body:{entryId:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",created:true,state:"WAITING"}};}}),view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.none);
     assert.equal(await c.ask("document.querySelector('[data-m03-outcome]').getAttribute('data-tone')"),"warning","signed but not sent is not a success");
     // The form below already holds the patient and the point: its send button is the one filled button.
     await c.until("document.getElementById('m03-s03-waiting')?.value==="+JSON.stringify(CASE),"the patient already in the send form");
     await c.filledIs([t.sendToDoctor],"the next action is to send");
     assert.equal(await c.ask("/primary/.test(__t.find('[data-m03-move] button',"+JSON.stringify(t.sendToDoctor)+").className)&&!/primary/.test(__t.find('[data-m03-outcome] button',"+JSON.stringify(t.sendToDoctor)+").className)"),true,"the filled button is the form's, not a second one in the outcome");
     assert.equal(await c.ask("!!__t.find('a',"+JSON.stringify(t.back)+")"),true);
     await c.fits("after signing");
     await c.press("[data-m03-outcome] button",t.sendToDoctor);
     await c.until("document.activeElement?.id==='m03-s03-point'","the nurse taken to the send form");
     await c.press("[data-m03-move] button",t.sendToDoctor);
     await c.sees(t.movedQueued);
     assert.deepEqual(JSON.parse(c.state.sends[0]),{patientId:PATIENT,pointId:ROOM1,source:"TRIAGE",triageCaseId:CASE,emergency:false});
     assert.equal(c.state.sends.length,1,"one press sends");
    });
   },
   async "signed with no handoff in the answer: reads the queues before saying where the patient is"(view,t){
    await visit(syntheticHospital({sign:(body,n,state)=>{state.queuedAt=ROOM1;return receipt(null);}}),view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.unknown);await c.sees(t.whereSent);
     await c.until("document.querySelector('[data-m03-outcome]').getAttribute('data-tone')==='ok'","green once the ticket was read");
     await c.filledIs([t.back]);
    });
    await visit(syntheticHospital({sign:()=>receipt(null)}),view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.whereNot);
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.queued)+")"),false,"never claims the patient was sent");
     assert.equal(await c.ask("document.querySelector('[data-m03-outcome]').getAttribute('data-tone')"),"warning");
     await c.filledIs([t.sendToDoctor]);
    });
    // The service's own answer is not available: the doctors' queues are read instead, and what they cannot tell is said.
    await visit(syntheticHospital({handoffRead:false,sign:()=>receipt(null)}),view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.whereNotSure);
     assert.equal(await c.ask("document.querySelector('[data-m03-outcome]').getAttribute('data-tone')"),"warning");
    });
    // Nothing could be read: the screen says so and offers to check again. It never leaves a bare "Signed." in green.
    const blind=syntheticHospital({handoffRead:false,queueRead:false,sign:()=>receipt(null)});
    await visit(blind,view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.whereUnread);
     assert.equal(await c.ask("document.querySelector('[data-m03-outcome]').getAttribute('data-tone')"),"warning");
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.whereNot)+")"),false,"\"in no queue\" is not said when nothing was read");
     const before=c.state.reads.handoff;
     await c.press("[data-m03-outcome] button",t.checkAgain);
     for(let i=0;i<60&&c.state.reads.handoff===before;i++)await wait(50);
     assert.ok(c.state.reads.handoff>before,"Check again reads the place again");
     await c.fits("after signing");
    });
   },
   // C. A lost reply: the identical request is sent again, by itself once and then by "Try again"; the replayed answer is success.
   async "a lost reply is retried with the identical request and ends as signed"(view,t){
    const hospital=syntheticHospital({sign:(body,n)=>n<=2?"drop":receipt({outcome:"HELD",pointId:ROOM1,waitingReason:"AWAITING_PAYMENT"},true)});
    await visit(hospital,view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.lostSign);
     assert.equal(c.state.signs.length,2,"one automatic repeat");
     await c.filledIs([t.retry],"the one filled button is Try again");
     await c.fits("after the lost reply");
     await c.press("[data-m03-lost-sign] button",t.retry);
     await c.sees(t.heldPayment);
     assert.equal(c.state.signs.length,3);
     assert.equal(new Set(c.state.signs).size,1,"the same bytes each time: same commandId, same expectedRevision, same point");
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.lostSign)+")"),false);
     await c.filledIs([t.back]);
     await c.fits("after the retry");
    });
   },
   async "two open points: the arrival ticket's point is offered, otherwise the nurse must choose"(view,t){
    await visit(syntheticHospital({points:TWO,arrivals:[{arrivalId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",patientId:PATIENT,pointId:ROOM2,state:"REGISTERED",recordedAt:"2026-12-12T08:10:00Z"}],sign:()=>receipt({outcome:"QUEUED",pointId:ROOM2})}),view,async c=>{
     await c.until("document.getElementById('m03-s03-send-point')?.value==="+JSON.stringify(ROOM2),"the arrival ticket's point chosen");
     await signNow(c,t.signSend);
     await c.until("!!document.querySelector('[data-m03-outcome=queued]')","the outcome");
     assert.equal(JSON.parse(c.state.signs[0]).reference,ROOM2);
    });
    await visit(syntheticHospital({points:TWO,sign:()=>receipt({outcome:"QUEUED",pointId:ROOM1})}),view,async c=>{
     await c.until("!!document.getElementById('m03-s03-send-point')&&!!__t.find('#m03-s03-sign button',"+JSON.stringify(t.signSend)+")","the consultation points read and the sign and send button");
     assert.equal(await c.ask("document.getElementById('m03-s03-send-point').value"),"");
     await c.press("#m03-s03-sign button",t.signSend);
     await c.sees(t.needPoint);
     assert.equal(c.state.signs.length,0,"nothing is signed without a point");
     assert.equal(await c.ask("__t.choose('m03-s03-send-point',"+JSON.stringify(ROOM1)+")"),"ok");
     await signNow(c,t.signSend);
     await c.sees(t.queued);
    });
    // The patient already had a ticket at the other point: the answer names that point, and the screen does not claim the one asked for.
    await visit(syntheticHospital({points:TWO,sign:()=>receipt({outcome:"QUEUED",pointId:ROOM2})}),view,async c=>{
     await c.until("!!document.getElementById('m03-s03-send-point')&&!!__t.find('#m03-s03-sign button',"+JSON.stringify(t.signSend)+")","the consultation points read and the sign and send button");
     assert.equal(await c.ask("__t.choose('m03-s03-send-point',"+JSON.stringify(ROOM1)+")"),"ok");
     await signNow(c,t.signSend);
     await c.sees(t.elsewhere);await c.sees(t.whereSent2);
     assert.equal(JSON.parse(c.state.signs[0]).reference,ROOM1);
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.room1)+"+'.')"),false,"the point asked for is not claimed");
     await c.filledIs([t.back]);
     await c.fits("after signing");
    });
   },
   async "without the right to send, the button stays Sign assessment and names no point"(view,t){
    await visit(syntheticHospital({canSend:false,sign:()=>receipt({outcome:"NONE",pointId:null})}),view,async c=>{
     await c.until("!!__t.find('#m03-s03-sign button',"+JSON.stringify(t.sign)+")","the sign button");
     assert.equal(await c.ask("!!document.getElementById('m03-s03-send-point')"),false);
     await signNow(c,t.sign);
     await c.sees(t.none);
     assert.equal("reference" in JSON.parse(c.state.signs[0]),false);
     await c.filledIs([t.back],"no send action for a role that may not send");
    });
   },
   // E and the stale revision: each refusal in words, nothing resent.
   async "a closed point and a changed record are said in words and never resent"(view,t){
    await visit(syntheticHospital({sign:()=>({status:422,body:{status:422,code:"invalid_request"}})}),view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.pointClosed);
     assert.equal(c.state.signs.length,1);
     await c.fits("after the refusal");
    });
    await visit(syntheticHospital({sign:(body,n,state)=>{state.stage="ASSESSED";return {status:412,body:{status:412,code:"stale_revision"}};}}),view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.staleGone);
     assert.equal(c.state.signs.length,1,"no silent resend");
    });
   },
   async "moving a signed patient: moved, already with the doctor, already seen"(view,t){
    for(const [answer,key] of [[{status:200,body:{entryId:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",created:false,state:"WAITING",moved:true}},"moved"],[{status:409,body:{status:409,code:"in_consultation"}},"inConsultation"],[{status:409,body:{status:409,code:"already_consulted"}},"alreadyConsulted"]]){
     const hospital=syntheticHospital({points:TWO,stage:"ASSESSED",queuedAt:ROOM1,send:(body,n,state)=>{if(answer.status===200)state.queuedAt=ROOM2;return answer;}});
     await visit(hospital,view,async c=>{
      await c.until("document.getElementById('m03-s03-waiting')?.value==="+JSON.stringify(CASE),"the handed-over patient in the move form");
      assert.equal(await c.ask("__t.choose('m03-s03-point',"+JSON.stringify(ROOM2)+")"),"ok");
      await c.press("[data-m03-move] button",t.move);
      await c.sees(t[key]);
      assert.deepEqual(JSON.parse(c.state.sends[0]),{patientId:PATIENT,pointId:ROOM2,source:"TRIAGE",triageCaseId:CASE,emergency:false});
      await c.fits("after the answer");
     });
    }
   },
   // The staff menu takes about 300px of a desktop window. The row's next step must be in view in what is left, without scrolling the
   // list sideways: seen in the signed-in journey at 1280px, where "Start assessment" was outside the visible list.
   async "the row's next step is in view beside the staff menu, without scrolling the list sideways"(view){
    if(view.width<768)return;
    for(const [lang,width] of [["en",768],["en",980],["fr",980],["en",1066],["fr",1140]]){
     await visit(syntheticHospital({}),{lang,width,pathname:"/queue"},async c=>{
      const link="__t.find('a',"+JSON.stringify(T[lang].resume)+")";
      await c.until("!!"+link,"the next step of the row");
      // Only up and down: whether the row fits sideways is what is measured.
      await c.ask("(window.scrollBy(0,"+link+".getBoundingClientRect().top-innerHeight/2),true)");
      const inView=await c.ask("(e=>{const r=e.getBoundingClientRect(),w=e.closest('.list-rows-wrap').getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);"+
       "return r.left>=w.left-0.5&&r.right<=Math.min(w.right,innerWidth)+0.5&&!!hit&&(hit===e||e.contains(hit));})("+link+")");
      assert.equal(inView,true,"the next step is inside the visible list ["+lang+" "+width+"]");
      // The patient's name stays readable beside it: the pinned actions never cover the first column.
      assert.equal(await c.ask("(()=>{const row="+link+".closest('tr'),a=row.cells[0].getBoundingClientRect(),z=row.cells[row.cells.length-1].getBoundingClientRect();return a.right<=z.left+0.5;})()"),true,"the name is not covered ["+lang+" "+width+"]");
      await c.fits("on the queue");
     });
    }
   },
   // The assessment form at the six widths the owner checks, in both languages. Seen on the demo on 2026-12-12: from 1024px up the
   // complaint and vital-sign cards were narrower than, and indented from, every other card, because the form took the page's own
   // centred maximum width and so shrank to its longest hint line inside the page.
   async "the assessment form fits every width and its cards line up with the rest of the screen"(view){
    if(view.width<768)return;
    for(const lang of ["en","fr"])for(const width of [320,375,768,1024,1280,1440]){
     await visit(syntheticHospital({policy:true}),{lang,width},async c=>{
      const where="["+lang+" "+width+"]";
      await c.until("!!document.querySelector('#m03-s03-sign button')&&!!document.querySelector('section[data-m03-assessment] form')&&!!document.querySelector('[data-m03-recorded]')","the assessment form");
      await c.fits("on the assessment form");
      const cards=await c.ask("(()=>{const e=s=>{const r=document.querySelector(s).getBoundingClientRect();return [Math.round(r.left),Math.round(r.right)];};"+
       "return {queue:e('#m03-s03-queue'),complaint:e('section[data-m03-assessment] form>div:nth-of-type(1)'),vitals:e('section[data-m03-assessment] form>div:nth-of-type(2)'),recorded:e('[data-m03-recorded]'),sign:e('#m03-s03-sign')};})()");
      for(const [name,edges] of Object.entries(cards))assert.deepEqual(edges,cards.queue,"the "+name+" card has the same edges as the queue card "+where);
      // The acuity policy card at the foot of the screen is a card like the others: same edges, same inner padding, same space above it,
      // and a heading with its icon. It had its own larger padding and an extra margin, so it sat apart from the rest.
      await c.until("!!document.querySelector('section[aria-labelledby=acuity-policy-title]')","the acuity policy card");
      const policy=await c.ask("(()=>{const p=document.querySelector('section[aria-labelledby=acuity-policy-title]'),q=document.getElementById('m03-s03-queue'),move=document.querySelector('[data-m03-move]');"+
       "const r=e=>e.getBoundingClientRect(),pad=e=>getComputedStyle(e).paddingLeft+' '+getComputedStyle(e).paddingTop,above=e=>Math.round(r(e).top-r(e.previousElementSibling).bottom);"+
       "return {edges:[Math.round(r(p).left),Math.round(r(p).right)],pad:pad(p),cardPad:pad(q),gap:above(p),cardGap:above(move),icon:!!p.querySelector('h2 svg'),border:getComputedStyle(p).borderColor===getComputedStyle(q).borderColor&&getComputedStyle(p).borderRadius===getComputedStyle(q).borderRadius};})()");
      assert.deepEqual(policy.edges,cards.queue,"the acuity policy card has the same edges as the queue card "+where);
      assert.equal(policy.pad,policy.cardPad,"the acuity policy card has the same inner padding as the other cards "+where);
      assert.equal(policy.gap,policy.cardGap,"the space above the acuity policy card is the space between the other cards "+where);
      assert.equal(policy.border,true,"the acuity policy card has the same border and corners as the other cards "+where);
      assert.equal(policy.icon,true,"the acuity policy heading has its icon like the other card headings "+where);
      // Every control is inside the window, and on a phone none is smaller than a 44px touch target.
      const controls=await c.ask("[...document.querySelectorAll('section[data-m03-assessment] :is(input,select,textarea,button,a,summary)')].filter(e=>__t.shown(e)&&!e.closest('dialog'))"+
       ".map(e=>{const r=e.getBoundingClientRect();return {id:e.id||__t.norm(e.textContent).slice(0,40),left:r.left,right:r.right,width:r.width,height:r.height};})");
      assert.ok(controls.length>20,"the form's controls are shown "+where);
      for(const x of controls){
       assert.ok(x.left>=-0.5&&x.right<=width+0.5,x.id+" is inside the window "+where);
       if(width<768)assert.ok(x.height>=44&&x.width>=44,x.id+" is at least 44px by 44px on a phone, is "+Math.round(x.width)+"x"+Math.round(x.height)+" "+where);
      }
     });
    }
   },
   // D. The nurse's triage queue as drawn (3-nurse.html, 13 Dec 2026): one "Triage" button per row, the search and "n of t", no filters
   // (the drawing has none); the button opens the drawn triage card on the same page; a signed patient is listed under "Triaged today"
   // with where the patient is, and "Triage again" is not a filled step.
   async "the triage queue shows one next step per patient and where a signed patient is"(view,t){
    await visit(syntheticHospital({}),{...view,pathname:"/drawn"},async c=>{
     // A case in the address opens its triage card at once; the list is the page without one.
     await c.until("!!document.querySelector('[data-nurse-triage-card]')","the triage card the address names");
     await c.reopen();
     await c.until("!!__t.find('button',"+JSON.stringify(t.resume)+")","the next step of the row");
     await c.filledIs([t.resume]);
     assert.equal(await c.ask("__t.reachable(__t.find('button',"+JSON.stringify(t.resume)+"))"),true);
     await c.fits("on the queue");
     assert.equal(await c.ask("!!document.querySelector('[aria-controls=m03-queue-filters]')||!!document.querySelector('#m03-queue-filters')"),false,"the drawn queue has no filters");
     assert.equal(await c.ask("__t.shown(document.querySelector('[data-nurse-triage-list] input[type=search]'))"),true,"the search is always there");
     await c.press("button",t.resume);
     await c.until("!!document.querySelector('[data-nurse-triage-card]')","the triage card");
     await c.sees(t.triageCard);
     await c.fits("on the triage card");
    });
    await visit(syntheticHospital({stage:"ASSESSED",queuedAt:ROOM1}),{...view,pathname:"/drawn"},async c=>{
     // A triaged case in the address reopens its repeat triage (M03-S04), so the queue is opened with no case in the address.
     await c.reopen();
     await c.sees(t.triagedToday);
     await c.sees(t.room1);
     assert.equal(await c.ask("!!__t.find('button,a',"+JSON.stringify(t.waitingAt)+")"),false,"a state, not a button");
     await c.filledIs([]);
     await c.fits("on the queue");
    });
   },
   async "held for payment is said in words in the signed list, with no send action"(view,t){
    await visit(syntheticHospital({stage:"ASSESSED",held:{pointId:ROOM1,waitingReason:"AWAITING_PAYMENT"}}),{...view,pathname:"/queue"},async c=>{
     await c.sees(t.cashier);
     assert.equal(await c.ask("document.querySelector('[data-m03-standing]').getAttribute('data-m03-standing')"),"heldPayment");
     assert.equal(await c.ask("!!__t.find('a,button',"+JSON.stringify(t.sendToDoctor)+")"),false,"a patient held for payment is not offered \"Send to the doctor\"");
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.listNotInQueue)+")"),false);
     assert.equal(await c.ask("!!document.querySelector('[data-m03-signed-count]')"),false,"held for payment is not counted as forgotten");
     await c.filledIs([]);
     await c.fits("on the queue");
    });
   },
   async "a signed patient in no doctor's queue is counted at the top of the queue and can be sent from the list"(view,t){
    await visit(syntheticHospital({stage:"ASSESSED"}),{...view,pathname:"/queue"},async c=>{
     await c.sees(t.signedOut);
     assert.equal(await c.ask("!!(document.querySelector('[data-m03-signed-count]').compareDocumentPosition(document.getElementById('m03-signed-patients'))&Node.DOCUMENT_POSITION_FOLLOWING)"),true,"the count comes before the list");
     await c.filledIs([t.sendToDoctor],"the one filled step: send");
     const href=await c.ask("__t.find('a',"+JSON.stringify(t.sendToDoctor)+").getAttribute('href')");
     assert.ok(!href.includes(PATIENT)&&!href.includes(CASE),"no patient or case id in the address: "+href);
     assert.equal(await c.ask("__t.reachable(__t.find('a',"+JSON.stringify(t.sendToDoctor)+"))"),true);
     // The link at the top takes the nurse to the list.
     assert.equal(await c.ask("(()=>{document.querySelector('[data-m03-signed-count] a').click();return document.activeElement?.id;})()"),"m03-signed-patients");
     await c.fits("on the queue");
    });
    // Without the service's own answer, a patient with no ticket may be waiting for payment: it is said, and the step is not the filled one.
    await visit(syntheticHospital({stage:"ASSESSED",handoffRead:false}),{...view,pathname:"/queue"},async c=>{
     await c.sees(t.listUnsure);
     await c.filledIs([]);
     assert.equal(await c.ask("!!__t.find('a',"+JSON.stringify(t.sendToDoctor)+")"),true);
    });
    // Nothing could be read about the patient: "Check again", never "Nothing to do".
    await visit(syntheticHospital({stage:"ASSESSED",handoffRead:false,queueRead:false}),{...view,pathname:"/queue"},async c=>{
     await c.until("!!__t.find('button',"+JSON.stringify(t.checkAgain)+")","Check again in the row");
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.noAction)+")"),false);
    });
   },
   // What is saved is read back and shown above the sign button; the nurse signs a record she can see.
   async "what is recorded for the visit is shown above the sign button, and a save is confirmed there"(view,t){
    // The patient arrived an hour ago by the clock of the machine running the case, so that a measurement taken "now" is after the arrival.
    const ago=minutes=>new Date(Date.now()-minutes*60000).toISOString().replace(/\.\d+Z$/,"Z");
    const older={id:"99999999-9999-4999-8999-999999999991",code:"BODY_TEMPERATURE",value:"37.9",unit:"°C",takenAt:ago(40),replaces:null,replacedBy:null};
    const newer={id:"99999999-9999-4999-8999-999999999992",code:"BODY_TEMPERATURE",value:"38.4",unit:"°C",takenAt:ago(20),replaces:null,replacedBy:null};
    const hospital=syntheticHospital({arrivedAt:ago(60),saved:{narrative:"Fever for two days",observations:[older,newer]},sign:()=>receipt({outcome:"QUEUED",pointId:ROOM1})});
    await visit(hospital,view,async c=>{
     await c.sees(t.recHeading);await c.sees("Fever for two days");
     await c.until("document.querySelector('[data-m03-recorded-sign=BODY_TEMPERATURE]')!==null","the recorded temperature");
     const line=await c.ask("__t.norm(document.querySelector('[data-m03-recorded-sign=BODY_TEMPERATURE]').innerText)");
     assert.ok(line.includes(t.temp("38.4")),"the latest value with its unit: "+line);
     assert.ok(!line.includes(t.temp("37.9")),"the earlier value is not the one shown: "+line);
     assert.equal(await c.ask("!!document.querySelector('[data-m03-recorded] details')"),true,"earlier values are kept behind a disclosure");
     assert.equal(await c.ask("/T\\d\\d:\\d\\d/.test(document.querySelector('[data-m03-recorded-sign] time').textContent)"),false,"the time is shown in the hospital's format, not as a raw timestamp");
     assert.equal(await c.ask("!!(document.querySelector('[data-m03-recorded]').compareDocumentPosition(document.getElementById('m03-s03-sign'))&Node.DOCUMENT_POSITION_FOLLOWING)"),true,"recorded entries come before the sign card");
     await c.fits("with recorded entries");
     // An empty save is refused beside the Save button; nothing is sent.
     await c.press("form button",t.save);
     await c.until("!!document.querySelector('form [data-m03-notice=save][role=alert]')","the refusal beside the Save button");
     assert.equal(c.state.commands.length,0);
     // A save: the new value is read back, then "Saved" is said in the sign card and takes focus.
     assert.equal(await c.ask("__t.type('m03-s03-temperature','39.1')"),"ok");
     await c.press("form button",t.save);
     await c.until("(e=>!!e&&__t.norm(e.textContent)==="+JSON.stringify(t.saved)+")(document.querySelector('#m03-s03-sign [role=status]'))","Saved, said in the sign card");
     // The page moves the focus one frame after the words are shown, so this waits for it.
     await c.until("document.activeElement===document.querySelector('#m03-s03-sign [role=status]')","focus on the confirmation");
     assert.ok((await c.ask("__t.norm(document.querySelector('[data-m03-recorded-sign=BODY_TEMPERATURE]').innerText)")).includes(t.temp("39.1")),"the saved value is on screen when Saved is said");
     assert.equal(c.state.commands.length,1);
     await c.filledIs([t.signSend],"signing is the next step");
     await c.fits("after saving");
    });
    // A record that cannot be read is said; it is never shown as an empty record.
    await visit(syntheticHospital({record:"unreadable",sign:()=>receipt({outcome:"QUEUED",pointId:ROOM1})}),view,async c=>{
     await c.sees(t.recFailed);
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.recEmpty)+")"),false);
     assert.equal(await c.ask("!!__t.find('[data-m03-recorded] button',"+JSON.stringify(t.retry)+")"),true,"a way to read it again");
    });
    await visit(syntheticHospital({sign:()=>receipt({outcome:"QUEUED",pointId:ROOM1})}),view,async c=>{
     await c.sees(t.recEmpty);
    });
   },
   // Owner decision 2026-12-12: a NEWS2 in the urgent range asks the nurse to escalate; one press records it with the score as the reason.
   // A reload reopens the same patient (kept for this tab only, never in the address).
   async "an urgent NEWS2 asks the nurse to escalate, one press records it, and a reload keeps the patient"(view,t){
    const ago=minutes=>new Date(Date.now()-minutes*60000).toISOString().replace(/\.\d+Z$/,"Z");
    const low={id:"99999999-9999-4999-8999-999999999993",code:"SPO2_ROOM_AIR",value:"90",unit:"%",takenAt:ago(10),replaces:null,replacedBy:null};
    const hospital=syntheticHospital({arrivedAt:ago(60),saved:{narrative:"Short of breath",observations:[low]},sign:()=>receipt({outcome:"QUEUED",pointId:ROOM1})});
    await visit(hospital,view,async c=>{
     await c.until("document.querySelector('[data-escalate-prompt=urgent]')!==null","the escalation prompt");
     await c.sees(t.escTitle);
     await c.fits("with the escalation prompt");
     await c.shot("nurse-escalation-prompt");
     await c.press("[data-escalate-prompt] button",t.escButton);
     await c.sees(t.escDone);
     await c.shot("nurse-escalated");
     const sent=c.state.commands.map(x=>JSON.parse(x)).filter(x=>x.action==="ESCALATION_RAISED");
     assert.equal(sent.length,1,"one escalation");
     assert.match(sent[0].rationale,/^NEWS2 3/,"the score is the reason: "+sent[0].rationale);
     assert.equal(await c.ask("sessionStorage.getItem('medicuria.m03-s03.case')"),CASE,"the case is kept for this tab");
     assert.equal(await c.ask("location.search.includes("+JSON.stringify(CASE)+")"),false,"never in the address");
     // A refresh keeps the patient; the address opened again by hand opens nobody (plain-address.ts pageRefreshed).
     await c.refresh();
     await c.until("document.querySelector('[data-m03-recorded-sign]')!==null","the same patient after a refresh");
     await c.sees(t.escDone);
     await c.reopen();
     await c.until("document.querySelectorAll('select option').length>1","the list of patients");
     assert.equal(await c.ask("document.querySelector('[data-m03-recorded-sign]')===null"),true,"an address opened by hand opens no patient");
    });
   },
   // Owner request 2026-12-12 (borrowed workflow): a measurement not taken is recorded with its reason, never left as a silent gap.
   async "a measurement not taken is recorded with its reason and listed above the sign button"(view,t){
    const hospital=syntheticHospital({saved:{narrative:"Headache",observations:[]},sign:()=>receipt({outcome:"QUEUED",pointId:ROOM1})});
    await visit(hospital,view,async c=>{
     await c.until("!!document.querySelector('[data-m03-decline] summary')","the not-measured section");
     assert.equal(await c.ask("(d=>{d.open=true;return d.open})(document.querySelector('[data-m03-decline]'))"),true);
     // Nothing chosen: refused beside the button, nothing sent.
     await c.press("[data-m03-decline] button",t.declRecord);
     await c.sees(t.declMissing);
     assert.equal(c.state.commands.length,0,"nothing is sent without a measurement and a reason");
     assert.equal(await c.ask("__t.choose('m03-s03-decl-what','BODY_TEMPERATURE')"),"ok");
     assert.equal(await c.ask("__t.choose('m03-s03-decl-why','declRefused')"),"ok");
     await c.press("[data-m03-decline] button",t.declRecord);
     await c.sees(t.declDone);
     const sent=c.state.commands.map(x=>JSON.parse(x)).filter(x=>x.action==="MEASUREMENT_DECLINED");
     assert.equal(sent.length,1);
     assert.equal(sent[0].text,"BODY_TEMPERATURE");
     assert.equal(sent[0].rationale,t.declRefused,"the reason in the nurse's words");
     await c.until("__t.has("+JSON.stringify(t.declRefused)+")&&!!document.querySelector('[data-m03-recorded]')&&document.querySelector('[data-m03-recorded]').innerText.includes("+JSON.stringify(t.declRefused)+")","listed in what is recorded");
     await c.fits("with the not-measured section open");
     await c.shot("nurse-not-measured");
    });
   },
   async "a safety hold says beside the sign button why it cannot be pressed"(view,t){
    await visit(syntheticHospital({safetyHold:true,sign:()=>receipt({outcome:"QUEUED",pointId:ROOM1})}),view,async c=>{
     await c.sees(t.holdSign);
     await c.until("!!__t.find('#m03-s03-sign button',"+JSON.stringify(t.signSend)+")","the sign button");
     assert.equal(await c.ask("__t.find('#m03-s03-sign button',"+JSON.stringify(t.signSend)+").disabled"),true);
     assert.equal(await c.ask("__t.find('#m03-s03-sign button',"+JSON.stringify(t.signSend)+").getAttribute('aria-describedby')"),"m03-s03-sign-hold");
     assert.equal(await c.ask("__t.norm(document.getElementById('m03-s03-sign-hold').textContent)"),t.holdSign);
    });
   }
  };
  let passed=0;
  for(const [name,run] of Object.entries(cases)){
   if(only&&!name.includes(only))continue;
   for(const view of VIEWS){await run(view,T[view.lang]);passed++;log("passed ["+view.lang+" "+view.width+"]: "+name);}
  }
  return passed;
 }finally{await built.dispose();}
}
