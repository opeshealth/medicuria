/**
 * What each drawn register reads and writes, using only routes the programmes BFF already allows (lib/programmes/proxy-policy.ts, contracts/openapi/medicuria-programmes-v1.yaml).
 * A drawn page with no entry here has no service yet: it keeps its drawn place, reads nothing and says why (never sample rows).
 * The colour of a state comes from the STORED status through STATE_MAP, never from the word on screen (docs/drawings/COLOURS.md).
 */
import {SPEC} from "./spec.generated.ts";
import {currencyCodeNow} from "../../facility-currency.ts";
import {typedMinor} from "../../typed-amount.ts";
import {orderKindOf,sentBody,sentOf} from "./hospital-orders.ts";

export type Raw=Record<string,unknown>;
/** src: which source of a merged page the row came from (absent: the page's own source). */
export type Item={id:string;ref:string;st:string;v:Record<string,string>;at?:string;by?:string;version?:number;raw:Raw;patientRef?:string;src?:string};
/** via: another module's browser proxy that owns the list (billing M19, insurance M20); the programmes proxy otherwise. */
export type Read={path:string;via?:"billing"|"insurance";list:(body:unknown)=>Raw[]|null;row:(r:Raw)=>Item};
/** via: the step is a command of the module that owns the row (insurance M20), sent through its browser proxy. */
export type Write={when?:(i:Item)=>boolean;path:(i:Item)=>string;body:(vals:Record<string,string>,i:Item)=>object|null;via?:Via|((i:Item)=>Via|undefined);
 /** The step opens a case: the form asks which approved disease it is. False for a line that already belongs to a case. */
 disease?:(i:Item)=>boolean};
export type Via="billing"|"insurance";
/** A second source read with the page's own and shown in the same list; its rows carry src=tag and take its own steps. */
export type Source={tag:string;read:Read;steps?:Record<string,Write>};
export type Create={path:string;body:(vals:Record<string,string>)=>object|null};
export type Conn={read:Read;steps?:Record<string,Write>;create?:Create;also?:Source[]};
export type Why=[string,string];

const str=(v:unknown)=>v===null||v===undefined?"":Array.isArray(v)?v.map(String).join(", "):typeof v==="object"?"":String(v);
const day=(v:unknown)=>{const x=str(v);return /^\d{4}-\d\d-\d\d/.test(x)?x.slice(0,10):x;};
const num=(v:unknown)=>typeof v==="number"?String(v):str(v);
const money=(amount:unknown,cur:unknown)=>amount===null||amount===undefined||amount===""?"":str(amount)+(cur?" "+str(cur):"");

/** A stored service status and the drawn state it is shown as. A value not listed is shown as it is, in grey. */
export const STATE_MAP:Record<string,string>={
 ACTIVE:"ACTIVE",CONFIGURED:"ACTIVE",ON:"ACTIVE",APPLIED:"DONE",RECONCILED:"DONE",RESOLVED:"DONE",RECEIVED:"DONE",LINKED:"DONE",PASSED:"DONE",DONE:"DONE",COMPLETED:"DONE",DELIVERED:"DONE",RECORDED:"DONE",
 CLOSED:"CLOSED",READY:"READY",OK:"OK",APPROVED:"OK",ACCEPTED:"OK",ROUTED:"DONE",OPEN:"OPEN",DRAFT:"NEW",NEW:"NEW",SUBMITTED:"NEW",REQUESTED:"PENDING",PROPOSED:"PENDING",PENDING:"PENDING",UNLINK_PROPOSED:"PENDING",
 SENT:"SENT",QUEUED:"QUEUED",RETRY_SCHEDULED:"QUEUED",FAILED:"HELD",HELD:"HELD",QUARANTINED:"HELD",UNAVAILABLE:"HELD",FENCED:"HELD",MISMATCH:"ALERT",DIFFERENCE:"ALERT",
 PENDING_OWNER_APPROVAL:"READY",REJECTED:"REJECTED",REFUSED:"REJECTED",DISMISSED:"REJECTED",STORED_ONLY:"OFF",RETIRED:"OFF",STOPPED:"OFF",WITHDRAWN:"OFF",VOID:"OFF",VOIDED:"OFF",SUPERSEDED:"OFF",OFF:"OFF",DISABLED:"OFF"};
export const stateOf=(stored:unknown,over?:Record<string,string>)=>{const k=str(stored).toUpperCase();return k?(over?.[k]??STATE_MAP[k]??k):"";};

const items=(key="items")=>(b:unknown):Raw[]|null=>{
 if(!b||typeof b!=="object")return null;
 const x=(b as Raw)[key];return Array.isArray(x)?x as Raw[]:null;
};
const idOf=(r:Raw)=>str(r.id??r.eventId??r.dataset??r.code??"");
const short=(id:string)=>id.length>14?id.slice(0,8):id;
function base(r:Raw,ref:string,st:string,v:string[],at?:unknown):Item{
 const id=idOf(r)||ref;
 const vals:Record<string,string>={};v.forEach((x,i)=>{vals["f"+i]=x;});
 return {id,ref:ref||short(id),st,v:vals,at:at?str(at):undefined,version:typeof r.version==="number"?r.version:undefined,raw:r,patientRef:typeof r.patientRef==="string"?r.patientRef:undefined};
}
const caseRow=(f:(r:Raw)=>string[])=>(r:Raw)=>base(r,str(r.episodeRef),stateOf(r.state),f(r),r.firstObservedAt);
const SIGNAL_STATE={OPEN:"NEW"};
const TARIFF_STATE={DRAFT:"PENDING"};
const EXC_STATE={OPEN:"HELD",PROPOSED:"PENDING"};
const INBOX_STATE={ROUTED:"NEW"};
/** A grievance as drawn: received is Open, under independent review is In progress, answered is Closed. */
const GRIEVANCE_STATE={SUBMITTED:"OPEN",UNDER_REVIEW:"PROGRESS",APPROVED:"CLOSED"};
/** Payer eligibility answers (UHC-F-P04, uhc_adapter_calls): the drawn result word and colour come from the stored outcome. */
const ELIG_STATE={COVERED:"OK",PARTIAL:"PENDING",NOT_COVERED:"REJECTED",UNKNOWN:"HELD"};
const ELIG_WORD:Record<string,string>={COVERED:"Covered|Couvert",PARTIAL:"Covered|Couvert",NOT_COVERED:"Not covered|Non couvert",UNKNOWN:"Unknown|Inconnu"};
const resultOf=(r:Raw)=>r.result&&typeof r.result==="object"?r.result as Raw:{};
const yes=(v:unknown)=>v===true?"Yes|Oui":v===false?"No|Non":"";

const CASES="sur/cases?page=0&size=100";
const app=(kind:string,f:(r:Raw)=>string[])=>({path:"uhc/applications?kind="+kind,list:items(),row:(r:Raw)=>base(r,"",stateOf(r.status),f(r),r.createdAt)});
const lastRev=(r:Raw)=>{const revs=Array.isArray(r.revisions)?r.revisions as Raw[]:[];return revs[revs.length-1]??revs[0]??{};};

export const CONNECTORS:Record<string,Conn>={
 mcase:{read:{path:CASES+"&programme=MAL",list:items(),row:caseRow(r=>[str(r.patientRef||r.episodeRef),day(r.firstObservedAt),"","",""])}},
 classify:{read:{path:CASES+"&programme=MAL",list:items(),row:caseRow(r=>[str(r.episodeRef),str(r.classification),""])}},
 caselist:{read:{path:CASES,list:items(),row:caseRow(r=>[str(r.conditionCode),str(r.episodeRef),str(r.classification),""])}},
 notify:{read:{path:CASES,list:items(),row:caseRow(r=>[str(r.conditionCode),str(r.patientRef||r.episodeRef),day(r.firstObservedAt),str(r.classification),""])}},
 signals:{read:{path:"sur/signals?page=0&size=100",list:items(),
  row:r=>base(r,"",stateOf(r.status,SIGNAL_STATE),[str(r.signalType),str(r.conditionCode),str(r.patientRef),day(r.observedAt)],r.observedAt)},
  steps:{a1:{when:i=>str(i.raw.status)==="OPEN",path:i=>"sur/signals/"+i.id+"/review",body:(v,i)=>({expectedVersion:i.version,decision:"DISMISS",reason:v.why})}}},
 idsr:{read:{path:"sur/reports",list:items(),row:r=>{const rev=lastRev(r);return base(r,str(r.reportCode),stateOf(r.reportState),[str(r.periodStart),num(rev.total),"",rev.zeroAttestation===undefined?"":yes(Boolean(rev.zeroAttestation))],r.dueAt);}}},
 mreport:{read:{path:"sur/reports?programme=MAL",list:items(),row:r=>base(r,str(r.reportCode),stateOf(r.reportState),[str(r.periodStart).slice(0,7),"","","",""],r.dueAt)}},
 commodity:{read:{path:"mal/commodities",list:b=>{const o=b as Raw|null;return o&&o.state==="READ"&&Array.isArray(o.items)?o.items as Raw[]:null;},
  row:r=>base(r,str(r.code),stateOf(r.status),[str(r.code),num(r.pharmacyAvailable),num(r.daysToNearestExpiry)])}},
 delivery:{read:{path:"mal/interventions?kind=CAMPAIGN",list:items(),row:r=>base(r,"",stateOf(r.status),[str(r.campaignRound),str(r.productCode),num(r.quantity),""],r.deliveredAt)}},
 pregnancy:{read:{path:"mal/interventions?kind=ANTENATAL",list:items(),row:r=>base(r,"",stateOf(r.status),[str(r.patientRef),"","",str(r.productCode)],r.deliveredAt)}},
 dash:{read:{path:"uhc/overview",list:items("applications"),row:r=>base({...r,id:str(r.kind)+"-"+str(r.status)},"",stateOf(r.status),[str(r.kind)+" ("+str(r.status)+")",num(r.n),""])}},
 enrol:{read:app("ENROLMENT",r=>[str(r.patientRef),wordsOfCode(r.schemeRef),str(r.subject)])},
 support:{read:app("SUBSIDY",r=>[str(r.patientRef),"Subsidy|Subvention",money(r.amountMinor,r.currency),str(r.subject)])},
 renew:{read:app("CONTRIBUTION",r=>[str(r.patientRef),wordsOfCode(r.schemeRef),money(r.amountMinor,r.currency),""])},
 /** Grievance (UHC): the drawn Investigate and Answer are the service's independent review and its decision (Coverage.review/decide); both take the written reason the drawing asks for. */
 complaint:{read:{path:"uhc/applications?kind=GRIEVANCE",list:items(),row:(r:Raw)=>base(r,"",stateOf(r.status,GRIEVANCE_STATE),[str(r.patientRef),str(r.subject),""],r.createdAt)},
  steps:{
   a0:{when:i=>str(i.raw.status)==="SUBMITTED",path:i=>"uhc/applications/"+i.id+"/review",body:(v,i)=>v.why?{expectedVersion:i.version,reason:v.why}:null},
   a1:{when:i=>str(i.raw.status)==="UNDER_REVIEW",path:i=>"uhc/applications/"+i.id+"/decision",body:(v,i)=>v.why?{expectedVersion:i.version,approve:true,reason:v.why}:null}}},
 check:{read:{path:"uhc/answers?kind=ELIGIBILITY",list:items(),row:r=>{const x=resultOf(r);const o=str(r.outcome).toUpperCase();
  const it=base(r,"",stateOf(o,ELIG_STATE),[str(r.subjectRef),"",day(x.serviceDate),ELIG_WORD[o]??""],r.recordedAt);
  return {...it,patientRef:typeof r.subjectRef==="string"?r.subjectRef:undefined};}}},
 tariffs:{read:{path:"uhc/tariffs",list:items(),row:r=>base(r,str(r.serviceCode),stateOf(r.status,TARIFF_STATE),[str(r.labelEn||r.serviceCode),money(r.amountMinor,r.currency),"",day(r.effectiveFrom)],r.effectiveFrom)},
  steps:{
   a1:{when:i=>str(i.raw.status)==="DRAFT",path:i=>"uhc/tariffs/"+i.id+"/decision",body:(v,i)=>({expectedVersion:i.version,approve:false,reason:v.why})},
   a2:{when:i=>str(i.raw.status)==="ACTIVE",path:i=>"uhc/tariffs/"+i.id+"/retire",body:(v,i)=>({expectedVersion:i.version,reason:v.why})}}},
 receivables:{read:{path:"fin/receivables",list:b=>{const o=b as Raw|null;return o&&o.state==="READ"&&Array.isArray(o.payers)?o.payers as Raw[]:null;},
  row:r=>base({...r,id:str(r.payerRef)},str(r.payerRef),"OPEN",[str(r.payerRef),"",money(r.openMinor,r.currency),""],r.oldestIssued)}},
 remit:{read:{path:"fin/remittances",list:items(),row:r=>{
   const lines=Array.isArray(r.lines)?r.lines as Raw[]:[];const has=(s:string)=>lines.some(l=>str(l.status)===s);
   const st=str(r.status)?stateOf(r.status):has("DIFFERENCE")?"ALERT":has("PROPOSED")?"PENDING":lines.length?"DONE":"";
   return base(r,str(r.remittanceRef),st,[str(r.payerRef),money(r.totalMinor,r.currency),str(r.remittanceRef),String(lines.filter(l=>str(l.status)==="DIFFERENCE").length)],r.valueDate);}}},
 costs:{read:{path:"fin/cost-centres",list:items(),row:r=>{const snaps=Array.isArray(r.snapshots)?r.snapshots as Raw[]:[];const s=snaps[snaps.length-1];
   const total=s&&typeof s.directMinor==="number"&&typeof s.allocatedMinor==="number"?s.directMinor+s.allocatedMinor:null;
   return base(r,str(r.code),stateOf(r.status),[str(r.labelEn||r.code),total===null?"":money(total,s?.currency),""]);}}},
 expend:{read:{path:"fin/closes",list:items(),row:r=>base(r,"",stateOf(r.status),[str(r.periodMonth).slice(0,7),"",""],r.periodMonth)}},
 connect:{read:{path:"connection",list:items("revisions"),row:r=>base(r,"",stateOf(r.status),[str(r.ohnFacilityRef),str(r.mode),""],r.createdAt)}},
 policy:{read:{path:"policies",list:items(),row:r=>base(r,"",stateOf(r.status),[str(r.dataset),str(r.purpose),""],r.effectiveFrom)}},
 maps:{read:{path:"mappings",list:items(),row:r=>base(r,"",stateOf(r.status),[str(r.dataset)+" / "+str(r.field),str(r.targetSystem),num(r.revision)])}},
 outbox:{read:{path:"outbox?page=0&size=100",list:items(),row:r=>base(r,"",stateOf(r.state),[str(r.dataset),"",num(r.attempts)],r.createdAt)}},
 errors:{read:{path:"exceptions?page=0&size=100",list:items(),row:r=>base(r,"",stateOf(r.status,EXC_STATE),[str(r.dataset),str(r.failureCode)],r.createdAt)},
  steps:{
   a0:{when:i=>str(i.raw.status)==="OPEN",path:i=>"exceptions/"+i.id+"/resolution",body:(v,i)=>({expectedVersion:i.version,action:"PROPOSE",resolution:"REDRIVE",correctedSourceRef:null,reason:v.why})},
   a1:{when:i=>str(i.raw.status)==="OPEN",path:i=>"exceptions/"+i.id+"/resolution",body:(v,i)=>({expectedVersion:i.version,action:"PROPOSE",resolution:"CLOSE",correctedSourceRef:null,reason:v.why})}}},
 decisions:{read:{path:"inbox?page=0&size=100",list:items(),row:r=>base(r,"",stateOf(r.state,INBOX_STATE),[str(r.ownerModule),str(r.dataset),""],r.receivedAt)}},
 recon:{read:{path:"reconciliations",list:items(),row:r=>base(r,"",stateOf(r.status),[day(r.periodStart)+" – "+day(r.periodEnd),num(r.localCount),num(r.remoteCount),""],r.finishedAt)}},
 linkage:{read:{path:"identity-links",list:items(),row:r=>base(r,"",stateOf(r.status),[str(r.patientRef),str(r.externalIdentifier),str(r.assurance)],r.createdAt)}}
};

/** Why a drawn page has no reading or no writing yet, in words a staff member can read. */
const NR:Record<string,Why>={
 mover:["The malaria overview service counts cases by state only, with no ward, test or death breakdown.","Le service de vue d'ensemble compte les cas par état seulement, sans détail par service, test ou décès."],
 fever:["No service records fever screening yet.","Aucun service n'enregistre encore le dépistage de la fièvre."],
 mtest:["No service records malaria test orders and results for this page yet.","Aucun service n'enregistre encore les demandes et résultats de tests de paludisme pour cette page."],
 plan:["No service records the malaria treatment plan yet.","Aucun service n'enregistre encore le plan de traitement du paludisme."],
 severe:["No service records severe malaria admissions yet.","Aucun service n'enregistre encore les admissions pour paludisme grave."],
 outcome:["Outcomes are read for one case at a time; there is no list of all outcomes yet.","Les issues se lisent cas par cas ; il n'existe pas encore de liste de toutes les issues."],
 vaccine:["No service records malaria vaccination yet.","Aucun service n'enregistre encore la vaccination contre le paludisme."],
 sdash:["No service gives weekly counts against thresholds yet.","Aucun service ne donne encore les comptes hebdomadaires face aux seuils."],
 labreview:["No service lists notifiable laboratory results for review yet.","Aucun service ne liste encore les résultats de laboratoire à déclarer."],
 community:["No service records community events yet.","Aucun service n'enregistre encore les événements communautaires."],
 events:["No service records community visits yet.","Aucun service n'enregistre encore les visites communautaires."],
 investig:["No service records investigations and assignments yet.","Aucun service n'enregistre encore les enquêtes et affectations."],
 contacts:["No service records contacts and exposure yet.","Aucun service n'enregistre encore les contacts et expositions."],
 outcomes:["No service links case outcomes to referral or death records yet.","Aucun service ne lie encore les issues aux dossiers de référence ou de décès."],
 feedback:["No service records district feedback yet.","Aucun service n'enregistre encore les retours du district."],
 lookup:["Health ID requests are read for one patient at a time; there is no list yet.","Les demandes d'identifiant de santé se lisent patient par patient ; il n'existe pas encore de liste."],
 estimate:["No service records benefit estimates yet.","Aucun service n'enregistre encore les estimations de prise en charge."],
 reserve:["Reservations are held by the insurance module; this page has no list of them yet.","Les réservations sont tenues par le module d'assurance ; cette page n'en a pas encore la liste."],
 checkin:["No service records check-in coverage exceptions yet.","Aucun service n'enregistre encore les exceptions de couverture à l'accueil."],
 consume:["The coverage-use service gives totals, not a list of services used.","Le service d'utilisation donne des totaux, pas la liste des actes consommés."],
 access:["No service gives the use and access report yet.","Aucun service ne donne encore le rapport d'utilisation et d'accès."],
 payer:["The finance service gives open balances by payer, not billed and received amounts.","Le service financier donne les soldes ouverts par payeur, pas les montants facturés et reçus."],
 credit:["Credit notes, refunds and recoveries stay in billing and insurance; no programme service lists them.","Les avoirs, remboursements et recouvrements restent en facturation et assurance ; aucun service des programmes ne les liste."],
 claims2:["Charges, invoices and claims stay in billing and insurance; no programme service lists them.","Les actes, factures et demandes restent en facturation et assurance ; aucun service des programmes ne les liste."]
};
const WHY_STEP:Why=["No service takes this step yet, or the service needs a written reason that this form does not ask for.","Aucun service ne prend encore cette étape, ou le service exige un motif écrit que ce formulaire ne demande pas."];
const WHY_CREATE:Why=["No service takes this entry from this form yet.","Aucun service ne reçoit encore cette saisie depuis ce formulaire."];
const WHY_READ_DEFAULT:Why=["No service gives this list yet.","Aucun service ne donne encore cette liste."];
export const whyNoRead=(id:string):Why=>NR[id]??WHY_READ_DEFAULT;
export const whyNoStep=(_id:string):Why=>WHY_STEP;
export const whyNoCreate=(_id:string):Why=>WHY_CREATE;

export const connectorOf=(id:string)=>CONNECTORS[id]??null;
export const stepWrite=(screen:string,step:string)=>CONNECTORS[screen]?.steps?.[step]??null;
export const connectedScreens=()=>Object.keys(CONNECTORS).filter(k=>SPEC.screens[k]);

/** The label of a stored state, and its tone, taken from the drawing's state table; an unknown stored value keeps its own word in grey. */
export function stateLabel(st:string,lang:"en"|"fr"):{text:string;tone:"rou"|"ok"|"warn"|"urg"|"info"}{
 if(!st)return {text:"–",tone:"rou"};
 const d=SPEC.st[st];
 return d?{text:lang==="fr"?d[1]:d[0],tone:d[2]}:{text:st.replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase()),tone:"rou"};
}

// Programme pages part B (connectors-b.ts): joined to the list here; a page that reads no longer carries its "no service" reason.
import {PART_B} from "./connectors-b.ts";
Object.assign(CONNECTORS,PART_B);
for(const k of Object.keys(PART_B))delete NR[k];

// Programme pages part A (connectors-a.ts): joined to the list here; a page that reads no longer carries its "no service" reason.
import {PART_A} from "./connectors-a.ts";
Object.assign(CONNECTORS,PART_A);
for(const k of Object.keys(PART_A))delete NR[k];

// Drawn sign-off steps (programmes-core DrawnSteps, V100): these pages read their records through drawn/<screen>, which adds the drawn state
// (drawnStatus, drawnVersion) of each MAL care link or intervention; the record itself is never changed by a step. The columns stay as drawn.
/** The step "sent" carries who, when and how; without the three facts there is no body to send. */
const withSent=(sid:string,v:Record<string,string>,body:object)=>{if(sid!=="sent")return body;const s=sentBody(v);return s?{...body,...s}:null;};
const SIGNOFF_STEPS:Record<string,Record<string,string>>={pregnancy:{a0:"NEW"},vaccine:{a0:"NEW"},delivery:{a0:"NEW",a1:"PENDING"},plan:{a0:"NEW"},
 severe:{a0:"NEW"},mtest:{a0:"NEW",a1:"PENDING"},labreview:{a0:"NEW",a1:"NEW"},
 classify:{a0:"NEW",a1:"PENDING",a2:"PENDING"},mcase:{a0:"OPEN"},caselist:{a1:"OPEN"},renew:{a0:"NEW|ALERT"},check:{a0:"NEW"},
 // Reports to an outside body: a1 makes the report ready (stored as PENDING_OWNER_APPROVAL); nothing is transmitted. "sent" is written by a person.
 lookup:{a0:"NEW",a1:"NEW"},enrol:{a0:"NEW",a1:"SENT",a2:"SENT"},support:{a0:"PENDING",a1:"PENDING"},recon:{a0:"OPEN",a1:"OPEN"},decisions:{a0:"NEW",a1:"PROGRESS"},
 idsr:{a0:"NEW",a1:"PENDING",a2:"SENT",a3:"SENT",a4:"ALERT",sent:"PENDING_OWNER_APPROVAL"},mreport:{a0:"NEW",a1:"PENDING",a2:"SENT",a3:"SENT",sent:"PENDING_OWNER_APPROVAL"},notify:{a0:"NEW",a1:"PENDING",a2:"SENT",a3:"SENT",sent:"PENDING_OWNER_APPROVAL"},
 expend:{a0:"NEW",a1:"PENDING",a2:"SENT",a3:"SENT",sent:"PENDING_OWNER_APPROVAL"}};
/** The drawn state before the first step: Open for the case lists, New elsewhere. */
const START:Record<string,string>={mcase:"OPEN",caselist:"OPEN",recon:"OPEN",support:"PENDING"};
/** A source record that was withdrawn, voided or retracted keeps its stored state and offers no drawn step. */
const GONE=["WITHDRAWN","VOIDED","DISCARDED","RETRACTED"];
/** Pages whose colour is the stored answer itself (an eligibility result): the drawn step only decides which step is offered. */
const KEEP_STATE=new Set(["check","lookup"]);
const drawnState=(i:Item,screen="")=>str(i.raw.drawnStatus)||START[screen]||"NEW";
for(const [screen,steps] of Object.entries(SIGNOFF_STEPS)){
 const c=CONNECTORS[screen];if(!c)continue;
 const row=c.read.row;
 const w:Record<string,Write>={...(c.steps??{})};
 for(const [sid,from] of Object.entries(steps))w[sid]={when:i=>from.split("|").includes(drawnState(i,screen)),path:i=>"drawn/"+screen+"/"+i.id+"/"+sid,body:(v,i)=>withSent(sid,v,{expectedVersion:i.version??0,reason:v.why?v.why:null})};
 CONNECTORS[screen]={...c,read:{...c.read,path:"drawn/"+screen+"?page=0&size=100",
  row:r=>{const it=row(r);const gone=GONE.includes(str(r.status||r.state).toUpperCase());
   return {...it,st:KEEP_STATE.has(screen)?it.st:r.drawnStatus?stateOf(r.drawnStatus):gone?it.st:START[screen]??"NEW",version:typeof r.drawnVersion==="number"?r.drawnVersion:0};}},steps:w};
}
// "Correct with a reason" (step a1 where drawn): an append-only correction note on a signed record (drawn/<screen>/<id>/corrections).
const SIGNED:Record<string,(i:Item)=>boolean>={fever:i=>str(i.raw.status)==="DONE",events:i=>str(i.raw.status)==="DONE",outcome:i=>str(i.raw.status)==="REVIEWED",
 outcomes:i=>str(i.raw.status)==="REVIEWED",caselist:i=>drawnState(i,"caselist")==="OPEN",plan:i=>drawnState(i)==="DONE",pregnancy:i=>drawnState(i)==="DONE",vaccine:i=>drawnState(i)==="DONE"};
const CORRECT_STEP:Record<string,string>={caselist:"a0"};
for(const [screen,signed] of Object.entries(SIGNED)){
 const c=CONNECTORS[screen];if(!c)continue;
 CONNECTORS[screen]={...c,steps:{...(c.steps??{}),[CORRECT_STEP[screen]??"a1"]:{when:signed,path:i=>"drawn/"+screen+"/"+i.id+"/corrections",body:v=>v.why?{reason:v.why}:null}}};
}

// Steps without a reason field in the drawing, on services that require a written reason: a fixed, recorded reason names the drawn step.
// Outcome "Sign" is the second-person review of a proposed outcome (mal/outcomes/{id}/review); signal "Make a case" accepts the signal (sur/signals/{id}/review).
const FIXED_REASON={outcomeSign:"SIGNED_ON_OUTCOME_REGISTER",signalCase:"ACCEPTED_AS_CASE_FROM_SIGNAL_LIST"};
for(const screen of ["outcome","outcomes"]){
 const c=CONNECTORS[screen];if(!c)continue;
 CONNECTORS[screen]={...c,steps:{...(c.steps??{}),a0:{when:i=>str(i.raw.status)==="PROPOSED",path:i=>"mal/outcomes/"+i.id+"/review",body:(_v,i)=>({expectedVersion:i.version,approve:true,reason:FIXED_REASON.outcomeSign})}}};
}
if(CONNECTORS.signals)CONNECTORS.signals={...CONNECTORS.signals,steps:{...(CONNECTORS.signals.steps??{}),
 a0:{when:i=>str(i.raw.status)==="OPEN",path:i=>"sur/signals/"+i.id+"/review",body:(_v,i)=>({expectedVersion:i.version,decision:"ACCEPT",reason:FIXED_REASON.signalCase})}}};

// Drawn steps that an existing programmes command already takes (2026-12-19 parity pass). No new route: each path is in proxy-policy.ts writes.
// A drawn step without a reason field, on a command that requires one, sends a fixed recorded reason naming the drawn step (as above).
const STEP_REASON={tariffApprove:"APPROVED_ON_TARIFF_REGISTER",linkSame:"SAME_PERSON_CONFIRMED_ON_LINKAGE_REGISTER",connectOn:"SWITCHED_ON_FROM_CONNECTION_PAGE",mapApprove:"APPROVED_ON_MAPPING_REGISTER"};
const addSteps=(screen:string,s:Record<string,Write>)=>{const c=CONNECTORS[screen];if(c)CONNECTORS[screen]={...c,steps:{...(c.steps??{}),...s}};};
// Tariffs "Approve" (second person; the service refuses the author): DRAFT to ACTIVE.
addSteps("tariffs",{a0:{when:i=>str(i.raw.status)==="DRAFT",path:i=>"uhc/tariffs/"+i.id+"/decision",body:(_v,i)=>({expectedVersion:i.version,approve:true,reason:STEP_REASON.tariffApprove})}});
// Identity linkage: "Same person: link" (second person, identity approve) and "Different people" (reason) on a proposed link.
addSteps("linkage",{
 a0:{when:i=>str(i.raw.status)==="PROPOSED",path:i=>"identity-links/"+i.id+"/decision",body:(_v,i)=>({expectedVersion:i.version,decision:"APPROVE",reason:STEP_REASON.linkSame})},
 a1:{when:i=>str(i.raw.status)==="PROPOSED",path:i=>"identity-links/"+i.id+"/decision",body:(v,i)=>v.why?{expectedVersion:i.version,decision:"REJECT",reason:v.why}:null}});
// OHN connection: "Test" runs the handshake on a draft; "Switch on" is the second-person decision (needs a passed handshake); "Switch off" stops it.
addSteps("connect",{
 a0:{when:i=>str(i.raw.status)==="DRAFT"&&str(i.raw.handshakeStatus)!=="PASSED",path:i=>"connection/"+i.id+"/handshake",body:(_v,i)=>({expectedVersion:i.version})},
 a1:{when:i=>str(i.raw.status)==="DRAFT"&&str(i.raw.handshakeStatus)==="PASSED",path:i=>"connection/"+i.id+"/decision",body:(_v,i)=>({expectedVersion:i.version,approve:true,reason:STEP_REASON.connectOn})},
 a2:{when:i=>str(i.raw.status)==="ACTIVE",path:i=>"connection/"+i.id+"/stop",body:(v,i)=>v.why?{expectedVersion:i.version,approve:false,reason:v.why}:null}});
// Sharing policy "Suspend" (reason): an active policy is stopped.
addSteps("policy",{a0:{when:i=>str(i.raw.status)==="ACTIVE",path:i=>"policies/"+i.id+"/stop",body:(v,i)=>v.why?{expectedVersion:i.version,approve:false,reason:v.why}:null}});
// Mapping "Approve" (second person) on a proposed mapping version.
addSteps("maps",{a1:{when:i=>["PROPOSED","DRAFT","PENDING"].includes(str(i.raw.status)),path:i=>"mappings/"+i.id+"/decision",body:(_v,i)=>({expectedVersion:i.version,approve:true,reason:STEP_REASON.mapApprove})}});
// UHC enrolment and subsidy steps are drawn sign-off steps (V102, SIGNOFF_STEPS above); the application keeps its own review and decision commands.

// Drawn steps on computed or owner-module rows (programmes-core KeyedSteps, V103): the page reads keyed/<screen>, which is the same view plus the
// row's key and drawn state (drawnKey, drawnStatus, drawnVersion); a step names the row by its key. Columns stay as drawn.
// The access report is made ready and "sent" is written by a person (nothing is transmitted); commodity "Ask the stock office" also hands off to M22.
const KEYED_STEPS:Record<string,Record<string,string>>={mover:{a0:"OPEN"},commodity:{a0:"OK|ALERT",a1:"SENT"},receivables:{a0:"OPEN",a1:"OPEN",a2:"OPEN",a3:"PENDING"},
 sdash:{a0:"ALERT",a1:"PROGRESS"},reserve:{a0:"NEW",a1:"SENT",a2:"SENT",a3:"OK"},access:{a0:"NEW",a1:"PENDING",a2:"SENT",a3:"SENT",sent:"PENDING_OWNER_APPROVAL"},
 remit:{a0:"NEW",a1:"PENDING"},costs:{a0:"ACTIVE"},outbox:{a0:"ALERT",a1:"SENT"}};
const BASE_PATH:Record<string,string>={access:"keyed/access"};
for(const [screen,steps] of Object.entries(KEYED_STEPS)){
 const c=CONNECTORS[screen];if(!c)continue;
 const row=c.read.row;const ds=(i:Item)=>str(i.raw.drawnStatus);
 const w:Record<string,Write>={...(c.steps??{})};
 for(const [sid,from] of Object.entries(steps))w[sid]={when:i=>from.split("|").includes(ds(i)),path:()=>"keyed/"+screen+"/"+sid,
  body:(v,i)=>withSent(sid,v,{key:str(i.raw.drawnKey),expectedVersion:i.version??0,reason:v.why?v.why:null})};
 CONNECTORS[screen]={...c,read:{...c.read,path:BASE_PATH[screen]??"keyed/"+screen,row:r=>{const it=row(r);return {...it,st:r.drawnStatus?stateOf(r.drawnStatus):it.st,version:typeof r.drawnVersion==="number"?r.drawnVersion:0};}},steps:w};
 delete NR[screen];
}
// "Review and notify" opens the case of the result, unless the result already belongs to one.
if(CONNECTORS.labreview?.steps?.a0)addSteps("labreview",{a0:{...CONNECTORS.labreview.steps.a0,disease:i=>!i.raw.caseId,
 body:(v,i)=>({expectedVersion:i.version??0,reason:v.why?v.why:null,...(v.condition?{condition:v.condition}:{})})}});
// Policy "Resume" (second person, reason): the retired policy's terms become the next active revision (policies/{id}/resume).
// Mapping "Change" (reason): the active version's lines become a new draft revision (mappings/{id}/revision), then test and Approve.
addSteps("policy",{a1:{when:i=>str(i.raw.status)==="RETIRED",path:i=>"policies/"+i.id+"/resume",body:(v,i)=>v.why?{expectedVersion:i.version,reason:v.why}:null}});
addSteps("maps",{a0:{when:i=>str(i.raw.status)==="ACTIVE",path:i=>"mappings/"+i.id+"/revision",body:(v,i)=>v.why?{expectedVersion:i.version,reason:v.why}:null}});

// Claims (insurance M20): "Invoice" on a draft claim is the insurer module's own validation (claim-validate through the insurance proxy).
addSteps("claims2",{a0:{via:"insurance",when:i=>str(i.raw.status)==="DRAFT",path:i=>"claim-validate/"+i.id,body:(_v,i)=>({expectedVersion:typeof i.raw.version==="number"?i.raw.version:i.version})}});
// Create forms on existing programme commands: enrolment and contribution requests (uhc/applications), cost centres (fin/cost-centres).
const lines=(t:string|undefined)=>(t??"").split(/[\n,;]+/).map(x=>x.trim()).filter(Boolean);
/** A scheme and its evidence are kept as codes (Domain.CODE: no space, no accent). Staff write words: they are joined when sent, and shown apart again. */
export const codeOfWords=(t:string)=>t.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/œ/g,"oe").replace(/Œ/g,"OE").replace(/[^A-Za-z0-9_.:/-]+/g,"_").replace(/^[^A-Za-z0-9]+|_+$/g,"").slice(0,120);
const wordsOfCode=(x:unknown)=>str(x).replace(/_/g," ");
const minor=(t:string|undefined)=>{const n=typedMinor(t??"",currencyCodeNow());return n.ok&&n.minor>0?n.minor:null;};
const withCreate=(screen:string,cr:Create)=>{const c=CONNECTORS[screen];if(c)CONNECTORS[screen]={...c,create:cr};};
withCreate("enrol",{path:"uhc/applications",body:v=>v.f0&&v.f1&&v.f2?{kind:"ENROLMENT",patientRef:v.f0.trim(),schemeRef:codeOfWords(v.f1),subject:"Enrolment request / Demande d'inscription",
 evidenceRefs:lines(v.f2).map(codeOfWords).filter(Boolean),reason:"Enrolment request recorded on the programme page"}:null});
withCreate("renew",{path:"uhc/applications",body:v=>{const amt=minor(v.f2),cur=currencyCodeNow();return v.f0&&v.f1&&v.f3&&amt&&cur?{kind:"CONTRIBUTION",patientRef:v.f0.trim(),schemeRef:codeOfWords(v.f1),
 subject:"Contribution until "+v.f3,amountMinor:amt,currency:cur,reason:"Contribution renewal recorded on the programme page"}:null;}});
withCreate("costs",{path:"fin/cost-centres",body:v=>v.f0?{code:v.f0.trim().toUpperCase().replace(/[^A-Z0-9_.-]+/g,"_").slice(0,80),labelEn:v.f0.trim(),labelFr:v.f0.trim(),reason:"Cost centre added on the programme page"}:null});

// ---- Merged pages (owner decision 2026-12-19): each page reads its existing source and its form register (programmes-core RegistersForms, V104)
// together; credit also reads billing's refunds. Each row keeps the steps of its own source (src). The register gives the drawn create form.
import {FORM_REGISTERS} from "./forms.generated.ts";
/** Pages whose record is a report that a person takes outside the hospital. */
const isReport=(screen:string)=>SPEC.screens[screen].acts.some(a=>a.id==="sent");
/** A report that was called Sent before anyone could write how is still to be sent. */
const regState=(screen:string,r:Raw)=>isReport(screen)&&str(r.status)==="SENT"&&!sentOf(r)?"READY":stateOf(r.status);
const regRow=(screen:string)=>(r:Raw):Item=>{
 const d=FORM_REGISTERS[screen];const v:Record<string,string>={};
 d.fields.forEach(([name,kind,codes],i)=>{const x=r[name];
  v["f"+i]=kind==="ENUM"?(d.opts[i]?.[codes.indexOf(str(x))]??str(x)):kind==="DATE"?day(x):str(x);});
 const id=str(r.id);
 return {id,ref:id.slice(0,8),st:regState(screen,r),v,at:str(r.createdAt),version:typeof r.version==="number"?r.version:undefined,raw:r,
  patientRef:typeof r.patientRef==="string"?r.patientRef:undefined,src:"register"};
};
/** Rows read from a register: the register's own camel-case columns (Db) mapped back to the drawn field names. */
const regList=(screen:string)=>(b:unknown):Raw[]|null=>{const x=(b as Raw|null)?.items;if(!Array.isArray(x))return null;
 const d=FORM_REGISTERS[screen];
 return (x as Raw[]).map(r=>{const o:Raw={...r};d.fields.forEach(([name])=>{if(o[name]===undefined){const k=Object.keys(r).find(c=>c.toLowerCase()===name.toLowerCase()||c.toLowerCase().startsWith(name.toLowerCase()));if(k)o[name]=r[k];}});return o;});};
export const registerSource=(screen:string):Source=>{
 const d=FORM_REGISTERS[screen];const steps:Record<string,Write>={};
 for(const [sid,from] of Object.entries(d.steps))steps[sid]={when:i=>from.includes(str(i.raw.status)),path:i=>"registers/"+screen+"/"+i.id+"/"+sid,
  body:(v,i)=>({expectedVersion:i.version,reason:v.why?v.why:null})};
 // "Make a case" on a line that a person reported opens the case itself; the service needs to know the disease.
 if(screen==="signals")steps.a0={...steps.a0,disease:()=>true,body:(v,i)=>({expectedVersion:i.version,reason:v.why?v.why:null,...(v.condition?{condition:v.condition}:{})})};
 // Who sent the report, when and how; and the hospital's own order on a malaria line, kept once.
 if(isReport(screen))steps.sent={when:i=>i.st==="READY",path:i=>"registers/"+screen+"/"+i.id+"/sent",body:(v,i)=>withSent("sent",v,{expectedVersion:i.version,reason:null})};
 if(orderKindOf(screen))steps.order={when:i=>!i.raw.ownerRef,path:i=>"registers/"+screen+"/"+i.id+"/order",body:(v,i)=>v.ownerRef?{expectedVersion:i.version,reason:null,ownerRef:v.ownerRef}:null};
 return {tag:"register",read:{path:"registers/"+screen+"?page=0&size=100",list:regList(screen),row:regRow(screen)},steps};
};
export const registerCreate=(screen:string):Create=>({path:"registers/"+screen,body:vals=>{
 const d=FORM_REGISTERS[screen];const values:Record<string,unknown>={};
 for(const [i,[name,kind,codes]] of d.fields.entries()){const x=vals["f"+i];if(x===undefined||x==="")continue;
  if(kind==="ENUM"){const k=(d.opts[i]??[]).indexOf(x);const c=k<0?(codes.includes(x)?x:null):codes[k];if(!c)return null;values[name]=c;}
  else values[name]=typeof x==="string"?x.trim():x;}
 if(orderKindOf(screen))for(const k of ["patientRef","ownerRef"])if(vals[k])values[k]=vals[k];
 return {values};}});
/** Billing refunds on the credit page (M19): Approve and Refuse are billing's refund decision; the requester cannot decide (maker-checker). */
const REFUND_STATE:Record<string,string>={REQUESTED:"PENDING",APPROVED:"DONE",REJECTED:"REJECTED",SETTLED:"DONE"};
const refundSource:Source={tag:"refund",read:{path:"refunds",via:"billing",list:b=>Array.isArray(b)?b as Raw[]:null,
 row:r=>({id:str(r.refundId),ref:str(r.refundId).slice(0,8),st:REFUND_STATE[str(r.status)]??str(r.status),
  v:{f0:str(r.invoiceId).slice(0,8),f1:SPEC.screens.credit?.f[1]?.opts[1]??"",f2:money(r.amountMinor,r.currency),f3:str(r.reason)},at:str(r.requestedAt),
  version:typeof r.version==="number"?r.version:undefined,raw:r,src:"refund"})},
 steps:{a0:{via:"billing",when:i=>str(i.raw.status)==="REQUESTED",path:i=>"refunds/"+i.id+"/decision",body:(_v,i)=>({decision:"APPROVE",expectedVersion:i.version})},
  a1:{via:"billing",when:i=>str(i.raw.status)==="REQUESTED",path:i=>"refunds/"+i.id+"/decision",body:(v,i)=>v.why?{decision:"REJECT",note:v.why,expectedVersion:i.version}:null}}};
/** One step that sends each row to the step of its own source. */
function routeSteps(own:Record<string,Write>|undefined,also:Source[]):Record<string,Write>{
 const ids=new Set([...Object.keys(own??{}),...also.flatMap(a=>Object.keys(a.steps??{}))]);
 const pick=(i:Item,sid:string)=>i.src?also.find(a=>a.tag===i.src)?.steps?.[sid]:own?.[sid];
 const out:Record<string,Write>={};
 for(const sid of ids)out[sid]={when:i=>{const w=pick(i,sid);return !!w&&(!w.when||w.when(i));},path:i=>pick(i,sid)!.path(i),body:(v,i)=>pick(i,sid)?.body(v,i)??null,
  via:i=>{const w=pick(i,sid);return typeof w?.via==="function"?w.via(i):w?.via;},disease:i=>!!pick(i,sid)?.disease?.(i)};
 return out;
}
for(const screen of Object.keys(FORM_REGISTERS)){
 const c=CONNECTORS[screen];const also=[...(screen==="credit"?[refundSource]:[]),registerSource(screen)];
 if(!c){CONNECTORS[screen]={read:also[also.length-1].read,steps:also[also.length-1].steps,create:registerCreate(screen)};delete NR[screen];continue;}
 CONNECTORS[screen]={...c,also,steps:routeSteps(c.steps,also),create:c.create??registerCreate(screen)};
}
