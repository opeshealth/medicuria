"use client";
/**
 * The drawn documents of one patient (3-nurse.html, doc()): Patient wristband (80mm), Patient chart summary, Vital signs chart, Medication
 * administration record and Nursing care plan, filled from the reads the nurse's Patient record already uses. They open in the finished print
 * preview (paper, language, print, export, signature lines, copy number). Nothing is stored here.
 * A document is prepared when it is asked for, from fresh reads; when a part cannot be read it is not opened, so no paper is ever incomplete
 * without saying so. The other drawn documents stay in Reports as the hospital's blank templates.
 */
import {useEffect,useRef,useState,type ReactNode} from "react";
import {WordIcon} from "../ui/WordIcon";
import {Eye,Printer,QrCode,type LucideIcon} from "lucide-react";
import qrcode from "qrcode-generator";
import {SheetDialog,type Paper,type Sheet} from "../dashboards/office/ReceptionOutputs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {bff} from "../../lib/clinical-bff";
import {nursingCall} from "../../lib/nursing/client";
import {medicationCall} from "../../lib/dose-administration/client";
import {stateLabel} from "../../lib/clinical/server-message";
import {patientQrPayload} from "../../lib/consultation/patient-card.mjs";
import {sexShort} from "../../lib/registry/patient-search";
import {patientRef} from "../../lib/dashboards/nurse.mjs";
import {OBSERVATION_CODES} from "../../lib/care-chart/care-chart.mjs";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {staffName} from "../notes/use-staff-names";
import {useWardStaff} from "./use-ward-staff";
import {listClass} from "./NurseKit";
import {VOID_STATES,readCode,type Reading} from "./WardRound";
import {WARD_ROUND_TEXT} from "./ward-round.mjs";

type Lang="en"|"fr";
type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const obj=(v:unknown):Json=>v&&typeof v==="object"&&!Array.isArray(v)?v as Json:{};
const objs=(v:unknown):Json[]=>Array.isArray(v)?v.map(obj):[];
const CODES=["BODY_TEMPERATURE","BP_SYSTOLIC","BP_DIASTOLIC","HEART_RATE","RESPIRATORY_RATE","SPO2_ROOM_AIR","SPO2_ON_OXYGEN","CONSCIOUSNESS_AVPU","PAIN_SCORE"] as const;

const TEXT={
 en:{wristband:"Print wristband",chart:"Print chart",preview:"Preview",documents:"Documents for this patient",document:"Document",paper:"Paper",action:"Action",preparing:"Preparing the document…",
  failed:"The document was not opened: a part of the record could not be read. Try again.",
  band:"Patient wristband",summary:"Patient chart summary",vitals:"Vital signs chart",mar:"Medication administration record",care:"Nursing care plan",
  patient:"Patient",sex:"Sex",years:"years",location:"Location",allergy:"Allergy",noAllergy:"No known allergy",notRecorded:"Not recorded",qr:"QR code of this patient's record",
  time:"Time",by:"By",item:"Item",observation:"Observation",vitalSigns:"Vital signs",conscious:"Consciousness",none:"None",
  medicine:"Medicine",dose:"Dose",route:"Route",due:"Due",outcome:"Given / outcome",state:"State",problem:"Problem",goal:"Goal",actions:"Actions",review:"Review",
  nurse:"Nurse",witness:"Witness if required",author:"Author",approver:"Approver"},
 fr:{wristband:"Imprimer le bracelet",chart:"Imprimer le dossier",preview:"Aperçu",documents:"Documents de ce patient",document:"Document",paper:"Papier",action:"Action",preparing:"Préparation du document…",
  failed:"Le document n’a pas été ouvert : une partie du dossier n’a pas pu être lue. Réessayez.",
  band:"Bracelet d’identité",summary:"Résumé du dossier",vitals:"Feuille de surveillance",mar:"Feuille d’administration des médicaments",care:"Plan de soins infirmiers",
  patient:"Patient",sex:"Sexe",years:"ans",location:"Lieu",allergy:"Allergie",noAllergy:"Aucune allergie connue",notRecorded:"Non renseigné",qr:"Code QR du dossier de ce patient",
  time:"Heure",by:"Par",item:"Objet",observation:"Observation",vitalSigns:"Constantes",conscious:"Conscience",none:"Néant",
  medicine:"Médicament",dose:"Dose",route:"Voie",due:"Prévu",outcome:"Réel / issue",state:"État",problem:"Problème",goal:"Objectif",actions:"Actions",review:"Revue",
  nurse:"Infirmier(ère)",witness:"Témoin si requis",author:"Auteur",approver:"Approbateur"},
} as const;
type DocId="band"|"summary"|"vitals"|"mar"|"care";
const PAPER:Record<DocId,Paper>={band:"80mm",summary:"A4",vitals:"A4",mar:"A4",care:"A4"};
type Filled={id:DocId;where:string;readings:Reading[];doses:Json[];plans:Json[]};
const code=(v:unknown)=>str(v).split(" | ").pop()??"";

/** Reads what one document needs, or null when any part could not be read. */
async function fill(id:DocId,pid:string,enc:string,live:()=>boolean):Promise<Filled|null>{
 const out:Filled={id,where:"",readings:[],doses:[],plans:[]};
 // The bed is a help on the paper, not part of the record: without it the place shows a dash.
 const place=await bff<{patientId?:string;ward?:string;bed?:string}>("beds","GET","placement/"+enc);
 if(place.ok&&place.data?.patientId?.toLowerCase()===pid)out.where=[str(place.data.ward),str(place.data.bed)].filter(Boolean).join(" · ");
 if(id==="summary"||id==="vitals"){
  const reads=await Promise.all(CODES.map(c=>readCode(pid,enc,c,live)));
  if(reads.some(r=>r===null))return null;
  out.readings=reads.flatMap(r=>r??[]);
 }
 if(id==="summary"||id==="mar"){
  const r=await medicationCall<{doses?:unknown}>("GET","mar/"+pid);
  if(!r.ok||!Array.isArray(r.data.doses))return null;
  out.doses=objs(r.data.doses);
 }
 if(id==="care"){
  const r=await nursingCall("GET","encounters/"+enc+"/care-plans");
  if(!r.ok||!Array.isArray(r.data.carePlans))return null;
  for(const p of objs(r.data.carePlans)){
   const d=await nursingCall("GET","care-plans/"+str(p.planId).toLowerCase());
   if(!d.ok||!Array.isArray(d.data.revisions))return null;
   out.plans.push({...p,content:objs(d.data.revisions).at(-1)?.content});
  }
 }
 return out;
}

/** The documents of one patient: prepares a document, shows its preview, says so when it cannot. */
function usePatientDocuments(patientId:string,encounterId:string){
 useFacilityProfile();
 const [shell]=useShellLanguage(),lang:Lang=shell==="fr"?"fr":"en",t=TEXT[lang];
 const pid=patientId.toLowerCase(),enc=encounterId.toLowerCase();
 const who=usePatientIdentities([pid])[pid],allergyEn=usePatientAllergyStatus(pid,"en"),allergyFr=usePatientAllergyStatus(pid,"fr"),staff=useWardStaff();
 const [busy,setBusy]=useState<DocId|null>(null),[failed,setFailed]=useState(false),[doc,setDoc]=useState<Filled|null>(null);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const open=async(id:DocId)=>{
  if(busy)return;
  setBusy(id);setFailed(false);
  const filled=await fill(id,pid,enc,()=>mounted.current).catch(()=>null);
  if(!mounted.current)return;
  setBusy(null);setDoc(filled);setFailed(!filled);
 };
 /** One document in one language; the preview joins both on the FR + EN paper. */
 const make=(d:Filled)=>(l:Lang):Sheet=>{
  const x=TEXT[l],allergy=l==="fr"?allergyFr:allergyEn,round=WARD_ROUND_TEXT[l] as Record<string,string>;
  const facts:[string,string][]=[[x.patient,[who?.name??"—",patientRef(pid)].join(" · ")],
   [x.sex,[sexShort(who?.sex,l)||x.notRecorded,who?.age!=null?who.age+" "+x.years:""].filter(Boolean).join(" · ")],[x.location,d.where||"—"],
   [x.allergy,allergy.status==="present"?allergy.summary:allergy.status==="none"?x.noAllergy:allergyGapWords(allergy.why,l)]];
  const meta=<div className="cx-meta" key="meta">{facts.flatMap(([k,v])=>[<span key={k}>{k}</span>,<b key={k+"-v"}>{v}</b>])}</div>;
  const table=(key:string,head:string[],rows:string[][])=><table className="cx-items" key={key}><thead><tr>{head.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
   <tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,k)=><td key={k}>{c}</td>)}</tr>):<tr><td colSpan={head.length}>{x.none}</td></tr>}</tbody></table>;
  const label=(c:string)=>{const o=OBSERVATION_CODES.find(y=>y.code===c);return c==="CONSCIOUSNESS_AVPU"?x.conscious:o?(l==="fr"?o.fr:o.en):c;};
  const words=(r:Reading)=>label(r.code)+" "+(r.code==="CONSCIOUSNESS_AVPU"?round["opt_"+r.value]??r.value:r.value+(r.unit?" "+r.unit:""))+(VOID_STATES.includes(r.status)?" ("+stateLabel(r.status,l)+")":"");
  const times=[...new Set(d.readings.map(r=>r.measuredAt))].sort((a,b)=>Date.parse(a)-Date.parse(b));
  const chartHead=[x.time,x.by,x.item,x.observation];
  const chart=times.map(at=>{const set=d.readings.filter(r=>r.measuredAt===at);
   return [showTime(at,{zone:true}),[...new Set(set.map(r=>r.author).filter((a):a is string=>!!a))].map(a=>staffName(staff,a,l)).join(", ")||"—",x.vitalSigns,set.map(words).join(" · ")];});
  const time=(v:unknown)=>str(v)?showTime(str(v),{zone:true}):"—";
  const medicine=(r:Json)=>str(r.medicationDisplay)||"—",state=(r:Json)=>stateLabel(str(r.status),l);
  const sheet=(title:string,head:string[],rows:string[][],signs:string[],body:ReactNode):Sheet=>({title,file:d.id+"-"+patientRef(pid),head,rows,signs,body,record:{documentType:"NURSING_SHEET",subjectRef:pid,documentRef:"nurse-"+d.id+":"+pid}});
  if(d.id==="band"){
   const payload=patientQrPayload(pid);let image:ReactNode=null;
   // eslint-disable-next-line @next/next/no-img-element -- a data image, nothing to optimise
   if(payload){const q=qrcode(0,"M");q.addData(payload);q.make();image=<div key="qr" style={{textAlign:"center"}}><img src={q.createDataURL(4,0)} alt={x.qr} width={112} height={112}/></div>;}
   return sheet(x.band,[],facts,[],<>{meta}{image}</>);
  }
  if(d.id==="care"){
   const head=[x.problem,x.goal,x.actions,x.review,x.state];
   const lines=(v:unknown)=>objs(v).map(g=>str(g.description)).filter(Boolean).join("; ")||"—";
   const rows=d.plans.map(p=>{const c=obj(p.content);return [str(c.title)||"—",lines(c.goals),lines(c.activities),str(c.reviewDate)||"—",stateLabel(str(p.status),l)];});
   return sheet(x.care,head,rows,[x.author,x.approver],<>{meta}{table("care",head,rows)}</>);
  }
  if(d.id==="mar"){
   const head=[x.due,x.medicine,x.dose,x.route,x.outcome];
   const rows=d.doses.map(r=>[time(r.scheduledAt),medicine(r),[str(r.doseValue),code(r.unit)].filter(Boolean).join(" ")||"—",code(r.route)||"—",[str(obj(r.record).occurredAt)?time(obj(r.record).occurredAt):"",state(r)].filter(Boolean).join(" · ")]);
   return sheet(x.mar,head,rows,[x.nurse,x.witness],<>{meta}{table("mar",head,rows)}</>);
  }
  if(d.id==="vitals")return sheet(x.vitals,chartHead,chart,[x.nurse],<>{meta}{table("vitals",chartHead,chart)}</>);
  const doses=d.doses.map(r=>[medicine(r),code(r.route)||"—",time(r.scheduledAt),state(r)]);
  return sheet(x.summary,chartHead,[...chart,...doses],[x.nurse],<>{meta}{table("chart",chartHead,chart)}{table("doses",[x.medicine,x.route,x.due,x.state],doses)}</>);
 };
 const host=<>
  <span role={failed?"alert":"status"} className={failed?"cx-note urg":"visually-hidden"}>{failed?t.failed:busy?t.preparing:""}</span>
  {doc&&<div className="rc-sheet-host"><SheetDialog make={make(doc)} lang={lang} paper={PAPER[doc.id]} onClose={()=>setDoc(null)}/></div>}
 </>;
 return {t,busy,open,host};
}

/** The two drawn buttons in the head of the Patient record: Print wristband and Print chart. */
export function NursePatientPrintButtons({patientId,encounterId}:{patientId:string;encounterId:string}){
 const {t,busy,open,host}=usePatientDocuments(patientId,encounterId);
 const buttons:[DocId,string,LucideIcon][]=[["band",t.wristband,QrCode],["summary",t.chart,Printer]];
 return <>{buttons.map(([id,label,Icon])=><button key={id} type="button" className="button-secondary" disabled={!!busy} aria-busy={busy===id||undefined} onClick={()=>void open(id)} data-nurse-patient-print={id}><Icon aria-hidden="true"/><span>{label}</span></button>)}{host}</>;
}

/** The drawn "Documents for this patient" list of the Documents tab: Document, Paper, Preview. */
export function NursePatientDocuments({patientId,encounterId}:{patientId:string;encounterId:string}){
 const {t,busy,open,host}=usePatientDocuments(patientId,encounterId);
 return <section className="cx-card" aria-labelledby="nurse-patient-docs" data-nurse-patient-documents="">
  <h2 id="nurse-patient-docs">{t.documents}</h2>
  <table className={listClass} aria-labelledby="nurse-patient-docs"><thead><tr><th scope="col"><WordIcon words={t.document}/>{t.document}</th><th scope="col"><WordIcon words={t.paper}/>{t.paper}</th><th scope="col"><WordIcon words={t.action}/>{t.action}</th></tr></thead>
   <tbody>{(Object.keys(PAPER) as DocId[]).map(id=><tr key={id}><td data-label={t.document}><b>{TEXT.en[id]}</b><small lang="fr">{TEXT.fr[id]}</small></td><td data-label={t.paper}>{PAPER[id]}</td>
    <td data-label={t.action}><button type="button" className="button-secondary" disabled={!!busy} aria-busy={busy===id||undefined} onClick={()=>void open(id)} data-nurse-patient-document={id}><Eye aria-hidden="true"/><span>{t.preview}</span></button></td></tr>)}</tbody></table>
  {host}
 </section>;
}
