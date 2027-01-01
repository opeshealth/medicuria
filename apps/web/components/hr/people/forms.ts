// The drawn forms of the HR workspace, built from each list's own fields. A form is always drawn in full; its Save is live only
// where the HR service takes the command, and says why it is not where it does not.
import {newKey,call,classify,type Failure,type Result} from "../../../lib/hr/client";
import {call as decideAccess} from "../../../lib/identity-and-access/client";
import type {Action,Collection,Field,Role} from "../../../lib/hr/people/catalogue";
import {leaveTypeChoices,pick,type Lang} from "../../../lib/hr/people/model";
import {RECORD_KINDS,loadPersonShifts,type Row} from "../../../lib/hr/people/source";
import {OWN_FIELDS,ownOptions,ownRequest,ownWord,readChoices,type Choices,type OwnKind} from "../../../lib/hr/own-requests";
import {localiseCurrency} from "../../../lib/facility-currency";
import {facilityCurrencyCode,facilityDayOf,facilityInstant,facilityToday,showTime} from "../../../lib/facility-profile";
import {AMOUNT_WORDS,typedMajor} from "../../../lib/typed-amount";
import {addDays} from "../../../lib/hr/people/staff-work";
import {leaveNotice} from "../../../lib/hr/leave-notice";
import type {FormField,FormSpec} from "./Frame";
/** Drops empty values: the service keeps only what was filled in. */
const clean=(v:Record<string,string|undefined>)=>Object.fromEntries(Object.entries(v).filter(([,x])=>typeof x==="string"&&x.trim()!=="").map(([k,x])=>[k,(x as string).trim()]));

export type Env={lang:Lang;t:(en:string,fr:string)=>string;role:Role;openForm:(f:FormSpec)=>void;say:(m:string)=>void};
const local=(message:string):Failure=>({ok:false,kind:"invalid",status:0,code:"local",details:[message]});
/** An amount as the pay service takes it; null when it is refused ("250.000" is never 250). */
const amountOf=(typed:string|undefined)=>typedMajor(typed??"",facilityCurrencyCode());
const badAmount=(env:Env)=>local(env.t(AMOUNT_WORDS.en,AMOUNT_WORDS.fr));
/** The filled fields of a register entry. Its amounts are kept as they are written, so each is read first: "250.000" is refused with the name of its field. */
export function recordFields(c:Collection,v:Record<string,string|undefined>,env:Env):Record<string,string>|Failure{
 const kept=clean(v);
 for(const f of c.fields)if(f.type==="money"&&kept[f.k]){
  const amount=amountOf(kept[f.k]);
  if(amount===null)return local(pick(f.l,env.lang)+": "+env.t(AMOUNT_WORDS.en,AMOUNT_WORDS.fr));
  kept[f.k]=amount;
 }
 return kept;
}
const refusedFields=(x:Record<string,string>|Failure):x is Failure=>(x as Failure).ok===false;

export function fieldOf(f:Field,lang:Lang,req?:boolean):FormField{
 const base={k:f.k,label:pick(f.l,lang),req:req??!!f.req};
 // The drawing gives no choices for a job: they are the positions of this hospital.
 if(f.type==="select"&&!f.opts?.length)return {...base,type:"job"};
 if(f.type==="select")return {...base,type:"select",opts:(f.opts??[]).map(o=>[o[0],localiseCurrency(o[lang==="fr"?2:1],facilityCurrencyCode())] as [string,string])};
 if(f.type==="money"||f.type==="number")return {...base,type:"number"};
 if(f.type==="area"||f.type==="date"||f.type==="staff"||f.type==="dept")return {...base,type:f.type};
 // A telephone number of the drawing (applications, on-call) is typed in the one phone box, with the hospital's dialling code.
 return {...base,type:f.k==="phone"?"tel":"text"};
}
/** The fields of a list's form: the drawing leaves out what is only known later, and the employee when it is the person themselves or the file is open. */
export function formFields(c:Collection,env:Env,o:{noStaff?:boolean;only?:string[]}={}):FormField[]{
 const own=env.role==="self"||env.role==="health"||o.noStaff;
 return c.fields.filter(f=>(o.only?o.only.includes(f.k):!f.late)&&!(f.k==="staff"&&own)).map(f=>fieldOf(f,env.lang))
  // a new position is written, not chosen among those that exist
  .map(f=>c.key==="positions"&&f.type==="job"?{...f,type:"text" as const}:f);
}
const sendWord=(c:Collection,env:Env)=>c.statuses[0]?.tone==="w"?env.t("Save and send","Enregistrer et envoyer"):env.t("Save","Enregistrer");
export const notConnectedText=(c:Collection|undefined,env:Env)=>env.t("Not connected: ","Non connecté : ")+(c?.gap?pick(c.gap,env.lang):c?.api??env.t("the HR service does not take this yet.","le service RH ne prend pas encore cela en charge."));

type Policy={leaveTypes?:{id:string;code:string}[]};
let policy:Promise<Result<Policy>>|null=null;
const leavePolicy=()=>policy??(policy=call<Policy>("GET","leave-policy").then(r=>{if(!r.ok)policy=null;return r;}));
/** The leave types this hospital has set up. The drawing's own list held types the hospital does not have, and the form was refused only
 *  after it had been filled in. Null: they could not be read. */
const leaveChoices=(c:Collection,lang:Lang)=>async():Promise<[string,string][]|null>=>{
 policy=null;let r=await leavePolicy();
 // Somebody who may only ask for their own leave reads the same list with their own balances.
 if(!r.ok)r=await call<Policy>("GET","me/leave");
 return r.ok?leaveTypeChoices(r.data.leaveTypes??[],c.fields.find(f=>f.k==="type")?.opts??[],lang):null;
};

/** Kinds a member of staff raises for themselves (V535, V530): the service accepts each on POST /me/staff-records. */
export const SELF_RECORD_KINDS=["letters","data-requests","permissions","time-off","grievances","protected-reports","medical-cover","callbacks","missions","accidents","exposures","safety"] as const;
/** A report anybody can always send about themselves, whatever their job: a blood exposure, or their own accident (a head may also record one of the team). */
export const ownReport=(key:string,role:Role)=>key==="exposures"||key==="accidents"&&role!=="head";

/** Whether a new entry of this list can be saved: a register entry needs the right to keep staff records (null: not read yet, the service decides),
 *  or is one of the requests a person sends about themselves. Other lists have their own right, which the service checks. */
/** Only the holder declares these, from their own space; anybody else would fill in a form that is always refused. They check it instead. */
const HOLDER_ONLY=["licences","qualifications","account-links"];
/** What a person asks about themselves has its own short form and its own address, whatever the office's form for the same list needs. */
const OWN_KIND:Record<string,OwnKind>={exits:"RESIGNATION",transfers:"TRANSFER",overtime:"OVERTIME",shifts:"SWAP","id-cards":"BADGE_NEW"};
const NO_CHOICE:Record<string,[string,string]>={shift:["You have no coming shift on a published roster.","Vous n’avez aucune garde à venir sur un planning publié."],with:["Nobody else works in your department.","Personne d’autre ne travaille dans votre service."],
 post:["No post is set up yet.","Aucun poste n’est encore défini."]};
function ownSpec(kind:OwnKind,env:Env,onDone?:()=>void):FormSpec{
 const fr=env.lang==="fr";let read:Promise<Choices|null>|null=null;
 const choices=()=>read??(read=readChoices().then(r=>r.ok?r.data:null));   // one read for the whole form
 return {title:ownWord(kind,fr),ok:env.t("Save and send","Enregistrer et envoyer"),onDone,note:env.t("Somebody else decides. You get a message, and the request stays under My requests.","Une autre personne décide. Vous recevez un message, et la demande reste dans Mes demandes."),
  fields:OWN_FIELDS[kind].map(f=>({k:f.k,label:f.l[fr?1:0],type:f.type,req:!f.optional,...(f.type==="select"?{opts:[],noChoice:NO_CHOICE[f.k]?.[fr?1:0],
   choices:async()=>{const c=await choices();return c?ownOptions(f.k,c,iso=>showTime(iso),{fr}):null;}}:{})})),
  run:async(v,key)=>{const c=await choices();
   if(!c)return local(env.t("The choices could not be read. Close the form and open it again.","Les choix n’ont pas pu être lus. Fermez le formulaire et rouvrez-le."));
   const r=ownRequest(kind,v,c);return r.ok?call("POST",r.path,{key,body:r.body}):local(r.message[fr?1:0]);}};
}
/** No form here can save these: a payment account is changed on the pay pages, one's own details with "Edit details", a settlement in Payroll,
 *  and access is asked in the access administration. */
const ELSEWHERE=["accounts","profile","settlements","access","stock"];
/** Drawn fields the service has nowhere to keep. They are not asked for: what somebody types there would be lost without a word. */
const NOT_KEPT:Record<string,readonly string[]>={contracts:["type","probation","hours"],assignments:["to"],units:["dept","lead","since"],positions:["approved","filled","grade"],
 exits:["property","access","finance","handover"],attendance:["hours","overtime","source","comment"],overtime:["hours","why"],"salary-scales":["transport","housing","risk"],
 "shift-templates":["rest"],"pay-periods":["period","payday"],visitors:["host"],advances:["repaid"],"id-cards":["why"]};
export const mayCreate=(c:Collection,own:boolean,staffManage:boolean|null)=>!ELSEWHERE.includes(c.key)&&(own||!HOLDER_ONLY.includes(c.key))&&(!(RECORD_KINDS as readonly string[]).includes(c.key)||staffManage!==false
 ||own&&(SELF_RECORD_KINDS as readonly string[]).includes(c.key));
/** The service keeps 300 characters of a reason; these lists send theirs behind a kind, and a register keeps longer text. */
const REASON_WITH_KIND=["exits","assignments"];
const roomOf=(c:Collection)=>(RECORD_KINDS as readonly string[]).includes(c.key)?1000:REASON_WITH_KIND.includes(c.key)?250:undefined;
const withRoom=(c:Collection,fields:FormField[])=>{const max=roomOf(c);return max?fields.map(f=>f.type==="area"?{...f,max}:f):fields;};

/** own: the open file is the signed-in person's own, so the request goes to the address that takes the person from the sign-in, whatever the job. */
export function createSpec(c:Collection,env:Env,o:{staffId?:string;own?:boolean;onDone?:()=>void}={}):FormSpec{
 const {t,lang,role}=env;
 const self=role==="self"||role==="health"||!!o.own;
 if(self&&OWN_KIND[c.key])return ownSpec(OWN_KIND[c.key],env,o.onDone);
 const own=!o.staffId&&ownReport(c.key,role);
 const fields=withRoom(c,formFields(c,env,{noStaff:!!o.staffId||own})).filter(f=>!NOT_KEPT[c.key]?.includes(f.k)&&!(c.key==="advances"&&self&&f.k==="kind"))
  .map(f=>c.key==="leave"&&f.k==="type"?{...f,opts:[],choices:leaveChoices(c,lang),
   noChoice:t("No leave type is set up yet. Human Resources adds them under Attendance and leave, Balances and policy.","Aucun type de congé n’est encore défini. Les Ressources humaines les ajoutent sous Présence et congés, Soldes et règles.")}:f);
 let run:FormSpec["run"];let note:string|undefined,noteRead:FormSpec["noteRead"];
 if(c.key==="leave"){
  // The service keeps no file with a leave request, so none is asked for: a chosen file would be lost without a word.
  note=t("If this leave needs a certificate or proof, give the paper to Human Resources.","Si ce congé demande un certificat ou un justificatif, remettez le document aux Ressources humaines.");
  // Only the person who asks for themselves is told: whoever enters it for somebody else sees the mark on the request.
  if(self||!o.staffId)noteRead=async()=>{const r=await call<{noticeDays?:number}>("GET","me/leave");return r.ok?leaveNotice(r.data?.noticeDays,lang==="fr"):null;};
  run=async(v,key)=>{
   const id=v.type;
   if(v.to<v.from)return local(t("The last day is before the first day.","Le dernier jour précède le premier jour."));
   return self||(!o.staffId&&!v.staff)?call("POST","me/leave-requests",{key,body:{leaveTypeId:id,fromDate:v.from,toDate:v.to,reason:v.reason||null,coverStaffId:v.cover||null}})
    :call("POST","leave-requests",{key,body:{staffId:o.staffId??v.staff,leaveTypeId:id,fromDate:v.from,toDate:v.to,reason:v.reason||null,coverStaffId:v.cover||null}});
  };
 }
 if((RECORD_KINDS as readonly string[]).includes(c.key)){
  run=async(v,key)=>{const {staff,...rest}=v,fields=recordFields(c,rest,env);if(refusedFields(fields))return fields;return call("POST","staff-records",{key,body:{kind:c.key,staffId:o.staffId??(staff||undefined),fields}});};
  // a person's own letter or data request: the service takes the staff member from the signed-in account (POST /me/staff-records)
  if((self||own)&&(SELF_RECORD_KINDS as readonly string[]).includes(c.key))
   run=async(v,key)=>{const {staff:_s,...rest}=v,fields=recordFields(c,rest,env);if(refusedFields(fields))return fields;return call("POST","me/staff-records",{key,body:{kind:c.key,fields}});};
 }
 if(c.key==="cover")note=t("Sending opens a new draft of the latest published roster for that day. Place the replacement in the draft and submit it: another person reviews it before it is published. The reason is not stored by the roster.","L’envoi ouvre un nouveau brouillon du dernier planning publié pour ce jour. Placez le remplaçant dans le brouillon et soumettez-le : une autre personne le vérifie avant publication. Le motif n’est pas enregistré par le planning.");
 // One's own advance: the service takes the person from the sign-in, and somebody else decides.
 if(c.key==="advances"&&self)run=async(v,key)=>{const typed=amountOf(v.amount);if(v.amount&&typed===null)return badAmount(env);
  const total=Number(typed),months=Math.max(1,Number(v.months||1));
  if(!(total>0))return local(t("Give the amount.","Indiquez le montant."));
  return call("POST","me/advances",{key,body:{totalAmount:String(total),monthlyAmount:String(Math.ceil(total/months)),firstMonth:facilityToday().slice(0,7)+"-01",reason:v.reason}});};
 if(!run)run=CREATE_CALLS[c.key]?.(env,o.staffId);
 return {title:pick(c.createLabel??["New","Nouveau"],lang),fields,ok:sendWord(c,env),run,note,noteRead,notConnected:notConnectedText(c,env),onDone:o.onDone};
}

/** The staff record a change is raised on: its version (optimistic lock), current department and latest contract. */
type StaffHead={id:string;version:number;departmentId?:string;positionId?:string;contracts?:{employerCode?:string;countryCode?:string;currency?:string;payBasis?:string;positionId?:string}[]};
const staffHead=(id:string)=>call<StaffHead>("GET",`staff/${encodeURIComponent(id)}`);
/** The drawn "job" to a position id: by id, code or title, preferring the chosen department. Never guessed. */
async function positionId(job:string|undefined,dept:string|undefined,env:Env):Promise<string|null|Failure>{
 if(!job)return null;
 const org=await call<{positions:{id:string;code:string;title:string;departmentId:string}[]}>("GET","organisation");
 if(!org.ok)return org;
 const j=job.trim().toLowerCase();
 const hits=(org.data.positions??[]).filter(p=>p.id===job||p.code.toLowerCase()===j||p.title.toLowerCase()===j);
 const hit=hits.find(p=>p.departmentId===dept)??hits[0];
 return hit?.id??local(env.t("This position is not set up at this hospital.","Ce poste n’existe pas dans cet hôpital."));
}
/** The instant of a clock time of the hospital's day, never of this device's time zone unless the hospital's is not known. */
const at=(day:string,hm:string|undefined)=>{const x=(hm??"").trim().padStart(5,"0");
 return /^([01]\d|2[0-3]):[0-5]\d$/.test(x)?facilityInstant(day,x)??new Date(`${day}T${x}:00`).toISOString():null;};
/** Start of the visitor pass being written, by the key of its form. */
let passStart:{key:string;at:number}|null=null;
/** The time out: before the time in means the next morning (a night shift), which the service would refuse on the same day. */
const outAt=(day:string,clockIn:string,hm:string|undefined)=>{const x=at(day,hm);return x&&x<clockIn?at(addDays(day,1),hm):x;};
/** A second, fixed command key made from the form's key: the service takes only a plain identifier, and a retry replays both writes. */
const second=(key:string)=>key.slice(0,-1)+((parseInt(key.slice(-1),16)^1).toString(16));
/** A staff change (TRANSFER, TERMINATE, SUSPEND, REHIRE) raised from a drawn list: decided later by a second person. */
const changeCall=(kind:string,dateKey:string,reasonKeys:string[])=>(env:Env,fixed?:string):FormSpec["run"]=>async(v,key)=>{
 const id=fixed??v.staff;if(!id)return local(env.t("Choose the employee.","Choisissez l’employé."));
 const s=await staffHead(id);if(!s.ok)return s;
 const reason=reasonKeys.map(k=>v[k]).filter(x=>x&&x.trim()).join(" · ")||kind;
 let toPositionId:string|null=null;
 if(kind==="TRANSFER"){const p=await positionId(v.job,v.dept,env);if(p&&typeof p!=="string")return p;toPositionId=p;}
 return call("POST",`staff/${encodeURIComponent(id)}/changes`,{key,body:{expectedVersion:s.data.version,kind,effectiveDate:v[dateKey],reason,
  toDepartmentId:kind==="TRANSFER"?v.dept||null:null,toPositionId}});
};
/** A short code from a drawn name (the service keeps the name; the code is its key, upper case, no spaces). */
const codeOf=(name:string)=>name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,32);
async function periodFor(month:string|undefined,env:Env):Promise<{id:string}|Failure>{
 const m=(month??"").trim();if(!/^\d{4}-\d{2}$/.test(m))return local(env.t("Give the month as YYYY-MM.","Indiquez le mois au format AAAA-MM."));
 const l=await call<any>("GET","periods",{query:{size:24}});if(!l.ok)return l;
 const hit=(l.data?.items??(Array.isArray(l.data)?l.data:[])).find((p:any)=>String(p.periodStart??"").slice(0,7)===m&&p.status!=="LOCKED");
 return hit?{id:hit.id}:local(env.t("This pay month is not open.","Ce mois de paie n’est pas ouvert."));
}
async function shiftOn(staffId:string,date:string|undefined,code:string|undefined,env:Env):Promise<string|Failure>{
 if(!date)return local(env.t("Give the date.","Indiquez la date."));
 const r=await loadPersonShifts(staffId);if(!r.ok)return r;
 const hit=r.data.find(x=>facilityDayOf(x.startsAt)===date&&(!code||x.template.toUpperCase().startsWith(code)));
 return hit?.id??local(env.t("No shift on the roster for this person on that day.","Aucune garde au planning pour cette personne ce jour-là."));
}
const CREATE_CALLS:Record<string,(env:Env,staffId?:string)=>FormSpec["run"]>={
 transfers:changeCall("TRANSFER","from",["why"]),
 assignments:changeCall("TRANSFER","from",["kind","reason"]),
 exits:changeCall("TERMINATE","last",["kind","notes"]),
 suspensions:changeCall("SUSPEND","from",["why"]),
 rehires:changeCall("REHIRE","from",["why"]),
 // A contract draft carries the employer, country, currency and pay basis of the person's latest contract (set by HR in the staff file).
 contracts:(env,fixed)=>async(v,key)=>{
  const id=fixed??v.staff;if(!id)return local(env.t("Choose the employee.","Choisissez l’employé."));
  const base=amountOf(v.base);if(base===null)return badAmount(env);
  const s=await staffHead(id);if(!s.ok)return s;
  const last=(s.data.contracts??[]).find(x=>x.employerCode&&x.countryCode);
  if(!last)return local(env.t("Record the first contract from the staff file (employer and country).","Saisissez le premier contrat depuis le dossier (employeur et pays)."));
  return call("POST",`staff/${encodeURIComponent(id)}/contracts`,{key,body:{employerCode:last.employerCode,countryCode:last.countryCode,
   currency:last.currency??facilityCurrencyCode(),payBasis:last.payBasis??"MONTHLY",baseAmount:base,positionId:last.positionId??s.data.positionId??null,
   effectiveFrom:v.from,effectiveTo:v.to||null}});
 },
 positions:env=>async(v,key)=>{
  if(!v.job||!v.dept)return local(env.t("Give the job and the department.","Indiquez le poste et le service."));
  return call("POST","positions",{key,body:{code:codeOf(v.job),title:v.job.trim(),departmentId:v.dept}});
 },
 units:env=>async(v,key)=>v.name?call("POST","departments",{key,body:{code:codeOf(v.name),name:v.name.trim()}}):local(env.t("Give the name.","Indiquez le nom.")),
 // The onboarding checklist of a person already registered (V801): saved, then stepped from the row.
 onboarding:(env,fixed)=>async(v,key)=>{
  const id=fixed??v.staff;if(!id)return local(env.t("Choose the employee.","Choisissez l’employé."));
  const y=(k:string)=>v[k]==="YES";
  return call("POST",`staff/${encodeURIComponent(id)}/onboarding`,{key,body:{startDate:v.start,mentorStaffId:v.mentor||null,identityCard:y("idcard"),diploma:y("diploma"),medical:y("medical"),badge:y("badge"),induction:y("induction")}});
 },
 // Licences and qualifications are declared by the person (POST /me/credentials) and checked by a second person in HR.
 licences:env=>async(v,key)=>env.role!=="self"&&env.role!=="health"?local(env.t("The licence holder declares it from their own space; HR checks it here.","Le titulaire la déclare depuis son espace ; les RH la vérifient ici."))
  :call("POST","me/credentials",{key,body:{kind:"LICENCE",title:v.body,number:v.number,issuer:v.body,issuedOn:v.issued||null,expiresOn:v.expires||null,documentRef:v.file||null}}),
 qualifications:env=>async(v,key)=>env.role!=="self"&&env.role!=="health"?local(env.t("The holder declares it from their own space; HR checks it here.","Le titulaire la déclare depuis son espace ; les RH la vérifient ici."))
  :call("POST","me/credentials",{key,body:{kind:"QUALIFICATION",title:v.title,number:null,issuer:v.school||null,issuedOn:/^\d{4}$/.test(v.year??"")?`${v.year}-01-01`:null,expiresOn:null,documentRef:null}}),
 "account-links":env=>async(v,key)=>env.role!=="self"&&env.role!=="health"?local(env.t("The person links their own sign-in; HR approves it here.","La personne lie sa propre connexion ; les RH l’approuvent ici."))
  :call("POST","me/account-link",{key,body:{staffNumber:(v.login??"").trim()}}),
 // The identity card, whose code anyone can check. The gate badge is made on the employment page: its code is shown only once.
 "id-cards":(env,fixed)=>async(_v,key)=>{const id=fixed??_v.staff;return id?call("POST",`staff/${encodeURIComponent(id)}/card`,{key,body:{}}):local(env.t("Choose the employee.","Choisissez l’employé."));},
 // A pay adjustment on an open month: the drawn month (YYYY-MM) to the period that covers it.
 adjustments:(env,fixed)=>async(v,key)=>{
  const id=fixed??v.staff;if(!id)return local(env.t("Choose the employee.","Choisissez l’employé."));
  const value=amountOf(v.value);if(value===null)return badAmount(env);
  const p=await periodFor(v.period,env);if(typeof p!=="object"||!("id" in p))return p as Failure;
  return call("POST","adjustments",{key,body:{periodId:p.id,staffId:id,kind:v.kind,amount:value,reason:v.reason,correctsRunId:null}});
 },
 // A new pay month copies the employer, country and currency of the latest month (set at installation).
 "pay-periods":env=>async(v,key)=>{
  const l=await call<any>("GET","periods",{query:{size:1}});if(!l.ok)return l;
  const last=(l.data?.items??(Array.isArray(l.data)?l.data:[]))[0];
  if(!last){
   // The first month of a hospital: the codes of its approved pay rates.
   const rates=await call<{status:string;effectiveFrom:string;employerCode:string;countryCode:string;currency:string}[]>("GET","rule-sets");if(!rates.ok)return rates;
   const r=rates.data.filter(x=>x.status==="APPROVED").sort((a,b)=>b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
   if(!r)return local(env.t("Approve the pay rates first: Payroll, Statutory deductions.","Faites d’abord approuver les taux : Paie, Retenues légales."));
   return call("POST","periods",{key,body:{employerCode:r.employerCode,countryCode:r.countryCode,currency:String(r.currency).trim(),periodStart:v.from,periodEnd:v.to}});
  }
  return call("POST","periods",{key,body:{employerCode:last.employerCode,countryCode:last.countryCode,currency:last.currency,periodStart:v.from,periodEnd:v.to}});
 },
 // Cover (2026-12-19): offered against the latest published roster version of the absent person's department that covers the date.
 // POST /rosters/{id}/revise opens a draft revision (copy of the published shifts); the replacement is placed in that draft and a second person reviews it.
 cover:(env,fixed)=>async(v,key)=>{
  const id=fixed??v.staff;if(!id)return local(env.t("Choose who is absent.","Choisissez la personne absente."));
  if(!v.date)return local(env.t("Give the date.","Indiquez la date."));
  const s=await staffHead(id);if(!s.ok)return s;
  if(!s.data.departmentId)return local(env.t("This person has no department, so no roster can be found.","Cette personne n’a pas de service : aucun planning ne peut être trouvé."));
  const l=await call<any>("GET","rosters",{query:{departmentId:s.data.departmentId,status:"PUBLISHED",size:100}});if(!l.ok)return l;
  const items:any[]=l.data?.items??(Array.isArray(l.data)?l.data:[]);
  const hit=items.filter(r=>String(r.periodStart)<=v.date&&v.date<=String(r.periodEnd)).sort((a,b)=>Number(b.revision)-Number(a.revision))[0];
  if(!hit)return local(env.t(`No published roster covers ${v.date} for this department. Publish the roster first, then ask for cover.`,`Aucun planning publié ne couvre le ${v.date} pour ce service. Publiez d’abord le planning, puis demandez un remplacement.`));
  return call("POST",`rosters/${encodeURIComponent(hit.id)}/revise`,{key,body:{expectedVersion:Number(hit.version)}});
 },
 "shift-templates":env=>async(v,key)=>{
  const m=/^(\d{1,2}:\d{2})\s*[-–à to]+\s*(\d{1,2}:\d{2})$/.exec((v.hours??"").trim());
  if(!m||!v.name)return local(env.t("Give the name and the hours as 07:00-15:00.","Indiquez le nom et les heures (07:00-15:00)."));
  const mins=(x:string)=>{const [h,mm]=x.split(":").map(Number);return h*60+mm;};
  const dur=(mins(m[2])-mins(m[1])+1440)%1440||1440;
  const r=await call<{id?:string}>("POST","shift-templates",{key,body:{code:codeOf(v.name),startTime:m[1].padStart(5,"0"),durationMinutes:dur}});
  if(!r.ok||!v.dept||!v.cover||!r.data?.id)return r;
  return call("POST","coverage",{key:second(key),body:{departmentId:v.dept,templateId:r.data.id,minStaff:Number(v.cover)}});
 },
 visitors:env=>async(v,key)=>{
  if(!v.name||!v.date)return local(env.t("Give the visitor and the date.","Indiquez le visiteur et la date."));
  let from:string|null=at(v.date,"00:00"),until=at(v.date,"23:59");
  // A hospital may allow less than a whole day: the pass then starts now, and only on the day itself.
  // Where the wished start is further back than the hospital allows (five minutes spare for the clocks), none is sent: the service starts the pass at its own present time.
  const limit=await call<{maxHours?:number;maxHoursBack?:number}>("GET","visitors/passes");if(!limit.ok)return limit;
  const hours=limit.data?.maxHours??24,back=limit.data?.maxHoursBack??24;
  if(hours<24){
   if(v.date!==facilityToday())return local(env.t(`A pass lasts at most ${hours} h in this hospital. Issue it on the day of the visit.`,`Un laissez-passer dure au plus ${hours} h dans cet hôpital. Délivrez-le le jour de la visite.`));
   // The start is kept with the key: sending the same form again after a lost answer is the same pass.
   if(passStart?.key!==key)passStart={key,at:Date.now()};
   from=new Date(passStart.at).toISOString();const end=new Date(passStart.at+hours*3_600_000).toISOString();
   if(!until||end<until)until=end;
   if(back===0)from=null;
  }else if(v.date===facilityToday()&&from&&Date.parse(from)<Date.now()-back*3_600_000+300_000)from=null;
  return call("POST","visitors/passes",{key,body:{visitorName:v.name.trim(),phone:null,patientRef:null,wardLabel:(v.why??"").trim()||null,validFrom:from,validUntil:until}});
 },
 advances:(env,fixed)=>async(v,key)=>{
  const id=fixed??v.staff;if(!id)return local(env.t("Choose the employee.","Choisissez l’employé."));
  const typed=amountOf(v.amount);if(v.amount&&typed===null)return badAmount(env);
  const months=Math.max(1,Number(v.months||1));const total=Number(typed);
  if(!(total>0))return local(env.t("Give the amount.","Indiquez le montant."));
  const first=facilityToday().slice(0,7)+"-01";
  return call("POST","advances",{key,body:{staffId:id,kind:v.kind==="LOAN"?"LOAN":"ADVANCE",totalAmount:String(total),monthlyAmount:String(Math.ceil(total/months)),firstMonth:first,reference:null,reason:v.reason}});
 },
 // A swap on the person's own shift of that day: the shift is found on the roster, never guessed.
 shifts:(env,fixed)=>async(v,key)=>{
  const id=fixed??v.staff;if(!id||!v.with)return local(env.t("Choose the employee and the colleague.","Choisissez l’employé et le collègue."));
  const sh=await shiftOn(id,v.date,v.shift,env);if(typeof sh!=="string")return sh;
  return call("POST","roster-swaps",{key,body:{staffId:id,shiftId:sh,colleagueStaffId:v.with,reason:v.reason}});
 },
 overtime:(env,fixed)=>async(v,key)=>{
  const id=fixed??v.staff;if(!id)return local(env.t("Choose the employee.","Choisissez l’employé."));
  const sh=await shiftOn(id,v.date,undefined,env);if(typeof sh!=="string")return sh;
  return call("POST",`shifts/${encodeURIComponent(sh)}/overtime-authorization`,{key,body:{}});
 },
 // A salary grade (V520 pay-grades): approved by a second person before use. Allowances on the drawn row are kept by the
 // allowance types (V761), so only the base and the step go to the grade.
 "salary-scales":env=>async(v,key)=>{
  if(!v.grade||!(Number(v.base)>0))return local(env.t("Give the grade and the monthly base.","Indiquez le grade et la base mensuelle."));
  const base=amountOf(v.base);if(base===null)return badAmount(env);
  return call("POST","pay-grades",{key,body:{code:codeOf(v.grade),nameEn:v.grade.trim(),nameFr:v.grade.trim(),baseAmount:base,stepAmount:"0",reason:v.step?`Step ${v.step}`:"New grade"}});
 },
 attendance:(env,fixed)=>async(v,key)=>{
  const id=fixed??v.staff;if(!id&&env.role!=="self")return local(env.t("Choose the employee.","Choisissez l’employé."));
  const clockIn=at(v.date,v.in);if(!clockIn)return local(env.t("Give the time in as HH:MM.","Indiquez l’entrée au format HH:MM."));
  const out=v.out?outAt(v.date,clockIn,v.out):null;if(v.out&&!out)return local(env.t("Give the time out as HH:MM.","Indiquez la sortie au format HH:MM."));
  return call("POST","attendance",{key,body:{staffId:id??null,workDate:v.date,clockIn,clockOut:out,source:"MANUAL",importRef:null}});
 },
};

/** A decision or a step on a record: its own inputs, then a note (required when the drawing asks for it). */
export function actionSpec(c:Collection,a:Action,r:Row,env:Env,done:()=>void):FormSpec{
 const {t,lang}=env;
 const inputs=(a.inputs??[]).map(k=>c.fields.find(f=>f.k===k)).filter((f):f is Field=>!!f).map(f=>fieldOf(f,lang,true));
 const extra=(STEP_INPUTS[c.key+"|"+a.k]??[]).map(x=>({k:x.k,label:t(x.en,x.fr),type:x.type,req:true} as FormField));
 const fields:FormField[]=[...withRoom(c,inputs),...extra,{k:"note",label:t("Note","Note"),type:"area",req:!!a.note}];
 let run:FormSpec["run"];
 if(c.key==="leave"&&["head","hr","reject"].includes(a.k)&&r.version!==undefined){
  run=(v,key)=>call("POST",`leave-requests/${r.id}/decision`,{key,body:{expectedVersion:r.version,approve:a.k!=="reject",note:(v.note??"").trim()||undefined}});
 }
 if((RECORD_KINDS as readonly string[]).includes(c.key)&&r.version!==undefined){
  // A person's own step (their review, explanation or expenses) has its own address: the general one is for those who decide.
  const path=env.role==="self"||r.own?"me/staff-records":"staff-records";
  run=async(v,key)=>{const {note,...rest}=v,fields=recordFields(c,rest,env);if(refusedFields(fields))return fields;
   return call("POST",`${path}/${r.id}/steps`,{key,body:{expectedVersion:r.version,action:a.k,note:(note??"").trim()||undefined,fields}});};
 }
 // The drawn approve / refuse steps of the lists the service already decides (all take {expectedVersion, approve, note});
 // the person who raised the record never decides it (checked by the service and PostgreSQL).
 const dec=DECISIONS[c.key];
 if(!run&&dec&&r.version!==undefined){
  const yes=dec.yes.includes(a.k),no=dec.no.includes(a.k);
  const path=typeof dec.path==="function"?dec.path(r):dec.path;
  if(yes||no)run=(v,key)=>call("POST",path.replace("{id}",encodeURIComponent(r.id)),{key,body:{expectedVersion:r.version,approve:yes,note:(v.note??"").trim()||undefined}});
 }
 const other=STEP_CALLS[c.key+"|"+a.k];
 if(!run&&((c.key==="contracts"&&a.k==="end")||(c.key==="units"&&a.k==="close"))){
  // From the row: when a second person has already proposed this step, the row decides it (approve); otherwise it proposes it.
  const kind=c.key==="contracts"?"CONTRACT_END":"UNIT_CLOSE";
  run=async(v,key)=>{const note=(v.note??"").trim();
   const open=await call<{items?:{id:string;kind:string;targetId:string;version:number}[]}>("GET","domain-steps",{query:{status:"PROPOSED"}});if(!open.ok)return open;
   const step=(open.data.items??[]).find(x=>x.kind===kind&&x.targetId===r.id);
   if(step)return call("POST",`domain-steps/${step.id}/decision`,{key,body:{expectedVersion:step.version,approve:true,note:note||undefined}});
   if(!note)return local(env.t("Give the reason.","Indiquez le motif."));
   return call("POST",c.key==="contracts"?`contracts/${r.id}/end`:`departments/${r.id}/close`,{key,body:{reason:note}});};
 }
 if(!run&&c.key==="onboarding"&&["ready","back","activate"].includes(a.k)&&r.staffId){
  // the checklist is its own record (V801): read its version, then take the drawn step on it
  run=async(_v,key)=>{const cl=await call<{version?:number}>("GET",`staff/${r.staffId}/onboarding`);if(!cl.ok)return cl;
   if(typeof cl.data.version!=="number")return local(env.t("Fill in the onboarding checklist first.","Remplissez d’abord la liste d’accueil."));
   return call("POST",`staff/${r.staffId}/onboarding/steps`,{key,body:{expectedVersion:cl.data.version,action:a.k}});};
 }
 if(c.key==="id-cards"&&a.k==="revoke"&&r.staffId){
  // One press stops both the identity card and the gate badge. A person may hold only one of them, and a press repeated after a lost
  // reply finds the first already stopped: "not found" from one of the two is no failure.
  run=async(_v,key)=>{
   const card=await call("POST",`staff/${r.staffId}/card/revoke`,{key:newKey(),body:{}});if(!card.ok&&card.status!==404)return card;
   const badge=await call("POST",`staff/${r.staffId}/badge/revoke`,{key,body:{}});return !badge.ok&&badge.status===404&&card.ok?card:badge;};
 }
 if(!run&&other){
  run=(v,key)=>{const paid=v.amount?amountOf(v.amount):undefined;if(paid===null)return Promise.resolve(badAmount(env));
   const x=other(r,(v.note??"").trim(),paid?{...v,amount:paid}:v);return x?call("POST",x[0],{key,body:x[1]}):Promise.resolve(local(env.t("This record cannot take this step.","Cette fiche ne peut pas prendre cette étape.")));};
 }
 // An access request is decided by the identity service, which takes the answer alone; nobody decides their own or one they asked for.
 if(c.key==="access"&&(a.k==="approve"||a.k==="reject")){
  fields.length=0;
  run=async(_v,key)=>{const x=await decideAccess("POST",`requests/${r.id}/decision`,{key,body:{decision:a.k}});
   return x.ok?x:{...x,kind:classify(x.status),details:[]};};
 }
 return {title:pick(a.l,lang),fields,ok:pick(a.l,lang),run,notConnected:notConnectedText(c,env),onDone:done};
}
/** Other drawn steps the service already serves, each with its own endpoint and body. null = this row cannot take it. */
/** Inputs a drawn step needs that the list has no field for (the service needs them). */
const STEP_INPUTS:Record<string,{k:string;en:string;fr:string;type:FormField["type"]}[]>={
 "attendance|correct":[{k:"in",en:"In (HH:MM)",fr:"Entrée (HH:MM)",type:"text"},{k:"out",en:"Out (HH:MM)",fr:"Sortie (HH:MM)",type:"text"}],
 "contracts|renew":[{k:"until",en:"New end date",fr:"Nouvelle date de fin",type:"date"}],
 "licences|renew":[{k:"expires",en:"New expiry date",fr:"Nouvelle date d’expiration",type:"date"}],
 "suspensions|reinstate":[{k:"from",en:"From",fr:"À compter du",type:"date"}],
 "suspensions|terminate":[{k:"from",en:"From",fr:"À compter du",type:"date"}],
 "settlements|pay":[{k:"amount",en:"Amount paid, after tax",fr:"Montant versé, après impôt",type:"number"},{k:"on",en:"Paid on",fr:"Payé le",type:"date"},{k:"ref",en:"Payment reference",fr:"Référence du paiement",type:"text"}],
 "advances|pay":[{k:"ref",en:"Payment reference",fr:"Référence du paiement",type:"text"}],
};
const STEP_CALLS:Record<string,(r:Row,note:string,v:Record<string,string>)=>[string,unknown]|null>={
 "attendance|correct":(r,note,v)=>{if(r.version===undefined||!note)return null;const d=r.f.date;const i=d?at(d,v.in):null;if(!i)return null;
  return [`attendance/${r.id}/correction`,{expectedVersion:r.version,clockIn:i,clockOut:d&&v.out?outAt(d,i,v.out):null,note}];},
 "attendance|dispute":(r,note)=>r.version!==undefined?[`attendance/${r.id}/dispute`,{expectedVersion:r.version,note:note||"Disputed"}]:null,
 "advances|writeoff":(r,note)=>r.version!==undefined&&note?[`advances/${r.id}/stop`,{expectedVersion:r.version,reason:note}]:null,
 "shifts|accept":r=>r.version!==undefined?[`roster-swaps/${r.id}/accept`,{expectedVersion:r.version}]:null,
 "overtime|worked":r=>[`shifts/${r.id}/overtime-worked`,{}],
 "overtime|pay":r=>[`shifts/${r.id}/overtime-paid`,{}],
 // Reinstate or end after a suspension: a new staff change on the person (it needs the staff record version the row carries),
 // decided by a second person like every staff change.
 "suspensions|reinstate":(r,note,v)=>r.staffId&&r.f.sv&&note&&v.from?[`staff/${r.staffId}/changes`,{expectedVersion:Number(r.f.sv),kind:"REINSTATE",effectiveDate:v.from,reason:note}]:null,
 "suspensions|terminate":(r,note,v)=>r.staffId&&r.f.sv&&note&&v.from?[`staff/${r.staffId}/changes`,{expectedVersion:Number(r.f.sv),kind:"TERMINATE",effectiveDate:v.from,reason:note}]:null,
 "payment-issues|send":r=>r.f.payment&&r.version!==undefined?[`payments/${r.id}/resend`,{expectedVersion:r.version}]:null,
 "transfers|apply":r=>[`changes/${r.id}/apply`,{}],
 "advances|pay":(r,_n,v)=>r.version!==undefined&&v.ref?[`advances/${r.id}/pay-out`,{expectedVersion:r.version,reference:v.ref.trim()}]:null,
 "settlements|pay":(r,_n,v)=>r.version!==undefined&&v.amount&&v.on&&v.ref?[`final-settlements/${r.id}/payment`,{expectedVersion:r.version,amount:v.amount,paidOn:v.on,reference:v.ref.trim()}]:null,
 "contracts|renew":(r,_n,v)=>v.until?[`contracts/${r.id}/renew`,{effectiveTo:v.until}]:null,
 "licences|renew":(r,_n,v)=>v.expires?[`credentials/${r.id}/renew`,{expiresOn:v.expires}]:null,
 "visitors|in":r=>r.f.code?[`visitors/passes/${encodeURIComponent(r.f.code)}/check-in`,{}]:null,
 "visitors|out":r=>r.f.code?[`visitors/passes/${encodeURIComponent(r.f.code)}/check-out`,{}]:null,
 "positions|freeze":(r,note)=>[`positions/${r.id}/freeze`,{reason:note||undefined}],
 "positions|unfreeze":(r,note)=>[`positions/${r.id}/unfreeze`,{reason:note||undefined}],
 "contracts|end":(r,note)=>note?[`contracts/${r.id}/end`,{reason:note}]:null,
 "units|close":(r,note)=>note?[`departments/${r.id}/close`,{reason:note}]:null,
 "shift-templates|retire":(r,note)=>[`shift-templates/${r.id}/retire`,{reason:note||undefined}],
 "shift-templates|activate":(r,note)=>[`shift-templates/${r.id}/activate`,{reason:note||undefined}],
 "pay-periods|lock":r=>r.version!==undefined?[`periods/${r.id}/lock`,{expectedVersion:r.version}]:null,
 "visitors|revoke":(r,note)=>note?[`visitors/passes/${r.id}/revoke`,{reason:note}]:null,
 "id-cards|issue":r=>r.staffId?[`staff/${r.staffId}/card`,{}]:null,
};
/** List key -> decision endpoint and which drawn actions approve or refuse. */
const DECISIONS:Record<string,{path:string|((r:Row)=>string);yes:string[];no:string[]}>={
 contracts:{path:"contracts/{id}/decision",yes:["approve"],no:["reject"]},
 licences:{path:"credentials/{id}/decision",yes:["verify"],no:["reject"]},
 qualifications:{path:"credentials/{id}/decision",yes:["approve"],no:["reject"]},
 "account-links":{path:"account-links/{id}/decision",yes:["approve"],no:["reject"]},
 profile:{path:r=>r.f.field==="Sign-in link"?"account-links/{id}/decision":"credentials/{id}/decision",yes:["approve"],no:["reject"]},
 transfers:{path:"changes/{id}/decision",yes:["approve"],no:["reject"]},
 suspensions:{path:"changes/{id}/decision",yes:["suspend"],no:[]},
 assignments:{path:"changes/{id}/decision",yes:["approve"],no:["reject"]},
 rehires:{path:"changes/{id}/decision",yes:["approve"],no:["reject"]},
 exits:{path:"changes/{id}/decision",yes:["accept"],no:["reject"]},
 accounts:{path:"payment-account-changes/{id}/decision",yes:["approve"],no:["reject"]},
 adjustments:{path:"adjustments/{id}/decision",yes:["approve"],no:["reject"]},
 shifts:{path:"roster-swaps/{id}/decision",yes:["approve"],no:["reject"]},
 attendance:{path:"attendance/{id}/decision",yes:["approve"],no:["reject"]},
 advances:{path:"advances/{id}/decision",yes:["approve"],no:["reject"]},
 // V528: three people. Approve on an ENTERED settlement is the second person's check; on a CHECKED one, the third person's approval.
 settlements:{path:r=>r.f.step==="CHECKED"?"final-settlements/{id}/decision":"final-settlements/{id}/check",yes:["approve"],no:[]},
 "salary-scales":{path:"pay-grades/{id}/decision",yes:["approve"],no:[]},
};

export function noteSpec(env:Env,ref:string,staffId?:string,onDone?:()=>void):FormSpec{
 return {title:env.t("Add note","Ajouter une note")+" · "+ref,fields:[{k:"note",label:env.t("Note","Note"),type:"area",req:true,max:1000}],ok:env.t("Save","Enregistrer"),onDone,
  run:(v,key)=>call("POST","staff-records",{key,body:{kind:"note",staffId,fields:clean({note:v.note,on:ref})}}),
  notConnected:env.t("Not connected: the HR service does not keep notes on records yet.","Non connecté : le service RH ne conserve pas encore de notes sur les fiches.")};
}
export function attachSpec(env:Env,ref:string,staffId?:string,onDone?:()=>void):FormSpec{
 return {title:env.t("Note the file’s name","Noter le nom du fichier")+" · "+ref,fields:[{k:"file",label:env.t("File","Fichier"),type:"file",req:true}],ok:env.t("Save","Enregistrer"),onDone,
  note:env.t("The file’s name is recorded on the record; the file itself is kept in the hospital’s paper or document store.","Le nom du fichier est noté sur la fiche ; le fichier lui-même est conservé dans le dossier papier ou la GED de l’hôpital."),
  run:(v,key)=>call("POST","staff-records",{key,body:{kind:"attachment",staffId,fields:clean({file:v.file,on:ref})}}),
  notConnected:env.t("Not connected: the HR service does not store attached files yet.","Non connecté : le service RH ne stocke pas encore les fichiers joints.")};
}

/** The few forms of a staff file that are not a list: edit details and the added education, skill, job and family records. */
export type DetailsCtx={staffId:string;staffVersion?:number;identity?:Record<string,any>|null;names?:{given:string;family:string};
 /** the signed-in person's own profile (GET /me/profile "profile"), when they edit their own file */
 profile?:Record<string,any>|null;onDone?:()=>void;
 /** the grade of the latest approved promotion (GET /staff/{id} "grade"), shown read-only */
 grade?:string|null};
/** "Edit details". Your own file: contacts go to POST /me/profile (versioned, reviewed as before).
 *  Someone else's file (HR): names and the identity card go to POST /staff/{id}/details (staff_manage; never your own record). */
export function editDetailsSpec(env:Env,own:boolean,ctx?:DetailsCtx):FormSpec{
 const {t}=env;
 const f=(k:string,label:string,type:FormField["type"]="text",req=false,opts?:[string,string][]):FormField=>({k,label,type,req,...(opts?{opts}:{})});
 const pr=ctx?.profile??null,idn=ctx?.identity??null;
 const str=(v:unknown)=>v===null||v===undefined?"":String(v);
 const contactFields=[f("phone",t("Telephone","Téléphone"),"tel",true),f("email","Email"),f("address",t("Address","Adresse")),f("emergency",t("Emergency contact","Personne à prévenir"))];
 if(own)return {title:t("Edit details","Modifier"),ok:t("Save","Enregistrer"),fields:contactFields,onDone:ctx?.onDone,
  initial:{phone:str(pr?.personalPhone??pr?.workPhone),email:str(pr?.personalEmail??pr?.workEmail),address:str(pr?.addressLine),emergency:str(pr?.emergencyName)},
  run:ctx?(v,key)=>call("POST","me/profile",{key,body:{expectedVersion:typeof pr?.version==="number"?pr.version:0,
   preferredName:pr?.preferredName??null,workPhone:pr?.workPhone??null,personalPhone:(v.phone??"").trim()||null,workEmail:pr?.workEmail??null,personalEmail:(v.email??"").trim()||null,
   addressLine:(v.address??"").trim()||null,city:pr?.city??null,region:pr?.region??null,country:pr?.country??null,
   emergencyName:(v.emergency??"").trim()||null,emergencyRelationship:pr?.emergencyRelationship??null,emergencyPhone:pr?.emergencyPhone??null,
   languages:pr?.languages??[],consultationPoints:pr?.consultationPoints??[]}}):undefined,
  notConnected:t("Not connected: your profile could not be read.","Non connecté : votre profil n’a pas pu être lu.")};
 const idInit={given:ctx?.names?.given??"",family:ctx?.names?.family??"",sex:str(idn?.sex),born:str(idn?.birthDate).slice(0,10),nationality:str(idn?.nationality),idcard:str(idn?.idCard),idtype:str(idn?.idDocumentType),marital:str(idn?.maritalStatus)};
 const ctInit={phone:str(pr?.personalPhone??pr?.workPhone),email:str(pr?.personalEmail??pr?.workEmail),address:str(pr?.addressLine),emergency:str(pr?.emergencyName)};
 return {title:t("Edit details","Modifier"),ok:t("Save","Enregistrer"),onDone:ctx?.onDone,
  fields:[...contactFields,f("given",t("Given name","Prénom"),"text",true),f("family",t("Family name","Nom"),"text",true),
   f("sex",t("Sex","Sexe"),"select",false,[["MALE",t("Male","Masculin")],["FEMALE",t("Female","Féminin")]]),f("born",t("Born","Né(e) le"),"date"),
   f("nationality",t("Nationality","Nationalité")),f("idtype",t("Identity document","Pièce d’identité"),"select",false,[["NATIONAL_ID_CARD",t("National identity card","Carte nationale")],["PASSPORT",t("Passport","Passeport")]]),f("idcard",t("Document number","Numéro de la pièce")),
   f("marital",t("Marital status","Situation familiale"),"select",false,[["SINGLE",t("Single","Célibataire")],["MARRIED",t("Married","Marié(e)")],["DIVORCED",t("Divorced","Divorcé(e)")],["WIDOWED",t("Widowed","Veuf, veuve")],["SEPARATED",t("Separated","Séparé(e)")]]),{...f("grade",t("Category","Catégorie")),readOnly:true}],
  note:t("Category is shown but not changed here: a grade and step change is proposed in Pay (grade assignment) and approved by another person.","La catégorie est affichée mais pas modifiée ici : un changement de grade et d’échelon est proposé dans la Paie (affectation de grade) et approuvé par une autre personne."),
  initial:{...ctInit,...idInit,grade:str(ctx?.grade)},
  run:ctx&&ctx.staffVersion!==undefined?async(v,key)=>{
   const contactsChanged=(Object.keys(ctInit) as (keyof typeof ctInit)[]).some(k=>(v[k]??"").trim()!==ctInit[k]);
   const identityChanged=(Object.keys(idInit) as (keyof typeof idInit)[]).some(k=>(v[k]??"").trim()!==idInit[k]);
   if(contactsChanged){
    const r=await call("POST",`staff/${ctx.staffId}/profile`,{key:identityChanged?second(key):key,body:{expectedVersion:typeof pr?.version==="number"?pr.version:0,
     preferredName:pr?.preferredName??null,workPhone:pr?.workPhone??null,personalPhone:(v.phone??"").trim()||null,workEmail:pr?.workEmail??null,personalEmail:(v.email??"").trim()||null,
     addressLine:(v.address??"").trim()||null,city:pr?.city??null,region:pr?.region??null,country:pr?.country??null,
     emergencyName:(v.emergency??"").trim()||null,emergencyRelationship:pr?.emergencyRelationship??null,emergencyPhone:pr?.emergencyPhone??null,
     languages:pr?.languages??[],consultationPoints:pr?.consultationPoints??[]}});
    if(!r.ok||!identityChanged)return r;
   }
   return call("POST",`staff/${ctx.staffId}/details`,{key,body:{expectedVersion:ctx.staffVersion,givenName:v.given||null,familyName:v.family||null,
    sex:v.sex||null,birthDate:v.born||null,nationality:v.nationality||null,idCard:(v.idcard??"").trim()===idInit.idcard?null:v.idcard||null,maritalStatus:v.marital||null,idDocumentType:v.idtype||null}});
  }:undefined,
  notConnected:t("Not connected: the staff record could not be read.","Non connecté : la fiche n’a pas pu être lue.")};
}
export type ExtraKind={k:string;title:[string,string];fields:{k:string;en:string;fr:string;type:FormField["type"];req?:boolean}[]};
export const EXTRA_KINDS:Record<string,ExtraKind[]>={
 personal:[{k:"fam",title:["Family member","Membre de la famille"],fields:[{k:"a",en:"Name",fr:"Nom",type:"text",req:true},{k:"b",en:"Relation",fr:"Lien",type:"text",req:true},{k:"c",en:"Born",fr:"Né(e) le",type:"date"}]}],
 education:[
  {k:"edu",title:["Qualification","Diplôme"],fields:[{k:"a",en:"Qualification",fr:"Diplôme",type:"text",req:true},{k:"b",en:"School",fr:"Établissement",type:"text",req:true},{k:"c",en:"Year",fr:"Année",type:"number",req:true}]},
  {k:"skill",title:["Skill","Compétence"],fields:[{k:"a",en:"Skill",fr:"Compétence",type:"text",req:true},{k:"b",en:"Level",fr:"Niveau",type:"text"}]},
  {k:"past",title:["Previous job","Emploi précédent"],fields:[{k:"a",en:"Job",fr:"Poste",type:"text",req:true},{k:"b",en:"Employer",fr:"Employeur",type:"text",req:true},{k:"c",en:"Years",fr:"Années",type:"text"}]}],
 training:[{k:"course",title:["Completed course","Formation suivie"],fields:[{k:"a",en:"Course",fr:"Formation",type:"text",req:true},{k:"b",en:"Result",fr:"Résultat",type:"text"},{k:"c",en:"Date",fr:"Date",type:"date",req:true}]}]
};
export function extraSpec(x:ExtraKind,env:Env,staffId?:string,onDone?:()=>void):FormSpec{
 return {title:pick(x.title,env.lang),ok:env.t("Save","Enregistrer"),fields:x.fields.map(f=>({k:f.k,label:env.lang==="fr"?f.fr:f.en,type:f.type,req:f.req})),onDone,
  run:staffId?(v,key)=>call("POST","staff-records",{key,body:{kind:x.k,staffId,fields:clean(v)}}):undefined,
  notConnected:env.t("This cannot be saved here yet.","Ceci ne peut pas encore être enregistré ici.")};
}

