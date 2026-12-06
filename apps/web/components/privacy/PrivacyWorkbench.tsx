"use client";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {EvidencePanel} from "../evidence/EvidencePanel";

import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {Ban,Check,CircleCheck,FileCheck2,FolderCheck,LayoutDashboard,LogIn,MessageSquareWarning,Power,RefreshCw,Send,Share2,ShieldCheck,TimerOff,X} from "lucide-react";
import {code,uuid,type RecordRow} from "../../lib/privacy/client";
import {PrivacySessionExpired,usePrivacyRequest} from "./session-access";
import {gov,failureText} from "../../lib/privacy/strings";
import {codeLabel} from "../../lib/dashboards/doctor.mjs";
import {GovernanceTabs,GovernancePanel,RetentionPolicies,LegalHolds,ErasureRequests,
 DisclosureAccounting,useConfirm,type GovView} from "./GovernancePanels";
import styles from "../../app/workforce/privacy/privacy.module.css";

export type Screen="M32-S01"|"M32-S02"|"M32-S03"|"M32-S04"|"M32-S05";
type Locale="en"|"fr";
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M32-S01",en:"Consent and privacy overview",fr:"Vue d'ensemble des consentements et de la confidentialité"},
 {id:"M32-S02",en:"Consent directive capture",fr:"Saisie des directives de consentement"},
 {id:"M32-S03",en:"Consent verification and revocation",fr:"Vérification et révocation des consentements"},
 {id:"M32-S04",en:"Disclosure request review",fr:"Examen des demandes de divulgation"},
 {id:"M32-S05",en:"Privacy requests and incidents",fr:"Demandes de confidentialité et incidents"}
];
const dict={
 en:{
  refresh:"Refresh",newRecord:"New record",subject:"Verified subject ID",purpose:"Purpose code",
  recipient:"Recipient code",operation:"Operation code",from:"Effective from",until:"Expires at",
  source:"External proof ID",submit:"Submit",select:"Select",verify:"Verify independent proof",
  activate:"Activate independently",revoke:"Revoke consent",disclosure:"Request scoped disclosure",
  review:"Approve authorization",deny:"Deny request",recordClass:"Record class code",
  evidenceRef:"Evidence reference",interpreterRef:"Interpreter reference (when used)",withdrawalRef:"Withdrawal information reference",expireDue:"Mark expired directives",
  directive:"Directive ID",reason:"Reason code",category:"Request category",close:"Close case",
  status:"Status",version:"Version",empty:"No authorized records were returned.",
  offline:"Offline. State-changing actions are unavailable.",
  loading:"Loading scoped records",notConfigured:"The privacy service is unavailable or not configured.",
  forbidden:"You are not permitted to view or update these records.",
  signIn:"Sign in using your hospital account",success:"Saved.",
  warning:"Consent must be verified by an independent authority. This module does not release clinical records. Institutional legal acceptance remains outstanding.",
  selected:"Selected record",noSelection:"Select a record before applying a decision.",
  data:"Current hospital and facility records",date:"Created",authorization:"Consent authorization only",
  noClinical:"An approved disclosure request does not itself export patient records.",
  logout:"Sign in",language:"Language",busy:"Processing",invalid:"Check the identifiers, dates and codes.",
  view:"View details",all:"All statuses",patient:"Subject reference",open:"Open privacy case",
  closed:"Mark reviewed case closed",details:"Record details",retry:"Retry",unknown:"No active selection",
  action:"Action",failure:"The server rejected this action: "
 },
 fr:{
  refresh:"Actualiser",newRecord:"Nouvel enregistrement",subject:"Identifiant du sujet vérifié",purpose:"Code de finalité",
  recipient:"Code du destinataire",operation:"Code de l'opération",from:"Début de validité",until:"Expiration",
  source:"Identifiant de la preuve externe",submit:"Soumettre",select:"Sélectionner",verify:"Vérifier la preuve indépendante",
  activate:"Activer indépendamment",revoke:"Révoquer le consentement",disclosure:"Demander la divulgation ciblée",
  review:"Approuver l'autorisation",deny:"Refuser la demande",recordClass:"Code de catégorie des dossiers",
  evidenceRef:"Référence de la preuve",interpreterRef:"Référence de l’interprète (le cas échéant)",withdrawalRef:"Référence de l’information sur le retrait",expireDue:"Marquer les directives expirées",
  directive:"Identifiant de la directive",reason:"Code du motif",category:"Catégorie de la demande",close:"Clore le dossier",
  status:"État",version:"Version",empty:"Aucun enregistrement autorisé retourné.",
  offline:"Hors connexion. Les modifications sont indisponibles.",
  loading:"Chargement des enregistrements autorisés",notConfigured:"Le service de confidentialité est indisponible ou non configuré.",
  forbidden:"Vous n'êtes pas autorisé à consulter ou modifier ces dossiers.",
  signIn:"Connexion avec le compte hospitalier",success:"Enregistré.",
  warning:"Tout consentement doit être vérifié par une autorité indépendante. Ce module ne divulgue pas de données cliniques. La validation juridique institutionnelle reste en attente.",
  selected:"Enregistrement sélectionné",noSelection:"Sélectionnez un enregistrement avant toute décision.",
  data:"Enregistrements actuels de cet hôpital et établissement",date:"Créé le",authorization:"Autorisation de consentement uniquement",
  noClinical:"Une divulgation approuvée ne transfère aucune donnée patient.",
  logout:"Se connecter",language:"Langue",busy:"Traitement",invalid:"Vérifiez les identifiants, les dates et les codes.",
  view:"Voir les détails",all:"Tous les états",patient:"Référence du sujet",open:"Ouvrir un dossier de confidentialité",
  closed:"Marquer le dossier examiné comme clos",details:"Détails de l'enregistrement",retry:"Réessayer",unknown:"Aucune sélection",
  action:"Action",failure:"Action refusée par le serveur : "
 }
} as const;

const blank={subjectRef:"",purpose:"CARE",recipient:"HOSPITAL",operation:"READ",
 effectiveAt:"",expiresAt:"",evidenceId:"",directiveId:"",recordClass:"CLINICAL_SUMMARY",
 evidenceRef:"",interpreterRef:"",withdrawalRef:"",
 category:"ACCESS",reason:"PRIVACY_REVIEW"};
type Form=typeof blank;
const screenIcons={"M32-S01":LayoutDashboard,"M32-S02":FileCheck2,"M32-S03":ShieldCheck,"M32-S04":Share2,"M32-S05":MessageSquareWarning};
const uuidValid=(v:string)=>uuid.test(v.trim());
function Table({rows,selected,onSelect,lang}:{rows:RecordRow[];selected:RecordRow|null;
 onSelect:(r:RecordRow)=>void;lang:Locale}){
 const t=dict[lang];
 if(!rows.length)return <p className={styles.muted} role="status">{t.empty}</p>;
 return <div className={styles.tableWrap}><table className={styles.table}>
  <thead><tr><th scope="col">{t.select}</th><th scope="col">{t.status}</th>
   <th scope="col">{t.patient}</th><th scope="col">{t.version}</th><th scope="col">{t.date}</th></tr></thead>
  <tbody>{rows.map(row=><tr key={row.id}>
   <td><button className={styles.select} type="button"
     aria-pressed={selected?.id===row.id}
     onClick={()=>onSelect(row)}>{row.id.substring(0,8)}</button></td>
   <td><strong>{codeLabel(row.status,lang)}</strong></td><td><code>{row.subject_ref?.substring(0,16)}…</code></td>
   <td>{row.version}</td><td>{row.created_at?showTime(row.created_at,{seconds:true}):"—"}</td>
  </tr>)}</tbody>
 </table></div>;
}
function Field({label,value,onChange,type="text",required=true}:{label:string;value:string;
 onChange:(v:string)=>void;type?:string;required?:boolean}){
 return <label className={styles.field}><span>{label}</span><input value={value}
   type={type} required={required} onChange={e=>onChange(e.target.value)}
   spellCheck={false} autoComplete="off"/></label>;
}
export function PrivacyWorkbench({screen}:{screen:Screen}){
 const [expired,setExpired]=useState(false);
 useFacilityProfile();
 const [lang]=useShellLanguage();
 const expire=useCallback(()=>setExpired(true),[]);
 if(expired){
  const label=screens.find(item=>item.id===screen)!;
  return <section className={styles.workbench} lang={lang} aria-labelledby="privacy-expired-title">
   <h1 id="privacy-expired-title" data-module-id="M32" data-screen-id={screen}>{label[lang]}</h1>
   <p role="alert"><a href={"/login?workspace=operations&lang="+lang}><LogIn className="icon-md" aria-hidden="true"/> {dict[lang].signIn}</a></p>
  </section>;
 }
 return <PrivacySessionExpired.Provider value={expire}><PrivacyContent screen={screen}/></PrivacySessionExpired.Provider>;
}
function PrivacyContent({screen}:{screen:Screen}){
 const call=usePrivacyRequest();
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();
 const t=dict[lang];
 const [form,setForm]=useState<Form>(blank);
 const [rows,setRows]=useState<RecordRow[]>([]);
 const [selected,setSelected]=useState<RecordRow|null>(null);
 const [status,setStatus]=useState<"loading"|"ready"|"error"|"signin"|"forbidden">("loading");
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 const [filter,setFilter]=useState("");
 const [view,setView]=useState<GovView>("cases");
 const {ask,dialog}=useConfirm(lang);
 const collection=screen==="M32-S04"?"disclosures":screen==="M32-S05"?"cases":"directives";
 const change=(key:keyof Form)=>(value:string)=>setForm(f=>({...f,[key]:value}));
 const latest=useRef(0);
 const refresh=useCallback(async()=>{
  const request=++latest.current;
  setStatus("loading");
  const result=await call<RecordRow[]>("GET",collection,{query:{limit:50}});
  if(request!==latest.current)return;
  if(result.ok){
   setRows(result.data);setSelected(previous=>result.data.find(r=>r.id===previous?.id)||null);
   setStatus("ready");setMessage("");
  }else{
   setRows([]);setSelected(null);
   setStatus(result.status===401?"signin":result.status===403?"forbidden":"error");
   setMessage(result.code);
  }
 },[call,collection]);
 useEffect(()=>{void refresh();return ()=>{latest.current++;};},[refresh]);
 const setError=(error:string)=>setMessage(failureText(lang,error));
 const run=async(route:string,body:object)=>{
  if(busy)return;
  setBusy(true);setMessage("");
  try{
   const result=await call<{id:string;status:string;version:number}>("POST",route,{body});
   if(!result.ok){
    if(result.status===403)await refresh();
    setError(result.code);return;
   }
   await refresh();
   setMessage(t.success+" ("+codeLabel(result.data.status,lang)+")");
  }finally{setBusy(false);}
 };
 const valid=(keys:(keyof Form)[])=>keys.every(k=>k.endsWith("Id")||k==="subjectRef"||k==="evidenceId"
  ?uuidValid(form[k]):code.test(form[k]));
 const directives=()=>{
  if(!valid(["subjectRef","purpose","recipient","operation"])||
   !form.effectiveAt||!form.expiresAt||
   !Number.isFinite(Date.parse(form.effectiveAt))||
   !Number.isFinite(Date.parse(form.expiresAt))||
   Date.parse(form.expiresAt)<=Date.parse(form.effectiveAt)){setError(t.invalid);return;}
  void run("directives",{subjectRef:form.subjectRef.trim(),purpose:form.purpose,
   recipient:form.recipient,operation:form.operation,
   effectiveAt:new Date(form.effectiveAt).toISOString(),
   expiresAt:new Date(form.expiresAt).toISOString(),
   evidenceRef:form.evidenceRef.trim()||undefined,interpreterRef:form.interpreterRef.trim()||undefined,withdrawalRef:form.withdrawalRef.trim()||undefined});
 };
 const stateAction=(action:"verify"|"activate"|"revoke"|"review"|"close",approve=true)=>{
  if(!selected){setError(t.noSelection);return;}
  const body=action==="verify"
   ?{expectedVersion:selected.version,evidenceId:form.evidenceId.trim()}
   :action==="review"||action==="close"
    ?{expectedVersion:selected.version,approve,reason:approve?"AUTHORIZED":form.reason}
    :{expectedVersion:selected.version};
  if(action==="verify"&&!uuidValid(form.evidenceId)){setError(t.invalid);return;}
  if((action==="review"||action==="close")&&!approve&&!code.test(form.reason)){
   setError(t.invalid);return;
  }
  if(action==="close")body.reason=form.reason;
  const proceed=()=>void run(collection+"/"+selected.id+"/"+action,body);
  if(action==="revoke")ask(gov[lang].revokeConfirm,proceed);
  else if(action==="close")ask(gov[lang].closeCaseConfirm,proceed);
  else proceed();
 };
 const disclosure=()=>{
  if(!valid(["subjectRef","directiveId","purpose","recipient","operation","recordClass"])){
   setError(t.invalid);return;
  }
  void run("disclosures",{subjectRef:form.subjectRef, directiveId:form.directiveId,
   purpose:form.purpose,recipient:form.recipient,
   operation:form.operation,recordClass:form.recordClass});
 };
 const openCase=()=>{
  if(!valid(["subjectRef","reason"])||!["ACCESS","CORRECTION","COMPLAINT","INCIDENT"].includes(form.category)){
   setError(t.invalid);return;
  }
  void run("cases",{subjectRef:form.subjectRef,category:form.category,reason:form.reason});
 };
 const filtered=rows.filter(x=>filter===""||x.status===filter);
 const label=screens.find(x=>x.id===screen)!;
 const chrome=<>
  <div className={styles.header}>
   <div>
    <h1 data-module-id="M32" data-screen-id={screen}>{label[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}
    <select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
     <option value="en">English</option><option value="fr">Français</option>
    </select>
   </label></OutsideShell>
  </div>
  <p className={styles.safety} role="note">{t.warning}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Tâches de confidentialité":"Privacy tasks"}>{screens.map(s=>{const Icon=screenIcons[s.id];return <Link data-screen-id={s.id} key={s.id} aria-current={screen===s.id?"page":undefined}
    href={screenPath(s.id)}><Icon className="icon-md" aria-hidden="true"/>{s[lang]}</Link>;})}</nav>
  {screen==="M32-S05"&&<GovernanceTabs view={view} onChange={setView} lang={lang}/>}
 </>;
 if(screen==="M32-S05"&&view!=="cases"){
  return <section className={styles.workbench} aria-label={label[lang]}>
   {chrome}
   <GovernancePanel view={view} lang={lang}>
    {view==="erasure"&&<ErasureRequests lang={lang}/>}
    {view==="policies"&&<RetentionPolicies lang={lang}/>}
    {view==="holds"&&<LegalHolds lang={lang}/>}
   </GovernancePanel>
   <p className={styles.footer}>{t.noClinical}</p>
  </section>;
 }
 // Note: `dialog` (confirmation for revoke/close) is rendered by the case/consent view below.
 return <section className={styles.workbench} aria-label={label[lang]}>
  {chrome}
  <div role={screen==="M32-S05"?"tabpanel":undefined} id={screen==="M32-S05"?"gov-panel":undefined}
   aria-labelledby={screen==="M32-S05"?"gov-tab-cases":undefined}>
  <div className={styles.bar}><h2>{t.data}</h2>
   <button type="button" onClick={()=>void refresh()} disabled={busy}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  {status==="loading"&&<p role="status">{t.loading}</p>}
  {status==="signin"&&<p role="alert"><a href={"/login?workspace=operations&lang="+lang}><LogIn className="icon-md" aria-hidden="true"/> {t.signIn}</a></p>}
  {status==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {status==="error"&&<p role="alert">{t.notConfigured} <button type="button" onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.retry}</button></p>}
  {status==="ready"&&<>
   <label className={styles.filter}>{t.status}
    <select value={filter} onChange={e=>setFilter(e.target.value)}>
     <option value="">{t.all}</option>
     {[...new Set(rows.map(x=>x.status))].map(st=><option key={st} value={st}>{codeLabel(st,lang)}</option>)}
    </select>
   </label>
   <Table rows={filtered} selected={selected} onSelect={setSelected} lang={lang}/>
  </>}
  {selected&&status==="ready"&&<details className={styles.details}>
   <summary>{t.details}: {selected.id}</summary>
   <dl>{Object.entries(selected).filter(([k])=>!["cell_id","facility_id"].includes(k))
    .map(([k,v])=><div key={k}><dt>{k.replaceAll("_"," ")}</dt>
     <dd>{v==null?"—":String(v)}</dd></div>)}</dl>
  </details>}
  {status==="ready"&&<div className={styles.panel}>
   {screen==="M32-S01"&&<p className={styles.muted}>
    {t.authorization}. {t.warning} {t.noClinical}
   </p>}
   {screen==="M32-S02"&&<form onSubmit={e=>{e.preventDefault();directives();}}>
    <h2>{t.newRecord}</h2><div className={styles.fields}>
     <Field label={t.subject} value={form.subjectRef} onChange={change("subjectRef")}/>
     <Field label={t.purpose} value={form.purpose} onChange={change("purpose")}/>
     <Field label={t.recipient} value={form.recipient} onChange={change("recipient")}/>
     <Field label={t.operation} value={form.operation} onChange={change("operation")}/>
     <Field label={t.from} type="datetime-local" value={form.effectiveAt} onChange={change("effectiveAt")}/>
     <Field label={t.until} type="datetime-local" value={form.expiresAt} onChange={change("expiresAt")}/>
     <Field label={t.evidenceRef} value={form.evidenceRef} onChange={change("evidenceRef")}/>
     <Field label={t.interpreterRef} value={form.interpreterRef} onChange={change("interpreterRef")}/>
     <Field label={t.withdrawalRef} value={form.withdrawalRef} onChange={change("withdrawalRef")}/>
    </div><button disabled={busy} type="submit"><Send aria-hidden="true"/>{busy?t.busy:t.submit}</button></form>}
   {screen==="M32-S03"&&<div>
    <h2>{t.selected}</h2><p className={styles.muted}>{selected?.id||t.noSelection}</p>
    {selected?.status==="DRAFT"&&<div className={styles.fields}>
     <Field label={t.source} value={form.evidenceId} onChange={change("evidenceId")}/></div>}
    <div className={styles.actions}>
     {selected?.status==="DRAFT"&&<button type="button" disabled={busy}
      onClick={()=>stateAction("verify")}><CircleCheck aria-hidden="true"/>{t.verify}</button>}
     {selected?.status==="VERIFIED"&&<button type="button" disabled={busy}
      onClick={()=>stateAction("activate")}><Power aria-hidden="true"/>{t.activate}</button>}
     {selected?.status==="ACTIVE"&&<button type="button" disabled={busy}
      onClick={()=>stateAction("revoke")}><Ban aria-hidden="true"/>{t.revoke}</button>}
     <button type="button" disabled={busy} onClick={()=>void run("directives/expire-due",{})}><TimerOff aria-hidden="true"/>{t.expireDue}</button>
    </div></div>}
   {screen==="M32-S03"&&<EvidencePanel module="M32" lang={lang}/>}
   {screen==="M32-S04"&&<>
    <h2>{t.disclosure}</h2><p className={styles.muted}>{t.noClinical}</p>
    <form onSubmit={e=>{e.preventDefault();disclosure();}}>
     <div className={styles.fields}>
      <Field label={t.subject} value={form.subjectRef} onChange={change("subjectRef")}/>
      <Field label={t.directive} value={form.directiveId} onChange={change("directiveId")}/>
      <Field label={t.purpose} value={form.purpose} onChange={change("purpose")}/>
      <Field label={t.recipient} value={form.recipient} onChange={change("recipient")}/>
      <Field label={t.operation} value={form.operation} onChange={change("operation")}/>
      <Field label={t.recordClass} value={form.recordClass} onChange={change("recordClass")}/>
     </div><button type="submit" disabled={busy}><Send aria-hidden="true"/>{t.submit}</button>
    </form>
    {selected?.status==="PENDING"&&<div className={styles.decision}>
     <Field label={t.reason} value={form.reason} onChange={change("reason")}/>
     <div className={styles.actions}>
      <button type="button" disabled={busy} onClick={()=>stateAction("review",true)}><Check aria-hidden="true"/>{t.review}</button>
      <button type="button" disabled={busy} onClick={()=>stateAction("review",false)}><X aria-hidden="true"/>{t.deny}</button>
     </div>
    </div>}
   </>}
   {screen==="M32-S05"&&<>
    <h2>{t.open}</h2>
    <form onSubmit={e=>{e.preventDefault();openCase();}}>
     <div className={styles.fields}>
      <Field label={t.subject} value={form.subjectRef} onChange={change("subjectRef")}/>
      <label className={styles.field}>{t.category}
       <select value={form.category} onChange={e=>change("category")(e.target.value)}>
        {["ACCESS","CORRECTION","COMPLAINT","INCIDENT"].map(v=><option key={v}>{v}</option>)}
       </select>
      </label>
      <Field label={t.reason} value={form.reason} onChange={change("reason")}/>
     </div><button type="submit" disabled={busy}><Send aria-hidden="true"/>{t.submit}</button>
    </form>
    {selected?.status==="OPEN"&&<div className={styles.decision}>
     <Field label={t.reason} value={form.reason} onChange={change("reason")}/>
     <button type="button" disabled={busy} onClick={()=>stateAction("close",true)}><FolderCheck aria-hidden="true"/>{t.closed}</button>
    </div>}
   </>}
  </div>}
  {message&&status==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{message}</p>}
  {screen==="M32-S04"&&<DisclosureAccounting lang={lang}/>}
  </div>
  {dialog}
  <p className={styles.footer}>{t.noClinical}</p>
 </section>;
}
