"use client";
import {useShellLangSync} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {bff,csrfHeader} from "../../lib/clinical-bff";
import "./note-workbench.css";
import {takeContext} from "../../lib/m05/task-context";
import {M05TaskLinks,M05_LEAVE_PROMPT} from "./M05TaskLinks";

export type NoteScreen="M05-S02"|"M05-S04"|"M05-S05";
type Note={id:string;status:string;author:string;title:string;body:string;confidential:boolean;sections:Record<string,string>};
type Diagnosis={diagnosisId:string;codeSystem:string;code:string;display:string;certainty:string;role:string;status:string};
type DxState={state:"idle"|"loading"|"ok"|"signin"|"denied"|"unavailable";rows:Diagnosis[]};
/** The four section keys named by the M05-S02 screen specification; note.set_section stores them as given. */
const SECTION_KEYS=["history","examination","assessment","plan"] as const;
/** M05-S01 "Start clinical note" hand-off key; read and validated by lib/m05/task-context together with the M05 task context. */
const START_NOTE_KEY="synqoria.m05.startNote";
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
  start:"Start new draft",sections:"Note sections",history:"History",examination:"Examination",assessment:"Assessment",plan:"Plan",saveSection:"Save section",removeSection:"Remove section",unsaved:"Unsaved changes",encounterLabel:"Encounter",
  diagnoses:"Active diagnoses for this encounter",dxLoading:"Loading diagnoses",dxNone:"No active diagnosis is recorded for this encounter.",dxSignin:"Hospital sign-in is required to read diagnoses. This is not a statement that none exist.",dxDenied:"Diagnoses could not be disclosed to this role. This is not a statement that none exist.",dxUnavailable:"Diagnoses are unavailable. This is not a statement that none exist.",dxCode:"Code",dxDisplay:"Display text",dxCertainty:"Certainty",dxRole:"Role",
  done:"Command accepted at revision",note_:"The server decides who may act. Signing, review and co-signature need a second person where required; nothing here is clinical approval.",lang:"Français"},
 fr:{patient:"UUID du patient",encounter:"UUID de la consultation",note:"UUID de la note",load:"Charger le dossier autorisé",clear:"Effacer le contexte patient",title:"Titre",body:"Texte de la note",status:"Statut",author:"Auteur",
  reviewer:"UUID du réviseur",reason:"Motif",saveDraft:"Enregistrer l’ébauche",requestReview:"Demander une révision",ready:"Prête à signer",revise:"Renvoyer pour correction",sign:"Signer la note",
  cosignReq:"Demander une cosignature",cosign:"Cosigner",amend:"Créer un amendement lié",amendText:"Texte de l’amendement",saveAmend:"Enregistrer l’amendement",signAmend:"Signer l’amendement",error:"Marquer comme erreur",
  idle:"Aucun dossier chargé",loading:"Chargement",ready_:"Dossier chargé",saving:"Envoi de la commande",login:"Authentification du personnel requise",denied:"Introuvable ou accès refusé",
  unavailable:"Source clinique non connectée ou dossier invalide. Rien n’a été enregistré.",invalid:"Saisir des identifiants valides",conflict:"Le dossier a changé. Rechargez avant de réessayer.",
  start:"Commencer une ébauche",sections:"Sections de la note",history:"Anamnèse",examination:"Examen",assessment:"Évaluation",plan:"Plan",saveSection:"Enregistrer la section",removeSection:"Retirer la section",unsaved:"Modifications non enregistrées",encounterLabel:"Consultation",
  diagnoses:"Diagnostics actifs de cette consultation",dxLoading:"Chargement des diagnostics",dxNone:"Aucun diagnostic actif n’est enregistré pour cette consultation.",dxSignin:"Connexion hospitalière requise pour lire les diagnostics. Cela ne signifie pas qu’il n’y en a aucun.",dxDenied:"Les diagnostics ne peuvent pas être communiqués à ce rôle. Cela ne signifie pas qu’il n’y en a aucun.",dxUnavailable:"Diagnostics indisponibles. Cela ne signifie pas qu’il n’y en a aucun.",dxCode:"Code",dxDisplay:"Libellé",dxCertainty:"Certitude",dxRole:"Rôle",
  done:"Commande acceptée à la révision",note_:"Le serveur décide qui peut agir. Signature, révision et cosignature exigent une seconde personne le cas échéant ; aucune approbation clinique ici.",lang:"English"}
};
export default function NoteWorkbench({screen}:{screen:NoteScreen}){
 const [lang,setLang]=useState<"en"|"fr">("en"),x=t[lang];useShellLangSync(setLang);
 const [patient,setPatient]=useState(""),[encounter,setEncounter]=useState(""),[noteId,setNoteId]=useState("");
 const [note,setNote]=useState<Note|null>(null),[loadedRevision,setLoadedRevision]=useState(0);
 const [edits,setEdits]=useState<Record<string,string>>({}),[dx,setDx]=useState<DxState>({state:"idle",rows:[]});
 const dxRequest=useRef(0);
 const [autoLoad,setAutoLoad]=useState(false),[loadedFor,setLoadedFor]=useState<{patient:string;encounter:string;note:string}|null>(null);
 const [title,setTitle]=useState(""),[body,setBody]=useState(""),[reviewer,setReviewer]=useState(""),[reason,setReason]=useState("");
 const [amendId,setAmendId]=useState(""),[amendBody,setAmendBody]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[message,setMessage]=useState("");
 const base="/api/clinical/longitudinal/"+patient+"/"+encounter;
 const ids=uuid.test(patient)&&uuid.test(encounter);
 useEffect(()=>{
  // One-use M05 task hand-off (M05-S01 "Start clinical note" or an M05 next-task link); no identifier is ever read from the URL.
  const v=takeContext();
  try{sessionStorage.removeItem(START_NOTE_KEY);}catch{/* storage blocked */}
  if(!v)return;/* no hand-off: the identifiers are entered by hand */
  setPatient(v.patient);setEncounter(v.encounter);
  if(v.note){setNoteId(v.note);setAutoLoad(true);}
 },[screen]);
 const loadDiagnoses=useCallback(async()=>{
  const request=++dxRequest.current;
  setDx({state:"loading",rows:[]});
  const r=await bff<{diagnoses:Diagnosis[]}>("diagnoses","GET","lineage/"+encounter);
  if(request!==dxRequest.current)return;
  if(r.ok&&Array.isArray(r.data?.diagnoses))setDx({state:"ok",rows:r.data.diagnoses});
  else setDx({state:!r.ok&&r.status===401?"signin":!r.ok&&(r.status===403||r.status===404)?"denied":"unavailable",rows:[]});
 },[encounter]);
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
   setLoadedRevision(sj.data.revision);setNote(nj.data);setTitle(nj.data.title);setBody(nj.data.body);setLoadedFor({patient,encounter,note:id});setPhase("ready");
   if(screen==="M05-S04")void loadDiagnoses();
  }catch{setPhase("unavailable");}
 },[base,ids,noteId,patient,encounter,screen,loadDiagnoses]);
 const send=useCallback(async(operation:string,inputs:Record<string,string>,afterId?:string,revision:number=loadedRevision):Promise<boolean>=>{
  if(!ids){setPhase("invalid");return false;}
  setPhase("saving");setMessage("");
  try{
   const r=await fetch(base+"/commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
    body:JSON.stringify({commandId:crypto.randomUUID(),expectedRevision:revision,operation,inputs})});
   if(r.status===401){setPhase("login");return false;}
   if(r.status===403||r.status===404){setPhase("denied");return false;}
   if(r.status!==200){setPhase(r.status===409?"conflict":"unavailable");return false;}
   const j=await r.json();
   setMessage(x.done+" "+String(j.revision));
   await load(afterId??noteId);
   return true;
  }catch{setPhase("unavailable");return false;}
 },[base,ids,loadedRevision,noteId,load,x.done]);
 const startDraft=useCallback(async()=>{
  if(!ids){setPhase("invalid");return;}
  setPhase("loading");setMessage("");
  try{
   const s=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(s.status===401){setPhase("login");return;}
   if(s.status===403||s.status===404){setPhase("denied");return;}
   if(s.status!==200){setPhase("unavailable");return;}
   const sj=await s.json();
   if(sj.patientId!==patient||sj.encounterId!==encounter||!Number.isSafeInteger(sj.data?.revision)){setPhase("unavailable");return;}
   const id=crypto.randomUUID();
   setEdits({});setNoteId(id);
   await send("note.create_draft",{noteId:id},id,sj.data.revision);
  }catch{setPhase("unavailable");}
 },[base,ids,patient,encounter,send]);
 const saveSection=useCallback(async(section:string,text:string)=>{
  const operation=text.trim().length>0?"note.set_section":"note.remove_section";
  const inputs:Record<string,string>=operation==="note.set_section"?{noteId,section,text}:{noteId,section};
  if(await send(operation,inputs))setEdits(e=>{const next={...e};delete next[section];return next;});
 },[noteId,send]);
 useEffect(()=>{if(autoLoad&&ids&&uuid.test(noteId)){setAutoLoad(false);void load(noteId);}},[autoLoad,ids,noteId,load]);
 // Unsaved editor text: the browser asks before refresh, tab close or an external navigation; the M05 task links ask too.
 const dirty=screen==="M05-S02"&&!!note&&note.status==="DRAFT"&&(Object.keys(edits).length>0||title!==note.title||body!==note.body);
 useEffect(()=>{
  if(!dirty)return;
  const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=M05_LEAVE_PROMPT[lang];return M05_LEAVE_PROMPT[lang];};
  window.addEventListener("beforeunload",guard);
  return()=>window.removeEventListener("beforeunload",guard);
 },[dirty,lang]);
 const nid={noteId};
 const busy=phase==="loading"||phase==="saving";
 const status=note?.status??"";
 const active=dx.rows.filter(d=>d.status==="ACTIVE");
 const btn=(label:string,on:()=>void,ok:boolean)=><button type="button" disabled={busy||!note||!ok} onClick={on}>{label}</button>;
 return <main className="syn-note" lang={lang} data-real-screen-id={screen}>
  <nav><Link href="/workforce/clinical">←</Link> <strong>{screen}</strong></nav>
  <header><h1>{names[screen][lang]}</h1>
   <button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}>{x.lang}</button></header>
  <p role="note">{x.note_}</p>
  <form noValidate onSubmit={e=>{e.preventDefault();setEdits({});void load();}}>
   <label>{x.patient}<input value={patient} onChange={e=>setPatient(e.target.value.trim().toLowerCase())} maxLength={36} autoComplete="off" spellCheck={false}/></label>
   <label>{x.encounter}<input value={encounter} onChange={e=>setEncounter(e.target.value.trim().toLowerCase())} maxLength={36} autoComplete="off" spellCheck={false}/></label>
   <label>{x.note}<input value={noteId} onChange={e=>setNoteId(e.target.value.trim().toLowerCase())} maxLength={36} autoComplete="off" spellCheck={false}/></label>
   <button type="submit" disabled={busy}>{x.load}</button>
   <button type="button" onClick={()=>{setPatient("");setEncounter("");setNoteId("");setNote(null);setTitle("");setBody("");setEdits({});dxRequest.current++;setDx({state:"idle",rows:[]});setPhase("idle");setMessage("");}}>{x.clear}</button>
   {screen==="M05-S02"&&<button type="button" disabled={busy||!ids} onClick={()=>{void startDraft();}}>{x.start}</button>}
  </form>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{phase==="ready"?x.ready_:x[phase]}{message&&<span> {message}</span>}</div>
  {note&&<section aria-label={x.status}>
   <dl><dt>{x.status}</dt><dd>{status}</dd><dt>{x.author}</dt><dd>{note.author}</dd><dt>{x.encounterLabel}</dt><dd>{encounter}</dd></dl>
   {screen==="M05-S02"&&<>
    <label>{x.title}<input value={title} maxLength={160} onChange={e=>setTitle(e.target.value)} disabled={status!=="DRAFT"}/></label>
    <label>{x.body}<textarea value={body} maxLength={8192} rows={10} onChange={e=>setBody(e.target.value)} disabled={status!=="DRAFT"}/></label>
    <div className="syn-note-actions">
     {btn(x.saveDraft,()=>{void send("note.title_draft",{...nid,title});},status==="DRAFT"&&title.trim().length>0)}
     {btn(x.saveDraft+" (text)",()=>{void send("note.write_draft",{...nid,body});},status==="DRAFT"&&body.trim().length>0)}
    </div>
    <h2>{x.sections}</h2>
    {SECTION_KEYS.map(key=>{
     const stored=note.sections[key]??"",value=edits[key]??stored,changed=value!==stored;
     return <div key={key} className="syn-note-section">
      <label>{x[key]}<textarea value={value} maxLength={4096} rows={4} onChange={e=>{const v=e.target.value;setEdits(d=>({...d,[key]:v}));}} disabled={status!=="DRAFT"}/></label>
      <div className="syn-note-actions">
       {btn(value.trim().length>0||!stored?x.saveSection:x.removeSection,()=>{void saveSection(key,value);},status==="DRAFT"&&changed&&(value.trim().length>0||stored.length>0))}
       {changed&&<span>{x.unsaved}</span>}
      </div>
     </div>;
    })}
    <label>{x.reviewer}<input value={reviewer} maxLength={36} onChange={e=>setReviewer(e.target.value.trim().toLowerCase())}/></label>
    {btn(x.requestReview,()=>{void send("note.request_review",{...nid,reviewerId:reviewer});},status==="DRAFT"&&uuid.test(reviewer))}
   </>}
   {screen!=="M05-S02"&&<><h2>{x.body}</h2><pre className="syn-note-body">{note.body}</pre>
    {Object.keys(note.sections).length>0&&<><h2>{x.sections}</h2>
     {[...SECTION_KEYS.filter(k=>note.sections[k]!==undefined),...Object.keys(note.sections).filter(k=>!(SECTION_KEYS as readonly string[]).includes(k)).sort()].map(k=><div key={k}>
      <h3>{(SECTION_KEYS as readonly string[]).includes(k)?x[k as typeof SECTION_KEYS[number]]:k}</h3><pre className="syn-note-body">{note.sections[k]}</pre>
     </div>)}
    </>}
   </>}
   {screen==="M05-S04"&&<section aria-label={x.diagnoses}>
    <h2>{x.diagnoses}</h2>
    <p role="status" aria-live="polite" data-diagnosis-status={dx.state}>{dx.state==="loading"?x.dxLoading:dx.state==="signin"?x.dxSignin:dx.state==="denied"?x.dxDenied:dx.state==="unavailable"?x.dxUnavailable:dx.state==="ok"&&active.length===0?x.dxNone:""}</p>
    {active.length>0&&<div className="syn-note-table"><table>
     <thead><tr><th scope="col">{x.dxCode}</th><th scope="col">{x.dxDisplay}</th><th scope="col">{x.dxCertainty}</th><th scope="col">{x.dxRole}</th></tr></thead>
     <tbody>{active.map(d=><tr key={d.diagnosisId}><td>{d.codeSystem} {d.code}</td><td>{d.display}</td><td>{d.certainty}</td><td>{d.role}</td></tr>)}</tbody>
    </table></div>}
   </section>}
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
  <M05TaskLinks from={screen} lang={lang} dirty={dirty}
   ctx={note&&loadedFor&&loadedFor.note===note.id&&loadedFor.patient===patient&&loadedFor.encounter===encounter&&phase!=="denied"&&phase!=="login"?loadedFor:null}
   targets={["M05-S01","M05-S02","M05-S03","M05-S04","M05-S05"]}/>
 </main>;
}
