"use client";
import {ArrowLeft,CalendarPlus,Check,Play,RotateCw,Save,X} from "lucide-react";
import Link from "next/link";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import {api,uuid,code,type Row,type Detail,type Config} from "../../lib/specialty/client";
import {ALL_PACKAGE_SCREENS,KIND,composeRecord,refusal,type PackageScreen} from "../../lib/specialty/package-screens";
import styles from "../../app/workforce/specialties/specialties.module.css";
import clinicalStyles from "./specialty-clinical.module.css";
import {SpecialtyClinicalPanel} from "./SpecialtyClinicalPanel";
import {RequestFence} from "../../lib/specialty/request-fence";
import {refusalText,statusLabel} from "../../lib/specialty/labels";
import {useSpecialtyCommand} from "./useSpecialtyCommand";
import {Field,FormActions,FormSection} from "../dashboards/kit/Form";
import {usePatientNames} from "../../lib/app-shell/patient-names";
type Locale="en"|"fr";
const T={
 en:{language:"Language",episode:"Specialty episode",none:"No episode of this package at this facility.",loading:"Loading",signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  dark:"The specialty module is not authorized at this deployment. It stays off until the independent review reference is configured.",unavailable:"Specialty service unavailable.",offline:"This device is offline. Nothing was loaded or sent. Reconnect, then reload this page.",
  protocol:"Structured specialty helpers assist clinician documentation without enforcing built-in diagnostic thresholds. Each saved field remains clinician-authored.",
  no_package:"Refused: this package is not active at this facility. A second person must approve its protocol reference first.",no_episode:"Select an episode first.",closed:"Refused: this episode is closed.",
  treatment_not_started:"Refused: treatment has not started on this episode.",start:"Start treatment and follow-up",
  ASSESSMENT:"Save specialty assessment",TREATMENT:"Submit reviewed specialty record",FOLLOWUP:"Record specialty follow-up",
  noReview:"Independent review is not available yet: this is stored as a clinician-authored record and is not marked as reviewed.",
  empty:"Enter at least one field.",recorded:"Records on this episode",nothing:"Nothing recorded yet.",denied:"Action denied: ",success:"Server accepted the action.",
  due:"Due date",purpose:"Purpose code (upper case)",schedule:"Schedule follow-up",followups:"Scheduled follow-ups",completed:"Mark completed",missed:"Mark missed",invalid:"Check the due date and purpose code.",
  inserted:"Structured clinical summary inserted into the record form below.",
  backWorklist:"Specialty worklist",
  footer:"Not clinically accepted. Specialty protocols require independent clinical sign-off."},
 fr:{language:"Langue",episode:"Épisode de spécialité",none:"Aucun épisode de ce programme dans cet établissement.",loading:"Chargement",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  dark:"Le module de spécialité n'est pas autorisé sur ce déploiement. Il reste désactivé jusqu'à la configuration de la référence d'examen indépendant.",unavailable:"Service de spécialité indisponible.",offline:"Cet appareil est hors ligne. Rien n'a été chargé ni envoyé. Reconnectez-vous au réseau, puis rechargez cette page.",
  protocol:"Les aides structurées de spécialité facilitent la saisie clinique sans imposer de seuil diagnostique automatique. Chaque champ enregistré reste rédigé par le clinicien.",
  no_package:"Refusé : ce programme n'est pas actif dans cet établissement. Une seconde personne doit d'abord approuver sa référence de protocole.",no_episode:"Sélectionnez d'abord un épisode.",closed:"Refusé : cet épisode est clôturé.",
  treatment_not_started:"Refusé : le traitement n'a pas démarré pour cet épisode.",start:"Démarrer le traitement et le suivi",
  ASSESSMENT:"Enregistrer l'évaluation de spécialité",TREATMENT:"Soumettre le dossier de spécialité revu",FOLLOWUP:"Enregistrer le suivi de spécialité",
  noReview:"La revue indépendante n'est pas encore disponible : ce dossier est conservé comme rédigé par le clinicien et n'est pas marqué comme revu.",
  empty:"Renseignez au moins un champ.",recorded:"Dossiers de cet épisode",nothing:"Rien d'enregistré.",denied:"Action refusée : ",success:"Action acceptée par le serveur.",
  due:"Date d'échéance",purpose:"Code d'objet (majuscules)",schedule:"Planifier le suivi",followups:"Suivis planifiés",completed:"Marquer réalisé",missed:"Marquer manqué",invalid:"Vérifiez la date et le code d'objet.",
  inserted:"Résumé clinique structuré inséré dans le formulaire ci-dessous.",
  backWorklist:"Liste des spécialités",
  footer:"Non accepté cliniquement. Les protocoles de spécialité exigent une validation clinique indépendante."}
} as const;
const text=(s:string)=>{try{const x=JSON.parse(s);return typeof x?.text==="string"?x.text:s;}catch{return s;}};
export function SpecialtyPackageScreen({screen}:{screen:PackageScreen}){return <SpecialtyPackageScreenContent key={screen.id} screen={screen}/>;}
function SpecialtyPackageScreenContent({screen}:{screen:PackageScreen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=T[lang];
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"dark"|"offline"|"error">("loading");
 const [rows,setRows]=useState<Row[]>([]),[cfg,setCfg]=useState<Config|null>(null);
 const [selected,setSelected]=useState(""),[detail,setDetail]=useState<Detail|null>(null);
 const [values,setValues]=useState<Record<number,string>>({}),[due,setDue]=useState(""),[purpose,setPurpose]=useState("");
 const command=useSpecialtyCommand(),{busy,pending}=command;const [notice,setNotice]=useState("");
 const lists=useRef(new RequestFence()),details=useRef(new RequestFence());
 useEffect(()=>()=>{lists.current.cancel();details.current.cancel();},[]);
 const refresh=useCallback(async()=>{
  const request=lists.current.begin();
  const [l,c]=await Promise.all([api<Row[]>("GET","list",{query:{limit:100,package:screen.packageCode},signal:request.signal}),api<Config>("GET","config",{signal:request.signal})]);
  if(!request.current())return;
  if(l.ok&&c.ok){setRows(l.data);setCfg(c.data);setState("ready");return;}
  const bad=!l.ok?l:!c.ok?c:null;
  setState(bad?.status===401?"signin":bad?.status===403?"forbidden":bad?.status===503&&bad.error==="module_not_authorized"?"dark":bad?.status===0&&bad.error==="offline"?"offline":"error");
 },[screen.packageCode]);
 const load=useCallback(async(id:string)=>{
  const request=details.current.begin();setDetail(null);
  const d=await api<Detail>("GET","detail/"+id,{signal:request.signal});
  if(!request.current())return;
  if(!d.ok&&(d.status===401||d.status===403)){setDetail(null);setRows([]);setCfg(null);setState(d.status===401?"signin":"forbidden");return;}
  if(d.ok&&d.data.id===id&&d.data.package_code.toUpperCase()===screen.packageCode.toUpperCase())setDetail(d.data);else{setDetail(null);setNotice(t.denied+refusalText(!d.ok?d.error:"record_context_mismatch",lang));}
 },[t.denied,lang,screen.packageCode]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{if(selected&&uuid.test(selected))void load(selected);else setDetail(null);return()=>details.current.cancel();},[selected,load]);
 const post=async(route:string,body:object,after?:()=>void)=>{
  if(busy)return;setNotice("");
  {
   const r=await command.send(route,body);
   if(!r.ok){setNotice(t.denied+refusalText(r.error,lang));return;}
   setNotice(t.success);after?.();await refresh();if(selected)await load(selected);
  }
 };
 const patientName=usePatientNames(rows.map(r=>r.patient_ref));
 const active=(cfg?.packages??[]).some(p=>p.package_code.toUpperCase()===screen.packageCode.toUpperCase()&&p.status==="ACTIVE");
 const refused=refusal(screen.stage,active,detail?.status??null);
 const submit=()=>{
  if(refused||!detail)return;
  const body=composeRecord(screen.groups,values,lang);
  if(!body){setNotice(t.empty);return;}
  void post("assess/"+detail.id,{kindCode:KIND[screen.stage],content:{text:body},supersedesId:null},()=>setValues({}));
 };
 const schedule=()=>{
  if(!detail||!due||!code.test(purpose)){setNotice(t.invalid);return;}
  void post("followup/"+detail.id,{dueOn:due,purposeCode:purpose},()=>{setDue("");setPurpose("");});
 };
 const siblingStages=ALL_PACKAGE_SCREENS.filter(s=>s.packageCode===screen.packageCode);
 const insertClinicalSummary=(summary:string,targetIdx=0)=>{
  const safeIdx=Math.min(targetIdx,Math.max(0,screen.groups.length-1));
  setValues(prev=>{
   const existing=(prev[safeIdx]??"").trim();
   return {...prev,[safeIdx]:existing?`${existing}\n\n${summary}`:summary};
  });
  setNotice(t.inserted);
 };
 const records=(detail?.assessments??[]).filter(a=>a.kind_code===KIND[screen.stage]);
 return <section className={styles.root} data-workstation-state={state}>
  <div className={styles.head}><div><h1 data-screen-id={screen.id}>{screen[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <nav className={clinicalStyles.stageBar} aria-label={lang==="fr"?"Étapes de spécialité":"Specialty workflow stages"}>
   <Link href={screenPath("M17-S01")} className={clinicalStyles.stageLink}><ArrowLeft size={16} aria-hidden="true"/>{t.backWorklist}</Link>
   {siblingStages.map(st=>(
    <Link key={st.id} href={screenPath(st.id)} className={clinicalStyles.stageLink} aria-current={st.id===screen.id?"page":undefined}>
     {st.stage==="ASSESSMENT"?(lang==="fr"?"1. Évaluation":"1. Assessment"):st.stage==="TREATMENT"?(lang==="fr"?"2. Traitement":"2. Treatment"):(lang==="fr"?"3. Suivi":"3. Follow-up")}
    </Link>
   ))}
  </nav>
  <p className={styles.warning} role="note">{t.protocol}</p>
  {state==="loading"&&<p role="status">{t.loading}…</p>}
  {state==="signin"&&<p role="alert">{t.signin}</p>}
  {state==="forbidden"&&<p role="alert">{t.forbidden}</p>}
  {state==="dark"&&<p role="alert">{t.dark}</p>}
  {state==="offline"&&<p role="alert">{t.offline}</p>}
  {state==="error"&&<p role="alert">{t.unavailable}</p>}
  {state==="ready"&&<fieldset className={styles.panel} disabled={busy||!!pending}>
   {!rows.length&&<p role="status">{t.none}</p>}
   <label className={styles.field}>{t.episode}<select value={selected} onChange={e=>{details.current.cancel();setDetail(null);setValues({});setDue("");setPurpose("");setNotice("");setSelected(e.target.value);}}>
    <option value="">—</option>{rows.map(r=><option key={r.id} value={r.id}>{patientName(r.patient_ref)} · {statusLabel(r.status,lang)}{r.followups_due>0?" · "+t.followups+": "+r.followups_due:""}</option>)}</select></label>
   {refused&&<p role="alert">{t[refused]}</p>}
   {detail?.status==="ASSESSED"&&screen.stage!=="ASSESSMENT"&&active&&<div className={styles.actions}>
    <button type="button" disabled={busy} onClick={()=>void post("start/"+detail.id,{expectedVersion:detail.version})}><Play aria-hidden="true"/>{t.start}</button></div>}
   <SpecialtyClinicalPanel packageCode={screen.packageCode} stage={screen.stage} lang={lang} disabled={!!refused} onInsertSummary={insertClinicalSummary}/>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();submit();}}>
    <FormSection legend={screen[lang]} columns={2}>{screen.groups.map((x,i)=><Field key={x.en} label={x[lang]} lang={lang}>
     <textarea rows={3} disabled={!!refused} value={values[i]??""} onChange={e=>setValues(v=>({...v,[i]:e.target.value}))}/></Field>)}</FormSection>
    {screen.stage==="TREATMENT"&&<p className={styles.muted} role="note">{t.noReview}</p>}
    <FormActions primary={t[screen.stage]} icon={<Save aria-hidden="true"/>} busy={busy} disabled={!!refused}/>
   </form>
   {detail&&screen.stage==="FOLLOWUP"&&<>
    <h2>{t.followups}</h2>
    <ul>{detail.followups.map(x=><li key={x.id}>{x.due_on} · {x.purpose_code} · {statusLabel(x.status,lang)}{x.status==="SCHEDULED"&&<>{" "}
     <button type="button" disabled={busy} onClick={()=>void post("resolve/"+x.id,{result:"COMPLETED"})}><Check aria-hidden="true"/>{t.completed}</button>{" "}
     <button type="button" disabled={busy} onClick={()=>void post("resolve/"+x.id,{result:"MISSED"})}><X aria-hidden="true"/>{t.missed}</button></>}</li>)}</ul>
    {!refused&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();schedule();}}><FormSection legend={t.schedule} columns={2}>
     <Field label={t.due} lang={lang} required><input type="date" value={due} onChange={e=>setDue(e.target.value)}/></Field>
     <Field label={t.purpose} lang={lang} required><input value={purpose} spellCheck={false} autoComplete="off" onChange={e=>setPurpose(e.target.value)}/></Field></FormSection>
     <FormActions primary={t.schedule} icon={<CalendarPlus aria-hidden="true"/>} busy={busy}/></form>}
   </>}
   {detail&&<><h2>{t.recorded}</h2>{!records.length?<p role="status">{t.nothing}</p>:
    <ul>{records.map(a=><li key={a.id}><small>{showTime(a.recorded_at,{seconds:true})}</small><pre style={{whiteSpace:"pre-wrap",margin:0}}>{text(a.content)}</pre></li>)}</ul>}</>}
  </fieldset>}
  {pending&&<div className={styles.notice} role="alert"><p>{lang==="fr"?"Résultat non confirmé. Vérifiez la même demande avant toute nouvelle action.":"Outcome not confirmed. Resolve the same request before another action."}</p><button type="button" disabled={busy} onClick={()=>void command.retry().then(async r=>{if(r.ok){setValues({});setDue("");setPurpose("");setNotice(t.success);await refresh();if(selected)await load(selected);}else setNotice(t.denied+refusalText(r.error,lang));})}><RotateCw aria-hidden="true"/>{lang==="fr"?"Réessayer la même demande":"Retry the same request"}</button></div>}
  {notice&&state==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  <p className={styles.footer}>{t.footer}</p>
 </section>;
}
