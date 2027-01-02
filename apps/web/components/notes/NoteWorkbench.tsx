"use client";
/** Writing, reviewing and signing a clinical note. Whether a second reader is needed is the hospital's rule at the time the note was started. */
import {useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {PaperSheetLine} from "./PaperSheetLine";
import {withPaperLine} from "../../lib/clinical/paper-sheet";
import {uuidV4} from "../../lib/uuid";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {OutsideShell} from "../app-shell/ShellControls";
import {NotePicker} from "../shared-pickers/pickers";
import {PatientContextBar,takeHandedPatient} from "../encounters/PatientContext";
import {StartVisit} from "./StartVisit";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import {bff,csrfHeader} from "../../lib/clinical-bff";
import {notSavedMessage,SIGNING_RIGHT_MISSING} from "../consultation/drawer-commands";
import "./note-workbench.css";
import {printDocument} from "../print/PrintPreview";
import {noteTitle} from "../../lib/clinical-documents/note-title";
import {recordNumber} from "../../lib/registry/patient-search";
import actions from "../shared-pickers/actions.module.css";
import {staffName,useStaffNames} from "./use-staff-names";
import {takeContext,dropContext} from "../../lib/clinical-notes-and-diagnoses/task-context";
import {useUnsavedNavigation} from "./use-unsaved-navigation";
import {M05TaskLinks,M05_LEAVE_PROMPT} from "./M05TaskLinks";
import {noteDraftChanged,reconcileNoteDraft,savedNotePart,type EditorDraft,type SavedNotePart} from "../../lib/clinical-notes-and-diagnoses/note-editor-state";
import {Badge,FormSection,StateMessage,useConfirmDialog} from "../dashboards/kit";
import {Ban,ClipboardCheck,FilePlus2,FileText,Languages,PenLine,Printer,RefreshCcw,Save,Send,Trash2,Undo2,UserRoundCheck,UserRoundPlus,type LucideIcon} from "lucide-react";
import {NoteAttachments} from "../attachments/NoteAttachments";
import {leftWords} from "../../lib/clinical/kept-text.mjs";
import {everyPage} from "../../lib/clinical/vitals-line.mjs";
import {summaryTemplateTitle} from "../../lib/print-bound/summary-titles";

export type NoteScreen="M05-S02"|"M05-S04"|"M05-S05";
type Note={id:string;status:string;author:string;title:string;body:string;confidential:boolean;sections:Record<string,string>;/** false: this author signs alone (hospital rule at the time the note was started). */secondReviewRequired?:boolean};
type Diagnosis={diagnosisId:string;codeSystem:string;code:string;display:string;certainty:string;role:string;status:string};
type DxState={state:"idle"|"loading"|"ok"|"signin"|"denied"|"unavailable";rows:Diagnosis[]};
/** The four section keys named by the M05-S02 screen specification; note.set_section stores them as given. */
const SECTION_KEYS=["history","examination","assessment","plan"] as const;
/** A signature: stored when clinical-core answers. The page says so at once and reads the note again behind that line (the other steps wait for the read, they build on it). */
const SIGNATURES=["note.sign","note.sign_amendment","note.cosign"];
type PendingNoteCommand={fingerprint:string;commandId:string;patient:string;encounter:string;note:string;screen:NoteScreen;operation:string;inputs:Record<string,string>;revision:number};
type Phase="idle"|"loading"|"ready"|"saving"|"login"|"denied"|"unavailable"|"invalid"|"conflict"|"unsigned";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
const t={
 en:{note:"Note",title:"Title",body:"Note text",status:"Status",author:"Written by",
  reviewer:"Reviewer",chooseReviewer:"Choose a colleague",staffUnavailable:"The staff list could not be loaded. Enter the reviewer's staff reference.",staffId:"Reviewer's staff reference",reason:"Reason",saveAll:"Save all changes",saveTitle:"Save title",saveText:"Save text",requestReview:"Request review",ready:"Mark ready to sign",revise:"Return for revision",sign:"Sign note",
  print:"Print note",cosignReq:"Request co-signature",cosign:"Co-sign",amend:"Add an amendment",amendText:"Amendment text",saveAmend:"Save amendment",signAmend:"Sign amendment",error:"Mark as entered in error",
  loading:"Opening the note.",saving:"Saving.",login:"Your session has ended. Sign in again to continue.",denied:"This note is not in your care, or your role cannot open it.",
  unavailable:"The note could not be loaded, or the last step could not be confirmed. Try again before you continue.",invalid:"Choose a patient, a visit and a note first.",conflict:"This step was not accepted: the note has changed, or the step is not allowed now or for you (for example, you cannot co-sign a note you wrote). Open the note again and check.",
  retry:"Try again",start:"Start a new note",noNotes:"No note has been written for this visit yet.",noteSection:"Note",sections:"Note sections",reviewSection:"Review",history:"History",examination:"Examination",assessment:"Assessment",plan:"Plan",saveSection:"Save section",removeSection:"Remove section",unsaved:"Not saved",allSaved:"All changes saved",saveFirst:"Save your changes before asking for a review or signing.",reloadRequired:"Open the note again before the next step.",
  templates:"Start from a template",tplProgress:"Progress note",tplAdmission:"Admission note",tplDischarge:"Discharge note",
  diagnoses:"Active diagnoses for this visit",dxLoading:"Loading the diagnoses.",dxNone:"No active diagnosis is recorded for this visit.",dxSignin:"Sign in again to see the diagnoses. This is not a statement that none exist.",dxDenied:"Your role cannot see the diagnoses. This is not a statement that none exist.",dxUnavailable:"The diagnoses could not be loaded. This is not a statement that none exist.",dxCode:"Code",dxDisplay:"Diagnosis",dxCertainty:"Certainty",dxRole:"Role",
  done:"Saved.",signed:"Signed.",refresh:"The page could not show the signed note again just now. The signature is stored; read the note again when you need the next step.",confirmFor:"Patient",confirmFinal:"This cannot be undone.",unsavedTitle:"Unsaved changes",lang:"Français"},
 fr:{note:"Note",title:"Titre",body:"Texte de la note",status:"Statut",author:"Rédigée par",
  reviewer:"Réviseur",chooseReviewer:"Choisir un collègue",staffUnavailable:"La liste du personnel n’a pas pu être chargée. Saisissez la référence du réviseur.",staffId:"Référence du réviseur",reason:"Motif",saveAll:"Tout enregistrer",saveTitle:"Enregistrer le titre",saveText:"Enregistrer le texte",requestReview:"Demander une révision",ready:"Prête à signer",revise:"Renvoyer pour correction",sign:"Signer la note",
  print:"Imprimer la note",cosignReq:"Demander une cosignature",cosign:"Cosigner",amend:"Ajouter un amendement",amendText:"Texte de l’amendement",saveAmend:"Enregistrer l’amendement",signAmend:"Signer l’amendement",error:"Marquer comme saisie par erreur",
  loading:"Ouverture de la note.",saving:"Enregistrement.",login:"Votre session est terminée. Reconnectez-vous pour continuer.",denied:"Cette note n’est pas dans vos soins, ou votre rôle ne permet pas de l’ouvrir.",
  unavailable:"La note n’a pas pu être chargée, ou la dernière étape n’a pas pu être confirmée. Réessayez avant de poursuivre.",invalid:"Choisissez d’abord un patient, une consultation et une note.",conflict:"Cette étape n’a pas été acceptée : la note a changé, ou l’étape n’est pas permise maintenant ou pour vous (par exemple, vous ne pouvez pas cosigner votre propre note). Rouvrez la note et vérifiez.",
  retry:"Réessayer",start:"Commencer une nouvelle note",noNotes:"Aucune note n’a encore été rédigée pour cette consultation.",noteSection:"Note",sections:"Sections de la note",reviewSection:"Révision",history:"Anamnèse",examination:"Examen",assessment:"Évaluation",plan:"Plan",saveSection:"Enregistrer la section",removeSection:"Retirer la section",unsaved:"Non enregistré",allSaved:"Toutes les modifications sont enregistrées",saveFirst:"Enregistrez vos modifications avant de demander une révision ou de signer.",reloadRequired:"Rouvrez la note avant l’étape suivante.",
  templates:"Partir d’un modèle",tplProgress:"Note d’évolution",tplAdmission:"Note d’admission",tplDischarge:"Note de sortie",
  diagnoses:"Diagnostics actifs de cette consultation",dxLoading:"Chargement des diagnostics.",dxNone:"Aucun diagnostic actif n’est enregistré pour cette consultation.",dxSignin:"Reconnectez-vous pour voir les diagnostics. Cela ne signifie pas qu’il n’y en a aucun.",dxDenied:"Votre rôle ne permet pas de voir les diagnostics. Cela ne signifie pas qu’il n’y en a aucun.",dxUnavailable:"Les diagnostics n’ont pas pu être chargés. Cela ne signifie pas qu’il n’y en a aucun.",dxCode:"Code",dxDisplay:"Diagnostic",dxCertainty:"Certitude",dxRole:"Rôle",
  done:"Enregistré.",signed:"Signé.",refresh:"La page n’a pas pu réafficher la note signée pour l’instant. La signature est enregistrée ; relisez la note quand vous avez besoin de l’étape suivante.",confirmFor:"Patient",confirmFinal:"Cette action est définitive.",unsavedTitle:"Modifications non enregistrées",lang:"English"}
};
/**
 * Writing, signing, correcting and co-signing of clinical notes for one visit. A note is read between two reads of the visit's revision, so an edit
 * never rests on a mixed state; a save whose answer was lost is sent again as the same command.
 */
export default function NoteWorkbench({screen}:{screen:NoteScreen}){
 const [lang,setLang]=useShellLanguage(),x=t[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 const [patient,setPatient]=useState(""),[encounter,setEncounter]=useState(""),[noteId,setNoteId]=useState("");
 const [note,setNote]=useState<Note|null>(null),[loadedRevision,setLoadedRevision]=useState(0);
 const [edits,setEdits]=useState<Record<string,string>>({}),[dx,setDx]=useState<DxState>({state:"idle",rows:[]});
 const dxRequest=useRef(0);
 const consumedHandoff=useRef<{screen:NoteScreen;value:{patient:string;encounter:string;note?:string}|null}|null>(null);
 const [noVisits,setNoVisits]=useState(false),[visitsEpoch,setVisitsEpoch]=useState(0),[noNotes,setNoNotes]=useState(false);
 const patientName=usePatientNames([patient]);
 const onVisitsLoaded=useCallback((rows:unknown[],listed?:boolean)=>setNoVisits(listed===true&&rows.length===0),[]);
 const [autoLoad,setAutoLoad]=useState(false),[loadedFor,setLoadedFor]=useState<{patient:string;encounter:string;note:string;screen:NoteScreen}|null>(null);
 const [title,setTitle]=useState(""),[body,setBody]=useState(""),[reviewer,setReviewer]=useState(""),[reason,setReason]=useState("");
 const [amendId,setAmendId]=useState(""),[amendBody,setAmendBody]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[message,setMessage]=useState("");
 /** The read after a signature did not come back: a quiet line with "Try again", never an error over a note that is signed. */
 const [unread,setUnread]=useState(false);
 const staff=useStaffNames();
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
 const confirmDiscard=useCallback(async():Promise<boolean>=>{
  if(!dirty)return true;
  return ask({title:x.unsavedTitle,message:M05_LEAVE_PROMPT[lang],tone:"danger"});
 },[ask,dirty,lang,x.unsavedTitle]);
 /** Signing, co-signing and marking in error are final: the dialog names the patient and the action. */
 const confirmCommit=(action:string)=>ask({title:action,message:x.confirmFor+": "+patientName(patient)+". "+x.confirmFinal,confirmLabel:action,tone:"danger"});
 const invalidateRecord=useCallback(()=>{
  recordRequest.current++;dxRequest.current++;recordAbort.current?.abort();recordAbort.current=null;retryCommand.current=null;acceptedReadbackPending.current=false;
  setAutoLoad(false);setNoNotes(false);setNote(null);setLoadedFor(null);setLoadedRevision(0);setTitle("");setBody("");setEdits({});setReviewer("");setReason("");
  setAmendId("");setAmendBody("");setDx({state:"idle",rows:[]});setPhase("idle");setMessage("");setUnread(false);
 },[]);
 const changeContext=useCallback(async(next:{patient:string;encounter:string;note:string})=>{
  if(commandPending.current||!(await confirmDiscard()))return;
  dropContext();invalidateRecord();activeScope.current={...next,screen};
  setPatient(next.patient);setEncounter(next.encounter);setNoteId(next.note);
  // The note opens as soon as the visit is known: no separate "load" step.
  setAutoLoad(!!(next.patient&&next.encounter));
 },[confirmDiscard,invalidateRecord,screen]);
 const scrubDenied=useCallback((status:number)=>{
  // An ended sign-in keeps the note as typed and its command id; the same person signs in again and presses the same button.
  if(status===401){setPhase("login");return;}
  dropContext();invalidateRecord();activeScope.current={patient:"",encounter:"",note:"",screen};
  setPatient("");setEncounter("");setNoteId("");setPhase("denied");
 },[invalidateRecord,screen]);
 useForgetOnNewPerson(()=>scrubDenied(403));
 useEffect(()=>{
  // One-use task hand-off. Clinical text is never put in browser storage.
  if(!consumedHandoff.current||consumedHandoff.current.screen!==screen){
   const m05=takeContext(),handed=takeHandedPatient();
   const resolved=m05??(handed?{patient:handed.patient,encounter:handed.encounter,...(handed.note?{note:handed.note}:{})}:null);
   consumedHandoff.current={screen,value:resolved};
  }
  const v=consumedHandoff.current.value;
  invalidateRecord();
  const next={patient:v?.patient??"",encounter:v?.encounter??"",note:v?.note??""};
  activeScope.current={...next,screen};setPatient(next.patient);setEncounter(next.encounter);setNoteId(next.note);
  setAutoLoad(!!(next.patient&&next.encounter));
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
 const readNote=useCallback(async(id:string,preserve?:{previous:Note;draft:EditorDraft;saved:SavedNotePart},minimumRevision:number=acceptedReadbackPending.current&&retryCommand.current?retryCommand.current.revision+1:0,quiet=false):Promise<boolean>=>{
  // quiet: the read behind a stored signature. When it does not come back the page keeps saying "Signed"; an ended session or a refusal is still acted on.
  const failed=(p:Phase)=>{if(!quiet)setPhase(p);return false;};
  if(!ids||!uuid.test(id))return failed("invalid");
  const request=++recordRequest.current;
  recordAbort.current?.abort();const controller=new AbortController();recordAbort.current=controller;
  const current=()=>request===recordRequest.current&&activeScope.current.patient===patient&&activeScope.current.encounter===encounter&&activeScope.current.note===id&&activeScope.current.screen===screen;
  try{
   const permitted=(response:Response)=>{
    if(response.status===401||response.status===403||response.status===404){scrubDenied(response.status);return false;}
    if(response.status!==200)return failed("unavailable");
    return true;
   };
   // Note reads do not carry their aggregate revision. Bracket the note with
   // sequential summary reads so a concurrent write cannot pair old text with
   // a newer expectedRevision and silently overwrite another author's change.
   const beforeResponse=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
   if(!current()||!permitted(beforeResponse))return false;
   const before=await beforeResponse.json();
   if(!current())return false;
   if(before.patientId!==patient||before.encounterId!==encounter||!Number.isSafeInteger(before.data?.revision)||before.data.revision<minimumRevision)return failed("unavailable");
   const noteResponse=await fetch(base+"/notes/"+id,{credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
   if(!current()||!permitted(noteResponse))return false;
   const nj=await noteResponse.json();
   if(!current())return false;
   const afterResponse=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
   if(!current()||!permitted(afterResponse))return false;
   const sj=await afterResponse.json();
   if(!current())return false;
   if(sj.patientId!==patient||sj.encounterId!==encounter||!Number.isSafeInteger(sj.data?.revision)||sj.data.revision<minimumRevision)return failed("unavailable");
   if(before.data.revision!==sj.data.revision)return failed("conflict");
   const incoming=nj.data as Note|undefined;
   if(nj.patientId!==patient||nj.encounterId!==encounter||!incoming||incoming.id!==id||typeof incoming.title!=="string"||typeof incoming.body!=="string"||!incoming.sections||typeof incoming.sections!=="object"||Array.isArray(incoming.sections)||Object.values(incoming.sections).some(v=>typeof v!=="string"))return failed("unavailable");
   const values=preserve?reconcileNoteDraft(preserve.previous,incoming,preserve.draft,preserve.saved):{title:incoming.title,body:incoming.body,sections:{},amendmentBody:incoming.body};
   setLoadedRevision(sj.data.revision);setNote(incoming);setTitle(values.title);setBody(values.body);setEdits(values.sections);setAmendBody(values.amendmentBody);
   retryCommand.current=null;acceptedReadbackPending.current=false;
   setLoadedFor({patient,encounter,note:id,screen});setUnread(false);setPhase("ready");
   if(screen==="M05-S04"||screen==="M05-S02")void loadDiagnoses();
   return true;
  }catch{if(current()&&!controller.signal.aborted)failed("unavailable");return false;}
  finally{if(recordAbort.current===controller)recordAbort.current=null;}
 },[base,ids,patient,encounter,screen,loadDiagnoses,scrubDenied]);
 const load=useCallback(async(id:string=noteId)=>{
  if(commandPending.current||!(await confirmDiscard()))return;
  setPhase("loading");setMessage("");await readNote(id);
 },[noteId,confirmDiscard,readNote]);
 const send=useCallback(async(operation:string,inputs:Record<string,string>,afterId?:string,revision:number=loadedRevision):Promise<boolean>=>{
  if(commandPending.current)return false;
  if(acceptedReadbackPending.current){setMessage(x.reloadRequired);return false;}
  if(activeScope.current.patient!==patient||activeScope.current.encounter!==encounter||activeScope.current.note!==noteId||activeScope.current.screen!==screen)return false;
  if(!ids||!Number.isSafeInteger(revision)||revision<0||operation!=="note.create_draft"&&!loadedCurrent){setPhase("invalid");return false;}
  if(editorDirty&&["note.request_review","note.ready_to_sign","note.sign","note.sign_amendment","note.request_cosign","note.cosign","note.entered_in_error"].includes(operation)){setMessage(x.saveFirst);return false;}
  const fingerprint=JSON.stringify({patient,encounter,note:noteId,screen,operation,inputs:Object.fromEntries(Object.entries(inputs).sort(([a],[b])=>a.localeCompare(b))),revision});
  const commandId=retryCommand.current?.fingerprint===fingerprint?retryCommand.current.commandId:uuidV4();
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
   // The note stays open: only the signature is refused, and the page says who can put that right.
   if(r.status===403&&(await r.json().catch(()=>null))?.code===SIGNING_RIGHT_MISSING){if(current())setPhase("unsigned");return false;}
   if(r.status===401||r.status===403||r.status===404){scrubDenied(r.status);return false;}
   if(r.status!==200){setPhase(r.status===409?"conflict":"unavailable");return false;}
   const j=await r.json();
   if(!current())return false;
   if(!Number.isSafeInteger(j.revision)||j.revision!==revision+1){setPhase("unavailable");return false;}
   acceptedReadbackPending.current=true;
   setLoadedRevision(j.revision);setMessage(x.done);
   const target=afterId??noteId;
   if(target!==noteId){activeScope.current={patient,encounter,note:target,screen};setNoteId(target);setNote(null);setLoadedFor(null);setTitle("");setBody("");setEdits({});setAmendBody("");}
   if(operation==="note.start_amendment")setAmendId(target);
   if(operation==="note.request_review"||operation==="note.request_cosign")setReviewer("");
   if(operation==="note.entered_in_error")setReason("");
   const kept=previous&&previous.id===target?{previous,draft:values,saved:savedNotePart(operation,inputs)}:undefined;
   if(SIGNATURES.includes(operation)){
    // Signed is said now. The buttons stay closed until the note was read again (acceptedReadbackPending), so no next step rests on the old picture.
    if(operation==="note.sign"&&previous&&previous.id===target)setNote({...previous,status:"SIGNED"});
    setMessage(x.signed);setPhase("ready");
    void readNote(target,kept,undefined,true).then(read=>{
     if(!read&&acceptedReadbackPending.current&&activeScope.current.patient===patient&&activeScope.current.encounter===encounter&&activeScope.current.note===target&&activeScope.current.screen===screen){setUnread(true);setMessage(x.signed+" "+x.refresh);}
    });
    return true;
   }
   const refreshed=await readNote(target,kept);
   if(!refreshed&&activeScope.current.patient===patient&&activeScope.current.encounter===encounter&&activeScope.current.note===target)setMessage(x.done+" "+x.reloadRequired);
   return true;
  }catch{if(current())setPhase("unavailable");return false;}
  finally{commandPending.current=false;}
 },[base,ids,loadedRevision,loadedCurrent,editorDirty,noteId,note,title,body,edits,amendBody,patient,encounter,screen,readNote,scrubDenied,x.done,x.signed,x.refresh,x.saveFirst,x.reloadRequired]);
 const startDraft=useCallback(async()=>{
  if(commandPending.current||!(await confirmDiscard()))return;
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
   const id=retry?pending.inputs.noteId:uuidV4();
   await send("note.create_draft",{noteId:id},id,retry?pending.revision:sj.data.revision);
  }catch{if(current()&&!controller.signal.aborted)setPhase("unavailable");}
 },[base,ids,patient,encounter,noteId,screen,confirmDiscard,send,scrubDenied]);
 const saveSection=useCallback(async(section:string,text:string)=>{
  const operation=text.trim().length>0?"note.set_section":"note.remove_section";
  const inputs:Record<string,string>=operation==="note.set_section"?{noteId,section,text}:{noteId,section};
  await send(operation,inputs);
 },[noteId,send]);
 const applySoapTemplate=(tpl:"progress"|"admission"|"discharge")=>{
  if(commandPending.current||status!=="DRAFT")return;
  const templates={
   progress:{
    title:lang==="fr"?"Note d’évolution quotidienne":"Daily Progress Note",
    history:lang==="fr"?"Évolution des symptômes depuis la dernière visite : ":"Interval symptom history since last review: ",
    examination:lang==="fr"?"Examen physique ciblé et constantes du jour : ":"Focused physical exam and current vitals: ",
    assessment:lang==="fr"?"Synthèse clinique et évolution des diagnostics actifs : ":"Clinical impression and active problem progression: ",
    plan:lang==="fr"?"Conduite à tenir, examens, traitements et critères de sortie : ":"Management plan, orders, medications, and discharge goals: "
   },
   admission:{
    title:lang==="fr"?"Observation d’admission (H&P)":"Admission History & Physical",
    history:lang==="fr"?"Motif d’admission, histoire de la maladie actuelle, antécédents : ":"Chief complaint, HPI, past medical/surgical history, allergies: ",
    examination:lang==="fr"?"Examen clinique complet par appareils : ":"Complete systems physical examination: ",
    assessment:lang==="fr"?"Diagnostics différentiels et diagnostic principal retenu : ":"Primary diagnosis and differential considerations: ",
    plan:lang==="fr"?"Plan d’admission, surveillance, bilan et traitements initiaux : ":"Admission orders, monitoring, diagnostics, and initial therapy: "
   },
   discharge:{
    title:"",
    history:lang==="fr"?"Motif d’hospitalisation et évolution clinique : ":"Reason for admission and hospital course summary: ",
    examination:lang==="fr"?"État clinique à la sortie : ":"Clinical condition and exam at discharge: ",
    assessment:lang==="fr"?"Diagnostics de sortie confirmés : ":"Final discharge diagnoses: ",
    plan:lang==="fr"?"Ordonnance de sortie, signes d’alerte et rendez-vous de suivi : ":"Discharge medications, red-flag precautions, and follow-up appointments: "
   }
  }[tpl];
  if(!title.trim()){
   if(tpl!=="discharge")setTitle(templates.title);
   // The hospital's own title for a discharge summary: the print finds the signed note by it. Unread, the shipped title.
   else void fetch("/api/operations/proxy/M31/print-branding",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(5000)})
    .then(r=>r.ok?r.json():null).catch(()=>null).then(answer=>{if(activeScope.current.note===noteId)setTitle(now=>now.trim()?now:summaryTemplateTitle(answer,lang));});
  }
  setEdits(prev=>({
   ...prev,
   history:prev.history?.trim()?prev.history:templates.history,
   examination:prev.examination?.trim()?prev.examination:templates.examination,
   assessment:prev.assessment?.trim()?prev.assessment:templates.assessment,
   plan:prev.plan?.trim()?prev.plan:templates.plan
  }));
 };
 const status=note?.status??"";
 const saveAllDraft=useCallback(async()=>{
  if(!note||status!=="DRAFT"||commandPending.current)return;
  let rev=loadedRevision;
  const runStep=async(op:string,inputs:Record<string,string>)=>{
   const ok=await send(op,inputs,undefined,rev);
   if(ok)rev+=1;
   return ok;
  };
  if(title!==note.title&&title.trim().length>0){if(!(await runStep("note.title_draft",{noteId,title})))return;}
  if(body!==note.body&&body.trim().length>0){if(!(await runStep("note.write_draft",{noteId,body})))return;}
  for(const key of SECTION_KEYS){
   const stored=note.sections[key]??"";
   const val=edits[key]??stored;
   if(val!==stored){
    const op=val.trim().length>0?"note.set_section":"note.remove_section";
    const inp:Record<string,string>=op==="note.set_section"?{noteId,section:key,text:val}:{noteId,section:key};
    if(!(await runStep(op,inp)))return;
   }
  }
 },[body,edits,loadedRevision,note,noteId,send,status,title]);
 // A draft saves itself 20 seconds after the last change, on the server and never in the browser. The fields are closed while a save runs, so the
 // cursor goes back where it was. A save that was refused or lost shows its message and is not repeated until something changes again.
 const autoSave=useRef(saveAllDraft);
 useEffect(()=>{autoSave.current=saveAllDraft;},[saveAllDraft]);
 useEffect(()=>{
  if(!editorDirty||status!=="DRAFT")return;
  const timer=setTimeout(()=>{
   const field=document.activeElement as HTMLTextAreaElement|HTMLInputElement|null,typing=!!field&&(field.tagName==="TEXTAREA"||field.tagName==="INPUT")&&field.type!=="checkbox";
   const at=typing&&field?[field.selectionStart,field.selectionEnd] as const:null;
   void autoSave.current().then(()=>requestAnimationFrame(()=>{
    if(!typing||!field||!field.isConnected||document.activeElement!==document.body)return;
    field.focus({preventScroll:true});if(at)try{field.setSelectionRange(at[0],at[1]);}catch{/* this kind of field has no cursor position */}
   }));
  },20000);
  return()=>clearTimeout(timer);
 },[title,body,edits,editorDirty,status]);
 useEffect(()=>{
  if(!autoLoad||!ids)return;
  setAutoLoad(false);
  if(uuid.test(noteId)){setPhase("loading");void readNote(noteId);return;}
  let live=true;
  void (async()=>{
   try{
    // Every page: with more than fifty notes the draft in hand is on a later one.
    const all=await everyPage<{id:string;status:string;secondReviewRequired?:boolean}>(base+"/note-index",async address=>{
     const r=await fetch(address,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
     const j=r.status===200?await r.json() as {patientId?:string;encounterId?:string}:null;
     return j?.patientId===patient&&j.encounterId===encounter?j:null;
    });
    if(!live||!all)return;
    const notes=all.filter(n=>n&&uuid.test(n.id));
    if(!notes.length){setNoNotes(true);return;}
    const preferred=screen==="M05-S02"?notes.find(n=>n.status==="DRAFT"):screen==="M05-S04"?(notes.find(n=>n.status==="REVIEW"||n.status==="READY")??notes.find(n=>n.status==="DRAFT"&&n.secondReviewRequired===false)):notes.find(n=>n.status==="SIGNED"||n.status==="AMENDED");
    const pick=preferred??notes[0];
    if(activeScope.current.patient!==patient||activeScope.current.encounter!==encounter||activeScope.current.screen!==screen)return;
    activeScope.current={patient,encounter,note:pick.id,screen};
    setNoteId(pick.id);setPhase("loading");void readNote(pick.id);
   }catch{/* the note list below still lets the user pick or start a note */}
  })();
  return()=>{live=false;};
 },[autoLoad,ids,noteId,readNote,base,patient,encounter,screen]);
 useUnsavedNavigation({dirty,pending:commandPending,lang});
 const nid={noteId};
 const busy=phase==="loading"||phase==="saving";
 const active=dx.rows.filter(d=>d.status==="ACTIVE");
 const btn=(label:string,on:()=>void,ok:boolean,Icon:LucideIcon,primary=false)=><button type="button" className={primary?undefined:actions.secondary} disabled={busy||acceptedReadbackPending.current||!loadedCurrent||!ok} onClick={on}><Icon className="icon-md" aria-hidden="true"/>{label}</button>;
 const reviewerChange=(v:string)=>{if(!commandPending.current)setReviewer(v.trim().toLowerCase());};
 // Reviewers are picked by name; typing an identifier remains only when the registry cannot be read.
 const reviewerField=staff.state==="unavailable"
  ?<div><label>{x.staffId}<input value={reviewer} maxLength={36} disabled={busy} onChange={e=>reviewerChange(e.target.value)}/></label><p>{x.staffUnavailable}</p></div>
  :<label>{x.reviewer}<select value={reviewer} disabled={busy||staff.state==="loading"} onChange={e=>reviewerChange(e.target.value)}><option value="">{x.chooseReviewer}</option>{staff.people.filter(p=>p.practitionerId.toLowerCase()!==note?.author.toLowerCase()).map(p=><option key={p.practitionerId} value={p.practitionerId.toLowerCase()}>{p.displayName}</option>)}</select></label>;
 const retryButton=<button type="button" className={actions.secondary} disabled={busy} onClick={()=>{void load();}}><RefreshCcw className="icon-md" aria-hidden="true"/>{x.retry}</button>;
 /** The signed note on the hospital's paper, with its patient, its sections and the diagnoses of the visit. */
 const print=()=>{
  if(!note)return;
  const said=(k:string)=>(SECTION_KEYS as readonly string[]).includes(k)?x[k as typeof SECTION_KEYS[number]]:k,order=[...SECTION_KEYS.filter(k=>note.sections[k]!==undefined),...Object.keys(note.sections).filter(k=>!(SECTION_KEYS as readonly string[]).includes(k)).sort()];
  printDocument({kind:"document",title:noteTitle(note.title,lang),record:{kind:"CLINICAL_NOTE",ref:note.id},warnings:note.confidential?[lang==="fr"?"Confidentiel":"Confidential"]:undefined,
   subject:[["Patient",patientName(patient)],[lang==="fr"?"N° de dossier":"Hospital number",recordNumber(patient)],[x.status,stateLabel(status,lang)],[x.author,staffName(staff,note.author,lang)]],
   sections:[...(note.body.trim()?[{type:"text" as const,title:x.body,text:note.body}]:[]),...order.map(k=>({type:"text" as const,title:said(k),text:note.sections[k]||"—"})),
    ...(screen==="M05-S04"&&active.length?[{type:"table" as const,title:x.diagnoses,columns:[x.dxCode,x.dxDisplay,x.dxCertainty,x.dxRole],rows:active.map(d=>[d.codeSystem+" "+d.code,d.display,stateLabel(d.certainty,lang),stateLabel(d.role,lang)])}]:[])]},lang);
 };
 return <section className="syn-note" lang={lang} data-real-screen-id={screen}>
  <header><h1>{screenLabel(screen,lang)}</h1>
   <OutsideShell><button type="button" className={actions.secondary} aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages className="icon-md" aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <PatientContextBar idPrefix="note" lang={lang} patient={patient} encounter={encounter} disabled={busy} visitListKey={String(visitsEpoch)} onVisitsLoaded={onVisitsLoaded} onChange={next=>{void changeContext({...next,note:""});}}>
   {noVisits&&!encounter&&<StartVisit patient={patient} lang={lang} onStarted={id=>{setVisitsEpoch(n=>n+1);void changeContext({patient,encounter:id,note:""});}}/>}
  </PatientContextBar>
  {ids&&<fieldset disabled={busy} className="syn-note-context syn-note-noprint">
   <NotePicker id="note-id" lang={lang} label={x.note} patient={patient} encounter={encounter} value={noteId} onChange={id=>{void changeContext({patient,encounter,note:id});}}/>
   {screen==="M05-S02"&&<div className="syn-note-actions"><button type="button" className={note?actions.secondary:undefined} disabled={busy} onClick={()=>{void startDraft();}}><FilePlus2 className="icon-md" aria-hidden="true"/>{x.start}</button></div>}
  </fieldset>}
  <div className="syn-note-noprint" data-clinical-status={phase}>
   {phase==="loading"&&<StateMessage kind="loading" message={x.loading}/>}
   {phase==="saving"&&<StateMessage kind="loading" message={x.saving}/>}
   {phase==="login"&&<StateMessage kind="login" message={x.login} action={retryButton}/>}
   {phase==="denied"&&<StateMessage kind="denied" message={x.denied}/>}
   {phase==="unsigned"&&<StateMessage kind="denied" message={notSavedMessage({kind:"refused",status:403,code:SIGNING_RIGHT_MISSING},lang)}/>}
   {phase==="invalid"&&<StateMessage kind="error" message={x.invalid}/>}
   {phase==="conflict"&&<StateMessage kind="error" message={x.conflict} action={retryButton}/>}
   {phase==="unavailable"&&<StateMessage kind="unavailable" message={x.unavailable} action={retryButton}/>}
   {phase==="idle"&&noNotes&&!note&&<StateMessage kind="empty" message={x.noNotes}/>}
   <div role="status" aria-live="polite">{message}</div>
   {unread&&phase==="ready"&&<div className="syn-note-actions">{retryButton}</div>}
  </div>
  {note&&loadedCurrent&&<section aria-label={x.status}>
   <div className="syn-note-head">
    <dl><div><dt>{x.status}</dt><dd><Badge tone={status==="SIGNED"?"good":status==="AMENDED"?"info":undefined}>{stateLabel(status,lang)}</Badge></dd></div><div><dt>{x.author}</dt><dd>{staffName(staff,note.author,lang)}</dd></div></dl>
    {screen==="M05-S02"&&status==="DRAFT"&&<div className="syn-note-actions">
     <Badge tone={editorDirty?"warning":"good"}>{editorDirty?x.unsaved:x.allSaved}</Badge>
     {btn(x.saveAll,()=>{void saveAllDraft();},status==="DRAFT"&&editorDirty,Save,true)}
    </div>}
   </div>
   {screen==="M05-S02"&&<>
    {status==="DRAFT"&&<div className="syn-note-actions" role="group" aria-label={x.templates}>
     <span className="syn-note-label">{x.templates}</span>
     {([["progress",x.tplProgress],["admission",x.tplAdmission],["discharge",x.tplDischarge]] as const).map(([key,label])=><button key={key} type="button" className={actions.secondary} disabled={busy} onClick={()=>applySoapTemplate(key)}><FileText className="icon-md" aria-hidden="true"/>{label}</button>)}
    </div>}
    <FormSection legend={x.noteSection}>
    <label>{x.title}<input value={title} maxLength={160} onChange={e=>{if(!commandPending.current)setTitle(e.target.value);}} disabled={busy||status!=="DRAFT"}/></label>
    <label>{x.body}<textarea value={body} maxLength={8192} rows={10} onChange={e=>{if(!commandPending.current)setBody(e.target.value);}} disabled={busy||status!=="DRAFT"}/></label>
    <div className="syn-note-actions">
     {btn(x.saveTitle,()=>{void send("note.title_draft",{...nid,title});},status==="DRAFT"&&title.trim().length>0,Save)}
     {btn(x.saveText,()=>{void send("note.write_draft",{...nid,body});},status==="DRAFT"&&body.trim().length>0,Save)}
    </div>
    </FormSection>
    <FormSection legend={x.sections}>
    {note.status==="DRAFT"&&<PaperSheetLine lang={lang==="fr"?"fr":"en"} disabled={busy||status!=="DRAFT"} onAdd={line=>{if(!commandPending.current)setEdits(d=>({...d,history:withPaperLine(d.history??note.sections.history??"",line)}));}}/>}
    {SECTION_KEYS.map(key=>{
     const stored=note.sections[key]??"",value=edits[key]??stored,changed=value!==stored;
     return <div key={key} className="syn-note-section">
      <label>{x[key]}<textarea value={value} maxLength={4096} rows={4} onChange={e=>{if(commandPending.current)return;const v=e.target.value;setEdits(d=>({...d,[key]:v}));}} disabled={busy||status!=="DRAFT"}/></label>
      {value.length>4096&&<p role="alert">{leftWords(lang==="fr"?"fr":"en",value.length,4096)}</p>}
      <div className="syn-note-actions">
       {btn(value.trim().length>0||!stored?x.saveSection:x.removeSection,()=>{void saveSection(key,value);},status==="DRAFT"&&changed&&(value.trim().length>0||stored.length>0),value.trim().length>0||!stored?Save:Trash2)}
       {changed&&<Badge tone="warning">{x.unsaved}</Badge>}
      </div>
     </div>;
    })}
    </FormSection>
    <FormSection legend={x.reviewSection} note={editorDirty?x.saveFirst:undefined}>
    {reviewerField}
    <div className="syn-note-actions">{btn(x.requestReview,()=>{void send("note.request_review",{...nid,reviewerId:reviewer});},status==="DRAFT"&&uuid.test(reviewer)&&!editorDirty,Send)}</div>
    </FormSection>
   </>}
   {screen!=="M05-S02"&&(status==="SIGNED"||status==="AMENDED")&&<div className="syn-note-actions syn-note-noprint"><button type="button" className={actions.secondary} aria-haspopup="dialog" onClick={print}><Printer className="icon-md" aria-hidden="true"/>{x.print}</button></div>}
   {screen!=="M05-S02"&&<><h2>{x.body}</h2><pre className="syn-note-body">{note.body}</pre>
    {Object.keys(note.sections).length>0&&<><h2>{x.sections}</h2>
     {[...SECTION_KEYS.filter(k=>note.sections[k]!==undefined),...Object.keys(note.sections).filter(k=>!(SECTION_KEYS as readonly string[]).includes(k)).sort()].map(k=><div key={k}>
      <h3>{(SECTION_KEYS as readonly string[]).includes(k)?x[k as typeof SECTION_KEYS[number]]:k}</h3><pre className="syn-note-body">{note.sections[k]}</pre>
     </div>)}
    </>}
   </>}
   {(screen==="M05-S04"||screen==="M05-S02")&&<section aria-label={x.diagnoses} className="syn-note-card">
    <h2>{x.diagnoses}</h2>
    <div data-diagnosis-status={dx.state}>
     {dx.state==="loading"&&<StateMessage kind="loading" message={x.dxLoading}/>}
     {dx.state==="signin"&&<StateMessage kind="login" message={x.dxSignin}/>}
     {dx.state==="denied"&&<StateMessage kind="denied" message={x.dxDenied}/>}
     {dx.state==="unavailable"&&<StateMessage kind="unavailable" message={x.dxUnavailable} action={<button type="button" className={actions.secondary} onClick={()=>{void loadDiagnoses();}}><RefreshCcw className="icon-md" aria-hidden="true"/>{x.retry}</button>}/>}
     {dx.state==="ok"&&active.length===0&&<StateMessage kind="empty" message={x.dxNone}/>}
    </div>
    {active.length>0&&<div className="syn-note-table"><table className="list-look">
     <thead><tr><th scope="col">{x.dxCode}</th><th scope="col">{x.dxDisplay}</th><th scope="col">{x.dxCertainty}</th><th scope="col">{x.dxRole}</th></tr></thead>
     <tbody>{active.map(d=><tr key={d.diagnosisId}><td>{d.codeSystem} {d.code}</td><td>{d.display}</td><td>{stateLabel(d.certainty,lang)}</td><td>{stateLabel(d.role,lang)}</td></tr>)}</tbody>
    </table></div>}
   </section>}
   {screen==="M05-S04"&&<div className="syn-note-actions">
    {btn(x.ready,()=>{void send("note.ready_to_sign",nid);},status==="REVIEW"&&!editorDirty,ClipboardCheck)}
    {btn(x.revise,()=>{void send("note.request_revision",nid);},status==="REVIEW"&&!editorDirty,Undo2)}
    {btn(x.sign,()=>{void confirmCommit(x.sign).then(ok=>{if(ok)void send("note.sign",nid);});},(status==="READY"||(status==="DRAFT"||status==="REVIEW")&&note?.secondReviewRequired===false)&&!editorDirty,PenLine,true)}
   </div>}
   {screen==="M05-S05"&&<>
    <div className="syn-note-actions">
     {reviewerField}
     {btn(x.cosignReq,()=>{void send("note.request_cosign",{...nid,reviewerId:reviewer});},status==="SIGNED"&&uuid.test(reviewer),UserRoundPlus)}
     {btn(x.cosign,()=>{void confirmCommit(x.cosign).then(ok=>{if(ok)void send("note.cosign",nid);});},status==="SIGNED",UserRoundCheck)}
    </div>
    <h2>{x.amend}</h2>
    {btn(x.amend,()=>{void (async()=>{if(!(await confirmDiscard()))return;const pending=retryCommand.current;const retry=pending?.operation==="note.start_amendment"&&pending.patient===patient&&pending.encounter===encounter&&pending.note===noteId&&pending.screen===screen;const id=retry?pending.inputs.noteId:uuidV4();void send("note.start_amendment",{noteId:id,parentId:noteId},id,retry?pending.revision:loadedRevision);})();},status==="SIGNED"||status==="AMENDED",FilePlus2)}
    {status==="DRAFT"&&amendId===noteId&&<>
     <label>{x.amendText}<textarea value={amendBody} maxLength={8192} rows={6} disabled={busy} onChange={e=>{if(!commandPending.current)setAmendBody(e.target.value);}}/></label>
     {btn(x.saveAmend,()=>{void send("note.update_amendment",{...nid,body:amendBody});},amendBody.trim().length>0,Save)}
     {btn(x.signAmend,()=>{void confirmCommit(x.signAmend).then(ok=>{if(ok)void send("note.sign_amendment",nid);});},!editorDirty,PenLine)}
    </>}
    <label>{x.reason}<input value={reason} maxLength={1024} disabled={busy} onChange={e=>{if(!commandPending.current)setReason(e.target.value);}}/></label>
    {btn(x.error,()=>{void confirmCommit(x.error).then(ok=>{if(ok)void send("note.entered_in_error",{...nid,reason});});},reason.trim().length>0&&(status==="SIGNED"||status==="AMENDED"),Ban)}
   </>}
  </section>}
  {note&&loadedCurrent&&phase!=="denied"&&phase!=="login"&&<NoteAttachments key={patient+":"+encounter+":"+noteId} patient={patient} encounter={encounter} noteId={noteId} lang={lang}/>}
  <M05TaskLinks from={screen} lang={lang} dirty={editorDirty}
   ctx={!busy&&loadedCurrent&&note&&loadedFor&&loadedFor.note===note.id&&loadedFor.patient===patient&&loadedFor.encounter===encounter&&phase!=="denied"&&phase!=="login"?loadedFor:null}
   targets={["M05-S01","M05-S02","M05-S03","M05-S04","M05-S05"]}/>
  {dialog}
 </section>;
}
