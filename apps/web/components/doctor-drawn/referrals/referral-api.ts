"use client";
/**
 * Reads and commands of the drawn Referrals page. No new endpoint: the same M16 calls as ReferralsPage.tsx (the list) and ReferralWorkbench.tsx
 * (create, actions, escalation, history) through /api/referrals/proxy, with the same browser intent ledger, so a retry after a lost answer sends
 * the same key and the service records it once. The service decides every permission, the consent proof, the two-person authorize/send rule
 * and every transition; this file only sends what the doctor chose and reports what the service answered.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {api,uuid,type Row,type Page,type History} from "../../../lib/referrals/client";
import {browserReferralIntents} from "../../../lib/referrals/intents";
import {listEvidence,type EvidenceRow} from "../../../lib/evidence/client";
import {bff} from "../../../lib/clinical-bff";
import {serverMessage} from "../../../lib/clinical/server-message";
import {isStale} from "../../dashboards/kit/StaleBanner";
import {visitsToRead} from "../../../lib/clinical-documents/clinical-documents.mjs";
import {WORDS,fill,type Lang} from "./words";

export type Phase="reading"|"ready"|"denied"|"login"|"failed";
/** How far a referral has got on the drawn four steps (Sent, Received, Accepted, Seen). Received is not its own step in M16: it shows from acceptance. */
export function stageOf(status:string):number{
 return status==="SENT"?1:status==="ACCEPTED"||status==="TRANSFERRED"?3:status==="ATTENDED"||status==="CLOSED"?4:0;
}
export const SENT_STATES=["DRAFT","AUTHORIZED","SENT","ACCEPTED","TRANSFERRED","ATTENDED"],DECLINED_STATES=["REJECTED"],CLOSED_STATES=["CLOSED","CANCELLED","WITHDRAWN"];
/**
 * Reply deadline sent with a new referral, by urgency, in hours. M16 requires one and the drawing has no field for it.
 * Industry default (WHO referral guidance: emergency same shift, urgent within 3 days, routine within 2 weeks).
 * TO REGISTER as the facility setting referrals.reply_within_hours (registers/facility-settings.d/) before this ships.
 */
export const REPLY_WITHIN_HOURS:Record<string,number>={EMERGENCY:4,URGENT:72,ROUTINE:336};
/** Administrative reason codes M16 requires on the drawn actions that carry no code of their own (escalation, withdrawal). */
export const ACTION_CODES={urgent:"REFERRER_MARKED_URGENT",withdraw:"REFERRER_WITHDREW",closeRefused:"CLOSED_AFTER_REFUSAL"} as const;

const valid=(r:unknown):r is Row=>!!r&&typeof r==="object"&&typeof (r as Row).id==="string"&&uuid.test((r as Row).id)&&typeof (r as Row).status==="string"&&Number.isSafeInteger((r as Row).version);

/** The facility's referrals (first 100, newest first) and the command scope the service gives this workstation. */
export function useReferralList(){
 const [state,setState]=useState<{phase:Phase;rows:Row[];scope:string;more:boolean}>({phase:"reading",rows:[],scope:"",more:false});
 const [n,setN]=useState(0);
 useEffect(()=>{
  let live=true;
  void api<Page>("GET","page",{query:{limit:100}}).then(r=>{
   if(!live)return;
   if(r.ok&&Array.isArray(r.data?.items))setState({phase:"ready",rows:r.data.items.filter(valid),scope:r.commandScope??"",more:!!r.data.nextCursor});
   // A background read that fails keeps the rows already shown; a first read that fails is said as such, never as an empty list.
   else setState(s=>s.phase==="ready"?s:{phase:r.status===401?"login":r.status===403||r.status===404?"denied":"failed",rows:[],scope:"",more:false});
  });
  return()=>{live=false;};
 },[n]);
 const refresh=useCallback(()=>setN(x=>x+1),[]);
 return {...state,refresh};
}

export type RunResult={ok:true;data:Record<string,unknown>}|{ok:false;message:string};
/** One command through the intent ledger: the key is written before anything is sent, and kept until the service gives a definite answer. */
export function useReferralRun(scope:string,lang:Lang,refresh:()=>void){
 const sending=useRef(false);
 return useCallback(async(route:string,body:Record<string,unknown>):Promise<RunResult>=>{
  const t=WORDS[lang];
  if(sending.current)return {ok:false,message:t.busy};
  if(!/^[a-f0-9]{64}$/.test(scope))return {ok:false,message:t.whyNoScope};
  sending.current=true;
  try{
   const ledger=browserReferralIntents(scope);
   const intent=await ledger.begin(route,body);
   const r=await api<Record<string,unknown>>("POST",route,{body,command:{key:intent.key,scope}});
   if(!r.ok){
    if(r.status===0||r.status>=500)return {ok:false,message:t.uncertain};
    await ledger.finish(intent.key);refresh();
    return {ok:false,message:isStale(r.status,r.error)?t.stale:fill(t.notDone,{why:serverMessage(r.error,lang)})};
   }
   await ledger.finish(intent.key);refresh();
   return {ok:true,data:(r.data&&typeof r.data==="object"?r.data:{}) as Record<string,unknown>};
  }catch(e){return {ok:false,message:e instanceof Error&&e.message==="referral_pending_changed"?t.changed:t.localFailure};}
  finally{sending.current=false;}
 },[scope,lang,refresh]);
}

/** Issued M16 proofs, read once per page and shared by the panels. A failed read is kept as failed, never as "no proof". */
let proofsRead:Promise<EvidenceRow[]|null>|null=null;
export function readIssuedProofs(again=false):Promise<EvidenceRow[]|null>{
 if(again||!proofsRead)proofsRead=listEvidence("M16","ISSUED").then(r=>r.ok?r.value:null).then(v=>{if(!v)proofsRead=null;return v;});
 return proofsRead;
}
const text=(v:unknown)=>typeof v==="string"?v:"";
export type Consent={proofId:string;facility:string;validUntil:string};
/** The patient's issued consents to a referral that are still valid: each gives the receiving facility. */
export function consentsOf(rows:EvidenceRow[],patient:string):Consent[]{
 return rows.filter(r=>r.state==="ISSUED"&&r.kind==="PATIENT_CONSENT"&&!!r.proof_id&&!r.claim.referral_id&&Date.parse(text(r.claim.valid_until))>Date.now()
  &&text(r.claim.patient_ref).toLowerCase()===patient.toLowerCase()&&uuid.test(text(r.claim.recipient_facility)))
  .map(r=>({proofId:r.proof_id!,facility:text(r.claim.recipient_facility).toLowerCase(),validUntil:text(r.claim.valid_until)}));
}
/** The issued attendance proof (FOLLOWUP_VERIFICATION) of one referral, if any. */
export function attendanceProof(rows:EvidenceRow[],referral:Row):string|null{
 const p=rows.find(r=>r.state==="ISSUED"&&r.kind==="FOLLOWUP_VERIFICATION"&&!!r.proof_id&&text(r.claim.referral_id).toLowerCase()===referral.id.toLowerCase()
  &&Date.parse(text(r.claim.valid_until))>Date.now());
 return p?.proof_id??null;
}

/** Patients the doctor can choose: the registry's facility list (the same read as the patient picker). */
export async function readPatients():Promise<string[]|null>{
 const r=await bff<{items?:{patientId?:unknown;identityStatus?:unknown}[]}>("registry","GET","page",{query:{limit:25}});
 if(!r.ok||!Array.isArray(r.data?.items))return null;
 return r.data.items.filter(x=>typeof x.patientId==="string"&&uuid.test(x.patientId)&&x.identityStatus!=="MERGED").map(x=>(x.patientId as string).toLowerCase());
}
/** The visit the referral summary is signed in: the handed visit of this patient, else the patient's most recent visit in the doctor's care. */
export async function latestVisit(patient:string):Promise<string|null|"failed">{
 const r=await bff<{items?:unknown}>("beds","GET","encounter-worklist-patient/"+patient);
 if(!r.ok)return r.status===403||r.status===404?null:"failed";
 const items=Array.isArray(r.data?.items)?r.data.items:null;
 if(!items)return "failed";
 const v=(visitsToRead(items,patient,1) as {encounterId:string}[])[0];
 return v?v.encounterId.toLowerCase():null;
}
/** The referral's history: who prepared it and when it was sent. */
export async function readHistory(id:string):Promise<{creator:string|null;sentAt:string|null}|null>{
 const r=await api<History[]>("GET","history/"+id,{query:{limit:100}});
 if(!r.ok||!Array.isArray(r.data))return null;
 const created=r.data.find(h=>h.from_status==="NONE"),sent=r.data.filter(h=>h.to_status==="SENT").sort((a,b)=>b.version-a.version)[0];
 return {creator:created?.actor_id??null,sentAt:sent?.occurred_at??null};
}
