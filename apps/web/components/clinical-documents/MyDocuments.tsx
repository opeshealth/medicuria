"use client";
/**
 * "Clinical documents" before a patient is chosen (2-doctor.html, D267): the documents the doctor wrote, over all patients: Number, Document,
 * Patient, Date, State, Open; the tabs All, Draft and Signed with the counts of the whole list; ten rows a page.
 * The rows, numbers, states and counts come from the clinical service (own notes, drafts included, V1177); the names from the registry.
 */
import {useState} from "react";
import {ArrowLeft,ArrowRight,CalendarDays,Files,FileSignature,FileText,Hash,ListTree,Lock,MousePointerClick,PenLine,User} from "lucide-react";
import {useJsonRead} from "../dashboards/doctor/DrawnMore";
import {DrawnCard,DrawnTabs,ThIcon,drawn} from "../dashboards/doctor/DrawnPage";
import {StateMessage} from "../dashboards/kit";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {stateLabel} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import {rowFacts} from "../../lib/consultation/queue-row-words.mjs";
import {documentNo,ownDocumentsUrl,parseOwnDocuments,useDocumentTitles,type OwnDocument} from "../../lib/clinical-documents/own-documents";
import styles from "./clinical-documents.module.css";
import {noteTitle} from "../../lib/clinical-documents/note-title";

const SIZE=10;
const TEXT={
 en:{title:"My documents",tabs:"Document state",all:"All",draft:"Draft",signed:"Signed",number:"Number",document:"Document",patient:"Patient",date:"Date",state:"State",action:"Action",open:"Open",
  untitled:"Untitled note",hidden:"Confidential",showing:"Showing {a}–{b} of {n}",previous:"Previous",next:"Next",loading:"Reading your documents…",failed:"Your documents could not be read. Try again.",
  denied:"Your account may not read clinical documents.",login:"Your session has ended. Sign in again.",empty:"You have written no document in this list yet.",loadingName:"Loading name…",noName:"Name not known"},
 fr:{title:"Mes documents",tabs:"État du document",all:"Tous",draft:"Brouillon",signed:"Signé",number:"Numéro",document:"Document",patient:"Patient",date:"Date",state:"État",action:"Action",open:"Ouvrir",
  untitled:"Note sans titre",hidden:"Confidentiel",showing:"Affichage de {a} à {b} sur {n}",previous:"Précédent",next:"Suivant",loading:"Lecture de vos documents…",failed:"Vos documents n’ont pas pu être lus. Réessayez.",
  denied:"Votre compte ne peut pas lire les documents cliniques.",login:"Votre session est terminée. Reconnectez-vous.",empty:"Vous n’avez encore écrit aucun document dans cette liste.",loadingName:"Chargement du nom…",noName:"Nom inconnu"},
} as const;

export function MyDocuments({lang,again,onOpen}:{lang:"en"|"fr";again:number;onOpen:(row:OwnDocument,title:string,confidential:boolean)=>void}){
 const t=TEXT[lang];
 const [state,setState]=useState<"all"|"draft"|"signed">("all"),[page,setPage]=useState(0);
 const read=useJsonRead(ownDocumentsUrl({state,page,size:SIZE}),parseOwnDocuments,again);
 const items=read.data?.items??[],total=read.data?.total??0,counts=read.data?.counts;
 const titles=useDocumentTitles(items),who=usePatientIdentities(items.map(x=>x.patientId.toLowerCase()));
 const choose=(k:"all"|"draft"|"signed")=>{setState(k);setPage(0);};
 return <>
  <DrawnTabs idPrefix="md" label={t.tabs} active={state} onChange={choose} tabs={[{key:"all",label:t.all,icon:Files,count:counts?.all},{key:"draft",label:t.draft,icon:PenLine,count:counts?.draft},
   {key:"signed",label:t.signed,icon:FileSignature,count:counts?.signed}]}/>
  <DrawnCard icon={FileText} title={t.title} titleId="md-list-h" className={styles.list} data-my-documents="">
   <div aria-live="polite">
    {!read.data&&read.phase==="reading"&&<StateMessage kind="loading" message={t.loading} lang={lang}/>}
    {read.phase==="login"&&<StateMessage kind="login" message={t.login} lang={lang}/>}
    {read.phase==="denied"&&<StateMessage kind="denied" message={t.denied} lang={lang}/>}
    {(read.phase==="failed"||read.phase==="off")&&<StateMessage kind="unavailable" message={t.failed} lang={lang}/>}
    {read.phase==="ready"&&items.length===0&&<StateMessage kind="empty" message={t.empty} lang={lang}/>}
   </div>
   {read.data&&items.length>0&&<div className="list-rows-wrap" id={"md-panel-"+state} role="tabpanel" aria-labelledby={"md-tab-"+state}>
    <table className={"list-rows "+drawn.list}><caption className="visually-hidden">{t.title}</caption>
     <thead><tr><th scope="col"><ThIcon icon={Hash}/>{t.number}</th><th scope="col"><ThIcon icon={FileText}/>{t.document}</th><th scope="col"><ThIcon icon={User}/>{t.patient}</th>
      <th scope="col"><ThIcon icon={CalendarDays}/>{t.date}</th><th scope="col"><ThIcon icon={ListTree}/>{t.state}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
     <tbody>{items.map(x=>{const row=titles[x.noteId.toLowerCase()],title=row?noteTitle(row.title,lang):t.untitled,p=who[x.patientId.toLowerCase()],signed=x.status==="SIGNED"||x.status==="AMENDED";
      return <tr key={x.noteId}>
       <td data-label={t.number} className="tabular">{documentNo(x.documentNumber)}</td>
       <td data-primary="" data-label={t.document}><span className={styles.docTitle}>{row?.confidential?<Lock className="icon-md" aria-label={t.hidden}/>:<FileText className="icon-md" aria-hidden="true"/>}<span>{title}</span></span></td>
       <td data-label={t.patient}><span className={styles.docText}><b>{p?.loading?t.loadingName:p?.name??t.noName}</b><span className="text-helper">{p&&!p.loading?rowFacts({administrativeSex:p.sex??null,ageYears:p.age,ageMonths:p.ageMonths,ageEstimated:p.ageEstimated},lang):""}</span></span></td>
       <td data-time="" data-label={t.date}>{showTime(x.signedAt??x.writtenAt)}</td>
       <td data-label={t.state}><span className={drawn.pill} data-tone={signed?"good":x.status==="ENTERED_IN_ERROR"?"urgent":"warning"}>{x.status?stateLabel(x.status,lang):"—"}</span></td>
       <td data-action=""><button type="button" className={"button-open "+styles.rowOpen} aria-haspopup="dialog" aria-label={t.open+": "+documentNo(x.documentNumber)+" "+title} onClick={()=>onOpen(x,title,row?.confidential===true)}><FileText aria-hidden="true"/>{t.open}</button></td>
      </tr>;})}</tbody></table></div>}
   {read.data&&total>0&&<div className={styles.createActs}>
    <span aria-live="polite">{t.showing.replace("{a}",String(items.length?page*SIZE+1:0)).replace("{b}",String(page*SIZE+items.length)).replace("{n}",String(total))}</span>
    <button type="button" className="button-secondary" disabled={page===0||read.phase==="reading"} onClick={()=>setPage(n=>Math.max(0,n-1))}><ArrowLeft aria-hidden="true"/>{t.previous}</button>
    <button type="button" className="button-secondary" disabled={(page+1)*SIZE>=total||read.phase==="reading"} onClick={()=>setPage(n=>n+1)}><ArrowRight aria-hidden="true"/>{t.next}</button>
   </div>}
  </DrawnCard>
 </>;
}
