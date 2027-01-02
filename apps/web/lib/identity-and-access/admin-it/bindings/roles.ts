/**
 * Register: roles (Roles and permissions). One list from two services: the hospital profiles and, after them, the drawn role definitions. Only the
 * definitions (keys starting with "d:") can be decided, changed or retired here.
 */
import {stateWord as word} from "../../../../components/reliability/state-words";
import {s,row,why5,stateOf,arr,type R,type Binding} from "./shared";
import {permissionCount} from "../model.ts";
import {decisionWords} from "../who-decides.ts";
import {grantList,lifecycle,roleCode,wfPost} from "./identity-calls";

/* grant-admin */
const roleDef=new Map<string,R>();
const deciders=(r:R)=>{const other=decisionWords(r.can_be_decided_by_you,r.decision_block);return other?{decides:{ok:other,no:other}}:{};};

export const ROLES:Binding={
 /* Hospital profiles (as before) and, after them, the drawn role definitions of the identity deployable (keys d:...). */
 read:async()=>{
  const [p,life]=await Promise.all([grantList("profiles"),lifecycle()]);
  if(!p.ok)return p;
  return {ok:true,missing:life?undefined:["The described roles that wait for a decision could not be read: only the hospital’s jobs are shown.","Les rôles décrits en attente de décision n’ont pas pu être lus : seuls les postes de l’hôpital sont affichés."],
   items:[...p.items,...(life?.roles??[]).filter(d=>s(d.status)!=="SUPERSEDED").map(d=>({...d,_def:true}))]};},
 create:{about:["This describes a role for another person to approve. It gives nobody any right: a job that gives rights is made under Other forms.",
   "Ceci décrit un rôle qu’une autre personne approuve. Il ne donne aucun droit : un poste qui donne des droits se crée sous Autres formulaires."],
  check:v=>roleCode(v.name).length>=2&&s(v.can).trim()?null:"name",
  run:async v=>wfPost("role|"+roleCode(v.name)+"|"+s(v.can).length,"roles",{roleCode:roleCode(v.name),name:s(v.name).trim().slice(0,120),
   permissions:s(v.can).trim().slice(0,2000),scope:s(v.scope).split("|")[0].trim().slice(0,40)||"Department",
   limits:s(v.limit).trim().slice(0,2000)||undefined})},
 acts:{
  ok:{noReason:true,run:async row=>row.key.startsWith("d:")?wfPost("ok|"+row.key,"roles/"+row.key.slice(2)+"/decision",{approve:true}):{
    ok:false,code:"not_supported"}},
  no:{check:why5,run:async (row,v)=>row.key.startsWith("d:")?wfPost("no|"+row.key,"roles/"+row.key.slice(2)+"/decision",
    {approve:false,note:s(v.why).trim().slice(0,500)}):{ok:false,code:"not_supported"}},
  retire:{check:why5,run:async (row,v)=>row.key.startsWith("d:")?wfPost("retire|"+row.key,"roles/"+row.key.slice(2)+"/retirement",
    {reason:s(v.why).trim().slice(0,500)}):{ok:false,code:"not_supported"}},
  /* Propose a change: the next version of the role with the drawn change added to what it allows; a second person approves it. */
  change:{check:why5,run:async (row,v)=>{const d=roleDef.get(row.key);if(!d)return {ok:false,code:"not_supported"};
   return wfPost("change|"+row.key,"roles",{roleCode:s(d.role_code),name:s(d.name),permissions:(s(d.permissions_text)+"\n"+s(v.what).trim()).slice(0,2000),
    scope:s(d.scope),limits:s(d.limits_text)||undefined,reason:s(v.why).trim().slice(0,500)});}}},
 map:(r,ctx)=>r._def?(roleDef.set("d:"+s(r.definition_id),r),row("d:"+s(r.definition_id),stateOf(r.status),
  {name:s(r.name),can:s(r.permissions_text),scope:s(r.scope),limit:s(r.limits_text)},
  {title:s(r.name)+" (v"+s(r.version)+")",by:ctx.who(r.proposed_by),...deciders(r)})):row(s(r.profile_code),r.active&&r.usable?"ACTIVE":"RETIRED",
 {name:ctx.lang==="fr"?s(r.name_fr):s(r.name_en),can:arr(r.permissions).map(x=>word(ctx.lang,x)).join(", "),scope:"",limit:""},
 /* A real job gives rights to people, so its rights are changed in their own editor; the drawn steps belong to the described roles. */
 {title:ctx.lang==="fr"?s(r.name_fr):s(r.name_en),fixed:true,short:{can:permissionCount(arr(r.permissions).length)},
  extra:[ctx.lang==="fr"?["Changer ses droits","Bouton Autres formulaires de cette page"]:["To change its rights","The button Other forms on this page"]]}),
 why:["A new role is a description that another person approves. The rights of a real job are changed under Other forms.",
  "Un nouveau rôle est une description qu’une autre personne approuve. Les droits d’un vrai poste se changent sous Autres formulaires."]
};
