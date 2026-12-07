"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {OutsideShell} from "../app-shell/ShellControls";
import {EncounterPicker,NotePicker,PatientPicker} from "../shared-pickers/pickers";
import {takePatientHandoff} from "../encounters/patient-handoff";
import {takeEncounterContext} from "../encounters/encounter-context";
import {StartVisit} from "./StartVisit";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import {WorkspaceHomeLink} from "../app-shell/WorkspaceHomeLink";
import {bff,csrfHeader} from "../../lib/clinical-bff";
import "./note-workbench.css";
import actions from "../shared-pickers/actions.module.css";
import {staffName,useStaffNames} from "./use-staff-names";
import {takeContext,dropContext} from "../../lib/m05/task-context";
import {useUnsavedNavigation} from "./use-unsaved-navigation";
import {M05TaskLinks,M05_LEAVE_PROMPT} from "./M05TaskLinks";
import {noteDraftChanged,reconcileNoteDraft,savedNotePart,type EditorDraft,type SavedNotePart} from "../../lib/m05/note-editor-state";
import {useConfirmDialog} from "../dashboards/kit";
import {Ban,ClipboardCheck,FilePlus2,FileText,Languages,PenLine,Printer,RefreshCcw,Save,Send,Trash2,Undo2,UserRoundCheck,UserRoundPlus,X,type LucideIcon} from "lucide-react";

export type NoteScreen="M05-S02"|"M05-S04"|"M05-S05";
type Note={id:string;status:string;author:string;title:string;body:string;confidential:boolean;sections:Record<string,string>};
type Diagnosis={diagnosisId:string;codeSystem:string;code:string;display:string;certainty:string;role:string;status:string};
type DxState={state:"idle"|"loading"|"ok"|"signin"|"denied"|"unavailable";rows:Diagnosis[]};
/** The four section keys named by the M05-S02 screen specification; note.set_section stores them as given. */
const SECTION_KEYS=["history","examination","assessment","plan"] as const;
type PendingNoteCommand={fingerprint:string;commandId:string;patient:string;encounter:string;note:string;screen:NoteScreen;operation:string;inputs:Record<string,string>;revision:number};
type Phase="idle"|"loading"|"ready"|"saving"|"login"|"denied"|"unavailable"|"invalid"|"conflict";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
const names={
 "M05-S02":{en:"Note editor",fr:"Éditeur de note"},
 "M05-S04":{en:"Note signing review",fr:"Révision de signature de note"},
 "M05-S05":{en:"Signed note and amendments",fr:"Note signée et amendements"}
} as const;
const t={
 en:{patient:"Patient",encounter:"Encounter",note:"Clinical note",load:"Load authorized record",clear:"Clear patient context",title:"Title",body:"Note text",status:"Status",author:"Author",
  reviewer:"Reviewer",chooseReviewer:"Select a staff member",staffUnavailable:"The staff list is not available to your role. Enter the reviewer's staff identifier.",staffId:"Reviewer staff identifier",reason:"Reason",saveDraft:"Save draft",saveTitle:"Save title",saveText:"Save text",requestReview:"Request review",ready:"Mark ready to sign",revise:"Return for revision",sign:"Sign note",
  print:"Print note",printOnlySigned:"Only a signed or amended note can be printed.",cosignReq:"Request co-signature",cosign:"Co-sign",amend:"Create linked amendment",amendText:"Amendment text",saveAmend:"Save amendment",signAmend:"Sign amendment",error:"Mark entered in error",
  idle:"No record loaded",loading:"Loading",ready_:"Record loaded",saving:"Submitting command",login:"Staff authentication required",denied:"Not found or access denied",
  unavailable:"The clinical source is unavailable or returned an invalid record. Review the reported command outcome before retrying.",invalid:"Enter valid identifiers",conflict:"The step was refused: the note changed, or this step is not allowed in its current state or for you (for example, you cannot co-sign a note you wrote). Reload and check.",
  start:"Start new draft",sections:"Note sections",history:"History",examination:"Examination",assessment:"Assessment",plan:"Plan",saveSection:"Save section",removeSection:"Remove section",unsaved:"Unsaved changes",saveFirst:"Save your note changes before review or signature.",reloadRequired:"The command was accepted. Reload its authorized readback before another command.",encounterLabel:"Encounter",
  diagnoses:"Active diagnoses for this encounter",dxLoading:"Loading diagnoses",dxNone:"No active diagnosis is recorded for this encounter.",dxSignin:"Hospital sign-in is required to read diagnoses. This is not a statement that none exist.",dxDenied:"Diagnoses could not be disclosed to this role. This is not a statement that none exist.",dxUnavailable:"Diagnoses are unavailable. This is not a statement that none exist.",dxCode:"Code",dxDisplay:"Display text",dxCertainty:"Certainty",dxRole:"Role",
  done:"Command accepted at revision",note_:"The server decides who may act. Signing, review and co-signature need a second person where required; nothing here is clinical approval.",lang:"Français"},
 fr:{patient:"Patient",encounter:"Consultation",note:"Note",load:"Charger le dossier autorisé",clear:"Effacer le contexte patient",title:"Titre",body:"Texte de la note",status:"Statut",author:"Auteur",
  reviewer:"Réviseur",chooseReviewer:"Choisir un membre du personnel",staffUnavailable:"La liste du personnel n’est pas accessible à votre rôle. Saisissez l’identifiant du réviseur.",staffId:"Identifiant du réviseur",reason:"Motif",saveDraft:"Enregistrer l’ébauche",saveTitle:"Enregistrer le titre",saveText:"Enregistrer le texte",requestReview:"Demander une révision",ready:"Prête à signer",revise:"Renvoyer pour correction",sign:"Signer la note",
  print:"Imprimer la note",printOnlySigned:"Seule une note signée ou amendée peut être imprimée.",cosignReq:"Demander une cosignature",cosign:"Cosigner",amend:"Créer un amendement lié",amendText:"Texte de l’amendement",saveAmend:"Enregistrer l’amendement",signAmend:"Signer l’amendement",error:"Marquer comme erreur",
  idle:"Aucun dossier chargé",loading:"Chargement",ready_:"Dossier chargé",saving:"Envoi de la commande",login:"Authentification du personnel requise",denied:"Introuvable ou accès refusé",
  unavailable:"La source clinique est indisponible ou le dossier est invalide. Vérifiez le résultat de la commande avant de réessayer.",invalid:"Saisir des identifiants valides",conflict:"L’étape a été refusée : la note a changé, ou cette étape n’est pas permise dans son état actuel ou pour vous (par exemple, vous ne pouvez pas cosigner votre propre note). Rechargez et vérifiez.",
  start:"Commencer une ébauche",sections:"Sections de la note",history:"Anamnèse",examination:"Examen",assessment:"Évaluation",plan:"Plan",saveSection:"Enregistrer la section",removeSection:"Retirer la section",unsaved:"Modifications non enregistrées",saveFirst:"Enregistrez les modifications de la note avant la révision ou la signature.",reloadRequired:"La commande a été acceptée. Rechargez son résultat autorisé avant une autre commande.",encounterLabel:"Consultation",
  diagnoses:"Diagnostics actifs de cette consultation",dxLoading:"Chargement des diagnostics",dxNone:"Aucun diagnostic actif n’est enregistré pour cette consultation.",dxSignin:"Connexion hospitalière requise pour lire les diagnostics. Cela ne signifie pas qu’il n’y en a aucun.",dxDenied:"Les diagnostics ne peuvent pas être communiqués à ce rôle. Cela ne signifie pas qu’il n’y en a aucun.",dxUnavailable:"Diagnostics indisponibles. Cela ne signifie pas qu’il n’y en a aucun.",dxCode:"Code",dxDisplay:"Libellé",dxCertainty:"Certitude",dxRole:"Rôle",
  done:"Commande acceptée à la révision",note_:"Le serveur décide qui peut agir. Signature, révision et cosignature exigent une seconde personne le cas échéant ; aucune approbation clinique ici.",lang:"English"}
};
export default function NoteWorkbench({screen}:{screen:NoteScreen}){
 const [lang,setLang]=useShellLanguage(),x=t[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 const [patient,setPatient]=useState(""),[encounter,setEncounter]=useState(""),[noteId,setNoteId]=useState("");
 const [note,setNote]=useState<Note|null>(null),[loadedRevision,setLoadedRevision]=useState(0);
 const [edits,setEdits]=useState<Record<string,string>>({}),[dx,setDx]=useState<DxState>({state:"idle",rows:[]});
 const dxRequest=useRef(0);
 const consumedHandoff=useRef<{screen:NoteScreen;value:{patient:string;encounter:string;note?:string}|null}|null>(null);
 const [noVisits,setNoVisits]=useState(false),[visitsEpoch,setVisitsEpoch]=useState(0);
 const onVisitsLoaded=useCallback((rows:unknown[],listed?:boolean)=>setNoVisits(listed===true&&rows.length===0),[]);
 const [autoLoad,setAutoLoad]=useState(false),[loadedFor,setLoadedFor]=useState<{patient:string;encounter:string;note:string;screen:NoteScreen}|null>(null);
 const [title,setTitle]=useState(""),[body,setBody]=useState(""),[reviewer,setReviewer]=useState(""),[reason,setReason]=useState("");
 const [amendId,setAmendId]=useState(""),[amendBody,setAmendBody]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[message,setMessage]=useState("");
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
  return ask({title:lang==="fr"?"Modifications non enregistrées":"Unsaved changes",message:M05_LEAVE_PROMPT[lang],tone:"danger"});
 },[ask,dirty,lang]);
 const invalidateRecord=useCallback(()=>{
  recordRequest.current++;dxRequest.current++;recordAbort.current?.abort();recordAbort.current=null;retryCommand.current=null;acceptedReadbackPending.current=false;
  setAutoLoad(false);setNote(null);setLoadedFor(null);setLoadedRevision(0);setTitle("");setBody("");setEdits({});setReviewer("");setReason("");
  setAmendId("");setAmendBody("");setDx({state:"idle",rows:[]});setPhase("idle");setMessage("");
 },[]);
 const changeContext=useCallback(async(next:{patient:string;encounter:string;note:string})=>{
  if(commandPending.current||!(await confirmDiscard()))return;
  dropContext();invalidateRecord();activeScope.current={...next,screen};
  setPatient(next.patient);setEncounter(next.encounter);setNoteId(next.note);
 },[confirmDiscard,invalidateRecord,screen]);
 const scrubDenied=useCallback((status:number)=>{
  dropContext();invalidateRecord();activeScope.current={patient:"",encounter:"",note:"",screen};
  setPatient("");setEncounter("");setNoteId("");setPhase(status===401?"login":"denied");
 },[invalidateRecord,screen]);
 useEffect(()=>{
  // One-use task hand-off. Clinical text is never put in browser storage.
  if(!consumedHandoff.current||consumedHandoff.current.screen!==screen){
   const q=new URLSearchParams(location.search);
   const qp=(k:string)=>{const raw=q.get(k)?.trim().toLowerCase()??"";return uuid.test(raw)?raw:"";};
   const up=qp("patientId"),ue=qp("encounterId"),un=qp("noteId");
   if(q.has("patientId")||q.has("encounterId")||q.has("noteId"))history.replaceState(history.state,"",location.pathname);
   const m05=takeContext();
   const enc=m05?null:takeEncounterContext();
   const fromUrl=!m05&&!enc&&(up||ue||un)?{patient:up,encounter:ue,...(un?{note:un}:{})}:null;
   const pat=!m05&&!enc&&!fromUrl?takePatientHandoff():null;
   const resolved=m05??enc??fromUrl??(pat?{patient:pat,encounter:""}:null);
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
   if(screen==="M05-S04"||screen==="M05-S02")void loadDiagnoses();
   return true;
  }catch{if(current()&&!controller.signal.aborted)setPhase("unavailable");return false;}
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
   const id=retry?pending.inputs.noteId:crypto.randomUUID();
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
    title:lang==="fr"?"Compte-rendu d’hospitalisation / Sortie":"Discharge Summary",
    history:lang==="fr"?"Motif d’hospitalisation et évolution clinique : ":"Reason for admission and hospital course summary: ",
    examination:lang==="fr"?"État clinique à la sortie : ":"Clinical condition and exam at discharge: ",
    assessment:lang==="fr"?"Diagnostics de sortie confirmés : ":"Final discharge diagnoses: ",
    plan:lang==="fr"?"Ordonnance de sortie, signes d’alerte et rendez-vous de suivi : ":"Discharge medications, red-flag precautions, and follow-up appointments: "
   }
  }[tpl];
  if(!title.trim())setTitle(templates.title);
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
 useEffect(()=>{
  if(!autoLoad||!ids)return;
  setAutoLoad(false);
  if(uuid.test(noteId)){setPhase("loading");void readNote(noteId);return;}
  let live=true;
  void (async()=>{
   try{
    const r=await fetch(base+"/note-index",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
    if(!live||r.status!==200)return;
    const j=await r.json() as {patientId?:string;encounterId?:string;data?:{notes?:{id:string;status:string}[]}};
    if(!live||j?.patientId!==patient||j?.encounterId!==encounter||!Array.isArray(j.data?.notes)||!j.data.notes.length)return;
    const notes=j.data.notes.filter(n=>n&&uuid.test(n.id));
    if(!notes.length)return;
    const preferred=screen==="M05-S02"?notes.find(n=>n.status==="DRAFT"):screen==="M05-S04"?notes.find(n=>n.status==="REVIEW"||n.status==="READY"):notes.find(n=>n.status==="SIGNED"||n.status==="AMENDED");
    const pick=preferred??notes[0];
    if(activeScope.current.patient!==patient||activeScope.current.encounter!==encounter||activeScope.current.screen!==screen)return;
    activeScope.current={patient,encounter,note:pick.id,screen};
    setNoteId(pick.id);setPhase("loading");void readNote(pick.id);
   }catch{/* user can pick or start a draft manually */}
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
 return <section className="syn-note" lang={lang} data-real-screen-id={screen}>
  <WorkspaceHomeLink lang={lang}/>
  <header><h1>{names[screen][lang]}</h1>
   <OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages className="icon-md" aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note">{x.note_}</p>
  <form noValidate onSubmit={e=>{e.preventDefault();void load();}}>
   <fieldset disabled={busy} className="syn-note-context">
   <PatientPicker id="note-patient" lang={lang} value={patient} onChange={id=>{void changeContext({patient:id,encounter:"",note:""});}}/>
   <EncounterPicker key={patient+":"+visitsEpoch} id="note-encounter" lang={lang} patient={patient} value={encounter} onChange={id=>{void changeContext({patient,encounter:id,note:""});}} onLoaded={onVisitsLoaded}/>
   {noVisits&&!encounter&&<StartVisit patient={patient} lang={lang} onStarted={id=>{setVisitsEpoch(n=>n+1);void changeContext({patient,encounter:id,note:""});}}/>}
   <NotePicker id="note-id" lang={lang} patient={patient} encounter={encounter} value={noteId} onChange={id=>{void changeContext({patient,encounter,note:id});}}/>
   <div className="syn-note-actions">
   <button type="submit" disabled={busy}><RefreshCcw className="icon-md" aria-hidden="true"/>{x.load}</button>
   {screen==="M05-S02"&&<button type="button" className={actions.secondary} disabled={busy||!ids} onClick={()=>{void startDraft();}}><FilePlus2 className="icon-md" aria-hidden="true"/>{x.start}</button>}
   </div>
   </fieldset>
   <div className="syn-note-actions"><button type="button" className={actions.secondary} disabled={phase==="saving"} onClick={()=>{void changeContext({patient:"",encounter:"",note:""});}}><X className="icon-md" aria-hidden="true"/>{x.clear}</button></div>
  </form>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{phase==="ready"?x.ready_:x[phase]}{message&&<span> {message}</span>}</div>
  {note&&loadedCurrent&&<section aria-label={x.status}>
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:"0.75rem",marginBottom:"0.75rem"}}>
    <dl style={{margin:0}}><dt>{x.status}</dt><dd>{stateLabel(status,lang)}</dd><dt>{x.author}</dt><dd>{staffName(staff,note.author,lang)}</dd></dl>
    {screen==="M05-S02"&&status==="DRAFT"&&<div style={{display:"flex",alignItems:"center",gap:"0.5rem",flexWrap:"wrap"}}>
     <span style={{fontSize:"0.82rem",fontWeight:600,color:editorDirty?"var(--warning-fg,#854D0E)":"var(--success-fg,#166534)"}}>{editorDirty?(lang==="fr"?"Modifications en attente":"Unsaved edits"):(lang==="fr"?"Brouillon synchronisé":"Draft saved")}</span>
     {btn(lang==="fr"?"Tout enregistrer":"Save all draft changes",()=>{void saveAllDraft();},status==="DRAFT"&&editorDirty,Save,true)}
    </div>}
   </div>
   {screen==="M05-S02"&&<>
    {status==="DRAFT"&&<div style={{display:"flex",alignItems:"center",gap:"0.5rem",flexWrap:"wrap",padding:"0.6rem 0.75rem",border:"1px solid var(--divider,#D9E0E7)",borderRadius:"var(--radius-card,8px)",background:"var(--canvas,#F7F5F0)",marginBottom:"0.75rem"}}>
     <span style={{fontSize:"0.82rem",fontWeight:600,color:"var(--brand,#073656)",display:"inline-flex",alignItems:"center",gap:"0.3rem"}}><FileText className="icon-sm" aria-hidden="true"/>{lang==="fr"?"Modèles SOAP :":"SOAP Templates:"}</span>
     <button type="button" className={actions.secondary} onClick={()=>applySoapTemplate("progress")}>{lang==="fr"?"Évolution":"Progress Note"}</button>
     <button type="button" className={actions.secondary} onClick={()=>applySoapTemplate("admission")}>{lang==="fr"?"Admission (H&P)":"Admission H&P"}</button>
     <button type="button" className={actions.secondary} onClick={()=>applySoapTemplate("discharge")}>{lang==="fr"?"Sortie":"Discharge Summary"}</button>
    </div>}
    <label>{x.title}<input value={title} maxLength={160} onChange={e=>{if(!commandPending.current)setTitle(e.target.value);}} disabled={busy||status!=="DRAFT"}/></label>
    <label>{x.body}<textarea value={body} maxLength={8192} rows={10} onChange={e=>{if(!commandPending.current)setBody(e.target.value);}} disabled={busy||status!=="DRAFT"}/></label>
    <div className="syn-note-actions">
     {btn(x.saveTitle,()=>{void send("note.title_draft",{...nid,title});},status==="DRAFT"&&title.trim().length>0,Save)}
     {btn(x.saveText,()=>{void send("note.write_draft",{...nid,body});},status==="DRAFT"&&body.trim().length>0,Save,true)}
    </div>
    {editorDirty&&<p role="note">{x.saveFirst}</p>}
    <h2>{x.sections}</h2>
    {SECTION_KEYS.map(key=>{
     const stored=note.sections[key]??"",value=edits[key]??stored,changed=value!==stored;
     return <div key={key} className="syn-note-section">
      <label>{x[key]}<textarea value={value} maxLength={4096} rows={4} onChange={e=>{if(commandPending.current)return;const v=e.target.value;setEdits(d=>({...d,[key]:v}));}} disabled={busy||status!=="DRAFT"}/></label>
      <div className="syn-note-actions">
       {btn(value.trim().length>0||!stored?x.saveSection:x.removeSection,()=>{void saveSection(key,value);},status==="DRAFT"&&changed&&(value.trim().length>0||stored.length>0),value.trim().length>0||!stored?Save:Trash2)}
       {changed&&<span>{x.unsaved}</span>}
      </div>
     </div>;
    })}
    {reviewerField}
    {btn(x.requestReview,()=>{void send("note.request_review",{...nid,reviewerId:reviewer});},status==="DRAFT"&&uuid.test(reviewer)&&!editorDirty,Send)}
   </>}
   {screen!=="M05-S02"&&(status==="SIGNED"||status==="AMENDED")&&<div className="syn-note-actions syn-note-noprint"><button type="button" className={actions.secondary} onClick={()=>window.print()}><Printer className="icon-md" aria-hidden="true"/>{x.print}</button></div>}
   {screen!=="M05-S02"&&<><h2>{x.body}</h2><pre className="syn-note-body">{note.body}</pre>
    {Object.keys(note.sections).length>0&&<><h2>{x.sections}</h2>
     {[...SECTION_KEYS.filter(k=>note.sections[k]!==undefined),...Object.keys(note.sections).filter(k=>!(SECTION_KEYS as readonly string[]).includes(k)).sort()].map(k=><div key={k}>
      <h3>{(SECTION_KEYS as readonly string[]).includes(k)?x[k as typeof SECTION_KEYS[number]]:k}</h3><pre className="syn-note-body">{note.sections[k]}</pre>
     </div>)}
    </>}
   </>}
   {(screen==="M05-S04"||screen==="M05-S02")&&<section aria-label={x.diagnoses} style={{marginTop:"1rem",padding:"0.75rem 1rem",border:"1px solid var(--divider,#D9E0E7)",borderRadius:"var(--radius-card,8px)",background:"var(--surface,#FFFFFF)"}}>
    <h2>{x.diagnoses}</h2>
    <p role="status" aria-live="polite" data-diagnosis-status={dx.state}>{dx.state==="loading"?x.dxLoading:dx.state==="signin"?x.dxSignin:dx.state==="denied"?x.dxDenied:dx.state==="unavailable"?x.dxUnavailable:dx.state==="ok"&&active.length===0?x.dxNone:""}</p>
    {active.length>0&&<div className="syn-note-table"><table>
     <thead><tr><th scope="col">{x.dxCode}</th><th scope="col">{x.dxDisplay}</th><th scope="col">{x.dxCertainty}</th><th scope="col">{x.dxRole}</th></tr></thead>
     <tbody>{active.map(d=><tr key={d.diagnosisId}><td>{d.codeSystem} {d.code}</td><td>{d.display}</td><td>{stateLabel(d.certainty,lang)}</td><td>{stateLabel(d.role,lang)}</td></tr>)}</tbody>
    </table></div>}
   </section>}
   {screen==="M05-S04"&&<div className="syn-note-actions">
    {btn(x.ready,()=>{void send("note.ready_to_sign",nid);},status==="REVIEW"&&!editorDirty,ClipboardCheck)}
    {btn(x.revise,()=>{void send("note.request_revision",nid);},status==="REVIEW"&&!editorDirty,Undo2)}
    {btn(x.sign,()=>{void send("note.sign",nid);},status==="READY"&&!editorDirty,PenLine,true)}
   </div>}
   {screen==="M05-S05"&&<>
    <div className="syn-note-actions">
     {reviewerField}
     {btn(x.cosignReq,()=>{void send("note.request_cosign",{...nid,reviewerId:reviewer});},status==="SIGNED"&&uuid.test(reviewer),UserRoundPlus)}
     {btn(x.cosign,()=>{void send("note.cosign",nid);},status==="SIGNED",UserRoundCheck)}
    </div>
    <h2>{x.amend}</h2>
    {btn(x.amend,()=>{void (async()=>{if(!(await confirmDiscard()))return;const pending=retryCommand.current;const retry=pending?.operation==="note.start_amendment"&&pending.patient===patient&&pending.encounter===encounter&&pending.note===noteId&&pending.screen===screen;const id=retry?pending.inputs.noteId:crypto.randomUUID();void send("note.start_amendment",{noteId:id,parentId:noteId},id,retry?pending.revision:loadedRevision);})();},status==="SIGNED"||status==="AMENDED",FilePlus2)}
    {status==="DRAFT"&&amendId===noteId&&<>
     <label>{x.amendText}<textarea value={amendBody} maxLength={8192} rows={6} disabled={busy} onChange={e=>{if(!commandPending.current)setAmendBody(e.target.value);}}/></label>
     {btn(x.saveAmend,()=>{void send("note.update_amendment",{...nid,body:amendBody});},amendBody.trim().length>0,Save)}
     {btn(x.signAmend,()=>{void send("note.sign_amendment",nid);},!editorDirty,PenLine)}
    </>}
    <label>{x.reason}<input value={reason} maxLength={1024} disabled={busy} onChange={e=>{if(!commandPending.current)setReason(e.target.value);}}/></label>
    {btn(x.error,()=>{void send("note.entered_in_error",{...nid,reason});},reason.trim().length>0&&(status==="SIGNED"||status==="AMENDED"),Ban)}
   </>}
  </section>}
  <M05TaskLinks from={screen} lang={lang} dirty={editorDirty}
   ctx={!busy&&loadedCurrent&&note&&loadedFor&&loadedFor.note===note.id&&loadedFor.patient===patient&&loadedFor.encounter===encounter&&phase!=="denied"&&phase!=="login"?loadedFor:null}
   targets={["M05-S01","M05-S02","M05-S03","M05-S04","M05-S05"]}/>
  {dialog}
 </section>;
}
