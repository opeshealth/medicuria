"use client";
/**
 * 2-doctor.html <TPL> "Issue a document": the three drawn steps (1 Fill, 2 Check, 3 Signed and given), the drawn Patient and Document fields,
 * Check the document, Sign and issue, Change and Save draft. The document kinds are the drawing's list (key, English, French, group).
 * No document template service yet (owner order 14 December 2026: on, not wired): the last step says plainly that nothing was saved.
 */
import {useId,useState} from "react";
import {Check,Eye,PenLine,Save,Signature} from "lucide-react";
import d from "../drawing.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";
import {NOT_CONNECTED,type NyLang} from "../results/not-yet";

/** [key, English, French, group] in the drawing's order. */
export const DOCUMENT_KINDS:[string,string,string,string][]=[
 ["rx","Prescription","Ordonnance médicale","Prescriptions & orders"],
 ["lab","Laboratory request","Demande d'examens de laboratoire","Prescriptions & orders"],
 ["img","Imaging request","Demande d'imagerie","Prescriptions & orders"],
 ["blood","Blood product request","Demande de produits sanguins","Prescriptions & orders"],
 ["note","Consultation note","Note de consultation","Notes"],
 ["visit","Encounter summary","Résumé de consultation","Notes"],
 ["round","Ward round record","Fiche de visite","Notes"],
 ["labres","Laboratory result report","Compte rendu de laboratoire","Results"],
 ["imgres","Radiology report","Compte rendu de radiologie","Results"],
 ["cert","Medical certificate (sick leave)","Certificat médical (arrêt de travail)","Certificates & letters"],
 ["ref","Referral letter","Lettre de transfert","Certificates & letters"],
 ["death","Death documentation worksheet","Fiche de documentation du décès","Certificates & letters"],
 ["adm","Admission assessment","Évaluation d'admission","Inpatient"],
 ["dis","Discharge summary","Résumé de sortie","Inpatient"],
 ["consent","Informed consent for a procedure","Consentement éclairé","Inpatient"],
 ["appt","Appointment slip","Convocation","Appointments"],
 ["own","My activity report","Mon rapport d'activité","Reports"],
 ["queue","Today's patient list","Liste des patients du jour","Reports"],
 ["hand","Clinical handover sheet","Fiche de relève","Reports"],
];
const GROUP_FR:Record<string,string>={"Prescriptions & orders":"Ordonnances et demandes",Notes:"Notes",Results:"Résultats","Certificates & letters":"Certificats et lettres",
 Inpatient:"Hospitalisation",Appointments:"Rendez-vous",Reports:"Rapports"};

const W={
 en:{title:"Issue a document",steps:["1 Fill","2 Check","3 Signed and given"],patient:"Patient",document:"Document",text:"Text",check:"Check the document",
  sign:"Sign and issue",change:"Change",draft:"Save draft",notSigned:"Not yet signed",choosePatient:"Choose a patient first",close:"Close"},
 fr:{title:"Établir un document",steps:["1 Remplir","2 Vérifier","3 Signé et remis"],patient:"Patient",document:"Document",text:"Texte",check:"Vérifier le document",
  sign:"Signer et remettre",change:"Modifier",draft:"Enregistrer le brouillon",notSigned:"Pas encore signé",choosePatient:"Choisissez d’abord un patient",close:"Fermer"},
};

export function IssueDocument({open,lang,onClose}:{open:boolean;lang:NyLang;onClose:()=>void}){
 const w=W[lang],ids=useId();
 const [step,setStep]=useState(1),[patient,setPatient]=useState(""),[kind,setKind]=useState("cert"),[text,setText]=useState(""),[said,setSaid]=useState(""),[need,setNeed]=useState("");
 const k=DOCUMENT_KINDS.find(x=>x[0]===kind)??DOCUMENT_KINDS[9];
 const title=lang==="fr"?k[2]:k[1];
 const close=()=>{setStep(1);setPatient("");setText("");setSaid("");setNeed("");onClose();};
 const toCheck=()=>{if(!patient.trim()){setNeed(w.choosePatient);return;}setNeed("");setStep(2);};
 const groups=[...new Set(DOCUMENT_KINDS.map(x=>x[3]))];
 const pill=(i:number)=>step===i+1?d.rou:step>i+1?d.ok:undefined;
 return <DrawnSidePanel open={open} title={w.title} closeLabel={w.close} onClose={close} width={step===1?720:1000}>
  <ol style={{display:"flex",gap:8,marginBottom:14,listStyle:"none",padding:0,flexWrap:"wrap"}} aria-label={w.title}>
   {w.steps.map((s,i)=><li key={s} className={[d.pill,pill(i)].filter(Boolean).join(" ")} aria-current={step===i+1?"step":undefined}>{s}</li>)}</ol>
  {step===1?<form noValidate onSubmit={e=>{e.preventDefault();toCheck();}}>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:14}}>
    <div><label className={d.label} htmlFor={ids+"p"}>{w.patient}</label><input id={ids+"p"} className={d.in} value={patient} maxLength={200} onChange={e=>setPatient(e.target.value)}/></div>
    <div><label className={d.label} htmlFor={ids+"k"}>{w.document}</label><select id={ids+"k"} className={d.in} value={kind} onChange={e=>setKind(e.target.value)}>
     {groups.map(g=><optgroup key={g} label={lang==="fr"?GROUP_FR[g]??g:g}>{DOCUMENT_KINDS.filter(x=>x[3]===g).map(x=><option key={x[0]} value={x[0]}>{lang==="fr"?x[2]:x[1]}</option>)}</optgroup>)}</select></div>
    <div style={{gridColumn:"1/-1"}}><label className={d.label} htmlFor={ids+"t"}>{w.text}</label><textarea id={ids+"t"} className={d.in} style={{minHeight:120}} maxLength={8192} value={text} onChange={e=>setText(e.target.value)}/></div>
   </div>
   {need&&<p className={d.pill+" "+d.warn} role="alert" style={{height:"auto",whiteSpace:"normal",padding:8,marginTop:12}}>{need}</p>}
   <div style={{display:"flex",justifyContent:"flex-end",marginTop:18}}><button type="submit" className={d.sm+" "+d.p}><Eye aria-hidden="true"/>{w.check}</button></div>
  </form>
  :<div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) 230px",gap:18,alignItems:"start"}}>
   <div className={d.sheet} data-doc-sheet="">
    <b className={d.sheetTitle} style={{display:"block",textAlign:"center",textTransform:"uppercase"}}>{title}</b>
    <p><b>{patient}</b></p>
    <p style={{whiteSpace:"pre-wrap"}}>{text||"—"}</p>
    <p className={d.g}>{w.notSigned}</p>
   </div>
   <div style={{display:"grid",gap:8}}>
    <button type="button" className={d.sm+" "+d.p} disabled={!!said} onClick={()=>{setStep(3);setSaid(NOT_CONNECTED[lang]);}}><Signature aria-hidden="true"/>{w.sign}</button>
    <button type="button" className={d.sm} disabled={!!said} onClick={()=>setStep(1)}><PenLine aria-hidden="true"/>{w.change}</button>
    <button type="button" className={d.sm} disabled={!!said} onClick={()=>setSaid(NOT_CONNECTED[lang])}><Save aria-hidden="true"/>{w.draft}</button>
    {said&&<p className={d.pill+" "+d.warn} role="status" data-not-connected style={{height:"auto",whiteSpace:"normal",padding:8}}><Check aria-hidden="true"/>{said}</p>}
   </div>
  </div>}
 </DrawnSidePanel>;
}
