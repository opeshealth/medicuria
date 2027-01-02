import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {readHandoffState} from "../triage-handoff.mjs";
import {consentUnanswered} from "../triage/consent-unanswered.mjs";
// Triage station home (spec R05, "Triage station / Poste de triage") for work area M03.
// Every figure comes from the existing M03 facility-queue BFF read (/api/clinical/triage/facility-queue) and its server views.
// The server decides who is listed and in what order; this file never re-sorts the queue and never invents a clinical rule.
// A failed read is never shown as zero. Pure functions only (no React, no fetch): unit-tested in tests/triage_dashboard.test.mjs.

export const TRIAGE_AREAS=Object.freeze(["M03"]);
export const isTriageArea=area=>typeof area==="string"&&TRIAGE_AREAS.includes(area);

const U=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const validId=v=>typeof v==="string"&&U.test(v);

/** Canonical screens (/workforce/clinical/<SCREEN_ID> resolves through workforce-routes). */
export const SCREENS=Object.freeze({queue:"M03-S01",intake:"M03-S02",assess:"M03-S03",reassess:"M03-S04",handover:"M03-S05"});
export const screenRoute=id=>screenPath(id);

/** The four reads: existing server views of the one facility-queue endpoint. None needs a station or time filter. */
const Q="/api/clinical/triage/facility-queue?view=";
export const SOURCES=Object.freeze({
 queue:{module:"M03",url:Q+"FACILITY_QUEUE",screen:SCREENS.queue},
 reassess:{module:"M03",url:Q+"PENDING_REASSESSMENTS",screen:SCREENS.reassess},
 holds:{module:"M03",url:Q+"SAFETY_HOLDS",screen:SCREENS.queue},
 handovers:{module:"M03",url:Q+"PENDING_HANDOVERS",screen:SCREENS.handover},
});
export const SOURCE_KEYS=Object.freeze(Object.keys(SOURCES));
/** Refresh cadence while the page is visible, and how many missed refreshes make the figures stale. */
export const REFRESH_MS=30000;
export const STALE_AFTER_MISSES=2;
export const PANEL_ROWS=8;
export const QUEUE_ROWS=25;

const navigable=s=>s==="available"||s==="check";
/** A read is made only when the server lets this session open its module (same rule as the nurse home). */
export const mayRead=(statuses,key)=>navigable(statuses?.[SOURCES[key]?.module]);

export const STAGES=Object.freeze(["ARRIVED","WAITING","CALLED","ASSESSING","ASSESSED","PRIORITIZED","ASSIGNED","HANDED_OVER","CLOSED"]);
const PAYMENT=new Set(["EMERGENCY_BYPASS","UNAVAILABLE","NO_ACCOUNT","NO_CHARGE","UNPAID","PARTIAL","DISPUTED","UNVERIFIED_ELECTRONIC","PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED","POLICY_NOT_CONFIGURED","FEE_NOT_CONFIGURED","PAY_LATER","EMERGENCY_PAYMENT_DEFERRED","TO_BE_PAID"]);
const isObj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const time=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?v:null;
const short=(v,max)=>typeof v==="string"&&v.trim().length>0&&v.length<=max?v.trim():null;

/** Where the patient's place in the doctor's queue stands, on the lists that carry it: a consultation begun or finished, or still waiting (again). */
const TICKET=x=>{const s=readHandoffState(x);return s?.kind==="consulted"||s?.ticket==="IN_CONSULTATION"?{ticket:"withDoctor"}:s?.kind==="queued"?{ticket:"waiting"}:{};};
/** body -> rows in server order, or null when the body is not the BFF shape. Identifiers stay internal (keys and joins only). */
export function parseQueue(b){
 if(!isObj(b)||!Array.isArray(b.items)||typeof b.truncated!=="boolean")return null;
 const rows=[];
 for(const x of b.items){
  if(!isObj(x)||!validId(x.caseId)||!validId(x.patientId)||!STAGES.includes(x.stage)||!time(x.arrivedAt))return null;
  rows.push({caseId:x.caseId.toLowerCase(),patientId:x.patientId.toLowerCase(),stage:x.stage,arrivedAt:x.arrivedAt,
   emergency:x.emergency===true,firstLook:x.firstLook==="EMERGENCY"||x.firstLook==="NO_EMERGENCY_SIGNS"?x.firstLook:null,
   paymentState:PAYMENT.has(x.paymentState)?x.paymentState:null,...(typeof x.paymentCleared==="boolean"?{paymentCleared:x.paymentCleared}:{}),paymentCheckedAt:time(x.paymentCheckedAt),
   safetyHold:x.safetyHold===true,paused:x.paused===true,manualEscalation:x.manualEscalation===true,
   assigned:validId(x.assignee),stationSet:validId(x.station),
   priorityCode:short(x.priorityCode,64),consultationPoint:short(x.consultationPoint,128),
   ...TICKET(x.standing),
   // What the patient came for, one line of at most 200 characters; absent from an older service.
   concern:short(x.visitReason,200),
   // The hospital names its own ways of arriving in the control panel.
   arrivalChannel:short(x.arrivalChannel,40)});
 }
 return rows;
}

/** ready | empty | denied | login | off | unavailable. Only a successful, recognisable read may be "empty". */
export function readPhase(status,body){
 if(status===401)return {phase:"login"};
 if(status===403||status===404)return {phase:"denied"};
 if(status===503&&isObj(body)&&[body.code,body.error].includes("module_not_authorized"))return {phase:"off"};
 if(status<200||status>=300)return {phase:"unavailable"};
 const rows=parseQueue(body);
 if(!rows)return {phase:"unavailable"};
 // Patients left out because the consent check gave no answer: the list is then never "empty" and its counts are lower bounds.
 const unanswered=consentUnanswered(body),more=body.truncated===true||unanswered>0;
 return rows.length===0&&!more?{phase:"empty",rows:[],more:false}:{phase:"ready",rows,more,...(unanswered?{unanswered}:{})};
}
export const hasRows=s=>s?.phase==="ready"||s?.phase==="empty";

/** Waiting for first look or call: the stages before the patient is called. */
const BEFORE_CALL=new Set(["ARRIVED","WAITING"]);
/** Emergency first look recorded (server flag) and the patient not yet called. */
export const emergencyWaiting=rows=>(rows??[]).filter(r=>r.emergency&&BEFORE_CALL.has(r.stage));

/** Exceptions strip, in spec order. Each figure only from a successful read; otherwise that read's state. */
export function urgentFigures(loaded){
 const fig=(key,source,count)=>{const s=loaded[source];return hasRows(s)?{key,count:count(s.rows),more:!!s.more,screen:SOURCES[source].screen}:{key,phase:s?.phase??"loading",screen:SOURCES[source].screen};};
 return [
  fig("emergency","queue",r=>emergencyWaiting(r).length),
  fig("reassess","reassess",r=>r.length),
  fig("holds","holds",r=>r.length),
  fig("handovers","handovers",r=>r.length),
 ];
}
/** A figure this role may not read is left out; loading, failed, sign-in and switched-off figures stay. */
export function urgentView(figures){
 const shown=figures.filter(f=>f.count!==undefined||f.phase!=="denied");
 return {shown,allLocked:figures.length>0&&shown.length===0,hot:shown.some(f=>(f.count??0)>0)};
}

/** One state per list this job may read, for the all-clear of the alert card (alert-verdict.mjs): rows kept after a failed refresh are not fresh. */
export function attentionStates(loaded){
 return SOURCE_KEYS.map(k=>loaded[k]).filter(r=>r?.phase!=="denied").map(r=>!r||r.phase==="loading"?"loading":hasRows(r)&&!r.failed&&!r.unanswered?"ok":"unread");
}

/**
 * The department list: the facility queue plus the later views of the same service, a case listed once. A later view still on its way is undefined:
 * the queue is shown at once and marked waiting. A later view that failed marks the list as incomplete (more), never as complete.
 */
export function mergeDepartment(first,later){
 if(!hasRows(first))return first;
 const rows=[...(first.rows??[])],seen=new Set(rows.map(r=>r.caseId));let more=!!first.more,waiting=false,unanswered=first.unanswered??0;
 for(const l of later){
  if(!l){waiting=true;continue;}
  if(!hasRows(l)){more=true;continue;}
  if(l.more)more=true;
  // Every view counts the same open cases, so the largest number is taken, not the sum.
  unanswered=Math.max(unanswered,l.unanswered??0);
  for(const r of l.rows??[])if(!seen.has(r.caseId)){seen.add(r.caseId);rows.push(r);}
 }
 const missing=unanswered?{unanswered}:{};
 if(waiting)return {phase:"ready",rows,more:true,waiting:true,...missing};
 return rows.length||more?{phase:"ready",rows,more,...missing}:first;
}

/** Counts by the server's stage, in the canonical stage order; null unless the queue read succeeded. Truncated -> "more". */
export function stageCounts(read){
 if(!hasRows(read))return null;
 const m=new Map();for(const r of read.rows)m.set(r.stage,(m.get(r.stage)??0)+1);
 return STAGES.filter(s=>m.has(s)).map(stage=>({stage,count:m.get(stage),more:!!read.more}));
}

/** Row colour shared by the triage queue and the board: an emergency not yet called is urgent, a safety hold is a warning. */
export const queueRowTone=r=>r.emergency&&BEFORE_CALL.has(r.stage)?"urgent":r.safetyHold?"warning":undefined;

/**
 * Hospital priority labels from /api/clinical/triage/acuity-labels, in the policy's own rank order.
 * [] = no active policy (codes are shown as they are); null = the body is not the expected shape.
 */
export function parseAcuityLabels(b){
 if(!isObj(b))return null;
 if(b.active===null)return [];
 if(!isObj(b.active)||!Array.isArray(b.active.labels)||b.active.labels.length>32)return null;
 const out=[];
 for(const l of b.active.labels){
  const code=short(l?.code,64);
  if(!isObj(l)||!code||!Number.isSafeInteger(l.rank))return null;
  out.push({code,rank:l.rank,en:short(l.labelEn,120)??code,fr:short(l.labelFr,120)??short(l.labelEn,120)??code,reassessMinutes:Number.isSafeInteger(l.reassessAfterSeconds)&&l.reassessAfterSeconds>0?Math.round(l.reassessAfterSeconds/60):null});
 }
 return out.sort((a,b)=>a.rank-b.rank);
}

/** The bars "By priority" of a list: one per priority in the policy's order, then a code the policy does not name (or while the names are not read), then
 *  "no priority yet". Every row is counted once, so the chart is empty only when the list is. */
export function priorityBars(rows,labels,nameOf,unranked){
 const count=new Map();let none=0;
 for(const r of rows??[]){if(r.priorityCode)count.set(r.priorityCode,(count.get(r.priorityCode)??0)+1);else none++;}
 const known=(labels??[]).map(l=>l.code).filter(c=>count.has(c));
 const bars=[...known,...[...count.keys()].filter(c=>!known.includes(c)).sort()].map(c=>[nameOf(c)??c,count.get(c)]);
 return none?[...bars,[unranked,none]]:bars;
}

/**
 * "By priority" of the rows given: one segment per priority of the hospital's list (zero included), then a code the list does not name, then
 * "not triaged". The service gives a case its priority only once the triage is signed, so a row without one (waiting for triage, or registered at
 * reception with no case yet) is "not triaged". Every row is counted once and by the same rule as the priority shown in the lists, so the chart
 * says the same as the list of these rows (launch test T2: the chart was counted from other rows than the list beside it).
 */
export function prioritySegments(rows,{labels=null,lang="en",unrankedLabel="—"}={}){
 const known=Array.isArray(labels)?labels:[];
 const nameOf=code=>{const l=known.find(x=>x.code===code);return l?(lang==="fr"?l.fr:l.en):null;};
 const counts=new Map();let none=0;
 for(const r of rows??[]){if(r.priorityCode)counts.set(r.priorityCode,(counts.get(r.priorityCode)??0)+1);else none++;}
 const extra=[...counts.keys()].filter(c=>!known.some(l=>l.code===c)).sort();
 const segments=[...known.map(l=>l.code),...extra].map(code=>({key:"p:"+code,label:nameOf(code)??code,value:counts.get(code)??0,tone:"info"}));
 segments.push({key:"none",label:unrankedLabel,value:none,tone:"warning"});
 return {segments,extra};
}

/** Patients who have left triage (handed over or closed) are not on the board. */
const LEFT_TRIAGE=new Set(["HANDED_OVER","CLOSED"]);
export const ED_ROWS=8;
/**
 * Read-only emergency department board, from the one facility-queue read only. Never re-sorts the server's order, never invents a
 * priority, a target time or a colour; priority names come from the hospital's own policy (or the code as sent). null unless the read succeeded.
 *  - segments: one per policy label (zero included), then any code the policy does not list, then "no priority yet".
 *  - longestWaitMinutes: longest time since arrival among patients not yet called; null when nobody is waiting for a call.
 *  - next: the first ED_ROWS patients on the board, in server order, with their priority name and consultation point.
 *  - unnamed: some priority is shown by its code because no label was available.
 * When the service truncated the queue the counts are lower bounds (more=true).
 */
export function edBoard(read,{labels=null,lang="en",now=new Date(),unrankedLabel="—"}={}){
 if(!hasRows(read))return null;
 const rows=(read.rows??[]).filter(r=>!LEFT_TRIAGE.has(r.stage));
 const known=Array.isArray(labels)?labels:[];
 const nameOf=code=>{const l=known.find(x=>x.code===code);return l?(lang==="fr"?l.fr:l.en):null;};
 const {segments,extra}=prioritySegments(rows,{labels,lang,unrankedLabel});
 const waits=rows.filter(r=>BEFORE_CALL.has(r.stage)).map(r=>waitMinutes(r.arrivedAt,now)).filter(m=>m!==null);
 return {
  total:rows.length,more:!!read.more,segments,
  longestWaitMinutes:waits.length?Math.max(...waits):null,
  unnamed:extra.length>0,
  next:rows.slice(0,ED_ROWS).map(r=>({...r,priorityName:r.priorityCode?(nameOf(r.priorityCode)??r.priorityCode):null})),
 };
}

/**
 * Quick actions (spec R05): emergency arrival first and primary, then start assessment, reassess, handovers.
 * Shown whenever the server lets this session open M03 ("available" or "check", the same rule as the reads and the side navigation);
 * a session that cannot open M03 sees none. Earlier this required "available" only, which hid every action for sessions the server marks "check".
 */
export const QUICK_ACTIONS=Object.freeze([{key:"qIntake",screen:SCREENS.intake},{key:"qAssess",screen:SCREENS.assess},{key:"qReassess",screen:SCREENS.reassess},{key:"qHandover",screen:SCREENS.handover}]);
export const quickActions=statuses=>QUICK_ACTIONS.filter(a=>navigable(statuses?.[a.screen.split("-")[0]]));

/** The M03 screens take no case-selection query parameter yet, so a queue row opens the triage queue (M03-S01), where the case is chosen. */
/** Opens the assessment with this case selected (M03-S03 reads ?patient=&case=). */
export const caseRoute=(caseId,patientId)=>screenRoute(SCREENS.assess??"M03-S03")+"?"+new URLSearchParams({patient:patientId,case:caseId}).toString();

/** Reads that failed (not denied, not loading, not succeeded), for one warning line. Uses the latest attempt, including a failure that kept old rows. */
export function failedReads(loaded){
 return SOURCE_KEYS.filter(k=>{const r=loaded?.[k];if(!r)return false;const p=r.failed??r.phase;return p!=="denied"&&p!=="loading"&&!hasRows({phase:p});});
}

/** Minutes since arrival; null without a valid time. */
export const waitMinutes=(iso,now=new Date())=>{const t=Date.parse(iso??"");return Number.isFinite(t)?Math.max(0,Math.floor((now.getTime()-t)/60000)):null;};
export function durationText(minutes,lang){
 if(minutes===null||minutes===undefined)return "—";
 const h=Math.floor(minutes/60),r=minutes%60;
 return h>0?(lang==="fr"?`${h} h ${String(r).padStart(2,"0")}`:`${h} h ${r} min`):`${r} min`;
}
/** Position in the server's order; the only row label (the queue read carries no name, ticket or provisional ID). */
export const queueLabel=(index,lang)=>(lang==="fr"?"N° ":"No. ")+(index+1);
/** First look and payment: emergency never waits for payment; payment shown for routine patients only. */
export function readinessKey(row){
 if(row.emergency)return "emergencyNoPayment";
 if(row.firstLook===null)return "firstLookNeeded";
 if(row.paymentState===null)return "paymentUnchecked";
 return "pay_"+row.paymentState;
}

/**
 * Refresh bookkeeping. A refresh "misses" when any permitted read did not succeed or the device is offline.
 * Returns the next {lastOk, misses}. lastOk only moves on a fully successful refresh.
 */
export function afterRefresh(prev,results,{online=true,now=Date.now()}={}){
 const vals=Object.values(results??{}).filter(r=>r&&r.phase!=="denied");
 const ok=online&&vals.length>0&&vals.every(hasRows);
 return ok?{lastOk:now,misses:0}:{lastOk:prev?.lastOk??null,misses:(prev?.misses??0)+1};
}
export const isStale=state=>(state?.misses??0)>=STALE_AFTER_MISSES;

/** Local service readiness: one line per read, from its last result. */
export function serviceLines(loaded){
 return SOURCE_KEYS.map(key=>({key,phase:loaded?.[key]?.phase??"loading"})).filter(l=>l.phase!=="denied");
}

export const TRIAGE_TEXT=Object.freeze({
 en:{
  title:"Triage station",
  asOf:"Updated {t}",never:"Not updated yet",stale:"These figures are out of date: the last two refreshes failed. Do not rely on them; check the triage queue.",
  offline:"This device is offline. Figures shown are from the last successful update.",
  urgent:"Needs attention now",u_emergency:"Emergency patients waiting",u_reassess:"Reassessments due",u_holds:"Safety holds",u_handovers:"Handovers not accepted",
  u1_emergency:"Emergency patient waiting",u1_reassess:"Reassessment due",u1_holds:"Safety hold",u1_handovers:"Handover not accepted",
  attention:"Act now",clear:"None waiting",open:"Open",openList:"Open full list",more:"more than ",
  qIntake:"Register emergency arrival",qAssess:"Start triage assessment",qReassess:"Reassess",qHandover:"Handovers",
  readFailed:"Some triage lists could not be read: {l}. Figures for them may be missing; this does not mean nothing is waiting.",
  queue:"Triage queue",patient:"Patient",nameUnknown:"Name not known",queueCaption:"Patients in the queue, in the order set by the service",pos:"Queue",arrival:"Arrival",wait:"Wait",stage:"Stage",readiness:"First look and payment",flags:"Flags",reassessDue:"Reassessment",status:"Status",
  dueYes:"Due",none:"—",hold:"Safety hold",paused:"Paused",escalated:"Escalated",
  emergencyNoPayment:"Emergency: no payment check",firstLookNeeded:"First look needed",paymentUnchecked:"Payment not checked",
  pay_NOT_REQUIRED:"Not required by hospital policy",pay_EMERGENCY_BYPASS:"Called without a payment check",pay_PAY_LATER:"Pay later (emergency)",pay_EMERGENCY_PAYMENT_DEFERRED:"Pay later (emergency)",pay_TO_BE_PAID:"To be paid: the payment could not be checked",pay_UNAVAILABLE:"Payment could not be checked",pay_NO_ACCOUNT:"Cashier pending: no billing account",pay_NO_CHARGE:"Cashier pending: no charge yet",pay_UNPAID:"Cashier pending: unpaid",pay_PARTIAL:"Cashier pending: part paid",pay_DISPUTED:"Cashier pending: disputed",pay_UNVERIFIED_ELECTRONIC:"Transfer or mobile payment, not checked yet",pay_PAID:"Paid",pay_INSURED:"Covered by insurance",pay_CREDIT:"Approved credit",pay_EXEMPT:"Approved exemption",pay_POLICY_NOT_CONFIGURED:"Payment rule not set by the hospital",pay_FEE_NOT_CONFIGURED:"Consultation fee not set up by the hospital",
  identityNote:"Confirm two identifiers (name and date of birth) before any care.",
  truncated:"The service sent only part of the queue. Open the full list to see every patient.",shownOf:"Showing {n} of {t}.",
  stages:"Queue by stage",stagesCaption:"Patients at each stage, from the service",count:"Patients",
  ed:"Emergency department board",edHint:"Patients now in the triage queue, as the service lists them. Read only.",edPriority:"Patients by priority",edUnranked:"No priority yet",
  edLongest:"Longest wait for a call",edNobodyWaiting:"Nobody is waiting for a call.",edOnBoard:"Patients on the board: {n}",edOnBoardMore:"Patients on the board: more than {n}",
  edNext:"Next patients",edNextCaption:"Next patients on the board, in the order set by the service",edPriorityCol:"Priority",edPoint:"Consultation point",edNoPoint:"Not assigned yet",
  edCodes:"Priority names could not be read; the codes sent by the service are shown.",
  dueReassess:"Due reassessment",dueCaption:"Patients the service lists for reassessment",
  handovers:"Unaccepted handovers",handoverCaption:"Handovers waiting for the receiving team",
  s_queue:"Triage queue",s_reassess:"Reassessment list",s_holds:"Safety holds",s_handovers:"Handovers",
  stage_ARRIVED:"Arrived",stage_WAITING:"Waiting",stage_CALLED:"Called",stage_ASSESSING:"Being assessed",stage_ASSESSED:"Assessed",stage_PRIORITIZED:"Prioritised",stage_ASSIGNED:"Assigned",stage_HANDED_OVER:"Handed over",stage_CLOSED:"Closed",
  loading:"Loading…",empty:"Nothing waiting.",denied:"Your role cannot view this list.",login:"Sign in again to see this list.",off:"This module is not switched on at this hospital.",unavailable:"Could not be read. This does not mean there is nothing waiting.",
  deniedAll:"Your role cannot view the triage lists. Ask the system administrator if this is wrong.",panelsLocked:"Your role cannot view the other triage lists. Ask the system administrator if this is wrong.",
 },
 fr:{
  title:"Poste de triage",
  asOf:"Mis à jour à {t}",never:"Pas encore mis à jour",stale:"Ces chiffres ne sont plus à jour : les deux dernières actualisations ont échoué. Ne vous y fiez pas ; consultez la file de triage.",
  offline:"Cet appareil est hors ligne. Les chiffres affichés datent de la dernière mise à jour réussie.",
  urgent:"À traiter maintenant",u_emergency:"Urgences en attente",u_reassess:"Réévaluations prévues",u_holds:"Blocages de sécurité",u_handovers:"Transmissions non acceptées",
  u1_emergency:"Urgence en attente",u1_reassess:"Réévaluation prévue",u1_holds:"Blocage de sécurité",u1_handovers:"Transmission non acceptée",
  attention:"À traiter",clear:"Rien en attente",open:"Ouvrir",openList:"Ouvrir la liste complète",more:"plus de ",
  qIntake:"Enregistrer une arrivée en urgence",qAssess:"Commencer l’évaluation de triage",qReassess:"Réévaluer",qHandover:"Transmissions",
  readFailed:"Certaines listes du triage n’ont pas pu être lues : {l}. Leurs chiffres peuvent manquer ; cela ne signifie pas qu’il n’y a rien en attente.",
  queue:"File de triage",patient:"Patient",nameUnknown:"Nom inconnu",queueCaption:"Patients de la file, dans l’ordre fixé par le service",pos:"Rang",arrival:"Arrivée",wait:"Attente",stage:"Étape",readiness:"Premier regard et paiement",flags:"Signalements",reassessDue:"Réévaluation",status:"Statut",
  dueYes:"Prévue",none:"—",hold:"Blocage de sécurité",paused:"Suspendu",escalated:"Escaladé",
  emergencyNoPayment:"Urgence : aucun contrôle du paiement",firstLookNeeded:"Premier regard à faire",paymentUnchecked:"Paiement non vérifié",
  pay_NOT_REQUIRED:"Non exigé par la politique de l’hôpital",pay_EMERGENCY_BYPASS:"Appelé sans contrôle du paiement",pay_PAY_LATER:"Payer plus tard (urgence)",pay_EMERGENCY_PAYMENT_DEFERRED:"Payer plus tard (urgence)",pay_TO_BE_PAID:"À payer : le paiement n’a pas pu être vérifié",pay_UNAVAILABLE:"Paiement non vérifiable",pay_NO_ACCOUNT:"En attente de caisse : aucun compte de facturation",pay_NO_CHARGE:"En attente de caisse : aucune prestation saisie",pay_UNPAID:"En attente de caisse : impayé",pay_PARTIAL:"En attente de caisse : payé en partie",pay_DISPUTED:"En attente de caisse : litige",pay_UNVERIFIED_ELECTRONIC:"Virement ou paiement mobile, pas encore contrôlé",pay_PAID:"Payé",pay_INSURED:"Couvert par l’assurance",pay_CREDIT:"Crédit approuvé",pay_EXEMPT:"Exonération approuvée",pay_POLICY_NOT_CONFIGURED:"Règle de paiement non définie par l’hôpital",pay_FEE_NOT_CONFIGURED:"Frais de consultation non configurés par l’hôpital",
  identityNote:"Vérifiez deux identifiants (nom et date de naissance) avant tout soin.",
  truncated:"Le service n’a envoyé qu’une partie de la file. Ouvrez la liste complète pour voir tous les patients.",shownOf:"{n} affichés sur {t}.",
  stages:"File par étape",stagesCaption:"Patients à chaque étape, selon le service",count:"Patients",
  ed:"Tableau des urgences",edHint:"Patients actuellement dans la file de triage, tels que le service les liste. Lecture seule.",edPriority:"Patients par priorité",edUnranked:"Pas encore de priorité",
  edLongest:"Attente la plus longue avant l’appel",edNobodyWaiting:"Personne n’attend d’être appelé.",edOnBoard:"Patients sur le tableau : {n}",edOnBoardMore:"Patients sur le tableau : plus de {n}",
  edNext:"Prochains patients",edNextCaption:"Prochains patients du tableau, dans l’ordre fixé par le service",edPriorityCol:"Priorité",edPoint:"Point de consultation",edNoPoint:"Pas encore affecté",
  edCodes:"Les noms des priorités n’ont pas pu être lus ; les codes envoyés par le service sont affichés.",
  dueReassess:"Réévaluations prévues",dueCaption:"Patients que le service liste pour réévaluation",
  handovers:"Transmissions non acceptées",handoverCaption:"Transmissions en attente de l’équipe destinataire",
  s_queue:"File de triage",s_reassess:"Liste de réévaluation",s_holds:"Blocages de sécurité",s_handovers:"Transmissions",
  stage_ARRIVED:"Arrivé",stage_WAITING:"En attente",stage_CALLED:"Appelé",stage_ASSESSING:"En évaluation",stage_ASSESSED:"Évalué",stage_PRIORITIZED:"Priorisé",stage_ASSIGNED:"Affecté",stage_HANDED_OVER:"Transmis",stage_CLOSED:"Clôturé",
  loading:"Chargement…",empty:"Rien en attente.",denied:"Votre rôle ne permet pas de consulter cette liste.",login:"Reconnectez-vous pour voir cette liste.",off:"Ce module n’est pas activé dans cet hôpital.",unavailable:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien en attente.",
  deniedAll:"Votre rôle ne permet pas de consulter les listes du triage. Adressez-vous à l’administrateur du système si c’est une erreur.",panelsLocked:"Votre rôle ne permet pas de consulter les autres listes du triage. Adressez-vous à l’administrateur du système si c’est une erreur.",
 },
});
