"use client";
/** List of the visits in this person's care. */
import {uuidV4} from "../../lib/uuid";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ChevronDown,FolderOpen,Plus,RefreshCw} from "lucide-react";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {joinFirstPage} from "../../lib/app-shell/first-page.mjs";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {bff,csrfHeader,uuid} from "../../lib/clinical-bff";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {PatientPicker} from "../shared-pickers/pickers";
import {Badge,FormActions,StateMessage,TabList,type TabItem} from "../dashboards/kit";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import act from "../shared-pickers/actions.module.css";
import {setEncounterContext,isEncounterNavigation} from "./encounter-context";
import {DetailPanel} from "../ui/DetailPanel";
import workspace from "./encounter-workspace.module.css";
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+workspace.root};

/** The visits in the user's care. The list loads when the screen opens and refreshes itself; opening a row carries the patient and the visit to the consultation workspace. */
type Locale="en"|"fr";
type Item={patientId:string;encounterId:string;stage:string;revision:number;startedAt:string|null;updatedAt:string;admissionAwaitingApproval?:boolean;transferAwaitingAcceptance?:boolean};
type Page={items:Item[];nextAfter:string|null};
type View="loading"|"ready"|"signin"|"forbidden"|"error";
type Provision="idle"|"saving"|"done"|"signin"|"denied"|"conflict"|"invalid"|"unavailable";
/** In working order: visits in progress first, then those about to leave, those not yet started, and finished ones last. */
const STAGES=["ACTIVE","DISCHARGE_PLANNED","PLANNED","DISCHARGED"] as const;
type Stage=typeof STAGES[number];
type Awaiting="AWAIT_ADMISSION"|"AWAIT_TRANSFER";
type Filter="ALL"|Stage|Awaiting;
const dict={
 en:{language:"Language",refresh:"Refresh",loading:"Loading the visits.",status:"Status",all:"All",tabs:"Visits by status",patient:"Patient",start:"Started",updated:"Last change",
  open:"Open",more:"Show more visits",empty:"No visit is waiting for you.",emptyFilter:"No visit with this status.",unavailable:"The visits could not be loaded.",retry:"Try again",
  provisionTitle:"Open a new visit",newVisit:"New visit",provision:"Open the visit",needPatient:"Choose a patient to open a visit.",
  saving:"Opening the visit.",done:"Visit opened. It is in the list.",signin:"Your session has ended. Sign in again to continue.",denied:"Your role cannot open a visit. Ask reception or the ward.",conflict:"This visit already exists. Nothing was changed.",invalid:"Check what you entered.",failed:"The result could not be confirmed. Keep the patient selected, then try again or check the list.",
  PLANNED:"Not started",ACTIVE:"In progress",DISCHARGE_PLANNED:"Discharge planned",DISCHARGED:"Discharged",
  AWAIT_ADMISSION:"Admissions awaiting approval",AWAIT_TRANSFER:"Transfers awaiting acceptance",awaitAdmissionEmpty:"No admission is awaiting approval.",awaitTransferEmpty:"No transfer is awaiting acceptance.",
  awaitNote:"Approve the admission or accept the transfer here. If your hospital asks for a second person, the requester cannot do it. Visits whose request was made before this list existed appear after their next change.",review:"Review",awaitUnavailable:"This list could not be loaded. This does not mean nothing is waiting."},
 fr:{language:"Langue",refresh:"Actualiser",loading:"Chargement des consultations.",status:"Statut",all:"Toutes",tabs:"Consultations par statut",patient:"Patient",start:"Début",updated:"Dernier changement",
  open:"Ouvrir",more:"Afficher plus de consultations",empty:"Aucune consultation ne vous attend.",emptyFilter:"Aucune consultation avec ce statut.",unavailable:"Les consultations n’ont pas pu être chargées.",retry:"Réessayer",
  provisionTitle:"Ouvrir une nouvelle consultation",newVisit:"Nouvelle consultation",provision:"Ouvrir la consultation",needPatient:"Choisissez un patient pour ouvrir une consultation.",
  saving:"Ouverture de la consultation.",done:"Consultation ouverte. Elle figure dans la liste.",signin:"Votre session est terminée. Reconnectez-vous pour continuer.",denied:"Votre rôle ne permet pas d’ouvrir une consultation. Adressez-vous à l’accueil ou au service.",conflict:"Cette consultation existe déjà. Rien n’a été modifié.",invalid:"Vérifiez votre saisie.",failed:"Le résultat n’a pas pu être confirmé. Gardez le patient sélectionné, puis réessayez ou vérifiez la liste.",
  PLANNED:"Non commencée",ACTIVE:"En cours",DISCHARGE_PLANNED:"Sortie planifiée",DISCHARGED:"Sortie",
  AWAIT_ADMISSION:"Admissions en attente d’approbation",AWAIT_TRANSFER:"Transferts en attente d’acceptation",awaitAdmissionEmpty:"Aucune admission n’attend d’approbation.",awaitTransferEmpty:"Aucun transfert n’attend d’acceptation.",
  awaitNote:"Approuvez l’admission ou acceptez le transfert ici. Si votre hôpital demande une seconde personne, le demandeur ne peut pas le faire. Les consultations dont la demande précède cette liste y apparaissent après leur prochaine modification.",review:"Examiner",awaitUnavailable:"Cette liste n’a pas pu être chargée. Cela ne signifie pas que rien n’attend."}
} as const;
const time=(v:string|null)=>v?showTime(v):"—";
const isStage=(v:string):v is Stage=>(STAGES as readonly string[]).includes(v);
const order=(stage:string)=>{const i=(STAGES as readonly string[]).indexOf(stage);return i<0?STAGES.length:i;};

export function EncounterWorklist(){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage(),t=dict[lang];
 const [items,setItems]=useState<Item[]>([]),[next,setNext]=useState<string|null>(null),[view,setView]=useState<View>("loading"),[filter,setFilter]=useState<Filter>("ALL");
 const [patient,setPatient]=useState(""),[provision,setProvision]=useState<Provision>("idle"),[created,setCreated]=useState("");
 // "New visit" opens the form in the detail panel over the list; a visit opened closes it and the list is read again.
 const [formOpen,setFormOpen]=useState(false);
 const pending=useRef(false),sequence=useRef(0),retry=useRef<{patient:string;encounter:string}|null>(null);
 /** Pending ADT steps, read from the server's own filtered list (not derived on this screen). Null while unread; "failed" is never shown as empty. */
 const [awaiting,setAwaiting]=useState<Record<Awaiting,Item[]|"failed"|null>>({AWAIT_ADMISSION:null,AWAIT_TRANSFER:null});
 const loadAwaiting=useCallback(async()=>{
  const read=async(kind:Awaiting)=>{
   const r=await bff<Page>("beds","GET","encounter-worklist-awaiting/"+(kind==="AWAIT_ADMISSION"?"admission":"transfer"));
   return r.ok&&r.data&&Array.isArray(r.data.items)&&r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId))?r.data.items:"failed" as const;
  };
  const [a,b]=await Promise.all([read("AWAIT_ADMISSION"),read("AWAIT_TRANSFER")]);
  setAwaiting({AWAIT_ADMISSION:a,AWAIT_TRANSFER:b});
 },[]);
 useEffect(()=>{void loadAwaiting();},[loadAwaiting]);
 const shown=useRef<Item[]>([]);shown.current=items;
 /** Reads the visits. A timed read (quiet) that fails leaves the list as it is. */
 const load=useCallback(async(after?:string,quiet=false)=>{
  const request=++sequence.current;
  const r=await bff<Page>("beds","GET",after?"encounter-worklist/"+after:"encounter-worklist");
  if(request!==sequence.current)return;
  if(r.ok&&r.data&&Array.isArray(r.data.items)&&r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId)&&Number.isSafeInteger(x.revision))){
   const old=shown.current,page=r.data.items;
   const list=after?{rows:[...old,...page.filter(x=>!old.some(y=>y.encounterId===x.encounterId))],joined:false}:joinFirstPage(page,quiet?old:[],25,(x:Item)=>x.encounterId);
   setItems(list.rows);if(!list.joined)setNext(r.data.nextAfter);setView("ready");return;}
  if(quiet&&r.status!==401&&r.status!==403)return;
  if(!after)setItems([]);
  setNext(null);setView(r.status===401?"signin":r.status===403?"forbidden":"error");
 },[]);
 useEffect(()=>{void load();return()=>{sequence.current++;};},[load]);
 useEffect(()=>{const block=(event:MouseEvent)=>{if(pending.current&&(event.target as Element)?.closest?.("a[href]")){event.preventDefault();event.stopPropagation();}};document.addEventListener("click",block,true);return()=>document.removeEventListener("click",block,true);},[]);
 // Goes on after a failed first read, so a wall screen comes back with the service. Visits added with "Show more visits" stay.
 useAutoRefresh(()=>{void load(undefined,view==="ready");void loadAwaiting();},(view==="ready"||view==="error")&&provision!=="saving");
 const awaitRows=(k:Awaiting)=>{const v=awaiting[k];return Array.isArray(v)?v:[];};
 const patientName=usePatientNames([...items,...awaitRows("AWAIT_ADMISSION"),...awaitRows("AWAIT_TRANSFER")].map(x=>x.patientId));
 const valid=uuid.test(patient);
 /** Opens a visit for the chosen patient. The new visit's id is kept until a definite answer, so a retry after a lost reply never opens a second visit.
  * The receipt must name the same patient and visit. */
 const submit=async()=>{
  if(!valid||pending.current)return;
  const chosenPatient=patient.toLowerCase();
  if(retry.current?.patient!==chosenPatient)retry.current={patient:chosenPatient,encounter:uuidV4()};
  const encounter=retry.current.encounter;pending.current=true;
  setProvision("saving");setCreated("");
  try{
   const r=await fetch("/api/clinical/longitudinal/"+patient.toLowerCase()+"/"+encounter+"/provision",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json",...csrfHeader()}});
   if(r.status===200){const receipt=await r.json();if(receipt?.provisioned!==true||receipt.patientId!==chosenPatient||receipt.encounterId!==encounter){setProvision("unavailable");return;}setCreated(encounter);setProvision("done");retry.current=null;setFormOpen(false);await load();return;}
   // A definite refusal settles this intent; only a lost or 5xx answer keeps the visit id for a replay.
   if(r.status>0&&r.status<500&&r.status!==401)retry.current=null;
   setProvision(r.status===401?"signin":r.status===403||r.status===404?"denied":r.status===409?"conflict":r.status===400?"invalid":"unavailable");
  }catch{setProvision("unavailable");}finally{pending.current=false;}
 };
 const sorted=[...items].sort((a,b)=>order(a.stage)-order(b.stage)||(Date.parse(a.startedAt??a.updatedAt)||0)-(Date.parse(b.startedAt??b.updatedAt)||0));
 const isAwaiting=(f:Filter):f is Awaiting=>f==="AWAIT_ADMISSION"||f==="AWAIT_TRANSFER";
 const rows=filter==="ALL"?sorted:isAwaiting(filter)?awaitRows(filter):sorted.filter(x=>x.stage===filter);
 const awaitCount=(k:Awaiting)=>{const v=awaiting[k];return Array.isArray(v)?v.length:undefined;};
 const tabs:TabItem<Filter>[]=[{key:"ALL",label:t.all,count:items.length},...STAGES.map(s=>({key:s,label:t[s],count:items.filter(x=>x.stage===s).length})),
  {key:"AWAIT_ADMISSION",label:t.AWAIT_ADMISSION,count:awaitCount("AWAIT_ADMISSION"),urgent:!!awaitCount("AWAIT_ADMISSION")},{key:"AWAIT_TRANSFER",label:t.AWAIT_TRANSFER,count:awaitCount("AWAIT_TRANSFER"),urgent:!!awaitCount("AWAIT_TRANSFER")}];
 const awaitFailed=isAwaiting(filter)&&awaiting[filter]==="failed";
 /** A pending row opens the screen where the step is taken: admission approval on Admission assessment, transfer acceptance on the bed board. */
 const target=(f:Filter)=>f==="AWAIT_ADMISSION"?"M04-S03":f==="AWAIT_TRANSFER"?"M04-S05":"M04-S02";
 const message=provision==="idle"?"":provision==="unavailable"?t.failed:t[provision];
 const retryButton=<button className={act.secondary} type="button" onClick={()=>{setView("loading");void load();}}><RefreshCw className={workspace.icon} size={20} aria-hidden="true"/>{t.retry}</button>;
 return <section className={styles.root+" "+workspace.stack} lang={lang} data-real-screen-id="M04-S01">
  <div className={styles.head}><h1>{screenLabel("M04-S01",lang)}</h1>
   <div className="actions"><button className="button-primary" type="button" data-open-new-visit="" aria-haspopup="dialog" onClick={()=>{if(provision!=="saving"){if(provision==="done"){setPatient("");setCreated("");setProvision("idle");}setFormOpen(true);}}}><Plus className={workspace.icon} size={20} aria-hidden="true"/>{t.newVisit}</button>
    <button className={act.secondary} type="button" disabled={view==="loading"} onClick={()=>void load()}><RefreshCw className={workspace.icon} size={20} aria-hidden="true"/>{t.refresh}</button>
    <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div></div>
  {view==="ready"&&<TabList tabs={tabs} active={filter} onChange={key=>setFilter(key as Filter)} label={t.tabs} idPrefix="wl"/>}
  <div aria-live="polite" data-worklist-status={view}>
   {view==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
   {view==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
   {view==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
   {view==="error"&&<StateMessage kind="unavailable" message={t.unavailable} action={retryButton}/>}
   {view==="ready"&&isAwaiting(filter)&&<p className="form-note">{t.awaitNote}</p>}
   {view==="ready"&&awaitFailed&&<StateMessage kind="unavailable" message={t.awaitUnavailable} action={<button className={act.secondary} type="button" onClick={()=>void loadAwaiting()}><RefreshCw className={workspace.icon} size={20} aria-hidden="true"/>{t.retry}</button>}/>}
   {view==="ready"&&!awaitFailed&&!rows.length&&<StateMessage kind="empty" message={filter==="AWAIT_ADMISSION"?t.awaitAdmissionEmpty:filter==="AWAIT_TRANSFER"?t.awaitTransferEmpty:items.length?t.emptyFilter:t.empty}/>}
  </div>
  {view==="ready"&&rows.length>0&&<div className="list-rows-wrap"><table className="list-rows">
   <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.status}</th><th scope="col">{t.start}</th><th scope="col">{t.updated}</th><th scope="col">{t.open}</th></tr></thead>
   <tbody>{rows.map(x=><tr key={x.encounterId} data-worklist-encounter={x.encounterId}><td data-patient={x.patientId} data-primary="" data-label={t.patient}>{patientName(x.patientId)}</td><td data-label={t.status}><Badge tone={x.stage==="ACTIVE"?"good":undefined}>{isStage(x.stage)?t[x.stage]:stateLabel(x.stage,lang)}</Badge>{x.admissionAwaitingApproval?<> <Badge tone="warning">{t.AWAIT_ADMISSION}</Badge></>:null}{x.transferAwaitingAcceptance?<> <Badge tone="warning">{t.AWAIT_TRANSFER}</Badge></>:null}</td><td data-time="" data-label={t.start}>{time(x.startedAt)}</td><td data-time="" data-label={t.updated}>{time(x.updatedAt)}</td>
    <td data-action=""><Link className="button-open" href={screenPath(target(filter))} aria-label={(isAwaiting(filter)?t.review:t.open)+": "+patientName(x.patientId)} onClick={event=>{if(isEncounterNavigation(event))setEncounterContext({patient:x.patientId,encounter:x.encounterId});}}><FolderOpen size={20} aria-hidden="true"/>{isAwaiting(filter)?t.review:t.open}</Link></td></tr>)}</tbody></table></div>}
  {next&&!isAwaiting(filter)&&<div className={styles.actions}><button className={act.secondary} type="button" onClick={()=>void load(next)}><ChevronDown className={workspace.icon} size={20} aria-hidden="true"/>{t.more}</button></div>}
  {!formOpen&&<div role="status" aria-live="polite" data-provision-status={provision}>{message}{created&&<span data-provisioned-encounter={created}/>}</div>}
  <DetailPanel open={formOpen} onClose={()=>{if(provision!=="saving")setFormOpen(false);}} title={t.provisionTitle} closeLabel={lang==="fr"?"Fermer":"Close"}>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
    <fieldset disabled={provision==="saving"}><PatientPicker id="wl-patient" aria-describedby="wl-need" lang={lang} value={patient} onChange={id=>{if(pending.current)return;retry.current=null;setPatient(id);setCreated("");setProvision("idle");}}/></fieldset>
    {!valid&&<p id="wl-need" className="form-note">{t.needPatient}</p>}
    <FormActions primary={t.provision} icon={<Plus className={workspace.icon} size={20} aria-hidden="true"/>} busy={provision==="saving"} busyLabel={t.saving} disabled={!valid||provision==="done"}/>
   </form>
   {formOpen&&<div role="status" aria-live="polite" data-provision-status={provision}>{message}{created&&<span data-provisioned-encounter={created}/>}</div>}
  </DetailPanel>
 </section>;
}
