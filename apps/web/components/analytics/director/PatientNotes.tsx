/**
 * Signed notes of one patient, for the hospital director. Shown only when an administrator opened this in the hospital settings; it is closed by default.
 * Reading only. The clinical service checks the setting and the patient's consent each time, and records every opening in the audit log.
 */
import {Eye,FileText,Search,X} from "lucide-react";
import {type FormEvent,useState} from "react";
import {Btn,Card,Empty,Kv,Row,Table} from "../../dashboards/dw/dw";
import {showTime} from "../../../lib/facility-profile";
import {sectionLabel} from "../../../lib/clinical-documents/clinical-documents.mjs";
import {opsCsrf,useRead} from "./shared";

const URL_="/api/hospital-settings/proxy/director-notes";
type Line={encounterId:string;noteId:string;title:string;author:string;signedAt:string};
type Note=Line&{body:string;sections:Record<string,string>};
type Refused={refused:string};
/** One reading. The patient's number goes in the body, never in the address. */
async function ask<T>(body:Record<string,string>):Promise<T|Refused>{
 try{
  const r=await fetch(URL_,{method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":opsCsrf()},body:JSON.stringify(body)});
  const b=await r.json().catch(()=>null) as Record<string,unknown>|null;
  return r.ok&&b?b as T:{refused:String(b?.code??b?.error??"unavailable")};
 }catch{return {refused:"unavailable"};}
}
const isRefused=(x:unknown):x is Refused=>!!x&&typeof x==="object"&&"refused" in x;

export function PatientNotes({tr,personName}:{tr:(en:string,fr:string)=>string;personName:(id:unknown)=>string}){
 const open=useRead(URL_,true,b=>typeof (b as {open?:unknown}|null)?.open==="boolean"?(b as {open:boolean}).open:null);
 const [number,setNumber]=useState(""),[shown,setShown]=useState(""),[busy,setBusy]=useState(false),[problem,setProblem]=useState("");
 const [list,setList]=useState<{notes:Line[];more:boolean}|null>(null),[note,setNote]=useState<Note|null>(null);
 // Closed, another job, or not readable: nothing is shown, so nobody is offered what they may not open.
 if(open!==true)return null;
 const say=(code:string)=>setProblem(code==="closed_by_hospital"?tr("The hospital closed this access.","L’hôpital a fermé cet accès.")
  :code==="not_found"?tr("No signed note can be opened for this number.","Aucune note signée ne peut être ouverte pour ce numéro.")
  :code==="reason_required"?tr("This record is protected. Ask the privacy officer.","Ce dossier est protégé. Adressez-vous à l’agent de confidentialité.")
  :tr("The notes could not be read. Try again.","Les notes n’ont pas pu être lues. Réessayez."));
 const find=async(e:FormEvent)=>{e.preventDefault();const n=number.trim().toUpperCase();if(!n||busy)return;
  setBusy(true);setProblem("");setNote(null);setList(null);
  const r=await ask<{notes:Line[];more:boolean}>({patientNumber:n});setBusy(false);
  if(isRefused(r))say(r.refused);else{setList(r);setShown(n);}};
 const read=async(x:Line)=>{if(busy)return;setBusy(true);setProblem("");
  const r=await ask<Note>({patientNumber:shown,encounterId:x.encounterId,noteId:x.noteId});setBusy(false);
  if(isRefused(r))say(r.refused);else setNote(r);};
 return <Card title={tr("Patient notes","Notes des patients")} id="qu-notes">
  <form onSubmit={find}><label htmlFor="qu-notes-no">{tr("Patient number","Numéro du patient")}</label>
   <Row><input id="qu-notes-no" value={number} onChange={e=>setNumber(e.target.value)} maxLength={40} autoComplete="off" required/>
    <Btn type="submit" icon={Search} label={tr("Show notes","Afficher les notes")} disabled={busy}/></Row></form>
  <p className="fnote">{tr("Reading only. Each opening is recorded.","Lecture seule. Chaque ouverture est enregistrée.")}</p>
  {problem&&<p role="alert">{problem}</p>}
  {note?<><h4><FileText aria-hidden="true"/> {note.title||tr("Note","Note")}</h4>
    <Kv rows={[[tr("Signed","Signée"),showTime(note.signedAt)],[tr("Author","Auteur"),personName(note.author)],...Object.entries(note.sections).map(([k,text])=>[sectionLabel(k,tr("en","fr")),text] as [string,string])]}/>
    <p style={{whiteSpace:"pre-wrap"}}>{note.body}</p>
    <Row><Btn icon={X} label={tr("Close the note","Fermer la note")} onClick={()=>setNote(null)}/></Row></>
   :list&&(list.notes.length===0?<Empty>{tr("No signed note.","Aucune note signée.")}</Empty>
    :<><Table cols={[tr("Note","Note"),tr("Signed","Signée"),tr("Author","Auteur"),""]} rows={list.notes.map(x=>({key:x.noteId,
      cells:[x.title||tr("Note","Note"),showTime(x.signedAt),personName(x.author),<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>void read(x)} disabled={busy}/>]}))}/>
     {list.more&&<p className="fnote">{tr("Only the 20 latest visits are shown.","Seules les 20 dernières visites sont affichées.")}</p>}</>)}
 </Card>;
}
