"use client";
/**
 * The nurse's repeat triage ("Triage again", M03-S04 reassessment), exactly as drawn in 3-nurse.html (13 Dec 2026, "<NFL>"
 * PAGES["Patient queue"] for a patient already triaged): the same triage card as the first triage, with "· repeat triage" in the head's
 * line and "Save new triage" instead of "Sign triage". Same markup and CSS as NurseTriage (nurse-triage.module.css).
 *
 * Wiring: the existing M03 reassessment commands through the same BFF (/api/clinical/triage/commands/{patient}/{case}), screen M03-S04:
 * REASSESSMENT_REQUESTED (the rationale: a repeat triage), REASSESSMENT_STARTED, one OBSERVATION_SET with every reading (the card's readings
 * as structured observations, accepted by clinical-core only while the reassessment is in progress and append-only against the signed
 * first assessment), REASSESSMENT_DOCUMENTED (the card's answers as the reassessment text), REASSESSMENT_COMPLETED, then
 * CLINICIAN_PRIORITY_REVISED when the nurse chose another priority (CLINICIAN_PRIORITY_SET when the case has none yet). An emergency is escalated first. The case's revision comes from its recorded assessment. clinical-core
 * decides the rights (triage:assess for the readings, triage:prioritize for the reassessment and the priority; 403), the stage and the
 * revision (412); a refusal is said in words and nothing is changed on the screen. NEWS2 and the "Outside normal range" line are shown
 * as typed. One command id (and one observation id) per intent, kept until answered: a retry after a lost answer replays and records
 * nothing twice.
 */
import {SavedNotice,useSavedNotice} from "../ui/SavedNotice";
import {useEffect,useRef,useState} from "react";
import {AlertOctagon,ArrowLeft,Check,Droplet,Flag,History,Send,TriangleAlert,Users} from "lucide-react";
import {KidIcon,MessageIcon,NotesIcon,SadIcon,ScaleIcon,WalkIcon} from "../ui/drawn-glyphs";
import {patientRef} from "../../lib/dashboards/nurse.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useFacilityProfile} from "../../lib/facility-profile";
import {serverMessage} from "../../lib/clinical/server-message";
import {csrfHeader} from "../../lib/clinical-bff";
import {waitText} from "../../lib/wait-text";
import {uuidV4} from "../../lib/uuid";
import {doctorRoomsFirst,roomLabel,roomWarning,type RoomStaff} from "../../lib/consultation-rooms.mjs";
import {commandLedger,sendToPoint,sendTriageSteps,type TriageStep} from "../../lib/triage-handoff.mjs";
import {buildObservations} from "../../lib/triage-vitals.mjs";
import {NEWS_NOT_FOR,NEWS_RESPONSE,newsApplies,triageNews} from "../../lib/triage-news.mjs";
import {NOT_FOR_PREGNANCY,NO_RANGE,PREGNANT_ROUTINE,ageInMonths,judgeVitals} from "../../lib/triage/vital-range.mjs";
import {emergencyCodes,routineCodes} from "../../lib/triage/next-patient.mjs";
import {useTriageOptions} from "../../lib/triage/use-triage-options";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {allergyCall} from "../../lib/allergies/client";
import {saveTriageAllergy} from "../../lib/triage/allergy-answer.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import {readRecordedAssessment} from "../triage/signed-cases";
import {CriticalAlert,CriticalAlerts} from "../dashboards/kit";
import {NURSE_TRIAGE_TEXT} from "./NurseTriage";
import {VITALS,newsReadings} from "./NurseVitalsRecord";
import {againSteps} from "../../lib/nursing/carry-out.mjs";
import {DrawnHead,kit} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import {EscalationReminder} from "../triage/EscalationReminder";
import {noteServiceTime,serviceNow} from "../triage/service-clock";
import {VITAL_KEY,VitalField,declinedSteps,vitalProblem,type NotMeasured} from "./VitalField";
import s from "./nurse-triage.module.css";
import {tooLong} from "../../lib/clinical/kept-text.mjs";
import {complaintOf,triageAnswers} from "../../lib/consultation/triage-rows.mjs";
import c from "./nurse-carry-out.module.css";

type Lang="en"|"fr";
type Label={code:string;labelEn:string;labelFr:string};
type VitalId="t"|"sys"|"dia"|"hr"|"rr"|"o2"|"wt";
const REPLY_WAIT_MS=20_000;
const DANGER=["breathing","bleeding","unconscious","chest","convulsions"] as const;

export const TRIAGE_AGAIN_TEXT={
 en:{repeat:"repeat triage",save:"Save new triage",saving:"Saving…",rationale:"Repeat triage by the nurse",reading:"Readings",
  ok:"New triage saved.",okPriority:" The priority was changed.",priorityKept:" The priority stays as it was.",notStored:" Priority NOT recorded: tell the doctor.",notRaised:" It is not confirmed that the doctor was told: call the doctor now.",
  unreadable:"This patient's triage record could not be read. Try again.",sendToHint:"Leave empty to keep the patient in the same doctor's queue.",moved:" The patient is now in the queue of {p}.",stayed:" The patient was already in the queue of {p}.",movedHeld:" The patient will join {p} when payment or the vital signs allow it.",withDoctor:" The patient is already with a doctor and was not moved.",notMoved:" The patient was NOT moved to {p}. Move them from the triage queue.",
  readingsNote:"The readings are recorded as observations with this repeat triage.",
  news:"NEWS2 {n}"},
 fr:{repeat:"nouveau triage",save:"Enregistrer le nouveau triage",saving:"Enregistrement…",rationale:"Nouveau triage par l’infirmière",reading:"Mesures",
  ok:"Nouveau triage enregistré.",okPriority:" La priorité a été modifiée.",priorityKept:" La priorité reste la même.",notStored:" Priorité NON enregistrée : prévenez le médecin.",notRaised:" Rien ne confirme que le médecin a été prévenu : appelez-le maintenant.",
  unreadable:"Le dossier de triage de ce patient n’a pas pu être lu. Réessayez.",sendToHint:"Laissez vide pour garder le patient dans la même file du médecin.",moved:" Le patient est maintenant dans la file de {p}.",stayed:" Le patient était déjà dans la file de {p}.",movedHeld:" Le patient rejoindra {p} dès que le paiement ou les constantes le permettent.",withDoctor:" Le patient est déjà avec un médecin et n’a pas été déplacé.",notMoved:" Le patient n’a PAS été déplacé vers {p}. Déplacez-le depuis la file de triage.",
  readingsNote:"Les mesures sont enregistrées comme observations avec ce nouveau triage.",
  news:"NEWS2 {n}"},
} as const;

type Form={arr:string;cc:string;since:string;ds:string;al:string;pg:string;wt:string;t:string;sys:string;dia:string;hr:string;rr:string;o2:string;oxygen:string;pain:string;tn:string;ac:string};
/** The arrival the first triage recorded, in either language, as its place in the list; "" when the note does not say it, and then it is asked. */
const arrivedBefore=(narrative:string|null)=>{const said=triageAnswers(narrative).answers.arrived,at=said?[NURSE_TRIAGE_TEXT.en.arrivedOpts,NURSE_TRIAGE_TEXT.fr.arrivedOpts].map(o=>(o as readonly string[]).indexOf(said)).find(i=>i>=0):undefined;return at===undefined?"":String(at);};
const blank=(cc="",arr=""):Form=>({arr,cc,since:"",ds:"",al:"",pg:"",wt:"",t:"",sys:"",dia:"",hr:"",rr:"",o2:"",oxygen:"",pain:"",tn:"",ac:""});
const num=(v:string)=>Number(v.trim().replace(",","."));
const post=(patientId:string,caseId:string)=>async(text:string)=>{
 const r=await fetch("/api/clinical/triage/commands/"+encodeURIComponent(patientId)+"/"+encodeURIComponent(caseId),{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
  headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:text,signal:AbortSignal.timeout(REPLY_WAIT_MS)});
 return {status:r.status,json:()=>r.json()};
};


/**
 * The repeat triage of one patient, sent as steps in order. Steps already confirmed are skipped on a repeat, and a worrying value is escalated before
 * the rest is saved.
 */
export function NurseTriageAgain({patientId,caseId,waited,labels,priority=null,onAllergyTodo,onClose}:{patientId:string;caseId:string;waited:number|null;labels:Label[]|null;/** The priority on record; null when the first triage has none. */priority?:string|null;
 /** The allergy answer that could not be put on the allergy record: the list then asks for it. */onAllergyTodo?:(todo:{patientId:string;said:string})=>void;
 /** alarm: something was not recorded and must be acted on; the message stays until closed. */onClose:(message:string,alarm?:boolean)=>void}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=NURSE_TRIAGE_TEXT[L],a=TRIAGE_AGAIN_TEXT[L];
 const who=usePatientIdentities([patientId])[patientId];
 const allergy=usePatientAllergyStatus(patientId,L);
 const [revision,setRevision]=useState<number|null|"unreadable">(null);
 // >>> enable-nurse-2: the drawn "Send to" list, read from the triage service's consultation points.
 const [sendTo,setSendTo]=useState(""),[points,setPoints]=useState<({pointId:string;nameEn:string;nameFr:string;active:boolean}&RoomStaff)[]>([]);
 useEffect(()=>{let live=true;void fetch("/api/clinical/triage/consultation/points",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}}).then(r=>{noteServiceTime(r);return r;})
  .then(async r=>{if(live&&r.status===200){const v=await r.json() as {points?:({pointId:string;nameEn:string;nameFr:string;active:boolean}&RoomStaff)[]};
   if(live)setPoints(doctorRoomsFirst((v.points??[]).filter(p=>p&&p.active&&typeof p.pointId==="string")));}}).catch(()=>{});return()=>{live=false;};},[]);
 // <<< enable-nurse-2
 const [form,setForm]=useState<Form>(blank()),[bad,setBad]=useState(""),[busy,setBusy]=useState(false);
 const [why,setWhy]=useState<NotMeasured>({}),[sure,setSure]=useState<string[]>([]);
 const measuredForm=()=>({...form,...Object.fromEntries(Object.keys(why).map(id=>[id,""]))}) as Form;
 const ledger=useRef(commandLedger(()=>uuidV4())),done=useRef(new Set<string>()),rev=useRef<number|null>(null),measured=useRef(new Map<string,Record<string,string>>());
 useEffect(()=>{let live=true;void readRecordedAssessment(patientId,caseId).then(r=>{if(!live)return;
  if(r.state!=="ready"){setRevision("unreadable");return;}setRevision(r.record.revision);rev.current=r.record.revision;setForm(blank(complaintOf(r.record)??"",arrivedBefore(r.record.narrative)));});
  return()=>{live=false;};},[patientId,caseId]);
 // setToast: what was refused or must be corrected (stays until closed).
 const notice=useSavedNotice(),setToast=notice.fail;
 const female=/^f/i.test(who?.sex??""),age=who?.age??null,child=age!==null&&age<13,pregnancyAsked=female&&age!==null&&age>=12&&age<=55;
 const VIT=[{id:"t",label:"temp"},{id:"sys",label:"sys"},{id:"dia",label:"dia"},{id:"hr",label:"hr"},{id:"rr",label:"rr"},{id:"o2",label:"o2"}] as const;
 const patient={age,pregnant:form.pg==="yes"},months=ageInMonths(who),options=useTriageOptions();
 const news=triageNews(newsReadings({...measuredForm(),avpu:""}),patient);
 // Where NEWS2 does not apply, a reading is compared with the usual range of the age instead.
 const judged=judgeVitals(measuredForm(),months,options.vitalRanges,patient.pregnant);
 const vitalName=(id:string)=>t[VITALS.find(v=>v.id===id)!.label].replace(/ \(.*/,"");
 const outside=news?Object.entries(news.points).filter(([,p])=>p>0).map(([code])=>{const v=VITALS.find(x=>x.code===code||(x.id==="o2"&&code.startsWith("SPO2")));return v?t[v.label].replace(/ \(.*/,"")+" "+form[v.id]:code;}):newsApplies(patient)?[]:judged.outside.map(id=>vitalName(id)+" "+form[id]);
 const notMade=(judged.notMade??[]).map(id=>vitalName(id)+" "+form[id]).join(", "),keptRoutine=useRef(""),askedArrival=useRef("");
 const priorities=labels?labels.map(l=>({value:l.code,label:L==="fr"?l.labelFr:l.labelEn})):[{value:"ROUTINE",label:t.routine},{value:"URGENT",label:t.urgent},{value:"EMERGENCY",label:t.emergency}];
 // The same levels as the first triage: a list without the word "Emergency" still signs.
 const emergencyLevels=emergencyCodes(labels),routineLevels=routineCodes(labels);
 const set=(k:keyof Form)=>(e:{target:{value:string}})=>{setBad("");setForm(f=>({...f,[k]:e.target.value}));};
 /** The drawing's checks, in its order (the same as the first triage). */
 function check():string{
  // Asked once, never a stop: a second press signs, and the note then does not say how the patient arrived.
  if(!form.arr&&askedArrival.current!==caseId){askedArrival.current=caseId;return "arr:"+t.eArrived;}
  if(!form.cc.trim())return "cc:"+t.eComplaint;
  if(!form.ds)return "ds:"+t.eDanger;
  if(!form.al)return "al:"+t.eAllergy;
  if(pregnancyAsked&&!form.pg)return "pg:"+t.ePregnant;
  if(child&&why.wt===undefined&&!form.wt.trim())return "wt:"+t.eChild;
  const vital=vitalProblem([...VIT.map(v=>({id:v.id,label:t[v.label]})),...(why.wt!==undefined?[{id:"wt",label:t.weight}]:[])],form,why,sure,L,t.eVital,t.eWrong);if(vital)return vital;
  if(why.sys===undefined&&why.dia===undefined&&num(form.dia)>=num(form.sys)&&num(form.sys)>0)return "dia:"+t.eBp;
  if(form.pain.trim()&&!(num(form.pain)>=0&&num(form.pain)<=10))return "pain:"+t.ePain;
  if(why.o2===undefined&&!form.oxygen)return "oxygen:"+t.eOxygen;
  if(!form.ac)return "ac:"+t.ePriority;
  // The triage note keeps 2000 characters; the choices, the priority and the paper sheet take their part, so 1500 are for what is typed. Refused, never cut.
  const typed=tooLong(L,[t.main,t.since,t.notes].join(" + "),form.cc.trim()+form.since.trim()+form.tn.trim(),1500);if(typed)return "tn:"+typed;
  if(form.ds!=="none"&&!emergencyLevels.includes(form.ac))return "ac:"+t.eDangerEm.replace("{p}",emergencyLevels.map(c=>priorities.find(p=>p.value===c)?.label??c).join(" / "));
  if((outside.length>(judged.notMade?.length??0)||Object.values(why).includes("UNOBTAINABLE"))&&routineLevels.includes(form.ac))return "ac:"+t.eAbnormal;
  if(notMade&&routineLevels.includes(form.ac)&&keptRoutine.current!==notMade){keptRoutine.current=notMade;return "ac:"+PREGNANT_ROUTINE[L].replace("{l}",notMade);}
  return "";
 }
 /** "Escalate now" from this card: the same case command as on the assessment screen. */
 async function escalateNow(reason:string):Promise<boolean>{
  if(typeof revision!=="number")return false;
  const result=await sendTriageSteps({ledger:ledger.current,caseId,revision:rev.current??revision,screen:"M03-S04",steps:[{action:"ESCALATION_RAISED",extra:{rationale:reason.slice(0,500)}}],post:post(patientId,caseId),
   onStepDone:(_,receipt)=>{rev.current=receipt.revision;}});
  return result.kind==="done";
 }
 async function save(){
  if(busy||typeof revision!=="number")return;
  const problem=check();
  if(problem){const i=problem.indexOf(":");setBad(problem.slice(0,i));setToast(problem.slice(i+1));requestAnimationFrame(()=>document.getElementById("na-"+problem.slice(0,i))?.focus());return;}
  const n=t.narrative,danger=form.ds==="none"?t.none:t.dangerOpts[DANGER.indexOf(form.ds as typeof DANGER[number])];
  const al=form.al==="none"?t.noAllergy:form.al==="penicillin"?t.penicillin:t.otherAllergy;
  const readings=VIT.map(v=>t[v.label]+" "+form[v.id].trim()).join(", ")+(form.pain.trim()?", "+t.pain+" "+form.pain.trim():"")+", "+t.oxygen+" "+(form.oxygen==="ROOM_AIR"?t.air:t.onOxygen)+(form.wt.trim()?", "+t.weight+" "+form.wt.trim():"")+(news?", NEWS2 "+news.total:"");
  const text=[[n.arrived,form.arr&&t.arrivedOpts[Number(form.arr)]],[n.main,form.cc.trim()],[n.since,form.since.trim()],[n.danger,danger],[n.allergies,al],
   [n.pregnant,pregnancyAsked?({no:t.no,yes:t.yes,unknown:t.notKnown} as Record<string,string>)[form.pg]:""],[n.notes,form.tn.trim()],
   [n.priority,priorities.find(p=>p.value===form.ac)?.label??""]].filter(([,v])=>v).map(([k,v])=>k+": "+v).join("\n").slice(0,2000);
  const m=measuredForm(),keys=(ids:string[])=>ids.map(id=>VITAL_KEY[id]);
  const built=buildObservations({temperature:m.t,systolic:m.sys,diastolic:m.dia,heartRate:m.hr,respRate:m.rr,spo2:m.o2,oxygen:m.oxygen,pain:m.pain,weight:m.wt},serviceNow(),()=>uuidV4(),null,{confirmed:keys(sure),notMeasured:keys(Object.keys(why))}) as {errors:Record<string,string>;observations:Record<string,string>[]};
  if(Object.keys(built.errors).length){const k=Object.keys(built.errors)[0];const idOf:Record<string,string>={temperature:"t",systolic:"sys",diastolic:"dia",heartRate:"hr",respRate:"rr",spo2:"o2",pain:"pain",weight:"wt"};
   const v=VITALS.find(x=>x.id===idOf[k]);setBad(idOf[k]??"t");setToast(v?t.eWrong.replace("{l}",t[v.label]):t.refused);return;}
  // The same values keep the same observation (same id) across presses, so a repeat after a lost reply is a replay, never a second reading.
  const readingsList=built.observations.map(o=>{const k=[caseId,o.code,o.value].join("|");const kept=measured.current.get(k)??o;measured.current.set(k,kept);return kept;});
  const key=(st:TriageStep)=>caseId+"|"+st.action+"|"+JSON.stringify(st.extra??null);
  setBusy(true);setToast("");
  try{
   // An emergency found now calls the doctor first, before the rest of the record. 409: the doctor was already called for this case.
   const worse=form.ds!=="none"||emergencyLevels.includes(form.ac),call:TriageStep={action:"ESCALATION_RAISED",extra:{rationale:form.ds==="none"?a.rationale:danger}};
   let raised=true;
   if(worse&&!done.current.has(key(call))){
    const e=await sendTriageSteps({ledger:ledger.current,caseId,revision:rev.current??revision,screen:"M03-S04",steps:[call],post:post(patientId,caseId),onStepDone:(_,receipt)=>{rev.current=receipt.revision;}});
    if(e.kind==="done"||e.kind==="refused"&&e.status===409)done.current.add(key(call));
    else raised=false;
   }
   const all=againSteps(text,a.rationale,readingsList,sendTo,declinedSteps(why,L)) as TriageStep[];
   const send=()=>sendTriageSteps({ledger:ledger.current,caseId,revision:rev.current??revision,screen:"M03-S04",steps:all.filter(st=>!done.current.has(key(st))),post:post(patientId,caseId),
    onStepDone:(st:TriageStep,receipt:{revision:number})=>{done.current.add(key(st));rev.current=receipt.revision;}});
   let result=await send();
   // A repeat triage that was left half-way is still open on the case: it is continued instead of being refused for ever.
   for(let i=0;i<2&&result.kind==="refused"&&result.status===409&&["REASSESSMENT_REQUESTED","REASSESSMENT_STARTED"].includes(result.step.action);i++){done.current.add(key(result.step));result=await send();}
   if(result.kind!=="done"){
    setToast((raised?"":a.notRaised.trim()+" ")+(result.kind==="unreachable"?t.lost:result.kind==="stale"?t.stale:result.status===401?t.session:result.status===403?t.noRight:t.refused));
    if(result.kind==="stale"){const r=await readRecordedAssessment(patientId,caseId);if(r.state==="ready")rev.current=r.record.revision;}
    return;}
   rev.current=result.revision;
   // The first triage may have been signed without a priority: then it is set, not revised. The same priority again changes nothing.
   const p=priority===form.ac?null:await sendTriageSteps({ledger:ledger.current,caseId,revision:result.revision,screen:"M03-S04",
    steps:[priority===null?{action:"CLINICIAN_PRIORITY_SET",extra:{text:form.ac}}:{action:"CLINICIAN_PRIORITY_REVISED",extra:{text:form.ac,rationale:a.rationale}}],post:post(patientId,caseId)});
   const lost=p!==null&&p.kind!=="done",checker=p?.kind==="refused"&&p.code==="maker_checker_required";
   ledger.current.forget(caseId);done.current.clear();measured.current.clear();
   void saveTriageAllergy({patientId,answer:form.al,known:allergy,commandId:uuidV4(),child,call:allergyCall}).then(r=>{if(r==="todo")onAllergyTodo?.({patientId,said:al});});
   onClose(a.ok+(p===null?a.priorityKept:checker?t.priorityOther:lost?p?.kind==="unreachable"?t.priorityUnsure:a.notStored:a.okPriority)+(raised?"":a.notRaised)+(sendTo?await moveTo(sendTo):""),lost&&!checker||!raised);
  }finally{setBusy(false);}
 }
 /** The drawn "Send to": the doctor's queue really changes. The same command as the triage queue's Move (one live ticket per patient, so a
  *  repeat after a lost reply moves nothing twice); the server refuses a patient who is already with a doctor. */
 async function moveTo(pointId:string):Promise<string>{
  const point=points.find(x=>x.pointId===pointId),place=point?(L==="fr"?point.nameFr:point.nameEn):"—";
  const r=await sendToPoint({patientId,pointId,source:"TRIAGE",triageCaseId:caseId},(text:string)=>fetch("/api/clinical/triage/consultation/queue",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:text,signal:AbortSignal.timeout(REPLY_WAIT_MS)}));
  if(r.kind==="refused"&&r.reason==="deceased")return serverMessage("patient_deceased",L);
  const words=r.kind==="queued"||r.kind==="moved"?a.moved:r.kind==="already"?a.stayed:r.kind==="inConsultation"||(r.kind==="refused"&&r.reason==="inConsultation")?a.withDoctor
   :r.kind==="heldPayment"||r.kind==="heldVitals"||r.kind==="heldTriage"||r.kind==="held"?a.movedHeld:a.notMoved;
  return words.replace("{p}",place);
 }
 const name=who?.name??(who?.loading?"…":t.notRead);
 const demo=[who?.sex?(female?t.female:t.male):"",identityAge(who,L),patientRef(patientId),t.outpatients].filter(Boolean).join(" · ");
 const fld=(id:keyof Form,label:string,Icon:typeof Flag,extra:Record<string,string>={})=><div className={s.field} key={id}>
  <label className={s.label} htmlFor={"na-"+id}><Icon aria-hidden="true"/>{label}</label>
  <input className={s.in} id={"na-"+id} autoComplete="off" value={form[id]} onChange={set(id)} aria-invalid={bad===id||undefined} aria-describedby={bad===id?"na-said":undefined} {...extra}/></div>;
 const vital=(id:VitalId,label:string,Icon:typeof Flag)=><VitalField key={id} prefix="na" id={id} label={label} icon={Icon} lang={L} invalid={bad===id} value={form[id]}
  onValue={x=>{setBad("");setForm(f=>({...f,[id]:x}));setSure(l=>l.filter(y=>y!==id));}} why={why[id]} onWhy={x=>setWhy(w=>{const {[id]:_,...rest}=w;return x===undefined?rest:{...rest,[id]:x};})} sure={sure.includes(id)} onSure={()=>setSure(l=>[...l,id])}/>;
 const opt=(id:keyof Form,label:string,Icon:typeof Flag,options:[string,string][])=><div className={s.field} key={id}>
  <label className={s.label} htmlFor={"na-"+id}><Icon aria-hidden="true"/>{label}</label>
  <select className={s.in} id={"na-"+id} value={form[id]} onChange={set(id)} aria-invalid={bad===id||undefined} aria-describedby={bad===id?"na-said":undefined}>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>;
 return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M03-S04" data-nurse-triage="again" data-case-id={caseId}>
  <DrawnHead icon={Users} title={t.title} sub={[name,waited!==null?t.formSub.replace("{name} · ","").replace("{n}",waitText(waited,L)):"",a.repeat].filter(Boolean).join(" · ")}/>
  <section className={s.card} aria-label={name} data-nurse-triage-banner="">
   <b className={s.who}>{name}</b>{demo?<div className={s.g}>{demo}</div>:null}
   {allergy.status==="present"?<div className={s.pill+" "+s.mt8} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.allergy.replace("{a}",allergy.summary)}</div>
    :allergy.status==="unknown"?<div className={s.pill+" "+s.mt8} data-tone="warn"><TriangleAlert aria-hidden="true"/>{allergyGapWords(allergy.why,L)}</div>:null}
  </section>
  {revision==="unreadable"?<section className={s.card}><p className={s.g} role="alert">{a.unreadable}</p><div className={s.end}><button type="button" className={"button-secondary "+s.btn} onClick={()=>onClose("")}><ArrowLeft aria-hidden="true"/>{t.cancel}</button></div></section>:
  <form className={s.card} onSubmit={e=>{e.preventDefault();void save();}} noValidate data-nurse-triage-card="again">
   {opt("arr",t.arrived,WalkIcon,[["",t.choose],...t.arrivedOpts.map((l,i)=>[String(i),l] as [string,string])])}
   <div className={s.row}>{fld("cc",t.main,MessageIcon)}{fld("since",t.since,History)}</div>
   <div className={s.row}>
    {opt("ds",t.danger,AlertOctagon,[["",t.choose],["none",t.none],...DANGER.map((d,i)=>[d,t.dangerOpts[i]] as [string,string])])}
    {opt("al",t.allergies,TriangleAlert,[["",t.choose],["none",t.noAllergy],["penicillin",t.penicillin],["other",t.otherAllergy]])}
    {opt("pg",t.pregnant,KidIcon,pregnancyAsked?[["",t.choose],["no",t.no],["yes",t.yes],["unknown",t.notKnown]]:[["",t.notApplicable]])}
    {vital("wt",t.weight,ScaleIcon)}
   </div>
   <div className={s.row+" "+s.vitals}>{VITALS.map(v=>vital(v.id as VitalId,t[v.label],v.icon))}{fld("pain",t.pain,SadIcon,{inputMode:"numeric"})}</div>
   <p className={s.g} role="note">{a.readingsNote}</p>
   <div role="alert" aria-live="polite">
    {outside.length?<div className={s.pill+" "+s.warn} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.outside.replace("{l}",outside.join(", "))}</div>:null}{notMade?<p className={s.g} data-not-for-pregnancy="">{NOT_FOR_PREGNANCY[L].replace("{l}",notMade)}</p>:null}{newsApplies(patient)?null:<p className={s.g}>{NEWS_NOT_FOR[L]}{judged.unset.length?" "+NO_RANGE[L].replace("{l}",judged.unset.map(vitalName).join(", ")):""}</p>}
    {news&&(news.response==="urgent"||news.response==="emergency")?<div className={c.news}><CriticalAlerts label={a.news.replace("{n}",String(news.total))}><CriticalAlert id="nurse-triage-again-news2" title={a.news.replace("{n}",String(news.total))} detail={NEWS_RESPONSE[news.response][L]}/></CriticalAlerts></div>:null}
   </div>
   {/* Not drawn: whether SpO₂ was taken on room air or oxygen (as on the first triage; CONFLICTS in FILES.md). */}
   <div className={s.row}>{opt("oxygen",t.oxygen,Droplet,[["",t.choose],["ROOM_AIR",t.air],["SUPPLEMENTAL_OXYGEN",t.onOxygen]])}{fld("tn",t.notes,NotesIcon)}</div>
   <div className={s.row}>
    {opt("ac",t.priority,Flag,[["",t.choose],...priorities.map(p=>[p.value,p.label] as [string,string])])}
    <div className={s.field}><label className={s.label} htmlFor="na-to"><Send aria-hidden="true"/>{t.narrative.sendTo}</label>
     {/* The consultation points come from the triage service. A choice is kept on the triage case and then moves the patient to that queue. */}
     <select className={s.in} id="na-to" value={sendTo} aria-describedby="na-to-why" onChange={e=>setSendTo(e.target.value)}><option value="">—</option>{points.map(p=><option key={p.pointId} value={p.pointId}>{roomLabel(p,L)}</option>)}</select><span id="na-to-why" className={s.sr}>{a.sendToHint}</span>{roomWarning(points,sendTo,L)&&<p className={s.g} role="status" data-room-without-doctor="">{roomWarning(points,sendTo,L)}</p>}</div>
   </div>
   <EscalationReminder lang={L} months={months} disabled={busy||typeof revision!=="number"} onEscalate={escalateNow} className={s.g}
    readings={VITALS.map(v=>({code:v.id==="o2"?(form.oxygen==="SUPPLEMENTAL_OXYGEN"?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR"):v.code,unit:v.unit,value:why[v.id]===undefined?form[v.id]:"",label:t[v.label].replace(/ \(.*/,"")}))}/>
   <div className={s.end}>
    <button type="button" className={"button-secondary "+s.btn} onClick={()=>onClose("")} disabled={busy}><ArrowLeft aria-hidden="true"/>{t.cancel}</button>
    <button type="submit" className={"button-primary "+s.btn} disabled={busy||typeof revision!=="number"} aria-busy={busy||undefined} data-nurse-triage-save-again=""><Check aria-hidden="true"/>{busy?a.saving:a.save}</button>
   </div>
  </form>}
  <SavedNotice notice={notice} textId="na-said" className={s.toast} data={{"data-nurse-triage-again-toast":""}}/>
 </Dw3Page>;
}
export default NurseTriageAgain;
