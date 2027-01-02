"use client";
/** Ward rounds bed by bed: who was seen, when, and when the next round is due. */
import {uuidV4} from "../../lib/uuid";
import {BedMark} from "../ui/BedMark";
import {Activity,AlertTriangle,CheckCircle2,ClipboardCheck,Clock,FileText,HeartPulse,Pill,RefreshCw,Send} from "lucide-react";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {bff} from "../../lib/clinical-bff";
import {showTime} from "../../lib/facility-profile";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {CareChartLink} from "../care-chart/CareChartLink";
import {serverMessage} from "../../lib/clinical/server-message";
import {checksWords} from "../../lib/nursing/round-checks.mjs";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import bb from "./bed-board.module.css";
import {DetailPanel} from "../ui/DetailPanel";
import {PrintRowsButton} from "../drawn-support/PrintRowsButton";

type Locale="en"|"fr";

export type RoundBed={
 bedId:string;
 bed:string;
 room?:string;
 patientId:string|null;
 encounterId:string|null;
 lastRoundAt?:string|null;
 lastRoundBy?:string|null;
 nextRoundDueAt?:string|null;
 lastNews2?:number|null;
 meta?:{evs?:string;iso?:string;acuity?:string}|null;
};

type RoundEntry={
 roundId:string;
 wardId:string;
 bedId:string;
 bed:string;
 patientId:string|null;
 encounterId:string|null;
 roundType:"NURSING_HOURLY"|"SHIFT_SAFETY"|"PHYSICIAN_ROUND"|"MULTIDISCIPLINARY";
 recordedAt:string;
 recordedBy:string;
 /** null: nobody was asked. */
 checks:Record<"pain"|"position"|"potty"|"possessions"|"ivSite"|"skinFalls",boolean|null>;
 painScore:number|null;
 news2Score:number|null;
 escalationNeeded:boolean;
 note:string;
};

const ROUND_TYPES=[
 {id:"NURSING_HOURLY",en:"Hourly Nursing Round (4Ps)",fr:"Tournée infirmière horaire (4P)"},
 {id:"SHIFT_SAFETY",en:"Shift Safety Round",fr:"Tournée sécurité de poste"},
 {id:"PHYSICIAN_ROUND",en:"Physician Ward Round",fr:"Visite médicale de service"},
 {id:"MULTIDISCIPLINARY",en:"Multidisciplinary Ward Round",fr:"Visite multidisciplinaire"},
] as const;

const CHECK_ITEMS=[
 {key:"pain",en:"Pain assessed & controlled",fr:"Douleur évaluée et soulagée"},
 {key:"position",en:"Position & pressure relief",fr:"Positionnement et prévention d'escarres"},
 {key:"potty",en:"Toileting & hydration",fr:"Élimination et hydratation"},
 {key:"possessions",en:"Call bell, rails & belongings",fr:"Sonnette, barrières et effets à portée"},
 {key:"ivSite",en:"IV lines, dressings & infusions",fr:"Voies veineuses, pansements et perfusions"},
 {key:"skinFalls",en:"Skin integrity & fall precautions",fr:"État cutané et prévention des chutes"},
] as const;

const dict={
 en:{
  title:"Nursing & multidisciplinary ward rounds",
  subtitle:"Intentional bedside rounding tracker with 4Ps safety checklist, NEWS2 check, and signed shift log.",
  noOccupied:"No occupied beds in this ward right now.",
  overdue:"Overdue",
  dueSoon:"Due soon",
  onTrack:"On track",
  unrounded:"Not rounded yet",
  noFrequency:"Round frequency not set up",
  selectBed:"Select a bed to record a round",
  roundType:"Round type",
  checklist:"Bedside safety checks (4Ps & clinical safety)",
  pain:"Pain score (0–10)",
  news2:"Bedside NEWS2",
  escalate:"Flag for immediate medical escalation",
  note:"Bedside round note",
  notePlaceholder:"Document patient comfort, vitals trend, wound/IV status, or plan updates…",
  needSafetyNote:"Enter a bedside note (min. 5 characters) explaining any unchecked safety item, Pain >= 7, or NEWS2 >= 5.",
  news2HighWarn:"NEWS2 >= 7: Urgent medical review & escalation recommended.",
  submit:"Sign & save ward round",
  saving:"Saving round…",
  leftBed:"This patient has left this bed. What you typed is still here; it is not written for the next patient.",
  saved:"Ward round recorded and next round timer updated.",
  logTitle:"Recent ward round log",
  noLog:"No rounds recorded for this ward yet.",
  bed:"Bed",
  patient:"Patient",
  type:"Type",
  clinician:"Recorded by",painShort:"Pain",staffUnknown:"Staff member",
  time:"Time",
  checks:"Checks",
  summary:"Notes & score",
  escalationBadge:"Escalation flagged",
  refresh:"Refresh",
  lastRound:"Last round",
  nextDue:"Next due",
  chart:"Chart",
  vitals:"Vitals",
  mar:"MAR",
 },
 fr:{
  title:"Tournées infirmières et visites de service",
  subtitle:"Suivi des tournées intentionnelles au chevet avec liste sécurité 4P, NEWS2 et journal signé.",
  noOccupied:"Aucun lit occupé dans ce service actuellement.",
  overdue:"En retard",
  dueSoon:"Bientôt due",
  onTrack:"À jour",
  unrounded:"Non encore visité",
  noFrequency:"Fréquence des tournées non configurée",
  selectBed:"Sélectionnez un lit pour enregistrer une tournée",
  roundType:"Type de tournée",
  checklist:"Contrôles de sécurité au chevet (4P et clinique)",
  pain:"Score douleur (0–10)",
  news2:"NEWS2 au chevet",
  escalate:"Signaler une escalade médicale immédiate",
  note:"Note de tournée au chevet",
  notePlaceholder:"Confort du patient, évolution des constantes, pansement/voie veineuse ou conduite à tenir…",
  needSafetyNote:"Saisissez une note au chevet (min. 5 caractères) si un contrôle 4P est décoché ou si Douleur >= 7 ou NEWS2 >= 5.",
  news2HighWarn:"NEWS2 >= 7 : avis médical urgent et escalade recommandés.",
  submit:"Signer et enregistrer la tournée",
  saving:"Enregistrement…",
  leftBed:"Ce patient a quitté ce lit. Votre saisie est conservée ; elle n’est pas notée pour le patient suivant.",
  saved:"Tournée enregistrée et prochaine échéance mise à jour.",
  logTitle:"Journal récent des tournées du service",
  noLog:"Aucune tournée enregistrée pour ce service.",
  bed:"Lit",
  patient:"Patient",
  type:"Type",
  clinician:"Enregistré par",painShort:"Douleur",staffUnknown:"Membre du personnel",
  time:"Heure",
  checks:"Contrôles",
  summary:"Observations et score",
  escalationBadge:"Escalade signalée",
  refresh:"Actualiser",
  lastRound:"Dernière tournée",
  nextDue:"Prochaine échéance",
  chart:"Dossier",
  vitals:"Constantes",
  mar:"Administration",
 },
} as const;

function dueStatus(nextDueIso:string|null|undefined,nowMs:number):"overdue"|"soon"|"ok"|"none"{
 if(!nextDueIso)return "none";
 const diffMin=(Date.parse(nextDueIso)-nowMs)/60000;
 if(!Number.isFinite(diffMin))return "none";
 if(diffMin<0)return "overdue";
 if(diffMin<=20)return "soon";
 return "ok";
}

export function WardRoundsPanel({
 wardId,
 wardLabel,
 beds,
 lang,
 initialPatient,
 onRoundRecorded,
}:{
 wardId:string;
 wardLabel:string;
 beds:RoundBed[];
 lang:Locale;
 /** The patient the user came with (hand-over or the bed chosen on the board): their bed is selected once the beds are loaded. */
 initialPatient?:string;
 onRoundRecorded?:()=>Promise<void>|void;
}){
 const t=dict[lang];
 const occupied=useMemo(()=>beds.filter(b=>Boolean(b.patientId)),[beds]);
 const [selectedBedId,setSelectedBedId]=useState<string>("");
 const [rounds,setRounds]=useState<RoundEntry[]>([]);
 const [loading,setLoading]=useState(false);
 const [saving,setSaving]=useState(false);
 const [notice,setNotice]=useState("");
 const [roundType,setRoundType]=useState<RoundEntry["roundType"]>("NURSING_HOURLY");
 const [checks,setChecks]=useState({pain:true,position:true,potty:true,possessions:true,ivSite:true,skinFalls:true});
 const [painScore,setPainScore]=useState("");
 const [news2Score,setNews2Score]=useState("");
 const [escalationNeeded,setEscalationNeeded]=useState(false);
 const [note,setNote]=useState("");
 /** Pain and NEWS2 are measured at the bed: they start empty, never with a usual value or the last score. Nothing written for one patient stays for the next. */
 const clearRound=useCallback(()=>{
  setPainScore("");setNews2Score("");setEscalationNeeded(false);setNote("");
  setChecks({pain:true,position:true,potty:true,possessions:true,ivSite:true,skinFalls:true});
 },[]);
 /** Something was entered: the form then belongs to the patient it was begun for, whoever is in the bed after the board is read again. */
 const begun=painScore!==""||news2Score!==""||escalationNeeded||note.trim()!==""||Object.values(checks).some(v=>!v);
 const inHand=useRef<{ward:string;bed:RoundBed|null}>({ward:"",bed:null});
 const roundIntent=useRef<Record<string,string>>({});
 const staff=useStaffDirectory();

 // Fenced by ward: a slow reply for the previous ward is dropped, and the log clears at once when the ward changes.
 const roundsEpoch=useRef(0);
 const loadRounds=useCallback(async()=>{
  const epoch=++roundsEpoch.current;
  if(!wardId){setRounds([]);return;}
  setLoading(true);
  const r=await bff<{rounds:RoundEntry[]}>("beds","GET","rounds/"+wardId);
  if(epoch!==roundsEpoch.current)return;
  if(r.ok&&Array.isArray(r.data.rounds))setRounds(r.data.rounds.filter(x=>x.wardId===wardId));
  else{setRounds([]);setNotice(serverMessage(r.ok?"invalid_response":r.error,lang));}
  setLoading(false);
 },[wardId,lang]);
 useEffect(()=>{setRounds([]);},[wardId]);

 useEffect(()=>{void loadRounds();},[loadRounds]);

 const appliedInitial=useRef("");
 useEffect(()=>{
  // The patient the user came with wins once; after that the user's own choice stays.
  const want=initialPatient?.toLowerCase()??"";
  if(want&&want!==appliedInitial.current){
   const theirs=occupied.find(b=>b.patientId?.toLowerCase()===want);
   if(theirs){
    appliedInitial.current=want;
    if(theirs.bedId!==selectedBedId){
     setSelectedBedId(theirs.bedId);
     clearRound();
    }
    return;
   }
  }
  // What was typed for a patient who left the bed stays on the page until it is saved or another bed is chosen.
  if(begun&&inHand.current.ward===wardId&&inHand.current.bed?.bedId===selectedBedId)return;
  if(!occupied.length){setSelectedBedId("");return;}
  if(!occupied.some(b=>b.bedId===selectedBedId)){
   const firstDue=occupied.find(b=>dueStatus(b.nextRoundDueAt,Date.now())==="overdue")??occupied[0];
   setSelectedBedId(firstDue.bedId);
   clearRound();
  }
 },[occupied,selectedBedId,initialPatient,clearRound,begun,wardId]);

 const allPids=useMemo(()=>{
  const s=new Set<string>();
  for(const b of occupied)if(b.patientId)s.add(b.patientId);
  for(const r of rounds)if(r.patientId)s.add(r.patientId);
  return [...s];
 },[occupied,rounds]);
 const who=usePatientIdentities(allPids);

 const inBed=occupied.find(b=>b.bedId===selectedBedId)??null;
 const held=begun&&inHand.current.ward===wardId&&inHand.current.bed?.bedId===selectedBedId?inHand.current.bed:null;
 const leftBed=!!held&&held.encounterId!==inBed?.encounterId;
 const selectedBed=leftBed?held:inBed;
 inHand.current={ward:wardId,bed:selectedBed};
 const nowMs=Date.now();
 const overdueCount=occupied.filter(b=>dueStatus(b.nextRoundDueAt,nowMs)==="overdue").length;

 const parsedPain=painScore.trim()===""?null:Number(painScore);
 const parsedNews2=news2Score.trim()===""?null:Number(news2Score);
 const anyUnchecked=Object.values(checks).some(v=>!v);
 const noteRequired=anyUnchecked||(parsedPain!==null&&parsedPain>=7)||(parsedNews2!==null&&parsedNews2>=5);
 const news2Critical=parsedNews2!==null&&parsedNews2>=7;

 // Below 960px the split stacks, so a bed the nurse picks opens its rounding form in the detail panel instead of under the bed list.
 // From 960px the form stays beside the list.
 const [sheetOpen,setSheetOpen]=useState(false),[narrow,setNarrow]=useState(false);
 useEffect(()=>{
  if(typeof window.matchMedia!=="function")return;
  const query=window.matchMedia("(max-width:959.98px)");
  const sync=()=>setNarrow(query.matches);
  sync();query.addEventListener("change",sync);
  return()=>query.removeEventListener("change",sync);
 },[]);
 const selectBed=(b:RoundBed)=>{
  setSheetOpen(true);
  setSelectedBedId(b.bedId);
  if(b.bedId!==selectedBedId||leftBed)clearRound(); // the same bed with another patient is a new round
  setNotice("");
 };

 /** The selected patient's work on another screen; the patient and the stay travel in memory, never in the address. */
 const bedsideNav=(target:"M05-S01"|"M06-S01"|"M09-S01",label:React.ReactNode)=>{
  if(!selectedBed?.patientId)return null;
  return <PatientTaskLink screen={target} patient={selectedBed.patientId} encounter={selectedBed.encounterId} className="button-secondary b">{label}</PatientTaskLink>;
 };

 const submitRound=async(e:React.FormEvent)=>{
  e.preventDefault();
  if(!wardId||!selectedBed||saving)return;
  if(noteRequired&&note.trim().length<5){
   setNotice(t.needSafetyNote);
   return;
  }
  setSaving(true);
  setNotice("");
  // One command id per round being recorded: a retry after a lost reply replays instead of recording the round twice.
  const intent=[selectedBed.bedId,selectedBed.encounterId,roundType,JSON.stringify(checks),parsedPain,parsedNews2,escalationNeeded,note.trim()].join("|");
  const commandId=(roundIntent.current[intent]??=uuidV4());
  const r=await bff<{roundId:string;replay:boolean}>("beds","POST","rounds/"+wardId,{
   idempotencyKey:commandId,
   body:{
    commandId,
    bedId:selectedBed.bedId,
    ...(selectedBed.encounterId?{encounterId:selectedBed.encounterId}:{}),
    roundType,
    checkPain:checks.pain,checkPosition:checks.position,checkToileting:checks.potty,
    checkPossessions:checks.possessions,checkIvSite:checks.ivSite,checkSkinFalls:checks.skinFalls,
    painScore:parsedPain,
    news2Score:parsedNews2,
    escalationNeeded,
    note:note.trim(),
   },
  });
  setSaving(false);
  if(r.ok)delete roundIntent.current[intent];
  if(!r.ok){
   setNotice(serverMessage(r.error,lang));
   return;
  }
  clearRound();
  setNotice(t.saved);
  if(typeof window!=="undefined")window.dispatchEvent(new Event("medicuria:ward-rounds-changed"));
  await loadRounds();
  await onRoundRecorded?.();
 };

 const roundTypeLabel=(code:RoundEntry["roundType"])=>ROUND_TYPES.find(x=>x.id===code)?.[lang]??code;

 return <section className={bb.roundsRoot} aria-label={t.title}>
  <div className={bb.roundsHeader}>
   <div>
    <h3 className={bb.roundsTitle}><ClipboardCheck size={18} aria-hidden="true"/>{t.title} — {wardLabel}</h3>
    <p className={bb.roundsSub}>{t.subtitle}</p>
   </div>
   <div className={bb.roundsHeaderMeta}>
    <span>{occupied.length} {lang==="fr"?"patients hospitalisés":"occupied beds"}</span>
    <span aria-hidden="true">·</span>
    <span className={overdueCount>0?bb.textDanger:bb.textGood}>{overdueCount} {t.overdue.toLowerCase()}</span>
    <button type="button" className={bb.subtleBtn} onClick={()=>void loadRounds()} disabled={loading}>
     <RefreshCw size={14} aria-hidden="true"/>{t.refresh}
    </button>
   </div>
  </div>

  {notice&&<p className={bb.roundsNotice} role="status" aria-live="polite">{notice}</p>}

  {!occupied.length&&!selectedBed?<p className={bb.roundsEmpty} role="status">{t.noOccupied}</p>:<div className={bb.roundsSplit}>
   {/* Left: Occupied Beds Rounding Queue */}
   <div className={bb.roundsBedList} role="list" aria-label={t.selectBed}>
    {occupied.map(b=>{
     const ds=dueStatus(b.nextRoundDueAt,nowMs);
     const isSel=b.bedId===selectedBedId;
     const statusLabel=ds==="overdue"?t.overdue:ds==="soon"?t.dueSoon:ds==="ok"?t.onTrack:t.noFrequency;
     return <button key={b.bedId} type="button" role="listitem" className={bb.roundBedBtn} aria-pressed={isSel} data-due={ds} onClick={()=>selectBed(b)}>
      <div className={bb.roundBedTop}>
       <span className={bb.roundBedCode}><BedMark/>{b.bed}{b.room?` · ${b.room}`:""}</span>
       <span className={bb.roundDueTag} data-due={ds}><Clock size={12} aria-hidden="true"/>{statusLabel}</span>
      </div>
      <div className={bb.roundBedPatient}>{b.patientId?patientLabel(who[b.patientId],lang):"—"}</div>
      <div className={bb.roundBedMeta}>
       <span>{t.lastRound}: {b.lastRoundAt?showTime(b.lastRoundAt):"—"}</span>
       {b.lastNews2!=null&&<><span aria-hidden="true">·</span><span><HeartPulse size={12} aria-hidden="true"/> NEWS2 {b.lastNews2}</span></>}
       {b.meta?.iso&&b.meta.iso!=="NONE"&&<><span aria-hidden="true">·</span><span>{lang==="fr"?"Isolement":"Iso"}: {b.meta.iso}</span></>}
      </div>
     </button>;
    })}
   </div>

   {/* Right: Structured Bedside Rounding Form */}
   {(()=>{const roundForm=<>
   {narrow&&notice&&<p className={bb.roundsNotice} role="status">{notice}</p>}
   {selectedBed&&<form className={bb.roundForm} onSubmit={e=>void submitRound(e)}>
    <div className={bb.roundFormHead}>
     <div className={bb.roundFormTopRow}>
      <strong><BedMark/>{selectedBed.bed} — {selectedBed.patientId?patientLabel(who[selectedBed.patientId],lang):"—"}</strong>
      <div className={bb.bedsideRow}>
       {bedsideNav("M05-S01",<><FileText size={13} aria-hidden="true"/>{t.chart}</>)}
       {bedsideNav("M06-S01",<><Activity size={13} aria-hidden="true"/>{t.vitals}</>)}
       {bedsideNav("M09-S01",<><Pill size={13} aria-hidden="true"/>{t.mar}</>)}
       {selectedBed.patientId&&<CareChartLink patient={selectedBed.patientId} encounter={selectedBed.encounterId} lang={lang} className="button-secondary b" iconSize={13}/>}
      </div>
     </div>
     <span className={bb.roundFormMeta}>
      {selectedBed.lastRoundAt?`${t.lastRound}: ${showTime(selectedBed.lastRoundAt)}`:t.unrounded}
      {selectedBed.nextRoundDueAt?` · ${t.nextDue}: ${showTime(selectedBed.nextRoundDueAt)}`:""}
     </span>
    </div>

    {leftBed&&<p className={bb.readOnlyGuard} role="alert"><AlertTriangle size={16} aria-hidden="true"/><span>{t.leftBed}</span></p>}
    <div className={bb.roundFieldGrid}>
     <label className={bb.roundField}>
      <span>{t.roundType}</span>
      <select value={roundType} onChange={e=>setRoundType(e.target.value as RoundEntry["roundType"])}>
       {ROUND_TYPES.map(rt=><option key={rt.id} value={rt.id}>{rt[lang]}</option>)}
      </select>
     </label>
     <label className={bb.roundField}>
      <span>{t.pain}</span>
      <input type="number" min={0} max={10} value={painScore} onChange={e=>setPainScore(e.target.value)}/>
     </label>
     <label className={bb.roundField}>
      <span>{t.news2}</span>
      <input type="number" min={0} max={20} value={news2Score} onChange={e=>{const val=e.target.value;setNews2Score(val);if(val!==""&&Number(val)>=7)setEscalationNeeded(true);}} placeholder="0–20"/>
     </label>
    </div>

    {news2Critical&&<p className={bb.readOnlyGuard} role="alert"><AlertTriangle size={16} aria-hidden="true"/><span>{t.news2HighWarn}</span></p>}

    <fieldset className={bb.roundChecks}>
     <legend>{t.checklist}</legend>
     <div className={bb.roundCheckGrid}>
      {CHECK_ITEMS.map(item=><label key={item.key} className={bb.roundCheckItem}>
       <input type="checkbox" checked={checks[item.key]} onChange={e=>setChecks(prev=>({...prev,[item.key]:e.target.checked}))}/>
       <span>{item[lang]}</span>
      </label>)}
     </div>
    </fieldset>

    <label className={bb.roundEscalate}>
     <input type="checkbox" checked={escalationNeeded} onChange={e=>setEscalationNeeded(e.target.checked)}/>
     <AlertTriangle size={15} aria-hidden="true"/>
     <span>{t.escalate}</span>
    </label>

    <label className={bb.roundField}>
     <span>{t.note}{noteRequired?" *":""}</span>
     <textarea rows={3} maxLength={800} value={note} onChange={e=>setNote(e.target.value)} placeholder={t.notePlaceholder} required={noteRequired}/>
     {noteRequired&&note.trim().length<5&&<small className={bb.textDanger}>{t.needSafetyNote}</small>}
    </label>

    <div className={bb.roundSubmitRow}>
     <button type="submit" className="button" disabled={saving||(noteRequired&&note.trim().length<5)}>
      <Send size={15} aria-hidden="true"/>{saving?t.saving:t.submit}
     </button>
    </div>
   </form>}
   </>;
   return narrow?<DetailPanel open={sheetOpen&&!!selectedBed} onClose={()=>setSheetOpen(false)} closeLabel={lang==="fr"?"Fermer":"Close"} wide
    title={selectedBed?<><BedMark/>{selectedBed.bed+" — "+(selectedBed.patientId?patientLabel(who[selectedBed.patientId],lang):"—")}</>:t.selectBed}>{roundForm}</DetailPanel>:roundForm;})()}
  </div>}

  {/* Ward Rounding Audit Log */}
  <div className={bb.roundsLogSection}>
   <h4>{t.logTitle}</h4>
   <PrintRowsButton lang={lang} disabled={!rounds.length} make={()=>({title:t.logTitle,cols:[t.time,t.bed,t.patient,t.type,t.checks,t.clinician,t.summary],
    rows:rounds.map(r=>[showTime(r.recordedAt),{text:r.bed,strong:true},r.patientId?patientLabel(who[r.patientId],lang):null,roundTypeLabel(r.roundType),checksWords(r.checks,lang),staff.find(r.recordedBy)?.displayName??t.staffUnknown,
     {text:r.note||null,note:[r.painScore!=null&&t.painShort+" "+r.painScore+"/10",r.news2Score!=null&&"NEWS2 "+r.news2Score].filter(Boolean).join(" · ")||null}])})}/>
   {!rounds.length?<p className={bb.roundsEmpty}>{t.noLog}</p>:<div className="list-rows-wrap">
    <table className="list-rows">
     <thead>
      <tr>
       <th scope="col">{t.time}</th>
       <th scope="col"><BedMark/>{t.bed}</th>
       <th scope="col">{t.patient}</th>
       <th scope="col">{t.type}</th>
       <th scope="col">{t.checks}</th>
       <th scope="col">{t.clinician}</th>
       <th scope="col">{t.summary}</th>
      </tr>
     </thead>
     <tbody>
      {rounds.slice(0,20).map(r=>{
       return <tr key={r.roundId} data-escalated={r.escalationNeeded||undefined} className={r.escalationNeeded?bb.roundEscalated:undefined}>
        <td data-label={t.time} data-time="">{showTime(r.recordedAt)}</td>
        <td data-label={t.bed} data-time=""><strong><BedMark/>{r.bed}</strong></td>
        <td data-label={t.patient} data-primary="">{r.patientId?patientLabel(who[r.patientId],lang):"—"}</td>
        <td data-label={t.type}>{roundTypeLabel(r.roundType)}</td>
        <td data-label={t.checks} data-time="">{Object.values(r.checks).some(v=>v!==null)&&<CheckCircle2 size={13} aria-hidden="true"/>} {checksWords(r.checks,lang)}</td>
        <td data-label={t.clinician}>{staff.find(r.recordedBy)?.displayName??t.staffUnknown}</td>
        <td data-label={t.summary}>
         <div className={bb.roundLogSummary}>
          <span>{r.note||"—"}</span>
          <span className={bb.roundLogMeta}>
           {r.painScore!=null?`${t.painShort} ${r.painScore}/10`:""}
           {r.painScore!=null&&r.news2Score!=null?" · ":""}
           {r.news2Score!=null?`NEWS2 ${r.news2Score}`:""}
           {r.escalationNeeded?` · ${t.escalationBadge}`:""}
          </span>
         </div>
        </td>
       </tr>;
      })}
     </tbody>
    </table>
   </div>}
  </div>
 </section>;
}
