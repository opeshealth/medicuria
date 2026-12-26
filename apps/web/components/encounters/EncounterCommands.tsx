"use client";
/** Steps of a visit: arrival, start, admission, transfer and discharge. */
import {useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {cliniciansOf} from "../../lib/hr/clinicians";
import {uuidV4} from "../../lib/uuid";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import Link from "next/link";
import {ArrowRightLeft,BedDouble,Check,ClipboardCheck,ClipboardPlus,LogIn,Play,RefreshCw,Send,ShieldCheck,UserCheck,X,type LucideIcon} from "lucide-react";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {bff,csrfHeader,uuid} from "../../lib/clinical-bff";
import {BedPicker,WardPicker} from "../shared-pickers/pickers";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import workspace from "./encounter-workspace.module.css";
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+workspace.root,panel:baseStyles.panel+" "+workspace.root};
import {Field} from "../dashboards/kit/Form";
import {Badge,StateMessage,confirmAccessible} from "../dashboards/kit";
import act from "../shared-pickers/actions.module.css";
import {setEncounterContext,isEncounterNavigation,type EncounterContext} from "./encounter-context";
import {WaitingForBed} from "../wards-maternity/WardLists";
import {commandLedger} from "../dashboards/doctor/drawn/encounter-commands";
import {sendAdmissionDetails,wardKnowsAdmission} from "../dashboards/doctor/drawn/ward-handoffs";
import {OpenOrdersNotice} from "./OpenOrdersNotice";
import {StayOpenWork} from "./StayOpenWork";
import {PatientContextBar,takeHandedPatient} from "./PatientContext";

/** Arrival and start of a visit, admission, transfer and discharge. Each action goes through the existing routes; an action that is not possible yet is
 * disabled and says what is missing. */
type Locale="en"|"fr";
type Phase="idle"|"loading"|"ready"|"saving"|"done"|"signin"|"denied"|"conflict"|"invalid"|"unavailable";
const dict={
 en:{language:"Language",refresh:"Refresh",stage:"Visit status",loading:"Opening the visit.",saving:"Saving.",done:"Saved.",
  signin:"Your session has ended. Sign in again to continue.",denied:"This visit is not in your care, or your role cannot do this.",conflict:"This step is not possible at this stage of the visit, or someone else has just changed it. Refresh and check.",invalid:"Check what you entered.",
  unavailable:"The result could not be confirmed. Your entries are kept. Refresh the visit before you continue.",
  needLoad:"Choose a patient and a visit first.",needPlanned:"Only possible before the visit has started.",needActive:"Only possible while the visit is in progress.",
  stateTitle:"Arrival",checkin:"Record arrival",activate:"Start the visit",
  admissionTitle:"Admission",reason:"Reason for admission",needReason:"Enter the reason for admission.",request:"Request admission",approve:"Approve admission",needBed:"Choose a ward and a free bed.",propose:"Propose bed",
  makerChecker:"The doctor’s request approves the admission, unless your hospital asks for a second person.",S03:"Admission assessment",
  clinicianTitle:"Responsible clinician",clinicianNote:"A discharge plan can only be submitted once a responsible clinician is assigned.",clinician:"Clinician",directoryDown:"The staff list could not be loaded.",chooseColleague:"Choose a colleague",assign:"Assign responsible clinician",needClinician:"Choose a clinician.",
  transferTitle:"Transfer",transferNote:"The doctor’s request accepts the transfer, unless your hospital asks for a second person.",destWard:"Destination ward",needWardDest:"Choose a destination ward.",requestTransfer:"Request transfer",acceptTransfer:"Accept transfer",cancelTransfer:"Cancel transfer",recordTransfer:"Record completed transfer",
  planTitle:"Discharge plan",plan:"Discharge plan",needPlan:"Enter the discharge plan.",submitPlan:"Submit discharge plan",planNote:"The plan is saved as you write it. The patient needs a responsible clinician and must not be on leave.",
  authTitle:"Discharge authorization",authority:"Authorized by (name and title)",needAuthority:"Enter who authorizes the discharge.",authorize:"Authorize discharge",needPlanned2:"Only possible after a discharge plan has been submitted.",authNote:"Authorizing ends the visit: the patient is discharged.",
  journey:"Discharge steps",confirmLeave:"Changing patient will clear what you entered here. Continue?",confirmTitle:"Authorize discharge",
  wardUnread:"The list of patients waiting for a bed could not be read, so it is not known whether the ward was told. Reload the visit to check again.",wardNotTold:"Admission requested, but the ward does not see it yet. Press Request admission again.",alreadyRequested:"An admission has already been requested for this visit.",noAdmissionRequest:"No admission request is waiting for approval.",alreadyApproved:"This admission is already approved.",needApproved:"Possible only after the admission is approved.",bedAlready:"A bed is already proposed for this visit.",
  transferPending:"A transfer is already requested for this visit.",noTransfer:"No transfer is requested for this visit.",alreadyAccepted:"This transfer is already accepted.",needAccepted:"Possible only after the transfer is accepted.",
  pendingAdmission:"Admission requested, waiting for approval.",approvedAdmission:"Admission approved.",pendingTransfer:"Transfer to {w} requested, waiting for acceptance.",acceptedTransfer:"Transfer to {w} accepted, waiting to be recorded.",recordedWard:"Last recorded transfer: {w}.",
  unknownWard:"ward not found in the ward list",confirmApprove:"Approve the admission for this visit?",confirmAccept:"Accept the transfer of this patient to {w}?",confirmCancel:"Cancel the requested transfer to {w}?",confirmRecord:"Record that the patient has moved to {w}?"},
 fr:{language:"Langue",refresh:"Actualiser",stage:"État de la consultation",loading:"Ouverture de la consultation.",saving:"Enregistrement.",done:"Enregistré.",
  signin:"Votre session est terminée. Reconnectez-vous pour continuer.",denied:"Cette consultation n’est pas dans vos soins, ou votre rôle ne permet pas cette action.",conflict:"Cette étape n’est pas possible à ce stade de la consultation, ou quelqu’un vient de la modifier. Actualisez et vérifiez.",invalid:"Vérifiez votre saisie.",
  unavailable:"Le résultat n’a pas pu être confirmé. Votre saisie est conservée. Actualisez la consultation avant de poursuivre.",
  needLoad:"Choisissez d’abord un patient et une consultation.",needPlanned:"Possible uniquement avant le début de la consultation.",needActive:"Possible uniquement pendant la consultation.",
  stateTitle:"Arrivée",checkin:"Enregistrer l’arrivée",activate:"Commencer la consultation",
  admissionTitle:"Admission",reason:"Motif d’admission",needReason:"Saisissez le motif d’admission.",request:"Demander l’admission",approve:"Approuver l’admission",needBed:"Choisissez un service et un lit libre.",propose:"Proposer le lit",
  makerChecker:"La demande du médecin approuve l’admission, sauf si votre hôpital demande une seconde personne.",S03:"Évaluation à l’admission",
  clinicianTitle:"Clinicien responsable",clinicianNote:"Un plan de sortie ne peut être soumis qu’après l’affectation d’un clinicien responsable.",clinician:"Clinicien",directoryDown:"La liste du personnel n’a pas pu être chargée.",chooseColleague:"Choisir un collègue",assign:"Affecter le clinicien responsable",needClinician:"Choisissez un clinicien.",
  transferTitle:"Transfert",transferNote:"La demande du médecin accepte le transfert, sauf si votre hôpital demande une seconde personne.",destWard:"Service de destination",needWardDest:"Choisissez un service de destination.",requestTransfer:"Demander le transfert",acceptTransfer:"Accepter le transfert",cancelTransfer:"Annuler le transfert",recordTransfer:"Enregistrer le transfert effectué",
  planTitle:"Plan de sortie",plan:"Plan de sortie",needPlan:"Saisissez le plan de sortie.",submitPlan:"Soumettre le plan de sortie",planNote:"Le plan est enregistré tel que vous l’écrivez. Le patient doit avoir un clinicien responsable et ne pas être en permission.",
  authTitle:"Autorisation de sortie",authority:"Autorisée par (nom et fonction)",needAuthority:"Indiquez qui autorise la sortie.",authorize:"Autoriser la sortie",needPlanned2:"Possible uniquement après la soumission d’un plan de sortie.",authNote:"L’autorisation met fin à la consultation : le patient sort.",
  journey:"Étapes de la sortie",confirmLeave:"Changer de patient effacera votre saisie sur cet écran. Continuer ?",confirmTitle:"Autoriser la sortie",
  wardUnread:"La liste des patients en attente d’un lit n’a pas pu être lue : on ne sait pas si le service a été prévenu. Rechargez la consultation pour vérifier de nouveau.",wardNotTold:"Admission demandée, mais le service ne la voit pas encore. Appuyez de nouveau sur Demander l’admission.",alreadyRequested:"Une admission a déjà été demandée pour cette consultation.",noAdmissionRequest:"Aucune demande d’admission n’attend d’approbation.",alreadyApproved:"Cette admission est déjà approuvée.",needApproved:"Possible uniquement après l’approbation de l’admission.",bedAlready:"Un lit est déjà proposé pour cette consultation.",
  transferPending:"Un transfert est déjà demandé pour cette consultation.",noTransfer:"Aucun transfert n’est demandé pour cette consultation.",alreadyAccepted:"Ce transfert est déjà accepté.",needAccepted:"Possible uniquement après l’acceptation du transfert.",
  pendingAdmission:"Admission demandée, en attente d’approbation.",approvedAdmission:"Admission approuvée.",pendingTransfer:"Transfert vers {w} demandé, en attente d’acceptation.",acceptedTransfer:"Transfert vers {w} accepté, en attente d’enregistrement.",recordedWard:"Dernier transfert enregistré : {w}.",
  unknownWard:"service absent de la liste des services",confirmApprove:"Approuver l’admission pour cette consultation ?",confirmAccept:"Accepter le transfert de ce patient vers {w} ?",confirmCancel:"Annuler le transfert demandé vers {w} ?",confirmRecord:"Enregistrer que le patient a rejoint {w} ?"}
} as const;
type Dict=(typeof dict)[Locale];

type Adt={admissionRequested:boolean;admissionApproved:boolean;bedProposed:boolean;transferRequested:boolean;transferAccepted:boolean;transferDestination:string|null;recordedTransferWard:string|null};
const readAdt=(d:Record<string,unknown>):Adt|null=>{
 const b=(k:string)=>typeof d[k]==="boolean"?d[k] as boolean:null;
 const flags=[b("admissionRequested"),b("admissionApproved"),b("bedProposed"),b("transferRequested"),b("transferAccepted")];
 if(flags.some(f=>f===null))return null;
 const id=(k:string)=>typeof d[k]==="string"&&uuid.test(d[k] as string)?(d[k] as string):null;
 return {admissionRequested:flags[0]!,admissionApproved:flags[1]!,bedProposed:flags[2]!,transferRequested:flags[3]!,transferAccepted:flags[4]!,transferDestination:id("transferDestination"),recordedTransferWard:id("recordedTransferWard")};
};
/** Ward names for showing a destination ward: the stored identifier is never shown to staff. */
function useWardNames(){
 const [wards,setWards]=useState<Record<string,string>|null>(null);
 useEffect(()=>{let live=true;void bff<{wards:{wardId:string;ward:string;name:string}[]}>("beds","GET","occupancy").then(r=>{
  if(live&&r.ok&&Array.isArray(r.data.wards))setWards(Object.fromEntries(r.data.wards.map(w=>[w.wardId,w.name&&w.name!==w.ward?w.ward+" · "+w.name:w.ward])));});
  return()=>{live=false;};},[]);
 return wards;
}

type EmbeddedEncounter={initialContext?:EncounterContext|null;externalBusy?:boolean;onBusyChange?:(busy:boolean)=>void;onCommandComplete?:()=>void;onAccessDenied?:()=>void};
function useEncounter(options:EmbeddedEncounter={}){
 const [patient,assignPatient]=useState(""),[encounter,assignEncounter]=useState("");
 const [revision,setRevision]=useState<number|null>(null),[stage,setStage]=useState("");
 /** ADT workflow flags from the summary (null when the cell does not report them: the server still enforces every step). */
 const [adt,setAdt]=useState<Adt|null>(null);
 const [phase,setPhase]=useState<Phase>("idle"),[detail,setDetail]=useState("");
 const [loadedFor,setLoadedFor]=useState("");const [autoLoad,setAutoLoad]=useState(false);
 const epoch=useRef(0),pending=useRef(false),scope=useRef({patient,encounter});scope.current={patient,encounter};
 const retry=useRef<{key:string;commandId:string}|null>(null),minimumRevision=useRef(0),guard=useRef<()=>boolean|Promise<boolean>>(()=>true);
 const handed=useRef<EncounterContext|null>(null);
 const ids=uuid.test(patient)&&uuid.test(encounter),scopeKey=patient+"/"+encounter;
 const suppliedCurrent=options.initialContext===undefined||!!options.initialContext&&options.initialContext.patient===patient&&options.initialContext.encounter===encounter;
 const base="/api/clinical/longitudinal/"+patient.toLowerCase()+"/"+encounter.toLowerCase();
 const failure=(status:number):Phase=>status===401?"signin":status===403||status===404?"denied":status===409?"conflict":status===400?"invalid":"unavailable";
 const clear=()=>{epoch.current++;setRevision(null);setStage("");setAdt(null);setLoadedFor("");setDetail("");setPhase("idle");retry.current=null;minimumRevision.current=0;};
 const change=(next:{patient:string;encounter:string})=>{if(pending.current)return;void Promise.resolve(guard.current()).then(ok=>{if(!ok||pending.current)return;clear();scope.current=next;assignPatient(next.patient);assignEncounter(next.encounter);setAutoLoad(uuid.test(next.patient)&&uuid.test(next.encounter));});};
 const scrub=(status:number)=>{clear();scope.current={patient:"",encounter:""};assignPatient("");assignEncounter("");setPhase(failure(status));options.onAccessDenied?.();};
 useEffect(()=>{handed.current=options.initialContext===undefined?(takeHandedPatient()??handed.current):options.initialContext;clear();if(!handed.current){scope.current={patient:"",encounter:""};assignPatient("");assignEncounter("");}if(handed.current){const value=handed.current;scope.current=value;assignPatient(value.patient);assignEncounter(value.encounter);setAutoLoad(true);}return()=>{epoch.current++;};},[options.initialContext]);
 useForgetOnNewPerson(()=>scrub(403));
 const read=useCallback(async():Promise<boolean>=>{
  const request=++epoch.current,original={patient,encounter};setRevision(null);setStage("");setAdt(null);setLoadedFor("");
  const current=()=>request===epoch.current&&scope.current.patient===original.patient&&scope.current.encounter===original.encounter;
  const r=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"});
  if(!current())return false;
  if(r.status!==200){if([403,404].includes(r.status))scrub(r.status);else setPhase(failure(r.status));return false;}
  const j=await r.json();if(!current())return false;
  if(j.patientId!==patient||j.encounterId!==encounter||!Number.isSafeInteger(j.data?.revision)||j.data.revision<minimumRevision.current||typeof j.data?.stage!=="string"){setPhase("unavailable");return false;}
  setRevision(j.data.revision);setStage(j.data.stage);setAdt(readAdt(j.data));setLoadedFor(patient+"/"+encounter);minimumRevision.current=0;handed.current=null;return true;
 },[base,patient,encounter]);
 const load=useCallback(async()=>{
  if(pending.current)return;if(!ids){setPhase("invalid");return;}
  setPhase("loading");setDetail("");try{if(await read())setPhase("ready");}catch{setPhase("unavailable");}
 },[ids,read]);
 useEffect(()=>{if(autoLoad&&ids){setAutoLoad(false);void load();}},[autoLoad,ids,load]);
 const command=useCallback(async(route:"encounter-commands"|"adt-commands",operation:string,inputs:Record<string,string>):Promise<boolean>=>{
  // true only when the service recorded the command, so that a step that depends on it may follow.
  if(!suppliedCurrent||options.externalBusy||pending.current||revision===null||loadedFor!==scopeKey||scope.current.patient!==patient||scope.current.encounter!==encounter)return false;
  const request=++epoch.current,original={patient,encounter};const current=()=>request===epoch.current&&scope.current.patient===original.patient&&scope.current.encounter===original.encounter;
  const key=JSON.stringify({patient,encounter,route,operation,inputs,revision});if(retry.current?.key!==key)retry.current={key,commandId:uuidV4()};
  pending.current=true;setPhase("saving");setDetail("");
  try{
   const r=await fetch(base+"/"+route,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({commandId:retry.current.commandId,expectedRevision:revision,operation,inputs})});
   if(!current())return false;
   if(r.status!==200){if([403,404].includes(r.status))scrub(r.status);else setPhase(failure(r.status));return false;}
   const j=await r.json();if(!current())return false;
   if(!Number.isSafeInteger(j.revision)||j.revision!==revision+1){setPhase("unavailable");return false;}
   minimumRevision.current=j.revision;setRevision(null);setLoadedFor("");
   // The service confirmed the new revision: the command is recorded even if the re-read below fails, so it is never offered for a second send.
   retry.current=null;setDetail(String(j.revision));
   let fresh=false;try{fresh=await read();}catch{fresh=false;}
   if(fresh)setPhase("done");else setPhase(p=>p==="unavailable"||p==="saving"?"done":p);
   options.onCommandComplete?.();return true;
  }catch{if(scope.current.patient===patient&&scope.current.encounter===encounter)setPhase("unavailable");return false;}
  finally{pending.current=false;}
 },[base,read,revision,loadedFor,scopeKey,patient,encounter,options.externalBusy,options.onCommandComplete,suppliedCurrent]);
 useEffect(()=>{const block=(event:MouseEvent)=>{if(pending.current&&(event.target as Element)?.closest?.("a[href]")){event.preventDefault();event.stopPropagation();}};document.addEventListener("click",block,true);return()=>document.removeEventListener("click",block,true);},[]);
 useLayoutEffect(()=>{
  options.onBusyChange?.(phase==="loading"||phase==="saving");
  return ()=>options.onBusyChange?.(false);
 },[phase,options.onBusyChange]);
 return {patient,encounter,change,revision:loadedFor===scopeKey&&suppliedCurrent?revision:null,stage,adt:loadedFor===scopeKey?adt:null,phase,detail,load,command,guard,scopeKey,busy:!!options.externalBusy||phase==="loading"||phase==="saving"};
}

type Encounter=ReturnType<typeof useEncounter>;

function Context({e,t,prefix,lang,embedded=false}:{e:Encounter;t:Dict;prefix:string;lang:Locale;embedded?:boolean}){
 const refresh=<button type="button" className={act.secondary} disabled={e.busy} onClick={()=>void e.load()}><RefreshCw className={workspace.icon} size={20} aria-hidden="true"/>{t.refresh}</button>;
 return <>
  {!embedded&&<PatientContextBar idPrefix={prefix} lang={lang} patient={e.patient} encounter={e.encounter} disabled={e.busy} onChange={e.change}/>}
  <div aria-live="polite" data-encounter-status={e.phase}>
   {e.phase==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
   {e.phase==="saving"&&<StateMessage kind="loading" message={t.saving}/>}
   {e.phase==="done"&&<p role="status">{t.done}</p>}
   {e.phase==="signin"&&<StateMessage kind="login" message={t.signin} action={refresh}/>}
   {e.phase==="denied"&&<StateMessage kind="denied" message={t.denied}/>}
   {(e.phase==="conflict"||e.phase==="invalid")&&<StateMessage kind="error" message={t[e.phase]} action={e.phase==="conflict"?refresh:undefined}/>}
   {e.phase==="unavailable"&&<StateMessage kind="unavailable" message={t.unavailable} action={refresh}/>}
  </div>
  {e.revision!==null&&<p className={workspace.context}>{t.stage} <span data-encounter-stage={e.stage}><Badge>{stateLabel(e.stage,lang)}</Badge></span>{!embedded&&refresh}</p>}
  {e.revision!==null&&prefix==="es"&&!embedded&&<div className={workspace.links}><Link href={screenPath("M04-S03")} onClick={event=>{if(isEncounterNavigation(event))setEncounterContext({patient:e.patient,encounter:e.encounter});}}><ClipboardPlus size={20} aria-hidden="true"/>{t.S03}</Link></div>}
 </>;
}
function Action({icon:Icon,id,label,reason,busy,secondary=false,onClick}:{icon:LucideIcon;id:string;label:string;reason:string;busy:boolean;secondary?:boolean;onClick:()=>void}){
 return <span className={workspace.action}><button type="button" className={secondary?act.secondary:undefined} disabled={busy||Boolean(reason)} aria-describedby={reason?id+"-why":undefined} onClick={onClick}><Icon className={workspace.icon} size={20} aria-hidden="true"/>{label}</button>{reason&&<small id={id+"-why"}>{reason}</small>}</span>;
}

export function EncounterStatePanel({embedded=false,...options}:EmbeddedEncounter&{embedded?:boolean}={}){
 const [lang]=useShellLanguage(),t=dict[lang],e=useEncounter(options);
 const planned=e.revision===null?t.needLoad:e.stage!=="PLANNED"?t.needPlanned:"";
 return <section className={styles.panel} lang={lang} aria-label={t.stateTitle}><h2>{t.stateTitle}</h2>
  <Context lang={lang} e={e} t={t} prefix="es" embedded={embedded}/>
  <div className={styles.actions}>
   <Action icon={LogIn} id="es-checkin" label={t.checkin} reason={planned} busy={e.busy} onClick={()=>void e.command("encounter-commands","encounter.checkin",{})}/>
   <Action secondary icon={Play} id="es-activate" label={t.activate} reason={planned} busy={e.busy} onClick={()=>void e.command("encounter-commands","encounter.activate",{})}/>
  </div>
 </section>;
}

export function AdmissionWorkbench(){
 const [lang,setLang]=useShellLanguage(),t=dict[lang],e=useEncounter();
 const [reason,setReason]=useState(""),[bed,setBed]=useState(""),[ward,setWard]=useState(""),[clinician,setClinician]=useState("");
 const staff=useStaffDirectory(),clinicians=cliniciansOf(staff.entries);
e.guard.current=()=>!(reason||bed||ward||clinician)||confirmAccessible(t.confirmLeave,lang);
 /** Why the ward does not see the recorded request yet; the request button then stays on and sends only that message. */
 const [notTold,setNotTold]=useState(""),ledger=useRef(commandLedger()).current;
 /** The request was recorded earlier and the ward never had its message ("not-told"), or that could not be checked ("unread"). */
 const [earlier,setEarlier]=useState<"told"|"not-told"|"unread"|null>(null),asking=useRef(false);
 const requested=e.stage==="ACTIVE"&&!!e.adt?.admissionRequested,untold=!!notTold||earlier==="not-told";
 useEffect(()=>{
  setEarlier(null);
  if(!requested||asking.current)return; // the request made here tells the ward itself, just after
  let live=true;void wardKnowsAdmission({patientId:e.patient,encounterId:e.encounter}).then(v=>{if(live&&!asking.current)setEarlier(v);});
  return()=>{live=false;};
 },[requested,e.patient,e.encounter]);
 useEffect(()=>{setReason("");setBed("");setWard("");setClinician("");setNotTold("");},[e.scopeKey]);
 const active=e.revision===null?t.needLoad:e.stage!=="ACTIVE"?t.needActive:"";
 // The request, then the reason and the ward asked for the list "Waiting for a bed": without them an approved request is on nobody's list.
 const ask=async()=>{
  if(asking.current)return; // one press at a time: the ward's message is not covered by the page's own "busy"
  asking.current=true;
  try{
   if(!untold&&!(await e.command("adt-commands","encounter.request_admission",{reason:reason.trim()})))return;
   const told=await sendAdmissionDetails({patientId:e.patient,encounterId:e.encounter},ward,reason,ledger);
   setNotTold(told.ok?"":serverMessage(told.code,lang));if(told.ok)setEarlier("told");
  }finally{asking.current=false;}
 };
 return <section className={styles.root} lang={lang} data-real-screen-id="M04-S03">
  <WorkbenchHeader t={t} lang={lang} setLang={setLang} screen="M04-S03"/>
  <WaitingForBed/>
  <Context lang={lang} e={e} t={t} prefix="ad"/>
  <p className="form-note">{t.makerChecker}</p>
  <div className={styles.panel}><h2>{t.admissionTitle}</h2>
   {untold&&<p role="alert">{t.wardNotTold} {notTold}</p>}
   {earlier==="unread"&&<p role="alert">{t.wardUnread}</p>}
   {e.adt?.admissionRequested&&<p role="status">{e.adt.admissionApproved?t.approvedAdmission:t.pendingAdmission}</p>}
   <fieldset disabled={e.busy} className="form-section" data-columns={2}><legend className="visually-hidden">{t.admissionTitle}</legend>
    <Field lang={lang} label={t.reason} wide><input id="ad-reason" value={reason} maxLength={1000} autoComplete="off" onChange={v=>setReason(v.target.value)}/></Field>
    <WardPicker id="ad-ward" lang={lang} value={ward} onChange={v=>{setWard(v);setBed("");}}/><BedPicker id="ad-bed" lang={lang} ward={ward} value={bed} onChange={setBed}/>
   </fieldset>
   <div className={styles.actions}>
    <Action icon={ClipboardPlus} id="ad-request" label={t.request} reason={active||(e.adt?.admissionRequested&&!untold?t.alreadyRequested:"")||(reason.trim()?"":t.needReason)} busy={e.busy} onClick={()=>void ask()}/>
    <Action secondary icon={Check} id="ad-approve" label={t.approve} reason={active||(e.adt&&!e.adt.admissionRequested?t.noAdmissionRequest:"")||(e.adt?.admissionApproved?t.alreadyApproved:"")} busy={e.busy} onClick={()=>{void confirmAccessible(t.confirmApprove,lang,{title:t.approve,confirmLabel:t.approve}).then(ok=>{if(ok)void e.command("adt-commands","encounter.approve_admission",{});});}}/>
    <Action secondary icon={BedDouble} id="ad-propose" label={t.propose} reason={active||(e.adt&&!e.adt.admissionApproved?t.needApproved:"")||(e.adt?.bedProposed?t.bedAlready:"")||(bed?"":t.needBed)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.propose_bed",{bedId:bed})}/>
   </div>
  </div>
  <div className={styles.panel}><h2>{t.clinicianTitle}</h2>
   <p className="form-note">{t.clinicianNote}</p>
   <fieldset disabled={e.busy||staff.phase!=="ready"} className="form-section" data-columns={2}><legend className="visually-hidden">{t.clinicianTitle}</legend>
    <Field lang={lang} label={t.clinician} wide hint={staff.phase==="failed"?t.directoryDown:clinicians.all?(lang==="fr"?"Aucun poste de médecin n’est enregistré dans la liste du personnel : tout le personnel est montré.":"No doctor’s job is recorded in the staff list, so all staff are shown."):undefined}><select id="ad-clinician" value={clinician} onChange={v=>setClinician(v.target.value)}><option value="">{t.chooseColleague}</option>{clinicians.people.map(x=><option key={x.userRef} value={x.userRef!}>{x.displayName+" · "+stateLabel(x.role,lang)}</option>)}</select></Field>
   </fieldset>
   <div className={styles.actions}><Action icon={UserCheck} id="ad-assign" label={t.assign} reason={active||(clinician?"":t.needClinician)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.assign_clinician",{clinicianId:clinician})}/></div>
  </div>
 </section>;
}

/** One h1 per screen, the same words as the menu and the browser tab. */
function WorkbenchHeader({t,lang,setLang,screen}:{t:Dict;lang:Locale;setLang:(v:Locale)=>void;screen:"M04-S03"|"M04-S06"|"M04-S07"}){
 return <div className={styles.head}><h1>{screen==="M04-S03"?"Admissions":screenLabel(screen,lang)}</h1>
  <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={v=>setLang(v.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>;
}

/** M04-S05 alongside the bed board: the encounter transfer request, acceptance and recording commands. */
export function TransferCommandsPanel({lang}:{lang:Locale}){
 const t=dict[lang],e=useEncounter();
 const [ward,setWard]=useState("");
 const wards=useWardNames();
 const wardName=(id:string|null|undefined)=>!id?"":wards?.[id]??t.unknownWard;
 const dest=wardName(e.adt?.transferDestination);
 const ask=(text:string,title:string,run:()=>void,tone:"primary"|"danger"="primary")=>{void confirmAccessible(text.split("{w}").join(dest||t.unknownWard),lang,{title,confirmLabel:title,tone}).then(ok=>{if(ok)run();});};
 e.guard.current=()=>!ward||confirmAccessible(t.confirmLeave,lang);
 useEffect(()=>{setWard("");},[e.scopeKey]);
 const active=e.revision===null?t.needLoad:e.stage!=="ACTIVE"?t.needActive:"";
 return <section className={styles.panel} lang={lang} aria-label={t.transferTitle}><h2>{t.transferTitle}</h2>
  <p className="form-note">{t.transferNote}</p>
  <Context lang={lang} e={e} t={t} prefix="tf"/>
  {e.adt?.transferRequested&&<p role="status">{(e.adt.transferAccepted?t.acceptedTransfer:t.pendingTransfer).split("{w}").join(dest||t.unknownWard)}</p>}
  {e.adt&&!e.adt.transferRequested&&e.adt.recordedTransferWard&&<p className="form-note">{t.recordedWard.split("{w}").join(wardName(e.adt.recordedTransferWard))}</p>}
  <fieldset disabled={e.busy}><WardPicker id="tf-ward" lang={lang} label={t.destWard} value={ward} onChange={setWard}/></fieldset>
  <div className={styles.actions}>
   <Action icon={ArrowRightLeft} id="tf-request" label={t.requestTransfer} reason={active||(e.adt?.transferRequested?t.transferPending:"")||(ward?"":t.needWardDest)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.request_transfer",{destinationId:ward})}/>
   <Action secondary icon={Check} id="tf-accept" label={t.acceptTransfer} reason={active||(e.adt&&!e.adt.transferRequested?t.noTransfer:"")||(e.adt?.transferAccepted?t.alreadyAccepted:"")} busy={e.busy} onClick={()=>ask(t.confirmAccept,t.acceptTransfer,()=>void e.command("adt-commands","encounter.accept_transfer",{}))}/>
   <Action secondary icon={X} id="tf-cancel" label={t.cancelTransfer} reason={active||(e.adt&&!e.adt.transferRequested?t.noTransfer:"")} busy={e.busy} onClick={()=>ask(t.confirmCancel,t.cancelTransfer,()=>void e.command("adt-commands","encounter.cancel_transfer",{}),"danger")}/>
   <Action secondary icon={ClipboardCheck} id="tf-record" label={t.recordTransfer} reason={active||(e.adt&&!e.adt.transferRequested?t.noTransfer:"")||(e.adt&&e.adt.transferRequested&&!e.adt.transferAccepted?t.needAccepted:"")} busy={e.busy} onClick={()=>ask(t.confirmRecord,t.recordTransfer,()=>void e.command("adt-commands","encounter.record_accepted_transfer",{}))}/>
  </div></section>;
}

function DischargeJourneyStrip({lang,current,e}:{lang:Locale;current:"M04-S06"|"M04-S07";e:Encounter}){
 const steps=[
  {id:"M04-S06",en:"1. Discharge plan",fr:"1. Plan de sortie"},
  {id:"M05-S02",en:"2. Discharge note",fr:"2. Note de sortie"},
  {id:"M04-S07",en:"3. Authorize discharge",fr:"3. Autorisation de sortie"},
  {id:"M04-S04",en:"4. Release bed",fr:"4. Libérer le lit"},
  {id:"M19-S04",en:"5. Settle the bill",fr:"5. Régler la facture"},
 ] as const;
 return <nav className={workspace.links} aria-label={dict[lang].journey}>
  {steps.map(step=><Link key={step.id} href={screenPath(step.id)} aria-current={step.id===current?"step":undefined}
   onClick={event=>{if(isEncounterNavigation(event)&&uuid.test(e.patient)&&uuid.test(e.encounter))setEncounterContext({patient:e.patient,encounter:e.encounter});}}>
   {lang==="fr"?step.fr:step.en}
  </Link>)}
 </nav>;
}

/** Discharge plan: the clinician's own text. */
export function DischargePlanningWorkbench(){
 const [lang,setLang]=useShellLanguage(),t=dict[lang],e=useEncounter();
 const [plan,setPlan]=useState("");
 e.guard.current=()=>!plan||confirmAccessible(t.confirmLeave,lang);
 useEffect(()=>{setPlan("");},[e.scopeKey]);
 const active=e.revision===null?t.needLoad:e.stage!=="ACTIVE"?t.needActive:"";
 return <section className={styles.root} lang={lang} data-real-screen-id="M04-S06">
  <WorkbenchHeader t={t} lang={lang} setLang={setLang} screen="M04-S06"/>
  <Context lang={lang} e={e} t={t} prefix="dp"/>
  <DischargeJourneyStrip lang={lang} current="M04-S06" e={e}/>
  <div className={styles.panel}><h2>{t.planTitle}</h2>
   <p className="form-note">{t.planNote}</p>
   <Field lang={lang} label={t.plan} required wide><textarea id="dp-plan" rows={6} maxLength={4096} disabled={e.busy} value={plan} onChange={v=>setPlan(v.target.value)}/></Field>
   <div className={styles.actions}><Action icon={Send} id="dp-submit" label={t.submitPlan} reason={active||(plan.trim()?"":t.needPlan)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.submit_discharge_plan",{plan:plan.trim()})}/></div>
  </div>
 </section>;
}

/** Discharge authorization: ends the visit, so it is confirmed in a dialog that names the action. Who authorizes is typed, never pre-filled. */
export function DischargeAuthorityWorkbench(){
 const [lang,setLang]=useShellLanguage(),t=dict[lang],e=useEncounter();
 const [authority,setAuthority]=useState("");
 e.guard.current=()=>!authority||confirmAccessible(t.confirmLeave,lang);
 useEffect(()=>{setAuthority("");},[e.scopeKey]);
 const planned=e.revision===null?t.needLoad:e.stage!=="DISCHARGE_PLANNED"?t.needPlanned2:"";
 return <section className={styles.root} lang={lang} data-real-screen-id="M04-S07">
  <WorkbenchHeader t={t} lang={lang} setLang={setLang} screen="M04-S07"/>
  <Context lang={lang} e={e} t={t} prefix="da"/>
  <DischargeJourneyStrip lang={lang} current="M04-S07" e={e}/>
  <div className={styles.panel}><h2>{t.authTitle}</h2>
   <p className="form-note">{t.authNote}</p>
   <OpenOrdersNotice patient={e.patient} encounter={e.encounter} lang={lang}/>
   <StayOpenWork patient={e.patient} encounter={e.encounter} lang={lang}/>
   <Field lang={lang} label={t.authority} required wide><input id="da-authority" disabled={e.busy} value={authority} maxLength={256} autoComplete="off" onChange={v=>setAuthority(v.target.value)}/></Field>
   <div className={styles.actions}><Action icon={ShieldCheck} id="da-submit" label={t.authorize} reason={planned||(authority.trim()?"":t.needAuthority)} busy={e.busy} onClick={()=>{void confirmAccessible(t.authNote,lang,{title:t.confirmTitle,confirmLabel:t.authorize,tone:"danger"}).then(ok=>{if(ok)void e.command("adt-commands","encounter.authorize_discharge",{authority:authority.trim()});});}}/></div>
  </div>
 </section>;
}
