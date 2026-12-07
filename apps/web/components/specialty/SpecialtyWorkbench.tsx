"use client";
import {Activity,Archive,Ban,CalendarPlus,Check,ClipboardCheck,ClipboardList,Link2,Pause,Play,Plus,RefreshCw,RotateCw,Save,Send,UserPlus,X} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {api,uuid,code,type Row,type Detail,type History,type Config,type OwnerStatus} from "../../lib/specialty/client";
import {PACKAGES,STATUSES} from "../../lib/specialty/proxy-policy";
import {handOffEpisode,takeEpisode} from "../../lib/specialty/task-context";
import styles from "../../app/workforce/specialties/specialties.module.css";
export type Screen="M17-S01"|"M17-S02"|"M17-S03"|"M17-S04";
import {RequestFence} from "../../lib/specialty/request-fence";
import {refusalText,statusLabel} from "../../lib/specialty/labels";
import {useSpecialtyCommand} from "./useSpecialtyCommand";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {PatientBanner,StaffPicker,useConfirmDialog} from "../dashboards/kit";
import {PatientPicker} from "../shared-pickers/pickers";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {SPECIALTY_PACKAGES,packageName} from "../../lib/specialty/package-screens";
import clinicalStyles from "./specialty-clinical.module.css";
import actions from "../shared-pickers/actions.module.css";
type Locale="en"|"fr";
const SCREEN_ICONS={"M17-S01":ClipboardList,"M17-S02":UserPlus,"M17-S03":Activity,"M17-S04":ClipboardCheck};
function NavIcon({id}:{id:Screen}){const Icon=SCREEN_ICONS[id];return <Icon size={20} aria-hidden="true"/>;}
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M17-S01",en:"Specialty service worklist",fr:"Liste de travail des spécialités"},
 {id:"M17-S02",en:"Specialty episode enrolment",fr:"Inscription à un épisode de spécialité"},
 {id:"M17-S03",en:"Specialty longitudinal overview",fr:"Vue longitudinale de la spécialité"},
 {id:"M17-S04",en:"Specialty outcome and closure",fr:"Résultat et clôture de l'épisode"}
];
const dictionary={
 en:{language:"Language",refresh:"Refresh",work:"Specialty episodes",select:"Open",status:"Status",pkg:"Package",
  patient:"Patient",pathway:"Approved pathway",clinician:"Responsible clinician ID",start:"Episode start date",
  referral:"Referral ID (optional)",team:"Team note (optional)",enrol:"Enrol patient",all:"All",dueOnly:"Follow-up due only",
  empty:"No specialty episodes found.",noConfig:"No specialty package is activated for this facility. Packages, pathways and closure reasons must be configured and independently approved before enrolment.",
  invalid:"Check the highlighted values: IDs, upper-case codes and required fields.",denied:"Action denied: ",success:"Server accepted the action.",
  signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",unavailable:"Specialty service unavailable.",
  loading:"Loading",noSelection:"Open an episode first.",kind:"Assessment kind code",content:"Clinician-authored assessment text",
  record:"Record assessment",supersedes:"Corrects assessment",none:"None",startTreatment:"Start treatment and follow-up",
  followups:"Follow-ups",due:"Due date",purpose:"Purpose code",schedule:"Schedule follow-up",completed:"Mark completed",missed:"Mark missed",
  links:"Shared orders and results (owned by other modules)",linkKind:"Link kind",ownerModule:"Owning service",extRef:"Reference ID",link:"Record link",
  assessments:"Assessments",history:"Transition history",version:"Version",from:"From",to:"To",reason:"Reason",
  closeTitle:"Close episode",closureReason:"Configured closure reason",outcomeText:"Outcome summary (clinician-authored)",
  transfer:"Transfer facility ID (optional)",close:"Close episode",cancel:"Cancel enrolment (before assessment only)",
  confirmClose:"Close this episode? Closure is final and cannot be reopened.",confirmCancel:"Cancel this enrolment? This is final.",
  config:"Configuration (maker-checker)",proposePkg:"Propose package activation",protocol:"Approved protocol reference",
  approve:"Approve",suspend:"Suspend",retire:"Retire",proposePath:"Propose pathway",pathCode:"Pathway code",pathVersion:"Pathway version",
  labelEn:"Label (English)",labelFr:"Label (French)",addReason:"Add closure reason",reasonCode:"Reason code",
  notice:"No clinical protocol, score or threshold is built in. Packages, pathways and closure reasons are configured data approved by a second person. Orders and results stay with their owning modules.",
  legacyLink:"Historical link · owner confirmation unavailable",ownerUnavailable:"The owning service has not confirmed this record for this patient and episode.",
  withdrawnLink:"Withdrawn or changed by the owning service · do not rely on this link",referralUsed:"This referral already belongs to another specialty episode.",
  unverified:"Patient identity could not be verified by the identity service.",
  footer:"Not clinically accepted. Specialty protocols require independent clinical sign-off."},
 fr:{language:"Langue",refresh:"Actualiser",work:"Épisodes de spécialité",select:"Ouvrir",status:"État",pkg:"Programme",
  patient:"Patient",pathway:"Parcours approuvé",clinician:"Identifiant du clinicien responsable",start:"Date de début",
  referral:"Identifiant de référence (facultatif)",team:"Note d'équipe (facultatif)",enrol:"Inscrire le patient",all:"Tous",dueOnly:"Suivi échu seulement",
  empty:"Aucun épisode de spécialité.",noConfig:"Aucun programme de spécialité n'est activé pour cet établissement. Programmes, parcours et motifs de clôture doivent être configurés et approuvés par une seconde personne avant l'inscription.",
  invalid:"Vérifiez les valeurs : ID, codes en majuscules et champs obligatoires.",denied:"Action refusée : ",success:"Action acceptée par le serveur.",
  signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",unavailable:"Service de spécialité indisponible.",
  loading:"Chargement",noSelection:"Ouvrez d'abord un épisode.",kind:"Code du type d'évaluation",content:"Texte d'évaluation rédigé par le clinicien",
  record:"Enregistrer l'évaluation",supersedes:"Corrige l'évaluation",none:"Aucune",startTreatment:"Démarrer le traitement et le suivi",
  followups:"Suivis",due:"Date d'échéance",purpose:"Code d'objet",schedule:"Planifier le suivi",completed:"Marquer réalisé",missed:"Marquer manqué",
  links:"Demandes et résultats partagés (propriété d'autres modules)",linkKind:"Type de lien",ownerModule:"Service propriétaire",extRef:"Identifiant de référence",link:"Enregistrer le lien",
  assessments:"Évaluations",history:"Historique des transitions",version:"Version",from:"De",to:"Vers",reason:"Motif",
  closeTitle:"Clôturer l'épisode",closureReason:"Motif de clôture configuré",outcomeText:"Résumé du résultat (rédigé par le clinicien)",
  transfer:"Identifiant de l'établissement de transfert (facultatif)",close:"Clôturer l'épisode",cancel:"Annuler l'inscription (avant évaluation seulement)",
  confirmClose:"Clôturer cet épisode ? La clôture est définitive.",confirmCancel:"Annuler cette inscription ? C'est définitif.",
  config:"Configuration (double validation)",proposePkg:"Proposer l'activation d'un programme",protocol:"Référence du protocole approuvé",
  approve:"Approuver",suspend:"Suspendre",retire:"Retirer",proposePath:"Proposer un parcours",pathCode:"Code du parcours",pathVersion:"Version du parcours",
  labelEn:"Libellé (anglais)",labelFr:"Libellé (français)",addReason:"Ajouter un motif de clôture",reasonCode:"Code du motif",
  notice:"Aucun protocole, score ou seuil clinique n'est intégré. Programmes, parcours et motifs sont des données configurées approuvées par une seconde personne. Les demandes et résultats restent chez leurs modules propriétaires.",
  legacyLink:"Lien historique · confirmation du service indisponible",ownerUnavailable:"Le service responsable n’a pas confirmé ce dossier pour ce patient et cet épisode.",
  withdrawnLink:"Retiré ou modifié par le service responsable · ne pas se fier à ce lien",referralUsed:"Cette référence appartient déjà à un autre épisode de spécialité.",
  unverified:"L'identité du patient n'a pas pu être vérifiée par le service d'identité.",
  footer:"Non accepté cliniquement. Les protocoles de spécialité exigent une validation clinique indépendante."}
} as const;
function Text({label,value,onChange,type,lang,required,hint,error}:{label:string;value:string;onChange:(v:string)=>void;type?:string;lang:Locale;required?:boolean;hint?:string;error?:string|null}){
 return <Field label={label} lang={lang} required={required} hint={hint} error={error}><input value={value} type={type??"text"} spellCheck={false}
  autoComplete="off" onChange={e=>onChange(e.target.value)}/></Field>;
}
/** Modules that can own a record linked to an episode. The owning service still has to confirm the record. */
const OWNERS:[string,string,string][]=[["M05","Diagnoses","Diagnostics"],["M08","Medication orders","Prescriptions"],["M09","Medication administration","Administration des médicaments"],
 ["M11","Laboratory","Laboratoire"],["M12","Imaging","Imagerie"],["M13","Pharmacy","Pharmacie"],["M14","Theatre","Bloc opératoire"],["M15","Blood transfusion","Transfusion sanguine"],["M16","Referrals","Références"]];
const LINK_KINDS:Record<string,[string,string]>={ORDER:["Order","Demande"],RESULT:["Result","Résultat"],REFERRAL:["Referral","Référence"]};
export function SpecialtyWorkbench({screen}:{screen:Screen}){return <SpecialtyWorkbenchContent key={screen} screen={screen}/>;}
function SpecialtyWorkbenchContent({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dictionary[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 const [rows,setRows]=useState<Row[]>([]);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const command=useSpecialtyCommand(),{busy,pending}=command;const [notice,setNotice]=useState("");
 const lists=useRef(new RequestFence()),details=useRef(new RequestFence());
 useEffect(()=>()=>{lists.current.cancel();details.current.cancel();},[]);
 const [filter,setFilter]=useState(""),[pkgFilter,setPkgFilter]=useState(""),[dueOnly,setDueOnly]=useState(false);
 const [selected,setSelected]=useState<string>("");
 const [detail,setDetail]=useState<Detail|null>(null),[hist,setHist]=useState<History[]>([]);
 const detailAllergy=usePatientAllergyStatus(detail?.patient_ref??null,lang);
 const [cfg,setCfg]=useState<Config|null>(null);
 const [f,setF]=useState<Record<string,string>>({packageCode:"",pathwayId:"",kind:"",content:"",supersedes:"",due:"",purpose:"",
  linkKind:"ORDER",owner:"",ext:"",reasonCode:"",outcome:"",transfer:"",patient:"",clinician:"",start:"",referral:"",team:"",
  protocol:"",pathCode:"",pathVersion:"1",labelEn:"",labelFr:"",cfgPackage:"",pathPackage:"",pathProtocol:"",newReason:"",reasonEn:"",reasonFr:""});
 const set=(k:string)=>(v:string)=>setF(s=>({...s,[k]:v}));
 const current=screens.find(x=>x.id===screen)!;
 const patientName=usePatientNames([...rows.map(r=>r.patient_ref),detail?.patient_ref]);
 const [s02Tab,setS02Tab]=useState<"enrol"|"config">("enrol");
 const [tried,setTried]=useState(false);
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const idHint=say("Identifier of 36 characters, as given by the hospital directory.","Identifiant de 36 caractères, tel qu'indiqué par l'annuaire de l'hôpital.");
 const codeHint=say("Capital letters, digits and underscores.","Majuscules, chiffres et tirets bas.");
 const missing=(bad:boolean)=>tried&&bad?say("Complete this field.","Renseignez ce champ."):null;
 const badId=(v:string,optional?:boolean)=>tried&&!(optional&&!v)&&!uuid.test(v)?say("Enter a complete identifier.","Saisissez un identifiant complet."):null;
 const mod=(code:string)=>{const found=OWNERS.find(o=>o[0]===code);return found?found[lang==="fr"?2:1]:code;};
 const reasonText=(code:string)=>{const found=cfg?.closureReasons.find(r=>r.code===code);return found?(lang==="fr"?found.label_fr:found.label_en):code;};
 const fail=useCallback((status:number,error:string)=>{
  setNotice(error);setState(status===401?"signin":status===403?"forbidden":"error");
 },[]);
 const refresh=useCallback(async()=>{
  const request=lists.current.begin();
  const query:Record<string,string|number>={limit:100};
  if(filter)query.status=filter;if(pkgFilter)query.package=pkgFilter;if(dueOnly)query.followupDue="true";
  const [list,conf]=await Promise.all([api<Row[]>("GET","list",{query,signal:request.signal}),api<Config>("GET","config",{signal:request.signal})]);
  if(!request.current())return;
  if(list.ok&&conf.ok){setRows(list.data);setCfg(conf.data);setState("ready");}
  else if(!list.ok)fail(list.status,list.error);
  else if(!conf.ok){setRows(list.ok?list.data:[]);setCfg(null);fail(conf.status,conf.error);}
 },[filter,pkgFilter,dueOnly,fail]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{
  const id=takeEpisode();
  if(id)setSelected(id);
 },[]);
 const loadDetail=useCallback(async(id:string)=>{
  const request=details.current.begin();setDetail(null);setHist([]);
  const [d,h]=await Promise.all([api<Detail>("GET","detail/"+id,{signal:request.signal}),api<History[]>("GET","history/"+id,{query:{limit:100},signal:request.signal})]);
  if(!request.current())return;
  const denied=!d.ok?d:!h.ok?h:null;
  if(denied&&(denied.status===401||denied.status===403)){setDetail(null);setHist([]);setRows([]);setCfg(null);fail(denied.status,denied.error);return;}
  if(d.ok&&h.ok&&d.data.id===id){setDetail(d.data);setHist(h.data);}
  else{setDetail(null);setHist([]);setNotice(t.denied+refusalText(!d.ok?d.error:!h.ok?h.error:"record_context_mismatch",lang));}
 },[t.denied,lang,fail]);
 useEffect(()=>{if(selected)void loadDetail(selected);else{setDetail(null);setHist([]);}return()=>details.current.cancel();},[selected,loadDetail]);
 const run=async(route:string,body:object,after?:()=>void)=>{
  if(busy)return;
  setNotice("");
  {
   const r=await command.send<{id?:string;status?:string}>(route,body);
   if(!r.ok){setNotice(r.error==="patient_identity_unverified"?t.unverified:r.error==="record_owner_unverified"?t.ownerUnavailable:r.error==="referral_already_used"?t.referralUsed:t.denied+refusalText(r.error,lang));return;}
   await refresh();if(selected)await loadDetail(selected);setNotice(t.success);after?.();
  }
 };
 const need=()=>{if(!detail){setNotice(t.noSelection);return false;}return true;};
 const enrol=()=>{
  setTried(true);
  if(!uuid.test(f.patient)||!uuid.test(f.pathwayId)||!uuid.test(f.clinician)||!f.start||!PACKAGES.includes(f.packageCode)||
    (f.referral&&!uuid.test(f.referral))){setNotice(t.invalid);return;}
  void run("enrol",{patientRef:f.patient,packageCode:f.packageCode,pathwayId:f.pathwayId,referralRef:f.referral||null,
   responsibleClinician:f.clinician,teamNote:f.team||null,episodeStart:f.start},()=>{setTried(false);setF(s=>({...s,patient:"",clinician:"",start:"",referral:"",team:"",pathwayId:""}));});
 };
 const assess=()=>{
  if(!need()||!detail)return;
  if(!code.test(f.kind)||f.content.trim().length<1||(f.supersedes&&!uuid.test(f.supersedes))){setNotice(t.invalid);return;}
  void run("assess/"+detail.id,{kindCode:f.kind,content:{text:f.content.trim()},supersedesId:f.supersedes||null});
 };
 const startTreatment=()=>{if(need()&&detail)void run("start/"+detail.id,{expectedVersion:detail.version});};
 const schedule=()=>{
  if(!need()||!detail)return;
  if(!f.due||!code.test(f.purpose)){setNotice(t.invalid);return;}
  void run("followup/"+detail.id,{dueOn:f.due,purposeCode:f.purpose});
 };
 const link=()=>{
  if(!need()||!detail)return;
  if(!uuid.test(f.ext)||!/^M[0-9]{2}$/.test(f.owner)||f.owner==="M17"){setNotice(t.invalid);return;}
  void run("link/"+detail.id,{linkKind:f.linkKind,ownerModule:f.owner,externalRef:f.ext});
 };
 const close=async()=>{
  if(!need()||!detail)return;
  if(!code.test(f.reasonCode)||f.outcome.trim().length<1||(f.transfer&&!uuid.test(f.transfer))){setNotice(t.invalid);return;}
  const ok=await ask({title:t.close,message:t.confirmClose,confirmLabel:t.close,tone:"danger"});
  if(!ok)return;
  void run("close/"+detail.id,{expectedVersion:detail.version,closureReasonCode:f.reasonCode,
   transferFacility:f.transfer||null,outcome:{text:f.outcome.trim()}});
 };
 const cancel=async()=>{
  if(!need()||!detail)return;
  if(!code.test(f.reasonCode)){setNotice(t.invalid);return;}
  const ok=await ask({title:t.cancel,message:t.confirmCancel,confirmLabel:t.cancel,tone:"danger"});
  if(!ok)return;
  void run("cancel/"+detail.id,{expectedVersion:detail.version,reasonCode:f.reasonCode});
 };
 const approvedPaths=(cfg?.pathways??[]).filter(p=>p.status==="APPROVED"&&p.package_code===f.packageCode);
 const activePkgs=(cfg?.packages??[]).filter(p=>p.status==="ACTIVE");
 const parsedOutcome=(s:string|null)=>{try{const x=s?JSON.parse(s):null;return x&&typeof x.text==="string"?x.text:s??"—";}catch{return s??"—";}};
 const ownerNote=(status:OwnerStatus|null)=>status==="CONFIRMED"?null:<> · {status==="WITHDRAWN"?<strong>{t.withdrawnLink}</strong>:t.legacyLink}</>;
 const selector=<label className={styles.field}>{t.select}
  <select value={selected} onChange={e=>{details.current.cancel();setDetail(null);setHist([]);setNotice("");setF(v=>({...v,kind:"",content:"",supersedes:"",due:"",purpose:"",ext:"",outcome:"",transfer:"",reasonCode:""}));setSelected(e.target.value);}}>
   <option value="">—</option>
   {rows.map(r=><option key={r.id} value={r.id}>{patientName(r.patient_ref)} · {packageName(r.package_code,lang)} · {statusLabel(r.status,lang)}</option>)}
  </select></label>;
 return <section className={styles.root} data-workstation-state={state}>
  <div className={styles.head}><div><h1 data-screen-id={screen}>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.notice}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Postes de spécialité":"Specialty workstations"}>{screens.map(s=>
   <Link key={s.id} href={screenPath(s.id)} data-screen-id={s.id} aria-current={s.id===screen?"page":undefined}><NavIcon id={s.id}/>{s[lang]}</Link>)}</nav>
  {state==="loading"&&<p role="status">{t.loading}…</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  <fieldset disabled={busy||!!pending} className={styles.commandScope}>{state==="ready"&&screen==="M17-S01"&&<div className={styles.panel}>
   <div className={styles.head}><h2>{t.work}</h2><button type="button" disabled={busy} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
   <div className={styles.grid}>
    <label className={styles.field}>{t.status}<select value={filter} onChange={e=>setFilter(e.target.value)}>
     <option value="">{t.all}</option>{STATUSES.map(x=><option key={x} value={x}>{statusLabel(x,lang)}</option>)}</select></label>
    <label className={styles.field}>{t.pkg}<select value={pkgFilter} onChange={e=>setPkgFilter(e.target.value)}>
     <option value="">{t.all}</option>{PACKAGES.map(x=><option key={x} value={x}>{packageName(x,lang)}</option>)}</select></label>
   </div>
   <label><input type="checkbox" checked={dueOnly} onChange={e=>setDueOnly(e.target.checked)}/> {t.dueOnly}</label>
   {!rows.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.select}</th><th>{t.pkg}</th><th>{t.status}</th><th>{t.patient}</th><th>{t.followups}</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id}>
     <td><Link href={screenPath("M17-S03")} onClick={e=>{setSelected(r.id);if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey)handOffEpisode(r.id);}}>{t.select} {r.id.slice(0,8)}</Link></td>
     <td>{packageName(r.package_code,lang)}</td><td>{statusLabel(r.status,lang)}</td><td>{patientName(r.patient_ref)}</td>
     <td>{r.next_followup_due??"—"}{r.followups_due>0?" ("+r.followups_due+")":""}</td></tr>)}</tbody></table></div>}
   <h3 style={{marginTop:"22px",marginBottom:"8px"}}>{lang==="fr"?"Programmes cliniques spécialisés":"Clinical specialty packages"}</h3>
   <div className={clinicalStyles.pkgDirectory}>
    {SPECIALTY_PACKAGES.map(pkg=>(
     <Link key={pkg.prefix} href={screenPath(`${pkg.prefix}-S01`)} className={clinicalStyles.pkgCard}>
      <strong>{pkg[lang]}</strong>
      <span>{lang==="fr"?"Évaluation · Traitement · Suivi":"Assessment · Treatment · Follow-up"}</span>
     </Link>
    ))}
   </div>
  </div>}
  {state==="ready"&&screen==="M17-S02"&&<div className={styles.panel}>
   <div role="tablist" aria-label={lang==="fr"?"Sections d'inscription":"Enrolment sections"} className={clinicalStyles.tabBar}>
    <button type="button" role="tab" aria-selected={s02Tab==="enrol"} className={clinicalStyles.tabBtn} onClick={()=>setS02Tab("enrol")}>{t.enrol}</button>
    <button type="button" role="tab" aria-selected={s02Tab==="config"} className={clinicalStyles.tabBtn} onClick={()=>setS02Tab("config")}>{t.config}</button>
   </div>
   {s02Tab==="enrol"&&<div role="tabpanel">
    <h2>{t.enrol}</h2>
    {!activePkgs.length&&<p role="status" className={styles.muted}>{t.noConfig}</p>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();enrol();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.patient}>
      <PatientPicker id="m17-patient" value={f.patient} onChange={set("patient")} lang={lang} label={t.patient+" *"}/>
      <FormError message={missing(!f.patient)}/>
     </FormSection>
     <FormSection legend={say("Episode","Épisode")} columns={2}>
      <Field label={t.pkg} lang={lang} required error={missing(!f.packageCode)}><select value={f.packageCode} onChange={e=>setF(s=>({...s,packageCode:e.target.value,pathwayId:""}))}>
       <option value="">—</option>{activePkgs.map(p=><option key={p.id} value={p.package_code}>{packageName(p.package_code,lang)}</option>)}</select></Field>
      <Field label={t.pathway} lang={lang} required error={missing(!f.pathwayId)} hint={f.packageCode&&!approvedPaths.length?say("No approved pathway for this package.","Aucun parcours approuvé pour ce programme."):undefined}><select value={f.pathwayId} onChange={e=>set("pathwayId")(e.target.value)}>
       <option value="">—</option>{approvedPaths.map(p=><option key={p.id} value={p.id}>{lang==="fr"?p.label_fr:p.label_en} v{p.pathway_version}</option>)}</select></Field>
      <StaffPicker id="m17-clinician" label={t.clinician} value={f.clinician} onChange={set("clinician")} lang={lang} required error={badId(f.clinician)}/>
      <Text lang={lang} label={t.start} type="date" value={f.start} onChange={set("start")} required error={missing(!f.start)}/>
      <Text lang={lang} label={t.referral} value={f.referral} onChange={set("referral")} error={badId(f.referral,true)}/>
      <Field label={t.team} lang={lang} wide><textarea rows={3} maxLength={240} value={f.team} onChange={e=>set("team")(e.target.value)}/></Field>
     </FormSection>
     <FormActions primary={t.enrol} icon={<UserPlus aria-hidden="true"/>} busy={busy}/>
    </form>
   </div>}
   {s02Tab==="config"&&<div role="tabpanel">
    <h2>{t.config}</h2>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.pkg}</th><th>{t.protocol}</th><th>{t.status}</th><th/></tr></thead>
     <tbody>{(cfg?.packages??[]).map(p=><tr key={p.id}><td>{packageName(p.package_code,lang)}</td><td>{p.protocol_ref}</td><td>{statusLabel(p.status,lang)}</td><td>
      {p.status!=="ACTIVE"&&<button type="button" disabled={busy} onClick={()=>void run("cfg-package/"+p.id+"/approve",{expectedVersion:p.version})}><Check aria-hidden="true"/>{t.approve}</button>}
      {p.status==="ACTIVE"&&<button type="button" disabled={busy} onClick={()=>{void ask({title:t.suspend,message:`${t.suspend} ${packageName(p.package_code,lang)}?`,confirmLabel:t.suspend,tone:"danger"}).then(ok=>{if(ok)void run("cfg-package/"+p.id+"/suspend",{expectedVersion:p.version});});}}><Pause aria-hidden="true"/>{t.suspend}</button>}
     </td></tr>)}</tbody></table></div>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if((!PACKAGES.includes(f.cfgPackage as (typeof PACKAGES)[number])&&!SPECIALTY_PACKAGES.some(sp=>sp.code===f.cfgPackage))||f.protocol.trim().length<3){setNotice(t.invalid);return;}void run("cfg-package",{packageCode:f.cfgPackage,protocolRef:f.protocol.trim()},()=>setF(s=>({...s,cfgPackage:"",protocol:""})));}}>
     <FormSection legend={t.proposePkg} columns={2}>
      <Field label={t.pkg} lang={lang} required><select value={f.cfgPackage} onChange={e=>set("cfgPackage")(e.target.value)}>
       <option value="">—</option>{PACKAGES.map(x=><option key={x} value={x}>{packageName(x,lang)}</option>)}</select></Field>
      <Text lang={lang} label={t.protocol} value={f.protocol} onChange={set("protocol")} required/>
     </FormSection>
     <FormActions primary={t.proposePkg} icon={<Send aria-hidden="true"/>} busy={busy}/></form>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.pathway}</th><th>{t.pkg}</th><th>{t.status}</th><th/></tr></thead>
     <tbody>{(cfg?.pathways??[]).map(p=><tr key={p.id}><td>{p.pathway_code} v{p.pathway_version}</td><td>{packageName(p.package_code,lang)}</td><td>{statusLabel(p.status,lang)}</td><td>
      {p.status==="PROPOSED"&&<button type="button" disabled={busy} onClick={()=>void run("cfg-pathway/"+p.id+"/approve",{expectedVersion:p.version})}><Check aria-hidden="true"/>{t.approve}</button>}
      {p.status==="APPROVED"&&<button type="button" disabled={busy} onClick={()=>{void ask({title:t.retire,message:`${t.retire} ${p.pathway_code} v${p.pathway_version}?`,confirmLabel:t.retire,tone:"danger"}).then(ok=>{if(ok)void run("cfg-pathway/"+p.id+"/retire",{expectedVersion:p.version});});}}><Archive aria-hidden="true"/>{t.retire}</button>}
     </td></tr>)}</tbody></table></div>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if((!PACKAGES.includes(f.pathPackage as (typeof PACKAGES)[number])&&!SPECIALTY_PACKAGES.some(sp=>sp.code===f.pathPackage))||!code.test(f.pathCode)||f.labelEn.trim().length<3||f.labelFr.trim().length<3||f.pathProtocol.trim().length<3||!(Number(f.pathVersion)>=1)){setNotice(t.invalid);return;}
     void run("cfg-pathway",{packageCode:f.pathPackage,pathwayCode:f.pathCode,pathwayVersion:Number(f.pathVersion),labelEn:f.labelEn.trim(),labelFr:f.labelFr.trim(),protocolRef:f.pathProtocol.trim()},()=>setF(s=>({...s,pathCode:"",pathVersion:"1",labelEn:"",labelFr:"",pathProtocol:""})));}}>
     <FormSection legend={t.proposePath} columns={2}>
      <Field label={t.pkg} lang={lang} required><select value={f.pathPackage} onChange={e=>set("pathPackage")(e.target.value)}>
       <option value="">—</option>{PACKAGES.map(x=><option key={x} value={x}>{packageName(x,lang)}</option>)}</select></Field>
      <Text lang={lang} label={t.protocol} value={f.pathProtocol} onChange={set("pathProtocol")} required/>
      <Text lang={lang} label={t.pathCode} value={f.pathCode} onChange={set("pathCode")} required hint={codeHint}/>
      <Text lang={lang} label={t.pathVersion} type="number" value={f.pathVersion} onChange={set("pathVersion")} required/>
      <Text lang={lang} label={t.labelEn} value={f.labelEn} onChange={set("labelEn")} required/><Text lang={lang} label={t.labelFr} value={f.labelFr} onChange={set("labelFr")} required/>
     </FormSection>
     <FormActions primary={t.proposePath} icon={<Send aria-hidden="true"/>} busy={busy}/></form>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!code.test(f.newReason)||f.reasonEn.trim().length<3||f.reasonFr.trim().length<3){setNotice(t.invalid);return;}
     void run("cfg-reason",{code:f.newReason,labelEn:f.reasonEn.trim(),labelFr:f.reasonFr.trim()},()=>setF(s=>({...s,newReason:"",reasonEn:"",reasonFr:""})));}}>
     <FormSection legend={t.addReason} columns={2}><Text lang={lang} label={t.reasonCode} value={f.newReason} onChange={set("newReason")} required hint={codeHint}/>
      <Text lang={lang} label={t.labelEn} value={f.reasonEn} onChange={set("reasonEn")} required/><Text lang={lang} label={t.labelFr} value={f.reasonFr} onChange={set("reasonFr")} required/></FormSection>
     <FormActions primary={t.addReason} icon={<Plus aria-hidden="true"/>} busy={busy}/></form>
   </div>}
  </div>}
  {state==="ready"&&(screen==="M17-S03"||screen==="M17-S04")&&<div className={styles.panel}>
   {selector}
   {!selected&&<p role="status">{t.noSelection}</p>}
   {detail&&<PatientBanner name={patientName(detail.patient_ref)} identifier={detail.patient_ref.slice(0,8)} demographics={`${packageName(detail.package_code,lang)} · ${statusLabel(detail.status,lang)} · v${detail.version}`} allergy={detailAllergy} lang={lang}/>}
   {detail&&<dl><div><dt>{t.pkg}</dt><dd>{packageName(detail.package_code,lang)}</dd></div><div><dt>{t.status}</dt><dd>{statusLabel(detail.status,lang)}</dd></div>
    <div><dt>{t.version}</dt><dd>{detail.version}</dd></div><div><dt>{t.patient}</dt><dd>{patientName(detail.patient_ref)}</dd></div>
    {detail.referral_ref&&<div><dt>{lang==="fr"?"Référence":"Referral"}</dt><dd>{detail.referral_ref.slice(0,8)}{ownerNote(detail.referral_owner_status)}</dd></div>}
    {detail.closure_reason_code&&<div><dt>{t.reason}</dt><dd>{reasonText(detail.closure_reason_code)}</dd></div>}
    {detail.outcome&&<div><dt>{t.outcomeText}</dt><dd>{parsedOutcome(detail.outcome)}</dd></div>}</dl>}
   {detail&&screen==="M17-S03"&&<>
    <h2>{t.assessments} ({detail.assessments.length})</h2>
    <ul>{detail.assessments.map(a=><li key={a.id}>{a.kind_code} · {showTime(a.recorded_at,{seconds:true})} · {parsedOutcome(a.content)}{a.supersedes_id?" ↺ "+a.supersedes_id.slice(0,8):""}</li>)}</ul>
    {["REGISTERED","ASSESSED","TREATMENT_FOLLOWUP"].includes(detail.status)&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();assess();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.record} columns={2}><Text lang={lang} label={t.kind} value={f.kind} onChange={set("kind")} required hint={codeHint}/>
      <Field label={t.supersedes} lang={lang}><select value={f.supersedes} onChange={e=>set("supersedes")(e.target.value)}>
       <option value="">{t.none}</option>{detail.assessments.map(a=><option key={a.id} value={a.id}>{a.kind_code} · {showTime(a.recorded_at,{seconds:true})}</option>)}</select></Field>
      <Field label={t.content} lang={lang} required wide><textarea rows={5} value={f.content} onChange={e=>set("content")(e.target.value)}/></Field></FormSection>
     <FormActions primary={t.record} icon={<Save aria-hidden="true"/>} busy={busy}/></form>}
    {detail.status==="ASSESSED"&&<div className={styles.actions}><button type="button" disabled={busy} onClick={startTreatment}><Play aria-hidden="true"/>{t.startTreatment}</button></div>}
    <h2>{t.followups}</h2>
    <ul>{detail.followups.map(x=><li key={x.id}>{x.due_on} · {x.purpose_code} · {statusLabel(x.status,lang)}{x.status==="SCHEDULED"&&<>{" "}
     <button type="button" disabled={busy} onClick={()=>void run("resolve/"+x.id,{result:"COMPLETED"})}><Check aria-hidden="true"/>{t.completed}</button>{" "}
     <button type="button" disabled={busy} onClick={()=>void run("resolve/"+x.id,{result:"MISSED"})}><X aria-hidden="true"/>{t.missed}</button></>}</li>)}</ul>
    {detail.status==="TREATMENT_FOLLOWUP"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();schedule();}}>
     <FormSection legend={t.schedule} columns={2}><Text lang={lang} label={t.due} type="date" value={f.due} onChange={set("due")} required/><Text lang={lang} label={t.purpose} value={f.purpose} onChange={set("purpose")} required hint={codeHint}/></FormSection>
     <FormActions primary={t.schedule} icon={<CalendarPlus aria-hidden="true"/>} busy={busy}/></form>}
    <h2>{t.links}</h2>
    <ul>{detail.orderLinks.map(o=><li key={o.id}>{LINK_KINDS[o.link_kind]?.[lang==="fr"?1:0]??o.link_kind} · {mod(o.owner_module)} · {o.external_ref.slice(0,8)}{ownerNote(o.owner_status)}</li>)}</ul>
    {!["CLOSED","CANCELLED"].includes(detail.status)&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();link();}}>
     <FormSection legend={t.link} columns={2}>
      <Field label={t.linkKind} lang={lang} required><select value={f.linkKind} onChange={e=>set("linkKind")(e.target.value)}>
       {Object.entries(LINK_KINDS).map(([k,v])=><option key={k} value={k}>{v[lang==="fr"?1:0]}</option>)}</select></Field>
      <Field label={t.ownerModule} lang={lang} required><select value={f.owner} onChange={e=>set("owner")(e.target.value)}>
       <option value="">—</option>{OWNERS.map(o=><option key={o[0]} value={o[0]}>{o[lang==="fr"?2:1]}</option>)}</select></Field>
      <Text lang={lang} label={t.extRef} value={f.ext} onChange={set("ext")} required hint={say("Copy the reference from the owning record.","Copiez la référence depuis le dossier d'origine.")}/></FormSection>
     <FormActions primary={t.link} icon={<Link2 aria-hidden="true"/>} busy={busy}/></form>}
    <h2>{t.history}</h2>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.from}</th><th>{t.to}</th><th>{t.version}</th><th>{t.reason}</th></tr></thead>
     <tbody>{hist.map(h=><tr key={h.version}><td>{statusLabel(h.from_status,lang)}</td><td>{statusLabel(h.to_status,lang)}</td><td>{h.version}</td><td>{h.reason_code?reasonText(h.reason_code):"—"}</td></tr>)}</tbody></table></div>
   </>}
   {detail&&screen==="M17-S04"&&<>
    <h2>{t.closeTitle}</h2>
    {["TREATMENT_FOLLOWUP","REGISTERED"].includes(detail.status)?<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void close();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.closeTitle} columns={2}>
      <Field label={t.closureReason} lang={lang} required hint={cfg?.closureReasons.some(r=>r.active)?undefined:say("No closure reason is configured yet.","Aucun motif de clôture n'est encore configuré.")}><select value={f.reasonCode} onChange={e=>set("reasonCode")(e.target.value)}>
       <option value="">—</option>{(cfg?.closureReasons??[]).filter(r=>r.active).map(r=><option key={r.code} value={r.code}>{lang==="fr"?r.label_fr:r.label_en}</option>)}</select></Field>
      <Text lang={lang} label={t.transfer} value={f.transfer} onChange={set("transfer")} hint={idHint}/>
      <Field label={t.outcomeText} lang={lang} required={detail.status==="TREATMENT_FOLLOWUP"} wide><textarea rows={5} value={f.outcome} onChange={e=>set("outcome")(e.target.value)}/></Field></FormSection>
     {detail.status==="TREATMENT_FOLLOWUP"?<FormActions primary={t.close} icon={<Check aria-hidden="true"/>} busy={busy}/>
      :<div className={styles.actions}><button type="button" className={actions.secondary} disabled={busy} onClick={()=>void cancel()}><Ban aria-hidden="true"/>{t.cancel}</button></div>}
    </form>:<p role="status">{statusLabel(detail.status,lang)}</p>}
   </>}
  </div>}
  </fieldset>
  {pending&&<div className={styles.notice} role="alert"><p>{lang==="fr"?"Résultat non confirmé. Vérifiez la même demande avant toute nouvelle action.":"Outcome not confirmed. Resolve the same request before another action."}</p><button type="button" disabled={busy} onClick={()=>void command.retry().then(async r=>{if(r.ok){setF(v=>({...v,content:"",outcome:"",supersedes:"",due:"",purpose:""}));setNotice(t.success);await refresh();if(selected)await loadDetail(selected);}else setNotice(t.denied+refusalText(r.error,lang));})}><RotateCw aria-hidden="true"/>{lang==="fr"?"Réessayer la même demande":"Retry the same request"}</button></div>}
  {notice&&state==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  <p className={styles.footer}>{t.footer}</p>
  {dialog}
 </section>;
}
