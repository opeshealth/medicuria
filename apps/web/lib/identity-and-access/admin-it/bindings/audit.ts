/**
 * Registers: audit (Audit search), exports (Audit evidence exports), retention (Retention, holds and disposal) and provenance (Clinical record
 * history). All four read the audit service, where entries are only added.
 */
import {call as audit} from "../../../audit/client";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {whatOf} from "../../../audit/activity";
import {allPages,listOf,row,s,when,stateOf,type ReadResult,type Plain,type Binding} from "./shared";

const auditList=async(path:string,limit:number):Promise<ReadResult>=>listOf(await audit<unknown>("GET",path,{query:{limit}}) as Plain);
const auditPages=(path:string):Promise<ReadResult>=>allPages(async(limit,offset)=>await audit<unknown>("GET",path,{query:{limit,offset}}) as Plain);

export const AUDIT:Binding={
 read:()=>auditList("events",100),
 // Who (name, staff ID, job), what in plain words, about which patient or record, and when it happened.
 map:(r,ctx)=>{const who=ctx.actor?ctx.actor(r.source_actor,r.action):ctx.who(r.source_actor);
  return row(s(r.id),"CHECKED",{who,action:whatOf(s(r.action),ctx.lang),patient:(ctx.record??ctx.patient)(r.subject_ref),
   outcome:word(ctx.lang,r.outcome),at:when(r.occurred_at??r.recorded_at,ctx.lang),policy:"",corr:"",integrity:""},
  {title:who,at:s(r.recorded_at)});},
 patientRefs:r=>[r.subject_ref],
 actorRefs:r=>[r.source_actor,r.subject_ref],
 columns:["at","who","action","patient","outcome"],
 why:["Flagging an entry for follow-up has no service step yet: audit entries are only added.",
  "Signaler une écriture pour suivi n’a pas encore d’étape côté service : le journal n’a que des ajouts."],
 tools:{verify:async items=>{
  const streams=[...new Set(items.map(i=>s(i.stream_id)).filter(Boolean))];
  if(!streams.length)return {ok:true,text:"none"};
  const res=await Promise.all(streams.map(id=>audit<{verified:boolean}>("GET","streams/"+id+"/verify")));
  const failed=res.find(r=>!r.ok);
  if(failed&&!failed.ok)return {ok:false,code:failed.code};
  const bad=res.filter(r=>r.ok&&!r.data.verified).length;
  return {ok:true,text:bad+"/"+streams.length};
 }}
};

export const EXPORTS:Binding={forms:true,
 read:()=>auditPages("exports"),
 map:(r,ctx)=>row(s(r.id),r.status==="REQUESTED"||r.status==="PENDING"?"SUBMITTED":r.status==="APPROVED"?"CHECKED":stateOf(r.status),
  {case:word(ctx.lang,r.purpose),scope:s(r.from_sequence)&&s(r.to_sequence)?s(r.from_sequence)+" - "+s(r.to_sequence):"",redact:word(ctx.lang,r.policy),
   to:word(ctx.lang,r.recipient)},{title:word(ctx.lang,r.purpose),at:s(r.created_at)}),
 why:["An export is asked for from a chosen record with a purpose, recipient and policy code; the drawn case, scope and hiding text are not those, and approving and recording delivery have no step here yet.",
  "Un export se demande depuis un enregistrement choisi avec une finalité, un destinataire et un code de règle ; le dossier, la portée et le masquage dessinés n’en sont pas, et approuver et noter la remise n’ont pas encore d’étape ici."]
};

export const RETENTION:Binding={forms:true,
 read:()=>auditPages("retention/reviews"),
 map:(r,ctx)=>row(s(r.id),stateOf(r.status),{set:word(ctx.lang,r.reason)||"",policy:word(ctx.lang,r.policy),hold:"",count:""},
  {title:word(ctx.lang,r.reason)||word(ctx.lang,r.policy),at:s(r.created_at)}),
 why:["Putting a hold and proposing disposal are made on a chosen record with an authority reference; the drawn forms do not carry it, so no step is sent from here yet.",
  "Poser un gel et proposer une destruction se font sur un enregistrement choisi avec une référence d’autorité ; les formulaires dessinés ne la portent pas, donc aucune étape n’est envoyée d’ici pour le moment."]
};

export const PROVENANCE:Binding={
 read:()=>auditList("provenance",100),
 map:(r,ctx)=>row(s(r.subject_ref),"CHECKED",{record:ctx.patient(r.subject_ref),version:s(r.events),signed:ctx.who(r.last_actor),
   source:word(ctx.lang,r.last_source_id),change:word(ctx.lang,r.last_action)+" · "+word(ctx.lang,r.last_outcome)},
  {title:ctx.patient(r.subject_ref),at:s(r.last_at)}),
 // The record is named by its patient, as in Audit search; nobody recognises the start of an internal reference.
 patientRefs:r=>[r.subject_ref],
 why:["Each row is one audited record with how many changes it has and the last one. The full history of a record is opened on the audit screen. Audit entries are only added, so there is no step here.",
  "Chaque ligne est un dossier audité avec son nombre de changements et le dernier. L’historique complet d’un dossier s’ouvre sur l’écran d’audit. Le journal n’a que des ajouts : aucune étape ici."]
};
