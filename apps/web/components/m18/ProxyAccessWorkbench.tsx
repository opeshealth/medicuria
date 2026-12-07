"use client";

import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import {Ban,Eye,FilePlus,Play,RefreshCw,ShieldCheck} from "lucide-react";
import {call,code,uuid,type GrantRow} from "../../lib/m18/client";
import styles from "./m18.module.css";
import {ConfirmDialog,FacilityDateTimeInput,Field,FormActions,FormSection,RequiredNote,facilityInputToIso,getFacilityZoneLabel} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import actions from "../shared-pickers/actions.module.css";
import {stateLabel} from "../../lib/clinical/server-message";

type Locale="en"|"fr";
type Phase="loading"|"ready"|"error"|"signin"|"forbidden";
const dict={
 en:{
  title:"Proxy access management",screen:"M18-S07",
  warning:"A proxy grant is independent of consent and age. It needs verified relationship evidence, an independent verifier and an independent approver. Access ends at expiry or revocation.",
  refresh:"Refresh",loading:"Loading proxy grants",empty:"No proxy grants in this facility.",
  signIn:"Sign in using your hospital account",forbidden:"You are not permitted to view or change proxy grants.",
  unavailable:"The portal service is unavailable or not configured.",offline:"Offline. Changes are unavailable.",
  newGrant:"Record proxy grant",subject:"Patient (the person represented)",proxy:"Proxy portal account",
  relationship:"Relationship",scopes:"Access scopes",choose:"Select…",patientShort:"Patient",account:"account",
  noConfig:"No active relationship type or access scope is configured. A portal administrator must add them first.",
  accountsFail:"Portal accounts could not be read, so a grant cannot be recorded now.",configFail:"The portal configuration could not be read, so a grant cannot be recorded now.",noAccounts:"No open portal account exists.",
  evidence:"Relationship evidence reference",from:"Effective from",until:"Expires at",submit:"Create draft grant",
  verifyRef:"Independent verification reference",verify:"Verify (independent)",activate:"Activate (independent approver)",
  revoke:"Revoke access",revokeReason:"Revocation reason code",confirmRevoke:"Revoke this proxy grant now? The proxy loses access immediately.",
  select:"Select",status:"Status",expires:"Expires",version:"Version",selected:"Selected grant",none:"Select a grant first.",
  invalid:"Check IDs, codes, evidence references and dates.",failure:"The server rejected this action: ",ok:"The server accepted the action.",
  language:"Language",busy:"Processing"
 },
 fr:{
  title:"Gestion des accès par procuration",screen:"M18-S07",
  warning:"Une procuration est indépendante du consentement et de l'âge. Elle exige une preuve de relation vérifiée, un vérificateur et un approbateur indépendants. L'accès cesse à l'expiration ou à la révocation.",
  refresh:"Actualiser",loading:"Chargement des procurations",empty:"Aucune procuration dans cet établissement.",
  signIn:"Connexion avec le compte hospitalier",forbidden:"Vous n'êtes pas autorisé à consulter ou modifier les procurations.",
  unavailable:"Le service du portail est indisponible ou non configuré.",offline:"Hors connexion. Modifications indisponibles.",
  newGrant:"Enregistrer une procuration",subject:"Patient (personne représentée)",proxy:"Compte portail du mandataire",
  relationship:"Relation",scopes:"Portées d’accès",choose:"Choisir…",patientShort:"Patient",account:"compte",
  noConfig:"Aucun type de relation ni portée active n’est configuré. Un administrateur du portail doit d’abord les ajouter.",
  accountsFail:"Les comptes du portail sont illisibles : aucune procuration ne peut être enregistrée pour le moment.",configFail:"La configuration du portail est illisible : aucune procuration ne peut être enregistrée pour le moment.",noAccounts:"Aucun compte portail ouvert.",
  evidence:"Référence de la preuve de relation",from:"Début de validité",until:"Expiration",submit:"Créer le brouillon",
  verifyRef:"Référence de vérification indépendante",verify:"Vérifier (indépendant)",activate:"Activer (approbateur indépendant)",
  revoke:"Révoquer l'accès",revokeReason:"Code du motif de révocation",confirmRevoke:"Révoquer cette procuration maintenant ? Le mandataire perd l'accès immédiatement.",
  select:"Sélectionner",status:"État",expires:"Expire",version:"Version",selected:"Procuration sélectionnée",none:"Sélectionnez d'abord une procuration.",
  invalid:"Vérifiez les identifiants, codes, références de preuve et dates.",failure:"Action refusée par le serveur : ",ok:"Action acceptée par le serveur.",
  language:"Langue",busy:"Traitement"
 }
} as const;
const blank={subject:"",proxy:"",relationship:"",scopes:[] as string[],evidence:"",from:"",until:"",verifyRef:"",reason:""};
type Form=typeof blank;
type Account={id:string;subject_ref:string;status:string};
type Config={kind:string;code:string;active:boolean};
export function ProxyAccessWorkbench(){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();
 const t=dict[lang];
 const [form,setForm]=useState<Form>(blank);
 const [rows,setRows]=useState<GrantRow[]>([]);
 const [selected,setSelected]=useState<GrantRow|null>(null);
 const [phase,setPhase]=useState<Phase>("loading");
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 const [confirmRevokeOpen,setConfirmRevokeOpen]=useState(false);
 const set=(k:Exclude<keyof Form,"scopes">)=>(v:string)=>setForm(f=>({...f,[k]:v}));
 // undefined: still reading; null: the read failed. A failed read is never shown as an empty list.
 const [accounts,setAccounts]=useState<Account[]|null|undefined>(undefined);
 const [config,setConfig]=useState<Config[]|null|undefined>(undefined);
 const refresh=useCallback(async()=>{
  const [r,a,c]=await Promise.all([call<GrantRow[]>("GET","proxy-grants",{query:{limit:50}}),
   call<Account[]>("GET","accounts",{query:{limit:100}}),call<Config[]>("GET","config",{query:{limit:100}})]);
  setAccounts(a.ok?a.data:null);setConfig(c.ok?c.data:null);
  if(r.ok){setRows(r.data);setSelected(p=>r.data.find(x=>x.id===p?.id)||null);setPhase("ready");}
  else{setRows([]);setSelected(null);
   setPhase(r.status===401?"signin":r.status===403?"forbidden":"error");}
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 const fail=(c:string)=>setMessage(t.failure+c.replaceAll("_"," "));
 const run=async(route:string,body:object)=>{
  if(busy)return;
  setBusy(true);setMessage("");
  try{
   const r=await call<{status:string}>("POST",route,{body});
   if(!r.ok){fail(r.code);return;}
   if(route==="proxy-grants")setForm(blank);await refresh();setMessage(t.ok+" ["+stateLabel(r.data.status,lang)+"]");
  }finally{setBusy(false);}
 };
 const create=()=>{
  const scopes=form.scopes;
  const fromIso=facilityInputToIso(form.from),untilIso=facilityInputToIso(form.until);
  const a=fromIso?Date.parse(fromIso):NaN,b=untilIso?Date.parse(untilIso):NaN;
  if(!uuid.test(form.subject.trim())||!uuid.test(form.proxy.trim())||!code.test(form.relationship)||
   !scopes.length||!scopes.every(s=>code.test(s))||form.evidence.trim().length<3||
   !fromIso||!untilIso||!Number.isFinite(a)||!Number.isFinite(b)||b<=a){fail(t.invalid);return;}
  void run("proxy-grants",{subjectRef:form.subject.trim(),proxyAccountId:form.proxy.trim(),
   relationshipCode:form.relationship,scopes,evidenceRef:form.evidence.trim(),
   effectiveAt:fromIso,expiresAt:untilIso});
 };
 const act=(action:"verify"|"activate"|"revoke")=>{
  if(!selected){fail(t.none);return;}
  const path="proxy-grants/"+selected.id+"/"+action;
  if(action==="verify"){
   if(form.verifyRef.trim().length<3){fail(t.invalid);return;}
   void run(path,{expectedVersion:selected.version,evidenceRef:form.verifyRef.trim()});
  }else if(action==="revoke"){
   if(!code.test(form.reason)){fail(t.invalid);return;}
   setConfirmRevokeOpen(true);
  }else void run(path,{expectedVersion:selected.version});
 };
 const executeRevoke=()=>{
  setConfirmRevokeOpen(false);
  if(!selected)return;
  void run("proxy-grants/"+selected.id+"/revoke",{expectedVersion:selected.version,reason:form.reason});
 };
 const offline=typeof navigator!=="undefined"&&navigator.onLine===false;
 const ids=[...rows.map(r=>r.subject_ref),...(accounts??[]).map(a=>a.subject_ref),selected?.subject_ref??""].filter(Boolean);
 const who=usePatientIdentities(ids);
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):t.patientShort+" "+id.slice(0,8);
 const relationships=(config??[]).filter(c=>c.active&&c.kind==="RELATIONSHIP"),scopeCodes=(config??[]).filter(c=>c.active&&c.kind==="SCOPE");
 const openAccounts=(accounts??[]).filter(a=>a.status!=="CLOSED"&&a.subject_ref!==form.subject);
 const toggle=(scope:string,on:boolean)=>setForm(f=>({...f,scopes:on?[...f.scopes,scope]:f.scopes.filter(s=>s!==scope)}));
 const input=(label:string,key:Exclude<keyof Form,"scopes">,type="text",wide?:boolean)=><Field label={label} lang={lang} required wide={wide}><input value={form[key]} type={type} onChange={e=>set(key)(e.target.value)} spellCheck={false} autoComplete="off"/></Field>;
 return <section className={styles.workbench} aria-label={t.title} lang={lang} data-screen-id={t.screen}>
  <div className={styles.header}>
   <div><h1>{t.title}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}
    <select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
     <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>
  </div>
  <p className={styles.safety} role="note">{t.warning}</p>
  {offline&&<p role="alert">{t.offline}</p>}
  <div className={styles.bar}>
   <button type="button" onClick={()=>void refresh()} disabled={busy}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  {phase==="loading"&&<p role="status">{t.loading}</p>}
  {phase==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {phase==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {phase==="error"&&<div role="alert"><RefusalState kind="unreachable"/></div>}
  {phase==="ready"&&(rows.length===0?<p role="status">{t.empty}</p>:
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr>
    <th scope="col">{t.subject}</th><th scope="col">{t.status}</th><th scope="col">{t.relationship}</th>
    <th scope="col">{t.expires}</th><th scope="col">{t.version}</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id}>
     <td><button className={actions.secondary} type="button" aria-pressed={selected?.id===r.id} onClick={()=>{setSelected(r);setForm(f=>({...f,verifyRef:"",reason:""}));}}><Eye aria-hidden="true"/>{name(r.subject_ref)}</button></td>
     <td><strong>{stateLabel(r.status,lang)}</strong></td><td>{stateLabel(r.relationship_code,lang)} · {r.scopes.map(x=>stateLabel(x,lang)).join(", ")}</td>
     <td>{showTime(r.expires_at,{seconds:true})}</td><td>{r.version}</td></tr>)}</tbody></table></div>)}
  {message&&<p role="status" aria-live="polite">{message}</p>}
  {phase==="ready"&&<>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();create();}}>
    <h2>{t.newGrant}</h2>
    {accounts===null&&<p role="alert">{t.accountsFail}</p>}
    {config===null&&<p role="alert">{t.configFail}</p>}
    {config&&(!relationships.length||!scopeCodes.length)&&<p role="status">{t.noConfig}</p>}
    {accounts&&!accounts.some(a=>a.status!=="CLOSED")&&<p role="status">{t.noAccounts}</p>}
    <RequiredNote lang={lang}/>
    <FormSection legend={t.newGrant} columns={2}>
     <div className="field-wide"><PatientPicker id="m18-subject" lang={lang} label={t.subject} value={form.subject} onChange={set("subject")}/></div>
     <Field label={t.proxy} lang={lang} required wide><select value={form.proxy} onChange={e=>set("proxy")(e.target.value)}><option value="">{t.choose}</option>
      {openAccounts.map(a=><option key={a.id} value={a.id}>{name(a.subject_ref)} · {t.account} {a.id.slice(0,8)} · {stateLabel(a.status,lang)}</option>)}</select></Field>
     <Field label={t.relationship} lang={lang} required><select value={form.relationship} onChange={e=>set("relationship")(e.target.value)}><option value="">{t.choose}</option>
      {relationships.map(c=><option key={c.code} value={c.code}>{stateLabel(c.code,lang)}</option>)}</select></Field>
     {input(t.evidence,"evidence")}
     <FacilityDateTimeInput label={t.from} lang={lang} required value={form.from} onChange={set("from")}/>
     <FacilityDateTimeInput label={t.until} lang={lang} required value={form.until} onChange={set("until")}/>
    </FormSection>
    <FormSection legend={t.scopes} columns={2}>
     {scopeCodes.map(c=><div className="field-check" key={c.code}><label><input type="checkbox" checked={form.scopes.includes(c.code)} onChange={e=>toggle(c.code,e.target.checked)}/><span>{stateLabel(c.code,lang)}</span></label></div>)}
    </FormSection>
    <FormActions primary={t.submit} icon={<FilePlus aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={offline||!accounts||!config}/>
   </form>
   <div className="form-stack">
    <h2>{t.selected}: {selected?name(selected.subject_ref):"—"}</h2>
    {!selected&&<p role="status">{t.none}</p>}
    {selected&&<>
     <FormSection legend={t.verify}>
      {input(t.verifyRef,"verifyRef")}
      <div className="form-actions"><button className={actions.secondary} type="button" disabled={busy||offline||selected.status!=="DRAFT"} onClick={()=>act("verify")}><ShieldCheck aria-hidden="true"/>{t.verify}</button>
       <button className={actions.secondary} type="button" disabled={busy||offline||selected.status!=="VERIFIED"} onClick={()=>act("activate")}><Play aria-hidden="true"/>{t.activate}</button></div>
     </FormSection>
     <FormSection legend={t.revoke}>
      {input(t.revokeReason,"reason")}
      <div className="form-actions"><button type="button" className={styles.danger} disabled={busy||offline||selected.status==="REVOKED"} onClick={()=>act("revoke")}><Ban aria-hidden="true"/>{t.revoke}</button></div>
     </FormSection>
    </>}
   </div>
  </>}
  <ConfirmDialog
   open={confirmRevokeOpen&&Boolean(selected)}
   lang={lang}
   tone="danger"
   busy={busy}
   title={t.revoke}
   message={t.confirmRevoke}
   confirmLabel={t.revoke}
   onCancel={()=>setConfirmRevokeOpen(false)}
   onConfirm={executeRevoke}
  />
 </section>;
}
