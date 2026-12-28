/**
 * Registers of the integration service: partners (Partner integrations), apps (Developer applications), integration (Message monitor), mappings
 * (Mapping and contract checks) and replay (Held messages and replay).
 */
import type {Bi} from "../spec-types.ts";
import {api as integrations} from "../../../integrations/client";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {listOf,row,s,stateOf,refusal,type ReadResult,type Plain,type Binding,type ActResult,type R} from "./shared";

const INTEG_WHY:Bi=["Partner steps are made on the integration screens with the service's own codes; the drawn forms are not sent from here yet.",
 "Les étapes partenaires se font sur les écrans d’interopérabilité avec les codes du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const integ=async(route:string):Promise<ReadResult>=>listOf(await integrations<unknown>("GET",route,{query:{limit:100}}) as unknown as Plain);

/* The states of the integration service in the words of the drawing. An unknown one is left to stateOf. */
const PARTNER_STATE:Record<string,string>={VERIFIED:"SUBMITTED",ENABLED:"ACTIVE"};
const APP_STATE:Record<string,string>={APPROVED:"ACTIVE"};
const MAPPING_STATE:Record<string,string>={VALIDATED:"CHECKED",APPROVED:"PUBLISHED"};
const REPLAY_STATE:Record<string,string>={APPROVED_PENDING_DELIVERY:"QUEUED"};

export const PARTNERS:Binding={working:["create","ok","off"],read:()=>integ("partners"),map:(r,ctx)=>row(s(r.id),PARTNER_STATE[s(r.status)]??stateOf(r.status),
  {name:s(r.partner_code),contract:word(ctx.lang,r.partner_type),scope:"",env:"",owner:""},{title:s(r.partner_code),at:s(r.created_at)}),why:INTEG_WHY};

export const APPS:Binding={working:["create","revoke"],
 /* Renew secret (V403): the next credential generation of an approved application, given as the reference of the new secret in the
    hospital's secret store (never the secret); the previous generation is revoked. Never by the person who requested the application. */
 acts:{ok:{noReason:true,run:async row=>integPost("developer_apps/"+row.key+"/approve",{expectedVersion:integVer.get(row.key)??0,proofId:null})},
  rotate:{add:[{k:"ref",en:"Reference of the new secret in the secret store (not the secret)",
     fr:"Référence du nouveau secret dans le coffre (pas le secret)",type:"text",opts:"",req:true}],
  check:v=>/^[A-Za-z0-9._:/-]{8,160}$/.test(s(v.ref).trim())?(s(v.why).trim().length>=5?null:"reason"):"ref",
  run:async (row,v)=>integPost("developer_apps/"+row.key+"/credentials",{credentialRef:s(v.ref).trim(),reason:s(v.why).trim().slice(0,300)})}},
 read:()=>integ("developer_apps"),map:r=>(integVer.set(s(r.id),Number(r.version??0)),row(s(r.id),APP_STATE[s(r.status)]??stateOf(r.status),{name:s(r.app_code),env:"",scopes:"",callback:"",expiry:""},
  {title:s(r.app_code),at:s(r.created_at)})),why:INTEG_WHY};
const integPost=async(route:string,body:object):Promise<ActResult>=>{
 const r=await integrations<unknown>("POST",route,{body});return r.ok?{ok:true}:refusal(r as {ok:false;status:number;code?:string;error?:string});};
const integVer=new Map<string,number>();

/** Why a held message is not offered for sending again, on its record. */
const SENT_AGAIN=(code:string,fr:boolean):[string,string]=>[fr?"Renvoi":"Sending again",
 code==="REQUESTED"?fr?"Déjà demandé : une seconde personne l’approuve dans Rejeu des messages":"Already asked for: a second person approves it in Held messages and replay"
 :code==="UNREAD"?fr?"Les demandes de renvoi n’ont pas pu être lues ; rechargez la page avant de renvoyer":"The requests to send again could not be read; reload the page before sending again"
 :fr?"Déjà approuvé : la remise est sous Autres formulaires":"Already approved: its delivery is under Other forms"];
export const MESSAGES:Binding={
 /* Send again (no duplicate): a replay request in the integration service; a second person approves it on Message replay, and the service
    replays the quarantined message once (its own duplicate check). */
 acts:{retry:{noReason:true,run:async row=>integPost("replay_requests",{messageId:row.key,reasonCode:"OPERATOR_RETRY"})}},
 /* A held message stays held after it was asked for, so the open requests are read too: two approved ones would deliver it twice. */
 read:async()=>{
  const r=await integ("messages");if(!r.ok||!r.items.some(m=>s((m as R).status)==="QUARANTINED"))return r;
  const [asked,dead,plans,tries]=await Promise.all([integ("replay_requests"),integ("dead_letters"),integ("delivery_schedules"),integ("delivery_attempts")]);
  // An attempt that failed for good frees the message only once a person advised sending it again.
  const freed=new Set(dead.ok?dead.items.filter(d=>s((d as R).resolution)==="REPLAY_RECOMMENDED").map(d=>s((d as R).replay_id)):[]);
  // Planned tries that ran out of time before the first one sent nothing: the message may be asked for again.
  if(plans.ok&&tries.ok){
   const tried=new Set(tries.items.map(t=>s((t as R).replay_id)));
   for(const p of plans.items)if(s((p as R).status)==="EXPIRED"&&!tried.has(s((p as R).replay_id)))freed.add(s((p as R).replay_id));
  }
  const open=new Map(asked.ok?asked.items.filter(q=>["REQUESTED","APPROVED_PENDING_DELIVERY"].includes(s((q as R).status))&&!freed.has(s((q as R).id))).map(q=>[s((q as R).message_id),s((q as R).status)]):[]);
  return {...r,items:r.items.map(m=>({...(m as R),_asked:asked.ok?open.get(s((m as R).id))??"":"UNREAD"}))};
 },map:(r,ctx)=>row(s(r.id),stateOf(r.status),
  {corr:s(r.external_event_id),src:s(r.source_system),dst:s(r.target_system),contract:s(r.event_type),err:word(ctx.lang,r.reason_code)},
  {title:s(r.event_type),at:s(r.created_at),/* The service holds a message back before it can be sent again. */...(r.status!=="QUARANTINED"?{}:!r._asked?{also:["retry"]}:{extra:[SENT_AGAIN(s(r._asked),ctx.lang==="fr")]})}),why:INTEG_WHY};

export const MAPPINGS:Binding={working:["create","test","pub","new"],read:()=>integ("mapping_versions"),map:r=>row(s(r.id),MAPPING_STATE[s(r.status)]??stateOf(r.status),{name:s(r.map_code),fields:"",codes:"",ver:s(r.map_version)},
  {title:s(r.map_code),at:s(r.created_at)}),why:INTEG_WHY};

export const REPLAY:Binding={
 /* Approve and Refuse: the integration service's replay review, by someone other than the requester (checked by the service). */
 acts:{ok:{noReason:true,run:async row=>integPost("replay_requests/"+row.key+"/review",{expectedVersion:integVer.get(row.key)??0,approve:true})},
  no:{run:async row=>integPost("replay_requests/"+row.key+"/review",{expectedVersion:integVer.get(row.key)??0,approve:false})}},
 read:()=>integ("replay_requests"),map:(r,ctx)=>(integVer.set(s(r.id),Number(r.version??0)),
  row(s(r.id),REPLAY_STATE[s(r.status)]??stateOf(r.status),{event:"",why:word(ctx.lang,r.reason_code),effect:"",dedup:""},{title:word(ctx.lang,r.reason_code),at:s(r.created_at)})),
 why:INTEG_WHY};
