/**
 * What each drawn register reads and writes, using only routes the programmes BFF already allows (lib/programmes/proxy-policy.ts, contracts/openapi/medicuria-programmes-v1.yaml).
 * A drawn page with no entry here has no service yet: it keeps its drawn place, reads nothing and says why (never sample rows).
 * The colour of a state comes from the STORED status through STATE_MAP, never from the word on screen (docs/drawings/COLOURS.md).
 */
import {SPEC} from "./spec.generated.ts";

export type Raw=Record<string,unknown>;
export type Item={id:string;ref:string;st:string;v:Record<string,string>;at?:string;by?:string;version?:number;raw:Raw;patientRef?:string};
/** via: another module's browser proxy that owns the list (billing M19, insurance M20); the programmes proxy otherwise. */
export type Read={path:string;via?:"billing"|"insurance";list:(body:unknown)=>Raw[]|null;row:(r:Raw)=>Item};
export type Write={when?:(i:Item)=>boolean;path:(i:Item)=>string;body:(vals:Record<string,string>,i:Item)=>object|null};
export type Create={path:string;body:(vals:Record<string,string>)=>object|null};
export type Conn={read:Read;steps?:Record<string,Write>;create?:Create};
export type Why=[string,string];

const str=(v:unknown)=>v===null||v===undefined?"":Array.isArray(v)?v.map(String).join(", "):typeof v==="object"?"":String(v);
const day=(v:unknown)=>{const x=str(v);return /^\d{4}-\d\d-\d\d/.test(x)?x.slice(0,10):x;};
const num=(v:unknown)=>typeof v==="number"?String(v):str(v);
const money=(amount:unknown,cur:unknown)=>amount===null||amount===undefined||amount===""?"":str(amount)+(cur?" "+str(cur):"");

/** A stored service status and the drawn state it is shown as. A value not listed is shown as it is, in grey. */
export const STATE_MAP:Record<string,string>={
 ACTIVE:"ACTIVE",CONFIGURED:"ACTIVE",ON:"ACTIVE",APPLIED:"DONE",RECONCILED:"DONE",RESOLVED:"DONE",RECEIVED:"DONE",LINKED:"DONE",PASSED:"DONE",DONE:"DONE",COMPLETED:"DONE",DELIVERED:"DONE",RECORDED:"DONE",
 CLOSED:"CLOSED",OK:"OK",APPROVED:"OK",ACCEPTED:"OK",ROUTED:"DONE",OPEN:"OPEN",DRAFT:"NEW",NEW:"NEW",SUBMITTED:"NEW",REQUESTED:"PENDING",PROPOSED:"PENDING",PENDING:"PENDING",UNLINK_PROPOSED:"PENDING",
 SENT:"SENT",QUEUED:"QUEUED",RETRY_SCHEDULED:"QUEUED",FAILED:"HELD",HELD:"HELD",QUARANTINED:"HELD",UNAVAILABLE:"HELD",FENCED:"HELD",MISMATCH:"ALERT",DIFFERENCE:"ALERT",
 REJECTED:"REJECTED",REFUSED:"REJECTED",DISMISSED:"REJECTED",STORED_ONLY:"OFF",RETIRED:"OFF",STOPPED:"OFF",WITHDRAWN:"OFF",VOID:"OFF",VOIDED:"OFF",SUPERSEDED:"OFF",OFF:"OFF",DISABLED:"OFF"};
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
 enrol:{read:app("ENROLMENT",r=>[str(r.patientRef),str(r.schemeRef),str(r.subject)])},
 support:{read:app("SUBSIDY",r=>[str(r.patientRef),"Subsidy|Subvention",money(r.amountMinor,r.currency),str(r.subject)])},
 renew:{read:app("CONTRIBUTION",r=>[str(r.patientRef),str(r.schemeRef),money(r.amountMinor,r.currency),""])},
 complaint:{read:app("GRIEVANCE",r=>[str(r.patientRef),str(r.subject),""])},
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
export const WHY_ATTACH:Why=["Files are not stored for programme records yet.","Les fichiers ne sont pas encore conservés pour les dossiers des programmes."];
export const WHY_CORRECT:Why=["No service corrects this record yet.","Aucun service ne corrige encore cet enregistrement."];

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
