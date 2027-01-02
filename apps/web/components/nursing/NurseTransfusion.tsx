"use client";
/**
 * The nurse's bedside transfusion steps, as drawn (3-nurse.html, ward round blood task): the bag
 * (ID, group, expiry), the identity and consent ticks, the pre-transfusion vital signs, the second
 * staff check, Start, the 15-minute check, Finished, and Stop for a reaction.
 *
 * Wired to the existing M15 blood service through its BFF (/api/blood-bank/proxy, lib/blood-bank),
 * the same calls BloodBankWorkbench M15-S05 (bedside verification) and M15-S06 (monitoring) make:
 * units list, BEDSIDE_CHECK (twice, by two different signed-in staff unless the hospital lets one person do both), ADMINISTER,
 * RECORD_OBSERVATION, COMPLETE_TRANSFUSION and REPORT_REACTION, each with its expected version and
 * one command number per step, kept until a clear answer has come (unansweredSteps). M15 stays gated: when the service refuses (module not authorised, no
 * privilege), the refusal is shown in words and nothing is recorded here.
 *
 * Honest limits, in the open on the screen: the second check is recorded by the second staff member
 * signed in as themselves (the service takes the checker from the sign-in; a PIN typed by the first
 * nurse cannot attest as someone else, and no PIN endpoint exists), so no PIN is asked for. The
 * consent tick is a bedside checklist tick on this screen only; the recorded acts are the checks,
 * the start, the observations, the finish and any reaction report. Pre-transfusion vital signs are
 * recorded on the vital-signs screen, linked below.
 */
import {DateInput} from "../ui/DateInput";
import {useCallback,useEffect,useRef,useState,type RefObject} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {CheckCheck,Droplet,Play,ShieldAlert,UserSearch} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime} from "../../lib/facility-profile";
import {refusedMessage,serverMessage} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {allUnits,api,lateReactionPossible,ref,uuid,type Unit} from "../../lib/blood-bank/client";
import {byRule,useBloodOptions} from "../../lib/blood-bank/options";
import {bagAsRead,compareIdentity,productWords,readWristband,shortRecord,transfusionTyped,unansweredSteps} from "../../lib/blood-bank/bedside";
import {facilityInputToIso} from "../dashboards/kit/index";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {CriticalAlert,CriticalAlerts,confirmAccessible} from "../dashboards/kit/index";
import s from "./nurse-triage.module.css";
import c from "./nurse-carry-out.module.css";

type Lang="en"|"fr";
/** ISBT haemovigilance vocabulary of M15-S06 (service accepts exactly these codes). */
const REACTION_CATEGORIES:Record<string,{en:string;fr:string}> ={
 FEBRILE_NON_HAEMOLYTIC:{en:"Febrile non-haemolytic reaction",fr:"Réaction fébrile non hémolytique"},ALLERGIC:{en:"Allergic reaction",fr:"Réaction allergique"},
 ANAPHYLACTIC:{en:"Anaphylactic reaction",fr:"Réaction anaphylactique"},ACUTE_HAEMOLYTIC:{en:"Acute haemolytic reaction",fr:"Réaction hémolytique aiguë"},
 DELAYED_HAEMOLYTIC:{en:"Delayed haemolytic reaction",fr:"Réaction hémolytique retardée"},TACO:{en:"Transfusion-associated circulatory overload (TACO)",fr:"Surcharge circulatoire post-transfusionnelle (TACO)"},
 TRALI:{en:"Transfusion-related acute lung injury (TRALI)",fr:"Œdème pulmonaire lésionnel post-transfusionnel (TRALI)"},TAD:{en:"Transfusion-associated dyspnoea (TAD)",fr:"Dyspnée associée à la transfusion (TAD)"},
 HYPOTENSIVE:{en:"Hypotensive reaction",fr:"Réaction hypotensive"},BACTERIAL_CONTAMINATION:{en:"Suspected bacterial contamination",fr:"Contamination bactérienne suspectée"},
 OTHER:{en:"Other",fr:"Autre"},NOT_YET_KNOWN:{en:"Not yet known",fr:"Pas encore connue"}};
const REACTION_SEVERITIES:Record<string,{en:string;fr:string}> ={NON_SEVERE:{en:"Non-severe",fr:"Non grave"},SEVERE:{en:"Severe",fr:"Grave"},LIFE_THREATENING:{en:"Life-threatening",fr:"Pronostic vital engagé"},DEATH:{en:"Death",fr:"Décès"}};
const REACTION_SIGNS:Record<string,{en:string;fr:string}> ={
 FEVER:{en:"Fever",fr:"Fièvre"},CHILLS_RIGORS:{en:"Chills or rigors",fr:"Frissons"},URTICARIA:{en:"Hives",fr:"Urticaire"},ITCHING:{en:"Itching",fr:"Prurit"},FLUSHING:{en:"Flushing",fr:"Bouffées vasomotrices"},
 ANGIOEDEMA:{en:"Swelling of lips, face or throat",fr:"Gonflement des lèvres, du visage ou de la gorge"},DYSPNOEA:{en:"Shortness of breath",fr:"Essoufflement"},WHEEZE:{en:"Wheeze",fr:"Sifflements respiratoires"},
 HYPOXIA:{en:"Low oxygen saturation",fr:"Saturation en oxygène basse"},HYPOTENSION:{en:"Low blood pressure",fr:"Tension artérielle basse"},HYPERTENSION:{en:"High blood pressure",fr:"Tension artérielle élevée"},
 TACHYCARDIA:{en:"Fast heart rate",fr:"Fréquence cardiaque rapide"},CHEST_PAIN:{en:"Chest pain",fr:"Douleur thoracique"},BACK_LOIN_PAIN:{en:"Back or loin pain",fr:"Douleur lombaire"},
 HAEMOGLOBINURIA:{en:"Dark or red urine",fr:"Urines foncées ou rouges"},NAUSEA_VOMITING:{en:"Nausea or vomiting",fr:"Nausées ou vomissements"},ANXIETY:{en:"Anxiety or sense of doom",fr:"Angoisse, sensation de mort imminente"},
 OTHER:{en:"Other",fr:"Autre"}};

export const TRANSFUSION_TEXT={
 en:{title:"Blood transfusion",bag:"Bag",bagId:"Bag number",group:"Group",product:"Product",expires:"Expiry",expired:"This bag has expired. Do not transfuse it.",
  scanBag:"Bag number scanned from the bag",scanWristband:"Patient wristband code",cannotScan:"Cannot scan: use this patient",useScan:"Scan the wristband instead",
  recordOnly:"That is only the short record number. Scan the wristband again, or choose the patient.",unreadable:"That scan could not be read. Scan again, or choose the patient.",
  tickBag:"The bag in my hand is the bag above",tickId:"The wristband names this patient",tickConsent:"Consent was checked with the patient",
  preVitals:"Record the pre-transfusion vital signs first",recordVitals:"Record vital signs",
  receive:"Receive on the ward",received:"Received on the ward",
  check:"Record bedside check",checks:"Bedside checks passed",checker:"Check",passed:"Passed",waiting:"Waiting",
  secondNote:"A second staff member must pass the second check signed in as themselves. No PIN is typed here: the service records who checked.",
  secondNoteOne:"Two checks are needed; the same person may do both. For the second one, scan the patient and the bag again. The service records who checked.",
  secondNoteAny:"The second check is done by a second staff member signed in as themselves, unless your hospital lets one person do both. No PIN is typed here: the service records who checked.",
  start:"Start transfusion",confirmStart:"Start the transfusion of this bag for this patient?",
  check15:"15-minute check",obsCode:"What you measured and saw (pressure, pulse, temperature)",recordObs:"Record check",
  finished:"Finished",volume:"Volume transfused (mL)",complete:"Finished well",
  stopReaction:"Stop for reaction",category:"Reaction category",severity:"Severity",signs:"Signs observed",onset:"Onset time",stopped:"Was the transfusion stopped?",yes:"Yes",no:"No",note:"Note (optional)",reportReaction:"Report reaction",
  noUnit:"No bag is issued for this patient yet. The blood bank issues a bag here before the transfusion can start.",
  loading:"Loading…",failed:"The transfusion could not be loaded. This does not mean there is nothing to do.",retry:"Try again",
  saved:"Saved.",refused:"Not saved: ",choose:"Choose…",unanswered:"The answer did not arrive, so this step may already be saved. If its button is still here, press it again without changing anything: it is recorded only once.",already:"This step was already recorded. Read what is shown now before you go on.",
  mismatch:"STOP. The patient or the bag does not match. Do not transfuse.",
  over:"Transfusion finished",lateReaction:"A reaction that starts later can be reported here until",reactionOpenOver:"A reaction to this finished transfusion is reported. A second person reviews it in the blood bank screens.",
  reactionOpenOverOne:"A reaction to this finished transfusion is reported. It is reviewed in the blood bank screens.",reactionOpenOverAny:"A reaction to this finished transfusion is reported. It is reviewed in the blood bank screens, by a second person unless your hospital lets one person do both.",
  reactionOpenOne:"A reaction is open. The transfusion cannot be finished until it has been reviewed in the blood bank screens.",reactionOpenAny:"A reaction is open. The transfusion cannot be finished until it has been reviewed in the blood bank screens, by a second person unless your hospital lets one person do both.",
  reactionOpen:"A reaction is open. The transfusion cannot be finished until a second person has reviewed it in the blood bank screens.",close:"Close"},
 fr:{title:"Transfusion",bag:"Poche",bagId:"N° de poche",group:"Groupe",product:"Produit",expires:"Péremption",expired:"Cette poche est périmée. Ne la transfusez pas.",
  scanBag:"N° de poche scanné sur la poche",scanWristband:"Code du bracelet du patient",cannotScan:"Pas de scan : utiliser ce patient",useScan:"Scanner le bracelet à la place",
  recordOnly:"Ce n’est que le numéro de dossier court. Rescanner le bracelet, ou choisir le patient.",unreadable:"Ce scan n’a pas pu être lu. Rescanner, ou choisir le patient.",
  tickBag:"La poche que je tiens est celle ci-dessus",tickId:"Le bracelet désigne ce patient",tickConsent:"Le consentement a été vérifié avec le patient",
  preVitals:"Enregistrer d’abord les signes vitaux avant la transfusion",recordVitals:"Enregistrer les signes vitaux",
  receive:"Réceptionner dans le service",received:"Réceptionnée dans le service",
  check:"Enregistrer le contrôle au chevet",checks:"Contrôles au chevet réussis",checker:"Contrôle",passed:"Réussi",waiting:"En attente",
  secondNote:"Un second membre du personnel doit réussir le second contrôle, connecté en son propre nom. Aucun PIN n’est saisi ici : le service consigne qui a contrôlé.",
  secondNoteOne:"Deux contrôles sont exigés ; la même personne peut faire les deux. Pour le second, scannez de nouveau le patient et la poche. Le service consigne qui a contrôlé.",
  secondNoteAny:"Le second contrôle est fait par un second membre du personnel, connecté en son propre nom, sauf si votre hôpital laisse une seule personne faire les deux. Aucun PIN n’est saisi ici : le service consigne qui a contrôlé.",
  start:"Démarrer la transfusion",confirmStart:"Démarrer la transfusion de cette poche pour ce patient ?",
  check15:"Contrôle à 15 minutes",obsCode:"Ce que vous avez mesuré et vu (tension, pouls, température)",recordObs:"Saisir le contrôle",
  finished:"Terminée",volume:"Volume transfusé (mL)",complete:"Terminée sans incident",
  stopReaction:"Arrêter : réaction",category:"Catégorie de réaction",severity:"Gravité",signs:"Signes observés",onset:"Heure de début",stopped:"La transfusion a-t-elle été arrêtée ?",yes:"Oui",no:"Non",note:"Note (facultatif)",reportReaction:"Signaler la réaction",
  noUnit:"Aucune poche n’est encore délivrée pour ce patient. La banque de sang délivre une poche ici avant le début de la transfusion.",
  loading:"Chargement…",failed:"La transfusion n’a pas pu être chargée. Cela ne veut pas dire qu’il n’y a rien à faire.",retry:"Réessayer",
  saved:"Enregistré.",refused:"Non enregistré : ",choose:"Choisir…",unanswered:"La réponse n’est pas arrivée : cette étape est peut-être déjà enregistrée. Si son bouton est encore là, appuyez de nouveau sans rien changer : elle n’est enregistrée qu’une fois.",already:"Cette étape était déjà enregistrée. Lisez ce qui est affiché maintenant avant de continuer.",
  mismatch:"STOP. Le patient ou la poche ne correspond pas. Ne pas transfuser.",
  over:"Transfusion terminée",lateReaction:"Une réaction qui débute plus tard peut être signalée ici jusqu’au",reactionOpenOver:"Une réaction à cette transfusion terminée est signalée. Une deuxième personne la revoit dans les écrans de la banque de sang.",
  reactionOpenOverOne:"Une réaction à cette transfusion terminée est signalée. Sa revue se fait dans les écrans de la banque de sang.",reactionOpenOverAny:"Une réaction à cette transfusion terminée est signalée. Sa revue se fait dans les écrans de la banque de sang, par une deuxième personne sauf si votre hôpital laisse une seule personne faire les deux.",
  reactionOpenOne:"Une réaction est ouverte. La transfusion ne peut pas être terminée avant sa revue dans les écrans de la banque de sang.",reactionOpenAny:"Une réaction est ouverte. La transfusion ne peut pas être terminée avant sa revue dans les écrans de la banque de sang, par une deuxième personne sauf si votre hôpital laisse une seule personne faire les deux.",
  reactionOpen:"Une réaction est ouverte. La transfusion ne peut pas être terminée avant sa revue par une deuxième personne dans les écrans de la banque de sang.",close:"Fermer"},
} as const;

/**
 * Bedside steps of a transfusion. The scanned unit and the patient's wristband must match before it can start; each step carries the unit's version.
 */
/** typed: tells the ward round which field holds text that is not sent, so the round does not go on and lose it; "" when there is none. */
export function NurseTransfusion({patientId,encounterId,typed}:{patientId:string;encounterId:string;typed?:RefObject<string>}){
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=TRANSFUSION_TEXT[L];
 // Who does the second check and the review is the hospital's choice (blood_bedside_needs_second_person, blood_review_needs_second_person).
 const {bedsideNeedsSecondPerson:twoCheck,reviewNeedsSecondPerson:twoReview}=useBloodOptions();
 const pid=patientId.toLowerCase();
 // The person is named, so that the nurse compares a name with the wristband and never a technical number.
 const who=usePatientIdentities([pid]);
 const steps=useRef(unansweredSteps(uuidV4)).current;
 const [units,setUnits]=useState<Unit[]|null>(null),[failed,setFailed]=useState<string|null>(null),[tick,setTick]=useState(0);
 const [unitId,setUnitId]=useState("");
 const [scannedUnit,setScannedUnit]=useState(""),[wristband,setWristband]=useState(""),[pickPatient,setPickPatient]=useState(false);
 const [tickBag,setTickBag]=useState(false),[tickId,setTickId]=useState(false),[tickConsent,setTickConsent]=useState(false);
 const [obsCode,setObsCode]=useState(""),[volume,setVolume]=useState("");
 const [rxCategory,setRxCategory]=useState(""),[rxSeverity,setRxSeverity]=useState(""),[rxOnset,setRxOnset]=useState(""),[rxStopped,setRxStopped]=useState(""),[rxNote,setRxNote]=useState("");
 const [signs,setSigns]=useState<string[]>([]);
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(""),[stop,setStop]=useState(false);
 // quiet: the timed read. When it fails, the bags on the page stay, and with them what is typed; only a refusal of the read takes them away.
 const reading=useRef(0);
 const load=useCallback(async(quiet=false)=>{
  const mine=++reading.current;
  // Finished bags are read too: a reaction that starts later is still reported here, for the days the hospital allows.
  const r=await allUnits({patientRef:pid});
  if(mine!==reading.current)return;
  if(!r.ok){if(quiet&&r.status!==401&&r.status!==403)return;setFailed(r.error);setUnits(null);return;}
  setFailed(null);
  setUnits((Array.isArray(r.data)?r.data:[]).filter(u=>u&&typeof u.unitId==="string"&&u.reservation?.patientRef?.toLowerCase()===pid&&["ISSUED","ADMINISTERED"].includes(u.state)&&(u.reservation?.status!=="COMPLETED"||u.reservation.reactionOpen||lateReactionPossible(u.reservation)))
   .sort((a,b)=>Number(a.reservation?.status==="COMPLETED")-Number(b.reservation?.status==="COMPLETED")));
 },[pid]);
 useEffect(()=>{void load();},[load,tick]);
 // Not while a step is being sent: its own answer reads the page again.
 useAutoRefresh(()=>load(true),!busy);
 const unit=units?.find(u=>u.unitId===unitId)??units?.[0]??null;
 useEffect(()=>{if(unit&&unit.unitId!==unitId)setUnitId(unit.unitId);},[unit]); // eslint-disable-line react-hooks/exhaustive-deps
 const waiting=transfusionTyped(units===null?null:unit??"none",{observation:obsCode,volume,category:rxCategory,severity:rxSeverity,onset:rxOnset,stopped:rxStopped,note:rxNote,signs});
 useEffect(()=>{if(typed)typed.current=waiting;},[typed,waiting]);
 useEffect(()=>()=>{if(typed)typed.current="";},[typed]);
 const wrist=readWristband(wristband);
 const bedsidePatient=pickPatient?pid:(wrist.kind==="patient"?wrist.patientId:"");
 const identity=compareIdentity(unit?.reservation?.patientRef,bedsidePatient);
 const act=async(action:string,fields:Record<string,unknown>)=>{
  if(!unit||busy)return;setBusy(true);setMsg("");setStop(false);
  try{
   const r=await api<Unit>("POST","action/"+unit.unitId,{body:steps.body(unit.unitId,action,unit.version,fields)});
   const open=steps.open(unit.unitId,action,r.status,!r.ok&&r.error==="offline");
   // "superseded": the service has this step already, and the bag has moved on since. The page is read again; it never says that a check passed.
   const kept=!r.ok&&r.error==="idempotency_result_superseded";
   if(!r.ok&&!kept){if(r.error==="bedside_identity_mismatch")setStop(true);else setMsg(open?t.unanswered:refusedMessage(t.refused,r.error,L));setTick(n=>n+1);return;}
   setMsg(kept?t.already:t.saved);
   if(action==="REPORT_REACTION"){setRxCategory("");setRxSeverity("");setRxOnset("");setRxStopped("");setRxNote("");setSigns([]);}
   setObsCode("");setVolume("");setTickBag(false);setTickId(false);setTickConsent(false);setTick(n=>n+1);
  }finally{setBusy(false);}
 };
 const bedsideCheck=async()=>{
  if(!unit)return;
  const bagRead=bagAsRead(scannedUnit,unit.unitRef);
  if(!ref.test(bagRead)||!uuid.test(bedsidePatient)){setMsg(t.refused+(wrist.kind==="recordNumberOnly"?t.recordOnly:wrist.kind==="unreadable"?t.unreadable:""));return;}
  await act("BEDSIDE_CHECK",{scannedUnitRef:bagRead,scannedPatientRef:bedsidePatient});
 };
 const start=async()=>{if(!await confirmAccessible(t.confirmStart,L,{title:t.start,confirmLabel:t.start,cancelLabel:L==="fr"?"Annuler":"Cancel",tone:"primary"}))return;await act("ADMINISTER",{});};
 const word=(map:Record<string,{en:string;fr:string}>,code:string)=>map[code]?.[L]??code;
 const field=(id:string,label:string,control:React.ReactNode)=><div className={s.field}><label className={s.label} htmlFor={id}><WordIcon words={label}/>{label}</label>{control}</div>;
 const checks=unit?.reservation?.bedsideChecksPassed??0,over=unit?.reservation?.status==="COMPLETED";
 return <section className={s.card} aria-labelledby="nurse-tx-title" data-nurse-transfusion="">
  <h2 id="nurse-tx-title" className={s.h2}><Droplet aria-hidden="true"/>{t.title}</h2>
  {failed?<p className={s.g} role="alert">{t.failed} <button type="button" className={"button-secondary "+s.btn} onClick={()=>setTick(n=>n+1)}>{t.retry}</button></p>
   :units===null?<p className={s.g} role="status">{t.loading}</p>
   :!unit?<p className={s.g} role="status">{t.noUnit}</p>
   :<>
    {units.length>1&&field("tx-unit",t.bag,<select className={s.in} id="tx-unit" value={unit.unitId} onChange={e=>{setUnitId(e.target.value);setScannedUnit("");setWristband("");setTickBag(false);setTickId(false);}}>{units.map(u=><option key={u.unitId} value={u.unitId}>{u.unitRef} · {productWords(u.productCode,L)} · {u.groupCode}{u.reservation?.status==="COMPLETED"?" · "+t.over:""}</option>)}</select>)}
    <p><b>{t.bagId}:</b> {unit.unitRef} · <b>{t.product}:</b> {productWords(unit.productCode,L)} · <b>{t.group}:</b> {unit.groupCode} · <b>{t.expires}:</b> {unit.expiresAt?showTime(unit.expiresAt,{part:"date"}):"—"}</p>
    {stop&&<CriticalAlerts label={t.title}><CriticalAlert id="nurse-tx-stop" title={t.mismatch}/></CriticalAlerts>}
    {unit.expired&&!over?<CriticalAlerts label={t.title}><CriticalAlert id="nurse-tx-expired" title={t.expired}/></CriticalAlerts>
    :unit.state==="ISSUED"&&<>
     {unit.reservation?.wardReceivedAt?<p className={s.g}>{t.received}: {showTime(unit.reservation.wardReceivedAt)}</p>
      :<div className={s.end}><button type="button" className={"button-secondary "+s.btn} disabled={busy} onClick={()=>void act("RECEIVE_ON_WARD",{})} data-nurse-tx-receive=""><Droplet aria-hidden="true"/>{t.receive}</button></div>}
     <p className={s.g}>{t.preVitals} <PatientTaskLink screen="M06-S01" patient={pid} encounter={encounterId} className={"button-secondary "+s.btn}>{t.recordVitals}</PatientTaskLink></p>
     <div className={s.row}>
      {field("tx-bag",t.scanBag,<input className={s.in} id="tx-bag" spellCheck={false} autoComplete="off" value={scannedUnit} onChange={e=>setScannedUnit(e.target.value)}/>)}
      {pickPatient?field("tx-pat",t.scanWristband,<input className={s.in} id="tx-pat" value={patientLabel(who[pid],L)+" · "+shortRecord(pid)} readOnly aria-readonly="true"/>)
       :field("tx-wrist",t.scanWristband,<input className={s.in} id="tx-wrist" spellCheck={false} autoComplete="off" inputMode="none" value={wristband} onChange={e=>setWristband(e.target.value)} aria-describedby="tx-wrist-h"/>)}
     </div>
     <p id="tx-wrist-h" className={s.g}>{pickPatient?"":wrist.kind==="recordNumberOnly"?t.recordOnly:wrist.kind==="unreadable"?t.unreadable:identity==="match"?"✓ "+t.tickId:""}</p>
     <button type="button" className={"button-secondary "+s.btn} onClick={()=>{setPickPatient(v=>!v);setWristband("");}}><UserSearch aria-hidden="true"/>{pickPatient?t.useScan:t.cannotScan}</button>
     <label className={c.check}><input type="checkbox" checked={tickBag} onChange={e=>setTickBag(e.target.checked)}/><span>{t.tickBag}</span></label>
     <label className={c.check}><input type="checkbox" checked={tickId} onChange={e=>setTickId(e.target.checked)}/><span>{t.tickId}</span></label>
     <label className={c.check}><input type="checkbox" checked={tickConsent} onChange={e=>setTickConsent(e.target.checked)}/><span>{t.tickConsent}</span></label>
     <p><b>{t.checks}:</b> {checks} / 2 {[1,2].map(n=><span key={n}> · {t.checker} {n}: {checks>=n?t.passed:t.waiting}</span>)}</p>
     <div className={s.end}>
      <button type="button" className={"button-primary "+s.btn} disabled={busy||!tickBag||!tickId||!tickConsent} onClick={()=>void bedsideCheck()} data-nurse-tx-check=""><CheckCheck aria-hidden="true"/>{t.check}</button>
      <button type="button" className={"button-primary "+s.btn} disabled={busy||checks<2} onClick={()=>void start()} data-nurse-tx-start=""><Play aria-hidden="true"/>{t.start}</button>
     </div>
     <p className={s.g} role="note">{byRule(twoCheck,t.secondNote,t.secondNoteOne,t.secondNoteAny)}</p>
    </>}
    {unit.state==="ADMINISTERED"&&<>
     {unit.reservation?.reactionOpen&&<p className={s.g} role="alert">{over?byRule(twoReview,t.reactionOpenOver,t.reactionOpenOverOne,t.reactionOpenOverAny):byRule(twoReview,t.reactionOpen,t.reactionOpenOne,t.reactionOpenAny)}</p>}
     {over&&<p className={s.g} role="status">{t.over}. {unit.reservation?.reactionReportUntil&&!unit.reservation.reactionOpen?t.lateReaction+" "+showTime(unit.reservation.reactionReportUntil)+".":""}</p>}
     {!over&&<><h3 className={s.h2}>{t.check15}</h3>
     <div className={s.row}>
      {field("tx-obs",t.obsCode,<input className={s.in} id="tx-obs" maxLength={500} autoComplete="off" value={obsCode} onChange={e=>setObsCode(e.target.value)}/>)}
     </div>
     <div className={s.end}><button type="button" className={"button-secondary "+s.btn} disabled={busy||!obsCode.trim()} onClick={()=>void act("RECORD_OBSERVATION",{observationCode:"OBSERVATION",note:obsCode.trim(),observationRef:null})/* kept in the nurse's own words, as on the monitoring register */} data-nurse-tx-obs=""><CheckCheck aria-hidden="true"/>{t.recordObs}</button></div></>}
     {!unit.reservation?.reactionOpen&&<>
      {!over&&<><h3 className={s.h2}>{t.finished}</h3>
      <div className={s.row}>{field("tx-vol",t.volume,<input className={s.in} id="tx-vol" type="number" inputMode="numeric" min={1} max={2000} step={1} value={volume} onChange={e=>setVolume(e.target.value)}/>)}
       <button type="button" className={"button-primary "+s.btn} disabled={busy||!/^[0-9]{1,4}$/.test(volume)||Number(volume)<1||Number(volume)>2000} onClick={()=>void act("COMPLETE_TRANSFUSION",{volumeMl:Number(volume)})} data-nurse-tx-complete=""><CheckCheck aria-hidden="true"/>{t.complete}</button></div></>}
      <h3 className={s.h2}>{over?t.reportReaction:t.stopReaction}</h3>
      <div className={s.row}>
       {field("tx-rxcat",t.category,<select className={s.in} id="tx-rxcat" value={rxCategory} onChange={e=>setRxCategory(e.target.value)}><option value="">{t.choose}</option>{Object.entries(REACTION_CATEGORIES).map(([code,l])=><option key={code} value={code}>{l[L]}</option>)}</select>)}
       {field("tx-rxsev",t.severity,<select className={s.in} id="tx-rxsev" value={rxSeverity} onChange={e=>setRxSeverity(e.target.value)}><option value="">{t.choose}</option>{Object.entries(REACTION_SEVERITIES).map(([code,l])=><option key={code} value={code}>{l[L]}</option>)}</select>)}
       {field("tx-rxon",t.onset,<DateInput className={s.in} id="tx-rxon" type="datetime-local" value={rxOnset} onChange={e=>setRxOnset(e.target.value)}/>)}
       {field("tx-rxstop",t.stopped,<select className={s.in} id="tx-rxstop" value={rxStopped} onChange={e=>setRxStopped(e.target.value)}><option value="">{t.choose}</option><option value="yes">{t.yes}</option><option value="no">{t.no}</option></select>)}
      </div>
      <p><b>{t.signs}</b></p>
      <div className={s.row}>{Object.entries(REACTION_SIGNS).map(([code,l])=><label key={code} className={c.check}><input type="checkbox" checked={signs.includes(code)} onChange={e=>setSigns(x=>e.target.checked?[...x,code]:x.filter(y=>y!==code))}/><span>{l[L]}</span></label>)}</div>
      {field("tx-rxnote",t.note,<textarea id="tx-rxnote" rows={3} maxLength={500} value={rxNote} onChange={e=>setRxNote(e.target.value)}/>)}
      <div className={s.end}><button type="button" className={"button-secondary "+s.btn} disabled={busy||!rxCategory||!rxSeverity||!rxOnset||!rxStopped} onClick={()=>{const onset=facilityInputToIso(rxOnset);if(!onset){setMsg(t.refused+t.onset);return;}void act("REPORT_REACTION",{reaction:{category:rxCategory,severity:rxSeverity,signs:[...signs].sort(),onsetAt:onset,transfusionStopped:rxStopped==="yes",note:rxNote.trim()||null}});}} data-nurse-tx-reaction=""><ShieldAlert aria-hidden="true"/>{t.reportReaction}</button></div>
     </>}
    </>}
   </>}
  {msg&&<p className={s.g} role="status" aria-live="polite">{msg}</p>}
 </section>;
}
export default NurseTransfusion;
