"use client";
/**
 * Emergency case events, board and settings (clinical-core V710/V711) through the BFF /api/clinical/triage/emergency/{board,settings,cases/...},
 * and the deaths register (V518) through the beds proxy. The server decides who may read and record, which patients are listed, the open case,
 * the hospital's arrival modes and observation beds, and replays. Each command keeps its own commandId until the service answers, so a retry
 * after a lost reply never records twice. Nothing is counted or invented here: the counts are the service's.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {LOST_CODE,mayBeSaved,sendSave} from "../../../../lib/answer-lost";
import {answerLostText} from "../../../../lib/clinical/server-message";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {uuidV4} from "../../../../lib/uuid";
import {alertOutcome,type AlertOutcome} from "../../../../lib/alert-outcome";

/** Who came with the patient, as written at the arrival. */
export type EdCompanion={name:string;relationship:string|null;phone:string|null};
export type EdEvent={eventId:string;caseId:string;patientId:string;kind:"ARRIVAL_MODE"|"STAGE"|"OBS_BED"|"OBS_REVIEW"|"OUTCOME"|"DOCUMENT"|"CARE_NOTE"|"ESCALATION"|"SECOND_OPINION"|"OUTCOME_CONFIRMED"|"HANDOVER_SENT"|"HANDOVER_ACCEPTED"|"MORTUARY_SENT"|"POLICE_CASE";code:string|null;note:string|null;recordedBy:string;recordedAt:string;
 /** V1169: the receiver of a hand-off, the mortuary seal, and when the next observation review is due. */
 party?:string|null;sealNumber?:string|null;dueAt?:string|null};
export type EdCaseState={caseId:string;patientId:string;arrivalMode:string|null;stage:"TREATMENT"|"OBSERVATION"|"LEAVING"|null;observationBed:string|null;outcome:string|null;outcomeAt:string|null;lastAt:string;
 /** V1169 follow-up; absent from an older service. */
 outcomeBy?:string|null;outcomeConfirmedAt?:string|null;outcomeConfirmedBy?:string|null;secondOpinion?:string|null;secondOpinionAt?:string|null;secondOpinionBy?:string|null;reviewDueAt?:string|null;
 handoverTo?:string|null;handoverSentAt?:string|null;handoverSentBy?:string|null;handoverAcceptedAt?:string|null;mortuarySentAt?:string|null;
 /** What was planned with the observation bed, while the observation lasts. */
 observationPlan?:string|null};
export type EventExtra={party?:string;sealNumber?:string;dueMinutes?:number};
export type EdBoard={since:string;cases:EdCaseState[];casesNotShown:number;/** Patients left out because the consent check gave no answer; absent from an older service. */consentUnanswered?:number;arrivalsByMode:Record<string,number>;outcomesBySex:Record<string,Record<string,number>>;observationBedsInUse:number;deaths:EdEvent[];deathsNotShown:number;
 /** E30: counts per stage over every visible case, taken by the service (TREATMENT, OBSERVATION, LEAVING_TO_CONFIRM). */
 stageCounts?:Record<string,number>};
export type EdSettings={version:number;observationBeds:string[];arrivalModes:string[];commonConcerns:string[];changedBy:string|null;changedAt:string|null;/** The rule emergency.outcome_second_person in force. */outcomeSecondPerson?:boolean;preAlertMaxMinutes?:number;twoPerson?:boolean;approvedBy?:string|null;observationReviewMinutes?:number};
/** V844: a settings change waiting for a second person. */
export type EdProposal={proposalId:string;expectedVersion:number;observationBeds:string[];arrivalModes:string[];commonConcerns:string[];preAlertMaxMinutes:number;twoPerson:boolean;observationReviewMinutes?:number;reason:string;proposedBy:string;proposedAt:string;decision:string|null};
export type Loaded<T>=T|"denied"|"unavailable"|undefined;

const base="/api/clinical/triage/emergency/";
type Res<T>={ok:true;data:T}|{ok:false;status:number;code:string};
async function call<T>(method:"GET"|"POST",url:string,body?:unknown):Promise<Res<T>>{
 if(method==="POST"){
  // A lost answer may be saved: it gets its own code, and the next press is the same command with the time of the first one (lib/answer-lost.ts).
  const r=await sendSave<T>(url.includes("/pre-alerts")?"pre_alerts":"emergency",url,{body,key:String((body as {commandId?:unknown}|undefined)?.commandId??""),noKeyHeader:true});
  return r.ok?{ok:true,data:r.data}:{ok:false,status:r.status,code:r.code};
 }
 try{
  const res=await fetch(url,{method,credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{Accept:"application/json"}});
  let value:unknown=null;try{value=await res.json();}catch{value=null;}
  if(res.ok)return {ok:true,data:value as T};
  const v=value as {code?:unknown}|null;
  return {ok:false,status:res.status,code:typeof v?.code==="string"?v.code:"request_failed"};
 }catch{return {ok:false,status:0,code:"unreachable"};}
}
// The web also answers 404 when the job has no right to a read: a refusal, not a service that failed.
const failed=(r:{status:number})=>r.status===401||r.status===403||r.status===404?"denied" as const:"unavailable" as const;
/** Re-read every open view after a recorded step. */
export const EVENTS_CHANGED="ed-case-events-changed";
const announce=()=>{if(typeof window!=="undefined")window.dispatchEvent(new Event(EVENTS_CHANGED));};

/** Reads one address now and again at the given interval. Values already shown stay when a later read fails, so a short network fault does not empty
 * the board. */
function useRead<T>(url:string|null,pick:(d:Record<string,unknown>)=>T|null,refreshMs=30000){
 const [v,setV]=useState<Loaded<T>>(undefined);const [tick,setTick]=useState(0);
 useEffect(()=>{
  if(!url){setV(undefined);return;}
  let live=true;
  void call<Record<string,unknown>>("GET",url).then(r=>{if(!live)return;if(!r.ok){setV(p=>p&&typeof p==="object"?p:failed(r));return;}const x=pick(r.data??{});setV(x===null?"unavailable":x);});
  return()=>{live=false;};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[url,tick]);
 useEffect(()=>{
  const bump=()=>setTick(n=>n+1);
  const id=window.setInterval(()=>{if(document.visibilityState!=="hidden")bump();},refreshMs);
  window.addEventListener(EVENTS_CHANGED,bump);
  return()=>{window.clearInterval(id);window.removeEventListener(EVENTS_CHANGED,bump);};
 },[refreshMs]);
 return {value:v,reload:useCallback(()=>setTick(n=>n+1),[])};
}

export function useBoard(enabled=true){
 return useRead<EdBoard>(enabled?base+"board":null,d=>Array.isArray(d.cases)?d as unknown as EdBoard:null);
}
export function useCaseEvents(caseId:string|null){
 return useRead<{events:EdEvent[];eventsNotShown:number;companion?:EdCompanion|null}>(caseId?base+"cases/"+caseId+"/events":null,d=>Array.isArray(d.events)?d as unknown as {events:EdEvent[];eventsNotShown:number;companion?:EdCompanion|null}:null);
}
export function useEdSettings(enabled=true){
 return useRead<EdSettings>(enabled?base+"settings":null,d=>d.settings&&typeof d.settings==="object"?d.settings as EdSettings:null,300000);
}
/** V844: settings proposals waiting for a second person, and the decision (never by the author; the server refuses own_proposal). */
export function useSettingsProposals(enabled=true){
 return useRead<EdProposal[]>(enabled?base+"settings/proposals":null,d=>Array.isArray(d.proposals)?d.proposals as EdProposal[]:null,60000);
}
/** Approves or refuses a proposed emergency setting; the service checks who may decide. The id is kept only while no answer came. */
export function useDecideProposal(){
 const ids=useRef(new Map<string,string>());
 return useCallback(async(proposalId:string,decision:"APPROVED"|"REJECTED"):Promise<string|null>=>{
  const intent=proposalId+"|"+decision;let id=ids.current.get(intent);if(!id){id=uuidV4();ids.current.set(intent,id);}
  const r=await call<unknown>("POST",base+"settings/proposals/"+proposalId+"/decision",{commandId:id,decision});
  if(r.ok||r.status!==0)ids.current.delete(intent);
  if(r.ok){announce();return null;}
  return r.code;
 },[]);
}
/** The latest state of each case of the board, by case id (only patients the reader may see). */
export function caseStates(b:Loaded<EdBoard>):Map<string,EdCaseState>{
 return new Map(b&&typeof b==="object"?b.cases.map(c=>[c.caseId,c]):[]);
}

/** Decided and not yet confirmed (by a second person only where the hospital asks for one): the work of "Outcomes to confirm" and "Leaving: to confirm" (10-H1, 10-H2). */
export const toConfirm=(c:EdCaseState|undefined):boolean=>!!c?.outcome&&!c.outcomeConfirmedAt;
/** The reader decided this outcome and the hospital asks another person to confirm it: the service refuses the reader (own_outcome). Settings not read: the service decides. */
export const ownOutcome=(c:EdCaseState|undefined,settings:Loaded<EdSettings>,me:string|null):boolean=>typeof settings==="object"&&settings.outcomeSecondPerson===true&&!!me&&c?.outcomeBy?.toLowerCase()===me.toLowerCase();
/** The patient has left: the outcome is confirmed and nothing is left to hand over. */
/** Died here, or brought in already dead: the same death form and mortuary steps. */
export const isDeath=(outcome:string|null|undefined):boolean=>outcome==="DECEASED"||outcome==="DEAD_ON_ARRIVAL";
export const finished=(c:EdCaseState|undefined):boolean=>!!c?.outcomeConfirmedAt&&(c.outcome==="ADMITTED"||c.outcome==="TRANSFERRED"?!!c.handoverAcceptedAt:isDeath(c.outcome)?!!c.mortuarySentAt:true);
/** Observation review due and not recorded yet (10-H10). */
export const reviewOverdue=(c:EdCaseState|undefined,now:Date):boolean=>!!c?.reviewDueAt&&!c.outcome&&Date.parse(c.reviewDueAt)<=now.getTime();

/** Records one step; the command id is kept per intent until the service answers. Returns null when saved, else the refusal code. */
export function useRecordEvent(){
 const ids=useRef(new Map<string,string>());
 return useCallback(async(caseId:string,patientId:string,kind:EdEvent["kind"],code?:string|null,note?:string|null,extra?:EventExtra):Promise<string|null>=>{
  const intent=JSON.stringify([caseId,patientId,kind,code??null,(note??"").trim()||null,extra?.party??null,extra?.sealNumber??null,extra?.dueMinutes??null]);
  let id=ids.current.get(intent);if(!id){id=uuidV4();ids.current.set(intent,id);}
  const body:Record<string,unknown>={commandId:id,patientId,kind};if(code)body.code=code;if(note&&note.trim())body.note=note.trim();
  if(extra?.party)body.party=extra.party.trim();if(extra?.sealNumber)body.sealNumber=extra.sealNumber.trim();if(extra?.dueMinutes)body.dueMinutes=extra.dueMinutes;
  const r=await call<unknown>("POST",base+"cases/"+caseId+"/events",body);
  if(r.ok||r.status!==0)ids.current.delete(intent);
  if(r.ok){announce();return null;}
  return r.code;
 },[]);
}

/** Saves a new settings version replacing {@code expected}; null when saved, else the refusal code. */
export function useSaveSettings(){
 const ids=useRef(new Map<string,string>());
 return useCallback(async(expected:number,beds:string[],modes:string[],concerns:string[],limits?:{preAlertMaxMinutes?:number;twoPerson?:boolean;observationReviewMinutes?:number}):Promise<string|null>=>{
  const body={expectedVersion:expected,observationBeds:beds.join("\n"),arrivalModes:modes.join("\n"),commonConcerns:concerns.join("\n"),reason:"EMERGENCY_SETTINGS_CHANGE",...(limits??{})};
  const intent=JSON.stringify(body);let id=ids.current.get(intent);if(!id){id=uuidV4();ids.current.set(intent,id);}
  const r=await call<unknown>("POST",base+"settings",{commandId:id,...body});
  if(r.ok||r.status!==0)ids.current.delete(intent);
  if(r.ok){announce();return null;}
  return r.code;
 },[]);
}

type Bi=[string,string];
/** Words of the V710 codes. Arrival modes and observation beds are the hospital's own codes, shown as set when no word is known. */
export const STAGE_WORDS:Record<string,Bi>={TREATMENT:["In treatment","En soins"],OBSERVATION:["In observation","En observation"],LEAVING:["Leaving: to confirm","Sortie à confirmer"]};
export const OUTCOME_WORDS:Record<string,Bi>={DISCHARGED:["Discharged home","Sortie à domicile"],ADMITTED:["Admitted","Hospitalisé"],TRANSFERRED:["Transferred","Transféré"],
 DECEASED:["Died","Décédé"],DEAD_ON_ARRIVAL:["Brought in dead","Arrivé décédé"],LEFT_AGAINST_ADVICE:["Left against advice","Sortie contre avis médical"],LEFT_UNSEEN:["Left before being seen","Parti avant d’être vu"],ABSCONDED:["Left without notice","Parti sans prévenir"]};
export const MODE_WORDS:Record<string,Bi>={WALK_IN:["Walk-in","Sans rendez-vous"],AMBULANCE:["Ambulance","Ambulance"],PRIVATE_VEHICLE:["Private vehicle","Véhicule privé"],
 POLICE:["Police","Police"],REFERRAL:["Referral","Référence"],TRANSFER:["Transfer","Transfert"],APPOINTMENT:["Appointment","Rendez-vous"],OTHER:["Other","Autre"]};
export const KIND_WORDS:Record<EdEvent["kind"],Bi>={ARRIVAL_MODE:["Arrival mode","Mode d’arrivée"],STAGE:["Moved","Déplacé"],OBS_BED:["Observation bed","Lit d’observation"],
 OBS_REVIEW:["Observation review","Revue d’observation"],OUTCOME:["Outcome","Issue"],DOCUMENT:["Document","Document"],CARE_NOTE:["Care note","Note de soins"],ESCALATION:["Escalation","Signalement"],SECOND_OPINION:["Second opinion on priority","Second avis sur la priorité"],OUTCOME_CONFIRMED:["Outcome confirmed","Issue confirmée"],
 HANDOVER_SENT:["Handover sent","Transmission envoyée"],HANDOVER_ACCEPTED:["Handover accepted","Transmission acceptée"],MORTUARY_SENT:["Sent to mortuary","Envoyé à la morgue"],POLICE_CASE:["Police case","Cas de police"]};
export const SEX_KEYS:[string,Bi][]=[["MALE",["Male","Masculin"]],["FEMALE",["Female","Féminin"]],["NOT_RECORDED",["Not recorded","Non renseigné"]]];
export const word=(w:Record<string,Bi>,code:string|null|undefined,fr:boolean)=>code?(w[code]?w[code][fr?1:0]:code):"—";
/** What was planned for this observation: the last plan written with a bed since the observation began; a later change of bed without a plan keeps it. */
export function observationPlan(events:readonly {kind:string;code?:string|null;note?:string|null}[]):string|null{
 let plan:string|null=null;
 for(const e of events){if(e.kind==="STAGE"&&e.code!=="OBSERVATION")plan=null;else if(e.kind==="OBS_BED"&&e.note)plan=e.note;}
 return plan;
}
/** The refusal words of the event service. */
export function refusalText(code:string,fr:boolean):string{
 const m:Record<string,Bi>={own_handover:["Somebody else accepts the handover you sent.","Une autre personne accepte la transmission que vous avez envoyée."],
  already_sent:["Already sent.","Déjà envoyé."],already_accepted:["This handover is already accepted.","Cette transmission est déjà acceptée."],no_handover:["No handover to accept yet.","Aucune transmission à accepter."],
  wrong_outcome:["The recorded outcome does not allow this step.","L’issue enregistrée ne permet pas cette étape."],not_confirmed:["Confirm the outcome first.","Confirmez d’abord l’issue."],
  own_outcome:["Your hospital asks a second person to confirm the outcome you recorded.","Votre hôpital demande qu’une autre personne confirme l’issue que vous avez enregistrée."],
  already_confirmed:["This outcome is already confirmed.","Cette issue est déjà confirmée."],outcome_changed:["The outcome changed. Read it again.","L’issue a changé. Relisez-la."],no_outcome:["No outcome to confirm yet.","Aucune issue à confirmer."],
  own_proposal:["Somebody else must approve your own change.","Une autre personne doit approuver votre propre modification."],
  already_decided:["This change was already decided.","Cette modification a déjà été décidée."],over_setting:["Longer than the hospital allows for a pre-alert.","Plus long que ce que l’hôpital autorise pour une pré-alerte."],
  case_closed:["The outcome is recorded: only documents and a police case can be added now.","L’issue est enregistrée : seuls des documents et un cas de police peuvent être ajoutés."],
  bed_in_use:["Another patient is in this bed.","Un autre patient occupe ce lit."],not_a_setting:["This value is not in the hospital’s emergency settings.","Cette valeur n’est pas dans les paramètres des urgences."],
  stale_version:["The settings changed meanwhile; reload the page.","Les paramètres ont changé ; rechargez la page."],not_found:["You cannot record this for this patient.","Vous ne pouvez pas enregistrer cela pour ce patient."],
  permission_denied:["Your job may not record this.","Votre poste ne permet pas d’enregistrer cela."],invalid_request:["Check the form and try again.","Vérifiez le formulaire et réessayez."]};
 if(LOST_CODE.test(code))return answerLostText(fr?"fr":"en");
 return (m[code]??["Not saved: the service could not be reached. Try again; nothing will be recorded twice.","Non enregistré : le service est injoignable. Réessayez ; rien ne sera enregistré deux fois."])[fr?1:0];
}

/** Escalate also sends one urgent M37 message: DOCTOR to "alert:doctor-on-duty" (setting m37.doctorOnDutyRole), CHARGE to "alert:emergency"
 *  (setting m37.emergencyAlertRole). The server resolves the role; the key is kept per intent until it answers, so a retry sends once. */
/** "told" only when the message was delivered; see lib/alert-outcome. */
const alertKeys=new Map<string,string>();
/** Sends a critical alert to the doctor on duty or the charge nurse and says whether somebody received it. "failed" means the caller must reach them
 * another way. */
export async function sendEscalationAlert(to:"DOCTOR"|"CHARGE",title:string,body:string,locale:string):Promise<AlertOutcome|"failed">{
 const intent=JSON.stringify([to,title,body]);
 let key=alertKeys.get(intent);if(!key){key=uuidV4();alertKeys.set(intent,key);}
 try{
  const r=await fetch("/api/operations/proxy/connectors/M37/compose",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},
   body:JSON.stringify({recipientRef:to==="DOCTOR"?"alert:doctor-on-duty":"alert:emergency",title,body:body.slice(0,2000),severity:"CRITICAL",locale,commandId:key})});
  if(r.ok||r.status===403)alertKeys.delete(intent);
  // No usable answer: the message may be on its way, so nobody is told that it "reached nobody"; the caller still calls (lib/answer-lost.ts).
  if(!r.ok)return mayBeSaved({status:r.status,code:""})?"unsure":"failed";
  const item=await r.json().catch(()=>null) as {id?:unknown}|null;
  return await alertOutcome(item?.id);
 }catch{return typeof navigator!=="undefined"&&navigator.onLine===false?"failed":"unsure";}
}

/** V843 ambulance pre-alerts: open ones and today's, read and recorded through /api/clinical/triage/emergency/pre-alerts. */
export type PreAlert={alertId:string;what:string;from:string;expectedAt:string;recordedBy:string;recordedAt:string;outcome:"ARRIVED"|"CANCELLED"|null;closedBy:string|null;closedAt:string|null};
export function usePreAlerts(enabled=true){
 return useRead<PreAlert[]>(enabled?base+"pre-alerts":null,d=>Array.isArray(d.preAlerts)?d.preAlerts as PreAlert[]:null,30000);
}
/** Record or close a pre-alert; the command id is kept per intent until the service answers. Returns null when saved, else the refusal code. */
export function usePreAlertCommands(){
 const ids=useRef(new Map<string,string>());
 /** Records one event of an emergency case. The command id is dropped after an answer that settles it and kept after a lost one, so an event is recorded
  * once. */
 const send=useCallback(async(path:string,intent:string,body:Record<string,unknown>):Promise<string|null>=>{
  let id=ids.current.get(intent);if(!id){id=uuidV4();ids.current.set(intent,id);}
  const r=await call<unknown>("POST",base+path,{commandId:id,...body});
  if(r.ok||r.status===400||r.status===403||r.status===409)ids.current.delete(intent);
  if(r.ok){announce();return null;}
  return r.code;
 },[]);
 return {
  record:(what:string,from:string,etaMinutes:number)=>send("pre-alerts",JSON.stringify(["r",what.trim(),from.trim(),etaMinutes]),{what:what.trim(),from:from.trim(),etaMinutes}),
  close:(alertId:string,outcome:"ARRIVED"|"CANCELLED")=>send("pre-alerts/"+alertId+"/close",JSON.stringify(["c",alertId,outcome]),{outcome}),
 };
}

export type LatestStep={caseId:string;patientId:string;at:string;stage:string|null;outcome:string|null};
/** The latest step of each patient, newest first: the last thing recorded on the case, or the arrival when nothing was recorded since. */
export function latestSteps(arrivals:Iterable<{caseId:string;patientId:string;arrivedAt:string}>,cases:Iterable<EdCaseState>,most:number):LatestStep[]{
 const by=new Map<string,LatestStep>();
 for(const a of arrivals)by.set(a.caseId,{caseId:a.caseId,patientId:a.patientId,at:a.arrivedAt,stage:null,outcome:null});
 for(const c of cases){if(!c.stage&&!c.outcome)continue;by.set(c.caseId,{caseId:c.caseId,patientId:c.patientId,at:(c.outcome?c.outcomeAt:null)??c.lastAt,stage:c.stage,outcome:c.outcome});}
 return [...by.values()].filter(x=>Number.isFinite(Date.parse(x.at))).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,most);
}
