/**
 * What each drawn register of drawing 15 reads and which of its steps reach a service today. Every list here is read from an existing
 * same-origin proxy; nothing is invented. A register with no entry has no list to read and says "Not connected" with the reason.
 * A step with no entry in `acts` is drawn in full but its Save stays off, with the reason. The service, not this file, decides who may do what.
 */
import {call as access,SCREENS} from "../client";
import {call as audit} from "../../audit/client";
import {call as privacy} from "../../privacy/client";
import {api as devices} from "../../devices-and-gateways/client";
import {api as integrations} from "../../integrations/client";
import {call as reliability} from "../../reliability/client";
import {call as fleet} from "../../fleet/client";
import {call as offline} from "../../offline/client";
import {call as content} from "../../content/client";
import {uuidV4} from "../../uuid";
import {mayRead} from "../../app-shell/viewer-access";
import {call as operations,OperationsError} from "../../facility-configuration/api";
import {showDate,showTime} from "../../facility-profile";
import {stateWord as word} from "../../../components/reliability/state-words";
import {titleIn} from "../../service-names";
import {screenPath} from "../../app-shell/workforce-routes.mjs";
import {SPEC} from "./spec.ts";
import type {FieldDef} from "./spec-types.ts";
import type {Bi} from "./spec-types.ts";
import {permissionCount,savedWords} from "./model.ts";
import type {Lang,LogLine,Row} from "./model.ts";

export type Kind="signin"|"forbidden"|"error"|"offline"|"off";
/** stepsUnread: the list was read, but not the steps recorded on its records, so a state may be older than shown. */
export type ReadResult={ok:true;items:unknown[];stepsUnread?:"forbidden"|"error"}|{ok:false;kind:Kind;code:string};
export type Values=Record<string,string|boolean|File|null|undefined>;
export type ActResult={ok:true;shown?:{label:string;value:string;note:string}}|{ok:false;code:string};
export type Ctx={lang:Lang;who:(id:unknown)=>string;patient:(id:unknown)=>string};
export type Wire={
 run:(row:Row,values:Values,ctx:Ctx)=>Promise<ActResult>;
 /** Fields the service needs that the drawing does not have, shown after the drawn ones. */
 add?:FieldDef[];
 /** The service takes no reason here: the drawn reason box is not asked, and the form says so. */
 noReason?:boolean;
 check?:(values:Values,ctx:Ctx)=>string|null;
 /** The step is only written in the record's history: the system does not carry it out. Its button and form say so. */
 recordOnly?:boolean;
 /** Why the step stays record only, shown in its form. */
 recordOnlyWhy?:Bi;
};
export type Binding={
 read:()=>Promise<ReadResult>;
 map:(raw:Record<string,unknown>,ctx:Ctx)=>Row;
 patientRefs?:(raw:Record<string,unknown>)=>unknown[];
 /** Said when the list was read and holds nothing, where a plain "nothing here" would mislead. */
 none?:Bi;
 /** Why the steps and forms that are not connected are not. */
 why:Bi;
 acts?:Record<string,Wire>;
 tools?:Record<string,(items:Record<string,unknown>[],ctx:Ctx,values?:Values)=>Promise<{ok:true;text:string}|{ok:false;code:string}>>;
 /** Fields a tool's service needs that the drawing does not have, shown after the drawn ones. */
 toolAdd?:Record<string,FieldDef[]>;
 /** The drawn create form, when a service takes it as drawn: run gets the drawn values (plus `add`). */
 create?:{run:(values:Values,ctx:Ctx)=>Promise<ActResult>;add?:FieldDef[];check?:(values:Values,ctx:Ctx)=>string|null};
};

const s=(v:unknown)=>v==null?"":String(v);
const arr=(v:unknown):string[]=>Array.isArray(v)?v.map(String):[];
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const plain=(v:unknown)=>{const x=s(v);return UUID.test(x)?"":x;};

const when=(v:unknown,lang:Lang)=>{const x=s(v);if(!x||Number.isNaN(Date.parse(x)))return "";return showTime(x);void lang;};
const dateOnly=(v:unknown,lang:Lang)=>{const x=s(v);if(!x||Number.isNaN(Date.parse(x)))return "";return showDate(x,lang);};
const joinWords=(v:unknown,lang:Lang)=>arr(v).map(x=>word(lang,x)).join(", ");

/** The drawing's state code for a state a service reports; an unknown state keeps its own code. */
const GENERIC:Record<string,string>={
 ACTIVE:"ACTIVE",APPROVED:"CHECKED",VERIFIED:"CHECKED",PENDING:"SUBMITTED",PENDING_VERIFICATION:"SUBMITTED",REQUESTED:"SUBMITTED",SUBMITTED:"SUBMITTED",REVIEWED:"SUBMITTED",SERVICE_REVIEWED:"SUBMITTED",
 PROPOSED:"SUBMITTED",DRAFT:"DRAFT",SERVICE_DRAFT:"DRAFT",PLANNED:"DRAFT",OPEN:"OPEN",REVOKED:"CLOSED",WITHDRAWN:"CLOSED",CLOSED:"CLOSED",EXPIRED:"CLOSED",ENDED:"CLOSED",COMPLETED:"DONE",DONE:"DONE",
 DELIVERED:"DONE",FULFILLED:"DONE",PROCESSED:"DONE",SUCCEEDED:"DONE",RESOLVED:"DONE",ACCEPTED:"CLOSED",REJECTED:"REJECTED",DENIED:"REJECTED",FAILED:"FAILED",FAIL:"FAILED",DOWN:"FAILED",ERROR:"FAILED",
 DEGRADED:"FAILED",RETIRED:"RETIRED",SUPERSEDED:"RETIRED",INACTIVE:"RETIRED",HELD:"HELD",QUARANTINED:"HELD",ESCALATED:"HELD",QUEUED:"QUEUED",RECEIVED:"QUEUED",PUBLISHED:"PUBLISHED",SERVICE_PUBLISHED:"PUBLISHED",
 SUSPENDED:"SUSPENDED",HEALTHY:"ACTIVE",OK:"ACTIVE",READY:"ACTIVE",RUNNING:"OPEN",MITIGATING:"OPEN",ACKNOWLEDGED:"OPEN",MITIGATED:"CHECKED",REOPENED:"OPEN",VALIDATING:"OPEN",STALE:"FAILED"
};
export const stateOf=(code:unknown)=>{const c=s(code).toUpperCase();return GENERIC[c]??(c||"OPEN");};

/** A refused or failed read, as the register's page words it. */
function fromStatus(status:number,code:string):{ok:false;kind:Kind;code:string}{
 const off=/not_configured|not_enabled|gate|unconfigured/.test(code);
 return {ok:false,code,kind:off?"off":status===401?"signin":status===403?"forbidden":status===0||code==="offline"?"offline":"error"};
}
const fromKind=(f:{kind:string;status:number;code:string}):{ok:false;kind:Kind;code:string}=>({ok:false,code:f.code,kind:f.kind==="unauthorized"?"signin":f.kind==="forbidden"?"forbidden":f.kind==="offline"?"offline":f.kind==="notconfigured"?"off":"error"});
const fromThrown=(e:unknown):{ok:false;kind:Kind;code:string}=>e instanceof OperationsError?fromStatus(e.status,e.message):fromStatus(0,"unavailable");
type Plain={ok:true;status:number;data:unknown}|{ok:false;status:number;code?:string;error?:string;kind?:string};
function listOf(r:Plain):ReadResult{
 if(!r.ok){const f=r as {status:number;code?:string;error?:string;kind?:string};return f.kind?fromKind(f as {kind:string;status:number;code:string}):fromStatus(f.status,f.code??f.error??"unavailable");}
 const d=r.data as {items?:unknown[]}|unknown[]|null;
 const items=Array.isArray(d)?d:Array.isArray((d as {items?:unknown[]})?.items)?(d as {items:unknown[]}).items:null;
 return items?{ok:true,items}:{ok:false,kind:"error",code:"invalid_response"};
}
const refusal=(r:{ok:false;status:number;code?:string;error?:string}):ActResult=>({ok:false,code:r.code??r.error??"refused"});

const row=(key:string,st:string,v:Record<string,string>,x:Partial<Row>={}):Row=>({key,st,v,log:[],files:[],...x});

/* ---- M33: accounts, privileges, sessions, emergency access (screens service) and requests, grants, profiles (grant-admin service) ---- */
type R=Record<string,unknown>;
const screensList=async(path:string):Promise<ReadResult>=>listOf(await access<unknown>("GET",path,{base:SCREENS}) as Plain);
/** The answer for a list this person is known not to be allowed to read: it is not asked for. */
const NOT_YOURS:ReadResult={ok:false,kind:"forbidden",code:"authority_denied"};
const grantList=async(path:string):Promise<ReadResult>=>listOf(await access<unknown>("GET",path) as Plain);
const post=async(path:string,body:unknown,base?:string):Promise<ActResult>=>{
 const r=await access<unknown>("POST",path,{body,base});
 return r.ok?{ok:true}:refusal(r);
};
const history=(audit:R[],ref:unknown,ctx:Ctx):LogLine[]=>audit.filter(a=>s(a.subject_ref)===s(ref)).sort((a,b)=>s(a.occurred_at).localeCompare(s(b.occurred_at)))
 .map(a=>({at:when(a.occurred_at,ctx.lang),by:ctx.who(a.actor_id),what:word(ctx.lang,a.kind)}));
const withAudit=async(path:string):Promise<ReadResult>=>{
 const [list,log]=await Promise.all([screensList(path),screensList("audit")]);
 if(!list.ok)return list;
 const entries=log.ok?log.items as R[]:[];
 return {ok:true,items:list.items.map(x=>({...(x as R),_audit:entries}))};
};
const accountState=(st:unknown)=>{const c=s(st).toUpperCase();return c==="PENDING_VERIFICATION"?"SUBMITTED":stateOf(c);};
const accountRow=(r:R,ctx:Ctx)=>row(s(r.account_id),accountState(r.status),{name:ctx.who(r.subject_id),staff:"",job:joinWords(r.roles,ctx.lang),dept:s(r.organization),phone:"",until:dateOnly(r.expires_at,ctx.lang)},
 {title:ctx.who(r.subject_id),at:s(r.expires_at),by:ctx.who(r.submitted_by),log:history((r._audit as R[])||[],r.subject_id,ctx)});
const decideAccount=(approve:boolean):Wire=>({noReason:!approve,run:async row=>post("accounts/"+row.key+"/verify",{decision:approve?"approve":"reject"},SCREENS)});
/* Drawing 15 account and role lifecycle: the identity deployable (staff-signin) through /api/identity-and-access/workforce. */
const WORKFORCE="/api/identity-and-access/workforce/";
const wfIntents=new Map<string,string>();
const wfPost=async(intent:string,path:string,body:R):Promise<ActResult>=>{
 let cmd=wfIntents.get(intent);if(!cmd){cmd=uuidV4();wfIntents.set(intent,cmd);}
 const r=await access<unknown>("POST",path,{body:{...body,commandId:cmd},base:WORKFORCE});
 if(r.ok||(r.status>0&&r.status<500&&r.status!==401))wfIntents.delete(intent);
 return r.ok?{ok:true}:refusal(r);
};
type Lifecycle={roles:R[];accountChanges:R[]};
const lifecycle=async():Promise<Lifecycle|null>=>{const r=await access<Lifecycle>("GET","lifecycle",{base:WORKFORCE});return r.ok?r.data:null;};
/** The service's role code for a drawn job or role name: lower case, words joined by _. */
const roleCode=(v:unknown)=>s(v).split("|")[0].trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,63);
const openChange=new Map<string,string>();
const why5=(v:Values)=>s(v.why).trim().length>=5?null:"reason";
const accountChange=(kind:string):Wire=>({check:why5,run:async (row,v)=>wfPost(kind+"|"+row.key,"accounts/"+row.key+"/changes",
 {kind,reason:s(v.why).trim().slice(0,500),...(kind==="CHANGE_JOB"?{roles:roleCode(v.njob)?[roleCode(v.njob)]:undefined,organization:s(v.ndept).split("|")[0].trim()||undefined}:{})})});
/** Approve or refuse: an open reactivation or job change when there is one, otherwise the account itself (as before). */
const decideAccountOrChange=(approve:boolean):Wire=>({noReason:approve,check:v=>approve?null:why5(v),run:async (row,v)=>{
 const ch=openChange.get(row.key);
 if(ch)return wfPost("decide|"+ch,"account-changes/"+ch+"/decision",{approve,note:approve?undefined:s(v.why).trim().slice(0,500)});
 return decideAccount(approve).run(row,v,{} as Ctx);}});

const ACCOUNTS:Binding={
 read:async()=>{
  const [list,life]=await Promise.all([withAudit("accounts"),lifecycle()]);
  if(!list.ok)return list;
  openChange.clear();
  for(const c of life?.accountChanges??[])if(s(c.status)==="PROPOSED")openChange.set(s(c.account_id),s(c.change_id));
  return list;},
 map:(r,ctx)=>{const x=accountRow(r,ctx);return openChange.has(x.key)?{...x,st:"SUBMITTED"}:x;},
 why:["The service records an account only from a staff member who already exists, with identity, contact and employment references, and a second person verifies it. The drawn forms do not carry these, and suspending, reopening, changing a job and closing an account have no service step yet.",
  "Le service enregistre un compte seulement pour un membre du personnel déjà existant, avec des références d’identité, de contact et d’emploi, qu’une seconde personne vérifie. Les formulaires dessinés ne les portent pas, et suspendre, rouvrir, changer de poste et fermer un compte n’ont pas encore d’étape côté service."],
 acts:{
  ok:decideAccountOrChange(true),no:decideAccountOrChange(false),
  suspend:accountChange("SUSPEND"),end:accountChange("CLOSE"),reactivate:accountChange("REACTIVATE"),roles:accountChange("CHANGE_JOB"),
  pin:{
   add:[{k:"kind",en:"Who gives the code",fr:"Qui donne le code",type:"select",opts:"Supervisor|Responsable;IT desk|Service informatique",req:true},
    {k:"reason",en:"Reason (5 to 300 characters)",fr:"Motif (5 à 300 caractères)",type:"text",opts:"",req:true}],
   check:v=>{const t=s(v.reason).trim();return t.length>=5&&t.length<=300?null:"reason";},
   run:async (row,v)=>{
    const r=await access<{code:string;expiresAt:string}>("POST","accounts/"+row.key+"/recovery-code",{body:{kind:s(v.kind).startsWith("Supervisor")?"SUPERVISOR":"IT_DESK",reason:s(v.reason).trim()},base:SCREENS});
    return r.ok?{ok:true,shown:{label:row.title??"",value:r.data.code,note:r.data.expiresAt}}:refusal(r);
   }}
 }
};
const ONBOARDING:Binding={
 read:async()=>{const r=await withAudit("accounts");return r.ok?{ok:true,items:r.items.filter(x=>s((x as R).status).toUpperCase()==="PENDING_VERIFICATION")}:r;},
 map:(r,ctx)=>{const a=accountRow(r,ctx);return {...a,st:"OPEN",v:{name:a.v.name,idtype:"",ref:"",verifier:a.by??""}};},
 why:["The service records one verification by a second person that activates the account (Approve on Staff accounts). The drawn identity check, document number and the confirmation step are not separate steps there, and an onboarding is started from an existing staff member.",
  "Le service enregistre une seule vérification par une seconde personne, qui active le compte (Approuver sur Comptes du personnel). Le contrôle d’identité, le numéro de pièce et l’étape de confirmation dessinés n’y sont pas des étapes distinctes, et une intégration part d’un membre du personnel existant."],
 acts:{no:decideAccount(false)}
};
const privilegeState=(st:unknown)=>{const c=s(st).toUpperCase();return c==="PENDING"?"SUBMITTED":c==="REJECTED"?"REJECTED":stateOf(c);};
const PRIVILEGES:Binding={
 read:()=>withAudit("privileges"),
 map:(r,ctx)=>row(s(r.privilege_id),privilegeState(r.status),{name:ctx.who(r.subject_id),proc:word(ctx.lang,r.procedure_code),cred:s(r.credential_ref),from:dateOnly(r.valid_from,ctx.lang),to:dateOnly(r.valid_until,ctx.lang)},
  {title:ctx.who(r.subject_id),at:s(r.valid_until),by:ctx.who(r.requested_by),log:history((r._audit as R[])||[],r.subject_id,ctx)}),
 why:["The service asks for a procedure chosen from the hospital's catalogue and an evidence reference, not free text. Renewing and withdrawing a privilege have no service step yet.",
  "Le service demande une procédure choisie dans le catalogue de l’hôpital et une référence de preuve, pas un texte libre. Renouveler et retirer un privilège n’ont pas encore d’étape côté service."],
 acts:{
  ok:{run:async row=>post("privileges/"+row.key+"/decision",{decision:"approve"},SCREENS)},
  no:{run:async (row,v)=>post("privileges/"+row.key+"/decision",{decision:"reject",note:s(v.why).trim()},SCREENS)}
 }
};
const sessionOwner=new Map<string,string>();
const SESSIONS:Binding={
 read:()=>screensList("sessions"),
 // This register is written by the identity sign-in only; the staff ID sign-in keeps its own history per person (staff-signin) and adds no row here.
 none:["No session is recorded in this list. Sign-ins with a staff ID and password or PIN, and one-click job sign-ins, are not recorded here, so people may be signed in now.",
  "Aucune session n’est enregistrée dans cette liste. Les connexions par matricule et mot de passe ou code PIN, et les connexions en un clic par poste, n’y sont pas enregistrées : des personnes peuvent donc être connectées en ce moment."],
 map:(r,ctx)=>(sessionOwner.set(s(r.session_ref),s(r.actor_id)),row(s(r.session_ref),r.revoked_at?"CLOSED":r.active?"ACTIVE":"CLOSED",{who:ctx.who(r.actor_id),device:"",how:word(ctx.lang,r.authenticator),last:when(r.last_activity_at,ctx.lang)},
  {title:ctx.who(r.actor_id),at:s(r.last_activity_at),log:r.revoked_at?[{at:when(r.revoked_at,ctx.lang),by:ctx.who(r.revoked_by),what:ctx.lang==="fr"?"Session retirée":"Session ended",note:s(r.revoke_reason)||undefined}]:[]})),
 why:["The service ends a session. Device lost blocks the device the person last signed in from (sign-in service) and ends their sessions; Unblock lifts it. Nobody blocks their own device.",
  "Le service met fin à une session. Appareil perdu bloque l’appareil de la dernière connexion de la personne (service de connexion) et met fin à ses sessions ; Débloquer lève le blocage. Personne ne bloque son propre appareil."],
 acts:{end:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>post("sessions/"+row.key+"/revoke",{reason:s(v.why).trim()},SCREENS)},
  /* Device lost: block it (V431): the sign-in service blocks the device this person last signed in from and ends their sessions; the session
     is also ended here. The step is kept on the session's history so the row shows Held and offers Unblock. */
  lost:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{
   const owner=sessionOwner.get(row.key);if(!owner||!UUID.test(owner))return {ok:false,code:"not_found"};
   const b=await wfPost("block|"+row.key,"devices/block",{kind:"BLOCK",ownerRef:owner,reason:s(v.why).trim().slice(0,300)});if(!b.ok)return b;
   await post("sessions/"+row.key+"/revoke",{reason:s(v.why).trim()},SCREENS);
   const ref=/^[A-Za-z0-9._:-]{1,80}$/.test(row.key)?row.key:"";
   return ref?opsOnce("step|sessions|"+ref+"|lost","admin-registers/sessions/"+ref+"/steps",{step:"lost",currentState:"ACTIVE",values:{},reason:s(v.why).trim(),subjectActorId:null}):b;}},
  /* Unblock (V431): the sign-in service lifts the block, by someone other than the device's owner. */
  free:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{
   const owner=sessionOwner.get(row.key);if(!owner||!UUID.test(owner))return {ok:false,code:"not_found"};
   const b=await wfPost("unblock|"+row.key,"devices/block",{kind:"UNBLOCK",ownerRef:owner,reason:s(v.why).trim().slice(0,300)});if(!b.ok)return b;
   const ref=/^[A-Za-z0-9._:-]{1,80}$/.test(row.key)?row.key:"";
   return ref?opsOnce("step|sessions|"+ref+"|free","admin-registers/sessions/"+ref+"/steps",{step:"free",currentState:"HELD",values:{},reason:s(v.why).trim(),subjectActorId:null}):b;}}}
};
const reviewState=(st:unknown)=>{const c=s(st).toUpperCase();return c==="PENDING"?"OPEN":c==="ACCEPTED"?"CLOSED":c==="ESCALATED"?"HELD":stateOf(c);};
const minutes=(a:unknown,b:unknown)=>{const x=Date.parse(s(a)),y=Date.parse(s(b));return Number.isNaN(x)||Number.isNaN(y)?"":String(Math.max(0,Math.round((y-x)/60000)));};
const review=(decision:"ACCEPTED"|"ESCALATED"):Wire=>({run:async (row,v)=>post("break-glass/"+row.key+"/review",{decision,note:s(v.why).trim()},SCREENS)});
const EMERGENCY:Binding={
 // Who sees this list is written in the identity database, not in the sign-in: the page asks first what this person may do there.
 read:async()=>{
  const mine=await access<{emergencyAccess?:unknown}>("GET","my-authorities",{base:SCREENS});
  return mine.ok&&Array.isArray(mine.data.emergencyAccess)&&!mine.data.emergencyAccess.length?NOT_YOURS:screensList("break-glass");
 },
 map:(r,ctx)=>row(s(r.grant_id),reviewState(r.review_status),{who:ctx.who(r.actor_id),patient:ctx.patient(r.resource_ref),reason:s(r.reason),mins:minutes(r.granted_at,r.expires_at),did:joinWords(r.permissions,ctx.lang)},
  {title:ctx.who(r.actor_id),at:s(r.granted_at),urgent:Boolean(r.overdue)}),
 patientRefs:r=>[r.resource_ref],
 why:["Closing a case after follow-up has no service step yet.","Clore un dossier après suivi n’a pas encore d’étape côté service."],
 acts:{just:review("ACCEPTED"),mis:review("ESCALATED")}
};
/* grant-admin */
const roleDef=new Map<string,R>();
const ROLES:Binding={
 /* Hospital profiles (as before) and, after them, the drawn role definitions of the identity deployable (keys d:...). */
 read:async()=>{
  const [p,life]=await Promise.all([grantList("profiles"),lifecycle()]);
  if(!p.ok)return p;
  return {ok:true,items:[...p.items,...(life?.roles??[]).filter(d=>s(d.status)!=="SUPERSEDED").map(d=>({...d,_def:true}))]};},
 create:{check:v=>roleCode(v.name).length>=2&&s(v.can).trim()?null:"name",
  run:async v=>wfPost("role|"+roleCode(v.name)+"|"+s(v.can).length,"roles",{roleCode:roleCode(v.name),name:s(v.name).trim().slice(0,120),
   permissions:s(v.can).trim().slice(0,2000),scope:s(v.scope).split("|")[0].trim().slice(0,40)||"Department",limits:s(v.limit).trim().slice(0,2000)||undefined})},
 acts:{
  ok:{noReason:true,run:async row=>row.key.startsWith("d:")?wfPost("ok|"+row.key,"roles/"+row.key.slice(2)+"/decision",{approve:true}):{ok:false,code:"not_supported"}},
  no:{check:why5,run:async (row,v)=>row.key.startsWith("d:")?wfPost("no|"+row.key,"roles/"+row.key.slice(2)+"/decision",{approve:false,note:s(v.why).trim().slice(0,500)}):{ok:false,code:"not_supported"}},
  retire:{check:why5,run:async (row,v)=>row.key.startsWith("d:")?wfPost("retire|"+row.key,"roles/"+row.key.slice(2)+"/retirement",{reason:s(v.why).trim().slice(0,500)}):{ok:false,code:"not_supported"}},
  /* Propose a change: the next version of the role with the drawn change added to what it allows; a second person approves it. */
  change:{check:why5,run:async (row,v)=>{const d=roleDef.get(row.key);if(!d)return {ok:false,code:"not_supported"};
   return wfPost("change|"+row.key,"roles",{roleCode:s(d.role_code),name:s(d.name),permissions:(s(d.permissions_text)+"\n"+s(v.what).trim()).slice(0,2000),
    scope:s(d.scope),limits:s(d.limits_text)||undefined,reason:s(v.why).trim().slice(0,500)});}}},
 map:(r,ctx)=>r._def?(roleDef.set("d:"+s(r.definition_id),r),row("d:"+s(r.definition_id),stateOf(r.status),
  {name:s(r.name),can:s(r.permissions_text),scope:s(r.scope),limit:s(r.limits_text)},{title:s(r.name)+" (v"+s(r.version)+")",by:ctx.who(r.proposed_by)})):row(s(r.profile_code),r.active&&r.usable?"ACTIVE":"RETIRED",{name:ctx.lang==="fr"?s(r.name_fr):s(r.name_en),can:arr(r.permissions).map(x=>word(ctx.lang,x)).join(", "),scope:"",limit:""},{title:ctx.lang==="fr"?s(r.name_fr):s(r.name_en)}),
 why:["A hospital profile has a code, both names, a category, the services it signs in to and its permissions, saved by a second administrator. The drawn role form (actions, scope, restrictions) does not carry those, so creating, changing and retiring a role stay in the profile editor below the page.",
  "Un profil hospitalier a un code, les deux noms, une catégorie, les services de connexion et ses permissions, enregistrés par un second administrateur. Le formulaire de rôle dessiné (actions, portée, restrictions) ne les porte pas : créer, modifier et retirer un rôle restent dans l’éditeur de profils sous la page."]
};
const GRANT_STATE:Record<string,string>={PENDING:"SUBMITTED",APPROVED:"ACTIVE",REJECTED:"REJECTED"};
const REQUESTS:Binding={
 read:()=>grantList("requests"),
 map:(r,ctx)=>row(s(r.request_id),GRANT_STATE[s(r.status).toUpperCase()]??stateOf(r.status),{who:ctx.who(r.actor_id),what:arr(r.permissions).map(x=>word(ctx.lang,x)).join(", "),why:"",days:""},
  {title:ctx.who(r.actor_id),at:s(r.created_at),by:ctx.who(r.requested_by)}),
 why:["The service takes permissions and a shift window, not a free-text access, reason and number of days, so a new request is made from the permissions form below the page. The service keeps no refusal reason, and ending an approved access has no step here.",
  "Le service prend des permissions et une plage de poste, pas un accès, un motif et un nombre de jours en texte libre : une nouvelle demande se fait avec le formulaire de permissions sous la page. Le service ne garde pas de motif de refus, et mettre fin à un accès approuvé n’a pas d’étape ici."],
 acts:{
  ok:{run:async row=>post("requests/"+row.key+"/decision",{decision:"approve"})},
  no:{noReason:true,run:async row=>post("requests/"+row.key+"/decision",{decision:"reject"})}
 }
};
const REVIEWS:Binding={
 read:()=>grantList("grants"),
 map:(r,ctx)=>row(s(r.actor_id),r.active?"OPEN":"CLOSED",{who:ctx.who(r.actor_id),grant:arr(r.permissions).map(x=>word(ctx.lang,x)).join(", "),used:"",due:dateOnly(r.shift_until,ctx.lang)},
  {short:{grant:permissionCount(arr(r.permissions).length)},title:ctx.who(r.actor_id),at:s(r.shift_until),log:r.revoked_at?[{at:when(r.revoked_at,ctx.lang),by:ctx.who(r.revoked_by),what:ctx.lang==="fr"?"Accès retiré":"Access removed",note:s(r.revocation_reason)||undefined}]:[]}),
 why:["The list shows the access held today; the service does not record when it was last used or a periodic review, so Start a review and Keep the access have no step yet. Removing an access works at once.",
  "La liste montre l’accès détenu aujourd’hui ; le service n’enregistre ni le dernier usage ni une revue périodique : Lancer une revue et Maintenir l’accès n’ont pas encore d’étape. Retirer un accès agit tout de suite."],
 acts:{revoke:{
  check:v=>{const at=s(v.at);return at&&at>new Date().toISOString().slice(0,10)?"at":s(v.why).trim().length>=5?null:"reason";},
  run:async (row,v)=>post("grants/revoke",{actorId:row.key,reason:s(v.why).trim()})
 }}
};

/* ---- M34 audit (events, exports, retention) ---- */
const auditList=async(path:string,limit:number):Promise<ReadResult>=>listOf(await audit<unknown>("GET",path,{query:{limit}}) as Plain);
const AUDIT:Binding={
 read:()=>auditList("events",100),
 map:(r,ctx)=>row(s(r.id),"CHECKED",{who:ctx.who(r.source_actor),action:word(ctx.lang,r.action),patient:ctx.patient(r.subject_ref),outcome:word(ctx.lang,r.outcome),at:when(r.recorded_at,ctx.lang),policy:"",corr:"",integrity:""},
  {title:ctx.who(r.source_actor),at:s(r.recorded_at)}),
 patientRefs:r=>[r.subject_ref],
 why:["Flagging an entry for follow-up has no service step yet: audit entries are only added.","Signaler une écriture pour suivi n’a pas encore d’étape côté service : le journal n’a que des ajouts."],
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
const EXPORTS:Binding={
 read:()=>auditList("exports",50),
 map:(r,ctx)=>row(s(r.id),r.status==="REQUESTED"||r.status==="PENDING"?"SUBMITTED":r.status==="APPROVED"?"CHECKED":stateOf(r.status),
  {case:word(ctx.lang,r.purpose),scope:s(r.from_sequence)&&s(r.to_sequence)?s(r.from_sequence)+" - "+s(r.to_sequence):"",redact:word(ctx.lang,r.policy),to:word(ctx.lang,r.recipient)},{title:word(ctx.lang,r.purpose),at:s(r.created_at)}),
 why:["An export is asked for from a chosen record with a purpose, recipient and policy code; the drawn case, scope and hiding text are not those, and approving and recording delivery have no step here yet.",
  "Un export se demande depuis un enregistrement choisi avec une finalité, un destinataire et un code de règle ; le dossier, la portée et le masquage dessinés n’en sont pas, et approuver et noter la remise n’ont pas encore d’étape ici."]
};
const RETENTION:Binding={
 read:()=>auditList("retention/reviews",50),
 map:(r,ctx)=>row(s(r.id),stateOf(r.status),{set:word(ctx.lang,r.reason)||"",policy:word(ctx.lang,r.policy),hold:"",count:""},{title:word(ctx.lang,r.reason)||word(ctx.lang,r.policy),at:s(r.created_at)}),
 why:["Putting a hold and proposing disposal are made on a chosen record with an authority reference; the drawn forms do not carry it, so no step is sent from here yet.",
  "Poser un gel et proposer une destruction se font sur un enregistrement choisi avec une référence d’autorité ; les formulaires dessinés ne la portent pas, donc aucune étape n’est envoyée d’ici pour le moment."]
};

/* ---- M32 consent and privacy ---- */
const privacyList=async(path:string,query:Record<string,string|number>={limit:50}):Promise<ReadResult>=>listOf(await privacy<unknown>("GET",path,{query}) as Plain);
const PRIVACY_WHY:Bi=["The service takes a chosen patient and coded purpose, recipient and record class; the drawn text fields are not those, and the decisions are made on the current privacy screen.","Le service prend un patient choisi et une finalité, un destinataire et une classe de dossier codés ; les champs libres dessinés n’en sont pas, et les décisions se prennent sur l’écran confidentialité actuel."];
/* Privacy steps: the service keeps a decision code, not free text, so the drawn reason box is not asked; it checks the second person itself. */
const pv=new Map<string,number>();
const pvPost=async(path:string,body:R):Promise<ActResult>=>{const r=await privacy<unknown>("POST",path,{body}) as Plain;return r.ok?{ok:true}:refusal(r as {ok:false;status:number;code?:string;error?:string});};
const pvDecide=(path:string,approve:boolean):Wire=>({noReason:true,run:async row=>pvPost(path+"/"+row.key+"/review",{expectedVersion:pv.get(row.key)??0,approve,reason:approve?"APPROVED":"REFUSED_BY_REVIEWER"})});
const CONSENTS:Binding={
 read:()=>privacyList("directives",{limit:100}),
 map:(r,ctx)=>{pv.set(s(r.id),Number(r.version));return row(s(r.id),stateOf(r.status),{patient:ctx.patient(r.subject_ref),purpose:word(ctx.lang,r.purpose),scope:word(ctx.lang,r.record_class),who:word(ctx.lang,r.recipient),proxy:"",until:dateOnly(r.expires_at,ctx.lang),interp:""},{title:word(ctx.lang,r.purpose),at:s(r.created_at)});},
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY,
 acts:{
  /* Withdrawal asked: the service withdraws an active directive at once (status only, never deleted, audited). */
  ask:{noReason:true,run:async row=>pvPost("directives/"+row.key+"/revoke",{expectedVersion:pv.get(row.key)??0})},
  revoke:{noReason:true,run:async row=>pvPost("directives/"+row.key+"/revoke",{expectedVersion:pv.get(row.key)??0})}}
};
const DISCLOSURES:Binding={
 read:()=>privacyList("disclosures"),
 map:(r,ctx)=>{pv.set(s(r.id),Number(r.version));return row(s(r.id),r.status==="REQUESTED"||r.status==="PENDING"?"SUBMITTED":stateOf(r.status),{who:word(ctx.lang,r.recipient),patient:ctx.patient(r.subject_ref),what:word(ctx.lang,r.record_class),authority:word(ctx.lang,r.purpose),redact:"",expiry:dateOnly(r.expires_at,ctx.lang)},{title:word(ctx.lang,r.recipient),at:s(r.created_at)});},
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY,
 acts:{ok:pvDecide("disclosures",true),no:pvDecide("disclosures",false)}
};
const PRIVACY:Binding={
 read:()=>privacyList("cases"),
 map:(r,ctx)=>{pv.set(s(r.id),Number(r.version));return row(s(r.id),stateOf(r.status),{kind:word(ctx.lang,r.category),from:"",text:word(ctx.lang,r.reason),due:"",owner:""},{title:word(ctx.lang,r.category),at:s(r.created_at)});},
 why:PRIVACY_WHY
};
const ERASURE:Binding={
 read:()=>privacyList("erasure-requests"),
 map:(r,ctx)=>{pv.set(s(r.id),Number(r.version));return row(s(r.id),r.status==="REQUESTED"||r.status==="PENDING"?"SUBMITTED":r.status==="APPROVED"?"ACTIVE":stateOf(r.status),{who:ctx.patient(r.subject_ref),what:word(ctx.lang,r.record_class),basis:word(ctx.lang,r.reason)},{title:word(ctx.lang,r.record_class),at:s(r.created_at)});},
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY,
 acts:{ok:pvDecide("erasure-requests",true),no:pvDecide("erasure-requests",false),
  /* Carry out: the reason box holds the fulfilment reference (3 to 160 characters); never by the requester (the service checks). */
  done:{check:v=>{const x=s(v.why).trim();return x.length>=3&&x.length<=160?null:"reason";},run:async (row,v)=>pvPost("erasure-requests/"+row.key+"/fulfil",{expectedVersion:pv.get(row.key)??0,fulfilmentRef:s(v.why).trim()})}}
};

/* ---- M30 clinical content: competencies, terminology, formulary, rule packages ---- */
const contentList=async(path:string,query:Record<string,string|number>={page:0,size:100}):Promise<ReadResult>=>listOf(await content<unknown>("GET",path,{query}) as unknown as Plain);
/** The row version each step must name (optimistic concurrency); kept from the last read, never invented. */
const versions=new Map<string,number>();
const contentPost=async(path:string,body:unknown):Promise<ActResult>=>{const r=await content<unknown>("POST",path,{body});return r.ok?{ok:true}:{ok:false,code:r.code};};
const COMPETENCY:Binding={
 read:async()=>mayRead("competencies")?contentList("governance/competencies"):NOT_YOURS,
 map:(r,ctx)=>{const live=!r.revokedAt&&Date.parse(s(r.validUntil))>Date.now();
  return row(s(r.id),r.revokedAt?"RETIRED":live?"ACTIVE":"CLOSED",{who:ctx.who(r.reviewerId),mod:s(r.moduleId),to:dateOnly(r.validUntil,ctx.lang),ev:[s(r.qualification),s(r.registrationRef),s(r.evidenceRef)].filter(Boolean).join(" · ")},
   {title:ctx.who(r.reviewerId),at:s(r.verifiedAt),by:ctx.who(r.verifiedBy),
    log:r.revokedAt?[{at:when(r.revokedAt,ctx.lang),by:ctx.who(r.revokedBy),what:ctx.lang==="fr"?"Habilitation retirée":"Competency withdrawn",note:s(r.revokeReason)||undefined}]:[]});},
 why:["A competency is recorded already verified by a second person, with a qualification, registration and evidence reference, on the clinical governance screen; the drawn form is not sent from here, so Approve and Refuse have no separate step. Withdrawing works here.",
  "Une habilitation est enregistrée déjà vérifiée par une seconde personne, avec qualification, enregistrement et référence de preuve, sur l’écran de gouvernance clinique ; le formulaire dessiné n’est pas envoyé d’ici, donc Approuver et Refuser n’ont pas d’étape distincte. Retirer fonctionne ici."],
 acts:{revoke:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>contentPost("governance/competencies/"+row.key+"/revoke",{reason:s(v.why).trim()})}}
};
const termSystems=new Map<string,string>();
/** The code system a drawn "System" choice names (ICD-10, LOINC or Local), matched on the system's name or address. */
const termSystem=(v:unknown)=>{const want=s(v).split("|")[0].trim().toLowerCase().replace(/[^a-z0-9]/g,"");if(!want)return "";
 for(const [id,label] of termSystems)if(label.toLowerCase().replace(/[^a-z0-9]/g,"").includes(want))return id;return "";};
const TERMS:Binding={
 read:()=>contentList("code-systems"),
 map:r=>{const ev=(r.effectiveVersion as R)||null;termSystems.set(s(r.id),s(r.name)+" "+s(r.systemUri));return row(s(r.id),ev?"ACTIVE":"DRAFT",{system:s(r.name),code:s(r.systemUri),name:s(r.name),ver:s(ev?.versionLabel),syn:"",map:""},{title:s(r.name),at:s(ev?.effectiveFrom??r.createdAt)});},
 why:["The list shows each code system and its version in use. Terms are added by importing a checked version on the terminology screen; adding a single local term and retiring it have no step here.",
  "La liste montre chaque système de codes et sa version en usage. Les termes s’ajoutent en important une version contrôlée sur l’écran terminologie ; ajouter un terme local isolé et le retirer n’ont pas d’étape ici."],
 /* Add a local term / Retire: one term changed through a new checked version of the code system (clinical-content-core). */
 create:{check:v=>termSystem(v.system)&&/^[A-Za-z0-9._-]{1,64}$/.test(s(v.code).trim())&&s(v.name).trim()?null:"system",
  run:async v=>contentPost("code-systems/"+termSystem(v.system)+"/terms",{code:s(v.code).trim(),displayEn:s(v.name).trim().slice(0,500),displayFr:null,parent:null,
   synonyms:s(v.syn).split(/[;,]/).map(x=>x.trim()).filter(Boolean).slice(0,50)})},
 acts:{retire:{add:[{k:"code",en:"Code of the term to retire",fr:"Code du terme à retirer",type:"text",opts:"",req:true}],
  check:v=>/^[A-Za-z0-9._-]{1,64}$/.test(s(v.code).trim())&&s(v.why).trim().length>=5?null:"code",
  run:async (row,v)=>contentPost("code-systems/"+row.key+"/terms/"+encodeURIComponent(s(v.code).trim())+"/retirement",{reason:s(v.why).trim().slice(0,300)})}}
};
const FORM_STATE:Record<string,string>={APPROVED:"PUBLISHED",WITHDRAWN:"RETIRED",SUPERSEDED:"RETIRED"};
const formDecide=(approve:boolean):Wire=>({noReason:approve,check:v=>approve||s(v.why).trim().length>0?null:"reason",
 run:async (row,v)=>contentPost("formulary/"+row.key+"/decision",{expectedVersion:versions.get("f:"+row.key)??0,approve,note:approve?null:s(v.why).trim().slice(0,300)})});
const formRaw=new Map<string,R>();
const FORMULARY:Binding={
 read:()=>contentList("formulary"),
 map:(r,ctx)=>{versions.set("f:"+s(r.id),Number(r.version));formRaw.set(s(r.id),r);const name=ctx.lang==="fr"?s(r.productDisplayFr)||s(r.productDisplayEn):s(r.productDisplayEn);
  return row(s(r.id),FORM_STATE[s(r.status)]??stateOf(r.status),{name,form:s(r.formulation),routes:word(ctx.lang,r.route),limit:"",ver:s(r.versionNo)},{title:name,at:s(r.updatedAt),by:ctx.who(r.authorId)});},
 why:["A formulary entry names a product from the medicines terminology, one coded route and its limits, made on the formulary screen; the drawn free-text form is not sent from here. Send, Approve, Refuse, Stop and New version work here (the service keeps no reason for stopping; a new version copies the approved entry as a draft).",
  "Une entrée du formulaire désigne un produit de la terminologie des médicaments, une voie codée et ses limites, sur l’écran formulaire ; le formulaire libre dessiné n’est pas envoyé d’ici. Envoyer, Approuver, Refuser, Arrêter et Nouvelle version fonctionnent ici (le service ne garde pas de motif d’arrêt ; une nouvelle version copie l’entrée approuvée en brouillon)."],
 acts:{ok:formDecide(true),no:formDecide(false),
  send:{run:async row=>contentPost("formulary/"+row.key+"/submit",{expectedVersion:versions.get("f:"+row.key)??0})},
  stop:{noReason:true,run:async row=>contentPost("formulary/"+row.key+"/withdraw",{expectedVersion:versions.get("f:"+row.key)??0})},
  /* New version: a new DRAFT entry with the same entry key; the service numbers it and links it to the approved one it supersedes. */
  new:{noReason:true,run:async row=>{const r=formRaw.get(row.key);if(!r)return {ok:false,code:"not_found"};
   return contentPost("formulary",{entryKey:s(r.entryKey),productVersionId:s(r.productVersionId),productCode:s(r.productCode),formulation:s(r.formulation),
    route:s(r.route),permittedUse:s(r.permittedUse),restrictions:arr(r.restrictions)});}}}
};
const PKG_STATE:Record<string,string>={APPROVED:"CHECKED",VALIDATED:"DRAFT",IN_REVIEW:"SUBMITTED",VALIDATION_FAILED:"FAILED",REVOKED:"RETIRED"};
/** Packages read with the rule-package activations in force, so an approved package that is live shows as Active. */
const packagesRead=async():Promise<ReadResult>=>{
 const [p,act]=await Promise.all([contentList("packages"),contentList("activations/active",{})]);
 if(!p.ok)return p;
 const live=act.ok?(act.items as R[]).filter(a=>s(a.subjectType)==="RULE_PACKAGE"):[];
 return {ok:true,items:p.items.map(x=>({...(x as R),_live:live}))};
};
const pkgStatus=new Map<string,string>();
const pkgRow=(r:R,ctx:Ctx)=>{
 const live=((r._live as R[])||[]).find(a=>s(a.subjectKey)===s(r.packageKey));
 versions.set("p:"+s(r.id),Number(r.version));pkgStatus.set(s(r.id),s(r.status));
 if(live){versions.set("a:"+s(r.packageKey),Number(live.version));active.set(s(r.packageKey),s(live.id));}else active.delete(s(r.packageKey));
 const on=live&&s(live.subjectId)===s(r.id);
 return row(s(r.id),on?"ACTIVE":PKG_STATE[s(r.status)]??stateOf(r.status),{name:s(r.packageKey),ver:s(r.versionNo),inv:"",src:s(r.sourceAttribution),dep:""},
  {title:s(r.packageKey),at:s(r.updatedAt),by:ctx.who(r.authorId),extra:[["key",s(r.packageKey)]]});
};
const active=new Map<string,string>();
const pkgKey=(row:Row)=>row.extra?.find(x=>x[0]==="key")?.[1]??row.title??"";
const REVIEW_ADD:FieldDef[]=[
 {k:"role",en:"Review as",fr:"Relecture en tant que",type:"select",opts:"Clinical|Clinique;Policy|Politique",req:true},
 {k:"days",en:"Approval valid for (days, 1 to 365)",fr:"Approbation valable (jours, 1 à 365)",type:"number",opts:"",req:true}];
const reviewCheck=(v:Values)=>{const d=Number(v.days);return Number.isInteger(d)&&d>=1&&d<=365?null:"days";};
const pkgReview=(approve:boolean):Wire=>({add:REVIEW_ADD,check:v=>reviewCheck(v)??(approve||s(v.why).trim()?null:"reason"),
 run:async (row,v)=>contentPost("packages/"+row.key+"/review",{expectedVersion:versions.get("p:"+row.key)??0,role:s(v.role).startsWith("Policy")?"POLICY":"CLINICAL",approve,
  reason:approve?(s(v.why).trim()||"Approved"):s(v.why).trim().slice(0,500),validForDays:Number(v.days)})});
const RULES:Binding={
 read:packagesRead,map:(r,ctx)=>pkgRow(r,ctx),
 why:["Writing a package and its rules is made on the content package screen with its definition and test cases; the drawn create form is not sent from here. Send runs the package's test cases and, when they pass, sends it for review; Approve and Refuse record a clinical or policy review by someone other than the author; Activate and Roll back use the activation record.",
  "Écrire un paquet et ses règles se fait sur l’écran des paquets de contenu avec sa définition et ses cas d’essai ; le formulaire de création dessiné n’est pas envoyé d’ici. Envoyer exécute les cas d’essai et, s’ils passent, envoie le paquet en relecture ; Approuver et Refuser enregistrent une relecture clinique ou politique par une autre personne que l’auteur ; Activer et Revenir en arrière utilisent l’enregistrement d’activation."],
 acts:{
  send:{run:async row=>{
   let st=pkgStatus.get(row.key);
   if(st==="DRAFT"){const r=await content<{status?:string;version?:number}>("POST","packages/"+row.key+"/validate",{body:{expectedVersion:versions.get("p:"+row.key)??0}});
    if(!r.ok)return {ok:false,code:r.code};st=s(r.data?.status);if(st!=="VALIDATED")return {ok:false,code:"validation_failed"};versions.set("p:"+row.key,Number(r.data?.version??(versions.get("p:"+row.key)??0)+1));}
   return contentPost("packages/"+row.key+"/submit",{expectedVersion:versions.get("p:"+row.key)??0});}},
  ok:pkgReview(true),no:pkgReview(false),
  on:{run:async row=>{const r=await content<unknown>("POST","activations",{body:{subjectType:"RULE_PACKAGE",subjectId:row.key,expectedActiveId:active.get(pkgKey(row))??null}});return r.ok?{ok:true}:{ok:false,code:r.code};}},
  back:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{const id=active.get(pkgKey(row));if(!id)return {ok:false,code:"not_found"};
   return contentPost("activations/"+id+"/rollback",{expectedVersion:versions.get("a:"+pkgKey(row))??0,reason:s(v.why).trim()});}}
 }
};
const VAL_STATE:Record<string,string>={VALIDATED:"OPEN",VALIDATION_FAILED:"OPEN",IN_REVIEW:"OPEN",APPROVED:"CLOSED"};
const VALIDATIONS:Binding={
 read:async()=>{const r=await packagesRead();return r.ok?{ok:true,items:r.items.filter(x=>Object.hasOwn(VAL_STATE,s((x as R).status)))}:r;},
 map:(r,ctx)=>{const base=pkgRow(r,ctx);const failed=s(r.status)==="VALIDATION_FAILED";
  return {...base,st:VAL_STATE[s(r.status)]??"OPEN",v:{pkg:s(r.packageKey)+" v"+s(r.versionNo),cases:"",failed:failed?(ctx.lang==="fr"?"Oui":"Yes"):(ctx.lang==="fr"?"Aucun":"None")},urgent:failed};},
 why:["The list shows rule packages whose test cases have run: failed, passed, in review or approved. The test cases run when a package is sent (Clinical rule packages); a separate test-run record has no step. Clinical sign-off is the clinical review of a package in review, by someone other than its author.",
  "La liste montre les paquets de règles dont les cas d’essai ont été exécutés : échoués, réussis, en relecture ou approuvés. Les cas d’essai s’exécutent à l’envoi d’un paquet (Règles cliniques) ; un enregistrement d’essai séparé n’a pas d’étape. La signature clinique est la relecture clinique d’un paquet en relecture, par une autre personne que son auteur."],
 acts:{sign:{add:[REVIEW_ADD[1]],check:v=>reviewCheck(v),
  run:async (row,v)=>pkgStatus.get(row.key)!=="IN_REVIEW"?{ok:false,code:"invalid_transition"}:contentPost("packages/"+row.key+"/review",{expectedVersion:versions.get("p:"+row.key)??0,role:"CLINICAL",approve:true,reason:"Clinical sign-off: no failure left open",validForDays:Number(v.days)})}}
};

/* ---- M31 document templates and M37 notification routing and delivery (operations service) ---- */
const opsIntents=new Map<string,string>();
const opsTransition=async(module:string,row:Row,action:string,fields:Record<string,unknown>={}):Promise<ActResult>=>{
 const intent=module+"|"+row.key+"|"+action;let cmd=opsIntents.get(intent);if(!cmd){cmd=uuidV4();opsIntents.set(intent,cmd);}
 try{await operations(module+"/items/"+row.key+"/transitions",{method:"POST",body:{action,expectedVersion:versions.get("o:"+row.key)??0,commandId:cmd,fields}});opsIntents.delete(intent);return {ok:true};}
 catch(e){if(e instanceof OperationsError&&e.status>0&&e.status<500&&e.status!==401)opsIntents.delete(intent);return {ok:false,code:e instanceof OperationsError?e.message:"unavailable"};}
};
const opsPost=async(path:string,body:unknown):Promise<ActResult>=>{try{await operations(path,{method:"POST",body});return {ok:true};}catch(e){return {ok:false,code:e instanceof OperationsError?e.message:"unavailable"};}};
const tplFields=new Map<string,R>();
const opsCreate=async(module:string,recordType:string,fields:R,intentKey:string):Promise<ActResult>=>{
 const intent=module+"|"+intentKey;let cmd=opsIntents.get(intent);if(!cmd){cmd=uuidV4();opsIntents.set(intent,cmd);}
 try{await operations(module+"/items",{method:"POST",body:{recordType,commandId:cmd,fields}});opsIntents.delete(intent);return {ok:true};}
 catch(e){if(e instanceof OperationsError&&e.status>0&&e.status<500&&e.status!==401)opsIntents.delete(intent);return {ok:false,code:e instanceof OperationsError?e.message:"unavailable"};}
};
/** One command id per intended step, kept until the service answers, so a retry after a lost reply makes no duplicate. */
const intentOf=(k:string)=>{let c=opsIntents.get(k);if(!c){c=uuidV4();opsIntents.set(k,c);}return c;};
const opsOnce=async(intent:string,path:string,body:R):Promise<ActResult>=>{
 const r=await opsPost(path,{...body,commandId:intentOf(intent)});if(r.ok||!/unavailable|^5/.test(r.code))opsIntents.delete(intent);return r;};
const TPL_STATE:Record<string,string>={DRAFT:"DRAFT",APPROVED:"SUBMITTED",PUBLISHED:"PUBLISHED",RETIRED:"RETIRED"};
const TEMPLATES:Binding={
 read:async()=>{try{const items=await operations<{id:string;recordType:string}[]>("M31/items?limit=100");return {ok:true,items:items.filter(i=>i.recordType==="TEMPLATE")};}catch(e){return fromThrown(e);}},
 map:(r,ctx)=>{const f=(r.fields as R)||{};versions.set("o:"+s(r.id),Number(r.version));tplFields.set(s(r.id),f);const name=plain(f.title)||plain(f.templateRef);
  return row(s(r.id),TPL_STATE[s(r.status)]??stateOf(r.status),{name,module:plain(f.description),lang:word(ctx.lang,f.language),sections:"",rules:"",keep:s(f.retentionPeriodMonths)?String(Math.round(Number(f.retentionPeriodMonths)/12)):""},{title:name});},
 why:["Templates are designed (sections, fields, both languages) on the template designer screen; the drawn create form is not sent from here. Send for approval records the approval by a second person, Approve publishes it, Refuse (a second person) keeps it as refused, New version starts a draft naming the one it replaces, and Withdraw retires it.",
  "Les modèles se conçoivent (sections, champs, deux langues) sur l’écran de conception des modèles ; le formulaire de création dessiné n’est pas envoyé d’ici. Envoyer enregistre l’approbation par une seconde personne, Approuver le publie, Refuser (une seconde personne) le garde comme refusé, Nouvelle version ouvre un brouillon qui le remplace et Retirer le retire."],
 acts:{send:{run:async row=>opsTransition("M31",row,"APPROVE")},ok:{run:async row=>opsTransition("M31",row,"PUBLISH")},retire:{noReason:true,run:async row=>opsTransition("M31",row,"RETIRE")},
  /* Refuse: second person (the service refuses the last actor), status only; the refused template stays as evidence. */
  no:{noReason:true,run:async row=>opsTransition("M31",row,"REJECT")},
  /* New version: a new DRAFT template naming the one it supersedes, with the reason as amendment reason. */
  new:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{const f=tplFields.get(row.key);if(!f)return {ok:false,code:"not_found"};
   const keep=["title","templateRef","schemaVersion","description","retentionCode","language","fieldSchemaDigest","retentionPeriodMonths","reviewBasisRef","renderVersion"];
   const fields:R={};for(const k of keep)if(f[k]!=null&&f[k]!=="")fields[k]=f[k];
   fields.supersedesTemplateRef=row.key;fields.amendmentReason=s(v.why).trim().slice(0,300);
   return opsCreate("M31","TEMPLATE",fields,"new|"+row.key);}}}
};
const routeKey=new Map<string,{roleKey:string;version:number}>();
const routeRaw=new Map<string,R>();
const MESSAGE_ROUTES:Binding={
 read:async()=>{try{return {ok:true,items:await operations<unknown[]>("connectors/M37/role-routes")};}catch(e){return fromThrown(e);}},
 map:(r,ctx)=>{const k=s(r.roleKey)+":"+s(r.version);routeKey.set(k,{roleKey:s(r.roleKey),version:Number(r.version)});
  routeRaw.set(k,r);
  return row(k,stateOf(r.status),{purpose:word(ctx.lang,r.roleKey),fr:"",en:"",channel:"",to:String(arr(r.resourceIds).length),esc:s(r.escalationRef)},{title:word(ctx.lang,r.roleKey),by:ctx.who(r.proposedBy)});},
 why:["The list shows the routing of messages to each role and its escalation. A route is proposed on the notification settings screen with the people it reaches; Approve activates it, by someone other than who proposed it. Refuse (by someone other than the proposer) and Stop keep a reason; Change proposes the next version with the same people for a second person to approve. Message wording is kept in the message catalogue, so the drawn wording form has no step here.",
  "La liste montre l’acheminement des messages vers chaque rôle et son escalade. Un acheminement se propose sur l’écran des paramètres de notification avec les personnes visées ; Approuver l’active, par une autre personne que celle qui l’a proposé. Refuser (par une autre personne que celle qui a proposé) et Arrêter gardent un motif ; Modifier propose la version suivante avec les mêmes personnes, à approuver par une seconde personne. Le texte des messages est dans le catalogue des messages : le formulaire de texte dessiné n’a pas d’étape ici."],
 acts:{ok:{run:async row=>{const k=routeKey.get(row.key);return k?opsPost("connectors/M37/role-routes/activate",k):{ok:false,code:"not_found"};}},
  /* Refuse: a second person (never the proposer); Stop: status only, never deleted. Both keep the reason. */
  no:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{const k=routeKey.get(row.key);return k?opsOnce("reject|"+row.key,"connectors/M37/role-routes/reject",{...k,reason:s(v.why).trim().slice(0,300)}):{ok:false,code:"not_found"};}},
  off:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{const k=routeKey.get(row.key);return k?opsOnce("retire|"+row.key,"connectors/M37/role-routes/retire",{...k,reason:s(v.why).trim().slice(0,300)}):{ok:false,code:"not_found"};}},
  /* Change: proposes the next version with the same people and escalation; a second person approves it. */
  change:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{const r=routeRaw.get(row.key);if(!r)return {ok:false,code:"not_found"};
   return opsPost("connectors/M37/role-routes",{roleKey:s(r.roleKey),resourceIds:arr(r.resourceIds),escalationRef:s(r.escalationRef),reason:s(v.why).trim().slice(0,300)});}}}
};
const DELIVERY:Binding={
 read:async()=>{try{
  const [q,told]=await Promise.all([operations<R[]>("connectors/M37/queue?state=DEAD_LETTERED&limit=100"),operations<R[]>("connectors/M37/told-another-way").catch(()=>[] as R[])]);
  const by=new Map(told.map(x=>[s(x.item_id),x]));
  return {ok:true,items:q.map(x=>({...x,_told:by.get(s(x.item_id))??null}))};}catch(e){return fromThrown(e);}},
 map:(r,ctx)=>row(s(r.item_id),r._told?"CLOSED":"FAILED",{msg:plain(r.template_ref),to:word(ctx.lang,r.channel),tries:s(r.delivery_attempts)+(r.max_attempts!=null?" / "+s(r.max_attempts):""),err:word(ctx.lang,r.last_error_code),owner:""},
  {title:plain(r.template_ref)||word(ctx.lang,r.channel),at:s(r.dead_lettered_at??r.created_at),urgent:Boolean(r.escalated_at)&&!r._told,
   extra:r._told?[[ctx.lang==="fr"?"Informé autrement":"Told another way",s((r._told as R).how)]]:undefined,
   log:r._told?[{at:when((r._told as R).recorded_at,ctx.lang),by:ctx.who((r._told as R).actor_id),what:ctx.lang==="fr"?"Informé autrement":"Told another way",note:s((r._told as R).how)}]:[]}),
 why:["The list shows messages that could not be delivered after every attempt. Try again sends one back to the queue with a reason. Told another way records how the person was reached; the failed message is kept as evidence. The service does not record an owner.",
  "La liste montre les messages non remis après tous les essais. Réessayer en renvoie un dans la file avec un motif. Informé autrement enregistre comment la personne a été jointe ; le message en échec est gardé comme preuve. Le service n’enregistre pas de responsable."],
 acts:{again:{add:[{k:"reason",en:"Reason (8 to 200 characters)",fr:"Motif (8 à 200 caractères)",type:"text",opts:"",req:true}],
  check:v=>{const x=s(v.reason).trim();return x.length>=8&&x.length<=200?null:"reason";},
  run:async (row,v)=>opsPost("connectors/M37/"+row.key+"/redrive",{reason:s(v.reason).trim()})},
  call:{noReason:true,check:v=>{const x=s(v.how).trim();return x.length>=3&&x.length<=200?null:"how";},
   run:async (row,v)=>opsOnce("told|"+row.key,"connectors/M37/"+row.key+"/told-another-way",{how:s(v.how).trim()})}}
};

/* ---- M34 record history across records ---- */
const PROVENANCE:Binding={
 read:()=>auditList("provenance",100),
 map:(r,ctx)=>row(s(r.subject_ref),"CHECKED",{record:s(r.subject_ref).slice(0,8),version:s(r.events),signed:ctx.who(r.last_actor),source:word(ctx.lang,r.last_source_id),change:word(ctx.lang,r.last_action)+" · "+word(ctx.lang,r.last_outcome)},
  {title:s(r.subject_ref).slice(0,8),at:s(r.last_at)}),
 why:["Each row is one audited record with how many changes it has and the last one. The full history of a record is opened on the audit screen. Audit entries are only added, so there is no step here.",
  "Chaque ligne est un dossier audité avec son nombre de changements et le dernier. L’historique complet d’un dossier s’ouvre sur l’écran d’audit. Le journal n’a que des ajouts : aucune étape ici."]
};

/* ---- M40 service interruptions ---- */
const todayAt=(hhmm:unknown)=>{const m=/^(\d{2}):(\d{2})$/.exec(s(hhmm));if(!m)return null;const d=new Date();d.setHours(Number(m[1]),Number(m[2]),0,0);return d.toISOString();};
const INTERRUPTION_STATE:Record<string,string>={OPEN:"OPEN",RESTORED:"CHECKED",CLOSED:"CLOSED"};
const INTERRUPTIONS:Binding={
 read:()=>pageList(reliability("GET","interruptions",{query:{page:0,size:100}})),
 map:(r,ctx)=>{versions.set("i:"+s(r.id),Number(r.version));
  return row(s(r.id),INTERRUPTION_STATE[s(r.status)]??stateOf(r.status),{what:s(r.affected),local:s(r.stillWorks),paper:s(r.downtimeProcedure),since:when(r.startedAt,ctx.lang)},
   {title:s(r.affected),at:s(r.startedAt),by:ctx.who(r.declaredBy),urgent:s(r.status)==="OPEN",
    log:[...(r.restoredAt?[{at:when(r.restoredAt,ctx.lang),by:ctx.who(r.restoredBy),what:ctx.lang==="fr"?"Service rétabli":"Service restored"}]:[]),
     ...(r.closedAt?[{at:when(r.closedAt,ctx.lang),by:ctx.who(r.closedBy),what:ctx.lang==="fr"?"Saisies papier reprises":"Paper entries caught up"}]:[])]});},
 why:["Declaring, restoring and closing an interruption are recorded by the reliability service; each step is audited.","Déclarer, rétablir et clore une interruption sont enregistrés par le service de fiabilité ; chaque étape est auditée."],
 create:{check:v=>todayAt(v.since)?null:"since",
  run:async v=>{const r=await reliability<unknown>("POST","interruptions",{body:{affected:s(v.what).trim(),stillWorks:s(v.local).trim(),downtimeProcedure:s(v.paper).trim(),startedAt:todayAt(v.since)}});return r.ok?{ok:true}:{ok:false,code:r.code};}},
 acts:{
  back:{noReason:true,check:v=>todayAt(v.at)?null:"at",run:async (row,v)=>{const r=await reliability<unknown>("POST","interruptions/"+row.key+"/restoration",{body:{expectedVersion:versions.get("i:"+row.key)??0,restoredAt:todayAt(v.at)}});return r.ok?{ok:true}:{ok:false,code:r.code};}},
  close:{noReason:true,run:async row=>{const r=await reliability<unknown>("POST","interruptions/"+row.key+"/closure",{body:{expectedVersion:versions.get("i:"+row.key)??0}});return r.ok?{ok:true}:{ok:false,code:r.code};}}
 }
};

/* ---- M29 facility ---- */
type Node={id:string;key:string;recordType:string;status:string;title:string;parentKey:string|null;departmentRef:string;effectiveAt:string};
type Item={id:string;recordType:string;status:string;version:number;fields:Record<string,unknown>};
const opsRead=async<T,>(path:string):Promise<{ok:true;data:T}|{ok:false;kind:Kind;code:string}>=>{try{return {ok:true,data:await operations<T>(path)};}catch(e){return fromThrown(e);}};
const FACILITY_WHY:Bi=["Facility changes go through the draft, review and publication steps of the hospital settings screens; the drawn forms are not sent from here yet.","Les changements de l’établissement passent par les étapes brouillon, relecture et publication des écrans de paramètres de l’hôpital ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const nodeRow=(n:Node,all:Node[],ctx:Ctx)=>{
 const parent=all.find(x=>x.key===n.parentKey);const dept=all.find(x=>x.key===n.departmentRef||x.id===n.departmentRef);
 return row(n.id,stateOf(n.status),{name:titleIn(n.title,ctx.lang),kind:word(ctx.lang,n.recordType),parent:titleIn(parent?.title??"",ctx.lang),owner:"",code:n.key,parentDept:titleIn(dept?.title??"",ctx.lang),type:word(ctx.lang,n.recordType),from:dateOnly(n.effectiveAt,ctx.lang)},{title:titleIn(n.title,ctx.lang),at:n.effectiveAt});
};
const hierarchyRead=async():Promise<ReadResult>=>{const r=await opsRead<{nodes:Node[]}>("M29/hierarchy");return r.ok?{ok:true,items:r.data.nodes}:r;};
const FACILITY:Binding={read:hierarchyRead,map:(r,ctx)=>nodeRow(r as unknown as Node,[],ctx),why:FACILITY_WHY};
const LOCATIONS:Binding={
 read:async()=>{const r=await hierarchyRead();if(!r.ok)return r;const all=r.items as Node[];return {ok:true,items:all.filter(n=>/ROOM|WARD|LOCATION|BED|COUNTER|THEATRE|THEATER|STORE|CLINIC|BAY|UNIT/i.test(n.recordType)).map(n=>({...n,_all:all}))};},
 /* A place of the hospital structure is put into use by the publication of the hospital settings (a second person), never from this list. */
 map:(r,ctx)=>({...nodeRow(r as unknown as Node,(r._all as Node[])||[],ctx),fixed:true,
  extra:[[ctx.lang==="fr"?"Mise en service":"Put into use",ctx.lang==="fr"?"Par publication dans les paramètres de l’hôpital, avec une seconde personne":"By publication in the hospital settings, with a second person"]],
  link:{label:ctx.lang==="fr"?"Ouvrir la publication":"Open the publication page",href:screenPath("M29-S04")}}),why:FACILITY_WHY
};
const itemState=(st:string)=>({DRAFT:"DRAFT",SERVICE_DRAFT:"DRAFT",REVIEWED:"SUBMITTED",SERVICE_REVIEWED:"SUBMITTED",PUBLISHED:"PUBLISHED",SERVICE_PUBLISHED:"PUBLISHED",SUPERSEDED:"RETIRED"} as Record<string,string>)[st]??stateOf(st);
const itemsRead=async():Promise<{ok:true;items:Item[]}|{ok:false;kind:Kind;code:string}>=>{const r=await opsRead<Item[]>("M29/items?limit=100");return r.ok?{ok:true,items:r.data}:r;};
const SERVICES:Binding={
 read:async()=>{const r=await itemsRead();return r.ok?{ok:true,items:r.items.filter(i=>/SERVICE/i.test(i.recordType))}:r;},
 map:r=>{const i=r as unknown as Item;const f=i.fields||{};return row(i.id,itemState(i.status),{name:plain(f.title),dept:plain(f.department)||plain(f.departmentRef),who:"",price:s(f.fee??f.price??"")},{title:plain(f.title)});},
 why:FACILITY_WHY
};
const PUBLICATIONS:Binding={
 read:async()=>{const r=await itemsRead();return r.ok?{ok:true,items:r.items}:r;},
 map:(r,ctx)=>{const i=r as unknown as Item;const f=i.fields||{};const t=plain(f.title)||word(ctx.lang,i.recordType);return row(i.id,itemState(i.status),{what:t,impact:"",at:"",back:""},{title:t});},
 why:["Approving, refusing and rolling back a change are decided on the configuration impact screen, which shows what a change touches before it is published.","Approuver, refuser et annuler un changement se décident sur l’écran d’impact de configuration, qui montre ce qu’un changement touche avant publication."]
};

/* ---- M36 devices, M35 integrations ---- */
const dev=async(route:string,query:Record<string,string|number>={limit:100}):Promise<ReadResult>=>listOf(await devices<unknown>("GET",route,{query}) as unknown as Plain);
const DEVICES_WHY:Bi=["Device steps are made on the device screens with the service's own codes (decision, reason code, key); the drawn forms are not sent from here yet.","Les étapes sur les appareils se font sur les écrans appareils avec les codes du service (décision, code de motif, clé) ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const devVer=new Map<string,number>();
/** A service reason code from the drawn reason: letters, digits and _.:/- only, at most 80 characters. */
const codeOf=(v:unknown)=>s(v).trim().replace(/\s+/g,"_").replace(/[^A-Za-z0-9_.:/-]/g,"").slice(0,80);
const devPost=async(route:string,body:Record<string,unknown>):Promise<ActResult>=>{const r=await devices<unknown>("POST",route,{body});return r.ok?{ok:true}:{ok:false,code:r.error};};
const DEVICES:Binding={
 read:async()=>{
  const [d,g]=await Promise.all([dev("devices"),dev("gateways")]);
  if(!d.ok)return d;
  return {ok:true,items:[...d.items.map(x=>({...(x as R),_kind:"device"})),...(g.ok?g.items.map(x=>({...(x as R),_kind:"gateway"})):[])]};
 },
 map:(r,ctx)=>r._kind==="gateway"
  ?row("g:"+s(r.gateway_id??r.gateway_ref),stateOf(r.status_code),{name:s(r.gateway_ref),loc:s(r.location_ref),fw:"",seen:when(r.reported_at,ctx.lang),net:word(ctx.lang,r.connectivity)},{title:s(r.gateway_ref),at:s(r.reported_at)})
  :(devVer.set("d:"+s(r.device_id),Number(r.version)),row("d:"+s(r.device_id),r.state==="QUARANTINED"?"HELD":stateOf(r.state),{name:s(r.vendor_ref)+" / "+s(r.model_ref)+" · "+s(r.serial_ref),loc:s(r.location_ref),fw:s(r.firmware_ref),seen:when(r.last_seen_at,ctx.lang),net:word(ctx.lang,r.connectivity)},{title:s(r.serial_ref),at:s(r.last_seen_at)})),
 why:DEVICES_WHY,
 acts:{
  /* Take out of use: RETIRE with the reason as the service's reason code (status only, never deleted). Gateways have no such step. */
  off:{check:v=>codeOf(v.why).length>=3?null:"reason",run:async (row,v)=>row.key.startsWith("d:")?devPost("devices/"+row.key.slice(2)+"/actions",{action:"RETIRE",expectedVersion:devVer.get(row.key)??0,reasonCode:codeOf(v.why),locationRef:null})
   /* A gateway has no retire step in the device service: Take out of use is recorded on its record (drawn steps, V1241). */
   :opsOnce("step|devices|"+row.key+"|off","admin-registers/devices/"+row.key+"/steps",{step:"off",currentState:row.st,values:{},reason:s(v.why).trim(),subjectActorId:null})
    .then((r):ActResult=>r.ok?{ok:true,shown:{label:"Record only — not carried out by the system / Enregistrement seulement — non exécuté par le système",value:"",note:"The gateway is not taken out of use by the system: the device service has no retire step for gateways. / La passerelle n’est pas retirée par le système."}}:r)}}
};
const devGateway=new Map<string,string>();
const ENROLMENTS:Binding={
 /* Renew credentials: a device speaks through its gateway, so its credential is the gateway's signing key. The new public key is proposed to
    the device service and becomes active only when a second person approves it there (Gateway keys). */
 acts:{cred:{noReason:true,add:[{k:"pub",en:"New gateway public key (Ed25519, base64) — becomes active after a second person approves it",fr:"Nouvelle clé publique de la passerelle (Ed25519, base64) — active après approbation par une seconde personne",type:"area",opts:"",req:true}],
  check:v=>/^[A-Za-z0-9+/=]{40,200}$/.test(s(v.pub).trim())?null:"pub",
  run:async (row,v)=>{const g=devGateway.get(row.key);if(!g||!UUID.test(g))return {ok:false,code:"no_gateway"};return devPost("gateways/"+g+"/keys",{publicKey:s(v.pub).trim()});}}},
 read:async()=>{const [d,m]=await Promise.all([dev("devices"),dev("models")]);if(!d.ok)return d;return {ok:true,items:d.items.map(x=>({...(x as R),_models:m.ok?m.items:[]}))};},
 map:(r,ctx)=>{const model=((r._models as R[])||[]).find(m=>s(m.model_ref)===s(r.model_ref)&&s(m.vendor_ref)===s(r.vendor_ref));
  devGateway.set(s(r.device_id),s(r.gateway_id));
  return row(s(r.device_id),r.state==="PROPOSED"||r.state==="PENDING"?"SUBMITTED":stateOf(r.state),{serial:s(r.serial_ref),model:s(r.vendor_ref)+" / "+s(r.model_ref),proto:s(model?.protocol_ref),map:""},{title:s(r.serial_ref),at:s(r.last_seen_at)});},
 why:DEVICES_WHY
};
const ASSOCIATIONS:Binding={
 read:()=>dev("associations"),
 map:(r,ctx)=>row(s(r.association_id),stateOf(r.state),{patient:ctx.patient(r.patient_ref),device:s(r.device_label)||"",loc:s(r.location_ref),start:s(r.starts_at).slice(11,16)},{title:s(r.location_ref),at:s(r.starts_at)}),
 patientRefs:r=>[r.patient_ref],why:DEVICES_WHY,
 acts:{check:{noReason:true,run:async row=>devPost("associations/"+row.key+"/actions",{action:"VERIFY"})},
  end:{noReason:true,run:async row=>devPost("associations/"+row.key+"/actions",{action:"END"})}}
};
const QUARANTINE:Binding={
 read:()=>dev("readings",{limit:100,status:"QUARANTINED"}),
 map:(r,ctx)=>row(s(r.reading_id??r.id),"HELD",{raw:s(r.source_code),value:s(r.value_num)+" "+s(r.unit),clock:s(r.clock_skew_seconds),patient:ctx.patient(r.patient_ref),error:word(ctx.lang,r.quarantine_reason)},{title:s(r.source_code),at:s(r.device_time)}),
 patientRefs:r=>[r.patient_ref],why:DEVICES_WHY,
 acts:{drop:{check:v=>codeOf(v.why).length>=3?null:"reason",run:async (row,v)=>devPost("readings/"+row.key+"/review",{decision:"REJECT",associationId:null,noteCode:codeOf(v.why)})}}
};
const INTEG_WHY:Bi=["Partner steps are made on the integration screens with the service's own codes; the drawn forms are not sent from here yet.","Les étapes partenaires se font sur les écrans d’interopérabilité avec les codes du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const integ=async(route:string):Promise<ReadResult>=>listOf(await integrations<unknown>("GET",route,{query:{limit:100}}) as unknown as Plain);
const PARTNERS:Binding={read:()=>integ("partners"),map:(r,ctx)=>row(s(r.id),stateOf(r.status),{name:s(r.partner_code),contract:word(ctx.lang,r.partner_type),scope:"",env:"",owner:""},{title:s(r.partner_code),at:s(r.created_at)}),why:INTEG_WHY};
const APPS:Binding={
 /* Renew secret (V403): the next credential generation of an approved application, given as the reference of the new secret in the
    hospital's secret store (never the secret); the previous generation is revoked. Never by the person who requested the application. */
 acts:{rotate:{add:[{k:"ref",en:"Reference of the new secret in the secret store (not the secret)",fr:"Référence du nouveau secret dans le coffre (pas le secret)",type:"text",opts:"",req:true}],
  check:v=>/^[A-Za-z0-9._:/-]{8,160}$/.test(s(v.ref).trim())?(s(v.why).trim().length>=5?null:"reason"):"ref",
  run:async (row,v)=>integPost("developer_apps/"+row.key+"/credentials",{credentialRef:s(v.ref).trim(),reason:s(v.why).trim().slice(0,300)})}},
 read:()=>integ("developer_apps"),map:(r,ctx)=>row(s(r.id),stateOf(r.status),{name:s(r.app_code),env:"",scopes:"",callback:"",expiry:""},{title:s(r.app_code),at:s(r.created_at)}),why:INTEG_WHY};
const integPost=async(route:string,body:object):Promise<ActResult>=>{const r=await integrations<unknown>("POST",route,{body});return r.ok?{ok:true}:refusal(r as {ok:false;status:number;code?:string;error?:string});};
const integVer=new Map<string,number>();
const MESSAGES:Binding={
 /* Send again (no duplicate): a replay request in the integration service; a second person approves it on Message replay, and the service
    replays the quarantined message once (its own duplicate check). */
 acts:{retry:{noReason:true,run:async row=>integPost("replay_requests",{messageId:row.key,reasonCode:"OPERATOR_RETRY"})}},
 read:()=>integ("messages"),map:(r,ctx)=>row(s(r.id),stateOf(r.status),{corr:s(r.external_event_id),src:s(r.source_system),dst:s(r.target_system),contract:s(r.event_type),err:word(ctx.lang,r.reason_code)},{title:s(r.event_type),at:s(r.created_at)}),why:INTEG_WHY};
const MAPPINGS:Binding={read:()=>integ("mapping_versions"),map:r=>row(s(r.id),stateOf(r.status),{name:s(r.map_code),fields:"",codes:"",ver:s(r.map_version)},{title:s(r.map_code),at:s(r.created_at)}),why:INTEG_WHY};
const REPLAY:Binding={
 /* Approve and Refuse: the integration service's replay review, by someone other than the requester (checked by the service). */
 acts:{ok:{noReason:true,run:async row=>integPost("replay_requests/"+row.key+"/review",{expectedVersion:integVer.get(row.key)??0,approve:true})},
  no:{run:async row=>integPost("replay_requests/"+row.key+"/review",{expectedVersion:integVer.get(row.key)??0,approve:false})}},
 read:()=>integ("replay_requests"),map:(r,ctx)=>(integVer.set(s(r.id),Number(r.version??0)),row(s(r.id),stateOf(r.status),{event:"",why:word(ctx.lang,r.reason_code),effect:"",dedup:""},{title:word(ctx.lang,r.reason_code),at:s(r.created_at)})),why:INTEG_WHY};

/* ---- M38 offline, M39 fleet, M40 reliability ---- */
const OFFLINE_WHY:Bi=["Offline steps are made on the offline screens with the service's own versions and reason codes; the drawn forms are not sent from here yet.","Les étapes hors ligne se font sur les écrans hors ligne avec les versions et codes de motif du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const pageList=async<T,>(c:Promise<unknown>):Promise<ReadResult>=>listOf(await c as Plain);
const SYNC:Binding={
 read:()=>pageList(offline("GET","commands",{query:{page:0,size:100}})),
 map:(r,ctx)=>row(s(r.id),r.status==="PENDING"||r.status==="RECEIVED"?"QUEUED":stateOf(r.status),{rec:s(r.deviceLabel)+" · "+word(ctx.lang,r.recordType),action:word(ctx.lang,r.operationType),at:"",key:s(r.clientCommandId),why:""},{title:word(ctx.lang,r.recordType),at:s(r.createdAt)}),
 why:OFFLINE_WHY
};
const CONFLICTS:Binding={
 read:()=>pageList(offline("GET","conflicts",{query:{page:0,size:100}})),
 map:(r,ctx)=>row(s(r.id),stateOf(r.status),{rec:word(ctx.lang,r.kind),local:s(r.localBaseVersion),main:s(r.authoritativeVersion),diff:arr(r.differingFields).join(", ")},{title:word(ctx.lang,r.kind)}),
 why:OFFLINE_WHY
};
const svcPost=async(call:Promise<{ok:boolean;code?:string}>):Promise<ActResult>=>{const r=await call;return r.ok?{ok:true}:{ok:false,code:r.code??"refused"};};
const trVer=new Map<string,number>();
const TRANSFERS:Binding={
 /* Freeze the source, Record fencing evidence, Switch and reconcile: the offline service's ownership transfer steps (versions from the list). */
 acts:{
  freeze:{noReason:true,run:async row=>svcPost(offline("POST","transfers/"+row.key+"/freeze",{body:{expectedVersion:trVer.get(row.key)??0}}))},
  fence:{noReason:true,add:[{k:"last",en:"Last source version",fr:"Dernière version de la source",type:"number",opts:"",req:true}],
   check:v=>s(v.ev).trim()&&/^\d{1,15}$/.test(s(v.last))?null:"ev",
   run:async (row,v)=>svcPost(offline("POST","transfers/"+row.key+"/fence",{body:{expectedVersion:trVer.get(row.key)??0,evidenceRef:s(v.ev).trim().slice(0,160),lastSourceVersion:Number(v.last)}}))},
  move:{noReason:true,run:async row=>svcPost(offline("POST","transfers/"+row.key+"/completion",{body:{expectedVersion:trVer.get(row.key)??0}}))}},
 read:()=>pageList(offline("GET","transfers",{query:{page:0,size:100}})),
 map:(r,ctx)=>(trVer.set(s(r.id),Number(r.version??0)),row(s(r.id),stateOf(r.status),{src:s(r.fromOwner),dst:s(r.toOwner),why:word(ctx.lang,r.reason)},{title:s(r.fromOwner)+" → "+s(r.toOwner)})),
 why:OFFLINE_WHY
};
const REL_WHY:Bi=["Reliability steps are made on the reliability screens with the service's own versions and checks; the drawn forms are not sent from here yet.","Les étapes de fiabilité se font sur les écrans de fiabilité avec les versions et contrôles du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const HEALTH:Binding={
 read:async()=>{const r=await reliability<{services:unknown[]}>("GET","health-board");return r.ok?{ok:true,items:r.data.services}:fromKind(r);},
 map:r=>{const sig=(r.signals as Record<string,unknown>)||{};return row(s(r.id??r.serviceKey),stateOf(r.health),{svc:s(r.name),resp:s(sig.responseMs??sig.response_ms??""),back:s(sig.backlog??""),cap:s(sig.capacityPct??sig.capacity_pct??"")},{title:s(r.name)});},
 why:REL_WHY
};
const incStatus=new Map<string,string>();
const relPost=async(path:string,body:unknown):Promise<ActResult>=>{const r=await reliability<unknown>("POST",path,{body});return r.ok?{ok:true}:{ok:false,code:r.code};};
const SEV:Record<string,string>={Low:"SEV3",High:"SEV2",Critical:"SEV1"};
const INCIDENTS:Binding={
 read:async()=>pageList(reliability("GET","incidents",{query:{page:0,size:100}})),
 create:{check:v=>SEV[s(v.sev)]&&s(v.title).trim()&&s(v.impact).trim()?null:"sev",
  run:async v=>relPost("incidents",{title:s(v.title).trim().slice(0,200),severity:SEV[s(v.sev)],serviceKey:null,impact:s(v.impact).trim().slice(0,500)})},
 acts:{
  /* Add to the timeline: a note kept in the incident timeline (added to, never edited). */
  log:{noReason:true,check:v=>{const x=s(v.note).trim();return x&&x.length<=500?null:"note";},run:async (row,v)=>relPost("incidents/"+row.key+"/notes",{kind:"NOTE",text:s(v.note).trim()})},
  /* Service recovered: acknowledged first when still open, then marked mitigated with the reason as the status text. */
  rec:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{
   if(incStatus.get(row.key)==="OPEN"){const a=await relPost("incidents/"+row.key+"/acknowledgement",{expectedVersion:versions.get("inc:"+row.key)??0});if(!a.ok)return a;versions.set("inc:"+row.key,(versions.get("inc:"+row.key)??0)+1);}
   return relPost("incidents/"+row.key+"/status",{expectedVersion:versions.get("inc:"+row.key)??0,to:"MITIGATED",text:s(v.why).trim().slice(0,500)});}},
  /* Close with lessons: resolved by someone other than the owner or declarer (the service checks), with the lesson as verification evidence. */
  close:{noReason:true,check:v=>{const x=s(v.lesson).trim();return x.length>=5&&x.length<=300?null:"lesson";},
   run:async (row,v)=>relPost("incidents/"+row.key+"/resolution",{expectedVersion:versions.get("inc:"+row.key)??0,verificationEvidence:s(v.lesson).trim()})}},
 map:(r,ctx)=>{versions.set("inc:"+s(r.id),Number(r.version));incStatus.set(s(r.id),s(r.status));return row(s(r.id),stateOf(r.status),{title:s(r.title),impact:s(r.impact),owner:ctx.who(r.ownerId),sev:word(ctx.lang,r.severity)},{title:s(r.title),at:s(r.declaredAt),urgent:Boolean(r.ackOverdue)});},
 why:REL_WHY
};
const BACKUPS:Binding={
 /* Record a restore test: the service's artifact verification, with the drawn result as the restore-readiness evidence. */
 acts:{verify:{noReason:true,check:v=>{const x=s(v.res).trim();return x&&x.length<=500?null:"res";},
  run:async (row,v)=>relPost("backups/"+row.key+"/artifact-verification",{restoreReadinessEvidence:s(v.res).trim()})}},
 read:()=>pageList(reliability("GET","backups",{query:{page:0,size:50}})),
 /* Back up now: one encrypted full backup of every configured database (the service's own targets), with the key the automatic backups use. */
 tools:{now:async()=>{
  const sc=await reliability<{targets?:string[];keyRef?:string|null}>("GET","backup-schedule");if(!sc.ok)return {ok:false,code:sc.code};
  const keyRef=s(sc.data.keyRef);if(!keyRef)return {ok:false,code:"backup_key_unavailable"};
  const targets=sc.data.targets??[];if(!targets.length)return {ok:false,code:"backup_target_unknown"};
  for(const target of targets){const r=await reliability<unknown>("POST","backup-runs",{body:{target,keyRef}});if(!r.ok)return {ok:false,code:r.code};}
  return {ok:true,text:"done"};}},
 map:(r,ctx)=>row(s(r.id),r.status==="VERIFIED"||r.status==="SUCCEEDED"||r.status==="COMPLETED"?"DONE":stateOf(r.status),{at:when(r.finishedAt,ctx.lang),what:word(ctx.lang,r.kind),size:r.sizeBytes!=null?String(Math.round(Number(r.sizeBytes)/1048576))+" MB":"",keys:r.keyRef?(ctx.lang==="fr"?"Oui":"Yes"):"",restore:""},{title:when(r.finishedAt,ctx.lang),at:s(r.finishedAt)}),
 why:REL_WHY
};
const recVer=new Map<string,number>();
const pick=(v:unknown,opts:string)=>{const x=s(v);const hit=opts.split(";").find(o=>o===x||o.split("|").includes(x)||o.split("|")[0].toUpperCase().replace(/ /g,"_")===x);return hit?hit.split("|")[0].toUpperCase().replace(/ /g,"_"):"";};
const STEP_OPTS="Fence|Isolement;Restore db|Restaurer la base;Reconcile objects|Rapprocher les objets;Recover audit|Récupérer l’audit;Reconcile effects|Rapprocher les effets;Begin validation|Commencer la validation";
const ITEM_OPTS="Smoke tests|Tests de base;Identity continuity|Continuité des identités;Clinical reconciliation|Rapprochement clinique;Financial reconciliation|Rapprochement financier;Audit continuity|Continuité de l’audit;Egress state|État des sorties";
const RECOVERY_ACTS:Record<string,Wire>={
 /* Approve: the service's authorization of the recovery plan (a second person, checked by the service). */
 ok:{noReason:true,run:async row=>relPost("recoveries/"+row.key+"/authorization",{expectedVersion:recVer.get(row.key)??0})},
 /* Refuse: the plan is aborted with the reason. */
 no:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>relPost("recoveries/"+row.key+"/abort",{expectedVersion:recVer.get(row.key)??0,reason:s(v.why).trim().slice(0,300)})},
 /* Run the recovery: one recorded step of the service's runbook, with its evidence reference. */
 run:{noReason:true,add:[{k:"step",en:"Runbook step",fr:"Étape du protocole",type:"select",opts:STEP_OPTS,req:true},{k:"evidence",en:"Evidence reference",fr:"Référence de la preuve",type:"text",opts:"",req:true},
   {k:"fenced",en:"Outside sending and writers are stopped (fence step)",fr:"Envois sortants et écritures arrêtés (étape d’isolement)",type:"check",opts:"",req:false}],
  check:v=>pick(v.step,STEP_OPTS)&&s(v.evidence).trim()?null:"step",
  run:async (row,v)=>{const step=pick(v.step,STEP_OPTS);const f=step==="FENCE"&&v.fenced===true;
   return relPost("recoveries/"+row.key+"/steps",{expectedVersion:recVer.get(row.key)??0,step,evidenceRef:s(v.evidence).trim().slice(0,160),egressDisabled:f?true:null,writersStopped:f?true:null,
    restoredLsn:null,objectsMissing:null,auditChainDigest:null,effectsPending:null,lastRecoveredTransactionAt:null});}},
 /* Validate: one validation item with its result; the drawn record and residual risk are the evidence and risk. */
 valid:{noReason:true,add:[{k:"item",en:"Validation item",fr:"Point de validation",type:"select",opts:ITEM_OPTS,req:true},{k:"result",en:"Result",fr:"Résultat",type:"select",opts:"Pass|Réussi;Fail|Échec",req:true}],
  check:v=>pick(v.item,ITEM_OPTS)&&pick(v.result,"Pass|Réussi;Fail|Échec")&&s(v.rec).trim()?null:"item",
  run:async (row,v)=>relPost("recoveries/"+row.key+"/validation",{itemKey:pick(v.item,ITEM_OPTS),result:pick(v.result,"Pass|Réussi;Fail|Échec"),evidenceRef:s(v.rec).trim().slice(0,160),residualRisk:s(v.risk).trim().slice(0,300)||null})},
 /* Reopen: the services named go back into use, approved independently by the service. */
 open:{noReason:true,add:[{k:"scope",en:"Services reopened (keys, comma separated)",fr:"Services rouverts (clés, séparées par des virgules)",type:"text",opts:"",req:true}],
  check:v=>s(v.scope).split(",").map(x=>x.trim()).filter(Boolean).length?null:"scope",
  run:async (row,v)=>relPost("recoveries/"+row.key+"/reopening",{expectedVersion:recVer.get(row.key)??0,scope:s(v.scope).split(",").map(x=>x.trim()).filter(Boolean).slice(0,50)})}
};
const RECOVERY:Binding={
 acts:RECOVERY_ACTS,
 read:()=>pageList(reliability("GET","recoveries",{query:{page:0,size:50}})),
 map:(r,ctx)=>(recVer.set(s(r.id),Number(r.version??0)),row(s(r.id),stateOf(r.state),{point:s(r.targetTime)?when(r.targetTime,ctx.lang):s(r.baseSnapshot),why:r.exercise?(ctx.lang==="fr"?"Exercice":"Exercise"):word(ctx.lang,r.scenario),scope:word(ctx.lang,r.scenario)},{title:when(r.outageStartedAt,ctx.lang),at:s(r.outageStartedAt)})),
 why:REL_WHY
};
const FLEET_WHY:Bi=["Site steps are made on the hospital sites screens with the service's own versions and checks; the drawn forms are not sent from here yet.","Les étapes des sites se font sur les écrans des sites hospitaliers avec les versions et contrôles du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const FLEET:Binding={
 read:()=>pageList(fleet("GET","cells",{query:{page:0,size:100}})),
 map:(r,ctx)=>row(s(r.id),r.state==="ACTIVE"||r.state==="LIVE"?"ACTIVE":stateOf(r.state),{name:s(r.tenantName),place:word(ctx.lang,r.environment)+" · "+s(r.region),ver:s(r.releaseKey),cap:String(r.capacityUnits??""),qual:""},{title:s(r.tenantName)}),
 why:FLEET_WHY
};
const provVer=new Map<string,number>();
const PROVISIONING:Binding={
 /* Approve and Refuse: the fleet service's decision (a second person, checked there). Install and check: the installer's result recorded in
    the fleet service; on OK it creates the hospital (tenant) and its cell, on Failed the failure code is kept. */
 acts:{
  ok:{noReason:true,run:async row=>svcPost(fleet("POST","provisioning-requests/"+row.key+"/decision",{body:{expectedVersion:provVer.get(row.key)??0,approve:true,reason:null}}))},
  no:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>svcPost(fleet("POST","provisioning-requests/"+row.key+"/decision",{body:{expectedVersion:provVer.get(row.key)??0,approve:false,reason:s(v.why).trim().slice(0,300)}}))},
  install:{noReason:true,add:[{k:"result",en:"Installer result",fr:"Résultat de l’installation",type:"select",opts:"OK|OK;Failed|Échec",req:true},
    {k:"fail",en:"Failure code (if failed)",fr:"Code d’échec (si échec)",type:"text",opts:"",req:false}],
   check:v=>{const r=pick(v.result,"OK|OK;Failed|Échec");return r==="OK"||(r==="FAILED"&&/^[a-z][a-z0-9_]{2,47}$/.test(s(v.fail).trim()))?null:"result";},
   run:async (row,v)=>{const r=pick(v.result,"OK|OK;Failed|Échec");
    return svcPost(fleet("POST","provisioning-requests/"+row.key+"/application",{body:{expectedVersion:provVer.get(row.key)??0,executorResult:r,failureCode:r==="FAILED"?s(v.fail).trim():null}}));}}},
 read:()=>pageList(fleet("GET","provisioning-requests",{query:{page:0,size:50}})),
 map:(r,ctx)=>(provVer.set(s(r.id),Number(r.version??0)),row(s(r.id),r.status==="REQUESTED"?"SUBMITTED":stateOf(r.status),{name:s(r.tenantName),city:"",zone:"",lang:"",cur:"",seal:"",services:arr(r.serviceProfile).map(x=>word(ctx.lang,x)).join(", "),adminn:"",where:s(r.residencyPolicy)},{title:s(r.tenantName)})),
 why:FLEET_WHY
};
const rollVer=new Map<string,number>();
const ROLLOUT:Binding={
 /* Roll out to all (advance to the next stage, gated by the service's evidence) and Roll back (stop with a reason): the fleet service's rollout. */
 acts:{
  all:{noReason:true,run:async row=>svcPost(fleet("POST","rollouts/"+row.key+"/advance",{body:{expectedVersion:rollVer.get(row.key)??0}}))},
  back:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>svcPost(fleet("POST","rollouts/"+row.key+"/stop",{body:{expectedVersion:rollVer.get(row.key)??0,reason:s(v.why).trim().slice(0,300)}}))}},
 read:()=>pageList(fleet("GET","rollouts",{query:{page:0,size:20}})),
 map:r=>(rollVer.set(s(r.id),Number(r.version??0)),row(s(r.id),stateOf(r.status),{ver:s(r.releaseKey),first:"",mig:"",gates:s(r.currentStage)&&s(r.stageCount)?s(r.currentStage)+" / "+s(r.stageCount):""},{title:s(r.releaseKey)})),
 why:FLEET_WHY
};

/* ---- Drawn steps with no module service (operations V1241, AdminStepStore): the step is recorded on the record, the record's drawn state
   becomes the state of its latest step, and a started review is a new record of the register. The server holds the drawing's catalogue. ---- */
type StepRow={stepId:string;recordRef:string;step:string;fromState:string|null;toState:string;values:Record<string,string>;reason:string|null;actorId:string;recordedAt:string};
const stepRef=(key:string)=>/^[A-Za-z0-9._:-]{1,80}$/.test(key)?key:"";
const startRefs=new Map<string,string>();
const stepped=new WeakSet<Binding>();
/* Drawn steps whose whole meaning is the record itself (a review decision, a plan, what was done or found): recording them is the step.
   Every other step recorded here is "Record only — not carried out by the system", and its button and form say so. */
const RECORD_ONLY_WHY:Record<string,Bi>={
 "sync.send":["The server cannot push a queue that is still on a device: the device sends its own changes when it is back online. This records that someone asked for it.","Le serveur ne peut pas envoyer une file restée sur un appareil : l’appareil envoie ses changements quand il revient en ligne. Ceci enregistre la demande."],
 "locations.use":["The room is shown as In use in this list from now on, with who did it and when. This does not create a reception counter, a ward or a bed: those are set up on their own pages.","La salle est affichée En service dans cette liste dès maintenant, avec qui l’a fait et quand. Ceci ne crée pas de guichet d’accueil, de service d’hospitalisation ni de lit : ils se règlent sur leurs propres pages."],
 "locations.retire":["The room is shown as no longer used in this list, with the last day and the reason. Reception counters, wards and beds are closed on their own pages.","La salle est affichée comme retirée dans cette liste, avec le dernier jour et le motif. Les guichets d’accueil, les services et les lits se ferment sur leurs propres pages."],
 "locations.back":["The room is shown as In use again in this list. Reception counters, wards and beds are reopened on their own pages.","La salle est de nouveau affichée En service dans cette liste. Les guichets d’accueil, les services et les lits se rouvrent sur leurs propres pages."],
 "rollout.start":["Starting a rollout needs an approved release manifest and the cell stages, which this form does not carry: start it from the hospital sites screens.","Démarrer un déploiement demande un manifeste de version approuvé et les étapes des cellules, que ce formulaire ne porte pas : démarrez-le depuis les écrans des sites."]
};
const RECORD_IS_THE_STEP=new Set(["reviews.keep","emergency.close","devices.fix","devices.diag","fleet.qual","fleet.move","incidents.log","conflicts.solve",
 /* The list of rooms is this register: the step changes the room's state in it. */"locations.use","locations.retire","locations.back"]);
function withSteps(register:string,b:Binding,o:{steps?:Record<string,{values?:string[]}>;subject?:(raw:R)=>unknown;start?:boolean;why?:Bi}={}):Binding{
 const sc=SPEC.screens[register];
 /* Every drawn step the module service does not take is recorded here (the server holds the same catalogue, built from the drawing). */
 const auto:Record<string,{values?:string[]}>=Object.fromEntries((sc?.acts??[]).filter(a=>!b.acts?.[a.id]).map(a=>[a.id,{values:(a.fields??[]).map(f=>f.k)}]));
 const start=o.start??Boolean(sc?.create&&!b.create);
 const latest=new Map<string,StepRow[]>();
 const subject=new Map<string,string>();
 const wire=(step:string,values:string[]=[]):Wire=>({recordOnly:!RECORD_IS_THE_STEP.has(register+"."+step),recordOnlyWhy:RECORD_ONLY_WHY[register+"."+step],run:async (row,v)=>{
  const ref=stepRef(row.key);if(!ref)return {ok:false,code:"not_supported"};
  const vals:Record<string,string>={};for(const k of values){const x=s(v[k]).trim();if(x)vals[k]=x;}
  return opsOnce("step|"+register+"|"+ref+"|"+step+"|"+row.st,"admin-registers/"+register+"/"+ref+"/steps",
   {step,currentState:row.st,values:vals,reason:s(v.why).trim()||null,subjectActorId:UUID.test(subject.get(row.key)??"")?subject.get(row.key):null});}});
 const acts:Record<string,Wire>={...(b.acts??{})};
 for(const [k,x] of Object.entries({...auto,...(o.steps??{})}))if(!b.acts?.[k])acts[k]=wire(k,x.values);
 const create=start?{run:async(v:Values)=>{
  const vals:Record<string,string>={};for(const k of (sc?.f??[]).map(f=>f.k)){const x=s(v[k]).trim();if(x)vals[k]=x.slice(0,1000);}
  const intent="start|"+register+"|"+JSON.stringify(vals);
  let ref=startRefs.get(intent);if(!ref){ref=uuidV4();startRefs.set(intent,ref);}
  const r=await opsOnce(intent,"admin-registers/"+register+"/"+ref+"/steps",{step:"start",currentState:null,values:vals,reason:null,subjectActorId:null});
  if(r.ok||!/unavailable|^5/.test(r.code))startRefs.delete(intent);return r;}}:b.create;
 const out:Binding={...b,why:o.why??b.why,acts,create,
  read:async()=>{
   // Recorded steps are read with m31:read; those of the access reviews also with m33:read, the right that shows who has access. Not asked without it, and never passed over in silence: the page says they are missing.
   let stepsUnread:"forbidden"|"error"|undefined=mayRead(register==="reviews"?"accessReviewSteps":"adminSteps")?undefined:"forbidden";
   const [base,st]=await Promise.all([b.read(),stepsUnread?[] as StepRow[]:operations<StepRow[]>("admin-registers/"+register+"/steps")
    .catch(e=>{stepsUnread=e instanceof OperationsError&&e.status===403?"forbidden":"error";return [] as StepRow[];})]);
   latest.clear();
   for(const x of st){const l=latest.get(x.recordRef)??[];l.push(x);latest.set(x.recordRef,l);}
   if(!base.ok)return base;
   const started=start?[...latest.values()].map(l=>l[l.length-1]).filter(x=>x.step==="start").map(x=>({_started:x})):[];
   return {ok:true,items:[...base.items,...started],stepsUnread};
  },
  map:(raw,ctx)=>{
   const st=raw._started as StepRow|undefined;
   const r=st?row(st.recordRef,sc?.start??"OPEN",savedWords(sc?.f??[],st.values,ctx.lang),{title:s(st.values[sc?.f[0]?.k??"who"])||st.recordRef,at:st.recordedAt,by:ctx.who(st.actorId)}):b.map(raw,ctx);
   if(o.subject&&!st)subject.set(r.key,s(o.subject(raw)));
   const l=latest.get(r.key);
   if(!l)return r;
   const words=(x:StepRow)=>({at:when(x.recordedAt,ctx.lang),by:ctx.who(x.actorId),what:(()=>{const d=sc?.acts.find(y=>y.id===x.step);return d?(ctx.lang==="fr"?d.fr:d.en):x.step==="start"&&sc?.create?(ctx.lang==="fr"?sc.create.fr:sc.create.en):x.step;})(),note:[x.reason,...Object.values(savedWords([...(sc?.f??[]),...(sc?.acts.find(y=>y.id===x.step)?.fields??[])],x.values??{},ctx.lang))].filter(Boolean).join(" · ")||undefined});
   return {...r,st:l[0].toState,v:{...r.v,...Object.fromEntries(Object.entries(l[0].values??{}).filter(([k])=>k in r.v||k==="to")),...(l.find(x=>x.values?.ev)?{qual:l.find(x=>x.values?.ev)!.values.ev}:{})},log:[...l.map(words),...r.log]};
  }};
 stepped.add(out);return out;
}

const RAW_BINDINGS:Record<string,Binding>={
 accounts:ACCOUNTS,onboarding:ONBOARDING,roles:ROLES,privileges:PRIVILEGES,erasure:ERASURE,reviews:withSteps("reviews",REVIEWS,{start:true,subject:r=>r.actor_id,steps:{keep:{}},why:["Start a review records a new review; Keep the access records the reviewer’s decision with a reason, never by the person reviewed. Removing an access works at once.","Lancer une revue enregistre une nouvelle revue ; Maintenir l’accès enregistre la décision du réviseur avec un motif, jamais par la personne revue. Retirer un accès agit tout de suite."]}),sessions:SESSIONS,emergency:withSteps("emergency",EMERGENCY,{subject:r=>r.actor_id,steps:{close:{}},why:["Justified and Not justified are the break-glass review; Close after follow-up is recorded with a reason, never by the person who used the access.","Justifié et Injustifié sont la revue de l’accès d’urgence ; Clore après suivi s’enregistre avec un motif, jamais par la personne qui a utilisé l’accès."]}),requests:REQUESTS,
 facility:FACILITY,locations:LOCATIONS,services:SERVICES,publications:PUBLICATIONS,
 audit:AUDIT,exports:EXPORTS,retention:RETENTION,consents:CONSENTS,disclosures:DISCLOSURES,privacy:PRIVACY,
 devices:withSteps("devices",DEVICES,{steps:{fix:{values:["did"]},diag:{values:["queue","drift","err"]}},why:["Take out of use retires a device in the device service. Record repair and Run diagnostics are recorded on the device’s record with what was done and found.","Retirer met l’appareil hors service dans le service des appareils. Noter la réparation et Diagnostic s’enregistrent sur la fiche de l’appareil avec ce qui a été fait et constaté."]}),enrolments:ENROLMENTS,associations:ASSOCIATIONS,quarantine:QUARANTINE,
 partners:PARTNERS,apps:APPS,integration:withSteps("integration",MESSAGES,{steps:{hold:{}},why:["Put aside is recorded on the message with a reason. Sending again is done from the integration replay screen, which checks for duplicates.","Mettre de côté s’enregistre sur le message avec un motif. Le renvoi se fait depuis l’écran de rejeu, qui contrôle les doublons."]}),mappings:MAPPINGS,replay:REPLAY,
 sync:SYNC,conflicts:CONFLICTS,transfers:TRANSFERS,health:HEALTH,incidents:INCIDENTS,backups:BACKUPS,recovery:RECOVERY,
 fleet:withSteps("fleet",FLEET,{steps:{qual:{values:["ev"]},move:{values:["to"]},done:{}},why:["Record qualification, Plan a migration (with where it goes) and Migration done are recorded on the site’s record; a second person confirms the migration when the hospital switches that setting on.","Qualifier la cellule, Planifier une migration (avec sa destination) et Migration terminée s’enregistrent sur la fiche du site ; une seconde personne confirme la migration quand l’hôpital active ce paramètre."]}),provisioning:PROVISIONING,rollout:ROLLOUT,
 competency:COMPETENCY,terms:TERMS,formulary:FORMULARY,rules:RULES,validations:VALIDATIONS,
 templates:TEMPLATES,messages:MESSAGE_ROUTES,delivery:DELIVERY,provenance:PROVENANCE,interruptions:INTERRUPTIONS
};
/** Every register, with the drawn steps its service does not take recorded through the drawn-steps service (V1241). */
export const BINDINGS:Record<string,Binding>=Object.fromEntries(Object.entries(RAW_BINDINGS).map(([k,b])=>[k,stepped.has(b)?b:withSteps(k,b)]));

/** Registers with no list to read yet, and why (shown on the page). */
export const UNCONNECTED:Record<string,Bi>={
};
export {fromStatus,fromKind};

