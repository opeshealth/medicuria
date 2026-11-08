"use client";
import {useCallback,useState} from "react";
import Link from "next/link";
import "./note-workbench.css";

export type NoteScreen="M05-S02"|"M05-S04"|"M05-S05";
type Note={id:string;status:string;author:string;title:string;body:string;confidential:boolean};
type Phase="idle"|"loading"|"ready"|"saving"|"login"|"denied"|"unavailable"|"invalid"|"conflict";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
const names={
 "M05-S02":{en:"Note editor",fr:"Éditeur de note"},
 "M05-S04":{en:"Note signing review",fr:"Révision de signature de note"},
 "M05-S05":{en:"Signed note and amendments",fr:"Note signée et amendements"}
} as const;
const t={
 en:{patient:"Patient UUID",encounter:"Encounter UUID",note:"Clinical note / observation UUID",load:"Load authorized record",clear:"Clear patient context",title:"Title",body:"Note text",status:"Status",author:"Author",
  reviewer:"Reviewer UUID",reason:"Reason",saveDraft:"Save draft",requestReview:"Request review",ready:"Mark ready to sign",revise:"Return for revision",sign:"Sign note",
  cosignReq:"Request co-signature",cosign:"Co-sign",amend:"Create linked amendment",amendText:"Amendment text",saveAmend:"Save amendment",signAmend:"Sign amendment",error:"Mark entered in error",
  idle:"No record loaded",loading:"Loading",ready_:"Record loaded",saving:"Submitting command",login:"Staff authentication required",denied:"Not found or access denied",
  unavailable:"Clinical source is not connected or returned an invalid record. Nothing was saved.",invalid:"Enter valid identifiers",conflict:"The record changed. Reload before retrying.",
  done:"Command accepted at revision",note_:"The server decides who may act. Signing, review and co-signature need a second person where required; nothing here is clinical approval.",lang:"Français"},
 fr:{patient:"UUID du patient",encounter:"UUID de la consultation",note:"UUID de la note",load:"Charger le dossier autorisé",clear:"Effacer le contexte patient",title:"Titre",body:"Texte de la note",status:"Statut",author:"Auteur",
  reviewer:"UUID du réviseur",reason:"Motif",saveDraft:"Enregistrer l’ébauche",requestReview:"Demander une révision",ready:"Prête à signer",revise:"Renvoyer pour correction",sign:"Signer la note",
  cosignReq:"Demander une cosignature",cosign:"Cosigner",amend:"Créer un amendement lié",amendText:"Texte de l’amendement",saveAmend:"Enregistrer l’amendement",signAmend:"Signer l’amendement",error:"Marquer comme erreur",
  idle:"Aucun dossier chargé",loading:"Chargement",ready_:"Dossier chargé",saving:"Envoi de la commande",login:"Authentification du personnel requise",denied:"Introuvable ou accès refusé",
  unavailable:"Source clinique non connectée ou dossier invalide. Rien n’a été enregistré.",invalid:"Saisir des identifiants valides",conflict:"Le dossier a changé. Rechargez avant de réessayer.",
  done:"Commande acceptée à la révision",note_:"Le serveur décide qui peut agir. Signature, révision et cosignature exigent une seconde personne le cas échéant ; aucune approbation clinique ici.",lang:"English"}
};
export default function NoteWorkbench({screen}:{screen:NoteScreen}){
 const [lang,setLang]=useState<"en"|"fr">("en"),x=t[lang];
 const [patient,setPatient]=useState(""),[encounter,setEncounter]=useState(""),[noteId,setNoteId]=useState("");
 const [note,setNote]=useState<Note|null>(null),[revision,setRevision]=useState(0);
 const [title,setTitle]=useState(""),[body,setBody]=useState(""),[reviewer,setReviewer]=useState(""),[reason,setReason]=useState("");
 const [amendId,setAmendId]=useState(""),[amendBody,setAmendBody]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[message,setMessage]=useState("");
 const base="/api/clinical/longitudinal/"+patient+"/"+encounter;
 const ids=uuid.test(patient)&&uuid.test(encounter);
 const load=useCallback(async(id:string=noteId)=>{
  if(!ids||!uuid.test(id)){setPhase("invalid");return;}
  setPhase("loading");setMessage("");
  try{
   const [s,n]=await Promise.all([
    fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"}),
    fetch(base+"/notes/"+id,{credentials:"same-origin",cache:"no-store",redirect:"error"})]);
   for(const r of [s,n]){
    if(r.status===401){setPhase("login");return;}
    if(r.status===403||r.status===404){setPhase("denied");return;}
    if(r.status!==200){setPhase("unavailable");return;}
   }
   const sj=await s.json(),nj=await n.json();
   if(sj.patientId!==patient||sj.encounterId!==encounter||nj.data?.id!==id||!Number.isSafeInteger(sj.data?.revision)){setPhase("unavailable");return;}
   setRevision(sj.data.revision);setNote(nj.data);setTitle(nj.data.title);setBody(nj.data.body);setPhase("ready");
  }catch{setPhase("unavailable");}
 },[base,ids,noteId,patient,encounter]);
 const send=useCallback(async(operation:string,inputs:Record<string,string>,afterId?:string)=>{
  if(!ids){setPhase("invalid");return;}
  setPhase("saving");setMessage("");
  try{
   const r=await fetch(base+"/commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json"},
    body:JSON.stringify({commandId:crypto.randomUUID(),expectedRevision:revision,operation,inputs})});
   if(r.status===401){setPhase("login");return;}
   if(r.status===403||r.status===404){setPhase("denied");return;}
   if(r.status!==200){setPhase(r.status===409?"conflict":"unavailable");return;}
   const j=await r.json();
   setMessage(x.done+" "+String(j.revision));
   await load(afterId??noteId);
  }catch{setPhase("unavailable");}
 },[base,ids,revision,noteId,load,x.done]);
 const nid={noteId};
 const busy=phase==="loading"||phase==="saving";
 const status=note?.status??"";
 const btn=(label:string,on:()=>void,ok:boolean)=><button type="button" disabled={busy||!note||!ok} onClick={on}>{label}</button>;
 return <main className="syn-note" lang={lang} data-real-screen-id={screen}>
  <nav><Link href="/workforce/clinical">←</Link> <strong>{screen}</strong></nav>
  <header><h1>{names[screen][lang]}</h1>
   <button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}>{x.lang}</button></header>
  <p role="note">{x.note_}</p>
  <form noValidate onSubmit={e=>{e.preventDefault();void load();}}>
   <label>{x.patient}<input value={patient} onChange={e=>setPatient(e.target.value.trim().toLowerCase())} maxLength={36} autoComplete="off" spellCheck={false}/></label>
   <label>{x.encounter}<input value={encounter} onChange={e=>setEncounter(e.target.value.trim().toLowerCase())} maxLength={36} autoComplete="off" spellCheck={false}/></label>
   <label>{x.note}<input value={noteId} onChange={e=>setNoteId(e.target.value.trim().toLowerCase())} maxLength={36} autoComplete="off" spellCheck={false}/></label>
   <button type="submit" disabled={busy}>{x.load}</button>
   <button type="button" onClick={()=>{setPatient("");setEncounter("");setNoteId("");setNote(null);setTitle("");setBody("");setPhase("idle");setMessage("");}}>{x.clear}</button>
  </form>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{phase==="ready"?x.ready_:x[phase]}{message&&<span> {message}</span>}</div>
  {note&&<section aria-label={x.status}>
   <dl><dt>{x.status}</dt><dd>{status}</dd><dt>{x.author}</dt><dd>{note.author}</dd></dl>
   {screen==="M05-S02"&&<>
    <label>{x.title}<input value={title} maxLength={160} onChange={e=>setTitle(e.target.value)} disabled={status!=="DRAFT"}/></label>
    <label>{x.body}<textarea value={body} maxLength={8192} rows={10} onChange={e=>setBody(e.target.value)} disabled={status!=="DRAFT"}/></label>
    <div className="syn-note-actions">
     {btn(x.saveDraft,()=>{void send("note.title_draft",{...nid,title});},status==="DRAFT"&&title.trim().length>0)}
     {btn(x.saveDraft+" (text)",()=>{void send("note.write_draft",{...nid,body});},status==="DRAFT"&&body.trim().length>0)}
    </div>
    <label>{x.reviewer}<input value={reviewer} maxLength={36} onChange={e=>setReviewer(e.target.value.trim().toLowerCase())}/></label>
    {btn(x.requestReview,()=>{void send("note.request_review",{...nid,reviewerId:reviewer});},status==="DRAFT"&&uuid.test(reviewer))}
   </>}
   {screen!=="M05-S02"&&<><h2>{x.body}</h2><pre className="syn-note-body">{note.body}</pre></>}
   {screen==="M05-S04"&&<div className="syn-note-actions">
    {btn(x.ready,()=>{void send("note.ready_to_sign",nid);},status==="REVIEW")}
    {btn(x.revise,()=>{void send("note.request_revision",nid);},status==="REVIEW")}
    {btn(x.sign,()=>{void send("note.sign",nid);},status==="READY")}
   </div>}
   {screen==="M05-S05"&&<>
    <div className="syn-note-actions">
     <label>{x.reviewer}<input value={reviewer} maxLength={36} onChange={e=>setReviewer(e.target.value.trim().toLowerCase())}/></label>
     {btn(x.cosignReq,()=>{void send("note.request_cosign",{...nid,reviewerId:reviewer});},status==="SIGNED"&&uuid.test(reviewer))}
     {btn(x.cosign,()=>{void send("note.cosign",nid);},status==="SIGNED")}
    </div>
    <h2>{x.amend}</h2>
    {btn(x.amend,()=>{const id=crypto.randomUUID();setAmendId(id);setNoteId(id);void send("note.start_amendment",{noteId:id,parentId:noteId},id);},status==="SIGNED"||status==="AMENDED")}
    {status==="DRAFT"&&amendId===noteId&&<>
     <label>{x.amendText}<textarea value={amendBody} maxLength={8192} rows={6} onChange={e=>setAmendBody(e.target.value)}/></label>
     {btn(x.saveAmend,()=>{void send("note.update_amendment",{...nid,body:amendBody});},amendBody.trim().length>0)}
     {btn(x.signAmend,()=>{void send("note.sign_amendment",nid);},true)}
    </>}
    <label>{x.reason}<input value={reason} maxLength={1024} onChange={e=>setReason(e.target.value)}/></label>
    {btn(x.error,()=>{void send("note.entered_in_error",{...nid,reason});},reason.trim().length>0&&(status==="SIGNED"||status==="AMENDED"))}
   </>}
  </section>}
 </main>;
}
