"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import Link from "next/link";
import {ArrowRightLeft,BedDouble,Check,ClipboardCheck,ClipboardPlus,LogIn,Play,RefreshCw,Send,ShieldCheck,Stethoscope,UserCheck,X,type LucideIcon} from "lucide-react";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import {BedPicker,EncounterPicker,PatientPicker,WardPicker} from "../shared-pickers/pickers";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import workspace from "./encounter-workspace.module.css";
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+workspace.root,panel:baseStyles.panel+" "+workspace.root};
import {Field} from "../dashboards/kit/Form";
import {confirmAccessible} from "../dashboards/kit";
import act from "../shared-pickers/actions.module.css";
import {takeEncounterContext,setEncounterContext,isEncounterNavigation,type EncounterContext} from "./encounter-context";

/** M04-S02 check-in and activation, M04-S03 admission request, approval and bed proposal. Only the existing BFF routes; the server stays authoritative for
 * permissions, maker-checker and every state transition. A disabled action names its missing prerequisite. */
type Locale="en"|"fr";
type Phase="idle"|"loading"|"ready"|"saving"|"done"|"signin"|"denied"|"conflict"|"invalid"|"unavailable";
const dict={
 en:{language:"Language",patient:"Patient",encounter:"Encounter",load:"Load encounter",stage:"Status",revision:"Revision",idle:"No encounter loaded.",loading:"Loading",ready:"Encounter loaded.",saving:"Submitting",done:"Accepted by the service at revision",
  signin:"Hospital sign-in required.",denied:"Not found, or your role is not permitted.",conflict:"Refused: the encounter is not in the required state, or it changed. Reload before retrying.",invalid:"Check the entered values.",unavailable:"The encounter response could not be confirmed. Keep your entries and reload the authorized record before continuing.",
  needLoad:"Load the encounter first.",needPlanned:"Available only while the encounter is planned.",needActive:"Available only while the encounter is active.",
  stateTitle:"Encounter check-in and activation",checkin:"Check in",activate:"Activate encounter",
  admissionTitle:"Admission",reason:"Admission reason",needReason:"Enter the admission reason.",request:"Request admission",approve:"Approve admission",bed:"Bed",needBed:"Select a ward and a free bed.",propose:"Propose bed",
  makerChecker:"Approval needs its own right and is made by a different person from the requester; the server enforces this.",nav:"Encounter workstations",
  S01:"Encounter worklist",S02:"Encounter overview",S03:"Admission assessment",S04:"Bed board",title:"Admission assessment",S05:"Transfer coordination",S06:"Discharge planning",S07:"Discharge authorization",
  transferTitle:"Transfer request and acceptance",transferNote:"A request records the destination; a different person with the acceptance right accepts it. The encounter state does not show whether a request is already pending, so an impossible step is refused by the service.",destWard:"Destination ward",needWardDest:"Select a destination ward.",requestTransfer:"Request transfer",acceptTransfer:"Accept transfer",cancelTransfer:"Cancel transfer",recordTransfer:"Record accepted transfer",
  planTitle:"Discharge plan",plan:"Discharge plan (entered by the clinician)",needPlan:"Enter the discharge plan.",submitPlan:"Submit discharge plan",planNote:"The plan is recorded exactly as entered. A responsible clinician must be assigned and the patient must not be on leave; the service refuses otherwise.",
  authTitle:"Discharge authorization",authority:"Authorizing authority reference (entered by the clinician)",needAuthority:"Enter the authority reference.",authorize:"Authorize discharge",needPlanned2:"Available only after a discharge plan has been submitted.",authNote:"Discharge authorization needs its own right and marks the encounter as discharged. No authority value is suggested.",
  notCertified:"Encounter details are shown as recorded at your hospital."},
 fr:{language:"Langue",patient:"Patient",encounter:"Consultation",load:"Charger la consultation",stage:"Statut",revision:"Révision",idle:"Aucune consultation chargée.",loading:"Chargement",ready:"Consultation chargée.",saving:"Envoi",done:"Acceptée par le service à la révision",
  signin:"Connexion hospitalière requise.",denied:"Introuvable, ou votre rôle n'est pas autorisé.",conflict:"Refusé : la consultation n'est pas dans l'état requis, ou elle a changé. Rechargez avant de réessayer.",invalid:"Vérifiez les valeurs saisies.",unavailable:"Le résultat de la consultation ne peut pas être confirmé. Conservez la saisie et rechargez le dossier autorisé avant de poursuivre.",
  needLoad:"Chargez d'abord la consultation.",needPlanned:"Disponible uniquement lorsque la consultation est planifiée.",needActive:"Disponible uniquement lorsque la consultation est active.",
  stateTitle:"Enregistrement et activation de la consultation",checkin:"Enregistrer l'arrivée",activate:"Activer la consultation",
  admissionTitle:"Admission",reason:"Motif d'admission",needReason:"Saisissez le motif d'admission.",request:"Demander l'admission",approve:"Approuver l'admission",bed:"Lit",needBed:"Choisissez un service et un lit libre.",propose:"Proposer le lit",
  makerChecker:"L'approbation exige un droit distinct et une personne différente du demandeur ; le serveur l'impose.",nav:"Postes de consultation",
  S01:"Liste de travail des consultations",S02:"Vue générale de la consultation",S03:"Évaluation d'admission",S04:"Tableau des lits",title:"Évaluation d'admission",S05:"Coordination des transferts",S06:"Planification de la sortie",S07:"Autorisation de sortie",
  transferTitle:"Demande et acceptation de transfert",transferNote:"Une demande enregistre la destination ; une autre personne disposant du droit d'acceptation l'accepte. L'état de la consultation n'indique pas si une demande est en cours : une étape impossible est refusée par le service.",destWard:"Service de destination",needWardDest:"Choisissez un service de destination.",requestTransfer:"Demander le transfert",acceptTransfer:"Accepter le transfert",cancelTransfer:"Annuler le transfert",recordTransfer:"Enregistrer le transfert accepté",
  planTitle:"Plan de sortie",plan:"Plan de sortie (saisi par le clinicien)",needPlan:"Saisissez le plan de sortie.",submitPlan:"Soumettre le plan de sortie",planNote:"Le plan est enregistré tel que saisi. Un clinicien responsable doit être affecté et le patient ne doit pas être en permission ; sinon le service refuse.",
  authTitle:"Autorisation de sortie",authority:"Référence de l'autorité (saisie par le clinicien)",needAuthority:"Saisissez la référence de l'autorité.",authorize:"Autoriser la sortie",needPlanned2:"Disponible uniquement après la soumission d'un plan de sortie.",authNote:"L'autorisation exige un droit distinct et marque la consultation comme sortie. Aucune valeur d'autorité n'est proposée.",
  notCertified:"Les détails de la consultation sont affichés tels qu'enregistrés dans votre établissement."}
} as const;
type Dict=(typeof dict)[Locale];

type EmbeddedEncounter={initialContext?:EncounterContext|null;externalBusy?:boolean;onBusyChange?:(busy:boolean)=>void;onCommandComplete?:()=>void;onAccessDenied?:()=>void};
function useEncounter(options:EmbeddedEncounter={}){
 const [patient,assignPatient]=useState(""),[encounter,assignEncounter]=useState("");
 const [revision,setRevision]=useState<number|null>(null),[stage,setStage]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[detail,setDetail]=useState("");
 const [loadedFor,setLoadedFor]=useState("");const [autoLoad,setAutoLoad]=useState(false);
 const epoch=useRef(0),pending=useRef(false),scope=useRef({patient,encounter});scope.current={patient,encounter};
 const retry=useRef<{key:string;commandId:string}|null>(null),minimumRevision=useRef(0),guard=useRef<()=>boolean|Promise<boolean>>(()=>true);
 const handed=useRef<ReturnType<typeof takeEncounterContext>>(null);
 const ids=uuid.test(patient)&&uuid.test(encounter),scopeKey=patient+"/"+encounter;
 const suppliedCurrent=options.initialContext===undefined||!!options.initialContext&&options.initialContext.patient===patient&&options.initialContext.encounter===encounter;
 const base="/api/clinical/longitudinal/"+patient.toLowerCase()+"/"+encounter.toLowerCase();
 const failure=(status:number):Phase=>status===401?"signin":status===403||status===404?"denied":status===409?"conflict":status===400?"invalid":"unavailable";
 const clear=()=>{epoch.current++;setRevision(null);setStage("");setLoadedFor("");setDetail("");setPhase("idle");retry.current=null;minimumRevision.current=0;};
 const change=(next:{patient:string;encounter:string})=>{if(pending.current)return;void Promise.resolve(guard.current()).then(ok=>{if(!ok||pending.current)return;clear();scope.current=next;assignPatient(next.patient);assignEncounter(next.encounter);});};
 const setPatient=(id:string)=>change({patient:id,encounter:""});
 const setEncounter=(id:string)=>change({patient,encounter:id});
 const scrub=(status:number)=>{clear();scope.current={patient:"",encounter:""};assignPatient("");assignEncounter("");setPhase(failure(status));options.onAccessDenied?.();};
 useEffect(()=>{handed.current=options.initialContext===undefined?(takeEncounterContext()??handed.current):options.initialContext;clear();if(!handed.current){scope.current={patient:"",encounter:""};assignPatient("");assignEncounter("");}if(handed.current){const value=handed.current;scope.current=value;assignPatient(value.patient);assignEncounter(value.encounter);setAutoLoad(true);}return()=>{epoch.current++;};},[options.initialContext]);
 const read=useCallback(async():Promise<boolean>=>{
  const request=++epoch.current,original={patient,encounter};setRevision(null);setStage("");setLoadedFor("");
  const current=()=>request===epoch.current&&scope.current.patient===original.patient&&scope.current.encounter===original.encounter;
  const r=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"});
  if(!current())return false;
  if(r.status!==200){if([401,403,404].includes(r.status))scrub(r.status);else setPhase(failure(r.status));return false;}
  const j=await r.json();if(!current())return false;
  if(j.patientId!==patient||j.encounterId!==encounter||!Number.isSafeInteger(j.data?.revision)||j.data.revision<minimumRevision.current||typeof j.data?.stage!=="string"){setPhase("unavailable");return false;}
  setRevision(j.data.revision);setStage(j.data.stage);setLoadedFor(patient+"/"+encounter);minimumRevision.current=0;handed.current=null;return true;
 },[base,patient,encounter]);
 const load=useCallback(async()=>{
  if(pending.current)return;if(!ids){setPhase("invalid");return;}
  setPhase("loading");setDetail("");try{if(await read())setPhase("ready");}catch{setPhase("unavailable");}
 },[ids,read]);
 useEffect(()=>{if(autoLoad&&ids){setAutoLoad(false);void load();}},[autoLoad,ids,load]);
 const command=useCallback(async(route:"encounter-commands"|"adt-commands",operation:string,inputs:Record<string,string>)=>{
  if(!suppliedCurrent||options.externalBusy||pending.current||revision===null||loadedFor!==scopeKey||scope.current.patient!==patient||scope.current.encounter!==encounter)return;
  const request=++epoch.current,original={patient,encounter};const current=()=>request===epoch.current&&scope.current.patient===original.patient&&scope.current.encounter===original.encounter;
  const key=JSON.stringify({patient,encounter,route,operation,inputs,revision});if(retry.current?.key!==key)retry.current={key,commandId:crypto.randomUUID()};
  pending.current=true;setPhase("saving");setDetail("");
  try{
   const r=await fetch(base+"/"+route,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({commandId:retry.current.commandId,expectedRevision:revision,operation,inputs})});
   if(!current())return;
   if(r.status!==200){if([401,403,404].includes(r.status))scrub(r.status);else setPhase(failure(r.status));return;}
   const j=await r.json();if(!current())return;
   if(!Number.isSafeInteger(j.revision)||j.revision!==revision+1){setPhase("unavailable");return;}
   minimumRevision.current=j.revision;setRevision(null);setLoadedFor("");
   if(await read()){retry.current=null;setDetail(String(j.revision));setPhase("done");options.onCommandComplete?.();}
  }catch{if(scope.current.patient===patient&&scope.current.encounter===encounter)setPhase("unavailable");}
  finally{pending.current=false;}
 },[base,read,revision,loadedFor,scopeKey,patient,encounter,options.externalBusy,options.onCommandComplete,suppliedCurrent]);
 useEffect(()=>{const block=(event:MouseEvent)=>{if(pending.current&&(event.target as Element)?.closest?.("a[href]")){event.preventDefault();event.stopPropagation();}};document.addEventListener("click",block,true);return()=>document.removeEventListener("click",block,true);},[]);
 useLayoutEffect(()=>{
  options.onBusyChange?.(phase==="loading"||phase==="saving");
  return ()=>options.onBusyChange?.(false);
 },[phase,options.onBusyChange]);
 return {patient,setPatient,encounter,setEncounter,revision:loadedFor===scopeKey&&suppliedCurrent?revision:null,stage,phase,detail,load,command,guard,scopeKey,busy:!!options.externalBusy||phase==="loading"||phase==="saving"};
}

type Encounter=ReturnType<typeof useEncounter>;

function Context({e,t,prefix,lang,embedded=false}:{e:Encounter;t:Dict;prefix:string;lang:Locale;embedded?:boolean}){
 const message=e.phase==="done"?t.done+" "+e.detail:t[e.phase];
 return <>
  {!embedded&&<fieldset disabled={e.busy} className="form-section" data-columns={2}><legend>{t.patient} · {t.encounter}</legend>
   <PatientPicker id={prefix+"-patient"} lang={lang} value={e.patient} onChange={e.setPatient}/>
   <EncounterPicker id={prefix+"-encounter"} lang={lang} patient={e.patient} value={e.encounter} onChange={e.setEncounter}/>
  </fieldset>}
  <div className={styles.actions}><button type="button" className={act.secondary} disabled={e.busy} onClick={()=>void e.load()}><RefreshCw className={workspace.icon} size={20} aria-hidden="true"/>{t.load}</button></div>
  <div role="status" aria-live="polite" data-encounter-status={e.phase}>{message}</div>
  {e.revision!==null&&<p>{t.stage}: <strong data-encounter-stage={e.stage}>{stateLabel(e.stage,lang)}</strong> · {t.revision}: {e.revision}</p>}
  {e.revision!==null&&prefix==="es"&&<div className={workspace.links}><Link href={screenPath("M04-S03")} onClick={event=>{if(isEncounterNavigation(event))setEncounterContext({patient:e.patient,encounter:e.encounter});}}><ClipboardPlus size={20} aria-hidden="true"/>{t.S03}</Link></div>}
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
 const staff=useStaffDirectory();
 e.guard.current=()=>!(reason||bed||ward||clinician)||confirmAccessible(lang==="fr"?"Changer de consultation effacera les champs de ce formulaire. Enregistrez d’abord les modifications nécessaires. Continuer ?":"Changing encounter will clear this form. Save any changes you need first. Continue?",lang);
 useEffect(()=>{setReason("");setBed("");setWard("");setClinician("");},[e.scopeKey]);
 const active=e.revision===null?t.needLoad:e.stage!=="ACTIVE"?t.needActive:"";
 return <section className={styles.root} lang={lang} data-real-screen-id="M04-S03">
  <div className={styles.head}><div><p className={workspace.context}><Stethoscope size={24} aria-hidden="true"/>{lang==="fr"?"Consultation":"Encounter care"}</p><h1>{t.title}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={v=>setLang(v.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.makerChecker}</p>
  <div className={styles.panel}><Context lang={lang} e={e} t={t} prefix="ad"/></div>
  <div className={styles.panel}><h2>{t.admissionTitle}</h2>
   <fieldset disabled={e.busy} className="form-section" data-columns={2}><legend className="visually-hidden">{t.admissionTitle}</legend>
    <Field lang={lang} label={t.reason} wide><input id="ad-reason" value={reason} maxLength={1000} autoComplete="off" onChange={v=>setReason(v.target.value)}/></Field>
    <WardPicker id="ad-ward" lang={lang} value={ward} onChange={v=>{setWard(v);setBed("");}}/><BedPicker id="ad-bed" lang={lang} ward={ward} value={bed} onChange={setBed}/>
   </fieldset>
   <div className={styles.actions}>
    <Action icon={ClipboardPlus} id="ad-request" label={t.request} reason={active||(reason.trim()?"":t.needReason)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.request_admission",{reason:reason.trim()})}/>
    <Action secondary icon={Check} id="ad-approve" label={t.approve} reason={active} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.approve_admission",{})}/>
    <Action secondary icon={BedDouble} id="ad-propose" label={t.propose} reason={active||(bed?"":t.needBed)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.propose_bed",{bedId:bed})}/>
   </div>
  </div>
  <div className={styles.panel}><h2>{lang==="fr"?"Clinicien responsable":"Responsible clinician"}</h2>
   <p role="note">{lang==="fr"?"Un plan de sortie ne peut être soumis qu’après l’affectation d’un clinicien responsable.":"A discharge plan can only be submitted after a responsible clinician is assigned."}</p>
   <fieldset disabled={e.busy||staff.phase!=="ready"} className="form-section" data-columns={2}><legend className="visually-hidden">{lang==="fr"?"Clinicien responsable":"Responsible clinician"}</legend>
    <Field lang={lang} label={lang==="fr"?"Clinicien":"Clinician"} wide hint={staff.phase==="failed"?(lang==="fr"?"L’annuaire du personnel est indisponible.":"The staff directory is unavailable."):undefined}><select id="ad-clinician" value={clinician} onChange={v=>setClinician(v.target.value)}><option value="">{lang==="fr"?"Choisir un collègue":"Choose a colleague"}</option>{staff.entries.filter(x=>x.userRef).map(x=><option key={x.userRef} value={x.userRef!}>{x.displayName+" - "+x.role}</option>)}</select></Field>
   </fieldset>
   <div className={styles.actions}><Action icon={UserCheck} id="ad-assign" label={lang==="fr"?"Affecter le clinicien responsable":"Assign responsible clinician"} reason={active||(clinician?"":(lang==="fr"?"Choisissez un clinicien.":"Choose a clinician."))} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.assign_clinician",{clinicianId:clinician})}/></div>
  </div>
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}

function WorkbenchHeader({t,lang,setLang,screen,title}:{t:Dict;lang:Locale;setLang:(v:Locale)=>void;screen:"S06"|"S07";title:string}){
 return <><div className={styles.head}><div><p className={workspace.context}><Stethoscope size={24} aria-hidden="true"/>{lang==="fr"?"Consultation":"Encounter care"}</p><h1>{title}</h1></div>
  <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={v=>setLang(v.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div></>;
}

/** M04-S05 alongside the bed board: the encounter transfer request, acceptance and recording commands. */
export function TransferCommandsPanel({lang}:{lang:Locale}){
 const t=dict[lang],e=useEncounter();
 const [ward,setWard]=useState("");
 e.guard.current=()=>!ward||confirmAccessible(lang==="fr"?"Changer de consultation effacera le service choisi. Continuer ?":"Changing encounter will clear the selected ward. Continue?",lang);
 useEffect(()=>{setWard("");},[e.scopeKey]);
 const active=e.revision===null?t.needLoad:e.stage!=="ACTIVE"?t.needActive:"";
 return <section className={styles.panel} lang={lang} aria-label={t.transferTitle}><h2>{t.transferTitle}</h2>
  <p className={styles.muted}>{t.transferNote}</p>
  <Context lang={lang} e={e} t={t} prefix="tf"/>
  <fieldset disabled={e.busy}><WardPicker id="tf-ward" lang={lang} label={t.destWard} value={ward} onChange={setWard}/></fieldset>
  <div className={styles.actions}>
   <Action icon={ArrowRightLeft} id="tf-request" label={t.requestTransfer} reason={active||(ward?"":t.needWardDest)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.request_transfer",{destinationId:ward})}/>
   <Action secondary icon={Check} id="tf-accept" label={t.acceptTransfer} reason={active} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.accept_transfer",{})}/>
   <Action secondary icon={X} id="tf-cancel" label={t.cancelTransfer} reason={active} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.cancel_transfer",{})}/>
   <Action secondary icon={ClipboardCheck} id="tf-record" label={t.recordTransfer} reason={active} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.record_accepted_transfer",{})}/>
  </div></section>;
}

function DischargeJourneyStrip({lang,current,e}:{lang:Locale;current:"M04-S06"|"M04-S07";e:Encounter}){
 const steps=[
  {id:"M04-S06",en:"1. Discharge plan",fr:"1. Plan de sortie"},
  {id:"M05-S02",en:"2. Discharge summary",fr:"2. Note de sortie"},
  {id:"M04-S07",en:"3. Authorize discharge",fr:"3. Autorisation de sortie"},
  {id:"M04-S04",en:"4. Release bed",fr:"4. Libérer le lit"},
  {id:"M19-S04",en:"5. Cashier clearance",fr:"5. Encaissement / solde"},
 ] as const;
 return <nav className={workspace.links} aria-label={lang==="fr"?"Parcours de sortie":"Discharge workflow"} style={{flexWrap:"wrap",marginBottom:"12px"}}>
  {steps.map(step=><Link key={step.id} href={screenPath(step.id)} aria-current={step.id===current?"step":undefined}
   style={step.id===current?{fontWeight:700,textDecoration:"underline"}:undefined}
   onClick={event=>{if(isEncounterNavigation(event)&&uuid.test(e.patient)&&uuid.test(e.encounter))setEncounterContext({patient:e.patient,encounter:e.encounter});}}>
   {lang==="fr"?step.fr:step.en}
  </Link>)}
 </nav>;
}

/** M04-S06. The plan text is the clinician's own; the service enforces the stage, leave and responsible-clinician preconditions. */
export function DischargePlanningWorkbench(){
 const [lang,setLang]=useShellLanguage(),t=dict[lang],e=useEncounter();
 const [plan,setPlan]=useState("");
 e.guard.current=()=>!plan||confirmAccessible(lang==="fr"?"Changer de consultation effacera le plan saisi. Continuer ?":"Changing encounter will clear the entered plan. Continue?",lang);
 useEffect(()=>{setPlan("");},[e.scopeKey]);
 const active=e.revision===null?t.needLoad:e.stage!=="ACTIVE"?t.needActive:"";
 return <section className={styles.root} lang={lang} data-real-screen-id="M04-S06">
  <WorkbenchHeader t={t} lang={lang} setLang={setLang} screen="S06" title={t.planTitle}/>
  <DischargeJourneyStrip lang={lang} current="M04-S06" e={e}/>
  <p className={styles.warning} role="note">{t.planNote}</p>
  <div className={styles.panel}><Context lang={lang} e={e} t={t} prefix="dp"/></div>
  <div className={styles.panel}><h2>{t.planTitle}</h2>
   <Field lang={lang} label={t.plan} required wide><textarea id="dp-plan" rows={6} maxLength={4096} disabled={e.busy} value={plan} onChange={v=>setPlan(v.target.value)}/></Field>
   <div className={styles.actions}><Action icon={Send} id="dp-submit" label={t.submitPlan} reason={active||(plan.trim()?"":t.needPlan)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.submit_discharge_plan",{plan:plan.trim()})}/></div>
  </div>
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}

/** M04-S07. Needs encounter.discharge.authorize at the service; the authority value is entered by the clinician and never defaulted. */
export function DischargeAuthorityWorkbench(){
 const [lang,setLang]=useShellLanguage(),t=dict[lang],e=useEncounter();
 const [authority,setAuthority]=useState("");
 e.guard.current=()=>!authority||confirmAccessible(lang==="fr"?"Changer de consultation effacera la référence saisie. Continuer ?":"Changing encounter will clear the entered reference. Continue?",lang);
 useEffect(()=>{setAuthority("");},[e.scopeKey]);
 const planned=e.revision===null?t.needLoad:e.stage!=="DISCHARGE_PLANNED"?t.needPlanned2:"";
 return <section className={styles.root} lang={lang} data-real-screen-id="M04-S07">
  <WorkbenchHeader t={t} lang={lang} setLang={setLang} screen="S07" title={t.authTitle}/>
  <DischargeJourneyStrip lang={lang} current="M04-S07" e={e}/>
  <p className={styles.warning} role="note">{t.authNote}</p>
  <div className={styles.panel}><Context lang={lang} e={e} t={t} prefix="da"/></div>
  <div className={styles.panel}><h2>{t.authTitle}</h2>
   <Field lang={lang} label={t.authority} required wide><input id="da-authority" disabled={e.busy} value={authority} maxLength={256} autoComplete="off" onChange={v=>setAuthority(v.target.value)}/></Field>
   <div className={styles.actions}><Action icon={ShieldCheck} id="da-submit" label={t.authorize} reason={planned||(authority.trim()?"":t.needAuthority)} busy={e.busy} onClick={()=>void e.command("adt-commands","encounter.authorize_discharge",{authority:authority.trim()})}/></div>
  </div>
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}
