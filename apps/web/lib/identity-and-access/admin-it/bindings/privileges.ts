/**
 * Register: privileges (Clinical privileges). New privilege and Renew ask the identity service, Approve and Refuse decide there, Withdraw ends it.
 */
import {stateWord as word} from "../../../../components/reliability/state-words";
import {facilityInstant,facilityToday} from "../../../facility-profile";
import {SCREENS} from "../../client";
import {readPeople} from "../../access-people";
import {SPEC} from "../spec.ts";
import {s,stateOf,row,dateOnly,why5,type ActResult,type Binding,type R} from "./shared";
import {choices} from "./choices";
import {withAudit,history,post,screensList,wfPost} from "./identity-calls";

const privilegeState=(st:unknown)=>{const c=s(st).toUpperCase();return c==="PENDING"?"SUBMITTED":c==="REJECTED"?"REJECTED":c==="WITHDRAWN"?"RETIRED":stateOf(c);};
let people=choices([]),procedures=choices([]);
const stored=new Map<string,R>();
const ask=async(x:{subjectId:string;procedureCode:string;credentialRef:string;evidenceRef:string},from:string,to:string):Promise<ActResult>=>{
 const validFrom=facilityInstant(from,"00:00"),validUntil=facilityInstant(to,"23:59");
 return validFrom&&validUntil?post("privileges",{...x,validFrom,validUntil},SCREENS):{ok:false,code:"no_time_zone"};};

export const PRIVILEGES:Binding={
 read:()=>withAudit("privileges"),
 map:(r,ctx)=>{stored.set(s(r.privilege_id),r);
  return row(s(r.privilege_id),privilegeState(r.status),
  {name:ctx.who(r.subject_id),proc:word(ctx.lang,r.procedure_code),cred:s(r.credential_ref),from:dateOnly(r.valid_from,ctx.lang),
   to:dateOnly(r.valid_until,ctx.lang)},
  {title:ctx.who(r.subject_id),at:s(r.valid_until),by:ctx.who(r.requested_by),log:history((r._audit as R[])||[],r.subject_id,ctx)});},
 why:["A privilege is asked for one person and one procedure of the hospital’s list; another person decides it.",
  "Un privilège est demandé pour une personne et un acte de la liste de l’hôpital ; une autre personne le décide."],
 create:{
  load:async()=>{const [names,list]=await Promise.all([readPeople(),screensList("procedures")]);
   if(!names.size||!list.ok)return {code:"list_not_read"};
   /* An empty list was read well: the hospital has not filled it in yet, and trying again would not help. */
   if(!list.items.length)return {code:"no_procedures"};
   people=choices([...names].map(([id,en])=>({id,en})));
   procedures=choices((list.items as string[]).map(c=>({id:c,en:word("en",c),fr:word("fr",c),also:c})));
   return {fields:[...SPEC.screens.privileges.f.map(f=>f.k==="name"?{...f,type:"select" as const,opts:people.opts}:f.k==="proc"?{...f,type:"select" as const,opts:procedures.opts}:f),
    {k:"ev",en:"Where the evidence is kept",fr:"Où se trouve la preuve",type:"text",opts:"",req:true}]};},
  check:v=>!people.idOf(v.name)||!procedures.idOf(v.proc)?"choose_from_list":s(v.to)>s(v.from)?null:"dates",
  run:async v=>ask({subjectId:people.idOf(v.name),procedureCode:procedures.idOf(v.proc),credentialRef:s(v.cred).trim(),evidenceRef:s(v.ev).trim()},s(v.from),s(v.to))},
 acts:{
  ok:{run:async row=>post("privileges/"+row.key+"/decision",{decision:"approve"},SCREENS)},
  no:{run:async (row,v)=>post("privileges/"+row.key+"/decision",{decision:"reject",note:s(v.why).trim()},SCREENS)},
  renew:{about:["This asks for a new privilege with the new end date. The present one runs to its own end.","Ceci demande un nouveau privilège avec la nouvelle échéance. Le privilège actuel court jusqu’à sa propre fin."],
   run:async (row,v)=>{const r=stored.get(row.key);if(!r)return {ok:false,code:"not_found"};
    const today=facilityToday();if(s(v.nto)<=today)return {ok:false,code:"dates"};
    return ask({subjectId:s(r.subject_id),procedureCode:s(r.procedure_code),credentialRef:s(r.credential_ref),evidenceRef:s(r.evidence_ref)},today,s(v.nto));}},
  revoke:{check:why5,run:async (row,v)=>wfPost("withdraw|"+row.key,"privileges/"+row.key+"/withdrawal",{reason:s(v.why).trim().slice(0,500)})}
 }
};
