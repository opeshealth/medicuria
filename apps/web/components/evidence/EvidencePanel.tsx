"use client";
/** Documents that prove a step was allowed (evidence), shown in the mortuary, privacy and referral workbenches. Calls the evidence service through
 * lib/evidence/client. */
import {showTime} from "../../lib/facility-profile";
import {uuidV4} from "../../lib/uuid";
import {mayBeSaved} from "../../lib/answer-lost";
import {answerLostText,stateLabel} from "../../lib/clinical/server-message";
import {Ban,Check,FileCheck2,FileUp,RefreshCw,RotateCw,Send,ShieldCheck,X} from "lucide-react";
import {useCallback,useEffect,useId,useRef,useState} from "react";
import {SPECS,STATES,buildClaim,decideEvidence,digestFile,listEvidence,requestEvidence,revokeEvidence,type EvidenceRow,type FieldSpec,type Lang,type Module} from "../../lib/evidence/client";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {EvidenceSettings} from "./EvidenceSettings";
import {FacilityDateTimeInput,Field,FormActions,FormError,FormSection,InFrontDisclosure,RequiredNote} from "../dashboards/kit";
import secondary from "../shared-pickers/actions.module.css";
import styles from "../settings/settings.module.css";

const TEXT={
 en:{title:"Authority evidence",intro:"One person records the evidence from the source document; a different person checks it and issues or rejects it. Issued evidence can be revoked. Your role decides which actions you see succeed.",
  request:"Record evidence request",submit:"Send for issue",list:"Evidence requests",all:"All states",refresh:"Refresh",empty:"No evidence requests.",
  loading:"Loading evidence",denied:"Your role cannot use this evidence register.",unavailable:"The evidence register is not available now.",retry:"Try again",
  reason:"Reason",issue:"Issue",reject:"Reject",revoke:"Revoke",invalid:"Check these fields",sent:"Request recorded. A different person must issue it.",
  done:"Saved.",failed:"Not saved. You can try again.",requestedAt:"Requested",state:"State",kind:"Type",subject:"Subject",
  PENDING:"Waiting for issue",ISSUED:"Issued",REJECTED:"Rejected",REVOKED:"Revoked",
  file:"Choose the scanned or electronic source document. The server reads it once to compute its fingerprint and does not keep it.",
  reading:"Reading the document…",fingerprinted:"Fingerprint computed by the server from",fileFailed:"The document could not be read. Choose it again.",
  bytes:"bytes",technical:"Technical details",fingerprint:"Fingerprint (SHA-256)",
  review:"Check before issuing",requestedBy:"Requested by",unknownPerson:"Staff member (name not available)",
  confirmText:"I checked these details against the source document and the issuing authority, and I am not the person who requested it.",
  confirmIssue:"Confirm and issue",cancel:"Cancel",notGiven:"Not given",
  patient:"Patient",decedent:"Deceased person",
  errors:{file_required:"Choose a document.",file_empty:"The document is empty.",file_too_large:"The document is larger than 20 MB.",multipart_required:"The document could not be sent.",invalid_upload:"The document could not be sent.",csrf_denied:"Your session check failed. Reload the page.",identity_denied:"Sign in again.",evidence_unavailable:"The service is not available now.",independent_checker_required:"A different person must issue this request.",evidence_signing_not_configured:"Issuing is closed: the signing key is not commissioned for this hospital.",
   evidence_issuer_not_configured:"Issuing is closed: this hospital has not approved its issuing authorities.",evidence_reason_required:"Enter a reason.",
   evidence_request_already_decided:"Someone already decided this request.",evidence_not_issued:"Only issued evidence can be revoked.",permission_denied:"Your role cannot do this.",
   proof_wrong_scope:"The referral does not match this patient or facility.",stale_version:"The case changed; check the version.",invalid_evidence_request:"The evidence details are not accepted.",
   evidence_claim_changed:"The recorded claim changed; it cannot be issued.",not_found:"Not found.",evidence_issuer_not_accepted:"This authority is not on the hospital's approved issuer list.",evidence_settings_not_approved:"Issuing is closed: the evidence settings are not approved.",evidence_validity_too_long:"The validity period is longer than the hospital allows.",db_role_denied:"Issuing is closed: the issuer database login is not commissioned."} as Record<string,string>},
 fr:{title:"Preuves d'autorité",intro:"Une personne enregistre la preuve à partir du document source ; une autre personne la vérifie puis l'émet ou la rejette. Une preuve émise peut être révoquée. Votre rôle détermine les actions autorisées.",
  request:"Enregistrer une demande de preuve",submit:"Envoyer pour émission",list:"Demandes de preuve",all:"Tous les états",refresh:"Actualiser",empty:"Aucune demande de preuve.",
  loading:"Chargement des preuves",denied:"Votre rôle ne permet pas d'utiliser ce registre de preuves.",unavailable:"Le registre des preuves n'est pas disponible.",retry:"Réessayer",
  reason:"Motif",issue:"Émettre",reject:"Rejeter",revoke:"Révoquer",invalid:"Vérifiez ces champs",sent:"Demande enregistrée. Une autre personne doit l'émettre.",
  done:"Enregistré.",failed:"Non enregistré. Vous pouvez réessayer.",requestedAt:"Demandée",state:"État",kind:"Type",subject:"Sujet",
  PENDING:"En attente d'émission",ISSUED:"Émise",REJECTED:"Rejetée",REVOKED:"Révoquée",
  file:"Choisissez le document source numérisé ou électronique. Le serveur le lit une fois pour calculer son empreinte et ne le conserve pas.",
  reading:"Lecture du document…",fingerprinted:"Empreinte calculée par le serveur à partir de",fileFailed:"Le document n'a pas pu être lu. Choisissez-le à nouveau.",
  bytes:"octets",technical:"Détails techniques",fingerprint:"Empreinte (SHA-256)",
  review:"Vérifier avant d'émettre",requestedBy:"Demandée par",unknownPerson:"Membre du personnel (nom indisponible)",
  confirmText:"J'ai vérifié ces informations auprès du document source et de l'autorité émettrice, et je ne suis pas l'auteur de la demande.",
  confirmIssue:"Confirmer et émettre",cancel:"Annuler",notGiven:"Non renseigné",
  patient:"Patient",decedent:"Défunt",
  errors:{file_required:"Choisissez un document.",file_empty:"Le document est vide.",file_too_large:"Le document dépasse 20 Mo.",multipart_required:"Le document n'a pas pu être envoyé.",invalid_upload:"Le document n'a pas pu être envoyé.",csrf_denied:"La vérification de session a échoué. Rechargez la page.",identity_denied:"Reconnectez-vous.",evidence_unavailable:"Le service n'est pas disponible.",independent_checker_required:"Une autre personne doit émettre cette demande.",evidence_signing_not_configured:"Émission fermée : la clé de signature n'est pas mise en service pour cet hôpital.",
   evidence_issuer_not_configured:"Émission fermée : cet hôpital n'a pas approuvé ses autorités émettrices.",evidence_reason_required:"Saisissez un motif.",
   evidence_request_already_decided:"Quelqu'un a déjà statué sur cette demande.",evidence_not_issued:"Seule une preuve émise peut être révoquée.",permission_denied:"Votre rôle ne permet pas cette action.",
   proof_wrong_scope:"La référence ne correspond pas à ce patient ou à cet établissement.",stale_version:"Le dossier a changé ; vérifiez la version.",invalid_evidence_request:"Les détails de la preuve ne sont pas acceptés.",
   evidence_claim_changed:"La demande enregistrée a changé ; elle ne peut pas être émise.",not_found:"Introuvable.",evidence_issuer_not_accepted:"Cette autorité ne figure pas dans la liste approuvée par l'hôpital.",evidence_settings_not_approved:"Émission fermée : les paramètres de preuve ne sont pas approuvés.",evidence_validity_too_long:"La période de validité dépasse ce que l'hôpital autorise.",db_role_denied:"Émission fermée : la connexion de l'émetteur à la base n'est pas mise en service."} as Record<string,string>}
} as const;

/** Codes in readable words. */
const words=(code:string,lang:Lang)=>/^[A-Z][A-Z0-9_]*$/.test(code)?stateLabel(code,lang):code;
const PATIENT_KEYS=["patient_ref","subject_ref","decedent_ref"] as const;
const STAFF_KEYS=new Set(["receiving_staff_id","witness_staff_id"]);
/** The patient (or deceased person) a request is about: taken from the claim, else the row's subject. */
const subjectOf=(r:EvidenceRow)=>{for(const k of PATIENT_KEYS){const v=r.claim?.[k];if(typeof v==="string"&&v)return v;}return r.subject_ref;};
const withIcon={display:"inline-flex",alignItems:"center",justifyContent:"center",gap:"var(--space-2)"} as const;

/** Request, issue, reject, revoke and list authority evidence of one module, inside that module's own screen. */
export function EvidencePanel({module,lang}:{module:Module;lang:Lang}){
 const t=TEXT[lang];const id=useId();const spec=SPECS[module];
 const [rows,setRows]=useState<EvidenceRow[]|null>(null);
 const [problem,setProblem]=useState<"denied"|"unavailable"|null>(null);
 const [filter,setFilter]=useState("");const [open,setOpen]=useState(false);
 const [values,setValues]=useState<Record<string,string>>({});const [invalid,setInvalid]=useState<string[]>([]);
 const [reasons,setReasons]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");
 const [files,setFiles]=useState<Record<string,{name:string;size?:number;phase:"reading"|"done"|"failed";error?:string}>>({});
 const [reviewing,setReviewing]=useState<string|null>(null);const [confirmed,setConfirmed]=useState(false);
 const directory=useStaffDirectory(),practitioners=useStaffNames();
 const identities=usePatientIdentities((rows??[]).slice(0,50).map(subjectOf));
 const attempts=useRef(new Map<string,string>());
 const attempt=(content:string)=>{let a=attempts.current.get(content);if(!a){a=uuidV4();attempts.current.set(content,a);}return a;};
 // evidence_unavailable is also what the client says when no answer came (lib/evidence/client.ts): the step may be saved, so its own words come first.
 const explain=(code:string,status:number)=>code==="evidence_unavailable"&&mayBeSaved({status,code})?answerLostText(lang):t.errors[code]??(status===401||status===403?t.errors.permission_denied:mayBeSaved({status,code})?answerLostText(lang):t.failed);
 const load=useCallback(async()=>{
  setProblem(null);
  const r=await listEvidence(module,filter||undefined);
  if(r.ok)setRows(r.value);else setProblem(r.status===401||r.status===403?"denied":"unavailable");
 },[module,filter]);
 useEffect(()=>{if(open)void load();},[open,load]);
 // The checker queue stays current while the panel is open; it pauses during a review so the claim does not change under the issuer.
 useAutoRefresh(load,open&&!reviewing&&!busy);
 const submit=async()=>{
  const built=buildClaim(module,values);
  if(!built.ok){setInvalid(built.invalid);setNotice(t.invalid);return;}
  setInvalid([]);setBusy(true);setNotice("");
  const r=await requestEvidence(module,built.claim,attempt("request:"+JSON.stringify(built.claim)));
  setBusy(false);
  if(r.ok){setNotice(t.sent);setValues({});setFiles({});await load();}else setNotice(explain(r.code,r.status));
 };
 const act=async(row:EvidenceRow,what:"ISSUE"|"REJECT"|"REVOKE")=>{
  const reason=reasons[row.request_id]??"";
  setBusy(true);setNotice("");
  const key=what+":"+row.request_id+":"+reason.trim();
  const r=what==="REVOKE"?await revokeEvidence(module,row.request_id,reason,attempt(key))
   :await decideEvidence(module,row.request_id,what,reason,attempt(key));
  setBusy(false);
  if(r.ok){setNotice(t.done);setReasons(o=>({...o,[row.request_id]:""}));setReviewing(null);setConfirmed(false);await load();}else setNotice(explain(r.code,r.status));
 };
 const startReview=(id:string)=>{setReviewing(id);setConfirmed(false);setNotice("");};
 const label=(key:string)=>{const f=spec.fields.find(x=>x.key===key);return f?f[lang]:key;};
 const staffName=(ref:unknown)=>{const id=typeof ref==="string"?ref:"";if(!id)return t.notGiven;
  return directory.find(id)?.displayName??colleague(practitioners,id)?.displayName??t.unknownPerson;};
 const subjectLabel=(r:EvidenceRow)=>(module==="M27"?t.decedent:t.patient)+": "+patientLabel(identities[subjectOf(r)],lang);
 /** The server reads the chosen file and returns its fingerprint; nothing is recorded until it has. */
 const chooseFile=async(key:string,file:File|undefined)=>{
  setValues(v=>({...v,[key]:""}));
  if(!file){setFiles(o=>{const n={...o};delete n[key];return n;});return;}
  setFiles(o=>({...o,[key]:{name:file.name,phase:"reading"}}));
  const r=await digestFile(module,file);
  if(r.ok){setValues(v=>({...v,[key]:r.value.sha256}));setFiles(o=>({...o,[key]:{name:file.name,size:r.value.size,phase:"done"}}));}
  else setFiles(o=>({...o,[key]:{name:file.name,phase:"failed",error:t.errors[r.code]??t.fileFailed}}));
 };
 /** Readable value of one claim field for the issuer's check. Identifiers that have no name stay in the technical details. */
 const shown=(f:FieldSpec,value:unknown):string|null=>{
  if(value===null||value===undefined||value==="")return t.notGiven;
  if(f.kind==="choice"||f.kind==="code")return words(String(value),lang);
  if(f.kind==="instant"){const d=new Date(String(value));return Number.isNaN(d.getTime())?String(value):showTime(d);}
  if(STAFF_KEYS.has(f.key))return staffName(value);
  if((PATIENT_KEYS as readonly string[]).includes(f.key))return patientLabel(identities[String(value)],lang);
  if(f.kind==="uuid"||f.kind==="sha256")return null;
  return String(value);
 };
 return <div data-evidence-module={module}><InFrontDisclosure label={t.title} icon={FileCheck2} title={t.title} description={t.intro} size="wide" lang={lang} busy={busy} onOpenChange={setOpen}>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.request} columns={2}>
    {spec.fields.map(f=>f.kind==="sha256"?<div key={f.key}>
      <Field label={f[lang]} lang={lang} required hint={t.file} error={invalid.includes(f.key)?t.invalid:files[f.key]?.phase==="failed"?files[f.key]!.error??t.fileFailed:null}>
       <input type="file" disabled={busy||files[f.key]?.phase==="reading"} onChange={e=>void chooseFile(f.key,e.currentTarget.files?.[0])}/></Field>
      {files[f.key]?.phase==="reading"&&<p role="status"><FileUp aria-hidden="true"/> {t.reading}</p>}
      {files[f.key]?.phase==="done"&&values[f.key]&&<><p role="status"><ShieldCheck aria-hidden="true"/> {t.fingerprinted} {files[f.key]!.name} ({files[f.key]!.size} {t.bytes}).</p>
       <details><summary>{t.technical}</summary><p>{t.fingerprint}: <code>{values[f.key]}</code></p></details></>}</div>
     :<div key={f.key}><Field label={f[lang]} lang={lang} required={!f.optional} error={invalid.includes(f.key)?t.invalid:null}>{f.kind==="choice"
      ?<select value={values[f.key]??""} disabled={busy} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value}))}>
        <option value="">—</option>{f.choices!.map(c=><option key={c} value={c}>{words(c,lang)}</option>)}</select>
      :f.kind==="instant"
       ?<FacilityDateTimeInput mode="iso" lang={lang} disabled={busy} value={values[f.key]??""} onChange={val=>setValues(v=>({...v,[f.key]:val}))}/>
       :<input type="text" inputMode={f.kind==="integer"?"numeric":undefined} spellCheck={false} autoComplete="off"
        value={values[f.key]??""} disabled={busy} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value}))}/>}</Field></div>)}
   </FormSection>
   <FormError message={invalid.length>0?t.invalid+": "+invalid.map(label).join(", "):null}/>
   <FormActions primary={t.submit} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>
  <h3>{t.list}</h3>
  <div className="form-actions">
   <Field label={t.state} lang={lang}><select value={filter} onChange={e=>setFilter(e.target.value)}>
    <option value="">{t.all}</option>{STATES.map(s=><option key={s} value={s}>{t[s]}</option>)}</select></Field>
   <button type="button" className={secondary.secondary} disabled={busy} onClick={()=>void load()} style={withIcon}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
  </div>
  {problem==="denied"&&<p role="alert">{t.denied}</p>}
  {problem==="unavailable"&&<p role="alert">{t.unavailable} <button type="button" className={secondary.secondary} onClick={()=>void load()} style={withIcon}><RotateCw aria-hidden="true"/>{t.retry}</button></p>}
  {!problem&&!rows&&<p role="status">{t.loading}…</p>}
  {!problem&&rows&&(rows.length===0?<p role="status">{t.empty}</p>:<div className="table-scroll"><table className="list-rows">
   <thead><tr><th scope="col">{t.requestedAt}</th><th scope="col">{t.kind}</th><th scope="col">{t.subject}</th><th scope="col">{t.state}</th><th scope="col">{t.reason}</th></tr></thead>
   <tbody>{rows.flatMap((r,i)=>[<tr key={r.request_id}>
    <td>{showTime(r.requested_at)}</td><td>{words(r.kind,lang)}</td><td>{subjectLabel(r)}</td><td>{t[r.state]}</td>
    <td>{(r.state==="PENDING"||r.state==="ISSUED")&&<div className="form-actions">
     <input aria-label={t.reason+" "+(i+1)} maxLength={500} value={reasons[r.request_id]??""} disabled={busy} onChange={e=>setReasons(o=>({...o,[r.request_id]:e.target.value}))}/>
     {r.state==="PENDING"&&<><button type="button" disabled={busy} aria-expanded={reviewing===r.request_id} aria-controls={id+"-review-"+i} onClick={()=>startReview(r.request_id)} style={withIcon}><Check aria-hidden="true"/>{t.issue}</button>
      <button type="button" className={secondary.secondary} disabled={busy} onClick={()=>void act(r,"REJECT")} style={withIcon}><X aria-hidden="true"/>{t.reject}</button></>}
     {r.state==="ISSUED"&&<button type="button" className={secondary.secondary} disabled={busy} onClick={()=>void act(r,"REVOKE")} style={withIcon}><Ban aria-hidden="true"/>{t.revoke}</button>}
    </div>}{r.state==="REJECTED"&&r.decision_reason}{r.state==="REVOKED"&&r.revocation_reason}</td>
   </tr>,reviewing===r.request_id&&r.state==="PENDING"?<tr key={r.request_id+"-review"} id={id+"-review-"+i}><td colSpan={5}>
    <section aria-labelledby={id+"-review-title-"+i}><h4 id={id+"-review-title-"+i}>{t.review}</h4>
     <dl>
      <div><dt>{t.requestedBy}</dt><dd>{staffName(r.requested_by)}</dd></div>
      <div><dt>{t.requestedAt}</dt><dd>{showTime(r.requested_at)}</dd></div>
      {spec.fields.map(f=>{const v=shown(f,r.claim?.[f.key]);return v===null?null:<div key={f.key}><dt>{f[lang]}</dt><dd>{v}</dd></div>;})}
     </dl>
     <details><summary>{t.technical}</summary><dl>{spec.fields.filter(f=>shown(f,r.claim?.[f.key])===null).map(f=><div key={f.key}><dt>{f.kind==="sha256"?t.fingerprint:f[lang]}</dt><dd><code>{String(r.claim?.[f.key])}</code></dd></div>)}</dl></details>
     <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> {t.confirmText}</label>
     <div className="form-actions">
      <button type="button" disabled={busy||!confirmed} aria-busy={busy||undefined} onClick={()=>void act(r,"ISSUE")} style={withIcon}><ShieldCheck aria-hidden="true"/>{t.confirmIssue}</button>
      <button type="button" className={secondary.secondary} disabled={busy} onClick={()=>{setReviewing(null);setConfirmed(false);}} style={withIcon}><X aria-hidden="true"/>{t.cancel}</button>
     </div>
    </section></td></tr>:null])}</tbody></table></div>)}
  <p className={styles.notice} role="status" aria-live="polite">{notice}</p>
  {open&&<EvidenceSettings module={module} lang={lang}/>}
 </InFrontDisclosure></div>;
}
