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
 if(/\\.module\\.css$/.test(file)){const prefix="m"+(++n)+"_";sheet=sheet.replace(/(^|[^0-9A-Za-z_-])\\.([A-Za-z_][A-Za-z0-9_-]*)/g,(m,before,name)=>{names[name]=prefix+name;return before+"."+prefix+name;});}
 return "const s=document.createElement('style');s.textContent="+JSON.stringify(sheet)+";document.head.appendChild(s);export default "+JSON.stringify(names)+";";
};`);
 const web=p=>JSON.stringify(path.join(root,"apps/web",p));
 await writeFile(entry,`import React from "react";import {createRoot} from "react-dom/client";
 import ${web("app/globals.css")};
 import {TriageAssessmentWorkspace} from ${web("components/triage/TriageAssessmentWorkspace.tsx")};
 import Queue from ${web("app/workforce/clinical/TriageQueueWorkspace.tsx")};
 createRoot(document.getElementById("root")).render(React.createElement(location.pathname.startsWith("/queue")?Queue:TriageAssessmentWorkspace));`);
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
 */
export function syntheticHospital({points=ONE,arrivals=[],canSend=true,sign,send,queuedAt=null,stage="ASSESSING"}={}){
 const state={stage,revision:7,queuedAt,signs:[],sends:[],commands:[]};
 const row=()=>({patientId:PATIENT,caseId:CASE,stage:state.stage,revision:state.revision,station:null,assignee:null,arrivedAt:"2026-12-12T08:15:00Z",paused:false,safetyHold:false,manualEscalation:false,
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
    const at=url.searchParams.get("pointId"),where=points.find(x=>x.pointId===at);
    return json(res,200,{entries:state.queuedAt===at&&where?[{entryId:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",patientId:PATIENT,pointId:at,pointNameEn:where.nameEn,pointNameFr:where.nameFr,source:"TRIAGE",state:"WAITING",revision:1,triageCaseId:CASE,encounterId:null}]:[],assignedPoints:0,hidden:0,truncated:false});
   }
   if(p==="/api/clinical/triage/arrivals")return json(res,200,{serviceDay:"2026-12-12",arrivals,truncated:false,points:[],canRegister:false,canIdentify:false});
   if(p==="/api/registry/proxy/read/"+PATIENT)return json(res,200,{patientId:PATIENT,legalName:NAME,identityStatus:"VERIFIED",dateOfBirth:"1990-01-01",administrativeSex:"F"});
   return json(res,404,{status:404,code:"not_found"});
  }
  const text=await read(req);
  if(p==="/api/clinical/triage/commands/"+PATIENT+"/"+CASE){
   const body=JSON.parse(text);state.commands.push(text);
   if(body.action!=="ASSESSMENT_ATTEST"){state.revision++;return json(res,200,{revision:state.revision,eventDigest:DIGEST,replay:false});}
   state.signs.push(text);
   const answer=sign(body,state.signs.length,state);
   // Recorded, and then the reply is lost on the way back.
   if(answer==="drop"){state.stage="ASSESSED";res.destroy();return;}
   if(answer.status===200){state.stage="ASSESSED";if(answer.body.handoff?.outcome==="QUEUED")state.queuedAt=answer.body.handoff.pointId;}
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
   const press=async(selector,text)=>{await until("!!__t.find("+JSON.stringify(selector)+","+JSON.stringify(text)+")","button “"+text+"”");assert.equal(await ask("__t.click("+JSON.stringify(selector)+","+JSON.stringify(text)+")"),"ok",text+" can be reached and pressed ["+lang+" "+width+"]");};
   const fits=async when=>assert.equal(await ask("__t.fits()"),true,"no sideways scrolling "+when+" ["+lang+" "+width+"]");
   try{
    await page.goto(served.origin+pathname+"?"+new URLSearchParams({patient:PATIENT,case:CASE,lang}).toString());
    await run({ask,until,sees,press,fits,state:hospital.state});
   }finally{await page.close();await served.close();}
  };
  const receipt=(handoff,replay=false)=>({status:200,body:{revision:8,eventDigest:DIGEST,replay,...(handoff?{handoff}:{})}});
  const T={
   en:{signSend:"Sign and send to the doctor",sign:"Sign assessment",back:"Back to the triage queue",sendToDoctor:"Send to the doctor",retry:"Try again",room1:"Outpatient room 1",room2:"Outpatient room 2",
    queued:`Signed. ${NAME} is now waiting for Outpatient room 1.`,heldPayment:`Signed. ${NAME} will appear in Outpatient room 1's queue when payment is confirmed.`,
    heldVitals:`Signed. ${NAME} will appear in Outpatient room 1's queue once the triage record has been checked. Nothing more is needed from you.`,
    heldTriage:`Signed. ${NAME} will appear in Outpatient room 1's queue once the triage record has been read. Nothing more is needed from you.`,
    none:"Signed. Not sent to a doctor yet.",unknown:"Signed.",elsewhere:`Signed. ${NAME} already has a ticket at Outpatient room 2 and stays there.`,whereSent2:`${NAME} is waiting for Outpatient room 2.`,whereSent:`${NAME} is waiting for Outpatient room 1.`,whereNot:`${NAME} is not in a doctor's queue yet.`,
    lostSign:`The answer did not arrive, so it is not known yet whether the assessment for ${NAME} was signed. Try again: it is never signed or sent twice.`,
    needPoint:"Choose the consultation point to send the patient to.",pointClosed:"That consultation point is closed. Choose another.",
    staleGone:"This patient is no longer in your triage queue: someone else has signed or moved the record. Nothing was recorded from this screen.",
    inConsultation:"Already with the doctor.",alreadyConsulted:"This visit has already been seen by a doctor.",moved:`${NAME} was moved to Outpatient room 2.`,move:"Move to this point",
    resume:"Continue assessment",sentTo:"Sent to Outpatient room 1"},
   fr:{signSend:"Signer et envoyer au médecin",sign:"Signer l'évaluation",back:"Retour à la file de triage",sendToDoctor:"Envoyer au médecin",retry:"Réessayer",room1:"Salle de consultation 1",room2:"Salle de consultation 2",
    queued:`Signé. ${NAME} est maintenant en attente pour Salle de consultation 1.`,heldPayment:`Signé. ${NAME} apparaîtra dans la file de Salle de consultation 1 dès que le paiement sera confirmé.`,
    heldVitals:`Signé. ${NAME} apparaîtra dans la file de Salle de consultation 1 dès que le dossier de triage aura été vérifié. Vous n'avez rien d'autre à faire.`,
    heldTriage:`Signé. ${NAME} apparaîtra dans la file de Salle de consultation 1 dès que le dossier de triage aura été lu. Vous n'avez rien d'autre à faire.`,
    none:"Signé. Pas encore envoyé à un médecin.",unknown:"Signé.",elsewhere:`Signé. ${NAME} a déjà un ticket à Salle de consultation 2 et y reste.`,whereSent2:`${NAME} est en attente pour Salle de consultation 2.`,whereSent:`${NAME} est en attente pour Salle de consultation 1.`,whereNot:`${NAME} n'est pas encore dans la file d'un médecin.`,
    lostSign:`La réponse n'est pas arrivée : on ne sait pas encore si l'évaluation de ${NAME} a été signée. Réessayez : elle n'est jamais signée ni envoyée deux fois.`,
    needPoint:"Choisissez le point de consultation où envoyer le patient.",pointClosed:"Ce point de consultation est fermé. Choisissez-en un autre.",
    staleGone:"Ce patient n'est plus dans votre file de triage : quelqu'un d'autre a signé ou déplacé le dossier. Rien n'a été enregistré depuis cet écran.",
    inConsultation:"Déjà avec le médecin.",alreadyConsulted:"Cette visite a déjà été vue par un médecin.",moved:`${NAME} a été déplacé vers Salle de consultation 2.`,move:"Déplacer vers ce point",
    resume:"Poursuivre l'évaluation",sentTo:"Envoyé à Salle de consultation 1"}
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
      await c.until("!!__t.find('#m03-s03-sign button',"+JSON.stringify(t.signSend)+")","the sign and send button");
      assert.equal(await c.ask("document.getElementById('m03-s03-send-point').value"),ROOM1,"the only open point is already chosen");
      assert.equal(await c.ask("__t.norm(document.getElementById('m03-s03-send-point').selectedOptions[0].textContent)"),t.room1);
      assert.deepEqual(await c.ask("__t.filled()"),[t.signSend],"one filled button before signing");
      await c.fits("before signing");
      await signNow(c,t.signSend);
      await c.sees(t[key]);
      assert.deepEqual(await c.ask("__t.filled()"),[t.back],"one filled button after signing: back to the queue");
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
    await visit(syntheticHospital({sign:()=>receipt({outcome:"NONE",pointId:null})}),view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.none);
     assert.deepEqual(await c.ask("__t.filled()"),[t.sendToDoctor],"the next action is to send");
     assert.equal(await c.ask("!!__t.find('a',"+JSON.stringify(t.back)+")"),true);
     await c.fits("after signing");
     await c.press("[data-m03-outcome] button",t.sendToDoctor);
     await c.until("document.getElementById('m03-s03-waiting')?.value==="+JSON.stringify(CASE),"the patient brought into the send form");
    });
   },
   async "signed with no handoff in the answer: reads the queues before saying where the patient is"(view,t){
    await visit(syntheticHospital({sign:(body,n,state)=>{state.queuedAt=ROOM1;return receipt(null);}}),view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.unknown);await c.sees(t.whereSent);
     assert.deepEqual(await c.ask("__t.filled()"),[t.back]);
    });
    await visit(syntheticHospital({sign:()=>receipt(null)}),view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.whereNot);
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.queued)+")"),false,"never claims the patient was sent");
     assert.deepEqual(await c.ask("__t.filled()"),[t.sendToDoctor]);
    });
   },
   // C. A lost reply: the identical request is sent again, by itself once and then by "Try again"; the replayed answer is success.
   async "a lost reply is retried with the identical request and ends as signed"(view,t){
    const hospital=syntheticHospital({sign:(body,n)=>n<=2?"drop":receipt({outcome:"HELD",pointId:ROOM1,waitingReason:"AWAITING_PAYMENT"},true)});
    await visit(hospital,view,async c=>{
     await signNow(c,t.signSend);
     await c.sees(t.lostSign);
     assert.equal(c.state.signs.length,2,"one automatic repeat");
     assert.deepEqual(await c.ask("__t.filled()"),[t.retry],"the one filled button is Try again");
     await c.fits("after the lost reply");
     await c.press("[data-m03-lost-sign] button",t.retry);
     await c.sees(t.heldPayment);
     assert.equal(c.state.signs.length,3);
     assert.equal(new Set(c.state.signs).size,1,"the same bytes each time: same commandId, same expectedRevision, same point");
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.lostSign)+")"),false);
     assert.deepEqual(await c.ask("__t.filled()"),[t.back]);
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
     await c.until("!!__t.find('#m03-s03-sign button',"+JSON.stringify(t.signSend)+")","the sign and send button");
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
     await c.until("!!__t.find('#m03-s03-sign button',"+JSON.stringify(t.signSend)+")","the sign and send button");
     assert.equal(await c.ask("__t.choose('m03-s03-send-point',"+JSON.stringify(ROOM1)+")"),"ok");
     await signNow(c,t.signSend);
     await c.sees(t.elsewhere);await c.sees(t.whereSent2);
     assert.equal(JSON.parse(c.state.signs[0]).reference,ROOM1);
     assert.equal(await c.ask("__t.has("+JSON.stringify(t.room1)+"+'.')"),false,"the point asked for is not claimed");
     assert.deepEqual(await c.ask("__t.filled()"),[t.back]);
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
     assert.deepEqual(await c.ask("__t.filled()"),[t.back],"no send action for a role that may not send");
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
   // D. The queue: one worded next step per row; "Sent to …" is a state, not a button.
   async "the triage queue shows one next step per patient and where a signed patient is"(view,t){
    await visit(syntheticHospital({}),{...view,pathname:"/queue"},async c=>{
     await c.until("!!__t.find('a',"+JSON.stringify(t.resume)+")","the next step of the row");
     assert.deepEqual(await c.ask("__t.filled()"),[t.resume]);
     assert.equal(await c.ask("__t.reachable(__t.find('a',"+JSON.stringify(t.resume)+"))"),true);
     await c.fits("on the queue");
    });
    await visit(syntheticHospital({stage:"ASSESSED",queuedAt:ROOM1}),{...view,pathname:"/queue"},async c=>{
     await c.sees(t.sentTo);
     assert.equal(await c.ask("!!__t.find('button,a',"+JSON.stringify(t.sentTo)+")"),false,"a state, not a button");
     assert.deepEqual(await c.ask("__t.filled()"),[]);
     await c.fits("on the queue");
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
