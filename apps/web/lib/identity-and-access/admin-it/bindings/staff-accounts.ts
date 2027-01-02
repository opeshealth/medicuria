/**
 * Registers: accounts (Staff accounts) and onboarding (Onboarding and verification). Both read the same account list; onboarding keeps only the
 * accounts still waiting for the second person.
 */
import {SCREENS,call as access} from "../../client";
import type {Bi} from "../spec-types.ts";
import {s,stateOf,row,joinWords,dateOnly,why5,refusal,type R,type Ctx,type Wire,type Binding} from "./shared";
import {decisionWords} from "../who-decides.ts";
import {history,post,wfPost,roleCode,withAudit,lifecycle} from "./identity-calls";

const accountState=(st:unknown)=>{const c=s(st).toUpperCase();return c==="PENDING_VERIFICATION"?"SUBMITTED":stateOf(c);};
const accountRow=(r:R,ctx:Ctx)=>row(s(r.account_id),accountState(r.status),
 {name:ctx.who(r.subject_id),staff:"",job:joinWords(r.roles,ctx.lang),dept:s(r.organization),phone:"",until:dateOnly(r.expires_at,ctx.lang)},
 {title:ctx.who(r.subject_id),at:s(r.expires_at),by:ctx.who(r.submitted_by),log:history((r._audit as R[])||[],r.subject_id,ctx)});
const decideAccount=(approve:boolean):Wire=>({noReason:!approve,run:async row=>post("accounts/"+row.key+"/verify",{decision:approve?"approve":"reject"},
   SCREENS)});
const openChange=new Map<string,string>();
/** Who takes a waiting change, when the service says it is not this person. */
const otherDecides=new Map<string,Bi>();
const accountChange=(kind:string):Wire=>({check:why5,endsAccount:kind!=="REACTIVATE",run:async (row,v)=>wfPost(kind+"|"+row.key,"accounts/"+row.key+"/changes",
 {kind,reason:s(v.why).trim().slice(0,500),...(kind==="CHANGE_JOB"?{roles:roleCode(v.njob)?[roleCode(v.njob)]:undefined,
    organization:s(v.ndept).split("|")[0].trim()||undefined}:{})})});

/** Approve or refuse: an open reactivation or job change when there is one, otherwise the account itself (as before). */
const decideAccountOrChange=(approve:boolean):Wire=>({noReason:approve,endsAccount:approve,check:v=>approve?null:why5(v),run:async (row,v)=>{
 const ch=openChange.get(row.key);
 if(ch)return wfPost("decide|"+ch,"account-changes/"+ch+"/decision",{approve,note:approve?undefined:s(v.why).trim().slice(0,500)});
 return decideAccount(approve).run(row,v,{} as Ctx);}});

export const ACCOUNTS:Binding={
 read:async()=>{
  const [list,life]=await Promise.all([withAudit("accounts"),lifecycle()]);
  if(!list.ok)return list;
  openChange.clear();otherDecides.clear();
  for(const c of life?.accountChanges??[])if(s(c.status)==="PROPOSED"){openChange.set(s(c.account_id),s(c.change_id));
   const other=decisionWords(c.can_be_decided_by_you,c.decision_block);if(other)otherDecides.set(s(c.account_id),other);}
  return list;},
 map:(r,ctx)=>{const x=accountRow(r,ctx),other=otherDecides.get(x.key);
  return openChange.has(x.key)?{...x,st:"SUBMITTED",change:true,...(other?{decides:{ok:other,no:other}}:{})}:x;},
 why:["An account is prepared from the Human Resources file of the person, on Onboarding; another person approves it.",
  "Un compte se prépare depuis le dossier des ressources humaines, dans Intégration ; une autre personne l’approuve."],
 acts:{
  ok:decideAccountOrChange(true),no:decideAccountOrChange(false),
  suspend:accountChange("SUSPEND"),end:accountChange("CLOSE"),reactivate:accountChange("REACTIVATE"),roles:accountChange("CHANGE_JOB"),
  pin:{
   add:[{k:"kind",en:"Who gives the code",fr:"Qui donne le code",type:"select",opts:"Supervisor|Responsable;IT desk|Service informatique",req:true},
    {k:"reason",en:"Reason (5 to 300 characters)",fr:"Motif (5 à 300 caractères)",type:"text",opts:"",req:true}],
   check:v=>{const t=s(v.reason).trim();return t.length>=5&&t.length<=300?null:"reason";},
   run:async (row,v)=>{
    const r=await access<{code:string;expiresAt:string}>("POST","accounts/"+row.key+"/recovery-code",
     {body:{kind:s(v.kind).startsWith("Supervisor")?"SUPERVISOR":"IT_DESK",reason:s(v.reason).trim()},base:SCREENS});
    return r.ok?{ok:true,shown:{label:row.title??"",value:r.data.code,note:r.data.expiresAt}}:refusal(r);
   }}
 }
};

export const ONBOARDING:Binding={
 read:async()=>{const r=await withAudit("accounts");return r.ok?{ok:true,
   items:r.items.filter(x=>s((x as R).status).toUpperCase()==="PENDING_VERIFICATION")}:r;},
 map:(r,ctx)=>{const a=accountRow(r,ctx);return {...a,st:"OPEN",v:{name:a.v.name,idtype:"",ref:"",verifier:a.by??""}};},
 why:["The service records one verification by a second person that activates the account (Approve on Staff accounts). The drawn identity check, document number and the confirmation step are not separate steps there, and an onboarding is started from an existing staff member.",
  "Le service enregistre une seule vérification par une seconde personne, qui active le compte (Approuver sur Comptes du personnel). Le contrôle d’identité, le numéro de pièce et l’étape de confirmation dessinés n’y sont pas des étapes distinctes, et une intégration part d’un membre du personnel existant."],
 acts:{no:decideAccount(false)}
};
