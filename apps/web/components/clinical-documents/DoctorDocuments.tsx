"use client";
/**
 * The doctor's Clinical documents page (2-doctor.html, menu "Clinical documents"): the drawn page alone. The document records, the document
 * content and the notes to sign used to be a row of tabs above the heading; they stand in the heading card's More button, each with a way back.
 */
import {startTransition,useState,type ReactNode} from "react";
import {ArrowLeft,Files,FileText,PenLine} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {PageMore,type MoreItem} from "../dashboards/doctor/PageMore";
import more from "../dashboards/doctor/drawn-more.module.css";
import ClinicalDocuments from "./ClinicalDocuments";

export type DocumentSection={id:string;labelEn:string;labelFr:string;content:ReactNode};
const ICONS:Record<string,MoreItem["icon"]>={records:Files,content:FileText,notes:PenLine};

export default function DoctorDocuments({sections}:{sections:readonly DocumentSection[]}){
 const [shell]=useShellLanguage(),lang=shell==="fr"?"fr":"en",[open,setOpen]=useState<string|null>(null);
 // A transition: the section loads its own code, and the open page stays until it is ready.
 const show=(id:string|null)=>startTransition(()=>setOpen(id)),section=sections.find(x=>x.id===open);
 if(section)return <div className={more.behind} data-documents-section={section.id}>
  <button type="button" className={"button-secondary "+more.back} onClick={()=>show(null)}><ArrowLeft aria-hidden="true"/>{lang==="fr"?"Retour à : Documents cliniques":"Back to Clinical documents"}</button>
  {section.content}
 </div>;
 return <ClinicalDocuments pageMore={byPatient=><PageMore lang={lang} items={[byPatient,...sections.map(x=>({key:x.id,icon:ICONS[x.id],label:lang==="fr"?x.labelFr:x.labelEn,onClick:()=>show(x.id)}))]}/>}/>;
}
