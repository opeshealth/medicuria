"use client";
/**
 * The nurse's repeat triage ("Triage again", M03-S04 reassessment), exactly as drawn in 3-nurse.html (13 Dec 2026, "<NFL>"
 * PAGES["Patient queue"] for a patient already triaged): the same triage card as the first triage, with "· repeat triage" in the head's
 * line and "Save new triage" instead of "Sign triage". Same markup and CSS as NurseTriage (nurse-triage.module.css).
 *
 * Wiring: the existing M03 reassessment commands through the same BFF (/api/clinical/triage/commands/{patient}/{case}), screen M03-S04:
 * REASSESSMENT_REQUESTED (the rationale: a repeat triage), REASSESSMENT_STARTED, one OBSERVATION_RECORD per reading (the card's readings
 * as structured observations, accepted by clinical-core only while the reassessment is in progress and append-only against the signed
 * first assessment), REASSESSMENT_DOCUMENTED (the card's answers as the reassessment text), REASSESSMENT_COMPLETED, then
 * CLINICIAN_PRIORITY_REVISED when the nurse chose a priority. The case's revision comes from its recorded assessment. clinical-core
 * decides the rights (triage:assess for the readings, triage:prioritize for the reassessment and the priority; 403), the stage and the
 * revision (412); a refusal is said in words and nothing is changed on the screen. NEWS2 and the "Outside normal range" line are shown
 * as typed. One command id (and one observation id) per intent, kept until answered: a retry after a lost answer replays and records
 * nothing twice.
 */
import {SavedNotice,useSavedNotice} from "../ui/SavedNotice";
import {useEffect,useRef,useState} from "react";
import {AlertOctagon,ArrowLeft,Baby,Check,Droplet,Flag,Footprints,History,MessageSquare,NotebookText,Scale,Send,Smile,Stethoscope,TriangleAlert} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useFacilityProfile} from "../../lib/facility-profile";
import {csrfHeader} from "../../lib/clinical-bff";
import {waitText} from "../../lib/wait-text";
import {uuidV4} from "../../lib/uuid";
import {commandLedger,sendToPoint,sendTriageSteps,type TriageStep} from "../../lib/triage-handoff.mjs";
import {buildObservations} from "../../lib/triage-vitals.mjs";
import {NEWS_RESPONSE,triageNews} from "../../lib/triage-news.mjs";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {readRecordedAssessment} from "../triage/signed-cases";
import {CriticalAlert,CriticalAlerts} from "../dashboards/kit";
import {NURSE_TRIAGE_TEXT} from "./NurseTriage";
import {VITALS,newsReadings} from "./NurseVitalsRecord";
import {againSteps} from "../../lib/nursing/carry-out.mjs";
import {DrawnHead,kit} from "./NurseKit";
import {Dw3Page} from "./Dw3Page";
import s from "./nurse-triage.module.css";
import c from "./nurse-carry-out.module.css";

type Lang="en"|"fr";
type Label={code:string;labelEn:string;labelFr:string};
const REPLY_WAIT_MS=20_000;
const DANGER=["breathing","bleeding","unconscious","chest","convulsions"] as const;

export const TRIAGE_AGAIN_TEXT={
 en:{repeat:"repeat triage",save:"Save new triage",saving:"Saving…",rationale:"Repeat triage by the nurse",reading:"Readings",
  ok:"New triage saved.",okPriority:" The priority was changed.",priorityKept:" A clinician with the priority right changes the priority; yours is in the triage note.",
  unreadable:"This patient's triage record could not be read. Try again.",sendToHint:"Leave empty to keep the patient in the same doctor's queue.",moved:" The patient is now in the queue of {p}.",stayed:" The patient was already in the queue of {p}.",movedHeld:" The patient will join {p} when payment or the vital signs allow it.",withDoctor:" The patient is already with a doctor and was not moved.",notMoved:" The patient was NOT moved to {p}. Move them from the triage queue.",
  readingsNote:"The readings are recorded as observations with this repeat triage.",
  news:"NEWS2 {n}"},
 fr:{repeat:"nouveau triage",save:"Enregistrer le nouveau triage",saving:"Enregistrement…",rationale:"Nouveau triage par l’infirmière",reading:"Mesures",
  ok:"Nouveau triage enregistré.",okPriority:" La priorité a été modifiée.",priorityKept:" Un clinicien qui a le droit de priorité change la priorité ; la vôtre figure dans la note de triage.",
  unreadable:"Le dossier de triage de ce patient n’a pas pu être lu. Réessayez.",sendToHint:"Laissez vide pour garder le patient dans la même file du médecin.",moved:" Le patient est maintenant dans la file de {p}.",stayed:" Le patient était déjà dans la file de {p}.",movedHeld:" Le patient rejoindra {p} dès que le paiement ou les constantes le permettent.",withDoctor:" Le patient est déjà avec un médecin et n’a pas été déplacé.",notMoved:" Le patient n’a PAS été déplacé vers {p}. Déplacez-le depuis la file de triage.",
  readingsNote:"Les mesures sont enregistrées comme observations avec ce nouveau triage.",
  news:"NEWS2 {n}"},
} as const;

type Form={arr:string;cc:string;since:string;ds:string;al:string;pg:string;wt:string;t:string;sys:string;dia:string;hr:string;rr:string;o2:string;oxygen:string;pain:string;tn:string;ac:string};
const blank=(cc=""):Form=>({arr:"0",cc,since:"",ds:"",al:"",pg:"",wt:"",t:"",sys:"",dia:"",hr:"",rr:"",o2:"",oxygen:"",pain:"",tn:"",ac:""});
const num=(v:string)=>Number(v.trim().replace(",","."));
const post=(patientId:string,caseId:string)=>async(text:string)=>{
 const r=await fetch("/api/clinical/triage/commands/"+encodeURIComponent(patientId)+"/"+encodeURIComponent(caseId),{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
  headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:text,signal:AbortSignal.timeout(REPLY_WAIT_MS)});
 return {status:r.status,json:()=>r.json()};
};


export function NurseTriageAgain({patientId,caseId,waited,labels,onClose}:{patientId:string;caseId:string;waited:number|null;labels:Label[]|null;onClose:(message:string)=>void}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=NURSE_TRIAGE_TEXT[L],a=TRIAGE_AGAIN_TEXT[L];
 const who=usePatientIdentities([patientId])[patientId];
 const allergy=usePatientAllergyStatus(patientId,L);
 const [revision,setRevision]=useState<number|null|"unreadable">(null);
 // >>> enable-nurse-2: the drawn "Send to" list, read from the triage service's consultation points.
 const [sendTo,setSendTo]=useState(""),[points,setPoints]=useState<{pointId:string;nameEn:string;nameFr:string;active:boolean}[]>([]);
 useEffect(()=>{let live=true;void fetch("/api/clinical/triage/consultation/points",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}})
  .then(async r=>{if(live&&r.status===200){const v=await r.json() as {points?:{pointId:string;nameEn:string;nameFr:string;active:boolean}[]};
   if(live)setPoints((v.points??[]).filter(p=>p&&p.active&&typeof p.pointId==="string"));}}).catch(()=>{});return()=>{live=false;};},[]);
 // <<< enable-nurse-2
 const [form,setForm]=useState<Form>(blank()),[bad,setBad]=useState(""),[busy,setBusy]=useState(false);
 const ledger=useRef(commandLedger(()=>uuidV4())),done=useRef(new Set<string>()),rev=useRef<number|null>(null),measured=useRef(new Map<string,Record<string,string>>());
 useEffect(()=>{let live=true;void readRecordedAssessment(patientId,caseId).then(r=>{if(!live)return;
  if(r.state!=="ready"){setRevision("unreadable");return;}setRevision(r.record.revision);rev.current=r.record.revision;setForm(blank(r.record.arrivalReason??""));});
  return()=>{live=false;};},[patientId,caseId]);
 // setToast: what was refused or must be corrected (stays until closed).
 const notice=useSavedNotice(),setToast=notice.fail;
 const female=/^f/i.test(who?.sex??""),age=who?.age??null,child=age!==null&&age<13,pregnancyAsked=female&&age!==null&&age>=12&&age<=55;
 const VIT=[{id:"t",label:"temp"},{id:"sys",label:"sys"},{id:"dia",label:"dia"},{id:"hr",label:"hr"},{id:"rr",label:"rr"},{id:"o2",label:"o2"}] as const;
 const news=triageNews(newsReadings({...form,avpu:""}));
 const outside=news?Object.entries(news.points).filter(([,p])=>p>0).map(([code])=>{const v=VITALS.find(x=>x.code===code||(x.id==="o2"&&code.startsWith("SPO2")));return v?t[v.label].replace(/ \(.*/,"")+" "+form[v.id]:code;}):[];
 const priorities=labels?labels.map(l=>({value:l.code,label:L==="fr"?l.labelFr:l.labelEn})):[{value:"ROUTINE",label:t.routine},{value:"URGENT",label:t.urgent},{value:"EMERGENCY",label:t.emergency}];
 const emergencyCode=(labels??[]).find(l=>/emerg|urgence$/i.test(l.labelEn+" "+l.code))?.code??"EMERGENCY";
 const routineCode=(labels??[]).find(l=>/routine|non.?urgent|standard/i.test(l.labelEn+" "+l.code))?.code??"ROUTINE";
 const set=(k:keyof Form)=>(e:{target:{value:string}})=>{setBad("");setForm(f=>({...f,[k]:e.target.value}));};
 /** The drawing's checks, in its order (the same as the first triage). */
 function check():string{
  if(!form.cc.trim())return "cc:"+t.eComplaint;
  if(!form.ds)return "ds:"+t.eDanger;
  if(!form.al)return "al:"+t.eAllergy;
  if(pregnancyAsked&&!form.pg)return "pg:"+t.ePregnant;
  if(child&&!form.wt.trim())return "wt:"+t.eChild;
  for(const v of VIT){if(!form[v.id].trim())return v.id+":"+t.eVital.replace("{l}",t[v.label]);if(Number.isNaN(num(form[v.id])))return v.id+":"+t.eWrong.replace("{l}",t[v.label]);}
  if(num(form.dia)>=num(form.sys))return "dia:"+t.eBp;
  if(form.pain.trim()&&!(num(form.pain)>=0&&num(form.pain)<=10))return "pain:"+t.ePain;
  if(!form.oxygen)return "oxygen:"+t.eOxygen;
  if(!form.ac)return "ac:"+t.ePriority;
  if(form.ds!=="none"&&form.ac!==emergencyCode)return "ac:"+t.eDangerEm;
  if(outside.length&&form.ac===routineCode)return "ac:"+t.eAbnormal;
  return "";
 }
 async function save(){
  if(busy||typeof revision!=="number")return;
  const problem=check();
  if(problem){const i=problem.indexOf(":");setBad(problem.slice(0,i));setToast(problem.slice(i+1));requestAnimationFrame(()=>document.getElementById("na-"+problem.slice(0,i))?.focus());return;}
  const n=t.narrative,danger=form.ds==="none"?t.none:t.dangerOpts[DANGER.indexOf(form.ds as typeof DANGER[number])];
  const al=form.al==="none"?t.noAllergy:form.al==="penicillin"?t.penicillin:t.otherAllergy;
  const readings=VIT.map(v=>t[v.label]+" "+form[v.id].trim()).join(", ")+(form.pain.trim()?", "+t.pain+" "+form.pain.trim():"")+", "+t.oxygen+" "+(form.oxygen==="ROOM_AIR"?t.air:t.onOxygen)+(form.wt.trim()?", "+t.weight+" "+form.wt.trim():"")+(news?", NEWS2 "+news.total:"");
  const text=[[n.arrived,t.arrivedOpts[Number(form.arr)]],[n.main,form.cc.trim()],[n.since,form.since.trim()],[n.danger,danger],[n.allergies,al],
   [n.pregnant,pregnancyAsked?({no:t.no,yes:t.yes,unknown:t.notKnown} as Record<string,string>)[form.pg]:""],[n.notes,form.tn.trim()],
   [n.priority,priorities.find(p=>p.value===form.ac)?.label??""]].filter(([,v])=>v).map(([k,v])=>k+": "+v).join("\n").slice(0,2000);
  const built=buildObservations({temperature:form.t,systolic:form.sys,diastolic:form.dia,heartRate:form.hr,respRate:form.rr,spo2:form.o2,oxygen:form.oxygen,pain:form.pain,weight:form.wt},new Date(),()=>uuidV4()) as {errors:Record<string,string>;observations:Record<string,string>[]};
  if(Object.keys(built.errors).length){const k=Object.keys(built.errors)[0];const idOf:Record<string,string>={temperature:"t",systolic:"sys",diastolic:"dia",heartRate:"hr",respRate:"rr",spo2:"o2",pain:"pain",weight:"wt"};
   const v=VITALS.find(x=>x.id===idOf[k]);setBad(idOf[k]??"t");setToast(v?t.eWrong.replace("{l}",t[v.label]):t.refused);return;}
  // The same values keep the same observation (same id) across presses, so a repeat after a lost reply is a replay, never a second reading.
  const readingsList=built.observations.map(o=>{const k=[caseId,o.code,o.value].join("|");const kept=measured.current.get(k)??o;measured.current.set(k,kept);return kept;});
  const key=(st:TriageStep)=>caseId+"|"+st.action+"|"+JSON.stringify(st.extra??null);
  setBusy(true);setToast("");
  try{
   const steps=againSteps(text,a.rationale,readingsList,sendTo).filter(st=>!done.current.has(key(st)));
   const result=await sendTriageSteps({ledger:ledger.current,caseId,revision:rev.current??revision,screen:"M03-S04",steps,post:post(patientId,caseId),
    onStepDone:(st,receipt)=>{done.current.add(key(st));rev.current=receipt.revision;}});
   if(result.kind!=="done"){
    setToast(result.kind==="unreachable"?t.lost:result.kind==="stale"?t.stale:result.status===401?t.session:result.status===403?t.noRight:t.refused);
    if(result.kind==="stale"){const r=await readRecordedAssessment(patientId,caseId);if(r.state==="ready")rev.current=r.record.revision;}
    return;}
   rev.current=result.revision;
   const p=await sendTriageSteps({ledger:ledger.current,caseId,revision:result.revision,screen:"M03-S04",steps:[{action:"CLINICIAN_PRIORITY_REVISED",extra:{text:form.ac,rationale:a.rationale}}],post:post(patientId,caseId)});
   ledger.current.forget(caseId);done.current.clear();measured.current.clear();
   onClose(a.ok+(p.kind==="done"?a.okPriority:a.priorityKept)+(sendTo?await moveTo(sendTo):""));
  }finally{setBusy(false);}
 }
 /** The drawn "Send to": the doctor's queue really changes. The same command as the triage queue's Move (one live ticket per patient, so a
  *  repeat after a lost reply moves nothing twice); the server refuses a patient who is already with a doctor. */
 async function moveTo(pointId:string):Promise<string>{
  const point=points.find(x=>x.pointId===pointId),place=point?(L==="fr"?point.nameFr:point.nameEn):"—";
  const r=await sendToPoint({patientId,pointId,source:"TRIAGE",triageCaseId:caseId},(text:string)=>fetch("/api/clinical/triage/consultation/queue",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:text,signal:AbortSignal.timeout(REPLY_WAIT_MS)}));
  const words=r.kind==="queued"||r.kind==="moved"?a.moved:r.kind==="already"?a.stayed:r.kind==="inConsultation"||(r.kind==="refused"&&r.reason==="inConsultation")?a.withDoctor
   :r.kind==="heldPayment"||r.kind==="heldVitals"||r.kind==="heldTriage"||r.kind==="held"?a.movedHeld:a.notMoved;
  return words.replace("{p}",place);
 }
 const name=who?.name??(who?.loading?"…":t.notRead);
 const demo=[who?.sex?(female?t.female:t.male):"",age!==null?age+" "+t.years:""].filter(Boolean).join(" · ");
 const fld=(id:keyof Form,label:string,Icon:typeof Flag,extra:Record<string,string>={})=><div className={s.field} key={id}>
  <label className={s.label} htmlFor={"na-"+id}><Icon aria-hidden="true"/>{label}</label>
  <input className={s.in} id={"na-"+id} autoComplete="off" value={form[id]} onChange={set(id)} aria-invalid={bad===id||undefined} {...extra}/></div>;
 const opt=(id:keyof Form,label:string,Icon:typeof Flag,options:[string,string][])=><div className={s.field} key={id}>
  <label className={s.label} htmlFor={"na-"+id}><Icon aria-hidden="true"/>{label}</label>
  <select className={s.in} id={"na-"+id} value={form[id]} onChange={set(id)} aria-invalid={bad===id||undefined}>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>;
 return <Dw3Page className={kit.page+" "+s.page} data-real-screen-id="M03-S04" data-nurse-triage="again" data-case-id={caseId}>
  <DrawnHead icon={Stethoscope} title={t.title} sub={[name,waited!==null?t.formSub.replace("{name} · ","").replace("{n}",waitText(waited,L)):"",a.repeat].filter(Boolean).join(" · ")}/>
  <section className={s.card} aria-label={name} data-nurse-triage-banner="">
   <b className={s.who}>{name}</b>{demo?<div className={s.g}>{demo}</div>:null}
   {allergy.status==="present"?<div className={s.pill+" "+s.mt8} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.allergy.replace("{a}",allergy.summary)}</div>
    :allergy.status==="unknown"?<div className={s.pill+" "+s.mt8} data-tone="warn"><TriangleAlert aria-hidden="true"/>{allergyGapWords(allergy.why,L)}</div>:null}
  </section>
  {revision==="unreadable"?<section className={s.card}><p className={s.g} role="alert">{a.unreadable}</p><div className={s.end}><button type="button" className={"button-secondary "+s.btn} onClick={()=>onClose("")}><ArrowLeft aria-hidden="true"/>{t.cancel}</button></div></section>:
  <form className={s.card} onSubmit={e=>{e.preventDefault();void save();}} noValidate data-nurse-triage-card="again">
   {opt("arr",t.arrived,Footprints,t.arrivedOpts.map((l,i)=>[String(i),l]))}
   <div className={s.row}>{fld("cc",t.main,MessageSquare)}{fld("since",t.since,History)}</div>
   <div className={s.row}>
    {opt("ds",t.danger,AlertOctagon,[["",t.choose],["none",t.none],...DANGER.map((d,i)=>[d,t.dangerOpts[i]] as [string,string])])}
    {opt("al",t.allergies,TriangleAlert,[["",t.choose],["none",t.noAllergy],["penicillin",t.penicillin],["other",t.otherAllergy]])}
    {opt("pg",t.pregnant,Baby,pregnancyAsked?[["",t.choose],["no",t.no],["yes",t.yes],["unknown",t.notKnown]]:[["",t.notApplicable]])}
    {fld("wt",t.weight,Scale,{inputMode:"decimal"})}
   </div>
   <div className={s.row}>{VITALS.map(v=>fld(v.id,t[v.label],v.icon,{inputMode:"decimal"}))}{fld("pain",t.pain,Smile,{inputMode:"numeric"})}</div>
   <p className={s.g} role="note">{a.readingsNote}</p>
   <div role="alert" aria-live="polite">
    {outside.length?<div className={s.pill+" "+s.warn} data-tone="urg"><TriangleAlert aria-hidden="true"/>{t.outside.replace("{l}",outside.join(", "))}</div>:null}
    {news&&(news.response==="urgent"||news.response==="emergency")?<div className={c.news}><CriticalAlerts label={a.news.replace("{n}",String(news.total))}><CriticalAlert id="nurse-triage-again-news2" title={a.news.replace("{n}",String(news.total))} detail={NEWS_RESPONSE[news.response][L]}/></CriticalAlerts></div>:null}
   </div>
   {/* Not drawn: whether SpO₂ was taken on room air or oxygen (as on the first triage; CONFLICTS in FILES.md). */}
   <div className={s.row}>{opt("oxygen",t.oxygen,Droplet,[["",t.choose],["ROOM_AIR",t.air],["SUPPLEMENTAL_OXYGEN",t.onOxygen]])}{fld("tn",t.notes,NotebookText)}</div>
   <div className={s.row}>
    {opt("ac",t.priority,Flag,[["",t.choose],...priorities.map(p=>[p.value,p.label] as [string,string])])}
    <div className={s.field}><label className={s.label} htmlFor="na-to"><Send aria-hidden="true"/>{t.narrative.sendTo}</label>
     {/* The consultation points come from the triage service. A choice is kept on the triage case and then moves the patient to that queue. */}
     <select className={s.in} id="na-to" value={sendTo} aria-describedby="na-to-why" onChange={e=>setSendTo(e.target.value)}><option value="">—</option>{points.map(p=><option key={p.pointId} value={p.pointId}>{L==="fr"?p.nameFr:p.nameEn}</option>)}</select><span id="na-to-why" className={s.sr}>{a.sendToHint}</span></div>
   </div>
   <div className={s.end}>
    <button type="button" className={"button-secondary "+s.btn} onClick={()=>onClose("")} disabled={busy}><ArrowLeft aria-hidden="true"/>{t.cancel}</button>
    <button type="submit" className={"button-primary "+s.btn} disabled={busy||typeof revision!=="number"} aria-busy={busy||undefined} data-nurse-triage-save-again=""><Check aria-hidden="true"/>{busy?a.saving:a.save}</button>
   </div>
  </form>}
  <SavedNotice notice={notice} className={s.toast} data={{"data-nurse-triage-again-toast":""}}/>
 </Dw3Page>;
}
export default NurseTriageAgain;
