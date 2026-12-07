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
import actions from "../shared-pickers/actions.module.css";
import {FacilityDateTimeInput,Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {listEvidence,type EvidenceRow} from "../../lib/evidence/client";
import {SubjectPicker} from "./SubjectPicker";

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
  action:"Action",failure:"The server rejected this action: ",
  recipientName:"Recipient",operationName:"Operation",purposeName:"Purpose",categoryName:"Category",reasonName:"Reason",recordClassName:"Record class",
  scope:"Scope of the directive",validity:"Validity",evidence:"Evidence and communication",codeHint:"Upper-case code, for example CARE or READ_ONLY.",
  codeError:"Enter an upper-case code (letters, digits, underscore).",refError:"Use 3 to 160 characters, or leave it empty.",
  subjectError:"Choose the patient.",windowError:"Enter a start and a later end.",proofError:"Choose or enter the issued proof.",
  proof:"Issued authority proof",proofNone:"No issued proof matches this patient, purpose, recipient and operation. Record it under Authority evidence below.",
  proofManual:"Proof reference",proofUnread:"Issued proofs could not be read. Enter the proof reference.",
  directivePick:"Active consent directive",directiveNone:"No active consent directive for this patient is in the list, so a disclosure cannot be requested.",
  directiveUnread:"Consent directives could not be read. This does not mean there are none.",directiveError:"Choose an active directive.",
  conflicts:"Another active directive has the same scope. Activating this one supersedes it.",
  revokeEffect:"Revoking takes effect at once. Authorized disclosures under this directive go back to review.",
  expiry:"Expires",decide:"Decision",expireHelp:"Marks directives whose end date has passed.",choose:"Select",
  ACCESS:"Access request",CORRECTION:"Correction request",COMPLAINT:"Complaint",INCIDENT:"Incident"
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
  action:"Action",failure:"Action refusée par le serveur : ",
  recipientName:"Destinataire",operationName:"Opération",purposeName:"Finalité",categoryName:"Catégorie",reasonName:"Motif",recordClassName:"Catégorie des dossiers",
  scope:"Portée de la directive",validity:"Validité",evidence:"Preuve et communication",codeHint:"Code en majuscules, par exemple CARE ou READ_ONLY.",
  codeError:"Saisissez un code en majuscules (lettres, chiffres, tiret bas).",refError:"Entre 3 et 160 caractères, ou laissez vide.",
  subjectError:"Choisissez le patient.",windowError:"Saisissez un début puis une fin postérieure.",proofError:"Choisissez ou saisissez la preuve émise.",
  proof:"Preuve d’autorité émise",proofNone:"Aucune preuve émise ne correspond à ce patient, cette finalité, ce destinataire et cette opération. Enregistrez-la sous Preuves d’autorité ci-dessous.",
  proofManual:"Référence de la preuve",proofUnread:"Les preuves émises n’ont pas pu être lues. Saisissez la référence.",
  directivePick:"Directive de consentement active",directiveNone:"La liste ne contient aucune directive active pour ce patient ; aucune divulgation ne peut être demandée.",
  directiveUnread:"Les directives n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune.",directiveError:"Choisissez une directive active.",
  conflicts:"Une autre directive active a la même portée. L’activation de celle-ci la remplace.",
  revokeEffect:"La révocation est immédiate. Les divulgations autorisées sous cette directive retournent à l’examen.",
  expiry:"Expiration",decide:"Décision",expireHelp:"Marque les directives dont la date de fin est dépassée.",choose:"Choisir",
  ACCESS:"Demande d’accès",CORRECTION:"Demande de correction",COMPLAINT:"Réclamation",INCIDENT:"Incident"
 }
} as const;

const blank={subjectRef:"",purpose:"CARE",recipient:"HOSPITAL",operation:"READ",
 effectiveAt:"",expiresAt:"",evidenceId:"",directiveId:"",recordClass:"CLINICAL_SUMMARY",
 evidenceRef:"",interpreterRef:"",withdrawalRef:"",
 category:"ACCESS",reason:"PRIVACY_REVIEW"};
type Form=typeof blank;
const screenIcons={"M32-S01":LayoutDashboard,"M32-S02":FileCheck2,"M32-S03":ShieldCheck,"M32-S04":Share2,"M32-S05":MessageSquareWarning};
const uuidValid=(v:string)=>uuid.test(v.trim());
const OPEN_STATES=["DRAFT","VERIFIED","PENDING","REVIEW_REQUIRED","OPEN"];
const when=(v:string|null|undefined)=>v?showTime(v):"—";
function Table({rows,selected,onSelect,lang,collection}:{rows:RecordRow[];selected:RecordRow|null;
 onSelect:(r:RecordRow)=>void;lang:Locale;collection:string}){
 const t=dict[lang];
 const name=usePatientNames(rows.map(r=>r.subject_ref));
 if(!rows.length)return <p className={styles.muted} role="status">{t.empty}</p>;
 const about=(r:RecordRow)=>collection==="cases"?[r.category?t[r.category as "ACCESS"]:"",r.reason?codeLabel(r.reason,lang):""]
  :collection==="disclosures"?[codeLabel(r.purpose,lang),codeLabel(r.recipient,lang),codeLabel(r.record_class,lang)]
  :[codeLabel(r.purpose,lang),codeLabel(r.recipient,lang),codeLabel(r.operation,lang)];
 return <div className={styles.tableWrap}><table className={styles.table}>
  <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.details}</th><th scope="col">{t.status}</th>
   {collection==="directives"&&<th scope="col">{t.expiry}</th>}<th scope="col">{t.date}</th></tr></thead>
  <tbody>{rows.map(row=><tr key={row.id}>
   <td><button className={actions.secondary} type="button" aria-pressed={selected?.id===row.id}
     onClick={()=>onSelect(row)}>{name(row.subject_ref)}</button></td>
   <td>{about(row).filter(Boolean).join(" · ")}</td><td><strong>{codeLabel(row.status,lang)}</strong></td>
   {collection==="directives"&&<td>{when(row.expires_at)}</td>}<td>{when(row.created_at)}</td>
  </tr>)}</tbody>
 </table></div>;
}
function Details({row,lang}:{row:RecordRow;lang:Locale}){
 const t=dict[lang];
 const name=usePatientNames([row.subject_ref]);
 const extra=row as RecordRow&{evidence_ref?:string;interpreter_ref?:string;withdrawal_ref?:string;close_reason?:string};
 const facts:[string,string|undefined|null][]=[[t.patient,name(row.subject_ref)],[t.status,codeLabel(row.status,lang)],
  [t.categoryName,row.category&&t[row.category as "ACCESS"]],[t.purposeName,row.purpose&&codeLabel(row.purpose,lang)],
  [t.recipientName,row.recipient&&codeLabel(row.recipient,lang)],[t.operationName,row.operation&&codeLabel(row.operation,lang)],
  [t.recordClassName,row.record_class&&codeLabel(row.record_class,lang)],[t.reasonName,row.reason&&codeLabel(row.reason,lang)],
  [t.reasonName,extra.close_reason&&codeLabel(extra.close_reason,lang)],
  [t.from,row.effective_at&&when(row.effective_at)],[t.until,row.expires_at&&when(row.expires_at)],
  [t.evidenceRef,extra.evidence_ref],[t.interpreterRef,extra.interpreter_ref],[t.withdrawalRef,extra.withdrawal_ref],
  [t.date,when(row.created_at)],[t.version,String(row.version)]];
 return <section className={styles.details}><h3>{t.details}</h3>
  <dl>{facts.filter(([,v])=>v).map(([k,v],i)=><div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>;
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
 const [tried,setTried]=useState(false);
 const [proofs,setProofs]=useState<EvidenceRow[]|null>(null);
 const [proofFailed,setProofFailed]=useState(false);
 const [active,setActive]=useState<RecordRow[]|null>(null);
 const [activeFailed,setActiveFailed]=useState(false);
 const [reasonError,setReasonError]=useState(false);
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
 useEffect(()=>{
  if(screen!=="M32-S03"||selected?.status!=="DRAFT")return;
  let live=true;
  void listEvidence("M32","ISSUED").then(r=>{if(!live)return;setProofFailed(!r.ok);setProofs(r.ok?r.value:null);});
  return()=>{live=false;};
 },[screen,selected?.id,selected?.status]);
 const needsActive=screen==="M32-S04"||(screen==="M32-S03"&&selected?.status==="VERIFIED");
 useEffect(()=>{
  if(!needsActive)return;
  let live=true;
  void call<RecordRow[]>("GET","directives",{query:{limit:100,status:"ACTIVE"}}).then(r=>{
   if(!live)return;
   const list=r.ok&&Array.isArray(r.data)?r.data:null;
   setActiveFailed(!list);setActive(list);});
  return()=>{live=false;};
 },[call,needsActive,selected?.id,rows]);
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
   if(route==="directives"||route==="disclosures"||route==="cases"){setForm(blank);setTried(false);}
   setMessage(t.success+(result.data.status?" ("+codeLabel(result.data.status,lang)+")":""));
  }finally{setBusy(false);}
 };
 const refOk=(v:string)=>!v.trim()||(v.trim().length>=3&&v.length<=160);
 const windowOk=!!form.effectiveAt&&!!form.expiresAt&&Date.parse(form.expiresAt)>Date.parse(form.effectiveAt);
 const valid=(keys:(keyof Form)[])=>keys.every(k=>k.endsWith("Id")||k==="subjectRef"
  ?uuidValid(form[k]):code.test(form[k]));
 const directives=()=>{
  setTried(true);
  if(!valid(["subjectRef","purpose","recipient","operation"])||!windowOk||
   !refOk(form.evidenceRef)||!refOk(form.interpreterRef)||!refOk(form.withdrawalRef)){setError(t.invalid);return;}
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
  if(action==="verify"&&!uuidValid(form.evidenceId)){setReasonError(true);setError(t.invalid);return;}
  if((action==="close"||(action==="review"&&!approve))&&!code.test(form.reason)){
   setReasonError(true);setError(t.invalid);return;
  }
  if(action==="close")body.reason=form.reason;
  const proceed=()=>void run(collection+"/"+selected.id+"/"+action,body);
  if(action==="revoke")ask(gov[lang].revokeConfirm,proceed);
  else if(action==="close")ask(gov[lang].closeCaseConfirm,proceed);
  else proceed();
 };
 const directive=active?.find(d=>d.id===form.directiveId&&d.subject_ref===form.subjectRef);
 const disclosure=()=>{
  setTried(true);
  if(!uuidValid(form.subjectRef)||!directive?.purpose||!code.test(form.recordClass)){setError(t.invalid);return;}
  void run("disclosures",{subjectRef:form.subjectRef,directiveId:directive.id,
   purpose:directive.purpose,recipient:directive.recipient,
   operation:directive.operation,recordClass:form.recordClass});
 };
 const openCase=()=>{
  setTried(true);
  if(!valid(["subjectRef","reason"])||!["ACCESS","CORRECTION","COMPLAINT","INCIDENT"].includes(form.category)){
   setError(t.invalid);return;
  }
  void run("cases",{subjectRef:form.subjectRef,category:form.category,reason:form.reason});
 };
 // pending work first; within each group the service order (newest first) is kept
 const filtered=rows.filter(x=>filter===""||x.status===filter)
  .sort((a,b)=>Number(OPEN_STATES.includes(b.status))-Number(OPEN_STATES.includes(a.status)));
 const subjectError=tried&&!uuidValid(form.subjectRef)?t.subjectError:null;
 const codeError=(v:string)=>tried&&!code.test(v)?t.codeError:null;
 const choose=(row:RecordRow)=>{setSelected(row);setReasonError(false);setForm(f=>({...f,evidenceId:""}));};
 const matching=(proofs??[]).filter(p=>p.proof_id&&p.subject_ref===selected?.subject_ref&&p.claim?.purpose===selected?.purpose&&
  p.claim?.recipient===selected?.recipient&&p.claim?.operation===selected?.operation);
 const conflicting=!!selected&&!!active?.some(d=>d.id!==selected.id&&d.subject_ref===selected.subject_ref&&d.purpose===selected.purpose&&
  d.recipient===selected.recipient&&d.operation===selected.operation);
 const codeInput=(key:"purpose"|"recipient"|"operation"|"recordClass"|"reason",label:string)=>
  <Field label={label} lang={lang} required hint={t.codeHint} error={codeError(form[key])}>
   <input value={form[key]} maxLength={64} autoComplete="off" spellCheck={false} onChange={e=>change(key)(e.target.value.toUpperCase())}/></Field>;
 const refInput=(key:"evidenceRef"|"interpreterRef"|"withdrawalRef",label:string)=>
  <Field label={label} lang={lang} error={tried&&!refOk(form[key])?t.refError:null}>
   <input value={form[key]} maxLength={160} autoComplete="off" onChange={e=>change(key)(e.target.value)}/></Field>;
 const reasonInput=<Field label={t.reasonName} lang={lang} required hint={t.codeHint} error={reasonError&&!code.test(form.reason)?t.codeError:null}>
  <input value={form.reason} maxLength={64} autoComplete="off" spellCheck={false} onChange={e=>change("reason")(e.target.value.toUpperCase())}/></Field>;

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
   <Table rows={filtered} selected={selected} onSelect={choose} lang={lang} collection={collection}/>
  </>}
  {selected&&status==="ready"&&<Details key={selected.id} row={selected} lang={lang}/>}
  {status==="ready"&&<div className={styles.decision}>
   {screen==="M32-S01"&&<p className={styles.muted}>
    {t.authorization}. {t.noClinical}
   </p>}
   {screen==="M32-S02"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();directives();}}>
    <h2>{t.newRecord}</h2><RequiredNote lang={lang}/>
    <FormSection legend={t.patient}><SubjectPicker id="m32-directive-subject" lang={lang} value={form.subjectRef} onChange={change("subjectRef")} error={subjectError}/></FormSection>
    <FormSection legend={t.scope} columns={2}>{codeInput("purpose",t.purposeName)}{codeInput("recipient",t.recipientName)}{codeInput("operation",t.operationName)}</FormSection>
    <FormSection legend={t.validity} columns={2}>
     <Field label={t.from} lang={lang} required error={tried&&!windowOk?t.windowError:null}><FacilityDateTimeInput required lang={lang} value={form.effectiveAt} onChange={v=>change("effectiveAt")(v)}/></Field>
     <Field label={t.until} lang={lang} required error={tried&&!windowOk?t.windowError:null}><FacilityDateTimeInput required lang={lang} value={form.expiresAt} onChange={v=>change("expiresAt")(v)}/></Field>
    </FormSection>
    <FormSection legend={t.evidence} columns={2}>{refInput("evidenceRef",t.evidenceRef)}{refInput("interpreterRef",t.interpreterRef)}{refInput("withdrawalRef",t.withdrawalRef)}</FormSection>
    <FormActions primary={t.submit} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
   </form>}
   {screen==="M32-S03"&&<div className="form-stack">
    <h2>{t.decide}</h2>{!selected&&<p className={styles.muted}>{t.noSelection}</p>}
    {selected?.status==="DRAFT"&&<>
     {proofFailed?<><p role="alert">{t.proofUnread}</p>
       <Field label={t.proofManual} lang={lang} required error={reasonError&&!uuidValid(form.evidenceId)?t.proofError:null}>
        <input value={form.evidenceId} autoComplete="off" spellCheck={false} onChange={e=>change("evidenceId")(e.target.value.trim())}/></Field></>
      :matching.length===0?<p role="status">{proofs===null?t.loading:t.proofNone}</p>
      :<Field label={t.proof} lang={lang} required error={reasonError&&!uuidValid(form.evidenceId)?t.proofError:null}>
        <select value={form.evidenceId} onChange={e=>change("evidenceId")(e.target.value)}><option value="">{t.choose}</option>
         {matching.map(p=><option key={p.proof_id!} value={p.proof_id!}>{String(p.claim.source_ref??"")} · {t.until} {when(String(p.claim.valid_until??""))}</option>)}</select></Field>}
    </>}
    {selected?.status==="VERIFIED"&&conflicting&&<p className={styles.notice}>{t.conflicts}</p>}
    {selected?.status==="ACTIVE"&&<p className={styles.notice}>{t.revokeEffect}</p>}
    <div className={styles.actions}>
     {selected?.status==="DRAFT"&&<button type="button" disabled={busy}
      onClick={()=>stateAction("verify")}><CircleCheck aria-hidden="true"/>{t.verify}</button>}
     {selected?.status==="VERIFIED"&&<button type="button" disabled={busy}
      onClick={()=>stateAction("activate")}><Power aria-hidden="true"/>{t.activate}</button>}
     {selected?.status==="ACTIVE"&&<button type="button" disabled={busy}
      onClick={()=>stateAction("revoke")}><Ban aria-hidden="true"/>{t.revoke}</button>}
     <button type="button" className={actions.secondary} disabled={busy} title={t.expireHelp} onClick={()=>void run("directives/expire-due",{})}><TimerOff aria-hidden="true"/>{t.expireDue}</button>
    </div></div>}
   {screen==="M32-S03"&&<EvidencePanel module="M32" lang={lang}/>}
   {screen==="M32-S04"&&<>
    {(selected?.status==="PENDING"||selected?.status==="REVIEW_REQUIRED")&&<div className="form-stack">
     <h2>{t.decide}</h2>{reasonInput}
     <div className={styles.actions}>
      <button type="button" disabled={busy} onClick={()=>stateAction("review",true)}><Check aria-hidden="true"/>{t.review}</button>
      <button type="button" className={actions.secondary} disabled={busy} onClick={()=>stateAction("review",false)}><X aria-hidden="true"/>{t.deny}</button>
     </div>
    </div>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();disclosure();}}>
     <h2>{t.disclosure}</h2><p className={styles.muted}>{t.noClinical}</p><RequiredNote lang={lang}/>
     <FormSection legend={t.patient}><SubjectPicker id="m32-disclosure-subject" lang={lang} value={form.subjectRef} onChange={v=>setForm(f=>({...f,subjectRef:v,directiveId:""}))} error={subjectError}/></FormSection>
     <FormSection legend={t.scope}>
      {activeFailed&&<FormError message={t.directiveUnread}/>}
      {active&&form.subjectRef&&!active.some(d=>d.subject_ref===form.subjectRef)&&<p role="status">{t.directiveNone}</p>}
      <Field label={t.directivePick} lang={lang} required error={tried&&!directive?t.directiveError:null}>
       <select value={directive?.id??""} onChange={e=>change("directiveId")(e.target.value)}><option value="">{t.choose}</option>
        {(active??[]).filter(d=>d.subject_ref===form.subjectRef).map(d=><option key={d.id} value={d.id}>{codeLabel(d.purpose,lang)} · {codeLabel(d.recipient,lang)} · {codeLabel(d.operation,lang)} · {t.until} {when(d.expires_at)}</option>)}</select></Field>
      {codeInput("recordClass",t.recordClassName)}
     </FormSection>
     <FormActions primary={t.submit} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
    </form>
   </>}
   {screen==="M32-S05"&&<>
    {selected?.status==="OPEN"&&<div className="form-stack">
     <h2>{t.decide}</h2>{reasonInput}
     <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>stateAction("close",true)}><FolderCheck aria-hidden="true"/>{t.closed}</button></div>
    </div>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();openCase();}}>
     <h2>{t.open}</h2><RequiredNote lang={lang}/>
     <FormSection legend={t.patient}><SubjectPicker id="m32-case-subject" lang={lang} value={form.subjectRef} onChange={change("subjectRef")} error={subjectError}/></FormSection>
     <FormSection legend={t.details} columns={2}>
      <Field label={t.category} lang={lang} required><select value={form.category} onChange={e=>change("category")(e.target.value)}>
       {(["ACCESS","CORRECTION","COMPLAINT","INCIDENT"] as const).map(v=><option key={v} value={v}>{t[v]}</option>)}</select></Field>
      {codeInput("reason",t.reasonName)}
     </FormSection>
     <FormActions primary={t.submit} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
    </form>
   </>}
  </div>}
  {message&&status==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{message}</p>}
  {screen==="M32-S04"&&<DisclosureAccounting lang={lang}/>}
  </div>
  {dialog}
  <p className={styles.footer}>{t.noClinical}</p>
 </section>;
}
