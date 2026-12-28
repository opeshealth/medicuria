"use client";
/** Hospital rules for evidence documents, shown inside EvidencePanel: accepted issuers and longest validity. Calls the evidence service through
 * lib/evidence/client; the proposer cannot approve. */
import {mayBeSaved} from "../../lib/answer-lost";
import {answerLostText} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {Check,RefreshCw,Send,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {decideEvidenceSetting,parseIssuers,proposeEvidenceSetting,readEvidenceSettings,type EvidenceSettingRow,type EvidenceSettings as View,type Lang,type Module} from "../../lib/evidence/client";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {Field,FormActions,FormError} from "../dashboards/kit";
import secondary from "../shared-pickers/actions.module.css";
import styles from "../settings/settings.module.css";

/**
 * PA-05 / PA-07: the module's evidence settings — which issuing authorities the hospital accepts and the longest validity it allows.
 * Issuing stays closed until both are approved. One person with the configure permission proposes; a different one approves or rejects
 * (the service refuses the proposer: independent_checker_required). Who proposed and the value in force are shown before any decision.
 */
const TEXT={
 en:{title:"Evidence settings",intro:"Issuing stays closed until the hospital has approved its list of issuing authorities and the longest validity. A change applies only after a different authorised person approves it.",
  issuers:"Accepted issuing authorities",max_validity_days:"Longest validity (days)",inForce:"In force",notSet:"Not approved yet — issuing is closed",waiting:"Waiting for a decision",
  proposedBy:"Proposed by",on:"on",reason:"Reason (5 to 300 characters)",propose:"Propose a change",send:"Send for approval",approve:"Approve",reject:"Reject",
  issuersHint:"One authority code per line (letters, digits, . _ : / -). At most 50, no repeats.",daysHint:"A whole number from 1 to 3650.",
  invalid:"Check the value and give a reason of 5 to 300 characters.",done:"Saved.",loading:"Loading settings",denied:"Your role cannot view the evidence settings.",
  unavailable:"The evidence settings are not available now.",retry:"Try again",unknown:"Staff member (name not available)",readOnly:"Your role can view these settings, not change them.",
  errors:{independent_checker_required:"The person who proposed this change cannot decide it. Another authorised person must decide.",setting_proposal_open:"A change is already waiting for a decision. Decide it first.",
   setting_already_decided:"Someone already decided this change.",invalid_setting_value:"This value or reason is not accepted.",permission_denied:"Your role cannot do this.",idempotency_collision:"This request was already sent with different details. Refresh and check."} as Record<string,string>,
  failed:"Not saved. You can try again."},
 fr:{title:"Paramètres des preuves",intro:"L'émission reste fermée tant que l'hôpital n'a pas approuvé sa liste d'autorités émettrices et la durée de validité maximale. Une modification ne s'applique qu'après l'approbation d'une autre personne autorisée.",
  issuers:"Autorités émettrices acceptées",max_validity_days:"Validité maximale (jours)",inForce:"En vigueur",notSet:"Pas encore approuvé — émission fermée",waiting:"En attente de décision",
  proposedBy:"Proposé par",on:"le",reason:"Motif (5 à 300 caractères)",propose:"Proposer une modification",send:"Envoyer pour approbation",approve:"Approuver",reject:"Rejeter",
  issuersHint:"Un code d'autorité par ligne (lettres, chiffres, . _ : / -). Au plus 50, sans doublon.",daysHint:"Un nombre entier de 1 à 3650.",
  invalid:"Vérifiez la valeur et indiquez un motif de 5 à 300 caractères.",done:"Enregistré.",loading:"Chargement des paramètres",denied:"Votre rôle ne permet pas de voir les paramètres des preuves.",
  unavailable:"Les paramètres des preuves ne sont pas disponibles.",retry:"Réessayer",unknown:"Membre du personnel (nom indisponible)",readOnly:"Votre rôle permet de voir ces paramètres, pas de les modifier.",
  errors:{independent_checker_required:"L'auteur de la proposition ne peut pas en décider. Une autre personne autorisée doit décider.",setting_proposal_open:"Une modification attend déjà une décision. Décidez-la d'abord.",
   setting_already_decided:"Quelqu'un a déjà décidé de cette modification.",invalid_setting_value:"Cette valeur ou ce motif n'est pas accepté.",permission_denied:"Votre rôle ne permet pas cette action.",idempotency_collision:"Cette demande a déjà été envoyée avec d'autres informations. Actualisez et vérifiez."} as Record<string,string>,
  failed:"Non enregistré. Vous pouvez réessayer."}
} as const;
const show=(key:EvidenceSettingRow["key"],value:unknown)=>key==="issuers"&&Array.isArray(value)?value.join(", "):String(value);

export function EvidenceSettings({module,lang}:{module:Module;lang:Lang}){
 useFacilityProfile();
 const t=TEXT[lang];
 const directory=useStaffDirectory();
 const [view,setView]=useState<View|null>(null),[problem,setProblem]=useState<"denied"|"unavailable"|null>(null);
 const [drafts,setDrafts]=useState<Record<string,{value:string;reason:string}>>({});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const attempts=useRef(new Map<string,string>());
 const attempt=(intent:string)=>{let a=attempts.current.get(intent);if(!a){a=uuidV4();attempts.current.set(intent,a);}return a;};
 const load=useCallback(async()=>{
  setProblem(null);
  const r=await readEvidenceSettings(module);
  if(r.ok)setView(r.value);else setProblem(r.status===401||r.status===403?"denied":"unavailable");
 },[module]);
 useEffect(()=>{void load();},[load]);
 const person=(id:string|undefined)=>id?directory.find(id)?.displayName??t.unknown:t.unknown;
 const settle=async(intent:string,r:{ok:true;value:View}|{ok:false;status:number;code:string})=>{
  setBusy(false);
  if(r.ok){attempts.current.delete(intent);setView(r.value);setNotice(t.done);return true;}
  setError(t.errors[r.code]??(mayBeSaved(r)?answerLostText(lang):t.failed));return false;
 };
 const propose=async(key:EvidenceSettingRow["key"])=>{
  const d=drafts[key]??{value:"",reason:""};
  const value=key==="issuers"?parseIssuers(d.value):/^\d{1,4}$/.test(d.value.trim())&&Number(d.value)>=1&&Number(d.value)<=3650?Number(d.value):null;
  if(value===null||d.reason.trim().length<5||d.reason.trim().length>300){setError(t.invalid);return;}
  const intent="propose|"+key+"|"+JSON.stringify(value)+"|"+d.reason.trim();
  setBusy(true);setError("");setNotice("");
  if(await settle(intent,await proposeEvidenceSetting(module,key,value,d.reason,attempt(intent))))setDrafts(o=>({...o,[key]:{value:"",reason:""}}));
 };
 const decide=async(key:EvidenceSettingRow["key"],version:number,decision:"APPROVE"|"REJECT")=>{
  const intent=decision+"|"+key+"|"+version;
  setBusy(true);setError("");setNotice("");
  await settle(intent,await decideEvidenceSetting(module,key,version,decision,"",attempt(intent)));
 };
 const draft=(key:string)=>drafts[key]??{value:"",reason:""};
 const setDraft=(key:string,part:"value"|"reason",v:string)=>setDrafts(o=>({...o,[key]:{...draft(key),[part]:v}}));
 return <section className={styles.panel} lang={lang} aria-labelledby={"evidence-settings-"+module}>
  <h3 id={"evidence-settings-"+module}>{t.title}</h3>
  <p className={styles.hint}>{t.intro}</p>
  {problem==="denied"&&<p role="alert">{t.denied}</p>}
  {problem==="unavailable"&&<p role="alert">{t.unavailable} <button type="button" className={secondary.secondary} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button></p>}
  {!problem&&!view&&<p role="status">{t.loading}…</p>}
  {!problem&&view&&<>
   {!view.canPropose&&<p className={styles.hint}>{t.readOnly}</p>}
   {view.settings.map(s=><div key={s.key} className="form-stack">
    <h4>{t[s.key]}</h4>
    <dl>
     <div><dt>{t.inForce}</dt><dd>{s.approved?show(s.key,s.approved.value):<strong>{t.notSet}</strong>}</dd></div>
     {s.proposal&&<>
      <div><dt>{t.waiting}</dt><dd><strong>{show(s.key,s.proposal.value)}</strong></dd></div>
      <div><dt>{t.proposedBy}</dt><dd>{person(s.proposal.proposed_by)} {t.on} {showTime(s.proposal.proposed_at)}</dd></div>
      <div><dt>{t.reason}</dt><dd>{s.proposal.reason}</dd></div>
     </>}
    </dl>
    {s.proposal&&view.canPropose&&<div className="form-actions">
     <button type="button" className="button-primary" disabled={busy} aria-busy={busy||undefined} onClick={()=>void decide(s.key,s.proposal!.version,"APPROVE")}><Check aria-hidden="true"/>{t.approve}</button>
     <button type="button" className={secondary.secondary} disabled={busy} onClick={()=>void decide(s.key,s.proposal!.version,"REJECT")}><X aria-hidden="true"/>{t.reject}</button>
    </div>}
    {!s.proposal&&view.canPropose&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void propose(s.key);}}>
     <Field label={t[s.key]} lang={lang} required hint={s.key==="issuers"?t.issuersHint:t.daysHint}>{s.key==="issuers"
      ?<textarea rows={4} spellCheck={false} value={draft(s.key).value} disabled={busy} onChange={e=>setDraft(s.key,"value",e.target.value)}/>
      :<input inputMode="numeric" maxLength={4} value={draft(s.key).value} disabled={busy} onChange={e=>setDraft(s.key,"value",e.target.value)}/>}</Field>
     <Field label={t.reason} lang={lang} required><input maxLength={300} value={draft(s.key).reason} disabled={busy} onChange={e=>setDraft(s.key,"reason",e.target.value)}/></Field>
     <FormActions primary={t.send} icon={<Send aria-hidden="true"/>} busy={busy}/>
    </form>}
   </div>)}
  </>}
  <FormError message={error}/>
  <p className={styles.notice} role="status" aria-live="polite">{notice}</p>
 </section>;
}
