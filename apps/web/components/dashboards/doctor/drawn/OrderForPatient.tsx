"use client";
/**
 * "New order" and "Order again" of the Orders page: the ordering form of the consultation, opened over the list. Without a patient only the patient is
 * asked, then the form opens; with an earlier order its medicine, tests or examination are filled in. Every check (allergies, dose, interactions, safety
 * questions) runs again on the new order, and the clinical question is always written anew.
 * The order belongs to the patient's open visit. One open visit is taken by itself; with several the doctor chooses; with none nothing can be ordered.
 */
import {identityAge} from "../../../../lib/consultation/queue-row-words.mjs";
import {useEffect,useMemo,useState} from "react";
import {FlaskConical,Pill as PillIcon,Radiation,RefreshCw,Stethoscope} from "lucide-react";
import {fetchTwice} from "../../../../lib/read-again.mjs";
import {bff} from "../../../../lib/clinical-bff";
import {call} from "../../../../lib/content/client";
import {medicationCall} from "../../../../lib/medication/client";
import {imaging} from "../../../../lib/imaging/client";
import {allergyCall} from "../../../../lib/allergies/client";
import {allergyGapWords,allergyName,allergyWords,readAllergySummary} from "../../../../lib/allergies/allergy-reading.mjs";
import {orderTests} from "../../../../lib/consultation/lab-test-names.mjs";
import {showTime} from "../../../../lib/facility-profile";
import {ConsultationDrawers,type DrawerPatient,type OrderFill} from "../../../consultation/ConsultationDrawers";
import {useVisitNote} from "../../../consultation/use-visit-note";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {CONSULT_PRESS} from "../../../encounters/consult-press";
import {PatientPicker,patientLabel,usePatientIdentities} from "../../../shared-pickers/pickers";
import type {OfferedExam} from "../../../imaging/OfferedImagingPicker";
import {latestReading} from "../../../../lib/clinical/vitals-line.mjs";
import {Acts,Btn,Drawer,Ic,cx,type Lang} from "./Kit";

export type OrderKind="rx"|"lab"|"img";
type Visit={encounterId:string;patientId:string;stage:string;startedAt?:string|null};
type Facts={place:{ward:string|null;bed:string|null}|"none"|"unread";allergies:string[];gap:string|null;weight:DrawerPatient["weight"];weightUnread:boolean;dx:DrawerPatient["activeDx"]};
const T={
 en:{title:"New order",again:"Order again",kinds:{rx:"Prescription",lab:"Laboratory",img:"Imaging"},kind:"What to order",patient:"Patient",reading:"Opening the form…",visit:"Which visit is it for?",started:"Started {t}",
  none:"This patient has no open visit, so nothing can be ordered yet. Consult the patient first.",failed:"The patient’s visits could not be read, so nothing can be ordered. Try again.",consult:"Consult",bed:"Bed",outpatient:"Outpatient",
  printTitle:"Print prescription",printReading:"Reading the prescription…",printFailed:"The prescription could not be read, so nothing can be printed. Close and try again.",
  rxSent:"Prescription saved.",labSent:"Laboratory order sent.",imgSent:"Imaging request sent."},
 fr:{title:"Nouvelle demande",again:"Demander à nouveau",kinds:{rx:"Ordonnance",lab:"Laboratoire",img:"Imagerie"},kind:"Que demander",patient:"Patient",reading:"Ouverture du formulaire…",visit:"Pour quelle consultation\u00a0?",started:"Commencée {t}",
  none:"Ce patient n’a pas de consultation ouverte\u00a0: rien ne peut encore être demandé. Consultez d’abord le patient.",failed:"Les consultations du patient n’ont pas pu être lues\u00a0: rien ne peut être demandé. Réessayez.",consult:"Consulter",bed:"Lit",outpatient:"Ambulatoire",
  printTitle:"Imprimer l’ordonnance",printReading:"Lecture de l’ordonnance…",printFailed:"L’ordonnance n’a pas pu être lue\u00a0: rien ne peut être imprimé. Fermez et réessayez.",
  rxSent:"Ordonnance enregistrée.",labSent:"Demande de laboratoire envoyée.",imgSent:"Demande d’imagerie envoyée."},
} as const;
const text=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():"";
const getJson=async(url:string):Promise<{status:number;body:Record<string,unknown>|null}>=>{
 const r=await fetchTwice(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}}),ok=r.status>=200&&r.status<300;
 return ok&&r.body===null?{status:0,body:null}:{status:r.status,body:ok?r.body as Record<string,unknown>:null};
};
/** What the form shows beside its fields: where the patient is, the allergies, the last weight and the diagnoses. A read that failed is said, never shown as "none". */
async function readFacts(patient:string,encounter:string,lang:Lang):Promise<Facts>{
 const [place,allergy,w,dx]=await Promise.all([getJson("/api/beds/proxy/placement/"+encounter),allergyCall<unknown>("GET","summary/"+patient),
  latestReading("/api/clinical/longitudinal/"+patient+"/"+encounter,["BODY_WEIGHT"],async a=>(await getJson(a)).body),getJson("/api/diagnoses/proxy/lineage/"+encounter)]);
 const read=allergy.ok?readAllergySummary(allergy.data,patient):null;
 const named=read?read.active.map(allergyName).filter(Boolean):[];
 const found=dx.body?.diagnoses;
 const ward=text(place.body?.ward)||null,bed=text(place.body?.bed)||null;
 return {place:place.status===404?"none":place.status!==200?"unread":ward||bed?{ward,bed}:"none",allergies:named,
  gap:!read?allergyGapWords("unread",lang):read.status==="none"||named.length?null:read.status==="present"?allergyWords({status:"present",summary:""},lang):allergyGapWords(read.why,lang),
  weight:w.ok&&w.v!==null&&w.at?{value:w.v,unit:w.u,at:showTime(w.at)}:null,weightUnread:!w.ok,
  dx:Array.isArray(found)?(found as Record<string,unknown>[]).filter(d=>d.status==="ACTIVE").map(d=>({code:text(d.code),display:text(d.display)})):null};
}
/** The tests or the examination of the earlier order. `missing` when it could not be read or is no longer offered: the doctor then chooses. */
async function readEarlier(kind:OrderKind,orderId:string,lang:Lang):Promise<OrderFill>{
 if(kind==="lab"){
  const r=await bff<Record<string,unknown>>("lab","GET","orders/"+orderId);
  const order=r.ok?(r.data.order&&typeof r.data.order==="object"?r.data.order as Record<string,unknown>:r.data):null;
  return {tests:order?orderTests(order).map(x=>x.code).filter(Boolean):[]};
 }
 const [r,list]=await Promise.all([imaging<Record<string,unknown>>("GET","requests/"+orderId),call<{items:OfferedExam[]}>("GET","stock-list/imaging/offered")]);
 const code=r.ok?text(r.data.procedureCode)||text(r.data.procedure_code):"",exam=code&&list.ok?list.data.items.find(x=>x.refCode===code):undefined;
 return {exam:exam?{exam,display:lang==="fr"&&exam.examFr?exam.examFr:exam.examEn}:null};
}

/** What the ordering form and the paper show of the patient. */
function drawerPatient(patient:string,encounter:string,who:Parameters<typeof patientLabel>[0],facts:Facts,lang:Lang):DrawerPatient{
 const t=T[lang],place=facts.place;
 return {patientId:patient,encounterId:encounter,name:patientLabel(who,lang),dob:null,age:who?.age??null,ageText:identityAge(who,lang),sex:/^m/i.test(who?.sex??"")?(lang==="fr"?"Masculin":"Male"):/^f/i.test(who?.sex??"")?(lang==="fr"?"Féminin":"Female"):"—",
  inBed:typeof place==="object"&&!!place.bed,wardBed:typeof place==="object"?[place.ward,place.bed?t.bed+" "+place.bed:""].filter(Boolean).join(" · "):place==="none"?t.outpatient:"—",
  weight:facts.weight,weightUnread:facts.weightUnread,allergies:facts.allergies,allergyGap:facts.gap,activeDx:facts.dx};
}

/** "Print prescription" of the Orders page: the same paper as in the consultation, for the visit the prescription was signed in. It reads only. */
export function PrescriptionPrint({lang,patient:given,orderId,onClose}:{lang:Lang;patient:string;orderId:string;onClose:()=>void}){
 const t=T[lang],patient=given.toLowerCase(),who=usePatientIdentities([patient])[patient];
 const [read,setRead]=useState<{encounter:string;facts:Facts}|"reading"|"failed">("reading"),note=useVisitNote(patient,"",false);
 useEffect(()=>{
  let live=true;setRead("reading");
  void (async()=>{
   const r=await medicationCall<Record<string,unknown>>("GET","detail/"+orderId),encounter=r.ok?text(r.data?.encounterId).toLowerCase():"";
   if(!encounter){if(live)setRead("failed");return;}
   const facts=await readFacts(patient,encounter,lang);
   if(live)setRead({encounter,facts});
  })();
  return()=>{live=false;};
 },[patient,orderId,lang]);
 if(typeof read==="string"||!who||who.loading)return <Drawer title={t.printTitle} onClose={onClose} lang={lang}>{read==="failed"?<p role="alert">{t.printFailed}</p>:<p role="status">{t.printReading}</p>}</Drawer>;
 return <ConsultationDrawers kind="print" paperKind="rx" locale={lang} patient={drawerPatient(patient,read.encounter,who,read.facts,lang)} note={note} onClose={onClose}
  onNoteSaved={()=>{}} onDxSaved={()=>{}} onRxSaved={()=>{}} onLabSaved={()=>{}} onImgSaved={()=>{}}/>;
}

export function OrderForPatient({lang,kind:first="rx",patient:given="",orderId="",onClose,onSent}:{lang:Lang;kind?:OrderKind;/** "" asks for the patient. */patient?:string;/** The earlier order to fill the form from. */orderId?:string;onClose:()=>void;
 /** After a confirmed order: the list is read again. */onSent:(message:string)=>void}){
 const t=T[lang],[kind,setKind]=useState<OrderKind>(first),[patient,setPatient]=useState(given.toLowerCase());
 const [visits,setVisits]=useState<Visit[]|"reading"|"failed">("reading"),[turn,setTurn]=useState(0),[encounter,setEncounter]=useState("");
 const [facts,setFacts]=useState<Facts|null>(null),[fill,setFill]=useState<OrderFill|null>(null);
 const who=usePatientIdentities(patient?[patient]:[])[patient],note=useVisitNote(patient,encounter,false);
 useEffect(()=>{
  setVisits("reading");setEncounter("");setFacts(null);
  if(!patient)return;
  let live=true;
  void bff<{items:Visit[]}>("beds","GET","encounter-worklist-patient/"+patient).then(r=>{
   if(!live)return;
   if(!r.ok||!Array.isArray(r.data?.items)){setVisits("failed");return;}
   const open=r.data.items.filter(v=>v.patientId===patient&&(v.stage==="ACTIVE"||v.stage==="DISCHARGE_PLANNED"));
   setVisits(open);if(open.length===1)setEncounter(open[0].encounterId);
  });
  return()=>{live=false;};
 },[patient,turn]);
 useEffect(()=>{
  setFacts(null);setFill(null);
  if(!patient||!encounter)return;
  let live=true;
  void Promise.all([readFacts(patient,encounter,lang),orderId&&kind!=="rx"?readEarlier(kind,orderId,lang):null]).then(([f,x])=>{if(live){setFill(x);setFacts(f);}});
  return()=>{live=false;};
 // The kind only matters for an earlier order, and that one never changes.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[patient,encounter,orderId,lang]);
 // One object for the whole life of the form: the prescribing form fills itself once for each new object.
 const again=useMemo(()=>orderId&&kind==="rx"?{orderId,turn:1}:null,[orderId,kind]);
 if(patient&&encounter&&facts){
  const shown=drawerPatient(patient,encounter,who,facts,lang);
  return <ConsultationDrawers kind={kind} locale={lang} patient={shown} note={note} again={again} fill={fill} onClose={onClose} onNoteSaved={()=>{}} onDxSaved={()=>{}}
   onRxSaved={()=>onSent(t.rxSent)} onLabSaved={()=>onSent(t.labSent)} onImgSaved={()=>onSent(t.imgSent)}/>;
 }
 return <Drawer title={orderId?t.again:t.title} onClose={onClose} lang={lang}>
  {!orderId&&<div role="group" aria-label={t.kind} className={cx.acts}>{([["rx",PillIcon],["lab",FlaskConical],["img",Radiation]] as const).map(([key,icon])=>
   <button key={key} type="button" className={cx.sm+(kind===key?" "+cx.p:"")} aria-pressed={kind===key} onClick={()=>setKind(key)}><Ic icon={icon}/>{t.kinds[key]}</button>)}</div>}
  {!given&&<PatientPicker id="no-patient" lang={lang} label={t.patient} value={patient} onChange={v=>setPatient(v.toLowerCase())}/>}
  {patient&&(visits==="failed"?<><p role="alert">{t.failed}</p><Acts><Btn icon={RefreshCw} onClick={()=>setTurn(n=>n+1)}>{lang==="fr"?"Réessayer":"Try again"}</Btn></Acts></>
   :visits==="reading"||encounter?<p role="status">{t.reading}</p>
   :visits.length===0?<><p role="status">{t.none}</p><Acts><PatientTaskLink screen="M05-S01" query={CONSULT_PRESS} patient={patient} className={cx.sm+" "+cx.p}><Ic icon={Stethoscope}/>{t.consult}</PatientTaskLink></Acts></>
   :<div role="group" aria-label={t.visit}><p><b>{t.visit}</b></p><Acts>{visits.map(v=><Btn key={v.encounterId} icon={Stethoscope} onClick={()=>setEncounter(v.encounterId)}>{t.started.replace("{t}",v.startedAt?showTime(v.startedAt):"—")}</Btn>)}</Acts></div>)}
 </Drawer>;
}
