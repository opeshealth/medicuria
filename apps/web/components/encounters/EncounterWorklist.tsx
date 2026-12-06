"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {PatientPicker} from "../shared-pickers/pickers";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {bff,csrfHeader,uuid} from "../../lib/clinical-bff";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import workspace from "./encounter-workspace.module.css";
import {ArrowRight,ChevronDown,Plus,RefreshCw,Stethoscope} from "lucide-react";
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+workspace.root};
import {setEncounterContext,isEncounterNavigation} from "./encounter-context";
import act from "../shared-pickers/actions.module.css";
import {FormActions} from "../dashboards/kit/Form";

/** M04-S01. Lists the encounter worklist index through the beds BFF and provisions an encounter through its BFF route. Scope comes only from the staff session. */
type Locale="en"|"fr";
type Item={patientId:string;encounterId:string;stage:string;revision:number;startedAt:string|null;updatedAt:string};
type Page={items:Item[];nextAfter:string|null};
type View="loading"|"ready"|"signin"|"forbidden"|"error";
type Provision="idle"|"saving"|"done"|"signin"|"denied"|"conflict"|"invalid"|"unavailable";
const STAGES=["PLANNED","ACTIVE","DISCHARGE_PLANNED","DISCHARGED"] as const;
const dict={
 en:{title:"Encounter worklist",language:"Language",refresh:"Refresh",loading:"Loading",status:"Status",all:"All loaded rows",filter:"Status filter (loaded rows)",patient:"Patient",start:"Start time",updated:"Updated",
  open:"Open encounter",more:"Load more",empty:"No encounter in your care scope.",signin:"Hospital sign-in required.",forbidden:"Your role cannot view the encounter worklist.",unavailable:"Encounter worklist unavailable.",
  note:"This list shows patient, status and times. Type, department and clinician are not available on this list.",
  provisionTitle:"New encounter",provision:"Create encounter",needPatient:"Choose a patient to create an encounter.",
  idle:"No encounter provisioned yet.",saving:"Submitting",done:"Encounter created. It is listed below.",denied:"Not found, or your role is not permitted to provision encounters.",conflict:"This encounter already exists. Nothing was changed.",invalid:"Check the entered values.",failed:"The encounter outcome could not be confirmed. Keep the patient selected and retry or review the worklist.",
  PLANNED:"Planned",ACTIVE:"Active",DISCHARGE_PLANNED:"Discharge planned",DISCHARGED:"Discharged",notCertified:"Encounter details are shown as recorded at your hospital."},
 fr:{title:"Liste de travail des consultations",language:"Langue",refresh:"Actualiser",loading:"Chargement",status:"Statut",all:"Toutes les lignes chargées",filter:"Filtre de statut (lignes chargées)",patient:"Patient",start:"Heure de début",updated:"Mise à jour",
  open:"Ouvrir la consultation",more:"Charger plus",empty:"Aucune consultation dans votre périmètre de soins.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas de voir la liste de travail des consultations.",unavailable:"Liste de travail des consultations indisponible.",
  note:"Cette liste indique le patient, le statut et les heures. Le type, le service et le clinicien n'y figurent pas.",
  provisionTitle:"Nouvelle consultation",provision:"Créer la consultation",needPatient:"Choisissez un patient pour créer une consultation.",
  idle:"Aucune consultation provisionnée pour le moment.",saving:"Envoi",done:"Consultation créée. Elle figure dans la liste ci-dessous.",denied:"Introuvable, ou votre rôle ne permet pas de provisionner des consultations.",conflict:"Cette consultation existe déjà. Rien n'a été modifié.",invalid:"Vérifiez les valeurs saisies.",failed:"Le résultat ne peut pas être confirmé. Conservez le patient sélectionné et réessayez ou consultez la liste.",
  PLANNED:"Planifiée",ACTIVE:"Active",DISCHARGE_PLANNED:"Sortie planifiée",DISCHARGED:"Sortie",notCertified:"Les détails de la consultation sont affichés tels qu'enregistrés dans votre établissement."}
} as const;
const time=(v:string|null)=>v?showTime(v):"—";

export function EncounterWorklist(){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage(),t=dict[lang];
 const [items,setItems]=useState<Item[]>([]),[next,setNext]=useState<string|null>(null),[view,setView]=useState<View>("loading"),[filter,setFilter]=useState("");
 const [patient,setPatient]=useState(""),[provision,setProvision]=useState<Provision>("idle"),[created,setCreated]=useState("");
 const pending=useRef(false),sequence=useRef(0),retry=useRef<{patient:string;encounter:string}|null>(null);
 const load=useCallback(async(after?:string)=>{
  const request=++sequence.current;
  const r=await bff<Page>("beds","GET",after?"encounter-worklist/"+after:"encounter-worklist");
  if(request!==sequence.current)return;
  if(r.ok&&r.data&&Array.isArray(r.data.items)&&r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId)&&Number.isSafeInteger(x.revision))){setItems(p=>after?[...p,...r.data.items.filter(x=>!p.some(y=>y.encounterId===x.encounterId))]:r.data.items);setNext(r.data.nextAfter);setView("ready");return;}
  if(!after)setItems([]);
  setNext(null);setView(r.status===401?"signin":r.status===403?"forbidden":"error");
 },[]);
 useEffect(()=>{void load();return()=>{sequence.current++;};},[load]);
 useEffect(()=>{const block=(event:MouseEvent)=>{if(pending.current&&(event.target as Element)?.closest?.("a[href]")){event.preventDefault();event.stopPropagation();}};document.addEventListener("click",block,true);return()=>document.removeEventListener("click",block,true);},[]);
 // Only a first page refreshes by itself: replacing the list would drop pages loaded with "Load more".
 useAutoRefresh(()=>load(),view==="ready"&&items.length<=25&&provision!=="saving");
 const patientName=usePatientNames(items.map(x=>x.patientId));
 const valid=uuid.test(patient);
 const submit=async()=>{
  if(!valid||pending.current)return;
  const chosenPatient=patient.toLowerCase();
  if(retry.current?.patient!==chosenPatient)retry.current={patient:chosenPatient,encounter:crypto.randomUUID()};
  const encounter=retry.current.encounter;pending.current=true;
  setProvision("saving");setCreated("");
  try{
   const r=await fetch("/api/clinical/longitudinal/"+patient.toLowerCase()+"/"+encounter+"/provision",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json",...csrfHeader()}});
   if(r.status===200){const receipt=await r.json();if(receipt?.provisioned!==true||receipt.patientId!==chosenPatient||receipt.encounterId!==encounter){setProvision("unavailable");return;}setCreated(encounter);setProvision("done");await load();return;}
   setProvision(r.status===401?"signin":r.status===403||r.status===404?"denied":r.status===409?"conflict":r.status===400?"invalid":"unavailable");
  }catch{setProvision("unavailable");}finally{pending.current=false;}
 };
 const rows=filter?items.filter(x=>x.stage===filter):items;
 const message=provision==="idle"?t.idle:provision==="saving"?t.saving:provision==="done"?t.done:provision==="signin"?t.signin:provision==="denied"?t.denied:provision==="conflict"?t.conflict:provision==="invalid"?t.invalid:t.failed;
 return <section className={styles.root} lang={lang} data-real-screen-id="M04-S01">
  <div className={styles.head}><div><p className={workspace.context}><Stethoscope size={24} aria-hidden="true"/>{lang==="fr"?"Consultations":"Encounter care"}</p><h1>{t.title}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.note}</p>
  <div className={styles.panel}><h2>{t.provisionTitle}</h2>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
    <fieldset disabled={provision==="saving"}><PatientPicker id="wl-patient" aria-describedby="wl-need" lang={lang} value={patient} onChange={id=>{if(pending.current)return;retry.current=null;setPatient(id);setCreated("");setProvision("idle");}}/></fieldset>
    {!valid&&<p id="wl-need" className="form-note">{t.needPatient}</p>}
    <FormActions primary={t.provision} icon={<Plus className={workspace.icon} size={20} aria-hidden="true"/>} busy={provision==="saving"} disabled={!valid||provision==="done"}/>
   </form>
   <div role="status" aria-live="polite" data-provision-status={provision}>{message}{created&&<span data-provisioned-encounter={created}/>}</div>
  </div>
  <div className={styles.panel}>
   <div className={styles.head}><h2>{t.title}</h2><button className={act.secondary} type="button" onClick={()=>void load()}><RefreshCw className={workspace.icon} size={20} aria-hidden="true"/>{t.refresh}</button></div>
   <label className={styles.field} htmlFor="wl-stage">{t.filter}<select id="wl-stage" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{t.all}</option>{STAGES.map(s=><option key={s} value={s}>{t[s]}</option>)}</select></label>
   <div aria-live="polite" data-worklist-status={view}>
    {view==="loading"&&<p role="status">{t.loading}</p>}
    {view==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
    {view==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
    {view==="error"&&<div role="alert"><RefusalState kind="unreachable"/></div>}
    {view==="ready"&&!rows.length&&<p role="status">{t.empty}</p>}
   </div>
   {view==="ready"&&rows.length>0&&<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.patient}</th><th>{t.status}</th><th>{t.start}</th><th>{t.updated}</th><th>{t.open}</th></tr></thead>
    <tbody>{rows.map(x=><tr key={x.encounterId} data-worklist-encounter={x.encounterId}><td data-patient={x.patientId}>{patientName(x.patientId)}</td><td>{STAGES.includes(x.stage as typeof STAGES[number])?t[x.stage as typeof STAGES[number]]:stateLabel(x.stage,lang)}</td><td>{time(x.startedAt)}</td><td>{time(x.updatedAt)}</td>
     <td><Link href={screenPath("M04-S02")} onClick={event=>{if(isEncounterNavigation(event))setEncounterContext({patient:x.patientId,encounter:x.encounterId});}}>{t.open}<ArrowRight size={20} aria-hidden="true"/></Link></td></tr>)}</tbody></table></div>}
   {next&&<div className={styles.actions}><button className={act.secondary} type="button" onClick={()=>void load(next)}><ChevronDown className={workspace.icon} size={20} aria-hidden="true"/>{t.more}</button></div>}
  </div>
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}
