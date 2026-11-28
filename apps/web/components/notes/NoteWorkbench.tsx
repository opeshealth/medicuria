"use client";
import {EncounterPicker,NotePicker,PatientPicker} from "../shared-pickers/pickers";
import {useShellLangSync} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {bff,csrfHeader} from "../../lib/clinical-bff";
import "./note-workbench.css";
import {takeContext} from "../../lib/m05/task-context";
import {M05TaskLinks,M05_LEAVE_PROMPT} from "./M05TaskLinks";
import {noteDraftChanged,reconcileNoteDraft,savedNotePart,type EditorDraft,type SavedNotePart} from "../../lib/m05/note-editor-state";

export type NoteScreen="M05-S02"|"M05-S04"|"M05-S05";
type Note={id:string;status:string;author:string;title:string;body:string;confidential:boolean;sections:Record<string,string>};
type Diagnosis={diagnosisId:string;codeSystem:string;code:string;display:string;certainty:string;role:string;status:string};
type DxState={state:"idle"|"loading"|"ok"|"signin"|"denied"|"unavailable";rows:Diagnosis[]};
/** The four section keys named by the M05-S02 screen specification; note.set_section stores them as given. */
const SECTION_KEYS=["history","examination","assessment","plan"] as const;
/** M05-S01 "Start clinical note" hand-off key; read and validated by lib/m05/task-context together with the M05 task context. */
const START_NOTE_KEY="synqoria.m05.startNote";
type PendingNoteCommand={fingerprint:string;commandId:string;patient:string;encounter:string;note:string;screen:NoteScreen;operation:string;inputs:Record<string,string>;revision:number};
type Phase="idle"|"loading"|"ready"|"saving"|"login"|"denied"|"unavailable"|"invalid"|"conflict";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
const names={
 "M05-S02":{en:"Note editor",fr:"Éditeur de note"},
 "M05-S04":{en:"Note signing review",fr:"Révision de signature de note"},
 "M05-S05":{en:"Signed note and amendments",fr:"Note signée et amendements"}
} as const;
const t={
 en:{patient:"Patient UUID",encounter:"Encounter UUID",note:"Clinical note / observation UUID",load:"Load authorized record",clear:"Clear patient context",title:"Title",body:"Note text",status:"Status",author:"Author",
  reviewer:"Reviewer UUID",reason:"Reason",saveDraft:"Save draft",saveTitle:"Save title",saveText:"Save text",requestReview:"Request review",ready:"Mark ready to sign",revise:"Return for revision",sign:"Sign note",
  cosignReq:"Request co-signature",cosign:"Co-sign",amend:"Create linked amendment",amendText:"Amendment text",saveAmend:"Save amendment",signAmend:"Sign amendment",error:"Mark entered in error",
  idle:"No record loaded",loading:"Loading",ready_:"Record loaded",saving:"Submitting command",login:"Staff authentication required",denied:"Not found or access denied",
  unavailable:"The clinical source is unavailable or returned an invalid record. Review the reported command outcome before retrying.",invalid:"Enter valid identifiers",conflict:"The record changed. Reload before retrying.",
  start:"Start new draft",sections:"Note sections",history:"History",examination:"Examination",assessment:"Assessment",plan:"Plan",saveSection:"Save section",removeSection:"Remove section",unsaved:"Unsaved changes",saveFirst:"Save your note changes before review or signature.",reloadRequired:"The command was accepted. Reload its authorized readback before another command.",encounterLabel:"Encounter",
  diagnoses:"Active diagnoses for this encounter",dxLoading:"Loading diagnoses",dxNone:"No active diagnosis is recorded for this encounter.",dxSignin:"Hospital sign-in is required to read diagnoses. This is not a statement that none exist.",dxDenied:"Diagnoses could not be disclosed to this role. This is not a statement that none exist.",dxUnavailable:"Diagnoses are unavailable. This is not a statement that none exist.",dxCode:"Code",dxDisplay:"Display text",dxCertainty:"Certainty",dxRole:"Role",
  done:"Command accepted at revision",note_:"The server decides who may act. Signing, review and co-signature need a second person where required; nothing here is clinical approval.",lang:"Français"},
 fr:{patient:"UUID du patient",encounter:"UUID de la consultation",note:"UUID de la note",load:"Charger le dossier autorisé",clear:"Effacer le contexte patient",title:"Titre",body:"Texte de la note",status:"Statut",author:"Auteur",
  reviewer:"UUID du réviseur",reason:"Motif",saveDraft:"Enregistrer l’ébauche",saveTitle:"Enregistrer le titre",saveText:"Enregistrer le texte",requestReview:"Demander une révision",ready:"Prête à signer",revise:"Renvoyer pour correction",sign:"Signer la note",
  cosignReq:"Demander une cosignature",cosign:"Cosigner",amend:"Créer un amendement lié",amendText:"Texte de l’amendement",saveAmend:"Enregistrer l’amendement",signAmend:"Signer l’amendement",error:"Marquer comme erreur",
  idle:"Aucun dossier chargé",loading:"Chargement",ready_:"Dossier chargé",saving:"Envoi de la commande",login:"Authentification du personnel requise",denied:"Introuvable ou accès refusé",
  unavailable:"La source clinique est indisponible ou le dossier est invalide. Vérifiez le résultat de la commande avant de réessayer.",invalid:"Saisir des identifiants valides",conflict:"Le dossier a changé. Rechargez avant de réessayer.",
  start:"Commencer une ébauche",sections:"Sections de la note",history:"Anamnèse",examination:"Examen",assessment:"Évaluation",plan:"Plan",saveSection:"Enregistrer la section",removeSection:"Retirer la section",unsaved:"Modifications non enregistrées",saveFirst:"Enregistrez les modifications de la note avant la révision ou la signature.",reloadRequired:"La commande a été acceptée. Rechargez son résultat autorisé avant une autre commande.",encounterLabel:"Consultation",
  diagnoses:"Diagnostics actifs de cette consultation",dxLoading:"Chargement des diagnostics",dxNone:"Aucun diagnostic actif n’est enregistré pour cette consultation.",dxSignin:"Connexion hospitalière requise pour lire les diagnostics. Cela ne signifie pas qu’il n’y en a aucun.",dxDenied:"Les diagnostics ne peuvent pas être communiqués à ce rôle. Cela ne signifie pas qu’il n’y en a aucun.",dxUnavailable:"Diagnostics indisponibles. Cela ne signifie pas qu’il n’y en a aucun.",dxCode:"Code",dxDisplay:"Libellé",dxCertainty:"Certitude",dxRole:"Rôle",
  done:"Commande acceptée à la révision",note_:"Le serveur décide qui peut agir. Signature, révision et cosignature exigent une seconde personne le cas échéant ; aucune approbation clinique ici.",lang:"English"}
};
export default function NoteWorkbench({screen}:{screen:NoteScreen}){
 const [lang,setLang]=useState<"en"|"fr">("en"),x=t[lang];useShellLangSync(setLang);
 const [patient,setPatient]=useState(""),[encounter,setEncounter]=useState(""),[noteId,setNoteId]=useState("");
 const [note,setNote]=useState<Note|null>(null),[loadedRevision,setLoadedRevision]=useState(0);
 const [edits,setEdits]=useState<Record<string,string>>({}),[dx,setDx]=useState<DxState>({state:"idle",rows:[]});
 const dxRequest=useRef(0),workbenchRoot=useRef<HTMLElement|null>(null);
 const consumedHandoff=useRef<{screen:NoteScreen;value:ReturnType<typeof takeContext>}|null>(null);
 const [autoLoad,setAutoLoad]=useState(false),[loadedFor,setLoadedFor]=useState<{patient:string;encounter:string;note:string;screen:NoteScreen}|null>(null);
 const [title,setTitle]=useState(""),[body,setBody]=useState(""),[reviewer,setReviewer]=useState(""),[reason,setReason]=useState("");
 const [amendId,setAmendId]=useState(""),[amendBody,setAmendBody]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[message,setMessage]=useState("");
 const base="/api/clinical/longitudinal/"+patient+"/"+encounter;
 const ids=uuid.test(patient)&&uuid.test(encounter);
 const recordRequest=useRef(0),commandPending=useRef(false),recordAbort=useRef<AbortController|null>(null);
 const retryCommand=useRef<PendingNoteCommand|null>(null),acceptedReadbackPending=useRef(false);
 const activeScope=useRef({patient,encounter,note:noteId,screen});
 activeScope.current={patient,encounter,note:noteId,screen};
 const draft:EditorDraft={title,body,sections:edits,amendmentBody:amendBody};
 const loadedCurrent=!!note&&!!loadedFor&&loadedFor.patient===patient&&loadedFor.encounter===encounter&&loadedFor.note===noteId&&loadedFor.note===note.id&&loadedFor.screen===screen;
 const editorDirty=loadedCurrent&&note.status==="DRAFT"&&(
  screen==="M05-S02"&&noteDraftChanged(note,draft)||screen==="M05-S05"&&amendId===noteId&&amendBody!==note.body
 );
 const dirty=editorDirty||loadedCurrent&&(reviewer.length>0||reason.length>0);
 const confirmDiscard=useCallback(()=>!dirty||window.confirm(M05_LEAVE_PROMPT[lang]),[dirty,lang]);
 const invalidateRecord=useCallback(()=>{
  recordRequest.current++;dxRequest.current++;recordAbort.current?.abort();recordAbort.current=null;retryCommand.current=null;acceptedReadbackPending.current=false;
  setAutoLoad(false);setNote(null);setLoadedFor(null);setLoadedRevision(0);setTitle("");setBody("");setEdits({});setReviewer("");setReason("");
  setAmendId("");setAmendBody("");setDx({state:"idle",rows:[]});setPhase("idle");setMessage("");
 },[]);
 const changeContext=useCallback((next:{patient:string;encounter:string;note:string})=>{
  if(commandPending.current||!confirmDiscard())return;
  invalidateRecord();activeScope.current={...next,screen};
  setPatient(next.patient);setEncounter(next.encounter);setNoteId(next.note);
 },[confirmDiscard,invalidateRecord,screen]);
 const scrubDenied=useCallback((status:number)=>{
  invalidateRecord();activeScope.current={patient:"",encounter:"",note:"",screen};
  setPatient("");setEncounter("");setNoteId("");setPhase(status===401?"login":"denied");
 },[invalidateRecord,screen]);
 useEffect(()=>{
  // One-use M05 task hand-off. Clinical text is never put in browser storage.
  if(!consumedHandoff.current||consumedHandoff.current.screen!==screen)consumedHandoff.current={screen,value:takeContext()};
  const v=consumedHandoff.current.value;
  try{sessionStorage.removeItem(START_NOTE_KEY);}catch{/* storage blocked */}
  invalidateRecord();
  const next={patient:v?.patient??"",encounter:v?.encounter??"",note:v?.note??""};
  activeScope.current={...next,screen};setPatient(next.patient);setEncounter(next.encounter);setNoteId(next.note);setAutoLoad(!!v?.note);
 },[screen,invalidateRecord]);
 useEffect(()=>()=>{recordRequest.current++;dxRequest.current++;recordAbort.current?.abort();},[]);
 const loadDiagnoses=useCallback(async()=>{
  const request=++dxRequest.current;
  setDx({state:"loading",rows:[]});
  const r=await bff<{diagnoses:Diagnosis[]}>("diagnoses","GET","lineage/"+encounter);
  if(request!==dxRequest.current||activeScope.current.patient!==patient||activeScope.current.encounter!==encounter||activeScope.current.screen!==screen)return;
  if(!r.ok&&r.status===401){scrubDenied(r.status);return;}
  if(r.ok&&Array.isArray(r.data?.diagnoses))setDx({state:"ok",rows:r.data.diagnoses});
  else setDx({state:!r.ok&&r.status===401?"signin":!r.ok&&(r.status===403||r.status===404)?"denied":"unavailable",rows:[]});
 },[patient,encounter,screen,scrubDenied]);
 const readNote=useCallback(async(id:string,preserve?:{previous:Note;draft:EditorDraft;saved:SavedNotePart},minimumRevision:number=acceptedReadbackPending.current&&retryCommand.current?retryCommand.current.revision+1:0):Promise<boolean>=>{
  if(!ids||!uuid.test(id)){setPhase("invalid");return false;}
  const request=++recordRequest.current;
  recordAbort.current?.abort();const controller=new AbortController();recordAbort.current=controller;
  const current=()=>request===recordRequest.current&&activeScope.current.patient===patient&&activeScope.current.encounter===encounter&&activeScope.current.note===id&&activeScope.current.screen===screen;
  try{
   const permitted=(response:Response)=>{
    if(response.status===401||response.status===403||response.status===404){scrubDenied(response.status);return false;}
    if(response.status!==200){setPhase("unavailable");return false;}
    return true;
   };
   // Note reads do not carry their aggregate revision. Bracket the note with
   // sequential summary reads so a concurrent write cannot pair old text with
   // a newer expectedRevision and silently overwrite another author's change.
   const beforeResponse=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
   if(!current()||!permitted(beforeResponse))return false;
   const before=await beforeResponse.json();
   if(!current())return false;
   if(before.patientId!==patient||before.encounterId!==encounter||!Number.isSafeInteger(before.data?.revision)||before.data.revision<minimumRevision){setPhase("unavailable");return false;}
   const noteResponse=await fetch(base+"/notes/"+id,{credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
   if(!current()||!permitted(noteResponse))return false;
   const nj=await noteResponse.json();
   if(!current())return false;
   const afterResponse=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
   if(!current()||!permitted(afterResponse))return false;
   const sj=await afterResponse.json();
   if(!current())return false;
   if(sj.patientId!==patient||sj.encounterId!==encounter||!Number.isSafeInteger(sj.data?.revision)||sj.data.revision<minimumRevision){setPhase("unavailable");return false;}
   if(before.data.revision!==sj.data.revision){setPhase("conflict");return false;}
   const incoming=nj.data as Note|undefined;
   if(nj.patientId!==patient||nj.encounterId!==encounter||!incoming||incoming.id!==id||typeof incoming.title!=="string"||typeof incoming.body!=="string"||!incoming.sections||typeof incoming.sections!=="object"||Array.isArray(incoming.sections)||Object.values(incoming.sections).some(v=>typeof v!=="string")){
    setPhase("unavailable");return false;
   }
   const values=preserve?reconcileNoteDraft(preserve.previous,incoming,preserve.draft,preserve.saved):{title:incoming.title,body:incoming.body,sections:{},amendmentBody:incoming.body};
   setLoadedRevision(sj.data.revision);setNote(incoming);setTitle(values.title);setBody(values.body);setEdits(values.sections);setAmendBody(values.amendmentBody);
   retryCommand.current=null;acceptedReadbackPending.current=false;
   setLoadedFor({patient,encounter,note:id,screen});setPhase("ready");
   if(screen==="M05-S04")void loadDiagnoses();
   return true;
  }catch{if(current()&&!controller.signal.aborted)setPhase("unavailable");return false;}
  finally{if(recordAbort.current===controller)recordAbort.current=null;}
 },[base,ids,patient,encounter,screen,loadDiagnoses,scrubDenied]);
 const load=useCallback(async(id:string=noteId)=>{
  if(commandPending.current||!confirmDiscard())return;
  setPhase("loading");setMessage("");await readNote(id);
 },[noteId,confirmDiscard,readNote]);
 const send=useCallback(async(operation:string,inputs:Record<string,string>,afterId?:string,revision:number=loadedRevision):Promise<boolean>=>{
  if(commandPending.current)return false;
  if(acceptedReadbackPending.current){setMessage(x.reloadRequired);return false;}
  if(activeScope.current.patient!==patient||activeScope.current.encounter!==encounter||activeScope.current.note!==noteId||activeScope.current.screen!==screen)return false;
  if(!ids||!Number.isSafeInteger(revision)||revision<0||operation!=="note.create_draft"&&!loadedCurrent){setPhase("invalid");return false;}
  if(editorDirty&&["note.request_review","note.ready_to_sign","note.sign","note.sign_amendment","note.request_cosign","note.cosign","note.entered_in_error"].includes(operation)){setMessage(x.saveFirst);return false;}
  const fingerprint=JSON.stringify({patient,encounter,note:noteId,screen,operation,inputs:Object.fromEntries(Object.entries(inputs).sort(([a],[b])=>a.localeCompare(b))),revision});
  const commandId=retryCommand.current?.fingerprint===fingerprint?retryCommand.current.commandId:crypto.randomUUID();
  retryCommand.current={fingerprint,commandId,patient,encounter,note:noteId,screen,operation,inputs:{...inputs},revision};
  commandPending.current=true;recordAbort.current?.abort();const request=++recordRequest.current;
  const original={patient,encounter,note:noteId,screen};
  const current=()=>request===recordRequest.current&&Object.entries(original).every(([key,value])=>activeScope.current[key as keyof typeof original]===value);
  const previous=note,values:EditorDraft={title,body,sections:{...edits},amendmentBody:amendBody};
  setPhase("saving");setMessage("");
  try{
   const r=await fetch(base+"/commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
    body:JSON.stringify({commandId,expectedRevision:revision,operation,inputs})});
   if(!current())return false;
   if(r.status===401||r.status===403||r.status===404){scrubDenied(r.status);return false;}
   if(r.status!==200){setPhase(r.status===409?"conflict":"unavailable");return false;}
   const j=await r.json();
   if(!current())return false;
   if(!Number.isSafeInteger(j.revision)||j.revision!==revision+1){setPhase("unavailable");return false;}
   acceptedReadbackPending.current=true;
   setLoadedRevision(j.revision);setMessage(x.done+" "+String(j.revision));
   const target=afterId??noteId;
   if(target!==noteId){activeScope.current={patient,encounter,note:target,screen};setNoteId(target);setNote(null);setLoadedFor(null);setTitle("");setBody("");setEdits({});setAmendBody("");}
   if(operation==="note.start_amendment")setAmendId(target);
   if(operation==="note.request_review"||operation==="note.request_cosign")setReviewer("");
   if(operation==="note.entered_in_error")setReason("");
   const refreshed=await readNote(target,previous&&previous.id===target?{previous,draft:values,saved:savedNotePart(operation,inputs)}:undefined);
   if(!refreshed&&activeScope.current.patient===patient&&activeScope.current.encounter===encounter&&activeScope.current.note===target)setMessage(x.done+" "+String(j.revision)+". "+x.reloadRequired);
   return true;
  }catch{if(current())setPhase("unavailable");return false;}
  finally{commandPending.current=false;}
 },[base,ids,loadedRevision,loadedCurrent,editorDirty,noteId,note,title,body,edits,amendBody,patient,encounter,screen,readNote,scrubDenied,x.done,x.saveFirst,x.reloadRequired]);
 const startDraft=useCallback(async()=>{
  if(commandPending.current||!confirmDiscard())return;
  if(!ids){setPhase("invalid");return;}
  const request=++recordRequest.current;
  recordAbort.current?.abort();const controller=new AbortController();recordAbort.current=controller;
  const current=()=>request===recordRequest.current&&activeScope.current.patient===patient&&activeScope.current.encounter===encounter&&activeScope.current.screen===screen;
  setPhase("loading");setMessage("");
  try{
   const s=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
   if(!current())return;
   if(s.status===401||s.status===403||s.status===404){scrubDenied(s.status);return;}
   if(s.status!==200){setPhase("unavailable");return;}
   const sj=await s.json();if(!current())return;
   if(sj.patientId!==patient||sj.encounterId!==encounter||!Number.isSafeInteger(sj.data?.revision)||sj.data.revision<0){setPhase("unavailable");return;}
   const pending=retryCommand.current;
   const retry=pending?.operation==="note.create_draft"&&pending.patient===patient&&pending.encounter===encounter&&pending.note===noteId&&pending.screen===screen;
   const id=retry?pending.inputs.noteId:crypto.randomUUID();
   await send("note.create_draft",{noteId:id},id,retry?pending.revision:sj.data.revision);
  }catch{if(current()&&!controller.signal.aborted)setPhase("unavailable");}
 },[base,ids,patient,encounter,noteId,screen,confirmDiscard,send,scrubDenied]);
 const saveSection=useCallback(async(section:string,text:string)=>{
  const operation=text.trim().length>0?"note.set_section":"note.remove_section";
  const inputs:Record<string,string>=operation==="note.set_section"?{noteId,section,text}:{noteId,section};
  await send(operation,inputs);
 },[noteId,send]);
 useEffect(()=>{if(autoLoad&&ids&&uuid.test(noteId)){setAutoLoad(false);setPhase("loading");void readNote(noteId);}},[autoLoad,ids,noteId,readNote]);
 // Unsaved draft and amendment text guards refresh, close and in-app task links.
 useEffect(()=>{
  if(!dirty)return;
  const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=M05_LEAVE_PROMPT[lang];return M05_LEAVE_PROMPT[lang];};
  window.addEventListener("beforeunload",guard);
  return()=>window.removeEventListener("beforeunload",guard);
 },[dirty,lang]);
 // The shared shell is outside this workstation; intercept its anchor navigation
 // without duplicating the workstation's own task/back confirmation.
 useEffect(()=>{
  const guard=(event:MouseEvent)=>{
   const target=event.target instanceof Element?event.target:null;
   const anchor=target?.closest("a[href]");
   if(!anchor||workbenchRoot.current?.contains(anchor))return;
   if(commandPending.current||(dirty&&!window.confirm(M05_LEAVE_PROMPT[lang]))){event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();}
  };
  document.addEventListener("click",guard,true);
  return()=>document.removeEventListener("click",guard,true);
 },[dirty,lang]);
 const nid={noteId};
 const busy=phase==="loading"||phase==="saving";
 const status=note?.status??"";
 const active=dx.rows.filter(d=>d.status==="ACTIVE");
 const btn=(label:string,on:()=>void,ok:boolean)=><button type="button" disabled={busy||acceptedReadbackPending.current||!loadedCurrent||!ok} onClick={on}>{label}</button>;
 return <main ref={workbenchRoot} className="syn-note" lang={lang} data-real-screen-id={screen}>
  <nav><Link href="/workforce/clinical" onClick={e=>{if(commandPending.current||!confirmDiscard())e.preventDefault();}}>←</Link> <strong>{screen}</strong></nav>
  <header><h1>{names[screen][lang]}</h1>
   <button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}>{x.lang}</button></header>
  <p role="note">{x.note_}</p>
  <form noValidate onSubmit={e=>{e.preventDefault();void load();}}>
   <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0,display:"grid",gap:"0.75rem"}}>
   <PatientPicker id="note-patient" lang={lang} value={patient} onChange={id=>changeContext({patient:id,encounter:"",note:""})}/>
   <EncounterPicker id="note-encounter" lang={lang} patient={patient} value={encounter} onChange={id=>changeContext({patient,encounter:id,note:""})}/>
   <NotePicker id="note-id" lang={lang} patient={patient} encounter={encounter} value={noteId} onChange={id=>changeContext({patient,encounter,note:id})}/>
   <button type="submit" disabled={busy}>{x.load}</button>
   {screen==="M05-S02"&&<button type="button" disabled={busy||!ids} onClick={()=>{void startDraft();}}>{x.start}</button>}
   </fieldset>
   <button type="button" disabled={phase==="saving"} onClick={()=>changeContext({patient:"",encounter:"",note:""})}>{x.clear}</button>
  </form>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{phase==="ready"?x.ready_:x[phase]}{message&&<span> {message}</span>}</div>
  {note&&loadedCurrent&&<section aria-label={x.status}>
   <dl><dt>{x.status}</dt><dd>{status}</dd><dt>{x.author}</dt><dd>{note.author}</dd><dt>{x.encounterLabel}</dt><dd>{encounter}</dd></dl>
   {screen==="M05-S02"&&<>
    <label>{x.title}<input value={title} maxLength={160} onChange={e=>{if(!commandPending.current)setTitle(e.target.value);}} disabled={busy||status!=="DRAFT"}/></label>
    <label>{x.body}<textarea value={body} maxLength={8192} rows={10} onChange={e=>{if(!commandPending.current)setBody(e.target.value);}} disabled={busy||status!=="DRAFT"}/></label>
    <div className="syn-note-actions">
     {btn(x.saveTitle,()=>{void send("note.title_draft",{...nid,title});},status==="DRAFT"&&title.trim().length>0)}
     {btn(x.saveText,()=>{void send("note.write_draft",{...nid,body});},status==="DRAFT"&&body.trim().length>0)}
    </div>
    {editorDirty&&<p role="note">{x.saveFirst}</p>}
    <h2>{x.sections}</h2>
    {SECTION_KEYS.map(key=>{
     const stored=note.sections[key]??"",value=edits[key]??stored,changed=value!==stored;
     return <div key={key} className="syn-note-section">
      <label>{x[key]}<textarea value={value} maxLength={4096} rows={4} onChange={e=>{if(commandPending.current)return;const v=e.target.value;setEdits(d=>({...d,[key]:v}));}} disabled={busy||status!=="DRAFT"}/></label>
      <div className="syn-note-actions">
       {btn(value.trim().length>0||!stored?x.saveSection:x.removeSection,()=>{void saveSection(key,value);},status==="DRAFT"&&changed&&(value.trim().length>0||stored.length>0))}
       {changed&&<span>{x.unsaved}</span>}
      </div>
     </div>;
    })}
    <label>{x.reviewer}<input value={reviewer} maxLength={36} disabled={busy} onChange={e=>{if(!commandPending.current)setReviewer(e.target.value.trim().toLowerCase());}}/></label>
    {btn(x.requestReview,()=>{void send("note.request_review",{...nid,reviewerId:reviewer});},status==="DRAFT"&&uuid.test(reviewer)&&!editorDirty)}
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
    {btn(x.ready,()=>{void send("note.ready_to_sign",nid);},status==="REVIEW"&&!editorDirty)}
    {btn(x.revise,()=>{void send("note.request_revision",nid);},status==="REVIEW"&&!editorDirty)}
    {btn(x.sign,()=>{void send("note.sign",nid);},status==="READY"&&!editorDirty)}
   </div>}
   {screen==="M05-S05"&&<>
    <div className="syn-note-actions">
     <label>{x.reviewer}<input value={reviewer} maxLength={36} disabled={busy} onChange={e=>{if(!commandPending.current)setReviewer(e.target.value.trim().toLowerCase());}}/></label>
     {btn(x.cosignReq,()=>{void send("note.request_cosign",{...nid,reviewerId:reviewer});},status==="SIGNED"&&uuid.test(reviewer))}
     {btn(x.cosign,()=>{void send("note.cosign",nid);},status==="SIGNED")}
    </div>
    <h2>{x.amend}</h2>
    {btn(x.amend,()=>{if(!confirmDiscard())return;const pending=retryCommand.current;const retry=pending?.operation==="note.start_amendment"&&pending.patient===patient&&pending.encounter===encounter&&pending.note===noteId&&pending.screen===screen;const id=retry?pending.inputs.noteId:crypto.randomUUID();void send("note.start_amendment",{noteId:id,parentId:noteId},id,retry?pending.revision:loadedRevision);},status==="SIGNED"||status==="AMENDED")}
    {status==="DRAFT"&&amendId===noteId&&<>
     <label>{x.amendText}<textarea value={amendBody} maxLength={8192} rows={6} disabled={busy} onChange={e=>{if(!commandPending.current)setAmendBody(e.target.value);}}/></label>
     {btn(x.saveAmend,()=>{void send("note.update_amendment",{...nid,body:amendBody});},amendBody.trim().length>0)}
     {btn(x.signAmend,()=>{void send("note.sign_amendment",nid);},!editorDirty)}
    </>}
    <label>{x.reason}<input value={reason} maxLength={1024} disabled={busy} onChange={e=>{if(!commandPending.current)setReason(e.target.value);}}/></label>
    {btn(x.error,()=>{void send("note.entered_in_error",{...nid,reason});},reason.trim().length>0&&(status==="SIGNED"||status==="AMENDED"))}
   </>}
  </section>}
  <M05TaskLinks from={screen} lang={lang} dirty={dirty}
   ctx={!busy&&loadedCurrent&&note&&loadedFor&&loadedFor.note===note.id&&loadedFor.patient===patient&&loadedFor.encounter===encounter&&phase!=="denied"&&phase!=="login"?loadedFor:null}
   targets={["M05-S01","M05-S02","M05-S03","M05-S04","M05-S05"]}/>
 </main>;
}
