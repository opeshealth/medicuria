"use client";
/** What every emergency screen shares: the signed-in job, the language, the real triage queue and its helpers. One Provider in the workspace. */
import {createContext,useContext,useState,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {AlertTriangle,ArrowRight,Lock,Siren,Stethoscope,type LucideIcon} from "lucide-react";
import Link from "next/link";
import type {StateProps} from "../../kit";
import {NotConnected,Pill,useDw,type PillTone} from "../../dw/dw";
import {useMayRead} from "../../../../lib/app-shell/viewer-access";
import {isEncounterNavigation} from "../../../encounters/encounter-context";
import {setPatientHandoff} from "../../../encounters/patient-handoff";
import {workspaceNavigationIntent} from "../../../../lib/app-shell/navigation-intent";
import {SCREENS,caseRoute,durationText,queueRowTone,screenRoute,waitMinutes,type AcuityLabel,type QueueRow} from "../../../../lib/dashboards/triage.mjs";
import {showTime} from "../../../../lib/facility-profile";
import {isHospitalToday} from "../../../../lib/triage/hospital-today";
import {WAITING_TEXT,type OpenedArrival,type WaitingArrival} from "../../../../lib/triage/waiting-arrivals.mjs";
import {showsEmergency} from "../../../../lib/triage/waiting-arrivals.mjs";
import {byUrgency,waitsForPayment} from "../../../../lib/triage/next-patient.mjs";
import {BEING_TRIAGED,WAITS_DOCTOR,stepWords,triageStepOf} from "../../../../lib/triage/emergency-record.mjs";
import type {EmText,Lang} from "./emergency-text";
import type {Role,View} from "./ed-config";
import type {Loaded} from "./useEmergencyReads";
import {OUTCOME_WORDS,STAGE_WORDS,finished,word,type EdBoard,type EdCaseState,type Loaded as LoadedBoard} from "./ed-events";

/** A part that was not read or not allowed. The service exists, so the heading never says "Not connected"; the reason follows. */
export function NotShown({why}:{why:string}){const {L}=useDw();return <NotConnected title={L==="fr"?"Non affiché":"Not shown"} why={why}/>;}

export type Nav=(view:View,params?:Record<string,string|null>)=>void;
export type EdValue={
 role:Role;L:Lang;t:EmText;
 loaded:Loaded;labels:AcuityLabel[]|null|undefined;queue:QueueRow[];handovers:QueueRow[];queueState:StateProps|null;handoverState:StateProps|null;
 nameOf:(patientId:string)=>string;labelOf:(r:QueueRow)=>string;priorityName:(code:string|null)=>string|null;now:Date;
 params:URLSearchParams;go:Nav;reload:()=>void;person:string|null;
 /** The department board (V710 case events) and the current step of each case, by case id. */
 board:{value:LoadedBoard<EdBoard>};states:Map<string,EdCaseState>;
 /** Patients registered at reception who have no triage case yet, by case id; `openArrival` creates the case. */
 arrivals:Map<string,WaitingArrival>;openArrival:(a:WaitingArrival)=>Promise<OpenedArrival>;
};
const Ctx=createContext<EdValue|null>(null);
export const EdProvider=({value,children}:{value:EdValue;children:ReactNode})=><Ctx.Provider value={value}>{children}</Ctx.Provider>;
export function useEd(){const v=useContext(Ctx);if(!v)throw new Error("EdProvider missing");return v;}

/** The words for lists whose hospital order of priorities could not be read, or null: such a list cannot follow it, and says what it does follow. */
export function useOrderNote(rows:readonly QueueRow[]):string|null{
 const {labels,L}=useEd();
 if(labels===undefined||labels?.length||!rows.some(r=>r.priorityCode))return null;
 return L==="fr"?"L’ordre des priorités de l’hôpital n’est pas disponible ici : les urgences d’abord, puis l’attente la plus longue."
  :"The hospital’s order of priorities is not available here: emergencies come first, then the longest wait.";
}

export const BEFORE_CALL=new Set(["ARRIVED","WAITING"]);
export const TRIAGE_STAGES=new Set(["ARRIVED","WAITING","CALLED"]);
export const BEING_STAGES=new Set(BEING_TRIAGED);
export const DOCTOR_STAGES=new Set(["PRIORITIZED","ASSIGNED"]);
/** Everyone whose triage is signed and who waits for the doctor; DOCTOR_STAGES are those the hand-over screen can already take. */
export const WAITING_DOCTOR=new Set(WAITS_DOCTOR);
export const LEFT=new Set(["HANDED_OVER","CLOSED"]);

/** Came today, or something was recorded today, by the hospital's day. The others are visits left open from an earlier day: listed with their date, counted apart. */
export const ofToday=(r:QueueRow,c:EdCaseState|undefined,now:Date):boolean=>isHospitalToday(r.arrivedAt,now)||!!c?.lastAt&&isHospitalToday(c.lastAt,now);

/** Gone from the department: handed over with no emergency step since, closed, or the outcome confirmed and handed on. */
export function hasLeft(r:QueueRow,c:EdCaseState|undefined):boolean{
 return finished(c)||(LEFT.has(r.stage)&&!(c&&(c.stage||c.outcome)));
}

/**
 * In a doctor's care with no outcome yet: handed over, a consultation begun, or treatment started or leaving on the emergency record, unless the
 * patient stands in a doctor's queue again since (sent on or handed back). An observation bed alone is not care by a doctor: a nurse may give it.
 */
export function inCare(r:QueueRow,c:EdCaseState|undefined):boolean{
 return !c?.outcome&&(r.stage==="HANDED_OVER"||r.ticket==="withDoctor"||r.ticket!=="waiting"&&(c?.stage==="TREATMENT"||c?.stage==="LEAVING"));
}
export const beingTreated=(r:QueueRow,c:EdCaseState|undefined):boolean=>!!c?.outcome||inCare(r,c);
/**
 * The doctor's home and "Take next": nobody without an outcome is left out. First who waits for a doctor, then who is in care (paused, or back from
 * the laboratory, cannot be told apart from being seen), each by escalation, priority and wait. careToo: false while the waiting are still being read.
 */
export function doctorList(rows:readonly QueueRow[],states:Map<string,EdCaseState>,labels:AcuityLabel[]|null|undefined,careToo:boolean):QueueRow[]{
 const of=(r:QueueRow)=>states.get(r.caseId),open=rows.filter(r=>!hasLeft(r,of(r))&&!of(r)?.outcome);
 const care=open.filter(r=>inCare(r,of(r))),waits=open.filter(r=>!inCare(r,of(r))&&(WAITING_DOCTOR.has(r.stage)||!!of(r)?.stage));
 return [...byUrgency(waits,labels),...(careToo?byUrgency(care,labels):[])];
}

/** An emergency on the record, or one that reception sent and nobody has looked at yet. */
export const waitingEmergency=(r:QueueRow)=>r.emergency||!r.priorityCode&&BEFORE_CALL.has(r.stage)&&showsEmergency(r);
/** Colour from what is stored: the emergency flag, else the rank of the priority in the hospital's own policy. Never from the word. */
export function priorityTone(r:QueueRow,labels:AcuityLabel[]|null|undefined):PillTone{
 if(waitingEmergency(r))return "crit";
 if(!r.priorityCode)return "warn";
 const i=(labels??[]).findIndex(l=>l.code===r.priorityCode);
 return i<0?"rou":i<2?"urg":i===2?"warn":"rou";
}
export function stageTone(r:QueueRow):PillTone{
 if(r.safetyHold||r.manualEscalation)return "urg";
 if(r.stage==="HANDED_OVER")return "ok";
 if(r.stage==="CLOSED")return "off";
 if(BEING_STAGES.has(r.stage))return "rou";
 return "warn";
}
export const isUrgentRow=(r:QueueRow)=>queueRowTone(r)==="urgent"||waitingEmergency(r)&&BEFORE_CALL.has(r.stage)||r.safetyHold||r.manualEscalation;
const qs=(screen:string,caseId:string,patientId:string)=>screenRoute(screen)+"?"+new URLSearchParams({patient:patientId,case:caseId}).toString();
/** The existing screen that does the next step for this row. Before the triage is signed that is the triage form of this patient: it calls and starts by itself. */
export function targetOf(r:QueueRow){
 if(BEFORE_CALL.has(r.stage))return qs(SCREENS.assess,r.caseId,r.patientId);
 if(DOCTOR_STAGES.has(r.stage))return qs(SCREENS.handover,r.caseId,r.patientId);
 return caseRoute(r.caseId,r.patientId);
}
export const reassessHref=(r:QueueRow)=>qs(SCREENS.reassess,r.caseId,r.patientId);

/**
 * The "Triage" press for a patient registered at reception: opens the triage case (one case however often it is pressed), then the triage form of
 * that patient, in the same press. A refusal is said beside the button.
 */
function TriageArrival({a,label,primary,icon:I=Stethoscope}:{a:WaitingArrival;label:string;primary?:boolean;icon?:LucideIcon}){
 const ed=useEd(),router=useRouter();
 const [busy,setBusy]=useState(false),[said,setSaid]=useState("");
 async function press(){
  if(busy)return;
  setBusy(true);setSaid("");
  const answer=await ed.openArrival(a);
  if(answer.kind!=="opened"){setSaid(WAITING_TEXT[ed.L][answer.kind]);setBusy(false);ed.reload();return;}
  setPatientHandoff(a.patientId);
  router.push(qs(SCREENS.assess,answer.caseId,a.patientId));
 }
 return <><button type="button" className={(primary?"button-primary":"button-secondary")+" b"} disabled={busy} aria-busy={busy||undefined} data-triage-arrival-open="" onClick={()=>void press()}><I aria-hidden="true"/><span>{label}</span></button>
  {said&&<small role="alert">{said}</small>}</>;
}
export function OpenLink({href,patientId,label,primary,icon:I=ArrowRight}:{href:string;patientId:string;label:string;primary?:boolean;icon?:LucideIcon}){
 const waiting=[...useEd().arrivals.values()].find(a=>a.patientId===patientId);
 if(waiting)return <TriageArrival a={waiting} label={label} primary={primary} icon={I}/>;
 return <Link className={(primary?"button-primary":"button-secondary")+" b"} href={href} onClick={e=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);workspaceNavigationIntent(e,href);}}><I aria-hidden="true"/><span>{label}</span></Link>;
}
/** The one triage button of the record: the step this patient is at, on the screen that does it. Nothing once the triage is signed. */
export function StepLink({r}:{r:QueueRow}){
 const ed=useEd(),at=triageStepOf(r),mayTriage=useMayRead("triageEntry");
 return at&&mayTriage&&<OpenLink primary icon={Stethoscope} href={qs(at.step==="held"?SCREENS.queue:SCREENS.assess,r.caseId,r.patientId)} patientId={r.patientId} label={stepWords(at.step,ed.L)}/>;
}
/** The drawn "Open" button of a row: opens the emergency patient file of this workspace. */
export function OpenCase({r,label}:{r:QueueRow;label?:string}){
 const ed=useEd(),waiting=ed.arrivals.get(r.caseId);
 // Not in the triage queue yet: there is no file to open before the triage starts.
 if(waiting)return <TriageArrival a={waiting} label={ed.L==="fr"?"Trier":"Triage"} primary/>;
 const open=<button type="button" className="button-secondary b" onClick={()=>ed.go("patients",{case:r.caseId,patient:r.patientId,tab:null,key:null})}><ArrowRight aria-hidden="true"/><span>{label??ed.t.open}</span></button>;
 // The triage nurse presses "Triage" and the form opens; the file stays beside it.
 const at=ed.role==="triage"&&!r.safetyHold&&!r.paused?triageStepOf(r):null;
 return at?<>{waitsForPayment(r)&&<Pill tone="warn">{ed.L==="fr"?"En attente de paiement":"Waiting for payment"}</Pill>}<OpenLink primary icon={Stethoscope} href={qs(SCREENS.assess,r.caseId,r.patientId)} patientId={r.patientId} label={ed.L==="fr"?"Trier":"Triage"}/>{open}</>:open;
}
export function PriorityPill({r}:{r:QueueRow}){
 const ed=useEd();
 const urgent=waitingEmergency(r);
 return urgent||r.priorityCode?<Pill tone={priorityTone(r,ed.labels)} icon={urgent?Siren:undefined}>{urgent&&!r.priorityCode?ed.t.emergencyWord:ed.priorityName(r.priorityCode)}</Pill>:<Pill tone="warn">{ed.t.notTriaged}</Pill>;
}
export function StagePill({r}:{r:QueueRow}){
 const {t,L,states}=useEd();
 // Once the doctor has the patient, the emergency step says where the patient is; the triage stage would only say "handed over".
 const c=states.get(r.caseId);
 if(!r.safetyHold&&!r.manualEscalation&&c&&(c.outcome||(LEFT.has(r.stage)&&c.stage)))
  return <Pill tone={c.outcome?(c.outcomeConfirmedAt?"ok":"warn"):"rou"}>{c.outcome?word(OUTCOME_WORDS,c.outcome,L==="fr"):word(STAGE_WORDS,c.stage,L==="fr")}</Pill>;
 return r.safetyHold?<Pill tone="urg" icon={Lock}>{t.hold}</Pill>:r.manualEscalation?<Pill tone="urg" icon={AlertTriangle}>{t.escalated}</Pill>:<Pill tone={stageTone(r)}>{t[("st"+r.stage) as keyof EmText] as string}</Pill>;
}
export function Wait({r}:{r:QueueRow}){
 const ed=useEd();const m=waitMinutes(r.arrivedAt,ed.now);
 return <span className={m!==null&&m>=60?"wait-urg":m!==null&&m>=30?"wait-warn":undefined}>{durationText(m,ed.L)}{isHospitalToday(r.arrivedAt,ed.now)?null:<small data-earlier-day=""> {ed.L==="fr"?"depuis le ":"since "}{showTime(r.arrivedAt,{part:"date"})}</small>}</span>;
}
export function Who({r}:{r:QueueRow}){const ed=useEd();return <><b>{ed.nameOf(r.patientId)}</b><small>{ed.labelOf(r)}</small></>;}
export const useTrEd=()=>{const {L}=useDw();return (en:string,fr:string)=>L==="fr"?fr:en;};
