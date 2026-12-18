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
import {call as operations,OperationsError} from "../../facility-configuration/api";
import {showDate,showTime} from "../../facility-profile";
import {stateWord as word} from "../../../components/reliability/state-words";
import type {FieldDef} from "./spec-types.ts";
import type {Bi} from "./spec-types.ts";
import type {Lang,LogLine,Row} from "./model.ts";

export type Kind="signin"|"forbidden"|"error"|"offline"|"off";
export type ReadResult={ok:true;items:unknown[]}|{ok:false;kind:Kind;code:string};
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
};
export type Binding={
 read:()=>Promise<ReadResult>;
 map:(raw:Record<string,unknown>,ctx:Ctx)=>Row;
 patientRefs?:(raw:Record<string,unknown>)=>unknown[];
 /** Why the steps and forms that are not connected are not. */
 why:Bi;
 acts?:Record<string,Wire>;
 tools?:Record<string,(items:Record<string,unknown>[],ctx:Ctx)=>Promise<{ok:true;text:string}|{ok:false;code:string}>>;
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

const ACCOUNTS:Binding={
 read:()=>withAudit("accounts"),map:(r,ctx)=>accountRow(r,ctx),
 why:["The service records an account only from a staff member who already exists, with identity, contact and employment references, and a second person verifies it. The drawn forms do not carry these, and suspending, reopening, changing a job and closing an account have no service step yet.",
  "Le service enregistre un compte seulement pour un membre du personnel déjà existant, avec des références d’identité, de contact et d’emploi, qu’une seconde personne vérifie. Les formulaires dessinés ne les portent pas, et suspendre, rouvrir, changer de poste et fermer un compte n’ont pas encore d’étape côté service."],
 acts:{
  ok:decideAccount(true),no:decideAccount(false),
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
const SESSIONS:Binding={
 read:()=>screensList("sessions"),
 map:(r,ctx)=>row(s(r.session_ref),r.revoked_at?"CLOSED":r.active?"ACTIVE":"CLOSED",{who:ctx.who(r.actor_id),device:"",how:word(ctx.lang,r.authenticator),last:when(r.last_activity_at,ctx.lang)},
  {title:ctx.who(r.actor_id),at:s(r.last_activity_at),log:r.revoked_at?[{at:when(r.revoked_at,ctx.lang),by:ctx.who(r.revoked_by),what:ctx.lang==="fr"?"Session retirée":"Session ended",note:s(r.revoke_reason)||undefined}]:[]}),
 why:["The service ends a session. Blocking a lost device and unblocking it have no service step yet, and the device's name is not recorded.",
  "Le service met fin à une session. Bloquer un appareil perdu et le débloquer n’ont pas encore d’étape côté service, et le nom de l’appareil n’est pas enregistré."],
 acts:{end:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>post("sessions/"+row.key+"/revoke",{reason:s(v.why).trim()},SCREENS)}}
};
const reviewState=(st:unknown)=>{const c=s(st).toUpperCase();return c==="PENDING"?"OPEN":c==="ACCEPTED"?"CLOSED":c==="ESCALATED"?"HELD":stateOf(c);};
const minutes=(a:unknown,b:unknown)=>{const x=Date.parse(s(a)),y=Date.parse(s(b));return Number.isNaN(x)||Number.isNaN(y)?"":String(Math.max(0,Math.round((y-x)/60000)));};
const review=(decision:"ACCEPTED"|"ESCALATED"):Wire=>({run:async (row,v)=>post("break-glass/"+row.key+"/review",{decision,note:s(v.why).trim()},SCREENS)});
const EMERGENCY:Binding={
 read:()=>screensList("break-glass"),
 map:(r,ctx)=>row(s(r.grant_id),reviewState(r.review_status),{who:ctx.who(r.actor_id),patient:ctx.patient(r.resource_ref),reason:s(r.reason),mins:minutes(r.granted_at,r.expires_at),did:joinWords(r.permissions,ctx.lang)},
  {title:ctx.who(r.actor_id),at:s(r.granted_at),urgent:Boolean(r.overdue)}),
 patientRefs:r=>[r.resource_ref],
 why:["Closing a case after follow-up has no service step yet.","Clore un dossier après suivi n’a pas encore d’étape côté service."],
 acts:{just:review("ACCEPTED"),mis:review("ESCALATED")}
};
/* grant-admin */
const ROLES:Binding={
 read:()=>grantList("profiles"),
 map:(r,ctx)=>row(s(r.profile_code),r.active&&r.usable?"ACTIVE":"RETIRED",{name:ctx.lang==="fr"?s(r.name_fr):s(r.name_en),can:arr(r.permissions).map(x=>word(ctx.lang,x)).join(", "),scope:"",limit:""},{title:ctx.lang==="fr"?s(r.name_fr):s(r.name_en)}),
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
  {title:ctx.who(r.actor_id),at:s(r.shift_until),log:r.revoked_at?[{at:when(r.revoked_at,ctx.lang),by:ctx.who(r.revoked_by),what:ctx.lang==="fr"?"Accès retiré":"Access removed",note:s(r.revocation_reason)||undefined}]:[]}),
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
const CONSENTS:Binding={
 read:()=>privacyList("directives",{limit:100}),
 map:(r,ctx)=>row(s(r.id),stateOf(r.status),{patient:ctx.patient(r.subject_ref),purpose:word(ctx.lang,r.purpose),scope:word(ctx.lang,r.record_class),who:word(ctx.lang,r.recipient),proxy:"",until:dateOnly(r.expires_at,ctx.lang),interp:""},{title:word(ctx.lang,r.purpose),at:s(r.created_at)}),
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY
};
const DISCLOSURES:Binding={
 read:()=>privacyList("disclosures"),
 map:(r,ctx)=>row(s(r.id),r.status==="REQUESTED"||r.status==="PENDING"?"SUBMITTED":stateOf(r.status),{who:word(ctx.lang,r.recipient),patient:ctx.patient(r.subject_ref),what:word(ctx.lang,r.record_class),authority:word(ctx.lang,r.purpose),redact:"",expiry:dateOnly(r.expires_at,ctx.lang)},{title:word(ctx.lang,r.recipient),at:s(r.created_at)}),
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY
};
const PRIVACY:Binding={
 read:()=>privacyList("cases"),
 map:(r,ctx)=>row(s(r.id),stateOf(r.status),{kind:word(ctx.lang,r.category),from:"",text:word(ctx.lang,r.reason),due:"",owner:""},{title:word(ctx.lang,r.category),at:s(r.created_at)}),
 why:PRIVACY_WHY
};
const ERASURE:Binding={
 read:()=>privacyList("erasure-requests"),
 map:(r,ctx)=>row(s(r.id),r.status==="REQUESTED"||r.status==="PENDING"?"SUBMITTED":stateOf(r.status),{who:ctx.patient(r.subject_ref),what:word(ctx.lang,r.record_class),basis:word(ctx.lang,r.reason)},{title:word(ctx.lang,r.record_class),at:s(r.created_at)}),
 patientRefs:r=>[r.subject_ref],why:PRIVACY_WHY
};

/* ---- M29 facility ---- */
type Node={id:string;key:string;recordType:string;status:string;title:string;parentKey:string|null;departmentRef:string;effectiveAt:string};
type Item={id:string;recordType:string;status:string;version:number;fields:Record<string,unknown>};
const opsRead=async<T,>(path:string):Promise<{ok:true;data:T}|{ok:false;kind:Kind;code:string}>=>{try{return {ok:true,data:await operations<T>(path)};}catch(e){return fromThrown(e);}};
const FACILITY_WHY:Bi=["Facility changes go through the draft, review and publication steps of the hospital settings screens; the drawn forms are not sent from here yet.","Les changements de l’établissement passent par les étapes brouillon, relecture et publication des écrans de paramètres de l’hôpital ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const nodeRow=(n:Node,all:Node[],ctx:Ctx)=>{
 const parent=all.find(x=>x.key===n.parentKey);const dept=all.find(x=>x.key===n.departmentRef||x.id===n.departmentRef);
 return row(n.id,stateOf(n.status),{name:n.title,kind:word(ctx.lang,n.recordType),parent:parent?.title??"",owner:"",code:n.key,parentDept:dept?.title??"",type:word(ctx.lang,n.recordType),from:dateOnly(n.effectiveAt,ctx.lang)},{title:n.title,at:n.effectiveAt});
};
const hierarchyRead=async():Promise<ReadResult>=>{const r=await opsRead<{nodes:Node[]}>("M29/hierarchy");return r.ok?{ok:true,items:r.data.nodes}:r;};
const FACILITY:Binding={read:hierarchyRead,map:(r,ctx)=>nodeRow(r as unknown as Node,[],ctx),why:FACILITY_WHY};
const LOCATIONS:Binding={
 read:async()=>{const r=await hierarchyRead();if(!r.ok)return r;const all=r.items as Node[];return {ok:true,items:all.filter(n=>/ROOM|WARD|LOCATION|BED|COUNTER|THEATRE|THEATER|STORE|CLINIC|BAY|UNIT/i.test(n.recordType)).map(n=>({...n,_all:all}))};},
 map:(r,ctx)=>nodeRow(r as unknown as Node,(r._all as Node[])||[],ctx),why:FACILITY_WHY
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
const DEVICES:Binding={
 read:async()=>{
  const [d,g]=await Promise.all([dev("devices"),dev("gateways")]);
  if(!d.ok)return d;
  return {ok:true,items:[...d.items.map(x=>({...(x as R),_kind:"device"})),...(g.ok?g.items.map(x=>({...(x as R),_kind:"gateway"})):[])]};
 },
 map:(r,ctx)=>r._kind==="gateway"
  ?row("g:"+s(r.gateway_id??r.gateway_ref),stateOf(r.status_code),{name:s(r.gateway_ref),loc:s(r.location_ref),fw:"",seen:when(r.reported_at,ctx.lang),net:word(ctx.lang,r.connectivity)},{title:s(r.gateway_ref),at:s(r.reported_at)})
  :row("d:"+s(r.device_id),r.state==="QUARANTINED"?"HELD":stateOf(r.state),{name:s(r.vendor_ref)+" / "+s(r.model_ref)+" · "+s(r.serial_ref),loc:s(r.location_ref),fw:s(r.firmware_ref),seen:when(r.last_seen_at,ctx.lang),net:word(ctx.lang,r.connectivity)},{title:s(r.serial_ref),at:s(r.last_seen_at)}),
 why:DEVICES_WHY
};
const ENROLMENTS:Binding={
 read:async()=>{const [d,m]=await Promise.all([dev("devices"),dev("models")]);if(!d.ok)return d;return {ok:true,items:d.items.map(x=>({...(x as R),_models:m.ok?m.items:[]}))};},
 map:(r,ctx)=>{const model=((r._models as R[])||[]).find(m=>s(m.model_ref)===s(r.model_ref)&&s(m.vendor_ref)===s(r.vendor_ref));
  return row(s(r.device_id),r.state==="PROPOSED"||r.state==="PENDING"?"SUBMITTED":stateOf(r.state),{serial:s(r.serial_ref),model:s(r.vendor_ref)+" / "+s(r.model_ref),proto:s(model?.protocol_ref),map:""},{title:s(r.serial_ref),at:s(r.last_seen_at)});},
 why:DEVICES_WHY
};
const ASSOCIATIONS:Binding={
 read:()=>dev("associations"),
 map:(r,ctx)=>row(s(r.association_id),stateOf(r.state),{patient:ctx.patient(r.patient_ref),device:s(r.device_label)||"",loc:s(r.location_ref),start:s(r.starts_at).slice(11,16)},{title:s(r.location_ref),at:s(r.starts_at)}),
 patientRefs:r=>[r.patient_ref],why:DEVICES_WHY
};
const QUARANTINE:Binding={
 read:()=>dev("readings",{limit:100,status:"QUARANTINED"}),
 map:(r,ctx)=>row(s(r.reading_id??r.id),"HELD",{raw:s(r.source_code),value:s(r.value_num)+" "+s(r.unit),clock:s(r.clock_skew_seconds),patient:ctx.patient(r.patient_ref),error:word(ctx.lang,r.quarantine_reason)},{title:s(r.source_code),at:s(r.device_time)}),
 patientRefs:r=>[r.patient_ref],why:DEVICES_WHY
};
const INTEG_WHY:Bi=["Partner steps are made on the integration screens with the service's own codes; the drawn forms are not sent from here yet.","Les étapes partenaires se font sur les écrans d’interopérabilité avec les codes du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const integ=async(route:string):Promise<ReadResult>=>listOf(await integrations<unknown>("GET",route,{query:{limit:100}}) as unknown as Plain);
const PARTNERS:Binding={read:()=>integ("partners"),map:(r,ctx)=>row(s(r.id),stateOf(r.status),{name:s(r.partner_code),contract:word(ctx.lang,r.partner_type),scope:"",env:"",owner:""},{title:s(r.partner_code),at:s(r.created_at)}),why:INTEG_WHY};
const APPS:Binding={read:()=>integ("developer_apps"),map:(r,ctx)=>row(s(r.id),stateOf(r.status),{name:s(r.app_code),env:"",scopes:"",callback:"",expiry:""},{title:s(r.app_code),at:s(r.created_at)}),why:INTEG_WHY};
const MESSAGES:Binding={read:()=>integ("messages"),map:(r,ctx)=>row(s(r.id),stateOf(r.status),{corr:s(r.external_event_id),src:s(r.source_system),dst:s(r.target_system),contract:s(r.event_type),err:word(ctx.lang,r.reason_code)},{title:s(r.event_type),at:s(r.created_at)}),why:INTEG_WHY};
const MAPPINGS:Binding={read:()=>integ("mapping_versions"),map:r=>row(s(r.id),stateOf(r.status),{name:s(r.map_code),fields:"",codes:"",ver:s(r.map_version)},{title:s(r.map_code),at:s(r.created_at)}),why:INTEG_WHY};
const REPLAY:Binding={read:()=>integ("replay_requests"),map:(r,ctx)=>row(s(r.id),stateOf(r.status),{event:"",why:word(ctx.lang,r.reason_code),effect:"",dedup:""},{title:word(ctx.lang,r.reason_code),at:s(r.created_at)}),why:INTEG_WHY};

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
const TRANSFERS:Binding={
 read:()=>pageList(offline("GET","transfers",{query:{page:0,size:100}})),
 map:(r,ctx)=>row(s(r.id),stateOf(r.status),{src:s(r.fromOwner),dst:s(r.toOwner),why:word(ctx.lang,r.reason)},{title:s(r.fromOwner)+" → "+s(r.toOwner)}),
 why:OFFLINE_WHY
};
const REL_WHY:Bi=["Reliability steps are made on the reliability screens with the service's own versions and checks; the drawn forms are not sent from here yet.","Les étapes de fiabilité se font sur les écrans de fiabilité avec les versions et contrôles du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const HEALTH:Binding={
 read:async()=>{const r=await reliability<{services:unknown[]}>("GET","health-board");return r.ok?{ok:true,items:r.data.services}:fromKind(r);},
 map:r=>{const sig=(r.signals as Record<string,unknown>)||{};return row(s(r.id??r.serviceKey),stateOf(r.health),{svc:s(r.name),resp:s(sig.responseMs??sig.response_ms??""),back:s(sig.backlog??""),cap:s(sig.capacityPct??sig.capacity_pct??"")},{title:s(r.name)});},
 why:REL_WHY
};
const INCIDENTS:Binding={
 read:async()=>pageList(reliability("GET","incidents",{query:{page:0,size:100}})),
 map:(r,ctx)=>row(s(r.id),stateOf(r.status),{title:s(r.title),impact:s(r.impact),owner:ctx.who(r.ownerId),sev:word(ctx.lang,r.severity)},{title:s(r.title),at:s(r.declaredAt),urgent:Boolean(r.ackOverdue)}),
 why:REL_WHY
};
const BACKUPS:Binding={
 read:()=>pageList(reliability("GET","backups",{query:{page:0,size:50}})),
 map:(r,ctx)=>row(s(r.id),r.status==="VERIFIED"||r.status==="SUCCEEDED"||r.status==="COMPLETED"?"DONE":stateOf(r.status),{at:when(r.finishedAt,ctx.lang),what:word(ctx.lang,r.kind),size:r.sizeBytes!=null?String(Math.round(Number(r.sizeBytes)/1048576))+" MB":"",keys:r.keyRef?(ctx.lang==="fr"?"Oui":"Yes"):"",restore:""},{title:when(r.finishedAt,ctx.lang),at:s(r.finishedAt)}),
 why:REL_WHY
};
const RECOVERY:Binding={
 read:()=>pageList(reliability("GET","recoveries",{query:{page:0,size:50}})),
 map:(r,ctx)=>row(s(r.id),stateOf(r.state),{point:s(r.targetTime)?when(r.targetTime,ctx.lang):s(r.baseSnapshot),why:r.exercise?(ctx.lang==="fr"?"Exercice":"Exercise"):word(ctx.lang,r.scenario),scope:word(ctx.lang,r.scenario)},{title:when(r.outageStartedAt,ctx.lang),at:s(r.outageStartedAt)}),
 why:REL_WHY
};
const FLEET_WHY:Bi=["Site steps are made on the hospital sites screens with the service's own versions and checks; the drawn forms are not sent from here yet.","Les étapes des sites se font sur les écrans des sites hospitaliers avec les versions et contrôles du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];
const FLEET:Binding={
 read:()=>pageList(fleet("GET","cells",{query:{page:0,size:100}})),
 map:(r,ctx)=>row(s(r.id),r.state==="ACTIVE"||r.state==="LIVE"?"ACTIVE":stateOf(r.state),{name:s(r.tenantName),place:word(ctx.lang,r.environment)+" · "+s(r.region),ver:s(r.releaseKey),cap:String(r.capacityUnits??""),qual:""},{title:s(r.tenantName)}),
 why:FLEET_WHY
};
const PROVISIONING:Binding={
 read:()=>pageList(fleet("GET","provisioning-requests",{query:{page:0,size:50}})),
 map:(r,ctx)=>row(s(r.id),r.status==="REQUESTED"?"SUBMITTED":stateOf(r.status),{name:s(r.tenantName),city:"",zone:"",lang:"",cur:"",seal:"",services:arr(r.serviceProfile).map(x=>word(ctx.lang,x)).join(", "),adminn:"",where:s(r.residencyPolicy)},{title:s(r.tenantName)}),
 why:FLEET_WHY
};
const ROLLOUT:Binding={
 read:()=>pageList(fleet("GET","rollouts",{query:{page:0,size:20}})),
 map:r=>row(s(r.id),stateOf(r.status),{ver:s(r.releaseKey),first:"",mig:"",gates:s(r.currentStage)&&s(r.stageCount)?s(r.currentStage)+" / "+s(r.stageCount):""},{title:s(r.releaseKey)}),
 why:FLEET_WHY
};

export const BINDINGS:Record<string,Binding>={
 accounts:ACCOUNTS,onboarding:ONBOARDING,roles:ROLES,privileges:PRIVILEGES,erasure:ERASURE,reviews:REVIEWS,sessions:SESSIONS,emergency:EMERGENCY,requests:REQUESTS,
 facility:FACILITY,locations:LOCATIONS,services:SERVICES,publications:PUBLICATIONS,
 audit:AUDIT,exports:EXPORTS,retention:RETENTION,consents:CONSENTS,disclosures:DISCLOSURES,privacy:PRIVACY,
 devices:DEVICES,enrolments:ENROLMENTS,associations:ASSOCIATIONS,quarantine:QUARANTINE,
 partners:PARTNERS,apps:APPS,integration:MESSAGES,mappings:MAPPINGS,replay:REPLAY,
 sync:SYNC,conflicts:CONFLICTS,transfers:TRANSFERS,health:HEALTH,incidents:INCIDENTS,backups:BACKUPS,recovery:RECOVERY,
 fleet:FLEET,provisioning:PROVISIONING,rollout:ROLLOUT
};

/** Registers with no list to read yet, and why (shown on the page). */
export const UNCONNECTED:Record<string,Bi>={
 competency:["No service records who is confirmed to work in each module yet, so no list can be read.","Aucun service n’enregistre encore qui est habilité à travailler dans chaque module : aucune liste ne peut être lue."],
 templates:["The template catalogue is read and edited on the document template screens; no list is read here yet.","Le catalogue des modèles se lit et se modifie sur les écrans des modèles de documents ; aucune liste n’est encore lue ici."],
 provenance:["A record's history is read for one chosen record at a time; no list across records is read here.","L’historique d’un dossier se lit pour un dossier choisi à la fois ; aucune liste couvrant tous les dossiers n’est lue ici."],
 terms:["Terminology is read one code system at a time on the terminology screen; no combined list is read here yet.","La terminologie se lit un système de codes à la fois sur l’écran terminologie ; aucune liste combinée n’est encore lue ici."],
 formulary:["The formulary is read and edited on the formulary screen; no list is read here yet.","Le formulaire se lit et se modifie sur l’écran formulaire ; aucune liste n’est encore lue ici."],
 rules:["Rule packages are read on the content package screen; no list is read here yet.","Les paquets de règles se lisent sur l’écran des paquets de contenu ; aucune liste n’est encore lue ici."],
 validations:["Validation runs are recorded on the content approval screen; no list is read here yet.","Les validations sont enregistrées sur l’écran d’approbation du contenu ; aucune liste n’est encore lue ici."],
 messages:["Message templates and routing are read on the notification screens; no list is read here yet.","Les modèles de messages et le routage se lisent sur les écrans de notifications ; aucune liste n’est encore lue ici."],
 interruptions:["No service records a declared interruption with its downtime procedure yet.","Aucun service n’enregistre encore une interruption déclarée avec sa procédure dégradée."],
 delivery:["Delivery failures are read on the notification delivery screen; no list is read here yet.","Les échecs d’envoi se lisent sur l’écran de livraison des notifications ; aucune liste n’est encore lue ici."]
};
export {fromStatus,fromKind};

