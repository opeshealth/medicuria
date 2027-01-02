"use client";
/**
 * The drawn emergency patient file (10-emergency.html "casePage"): crumb, banners, the profile card, nine tabs (three for reception), each tab as drawn.
 * Real here: the patient's name, the queue number, the arrival time, the waiting time, the priority and stage and any safety hold or escalation of the
 * M03 triage queue row, and the existing screens that triage, reassess and hand over. Identity details, readings, orders, care notes, resuscitation,
 * resuscitation (V531), observation, outcome and the timeline (V710 case events) are connected; documents list recorded document steps, attached files
 * still have no service. What has no service yet (identity details, readings, orders, care notes) is drawn with a "Not connected" line saying so,
 * and its forms open read only. Printed documents carry only what is known.
 */
import {LOST_CODE} from "../../../../lib/answer-lost";
import {answerLostText} from "../../../../lib/clinical/server-message";
import {patientNumber} from "../../../../lib/registry/patient-number.mjs";
import {Activity,ArrowUpCircle,BedDouble,Check,ClipboardList,DoorOpen,FileText,HeartPulse,Link2,LockOpen,MessageSquarePlus,Pencil,Plus,Printer,Stethoscope,Users,UserX,type LucideIcon,RefreshCw,ArrowLeft,Send,Siren,TriangleAlert} from "lucide-react";
import {BedMark} from "../../../ui/BedMark";
import {useRouter} from "next/navigation";
import {CriticalAlert,StateMessage} from "../../kit";
import {Alerts,Btn,Card,Crumb,Empty,Fnote,Kv,NcTable,NotConnected,Pill,Row,Stack,Table,Timeline,type FormSpec} from "../../dw/dw";
import {allergyText,readingGroups,useEdAllergies,useEdAssessment} from "./ed-file";
import {paperTable,printNurse} from "../../../nursing/NursePrintSheet";
import type {Cell,Section} from "../../../print/print-doc";
import {facilityToday,showDate,showTime} from "../../../../lib/facility-profile";
import {durationText,screenRoute,waitMinutes} from "../../../../lib/dashboards/triage.mjs";
import {detailedPath} from "../../../../lib/app-shell/detailed-view.mjs";
import {isTab,tabsFor,type CaseTab} from "./ed-config";
import {ordersGap,triageStepOf} from "../../../../lib/triage/emergency-record.mjs";
import {NotShown,BEFORE_CALL,DOCTOR_STAGES,TRIAGE_STAGES,WAITING_DOCTOR,inCare,OpenLink,PriorityPill,StagePill,StepLink,Wait,reassessHref,targetOf,useEd,useTrEd} from "./ed-context";
import {rememberCase,useEdForms} from "./EdScreens";
import type {EmText} from "./emergency-text";
import {CareConsentNotice} from "../../../privacy/CareConsentNotice";
import {useCallback,useEffect,useRef,useState} from "react";
import {ageWords} from "../../../../lib/pharmacy/dose-line.mjs";
import {usePriorityRight} from "../../../../lib/triage/priority-names";
import {sexLabel,sexShort} from "../../../../lib/registry/patient-search";
import {readIdentity,saveIdentity,type RegistryDetail} from "./ed-identity";
import {KIND_WORDS,RESULT_WORDS,useResus,useResusCommands,type ResusRecord} from "./ed-resus";
import {isDeath,KIND_WORDS as EV_WORDS,MODE_WORDS,OUTCOME_WORDS,STAGE_WORDS,observationPlan,refusalText,reviewOverdue,useCaseEvents,useEdSettings,useRecordEvent,sendEscalationAlert,toConfirm,ownOutcome,word as evWord} from "./ed-events";
import {useCurrentStaff} from "../../../app-shell/CurrentStaff";
import {staffName,useStaffNames} from "../../../notes/use-staff-names";
import {codeWords} from "../../../encounters/record-data";
import {useMayRead} from "../../../../lib/app-shell/viewer-access";
import type {FormSpec as EdFormSpec} from "../../dw/dw";
import {EmergencyDrawer} from "../../doctor/drawn/PatientActions";
import {PatientTaskLink,patientTaskHref} from "../../../encounters/PatientTaskLink";
import {StoredDocuments} from "../../../document-store/StoredDocuments";
import {signWord} from "../../../triage/QueueTriageRecord";
import {DOSE_SCREEN,NEW_ORDER_SCREEN,ORDER_OPEN_SCREEN,isOpenOrder,useEdOrders} from "./ed-orders";
import {CONSULT_PRESS} from "../../../encounters/consult-press";
import {complaintOf} from "../../../../lib/consultation/triage-rows.mjs";
import {handOffActivePatient} from "../../../../lib/patient-context/active-patient";
import {bedNotAsked,readWards,requestWardBed,raiseCaseEscalation,revisePriority,signDeath} from "./ed-outcome-steps";

export function CaseView({caseId}:{caseId:string}){
 const ed=useEd();const {role,t,L,queue,handovers,queueState,params,go,now,nameOf,labelOf}=ed;const tr=useTrEd();const f=useEdForms();
 const row=queue.find(r=>r.caseId===caseId)??handovers.find(r=>r.caseId===caseId);
 useEffect(()=>{if(row)rememberCase(row.caseId,row.patientId);},[row]);
 const resus=useResus(row?.caseId??null);
 const refusal=useCallback((code:string)=>LOST_CODE.test(code)?tr(answerLostText("en"),answerLostText("fr")):code==="already_running"?tr("A resuscitation is already running for this patient.","Une réanimation est déjà en cours pour ce patient.")
  :code==="not_running"?tr("No resuscitation is running for this patient.","Aucune réanimation n’est en cours pour ce patient.")
  :code==="not_found"||code==="permission_denied"?tr("You cannot record this for this patient.","Vous ne pouvez pas enregistrer cela pour ce patient.")
  :code==="invalid_request"?tr("Check the form and try again.","Vérifiez le formulaire et réessayez.")
  :tr("Not saved: the service could not be reached. Try again; nothing will be recorded twice.","Non enregistré : le service est injoignable. Réessayez ; rien ne sera enregistré deux fois."),[tr]);
 const onSaved=useCallback((r:ResusRecord)=>resus.setRec(r),[resus]);
 const cmd=useResusCommands(row?.caseId??"",row?.patientId??"",onSaved,refusal);
 // V710 case events: the current stage, bed and outcome (board) and every recorded step (history), with the drawn forms that record them.
 const [idv,setIdv]=useState<RegistryDetail|"denied"|"unavailable"|undefined>(undefined);const [idTick,setIdTick]=useState(0);
 useEffect(()=>{if(!row?.patientId)return;let live=true;void readIdentity(row.patientId).then(v=>{if(live)setIdv(v);});return()=>{live=false;};},[row?.patientId,idTick]);
 // Read-through (round 3): the triage case as saved (complaint, readings) and the allergy record, for the summary, the triage tab and the printouts.
 const ords=useEdOrders(row?.patientId??null);
 const [eaOpen,setEaOpen]=useState(false),[eaMsg,setEaMsg]=useState("");
 const asmt=useEdAssessment(row?.patientId??null,row?.caseId??null,idTick);const alg=useEdAllergies(row?.patientId??null);
 const router=useRouter();const names=useStaffNames(),mayTriage=useMayRead("triageEntry");
 const board=ed.board;const events=useCaseEvents(row?.caseId??null);const setts=useEdSettings(!!row);const record=useRecordEvent();const me=useCurrentStaff();
 const state=row?ed.states.get(row.caseId):undefined;
 // Confirming is offered to the doctor and the director, never to the person whose own outcome waits for somebody else.
 const mine=toConfirm(state)&&ownOutcome(state,setts.value,me),mayConfirm=(role==="doctor"||role==="director")&&toConfirm(state)&&!mine;
 // What happened to a step that reaches another service (bed request, priority), said on the file; the wards for "To"; steps already recorded.
 const [notice,setNotice]=useState("");const [bedAsk,setBedAsk]=useState<{ward:string;note:string}|null>(null);const [wards,setWards]=useState<[string,string][]|null>(null);const recorded=useRef(new Set<string>());
 const admitted=state?.outcome==="ADMITTED";
 useEffect(()=>{if(!admitted)return;let live=true;void readWards().catch(()=>[]).then(w=>{if(live)setWards(w);});return()=>{live=false;};},[admitted]);
 useEffect(()=>{setNotice("");setBedAsk(null);},[caseId]);
 const evs=events.value&&typeof events.value==="object"?events.value.events:null;
 const companion=events.value&&typeof events.value==="object"?events.value.companion??null:null;
 // The bed request can fail after the handover is saved. The service is asked, so the button is there after a reload and for a colleague too.
 const lastStep=admitted?[...(evs??[])].reverse().find(e=>["OUTCOME","HANDOVER_SENT","HANDOVER_ACCEPTED"].includes(e.kind)):undefined;
 const bedOf=lastStep?.kind==="HANDOVER_SENT"?lastStep:undefined;
 useEffect(()=>{
  if(!bedOf)return;let live=true;
  void bedNotAsked(bedOf.patientId).then(no=>{if(live&&no)setBedAsk(b=>b?.ward?b:{ward:wards?.find(w=>w[1]===bedOf.party)?.[0]??"",note:bedOf.note??""});});
  return()=>{live=false;};
 },[bedOf?.eventId,wards]);
 // Beds, wards and priorities can be read after a form was opened: the open form then gets them, and what was typed stays.
 const late=useRef<(()=>void)|null>(null);late.current=null;
 useEffect(()=>{late.current?.();},[setts.value,wards,ed.labels]);
 const mayLevels=usePriorityRight()!==false;// without it no priority can be chosen, so a second opinion is not offered
 const tabs=tabsFor(role);
 const asked=params.get("tab");
 const tab:CaseTab=isTab(asked)&&tabs.some(x=>x.id===asked)?asked:"summary";
 const back=()=>go("patients",{case:null,patient:null,tab:null,key:null});
 if(!row){
  // The patients after triage come in further lists: until all of them were read, nobody is said to have left.
  const list=ed.loaded.queue,loading=!!list?.waiting,partly=!loading&&(!!list?.more||!!list?.failed);
  return <>
   <Crumb items={[{label:t.v_patients,go:back}]} current={caseId.slice(0,8)}/>
   {queueState?<StateMessage {...queueState}/>:loading?<StateMessage kind="loading" message={t.loading} lang={L}/>:<Card title={t.v_patients} id="cs-gone"><Empty>{partly
    ?tr("The list of patients could not be read completely. This patient may still be here.","La liste des patients n’a pas pu être lue en entier. Ce patient est peut-être encore ici."):tr("This patient is not in the triage queue now.","Ce patient n’est plus dans la file de triage.")}</Empty><Row>{partly&&<Btn primary icon={RefreshCw} label={tr("Read again","Relire")} onClick={ed.reload}/>}<Btn icon={ArrowLeft} label={t.v_patients} onClick={back}/></Row></Card>}</>;
 }
 const name=nameOf(row.patientId);
 const label=labelOf(row);
 const initials=name.startsWith(t.nameUnknown)?"?":name.split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase();
 const setTab=(id:CaseTab)=>go("patients",{case:row.caseId,patient:row.patientId,tab:id==="summary"?null:id,key:null});
 const rec=typeof resus.rec==="object"&&resus.rec!==null?resus.rec:null;
 const staff=(id:string)=>staffName(names,id,L);
 const inTriage=BEFORE_CALL.has(row.stage)||row.stage==="CALLED";
 // The triage step still to do, until the assessment is signed; after that the patient can be reassessed.
 const triageOpen=triageStepOf(row)!==null;
 const wait=durationText(waitMinutes(row.arrivedAt,now),L);
 const stageWord=t[("st"+row.stage) as keyof EmText] as string;
 const nc=(why:string)=><NotShown why={why}/>;
 const fr=L==="fr";
 // Refused and not read are said apart.
 const evWhy=events.value==="denied"||events.value!=="unavailable"&&board.value==="denied"?tr("Your job may not read the steps of this patient.","Votre poste ne permet pas de lire les étapes de ce patient."):t.unavailable;
 const evDown=events.value==="denied"||events.value==="unavailable"||board.value==="denied"||board.value==="unavailable";
 const runEv=(kind:Parameters<typeof record>[2],code:(v:Record<string,string>)=>string|null,note:(v:Record<string,string>)=>string|null):NonNullable<EdFormSpec["run"]>=>async v=>{
  const e=await record(row.caseId,row.patientId,kind,code(v),note(v));if(e)return refusalText(e,fr);};
 const reviewMinutes=setts.value&&typeof setts.value==="object"?setts.value.observationReviewMinutes??60:60;
 const bedOpts:[string,string][]=setts.value&&typeof setts.value==="object"?setts.value.observationBeds.map(b=>[b,b] as [string,string]):[];
 const bedsState=setts.value===undefined?"reading" as const:typeof setts.value==="object"?"read" as const:"unread" as const;
 const minutes=(v?:string)=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>=1&&n<=1440?n:reviewMinutes;};
 const runs={
  bedChange:async(v:Record<string,string>)=>{
   if(state?.stage!=="OBSERVATION"){const e=await record(row.caseId,row.patientId,"STAGE","OBSERVATION",null);if(e)return refusalText(e,fr);}
   // The next review is stored as a time, so the bed tile, this file and My work show when it is overdue.
   const e=await record(row.caseId,row.patientId,"OBS_BED",v.bed||null,(v.plan??"").trim().slice(0,2000)||null,{dueMinutes:minutes(v.mins)});if(e)return refusalText(e,fr);},
  backToTreatment:runEv("STAGE",()=>"TREATMENT",v=>(v.why??"").trim()||null),
  obsReview:async(v:Record<string,string>)=>{const e=await record(row.caseId,row.patientId,"OBS_REVIEW",null,(v.note??"").trim().slice(0,2000)||null,{dueMinutes:minutes(v.mins)});if(e)return refusalText(e,fr);},
  careNote:runEv("CARE_NOTE",()=>null,v=>(v.note??"").trim().slice(0,2000)||null),
  escalate:async(v:Record<string,string>)=>{
   const to=v.to==="charge"?"CHARGE":v.to==="doctor"?"DOCTOR":null;const why=(v.why??"").trim().slice(0,2000);
   const e=await record(row.caseId,row.patientId,"ESCALATION",to,why||null);if(e)return refusalText(e,fr);
   // The triage case is marked too: the doctor's queue then shows the patient as an emergency, first in line.
   const marked=await raiseCaseEscalation(row.patientId,row.caseId,why||tr("Emergency escalation","Signalement urgences"));ed.reload();
   const told=to?await sendEscalationAlert(to,tr("Emergency escalation","Signalement urgences")+" · "+label,name+" · "+why,L):"told";
   // The escalation is on the file by now; only a delivered message counts as told, otherwise the person must be called.
   if(told!=="told")setNotice(told==="unsure"?tr("Escalation recorded. The alert is not confirmed as received: call them now.","Signalement enregistré. Rien ne confirme que l’alerte a été reçue : appelez maintenant."):tr("Escalation recorded, but the alert reached nobody: call them now.","Signalement enregistré, mais l’alerte n’a atteint personne : appelez maintenant."));
   else if(marked==="lost")setNotice(tr("The alert was sent, but it is not confirmed that the place in the doctor’s queue changed: tell the doctor.","L’alerte est partie, mais rien ne confirme que la place dans la file du médecin a changé : prévenez le médecin."));},
  // The second opinion becomes the priority in force: it is revised on the triage case, which every queue reads, and kept on the file with its reason.
  second:async(v:Record<string,string>)=>{
   const why=(v.why??"").trim().slice(0,2000),key=row.caseId+"|"+v.priority+"|"+why;
   const changed=await revisePriority(row.patientId,row.caseId,row.priorityCode,v.priority??"",why);
   if(changed==="lost")return answerLostText(L);
   if(changed==="failed")return tr("Not saved: the triage service did not answer or the case changed. Try again.","Non enregistré : le service de triage n’a pas répondu ou le dossier a changé. Réessayez.");
   if(!recorded.current.has(key)){const e=await record(row.caseId,row.patientId,"SECOND_OPINION",v.priority||null,why||null);if(e)return refusalText(e,fr);recorded.current.add(key);}
   if(changed==="kept"&&row.stage!=="HANDED_OVER")setNotice(tr("The opinion is on the file, but the priority in the lists did not change: your job may not change it, or no priority was set yet.","L’avis est au dossier, mais la priorité des listes n’a pas changé : votre poste ne le permet pas, ou aucune priorité n’était fixée."));
   ed.reload();},
  identity:async(v:Record<string,string>)=>{
   const sex=v.sex==="MALE"?"male":v.sex==="FEMALE"?"female":undefined;const age=(v.age??"").trim()?Number(v.age):undefined;
   // The registry keeps no age beside a date of birth: said, instead of closing the form as if the age were saved.
   if(age!==undefined&&idd?.dateOfBirth)return tr("The date of birth is recorded, so the age comes from it. Empty the age here and correct the date of birth under More details.","La date de naissance est enregistrée : l’âge en découle. Videz l’âge ici et corrigez la date de naissance dans Autres renseignements.");
   const e=await saveIdentity(row.patientId,{legalName:(v.name??"").trim()||undefined,administrativeSex:sex,estimatedAgeYears:age});
   if(e&&e!=="nothing")return idRefusal(e);setIdTick(n=>n+1);},
  more:async(v:Record<string,string>)=>{
   const lang=v.language==="English"?"en":v.language==="Français"?"fr":undefined;
   if(v.language==="Other")return tr("The registration keeps French or English only: choose one, or leave the language empty.","L’enregistrement ne conserve que le français ou l’anglais : choisissez l’un des deux, ou laissez la langue vide.");
   const e=await saveIdentity(row.patientId,{dateOfBirth:(v.born??"").trim()||undefined,language:lang});
   if(e&&e!=="nothing")return idRefusal(e);setIdTick(n=>n+1);},
  // The history can be read later than the board: the outcome the board shows on this page is then the one confirmed, never "no outcome".
  outcomeConfirm:async()=>{const code=[...(evs??[])].reverse().find(e=>e.kind==="OUTCOME")?.code??state?.outcome;if(!code)return refusalText("no_outcome",fr);
   const e=await record(row.caseId,row.patientId,"OUTCOME_CONFIRMED",code,null);if(e)return refusalText(e,fr);},
  handoverSend:async(v:Record<string,string>)=>{
   const to=v.ward?wards?.find(w=>w[0]===v.ward)?.[1]??"":(v.to??"").trim();const note=(v.note??"").trim();
   const e=await record(row.caseId,row.patientId,"HANDOVER_SENT",null,note.slice(0,2000)||null,{party:to.slice(0,160)});if(e)return refusalText(e,fr);
   // An admission also asks the admissions desk for a bed; the handover itself is saved either way.
   if(admitted){const why=await requestWardBed(row.patientId,v.ward??"",note||tr("Admission from the emergency department","Hospitalisation depuis les urgences"),tr,L);
    setNotice(why?tr("Handover saved. ","Transmission enregistrée. ")+why:tr("Handover sent and bed requested.","Transmission envoyée et lit demandé."));setBedAsk(why?{ward:v.ward??"",note}:null);}},
  handoverAccept:async(v:Record<string,string>)=>{const e=await record(row.caseId,row.patientId,"HANDOVER_ACCEPTED",null,null,{party:(v.name??"").trim().slice(0,160)});if(e)return refusalText(e,fr);},
  signDeath:async(v:Record<string,string>)=>{const e=await signDeath(row.patientId,v,tr,L);if(e)return e;setNotice(tr("Death confirmation signed. The mortuary sees the body in its list.","Constat de décès signé. La morgue voit le corps dans sa liste."));},
  mortuarySend:async(v:Record<string,string>)=>{const e=await record(row.caseId,row.patientId,"MORTUARY_SENT",null,(v.belongings??"").trim().slice(0,2000)||null,{party:(v.receiver??"").trim().slice(0,160),sealNumber:(v.seal??"").trim().slice(0,60)});if(e)return refusalText(e,fr);},
  policeCase:async(v:Record<string,string>)=>{
   const ref=(v.ref??"").trim();
   if(ref&&!/^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$/.test(ref))return tr("The reference has letters, digits, spaces and . / - only, 40 at most.","La référence ne contient que des lettres sans accent, des chiffres, des espaces et . / -, 40 au plus.");
   const e=await record(row.caseId,row.patientId,"POLICE_CASE",ref||null,[(v.what??"").trim(),(v.note??"").trim()].filter(Boolean).join(" · ").slice(0,2000)||null);if(e)return refusalText(e,fr);},
  outcomeDecide:runEv("OUTCOME",v=>v.kind||null,v=>[(v.destination??"").trim(),(v.summary??"").trim()].filter(Boolean).join(" · ").slice(0,2000)||null),
  // The patient left while waiting. Where the hospital lets one person record and confirm, both steps are done; otherwise somebody else confirms.
  leftUnseen:async(v:Record<string,string>)=>{
   const e=await record(row.caseId,row.patientId,"OUTCOME","LEFT_UNSEEN",(v.how??"").trim().slice(0,2000)||null);if(e)return refusalText(e,fr);
   const alone=!!setts.value&&typeof setts.value==="object"&&setts.value.outcomeSecondPerson===false;
   // The departure is saved by now: a confirmation that fails is said on the file, never sent back to the form as "not saved".
   const c=alone?await record(row.caseId,row.patientId,"OUTCOME_CONFIRMED","LEFT_UNSEEN",null):"waits";
   setNotice(c?tr("Departure recorded. It leaves the lists once the outcome is confirmed.","Départ enregistré. Le patient quitte les listes une fois l’issue confirmée."):tr("Departure recorded. The file is closed.","Départ enregistré. Le dossier est clos."));},
 };
 const idRefusal=(e:"stale"|"forbidden"|"unavailable")=>e==="stale"?tr("The record changed meanwhile. Open it again.","Le dossier a changé entre-temps. Rouvrez-le."):e==="forbidden"?tr("Your role may not change this record.","Votre rôle ne peut pas modifier ce dossier."):tr("The registry could not be reached. Try again.","Le registre est injoignable. Réessayez.");
 const idd=idv&&typeof idv==="object"?idv:null;
 // The header says what the registration says; while it is read, or when this job may not read it, it never claims "not recorded".
 const unreadId=idv===undefined?t.loading:tr("sex and age not read","sexe et âge non lus");
 // Months for a baby, "about" for an estimate: the words of the pharmacy and the ward papers.
 const age=ageWords(idd?.dateOfBirth,facilityToday(),idd?.estimatedAgeYears,L),born=idd?.dateOfBirth?showDate(idd.dateOfBirth,L,"UTC"):"";
 const sexWord=!idd?unreadId:sexShort(idd.administrativeSex,L)||tr("Sex not recorded","Sexe non renseigné");
 const ageWord=!idd?"—":age||tr("age unknown","âge inconnu");
 const asr=asmt&&typeof asmt==="object"?asmt:null,concern=complaintOf(asr);
 const groups=asr?readingGroups(asr):[];
 const readLine=(items:{code:string;value:string;unit:string}[])=>items.map(o=>signWord(o.code,fr)+" "+o.value+(o.unit?" "+o.unit:"")).join(" · ");
 const asWhy=asmt==="denied"?tr("Your role may not read the triage record of this patient.","Votre rôle ne peut pas lire le dossier de triage de ce patient."):asmt==="unavailable"?t.unavailable:null;
 const allergies=allergyText(alg,L==="fr");
 const kindWord=(k:"rx"|"lab"|"img")=>k==="rx"?tr("Medicine","Médicament"):k==="lab"?tr("Laboratory","Laboratoire"):tr("Imaging","Imagerie");
 const ordList=ords?.rows??[];const openOrds=ordList.filter(isOpenOrder);
 const ordGap=ordersGap(ords,L);
 // "None" is said only when every kind was read; on paper the reason is printed in its place.
 const ordNote=ordGap&&<NotConnected title={ordGap.title} why={ordGap.why}/>;const ordUnread=ordGap?ordGap.title+". "+ordGap.why:ords===null?t.loading:"—";
 const ordStatus=(st:string)=>st?codeWords(st,L):"—";
 const NO={
  record:tr("No service stores the emergency file yet (identity details, orders, care notes, outcome). Only the triage queue is connected.","Aucun service ne conserve encore le dossier d’urgence (identité, prescriptions, notes, issue). Seule la file de triage est reliée."),
  readings:tr("The readings of the triage assessments are not shown here: open the triage screens of this patient.","Les mesures des évaluations de triage ne sont pas affichées ici : ouvrez les écrans de triage de ce patient."),
  resus:resus.rec==="denied"?tr("Your job may not read the resuscitation record of this patient.","Votre poste ne permet pas de lire la feuille de réanimation de ce patient."):tr("The resuscitation record could not be read. This does not mean there was none.","La feuille de réanimation n’a pas pu être lue. Cela ne signifie pas qu’il n’y en a pas eu."),obs:evWhy,out:evWhy,
 };

 /* ---------- documents (letterhead, then the known facts only) ---------- */
 // The priority is the one in force now: it stands beside the newest readings only, and the complaint beside those of the arrival.
 const priorityNow=row.emergency&&!row.priorityCode?t.emergencyWord:ed.priorityName(row.priorityCode)??t.notTriaged;
 const facts=():[string,string][]=>[[tr("Name","Nom"),name],[tr("Patient number","N° du patient"),patientNumber(row.patientId)||"—"],[tr("Queue number","Numéro de passage"),label],[tr("Arrived","Arrivée"),showTime(row.arrivedAt)],[tr("Priority","Priorité"),priorityNow],[tr("Where","Situation"),stageWord+(row.consultationPoint?" · "+row.consultationPoint:"")]];
 // A paper is made only once the triage record and the allergies were answered: before, it would show dashes for readings that exist, and "Reading
 // allergies" would be printed. A read that failed is said on the paper, in the place of what is missing.
 const paperWait=role!=="clerk"&&(asmt===undefined||alg===undefined)?tr("Reading the triage record and the allergies…","Lecture du triage et des allergies…"):undefined;
 const bandWait=paperWait??(alg===undefined||idv===undefined?t.loading:undefined);
 const requestsWait=paperWait??(ords===null?t.loading:undefined);
 const concernOnPaper=concern??asWhy;
 /** The paper of one patient: who it is, what this paper is about, then what brought the patient, the allergies and the last readings. */
 const sheet=(title:string,extra:Section[]=[],signs?:string)=>printNurse({title,subject:facts(),signs:signs?[{label:signs}]:undefined,sections:[...extra,{type:"facts",columns:1,rows:[[tr("Concern","Motif"),concernOnPaper],[tr("Allergies","Allergies"),allergies],
  ...(groups[0]?[[tr("Latest readings","Dernières constantes")+" ("+showTime(groups[0].takenAt)+")",readLine(groups[0].items)] as [string,string]]:asWhy?[[tr("Latest readings","Dernières constantes"),asWhy] as [string,string]]:[])]}]},L);
 type Paper={id:string;label:string;run:()=>void;/** Why it cannot be made yet. */wait?:string};
 const docs:Paper[]=role==="clerk"?[]:[
  {id:"record",wait:requestsWait,label:tr("Emergency record","Dossier d’urgence"),run:()=>sheet(tr("Emergency record","Dossier d’urgence"),[{type:"notes",title:tr("Open orders","Prescriptions en cours"),items:openOrds.length?openOrds.map(o=>kindWord(o.kind)+" "+(o.what??"—")):[ordUnread]}])},
  {id:"sheet",wait:paperWait,label:tr("Triage sheet","Feuille de tri"),run:()=>sheet(tr("Triage sheet","Feuille de tri"),[paperTable([tr("Time","Heure"),tr("Priority","Priorité"),tr("Complaint","Plainte"),tr("Readings","Constantes"),tr("By","Par")],
   groups.length?groups.map((g,i)=>[showTime(g.takenAt),i===0?priorityNow:null,i===groups.length-1?concern:null,readLine(g.items),null]):[[null,priorityNow,concernOnPaper,asWhy,null]])])},
 ];
 const slip:Paper={id:"slip",wait:paperWait,label:tr("Arrival slip","Fiche d’arrivée"),run:()=>sheet(tr("Arrival slip","Fiche d’arrivée"))};
 const more:Paper[]=role==="clerk"?[]:[
  {id:"band",wait:bandWait,label:tr("Wristband","Bracelet"),run:()=>printNurse({kind:"receipt",paper:"80mm",title:tr("Wristband","Bracelet"),subject:[[tr("Name","Nom"),{text:name,strong:true}],...(patientNumber(row.patientId)?[[tr("Patient number","N° du patient"),{text:patientNumber(row.patientId),strong:true}] as [string,Cell]]:[])],
   sections:[{type:"facts",rows:[[tr("Queue number","Numéro de passage"),label],[tr("Arrived","Arrivée"),showTime(row.arrivedAt)],[tr("Allergies","Allergies"),allergies],[tr("Age","Âge"),age||(idd?null:tr("not read","non lu"))],...(born?[[tr("Date of birth","Date de naissance"),born] as [string,Cell]]:[])]}]},L)},
  {id:"requests",wait:requestsWait,label:tr("Laboratory, imaging and medicine requests","Demandes d’examens et ordonnance"),run:()=>sheet(tr("Requests and prescription","Demandes et ordonnance"),[paperTable([tr("Kind","Type"),tr("Order","Prescription"),tr("Ordered","Prescrit le")],openOrds.map(o=>[kindWord(o.kind),o.what,o.at?showTime(o.at):null])),...(openOrds.length?[]:[{type:"notes" as const,items:[ordUnread]}])])},
 ];

 /* ---------- next action ---------- */
 /** The step is recorded before the doctor's screen takes the case off the triage queue: the patient then stays in every emergency list as "In
  *  treatment". Care is never held up by it, so the doctor's screen opens whatever the answer. */
 const startTreatment=async()=>{
  const why=!state?.stage&&!state?.outcome?await record(row.caseId,row.patientId,"STAGE","TREATMENT",null):null;
  // No priority yet: the hand-over screen cannot take the patient, so treatment starts and goes on in this record. A refusal is said here.
  if(!DOCTOR_STAGES.has(row.stage)){setNotice(why?refusalText(why,fr):tr("Treatment started.","Soins commencés."));return;}
  // The consultation opens ready to write for this patient, as "Consult" on any row does: no list to find the patient in again.
  handOffActivePatient({patient:row.patientId,encounter:"",triageCase:null,target:"M05-S01"});router.push(patientTaskHref("M05-S01",CONSULT_PRESS)??targetOf(row));
 };
 const clinical=role==="nurse"||role==="doctor"||role==="charge";
 const bedForm=()=>({run:{bedChange:runs.bedChange},beds:bedOpts,bedsState,reviewMinutes}),handForm=()=>({run:{handoverSend:runs.handoverSend},toWard:admitted,wards}),secondForm=()=>({run:{second:runs.second},levelsState:ed.labels===undefined?"reading" as const:ed.labels===null?"unread" as const:"none" as const});
 late.current=()=>{f.refresh("bedChange",bedForm());f.refresh("handoverSend",handForm());f.refresh("second",secondForm());};
 const doneBtn=(id:Parameters<typeof f.open>[0],icon:LucideIcon,lab:string,primary?:boolean)=><Btn key={id} icon={icon} label={lab} primary={primary} onClick={()=>f.open(id,id==="timedEntry"?{run:{timedEntry:cmd.entry}}:id==="resusEnd"?{run:{resusEnd:cmd.end}}
  :id==="obsReview"?{run:{obsReview:runs.obsReview},reviewMinutes}:id==="outcomeDecide"?{run:{outcomeDecide:runs.outcomeDecide}}:id==="careNote"?{run:{careNote:runs.careNote}}:id==="identity"?{run:{identity:runs.identity}}:id==="more"?{run:{more:runs.more}}:id==="outcomeConfirm"&&state?.outcome?{run:{outcomeConfirm:runs.outcomeConfirm}}:{})}/>;
 const actions:React.ReactNode[]=[];
 if(triageOpen&&(role==="triage"||role==="nurse"||role==="charge"))actions.push(<StepLink key="tri" r={row}/>);
 // After an outcome the service takes no other step of care (only papers, a police case and the hand-off): those buttons are not offered.
 const open=!state?.outcome,starts=role==="doctor"&&(DOCTOR_STAGES.has(row.stage)||WAITING_DOCTOR.has(row.stage)&&!state?.stage&&!state?.outcome)&&open;
 if(mayConfirm)actions.push(doneBtn("outcomeConfirm",Check,tr("Confirm outcome","Confirmer l’issue"),true));
 if(starts)actions.push(<Btn key="start" primary icon={Stethoscope} label={tr("Start treatment","Commencer les soins")} onClick={()=>void startTreatment()}/>);
 if(!triageOpen&&(role==="triage"||clinical))actions.push(<OpenLink key="re" icon={RefreshCw} href={reassessHref(row)} patientId={row.patientId} label={tr("Reassess","Réévaluer")}/>);// One press opens the repeat triage form itself.
 if(role==="doctor"&&open&&(state?.stage||inCare(row,state)))actions.push(doneBtn("outcomeDecide",DoorOpen,tr("Decide outcome","Décider l’issue"),!starts));
 if(open&&mayLevels&&(role==="triage"||role==="doctor"||role==="charge"))actions.push(<Btn key="2nd" icon={Users} label={tr("Second opinion on priority","Second avis sur la priorité")} onClick={()=>f.open("second",secondForm())}/>);
 if(clinical&&!rec?.running&&!isDeath(state?.outcome))actions.push(<Btn key="rs" icon={HeartPulse} label={tr("Start resuscitation","Réanimation")} onClick={()=>f.open("resusStart",{run:{resusStart:cmd.start}})}/>);
 if(clinical&&open)actions.push(<Btn key="cb" icon={BedDouble} label={state?.stage==="OBSERVATION"?tr("Change bed","Changer de lit"):tr("Move to observation","Mettre en observation")} onClick={()=>{if(bedsState==="unread")setts.reload();f.open("bedChange",bedForm());}}/>,/* Only from an observation bed is there a treatment to go back to. */state?.stage==="OBSERVATION"&&<Btn key="bt" icon={ArrowLeft} label={tr("Back to treatment","Retour en soins")} onClick={()=>f.open("backToTreatment",{run:{backToTreatment:runs.backToTreatment}})}/>);
 if(open&&(role==="nurse"||role==="triage"||role==="charge"))actions.push(<Btn key="es" icon={ArrowUpCircle} label={tr("Escalate","Signaler")} onClick={()=>f.open("escalate",{run:{escalate:runs.escalate}})}/>);
 // Only while the patient still waits: nobody has begun the care, no resuscitation runs, and the triage has a file to close.
 if(mayTriage&&!rec?.running&&(clinical||role==="triage")&&open&&!state?.stage&&!inCare(row,state)&&!ed.arrivals.has(row.caseId)&&(TRIAGE_STAGES.has(row.stage)||WAITING_DOCTOR.has(row.stage)))actions.push(<Btn key="left" icon={UserX} label={tr("Left without being seen","Parti sans être vu")} onClick={()=>f.open("leftUnseen",{run:{leftUnseen:runs.leftUnseen}})}/>);
 const next=actions.length?<Row>{actions}</Row>:<Fnote>{tr("No action for your job now.","Aucune action pour votre poste.")}</Fnote>;

 /** The code of a step in words: who was told, which outcome was confirmed, which priority was advised. */
 const codeSaid=(e:{kind:string;code:string|null})=>e.kind==="ESCALATION"?(e.code==="DOCTOR"?tr("Emergency doctor","Médecin urgentiste"):tr("Charge nurse","Infirmière-cheffe")):e.kind==="OUTCOME_CONFIRMED"?evWord(OUTCOME_WORDS,e.code,fr):e.kind==="SECOND_OPINION"?ed.priorityName(e.code)??e.code??"":e.code??"";
 const reviews=(evs??[]).filter(e=>e.kind==="OBS_REVIEW");
 const overdue=reviewOverdue(state,now);
 // The hand-off of the outcome in force (a corrected outcome starts again).
 const outcomeEv=[...(evs??[])].reverse().find(e=>e.kind==="OUTCOME");
 const after=(kind:string)=>[...(evs??[])].reverse().find(e=>e.kind===kind&&!!outcomeEv&&e.recordedAt>=outcomeEv.recordedAt);
 const sent=after("HANDOVER_SENT"),accepted=after("HANDOVER_ACCEPTED"),mortuary=after("MORTUARY_SENT");
 const leaves=state?.outcome==="ADMITTED"||state?.outcome==="TRANSFERRED";
 const mayHand=clinical||role==="director";
 const policeEv=(evs??[]).filter(e=>e.kind==="POLICE_CASE");
 const docsEv=(evs??[]).filter(e=>e.kind==="DOCUMENT");
 // Drawn papers of the end of the visit: the paper of a confirmed outcome, and the belongings handed over with a body. A death is confirmed by its own
 // signed record, so no unsigned death paper is offered here.
 if(role!=="clerk"&&state?.outcome&&state.outcomeConfirmedAt&&outcomeEv&&outcomeEv.code===state.outcome&&!isDeath(state.outcome)){
  const kind=state.outcome,title=kind==="TRANSFERRED"?tr("Transfer letter","Lettre de transfert"):kind==="ADMITTED"?tr("Admission summary","Résumé d’admission"):kind==="LEFT_AGAINST_ADVICE"?tr("Left against advice form","Décharge contre avis"):kind==="DISCHARGED"?tr("Discharge summary","Résumé de sortie"):tr("Departure record","Fiche de départ");
  const lines:[string,string][]=[[tr("Outcome","Issue"),evWord(OUTCOME_WORDS,kind,fr)],[tr("Destination and summary","Destination et résumé"),outcomeEv.note??"—"],[tr("Decided by","Décidée par"),staff(outcomeEv.recordedBy)+" · "+showTime(outcomeEv.recordedAt)],[tr("Confirmed by","Confirmée par"),(state.outcomeConfirmedBy?staff(state.outcomeConfirmedBy)+" · ":"")+showTime(state.outcomeConfirmedAt)]];
  more.unshift({id:"outcome",wait:paperWait,label:title,run:()=>sheet(title,[{type:"facts",columns:1,rows:lines}],kind==="LEFT_AGAINST_ADVICE"?tr("Patient or witness","Patient ou témoin"):undefined)});
 }
 if(role!=="clerk"&&mortuary)more.push({id:"belongings",wait:paperWait,label:tr("Belongings and custody form","Fiche des effets"),run:()=>sheet(tr("Belongings and custody","Fiche des effets"),[{type:"facts",columns:1,rows:[[tr("Sent","Envoyé"),showTime(mortuary.recordedAt)+" · "+staff(mortuary.recordedBy)],[tr("Seal number","Numéro de scellé"),mortuary.sealNumber??"—"],[tr("Belongings","Effets"),mortuary.note??"—"],[tr("Received by","Reçu par"),mortuary.party??"—"]]}],tr("Received by","Reçu par"))});
 const word=(w:Record<string,[string,string]>,k:string|null)=>k&&w[k]?w[k][L==="fr"?1:0]:k??"—";
 const content:Record<CaseTab,React.ReactNode>={
  summary:<div className="home2"><div>
    {/* Consent still to be collected after the emergency: said, and recorded, where the nurse works. */}
    <CareConsentNotice patientId={row.patientId} lang={L} source="EMERGENCY"/>
    <Card title={tr("Next action","Action suivante")} id="cs-next">{next}</Card>
    <Card title={tr("Summary","Résumé")} id="cs-sum"><Kv rows={[[tr("Concern","Motif"),concern??"—"],[tr("Arrived","Arrivée"),showTime(row.arrivedAt)],[tr("Waiting","Attente"),<Wait key="w" r={row}/>],[tr("Doctor","Médecin"),state?.stage||state?.outcome?tr("Has the patient","A pris le patient"):tr("Not yet","Pas encore")],[tr("Where","Situation"),stageWord+(row.consultationPoint?" · "+row.consultationPoint:"")]]}/>
     {asWhy&&nc(asWhy)}</Card></div>
   <div>{role!=="clerk"&&<><Card title={tr("Latest readings","Dernières constantes")} id="cs-read">{groups.length?<Kv rows={[[tr("Taken","Prises"),showTime(groups[0].takenAt)],...groups[0].items.map(o=>[signWord(o.code,fr),o.value+(o.unit?" "+o.unit:"")] as [string,string])]}/>:!asWhy&&<Empty>{asmt===undefined?t.loading:tr("Not yet triaged.","Pas encore trié.")}</Empty>}{asWhy&&nc(asWhy)}</Card>
    <Card title={tr("Open orders","Prescriptions en cours")} id="cs-ord">{ords===null?<Empty>{t.loading}</Empty>:openOrds.length?<Kv rows={openOrds.slice(0,6).map(o=>[kindWord(o.kind),(o.what??"—")+" · "+ordStatus(o.status)] as [string,string])}/>:!ordGap&&<Empty>{tr("None.","Aucune.")}</Empty>}{ordNote}</Card></>}</div></div>,
  identity:<Stack>
   <Card title={tr("Identity","Identité")} id="cs-id" extra={<Row>{doneBtn("identity",Pencil,tr("Edit","Modifier"))}{(role==="clerk"||role==="charge")&&<Btn primary icon={Link2} label={tr("Link to existing record","Rattacher à un dossier")} href={detailedPath("M01-S05")}/>}{/* Only for the jobs that may open that page. */}</Row>}>
    <Kv rows={[[tr("Name","Nom"),idd?.legalName||name],[tr("Sex","Sexe"),idd?sexLabel(idd.administrativeSex,L):idv===undefined?t.loading:"—"],[tr("Age","Âge"),age||"—"],...(born?[[tr("Date of birth","Date de naissance"),born] as [string,string]]:[]),[tr("Record","Dossier"),patientNumber(row.patientId)||"—"],[tr("Queue number","Numéro de passage"),label],[tr("Came with","Accompagné par"),companion?[companion.name,companion.relationship,companion.phone].filter(Boolean).join(" · "):"—"],[tr("Allergies","Allergies"),allergies],[tr("Arrival mode","Mode d’arrivée"),evWord(MODE_WORDS,state?.arrivalMode??row.arrivalChannel,fr)]]}/>
    {/* These are kept on records of their own; a link this job may not open is not shown. */}
    <Row><PatientTaskLink screen="M01-S03" patient={row.patientId} className="button-secondary b"><Users aria-hidden="true"/><span>{tr("Telephone and next of kin","Téléphone et proche")}</span></PatientTaskLink>
     <PatientTaskLink screen="M07-S02" patient={row.patientId} className="button-secondary b"><TriangleAlert aria-hidden="true"/><span>{tr("Allergy record","Dossier des allergies")}</span></PatientTaskLink></Row>
    {idv==="denied"||idv==="unavailable"?nc(idv==="denied"?tr("Your role may not read the registry record.","Votre rôle ne peut pas lire le dossier du registre."):t.unavailable):null}</Card>
   <Card title={tr("More details","Autres renseignements")} id="cs-more" extra={doneBtn("more",Pencil,tr("Edit","Modifier"))}><Kv rows={[[tr("Date of birth","Date de naissance"),born||"—"],[tr("Language","Langue"),idd?.language==="en"?"English":idd?.language==="fr"?"Français":"—"],[tr("Nurse","Infirmier"),"—"]]}/></Card>
   <Card title={tr("Restricted earlier record","Dossier antérieur restreint")} id="cs-res" extra={role==="doctor"||role==="nurse"||role==="charge"?<Btn icon={LockOpen} label={tr("Emergency access","Accès d’urgence")} onClick={()=>{setEaMsg("");setEaOpen(true);}}/>:undefined}>
    <Fnote>{tr("Only in an emergency. Every use is written down and reviewed.","Seulement en urgence. Chaque accès est noté et revu.")}</Fnote>{eaMsg&&<p role="status">{eaMsg}</p>}
    {eaOpen&&<EmergencyDrawer lang={L} patients={[{id:row.patientId,name}]} onClose={()=>setEaOpen(false)} onDone={setEaMsg}/>}</Card></Stack>,
  triage:<Card title={tr("Assessments","Évaluations")} id="cs-ass" extra={triageOpen?undefined:<OpenLink primary icon={RefreshCw} href={reassessHref(row)} patientId={row.patientId} label={tr("Reassess","Réévaluer")}/>}>
   {asWhy?<NcTable cols={[tr("Time","Heure"),tr("Priority","Priorité"),tr("Complaint and readings","Plainte et constantes"),tr("Responsiveness","Conscience"),tr("By","Par")]} why={asWhy}/>
    :!groups.length?<Empty>{asmt===undefined?t.loading:tr("No reading recorded yet.","Aucune mesure enregistrée.")}</Empty>
    :<Table cols={[tr("Time","Heure"),tr("Priority","Priorité"),tr("Complaint and readings","Plainte et constantes"),tr("Responsiveness","Conscience"),tr("By","Par")]} rows={groups.map((g,i)=>({key:g.takenAt,cells:[showTime(g.takenAt),i===0?priorityNow:"—",(i===groups.length-1&&concern?concern+" · ":"")+readLine(g.items.filter(o=>!/^(AVPU|GCS|RESPONSIVENESS)/i.test(o.code))),readLine(g.items.filter(o=>/^(AVPU|GCS|RESPONSIVENESS)/i.test(o.code)))||"—",asr?.signed?tr("Triage nurse","Infirmier de tri"):"—"]}))}/>}
   {triageOpen&&<Row><StepLink r={row}/></Row>}</Card>,
  orders:<Stack>
   <Card title={tr("Orders","Prescriptions")} id="cs-orders" extra={<Row>{role==="doctor"&&(["rx","lab","img"] as const).map(k=><PatientTaskLink key={k} screen={NEW_ORDER_SCREEN[k]} patient={row.patientId} className="button-primary"><Plus aria-hidden="true"/>{tr("New order","Prescrire")}: {kindWord(k)}</PatientTaskLink>)}
     {clinical&&<PatientTaskLink screen={DOSE_SCREEN} patient={row.patientId} className="button-secondary"><Check aria-hidden="true"/>{tr("Record done","Enregistrer")}</PatientTaskLink>}</Row>}>
    {ords===null?<Empty>{t.loading}</Empty>:ords.state!=="ready"?ordNote:<>{ordNote}<Table cols={[tr("Kind","Type"),tr("Order","Prescription"),tr("Ordered","Prescrit le"),tr("Status","État"),""]}
     rows={ordList.map(o=>({key:o.key,cells:[kindWord(o.kind),o.what??"—",o.at?showTime(o.at):"—",ordStatus(o.status),
      <PatientTaskLink key="open" screen={ORDER_OPEN_SCREEN[o.kind]} patient={o.patientId} order={o.kind==="img"?undefined:o.id} className="button-secondary"><ClipboardList aria-hidden="true"/>{tr("Open","Ouvrir")}</PatientTaskLink>]}))}/></>}
    <Fnote>{tr("Orders are placed and doses recorded on the prescription, laboratory, imaging and bedside dose screens, with their safety checks.","Les prescriptions et les administrations se font sur les écrans de prescription, de laboratoire, d’imagerie et de vérification au lit, avec leurs contrôles de sécurité.")}</Fnote></Card>
   <Card title={tr("Care notes","Notes de soins")} id="cs-notes" extra={clinical&&open?doneBtn("careNote",MessageSquarePlus,tr("Add note","Ajouter une note")):undefined}><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[...(evs??[])].filter(e=>e.kind==="CARE_NOTE"||e.kind==="ESCALATION"||e.kind==="SECOND_OPINION").reverse().map(e=>({key:e.eventId,what:evWord(EV_WORDS,e.kind,fr)+(e.code?" · "+codeSaid(e):""),meta:showTime(e.recordedAt)+" · "+staff(e.recordedBy),note:e.note??undefined}))}/>{evDown&&nc(evWhy)}</Card></Stack>,
  resus:<Card title={tr("Resuscitation","Réanimation")} id="cs-resus" extra={clinical&&rec?.running?<Row>{doneBtn("timedEntry",Plus,tr("Add timed entry","Ajouter une entrée"),true)}{doneBtn("resusEnd",Check,tr("End resuscitation","Terminer"))}</Row>/* Nothing runs: only a start can be recorded, and the service refuses an entry or an end. */:clinical&&(resus.rec===null||rec)?<Btn primary icon={HeartPulse} label={tr("Start resuscitation","Réanimation")} onClick={()=>f.open("resusStart",{run:{resusStart:cmd.start}})}/>:undefined}>
   {rec?<><Kv rows={[[tr("Started","Début"),showTime(rec.startedAt)],[tr("Leader","Responsable"),staff(rec.leaderStaffId)],[tr("Ended","Fin"),rec.endedAt?showTime(rec.endedAt)+" · "+word(RESULT_WORDS,rec.result):"—"]]}/>
    <Timeline empty={tr("No entry yet.","Aucune entrée.")} items={[...rec.entries].reverse().map(e=>({key:e.entryId,what:word(KIND_WORDS,e.kind),meta:showTime(e.at)+" · "+staff(e.by),note:e.note}))}/></>
   :resus.rec===null?<Empty>{tr("No resuscitation for this visit.","Aucune réanimation.")}</Empty>
   :resus.rec===undefined?<Empty>{t.loading}</Empty>
   :<>{nc(NO.resus)}{resus.rec==="unavailable"&&<Row><Btn icon={RefreshCw} label={t.retry} onClick={resus.reload}/></Row>}</>}
   <Fnote>{tr("Entries are only added. A correction is a new entry.","Les entrées s’ajoutent. Une correction est une nouvelle entrée.")}</Fnote></Card>,
  obs:<Card title={tr("Observation","Observation")} id="cs-obs" extra={clinical&&state?.stage==="OBSERVATION"&&!state.outcome?doneBtn("obsReview",Check,tr("Record review","Enregistrer la revue"),true):undefined}>
   {state?.stage==="OBSERVATION"&&!state.outcome?<Kv rows={[[tr("Bed","Lit"),state.observationBed?<span key="bed"><BedMark/>{state.observationBed}</span>:"—"],[tr("Since","Depuis"),showTime([...(evs??[])].reverse().find(e=>e.kind==="OBS_BED"||(e.kind==="STAGE"&&e.code==="OBSERVATION"))?.recordedAt??state.lastAt)],
     [tr("Next review","Prochaine revue"),state.reviewDueAt?<span key="due">{showTime(state.reviewDueAt)}{overdue&&<> <Pill tone="crit">{tr("Overdue","En retard")}</Pill></>}</span>:"—"],[tr("Plan","Plan"),evs?observationPlan(evs)??"—":events.value===undefined?t.loading:"—"]]}/>:<Empty>{tr("Not in observation.","Pas en observation.")}</Empty>}
   {reviews.length>0&&<Timeline empty="" items={[...reviews].reverse().map(e=>({key:e.eventId,what:evWord(EV_WORDS,e.kind,fr),meta:showTime(e.recordedAt)+" · "+staff(e.recordedBy),note:e.note??undefined}))}/>}
   {evDown&&nc(NO.obs)}</Card>,
  outcome:<Stack>
   <Card title={tr("Outcome","Issue")} id="cs-out" extra={<Row>{role==="doctor"&&doneBtn("outcomeDecide",DoorOpen,tr("Decide outcome","Décider l’issue"),true)}{mayConfirm&&doneBtn("outcomeConfirm",Check,tr("Confirm outcome","Confirmer l’issue"))}</Row>}>
    {state?.outcome?<Kv rows={[[tr("Outcome","Issue"),evWord(OUTCOME_WORDS,state.outcome,fr)],[tr("Decided","Décidée"),state.outcomeAt?showTime(state.outcomeAt):"—"],
      [tr("Destination and summary","Destination et résumé"),[...(evs??[])].reverse().find(e=>e.kind==="OUTCOME")?.note??"—"],
      [tr("Confirmed","Confirmée"),(()=>{const all=[...(evs??[])];const o=[...all].reverse().find(e=>e.kind==="OUTCOME");const c=o&&[...all].reverse().find(e=>e.kind==="OUTCOME_CONFIRMED"&&e.recordedAt>=o.recordedAt);
       return c?showTime(c.recordedAt)+" · "+staff(c.recordedBy):tr("Waiting for confirmation","En attente de confirmation");})()]]}/>:<Empty>{tr("No decision yet.","Pas de décision.")}</Empty>}
    {mine&&<Fnote>{refusalText("own_outcome",fr)}</Fnote>}
    {evDown&&nc(NO.out)}</Card>
   <Card title={tr("Handover to the receiving team","Transmission à l’équipe qui reçoit")} id="cs-ho" extra={<Row>
     {clinical&&leaves&&!sent&&<Btn icon={Send} primary label={tr("Send handover","Transmettre")} onClick={()=>f.open("handoverSend",handForm())}/>}
     {clinical&&sent&&bedAsk&&<Btn icon={BedDouble} label={tr("Ask for the bed again","Redemander le lit")} onClick={()=>void requestWardBed(row.patientId,bedAsk.ward,bedAsk.note,tr,L).then(why=>{setNotice(why??tr("Bed requested.","Lit demandé."));if(!why)setBedAsk(null);})}/>}
     {clinical&&sent&&!accepted&&<Btn icon={Check} label={tr("Record acceptance","Enregistrer l’acceptation")} onClick={()=>f.open("handoverAccept",{run:{handoverAccept:runs.handoverAccept}})}/>}</Row>}>
    {sent?<Kv rows={[[tr("To","À"),sent.party??"—"],[tr("Note","Note"),sent.note??"—"],[tr("Sent by","Envoyée par"),staff(sent.recordedBy)+" · "+showTime(sent.recordedAt)],
      [tr("Accepted by","Acceptée par"),accepted?(accepted.party??"—")+" · "+showTime(accepted.recordedAt):<Pill key="na" tone="warn">{tr("Not accepted","Non acceptée")}</Pill>]]}/>:<Empty>{tr("Nothing sent.","Rien envoyé.")}</Empty>}
    <Row>{(DOCTOR_STAGES.has(row.stage)||inTriage)&&<OpenLink icon={Activity} href={targetOf(row)} patientId={row.patientId} label={tr("Open the hand-over screen","Ouvrir l’écran de transmission")}/>}</Row></Card>
   {isDeath(state?.outcome)&&state&&<Card title={tr("Mortuary","Morgue")} id="cs-mort" extra={state.outcomeConfirmedAt?<Row>
     {role==="doctor"&&<Btn icon={FileText} label={tr("Sign death confirmation","Signer le constat de décès")} onClick={()=>f.open("signDeath",{run:{signDeath:runs.signDeath}})}/>}
     {mayHand&&!mortuary&&<Btn icon={Send} primary label={tr("Send to mortuary","Envoyer à la morgue")} onClick={()=>f.open("mortuarySend",{run:{mortuarySend:runs.mortuarySend}})}/>}</Row>:undefined}>
    {mortuary?<Kv rows={[[tr("Sent","Envoyé"),showTime(mortuary.recordedAt)+" · "+staff(mortuary.recordedBy)],[tr("Received by","Reçu par"),mortuary.party??"—"],[tr("Seal number","Numéro de scellé"),mortuary.sealNumber??"—"],[tr("Belongings","Effets"),mortuary.note??"—"]]}/>
     :<Empty>{state.outcomeConfirmedAt?tr("Not sent yet.","Pas encore envoyé."):tr("Confirm the outcome first.","Confirmez d’abord l’issue.")}</Empty>}</Card>}</Stack>,
  documents:<Stack>
   {more.length>0&&<Card title={tr("More documents","Autres documents")} id="cs-more-docs"><Row>{more.map(d=><Btn key={d.id} icon={Printer} label={d.label} onClick={d.run} why={d.wait}/>)}</Row></Card>}
   <Card title={tr("Print for this patient","Imprimer pour ce patient")} id="cs-print"><Row>{[...docs,slip].map(d=><Btn key={d.id} icon={Printer} label={d.label} onClick={d.run} why={d.wait}/>)}</Row></Card>
   <Card title={tr("Police case","Cas de police")} id="cs-police" extra={clinical||role==="triage"?<Btn icon={Siren} label={tr("Record police case","Enregistrer un cas de police")} onClick={()=>f.open("policeCase",{run:{policeCase:runs.policeCase}})}/>:undefined}>
    {evs?<Timeline empty={tr("Not a police case.","Pas de cas de police.")} items={[...policeEv].reverse().map(e=>({key:e.eventId,what:e.code?tr("Reference ","Référence ")+e.code:tr("No reference","Sans référence"),meta:showTime(e.recordedAt)+" · "+staff(e.recordedBy),note:e.note??undefined}))}/>:evDown?nc(evWhy):<Empty>{t.loading}</Empty>}</Card>
   <Card title={tr("Attached files","Pièces jointes")} id="cs-files">
    {/* Files are kept in the document store on the hospital backup server or drive (operations V1140); recorded document steps stay listed. */}
    <StoredDocuments owner="ed-case" subject={row.caseId} lang={fr?"fr":"en"} label={tr("Attach file","Joindre un fichier")}/>
    {docsEv.length>0&&<Timeline empty="" items={docsEv.map(e=>({key:e.eventId,what:e.note??"—",meta:showTime(e.recordedAt)+" · "+staff(e.recordedBy)}))}/>}</Card></Stack>,
  history:<Card title={tr("Timeline","Chronologie")} id="cs-tl"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[...[...(evs??[])].reverse().map(e=>({key:e.eventId,
     what:evWord(EV_WORDS,e.kind,fr)+(e.code?" · "+(e.kind==="STAGE"?evWord(STAGE_WORDS,e.code,fr):e.kind==="OUTCOME"?evWord(OUTCOME_WORDS,e.code,fr):e.kind==="ARRIVAL_MODE"?evWord(MODE_WORDS,e.code,fr):codeSaid(e)):""),
     meta:showTime(e.recordedAt)+" · "+staff(e.recordedBy),note:e.note??undefined})),{key:"a",what:tr("Arrival registered","Arrivée enregistrée"),meta:showTime(row.arrivedAt)}]}/>
   {evDown?nc(evWhy):events.value&&typeof events.value==="object"&&events.value.eventsNotShown>0?<Fnote>{events.value.eventsNotShown+" "+tr("steps are not shown: your job does not open them.","étapes non affichées : votre poste ne les ouvre pas.")}</Fnote>:null}</Card>,
 };

 return <>
  <Crumb items={[{label:t.v_patients,go:back}]} current={label}/>
  {(row.manualEscalation||row.safetyHold)&&<Alerts label={t.attention}>{row.manualEscalation&&<CriticalAlert id="esc" title={t.escalated}/>}{row.safetyHold&&<CriticalAlert id="hold" title={t.hold}/>}</Alerts>}
  <div className="cx-card profile"><span className="photo" aria-hidden="true">{initials}</span>
   <div className="who360"><h1>{name}</h1><p>{label} · {sexWord} · {ageWord} · {wait}</p><PriorityPill r={row}/> <StagePill r={row}/>{policeEv.length>0&&role!=="clerk"&&<> <Pill tone="warn">{tr("Police case","Cas de police")}</Pill></>}</div>
   <div className="cx-row">{role==="clerk"?<Btn icon={Printer} label={tr("Print record","Imprimer")} onClick={slip.run} why={slip.wait}/>:<Btn icon={Printer} label={tr("Print record","Imprimer")} onClick={docs[0].run} why={docs[0].wait}/>}</div></div>
  {notice&&<p className="note" role="status">{notice}</p>}
  {overdue&&<Alerts label={t.attention}><CriticalAlert id="obs-due" title={tr("Observation review overdue","Revue d’observation en retard")} detail={state?.reviewDueAt?tr("Due ","Prévue ")+showTime(state.reviewDueAt):undefined}/></Alerts>}
  <div className="ptabs" role="tablist" aria-label={t.menu}>{tabs.map(x=><button key={x.id} type="button" role="tab" aria-selected={tab===x.id} onClick={()=>setTab(x.id)}><x.icon aria-hidden="true"/><span>{tr(x.en,x.fr)}</span></button>)}</div>
  <div className="stack">{content[tab]}</div>
  {f.node}</>;
}

