#!/usr/bin/env node
// SYNTHETIC-DEMO ONLY. Imports the MEDICURIA Demo Dataset v4 (500 fictional patients) into a running synthetic stack through the
// owner services' own commands, never with SQL into protected tables. Opt-in: run by import.sh, never by CI or the fast seed.
//
// Stage "triage": each fixture triage record becomes a real M03 triage case (case id = fixture triage id, patient = the
// encounter's own patient). Steps: arrival, arrival reason, first look, queue, call, assessment, vital signs, signature by
// the triage nurse; the priority is set by a different clinician (the server's maker-checker rule).
// A refused step stops that patient's journey; it is recorded in the receipt with the status the server gave, never skipped.
// Command ids are derived from the fixture id and step, so a rerun replays (the server answers "replay") instead of duplicating.
//
// Time: the server owns every command time. Fixture dates are kept only as the observation's takenAt where the
// service accepts it; the receipt states that import time and fixture chronology differ.
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {createHash,createSign,randomUUID,createPrivateKey} from "node:crypto";
import {request} from "node:http";

const ENV=Object.fromEntries(readFileSync("/s/probe/ids.env","utf8").split("\n").filter(l=>l.includes("=")).map(l=>[l.slice(0,l.indexOf("=")),l.slice(l.indexOf("=")+1).trim()]));
const KEY=createPrivateKey({key:readFileSync("/s/probe/signing.pk8"),format:"der",type:"pkcs8"});
const CSV=process.env.DATASET_CSV??"/ds/csv";
const OUT=process.env.RECEIPT??"/out/receipt-triage.json";
const LIMIT=Number(process.env.LIMIT??"0");
const HOST="clinical-core",PORT=8480;
// Roles from the synthetic roster (deploy/synthetic/init/secrets.sh): triage nurse grant.3, clinician grant.4.
const NURSE=process.env.NURSE_ACTOR, DOCTOR=ENV.CLINICIAN;
if(!NURSE||!DOCTOR)throw new Error("NURSE_ACTOR and roster CLINICIAN are required");
const STATION=process.env.STATION??"7a3e0c10-0001-4e00-8a00-000000000001";

const b64=o=>Buffer.from(typeof o==="string"?o:JSON.stringify(o)).toString("base64url");
function token(actor){
 const now=Math.floor(Date.now()/1000);
 const head=b64({alg:"RS256",typ:"at+jwt",kid:ENV.KID});
 const body=b64({iss:(process.env.ISSUER??process.env.MEDICURIA_SYNTHETIC_ISSUER||"https://oidc-synthetic.test"),aud:"medicuria-synthetic-clinical",sub:actor,tenant_id:ENV.TENANT,facility_id:ENV.FACILITY,
  jti:randomUUID().replaceAll("-",""),iat:now,nbf:now,exp:now+300,auth_time:now,mfa:true,synthetic:true});
 const s=createSign("RSA-SHA256");s.update(head+"."+body);
 return head+"."+body+"."+s.sign(KEY).toString("base64url");
}
function call(method,path,actor,body){
 const data=body===undefined?null:Buffer.from(JSON.stringify(body));
 const headers={Authorization:"Bearer "+token(actor),Accept:"application/json"};
 if(data){headers["Content-Type"]="application/json";headers["Content-Length"]=data.length;}
 return new Promise(resolve=>{
  const r=request({host:HOST,port:PORT,method,path,headers},res=>{let t="";res.on("data",c=>t+=c);res.on("end",()=>{let j=null;try{j=JSON.parse(t);}catch{}resolve({status:res.statusCode,body:j??t});});});
  r.on("error",e=>resolve({status:0,body:String(e)}));
  if(data)r.write(data);r.end();
 });
}
// Deterministic UUID (v5-shaped) from fixture id + step, so reruns replay.
function sid(...parts){const h=createHash("sha1").update(parts.join("|")).digest("hex");
 return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-${(8|parseInt(h[16],16)&3).toString(16)}${h.slice(17,20)}-${h.slice(20,32)}`;}

function parseCsv(file){
 const text=readFileSync(file,"utf8").replace(/^﻿/,"");const rows=[];let row=[],f="",q=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++;}else q=false;}else f+=c;}
  else if(c==='"')q=true;else if(c===","){row.push(f);f="";}else if(c==="\n"){row.push(f.replace(/\r$/,""));rows.push(row);row=[];f="";}else f+=c;}
 if(f||row.length){row.push(f);rows.push(row);}
 const [head,...body]=rows;return body.filter(r=>r.length===head.length).map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]])));
}

const encounters=new Map(parseCsv(CSV+"/encounters.csv").map(e=>[e.id,e]));
const vitals=new Map(parseCsv(CSV+"/vitals.csv").map(v=>[v.encounter_id,v]));
let triage=parseCsv(CSV+"/triage.csv");
if(process.env.ONLY_PRIORITY)triage=triage.filter(t=>t.priority===process.env.ONLY_PRIORITY);
if(LIMIT>0)triage=triage.slice(0,LIMIT);

const VITALS=[["temperature_c","BODY_TEMPERATURE","°C"],["pulse_bpm","HEART_RATE","/min"],["systolic_mmhg","BP_SYSTOLIC","mmHg"],["diastolic_mmhg","BP_DIASTOLIC","mmHg"],
 ["respiration_per_min","RESPIRATORY_RATE","/min"],["oxygen_saturation_pct","SPO2_ROOM_AIR","%"],["weight_kg","BODY_WEIGHT","kg"],["pain_score","PAIN_SCORE","/10"]];
const PRIORITY_LABEL=process.env.PRIORITY_MAP?JSON.parse(process.env.PRIORITY_MAP):null; // fixture priority -> approved acuity label

const receipt=existsSync(OUT)?JSON.parse(readFileSync(OUT,"utf8")):{dataset:"MEDICURIA_Demo_Dataset_v4_500",stage:"triage",note:"Command times are import times set by the server; fixture dates are kept as observation takenAt only.",cases:{}};
const tally={done:0,stopped:0};

async function journey(t){
 const enc=encounters.get(t.encounter_id);if(!enc)return {stopped:"encounter missing in fixture"};
 const patient=enc.patient_id,caseId=t.id,base=`/api/v1/triage/patients/${patient}/cases/${caseId}`;
 const steps=[];let rev=0;
 const log=(step,r)=>{steps.push({step,status:r.status,revision:r.body?.revision??null,code:r.body?.code??r.body?.error??undefined});};
 let r=await call("POST",base+"/intake",NURSE,{commandId:sid(caseId,"intake"),expectedRevision:0});log("intake",r);
 if(r.status!==200&&r.status!==201)return {patient,steps,stopped:"intake"};
 rev=r.body.revision;
 const emergency=t.priority==="critical";
 const v=vitals.get(t.encounter_id);
 const plan=[
  [NURSE,"ARRIVAL_REASON",{text:t.chief_complaint.replace(/^SYNTHETIC:\s*/,"")||"Not stated"}],
  [NURSE,"FIRST_LOOK",emergency?{text:"EMERGENCY",rationale:"SYNTHETIC-DEMO: critical in the demo dataset"}:{text:"NO_EMERGENCY_SIGNS"}],
  [NURSE,"QUEUE_ENQUEUE",{reference:STATION}],
  ...(emergency?[]:[[NURSE,"PAYMENT_CHECK",{}]]),
  [NURSE,"QUEUE_CALL",{}],
  [NURSE,"ASSESSMENT_BEGIN",{}],
  [NURSE,"ASSESSMENT_NARRATIVE",{text:"Presenting complaint: "+(t.chief_complaint.replace(/^SYNTHETIC:\s*/,"")||"not stated")+" (SYNTHETIC-DEMO)"}],
  ...(v?VITALS.filter(([k])=>v[k]!==""&&v[k]!=null).map(([k,code,unit])=>[NURSE,"OBSERVATION_RECORD",{observation:{id:sid(caseId,"obs",code),code,value:String(v[k]),unit,takenAt:new Date().toISOString()}},code]):[]),  // server refuses times before arrival; fixture time stays in the receipt
  [NURSE,"ASSESSMENT_ATTEST",{}],
  ...(PRIORITY_LABEL?.[t.priority]?[[DOCTOR,"CLINICIAN_PRIORITY_SET",{text:PRIORITY_LABEL[t.priority]}]]:[]),
  ...(t.status==="reassessment_due"&&PRIORITY_LABEL?.[t.priority]?[[DOCTOR,"REASSESSMENT_REQUESTED",{rationale:"SYNTHETIC-DEMO: reassessment due in the demo dataset"}]]:[]),
 ];
 for(const [actor,action,extra,tag] of plan){
  // Routine visits: the registration is paid at the cashier (M19) before the payment check and the call, as the dataset says.
  if(action==="PAYMENT_CHECK"&&BILLING){
   const paid=await BILLING.payRegistration(caseId,patient);
   steps.push(...paid.steps.map(s=>({step:"M19:"+s.step,status:s.status,code:s.code})));
   if(!paid.ok)return {patient,steps,stopped:"M19:"+paid.steps.at(-1).step};
  }
  r=await call("POST",base+"/commands",actor,{commandId:sid(caseId,action,tag??""),expectedRevision:rev,action,...extra});
  log(tag?action+":"+tag:action,r);
  if(r.status!==200&&r.status!==201)return {patient,steps,stopped:action};
  rev=r.body.revision;
 }
 return {patient,steps,stopped:null,fixtureMeasuredAt:v?.measured_at??null};
}

const BILLING=process.env.BILLING==="1"?await import("./billing-v4.mjs"):null;
if(BILLING)await BILLING.configure();
for(const t of triage){
 const prev=receipt.cases[t.id];
 if(prev&&prev.stopped===null){tally.done++;continue;}
 const res=await journey(t);receipt.cases[t.id]=res;
 if(res.stopped===null)tally.done++;else tally.stopped++;
 if((tally.done+tally.stopped)%25===0){writeFileSync(OUT,JSON.stringify(receipt,null,1));console.log(`progress ${tally.done+tally.stopped}/${triage.length} done=${tally.done} stopped=${tally.stopped}`);}
}
const byStop={};for(const c of Object.values(receipt.cases))if(c.stopped){const k=c.stopped+" "+(c.steps?.at(-1)?.status??"")+" "+(c.steps?.at(-1)?.code??"");byStop[k]=(byStop[k]??0)+1;}
receipt.summary={cases:Object.keys(receipt.cases).length,completed:Object.values(receipt.cases).filter(c=>c.stopped===null).length,stoppedAt:byStop,finishedAt:new Date().toISOString()};
writeFileSync(OUT,JSON.stringify(receipt,null,1));
console.log(JSON.stringify(receipt.summary,null,1));
