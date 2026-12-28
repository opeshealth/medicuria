"use client";
/** Screen of one specialty clinic: its episodes and the stage chosen. */
import {refusedWith} from "../../lib/clinical/server-message";
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {CalendarPlus,Check,Play,RotateCw,Save,X} from "lucide-react";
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
import {SessionPaidFirst} from "./SessionPaidFirst";
import {TypedFieldsGate} from "./TypedSpecialtyFields";
import {RequestFence} from "../../lib/specialty/request-fence";
import {refusalText,statusLabel} from "../../lib/specialty/labels";
import {useSpecialtyCommand} from "./useSpecialtyCommand";
import {Field,FormActions,FormSection} from "../dashboards/kit/Form";
import {PatientBanner,StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {recordNumber} from "../../lib/registry/patient-search";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {handOffEpisode,takeEpisode} from "../../lib/specialty/task-context";
type Locale="en"|"fr";
const T={
 en:{language:"Language",episode:"Specialty episode",none:"No patient is enrolled in this programme yet.",loading:"Loading…",signin:"Sign in to continue.",signinLink:"Sign in",forbidden:"You do not have access to these records. Ask your administrator.",
  dark:"Specialty clinics are not switched on at this hospital. Ask your administrator.",unavailable:"The episodes could not be loaded. Nothing was changed.",tryAgain:"Try again",nameMissing:"Name not available",offline:"This device is offline. Nothing was loaded or sent. Reconnect, then reload this page.",
  no_package:"This programme is not active at this hospital yet. Ask your administrator.",no_episode:"Choose an episode to continue.",closed:"This episode is closed. Nothing more can be recorded on it.",
  treatment_not_started:"Treatment has not started on this episode. Start it first.",start:"Start treatment and follow-up",
  ASSESSMENT:"Save specialty assessment",TREATMENT:"Save specialty treatment record",FOLLOWUP:"Record specialty follow-up",
  noReview:"Independent review is not available yet: this is stored as a clinician-authored record and is not marked as reviewed.",
  empty:"Enter at least one field.",recorded:"Records on this episode",nothing:"Nothing recorded yet.",denied:"Not saved: ",success:"Saved.",
  due:"Due date",purpose:"Purpose",schedule:"Schedule follow-up",followups:"Scheduled follow-ups",completed:"Mark completed",missed:"Mark missed",invalid:"Enter the due date and the purpose.",
  inserted:"The summary was added to the form below.",stages:"Steps of this programme",step1:"1. Assessment",step2:"2. Treatment",step3:"3. Follow-up"},
 fr:{language:"Langue",episode:"Épisode de spécialité",none:"Aucun patient n’est encore inscrit à ce programme.",loading:"Chargement…",signin:"Connectez-vous pour continuer.",signinLink:"Se connecter",forbidden:"Vous n’avez pas accès à ces dossiers. Adressez-vous à votre administrateur.",
  dark:"Les consultations de spécialité ne sont pas activées dans cet hôpital. Adressez-vous à votre administrateur.",unavailable:"Les épisodes n’ont pas pu être chargés. Rien n’a été modifié.",tryAgain:"Réessayer",nameMissing:"Nom non disponible",offline:"Cet appareil est hors ligne. Rien n'a été chargé ni envoyé. Reconnectez-vous au réseau, puis rechargez cette page.",
  no_package:"Ce programme n’est pas encore actif dans cet hôpital. Adressez-vous à votre administrateur.",no_episode:"Choisissez un épisode pour continuer.",closed:"Cet épisode est clôturé. Plus rien ne peut y être enregistré.",
  treatment_not_started:"Le traitement n’a pas démarré pour cet épisode. Démarrez-le d’abord.",start:"Démarrer le traitement et le suivi",
  ASSESSMENT:"Enregistrer l'évaluation de spécialité",TREATMENT:"Enregistrer le dossier de traitement de spécialité",FOLLOWUP:"Enregistrer le suivi de spécialité",
  noReview:"La revue indépendante n'est pas encore disponible : ce dossier est conservé comme rédigé par le clinicien et n'est pas marqué comme revu.",
  empty:"Renseignez au moins un champ.",recorded:"Dossiers de cet épisode",nothing:"Rien d'enregistré.",denied:"Non enregistré : ",success:"Enregistré.",
  due:"Date d'échéance",purpose:"Objet",schedule:"Planifier le suivi",followups:"Suivis planifiés",completed:"Marquer réalisé",missed:"Marquer manqué",invalid:"Saisissez la date d’échéance et l’objet.",
  inserted:"Le résumé a été ajouté au formulaire ci-dessous.",stages:"Étapes de ce programme",step1:"1. Évaluation",step2:"2. Traitement",step3:"3. Suivi"}
} as const;
const secondary="button button-secondary";
/** What the clinician typed, kept as a code: "Wound check" is stored as WOUND_CHECK and shown back as words. */
const toCode=(value:string)=>value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");
const words=(value:string)=>{const w=value.replace(/_+/g," ").toLowerCase();return w.charAt(0).toUpperCase()+w.slice(1);};
const text=(s:string)=>{try{const x=JSON.parse(s);return typeof x?.text==="string"?x.text:s;}catch{return s;}};
export function SpecialtyPackageScreen({screen}:{screen:PackageScreen}){return <SpecialtyPackageScreenContent key={screen.id} screen={screen}/>;}
/**
 * One stage of a specialty. When it is unclear whether the last action was saved, nothing else can be sent until that same action has been repeated.
 */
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
 const refresh=useCallback(async(quiet?:boolean)=>{
  const request=lists.current.begin();
  const [l,c]=await Promise.all([api<Row[]>("GET","list",{query:{limit:100,package:screen.packageCode},signal:request.signal}),api<Config>("GET","config",{signal:request.signal})]);
  if(!request.current())return;
  if(l.ok&&c.ok){setRows(l.data);setCfg(c.data);setState("ready");return;}
  const bad=!l.ok?l:!c.ok?c:null;
  // A background refresh that fails for a passing reason keeps the screen as it is; the next one tries again.
  if(quiet===true&&bad?.status!==401&&bad?.status!==403)return;
  setState(bad?.status===401?stayOpen("ready","signin"):bad?.status===403?"forbidden":bad?.status===503&&bad.error==="module_not_authorized"?"dark":bad?.status===0&&bad.error==="offline"?"offline":"error");
 },[screen.packageCode]);
 const load=useCallback(async(id:string)=>{
  const request=details.current.begin();setDetail(now=>now?.id===id?now:null);
  const d=await api<Detail>("GET","detail/"+id,{signal:request.signal});
  if(!request.current())return;
  if(!d.ok&&d.status===401){setState(stayOpen("ready","signin"));return;}
  if(!d.ok&&d.status===403){setDetail(null);setRows([]);setCfg(null);setState("forbidden");return;}
  if(d.ok&&d.data.id===id&&d.data.package_code.toUpperCase()===screen.packageCode.toUpperCase())setDetail(d.data);else{setDetail(null);setNotice(t.denied+refusalText(!d.ok?d.error:"record_context_mismatch",lang));}
 },[t.denied,lang,screen.packageCode]);
 useEffect(()=>{void refresh();},[refresh]);
 useAutoRefresh(()=>{if(!busy&&!pending)void refresh(true);},state==="ready");
 // The episode opened on one step of the programme stays open on the next step.
 useEffect(()=>{const id=takeEpisode();if(id)setSelected(id);},[]);
 useEffect(()=>{if(selected&&uuid.test(selected))void load(selected);else setDetail(null);return()=>details.current.cancel();},[selected,load]);
 const post=async(route:string,body:object,after?:()=>void)=>{
  if(busy)return;setNotice("");
  {
   const r=await command.send(route,body);
   if(!r.ok){setNotice(refusedWith(t.denied,r.error,refusalText(r.error,lang)));return r;}
   setNotice(t.success);after?.();await refresh();if(selected)await load(selected);return r;
  }
 };
 const identities=usePatientIdentities(rows.map(r=>r.patient_ref));
 const patientName=(ref:string)=>identities[ref]?.name?patientLabel(identities[ref],lang):t.nameMissing;
 const allergy=usePatientAllergyStatus(detail?.patient_ref??null,lang);
 const active=(cfg?.packages??[]).some(p=>p.package_code.toUpperCase()===screen.packageCode.toUpperCase()&&p.status==="ACTIVE");
 const refused=refusal(screen.stage,active,detail?.status??null);
 const submit=()=>{
  if(refused||!detail)return;
  const body=composeRecord(screen.groups,values,lang);
  if(!body){setNotice(t.empty);return;}
  void post("assess/"+detail.id,{kindCode:KIND[screen.stage],content:{text:body},supersedesId:null},()=>setValues({}));
 };
 const schedule=()=>{
  const purposeCode=toCode(purpose);
  if(!detail||!due||!code.test(purposeCode)){setNotice(t.invalid);return;}
  void post("followup/"+detail.id,{dueOn:due,purposeCode},()=>{setDue("");setPurpose("");});
 };
 // The drawing's specialty tabs that have an installed package here (2-doctor.html YSP): Heart, Diabetes and hormones, Cancer.
 const drawnTabs=([["CARDIOLOGY","Heart","Cœur"],["ENDOCRINOLOGY_CHRONIC","Diabetes and hormones","Diabète et hormones"],["ONCOLOGY","Cancer","Cancer"]] as const)
  .map(([c,en,fr])=>({c,label:lang==="fr"?fr:en,to:ALL_PACKAGE_SCREENS.find(s=>s.packageCode===c&&s.stage==="ASSESSMENT")})).filter(x=>x.to);
 // Heart fields as drawn. The specialty service keeps free text only (no typed definition served yet): shown, not connected.
 const HEART:[string,string,string[]][]=[["Breathlessness (NYHA class)","Essoufflement (classe NYHA)",["I","II","III","IV"]],["Ankle swelling","Œdème des chevilles",lang==="fr"?["Non","Oui"]:["No","Yes"]],
  ["Heart sounds","Bruits du cœur",[]],["ECG finding","Résultat de l’ECG",[]],["Ejection fraction %","Fraction d’éjection %",[]]];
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
  <div className={styles.head}><div>{screen.stage==="ASSESSMENT"?<><h1 data-screen-id={screen.id}>{lang==="fr"?"Évaluation spécialisée":"Specialty assessment"}</h1><h2>{screen[lang]}</h2></>:<h1 data-screen-id={screen.id}>{screen[lang]}</h1>}</div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <nav className={clinicalStyles.stageBar} aria-label={t.stages}>
   {siblingStages.map(st=><Link key={st.id} href={screenPath(st.id)} className={clinicalStyles.stageLink} aria-current={st.id===screen.id?"page":undefined}
    onClick={e=>{if(selected&&st.id!==screen.id&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey)handOffEpisode(selected);}}>
    {st.stage==="ASSESSMENT"?t.step1:st.stage==="TREATMENT"?t.step2:t.step3}</Link>)}
  </nav>
  {screen.stage==="ASSESSMENT"&&drawnTabs.length>0&&<nav className={clinicalStyles.stageBar} aria-label={lang==="fr"?"Spécialités":"Specialties"}>
   {drawnTabs.map(x=><Link key={x.c} href={screenPath(x.to!.id)} className={clinicalStyles.stageLink} aria-current={x.c===screen.packageCode?"page":undefined}>{x.label}</Link>)}</nav>}
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signin} action={<a href="/login">{t.signinLink}</a>}/>}
  {state==="forbidden"&&<StateMessage kind="denied" message={t.forbidden}/>}
  {state==="dark"&&<StateMessage kind="unavailable" message={t.dark}/>}
  {state==="offline"&&<StateMessage kind="unavailable" message={t.offline} onRetry={()=>{setState("loading");void refresh();}} retryLabel={t.tryAgain}/>}
  {state==="error"&&<StateMessage kind="unavailable" message={t.unavailable} onRetry={()=>{setState("loading");void refresh();}} retryLabel={t.tryAgain}/>}
  {state==="ready"&&<fieldset className={styles.panel} disabled={busy||!!pending}>
   {!rows.length&&<StateMessage kind="empty" message={t.none}/>}
   <Field label={t.episode} lang={lang}><select value={selected} onChange={e=>{details.current.cancel();setDetail(null);setValues({});setDue("");setPurpose("");setNotice("");setSelected(e.target.value);}}>
    <option value="">—</option>{rows.map(r=><option key={r.id} value={r.id}>{patientName(r.patient_ref)} · {statusLabel(r.status,lang)}{r.followups_due>0?" · "+t.followups+": "+r.followups_due:""}</option>)}</select></Field>
   {detail&&<PatientBanner name={patientName(detail.patient_ref)} identifier={recordNumber(detail.patient_ref)} demographics={statusLabel(detail.status,lang)} allergy={allergy} lang={lang}/>}
   {detail&&active&&!["CLOSED","CANCELLED"].includes(detail.status)&&<SessionPaidFirst key={detail.id} episode={detail.id} version={detail.version+":"+detail.assessments.length} lang={lang} busy={busy||!!pending} send={post}/>}
   {refused&&<p role="alert">{t[refused]}</p>}
   {detail?.status==="ASSESSED"&&screen.stage!=="ASSESSMENT"&&active&&<div className={styles.actions}>
    <button type="button" disabled={busy} onClick={()=>void post("start/"+detail.id,{expectedVersion:detail.version})}><Play aria-hidden="true"/>{t.start}</button></div>}
   {/* Typed fields appear only from a commissioned definition served by the specialty service; none is served yet. */}
   <TypedFieldsGate definition={null} answers={{}} language={lang} disabled onChange={()=>undefined}/>
   <SpecialtyClinicalPanel packageCode={screen.packageCode} stage={screen.stage} lang={lang} disabled={!!refused} onInsertSummary={insertClinicalSummary}/>
   {screen.packageCode==="CARDIOLOGY"&&screen.stage==="ASSESSMENT"&&<FormSection legend={lang==="fr"?"Évaluation cardiaque":"Heart assessment"} columns={2}>
    {HEART.map(([en,fr,o])=><Field key={en} label={lang==="fr"?fr:en} lang={lang} hint={lang==="fr"?"Non connecté : le service de spécialité n’a pas encore ce champ":"Not connected: the specialty service has no field for this yet"}>
     {o.length?<select disabled><option></option>{o.map(v=><option key={v}>{v}</option>)}</select>:en==="ECG finding"?<textarea rows={2} disabled/>:<input disabled inputMode={en.endsWith("%")?"decimal":undefined}/>}</Field>)}</FormSection>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();submit();}}>
    <FormSection legend={screen[lang]} columns={2}>{screen.groups.map((x,i)=><Field key={x.en} label={x[lang]} lang={lang}>
     <textarea rows={3} disabled={!!refused} value={values[i]??""} onChange={e=>setValues(v=>({...v,[i]:e.target.value}))}/></Field>)}</FormSection>
    {screen.stage==="TREATMENT"&&<p className={styles.muted} role="note">{t.noReview}</p>}
    <FormActions primary={t[screen.stage]} icon={<Save aria-hidden="true"/>} busy={busy} disabled={!!refused}/>
   </form>
   {detail&&screen.stage==="FOLLOWUP"&&<>
    <h2>{t.followups}</h2>
    <ul>{detail.followups.map(x=><li key={x.id}>{x.due_on} · {words(x.purpose_code)} · {statusLabel(x.status,lang)}{x.status==="SCHEDULED"&&<>{" "}
     <button type="button" className={secondary} disabled={busy} onClick={()=>void post("resolve/"+x.id,{result:"COMPLETED"})}><Check aria-hidden="true"/>{t.completed}</button>{" "}
     <button type="button" className={secondary} disabled={busy} onClick={()=>void post("resolve/"+x.id,{result:"MISSED"})}><X aria-hidden="true"/>{t.missed}</button></>}</li>)}</ul>
    {!refused&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();schedule();}}><FormSection legend={t.schedule} columns={2}>
     <Field label={t.due} lang={lang} required><DateInput type="date" value={due} onChange={e=>setDue(e.target.value)}/></Field>
     <Field label={t.purpose} lang={lang} required><input value={purpose} spellCheck={false} autoComplete="off" onChange={e=>setPurpose(e.target.value)}/></Field></FormSection>
     <FormActions primary={t.schedule} icon={<CalendarPlus aria-hidden="true"/>} busy={busy} primaryClassName={secondary}/></form>}
   </>}
   {detail&&<><h2>{t.recorded}</h2>{!records.length?<StateMessage kind="empty" message={t.nothing}/>:
    <ul>{records.map(a=><li key={a.id}><small>{showTime(a.recorded_at)}</small><p className={clinicalStyles.recordText}>{text(a.content)}</p></li>)}</ul>}</>}
  </fieldset>}
  {pending&&<div className={styles.notice} role="alert"><p>{lang==="fr"?"Nous ne savons pas si la dernière action a été enregistrée. Réessayez-la avant toute autre action.":"We could not tell whether your last action was saved. Retry it before doing anything else."}</p><button type="button" className={secondary} disabled={busy} onClick={()=>void command.retry().then(async r=>{if(r.ok){setValues({});setDue("");setPurpose("");setNotice(t.success);await refresh();if(selected)await load(selected);}else setNotice(refusedWith(t.denied,r.error,refusalText(r.error,lang)));})}><RotateCw aria-hidden="true"/>{lang==="fr"?"Réessayer la même demande":"Retry the same request"}</button></div>}
  {notice&&state==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
 </section>;
}
