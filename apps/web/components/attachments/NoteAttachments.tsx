"use client";
/** Attachments of a clinical note, shown in the note editor. Calls /api/attachments/proxy, and reads the patient's active consents from the privacy
 * service. An attachment needs a consent and stays closed until its malware scan is clean. */
import {uuidV4} from "../../lib/uuid";
import {Ban,Eye,FilePlus2,RefreshCcw,ShieldCheck} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {Badge,CheckField,Field,FormActions,FormSection,RequiredNote,StateMessage,useConfirmDialog} from "../dashboards/kit";
import {showTime} from "../../lib/facility-profile";
import {stateLabel} from "../../lib/clinical/server-message";
import {MAX_BYTES,attachmentsApi,errorLabel,scanLabel,sha256Hex,sizeLabel,uuid,validMediaType,validStorageRef,type AttachmentRow,type Locale} from "../../lib/attachments/client";

/**
 * Attachments of one clinical note (M05, PA-04): list, view, add and consent withdrawal, through /api/attachments/proxy.
 * The file chosen on this device is only read here to compute its fingerprint, size and type; it is never uploaded. The document itself
 * must already be in the hospital document store, whose reference is entered. A new attachment stays blocked until an independent malware
 * scan marks it clean, and a consent withdrawal blocks it for good. The clinical service checks every permission.
 */
const T={
 en:{title:"Attachments",intro:"Documents kept in the hospital document store and linked to this note. Medicuria stores the reference and fingerprint, not the file.",
  loading:"Loading attachments…",none:"No document is attached to this note.",denied:"Your role cannot see the attachments of this note.",signin:"Sign in to see attachments.",
  failed:"The attachments could not be loaded. Nothing was changed.",retry:"Retry",refresh:"Refresh",
  type:"Type",size:"Size",scan:"Scan",consent:"Consent",added:"Added",action:"Action",view:"View",withdraw:"Withdraw consent",
  withdrawn:"Consent withdrawn — blocked",given:"Consent on file",releasable:"Can be released to staff",blocked:"Blocked: cannot be released",
  details:"Attachment details",release:"Release check",checking:"Checking with the clinical service…",checkFailed:"The release check could not be completed. Treat the document as blocked.",
  add:"Attach a document",file:"Document on this device (read here only, not uploaded)",storage:"Document store reference",
  storageHint:"Where the hospital document store keeps this document, for example docstore:2026/12/scan-0042.pdf. At least 8 characters; letters, digits and : / _ . - only.",
  consentRef:"Patient consent covering this document",consentLoading:"Loading the patient's consents…",consentNone:"No active consent is on record for this patient. Record one in Privacy and consent first.",
  consentFailed:"Consents could not be loaded, so nothing can be attached. Retry.",consentDenied:"Your role cannot read this patient's consents, so nothing can be attached here.",
  confirmFile:"I checked that this is the right document for this patient",register:"Attach document",computing:"Reading the file fingerprint…",
  badFile:"Choose a file from 1 byte to 512 MB with a recognised type.",badStorage:"Enter the document store reference in the form shown.",badConsent:"Choose the consent.",
  saved:"Attached. It stays blocked until the malware scan marks it clean.",withdrawDone:"Consent withdrawn. The document can no longer be released.",
  withdrawTitle:"Withdraw consent for this document?",withdrawBody:"The document is blocked permanently and can never be released again. The clinical service records who withdrew consent and when. This cannot be undone.",
  cancel:"Keep consent",noEncounter:"Open the note from a visit to attach documents.",purpose:"Purpose"},
 fr:{title:"Pièces jointes",intro:"Documents conservés dans la gestion documentaire de l’hôpital et liés à cette note. Medicuria conserve la référence et l’empreinte, pas le fichier.",
  loading:"Chargement des pièces jointes…",none:"Aucun document n’est joint à cette note.",denied:"Votre rôle ne permet pas de voir les pièces jointes de cette note.",signin:"Connectez-vous pour voir les pièces jointes.",
  failed:"Les pièces jointes n’ont pas pu être chargées. Rien n’a été modifié.",retry:"Réessayer",refresh:"Actualiser",
  type:"Type",size:"Taille",scan:"Analyse",consent:"Consentement",added:"Ajoutée",action:"Action",view:"Voir",withdraw:"Retirer le consentement",
  withdrawn:"Consentement retiré — bloqué",given:"Consentement enregistré",releasable:"Peut être communiqué au personnel",blocked:"Bloqué : ne peut pas être communiqué",
  details:"Détails de la pièce jointe",release:"Contrôle de communication",checking:"Vérification auprès du service clinique…",checkFailed:"Le contrôle n’a pas pu aboutir. Considérez le document comme bloqué.",
  add:"Joindre un document",file:"Document sur cet appareil (lu ici seulement, non envoyé)",storage:"Référence dans la gestion documentaire",
  storageHint:"Emplacement du document dans la gestion documentaire de l’hôpital, par exemple docstore:2026/12/scan-0042.pdf. Au moins 8 caractères ; lettres, chiffres et : / _ . - uniquement.",
  consentRef:"Consentement du patient couvrant ce document",consentLoading:"Chargement des consentements du patient…",consentNone:"Aucun consentement actif n’est enregistré pour ce patient. Enregistrez-en un dans Confidentialité et consentement.",
  consentFailed:"Les consentements n’ont pas pu être chargés ; rien ne peut être joint. Réessayez.",consentDenied:"Votre rôle ne permet pas de lire les consentements de ce patient ; rien ne peut être joint ici.",
  confirmFile:"J’ai vérifié qu’il s’agit du bon document pour ce patient",register:"Joindre le document",computing:"Lecture de l’empreinte du fichier…",
  badFile:"Choisissez un fichier de 1 octet à 512 Mo de type reconnu.",badStorage:"Saisissez la référence dans la forme indiquée.",badConsent:"Choisissez le consentement.",
  saved:"Joint. Il reste bloqué tant que l’analyse antivirus ne l’a pas déclaré sain.",withdrawDone:"Consentement retiré. Le document ne peut plus être communiqué.",
  withdrawTitle:"Retirer le consentement pour ce document ?",withdrawBody:"Le document est bloqué définitivement et ne pourra plus jamais être communiqué. Le service clinique enregistre qui a retiré le consentement et quand. Action irréversible.",
  cancel:"Conserver le consentement",noEncounter:"Ouvrez la note depuis une visite pour joindre des documents.",purpose:"Finalité"}
} as const;
type Directive={id:string;subject_ref:string;status:string;purpose?:string;category?:string;effective_at?:string};
type FileInfo={sha:string;size:number;type:string;name:string};
export function NoteAttachments({patient,encounter,noteId,lang,patientName}:{patient:string;encounter:string;noteId:string;lang:Locale;patientName?:string}){
 const t=T[lang];const {ask,dialog}=useConfirmDialog(lang);
 const [state,setState]=useState<"loading"|"ready"|"denied"|"signin"|"failed">("loading");
 const [rows,setRows]=useState<AttachmentRow[]>([]);const [notice,setNotice]=useState<{ok:boolean;text:string}|null>(null);const [busy,setBusy]=useState(false);
 const [open,setOpen]=useState("");const [release,setRelease]=useState<"checking"|"yes"|"no"|"failed"|null>(null);
 const [file,setFile]=useState<FileInfo|null>(null),[fileProblem,setFileProblem]=useState(""),[computing,setComputing]=useState(false);
 const [storage,setStorage]=useState(""),[consent,setConsent]=useState(""),[checked,setChecked]=useState(false),[tried,setTried]=useState(false);
 const [consents,setConsents]=useState<{state:"loading"|"ready"|"denied"|"failed";rows:Directive[]}>({state:"loading",rows:[]});
 const reads=useRef<AbortController|null>(null);const intent=useRef<{sig:string;key:string}|null>(null);
 const ids=uuid.test(patient)&&uuid.test(noteId);
 const load=useCallback(async()=>{
  reads.current?.abort();const c=new AbortController();reads.current=c;
  if(!ids){setState("failed");return;}
  try{
   const r=await attachmentsApi<{attachments?:AttachmentRow[]}>("GET","note/"+noteId,{signal:c.signal});
   if(c.signal.aborted)return;
   if(r.ok){setRows(Array.isArray(r.data.attachments)?r.data.attachments.filter(a=>uuid.test(a.attachmentId)):[]);setState("ready");}
   else setState(r.status===401?"signin":r.status===403?"denied":"failed");
  }catch{/* aborted: a newer read owns the screen */}
 },[ids,noteId]);
 const loadConsents=useCallback(async(signal?:AbortSignal)=>{
  setConsents({state:"loading",rows:[]});
  try{
   const r=await fetch("/api/privacy/proxy/directives?limit=100&status=ACTIVE&subjectRef="+encodeURIComponent(patient.toLowerCase()),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal});
   if(r.status===401||r.status===403){setConsents({state:"denied",rows:[]});return;}
   if(r.status!==200){setConsents({state:"failed",rows:[]});return;}
   const v=await r.json() as unknown;const list=Array.isArray(v)?v:Array.isArray((v as {items?:unknown})?.items)?(v as {items:unknown[]}).items:null;
   if(!list){setConsents({state:"failed",rows:[]});return;}
   setConsents({state:"ready",rows:(list as Directive[]).filter(d=>d&&typeof d.id==="string"&&uuid.test(d.id.toLowerCase())&&String(d.subject_ref).toLowerCase()===patient.toLowerCase()&&d.status==="ACTIVE")});
  }catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))setConsents({state:"failed",rows:[]});}
 },[patient]);
 useEffect(()=>{void load();return()=>reads.current?.abort();},[load]);
 useEffect(()=>{const c=new AbortController();void loadConsents(c.signal);return()=>c.abort();},[loadConsents]);
 const view=async(id:string)=>{
  setOpen(id);setRelease("checking");
  try{const r=await attachmentsApi<{releasable?:unknown}>("GET","release/"+id);setRelease(r.ok?(r.data.releasable===true?"yes":"no"):"failed");}catch{setRelease("failed");}
 };
 const pick=async(f:File|undefined)=>{
  setFile(null);setFileProblem("");if(!f)return;
  const type=(f.type||"").toLowerCase();
  if(f.size<1||f.size>MAX_BYTES||!validMediaType(type)){setFileProblem(t.badFile);return;}
  setComputing(true);
  try{setFile({sha:await sha256Hex(await f.arrayBuffer()),size:f.size,type,name:f.name});}catch{setFileProblem(t.badFile);}finally{setComputing(false);}
 };
 /** Records a document that is already in the hospital's document store: its place, fingerprint, size, type and the consent it rests on. Refuses to send
  * while the file, the consent or the check box is missing. */
 const register=async()=>{
  setTried(true);
  if(!file||!validStorageRef(storage.trim())||!uuid.test(consent)||!checked||!uuid.test(encounter))return;
  const body={patientId:patient.toLowerCase(),noteRef:noteId.toLowerCase(),storageRef:storage.trim(),contentSha256:file.sha,mediaType:file.type,sizeBytes:file.size,consentRef:consent};
  // One command id per intent: a retry with the same details reuses it, so the document is never registered twice.
  const sig=JSON.stringify(body);if(intent.current?.sig!==sig)intent.current={sig,key:uuidV4()};
  setBusy(true);setNotice(null);
  const r=await attachmentsApi<{attachmentId?:string}>("POST","register/"+encounter.toLowerCase(),{body:{commandId:intent.current.key,...body}});
  setBusy(false);
  if(!r.ok){setNotice({ok:false,text:errorLabel(r.error,lang)});return;}
  intent.current=null;setNotice({ok:true,text:t.saved});setFile(null);setStorage("");setConsent("");setChecked(false);setTried(false);void load();
 };
 const withdraw=async(row:AttachmentRow)=>{
  const ok=await ask({title:t.withdrawTitle,message:`${row.mediaType} · ${sizeLabel(row.sizeBytes,lang)}. ${t.withdrawBody}`,patientName,confirmLabel:t.withdraw,cancelLabel:t.cancel,tone:"danger"});
  if(!ok)return;
  setBusy(true);setNotice(null);
  const r=await attachmentsApi("POST","withdraw/"+row.attachmentId,{body:{}});
  setBusy(false);
  // A repeated withdrawal (for example a retry after a lost answer) is the same outcome.
  if(r.ok||(!r.ok&&r.error==="already_withdrawn")){setNotice({ok:true,text:t.withdrawDone});if(open===row.attachmentId)setRelease("no");void load();}
  else setNotice({ok:false,text:errorLabel(r.error,lang)});
 };
 const opened=rows.find(r=>r.attachmentId===open);
 const consentLabel=(d:Directive)=>[stateLabel(d.purpose??d.category??"",lang),d.effective_at?showTime(d.effective_at):""].filter(x=>x&&x!=="—").join(" · ")||t.given;
 return <section className="syn-note-card" aria-labelledby="note-attachments-h" id="note-attachments">
  <h2 id="note-attachments-h">{t.title}</h2>
  <p>{t.intro}</p>
  <div role="status" aria-live="polite">{notice&&(notice.ok?<p>{notice.text}</p>:<StateMessage kind="error" message={notice.text}/>)}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signin}/>}
  {state==="denied"&&<StateMessage kind="denied" message={t.denied}/>}
  {state==="failed"&&<StateMessage kind="unavailable" message={t.failed} action={<button type="button" className="button button-secondary" onClick={()=>{setState("loading");void load();}}><RefreshCcw aria-hidden="true"/>{t.retry}</button>}/>}
  {state==="ready"&&(rows.length===0?<StateMessage kind="empty" message={t.none}/>:<div className="syn-note-table"><table className="list-rows">
   <thead><tr><th scope="col">{t.type}</th><th scope="col">{t.size}</th><th scope="col">{t.scan}</th><th scope="col">{t.consent}</th><th scope="col">{t.added}</th><th scope="col">{t.action}</th></tr></thead>
   <tbody>{rows.map(r=><tr key={r.attachmentId}><td>{r.mediaType}</td><td>{sizeLabel(r.sizeBytes,lang)}</td>
    <td><Badge tone={r.scanStatus==="CLEAN"?"good":r.scanStatus==="PENDING"?"warning":"urgent"}>{scanLabel(r.scanStatus,lang)}</Badge></td>
    <td>{r.consentWithdrawn?<Badge tone="urgent">{t.withdrawn}</Badge>:t.given}</td><td>{showTime(r.registeredAt)}</td>
    <td data-action=""><button type="button" className="button button-secondary" aria-pressed={open===r.attachmentId} onClick={()=>void view(r.attachmentId)}><Eye aria-hidden="true"/>{t.view}</button>
     {!r.consentWithdrawn&&<button type="button" className="button button-danger" disabled={busy} onClick={()=>void withdraw(r)}><Ban aria-hidden="true"/>{t.withdraw}</button>}</td></tr>)}</tbody>
  </table></div>)}
  {opened&&<section aria-labelledby="note-attachment-detail-h"><h3 id="note-attachment-detail-h">{t.details}</h3>
   <dl><div><dt>{t.type}</dt><dd>{opened.mediaType}</dd></div><div><dt>{t.size}</dt><dd>{sizeLabel(opened.sizeBytes,lang)}</dd></div>
    <div><dt>{t.scan}</dt><dd>{scanLabel(opened.scanStatus,lang)}</dd></div><div><dt>{t.consent}</dt><dd>{opened.consentWithdrawn?t.withdrawn:t.given}</dd></div>
    <div><dt>{t.added}</dt><dd>{showTime(opened.registeredAt)}</dd></div>
    <div><dt>{t.release}</dt><dd role="status">{release==="checking"?t.checking:release==="yes"?<><ShieldCheck aria-hidden="true"/> {t.releasable}</>:release==="failed"?t.checkFailed:t.blocked}</dd></div></dl>
  </section>}
  {state==="ready"&&(!uuid.test(encounter)?<StateMessage kind="empty" message={t.noEncounter}/>:<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void register();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.add} columns={2}>
    <Field label={t.file} lang={lang} required hint={computing?t.computing:file?`${file.name} · ${file.type} · ${sizeLabel(file.size,lang)}`:undefined} error={fileProblem||(tried&&!file?t.badFile:null)}>
     <input type="file" onChange={e=>void pick(e.target.files?.[0])}/></Field>
    <Field label={t.storage} lang={lang} required hint={t.storageHint} error={tried&&!validStorageRef(storage.trim())?t.badStorage:null}>
     <input value={storage} maxLength={256} spellCheck={false} autoComplete="off" onChange={e=>setStorage(e.target.value)}/></Field>
    <Field label={t.consentRef} lang={lang} required error={tried&&!uuid.test(consent)&&consents.state==="ready"&&consents.rows.length>0?t.badConsent:null}
     hint={consents.state==="loading"?t.consentLoading:consents.state==="denied"?t.consentDenied:consents.state==="failed"?t.consentFailed:consents.rows.length===0?t.consentNone:undefined}>
     <select value={consent} disabled={consents.state!=="ready"||consents.rows.length===0} onChange={e=>setConsent(e.target.value)}>
      <option value="">—</option>{consents.rows.map(d=><option key={d.id} value={d.id.toLowerCase()}>{consentLabel(d)}</option>)}</select></Field>
    {consents.state==="failed"&&<button type="button" className="button button-secondary" onClick={()=>void loadConsents()}><RefreshCcw aria-hidden="true"/>{t.retry}</button>}
    <CheckField label={t.confirmFile} lang={lang} required checked={checked} onChange={setChecked}/>
   </FormSection>
   <FormActions primary={t.register} icon={<FilePlus2 aria-hidden="true"/>} busy={busy} disabled={computing||!checked||consents.state!=="ready"||consents.rows.length===0}/>
  </form>)}
  {dialog}
 </section>;
}
