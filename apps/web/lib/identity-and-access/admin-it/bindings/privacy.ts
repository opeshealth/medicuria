/**
 * Registers: consents (Consent directives), disclosures (Disclosure requests), privacy (Privacy requests and incidents) and erasure (Data erasure
 * requests). The privacy service checks the second person itself.
 */
import {call as privacy} from "../../../privacy/client";
import type {Bi} from "../spec-types.ts";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {allPages,refusal,row,s,stateOf,dateOnly,type ReadResult,type Plain,type R,type ActResult,type Wire,type Binding} from "./shared";

const privacyList=(path:string):Promise<ReadResult>=>allPages(async(limit,offset)=>await privacy<unknown>("GET",path,{query:{limit,offset}}) as Plain);
const PRIVACY_WHY:Bi=["The service takes a chosen patient and coded purpose, recipient and record class; the drawn text fields are not those, and the decisions are made on the current privacy screen.",
 "Le service prend un patient choisi et une finalité, un destinataire et une classe de dossier codés ; les champs libres dessinés n’en sont pas, et les décisions se prennent sur l’écran confidentialité actuel."];

/* Privacy steps: the service keeps a decision code, not free text, so the drawn reason box is not asked; it checks the second person itself. */
const pv=new Map<string,number>();
const pvPost=async(path:string,body:R):Promise<ActResult>=>{
 const r=await privacy<unknown>("POST",path,{body}) as Plain;return r.ok?{ok:true}:refusal(r as {ok:false;status:number;code?:string;error?:string});};
const pvDecide=(path:string,approve:boolean):Wire=>({noReason:true,run:async row=>pvPost(path+"/"+row.key+"/review",
   {expectedVersion:pv.get(row.key)??0,approve,reason:approve?"APPROVED":"REFUSED_BY_REVIEWER"})});

export const CONSENTS:Binding={forms:true,
 read:()=>privacyList("directives"),
 map:(r,ctx)=>{pv.set(s(r.id),Number(r.version));return row(s(r.id),stateOf(r.status),
   {patient:ctx.patient(r.subject_ref),purpose:word(ctx.lang,r.purpose),scope:word(ctx.lang,r.record_class),who:word(ctx.lang,r.recipient),proxy:"",
    until:dateOnly(r.expires_at,ctx.lang),interp:""},{title:word(ctx.lang,r.purpose),at:s(r.created_at)});},
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY,
 acts:{
  /* Drawn as "Withdrawal asked", shown as "Withdraw consent" (model.ts): the service withdraws an active directive at once (status only, never deleted, audited). */
  ask:{noReason:true,about:["This withdraws the consent now. It is kept as withdrawn, never deleted, and nobody else has to confirm it.","Ceci retire le consentement maintenant. Il est gardé comme retiré, jamais supprimé, et personne d’autre n’a à le confirmer."],run:async row=>pvPost("directives/"+row.key+"/revoke",{expectedVersion:pv.get(row.key)??0})},
  revoke:{noReason:true,run:async row=>pvPost("directives/"+row.key+"/revoke",{expectedVersion:pv.get(row.key)??0})}}
};

export const DISCLOSURES:Binding={forms:true,
 read:()=>privacyList("disclosures"),
 map:(r,ctx)=>{pv.set(s(r.id),Number(r.version));return row(s(r.id),r.status==="REQUESTED"||r.status==="PENDING"?"SUBMITTED":stateOf(r.status),
   {who:word(ctx.lang,r.recipient),patient:ctx.patient(r.subject_ref),what:word(ctx.lang,r.record_class),authority:word(ctx.lang,r.purpose),redact:"",
    expiry:dateOnly(r.expires_at,ctx.lang)},{title:word(ctx.lang,r.recipient),at:s(r.created_at)});},
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY,
 acts:{ok:pvDecide("disclosures",true),no:pvDecide("disclosures",false)}
};

export const PRIVACY:Binding={forms:true,
 read:()=>privacyList("cases"),
 map:(r,ctx)=>{pv.set(s(r.id),Number(r.version));return row(s(r.id),stateOf(r.status),
   // The case is about a patient and has a day to answer by: both are shown, so the list can be worked without opening every line.
   {kind:word(ctx.lang,r.category),from:ctx.patient(r.subject_ref),text:word(ctx.lang,r.reason),due:dateOnly(r.due_at,ctx.lang),owner:""},{title:word(ctx.lang,r.category),at:s(r.created_at)});},
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY
};

export const ERASURE:Binding={forms:true,
 read:()=>privacyList("erasure-requests"),
 map:(r,ctx)=>{
  pv.set(s(r.id),Number(r.version));
  return row(s(r.id),r.status==="REQUESTED"||r.status==="PENDING"?"SUBMITTED":r.status==="APPROVED"?"ACTIVE":stateOf(r.status),
   {who:ctx.patient(r.subject_ref),what:word(ctx.lang,r.record_class),basis:word(ctx.lang,r.reason)},
   {title:word(ctx.lang,r.record_class),at:s(r.created_at)});},
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY,
 acts:{ok:pvDecide("erasure-requests",true),no:pvDecide("erasure-requests",false),
  /* Carry out: the reason box holds the fulfilment reference (3 to 160 characters); never by the requester (the service checks). */
  done:{check:v=>{const x=s(v.why).trim();return x.length>=3&&x.length<=160?null:"reason";},
   run:async (row,v)=>pvPost("erasure-requests/"+row.key+"/fulfil",{expectedVersion:pv.get(row.key)??0,fulfilmentRef:s(v.why).trim()})}}
};
