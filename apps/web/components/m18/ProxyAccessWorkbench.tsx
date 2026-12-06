"use client";

import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import {Ban,Eye,FilePlus,Play,RefreshCw,ShieldCheck} from "lucide-react";
import {call,code,uuid,type GrantRow} from "../../lib/m18/client";
import styles from "./m18.module.css";

type Locale="en"|"fr";
type Phase="loading"|"ready"|"error"|"signin"|"forbidden";
const dict={
 en:{
  title:"Proxy access management",screen:"M18-S07",
  warning:"A proxy grant is independent of consent and age. It needs verified relationship evidence, an independent verifier and an independent approver. Access ends at expiry or revocation.",
  refresh:"Refresh",loading:"Loading proxy grants",empty:"No proxy grants in this facility.",
  signIn:"Sign in using your hospital account",forbidden:"You are not permitted to view or change proxy grants.",
  unavailable:"The portal service is unavailable or not configured.",offline:"Offline. Changes are unavailable.",
  newGrant:"Record proxy grant",subject:"Patient (subject) ID",proxy:"Proxy portal account ID",
  relationship:"Relationship code (configured)",scopes:"Scope codes, comma separated (configured)",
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
  newGrant:"Enregistrer une procuration",subject:"Identifiant du patient (sujet)",proxy:"Identifiant du compte portail du mandataire",
  relationship:"Code de relation (configuré)",scopes:"Codes de portée, séparés par des virgules (configurés)",
  evidence:"Référence de la preuve de relation",from:"Début de validité",until:"Expiration",submit:"Créer le brouillon",
  verifyRef:"Référence de vérification indépendante",verify:"Vérifier (indépendant)",activate:"Activer (approbateur indépendant)",
  revoke:"Révoquer l'accès",revokeReason:"Code du motif de révocation",confirmRevoke:"Révoquer cette procuration maintenant ? Le mandataire perd l'accès immédiatement.",
  select:"Sélectionner",status:"État",expires:"Expire",version:"Version",selected:"Procuration sélectionnée",none:"Sélectionnez d'abord une procuration.",
  invalid:"Vérifiez les identifiants, codes, références de preuve et dates.",failure:"Action refusée par le serveur : ",ok:"Action acceptée par le serveur.",
  language:"Langue",busy:"Traitement"
 }
} as const;
const blank={subject:"",proxy:"",relationship:"",scopes:"",evidence:"",from:"",until:"",verifyRef:"",reason:""};
type Form=typeof blank;
function Field({label,value,onChange,type="text"}:{label:string;value:string;onChange:(v:string)=>void;type?:string}){
 return <label className={styles.field}><span>{label}</span>
  <input value={value} type={type} required onChange={e=>onChange(e.target.value)} spellCheck={false} autoComplete="off"/></label>;
}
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
 const set=(k:keyof Form)=>(v:string)=>setForm(f=>({...f,[k]:v}));
 const refresh=useCallback(async()=>{
  const r=await call<GrantRow[]>("GET","proxy-grants",{query:{limit:50}});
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
   await refresh();setMessage(t.ok+" ["+r.data.status+"]");
  }finally{setBusy(false);}
 };
 const create=()=>{
  const scopes=form.scopes.split(",").map(s=>s.trim()).filter(Boolean);
  const a=Date.parse(form.from),b=Date.parse(form.until);
  if(!uuid.test(form.subject.trim())||!uuid.test(form.proxy.trim())||!code.test(form.relationship)||
   !scopes.length||!scopes.every(s=>code.test(s))||form.evidence.trim().length<3||
   !Number.isFinite(a)||!Number.isFinite(b)||b<=a){fail(t.invalid);return;}
  void run("proxy-grants",{subjectRef:form.subject.trim(),proxyAccountId:form.proxy.trim(),
   relationshipCode:form.relationship,scopes,evidenceRef:form.evidence.trim(),
   effectiveAt:new Date(a).toISOString(),expiresAt:new Date(b).toISOString()});
 };
 const act=(action:"verify"|"activate"|"revoke")=>{
  if(!selected){fail(t.none);return;}
  const path="proxy-grants/"+selected.id+"/"+action;
  if(action==="verify"){
   if(form.verifyRef.trim().length<3){fail(t.invalid);return;}
   void run(path,{expectedVersion:selected.version,evidenceRef:form.verifyRef.trim()});
  }else if(action==="revoke"){
   if(!code.test(form.reason)){fail(t.invalid);return;}
   if(typeof window!=="undefined"&&!window.confirm(t.confirmRevoke))return;
   void run(path,{expectedVersion:selected.version,reason:form.reason});
  }else void run(path,{expectedVersion:selected.version});
 };
 const offline=typeof navigator!=="undefined"&&navigator.onLine===false;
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
    <th scope="col">{t.select}</th><th scope="col">{t.status}</th><th scope="col">{t.relationship}</th>
    <th scope="col">{t.expires}</th><th scope="col">{t.version}</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id}>
     <td><button type="button" aria-pressed={selected?.id===r.id} onClick={()=>setSelected(r)}><Eye aria-hidden="true"/>{r.id.substring(0,8)}</button></td>
     <td><strong>{r.status}</strong></td><td>{r.relationship_code} · {r.scopes.join(", ")}</td>
     <td>{showTime(r.expires_at,{seconds:true})}</td><td>{r.version}</td></tr>)}</tbody></table></div>)}
  {message&&<p role="status" aria-live="polite">{message}</p>}
  {phase==="ready"&&<div className={styles.grid}>
   <form className={styles.panel} onSubmit={e=>{e.preventDefault();create();}}>
    <h2>{t.newGrant}</h2>
    <Field label={t.subject} value={form.subject} onChange={set("subject")}/>
    <Field label={t.proxy} value={form.proxy} onChange={set("proxy")}/>
    <Field label={t.relationship} value={form.relationship} onChange={set("relationship")}/>
    <Field label={t.scopes} value={form.scopes} onChange={set("scopes")}/>
    <Field label={t.evidence} value={form.evidence} onChange={set("evidence")}/>
    <Field label={t.from} value={form.from} onChange={set("from")} type="datetime-local"/>
    <Field label={t.until} value={form.until} onChange={set("until")} type="datetime-local"/>
    <button type="submit" disabled={busy||offline}><FilePlus aria-hidden="true"/>{busy?t.busy:t.submit}</button>
   </form>
   <div className={styles.panel}>
    <h2>{t.selected}: {selected?selected.id.substring(0,8):"—"}</h2>
    <Field label={t.verifyRef} value={form.verifyRef} onChange={set("verifyRef")}/>
    <button type="button" disabled={busy||offline||selected?.status!=="DRAFT"} onClick={()=>act("verify")}><ShieldCheck aria-hidden="true"/>{t.verify}</button>
    <button type="button" disabled={busy||offline||selected?.status!=="VERIFIED"} onClick={()=>act("activate")}><Play aria-hidden="true"/>{t.activate}</button>
    <Field label={t.revokeReason} value={form.reason} onChange={set("reason")}/>
    <button type="button" className={styles.danger} disabled={busy||offline||!selected||selected.status==="REVOKED"}
     onClick={()=>act("revoke")}><Ban aria-hidden="true"/>{t.revoke}</button>
   </div>
  </div>}
 </section>;
}
