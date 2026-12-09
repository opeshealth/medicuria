#!/usr/bin/env node
// SYNTHETIC-DEMO ONLY. Stage "visits" of the v4 dataset import: each CURRENT fixture encounter becomes a real clinical-core
// encounter (encounter id = fixture id, patient = the encounter's own patient), through the provisioning API and the same
// encounter commands the reception and doctor screens use (see init/seed-clinical.sh). Historical (completed, discharged,
// left-without-being-seen) encounters are not replayed as live visits: the server owns command times, so they would appear
// as visits happening today. Admissions are requested and approved; bed placement is a later stage.
// A refused step stops that encounter; the receipt records it. Command ids are deterministic, so reruns replay.
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {createHash,createSign,randomUUID,createPrivateKey} from "node:crypto";
import {request} from "node:http";

const ENV=Object.fromEntries(readFileSync("/s/probe/ids.env","utf8").split("\n").filter(l=>l.includes("=")).map(l=>[l.slice(0,l.indexOf("=")),l.slice(l.indexOf("=")+1).trim()]));
const KEY=createPrivateKey({key:readFileSync("/s/probe/signing.pk8"),format:"der",type:"pkcs8"});
const CSV=process.env.DATASET_CSV??"/ds/csv",OUT=process.env.RECEIPT??"/out/receipt-visits.json",LIMIT=Number(process.env.LIMIT??"0");
const REGISTRAR=ENV.ACTOR,DOCTOR=ENV.CLINICIAN,APPROVER=ENV.ADMITAPPROVER;
const b64=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
function token(actor){const now=Math.floor(Date.now()/1000);const h=b64({alg:"RS256",typ:"at+jwt",kid:ENV.KID});
 const p=b64({iss:(process.env.ISSUER??process.env.MEDICURIA_SYNTHETIC_ISSUER||"https://oidc-synthetic.test"),aud:"medicuria-synthetic-clinical",sub:actor,tenant_id:ENV.TENANT,facility_id:ENV.FACILITY,jti:randomUUID().replaceAll("-",""),iat:now,nbf:now,exp:now+300,auth_time:now,mfa:true,synthetic:true});
 const s=createSign("RSA-SHA256");s.update(h+"."+p);return h+"."+p+"."+s.sign(KEY).toString("base64url");}
function call(method,path,actor,body){
 const data=body===undefined?null:Buffer.from(JSON.stringify(body));
 const headers={Authorization:"Bearer "+token(actor),Accept:"application/json"};
 if(data){headers["Content-Type"]="application/json";headers["Content-Length"]=data.length;}else if(method==="POST")headers["Content-Length"]=0;
 return new Promise(res=>{const r=request({host:"clinical-core",port:8480,method,path,headers},x=>{let t="";x.on("data",c=>t+=c);x.on("end",()=>{let j=null;try{j=JSON.parse(t);}catch{}res({status:x.statusCode,body:j??t});});});
  r.on("error",e=>res({status:0,body:String(e)}));if(data)r.write(data);r.end();});
}
function sid(...p){const h=createHash("sha1").update(p.join("|")).digest("hex");return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}
function parseCsv(file){
 const text=readFileSync(file,"utf8").replace(/^﻿/,"");const rows=[];let row=[],f="",q=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++;}else q=false;}else f+=c;}
  else if(c==='"')q=true;else if(c===","){row.push(f);f="";}else if(c==="\n"){row.push(f.replace(/\r$/,""));rows.push(row);row=[];f="";}else f+=c;}
 if(f||row.length){row.push(f);rows.push(row);}
 const [head,...body]=rows;return body.filter(r=>r.length===head.length).map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]])));
}
// Fixture status -> encounter steps (after provisioning).
const PLAN={
 waiting:["checkin"],waiting_consultation:["checkin"],
 vitals_taken:["checkin","activate"],in_consultation:["checkin","activate"],awaiting_results:["checkin","activate"],
 awaiting_pharmacy:["checkin","activate"],referred:["checkin","activate"],
 admission_requested:["checkin","activate","request_admission"],
 admitted:["checkin","activate","request_admission","approve_admission"],discharge_ready:["checkin","activate","request_admission","approve_admission"],
};
const ACTOR={checkin:DOCTOR,activate:DOCTOR,request_admission:DOCTOR,approve_admission:APPROVER};
const INPUTS={request_admission:{reason:"SYNTHETIC-DEMO admission from dataset v4"}};

let encounters=parseCsv(CSV+"/encounters.csv").filter(e=>PLAN[e.status]);
if(LIMIT>0)encounters=encounters.slice(0,LIMIT);
const receipt=existsSync(OUT)?JSON.parse(readFileSync(OUT,"utf8")):{dataset:"MEDICURIA_Demo_Dataset_v4_500",stage:"visits",note:"Only current encounters are opened; historical ones stay in the fixture. Command times are import times.",encounters:{}};
let n=0;
for(const e of encounters){
 const prev=receipt.encounters[e.id];if(prev&&prev.stopped===null){n++;continue;}
 const steps=[];const P=`/api/v1/clinical/patients/${e.patient_id}/encounters/${e.id}`;
 let r=await call("POST",`/api/v1/clinical/synthetic/patients/${e.patient_id}/encounters/${e.id}/provision`,REGISTRAR);
 steps.push({step:"provision",status:r.status});
 if(![200,201,409].includes(r.status)){receipt.encounters[e.id]={patient:e.patient_id,fixtureStatus:e.status,steps,stopped:"provision"};continue;}
 r=await call("GET",P+"/summary",DOCTOR);steps.push({step:"summary",status:r.status});
 if(r.status!==200){receipt.encounters[e.id]={patient:e.patient_id,fixtureStatus:e.status,steps,stopped:"summary"};continue;}
 let rev=r.body.revision,stage=r.body.stage,stopped=null;
 const done=new Set(stage==="PLANNED"?[]:["checkin"].concat(stage==="ACTIVE"||stage==="ADMISSION_REQUESTED"||stage==="ADMITTED"?["activate"]:[]));
 for(const op of PLAN[e.status]){
  if(done.has(op))continue;
  r=await call("POST",P+"/commands",ACTOR[op],{commandId:sid(e.id,op),expectedRevision:rev,operation:"encounter."+op,inputs:INPUTS[op]??{}});
  steps.push({step:op,status:r.status,code:r.body?.code});
  if(r.status!==200){stopped=op;break;}
  rev=r.body.revision;
 }
 receipt.encounters[e.id]={patient:e.patient_id,fixtureStatus:e.status,steps,stopped};
 if(++n%25===0){writeFileSync(OUT,JSON.stringify(receipt,null,1));console.log("progress",n,"/",encounters.length);}
}
const by={};for(const v of Object.values(receipt.encounters))if(v.stopped){const l=v.steps.at(-1);const k=v.stopped+" "+l.status+" "+(l.code??"");by[k]=(by[k]??0)+1;}
receipt.summary={encounters:Object.keys(receipt.encounters).length,opened:Object.values(receipt.encounters).filter(v=>v.stopped===null).length,stoppedAt:by,finishedAt:new Date().toISOString()};
writeFileSync(OUT,JSON.stringify(receipt,null,1));console.log(JSON.stringify(receipt.summary,null,1));
