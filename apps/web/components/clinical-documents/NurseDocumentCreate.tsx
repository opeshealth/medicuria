"use client";
/**
 * Create a nursing note, a transfer note or discharge instructions for one patient (Clinical documents,
 * nurse drawing). Written through the visit note service the note editor already uses (M05 longitudinal
 * note commands): create_draft, then title and body, each fenced on the visit revision. The document is
 * saved as a note of the visit with its kind in the title. The nurse signs it here, as the doctor signs a certificate on the doctor's form:
 * the note service decides whether she may (her own note, the hospital's review rule, her signing right). When it refuses, the draft is kept and
 * the form says so; nobody is sent to the doctor's editor page, which is not a nurse's page. One command id per step per intent: a retry
 * after a lost answer replays the same commands, never a second document. The steps of one press travel in one call (command-sequence): the
 * person, the disclosure decision and the patient are then checked once for the press and not once per step; clinical-core still checks and records
 * every step. The visit's revision is read when the visit is chosen, so the press does not wait for that read either.
 */
import {PaperSheetLine} from "../notes/PaperSheetLine";
import {withPaperLine} from "../../lib/clinical/paper-sheet";
import {useEffect,useRef,useState} from "react";
import {Check,FileSignature,Loader2,PenLine,X} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {bff,csrfHeader} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {uuidV4} from "../../lib/uuid";
import {stateLabel} from "../../lib/clinical/server-message";
import {afterStep,draftFor,type Draft} from "./draft-steps";
import {tooLong} from "../../lib/clinical/kept-text.mjs";
import styles from "./clinical-documents.module.css";

type Lang="en"|"fr";
export type NurseDocumentKind="nursing"|"transfer"|"discharge";
export const DOCUMENT_CREATE_TEXT={
 en:{nursing:"Nursing note",transfer:"Transfer note",discharge:"Discharge instructions",
  visit:"Visit",chooseVisit:"Choose the visit",title:"Title",body:"Text",destination:"Receiving ward or facility",reason:"Reason for transfer",followUp:"Follow-up (appointment or contact)",
  save:"Save draft",sign:"Sign",saving:"Saving…",signing:"Signing…",cancel:"Cancel",close:"Close",
  eVisit:"Choose the visit first",eBody:"Write the text",eDestination:"Write where the patient is going",eReason:"Write the reason for the transfer",
  savedDraft:"Draft saved. It is in the list below; sign it when it is complete.",signedNote:"Signed. Open it in the list below to print it.",
  signRefused:"The draft is saved, but it was not signed: the hospital asks for a second person's review, or your job has no right to sign. Tell the ward manager.",
  loadFailed:"The visits of this patient could not be read. Try again.",noVisits:"This patient has no visit to write on yet.",
  session:"Your session has ended. Sign in again.",denied:"Your role cannot write this document for this patient.",
  refused:"Not saved: the note service did not accept it. Check the text and try again.",
  lost:"The answer did not arrive. Press Save draft again: nothing is written twice.",conflict:"The visit changed while writing. Press Save draft again."},
 fr:{nursing:"Note infirmière",transfer:"Fiche de transfert",discharge:"Consignes de sortie",
  visit:"Consultation",chooseVisit:"Choisir la consultation",title:"Titre",body:"Texte",destination:"Service ou établissement destinataire",reason:"Motif du transfert",followUp:"Suivi (rendez-vous ou contact)",
  save:"Enregistrer le brouillon",sign:"Signer",saving:"Enregistrement…",signing:"Signature en cours…",cancel:"Annuler",close:"Fermer",
  eVisit:"Choisissez d’abord la consultation",eBody:"Écrivez le texte",eDestination:"Écrivez la destination du patient",eReason:"Écrivez le motif du transfert",
  savedDraft:"Brouillon enregistré. Il est dans la liste ci-dessous ; signez-le quand il est complet.",signedNote:"Signé. Ouvrez-le dans la liste ci-dessous pour l’imprimer.",
  signRefused:"Le brouillon est enregistré, mais il n’a pas été signé : l’hôpital demande la relecture d’une deuxième personne, ou votre poste n’a pas le droit de signer. Prévenez le responsable du service.",
  loadFailed:"Les consultations de ce patient n’ont pas pu être lues. Réessayez.",noVisits:"Ce patient n’a pas encore de consultation où écrire.",
  session:"Votre session a pris fin. Reconnectez-vous.",denied:"Votre rôle ne permet pas d’écrire ce document pour ce patient.",
  refused:"Non enregistré : le service des notes l’a refusé. Vérifiez le texte et réessayez.",
  lost:"La réponse n’est pas arrivée. Appuyez de nouveau sur Enregistrer le brouillon : rien n’est écrit deux fois.",conflict:"La consultation a changé pendant l’écriture. Appuyez de nouveau sur Enregistrer le brouillon."},
} as const;
const TITLES:Record<NurseDocumentKind,{en:string;fr:string}>={nursing:{en:"Nursing note",fr:"Note infirmière"},transfer:{en:"Transfer note",fr:"Note de transfert"},discharge:{en:"Discharge instructions",fr:"Consignes de sortie"}};
type Visit={encounterId:string;stage:string;startedAt:string|null};
const visitBase=(patientId:string,encounter:string)=>"/api/clinical/longitudinal/"+encodeURIComponent(patientId.toLowerCase())+"/"+encodeURIComponent(encounter.toLowerCase());
/** The revision of the visit now, or the status of the read that did not give it. */
async function visitRevision(patientId:string,encounter:string):Promise<{revision:number}|{status:number}>{
 const r=await fetch(visitBase(patientId,encounter)+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
 const j=r.status===200?await r.json() as {patientId?:string;encounterId?:string;data?:{revision?:number}}:null;
 if(!j||j.patientId?.toLowerCase()!==patientId.toLowerCase()||j.encounterId?.toLowerCase()!==encounter.toLowerCase()||!Number.isSafeInteger(j.data?.revision))return {status:r.status};
 return {revision:j.data!.revision as number};
}
type Step=[string,Record<string,string>];

export function NurseDocumentCreate({patientId,kind,onClose,onSaved}:{patientId:string;kind:NurseDocumentKind;onClose:()=>void;onSaved?:()=>void}){
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=DOCUMENT_CREATE_TEXT[L];
 const [visits,setVisits]=useState<{phase:"loading"|"ready"|"failed";rows:Visit[]}>({phase:"loading",rows:[]});
 const [encounter,setEncounter]=useState("");
 const [title,setTitle]=useState(TITLES[kind][L]);
 const [body,setBody]=useState("");
 const [extra1,setExtra1]=useState(""),[extra2,setExtra2]=useState("");
 const [busy,setBusy]=useState(false),[toast,setToast]=useState(""),[bad,setBad]=useState("");
 /** Which button was pressed: it keeps its words and shows the turning mark while the work is under way. under: set at the press itself, so a second press before the page is drawn again does nothing. */
 const [signing,setSigning]=useState(false),under=useRef(false);
 const [savedNote,setSavedNote]=useState<string|null>(null),[signed,setSigned]=useState(false);
 const intent=useRef<Draft|null>(null);
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 /** The revision of the chosen visit, read ahead of the press and used once. Out of date at the press (409 at the first step): it is read again and the
  * steps are sent once more, which is what the press did before. A failed read ahead says nothing: the press reads for itself. */
 const ahead=useRef<{encounter:string;revision:number}|null>(null);
 useEffect(()=>{ahead.current=null;if(!encounter)return;let live=true;
  void visitRevision(patientId,encounter).then(a=>{if(live&&"revision" in a)ahead.current={encounter,revision:a.revision};}).catch(()=>{});
  return()=>{live=false;};},[patientId,encounter]);
 useEffect(()=>{let live=true;setVisits({phase:"loading",rows:[]});
  void bff<{items?:Array<Record<string,unknown>>}>("beds","GET","encounter-worklist-patient/"+patientId.toLowerCase()).then(r=>{
   if(!live)return;
   const rows=r.ok&&Array.isArray(r.data.items)?r.data.items.filter(x=>typeof x.encounterId==="string").map(x=>({encounterId:x.encounterId as string,stage:typeof x.stage==="string"?x.stage:"",startedAt:typeof x.startedAt==="string"?x.startedAt:null})):[];
   if(!r.ok){setVisits({phase:"failed",rows:[]});return;}
   setVisits({phase:"ready",rows});
   const active=rows.find(x=>x.stage==="ACTIVE")??rows.find(x=>x.stage==="DISCHARGE_PLANNED")??[...rows].sort((a,b)=>String(b.startedAt??"").localeCompare(String(a.startedAt??"")))[0];
   if(active)setEncounter(active.encounterId);});
  return()=>{live=false;};},[patientId]);
 const fullBody=()=>{
  const parts:string[]=[];
  if(kind==="transfer"){
   parts.push(t.destination+": "+extra1.trim());
   parts.push(t.reason+": "+extra2.trim());
  }
  parts.push(body.trim());
  if(kind==="discharge"&&extra2.trim())parts.push(t.followUp+": "+extra2.trim());
  return parts.filter(Boolean).join("\n");
 };
 /** What the form says and keeps after a step that was not accepted. The ids are kept with the step reached, so pressing Save again after a lost answer
  * continues there and never makes a second document. */
 function notAccepted(op:string,status:number,cmd:Draft){
  afterStep(cmd,status,uuidV4);
  if(!alive.current)return;
  if(status===401){setToast(t.session);return;}
  // The text is saved by now: a refused signature (no right, or a second person must review) keeps the draft and says so.
  if(op==="note.sign"&&[400,403,404,422].includes(status)){setSavedNote(cmd.noteId);setToast(t.signRefused);return;}
  if(status===403||status===404){setToast(t.denied);return;}
  if(status===409){setToast(t.conflict);return;}
  setToast(status>=500?t.lost:t.refused);
 }
 /**
  * The steps not confirmed yet, in one call. Each step the service accepted moves the draft on (its revision, its next step). Gives null when all were
  * accepted, or the step that was not and its status; -1: the answer could not be read, so nothing is known and the same commands are sent again.
  */
 async function runSteps(steps:Step[],cmd:Draft,base:string):Promise<null|{op:string;status:number;moved:boolean}>{
  const first=cmd.next,from=cmd.revision as number;
  const r=await fetch(base+"/command-sequence",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
   body:JSON.stringify({commands:steps.slice(first).map(([operation,inputs],i)=>({commandId:cmd.ids[first+i],expectedRevision:from+i,operation,inputs}))})});
  if(r.status!==200)return {op:steps[first][0],status:r.status,moved:false};
  const j=await r.json() as {steps?:Array<{revision?:number}>;stopped?:{step?:number;status?:number}|null};
  const done=Array.isArray(j.steps)?j.steps:null,stopped=j.stopped??null;
  if(!done||done.length>steps.length-first||done.some((x,i)=>x?.revision!==from+i+1)||(stopped?stopped.step!==done.length||done.length>=steps.length-first||!Number.isSafeInteger(stopped.status):done.length!==steps.length-first))return {op:steps[first][0],status:-1,moved:false};
  cmd.revision=from+done.length;cmd.next=first+done.length;
  return stopped?{op:steps[cmd.next][0],status:stopped.status as number,moved:done.length>0}:null;
 }
 async function save(sign:boolean){
  if(busy||under.current)return;
  if(!encounter){setBad("visit");setToast(t.eVisit);document.getElementById("ndc-visit")?.focus();return;}
  if(kind==="transfer"){
   if(!extra1.trim()){setBad("x1");setToast(t.eDestination);document.getElementById("ndc-x1")?.focus();return;}
   if(!extra2.trim()){setBad("x2");setToast(t.eReason);document.getElementById("ndc-x2")?.focus();return;}
  }
  if(!body.trim()){setBad("body");setToast(t.eBody);document.getElementById("ndc-body")?.focus();return;}
  const text=fullBody(),long=tooLong(L,t.body,text,8000);
  if(long){setBad("body");setToast(long);document.getElementById("ndc-body")?.focus();return;}
  // The note service refuses an empty title: a cleared one falls back to the kind of document.
  const named=(title.trim()||TITLES[kind][L]).slice(0,160);
  const cmd=intent.current=draftFor(intent.current,JSON.stringify([patientId,encounter,kind]),JSON.stringify([named,text]),uuidV4);
  const base=visitBase(patientId,encounter);
  under.current=true;setSigning(sign);setBusy(true);setToast("");setBad("");
  try{
   const steps:Step[]=[["note.create_draft",{noteId:cmd.noteId}],["note.title_draft",{noteId:cmd.noteId,title:named}],["note.write_draft",{noteId:cmd.noteId,body:text}],...(sign?[["note.sign",{noteId:cmd.noteId}] as Step]:[])];
   for(let again=false;;again=true){
    let readAhead=false;
    if(cmd.revision===null){
     const kept=ahead.current;ahead.current=null;
     if(!again&&kept&&kept.encounter===encounter){cmd.revision=kept.revision;readAhead=true;}
     else{
      const now=await visitRevision(patientId,encounter);
      if("status" in now){setToast(now.status===401?t.session:now.status===403||now.status===404?t.denied:t.loadFailed);return;}
      cmd.revision=now.revision;
     }
    }
    if(cmd.next>=steps.length)break;
    const end=await runSteps(steps,cmd,base);
    if(end===null)break;
    if(end.status===-1){if(alive.current)setToast(t.lost);return;}
    // The revision read ahead was out of date and nothing was written: read it now and send the steps once more, as the press always did.
    if(readAhead&&end.status===409&&!end.moved){afterStep(cmd,409,uuidV4);continue;}
    notAccepted(end.op,end.status,cmd);
    if(end.op==="note.sign"&&end.status!==401&&end.status!==409&&end.status<500){intent.current=null;onSaved?.();}
    return;
   }
   // Said as soon as the service answered; the list below reads itself again behind the form.
   setSavedNote(cmd.noteId);setSigned(sign);intent.current=null;onSaved?.();
  }catch{setToast(t.lost);}
  finally{under.current=false;if(alive.current)setBusy(false);}
 }
 const turning=<Loader2 className={styles.spin} aria-hidden="true" data-busy-mark=""/>;
 return <form className={styles.createForm} noValidate onSubmit={e=>{e.preventDefault();void save(true);}} data-nurse-document-create={kind}>
  <h3><PenLine aria-hidden="true"/>{t[kind]}</h3>
  {visits.phase==="failed"?<p role="alert">{t.loadFailed}</p>:visits.phase==="ready"&&!visits.rows.length?<p role="status">{t.noVisits}</p>:null}
  <div className={styles.field}><label htmlFor="ndc-visit">{t.visit}</label>
   <select id="ndc-visit" value={encounter} aria-invalid={bad==="visit"||undefined} aria-describedby={bad==="visit"?"ndc-said":undefined} disabled={visits.phase!=="ready"} onChange={e=>{intent.current=null;setEncounter(e.target.value);}}>
    <option value="">{t.chooseVisit}</option>
    {visits.rows.map(v=><option key={v.encounterId} value={v.encounterId}>{[v.stage?stateLabel(v.stage,L):"",v.startedAt?showTime(v.startedAt):""].filter(Boolean).join(" · ")}</option>)}
   </select></div>
  <div className={styles.field}><label htmlFor="ndc-title">{t.title}</label>
   <input id="ndc-title" maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></div>
  {kind==="transfer"&&<>
   <div className={styles.field}><label htmlFor="ndc-x1">{t.destination} *</label>
    <input id="ndc-x1" maxLength={200} value={extra1} aria-invalid={bad==="x1"||undefined} aria-describedby={bad==="x1"?"ndc-said":undefined} aria-required="true" onChange={e=>setExtra1(e.target.value)}/></div>
   <div className={styles.field}><label htmlFor="ndc-x2">{t.reason} *</label>
    <input id="ndc-x2" maxLength={500} value={extra2} aria-invalid={bad==="x2"||undefined} aria-describedby={bad==="x2"?"ndc-said":undefined} aria-required="true" onChange={e=>setExtra2(e.target.value)}/></div>
  </>}
  {kind==="discharge"&&<div className={styles.field}><label htmlFor="ndc-x2">{t.followUp}</label>
   <input id="ndc-x2" maxLength={500} value={extra2} onChange={e=>setExtra2(e.target.value)}/></div>}
  <PaperSheetLine lang={lang==="fr"?"fr":"en"} onAdd={line=>setBody(v=>withPaperLine(v,line))}/>
  <div className={styles.field}><label htmlFor="ndc-body">{t.body} *</label>
   <textarea id="ndc-body" rows={6} maxLength={8000} value={body} aria-invalid={bad==="body"||undefined} aria-describedby={bad==="body"?"ndc-said":undefined} aria-required="true" onChange={e=>setBody(e.target.value)}/></div>
  {savedNote&&!toast?<p role="status">{signed?t.signedNote:t.savedDraft}</p>:null}
  <p id="ndc-said" role="status" aria-live="polite">{toast}</p>
  <div className={styles.createActs}>
   <button type="button" className="button-secondary" onClick={onClose} disabled={busy}><X aria-hidden="true"/>{savedNote?t.close:t.cancel}</button>
   {!savedNote&&<><button type="button" className="button-secondary" disabled={busy&&signing} aria-busy={(busy&&!signing)||undefined} onClick={()=>void save(false)}>{busy&&!signing?turning:<Check aria-hidden="true"/>}{busy&&!signing?t.saving:t.save}</button>
    {/* Busy is not disabled: the pressed button keeps its colour and its words ("Signing…") beside the turning mark; save() ignores a second press. */}
    <button type="submit" className="button-primary" disabled={busy&&!signing} aria-busy={(busy&&signing)||undefined}>{busy&&signing?turning:<FileSignature aria-hidden="true"/>}{busy&&signing?t.signing:t.sign}</button></>}
  </div>
 </form>;
}
export default NurseDocumentCreate;
