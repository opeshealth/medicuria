/**
 * What each register of drawing 21 reads and which steps its service accepts. A register with no service call that lists its records has no
 * `list`: the screen draws it and says "Not connected" with the reason written here. Nothing is invented.
 */
import {shortCode} from "../../lib/registry/patient-number.mjs";
import {bff} from "../../lib/clinical-bff";
import {api as scheduling,serviceName,type Row as SchedRow} from "../../lib/scheduling/client";
import {BLOCK_REASONS,CLOSURE_REASONS} from "../../lib/scheduling/reason-codes";
import {dayWindow} from "../../lib/dashboards/office.mjs";
import {facilityClockIn,facilityDay} from "../../lib/facility-format";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {proofBody} from "../registry/IdentityProofIssue";
import {documentTypes,type ProofSettings} from "../registry/IdentityProofSettings";
import {EVIDENCE_KINDS,MERGE_DECISION_REASONS,describeEvidence,evidenceRef,type Code} from "../../lib/registry/governed-codes";
import {heldWords,readHeld,workWords} from "../../lib/registry/merge-work";
import {DISCARD_REASONS,RELEASE_REASONS} from "../../lib/observations/resolution-reasons";
import {recordNumber,sexShort} from "../../lib/registry/patient-search";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {detailedPath} from "../../lib/app-shell/detailed-view.mjs";
import {bi} from "../support-clinics/register/text";
import {mayRead,moduleOn} from "../../lib/app-shell/viewer-access";
import {phaseOf,codeWords,day,http,refusal,type Http} from "../support-clinics/register/http";
import type {ActCheck,ActResult,Both,Conn,Conns,Env,FieldDef,ListResult,Row,SettingToggle,Values} from "../support-clinics/register/types";
import {showTime,facilityZone} from "../../lib/facility-profile";
import {printSrc,type ArchiveDetail} from "../../lib/forms-and-documents/document-print";
import {inUse,recordItems,sameTemplate} from "../../lib/forms-and-documents/published-templates";
import {staffNames} from "../drawn-support/register/staff-names";
import {printAndReturn} from "../print/print-frame";

const b=(en:string,fr:string):Both=>[en,fr];
const link=(id:string)=>{try{return screenPath(id);}catch{return undefined;}};
/** The earlier working screen behind a drawn page: a link to its plain address would only open the drawn page again. */
const detailed=(id:string)=>{try{return detailedPath(id);}catch{return undefined;}};

/* ---------- patient registry: the merge queue ---------- */
type Queue={merges:{requestId:string;sourcePatientId:string;targetPatientId:string;evidenceRef:string;requestedAt:string;openWork?:Record<string,number>}[];unmerges?:unknown[]};
const reasonSelect:FieldDef={k:"reasonCode",en:"Decision reason",fr:"Motif de décision",type:"select",req:true,opts:MERGE_DECISION_REASONS.map(r=>[r.en,r.fr] as const)};
const codeOf=(label:string|undefined)=>MERGE_DECISION_REASONS.find(r=>r.en===label)?.code??"";
/** Approves or refuses a merge of two patient records. A reason is required. */
const decide=(approve:boolean)=>async(row:Row,v:Record<string,string>,key:string):Promise<ActResult>=>{
 const reasonCode=codeOf(v.reasonCode);
 if(!reasonCode)return {ok:false,status:422,error:"reason_required"};
 const r=await bff("registry","POST","merge-decision/"+row.id,{body:{commandId:key,approve,reasonCode,...(approve&&workWords(row.openWork,"en")?{openWorkSeen:true}:{})},idempotencyKey:key});
 return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};
};
type Who={legalName:string|null;dateOfBirth:string|null;estimatedAgeYears?:number|null;administrativeSex?:string|null};
/** One patient in a line: name, number, birth date or age, sex. null when the registry does not give the record. */
async function person(id:string,lang:"en"|"fr"):Promise<string|null>{
 const r=await bff<Who>("registry","GET","read/"+id);
 if(!r.ok)return null;
 const d=r.data,born=d.dateOfBirth?d.dateOfBirth.split("-").reverse().join("/"):d.estimatedAgeYears!=null?"≈ "+d.estimatedAgeYears+(lang==="fr"?" ans":" years"):lang==="fr"?"naissance inconnue":"birth date unknown";
 return [d.legalName||"—",recordNumber(id),born,sexShort(d.administrativeSex??null,lang)].filter(Boolean).join(" · ");
}
/** Two records are joined only by someone who has both in front of them: an unread one stops the step. */
async function bothPeople(first:string,second:string,lang:"en"|"fr"):Promise<{people:[string,string]}|{stop:string}>{
 const [a,b2]=await Promise.all([person(first,lang),person(second,lang)]);
 return a&&b2?{people:[a,b2]}:{stop:lang==="fr"?"L’un des deux dossiers n’a pas pu être lu : l’étape ne peut pas continuer. Fermez ce formulaire et réessayez.":"One of the two records could not be read, so this step cannot go on. Close this form and try again."};
}
const mergeFacts=async(row:Row,lang:"en"|"fr"):Promise<ActCheck>=>{
 const [r,held]=await Promise.all([bothPeople(row.patientRef??"",row.refs?.f1??"",lang),readHeld(row.refs?.f1??"")]);
 if("stop" in r)return {notes:[],stop:r.stop};
 const fr=lang==="fr",work=workWords(row.openWork,lang);
 return {notes:[(fr?"Dossier conservé : ":"Record kept: ")+r.people[0],(fr?"Dossier fermé : ":"Record closed: ")+r.people[1],
  ...(work?[fr?"Encore ouvert sur le dossier à fermer : "+work+". Rien ne pourra plus y être ajouté.":"Still open on the record that closes: "+work+". Nothing more can be added to it."]:[]),heldWords(held,lang)]};
};
/** The merges done and the requests to undo one are decided on the registry's own page, which shows the effect first. */
const undoLink=(()=>{const href=detailed("M01-S06");return href?{label:b("Undo a merge or decide an undo request","Annuler une fusion ou décider d’une demande d’annulation"),href}:undefined;})();
/** The line under a patient name: when it was asked. The first eight characters of an internal reference tell the reader nothing. */
const whenOf=(at:string|null|undefined,id:string):string=>at?showTime(at):shortCode(id);
/* Reporting a duplicate and proposing a merge are one request of the registry: both patients are chosen here, by name and number, with the document
 * seen. Nothing is joined by it; it is decided in Merge approval and history. */
const evidenceFields:FieldDef[]=[{k:"kind",en:"Document seen",fr:"Pièce présentée",type:"select",req:true,opts:EVIDENCE_KINDS.map(k=>[k.en,k.fr] as const)},
 {k:"number",en:"Number on the document",fr:"Numéro de la pièce",type:"text",req:true,opts:[]}];
const pairFields:readonly FieldDef[]=[{k:"keep",en:"Record kept",fr:"Dossier conservé",type:"patient",req:true,opts:[]},
 {k:"close",en:"Record that closes",fr:"Dossier qui se ferme",type:"patient",req:true,opts:[]},...evidenceFields];
/** Asks the registry to join two records, with the document that shows they are one person. */
async function askMerge(source:string,target:string,v:Record<string,string>,key:string):Promise<ActResult>{
 if(source===target)return {ok:false,status:422,error:"same_patient"};
 const ev=evidenceRef(EVIDENCE_KINDS.find(k=>k.en===v.kind)?.code??"",v.number??"");
 if(!ev)return {ok:false,status:422,error:"invalid_evidence"};
 const r=await bff("registry","POST","merge-request",{body:{commandId:key,sourcePatientId:source,targetPatientId:target,evidenceRef:ev},idempotencyKey:key});
 return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};
}
const proposePair={
 createFields:async()=>pairFields,
 createAbout:(_v:unknown,lang:"en"|"fr")=>({notes:[lang==="fr"?"La décision se prend dans Validation et historique des fusions.":"It is decided in Merge approval and history."]}),
 create:(v:Record<string,string>,key:string)=>askMerge(v.close,v.keep,v,key),
};
const MERGE_LIST_MAX=100,PAIR_LIST_MAX=200;
const merges:Conn={
 secondBySetting:["a0"],
 ...proposePair,
 actCheck:{a0:mergeFacts,a1:async(row,lang)=>{const f=await mergeFacts(row,lang);return {notes:f.notes};}},noReason:["a1"],also:undoLink,
 why:b("The registry did not give the merge queue.","Le registre n'a pas donné la file des fusions."),link:detailed("M01-S06"),
 actWhy:b("A merge is proposed from the registry workbench, where both patients are chosen and the evidence document is entered; undoing a merge shows its effect first.","Une fusion se propose depuis le poste du registre, où les deux patients sont choisis et la pièce justificative saisie ; annuler une fusion en montre d'abord l'effet."),
 actFields:{a0:[reasonSelect],a1:[reasonSelect]},
 list:async({signal})=>{
  const r=await bff<Queue>("registry","GET","merge-queue");
  if(signal?.aborted)return {ok:false,phase:"unavailable"};
  if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
  if(!Array.isArray(r.data?.merges))return {ok:false,phase:"unavailable"};
  return {ok:true,cut:r.data.merges.length>=MERGE_LIST_MAX?"end":undefined,rows:r.data.merges.map(m=>({id:m.requestId,ref:whenOf(m.requestedAt,m.requestId),patientRef:m.targetPatientId,refs:{f1:m.sourcePatientId},openWork:m.openWork,state:"PENDING",at:m.requestedAt,
   values:{f0:recordNumber(m.targetPatientId),f1:recordNumber(m.sourcePatientId),f2:bi(describeEvidence(m.evidenceRef,"en"),describeEvidence(m.evidenceRef,"fr"))}}))};
 },
 acts:{a0:decide(true),a1:decide(false)},
};

/* ---------- scheduling ---------- */
type Page={items:SchedRow[];nextCursor?:string};
/** Reads four pages of 50 rows from the appointments service, four more each time the person asks for more, and says when others follow. */
async function pages(route:string,{signal,more=1}:Env):Promise<{ok:true;rows:SchedRow[];cut?:"more"}|{ok:false;res:ListResult}>{
 const rows:SchedRow[]=[];let after:string|undefined;
 for(let i=0;i<4*more;i++){
  const r=await scheduling<Page>("GET",route,{query:after?{limit:50,after}:{limit:50},signal});
  if(!r.ok)return {ok:false,res:{ok:false,phase:phaseOf(r.status,r.error)}};
  if(!Array.isArray(r.data?.items))return {ok:false,res:{ok:false,phase:"unavailable"}};
  rows.push(...r.data.items);after=r.data.nextCursor;
  if(!after)break;
 }
 return {ok:true,rows,cut:after?"more":undefined};
}
// The weekday is read in the hospital time zone (facility setting, default Africa/Douala); UTC only while the profile has not arrived.
const weekday=(iso:string)=>{const d=new Date(iso);if(Number.isNaN(d.getTime()))return "";const timeZone=facilityZone()??"UTC";return bi(d.toLocaleDateString("en",{weekday:"long",timeZone}),d.toLocaleDateString("fr",{weekday:"long",timeZone}));};
const stopReason:FieldDef={k:"reasonCode",en:"Reason",fr:"Motif",type:"select",req:true,opts:BLOCK_REASONS.map(r=>[r.en,r.fr] as const)};
const act=(r:{ok:boolean;status:number;error?:string}):ActResult=>r.ok?{ok:true}:{ok:false,status:r.status,error:r.error??"request_failed"};
/** The service answers one word when a time is no longer free; which one it is depends on what was asked. */
const taken=(r:Parameters<typeof act>[0],word:string):ActResult=>act(!r.ok&&(r.error==="database_conflict"||r.error==="booking_conflict")?{...r,error:word}:r);
/** A moment on the hospital's clock ("2026-12-27", "08:30"), as the service wants it. */
const instantOf=(date:string,clock:string):string=>{
 const mins=(x:string)=>Number(x.slice(0,2))*60+Number(x.slice(3,5)),zone=facilityZone(),t=dayWindow(new Date(date+"T12:00:00Z"),zone).start.getTime()+mins(clock)*60000;
 // On the day the clocks change, the day's start and the wanted hour are not the same distance apart.
 return new Date(t+(mins(clock)-mins(facilityClockIn(t,zone)))*60000).toISOString();};
/** A hospital day some days from today; the forms open with it written. */
const dayFrom=(n:number)=>()=>new Date(Date.parse(facilityDay(new Date(),facilityZone())+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
const nameOfService=(r:Parameters<typeof serviceName>[0])=>bi(serviceName(r,"en"),serviceName(r,"fr"));
/** The clinics, imaging rooms and doctors that can be booked, by name. A hospital with none of these kinds gets its whole active list, as at reception. */
async function serviceField(k:string,en:string,fr:string,all=false):Promise<FieldDef|null>{
 const r=await scheduling<{items:SchedRow[]}>("GET","resources/page",{query:{limit:100}});
 if(!r.ok||!Array.isArray(r.data?.items))return null;
 const active=r.data.items.filter(x=>!x.status||x.status==="ACTIVE"),kinds=active.filter(x=>!x.resource_type||x.resource_type==="CLINIC"||x.resource_type==="IMAGING"),list=all||!kinds.length?active:kinds;
 return {k,en,fr,type:"select",req:true,opts:list.map(x=>[serviceName(x,"en")||"—",serviceName(x,"fr")||"—"] as const),vals:list.map(x=>x.id)};
}
/** May this person publish and close slots? The service says so with the hospital's setting. Not known: the buttons stay and the service decides. */
async function slotRights(signal?:AbortSignal):Promise<{publish?:boolean;block?:boolean}>{
 const r=await scheduling<{viewerMayPublish?:boolean;viewerMayBlock?:boolean}>("GET","reception-publish-settings",{signal});
 return r.ok?{publish:r.data?.viewerMayPublish,block:r.data?.viewerMayBlock}:r.status===403?{publish:false,block:false}:{};
}
const availability:Conn={
 why:b("The scheduling service did not give the bookable slots.","Le service de rendez-vous n'a pas donné les plages réservables."),link:detailed("M02-S05"),
 actWhy:b("A new slot is made from a registered doctor or room, with its roster; the scheduling workbench does that.","Une plage se crée depuis un médecin ou une salle enregistrés, avec son tour de service ; le poste des rendez-vous le fait."),
 actFields:{a0:[stopReason]},noReason:["a0","a1"],quick:["a1"],
 list:async env=>{
  const [r,may]=await Promise.all([pages("slots/page",env),slotRights(env.signal)]);
  if(!r.ok)return r.res;
  return {ok:true,cut:r.cut,mayCreate:may.publish,rows:r.rows.map(s=>({id:s.id,ref:s.starts_at?showTime(s.starts_at):"",state:/BLOCK/.test(s.status)?"OFF":"ACTIVE",version:s.version,at:s.created_at,
   // Closing and reopening is another right than reading: without it no button is offered.
   ...(may.block===false?{stepsOf:"NONE"}:{}),
   values:{f0:nameOfService(s),f1:s.starts_at?weekday(s.starts_at):"",f2:s.starts_at?showTime(s.starts_at):"",f3:s.ends_at?showTime(s.ends_at):"",f4:""}}))};
 },
 // What the service keeps of a slot: who or where, the day, the hours, and a repeat. The other drawn boxes have no place there and are not asked.
 createFields:async()=>{
  const who=await serviceField("f0","Doctor or room","Médecin ou salle",true);
  return who&&[who,{k:"day",en:"Date",fr:"Date",type:"date",req:true,opts:[],init:dayFrom(0)},{k:"f2",en:"From",fr:"De",type:"time",req:true,opts:[]},{k:"f3",en:"To",fr:"À",type:"time",req:true,opts:[]},
   {k:"repeat",en:"Repeats",fr:"Répétitions",type:"select",req:true,opts:[["Once","Une fois"],["Every week","Chaque semaine"],["Every weekday","Chaque jour ouvré"]],vals:["ONCE","WEEK","WEEKDAYS"],init:"ONCE"},
   {k:"until",en:"Repeat until (if it repeats, 92 days at most)",fr:"Répéter jusqu’au (si répété, 92 jours au plus)",type:"date",req:false,opts:[]}];
 },
 create:async(v,key)=>{
  // The choices could not be read, so the drawn text boxes were shown: free text names no doctor or room.
  if(!v.day||!v.repeat)return {ok:false,status:503,error:"choices_not_read"};
  const length=Number(v.f3?.slice(0,2))*60+Number(v.f3?.slice(3,5))-Number(v.f2?.slice(0,2))*60-Number(v.f2?.slice(3,5));
  if(!(length>0))return {ok:false,status:422,error:"end_after_start"};
  if(v.repeat==="ONCE")return taken(await scheduling("POST","slots",{body:{resourceId:v.f0,startsAt:instantOf(v.day,v.f2),endsAt:instantOf(v.day,v.f3)},idempotencyKey:key}),"slot_overlaps");
  if(!v.until||v.until<v.day)return {ok:false,status:422,error:"repeat_until_required"};
  const r=await scheduling<{slotsCreated?:number}>("POST","recurrence-rules",{body:{resourceId:v.f0,localStart:v.f2,durationMinutes:length,daysOfWeek:v.repeat==="WEEK"?[new Date(v.day+"T00:00:00Z").getUTCDay()||7]:[1,2,3,4,5],validFrom:v.day,validUntil:v.until},idempotencyKey:key});
  return r.ok&&r.data?.slotsCreated===0?{ok:false,status:422,error:"no_slot_made"}:taken(r,"slot_overlaps");
 },
 acts:{
  a0:async(row,v,key)=>{const code=BLOCK_REASONS.find(r=>r.en===v.reasonCode)?.code;if(!code)return {ok:false,status:422,error:"reason_required"};
   return act(await scheduling("POST","slots/"+row.id+"/block",{body:{expectedVersion:row.version,reasonCode:code},idempotencyKey:key}));},
  a1:async(row,v,key)=>act(await scheduling("POST","slots/"+row.id+"/unblock",{body:{expectedVersion:row.version},idempotencyKey:key})),
 },
};
/** May this person give a time, take the patient's answer and keep the waiting list? A service that does not say so yet: the buttons stay and it decides. */
async function waitRights(signal?:AbortSignal):Promise<{offer?:boolean;accept?:boolean;waitlist?:boolean}>{
 const r=await scheduling<{viewerMayOffer?:boolean;viewerMayAccept?:boolean;viewerMayWaitlist?:boolean}>("GET","reception-publish-settings",{signal});
 return r.ok?{offer:r.data?.viewerMayOffer,accept:r.data?.viewerMayAccept,waitlist:r.data?.viewerMayWaitlist}:{};
}
/** Adding a patient needs the right to check who they are. undefined when the rights could not be read: the service then decides. */
async function mayCheckIdentity():Promise<boolean|undefined>{
 const r=await http<{capabilities?:string[]}>("GET","/api/clinical/my-capabilities");
 return r.ok&&Array.isArray(r.data?.capabilities)?r.data.capabilities.includes("patient:identity-proof"):undefined;
}
/** The service answers at most 31 days of free times at once: one day less, so a change of clocks never refuses the read. */
const READ_DAYS=30;
/** What a waiting place asks for, kept while the list is shown: a free time is looked for in this service and between these days. */
const wanted=new Map<string,{service?:string;from?:string|null;until?:string|null}>();
/** The service adds a patient only with a check of who they are. The document seen, the person who came with them, or the date of birth they told. */
const WITH:readonly (readonly [string,string,string])[]=[["MOTHER","Mother","Mère"],["FATHER","Father","Père"],["LEGAL_GUARDIAN","Guardian","Tuteur"],["NEXT_OF_KIN","Next of kin","Proche"]];
async function identityFields():Promise<FieldDef[]>{
 const r=await bff<ProofSettings>("registry","GET","identity-proof-settings"),takes=(kind:string)=>!r.ok||!r.data.evidenceKinds||r.data.evidenceKinds.split(",").includes(kind);
 const seen=[...(takes("DOCUMENT")&&r.ok?documentTypes(r.data.documentTypes??"").map(d=>["DOCUMENT:"+d.code,"Seen: "+d.en,"Vu : "+d.fr] as const):[]),
  ...(takes("GUARDIAN")?WITH.map(([code,en,fr])=>["GUARDIAN:"+code,"Came with: "+en,"Accompagné par : "+fr] as const):[]),
  ...(takes("DEMOGRAPHICS")?[["DEMOGRAPHICS:","Date of birth asked","Date de naissance demandée"] as const]:[])];
 return [{k:"identity",en:"Identity checked with",fr:"Identité contrôlée avec",type:"select",req:true,opts:seen.map(x=>[x[1],x[2]] as const),vals:seen.map(x=>x[0])},
  {k:"born",en:"Date of birth told by the patient (if asked)",fr:"Date de naissance dite par le patient (si demandée)",type:"date",req:false,opts:[]}];
}
/** The check of one press, kept until its waiting place is saved: after a lost answer the same check is sent, so the patient is added once. */
const checked=new Map<string,string>();
async function identityCheck(v:Values,key:string):Promise<{ok:true;proofId:string}|{ok:false;res:ActResult}>{
 const had=checked.get(key);if(had)return {ok:true,proofId:had};
 const no=(status:number,error:string)=>({ok:false as const,res:{ok:false as const,status,error}});
 const [kind,code]=(v.identity??"").split(":") as [Parameters<typeof proofBody>[1],string];
 let name="";
 if(kind==="DEMOGRAPHICS"){
  if(!v.born)return no(422,"date_of_birth_required");
  const d=await bff<{legalName:string|null}>("registry","GET","read/"+v.patient);
  if(!d.ok||!d.data.legalName)return no(d.ok?422:d.status,d.ok?"evidence_mismatch":d.error);
  name=d.data.legalName;
 }
 const body=proofBody("WAITLIST",kind,{name,dob:v.born??"",code:"",value:"",ref:code?code+":SEEN-AT-DESK":"",relation:kind==="GUARDIAN"?code:"",document:kind==="DOCUMENT"?code:""});
 if(!body)return no(422,"invalid_evidence");
 // The same choices keep their command until the registry answers, as at reception.
 const intent=requestIntent("POST","registry/identity-proof/"+v.patient,body),commandId=clientIntents.id(intent);
 const p=await bff<{token:string}>("registry","POST","identity-proof/"+v.patient,{body:{...body,commandId},idempotencyKey:commandId});
 clientIntents.settle(intent,p.status);
 if(!p.ok)return no(p.status,p.error);
 const r=await scheduling<{proofId:string;patientRef:string}>("POST","patient-proofs",{body:{token:p.data.token}});
 if(!r.ok)return no(r.status,r.error);
 if(r.data.patientRef!==v.patient)return no(422,"evidence_mismatch");
 checked.set(key,r.data.proofId);
 return {ok:true,proofId:r.data.proofId};
}
const WAIT_STATE:Record<string,string>={WAITING:"NEW",OFFERED:"SENT",BOOKED:"OK",EXPIRED:"CLOSED",CANCELLED:"CLOSED"};
const waitlist:Conn={
 why:b("The scheduling service did not give the waiting list.","Le service de rendez-vous n'a pas donné la liste d'attente."),link:detailed("M02-S04"),
 actWhy:b("The other steps of the waiting list are taken on the earlier page.","Les autres étapes de la liste d'attente se font sur la page précédente."),
 settled:["OK"],noReason:["a0","a2"],quick:["accept","expire"],
 actFields:{a2:[{k:"reasonCode",en:"Reason",fr:"Motif",type:"select",req:true,opts:CLOSURE_REASONS.map(r=>[r.en,r.fr] as const),vals:CLOSURE_REASONS.map(r=>r.code),init:"PATIENT_REQUEST"}]},
 // A time that was given waits for the patient's answer: the yes makes the appointment.
 moreActs:[{id:"accept",en:"Patient accepts",fr:"Le patient accepte",icon:"check",from:["SENT"],to:"OK",by:["clerk"],second:false,reason:false,confirm:false},
  {id:"expire",en:"Offer expired",fr:"Proposition expirée",icon:"hourglass",from:["SENT"],to:"CLOSED",by:["clerk"],second:false,reason:false,confirm:false}],
 list:async env=>{
  const [w,res,mayCheck,may]=await Promise.all([pages("waitlist/page",env),scheduling<SchedRow[]>("GET","resources",{query:{limit:100},signal:env.signal}),mayCheckIdentity(),waitRights(env.signal)]);
  if(!w.ok)return w.res;
  const mayCreate=may.waitlist===false?false:mayCheck,without=[...(may.offer===false?["a0","expire"]:[]),...(may.accept===false?["accept"]:[]),...(may.waitlist===false?["a2"]:[])];
  const named=new Map((res.ok&&Array.isArray(res.data)?res.data:[]).map(x=>[x.id,x]));
  return {ok:true,cut:w.cut,mayCreate,rows:w.rows.map(x=>{wanted.set(x.id,{service:x.resource_id,from:x.preferred_from,until:x.preferred_until});
   return {id:x.id,ref:x.created_at?showTime(x.created_at):"",patientRef:x.patient_ref,version:x.version,at:x.created_at,state:WAIT_STATE[x.status]??"NEW",...(without.length?{without}:{}),
    values:{f0:x.patient_ref?recordNumber(x.patient_ref):"",f1:nameOfService(x.resource_code?x:named.get(x.resource_id??"")??x),f2:x.priority!=null?String(x.priority):"",f3:day(x.preferred_from)}};})};
 },
 createFields:async()=>{
  const [service,identity]=await Promise.all([serviceField("f1","Service","Service"),identityFields()]);
  return service&&[{k:"patient",en:"Patient",fr:"Patient",type:"patient",req:true,opts:[]},...identity,service,
   {k:"f2",en:"Priority (1 is first)",fr:"Priorité (1 passe en premier)",type:"select",req:true,opts:"123456789".split("").map(n=>[n,n] as const),init:"5"},
   {k:"f3",en:"Wanted from",fr:"Souhaité à partir du",type:"date",req:true,opts:[],init:dayFrom(3)},{k:"until",en:"Wanted until",fr:"Souhaité jusqu’au",type:"date",req:true,opts:[],init:dayFrom(14)}];
 },
 create:async(v,key)=>{
  if(!v.identity||!v.until)return {ok:false,status:503,error:"choices_not_read"};
  if(v.until<v.f3)return {ok:false,status:422,error:"invalid_period"};
  const who=await identityCheck(v,key);
  if(!who.ok)return who.res;
  const r=await scheduling("POST","waitlist",{body:{patientRef:v.patient,proofId:who.proofId,resourceId:v.f1,priority:Number(v.f2),preferredFrom:instantOf(v.f3,"00:00"),preferredUntil:instantOf(v.until,"23:59")},idempotencyKey:key});
  // Kept only while the answer is not known.
  if(r.ok||(r.status>=400&&r.status<500&&r.status!==401))checked.delete(key);
  return act(r);
 },
 // Give a slot: the free times of the wanted service on the wanted days, the only ones the service takes.
 actCheck:{a0:async(row,lang,{signal})=>{
  const fr=lang==="fr",w=wanted.get(row.id),now=Date.now(),from=Math.max(now,Date.parse(w?.from??"")||now),until=Math.min(Date.parse(w?.until??"")||Infinity,from+READ_DAYS*86400000);
  const none={notes:[],stop:fr?"Aucune heure libre dans ce service pour les jours souhaités. Ajoutez une plage dans Disponibilités, ou retirez cette demande et ajoutez-la avec d’autres jours.":"No free time in this service on the wanted days. Add a slot in Doctor and room availability, or remove this request and add it with other days."};
  if(!w?.service||until<=from)return none;
  const r=await scheduling<{slots:{slotId:string;startsAt:string}[]}>("GET","resources/"+w.service+"/availability",{query:{from:new Date(from).toISOString(),to:new Date(until).toISOString(),limit:100},signal});
  if(!r.ok||!Array.isArray(r.data?.slots))return {notes:[],stop:fr?"Les heures libres n’ont pas pu être lues. Fermez ce formulaire et réessayez.":"The free times could not be read. Close this form and try again."};
  if(!r.data.slots.length)return none;
  return {notes:[],fields:[{k:"slot",en:"Free time",fr:"Heure libre",type:"select",req:true,opts:r.data.slots.map(s=>[showTime(s.startsAt),showTime(s.startsAt)] as const),vals:r.data.slots.map(s=>s.slotId)},
   {k:"answer",en:"Patient must answer before",fr:"Le patient doit répondre avant le",type:"date",req:true,opts:[],init:dayFrom(2)}]};
 }},
 // The check of who the patient is lives some days only. When it ended before the yes, the same form takes a new one; most answers never ask.
 askWhen:{accept:{error:"evidence_unavailable",check:async(_row,lang)=>{
  const note=refusal("evidence_unavailable",lang);
  if(await mayCheckIdentity()===false)return {notes:[],stop:note+(lang==="fr"?" Votre fonction ne comprend pas ce contrôle : demandez à la réception d’enregistrer la réponse.":" Your job does not include that check: ask reception to record the answer.")};
  return {notes:[note],fields:await identityFields()};
 }}},
 acts:{
  a0:async(row,v,key)=>taken(await scheduling("POST","waitlist/"+row.id+"/offer",{body:{expectedVersion:row.version,slotId:v.slot,expiresAt:instantOf(v.answer,"23:59")},idempotencyKey:key}),"slot_not_open"),
  a2:async(row,v,key)=>act(await scheduling("POST","waitlist/"+row.id+"/cancel",{body:{expectedVersion:row.version,reasonCode:v.reasonCode},idempotencyKey:key})),
  accept:async(row,v,key)=>{
   if(v.identity){const who=await identityCheck({...v,patient:row.patientRef??""},key);if(!who.ok)return who.res;}
   const r=await scheduling("POST","waitlist/"+row.id+"/accept",{body:{expectedVersion:row.version},idempotencyKey:key});
   if(r.ok||(r.status>=400&&r.status<500&&r.status!==401))checked.delete(key);
   return taken(r,"slot_not_open");
  },
  expire:async(row,_v,key)=>act(await scheduling("POST","waitlist/"+row.id+"/expire",{body:{expectedVersion:row.version},idempotencyKey:key})),
 },
};

/* ---------- M31 documents: workbench, signing and amendment, archive and print ---------- */
/** One document of the M31 archive listing (DocumentPrintService.view). */
type M31Doc={itemId:string;title?:string|null;status:string;itemVersion:number;documentVersion?:number|null;language?:string|null;
 signedAt?:string|null;printCount?:number|null;printRefusal?:string|null;signatureRef?:string|null;patientRef?:string|null};
const OPS="/api/operations/proxy/M31/documents";
// An amended document waits for its new signature, like a draft: shown as closed, nobody was asked to sign it.
const m31State=(s:string,draft:"NEW"|"PENDING")=>s==="DOCUMENT_DRAFT"||s==="DOCUMENT_AMENDED"?draft:s==="DOCUMENT_SIGNED"?"DONE":"OPEN";
/** 400 documents at first, 400 more each time the person asks for more. */
async function m31Docs(status:string|null,{signal,more=1}:Env):Promise<{ok:true;docs:M31Doc[];cut?:"more"}|{ok:false;res:ListResult}>{
 const docs:M31Doc[]=[];
 for(let offset=0;offset<400*more;offset+=100){
  const r=await http<M31Doc[]>("GET",OPS+"?limit=100&offset="+offset+(status?"&status="+status:""),{signal});
  if(!r.ok)return {ok:false,res:{ok:false,phase:phaseOf(r.status,r.error)}};
  if(!Array.isArray(r.data))return {ok:false,res:{ok:false,phase:"unavailable"}};
  docs.push(...r.data);
  if(r.data.length<100)return {ok:true,docs};
 }
 return {ok:true,docs,cut:"more"};
}
const docRow=(d:M31Doc,draft:"NEW"|"PENDING",values:Record<string,string>):Row=>({id:d.itemId,ref:d.title??shortCode(d.itemId),
 state:m31State(d.status,draft),version:d.itemVersion,at:d.signedAt??undefined,patientRef:d.patientRef??undefined,values});
const m31Link=link("M31-S06");
/** The very document, open at its step in the archive: it is not looked for a second time. A signed document is amended by writing its new content
 * first; the signing step finds nothing to sign before that. */
const openDoc=(work:"sign"|"fill",steps:string[])=>(row:Row,step?:string)=>m31Link&&(!step||steps.includes(step))?m31Link+"?record="+encodeURIComponent(row.id)+"&do="+(row.state==="DONE"?"fill":work):null;
/* A new document: the patient, the published template and the language. Its content is written next, on the template's own fields ("Fill"). */
const M31_ITEMS="/api/operations/proxy/M31/items",templateTitles=new Map<string,string>();
async function documentFields():Promise<readonly FieldDef[]|null>{
 const items=await recordItems(async path=>{const r=await http<unknown>("GET","/api/operations/proxy/"+path);return r.ok?r.data:null;});
 if(!items)return null;
 const word=(v:unknown)=>String(v??"");
 const templates=inUse(items,"TEMPLATE"),kept=inUse(items,"RETENTION_CODE");
 for(const x of templates)templateTitles.set(x.id,word(x.fields.title));
 const none=templates.length===0;
 return [{k:"patient",en:"Patient",fr:"Patient",type:"patient",req:true,opts:[]},
  {k:"template",en:none?"Template (none is published yet: publish one in Document templates)":"Template",fr:none?"Modèle (aucun n'est publié : publiez-en un dans Modèles de documents)":"Modèle",type:"select",req:true,
   opts:templates.map(x=>[word(x.fields.title),word(x.fields.title)] as const),vals:templates.map(x=>x.id)},
  {k:"language",en:"Language",fr:"Langue",type:"select",req:true,opts:[["French","Français"],["English","Anglais"]],vals:["fr","en"],init:()=>document.documentElement.lang==="fr"?"fr":"en"},
  // Asked only when the hospital has set how long documents are kept; the document cannot be signed without it.
  ...(kept.length?[{k:"kept",en:"How long it is kept",fr:"Durée de conservation",type:"select" as const,req:true,
   opts:kept.map(x=>[word(x.fields.title),word(x.fields.title)] as const),vals:kept.map(x=>word(x.fields.retentionCode))}]:[])];
}
/** A document chosen on another page is named in the address; the form opens with that template chosen when the hospital uses it. */
const templateNamed=(name:string)=>[...templateTitles].find(([,t])=>sameTemplate(t,name))?.[0];
/** The rest of a document: its signed versions and its paper copies, with who printed them and why. The text itself is read on the archive's own page. */
const documentPage:Pick<Conn,"parts"|"history">={
 parts:async(row,{signal})=>{
  const [r,names]=await Promise.all([http<ArchiveDetail>("GET",OPS+"/"+row.id,{signal}),staffNames().catch(()=>null)]);
  if(!r.ok||!r.data)return null;
  const d=r.data,word=(v:unknown)=>{const x=DOC_WORDS[String(v??"")];return x?words(x):codeWords(String(v??""));};
  return [
   {id:"document",title:b("Document","Document"),rows:[[b("Title","Titre"),d.title??""],[b("State","État"),word(d.status)],[b("Language","Langue"),d.language==="fr"?words(b("French","Français")):d.language==="en"?words(b("English","Anglais")):""],
    [b("Signed on","Signé le"),day(d.signedAt)],[b("Kept until at least","À conserver au moins jusqu’au"),day(d.retentionReviewAt)]]},
   {id:"versions",title:b("Versions","Versions"),table:{columns:[b("Version","Version"),b("What","Quoi"),b("Recorded on","Enregistré le")],rows:(d.versions??[]).map(v=>[String(v.documentVersion),word(v.disposition),day(v.recordedAt)])},
    none:b("No version is signed yet.","Aucune version n’est encore signée.")},
   {id:"prints",title:b("Paper copies","Copies papier"),table:{columns:[b("Printed on","Imprimé le"),b("Kind","Type"),b("Why","Pourquoi"),b("Printed by","Imprimé par")],
    rows:(d.prints??[]).map(p=>[day(p.printedAt),word(p.printKind),p.purpose,names?.get(p.printedBy.toLowerCase())??""])},none:b("It was never printed.","Il n’a jamais été imprimé.")},
  ];
 },
 history:async(row,{signal})=>{
  const r=await http<ArchiveDetail>("GET",OPS+"/"+row.id,{signal});
  if(!r.ok||!r.data)return null;
  const line=(at:string,what:Both)=>({at,by:"",what:words(what)});
  return [...(r.data.versions??[]).map(v=>line(v.recordedAt,DOC_WORDS[v.disposition]??b("Version recorded","Version enregistrée"))),...(r.data.prints??[]).map(p=>line(p.printedAt,b("Printed","Imprimé")))].sort((x,y)=>x.at.localeCompare(y.at));
 },
};
/** Both languages in one value; the page shows the reader's. */
const words=(x:Both)=>bi(x[0],x[1]);
const DOC_WORDS:Record<string,Both>={DOCUMENT_DRAFT:b("Being written","En rédaction"),DOCUMENT_SIGNED:b("Signed","Signé"),DOCUMENT_AMENDED:b("Amended, waits for a signature","Modifié, en attente de signature"),
 SIGNED:b("Signed","Signé"),RESIGNED:b("Signed after a change","Signé après modification"),AMENDMENT:b("Changed","Modifié"),ORIGINAL:b("First print","Première impression"),COPY:b("Copy","Copie"),REPRINT:b("Reprint","Réimpression")};
const workbench:Conn={
 ...documentPage,createFor:(about):Values=>{const t=templateNamed(about);return t?{template:t}:{};},
 createFields:documentFields,
 create:async(v,key)=>{
  const title=templateTitles.get(v.template??"");
  if(!title)return {ok:false,status:422,error:"document_template_not_published"};
  const r=await http("POST",M31_ITEMS,{key,body:{recordType:"DOCUMENT",commandId:key,fields:{title,templateRef:v.template,patientRef:v.patient,language:v.language,...(v.kept?{retentionCode:v.kept}:{})}}});
  return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};
 },
 openAt:openDoc("fill",["a0"]),
 why:b("The document service did not give the documents being written.","Le service des documents n'a pas donné les documents en cours de rédaction."),link:link("M31-S04"),
 actWhy:b("A document is written on its published template and marked ready in the document workbench of the forms service, where its content is stored.","Un document se rédige sur son modèle publié et se marque prêt dans le poste des documents du service des formulaires, où son contenu est enregistré."),
 list:async env=>{const r=await m31Docs("DOCUMENT_DRAFT",env);if(!r.ok)return r.res;
  return {ok:true,cut:r.cut,rows:r.docs.map(d=>docRow(d,"NEW",{f0:d.patientRef?recordNumber(d.patientRef):"",f1:d.title??"",f2:"",f3:d.language??""}))};},
};
/**
 * The paper copy: the service records the release and its copy number first, then its page is printed from a hidden frame. A pop-up window was used
 * before; a browser that blocks pop-ups printed nothing and the step still said "saved". False: the page did not open.
 */
function printPage(itemId:string,printId:string):Promise<boolean>{
 return new Promise(done=>{
  const f=document.createElement("iframe");
  f.setAttribute("aria-hidden","true");f.tabIndex=-1;f.setAttribute("sandbox","allow-same-origin allow-modals");
  f.style.cssText="position:fixed;left:-10000px;top:0;border:0;width:820px;height:900px";
  const end=(ok:boolean)=>{window.clearTimeout(late);if(!ok)f.remove();done(ok);},late=window.setTimeout(()=>end(false),20_000);
  f.onload=()=>{
   const w=f.contentWindow;
   // Another page than the recorded print (signed out, refused) is never printed.
   if(!w||w.document.body?.dataset.printRelease!==printId){end(false);return;}
   w.addEventListener("afterprint",()=>window.setTimeout(()=>f.remove(),0),{once:true});
   end(true);printAndReturn(w);
  };
  f.src=printSrc(itemId,printId);document.body.appendChild(f);
 });
}
/** The print command of one press, kept until its paper came out: after a lost answer the very same command is sent, so no copy is counted twice. */
const printAsked=new Map<string,Record<string,unknown>>();
const signing:Conn={
 ...documentPage,
 openAt:openDoc("sign",["a0","a2"]),
 why:b("The document service did not give the documents waiting for a signature.","Le service des documents n'a pas donné les documents en attente de signature."),link:m31Link,
 actWhy:b("Signing needs the signer's credential and the stored content digest, and an amendment needs its new content stored first; the signing panel of the document archive does both. The original signed version is never changed: an amendment is a new version with its reason.","La signature demande l'identifiant du signataire et l'empreinte du contenu enregistré, et un avenant demande d'abord d'enregistrer son nouveau contenu ; le panneau de signature des archives fait les deux. La version signée d'origine n'est jamais modifiée : un avenant est une nouvelle version avec son motif."),
 list:async env=>{const r=await m31Docs(null,env);if(!r.ok)return r.res;
  return {ok:true,cut:r.cut,rows:r.docs.map(d=>docRow(d,"PENDING",{f0:d.title??"",f1:d.signatureRef?codeWords(d.signatureRef.split(":")[0]):"",f2:""}))};},
};
const archive:Conn={
 ...documentPage,
 why:b("The document service did not give the signed documents.","Le service des documents n'a pas donné les documents signés."),link:m31Link,
 actWhy:b("Releasing a document to the patient is recorded from the document archive, which shows who receives it.","La remise d'un document au patient s'enregistre depuis les archives des documents, qui montrent qui le reçoit."),
 list:async env=>{const r=await m31Docs("DOCUMENT_SIGNED",env);if(!r.ok)return r.res;
  return {ok:true,cut:r.cut,rows:r.docs.map(d=>({...docRow(d,"PENDING",{f0:d.title??"",f1:d.patientRef?recordNumber(d.patientRef):"",f2:d.documentVersion!=null?String(d.documentVersion):"",f3:day(d.signedAt)})}))};},
 acts:{
  a0:async(row,v,key)=>{
   let body=printAsked.get(key);
   if(!body){
    const d=await http<M31Doc>("GET",OPS+"/"+row.id);
    if(!d.ok)return {ok:false,status:d.status,error:d.error};
    if(d.data.printRefusal)return {ok:false,status:409,error:d.data.printRefusal};
    body={documentVersion:d.data.documentVersion,expectedVersion:d.data.itemVersion,printPurpose:(v.why??"").trim(),printKind:(d.data.printCount??0)===0?"ORIGINAL":"COPY",commandId:key};
    printAsked.set(key,body);
   }
   const r=await http<{printId?:string}>("POST",OPS+"/"+row.id+"/print-releases",{key,body});
   if(!r.ok){if(r.status>=400&&r.status<500)printAsked.delete(key);return {ok:false,status:r.status,error:r.error};}
   if(!r.data?.printId||!await printPage(row.id,r.data.printId))return {ok:false,status:503,error:"unavailable"};
   printAsked.delete(key);
   return {ok:true};
  },
  // Release to patient: an M18 release request, checked against the patient's consent (M32) and approved by a different person in the portal.
  a1:async(row,v,key)=>{
   if(!row.patientRef)return {ok:false,status:422,error:"patient_record_missing"};
   const r=await http("POST","/api/patient-portal/proxy/releases",{key,body:{subjectRef:row.patientRef,resourceRef:"m31-document:"+row.id}});
   return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};
  },
 },
 // The patient receives the document in the portal: without that module the form says so and cannot be sent.
 actCheck:{a1:async(_row,lang)=>moduleOn("M18")?{notes:[]}:{notes:[],stop:lang==="fr"?"Le portail patient est désactivé dans cet hôpital : le document ne peut pas être remis au patient par le portail. Imprimez-le, ou demandez à un administrateur d’activer le portail.":"The patient portal is switched off at this hospital, so the document cannot be released to the patient there. Print it, or ask an administrator to switch the portal on."}},
};

/* ---------- M06 readings to verify: the quarantine of untrusted readings, decided by a different person ---------- */
type QPage={items:Quarantine[];nextCursor:string|null};
type Quarantine={quarantineId:string;patientId:string;operation:string;code:string;unit:string|null;reason:string;status:string;at:string};
/** A reason chosen in plain words; its code is what the service keeps. */
const choice=(k:string,list:readonly Code[]):FieldDef=>({k,en:"Reason",fr:"Motif",type:"select",req:true,opts:list.map(r=>[r.en,r.fr] as const),vals:list.map(r=>r.code)});
const resolve=(release:boolean)=>async(row:Row,v:Record<string,string>,key:string):Promise<ActResult>=>{
 const code=(v.resolutionCode??"").trim();
 if(!/^[A-Z][A-Z0-9_]{2,63}$/.test(code))return {ok:false,status:422,error:"invalid_resolution"};
 const r=await http("POST","/api/clinical/observation-governance/quarantine/"+row.id+"/resolve",{key,body:{release,resolutionCode:code}});
 return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};
};
const obsverify:Conn={
 why:b("The observation service did not give the readings waiting to be verified.","Le service des constantes n'a pas donné les mesures en attente de vérification."),
 actWhy:b("Measuring again and verifying the new value are done from the observation screen of the patient; a verified reading is re-entered there once.","Mesurer à nouveau et vérifier la nouvelle valeur se font depuis l'écran des constantes du patient ; une mesure vérifiée y est ressaisie une fois."),
 actFields:{a0:[choice("resolutionCode",RELEASE_REASONS)],a1:[choice("resolutionCode",DISCARD_REASONS)]},noReason:["a1"],
 list:async({signal})=>{
  const rows:Row[]=[];let after:string|null=null;
  for(let i=0;i<4;i++){
   const r:Http<QPage>=await http<QPage>("GET","/api/clinical/observation-governance/quarantine?limit=50"+(after?"&afterId="+after:""),{signal});
   if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
   if(!Array.isArray(r.data?.items))return {ok:false,phase:"unavailable"};
   rows.push(...r.data.items.map(q=>({id:q.quarantineId,ref:whenOf(q.at,q.quarantineId),patientRef:q.patientId,state:"NEW",at:q.at,
    values:{f0:recordNumber(q.patientId),f1:codeWords(q.code),f2:q.unit?codeWords(q.unit):"",f3:codeWords(q.reason),f4:showTime(q.at)}})));
   after=r.data.nextCursor;if(!after)break;
  }
  return {ok:true,rows};
 },
 acts:{a0:resolve(true),a1:resolve(false)},
};

/* ---------- M07 allergy status corrections waiting for a second person (the reconciliation checker worklist) ---------- */
type Recon={reconciliationId:string;patientId:string;contextType:string;declaredState:string;preparedAt:string;lineCount:number;allergens?:string|null;reasonCodes?:string|null;preparedByMe:boolean};
const refuseCode=choice("reasonCode",[{code:"PATIENT_DISAGREES",en:"The patient or family says otherwise",fr:"Le patient ou la famille dit autrement"},{code:"WRONG_ALLERGEN",en:"Wrong allergen",fr:"Mauvais allergène"},{code:"INSUFFICIENT_EVIDENCE",en:"Evidence not sufficient",fr:"Preuve insuffisante"},{code:"ENTRY_ERROR",en:"Entered wrongly",fr:"Erreur de saisie"}]);
/** Confirms an allergy, or rejects it with a reason. */
const allergyDecide=(confirm:boolean)=>async(row:Row,v:Record<string,string>,key:string):Promise<ActResult>=>{
 const reasonCode=(v.reasonCode??"").trim();
 if(!confirm&&!/^[A-Z][A-Z0-9_]{2,63}$/.test(reasonCode))return {ok:false,status:422,error:"reason_required"};
 const r=await http("POST","/api/allergies/proxy/decide/"+row.id,{key,body:confirm?{commandId:key,decision:"CONFIRM"}:{commandId:key,decision:"REJECT",reasonCode}});
 return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};
};
const allergyfix:Conn={
 secondBySetting:["a0"],
 why:b("The allergy service did not give the corrections waiting for confirmation.","Le service des allergies n'a pas donné les corrections en attente de confirmation."),
 actWhy:b("A correction is asked for from the allergy list of the patient's record, where the entries to change are chosen.","Une correction se demande depuis la liste des allergies du dossier du patient, où les entrées à modifier sont choisies."),
 actFields:{a1:[refuseCode]},noReason:["a1"],
 list:async()=>{
  const r=await http<{reconciliations:Recon[]}>("GET","/api/allergies/proxy/pending");
  if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
  if(!Array.isArray(r.data?.reconciliations))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:r.data.reconciliations.map(x=>({id:x.reconciliationId,ref:whenOf(x.preparedAt,x.reconciliationId),patientRef:x.patientId,state:"PENDING",at:x.preparedAt,
   // Drawn columns: the allergen(s), the new status, and why (the preparer's reason codes; the context when none was given).
   values:{f0:recordNumber(x.patientId),f1:x.allergens||String(x.lineCount),f2:codeWords(x.declaredState),
    f3:x.reasonCodes?x.reasonCodes.split(", ").map(codeWords).join(", "):codeWords(x.contextType)}}))};
 },
 acts:{a0:allergyDecide(true),a1:allergyDecide(false)},
};

/* ---------- M22 stores: transfers between stores and returns waiting for a decision (contracts/openapi/medicuria-operations-m22-transfers-returns-v1.yaml) ---------- */
type Transfer={transferId:string;sku:string|null;title:string|null;lot:string|null;fromBin:string|null;toBin:string|null;quantity:number;
 referenceCode:string|null;state:string;dispatchedAt:string|null;receivedAt:string|null;transferredAt:string|null};
const STORES="/api/operations/proxy/M22/stores";
const transfers:Conn={
 why:b("The stores service did not give the transfers.","Le service des magasins n'a pas donné les transferts."),link:link("M22-S04"),
 actWhy:b("A transfer is sent with its lot, bin and quantity from the item in the stores workbench; a shortage is settled there with a count adjustment.","Un transfert s'envoie avec son lot, son emplacement et sa quantité depuis l'article dans le poste des magasins ; un manque s'y règle par un ajustement d'inventaire."),
 list:async({signal})=>{
  const r=await http<Transfer[]>("GET",STORES+"/office/transfers?limit=200",{signal});
  if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
  if(!Array.isArray(r.data))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:r.data.map(t=>({id:t.transferId,ref:t.referenceCode??shortCode(t.transferId),state:t.state==="IN_TRANSIT"?"SENT":"DONE",
   at:t.transferredAt??t.dispatchedAt??undefined,values:{f0:t.fromBin??"",f1:t.toBin??"",f2:[t.title??t.sku??"",String(t.quantity)].filter(Boolean).join(" × "),f3:t.lot??""}}))};
 },
 acts:{a1:async(row,v,key)=>{const r=await http("POST",STORES+"/office/transfers/"+row.id+"/receive",{key,body:{commandId:key,note:(v.why??"").trim()||null}});
  return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};}},
};
type Return={movementId:string;itemId:string;referenceCode:string|null;unitRef:string|null;conditionCode:string|null;lot:string|null;bin:string|null;
 quantity:number;heldQuantity:number;returnedAt:string|null};
const returns:Conn={
 why:b("The stores service did not give the returns waiting for a decision.","Le service des magasins n'a pas donné les retours en attente de décision."),link:link("M22-S04"),
 actWhy:b("A return is recorded with its condition in the stores workbench; disposal or a return to the supplier is decided there.","Un retour s'enregistre avec son état dans le poste des magasins ; l'élimination ou le renvoi au fournisseur s'y décident."),
 list:async({signal})=>{
  const r=await http<Return[]>("GET",STORES+"/reports/returns-review?limit=200",{signal});
  if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
  if(!Array.isArray(r.data))return {ok:false,phase:"unavailable"};
  // A return the store has not received yet has no movement, so there is nothing to decide here.
  return {ok:true,rows:r.data.filter(x=>x.movementId).map(x=>({id:x.movementId,ref:x.referenceCode??shortCode(x.movementId),state:"PENDING",at:x.returnedAt??undefined,
   values:{f0:x.unitRef?codeWords(x.unitRef):"",f1:x.bin??"",f2:String(x.heldQuantity||x.quantity)+(x.lot?" · "+x.lot:""),f3:x.conditionCode?codeWords(x.conditionCode):""}}))};
 },
 actFields:{a0:[{k:"note",en:"What was checked (at least 5 characters)",fr:"Ce qui a été vérifié (au moins 5 caractères)",type:"area",req:true,opts:[]}]},
 // A person other than the returner and the inspector releases the hold to stock (the service refuses otherwise).
 acts:{a0:async(row,v,key)=>{const r=await http("POST",STORES+"/returns/"+row.id+"/disposition",{key,body:{outcome:"RESTOCK",referenceCode:row.ref??row.id,
  narrative:(v.note??"").trim(),commandId:key}});
  return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};}},
};

/* ---------- M01 registry: facility-wide possible duplicate pairs (GET patients/duplicate-pairs) ---------- */
/** Why the registry names two records as one possible person; a reason it adds later is spelled out. */
const MATCH_WORDS:Record<string,Both>={KEYED_NAME_DOB_MATCH:b("Same name and date of birth","Même nom et même date de naissance")};
const matchWords=(code:string)=>{const x=MATCH_WORDS[code];return x?words(x):codeWords(code);};
type Pair={firstPatientId:string;secondPatientId:string;candidateRevision:number;basis:string};
const duplicates:Conn={
 ...proposePair,
 why:b("The registry did not give the possible duplicate patients.","Le registre n'a pas donné les doublons possibles."),link:detailed("M01-S06"),
 actWhy:b("A pair is reported from the registry workbench, which shows both records side by side. Two different people: do nothing, the pair stays in this list; that decision cannot be recorded yet.","Une paire se signale depuis le poste du registre, qui montre les deux dossiers côte à côte ; S'il s'agit de deux personnes différentes, ne faites rien : la paire reste dans cette liste ; cette décision ne peut pas encore être enregistrée."),
 actFields:{a0:evidenceFields},noReason:["a0"],also:undoLink,
 actCheck:{a0:async(row,lang)=>{
  const [first,second]=row.id.split(":"),r=await bothPeople(first,second,lang);
  if("stop" in r)return {notes:[],stop:r.stop};
  return {notes:[],fields:[{k:"keep",en:"Record kept (the other one closes)",fr:"Dossier conservé (l’autre se ferme)",type:"select",req:true,opts:r.people.map(p=>[p,p] as const),vals:[first,second]}]};
 }},
 list:async()=>{
  // The registry gives this list only to a person who reviews identities; anyone else is told, without asking.
  if(!mayRead("duplicates"))return {ok:false,phase:phaseOf(403,"")};
  const r=await bff<{pairs:Pair[]}>("registry","GET","duplicate-pairs");
  if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
  if(!Array.isArray(r.data?.pairs))return {ok:false,phase:"unavailable"};
  return {ok:true,cut:r.data.pairs.length>=PAIR_LIST_MAX?"end":undefined,rows:r.data.pairs.map(x=>({id:x.firstPatientId+":"+x.secondPatientId,ref:recordNumber(x.firstPatientId),patientRef:x.firstPatientId,refs:{f1:x.secondPatientId},state:"NEW",
   values:{f0:recordNumber(x.firstPatientId),f1:recordNumber(x.secondPatientId),f2:matchWords(x.basis),f3:""}}))};
 },
 // The person chooses which of the two is kept; a different person decides the merge in Merge approval and history.
 acts:{a0:async(row,v,key)=>{
  const ids=row.id.split(":"),target=v.keep,source=ids.find(x=>x!==target);
  if(!ids.includes(target)||!source)return {ok:false,status:422,error:"reason_required"};
  return askMerge(source,target,v,key);}},
};

/* ---------- M06 observation corrections waiting for a second person (V962 worklist; decided in the patient's record) ---------- */
type Correction={correctionId:string;priorId:string;patientId:string;encounterId:string;code:string;unit:string|null;correctedValue:string;
 measuredAt:string|null;status:string;recordedBy:string;recordedAt:string};
const encounters=new Map<string,string>();
/** One lifecycle command on the patient's record, at the record's current revision. The service refuses the author (second person). */
async function lifecycle(row:Row,operation:string,inputs:Record<string,string>,key:string):Promise<ActResult>{
 const enc=encounters.get(row.id);
 if(!row.patientRef||!enc)return {ok:false,status:404,error:"not_found"};
 const base="/api/clinical/longitudinal/"+row.patientRef+"/"+enc;
 const s=await http<{data?:{revision?:number}}>("GET",base+"/summary");
 if(!s.ok)return {ok:false,status:s.status,error:s.error};
 const rev=s.data?.data?.revision;
 if(typeof rev!=="number")return {ok:false,status:503,error:"unavailable"};
 const r=await http("POST",base+"/observation-lifecycle",{key,body:{commandId:key,expectedRevision:rev,operation,inputs}});
 return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};
}
const obsfix:Conn={
 secondBySetting:["a0"],
 why:b("The observation service did not give the corrections waiting for confirmation.","Le service des constantes n'a pas donné les corrections en attente de confirmation."),
 actWhy:b("A reading is corrected from the observation screen of the patient, where the reading to replace is chosen; the original reading is never changed.","Une constante se corrige depuis l'écran des constantes du patient, où la mesure à remplacer est choisie ; la mesure d'origine n'est jamais modifiée."),
 list:async({signal})=>{
  const r=await http<{items:Correction[]}>("GET","/api/clinical/observation-governance/corrections?limit=200",{signal});
  if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
  if(!Array.isArray(r.data?.items))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:r.data.items.map(c=>{encounters.set(c.correctionId,c.encounterId);
   return {id:c.correctionId,ref:whenOf(c.recordedAt,c.correctionId),patientRef:c.patientId,state:"PENDING",at:c.recordedAt,
    values:{f0:recordNumber(c.patientId),f1:codeWords(c.code),f2:"",f3:c.correctedValue+(c.unit?" "+c.unit:""),f4:""}};})};
 },
 acts:{
  a0:(row,v,key)=>lifecycle(row,"observation.verify_correction",{observationId:row.id},key),
  a1:(row,v,key)=>{const why=(v.why??"").trim();if(!why)return Promise.resolve({ok:false,status:422,error:"reason_required"});
   return lifecycle(row,"observation.reject",{observationId:row.id,reason:why},key);},
 },
};

/* ---------- M08 medication reassessment: orders whose review is due (hospital setting medication.review_after_hours) ---------- */
type DueOrder={orderId:string;patientId:string;status:string;version:number;medication:string|null;updatedAt:string;startedAt:string|null;reviewDueAt:string};
/** The reasons of the doctor's own order form; the service keeps the code. */
const stopReason21=choice("reasonCode",[{code:"ADVERSE_REACTION",en:"Adverse reaction",fr:"Réaction indésirable"},{code:"CLINICAL_DECISION",en:"Clinical decision",fr:"Décision clinique"},{code:"PATIENT_REQUEST",en:"Patient request",fr:"Demande du patient"},{code:"DUPLICATE_ORDER",en:"Duplicate order",fr:"Prescription en double"}]);
/** Asked by the service only when the medicine matches an allergy recorded since the signing; it refuses until the reason is written. */
const allergyReason:FieldDef={k:"allergyMatchReason",en:"If the medicine matches a recorded allergy: why you go on",fr:"Si le médicament correspond à une allergie enregistrée : pourquoi vous poursuivez",type:"text",req:false,opts:[]};
const MED="/api/medication/proxy/";
const medreassess:Conn={
 why:b("The prescribing service did not give the orders due for review.","Le service de prescription n'a pas donné les prescriptions à réévaluer."),
 actWhy:b("Changing a dose or route is a new version of the order, written from the patient's orders with its safety checks.","Modifier une dose ou une voie crée une nouvelle version de la prescription, rédigée depuis les prescriptions du patient avec ses contrôles de sécurité."),
 actFields:{a0:[allergyReason],a2:[stopReason21]},noReason:["a2"],
 list:async({signal})=>{
  const r=await http<{items:DueOrder[]}>("GET",MED+"reviewDue",{signal});
  if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
  if(!Array.isArray(r.data?.items))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:r.data.items.map(o=>({id:o.orderId,ref:whenOf(o.updatedAt,o.orderId),patientRef:o.patientId,state:"OPEN",version:o.version,at:o.updatedAt,
   values:{f0:recordNumber(o.patientId),f1:o.medication??"",f2:o.startedAt?showTime(o.startedAt):"",f3:showTime(o.reviewDueAt)}}))};
 },
 acts:{
  // Continue: the prescriber records the reassessment; the order is unchanged.
  a0:async(row,v,key)=>{const why=(v.allergyMatchReason??"").trim(),r=await http("POST",MED+"reassess/"+row.id,{key,body:{commandId:key,...(why?{allergyMatchReason:why}:{})}});return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};},
  a2:async(row,v,key)=>{
   const code=(v.reasonCode??"").trim();
   if(!/^[A-Z][A-Z0-9_]{2,63}$/.test(code)||row.version==null)return {ok:false,status:422,error:"reason_required"};
   const r=await http("POST",MED+"transition/"+row.id,{key,body:{commandId:key,ifVersion:row.version,action:"DISCONTINUE",reasonCode:code,effectiveAt:new Date().toISOString()}});
   return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};
  },
 },
};

/* ---------- M09 administration corrections waiting for a countersignature (V1060) ---------- */
type Pending={correctionId:string;doseId:string;patientId:string;correctionSeq:number;kind:string;reasonCode:string;doseValue:string|null;doseUnitCode:string|null;routeCode:string|null;occurredAt:string|null;correctedBy:string;recordedAt:string;own:boolean;
 /** false: the reader corrected this dose and the hospital, or the dose itself, asks for another person. */mayCountersign?:boolean;
 medicationDisplay?:string|null;originalDoseValue?:string|null;originalDoseUnitCode?:string|null;originalRouteCode?:string|null;originalOccurredAt?:string|null};
const DOSE="/api/dose-administration/proxy/";
const medfix:Conn={
 secondBySetting:["a0"],
 why:b("The administration service did not give the corrections waiting for a countersignature.","Le service d'administration n'a pas donné les corrections en attente de contreseing."),
 actWhy:b("A correction is recorded from the medication round of the patient. Dose records are only added to: a correction that is wrong is corrected again there, never refused or erased. Another person countersigns, unless the hospital’s settings let one person do it.","Une correction s'enregistre depuis la tournée des médicaments du patient. Les enregistrements de dose ne font que s'ajouter : une correction erronée se corrige à nouveau, jamais refusée ni effacée. Une autre personne contresigne, sauf si les paramètres de l’hôpital permettent à une seule personne de le faire."),
 list:async({signal})=>{
  const r=await http<{items:Pending[]}>("GET",DOSE+"countersignQueue",{signal});
  if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
  if(!Array.isArray(r.data?.items))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:r.data.items.map(k=>{
   const amended=[k.doseValue?k.doseValue+(k.doseUnitCode?" "+k.doseUnitCode:""):"",k.routeCode?codeWords(k.routeCode):"",k.occurredAt?showTime(k.occurredAt):""].filter(Boolean).join(" · ");
    // Drawn: "Medicine and time" (name of the original dose with its time) and "What was recorded" (the original dose, never changed).
   const first=[k.originalDoseValue?k.originalDoseValue+(k.originalDoseUnitCode?" "+k.originalDoseUnitCode:""):"",k.originalRouteCode?codeWords(k.originalRouteCode):"",k.originalOccurredAt?showTime(k.originalOccurredAt):""].filter(Boolean).join(" · ");
   const when=k.originalOccurredAt??k.occurredAt??k.recordedAt;
   return {id:k.correctionId,ref:whenOf(k.recordedAt,k.correctionId),patientRef:k.patientId,state:"PENDING",
    // The service would refuse this reader: no step is offered, and the record says who can take it.
    ...(k.mayCountersign===false?{stepsOf:"OTHER_PERSON",waits:b("You recorded this correction. Another person must countersign it.","Vous avez saisi cette correction. Une autre personne doit la contresigner.")}:{}),by:k.correctedBy,at:k.recordedAt,
    values:{f0:recordNumber(k.patientId),f1:(k.medicationDisplay?k.medicationDisplay+" · ":"")+showTime(when),f2:first||shortCode(k.doseId),
     f3:codeWords(k.kind)+(amended?": "+amended:"")+" ("+codeWords(k.reasonCode)+")"}};
  })};
 },
 acts:{a0:async(row,v,key)=>{const r=await http("POST",DOSE+"countersign/"+row.id,{key,body:{commandId:key}});return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};}},
};

/* ---------- registers whose service has no list yet ---------- */
const CONNS_21:Conns={
 duplicates,
 merges,
 workbench,signing,archive,obsverify,allergyfix,
 obsfix,medreassess,
 medfix,
 availability,waitlist,transfers,returns,
};
/* ---------- settings: "Device readings must be verified" (M06, V1061; default off; changed with a reason) ---------- */
type DeviceSetting={setting:{version:number;required:boolean;secondPerson:boolean;pending:{proposalId:string;required:boolean;reason:string}|null}};
const DEVICE_SETTING="/api/clinical/observation-governance/device-verification";
/** Rule "another person decides a merge" (clinical-core, registration.merge_second_person): the value in force, changed in the control panel. */
const MERGE_RULE="registration.merge_second_person";
const TOGGLES_21:Record<string,SettingToggle>={
 two:{
  // Undoing follows a rule of its own (registration.unmerge_second_person), so its sentence is true whatever that rule says.
  note:b("Changed in the control panel. Undoing a merge needs another person, unless your hospital lets one person do both.","Se modifie dans le panneau de contrôle. Annuler une fusion exige une autre personne, sauf si votre hôpital permet à une seule personne de faire les deux."),
  readOnly:true,
  read:async(signal)=>{const r=await http<{rules?:{key:string;enabled:boolean;version:number}[]}>("GET","/api/hospital-settings/proxy/workflow-rules",{signal});
   if(!r.ok)return {ok:false,status:r.status,error:r.error};
   const rule=Array.isArray(r.data?.rules)?r.data.rules.find(x=>x.key===MERGE_RULE):undefined;
   return rule&&typeof rule.enabled==="boolean"?{ok:true,on:rule.enabled,version:rule.version}:{ok:false,status:503,error:"unavailable"};},
  write:async()=>({ok:false,status:405,error:"method_not_allowed"}),
 },
 obs:{
  note:b("Applies to readings sent with the device they came from: those are held until another person verifies them. The bedside screens do not send the device yet, so today no reading is held.","S'applique aux mesures envoyées avec l'appareil d'origine : elles sont retenues jusqu'à vérification par une autre personne. Les écrans de chevet n'envoient pas encore l'appareil, donc aucune mesure n'est retenue aujourd'hui."),
  read:async(signal)=>{const r=await http<DeviceSetting>("GET",DEVICE_SETTING,{signal});
   if(!r.ok)return {ok:false,status:r.status,error:r.error};
   const s=r.data?.setting;return s&&typeof s.required==="boolean"&&typeof s.version==="number"?{ok:true,on:s.required,version:s.version,secondPerson:s.secondPerson===true,
    pending:s.pending?{id:s.pending.proposalId,on:s.pending.required,reason:s.pending.reason}:null}:{ok:false,status:503,error:"unavailable"};},
  write:async(on,version,reason,key)=>{const r=await http("POST",DEVICE_SETTING,{key,body:{commandId:key,version,required:on,reason}});return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};},
  decide:async(id,approve)=>{const r=await http("POST",DEVICE_SETTING+"/proposals/"+id+"/"+(approve?"approve":"reject"),{body:{}});return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};},
 },
};
export {CONNS_21,TOGGLES_21};
