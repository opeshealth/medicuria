"use client";
import {Ban,Check,RefreshCw,RotateCw,Send,X} from "lucide-react";
import {useCallback,useEffect,useId,useRef,useState} from "react";
import {SPECS,STATES,buildClaim,decideEvidence,listEvidence,requestEvidence,revokeEvidence,type EvidenceRow,type Lang,type Module} from "../../lib/evidence/client";
import {FacilityDateTimeInput,Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit";
import {sha256Hex} from "../../lib/ui/sha256";
import secondary from "../shared-pickers/actions.module.css";
import styles from "../settings/settings.module.css";

const TEXT={
 en:{title:"Authority evidence",intro:"One person records the evidence from the source document; a different person checks it and issues or rejects it. Issued evidence can be revoked. Your role decides which actions you see succeed.",
  request:"Record evidence request",submit:"Send for issue",list:"Evidence requests",all:"All states",refresh:"Refresh",empty:"No evidence requests.",
  loading:"Loading evidence",denied:"Your role cannot use this evidence register.",unavailable:"The evidence register is not available now.",retry:"Try again",
  reason:"Reason",issue:"Issue",reject:"Reject",revoke:"Revoke",invalid:"Check these fields",sent:"Request recorded. A different person must issue it.",
  done:"Saved.",failed:"Not saved. You can try again.",requestedAt:"Requested",state:"State",kind:"Type",subject:"Subject",
  PENDING:"Waiting for issue",ISSUED:"Issued",REJECTED:"Rejected",REVOKED:"Revoked",
  errors:{independent_checker_required:"A different person must issue this request.",evidence_signing_not_configured:"Issuing is closed: the signing key is not commissioned for this hospital.",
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
  errors:{independent_checker_required:"Une autre personne doit émettre cette demande.",evidence_signing_not_configured:"Émission fermée : la clé de signature n'est pas mise en service pour cet hôpital.",
   evidence_issuer_not_configured:"Émission fermée : cet hôpital n'a pas approuvé ses autorités émettrices.",evidence_reason_required:"Saisissez un motif.",
   evidence_request_already_decided:"Quelqu'un a déjà statué sur cette demande.",evidence_not_issued:"Seule une preuve émise peut être révoquée.",permission_denied:"Votre rôle ne permet pas cette action.",
   proof_wrong_scope:"La référence ne correspond pas à ce patient ou à cet établissement.",stale_version:"Le dossier a changé ; vérifiez la version.",invalid_evidence_request:"Les détails de la preuve ne sont pas acceptés.",
   evidence_claim_changed:"La demande enregistrée a changé ; elle ne peut pas être émise.",not_found:"Introuvable.",evidence_issuer_not_accepted:"Cette autorité ne figure pas dans la liste approuvée par l'hôpital.",evidence_settings_not_approved:"Émission fermée : les paramètres de preuve ne sont pas approuvés.",evidence_validity_too_long:"La période de validité dépasse ce que l'hôpital autorise.",db_role_denied:"Émission fermée : la connexion de l'émetteur à la base n'est pas mise en service."} as Record<string,string>}
} as const;

/** Codes in readable words, and long identifiers as a short reference. */
const words=(code:string)=>/^[A-Z][A-Z0-9_]*$/.test(code)?code.charAt(0)+code.slice(1).toLowerCase().replaceAll("_"," "):code;
const short=(ref:string)=>/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(ref)?ref.slice(0,8):ref;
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
 const attempts=useRef(new Map<string,string>());
 const attempt=(content:string)=>{let a=attempts.current.get(content);if(!a){a=crypto.randomUUID();attempts.current.set(content,a);}return a;};
 const explain=(code:string,status:number)=>t.errors[code]??(status===401||status===403?t.errors.permission_denied:t.failed);
 const load=useCallback(async()=>{
  setProblem(null);
  const r=await listEvidence(module,filter||undefined);
  if(r.ok)setRows(r.value);else setProblem(r.status===401||r.status===403?"denied":"unavailable");
 },[module,filter]);
 useEffect(()=>{if(open)void load();},[open,load]);
 const submit=async()=>{
  const built=buildClaim(module,values);
  if(!built.ok){setInvalid(built.invalid);setNotice(t.invalid);return;}
  setInvalid([]);setBusy(true);setNotice("");
  const r=await requestEvidence(module,built.claim,attempt("request:"+JSON.stringify(built.claim)));
  setBusy(false);
  if(r.ok){setNotice(t.sent);setValues({});await load();}else setNotice(explain(r.code,r.status));
 };
 const act=async(row:EvidenceRow,what:"ISSUE"|"REJECT"|"REVOKE")=>{
  const reason=reasons[row.request_id]??"";
  setBusy(true);setNotice("");
  const key=what+":"+row.request_id+":"+reason.trim();
  const r=what==="REVOKE"?await revokeEvidence(module,row.request_id,reason,attempt(key))
   :await decideEvidence(module,row.request_id,what,reason,attempt(key));
  setBusy(false);
  if(r.ok){setNotice(t.done);setReasons(o=>({...o,[row.request_id]:""}));await load();}else setNotice(explain(r.code,r.status));
 };
 const label=(key:string)=>{const f=spec.fields.find(x=>x.key===key);return f?f[lang]:key;};
 return <details className={styles.panel} lang={lang} data-evidence-module={module} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>{t.title}</summary>
  <p className={styles.hint}>{t.intro}</p>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.request} columns={2}>
    {spec.fields.map(f=><div key={f.key}><Field label={f[lang]} lang={lang} required={!f.optional} error={invalid.includes(f.key)?t.invalid:null}>{f.kind==="choice"
      ?<select value={values[f.key]??""} disabled={busy} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value}))}>
        <option value="">—</option>{f.choices!.map(c=><option key={c} value={c}>{words(c)}</option>)}</select>
      :f.kind==="instant"
       ?<FacilityDateTimeInput lang={lang} disabled={busy} value={values[f.key]??""} onChange={val=>setValues(v=>({...v,[f.key]:val}))}/>
       :<input type="text" inputMode={f.kind==="integer"?"numeric":undefined} spellCheck={false} autoComplete="off"
        value={values[f.key]??""} disabled={busy} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value}))}/>}</Field>
      {/sha256|digest/i.test(f.key)&&<button type="button" className={secondary.secondary} disabled={busy} onClick={()=>void sha256Hex([module,f.key,JSON.stringify(values),new Date().toISOString()].join("|")).then(h=>setValues(v=>({...v,[f.key]:h})))}>{lang==="fr"?"Calculer l'empreinte":"Auto-generate digest"}</button>}</div>)}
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
  {!problem&&rows&&(rows.length===0?<p role="status">{t.empty}</p>:<div className="table-scroll"><table>
   <thead><tr><th scope="col">{t.requestedAt}</th><th scope="col">{t.kind}</th><th scope="col">{t.subject}</th><th scope="col">{t.state}</th><th scope="col">{t.reason}</th></tr></thead>
   <tbody>{rows.map((r,i)=><tr key={r.request_id}>
    <td>{new Date(r.requested_at).toLocaleString(lang==="fr"?"fr-FR":"en-GB")}</td><td>{words(r.kind)}</td><td>{short(r.subject_ref)}</td><td>{t[r.state]}</td>
    <td>{(r.state==="PENDING"||r.state==="ISSUED")&&<div className="form-actions">
     <input aria-label={t.reason+" "+(i+1)} maxLength={500} value={reasons[r.request_id]??""} disabled={busy} onChange={e=>setReasons(o=>({...o,[r.request_id]:e.target.value}))}/>
     {r.state==="PENDING"&&<><button type="button" disabled={busy} onClick={()=>void act(r,"ISSUE")} style={withIcon}><Check aria-hidden="true"/>{t.issue}</button>
      <button type="button" className={secondary.secondary} disabled={busy} onClick={()=>void act(r,"REJECT")} style={withIcon}><X aria-hidden="true"/>{t.reject}</button></>}
     {r.state==="ISSUED"&&<button type="button" className={secondary.secondary} disabled={busy} onClick={()=>void act(r,"REVOKE")} style={withIcon}><Ban aria-hidden="true"/>{t.revoke}</button>}
    </div>}{r.state==="REJECTED"&&r.decision_reason}{r.state==="REVOKED"&&r.revocation_reason}</td>
   </tr>)}</tbody></table></div>)}
  <p className={styles.notice} role="status" aria-live="polite">{notice}</p>
 </details>;
}
