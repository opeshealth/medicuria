"use client";
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import {ChevronDown,History,Search,X} from "lucide-react";
import {screenLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {stateLabel} from "../../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {interpretationText} from "../../../lib/observations/source-reasons.mjs";
import {filterByTimeRange} from "../../../lib/observations/vitals-trend";
import {Badge,Button,FacilityDateTimeInput,Field,Panel,PanelAction,SearchFilterBar,WorklistTable,type Column,type StateProps} from "../../../components/dashboards/kit";
import {PatientContextBar,takeHandedPatient,type PatientVisit} from "../../../components/encounters/PatientContext";
import type {EncounterRow} from "../../../components/shared-pickers/pickers";
import {staffName,useStaffNames} from "../../../components/notes/use-staff-names";
import VitalsTrendChart from "../../../components/observations/VitalsTrendChart";
import "./longitudinal-read.css";

/**
 * Measurements of one visit: the list (M06-S02), the trend (M06-S04) and the correction history of one value (M06-S03, M06-S05).
 * A patient handed over by the previous screen is shown at once; otherwise the shared patient picker asks for one.
 * Values load as soon as a measurement is chosen. Nothing is entered or changed here.
 */
export type LongitudinalScreenId="M06-S02"|"M06-S03"|"M06-S04"|"M06-S05";
type Lang="en"|"fr";
type Phase="idle"|"loading"|"ready"|"login"|"denied"|"unavailable";
type SourceType="DEVICE_VERIFIED"|"MANUAL_ENTRY"|"PATIENT_REPORTED"|"UNTYPED";
type Observation={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;replaces?:string|null;sourceType?:SourceType;interpretation?:string;verifier?:string|null;device?:string|null};
type CorrectionRead={forId:string;phase:Phase;rows:Observation[]};
type ContextProps={contextLocked?:boolean;refreshContext?:number;onContextCleared?:()=>void;onReadBusy?:(busy:boolean)=>void;onSelectedContextChange?:(context:PatientVisit|null)=>void;beforeContextChange?:()=>boolean|Promise<boolean>;onAccessDenied?:()=>void};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
const codePattern=/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const OTHER="other";
/** These two screens sit inside a tab set: the page title is shown once above the tabs, not in each tab. */
const TITLE_ABOVE_TABS:readonly LongitudinalScreenId[]=["M06-S02","M06-S03"];
const MEASUREMENTS:readonly {code:string;en:string;fr:string}[]=[
 {code:"8310-5",en:"Body temperature",fr:"Température corporelle"},
 {code:"8867-4",en:"Heart rate",fr:"Fréquence cardiaque"},
 {code:"9279-1",en:"Respiratory rate",fr:"Fréquence respiratoire"},
 {code:"2708-6",en:"Oxygen saturation (SpO2)",fr:"Saturation en oxygène (SpO2)"},
 {code:"8480-6",en:"Systolic blood pressure",fr:"Pression systolique"},
 {code:"8462-4",en:"Diastolic blood pressure",fr:"Pression diastolique"},
 {code:"2339-0",en:"Blood glucose",fr:"Glycémie"}
];
const copy={
 en:{measurement:"Measurement",choose:"Choose a measurement",other:"Another measurement",code:"Measurement code",codeHint:"For example 8310-5",codeInvalid:"Enter the code as it appears on the measurement list.",show:"Show values",
  pickMeasurement:"Choose a measurement to see its values.",loading:"Loading the measurements.",login:"Your session has ended. Sign in again to continue.",
  denied:"You cannot see this patient's measurements. Choose another patient or ask the ward to assign you.",unavailable:"The measurements could not be loaded. Check the connection and try again.",
  noValues:"No values recorded for this measurement during this visit.",noMatch:"No value matches the filter.",filter:"Filter the values",values:"Values",
  measured:"Measured at",value:"Value",status:"Status",interpretation:"Interpretation",sourceType:"Source type",corrected:"Corrected value",yes:"Yes",no:"No",actions:"Actions",
  sources:{DEVICE_VERIFIED:"Device (staff-attested)",MANUAL_ENTRY:"Manual entry",PATIENT_REPORTED:"Patient reported",UNTYPED:"Not recorded"},
  rangeFrom:"From",rangeTo:"To",rangeInvalid:"The time range is not valid. Nothing is shown until it is fixed.",rangeScope:"The time range applies only to measurements already loaded.",corrections:"Corrected values shown",
  moreAvailable:"There are earlier values.",loadMore:"Show more values",
  showHistory:"Show corrections",historyTitle:"Correction history",close:"Close",historyLoading:"Loading the correction history.",historyEmpty:"This value has never been corrected.",
  historyDenied:"You cannot see the correction history of this value.",historyUnavailable:"The correction history could not be loaded. Check the connection and try again.",
  verifier:"Verified or rejected by",device:"Device reference (staff-attested, not registry-verified)",none:"None"},
 fr:{measurement:"Mesure",choose:"Choisir une mesure",other:"Une autre mesure",code:"Code de la mesure",codeHint:"Par exemple 8310-5",codeInvalid:"Saisissez le code tel qu’il figure dans la liste des mesures.",show:"Afficher les valeurs",
  pickMeasurement:"Choisissez une mesure pour voir ses valeurs.",loading:"Chargement des mesures.",login:"Votre session est terminée. Reconnectez-vous pour continuer.",
  denied:"Vous ne pouvez pas voir les mesures de ce patient. Choisissez un autre patient ou demandez au service de vous l’affecter.",unavailable:"Les mesures n’ont pas pu être chargées. Vérifiez la connexion et réessayez.",
  noValues:"Aucune valeur enregistrée pour cette mesure pendant cette consultation.",noMatch:"Aucune valeur ne correspond au filtre.",filter:"Filtrer les valeurs",values:"Valeurs",
  measured:"Mesuré le",value:"Valeur",status:"Statut",interpretation:"Interprétation",sourceType:"Type de source",corrected:"Valeur corrigée",yes:"Oui",no:"Non",actions:"Actions",
  sources:{DEVICE_VERIFIED:"Appareil (déclaré par le personnel)",MANUAL_ENTRY:"Saisie manuelle",PATIENT_REPORTED:"Déclaré par le patient",UNTYPED:"Non renseigné"},
  rangeFrom:"Du",rangeTo:"Au",rangeInvalid:"La plage horaire n’est pas valide. Rien n’est affiché tant qu’elle n’est pas corrigée.",rangeScope:"La plage horaire s’applique uniquement aux mesures déjà chargées.",corrections:"Valeurs corrigées affichées",
  moreAvailable:"Il existe des valeurs plus anciennes.",loadMore:"Afficher plus de valeurs",
  showHistory:"Voir les corrections",historyTitle:"Historique des corrections",close:"Fermer",historyLoading:"Chargement de l’historique des corrections.",historyEmpty:"Cette valeur n’a jamais été corrigée.",
  historyDenied:"Vous ne pouvez pas voir l’historique des corrections de cette valeur.",historyUnavailable:"L’historique des corrections n’a pas pu être chargé. Vérifiez la connexion et réessayez.",
  verifier:"Vérifié ou rejeté par",device:"Référence d’appareil (déclarée par le personnel, non vérifiée au registre)",none:"Aucune"}
} as const;

const measurementName=(code:string,lang:Lang)=>{const known=MEASUREMENTS.find(m=>m.code===code);return known?known[lang]:code;};
const sameVisit=(a:PatientVisit,b:PatientVisit)=>a.patient===b.patient&&a.encounter===b.encounter;
const visitReady=(v:PatientVisit)=>uuid.test(v.patient)&&uuid.test(v.encounter);
type Refusal="login"|"denied"|"unavailable";
const statusOf=(status:number):Refusal=>status===401?"login":status===403||status===404?"denied":"unavailable";

/** One read of the measurements of a visit. The answer must be about the visit that was asked for, or it is refused. */
async function readVisit<T>(visit:PatientVisit,path:string,resource:string,signal:AbortSignal):Promise<{phase:"ready";data:T}|{phase:Refusal}>{
 const response=await fetch("/api/clinical/longitudinal/"+visit.patient+"/"+visit.encounter+"/"+path,{method:"GET",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal});
 if(response.status!==200)return {phase:statusOf(response.status)};
 if(!response.headers.get("content-type")?.toLowerCase().includes("application/json"))return {phase:"unavailable"};
 const body:unknown=await response.json();
 if(!body||typeof body!=="object"||Array.isArray(body))return {phase:"unavailable"};
 const answer=body as Record<string,unknown>;
 if(answer.patientId!==visit.patient||answer.encounterId!==visit.encounter||answer.resource!==resource||typeof answer.facilityId!=="string"||!uuid.test(answer.facilityId)||!answer.data||typeof answer.data!=="object")return {phase:"unavailable"};
 return {phase:"ready",data:answer.data as T};
}

/** All versions of one corrected reading, so the first value stays visible. */
function CorrectionHistory({history,lang,title,onClose,onRetry}:{history:CorrectionRead;lang:Lang;title:string;onClose:()=>void;onRetry:()=>void}){
 const t=copy[lang],staff=useStaffNames();
 const state:StateProps|undefined=history.phase==="loading"?{kind:"loading",message:t.historyLoading}:history.phase==="login"?{kind:"login",message:t.login}
  :history.phase==="denied"?{kind:"denied",message:t.historyDenied}:history.phase==="unavailable"?{kind:"unavailable",message:t.historyUnavailable,onRetry,lang}
  :history.rows.length?undefined:{kind:"empty",message:t.historyEmpty};
 const columns:Column<Observation>[]=[
  {key:"measured",label:t.measured,render:r=><time dateTime={r.measuredAt}>{showTime(r.measuredAt)}</time>},
  {key:"value",label:t.value,render:r=>r.value+" "+r.unit},
  {key:"status",label:t.status,render:r=><Badge>{stateLabel(r.status,lang)}</Badge>},
  {key:"interpretation",label:t.interpretation,render:r=>interpretationText(r.interpretation,lang)},
  {key:"source",label:t.sourceType,render:r=>r.sourceType?t.sources[r.sourceType]:t.sources.UNTYPED},
  {key:"corrected",label:t.corrected,render:r=>r.replaces?t.yes:t.no},
  {key:"verifier",label:t.verifier,render:r=>r.verifier?staffName(staff,r.verifier,lang):t.none},
  {key:"device",label:t.device,render:r=>r.device??t.none}
 ];
 return <Panel title={t.historyTitle} description={title} icon={History} action={<PanelAction icon={X} onClick={onClose}>{t.close}</PanelAction>}>
  <WorklistTable caption={t.historyTitle} columns={columns} rows={history.rows} rowKey={r=>r.id} clinical state={state}/>
 </Panel>;
}

/**
 * Reads the recorded observations of one visit, page by page, for the trend, verification and correction screens. It writes nothing; the pane beside
 * it sends the commands. Embedded in another page, that page is told of every change of patient and may refuse it.
 */
export default function LongitudinalReadWorkspace({screenId,contextLocked=false,refreshContext=0,onContextCleared,onReadBusy,onSelectedContextChange,beforeContextChange,onAccessDenied}:{screenId:LongitudinalScreenId}&ContextProps){
 useFacilityProfile();
 const [lang]=useShellLanguage(),t=copy[lang];
 const isTrend=screenId==="M06-S04",withHistory=screenId==="M06-S03"||screenId==="M06-S05";
 const [visit,setVisit]=useState<PatientVisit>({patient:"",encounter:""});
 const [choice,setChoice]=useState(""),[draft,setDraft]=useState(""),[code,setCode]=useState(""),[codeError,setCodeError]=useState(false);
 const [phase,setPhase]=useState<Phase>("idle"),[rows,setRows]=useState<Observation[]>([]),[nextCursor,setNextCursor]=useState<string|null>(null),[attempt,setAttempt]=useState(0);
 const [history,setHistory]=useState<CorrectionRead|null>(null);
 const [search,setSearch]=useState(""),[rangeFrom,setRangeFrom]=useState(""),[rangeTo,setRangeTo]=useState("");
 const listRead=useRef<AbortController|null>(null),historyRead=useRef<AbortController|null>(null),pickOnlyVisit=useRef(false);

 // The patient and visit handed over by a worklist row are used at once; the picker is only for a screen opened from the menu.
 useEffect(()=>{
  const handed=takeHandedPatient();
  if(!handed)return;
  pickOnlyVisit.current=!handed.encounter;
  setVisit({patient:handed.patient,encounter:handed.encounter});
 },[]);
 useEffect(()=>()=>{listRead.current?.abort();historyRead.current?.abort();},[]);
 useLayoutEffect(()=>{onReadBusy?.(phase==="loading");return()=>onReadBusy?.(false);},[phase,onReadBusy]);
 useEffect(()=>{onSelectedContextChange?.(visitReady(visit)?visit:null);},[visit,onSelectedContextChange]);

 const forget=useCallback(()=>{listRead.current?.abort();historyRead.current?.abort();setRows([]);setNextCursor(null);setHistory(null);setSearch("");},[]);
 /** Locked while a command is on its way, also when the question about unsaved text is answered later. */
 const locked=useRef(contextLocked);locked.current=contextLocked;
 const changeVisit=useCallback(async(next:PatientVisit)=>{
  if(contextLocked||beforeContextChange&&!await beforeContextChange()||locked.current)return;
  pickOnlyVisit.current=false;forget();setPhase("idle");setVisit(next);
  if(!next.patient){setChoice("");setDraft("");setCode("");setCodeError(false);setRangeFrom("");setRangeTo("");}
  onContextCleared?.();
 },[contextLocked,beforeContextChange,forget,onContextCleared]);
 /** A patient handed over without a visit: when exactly one visit is open, it is chosen for the user. */
 const visitsLoaded=useCallback((list:EncounterRow[],listed?:boolean)=>{
  if(!listed||!pickOnlyVisit.current)return;
  pickOnlyVisit.current=false;
  const open=list.filter(r=>r.stage==="ACTIVE"||r.stage==="DISCHARGE_PLANNED");
  if(open.length===1)setVisit(current=>current.encounter?current:{patient:current.patient,encounter:open[0].encounterId});
 },[]);

 const load=useCallback(async(after?:string)=>{
  if(!visitReady(visit)||!codePattern.test(code))return;
  listRead.current?.abort();const controller=new AbortController();listRead.current=controller;
  if(!after){historyRead.current?.abort();setHistory(null);setPhase("loading");}
  const asked=visit;
  try{
   const result=await readVisit<{observations?:unknown;nextCursor?:unknown}>(asked,"observations?code="+encodeURIComponent(code)+"&limit=50"+(after&&uuid.test(after)?"&afterId="+after:""),"observations",controller.signal);
   if(controller.signal.aborted)return;
   if(result.phase!=="ready"){
    if(result.phase!=="unavailable")onAccessDenied?.();
    onContextCleared?.();setRows([]);setNextCursor(null);setPhase(result.phase);return;
   }
   if(!Array.isArray(result.data.observations)){onContextCleared?.();setRows([]);setNextCursor(null);setPhase("unavailable");return;}
   const page=result.data.observations as Observation[];
   const cursor=typeof result.data.nextCursor==="string"?result.data.nextCursor:null;
   // A further page is added to the values already shown; the same value is never listed twice.
   setRows(previous=>{if(!after)return page;const known=new Set(previous.map(r=>r.id));return [...previous,...page.filter(r=>!known.has(r.id))];});
   setNextCursor(cursor);setPhase("ready");
   onSelectedContextChange?.(asked);
  }catch{if(!controller.signal.aborted){onContextCleared?.();setRows([]);setNextCursor(null);setPhase("unavailable");}}
 },[visit,code,onAccessDenied,onContextCleared,onSelectedContextChange]);
 // Values load when the visit and the measurement are known, and again after a correction or verification was recorded.
 useEffect(()=>{
  if(!visitReady(visit)||!code){setPhase("idle");return;}
  void load();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[visit.patient,visit.encounter,code,attempt,refreshContext]);

 const openHistory=useCallback(async(row:Observation)=>{
  if(!visitReady(visit))return;
  historyRead.current?.abort();const controller=new AbortController();historyRead.current=controller;
  setHistory({forId:row.id,phase:"loading",rows:[]});
  try{
   const result=await readVisit<{lineage?:unknown}>(visit,"observations/"+row.id+"/lineage","lineage",controller.signal);
   if(controller.signal.aborted)return;
   if(result.phase!=="ready"){setHistory({forId:row.id,phase:result.phase,rows:[]});return;}
   setHistory(Array.isArray(result.data.lineage)?{forId:row.id,phase:"ready",rows:result.data.lineage as Observation[]}:{forId:row.id,phase:"unavailable",rows:[]});
  }catch{if(!controller.signal.aborted)setHistory({forId:row.id,phase:"unavailable",rows:[]});}
 },[visit]);

 const chooseMeasurement=(value:string)=>{
  forget();setChoice(value);setCodeError(false);
  if(value===OTHER){setCode("");setPhase("idle");return;}
  setDraft("");setCode(value);
 };
 const submitCode=()=>{
  const value=draft.trim();
  if(!codePattern.test(value)){setCodeError(true);return;}
  setCodeError(false);forget();
  if(value===code)setAttempt(n=>n+1);else setCode(value);
 };

 // The time range is read in the hospital's time, like every time shown in the table.
 const bound=(value:string)=>{if(!value)return null;const date=new Date(value);return Number.isNaN(date.getTime())?null:date.toISOString();};
 const ranged=isTrend?filterByTimeRange(rows,bound(rangeFrom),bound(rangeTo)):{rows,invalid:false};
 const term=search.trim().toLowerCase();
 const shown=ranged.rows.filter(r=>!term||[measurementName(r.code,lang),r.value,r.unit,showTime(r.measuredAt),stateLabel(r.status,lang),r.sourceType?t.sources[r.sourceType]:""].join(" ").toLowerCase().includes(term));
 const historyRow=history?rows.find(r=>r.id===history.forId)??null:null;

 const columns:Column<Observation>[]=[
  {key:"measured",label:t.measured,render:r=><time dateTime={r.measuredAt}>{showTime(r.measuredAt)}</time>},
  {key:"measurement",label:t.measurement,render:r=>measurementName(r.code,lang)},
  {key:"value",label:t.value,render:r=>r.value+" "+r.unit},
  {key:"status",label:t.status,render:r=><Badge>{stateLabel(r.status,lang)}</Badge>},
  {key:"interpretation",label:t.interpretation,render:r=>interpretationText(r.interpretation,lang)},
  {key:"source",label:t.sourceType,render:r=>r.sourceType?t.sources[r.sourceType]:t.sources.UNTYPED},
  ...(isTrend||withHistory?[{key:"corrected",label:t.corrected,render:(r:Observation)=>r.replaces?t.yes:t.no}]:[]),
  ...(withHistory?[{key:"actions",label:t.actions,render:(r:Observation)=><Button variant="quiet" icon={History} disabled={contextLocked} onClick={()=>void openHistory(r)}>{t.showHistory}</Button>}]:[])
 ];
 const listState:StateProps|undefined=phase==="loading"?{kind:"loading",message:t.loading}:phase==="login"?{kind:"login",message:t.login}
  :phase==="denied"?{kind:"denied",message:t.denied}:phase==="unavailable"?{kind:"unavailable",message:t.unavailable,onRetry:()=>setAttempt(n=>n+1),lang}
  :phase==="idle"?{kind:"empty",message:t.pickMeasurement}:rows.length===0?{kind:"empty",message:t.noValues}:shown.length===0&&!ranged.invalid?{kind:"empty",message:t.noMatch}:undefined;

 return <section className="syn-long" data-real-screen-id={screenId} data-clinical-status={phase} lang={lang}>
  {!TITLE_ABOVE_TABS.includes(screenId)&&<h1>{screenLabel(screenId,lang)}</h1>}
  <PatientContextBar idPrefix="lr" lang={lang} patient={visit.patient} encounter={visit.encounter} disabled={contextLocked||phase==="loading"} onChange={next=>{if(!sameVisit(next,visit))void changeVisit(next);}} onVisitsLoaded={visitsLoaded}/>
  {visitReady(visit)&&<Panel title={t.values}>
   <form className="syn-long-controls" noValidate onSubmit={event=>{event.preventDefault();submitCode();}}>
    <Field label={t.measurement} lang={lang}><select value={choice} disabled={contextLocked} onChange={event=>chooseMeasurement(event.target.value)}>
     <option value="">{t.choose}</option>
     {MEASUREMENTS.map(m=><option key={m.code} value={m.code}>{m[lang]}</option>)}
     <option value={OTHER}>{t.other}</option>
    </select></Field>
    {choice===OTHER&&<>
     <Field label={t.code} lang={lang} hint={t.codeHint} error={codeError?t.codeInvalid:null}><input type="text" value={draft} disabled={contextLocked} onChange={event=>setDraft(event.target.value)} maxLength={128} autoComplete="off" spellCheck={false}/></Field>
     <div className="syn-long-submit"><Button type="submit" variant="primary" icon={Search} disabled={contextLocked||phase==="loading"}>{t.show}</Button></div>
    </>}
   </form>
   {isTrend&&phase==="ready"&&rows.length>0&&<>
    <div className="syn-long-controls">
     <FacilityDateTimeInput label={t.rangeFrom} lang={lang} value={rangeFrom} onChange={setRangeFrom}/>
     <FacilityDateTimeInput label={t.rangeTo} lang={lang} value={rangeTo} onChange={setRangeTo}/>
    </div>
    <p className="form-note">{t.rangeScope} {t.corrections}: {ranged.rows.filter(r=>r.replaces).length}</p>
    {ranged.invalid&&<p className="field-error" role="alert">{t.rangeInvalid}</p>}
    <VitalsTrendChart rows={ranged.rows} locale={lang}/>
   </>}
   {phase==="ready"&&rows.length>0&&<SearchFilterBar query={search} onQueryChange={setSearch} placeholder={t.filter} totalCount={ranged.rows.length} filteredCount={shown.length} lang={lang}/>}
   <WorklistTable caption={code?measurementName(code,lang):t.values} columns={columns} rows={shown} rowKey={r=>r.id} clinical state={listState}/>
   {phase==="ready"&&nextCursor&&<div className="syn-long-more"><p role="status" className="form-note">{t.moreAvailable}</p><Button icon={ChevronDown} onClick={()=>void load(nextCursor)}>{t.loadMore}</Button></div>}
  </Panel>}
  {history&&<CorrectionHistory history={history} lang={lang} onClose={()=>{historyRead.current?.abort();setHistory(null);}} onRetry={()=>{if(historyRow)void openHistory(historyRow);}}
   title={historyRow?measurementName(historyRow.code,lang)+" · "+historyRow.value+" "+historyRow.unit+" · "+showTime(historyRow.measuredAt):t.historyTitle}/>}
 </section>;
}
